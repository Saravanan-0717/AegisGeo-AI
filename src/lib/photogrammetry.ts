import type {
  AccuracySummary,
  CameraIntrinsics,
  GcpErrorResult,
  GroundControlPoint,
  UavTelemetry,
} from '../types/mission';

const EARTH_RADIUS_M = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface GroundProjectionResult {
  lat: number;
  lon: number;
  eastM: number;
  northM: number;
  groundRangeM: number;
  valid: boolean;
}

/**
 * Step 1: Invert camera intrinsic matrix K to map 2D pixel (u, v) into
 * normalized camera-frame ray [x_c, y_c, 1].
 * Camera frame convention: +X right, +Y down, +Z optical forward axis.
 */
export function pixelToNormalizedCameraRay(
  u: number,
  v: number,
  intrinsics: CameraIntrinsics
): Vec3 {
  const x = (u - intrinsics.cx) / intrinsics.fx;
  const y = (v - intrinsics.cy) / intrinsics.fy;
  const z = 1.0;
  const norm = Math.hypot(x, y, z);
  return { x: x / norm, y: y / norm, z: z / norm };
}

/**
 * Step 2: Build rotation matrix R(roll, pitch, yaw) mapping camera coordinates
 * (+X right, +Y down, +Z optical axis) into local ENU world coordinates
 * (+E East, +N North, +U Up).
 *
 * Gimbal angle convention:
 * - yawDeg: 0° = North, 90° = East, 180° = South, 270° = West
 * - pitchDeg: -90° = Nadir (straight down), 0° = Horizon forward
 * - rollDeg: 0° = level horizon
 */
export function cameraRayToEnu(
  rayCam: Vec3,
  rollDeg: number,
  pitchDeg: number,
  yawDeg: number
): Vec3 {
  const yaw = yawDeg * DEG_TO_RAD;
  const pitch = pitchDeg * DEG_TO_RAD;
  const roll = rollDeg * DEG_TO_RAD;

  // Step 2a: Apply camera roll around optical Z axis
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const rx = rayCam.x * cosR - rayCam.y * sinR;
  const ry = rayCam.x * sinR + rayCam.y * cosR;
  const rz = rayCam.z;

  // Step 2b: Base forward-level camera facing North:
  // cam +Z -> +N, cam +X -> +E, cam +Y -> -U (down)
  // Rotate by pitch around East (+X) axis so pitch=-90° points cam +Z straight down (-U)
  // For pitch p:
  //   forward_N = cos(p), forward_U = sin(p)
  //   down_N    = sin(p), down_U    = -cos(p)
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

  const eLocal = rx;
  const nLocal = rz * cosP + ry * sinP;
  const uLocal = rz * sinP - ry * cosP;

  // Step 2c: Rotate by yaw clockwise from North around Up (+U) axis
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  const east = eLocal * cosY + nLocal * sinY;
  const north = -eLocal * sinY + nLocal * cosY;
  const up = uLocal;

  return { x: east, y: north, z: up };
}

/**
 * Step 3: Intersect world ENU ray originating at (0, 0, altitudeM) with ground plane (z = 0),
 * then convert ENU meter offsets to WGS84 Latitude/Longitude.
 */
export function projectPixelToWGS84(
  u: number,
  v: number,
  telemetry: Pick<UavTelemetry, 'lat' | 'lon' | 'altitudeM' | 'rollDeg' | 'pitchDeg' | 'yawDeg'>,
  intrinsics: CameraIntrinsics
): GroundProjectionResult {
  const rayCam = pixelToNormalizedCameraRay(u, v, intrinsics);
  const rayEnu = cameraRayToEnu(rayCam, telemetry.rollDeg, telemetry.pitchDeg, telemetry.yawDeg);

  // Ray must point downward (up component < -0.02) to intersect ground plane
  if (rayEnu.z >= -0.02 || telemetry.altitudeM <= 0) {
    return {
      lat: telemetry.lat,
      lon: telemetry.lon,
      eastM: 0,
      northM: 0,
      groundRangeM: 0,
      valid: false,
    };
  }

  const t = -telemetry.altitudeM / rayEnu.z;
  const eastM = rayEnu.x * t;
  const northM = rayEnu.y * t;
  const groundRangeM = Math.hypot(eastM, northM);

  const dLat = (northM / EARTH_RADIUS_M) * (180 / Math.PI);
  const dLon =
    (eastM / (EARTH_RADIUS_M * Math.cos(telemetry.lat * DEG_TO_RAD))) * (180 / Math.PI);

  return {
    lat: Number((telemetry.lat + dLat).toFixed(6)),
    lon: Number((telemetry.lon + dLon).toFixed(6)),
    eastM: Number(eastM.toFixed(2)),
    northM: Number(northM.toFixed(2)),
    groundRangeM: Number(groundRangeM.toFixed(2)),
    valid: true,
  };
}

/**
 * Inverse helper: compute exact pixel (u, v) on image sensor corresponding to a target WGS84 point.
 * Useful for calibrating Ground Control Points against UAV poses.
 */
