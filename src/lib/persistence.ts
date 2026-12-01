import type {
  AgentAssessmentResult,
  DetectionRecord,
  MissionLogEntry,
  ResourceDispatchPlan,
} from '../types/mission';

const STORAGE_KEY = 'aegisgeo_mission_state_v1';

export interface PersistedMissionState {
  detections: DetectionRecord[];
  dispatches: ResourceDispatchPlan[];
  lastAssessment: AgentAssessmentResult | null;
  missionLogs: MissionLogEntry[];
  updatedAt: string;
}

export interface SyncMetadata {
  backend: 'Firebase Firestore' | 'Local Offline Cache + Server Sync';
  lastSyncedAt: string;
  pendingSync: boolean;
}

/**
 * Loads mission state cleanly from localStorage for zero-latency offline disaster operation.
 */
export function loadLocalMissionState(): PersistedMissionState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedMissionState;
    if (!parsed || !Array.isArray(parsed.detections)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Persists mission state locally first (offline-resilient) and attempts cloud/server sync
 * structured identically to a Firebase Firestore mission document (`missions/ISRO-DMSP-2026-CHN-04B`).
 */
export async function saveMissionState(
  state: PersistedMissionState,
  isOnline: boolean
): Promise<SyncMetadata> {
  const payload: PersistedMissionState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota issues in restricted browsers
  }

  const firebaseConfigured = Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID
  );

  if (!isOnline) {
    return {
      backend: firebaseConfigured ? 'Firebase Firestore' : 'Local Offline Cache + Server Sync',
      lastSyncedAt: payload.updatedAt,
      pendingSync: true,
    };
  }

  try {
    await fetch('/api/mission/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        collection: 'missions',
        documentId: 'ISRO-DMSP-2026-CHN-04B',
        ...payload,
      }),
    });
    return {
      backend: firebaseConfigured ? 'Firebase Firestore' : 'Local Offline Cache + Server Sync',
      lastSyncedAt: new Date().toISOString(),
      pendingSync: false,
    };
  } catch {
    return {
      backend: firebaseConfigured ? 'Firebase Firestore' : 'Local Offline Cache + Server Sync',
      lastSyncedAt: payload.updatedAt,
      pendingSync: true,
    };
  }
}
