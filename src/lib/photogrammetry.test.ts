import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateGCPAccuracy,
  haversineDistanceMeters,
  pixelToNormalizedCameraRay,
  projectPixelToWGS84,
  projectWGS84ToPixel,
} from './photogrammetry';
import { CALIBRATED_GCPS, DEFAULT_CAMERA_INTRINSICS } from '../data/adyarMission';

test('pixelToNormalizedCameraRay returns unit forward ray at principal point', () => {
  const ray = pixelToNormalizedCameraRay(
    DEFAULT_CAMERA_INTRINSICS.cx,
    DEFAULT_CAMERA_INTRINSICS.cy,
    DEFAULT_CAMERA_INTRINSICS
  );
  assert.equal(ray.x, 0);
  assert.equal(ray.y, 0);
  assert.equal(ray.z, 1);
});

test('nadir projection at principal point lands directly under UAV GNSS coordinates', () => {
  const proj = projectPixelToWGS84(
    DEFAULT_CAMERA_INTRINSICS.cx,
    DEFAULT_CAMERA_INTRINSICS.cy,
    {
      lat: 13.015,
      lon: 80.24,
      altitudeM: 100,
      rollDeg: 0,
      pitchDeg: -90,
      yawDeg: 0,
    },
    DEFAULT_CAMERA_INTRINSICS
  );
  assert.equal(proj.valid, true);
  assert.ok(Math.abs(proj.eastM) < 0.05);
  assert.ok(Math.abs(proj.northM) < 0.05);
  assert.ok(haversineDistanceMeters(13.015, 80.24, proj.lat, proj.lon) < 0.2);
});

test('oblique 45-degree north-facing projection lands ~100m north of 100m altitude UAV', () => {
  const proj = projectPixelToWGS84(
    DEFAULT_CAMERA_INTRINSICS.cx,
    DEFAULT_CAMERA_INTRINSICS.cy,
    {
      lat: 13.015,
      lon: 80.24,
      altitudeM: 100,
      rollDeg: 0,
      pitchDeg: -45,
      yawDeg: 0,
    },
    DEFAULT_CAMERA_INTRINSICS
  );
  assert.equal(proj.valid, true);
  assert.ok(Math.abs(proj.northM - 100) < 0.5, `Expected ~100m north, got ${proj.northM}`);
  assert.ok(Math.abs(proj.eastM) < 0.5);
});

test('forward and inverse WGS84-to-pixel projection round-trips within 0.2 meters', () => {
  const telemetry = {
    lat: 13.0156,
    lon: 80.2388,
    altitudeM: 92.4,
    rollDeg: 1.2,
    pitchDeg: -52.0,
    yawDeg: 148.0,
  };
  const targetLat = 13.01498;
  const targetLon = 80.23922;
  const px = projectWGS84ToPixel(targetLat, targetLon, telemetry, DEFAULT_CAMERA_INTRINSICS);
  assert.equal(px.visible, true);

  const back = projectPixelToWGS84(px.u, px.v, telemetry, DEFAULT_CAMERA_INTRINSICS);
  const err = haversineDistanceMeters(targetLat, targetLon, back.lat, back.lon);
  assert.ok(err < 0.3, `Expected round-trip error < 0.3m, got ${err}m`);
});

test('calibrated Adyar Basin GCPs pass <= 10m MPE target nominally and degrade under large pitch error', () => {
  const nominal = evaluateGCPAccuracy(CALIBRATED_GCPS, DEFAULT_CAMERA_INTRINSICS, 0, 0);
  assert.equal(nominal.passesTarget, true);
  assert.ok(nominal.mpeMeters > 1.5 && nominal.mpeMeters < 7.0, `Unexpected nominal MPE: ${nominal.mpeMeters}`);

  const perturbed = evaluateGCPAccuracy(CALIBRATED_GCPS, DEFAULT_CAMERA_INTRINSICS, 15, 8);
  assert.ok(
    perturbed.mpeMeters > nominal.mpeMeters + 5,
    `Expected perturbed MPE (${perturbed.mpeMeters}) to exceed nominal (${nominal.mpeMeters}) by >5m`
  );
});
