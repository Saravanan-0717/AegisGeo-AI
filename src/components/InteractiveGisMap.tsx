import React, { useMemo, useRef, useState } from 'react';
import {
  Layers,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Navigation,
  Crosshair,
  Building2,
  Car,
  UserRound,
  Waves,
  Hospital,
  ChevronUp,
  ChevronDown,
  X,
} from 'lucide-react';
import {
  MISSION_ASSETS,
  MISSION_META,
  OPEN_BUILDING_FOOTPRINTS,
  SAR_FLOOD_POLYGONS,
} from '../data/adyarMission';
import type {
  CriticalFacility,
  DetectionClass,
  DetectionRecord,
  MapLayerVisibility,
  RoadSegment,
  SectorSummary,
} from '../types/mission';

interface InteractiveGisMapProps {
  detections: DetectionRecord[];
  facilities: CriticalFacility[];
  roads: RoadSegment[];
  sectors: SectorSummary[];
  layers: MapLayerVisibility;
  onToggleLayer: (key: keyof MapLayerVisibility) => void;
  selectedDetectionId: string | null;
  onSelectDetection: (det: DetectionRecord | null) => void;
  onJumpToUavDetection: (det: DetectionRecord) => void;
  isMobileMode?: boolean;
  heightClass?: string;
}

const VIEWBOX_W = 1000;
const VIEWBOX_H = 640;

function projectLatLonToSvg(lat: number, lon: number): { x: number; y: number } {
  const { minLat, maxLat, minLon, maxLon } = MISSION_META.bounds;
  const x = ((lon - minLon) / (maxLon - minLon)) * VIEWBOX_W;
  const y = ((maxLat - lat) / (maxLat - minLat)) * VIEWBOX_H;
  return { x, y };
}

function unprojectSvgToLatLon(x: number, y: number): { lat: number; lon: number } {
  const { minLat, maxLat, minLon, maxLon } = MISSION_META.bounds;
  const lon = minLon + (x / VIEWBOX_W) * (maxLon - minLon);
  const lat = maxLat - (y / VIEWBOX_H) * (maxLat - minLat);
  return { lat, lon };
}

function getDetectionStyle(cls: DetectionClass): {
  fill: string;
  stroke: string;
  label: string;
  textClass: string;
} {
  switch (cls) {
    case 'person':
      return { fill: '#EF4444', stroke: '#FCA5A5', label: 'Person', textClass: 'text-red-400' };
    case 'building_damaged':
      return {
        fill: '#F59E0B',
        stroke: '#FDE68A',
        label: 'Damaged Building',
        textClass: 'text-amber-400',
      };
    case 'vehicle':
      return { fill: '#38BDF8', stroke: '#BAE6FD', label: 'Vehicle', textClass: 'text-sky-400' };
    case 'flooded_road':
      return {
        fill: '#06B6D4',
        stroke: '#A5F3FC',
        label: 'Flooded Road',
        textClass: 'text-cyan-400',
      };
    default:
      return {
        fill: '#94A3B8',
        stroke: '#E2E8F0',
        label: 'Intact Structure',
        textClass: 'text-slate-300',
      };
  }
}