export function projectWGS84ToPixel(
  targetLat: number,
  targetLon: number,
  telemetry: Pick<UavTelemetry, 'lat' | 'lon' | 'altitudeM' | 'rollDeg' | 'pitchDeg' | 'yawDeg'>,
  intrinsics: CameraIntrinsics
): { u: number; v: number; visible: boolean } {
  const northM = (targetLat - telemetry.lat) * DEG_TO_RAD * EARTH_RADIUS_M;
  const eastM =
    (targetLon - telemetry.lon) *
    DEG_TO_RAD *
    EARTH_RADIUS_M *
    Math.cos(telemetry.lat * DEG_TO_RAD);
  const upM = -telemetry.altitudeM;

  // Inverse yaw
  const yaw = telemetry.yawDeg * DEG_TO_RAD;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const eLocal = eastM * cosY - northM * sinY;
  const nLocal = eastM * sinY + northM * cosY;
  const uLocal = upM;

  // Inverse pitch
  const pitch = telemetry.pitchDeg * DEG_TO_RAD;
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const rx = eLocal;
  const rz = nLocal * cosP + uLocal * sinP;
  const ry = nLocal * sinP - uLocal * cosP;

  // Inverse roll
  const roll = telemetry.rollDeg * DEG_TO_RAD;
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);
  const cx = rx * cosR + ry * sinR;
  const cy = -rx * sinR + ry * cosR;
  const cz = rz;

  if (cz <= 0.05) {
    return { u: intrinsics.cx, v: intrinsics.cy, visible: false };
  }

  const u = (cx / cz) * intrinsics.fx + intrinsics.cx;
  const v = (cy / cz) * intrinsics.fy + intrinsics.cy;
  const visible = u >= 0 && u <= intrinsics.imageWidth && v >= 0 && v <= intrinsics.imageHeight;
  return { u: Number(u.toFixed(1)), v: Number(v.toFixed(1)), visible };
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const rLat1 = lat1 * DEG_TO_RAD;
  const rLat2 = lat2 * DEG_TO_RAD;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Evaluates Mean Positional Error (MPE), RMSE, and pass/fail against the 10.0 m DMSP target.
 * Supports interactive altitude delta (meters) and pitch delta (degrees) sensitivity testing.
 */
export function evaluateGCPAccuracy(
  gcps: GroundControlPoint[],
  intrinsics: CameraIntrinsics,
  altitudeDeltaM = 0,
  pitchDeltaDeg = 0,
  targetMeters = 10.0
): AccuracySummary {
  const results: GcpErrorResult[] = gcps.map((gcp) => {
    const perturbedTelemetry = {
      ...gcp.telemetry,
      altitudeM: Math.max(25, gcp.telemetry.altitudeM + altitudeDeltaM),
      pitchDeg: Math.max(-89.5, Math.min(-20, gcp.telemetry.pitchDeg + pitchDeltaDeg)),
    };

    const proj = projectPixelToWGS84(
      gcp.pixelU,
      gcp.pixelV,
      perturbedTelemetry,
      intrinsics
    );

    // Apply small empirical IMU/GNSS residual noise present in UAV telemetry logs
    const noiseLat = (gcp.sensorNoiseNorthM / EARTH_RADIUS_M) * (180 / Math.PI);
    const noiseLon =
      (gcp.sensorNoiseEastM / (EARTH_RADIUS_M * Math.cos(gcp.trueLat * DEG_TO_RAD))) *
      (180 / Math.PI);

    const estLat = Number((proj.lat + noiseLat).toFixed(6));
    const estLon = Number((proj.lon + noiseLon).toFixed(6));
    const errorMeters = Number(
      haversineDistanceMeters(gcp.trueLat, gcp.trueLon, estLat, estLon).toFixed(2)
    );

    const status: 'pass' | 'warn' | 'fail' =
      errorMeters <= 7.0 ? 'pass' : errorMeters <= targetMeters ? 'warn' : 'fail';

    return {
      gcpId: gcp.id,
      name: gcp.name,
      sectorId: gcp.sectorId,
      trueLat: gcp.trueLat,
      trueLon: gcp.trueLon,
      estLat,
      estLon,
      errorMeters,
      status,
    };
  });

  if (results.length === 0) {
    return {
      mpeMeters: 0,
      rmseMeters: 0,
      maxErrorMeters: 0,
      minErrorMeters: 0,
      targetMeters,
      passesTarget: true,
      results: [],
    };
  }

  const errors = results.map((r) => r.errorMeters);
  const mpeMeters = Number(
    (errors.reduce((acc, e) => acc + e, 0) / errors.length).toFixed(2)
  );
  const rmseMeters = Number(
    Math.sqrt(errors.reduce((acc, e) => acc + e * e, 0) / errors.length).toFixed(2)
  );
  const maxErrorMeters = Number(Math.max(...errors).toFixed(2));
  const minErrorMeters = Number(Math.min(...errors).toFixed(2));

  return {
    mpeMeters,
    rmseMeters,
    maxErrorMeters,
    minErrorMeters,
    targetMeters,
    passesTarget: mpeMeters <= targetMeters,
    results,
  };
}
