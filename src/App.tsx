import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Map,
  ScanEye,
  Radio,
  Crosshair,
  Bot,
  FileDown,
  Monitor,
  Smartphone,
  WifiOff,
  Database,
  Shield,
} from 'lucide-react';
import {
  CALIBRATED_GCPS,
  CRITICAL_FACILITIES,
  DEFAULT_CAMERA_INTRINSICS,
  INITIAL_DETECTIONS,
  INITIAL_RESOURCES,
  INITIAL_ROADS,
  INITIAL_SECTORS,
  MISSION_META,
} from './data/adyarMission';
import { evaluateGCPAccuracy } from './lib/photogrammetry';
import { runDeterministicAgentGraph } from './lib/triage';
import { loadLocalMissionState, saveMissionState, type SyncMetadata } from './lib/persistence';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { PWAInstallButton } from './components/PWAInstallButton';
import { InteractiveGisMap } from './components/InteractiveGisMap';
import { UavEdgeAnalytics } from './components/UavEdgeAnalytics';
import { SatelliteVisionModule } from './components/SatelliteVisionModule';
import { AccuracyValidationLab } from './components/AccuracyValidationLab';
import { AgentCopilotPanel } from './components/AgentCopilotPanel';
import { ExportsReportModule } from './components/ExportsReportModule';
import type {
  AgentAssessmentResult,
  DetectionRecord,
  MapLayerVisibility,
  MissionLogEntry,
  RoadSegment,
} from './types/mission';

type NavTab = 'overview' | 'detect' | 'uav' | 'accuracy' | 'agents' | 'export';

