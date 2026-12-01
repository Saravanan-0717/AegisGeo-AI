export type DetectionClass =
  | 'person'
  | 'vehicle'
  | 'building_damaged'
  | 'building_intact'
  | 'flooded_road';

export type DamageLevel = 'none' | 'moderate' | 'severe' | 'critical';

export interface CameraIntrinsics {
  fx: number; // Focal length X in pixels
  fy: number; // Focal length Y in pixels
  cx: number; // Principal point X in pixels
  cy: number; // Principal point Y in pixels
  imageWidth: number;
  imageHeight: number;
}

export interface UavTelemetry {
  uavId: string;
  lat: number;
  lon: number;
  altitudeM: number; // AGL meters
  rollDeg: number;
  pitchDeg: number; // -90 = nadir straight down, -45 = oblique forward
  yawDeg: number; // 0 = North, 90 = East
  groundSpeedMs: number;
  batteryPct: number;
  gnssHdop: number;
  timestamp: string;
}

export interface LiteRtMetrics {
  modelName: string;
  quantization: string;
  modelSizeMb: number;
  fps: number;
  latencyMs: number;
  gpuLoadPct: number;
  activeTracks: number;
  runtimeBackend: string;
}

export interface DetectionRecord {
  id: string;
  trackId: string; // ByteTrack persistent ID e.g. BT-104
  frameIndex: number;
  sectorId: string;
  className: DetectionClass;
  label: string;
  confidence: number; // 0..1
  bbox: [number, number, number, number]; // normalized [x, y, w, h] in 0..1
  lat: number;
  lon: number;
  altitude: number;
  timestamp: string;
  damageLevel: DamageLevel;
  countEstimate?: number;
  source: 'uav_feed' | 'gemini_live_upload';
}

export interface UavFrameData {
  index: number;
  title: string;
  sectorId: string;
  imageUrl: string;
  telemetry: UavTelemetry;
  liteRt: LiteRtMetrics;
  timecode: string;
}

export interface GroundControlPoint {
  id: string;
  name: string;
  sectorId: string;
  trueLat: number;
  trueLon: number;
  pixelU: number; // 0..1920
  pixelV: number; // 0..1080
  sensorNoiseEastM: number;
  sensorNoiseNorthM: number;
  telemetry: UavTelemetry;
}

export interface GcpErrorResult {
  gcpId: string;
  name: string;
  sectorId: string;
  trueLat: number;
  trueLon: number;
  estLat: number;
  estLon: number;
  errorMeters: number;
  status: 'pass' | 'warn' | 'fail';
}

export interface AccuracySummary {
  mpeMeters: number;
  rmseMeters: number;
  maxErrorMeters: number;
  minErrorMeters: number;
  targetMeters: number;
  passesTarget: boolean;
  results: GcpErrorResult[];
}

export interface CriticalFacility {
  id: string;
  name: string;
  type: 'hospital' | 'shelter' | 'fire_station' | 'ndrf_depot';
  lat: number;
  lon: number;
  status: 'operational' | 'strained' | 'offline';
  capacityInfo: string;
}

export interface RoadSegment {
  id: string;
  name: string;
  status: 'accessible' | 'blocked';
  reason: string;
  waterDepthCm: number;
  coordinates: Array<[number, number]>; // [lat, lon]
  connectsSectors: string[];
}

export interface SectorSummary {
  id: string;
  name: string;
  centerLat: number;
  centerLon: number;
  strandedPeople: number;
  damagedBuildings: number;
  totalBuildings: number;
  inundatedAreaPct: number;
  roadBlockagePct: number;
  nearestHospitalKm: number;
  populationDensityScore: number; // 0..100
  accessMode: 'road' | 'boat_only' | 'airlift_boat';
  sarBackscatterDb: number;
  ndwiScore: number;
}

export interface ResourceAsset {
  id: string;
  type: 'ndrf_boat' | 'ambulance' | 'medical_drone' | 'relief_truck';
  label: string;
  totalAvailable: number;
  deployed: number;
  homeDepot: string;
}

export interface PriorityBreakdown {
  sectorId: string;
  sectorName: string;
  totalScore: number;
  strandedComponent: number; // 0.40 weight
  damageComponent: number; // 0.25 weight
  isolationComponent: number; // 0.20 weight
  proximityComponent: number; // 0.15 weight
  strandedPeople: number;
  damageSeverityPct: number;
  isolationPct: number;
  accessMode: 'road' | 'boat_only' | 'airlift_boat';
  tier: 'Critical' | 'High' | 'Elevated';
}

export interface ResourceDispatchPlan {
  id: string;
  sectorId: string;
  sectorName: string;
  assetType: ResourceAsset['type'];
  assetLabel: string;
  unitsAssigned: number;
  etaMinutes: number;
  routeSummary: string;
  justification: string;
  status: 'Dispatched' | 'En Route' | 'Staging';
}

export interface AgentTraceStep {
  agentId: 'perception' | 'spatial' | 'triage' | 'deployment';
  agentName: string;
  role: string;
  status: 'completed' | 'running' | 'idle';
  latencyMs: number;
  toolCalls: Array<{
    tool: string;
    args: string;
    resultSummary: string;
  }>;
  summary: string;
  details: string[];
}

export interface AgentAssessmentResult {
  runId: string;
  timestamp: string;
  scenarioPrompt: string;
  mode: 'live-gemini' | 'offline-edge';
  modelUsed: string;
  traces: AgentTraceStep[];
  rankings: PriorityBreakdown[];
  dispatches: ResourceDispatchPlan[];
  executiveSummary: string;
  affectedRoadIds?: string[];
}

export interface MissionLogEntry {
  id: string;
  timestamp: string;
  category: 'vision' | 'agents' | 'dispatch' | 'sync';
  message: string;
}

export interface MapLayerVisibility {
  satelliteOptical: boolean;
  sarFloodMask: boolean;
  openBuildings: boolean;
  uavDetections: boolean;
  criticalFacilities: boolean;
  routes: boolean;
}