export const InteractiveGisMap: React.FC<InteractiveGisMapProps> = ({
  detections,
  facilities,
  roads,
  sectors,
  layers,
  onToggleLayer,
  selectedDetectionId,
  onSelectDetection,
  onJumpToUavDetection,
  isMobileMode = false,
  heightClass = 'h-[460px]',
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [hoverCoord, setHoverCoord] = useState<{ lat: number; lon: number }>({
    lat: MISSION_META.centerLat,
    lon: MISSION_META.centerLon,
  });
  const [layerDrawerOpen, setLayerDrawerOpen] = useState(false);
  const [selectedFacility, setSelectedFacility] = useState<CriticalFacility | null>(null);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);

  const selectedDetection = useMemo(
    () => detections.find((d) => d.id === selectedDetectionId) ?? null,
    [detections, selectedDetectionId]
  );

  const googleMapsActive = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setIsDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * VIEWBOX_W;
    const relY = ((e.clientY - rect.top) / rect.height) * VIEWBOX_H;
    const adjX = (relX - VIEWBOX_W / 2 - pan.x) / zoom + VIEWBOX_W / 2;
    const adjY = (relY - VIEWBOX_H / 2 - pan.y) / zoom + VIEWBOX_H / 2;
    setHoverCoord(unprojectSvgToLatLon(adjX, adjY));

    if (!isDragging || !dragStart.current) return;
    const dx = ((e.clientX - dragStart.current.x) / rect.width) * VIEWBOX_W;
    const dy = ((e.clientY - dragStart.current.y) / rect.height) * VIEWBOX_H;
    setPan({
      x: Math.max(-350, Math.min(350, dragStart.current.panX + dx)),
      y: Math.max(-240, Math.min(240, dragStart.current.panY + dy)),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStart.current = null;
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const layerItems: Array<{ key: keyof MapLayerVisibility; label: string; color: string }> = [
    { key: 'satelliteOptical', label: 'Satellite Optical', color: 'bg-slate-400' },
    { key: 'sarFloodMask', label: 'SAR Flood Mask', color: 'bg-cyan-400' },
    { key: 'openBuildings', label: 'Open Buildings', color: 'bg-amber-400' },
    { key: 'uavDetections', label: 'UAV Detections', color: 'bg-red-500' },
    { key: 'criticalFacilities', label: 'Critical Facilities', color: 'bg-emerald-400' },
    { key: 'routes', label: 'Rescue / Blocked Routes', color: 'bg-emerald-500' },
  ];

  const blockedRoadsCount = roads.filter((r) => r.status === 'blocked').length;
  const openRoadsCount = roads.filter((r) => r.status === 'accessible').length;

  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0B111D] ${heightClass}`}
      data-testid="interactive-gis-map"
    >
      {/* Top Map Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0F1623] px-3 py-2 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-semibold text-white whitespace-nowrap">
            {isMobileMode ? 'Adyar GIS Map' : 'Geospatial Tactical Map · Adyar Basin'}
          </span>
          <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap">
            · {googleMapsActive ? 'Google Maps API' : 'Offline EO/SAR Tile Engine'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setLayerDrawerOpen((v) => !v)}
            aria-expanded={layerDrawerOpen}
            aria-label="Toggle GIS map layers"
            className={`inline-flex items-center gap-1.5 min-h-[34px] rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              layerDrawerOpen
                ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Layers</span>
          </button>

          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.6, Number((z + 0.3).toFixed(2))))}
            aria-label="Zoom in map"
            className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.3).toFixed(2))))}
            aria-label="Zoom out map"
            className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            aria-label="Reset map view"
            className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Interactive SVG Map Viewport */}
      <div className="relative flex-1 overflow-hidden bg-[#070B12] select-none">
        <svg
          viewBox={`0 0 ${VIEWBOX_W} ${VIEWBOX_H}`}
          preserveAspectRatio="xMidYMid slice"
          className={`h-full w-full ${isDragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          <defs>
            <pattern id="gisGrid" width="80" height="80" patternUnits="userSpaceOnUse">
              <path
                d="M 80 0 L 0 0 0 80"
                fill="none"
                stroke="rgba(148, 163, 184, 0.12)"
                strokeWidth="1"
              />
            </pattern>
            <pattern
              id="sarHatch"
              width="12"
              height="12"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="12" stroke="rgba(6, 182, 212, 0.35)" strokeWidth="2" />
            </pattern>
          </defs>

          <g
            transform={`translate(${VIEWBOX_W / 2 + pan.x}, ${VIEWBOX_H / 2 + pan.y}) scale(${zoom}) translate(${-VIEWBOX_W / 2}, ${-VIEWBOX_H / 2})`}
          >
            {/* Base dark grid */}
            <rect x="0" y="0" width={VIEWBOX_W} height={VIEWBOX_H} fill="#09101C" />

            {/* Layer 1: Satellite Optical Orthophoto */}
            {layers.satelliteOptical && (
              <image
                href={MISSION_ASSETS.satPost}
                x="0"
                y="0"
                width={VIEWBOX_W}
                height={VIEWBOX_H}
                preserveAspectRatio="xMidYMid slice"
                opacity="0.72"
              />
            )}

            {/* Subtle geospatial graticule overlay */}
            <rect x="0" y="0" width={VIEWBOX_W} height={VIEWBOX_H} fill="url(#gisGrid)" />

            {/* Layer 2: SAR Cloud-Penetrating Flood Mask Polygons */}
            {layers.sarFloodMask &&
              SAR_FLOOD_POLYGONS.map((poly) => {
                const pts = poly.points
                  .map(([lat, lon]) => {
                    const p = projectLatLonToSvg(lat, lon);
                    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <g key={poly.id}>
                    <polygon
                      points={pts}
                      fill={
                        poly.severity === 'deep'
                          ? 'rgba(6, 182, 212, 0.28)'
                          : 'rgba(56, 189, 248, 0.20)'
                      }
                      stroke="#22D3EE"
                      strokeWidth="1.8"
                      strokeDasharray={poly.severity === 'deep' ? undefined : '6 4'}
                    />
                    <polygon points={pts} fill="url(#sarHatch)" opacity="0.6" />
                  </g>
                );
              })}

            {/* Sector Boundary Rings & Labels */}
            {sectors.map((sec) => {
              const p = projectLatLonToSvg(sec.centerLat, sec.centerLon);
              return (
                <g key={sec.id}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={54}
                    fill="none"
                    stroke="rgba(226, 232, 240, 0.24)"
                    strokeWidth="1.2"
                    strokeDasharray="4 4"
                  />
                  <rect
                    x={p.x - 56}
                    y={p.y - 72}
                    width="112"
                    height="18"
                    rx="3"
                    fill="rgba(8, 12, 20, 0.85)"
                    stroke="rgba(51, 65, 85, 0.8)"
                    strokeWidth="0.8"
                  />
                  <text
                    x={p.x}
                    y={p.y - 60}
                    textAnchor="middle"
                    fill="#CBD5E1"
                    fontSize="10"
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight="600"
                  >
                    {sec.id} · {sec.inundatedAreaPct}%
                  </text>
                </g>
              );
            })}

            {/* Layer 3: Google Open Buildings Footprints */}
            {layers.openBuildings &&
              OPEN_BUILDING_FOOTPRINTS.map((b) => {
                const p = projectLatLonToSvg(b.lat, b.lon);
                const w = (b.wDeg / (MISSION_META.bounds.maxLon - MISSION_META.bounds.minLon)) * VIEWBOX_W;
                const h = (b.hDeg / (MISSION_META.bounds.maxLat - MISSION_META.bounds.minLat)) * VIEWBOX_H;
                return (
                  <rect
                    key={b.id}
                    x={p.x - w / 2}
                    y={p.y - h / 2}
                    width={Math.max(12, w)}
                    height={Math.max(9, h)}
                    rx="1.5"
                    fill={b.damaged ? 'rgba(245, 158, 11, 0.35)' : 'rgba(148, 163, 184, 0.25)'}
                    stroke={b.damaged ? '#F59E0B' : '#CBD5E1'}
                    strokeWidth="1.2"
                  />
                );
              })}

            {/* Layer 4: Blocked vs Accessible Rescue Routes */}
            {layers.routes &&
              roads.map((road) => {
                const pathD = road.coordinates
                  .map(([lat, lon], idx) => {
                    const p = projectLatLonToSvg(lat, lon);
                    return `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
                  })
                  .join(' ');
                const isBlocked = road.status === 'blocked';
                return (
                  <g key={road.id}>
                    <path
                      d={pathD}
                      fill="none"
                      stroke="rgba(8, 12, 20, 0.85)"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke={isBlocked ? '#EF4444' : '#10B981'}
                      strokeWidth="3.5"
                      strokeDasharray={isBlocked ? '10 7' : undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}
          </g>
        </svg>

        {/* Accessible Interactive Pin Overlay (HTML Buttons projected to viewport coordinates) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {layers.criticalFacilities &&
            facilities.map((fac) => {
              const svgPt = projectLatLonToSvg(fac.lat, fac.lon);
              const screenX = (svgPt.x - VIEWBOX_W / 2) * zoom + VIEWBOX_W / 2 + pan.x;
              const screenY = (svgPt.y - VIEWBOX_H / 2) * zoom + VIEWBOX_H / 2 + pan.y;
              const leftPct = (screenX / VIEWBOX_W) * 100;
              const topPct = (screenY / VIEWBOX_H) * 100;
              if (leftPct < -5 || leftPct > 105 || topPct < -5 || topPct > 105) return null;

              const isSel = selectedFacility?.id === fac.id;
              return (
                <button
                  key={fac.id}
                  type="button"
                  onClick={() => {
                    onSelectDetection(null);
                    setSelectedFacility(fac);
                    if (isMobileMode) setMobileSheetExpanded(true);
                  }}
                  aria-label={`Facility ${fac.name}`}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md border text-xs font-bold transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-emerald-300 ${
                    isSel
                      ? 'border-white bg-emerald-500 text-slate-950 scale-110 z-20'
                      : 'border-emerald-200/80 bg-emerald-600/95 text-white z-10'
                  }`}
                >
                  <Hospital className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              );
            })}

          {layers.uavDetections &&
            [...detections]
              .sort((a, b) => {
                const rank: Record<DetectionClass, number> = {
                  building_intact: 1,
                  flooded_road: 2,
                  vehicle: 3,
                  building_damaged: 4,
                  person: 5,
                };
                return rank[a.className] - rank[b.className];
              })
              .map((det) => {
              const svgPt = projectLatLonToSvg(det.lat, det.lon);
              const screenX = (svgPt.x - VIEWBOX_W / 2) * zoom + VIEWBOX_W / 2 + pan.x;
              const screenY = (svgPt.y - VIEWBOX_H / 2) * zoom + VIEWBOX_H / 2 + pan.y;
              const leftPct = (screenX / VIEWBOX_W) * 100;
              const topPct = (screenY / VIEWBOX_H) * 100;
              if (leftPct < -5 || leftPct > 105 || topPct < -5 || topPct > 105) return null;

              const st = getDetectionStyle(det.className);
              const isSel = selectedDetectionId === det.id;

              return (
                <button
                  key={det.id}
                  type="button"
                  onClick={() => {
                    setSelectedFacility(null);
                    onSelectDetection(det);
                    if (isMobileMode) setMobileSheetExpanded(true);
                  }}
                  aria-label={`Detection ${det.trackId} ${det.label}`}
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    backgroundColor: st.fill,
                    borderColor: isSel ? '#FFFFFF' : st.stroke,
                  }}
                  className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full border-2 text-slate-950 transition-transform hover:scale-125 focus-visible:outline-2 focus-visible:outline-white ${
                    isSel ? 'h-8 w-8 scale-115 z-30 shadow-lg shadow-black/70' : 'h-6 w-6 z-20'
                  }`}
                >
                  {det.className === 'person' && <UserRound className="w-3.5 h-3.5" aria-hidden="true" />}
                  {det.className === 'building_damaged' && (
                    <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {det.className === 'vehicle' && <Car className="w-3.5 h-3.5" aria-hidden="true" />}
                  {det.className === 'flooded_road' && <Waves className="w-3.5 h-3.5" aria-hidden="true" />}
                  {det.className === 'building_intact' && (
                    <Building2 className="w-3 h-3" aria-hidden="true" />
                  )}
                </button>
              );
            })}
        </div>

        {/* Floating Layer Switcher Panel */}
        {layerDrawerOpen && (
          <div className="absolute right-3 top-3 z-30 w-56 rounded-lg border border-slate-700 bg-[#0F1623]/95 p-3 backdrop-blur-md">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
              <span className="text-xs font-semibold text-white">Geospatial Layers</span>
              <button
                type="button"
                onClick={() => setLayerDrawerOpen(false)}
                aria-label="Close layer panel"
                className="text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-1.5">
              {layerItems.map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded px-1.5 py-1 text-xs text-slate-200 hover:bg-slate-800/70 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-sm ${item.color}`} aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={layers[item.key]}
                    onChange={() => onToggleLayer(item.key)}
                    className="h-3.5 w-3.5 accent-cyan-500 rounded"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Top-Left Live Cursor WGS84 Coordinate & Route Legend Bar */}
        <div className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col gap-1.5">
          <div className="inline-flex items-center gap-2 rounded-md border border-slate-800 bg-[#080C14]/90 px-2.5 py-1 text-[11px] font-mono text-slate-200 backdrop-blur-sm">
            <Crosshair className="w-3 h-3 text-cyan-400" aria-hidden="true" />
            <span className="tabular-nums">
              {hoverCoord.lat.toFixed(5)}°N, {hoverCoord.lon.toFixed(5)}°E
            </span>
          </div>
          <div className="hidden sm:inline-flex items-center gap-3 rounded-md border border-slate-800 bg-[#080C14]/90 px-2.5 py-1 text-[11px] text-slate-300 backdrop-blur-sm">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 bg-emerald-400" aria-hidden="true" />
              Accessible ({openRoadsCount})
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 border-t-2 border-dashed border-red-500" aria-hidden="true" />
              Blocked ({blockedRoadsCount})
            </span>
          </div>
        </div>

        {/* Desktop Detail Card on Pin Selection */}
        {!isMobileMode && (selectedDetection || selectedFacility) && (
          <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:w-80 z-30 rounded-lg border border-slate-700 bg-[#0F1623]/95 p-3.5 backdrop-blur-md">
            {selectedDetection && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {selectedDetection.trackId} · {selectedDetection.sectorId} ·{' '}
                      <span className={getDetectionStyle(selectedDetection.className).textClass}>
                        {getDetectionStyle(selectedDetection.className).label}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-white mt-0.5">
                      {selectedDetection.label}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectDetection(null)}
                    aria-label="Close detection details"
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-800 pt-2.5 text-[11px] font-mono">
                  <div>
                    <span className="text-slate-500 block">WGS84 Coord</span>
                    <span className="text-slate-100 tabular-nums">
                      {selectedDetection.lat.toFixed(5)}, {selectedDetection.lon.toFixed(5)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Conf / Severity</span>
                    <span className="text-slate-100 tabular-nums">
                      {(selectedDetection.confidence * 100).toFixed(1)}% · {selectedDetection.damageLevel}
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500 block">Normalized BBox [x, y, w, h]</span>
                    <span className="text-slate-300 tabular-nums">
                      [{selectedDetection.bbox.map((v) => v.toFixed(2)).join(', ')}] · {selectedDetection.timestamp.slice(11, 19)} UTC
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onJumpToUavDetection(selectedDetection)}
                  className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                >
                  <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Jump UAV Feed to {selectedDetection.trackId}</span>
                </button>
              </>
            )}

            {selectedFacility && (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-mono text-emerald-400">
                      {selectedFacility.type.replace('_', ' ')} · {selectedFacility.status}
                    </div>
                    <h4 className="text-sm font-semibold text-white mt-0.5">
                      {selectedFacility.name}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedFacility(null)}
                    aria-label="Close facility details"
                    className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-300">{selectedFacility.capacityInfo}</p>
                <p className="mt-1.5 text-[11px] font-mono text-slate-400 tabular-nums">
                  {selectedFacility.lat.toFixed(5)}°N, {selectedFacility.lon.toFixed(5)}°E
                </p>
              </>
            )}
          </div>
        )}

        {/* Mobile Collapsible Bottom Sheet */}
        {isMobileMode && (
          <div
            className={`absolute inset-x-0 bottom-0 z-30 rounded-t-2xl border-t border-slate-700 bg-[#0F1623]/98 backdrop-blur-md transition-all duration-200 ${
              mobileSheetExpanded ? 'max-h-[68%] overflow-y-auto' : 'max-h-[92px] overflow-hidden'
            }`}
          >
            <button
              type="button"
              onClick={() => setMobileSheetExpanded((v) => !v)}
              aria-expanded={mobileSheetExpanded}
              className="flex w-full flex-col items-center px-4 py-2.5 text-left"
            >
              <span className="h-1 w-10 rounded-full bg-slate-600 mb-2" aria-hidden="true" />
              <div className="flex w-full items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {selectedDetection
                      ? `${selectedDetection.trackId} · ${selectedDetection.label}`
                      : selectedFacility
                        ? selectedFacility.name
                        : `${detections.length} Georeferenced Detections · ${openRoadsCount} Open Routes`}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono truncate">
                    {selectedDetection
                      ? `${selectedDetection.lat.toFixed(5)}°N, ${selectedDetection.lon.toFixed(5)}°E`
                      : 'Tap pin or expand sheet for sector pins'}
                  </div>
                </div>
                {mobileSheetExpanded ? (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </div>
            </button>

            {mobileSheetExpanded && (
              <div className="px-4 pb-4 space-y-3 border-t border-slate-800 pt-3">
                {selectedDetection ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      <div className="rounded-lg bg-slate-900/90 p-2">
                        <span className="text-slate-500 block text-[10px]">Coordinates</span>
                        <span className="text-slate-100 tabular-nums">
                          {selectedDetection.lat.toFixed(4)}, {selectedDetection.lon.toFixed(4)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-900/90 p-2">
                        <span className="text-slate-500 block text-[10px]">Confidence</span>
                        <span className="text-slate-100 tabular-nums">
                          {(selectedDetection.confidence * 100).toFixed(1)}% · {selectedDetection.damageLevel}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJumpToUavDetection(selectedDetection)}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 px-4 text-xs font-semibold text-slate-950"
                    >
                      <Navigation className="w-4 h-4" />
                      <span>Jump UAV Feed to {selectedDetection.trackId}</span>
                    </button>
                  </div>
                ) : selectedFacility ? (
                  <div className="text-xs text-slate-300 space-y-1">
                    <p className="font-medium text-emerald-400">{selectedFacility.status}</p>
                    <p>{selectedFacility.capacityInfo}</p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {detections.slice(0, 5).map((det) => (
                      <button
                        key={det.id}
                        type="button"
                        onClick={() => onSelectDetection(det)}
                        className="flex w-full min-h-[44px] items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-left text-xs hover:border-slate-700"
                      >
                        <span className="truncate text-slate-200 font-medium">
                          {det.trackId} · {det.label}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0 ml-2">
                          {det.sectorId}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Map Legend Strip (Desktop) */}
      {!isMobileMode && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-slate-800 bg-[#0F1623] px-3 py-1.5 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />
              Person
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" />
              Damaged Building
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-sky-400" aria-hidden="true" />
              Vehicle
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-sm bg-emerald-500" aria-hidden="true" />
              Hospital / Shelter
            </span>
          </div>
          <span className="font-mono tabular-nums text-slate-300">
            Zoom {(zoom * 100).toFixed(0)}% · {detections.length} pins
          </span>
        </div>
      )}
    </div>
  );
};