export default function App() {
  const isOnline = useOnlineStatus();

  // Viewport detection + manual Desktop/Mobile preview toggle for evaluators
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const [viewModeOverride, setViewModeOverride] = useState<'auto' | 'desktop' | 'mobile'>('auto');

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isMobileExperience =
    viewModeOverride === 'mobile' || (viewModeOverride === 'auto' && viewportWidth < 1024);
  const isPreviewingMobileOnDesktop = viewModeOverride === 'mobile' && viewportWidth >= 1024;

  // Navigation tab
  const [activeTab, setActiveTab] = useState<NavTab>('overview');

  // Server capability health
  const [geminiConfigured, setGeminiConfigured] = useState(false);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setGeminiConfigured(Boolean(data.geminiConfigured));
        }
      })
      .catch(() => {
        setGeminiConfigured(false);
      });
  }, []);

  // Mission State (loaded from offline localStorage cache if available)
  const initialPersisted = useMemo(() => loadLocalMissionState(), []);

  const [detections, setDetections] = useState<DetectionRecord[]>(
    () => initialPersisted?.detections ?? INITIAL_DETECTIONS
  );
  const [roads, setRoads] = useState<RoadSegment[]>(INITIAL_ROADS);
  const [activeFrameIndex, setActiveFrameIndex] = useState(0);
  const [selectedDetectionId, setSelectedDetectionId] = useState<string | null>(null);
  const [layers, setLayers] = useState<MapLayerVisibility>({
    satelliteOptical: true,
    sarFloodMask: true,
    openBuildings: true,
    uavDetections: true,
    criticalFacilities: true,
    routes: true,
  });

  const [assessment, setAssessment] = useState<AgentAssessmentResult>(() => {
    if (initialPersisted?.lastAssessment) return initialPersisted.lastAssessment;
    return runDeterministicAgentGraph(
      INITIAL_SECTORS,
      INITIAL_DETECTIONS,
      INITIAL_ROADS,
      CRITICAL_FACILITIES,
      INITIAL_RESOURCES,
      'Baseline multi-source flood assessment for Adyar Basin Sector 4B, Chennai'
    );
  });

  const [isAgentsRunning, setIsAgentsRunning] = useState(false);
  const [agentStepIndex, setAgentStepIndex] = useState(3);
  const [missionLogs, setMissionLogs] = useState<MissionLogEntry[]>(
    () =>
      initialPersisted?.missionLogs ?? [
        {
          id: 'LOG-INIT-1',
          timestamp: '2026-11-30T02:44:22Z',
          category: 'sync',
          message:
            'Pre-loaded ISRO DMSP mission: Adyar Basin Flash Flood — Sector 4B, Chennai (14 UAV ByteTrack detections, 8 calibrated GCPs).',
        },
        {
          id: 'LOG-INIT-2',
          timestamp: '2026-11-30T02:46:10Z',
          category: 'agents',
          message:
            '4-Agent ADK baseline triage completed. Sector 4B Kotturpuram ranked #1 Critical priority.',
        },
      ]
  );
  const [syncMeta, setSyncMeta] = useState<SyncMetadata>({
    backend: 'Local Offline Cache + Server Sync',
    lastSyncedAt: new Date().toISOString(),
    pendingSync: false,
  });

  const baselineAccuracy = useMemo(
    () => evaluateGCPAccuracy(CALIBRATED_GCPS, DEFAULT_CAMERA_INTRINSICS, 0, 0, 10.0),
    []
  );
  const [liveMpe, setLiveMpe] = useState<{ mpe: number; pass: boolean }>({
    mpe: baselineAccuracy.mpeMeters,
    pass: baselineAccuracy.passesTarget,
  });

  // Auto-persist mission logs, detections, and dispatches (Firebase-ready + offline localStorage)
  useEffect(() => {
    void saveMissionState(
      {
        detections,
        dispatches: assessment.dispatches,
        lastAssessment: assessment,
        missionLogs,
        updatedAt: new Date().toISOString(),
      },
      isOnline
    ).then(setSyncMeta);
  }, [detections, assessment, missionLogs, isOnline]);

  const appendLog = useCallback((category: MissionLogEntry['category'], message: string) => {
    setMissionLogs((prev) => [
      {
        id: `LOG-${Date.now().toString(36)}`,
        timestamp: new Date().toISOString(),
        category,
        message,
      },
      ...prev.slice(0, 24),
    ]);
  }, []);

  const handleToggleLayer = useCallback((key: keyof MapLayerVisibility) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleJumpToUavDetection = useCallback(
    (det: DetectionRecord) => {
      setActiveFrameIndex(det.frameIndex);
      setSelectedDetectionId(det.id);
      if (isMobileExperience) {
        setActiveTab('uav');
      } else if (activeTab !== 'overview' && activeTab !== 'uav') {
        setActiveTab('uav');
      }
      appendLog('vision', `Synced UAV feed to ${det.trackId} (${det.label}) on Frame ${det.frameIndex + 1}.`);
    },
    [isMobileExperience, activeTab, appendLog]
  );

  const handleAddLiveDetections = useCallback(
    (newDets: DetectionRecord[], summary: string) => {
      setDetections((prev) => [...newDets, ...prev]);
      if (newDets[0]) {
        setSelectedDetectionId(newDets[0].id);
      }
      appendLog(
        'vision',
        `Pinned ${newDets.length} georeferenced vision detections to GIS Map. ${summary}`
      );
    },
    [appendLog]
  );

  const handleRunAgentAssessment = useCallback(
    async (scenarioPrompt: string) => {
      setIsAgentsRunning(true);
      setAgentStepIndex(0);

      // Animate sequential 4-agent execution steps smoothly
      const stepTimers = [
        window.setTimeout(() => setAgentStepIndex(1), 240),
        window.setTimeout(() => setAgentStepIndex(2), 480),
        window.setTimeout(() => setAgentStepIndex(3), 720),
      ];

      let result: AgentAssessmentResult | null = null;

      if (isOnline && geminiConfigured) {
        try {
          const resp = await fetch('/api/agents/assess', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              scenarioPrompt,
              sectors: INITIAL_SECTORS,
              roads: INITIAL_ROADS,
              facilities: CRITICAL_FACILITIES,
              resources: INITIAL_RESOURCES,
              detectionCount: detections.length,
            }),
          });
          if (resp.ok) {
            const parsed = (await resp.json()) as AgentAssessmentResult;
            if (parsed.traces?.length === 4 && parsed.rankings?.length > 0) {
              result = parsed;
            }
          }
        } catch {
          result = null;
        }
      }

      if (!result) {
        result = runDeterministicAgentGraph(
          INITIAL_SECTORS,
          detections,
          INITIAL_ROADS,
          CRITICAL_FACILITIES,
          INITIAL_RESOURCES,
          scenarioPrompt
        );
      }

      // Let visual step animation finish cleanly
      await new Promise((r) => window.setTimeout(r, 850));
      stepTimers.forEach((id) => window.clearTimeout(id));

      setAssessment(result);
      if (result.affectedRoadIds && result.affectedRoadIds.length > 0) {
        setRoads(
          INITIAL_ROADS.map((rd) =>
            result!.affectedRoadIds!.includes(rd.id)
              ? {
                  ...rd,
                  status: 'blocked',
                  reason: `Scenario impact: ${scenarioPrompt}`,
                  waterDepthCm: Math.max(rd.waterDepthCm, 165),
                }
              : rd
          )
        );
      } else {
        setRoads(INITIAL_ROADS);
      }

      setIsAgentsRunning(false);
      appendLog(
        'agents',
        `Executed 4-Agent ADK graph (${result.mode}) for "${scenarioPrompt}". Top sector: ${result.rankings[0]?.sectorName} (${result.rankings[0]?.totalScore}).`
      );
    },
    [isOnline, geminiConfigured, detections, appendLog]
  );

  const handleCycleDispatchStatus = useCallback(
    (dispatchId: string) => {
      const order: Array<'Staging' | 'Dispatched' | 'En Route'> = [
        'Staging',
        'Dispatched',
        'En Route',
      ];
      setAssessment((prev) => ({
        ...prev,
        dispatches: prev.dispatches.map((d) => {
          if (d.id !== dispatchId) return d;
          const next = order[(order.indexOf(d.status) + 1) % order.length];
          appendLog('dispatch', `Updated ${d.assetLabel} (${d.sectorName}) status → ${next}.`);
          return { ...d, status: next };
        }),
      }));
    },
    [appendLog]
  );

  const handleAccuracyChange = useCallback((mpe: number, pass: boolean) => {
    setLiveMpe((prev) => (prev.mpe === mpe && prev.pass === pass ? prev : { mpe, pass }));
  }, []);

  const totalStranded = useMemo(
    () => assessment.rankings.reduce((sum, r) => sum + r.strandedPeople, 0),
    [assessment.rankings]
  );

  const desktopNavItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Command Center', icon: Map },
    { id: 'detect', label: 'Satellite & Vision', icon: ScanEye },
    { id: 'uav', label: 'Edge UAV Feed', icon: Radio },
    { id: 'accuracy', label: 'Accuracy Lab', icon: Crosshair },
    { id: 'agents', label: 'Agent Copilot', icon: Bot },
    { id: 'export', label: 'Exports & SitRep', icon: FileDown },
  ];

  // Exact 5 mobile bottom tabs requested by prompt: Map, Detect, Agents, Accuracy, Export
  const mobileNavItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Map', icon: Map },
    { id: 'detect', label: 'Detect', icon: ScanEye },
    { id: 'agents', label: 'Agents', icon: Bot },
    { id: 'accuracy', label: 'Accuracy', icon: Crosshair },
    { id: 'export', label: 'Export', icon: FileDown },
  ];

  const renderMainContent = () => {
    if (activeTab === 'overview') {
      if (isMobileExperience) {
        return (
          <div className="space-y-3">
            {/* Compact KPI Strip for Field Responders */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-800 bg-[#0F1623] px-2.5 py-2">
                <div className="text-[10px] text-slate-400">Stranded</div>
                <div className="text-base font-mono font-bold text-red-400 tabular-nums">
                  {totalStranded}
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0F1623] px-2.5 py-2">
                <div className="text-[10px] text-slate-400">MPE Target</div>
                <div
                  className={`text-base font-mono font-bold tabular-nums ${
                    liveMpe.pass ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {liveMpe.mpe.toFixed(2)}m
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#0F1623] px-2.5 py-2">
                <div className="text-[10px] text-slate-400">Top Sector</div>
                <div className="text-base font-mono font-bold text-cyan-300 tabular-nums">
                  {assessment.rankings[0]?.sectorId}
                </div>
              </div>
            </div>

            {/* Full-screen Map with Collapsible Bottom Sheet */}
            <InteractiveGisMap
              detections={detections}
              facilities={CRITICAL_FACILITIES}
              roads={roads}
              sectors={INITIAL_SECTORS}
              layers={layers}
              onToggleLayer={handleToggleLayer}
              selectedDetectionId={selectedDetectionId}
              onSelectDetection={(d) => setSelectedDetectionId(d?.id ?? null)}
              onJumpToUavDetection={handleJumpToUavDetection}
              isMobileMode
              heightClass="h-[520px]"
            />

            {/* Quick UAV Feed Card underneath Map on Mobile */}
            <UavEdgeAnalytics
              detections={detections}
              activeFrameIndex={activeFrameIndex}
              onChangeFrameIndex={setActiveFrameIndex}
              highlightedDetectionId={selectedDetectionId}
              onSelectDetection={(d) => setSelectedDetectionId(d.id)}
              compact
            />
          </div>
        );
      }

      // Desktop Command Center Multi-Pane Split View
      return (
        <div className="space-y-4">
          {/* Mission Executive KPI Ribbon */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border border-slate-800 bg-[#0F1623] px-4 py-3">
              <div className="text-xs text-slate-400">Active Mission Sector</div>
              <div className="mt-1 text-sm font-semibold text-white truncate">
                Adyar Basin · Sector 4B
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                13.0124°N, 80.2418°E
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0F1623] px-4 py-3">
              <div className="text-xs text-slate-400">Stranded Civilians</div>
              <div className="mt-1 text-xl font-mono font-bold text-red-400 tabular-nums">
                {totalStranded}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {detections.length} georeferenced detections
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0F1623] px-4 py-3">
              <div className="text-xs text-slate-400">SAR Inundated Area</div>
              <div className="mt-1 text-xl font-mono font-bold text-cyan-400 tabular-nums">
                64.8%
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                RISAT-2B · 67 damaged bldgs
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0F1623] px-4 py-3">
              <div className="text-xs text-slate-400">Georeferencing MPE</div>
              <div
                className={`mt-1 text-xl font-mono font-bold tabular-nums ${
                  liveMpe.pass ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {liveMpe.mpe.toFixed(2)} m
              </div>
              <div className="text-[11px] font-mono text-emerald-400 mt-0.5">
                {liveMpe.pass ? 'PASSES ≤ 10m TARGET' : 'EXCEEDS 10m'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0F1623] px-4 py-3">
              <div className="text-xs text-slate-400">Priority #1 Dispatch</div>
              <div className="mt-1 text-sm font-semibold text-amber-300 truncate">
                {assessment.rankings[0]?.sectorName}
              </div>
              <div className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                Score {assessment.rankings[0]?.totalScore.toFixed(1)}/100 · {assessment.dispatches.length} orders
              </div>
            </div>
          </div>

          {/* Multi-Pane Split: GIS Map + Synced Annotated UAV Feed (left 7 cols) & 4-Agent Copilot (right 5 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            <div className="xl:col-span-7 space-y-4">
              <InteractiveGisMap
                detections={detections}
                facilities={CRITICAL_FACILITIES}
                roads={roads}
                sectors={INITIAL_SECTORS}
                layers={layers}
                onToggleLayer={handleToggleLayer}
                selectedDetectionId={selectedDetectionId}
                onSelectDetection={(d) => setSelectedDetectionId(d?.id ?? null)}
                onJumpToUavDetection={handleJumpToUavDetection}
                heightClass="h-[460px]"
              />

              <UavEdgeAnalytics
                detections={detections}
                activeFrameIndex={activeFrameIndex}
                onChangeFrameIndex={setActiveFrameIndex}
                highlightedDetectionId={selectedDetectionId}
                onSelectDetection={(d) => setSelectedDetectionId(d.id)}
              />
            </div>

            <div className="xl:col-span-5">
              <AgentCopilotPanel
                assessment={assessment}
                isRunning={isAgentsRunning}
                activeStepIndex={agentStepIndex}
                onRunAssessment={handleRunAgentAssessment}
                onCycleDispatchStatus={handleCycleDispatchStatus}
                compact
              />
            </div>
          </div>
        </div>
      );
    }

    if (activeTab === 'detect') {
      return (
        <SatelliteVisionModule
          geminiConfigured={geminiConfigured && isOnline}
          onAddDetections={handleAddLiveDetections}
        />
      );
    }

    if (activeTab === 'uav') {
      return (
        <div className="space-y-5">
          <UavEdgeAnalytics
            detections={detections}
            activeFrameIndex={activeFrameIndex}
            onChangeFrameIndex={setActiveFrameIndex}
            highlightedDetectionId={selectedDetectionId}
            onSelectDetection={(d) => setSelectedDetectionId(d.id)}
          />
          <InteractiveGisMap
            detections={detections}
            facilities={CRITICAL_FACILITIES}
            roads={roads}
            sectors={INITIAL_SECTORS}
            layers={layers}
            onToggleLayer={handleToggleLayer}
            selectedDetectionId={selectedDetectionId}
            onSelectDetection={(d) => setSelectedDetectionId(d?.id ?? null)}
            onJumpToUavDetection={handleJumpToUavDetection}
            isMobileMode={isMobileExperience}
            heightClass={isMobileExperience ? 'h-[360px]' : 'h-[400px]'}
          />
        </div>
      );
    }

    if (activeTab === 'accuracy') {
      return <AccuracyValidationLab onAccuracyChange={handleAccuracyChange} />;
    }

    if (activeTab === 'agents') {
      return (
        <AgentCopilotPanel
          assessment={assessment}
          isRunning={isAgentsRunning}
          activeStepIndex={agentStepIndex}
          onRunAssessment={handleRunAgentAssessment}
          onCycleDispatchStatus={handleCycleDispatchStatus}
        />
      );
    }

    return (
      <ExportsReportModule
        detections={detections}
        assessment={assessment}
        accuracy={baselineAccuracy}
        activeFrameIndex={activeFrameIndex}
        missionLogs={missionLogs}
      />
    );
  };

  // Mobile Field Responder Shell (either genuine <1024px viewport or desktop Mobile App View preview)
  if (isMobileExperience) {
    return (
      <div className={isPreviewingMobileOnDesktop ? 'min-h-screen bg-[#05080F] py-6 px-4 flex flex-col items-center' : 'min-h-screen bg-[#080C14]'}>
        {isPreviewingMobileOnDesktop && (
          <div className="no-print mb-4 flex items-center justify-between gap-4 w-full max-w-[430px] rounded-xl border border-slate-800 bg-[#0F1623] px-4 py-2.5 text-xs">
            <span className="text-slate-300">
              Previewing <strong className="text-white">Mobile Field Responder PWA</strong>
            </span>
            <button
              type="button"
              onClick={() => setViewModeOverride('desktop')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Desktop Command View</span>
            </button>
          </div>
        )}

        <div
          className={
            isPreviewingMobileOnDesktop
              ? 'relative flex flex-col w-full max-w-[420px] h-[820px] overflow-hidden rounded-[28px] border-2 border-slate-700 bg-[#080C14] shadow-2xl'
              : 'relative flex flex-col min-h-screen bg-[#080C14]'
          }
        >
          {/* Compact Mobile Top Bar (52px) */}
          <header className="no-print sticky top-0 z-30 flex h-[52px] items-center justify-between gap-2 border-b border-slate-800 bg-[#0F1623]/95 px-3.5 backdrop-blur-md shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Shield className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
              <span className="font-display text-sm font-bold text-white whitespace-nowrap">
                AegisGeo AI
              </span>
              <span className="text-[11px] font-mono text-slate-400 truncate">
                · {geminiConfigured && isOnline ? 'Live' : 'Edge'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <PWAInstallButton compact />
            </div>
          </header>

          {!isOnline && (
            <div className="no-print flex items-center justify-center gap-2 bg-amber-500/15 border-b border-amber-500/30 px-3 py-1.5 text-[11px] text-amber-200">
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Offline Edge Mode — Cached mission state active</span>
            </div>
          )}

          {/* Mobile Scrollable Main Content */}
          <main
            className={`flex-1 overflow-y-auto px-3.5 pt-3.5 ${
              isPreviewingMobileOnDesktop ? 'pb-4' : 'pb-20'
            }`}
          >
            <div className="mb-3 text-[11px] text-slate-400 truncate">
              {MISSION_META.title}
            </div>
            {renderMainContent()}
          </main>

          {/* Fixed Mobile Bottom Tab Bar (60px — total sticky = 112px <= 15% cap) */}
          <nav
            aria-label="Field Responder Navigation"
            className={`no-print z-40 grid grid-cols-5 h-[60px] border-t border-slate-800 bg-[#0F1623]/95 backdrop-blur-md shrink-0 ${
              isPreviewingMobileOnDesktop ? 'relative' : 'fixed bottom-0 left-0 right-0'
            }`}
          >
            {mobileNavItems.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id || (item.id === 'overview' && activeTab === 'uav');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center justify-center min-h-[44px] gap-1 text-[10px] font-medium transition-colors ${
                    active ? 'text-cyan-400' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    );
  }

  // Desktop Command Center Experience (>= 1024px)
  return (
    <div className="flex min-h-screen bg-[#080C14] text-slate-100">
      {/* Persistent Left Navigation Sidebar */}
      <aside className="no-print hidden lg:flex w-[236px] shrink-0 flex-col border-r border-slate-800/90 bg-[#0B111D]">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-800/90 px-4">
          <img
            src="/icon.svg"
            alt="AegisGeo AI emblem"
            className="h-7 w-7 rounded-md shrink-0"
          />
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            AegisGeo AI
          </span>
        </div>

        <nav aria-label="Command Center Navigation" className="flex-1 p-3 space-y-1">
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex w-full min-h-[42px] items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-200 border border-cyan-500/35'
                    : 'text-slate-400 border border-transparent hover:bg-slate-800/60 hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Mission Persistence & Ecosystem Footnote */}
        <div className="border-t border-slate-800/90 p-3.5 space-y-2 text-[11px] text-slate-400">
          <div className="font-medium text-slate-200">ISRO DMSP Aligned</div>
          <div className="flex items-center gap-1.5 font-mono text-[10px]">
            <Database className="w-3.5 h-3.5 text-cyan-400 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {syncMeta.pendingSync ? 'Offline Cache Queued' : 'Firestore-Ready Synced'}
            </span>
          </div>
          <div className="font-mono text-[10px] text-slate-500">
            Mode:{' '}
            <span className={geminiConfigured && isOnline ? 'text-emerald-400' : 'text-amber-400'}>
              {geminiConfigured && isOnline ? 'Live Gemini API' : 'Offline Edge Mode'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Command Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Command Header Bar */}
        <header className="no-print sticky top-0 z-30 flex min-h-[60px] items-center justify-between gap-4 border-b border-slate-800/90 bg-[#0F1623]/95 px-5 py-2 backdrop-blur-md">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-white leading-tight truncate">
              {MISSION_META.title}
            </h1>
            <p className="mt-0.5 text-[11px] text-slate-400 leading-tight whitespace-nowrap overflow-hidden text-ellipsis">
              Powered by Gemini API • Google ADK • Google Maps • Earth AI • LiteRT • Firebase
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className={`hidden md:inline-flex items-center text-xs font-mono whitespace-nowrap px-1.5 py-1 ${
                geminiConfigured && isOnline ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {geminiConfigured && isOnline ? '● Live Gemini API' : '● Offline Edge Mode'}
            </span>

            {/* Desktop / Mobile App View Quick-Toggle */}
            <div
              role="group"
              aria-label="Viewport Experience Switcher"
              className="inline-flex items-center rounded-lg border border-slate-700 bg-[#080C14] p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewModeOverride('desktop')}
                aria-label="Desktop Command View"
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-white whitespace-nowrap"
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setViewModeOverride('mobile')}
                aria-label="Mobile Field App View"
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-slate-400 hover:text-white whitespace-nowrap transition-colors"
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mobile App</span>
              </button>
            </div>

            <PWAInstallButton />
          </div>
        </header>

        {!isOnline && (
          <div className="no-print flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-5 py-2 text-xs text-amber-200">
            <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Disconnected Disaster Zone — Running fully offline from cached mission data and deterministic Edge ADK models.
            </span>
          </div>
        )}

        {/* Primary Workspace Viewport */}
        <main className="flex-1 p-5 overflow-x-hidden">{renderMainContent()}</main>
      </div>
    </div>
  );
}
