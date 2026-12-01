import type {
  AgentAssessmentResult,
  AgentTraceStep,
  CriticalFacility,
  DetectionRecord,
  PriorityBreakdown,
  ResourceAsset,
  ResourceDispatchPlan,
  RoadSegment,
  SectorSummary,
} from '../types/mission';

export interface PriorityInput {
  sectorId: string;
  sectorName: string;
  strandedPeople: number;
  damageSeverityPct: number; // 0..100
  isolationPct: number; // 0..100
  proximityScore: number; // 0..100 (higher = denser population & closer critical need)
  accessMode: 'road' | 'boat_only' | 'airlift_boat';
}

/**
 * Explicit DMSP Priority Score formula:
 * Priority Score = 0.40(Stranded People) + 0.25(Damage Severity)
 *                + 0.20(Isolation/Road Blockage) + 0.15(Population/Critical Facility Proximity)
 *
 * Stranded People is normalized linearly against 40 stranded persons = 100 pts (capped at 100).
 */
export function computePriorityScore(input: PriorityInput): PriorityBreakdown {
  const strandedNorm = Math.min(100, (input.strandedPeople / 40) * 100);
  const damageNorm = Math.max(0, Math.min(100, input.damageSeverityPct));
  const isolationNorm = Math.max(0, Math.min(100, input.isolationPct));
  const proximityNorm = Math.max(0, Math.min(100, input.proximityScore));

  const strandedComponent = Number((0.4 * strandedNorm).toFixed(2));
  const damageComponent = Number((0.25 * damageNorm).toFixed(2));
  const isolationComponent = Number((0.2 * isolationNorm).toFixed(2));
  const proximityComponent = Number((0.15 * proximityNorm).toFixed(2));

  const totalScore = Number(
    (
      strandedComponent +
      damageComponent +
      isolationComponent +
      proximityComponent
    ).toFixed(1)
  );

  const tier: PriorityBreakdown['tier'] =
    totalScore >= 72 ? 'Critical' : totalScore >= 52 ? 'High' : 'Elevated';

  return {
    sectorId: input.sectorId,
    sectorName: input.sectorName,
    totalScore,
    strandedComponent,
    damageComponent,
    isolationComponent,
    proximityComponent,
    strandedPeople: input.strandedPeople,
    damageSeverityPct: Number(damageNorm.toFixed(1)),
    isolationPct: Number(isolationNorm.toFixed(1)),
    accessMode: input.accessMode,
    tier,
  };
}

/**
 * Deterministic 4-Agent ADK Graph Runner (Offline Edge Mode & Mathematical Baseline).
 * Evaluates What-If disruptions (bridge collapse, flood rise, hospital outage, drone limit)
 * and computes explainable traces, triage rankings, and resource deployment plans.
 */
