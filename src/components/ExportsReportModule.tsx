import React, { useState } from 'react';
import {
  FileJson,
  FileSpreadsheet,
  Image as ImageIcon,
  Printer,
  CheckCircle2,
  Download,
} from 'lucide-react';
import { MISSION_META, UAV_FRAMES } from '../data/adyarMission';
import { buildCSV, buildGeoJSON } from '../lib/triage';
import type {
  AccuracySummary,
  AgentAssessmentResult,
  DetectionClass,
  DetectionRecord,
  MissionLogEntry,
} from '../types/mission';

interface ExportsReportModuleProps {
  detections: DetectionRecord[];
  assessment: AgentAssessmentResult;
  accuracy: AccuracySummary;
  activeFrameIndex: number;
  missionLogs: MissionLogEntry[];
}

function classHex(cls: DetectionClass): string {
  switch (cls) {
    case 'person':
      return '#EF4444';
    case 'building_damaged':
      return '#F59E0B';
    case 'vehicle':
      return '#38BDF8';
    case 'flooded_road':
      return '#06B6D4';
    default:
      return '#10B981';
  }
}

export const ExportsReportModule: React.FC<ExportsReportModuleProps> = ({
  detections,
  assessment,
  accuracy,
  activeFrameIndex,
  missionLogs,
}) => {
  const [lastExportNotice, setLastExportNotice] = useState<string | null>(null);

  const triggerBlobDownload = (content: string, mimeType: string, filename: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setLastExportNotice(`Exported ${filename}`);
  };

  const handleDownloadGeoJSON = () => {
    const geo = buildGeoJSON(detections, MISSION_META.title);
    triggerBlobDownload(
      JSON.stringify(geo, null, 2),
      'application/geo+json',
      'aegisgeo_adyar_sector4b_detections.geojson'
    );
  };

  const handleDownloadCSV = () => {
    const csv = buildCSV(detections);
    triggerBlobDownload(csv, 'text/csv;charset=utf-8', 'aegisgeo_adyar_sector4b_detections.csv');
  };

  const handleDownloadAnnotatedPng = () => {
    const frame = UAV_FRAMES[activeFrameIndex] ?? UAV_FRAMES[0];
    const frameDets = detections.filter((d) => d.frameIndex === activeFrameIndex);
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const finalize = (img: HTMLImageElement | null) => {
      ctx.fillStyle = '#080C14';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (img) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      }

      // Header stamp
      ctx.fillStyle = 'rgba(8, 12, 20, 0.88)';
      ctx.fillRect(0, 0, canvas.width, 52);
      ctx.fillStyle = '#22D3EE';
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.fillText(
        `AEGISGEO AI · ${MISSION_META.id} · ${frame.title} · MPE ${accuracy.mpeMeters.toFixed(2)}m`,
        18,
        24
      );
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '500 12px "JetBrains Mono", monospace';
      ctx.fillText(
        `UAV ${frame.telemetry.uavId}  ${frame.telemetry.lat.toFixed(5)}N ${frame.telemetry.lon.toFixed(5)}E  ALT ${frame.telemetry.altitudeM}m  PITCH ${frame.telemetry.pitchDeg}°  ${frame.timecode}`,
        18,
        43
      );

      // Burned-in bounding boxes + WGS84 coordinates
      frameDets.forEach((det) => {
        const [nx, ny, nw, nh] = det.bbox;
        const bx = nx * canvas.width;
        const by = ny * canvas.height;
        const bw = nw * canvas.width;
        const bh = nh * canvas.height;
        const color = classHex(det.className);

        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.fillStyle = `${color}22`;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);

        const label = `${det.trackId} ${det.className} (${(det.confidence * 100).toFixed(0)}%) | ${det.lat.toFixed(5)}N, ${det.lon.toFixed(5)}E`;
        ctx.font = '600 12px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width;
        const ty = Math.max(58, by - 22);
        ctx.fillStyle = 'rgba(8, 12, 20, 0.92)';
        ctx.fillRect(bx, ty, tw + 12, 20);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(label, bx + 6, ty + 14);
      });

      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `aegisgeo_annotated_${frame.sectorId.toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setLastExportNotice(`Exported aegisgeo_annotated_${frame.sectorId.toLowerCase()}.png`);
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => finalize(img);
    img.onerror = () => finalize(null);
    img.src = frame.imageUrl;
  };

  const handlePrintReport = () => {
    setLastExportNotice('Opened printable Situation Report dialog');
    window.print();
  };

  const handleDownloadHtmlReport = () => {
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>AegisGeo AI Situation Report — ${MISSION_META.title}</title>
<style>
  body { font-family: system-ui, sans-serif; color: #0f172a; max-width: 880px; margin: 32px auto; padding: 0 20px; line-height: 1.5; }
  h1 { font-size: 22px; margin-bottom: 4px; }
  h2 { font-size: 16px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; margin-top: 24px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 10px; }
  th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
  th { background: #f1f5f9; }
  .meta { font-size: 12px; color: #475569; }
</style>
</head>
<body>
  <h1>AegisGeo AI — Operational Situation Report</h1>
  <div class="meta">${MISSION_META.title} · ${MISSION_META.authority} · Generated ${new Date().toISOString()}</div>
  <h2>1. Executive Assessment</h2>
  <p>${assessment.executiveSummary}</p>
  <h2>2. Photogrammetric Accuracy Validation</h2>
  <p>Mean Positional Error (MPE): <strong>${accuracy.mpeMeters.toFixed(2)} m</strong> (RMSE ${accuracy.rmseMeters.toFixed(2)} m) — <strong>${accuracy.passesTarget ? 'PASSES <= 10.0m TARGET' : 'EXCEEDS 10.0m TARGET'}</strong> across ${accuracy.results.length} Ground Control Points.</p>
  <h2>3. Sector Priority Triage</h2>
  <table>
    <thead><tr><th>Rank</th><th>Sector</th><th>Score</th><th>Stranded</th><th>Access Mode</th><th>Tier</th></tr></thead>
    <tbody>
      ${assessment.rankings
        .map(
          (r, i) =>
            `<tr><td>#${i + 1}</td><td>${r.sectorName}</td><td>${r.totalScore.toFixed(1)}</td><td>${r.strandedPeople}</td><td>${r.accessMode}</td><td>${r.tier}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
  <h2>4. NDRF Resource Dispatch Orders</h2>
  <table>
    <thead><tr><th>Asset</th><th>Units</th><th>Target Sector</th><th>ETA</th><th>Status</th><th>Justification</th></tr></thead>
    <tbody>
      ${assessment.dispatches
        .map(
          (d) =>
            `<tr><td>${d.assetLabel}</td><td>${d.unitsAssigned}</td><td>${d.sectorName}</td><td>${d.etaMinutes} min</td><td>${d.status}</td><td>${d.justification}</td></tr>`
        )
        .join('')}
    </tbody>
  </table>
</body>
</html>`;
    triggerBlobDownload(html, 'text/html;charset=utf-8', 'aegisgeo_situation_report.html');
  };

  const geoPreview = JSON.stringify(
    buildGeoJSON(detections.slice(0, 2), MISSION_META.title),
    null,
    2
  );

  return (
    <div className="space-y-6">
      {/* One-Click Export Action Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 no-print">
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div>
            <FileJson className="w-5 h-5 text-cyan-400" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-white">RFC 7946 GeoJSON</h3>
            <p className="mt-1 text-xs text-slate-400">
              FeatureCollection with {detections.length} georeferenced detections (`object_id`, `class`, `bbox`, `lat`, `lon`, `damage_level`).
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadGeoJSON}
            className="mt-4 w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download GeoJSON</span>
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div>
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-white">Tabular Detection CSV</h3>
            <p className="mt-1 text-xs text-slate-400">
              Spreadsheet-ready export of all {detections.length} UAV & Gemini Vision detections with WGS84 coordinates and altitudes.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadCSV}
            className="mt-4 w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download CSV</span>
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div>
            <ImageIcon className="w-5 h-5 text-amber-400" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-white">Annotated UAV Frame (PNG)</h3>
            <p className="mt-1 text-xs text-slate-400">
              High-resolution 1280×720 snapshot with ByteTrack bounding boxes, WGS84 coordinates, and MPE telemetry burned in.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadAnnotatedPng}
            className="mt-4 w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Annotated PNG</span>
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-[#0F1623] p-4">
          <div>
            <Printer className="w-5 h-5 text-sky-400" aria-hidden="true" />
            <h3 className="mt-3 text-sm font-semibold text-white">Printable Situation Report</h3>
            <p className="mt-1 text-xs text-slate-400">
              Executive DMSP SitRep compiling priority zones, MPE validation, and active NDRF dispatch orders.
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={handlePrintReport}
              className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print SitRep</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtmlReport}
              aria-label="Download HTML Situation Report"
              className="min-h-[42px] inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {lastExportNotice && (
        <div
          role="status"
          className="no-print flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{lastExportNotice}</span>
        </div>
      )}

      {/* Printable Executive Situation Report Preview */}
      <section className="print-only-report rounded-xl border border-slate-800 bg-[#0F1623] p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="text-xs font-mono text-cyan-400">
              ISRO DMSP SITUATION REPORT · {MISSION_META.id}
            </div>
            <h2 className="mt-1 text-lg font-bold text-white">{MISSION_META.title}</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {MISSION_META.authority} · {MISSION_META.eventWindow}
            </p>
          </div>
          <div className="text-right font-mono text-xs text-slate-300">
            <div>Run ID: {assessment.runId}</div>
            <div className={accuracy.passesTarget ? 'text-emerald-400' : 'text-red-400'}>
              MPE: {accuracy.mpeMeters.toFixed(2)} m ({accuracy.passesTarget ? 'PASS' : 'FAIL'})
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h3 className="text-xs font-semibold text-white">Executive Assessment & Priority Zones</h3>
            <p className="text-xs leading-relaxed text-slate-300">{assessment.executiveSummary}</p>
            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0B111D] text-slate-400">
                    <th className="py-2 px-3">Sector</th>
                    <th className="py-2 px-3 text-right">Score</th>
                    <th className="py-2 px-3 text-right">Stranded</th>
                    <th className="py-2 px-3 text-right">Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 font-mono">
                  {assessment.rankings.map((r) => (
                    <tr key={r.sectorId}>
                      <td className="py-2 px-3 font-sans text-slate-200">{r.sectorName}</td>
                      <td className="py-2 px-3 text-right text-white font-semibold tabular-nums">
                        {r.totalScore.toFixed(1)}
                      </td>
                      <td className="py-2 px-3 text-right text-red-400 tabular-nums">
                        {r.strandedPeople}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-300">{r.accessMode}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 no-print">
            <h3 className="text-xs font-semibold text-white">
              RFC 7946 GeoJSON Payload Preview (First 2 Features)
            </h3>
            <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-[#080C14] p-3 text-[11px] font-mono text-slate-300">
              {geoPreview}
            </pre>
          </div>
        </div>

        {/* Mission Audit Log */}
        <div className="border-t border-slate-800 pt-4 space-y-2">
          <h3 className="text-xs font-semibold text-white">
            Persisted Mission Activity Log ({missionLogs.length} entries)
          </h3>
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {missionLogs.slice(0, 8).map((entry) => (
              <div
                key={entry.id}
                className="flex items-start justify-between gap-3 text-xs border-b border-slate-800/60 pb-1.5"
              >
                <span className="text-slate-300">
                  <span className="font-mono text-cyan-400 mr-2">[{entry.category}]</span>
                  {entry.message}
                </span>
                <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                  {entry.timestamp.slice(11, 19)} UTC
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
