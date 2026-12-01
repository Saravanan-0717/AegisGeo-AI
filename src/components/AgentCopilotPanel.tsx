import React, { useState } from 'react';
import {
  Play,
  ChevronDown,
  ChevronRight,
  Cpu,
  Route,
  BarChart3,
  Truck,
  CheckCircle2,
  Loader2,
  Terminal,
} from 'lucide-react';
import type { AgentAssessmentResult, ResourceDispatchPlan } from '../types/mission';

interface AgentCopilotPanelProps {
  assessment: AgentAssessmentResult;
  isRunning: boolean;
  activeStepIndex: number;
  onRunAssessment: (scenarioPrompt: string) => void;
  onCycleDispatchStatus: (dispatchId: string) => void;
  compact?: boolean;
}

const WHAT_IF_PRESETS = [
  'Bridge B just collapsed, recalculate rescue deployment',
  'Chembarambakkam dam release adds +1.2m flood surge across Adyar',
  'Apollo Hospital backup generator strained — prioritize medical drones',
];

const AGENT_ICONS = {
  perception: Cpu,
  spatial: Route,
  triage: BarChart3,
  deployment: Truck,
};

export const AgentCopilotPanel: React.FC<AgentCopilotPanelProps> = ({
  assessment,
  isRunning,
  activeStepIndex,
  onRunAssessment,
  onCycleDispatchStatus,
  compact = false,
}) => {
  const [scenarioInput, setScenarioInput] = useState(
    'Bridge B just collapsed, recalculate rescue deployment'
  );
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>('triage');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = scenarioInput.trim();
    if (!cleaned) return;
    onRunAssessment(cleaned);
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-800 bg-[#0F1623] overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            4-Agent Command Copilot (Google ADK Graph)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {assessment.mode === 'live-gemini'
              ? `Live Gemini ADK (${assessment.modelUsed})`
              : 'Deterministic Edge ADK Engine'}{' '}
            · Run {assessment.runId}
          </p>
        </div>
        <span className="text-xs font-mono text-cyan-300">
          {isRunning ? `Step ${activeStepIndex + 1}/4 Running` : '4/4 Agents Complete'}
        </span>
      </div>

      {/* Scenario / What-If Input Form */}
      <form onSubmit={handleSubmit} className="border-b border-slate-800 bg-[#0B111D] p-3.5 space-y-2.5">
        <label htmlFor={compact ? 'whatif-compact' : 'whatif-full'} className="block text-xs font-medium text-slate-300">
          Operational Directive / What-If Scenario
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id={compact ? 'whatif-compact' : 'whatif-full'}
            type="text"
            value={scenarioInput}
            onChange={(e) => setScenarioInput(e.target.value)}
            placeholder="e.g., Bridge B just collapsed, recalculate rescue deployment"
            className="flex-1 min-h-[40px] rounded-lg border border-slate-700 bg-[#080C14] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isRunning || !scenarioInput.trim()}
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {isRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{isRunning ? 'Running Graph...' : 'Run Agentic Assessment'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {WHAT_IF_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setScenarioInput(preset);
                onRunAssessment(preset);
              }}
              className="rounded-md border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200 transition-colors text-left"
            >
              {preset}
            </button>
          ))}
        </div>
      </form>

      {/* Executive Summary Banner */}
      <div className="border-b border-slate-800 px-4 py-3 text-xs leading-relaxed text-slate-200 bg-cyan-500/5">
        <span className="font-semibold text-cyan-300">Assessment Summary: </span>
        {assessment.executiveSummary}
      </div>

      {/* Sequential 4-Agent Execution Trace */}
      <div className="divide-y divide-slate-800">
        {assessment.traces.map((trace, idx) => {
          const Icon = AGENT_ICONS[trace.agentId] ?? Cpu;
          const isStepRunning = isRunning && activeStepIndex === idx;
          const isStepPending = isRunning && activeStepIndex < idx;
          const isExpanded = expandedAgentId === trace.agentId;

          return (
            <div key={trace.agentId} className="bg-[#0F1623]">
              <button
                type="button"
                onClick={() => setExpandedAgentId(isExpanded ? null : trace.agentId)}
                aria-expanded={isExpanded}
                className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs ${
                      isStepRunning
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-300'
                        : isStepPending
                          ? 'border-slate-700 bg-slate-900 text-slate-500'
                          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                    }`}
                  >
                    {isStepRunning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-semibold text-white">
                        {idx + 1}. {trace.agentName}
                      </span>
                      <span className="text-[11px] text-slate-400">{trace.role}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-300 line-clamp-2">{trace.summary}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono text-slate-400">
                  <span className="tabular-nums">{trace.latencyMs} ms</span>
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div className="border-t border-slate-800/70 bg-[#0B111D] px-4 py-3 space-y-2.5 text-xs">
                  {trace.toolCalls.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                        <Terminal className="w-3 h-3 text-cyan-400" aria-hidden="true" />
                        <span>ADK Tool Calls</span>
                      </div>
                      {trace.toolCalls.map((tc, tIdx) => (
                        <div
                          key={`${tc.tool}-${tIdx}`}
                          className="rounded-md border border-slate-800 bg-[#080C14] p-2 font-mono text-[11px]"
                        >
                          <div className="text-cyan-300">
                            {tc.tool}({tc.args})
                          </div>
                          <div className="text-emerald-400 mt-0.5">→ {tc.resultSummary}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  <ul className="space-y-1 text-slate-300 list-disc list-inside">
                    {trace.details.map((line, lIdx) => (
                      <li key={lIdx}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Explicit Weighted Triage Formula & Sector Priority Ranking */}
      <div className="border-t border-slate-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-white">
            Sector Priority Triage Matrix
          </h3>
          <span className="font-mono text-[11px] text-slate-400">
            Score = 0.40(Stranded) + 0.25(Damage) + 0.20(Isolation) + 0.15(Proximity)
          </span>
        </div>

        <div className="space-y-2">
          {assessment.rankings.map((rank, idx) => (
            <div
              key={rank.sectorId}
              className="rounded-lg border border-slate-800 bg-[#0B111D] p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-mono text-cyan-400 mr-2">#{idx + 1}</span>
                  <span className="font-semibold text-white">{rank.sectorName}</span>
                  <span className="ml-2 font-mono text-[11px] text-slate-400">
                    · {rank.accessMode === 'airlift_boat' ? 'Boat + Airlift Only' : rank.accessMode === 'boat_only' ? 'Boat Only' : 'Road Passable'}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono">
                  <span
                    className={
                      rank.tier === 'Critical'
                        ? 'text-red-400'
                        : rank.tier === 'High'
                          ? 'text-amber-400'
                          : 'text-cyan-300'
                    }
                  >
                    {rank.tier}
                  </span>
                  <span className="text-sm font-bold text-white tabular-nums">
                    {rank.totalScore.toFixed(1)}
                  </span>
                </div>
              </div>

              {/* Stacked Formula Weight Bar */}
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  style={{ width: `${rank.strandedComponent}%` }}
                  className="bg-red-500"
                  title={`Stranded People (0.40): ${rank.strandedComponent}`}
                />
                <div
                  style={{ width: `${rank.damageComponent}%` }}
                  className="bg-amber-500"
                  title={`Damage Severity (0.25): ${rank.damageComponent}`}
                />
                <div
                  style={{ width: `${rank.isolationComponent}%` }}
                  className="bg-cyan-500"
                  title={`Isolation/Blockage (0.20): ${rank.isolationComponent}`}
                />
                <div
                  style={{ width: `${rank.proximityComponent}%` }}
                  className="bg-emerald-500"
                  title={`Population/Facility Proximity (0.15): ${rank.proximityComponent}`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-400 tabular-nums">
                <span>Stranded: {rank.strandedComponent} ({rank.strandedPeople} ppl)</span>
                <span>Damage: {rank.damageComponent}</span>
                <span>Isolation: {rank.isolationComponent}</span>
                <span>Proximity: {rank.proximityComponent}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Resource Deployment Dispatch Table */}
      {!compact && (
        <div className="border-t border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-white">
              Active NDRF Resource Deployment Plan ({assessment.dispatches.length} Orders)
            </h3>
            <span className="text-[11px] text-slate-400">
              Click status to update field dispatch (auto-persisted)
            </span>
          </div>

          <div className="space-y-2">
            {assessment.dispatches.map((dsp: ResourceDispatchPlan) => (
              <div
                key={dsp.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0B111D] p-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-cyan-300 font-semibold">
                      {dsp.unitsAssigned}× {dsp.assetLabel}
                    </span>
                    <span className="text-slate-500">→</span>
                    <span className="font-semibold text-white">{dsp.sectorName}</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      · ETA {dsp.etaMinutes} min
                    </span>
                  </div>
                  <p className="text-slate-300">{dsp.justification}</p>
                  <p className="font-mono text-[11px] text-slate-500">{dsp.routeSummary}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onCycleDispatchStatus(dsp.id)}
                  className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-mono font-medium shrink-0 transition-colors ${
                    dsp.status === 'En Route'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                      : dsp.status === 'Dispatched'
                        ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25'
                        : 'border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{dsp.status}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