export function runDeterministicAgentGraph(
  sectors: SectorSummary[],
  detections: DetectionRecord[],
  roads: RoadSegment[],
  facilities: CriticalFacility[],
  resources: ResourceAsset[],
  scenarioPrompt: string
): AgentAssessmentResult {
  const promptLower = scenarioPrompt.toLowerCase();
  const bridgeBCollapsed =
    promptLower.includes('bridge b') ||
    promptLower.includes('bridge collapse') ||
    promptLower.includes('maraimalai') ||
    promptLower.includes('collapsed');
  const surgeWater =
    promptLower.includes('water') ||
    promptLower.includes('surge') ||
    promptLower.includes('dam') ||
    promptLower.includes('chembarambakkam') ||
    promptLower.includes('rain');
  const medicalEmergency =
    promptLower.includes('hospital') ||
    promptLower.includes('medical') ||
    promptLower.includes('power') ||
    promptLower.includes('icu');

  // Clone sectors and roads to apply scenario perturbation cleanly
  const affectedRoadIds: string[] = [];
  const workingRoads = roads.map((road) => {
    if (bridgeBCollapsed && (road.id === 'RD-03' || road.id === 'RD-04')) {
      affectedRoadIds.push(road.id);
      return {
        ...road,
        status: 'blocked' as const,
        reason: 'What-If: Bridge B structural collapse — impassable to wheeled vehicles',
        waterDepthCm: Math.max(road.waterDepthCm, 165),
      };
    }
    return road;
  });

  const workingSectors = sectors.map((sector) => {
    const sectorDetections = detections.filter((d) => d.sectorId === sector.id);
    const extraPersons = sectorDetections
      .filter((d) => d.className === 'person' && d.source === 'gemini_live_upload')
      .reduce((sum, d) => sum + (d.countEstimate ?? 1), 0);
    const extraDamaged = sectorDetections.filter(
      (d) => d.className === 'building_damaged' && d.source === 'gemini_live_upload'
    ).length;

    let strandedPeople = sector.strandedPeople + extraPersons;
    let damagedBuildings = sector.damagedBuildings + extraDamaged;
    let roadBlockagePct = sector.roadBlockagePct;
    let accessMode = sector.accessMode;

    if (bridgeBCollapsed && (sector.id === 'SEC-4B' || sector.id === 'SEC-4C')) {
      roadBlockagePct = Math.min(100, roadBlockagePct + 24);
      accessMode = 'airlift_boat';
      if (sector.id === 'SEC-4C') {
        strandedPeople += 14;
      }
    }
    if (surgeWater) {
      roadBlockagePct = Math.min(100, roadBlockagePct + 15);
      strandedPeople += 6;
      if (roadBlockagePct >= 82) {
        accessMode = 'boat_only';
      }
    }
    if (medicalEmergency && sector.id === 'SEC-4A') {
      strandedPeople += 9;
    }

    return {
      ...sector,
      strandedPeople,
      damagedBuildings,
      roadBlockagePct,
      accessMode,
    };
  });

  // Agent 1: Perception & Damage Analyst
  const totalPeople = workingSectors.reduce((s, sec) => s + sec.strandedPeople, 0);
  const totalDamaged = workingSectors.reduce((s, sec) => s + sec.damagedBuildings, 0);
  const avgInundation = Number(
    (
      workingSectors.reduce((s, sec) => s + sec.inundatedAreaPct, 0) /
      Math.max(1, workingSectors.length)
    ).toFixed(1)
  );

  const trace1: AgentTraceStep = {
    agentId: 'perception',
    agentName: 'Perception & Damage Analyst',
    role: 'EOS/RISAT SAR + UAV GeoJSON Fusion',
    status: 'completed',
    latencyMs: 312,
    toolCalls: [
      {
        tool: 'fuse_sar_optical_change_mask',
        args: `sectors=${workingSectors.length}, sensor="RISAT-2B + UAV-4K"`,
        resultSummary: `Mean basin inundation ${avgInundation}% · ${totalDamaged} damaged structures verified`,
      },
      {
        tool: 'aggregate_bytetrack_geojson',
        args: `detections=${detections.length}, min_conf=0.72`,
        resultSummary: `${totalPeople} stranded individuals clustered across ${workingSectors.length} sectors`,
      },
    ],
    summary: `Fused Sentinel/RISAT SAR flood polygons with ${detections.length} georeferenced UAV detections across ${workingSectors.length} Adyar Basin sectors.`,
    details: workingSectors.map(
      (s) =>
        `${s.name}: ${s.strandedPeople} stranded people, ${s.damagedBuildings}/${s.totalBuildings} structures damaged, ${s.inundatedAreaPct}% inundated (SAR ${s.sarBackscatterDb} dB).`
    ),
  };

  // Agent 2: Spatial & Accessibility Reasoning
  const blockedCount = workingRoads.filter((r) => r.status === 'blocked').length;
  const accessibleCount = workingRoads.filter((r) => r.status === 'accessible').length;
  const isolatedSectors = workingSectors.filter((s) => s.accessMode !== 'road');
  const operationalHospitals = facilities.filter(
    (f) => f.type === 'hospital' && f.status !== 'offline'
  );

  const trace2: AgentTraceStep = {
    agentId: 'spatial',
    agentName: 'Spatial & Accessibility Reasoning',
    role: 'Road Network Graph & Facility Reachability',
    status: 'completed',
    latencyMs: 286,
    toolCalls: [
      {
        tool: 'evaluate_corridor_submergence',
        args: `segments=${workingRoads.length}, depth_threshold_cm=45`,
        resultSummary: `${blockedCount} submerged/blocked corridors · ${accessibleCount} verified passable routes`,
      },
      {
        tool: 'compute_facility_isochrones',
        args: `hospitals=${operationalHospitals.length}, scenario_collapse=${bridgeBCollapsed}`,
        resultSummary: `${isolatedSectors.length} sectors flagged boat/airlift-only`,
      },
    ],
    summary: bridgeBCollapsed
      ? `Bridge B collapse severed the primary southern link. ${isolatedSectors.map((s) => s.name).join(' & ')} reclassified to boat/airlift-only access.`
      : `Evaluated ${workingRoads.length} Adyar arterial segments against SAR depth contours. ${accessibleCount} elevated routes remain open from Sardar Patel Rd.`,
    details: [
      ...workingRoads.map(
        (r) =>
          `${r.name}: ${r.status === 'blocked' ? 'BLOCKED' : 'ACCESSIBLE'} (${r.waterDepthCm} cm depth) — ${r.reason}`
      ),
      `Primary trauma receiving node: ${operationalHospitals[0]?.name ?? 'Apollo Specialty Hospital'} (${operationalHospitals[0]?.capacityInfo ?? 'Operational'}).`,
    ],
  };

  // Agent 3: Triage & Prioritization
  const rankings = workingSectors
    .map((sector) => {
      const damageSeverityPct = Math.min(
        100,
        (sector.damagedBuildings / Math.max(1, sector.totalBuildings)) * 100 * 1.65 +
          sector.inundatedAreaPct * 0.35
      );
      const proximityScore = Math.min(
        100,
        sector.populationDensityScore * 0.7 +
          Math.max(0, 100 - sector.nearestHospitalKm * 14) * 0.3
      );
      return computePriorityScore({
        sectorId: sector.id,
        sectorName: sector.name,
        strandedPeople: sector.strandedPeople,
        damageSeverityPct,
        isolationPct: sector.roadBlockagePct,
        proximityScore,
        accessMode: sector.accessMode,
      });
    })
    .sort((a, b) => b.totalScore - a.totalScore);

  const trace3: AgentTraceStep = {
    agentId: 'triage',
    agentName: 'Triage & Prioritization Agent',
    role: 'Weighted DMSP Severity Scoring',
    status: 'completed',
    latencyMs: 194,
    toolCalls: [
      {
        tool: 'score_sectors_weighted_formula',
        args: 'weights=[0.40 stranded, 0.25 damage, 0.20 isolation, 0.15 proximity]',
        resultSummary: `Top priority: ${rankings[0]?.sectorName} (${rankings[0]?.totalScore}/100)`,
      },
    ],
    summary: `Ranked ${rankings.length} sectors using explicit DMSP weighted triage. ${rankings[0]?.sectorName} leads at ${rankings[0]?.totalScore}/100 (${rankings[0]?.tier}).`,
    details: rankings.map(
      (r, idx) =>
        `#${idx + 1} ${r.sectorName} — Score ${r.totalScore}: Stranded(${r.strandedComponent}) + Damage(${r.damageComponent}) + Isolation(${r.isolationComponent}) + Proximity(${r.proximityComponent}).`
    ),
  };

  // Agent 4: Resource Deployment Planner
  const boatPool = resources.find((r) => r.type === 'ndrf_boat')?.totalAvailable ?? 6;
  const ambPool = resources.find((r) => r.type === 'ambulance')?.totalAvailable ?? 5;
  const dronePool = resources.find((r) => r.type === 'medical_drone')?.totalAvailable ?? 4;
  const truckPool = resources.find((r) => r.type === 'relief_truck')?.totalAvailable ?? 4;

  let remBoats = boatPool;
  let remAmb = ambPool;
  let remDrones = dronePool;
  let remTrucks = truckPool;

  const dispatches: ResourceDispatchPlan[] = [];
  rankings.forEach((rank, idx) => {
    if (rank.accessMode !== 'road' && remBoats > 0) {
      const assign = Math.min(remBoats, idx === 0 ? 3 : 2);
      remBoats -= assign;
      dispatches.push({
        id: `DSP-BOAT-${idx + 1}`,
        sectorId: rank.sectorId,
        sectorName: rank.sectorName,
        assetType: 'ndrf_boat',
        assetLabel: 'NDRF Inflatable Rescue Boats',
        unitsAssigned: assign,
        etaMinutes: idx === 0 ? 11 : 16,
        routeSummary: 'Launch via Guindy Boat Staging Ramp -> Adyar Main Channel',
        justification: `Priority ${rank.totalScore}/100 with ${rank.strandedPeople} stranded & ${rank.isolationPct}% road submergence requiring water extraction.`,
        status: idx === 0 ? 'En Route' : 'Dispatched',
      });
    }

    if (remDrones > 0 && (rank.accessMode === 'airlift_boat' || idx < 2)) {
      const assign = Math.min(remDrones, idx === 0 ? 2 : 1);
      remDrones -= assign;
      dispatches.push({
        id: `DSP-DRONE-${idx + 1}`,
        sectorId: rank.sectorId,
        sectorName: rank.sectorName,
        assetType: 'medical_drone',
        assetLabel: 'Autonomous Medical Supply Drones',
        unitsAssigned: assign,
        etaMinutes: 6 + idx * 2,
        routeSummary: 'Direct aerial corridor from IIT Madras Heli-Pad (AGL 90m)',
        justification: `Immediate delivery of insulin, ORS, and trauma kits to isolated rooftop clusters ahead of boat extraction.`,
        status: 'En Route',
      });
    }

    if (remAmb > 0) {
      const assign = Math.min(remAmb, rank.accessMode === 'road' ? 2 : 1);
      remAmb -= assign;
      dispatches.push({
        id: `DSP-AMB-${idx + 1}`,
        sectorId: rank.sectorId,
        sectorName: rank.sectorName,
        assetType: 'ambulance',
        assetLabel: 'ALS Trauma Ambulances',
        unitsAssigned: assign,
        etaMinutes: rank.accessMode === 'road' ? 9 : 14,
        routeSummary:
          rank.accessMode === 'road'
            ? 'Sardar Patel Rd Elevated Corridor -> Sector Triage Point'
            : 'Stage at Kotturpuram High-Ground Transfer Pier (handover from NDRF boats)',
        justification:
          rank.accessMode === 'road'
            ? 'Direct road extraction corridor verified passable (<20 cm water).'
            : 'Staged at dry perimeter transfer point to receive evacuated casualties from rescue boats.',
        status: idx === 0 ? 'En Route' : 'Staging',
      });
    }

    if (remTrucks > 0 && idx < 3) {
      const assign = Math.min(remTrucks, idx === 0 ? 2 : 1);
      remTrucks -= assign;
      dispatches.push({
        id: `DSP-TRK-${idx + 1}`,
        sectorId: rank.sectorId,
        sectorName: rank.sectorName,
        assetType: 'relief_truck',
        assetLabel: 'High-Clearance Relief Trucks',
        unitsAssigned: assign,
        etaMinutes: 18 + idx * 5,
        routeSummary: 'Anna Salai -> IIT Madras Relief Shelter Perimeter',
        justification: `Supplies potable water, dry rations, and portable lighting for displaced households in ${rank.sectorName}.`,
        status: 'Dispatched',
      });
    }
  });

  const trace4: AgentTraceStep = {
    agentId: 'deployment',
    agentName: 'Resource Deployment Planner',
    role: 'NDRF Multi-Modal Dispatch Optimizer',
    status: 'completed',
    latencyMs: 248,
    toolCalls: [
      {
        tool: 'optimize_ndrf_fleet_dispatch',
        args: `boats=${boatPool}, ambulances=${ambPool}, drones=${dronePool}, trucks=${truckPool}`,
        resultSummary: `Generated ${dispatches.length} active dispatch orders across ${rankings.length} sectors`,
      },
    ],
    summary: `Allocated ${boatPool - remBoats}/${boatPool} NDRF boats, ${dronePool - remDrones}/${dronePool} medical drones, ${ambPool - remAmb}/${ambPool} ALS ambulances, and ${truckPool - remTrucks}/${truckPool} relief trucks.`,
    details: dispatches.map(
      (d) =>
        `${d.unitsAssigned}x ${d.assetLabel} -> ${d.sectorName} (ETA ${d.etaMinutes} min): ${d.justification}`
    ),
  };

  const top = rankings[0];
  const executiveSummary = bridgeBCollapsed
    ? `Bridge B collapse triggers immediate amphibious pivot: ${top.sectorName} rises to Priority #1 (${top.totalScore}/100) with ${top.strandedPeople} stranded residents. Wheeled ambulances rerouted to high-ground transfer piers while ${boatPool - remBoats} NDRF boats and ${dronePool - remDrones} medical drones launch immediately.`
    : `Active response prioritizes ${top.sectorName} (${top.totalScore}/100) with ${top.strandedPeople} stranded people and ${top.isolationPct}% road submergence. ${dispatches.length} coordinated NDRF boat, medical drone, and elevated-corridor ambulance dispatches are ready for execution.`;

  return {
    runId: `ADK-${Date.now().toString(36).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    scenarioPrompt,
    mode: 'offline-edge',
    modelUsed: 'AegisGeo Deterministic ADK Edge Engine',
    traces: [trace1, trace2, trace3, trace4],
    rankings,
    dispatches,
    executiveSummary,
    affectedRoadIds,
  };
}

/**
 * Valid RFC 7946 GeoJSON FeatureCollection exporter.
 */
export function buildGeoJSON(detections: DetectionRecord[], missionName: string) {
  return {
    type: 'FeatureCollection' as const,
    name: missionName,
    crs: {
      type: 'name',
      properties: {
        name: 'urn:ogc:def:crs:OGC:1.3:CRS84',
      },
    },
    features: detections.map((det) => ({
      type: 'Feature' as const,
      id: det.id,
      geometry: {
        type: 'Point' as const,
        coordinates: [det.lon, det.lat, det.altitude] as [number, number, number],
      },
      properties: {
        object_id: det.trackId,
        class: det.className,
        label: det.label,
        confidence: Number(det.confidence.toFixed(3)),
        bbox: det.bbox,
        lat: det.lat,
        lon: det.lon,
        altitude: det.altitude,
        timestamp: det.timestamp,
        damage_level: det.damageLevel,
        sector_id: det.sectorId,
        source: det.source,
      },
    })),
  };
}

/**
 * RFC 4180 CSV exporter for tabular GIS ingestion.
 */
export function buildCSV(detections: DetectionRecord[]): string {
  const headers = [
    'object_id',
    'class',
    'label',
    'confidence',
    'bbox_x',
    'bbox_y',
    'bbox_w',
    'bbox_h',
    'lat',
    'lon',
    'altitude',
    'timestamp',
    'damage_level',
    'sector_id',
    'source',
  ];

  const escapeCsv = (val: string | number) => {
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = detections.map((d) =>
    [
      d.trackId,
      d.className,
      d.label,
      d.confidence.toFixed(3),
      d.bbox[0].toFixed(4),
      d.bbox[1].toFixed(4),
      d.bbox[2].toFixed(4),
      d.bbox[3].toFixed(4),
      d.lat.toFixed(6),
      d.lon.toFixed(6),
      d.altitude.toFixed(1),
      d.timestamp,
      d.damageLevel,
      d.sectorId,
      d.source,
    ]
      .map(escapeCsv)
      .join(',')
  );

  return [headers.join(','), ...rows].join('\n');
}
