import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Cpu,
  Compass,
  Camera,
  Download,
} from 'lucide-react';
import { DEFAULT_CAMERA_INTRINSICS, UAV_FRAMES } from '../data/adyarMission';
import type { DetectionClass, DetectionRecord } from '../types/mission';

interface UavEdgeAnalyticsProps {
  detections: DetectionRecord[];
  activeFrameIndex: number;
  onChangeFrameIndex: (idx: number) => void;
  highlightedDetectionId: string | null;
  onSelectDetection: (det: DetectionRecord) => void;
  compact?: boolean;
  onExportAnnotatedPng?: (dataUrl: string, filename: string) => void;
}

function classColor(cls: DetectionClass): string {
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

export const UavEdgeAnalytics: React.FC<UavEdgeAnalyticsProps> = ({
  detections,
  activeFrameIndex,
  onChangeFrameIndex,
  highlightedDetectionId,
  onSelectDetection,
  compact = false,
  onExportAnnotatedPng,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [tick, setTick] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCache = useRef<Record<string, HTMLImageElement>>({});

  const frame = UAV_FRAMES[activeFrameIndex] ?? UAV_FRAMES[0];

  const frameDetections = useMemo(
    () => detections.filter((d) => d.frameIndex === activeFrameIndex),
    [detections, activeFrameIndex]
  );

  // Playback simulator advancing frames every 3.5 seconds when active
  useEffect(() => {
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isPlaying]);

  useEffect(() => {
    if (!isPlaying || tick === 0 || tick % 4 !== 0) return;
    onChangeFrameIndex((activeFrameIndex + 1) % UAV_FRAMES.length);
  }, [tick, isPlaying, activeFrameIndex, onChangeFrameIndex]);

  // Subtle realistic telemetry oscillation while playing
  const liveAlt = Number((frame.telemetry.altitudeM + Math.sin(tick * 0.9) * 0.4).toFixed(1));
  const livePitch = Number((frame.telemetry.pitchDeg + Math.cos(tick * 0.7) * 0.2).toFixed(1));
  const liveFps = Number((frame.liteRt.fps + Math.sin(tick * 1.1) * 0.6).toFixed(1));
  const liveLatency = Number((1000 / Math.max(1, liveFps)).toFixed(1));

  // Render annotated UAV frame + ByteTrack boxes onto HTML5 Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawScene = (img: HTMLImageElement | null) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, 0, 0, w, h);
      } else {
        ctx.fillStyle = '#0D1524';
        ctx.fillRect(0, 0, w, h);
      }

      // Subtle vignette scrim at top/bottom for telemetry legibility
      const topGrad = ctx.createLinearGradient(0, 0, 0, 76);
      topGrad.addColorStop(0, 'rgba(8, 12, 20, 0.78)');
      topGrad.addColorStop(1, 'rgba(8, 12, 20, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, w, 76);

      // Subtle center gimbal reticle
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 1;
      const cx = w / 2;
      const cy = h / 2;
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy);
      ctx.lineTo(cx - 6, cy);
      ctx.moveTo(cx + 6, cy);
      ctx.lineTo(cx + 18, cy);
      ctx.moveTo(cx, cy - 18);
      ctx.lineTo(cx, cy - 6);
      ctx.moveTo(cx, cy + 6);
      ctx.lineTo(cx, cy + 18);
      ctx.stroke();

      // Draw ByteTrack Bounding Boxes
      frameDetections.forEach((det) => {
        const [nx, ny, nw, nh] = det.bbox;
        const bx = nx * w;
        const by = ny * h;
        const bw = nw * w;
        const bh = nh * h;
        const color = classColor(det.className);
        const isHighlighted = det.id === highlightedDetectionId;

        ctx.save();
        ctx.strokeStyle = isHighlighted ? '#FFFFFF' : color;
        ctx.lineWidth = isHighlighted ? 3.5 : 2.2;
        ctx.fillStyle = isHighlighted ? `${color}38` : `${color}1A`;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeRect(bx, by, bw, bh);

        // Corner ticks for crisp UAV tracking look
        const corner = Math.min(12, bw * 0.25, bh * 0.25);
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(bx, by + corner);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx + corner, by);
        ctx.moveTo(bx + bw - corner, by);
        ctx.lineTo(bx + bw, by);
        ctx.lineTo(bx + bw, by + corner);
        ctx.moveTo(bx, by + bh - corner);
        ctx.lineTo(bx, by + bh);
        ctx.lineTo(bx + corner, by + bh);
        ctx.moveTo(bx + bw - corner, by + bh);
        ctx.lineTo(bx + bw, by + bh);
        ctx.lineTo(bx + bw, by + bh - corner);
        ctx.stroke();

        // Label tag above box
        const tagText = `${det.trackId} · ${det.className} ${(det.confidence * 100).toFixed(0)}%`;
        ctx.font = '600 12px "JetBrains Mono", monospace';
        const textW = ctx.measureText(tagText).width;
        const tagY = Math.max(22, by - 22);
        ctx.fillStyle = 'rgba(8, 12, 20, 0.88)';
        ctx.fillRect(bx, tagY, textW + 12, 20);
        ctx.fillStyle = color;
        ctx.fillRect(bx, tagY, 3, 20);
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(tagText, bx + 7, tagY + 14);
        ctx.restore();
      });

      // Top-left burned-in UAV Telemetry strip
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.fillStyle = '#E2E8F0';
      ctx.fillText(
        `${frame.telemetry.uavId}  ${frame.telemetry.lat.toFixed(5)}N ${frame.telemetry.lon.toFixed(5)}E  ALT ${liveAlt}m  PITCH ${livePitch}°`,
        14,
        24
      );
      ctx.fillStyle = '#22D3EE';
      ctx.fillText(
        `LiteRT INT8 · ${liveFps} FPS (${liveLatency} ms) · ${frame.timecode}`,
        14,
        42
      );
    };

    const cached = imageCache.current[frame.imageUrl];
    if (cached && cached.complete) {
      drawScene(cached);
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.current[frame.imageUrl] = img;
      drawScene(img);
    };
    img.onerror = () => drawScene(null);
    img.src = frame.imageUrl;
  }, [frame, frameDetections, highlightedDetectionId, liveAlt, livePitch, liveFps, liveLatency]);

  const counts = useMemo(() => {
    const people = frameDetections
      .filter((d) => d.className === 'person')
      .reduce((sum, d) => sum + (d.countEstimate ?? 1), 0);
    const damaged = frameDetections.filter((d) => d.className === 'building_damaged').length;
    const vehicles = frameDetections.filter((d) => d.className === 'vehicle').length;
    const floodedRoads = frameDetections.filter((d) => d.className === 'flooded_road').length;
    return { people, damaged, vehicles, floodedRoads };
  }, [frameDetections]);

  const handleCanvasSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const filename = `aegisgeo_uav_${frame.sectorId.toLowerCase()}_annotated.png`;
    if (onExportAnnotatedPng) {
      onExportAnnotatedPng(dataUrl, filename);
    } else {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      a.click();
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-800 bg-[#0F1623] overflow-hidden">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3.5 py-2.5">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-white truncate">
            Edge UAV Feed · {frame.title}
          </h3>
          <p className="text-[11px] font-mono text-slate-400">
            ByteTrack Persistent IDs · Frame {activeFrameIndex + 1}/{UAV_FRAMES.length}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onChangeFrameIndex((activeFrameIndex - 1 + UAV_FRAMES.length) % UAV_FRAMES.length)
            }
            aria-label="Previous UAV frame"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? 'Pause UAV playback' : 'Play UAV playback'}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-cyan-500 px-3 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeFrameIndex((activeFrameIndex + 1) % UAV_FRAMES.length)}
            aria-label="Next UAV frame"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleCanvasSnapshot}
            aria-label="Download annotated UAV frame PNG"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            title="Save annotated PNG"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Annotated HTML5 Canvas */}
      <div className="relative bg-[#070B12]">
        <canvas
          ref={canvasRef}
          width={960}
          height={540}
          data-testid="uav-analytics-canvas"
          className="block w-full aspect-video object-cover"
        />
      </div>

      {/* Real-Time Class Counters */}
      <div className="grid grid-cols-4 divide-x divide-slate-800 border-t border-slate-800 bg-[#0B111D] text-center">
        <div className="py-2 px-1">
          <div className="text-[10px] text-slate-400">People</div>
          <div className="text-sm font-mono font-bold text-red-400 tabular-nums">{counts.people}</div>
        </div>
        <div className="py-2 px-1">
          <div className="text-[10px] text-slate-400">Damaged</div>
          <div className="text-sm font-mono font-bold text-amber-400 tabular-nums">{counts.damaged}</div>
        </div>
        <div className="py-2 px-1">
          <div className="text-[10px] text-slate-400">Vehicles</div>
          <div className="text-sm font-mono font-bold text-sky-400 tabular-nums">{counts.vehicles}</div>
        </div>
        <div className="py-2 px-1">
          <div className="text-[10px] text-slate-400">Flood Rd</div>
          <div className="text-sm font-mono font-bold text-cyan-400 tabular-nums">{counts.floodedRoads}</div>
        </div>
      </div>

      {/* Interactive ByteTrack Object Strip */}
      <div className="border-t border-slate-800 px-3.5 py-2.5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-medium text-slate-400">
            Active ByteTrack Objects ({frameDetections.length})
          </span>
          <span className="text-[11px] font-mono text-slate-500">Click to sync GIS map</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {frameDetections.map((det) => {
            const active = det.id === highlightedDetectionId;
            return (
              <button
                key={det.id}
                type="button"
                onClick={() => onSelectDetection(det)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-mono transition-colors ${
                  active
                    ? 'border-cyan-400 bg-cyan-500/20 text-white'
                    : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: classColor(det.className) }}
                  aria-hidden="true"
                />
                <span>{det.trackId}</span>
                <span className="text-slate-400">{det.className}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Detailed UAV Telemetry & LiteRT Edge Optimization Panel */}
      {!compact && (
        <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-800 border-t border-slate-800 bg-[#0B111D] text-xs">
          <div className="p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-200">
              <Compass className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              <span>UAV GNSS & Gimbal Pose</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] text-slate-300 tabular-nums">
              <span className="text-slate-500">Latitude</span>
              <span className="text-right">{frame.telemetry.lat.toFixed(5)}°N</span>
              <span className="text-slate-500">Longitude</span>
              <span className="text-right">{frame.telemetry.lon.toFixed(5)}°E</span>
              <span className="text-slate-500">Altitude AGL</span>
              <span className="text-right">{liveAlt} m</span>
              <span className="text-slate-500">Roll / Pitch / Yaw</span>
              <span className="text-right">
                {frame.telemetry.rollDeg}° / {livePitch}° / {frame.telemetry.yawDeg}°
              </span>
            </div>
          </div>

          <div className="p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-200">
              <Camera className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              <span>Camera Intrinsics Matrix K</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] text-slate-300 tabular-nums">
              <span className="text-slate-500">Focal Length fx, fy</span>
              <span className="text-right">
                {DEFAULT_CAMERA_INTRINSICS.fx}, {DEFAULT_CAMERA_INTRINSICS.fy} px
              </span>
              <span className="text-slate-500">Principal Point cx, cy</span>
              <span className="text-right">
                {DEFAULT_CAMERA_INTRINSICS.cx}, {DEFAULT_CAMERA_INTRINSICS.cy} px
              </span>
              <span className="text-slate-500">Sensor Resolution</span>
              <span className="text-right">
                {DEFAULT_CAMERA_INTRINSICS.imageWidth}×{DEFAULT_CAMERA_INTRINSICS.imageHeight}
              </span>
              <span className="text-slate-500">GNSS HDOP / Batt</span>
              <span className="text-right">
                {frame.telemetry.gnssHdop} · {frame.telemetry.batteryPct}%
              </span>
            </div>
          </div>

          <div className="p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-200">
              <Cpu className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>LiteRT Edge AI Telemetry</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] text-slate-300 tabular-nums">
              <span className="text-slate-500">Throughput / Latency</span>
              <span className="text-right text-emerald-400">
                {liveFps} FPS · {liveLatency} ms
              </span>
              <span className="text-slate-500">Model Footprint</span>
              <span className="text-right">
                {frame.liteRt.modelSizeMb} MB ({frame.liteRt.quantization.split(' ')[0]})
              </span>
              <span className="text-slate-500">Embedded GPU Load</span>
              <span className="text-right">{frame.liteRt.gpuLoadPct}% Orin Nano</span>
              <span className="text-slate-500">ByteTrack Tracks</span>
              <span className="text-right">{frameDetections.length} locked</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
