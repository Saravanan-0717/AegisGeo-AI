import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { CheckCircle2, AlertTriangle, RotateCcw, Sliders, Crosshair } from 'lucide-react';
import { CALIBRATED_GCPS, DEFAULT_CAMERA_INTRINSICS } from '../data/adyarMission';
import { evaluateGCPAccuracy, projectPixelToWGS84 } from '../lib/photogrammetry';

interface AccuracyValidationLabProps {
  onAccuracyChange?: (mpeMeters: number, passesTarget: boolean) => void;
}

export const AccuracyValidationLab: React.FC<AccuracyValidationLabProps> = ({
  onAccuracyChange,
}) => {
  const [altitudeDeltaM, setAltitudeDeltaM] = useState(0);
  const [pitchDeltaDeg, setPitchDeltaDeg] = useState(0);
  const [probeU, setProbeU] = useState(960);
  const [probeV, setProbeV] = useState(640);

  const summary = useMemo(
    () =>
      evaluateGCPAccuracy(
        CALIBRATED_GCPS,
        DEFAULT_CAMERA_INTRINSICS,
        altitudeDeltaM,
        pitchDeltaDeg,
        10.0
      ),
    [altitudeDeltaM, pitchDeltaDeg]
  );

  useEffect(() => {
    onAccuracyChange?.(summary.mpeMeters, summary.passesTarget);
  }, [summary.mpeMeters, summary.passesTarget, onAccuracyChange]);

  const samplePose = CALIBRATED_GCPS[0].telemetry;
  const liveProbe = useMemo(() => {
    return projectPixelToWGS84(
      probeU,
      probeV,
      {
        ...samplePose,
        altitudeM: Math.max(25, samplePose.altitudeM + altitudeDeltaM),
        pitchDeg: Math.max(-89.5, Math.min(-20, samplePose.pitchDeg + pitchDeltaDeg)),
      },
      DEFAULT_CAMERA_INTRINSICS
    );
  }, [probeU, probeV, samplePose, altitudeDeltaM, pitchDeltaDeg]);

  const chartData = summary.results.map((r) => ({
    id: r.gcpId,
    name: r.name,
    error: r.errorMeters,
    status: r.status,
  }));

  const resetCalibration = () => {
    setAltitudeDeltaM(0);
    setPitchDeltaDeg(0);
    setProbeU(960);
    setProbeV(640);
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div
          className={`rounded-xl border p-4 ${
            summary.passesTarget
              ? 'border-emerald-500/40 bg-emerald-500/8'
              : 'border-red-500/40 bg-red-500/8'
          }`}
          data-testid="mpe-kpi-card"
        >
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Mean Positional Error (MPE)</span>
            {summary.passesTarget ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-400" aria-hidden="true" />
            )}
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-mono font-bold text-white tabular-nums">
              {summary.mpeMeters.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-slate-400">m</span>
          </div>
          <div
            className={`mt-1.5 text-xs font-mono font-semibold ${
              summary.passesTarget ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {summary.passesTarget
              ? 'PASSES ≤ 10.0 m DMSP TARGET'
              : 'EXCEEDS 10.0 m TARGET — RECALIBRATE'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div className="text-xs text-slate-400">Root Mean Square Error (RMSE)</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-mono font-bold text-white tabular-nums">
              {summary.rmseMeters.toFixed(2)}
            </span>
            <span className="text-xs font-mono text-slate-400">m</span>
          </div>
          <div className="mt-1.5 text-xs font-mono text-slate-400 tabular-nums">
            Range: {summary.minErrorMeters.toFixed(2)} m – {summary.maxErrorMeters.toFixed(2)} m
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div className="text-xs text-slate-400">Validated Ground Control Points</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-3xl font-mono font-bold text-white tabular-nums">
              {summary.results.filter((r) => r.errorMeters <= 10).length}/{summary.results.length}
            </span>
            <span className="text-xs font-mono text-slate-400">within spec</span>
          </div>
          <div className="mt-1.5 text-xs font-mono text-slate-400">
            Haversine WGS84 Ellipsoid Evaluation
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div className="text-xs text-slate-400">Ray-Ground Probe (u={probeU}, v={probeV})</div>
          <div className="mt-2 text-sm font-mono font-semibold text-cyan-300 tabular-nums">
            {liveProbe.lat.toFixed(5)}°N, {liveProbe.lon.toFixed(5)}°E
          </div>
          <div className="mt-1.5 text-xs font-mono text-slate-400 tabular-nums">
            Slant Ground Range: {liveProbe.groundRangeM.toFixed(1)} m (E {liveProbe.eastM}m, N{' '}
            {liveProbe.northM}m)
          </div>
        </div>
      </div>

      {/* Interactive Sensitivity Sliders + Recharts Error Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Sensitivity & Ray Projection Controls */}
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#0F1623] p-4 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">
                Photogrammetric Error Sensitivity Lab
              </h2>
            </div>
            <button
              type="button"
              onClick={resetCalibration}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Nominal</span>
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="uav-alt-slider" className="text-slate-300 font-medium">
                  UAV Barometric Altitude Bias (ΔH)
                </label>
                <span className="font-mono text-cyan-300 tabular-nums">
                  {altitudeDeltaM >= 0 ? `+${altitudeDeltaM}` : altitudeDeltaM} m
                </span>
              </div>
              <input
                id="uav-alt-slider"
                type="range"
                min={-20}
                max={25}
                step={0.5}
                value={altitudeDeltaM}
                onChange={(e) => setAltitudeDeltaM(Number(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-500 mt-0.5">
                <span>-20 m</span>
                <span>0 m (RTK Nominal)</span>
                <span>+25 m</span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="uav-pitch-slider" className="text-slate-300 font-medium">
                  Gimbal Pitch Calibration Drift (Δθ)
                </label>
                <span className="font-mono text-cyan-300 tabular-nums">
                  {pitchDeltaDeg >= 0 ? `+${pitchDeltaDeg.toFixed(1)}` : pitchDeltaDeg.toFixed(1)}°
                </span>
              </div>
              <input
                id="uav-pitch-slider"
                type="range"
                min={-10}
                max={10}
                step={0.5}
                value={pitchDeltaDeg}
                onChange={(e) => setPitchDeltaDeg(Number(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-500 mt-0.5">
                <span>-10.0°</span>
                <span>0.0° (Calibrated)</span>
                <span>+10.0°</span>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Crosshair className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                <span>Interactive Pixel-to-WGS84 Ray Probe</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="probe-u" className="block text-[11px] text-slate-400 mb-1">
                    Ground Pixel u (px): <span className="font-mono text-slate-200">{probeU}</span>
                  </label>
                  <input
                    id="probe-u"
                    type="range"
                    min={100}
                    max={1820}
                    step={10}
                    value={probeU}
                    onChange={(e) => setProbeU(Number(e.target.value))}
                    className="w-full accent-cyan-500"
                  />
                </div>
                <div>
                  <label htmlFor="probe-v" className="block text-[11px] text-slate-400 mb-1">
                    Ground Pixel v (px): <span className="font-mono text-slate-200">{probeV}</span>
                  </label>
                  <input
                    id="probe-v"
                    type="range"
                    min={120}
                    max={1040}
                    step={10}
                    value={probeV}
                    onChange={(e) => setProbeV(Number(e.target.value))}
                    className="w-full accent-cyan-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Mathematical Formulation Reference */}
          <div className="rounded-lg border border-slate-800 bg-[#0B111D] p-3 text-[11px] font-mono text-slate-300 space-y-1">
            <div className="text-slate-400">Active Photogrammetry Pipeline</div>
            <div>1. r_cam = normalize(K⁻¹ · [u, v, 1]ᵀ)</div>
            <div>2. r_enu = R_z(yaw) · R_x(pitch) · R_z(roll) · r_cam</div>
            <div>3. P_ground = [0, 0, H] + (-H / r_enu.z) · r_enu</div>
            <div>4. Δlat = N / R_earth · Δlon = E / (R_earth · cos φ)</div>
          </div>
        </div>

        {/* Right: Recharts Error Distribution Chart */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0F1623] p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-semibold text-white">
                GCP Positional Error Distribution (Meters)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Haversine error per Ground Control Point against 10.0 m ISRO DMSP accuracy threshold
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              Target ≤ 10.0 m
            </span>
          </div>

          <div className="flex-1 min-h-[280px] w-full">
            <ResponsiveContainer width="100%" height={290}>
              <BarChart data={chartData} margin={{ top: 14, right: 16, left: -12, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis
                  dataKey="id"
                  stroke="#94A3B8"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                />
                <YAxis
                  stroke="#94A3B8"
                  tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  domain={[0, (dataMax: number) => Math.max(14, Math.ceil(dataMax + 2))]}
                  unit="m"
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0B111D',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono, monospace',
                  }}
                  formatter={(value: unknown) => [`${Number(value).toFixed(2)} m`, 'Haversine Error']}
                />
                <ReferenceLine
                  y={10}
                  stroke="#EF4444"
                  strokeDasharray="6 4"
                  strokeWidth={1.8}
                  label={{
                    value: '10m Target',
                    fill: '#FCA5A5',
                    fontSize: 11,
                    position: 'insideTopRight',
                  }}
                />
                <Bar dataKey="error" radius={[4, 4, 0, 0]} maxBarSize={42}>
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={
                        entry.status === 'pass'
                          ? '#10B981'
                          : entry.status === 'warn'
                            ? '#F59E0B'
                            : '#EF4444'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Per-Object Ground Control Point Error Table */}
      <div className="rounded-xl border border-slate-800 bg-[#0F1623] overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <h3 className="text-sm font-semibold text-white">
            Per-GCP Georeferencing Validation Ledger
          </h3>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            fx={DEFAULT_CAMERA_INTRINSICS.fx} · fy={DEFAULT_CAMERA_INTRINSICS.fy} · 1920×1080
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0B111D] text-slate-400">
                <th className="py-2.5 px-4 font-medium">GCP ID</th>
                <th className="py-2.5 px-4 font-medium">Landmark / Sector</th>
                <th className="py-2.5 px-4 font-medium text-right">True WGS84 (Lat, Lon)</th>
                <th className="py-2.5 px-4 font-medium text-right">Projected WGS84 (Lat, Lon)</th>
                <th className="py-2.5 px-4 font-medium text-right">Haversine Error</th>
                <th className="py-2.5 px-4 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-mono">
              {summary.results.map((r) => (
                <tr key={r.gcpId} className="hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 text-cyan-300 font-semibold">{r.gcpId}</td>
                  <td className="py-2.5 px-4 font-sans text-slate-200">
                    {r.name} <span className="text-slate-500">· {r.sectorId}</span>
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-300 tabular-nums">
                    {r.trueLat.toFixed(5)}, {r.trueLon.toFixed(5)}
                  </td>
                  <td className="py-2.5 px-4 text-right text-slate-200 tabular-nums">
                    {r.estLat.toFixed(5)}, {r.estLon.toFixed(5)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-semibold text-white tabular-nums">
                    {r.errorMeters.toFixed(2)} m
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <span
                      className={
                        r.status === 'pass'
                          ? 'text-emerald-400'
                          : r.status === 'warn'
                            ? 'text-amber-400'
                            : 'text-red-400'
                      }
                    >
                      {r.status === 'pass'
                        ? 'PASS'
                        : r.status === 'warn'
                          ? 'MARGINAL'
                          : 'FAIL >10m'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
