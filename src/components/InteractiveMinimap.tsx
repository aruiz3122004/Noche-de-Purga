import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Car,
  Crosshair,
  Flag,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Package,
  Plus,
  Puzzle,
  Skull,
  Sparkles,
  Star,
  Users,
  X,
  Zap,
  ZapOff,
} from 'lucide-react';
import { getTacticalMapUrl } from '../game/tacticalMapAssets';
import { LandmarkCategory, MinimapSnapshot, MissionStatus, SectorId } from '../game/types';
import { BindingBadge } from './Keycap';

interface InteractiveMinimapProps {
  minimap: MinimapSnapshot;
  missions: MissionStatus[];
  expanded: boolean;
  onSetExpanded: (expanded: boolean) => void;
  activeKillers: number;
  maxKillers: number;
  mapLightActive: boolean;
  mapToggleBinding?: string;
}

type LayerFilter = 'all' | 'objectives' | 'power' | 'cameras' | 'danger' | 'loot';

interface SelectedPoi {
  id: string;
  label: string;
  x: number;
  y: number;
  floor?: number;
  color: string;
  kind: 'building' | 'objective' | 'puzzle' | 'escape' | 'breaker' | 'camera' | 'car' | 'boss' | 'companion' | 'drop' | 'waypoint';
  meta?: string;
}

const SECTOR_ORDER: SectorId[] = ['NW', 'NE', 'SW', 'SE'];

const SECTOR_NAMES: Record<SectorId, string> = {
  NW: 'Noroeste',
  NE: 'Noreste',
  SW: 'Suroeste',
  SE: 'Sureste',
};

function getSectorRect(sid: SectorId, W: number, H: number) {
  const hw = W / 2;
  const hh = H / 2;
  return {
    rx: sid.endsWith('E') ? hw : 0,
    ry: sid.startsWith('S') ? hh : 0,
    rw: hw,
    rh: hh,
  };
}

function getCardinalShort(dx: number, dy: number): string {
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg >= -22.5 && deg < 22.5) return 'E';
  if (deg >= 22.5 && deg < 67.5) return 'SE';
  if (deg >= 67.5 && deg < 112.5) return 'S';
  if (deg >= 112.5 && deg < 157.5) return 'SO';
  if (deg >= 157.5 || deg < -157.5) return 'O';
  if (deg >= -157.5 && deg < -112.5) return 'NO';
  if (deg >= -112.5 && deg < -67.5) return 'N';
  return 'NE';
}

function sectorOfPos(x: number, y: number, W: number, H: number): SectorId {
  const east = x >= W / 2;
  const south = y >= H / 2;
  if (!south && !east) return 'NW';
  if (!south && east) return 'NE';
  if (south && !east) return 'SW';
  return 'SE';
}

function getBuildingColors(category: LandmarkCategory, hasSecondFloor: boolean): {
  fill: string;
  stroke: string;
  badge: string;
} {
  switch (category) {
    case 'hospital':
    case 'entrance':
      return { fill: 'rgba(185, 28, 28, 0.24)', stroke: '#f87171', badge: '#ef4444' };
    case 'police':
    case 'lab':
    case 'office':
      return { fill: 'rgba(37, 99, 235, 0.24)', stroke: '#60a5fa', badge: '#3b82f6' };
    case 'school':
    case 'tower':
    case 'locker_room':
      return { fill: 'rgba(217, 119, 6, 0.24)', stroke: '#fbbf24', badge: '#f59e0b' };
    case 'church':
    case 'altar':
    case 'foundry':
      return { fill: 'rgba(147, 51, 234, 0.24)', stroke: '#c084fc', badge: '#a855f7' };
    case 'temple':
    case 'warehouse':
      return { fill: 'rgba(16, 185, 129, 0.24)', stroke: '#34d399', badge: '#10b981' };
    case 'cameras':
    case 'power_plant':
      return { fill: 'rgba(14, 165, 233, 0.3)', stroke: '#38bdf8', badge: '#0ea5e9' };
    case 'cabin':
      return { fill: 'rgba(180, 83, 9, 0.24)', stroke: '#f59e0b', badge: '#d97706' };
    default:
      return hasSecondFloor
        ? { fill: 'rgba(15, 23, 42, 0.32)', stroke: 'rgba(241,245,249,0.42)', badge: '#64748b' }
        : { fill: 'rgba(15, 23, 42, 0.2)', stroke: 'rgba(203,213,225,0.25)', badge: '#475569' };
  }
}

function getBuildingGlyph(category: LandmarkCategory): string {
  switch (category) {
    case 'hospital':
      return 'H';
    case 'police':
      return 'P';
    case 'school':
      return 'E';
    case 'church':
    case 'altar':
    case 'temple':
      return '✝';
    case 'cameras':
      return '◉';
    case 'power_plant':
      return '⚡';
    case 'lab':
      return '⚗';
    case 'pharmacy':
      return '+';
    case 'bank':
      return '$';
    case 'market':
      return 'M';
    case 'locker_room':
    case 'office':
    case 'warehouse':
    case 'foundry':
      return '■';
    case 'entrance':
      return '▲';
    case 'tower':
      return '◆';
    case 'cabin':
      return '⌂';
    default:
      return '';
  }
}

function isMajorLandmark(category: LandmarkCategory, isCameraRoom: boolean): boolean {
  return (
    isCameraRoom ||
    category === 'hospital' ||
    category === 'police' ||
    category === 'school' ||
    category === 'church' ||
    category === 'temple' ||
    category === 'lab' ||
    category === 'tower' ||
    category === 'altar' ||
    category === 'power_plant' ||
    category === 'entrance' ||
    category === 'locker_room' ||
    category === 'market' ||
    category === 'pharmacy' ||
    category === 'bank' ||
    category === 'warehouse' ||
    category === 'foundry' ||
    category === 'office'
  );
}

export const InteractiveMinimap: React.FC<InteractiveMinimapProps> = React.memo(({
  minimap,
  missions,
  expanded,
  onSetExpanded,
  activeKillers,
  maxKillers,
  mapLightActive,
  mapToggleBinding = 'KeyM',
}) => {
  const [selectedSector, setSelectedSector] = useState<SectorId | null>(null);
  const [activeFilter, setActiveFilter] = useState<LayerFilter>('all');
  const [selectedPoi, setSelectedPoi] = useState<SelectedPoi | null>(null);
  const [waypoint, setWaypoint] = useState<{ x: number; y: number } | null>(null);

  // Pan & Zoom state for the GTA/Fortnite-style interactive map
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    moved: false,
  });
  const pinchDistRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const compactCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isSelva = minimap.mapId === 'selva';
  const isFactoria = minimap.mapId === 'factoria';
  const W = minimap.width || 10000;
  const H = minimap.height || 7500;
  const mapBackdrop = getTacticalMapUrl(minimap.mapId);

  const activeSector: SectorId = selectedSector ?? minimap.playerSector;
  const activeMission = useMemo(
    () => missions.find((m) => !m.done) ?? missions[missions.length - 1] ?? null,
    [missions]
  );

  // Reset selected POI when closing
  useEffect(() => {
    if (!expanded) {
      setSelectedPoi(null);
    }
  }, [expanded]);

  const gpsTarget = useMemo(() => {
    if (waypoint) {
      return { x: waypoint.x, y: waypoint.y, label: 'Marca', isCustom: true };
    }
    if (activeMission) {
      return { x: activeMission.x, y: activeMission.y, label: activeMission.shortLabel, isCustom: false };
    }
    return null;
  }, [waypoint, activeMission]);

  const guidance = useMemo(() => {
    const px = minimap.playerX;
    const py = minimap.playerY;
    const currentBuilding = minimap.shelters.find(
      (s) => px >= s.bounds.x && px <= s.bounds.x + s.bounds.w && py >= s.bounds.y && py <= s.bounds.y + s.bounds.h
    );
    const inParking =
      minimap.parkingRect !== null &&
      px >= minimap.parkingRect.x &&
      px <= minimap.parkingRect.x + minimap.parkingRect.w &&
      py >= minimap.parkingRect.y &&
      py <= minimap.parkingRect.y + minimap.parkingRect.h;

    const locationText = currentBuilding
      ? currentBuilding.shortName
      : inParking
        ? 'Estacionamiento'
        : `${minimap.playerSector}`;

    if (!gpsTarget) {
      return { locationText, direction: '', distMeters: 0 };
    }
    const dx = gpsTarget.x - px;
    const dy = gpsTarget.y - py;
    return {
      locationText,
      direction: getCardinalShort(dx, dy),
      distMeters: Math.max(1, Math.round(Math.hypot(dx, dy) / 18)),
    };
  }, [minimap, gpsTarget]);

  const showLayer = useCallback(
    (layer: Exclude<LayerFilter, 'all'>) => activeFilter === 'all' || activeFilter === layer,
    [activeFilter]
  );

  // Compute current SVG viewBox from pan/zoom
  const viewBox = useMemo(() => {
    const vw = W / zoom;
    const vh = H / zoom;
    const maxPanX = Math.max(0, (W - vw) / 2);
    const maxPanY = Math.max(0, (H - vh) / 2);
    const cx = Math.max(vw / 2, Math.min(W - vw / 2, W / 2 + Math.max(-maxPanX, Math.min(maxPanX, pan.x))));
    const cy = Math.max(vh / 2, Math.min(H - vh / 2, H / 2 + Math.max(-maxPanY, Math.min(maxPanY, pan.y))));
    return { x: cx - vw / 2, y: cy - vh / 2, w: vw, h: vh };
  }, [W, H, zoom, pan]);

  const focusWorldPoint = useCallback(
    (wx: number, wy: number, nextZoom = 2.0) => {
      const z = Math.max(1, Math.min(3.5, nextZoom));
      setZoom(z);
      setPan({ x: wx - W / 2, y: wy - H / 2 });
    },
    [W, H]
  );

  const handleJumpSector = useCallback(
    (sid: SectorId) => {
      setSelectedSector(sid);
      const r = getSectorRect(sid, W, H);
      focusWorldPoint(r.rx + r.rw * 0.5, r.ry + r.rh * 0.5, 1.85);
    },
    [W, H, focusWorldPoint]
  );

  const handleCenterPlayer = useCallback(() => {
    focusWorldPoint(minimap.playerX, minimap.playerY, Math.max(zoom, 1.9));
  }, [focusWorldPoint, minimap.playerX, minimap.playerY, zoom]);

  const handleResetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  // Convert client pointer event to world coordinates inside SVG
  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      // Handle preserveAspectRatio="xMidYMid meet"
      const vbAspect = viewBox.w / viewBox.h;
      const elAspect = rect.width / rect.height;
      let renderW = rect.width;
      let renderH = rect.height;
      let offsetX = 0;
      let offsetY = 0;
      if (elAspect > vbAspect) {
        renderW = rect.height * vbAspect;
        offsetX = (rect.width - renderW) / 2;
      } else {
        renderH = rect.width / vbAspect;
        offsetY = (rect.height - renderH) / 2;
      }
      const nx = (clientX - rect.left - offsetX) / renderW;
      const ny = (clientY - rect.top - offsetY) / renderH;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
      return {
        x: Math.max(0, Math.min(W, viewBox.x + nx * viewBox.w)),
        y: Math.max(0, Math.min(H, viewBox.y + ny * viewBox.h)),
      };
    },
    [viewBox, W, H]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 6) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved && zoom > 1.01) {
      const rect = svgRef.current?.getBoundingClientRect();
      const scaleX = rect && rect.width > 0 ? viewBox.w / rect.width : 10;
      const scaleY = rect && rect.height > 0 ? viewBox.h / rect.height : 10;
      const scale = Math.max(scaleX, scaleY);
      setPan({
        x: dragRef.current.origX - dx * scale,
        y: dragRef.current.origY - dy * scale,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const wasDrag = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasDrag) {
      const pt = clientToWorld(e.clientX, e.clientY);
      if (pt) {
        // Set or clear custom GPS waypoint (GTA/Fortnite style!)
        if (waypoint && Math.hypot(waypoint.x - pt.x, waypoint.y - pt.y) < 320 / zoom) {
          setWaypoint(null);
          setSelectedPoi(null);
        } else {
          setWaypoint(pt);
          setSelectedSector(sectorOfPos(pt.x, pt.y, W, H));
          setSelectedPoi({
            id: 'custom_wp',
            label: 'Marcador GPS',
            x: pt.x,
            y: pt.y,
            color: '#facc15',
            kind: 'waypoint',
            meta: sectorOfPos(pt.x, pt.y, W, H),
          });
        }
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.22 : 0.82;
    setZoom((z) => {
      const next = Math.max(1, Math.min(3.5, z * factor));
      if (next <= 1.02) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handleTouchMove = (e: React.TouchEvent<SVGSVGElement>) => {
    if (e.touches.length === 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchDistRef.current !== null && d > 10) {
        const ratio = d / pinchDistRef.current;
        setZoom((z) => {
          const next = Math.max(1, Math.min(3.5, z * ratio));
          if (next <= 1.02) setPan({ x: 0, y: 0 });
          return next;
        });
      }
      pinchDistRef.current = d;
    }
  };

  const handleTouchEnd = () => {
    pinchDistRef.current = null;
  };

  const selectPoiStop = (e: React.SyntheticEvent, poi: SelectedPoi) => {
    e.stopPropagation();
    setSelectedPoi(poi);
    setSelectedSector(sectorOfPos(poi.x, poi.y, W, H));
  };

  // Ultra-fast 2D canvas renderer for the compact GTA-style corner radar
  useEffect(() => {
    if (expanded) return;
    const canvas = compactCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const cw = canvas.width;
    const ch = canvas.height;
    const px = minimap.playerX;
    const py = minimap.playerY;
    const vw = 3800;
    const vh = 2850;
    const vx = Math.max(0, Math.min(W - vw, px - vw * 0.5));
    const vy = Math.max(0, Math.min(H - vh, py - vh * 0.5));

    ctx.fillStyle = '#06090e';
    ctx.fillRect(0, 0, cw, ch);

    const staticBase = minimap.staticCanvas;
    if (staticBase && staticBase.width > 0 && staticBase.height > 0) {
      const sx = (vx / W) * staticBase.width;
      const sy = (vy / H) * staticBase.height;
      const sw = (vw / W) * staticBase.width;
      const sh = (vh / H) * staticBase.height;
      ctx.drawImage(staticBase, sx, sy, sw, sh, 0, 0, cw, ch);
    }

    const toX = (wx: number) => ((wx - vx) / vw) * cw;
    const toY = (wy: number) => ((wy - vy) / vh) * ch;

    // Blackout sectors
    for (const sid of SECTOR_ORDER) {
      if (minimap.sectorPower[sid]) continue;
      const meta = getSectorRect(sid, W, H);
      ctx.fillStyle = 'rgba(127, 29, 29, 0.28)';
      ctx.fillRect(toX(meta.rx), toY(meta.ry), (meta.rw / vw) * cw, (meta.rh / vh) * ch);
    }

    // GPS route line (custom waypoint or active objective)
    if (gpsTarget) {
      const mx = toX(gpsTarget.x);
      const my = toY(gpsTarget.y);
      const ptx = toX(px);
      const pty = toY(py);
      ctx.strokeStyle = gpsTarget.isCustom ? 'rgba(250, 204, 21, 0.9)' : 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(ptx, pty);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.setLineDash([]);

      const inside = mx >= 12 && mx <= cw - 12 && my >= 12 && my <= ch - 12;
      if (inside) {
        ctx.fillStyle = gpsTarget.isCustom ? '#facc15' : '#38bdf8';
        ctx.strokeStyle = '#04060a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const ang = Math.atan2(my - ch * 0.5, mx - cw * 0.5);
        const t = Math.min(
          Math.abs(Math.cos(ang)) > 0.001 ? (cw * 0.44) / Math.abs(Math.cos(ang)) : 99999,
          Math.abs(Math.sin(ang)) > 0.001 ? (ch * 0.42) / Math.abs(Math.sin(ang)) : 99999
        );
        const ax = cw * 0.5 + Math.cos(ang) * t;
        const ay = ch * 0.5 + Math.sin(ang) * t;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = gpsTarget.isCustom ? '#facc15' : '#38bdf8';
        ctx.strokeStyle = '#04060a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(7.5, 0);
        ctx.lineTo(-4.5, -4.5);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-4.5, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Minimal crisp icon blips (no text clutter)
    for (const c of minimap.cars) {
      if (c.broken) continue;
      ctx.fillStyle = c.hasKey ? '#22c55e' : '#eab308';
      ctx.fillRect(toX(c.x) - 4.5, toY(c.y) - 2.8, 9, 5.6);
    }
    for (const ep of minimap.escapeParts) {
      if (ep.collected) continue;
      const cx = toX(ep.x);
      const cy = toY(ep.y);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#04060a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx + 5, cy);
      ctx.lineTo(cx, cy + 5);
      ctx.lineTo(cx - 5, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    for (const er of minimap.escapeRoutes) {
      const cx = toX(er.x);
      const cy = toY(er.y);
      ctx.fillStyle = er.ready ? '#22c55e' : '#94a3b8';
      ctx.strokeStyle = '#04060a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const pz of minimap.puzzles) {
      ctx.fillStyle = pz.solved ? '#4ade80' : '#c084fc';
      const cx = toX(pz.x);
      const cy = toY(pz.y);
      ctx.beginPath();
      ctx.moveTo(cx, cy - 4);
      ctx.lineTo(cx + 4, cy);
      ctx.lineTo(cx, cy + 4);
      ctx.lineTo(cx - 4, cy);
      ctx.closePath();
      ctx.fill();
    }
    for (const b of minimap.breakers) {
      ctx.fillStyle = b.powered ? '#fbbf24' : '#ef4444';
      ctx.beginPath();
      ctx.arc(toX(b.x), toY(b.y), 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const c of minimap.companions) {
      if (!c.alive) continue;
      ctx.fillStyle = c.betrayed ? '#dc2626' : '#34d399';
      ctx.beginPath();
      ctx.arc(toX(c.x), toY(c.y), 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const k of minimap.revealedKillers) {
      ctx.fillStyle = k.chasing ? '#ff3b30' : '#ef4444';
      ctx.beginPath();
      ctx.arc(toX(k.x), toY(k.y), 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    if (minimap.superBoss) {
      const bx = toX(minimap.superBoss.x);
      const by = toY(minimap.superBoss.y);
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx, by - 7);
      ctx.lineTo(bx + 7, by);
      ctx.lineTo(bx, by + 7);
      ctx.lineTo(bx - 7, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Player cone + crisp GTA-style white/cyan arrow
    const ptx = toX(px);
    const pty = toY(py);
    ctx.save();
    ctx.translate(ptx, pty);
    ctx.save();
    ctx.rotate(minimap.playerFacing);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -0.45, 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#04060a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-5, -4.8);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-5, 4.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    // Subtle North pill
    ctx.fillStyle = 'rgba(4,6,10,0.78)';
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cw - 15, 15, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 9px "Cinzel", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cw - 15, 18);

    if (minimap.radarJammed) {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.2)';
      ctx.fillRect(0, 0, cw, ch);
    }
  }, [expanded, minimap, gpsTarget, W, H]);

  // Scale icon sizes inversely with zoom so blips stay crisp & readable when zoomed in
  const invZ = 1 / Math.pow(zoom, 0.65);

  const selectedPoiDistance = useMemo(() => {
    if (!selectedPoi) return null;
    const dx = selectedPoi.x - minimap.playerX;
    const dy = selectedPoi.y - minimap.playerY;
    return {
      m: Math.max(1, Math.round(Math.hypot(dx, dy) / 18)),
      dir: getCardinalShort(dx, dy),
    };
  }, [selectedPoi, minimap.playerX, minimap.playerY]);

  const mapTitle = isFactoria ? 'Factoría' : isSelva ? 'Selva' : 'Vecindario';
  const poweredCount = SECTOR_ORDER.filter((s) => minimap.sectorPower[s]).length;

  const filters: { id: LayerFilter; label: string; icon: React.ReactNode }[] = [
    { id: 'all', label: 'Todo', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'objectives', label: 'Obj', icon: <Flag className="w-3.5 h-3.5" /> },
    { id: 'power', label: 'Luz', icon: <Zap className="w-3.5 h-3.5" /> },
    { id: 'cameras', label: 'Cam', icon: <Camera className="w-3.5 h-3.5" /> },
    { id: 'loot', label: isFactoria ? 'Autos' : 'Piezas', icon: isFactoria ? <Car className="w-3.5 h-3.5" /> : <Package className="w-3.5 h-3.5" /> },
    { id: 'danger', label: 'Riesgo', icon: <Skull className="w-3.5 h-3.5" /> },
  ];

  return (
    <>
      {/* COMPACT CORNER RADAR — GTA 5 style, icon-only, clean GPS route */}
      {!expanded && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Ampliar mapa táctico"
          data-testid="minimap-compact"
          onClick={(e) => {
            e.currentTarget.blur();
            onSetExpanded(true);
          }}
          className="pointer-events-auto hidden md:flex [@media(max-height:520px)]:hidden flex-col gap-1 cursor-pointer w-[236px] group"
        >
          <div className="w-full aspect-[4/3] relative rounded-xl border-2 border-white/35 group-hover:border-[#38bdf8]/85 transition-colors shadow-[0_12px_30px_rgba(0,0,0,0.9)] overflow-hidden bg-[#06090e]">
            <canvas ref={compactCanvasRef} width={320} height={240} className="w-full h-full block" />
            {/* Minimal floating zone + distance chip */}
            <div className="absolute top-1.5 left-1.5 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/75 border border-white/15 text-[10px] font-hud font-bold tracking-[0.06em] text-white">
              <span className={`w-1.5 h-1.5 rounded-full ${minimap.sectorPower[minimap.playerSector] ? 'bg-emerald-400' : 'bg-red-500'}`} />
              <span className="truncate max-w-[100px]">{guidance.locationText}</span>
            </div>
            {gpsTarget && (
              <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/80 border border-white/15 text-[10px] font-mono-tabular font-bold text-[#38bdf8]">
                <Navigation className="w-2.5 h-2.5" />
                <span>{guidance.distMeters}m {guidance.direction}</span>
              </div>
            )}
            <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 opacity-85 group-hover:opacity-100">
              <BindingBadge binding={mapToggleBinding} size="xs" />
            </div>
          </div>
        </button>
      )}

      {/* FULL-SCREEN INTERACTIVE TACTICAL MAP — GTA 5 / Fortnite inspired, mobile-first */}
      {expanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Mapa de ${mapTitle}`}
          data-testid="minimap-expanded"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onSetExpanded(false)}
          className="fixed inset-0 z-40 pointer-events-auto bg-[#04060a] flex flex-col overflow-hidden"
        >
          {/* FULL-BLEED INTERACTIVE SVG MAP */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex-1 w-full h-full overflow-hidden touch-none select-none bg-[#05080d]"
          >
            <svg
              ref={svgRef}
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
              preserveAspectRatio="xMidYMid meet"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className={`w-full h-full block ${zoom > 1.02 ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'}`}
            >
              <rect x={0} y={0} width={W} height={H} fill="#070a0f" />
              <image href={mapBackdrop} x={0} y={0} width={W} height={H} preserveAspectRatio="none" opacity={0.86} />
              <rect x={0} y={0} width={W} height={H} fill="rgba(4,7,12,0.28)" />

              {/* River (Selva) */}
              {minimap.riverRect && (
                <g>
                  <rect
                    x={minimap.riverRect.x}
                    y={minimap.riverRect.y}
                    width={minimap.riverRect.w}
                    height={minimap.riverRect.h}
                    fill="rgba(14, 116, 144, 0.34)"
                  />
                  <line
                    x1={minimap.riverRect.x}
                    y1={0}
                    x2={minimap.riverRect.x}
                    y2={H}
                    stroke="#38bdf8"
                    strokeWidth={24 * invZ}
                    strokeOpacity={0.75}
                  />
                </g>
              )}

              {/* Parking Zone (Factoría) */}
              {minimap.parkingRect && (
                <rect
                  x={minimap.parkingRect.x}
                  y={minimap.parkingRect.y}
                  width={minimap.parkingRect.w}
                  height={minimap.parkingRect.h}
                  rx={32}
                  fill="rgba(250, 204, 21, 0.14)"
                  stroke="#facc15"
                  strokeWidth={22 * invZ}
                  strokeDasharray={`${80 * invZ} ${48 * invZ}`}
                />
              )}

              {/* Sector Quadrants */}
              {SECTOR_ORDER.map((sid) => {
                const r = getSectorRect(sid, W, H);
                const pwr = minimap.sectorPower[sid];
                const isSel = activeSector === sid;
                return (
                  <g key={sid}>
                    <rect
                      x={r.rx}
                      y={r.ry}
                      width={r.rw}
                      height={r.rh}
                      fill={!pwr ? 'rgba(127, 29, 29, 0.24)' : 'transparent'}
                      stroke={isSel ? 'rgba(56,189,248,0.6)' : 'rgba(255,255,255,0.12)'}
                      strokeWidth={(isSel ? 24 : 12) * invZ}
                      pointerEvents="none"
                    />
                    <text
                      x={r.rx + (sid.endsWith('W') ? 190 : r.rw - 190)}
                      y={r.ry + (sid.startsWith('N') ? 270 : r.rh - 150)}
                      textAnchor={sid.endsWith('W') ? 'start' : 'end'}
                      fill={!pwr ? 'rgba(248,113,113,0.85)' : 'rgba(255,255,255,0.45)'}
                      stroke="#04060a"
                      strokeWidth={26 * invZ}
                      paintOrder="stroke"
                      fontFamily="Cinzel, Georgia, serif"
                      fontWeight="700"
                      fontSize={210 * invZ}
                      letterSpacing="12"
                      pointerEvents="none"
                    >
                      {sid}
                    </text>
                  </g>
                );
              })}

              {/* Roads */}
              {minimap.roads.map((r, i) => (
                <rect
                  key={i}
                  x={r.x}
                  y={r.y}
                  width={r.w}
                  height={r.h}
                  fill={isSelva ? 'rgba(120, 90, 56, 0.26)' : 'rgba(148, 163, 184, 0.16)'}
                  stroke={isFactoria ? 'rgba(250, 204, 21, 0.24)' : 'rgba(255, 255, 255, 0.12)'}
                  strokeWidth={8 * invZ}
                  pointerEvents="none"
                />
              ))}

              {/* Vent Tunnels (Factoría) */}
              {showLayer('loot') &&
                minimap.ventTunnels.map((vt, idx) => {
                  if (vt.points.length < 2) return null;
                  const p0 = vt.points[0];
                  const p1 = vt.points[vt.points.length - 1];
                  return (
                    <line
                      key={`vt-${idx}`}
                      x1={p0.x}
                      y1={p0.y}
                      x2={p1.x}
                      y2={p1.y}
                      stroke="#38bdf8"
                      strokeOpacity={0.65}
                      strokeWidth={24 * invZ}
                      strokeDasharray={`${72 * invZ} ${48 * invZ}`}
                      pointerEvents="none"
                    />
                  );
                })}

              {/* Building Footprints with clean ICON badges (zero cluttered text!) */}
              {minimap.shelters.map((s) => {
                const col = getBuildingColors(s.category, s.hasSecondFloor);
                const major = isMajorLandmark(s.category, s.isCameraRoom);
                const glyph = getBuildingGlyph(s.category);
                const cx = s.bounds.x + s.bounds.w * 0.5;
                const cy = s.bounds.y + s.bounds.h * 0.5;
                return (
                  <g
                    key={s.id}
                    className="cursor-pointer"
                    onClick={(e) =>
                      selectPoiStop(e, {
                        id: s.id,
                        label: s.shortName,
                        x: cx,
                        y: cy,
                        color: col.badge,
                        kind: 'building',
                        meta: s.hasSecondFloor ? '2 pisos' : s.sector,
                      })
                    }
                  >
                    <rect
                      x={s.bounds.x}
                      y={s.bounds.y}
                      width={s.bounds.w}
                      height={s.bounds.h}
                      rx={22}
                      fill={col.fill}
                      stroke={col.stroke}
                      strokeWidth={(major ? 22 : 12) * invZ}
                    />
                    {major && glyph && (
                      <g transform={`translate(${cx}, ${cy})`}>
                        <circle
                          r={148 * invZ}
                          fill={col.badge}
                          fillOpacity={0.92}
                          stroke="#04060a"
                          strokeWidth={24 * invZ}
                        />
                        <text
                          y={54 * invZ}
                          textAnchor="middle"
                          fill="#ffffff"
                          fontFamily="Barlow Condensed, sans-serif"
                          fontWeight="800"
                          fontSize={160 * invZ}
                        >
                          {glyph}
                        </text>
                      </g>
                    )}
                    {/* Only show short label when zoomed in past 1.5x */}
                    {zoom >= 1.5 && (
                      <text
                        x={cx}
                        y={s.bounds.y + s.bounds.h - 28 * invZ}
                        textAnchor="middle"
                        fill="#ffffff"
                        stroke="#04060a"
                        strokeWidth={20 * invZ}
                        paintOrder="stroke"
                        fontFamily="Barlow Condensed, sans-serif"
                        fontWeight="700"
                        fontSize={118 * invZ}
                        pointerEvents="none"
                      >
                        {s.shortName}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* GPS Dashed Route Line (to Waypoint or Active Mission) */}
              {gpsTarget && (
                <g pointerEvents="none">
                  <line
                    x1={minimap.playerX}
                    y1={minimap.playerY}
                    x2={gpsTarget.x}
                    y2={gpsTarget.y}
                    stroke="#04060a"
                    strokeOpacity={0.65}
                    strokeWidth={46 * invZ}
                    strokeDasharray={`${110 * invZ} ${68 * invZ}`}
                  />
                  <line
                    x1={minimap.playerX}
                    y1={minimap.playerY}
                    x2={gpsTarget.x}
                    y2={gpsTarget.y}
                    stroke={gpsTarget.isCustom ? '#facc15' : '#38bdf8'}
                    strokeWidth={28 * invZ}
                    strokeDasharray={`${110 * invZ} ${68 * invZ}`}
                  />
                </g>
              )}

              {/* Stealable Cars (Factoría) */}
              {showLayer('loot') &&
                minimap.cars.map((c) => (
                  <g
                    key={c.id}
                    transform={`translate(${c.x}, ${c.y})`}
                    className="cursor-pointer"
                    onClick={(e) =>
                      selectPoiStop(e, {
                        id: c.id,
                        label: c.broken ? 'Auto dañado' : c.hasKey ? 'Auto (Llave)' : 'Auto',
                        x: c.x,
                        y: c.y,
                        color: c.broken ? '#52525b' : c.hasKey ? '#22c55e' : '#eab308',
                        kind: 'car',
                      })
                    }
                  >
                    <circle
                      r={104 * invZ}
                      fill={c.broken ? '#27272a' : c.hasKey ? '#16a34a' : '#ca8a04'}
                      stroke="#04060a"
                      strokeWidth={22 * invZ}
                    />
                    <rect
                      x={-48 * invZ}
                      y={-28 * invZ}
                      width={96 * invZ}
                      height={56 * invZ}
                      rx={14 * invZ}
                      fill="#ffffff"
                    />
                  </g>
                ))}

              {/* Power Breakers & Stations */}
              {showLayer('power') &&
                minimap.breakers.map((b) => (
                  <g
                    key={b.id}
                    transform={`translate(${b.x}, ${b.y})`}
                    className="cursor-pointer"
                    onClick={(e) =>
                      selectPoiStop(e, {
                        id: b.id,
                        label: b.powered ? 'Luz ON' : 'Sin Luz',
                        x: b.x,
                        y: b.y,
                        color: b.powered ? '#fbbf24' : '#ef4444',
                        kind: 'breaker',
                        meta: b.sector,
                      })
                    }
                  >
                    <circle
                      r={118 * invZ}
                      fill={b.powered ? 'rgba(15,23,42,0.88)' : 'rgba(220,38,38,0.88)'}
                      stroke={b.powered ? '#f59e0b' : '#ffffff'}
                      strokeWidth={22 * invZ}
                    />
                    <polygon
                      points={`${18 * invZ},${-64 * invZ} ${-44 * invZ},${12 * invZ} ${4 * invZ},${12 * invZ} ${-18 * invZ},${64 * invZ} ${44 * invZ},${-12 * invZ} ${-4 * invZ},${-12 * invZ}`}
                      fill={b.powered ? '#fbbf24' : '#ffffff'}
                    />
                  </g>
                ))}

              {/* CCTV Cameras */}
              {showLayer('cameras') &&
                minimap.cameras.map((cam) => (
                  <g
                    key={cam.id}
                    transform={`translate(${cam.x}, ${cam.y})`}
                    className="cursor-pointer"
                    onClick={(e) =>
                      selectPoiStop(e, {
                        id: cam.id,
                        label: `Cam ${cam.code}`,
                        x: cam.x,
                        y: cam.y,
                        color: cam.powered ? '#38bdf8' : '#ef4444',
                        kind: 'camera',
                        meta: cam.powered ? 'ON' : 'OFF',
                      })
                    }
                  >
                    <circle
                      r={72 * invZ}
                      fill={cam.powered ? 'rgba(14,165,233,0.85)' : 'rgba(220,38,38,0.8)'}
                      stroke="#04060a"
                      strokeWidth={18 * invZ}
                    />
                    <circle r={26 * invZ} fill="#ffffff" />
                  </g>
                ))}

              {/* Charging Outlets with Tablet */}
              {showLayer('cameras') &&
                minimap.chargingOutlets.map((o) =>
                  o.hasTablet ? (
                    <g key={o.id} transform={`translate(${o.x}, ${o.y})`}>
                      <circle r={130 * invZ} fill="#0891b2" stroke="#22d3ee" strokeWidth={24 * invZ} />
                      <rect x={-44 * invZ} y={-30 * invZ} width={88 * invZ} height={60 * invZ} rx={10 * invZ} fill="#ffffff" />
                    </g>
                  ) : null
                )}

              {/* Escape Parts / Supply Drops / Power-ups */}
              {showLayer('loot') &&
                minimap.escapeParts
                  .filter((ep) => !ep.collected)
                  .map((ep) => (
                    <g
                      key={ep.id}
                      transform={`translate(${ep.x}, ${ep.y})`}
                      className="cursor-pointer"
                      onClick={(e) =>
                        selectPoiStop(e, {
                          id: ep.id,
                          label: ep.label,
                          x: ep.x,
                          y: ep.y,
                          color: '#38bdf8',
                          kind: 'objective',
                          meta: ep.sector,
                        })
                      }
                    >
                      <polygon
                        points={`0,${-145 * invZ} ${145 * invZ},0 0,${145 * invZ} ${-145 * invZ},0`}
                        fill="#ffffff"
                        stroke="#04060a"
                        strokeWidth={28 * invZ}
                      />
                      <polygon
                        points={`0,${-75 * invZ} ${75 * invZ},0 0,${75 * invZ} ${-75 * invZ},0`}
                        fill="#0284c7"
                      />
                    </g>
                  ))}

              {showLayer('loot') &&
                minimap.supplyDrops.map((drop) => (
                  <g
                    key={drop.id}
                    transform={`translate(${drop.x}, ${drop.y})`}
                    className="cursor-pointer"
                    onClick={(e) =>
                      selectPoiStop(e, {
                        id: drop.id,
                        label: 'Suministro',
                        x: drop.x,
                        y: drop.y,
                        color: '#f59e0b',
                        kind: 'drop',
                        meta: drop.sector,
                      })
                    }
                  >
                    <circle r={155 * invZ} fill="rgba(245,158,11,0.3)" stroke="#f59e0b" strokeWidth={24 * invZ} className="animate-pulse" />
                    <rect x={-64 * invZ} y={-64 * invZ} width={128 * invZ} height={128 * invZ} rx={16 * invZ} fill="#f59e0b" stroke="#04060a" strokeWidth={22 * invZ} />
                  </g>
                ))}

              {showLayer('loot') &&
                minimap.powerUps.map((p, idx) => (
                  <g key={`${p.kind}-${idx}`} transform={`translate(${p.x}, ${p.y})`}>
                    <circle
                      r={76 * invZ}
                      fill={p.kind === 'tablet_cctv' ? '#0ea5e9' : '#eab308'}
                      stroke="#04060a"
                      strokeWidth={18 * invZ}
                    />
                  </g>
                ))}

              {/* Puzzles */}
              {showLayer('objectives') &&
                minimap.puzzles.map((pz, idx) => (
                  <g
                    key={pz.id}
                    transform={`translate(${pz.x}, ${pz.y})`}
                    className="cursor-pointer"
                    onClick={(e) =>
                      selectPoiStop(e, {
                        id: pz.id,
                        label: pz.shortLabel,
                        x: pz.x,
                        y: pz.y,
                        floor: pz.floor,
                        color: pz.solved ? '#4ade80' : '#c084fc',
                        kind: 'puzzle',
                        meta: pz.solved ? '✓' : pz.floor === 1 ? 'P2' : 'PB',
                      })
                    }
                  >
                    <polygon
                      points={`0,${-138 * invZ} ${138 * invZ},0 0,${138 * invZ} ${-138 * invZ},0`}
                      fill={pz.solved ? '#16a34a' : '#9333ea'}
                      stroke="#04060a"
                      strokeWidth={24 * invZ}
                    />
                    <text
                      y={42 * invZ}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="800"
                      fontSize={96 * invZ}
                    >
                      {pz.solved ? '✓' : idx + 1}
                    </text>
                  </g>
                ))}

              {/* Escape Routes */}
              {showLayer('objectives') &&
                minimap.escapeRoutes.map((er) => (
                  <g
                    key={er.id}
                    transform={`translate(${er.x}, ${er.y})`}
                    className="cursor-pointer"
                    onClick={(e) =>
                      selectPoiStop(e, {
                        id: er.id,
                        label: er.name,
                        x: er.x,
                        y: er.y,
                        color: er.ready ? '#22c55e' : '#e2e8f0',
                        kind: 'escape',
                        meta: er.ready ? 'LISTO' : 'BLOQ',
                      })
                    }
                  >
                    <circle
                      r={195 * invZ}
                      fill={er.ready ? 'rgba(34,197,94,0.34)' : 'rgba(15,23,42,0.75)'}
                      stroke={er.ready ? '#4ade80' : '#ffffff'}
                      strokeWidth={28 * invZ}
                    />
                    <polygon
                      points={`0,${-88 * invZ} ${78 * invZ},${62 * invZ} ${-78 * invZ},${62 * invZ}`}
                      fill={er.ready ? '#4ade80' : '#ffffff'}
                    />
                  </g>
                ))}

              {/* Secret Escape */}
              {showLayer('objectives') && minimap.secretEscape && (
                <g
                  transform={`translate(${minimap.secretEscape.x}, ${minimap.secretEscape.y})`}
                  className="cursor-pointer"
                  onClick={(e) =>
                    selectPoiStop(e, {
                      id: 'secret_esc',
                      label: minimap.secretEscape!.name,
                      x: minimap.secretEscape!.x,
                      y: minimap.secretEscape!.y,
                      color: '#facc15',
                      kind: 'escape',
                      meta: '★',
                    })
                  }
                >
                  <circle r={220 * invZ} fill="rgba(250,204,21,0.3)" stroke="#facc15" strokeWidth={30 * invZ} className="animate-pulse" />
                  <text y={68 * invZ} textAnchor="middle" fill="#facc15" stroke="#04060a" strokeWidth={24 * invZ} paintOrder="stroke" fontSize={190 * invZ} fontWeight="900">
                    ★
                  </text>
                </g>
              )}

              {/* Companions */}
              {minimap.companions
                .filter((c) => c.alive)
                .map((c) => (
                  <g
                    key={c.id}
                    transform={`translate(${c.x}, ${c.y})`}
                    className="cursor-pointer"
                    onClick={(e) =>
                      selectPoiStop(e, {
                        id: c.id,
                        label: c.name,
                        x: c.x,
                        y: c.y,
                        color: c.betrayed ? '#dc2626' : '#34d399',
                        kind: 'companion',
                        meta: c.betrayed ? '!' : 'OK',
                      })
                    }
                  >
                    <circle
                      r={102 * invZ}
                      fill={c.betrayed ? '#dc2626' : '#10b981'}
                      stroke="#04060a"
                      strokeWidth={22 * invZ}
                    />
                    <circle r={36 * invZ} fill="#ffffff" />
                  </g>
                ))}

              {/* Danger: Revealed Killers & Super-Boss */}
              {showLayer('danger') &&
                minimap.revealedKillers.map((k, idx) => (
                  <g key={idx} transform={`translate(${k.x}, ${k.y})`} pointerEvents="none">
                    <circle r={108 * invZ} fill="rgba(220,38,38,0.38)" />
                    <circle r={56 * invZ} fill={k.chasing ? '#ff3b30' : '#ef4444'} stroke="#04060a" strokeWidth={18 * invZ} />
                  </g>
                ))}

              {showLayer('danger') && minimap.superBoss && (
                <g
                  transform={`translate(${minimap.superBoss.x}, ${minimap.superBoss.y})`}
                  className="cursor-pointer"
                  onClick={(e) =>
                    selectPoiStop(e, {
                      id: 'super_boss',
                      label: minimap.superBoss!.name,
                      x: minimap.superBoss!.x,
                      y: minimap.superBoss!.y,
                      color: '#dc2626',
                      kind: 'boss',
                      meta: 'JEFE',
                    })
                  }
                >
                  <circle r={255 * invZ} fill="rgba(220,38,38,0.34)" stroke="#ef4444" strokeWidth={30 * invZ} className="animate-pulse" />
                  <polygon
                    points={`0,${-135 * invZ} ${135 * invZ},0 0,${135 * invZ} ${-135 * invZ},0`}
                    fill="#dc2626"
                    stroke="#ffffff"
                    strokeWidth={24 * invZ}
                  />
                </g>
              )}

              {/* Active Mission Pulse Ring */}
              {activeMission && (
                <circle
                  cx={activeMission.x}
                  cy={activeMission.y}
                  r={245 * invZ}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={26 * invZ}
                  strokeDasharray={`${80 * invZ} ${50 * invZ}`}
                  pointerEvents="none"
                />
              )}

              {/* Custom GPS Waypoint Pin */}
              {waypoint && (
                <g transform={`translate(${waypoint.x}, ${waypoint.y})`} pointerEvents="none">
                  <circle r={175 * invZ} fill="rgba(250,204,21,0.22)" stroke="#facc15" strokeWidth={24 * invZ} className="animate-pulse" />
                  <polygon
                    points={`0,0 ${-95 * invZ},${-190 * invZ} ${95 * invZ},${-190 * invZ}`}
                    fill="#facc15"
                    stroke="#04060a"
                    strokeWidth={22 * invZ}
                  />
                  <circle cy={-190 * invZ} r={96 * invZ} fill="#facc15" stroke="#04060a" strokeWidth={22 * invZ} />
                  <circle cy={-190 * invZ} r={34 * invZ} fill="#04060a" />
                </g>
              )}

              {/* PLAYER BEACON (GTA 5 / Fortnite arrow) */}
              <g transform={`translate(${minimap.playerX}, ${minimap.playerY})`} pointerEvents="none">
                <g transform={`rotate(${(minimap.playerFacing * 180) / Math.PI})`}>
                  <path
                    d={`M 0 0 L ${380 * invZ} ${-160 * invZ} A ${410 * invZ} ${410 * invZ} 0 0 1 ${380 * invZ} ${160 * invZ} Z`}
                    fill="rgba(56,189,248,0.26)"
                  />
                  <polygon
                    points={`${165 * invZ},0 ${-105 * invZ},${-94 * invZ} ${-52 * invZ},0 ${-105 * invZ},${94 * invZ}`}
                    fill="#ffffff"
                    stroke="#04060a"
                    strokeWidth={28 * invZ}
                  />
                </g>
                <circle r={240 * invZ} fill="none" stroke="#38bdf8" strokeWidth={22 * invZ} className="animate-pulse" />
              </g>

              {minimap.radarJammed && (
                <rect x={0} y={0} width={W} height={H} fill="rgba(220,38,38,0.14)" pointerEvents="none" />
              )}
            </svg>

            {/* FLOATING TOP BAR — Minimal, icon-first, mobile-friendly */}
            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
              <div
                data-testid="minimap-guidance"
                className="pointer-events-auto flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-black/80 backdrop-blur-md border border-white/20 shadow-lg min-w-0"
              >
                <span className="font-display text-xs sm:text-sm font-bold tracking-[0.12em] uppercase text-white truncate">
                  {mapTitle}
                </span>
                <span className="w-px h-3.5 bg-white/20 shrink-0" />
                <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] font-bold text-red-400 shrink-0">
                  <Skull className="w-3.5 h-3.5" />
                  {activeKillers}/{maxKillers}
                </span>
                <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] font-bold text-amber-300 shrink-0">
                  {poweredCount > 0 ? <Zap className="w-3.5 h-3.5" /> : <ZapOff className="w-3.5 h-3.5 text-red-400" />}
                  {poweredCount}/4
                </span>
                {mapLightActive && (
                  <span className="hidden sm:inline-flex items-center gap-1 font-mono-tabular text-[10px] font-bold text-sky-300 shrink-0">
                    <Sparkles className="w-3 h-3" /> ON
                  </span>
                )}
                {gpsTarget && (
                  <>
                    <span className="w-px h-3.5 bg-white/20 shrink-0 hidden sm:block" />
                    <span className="hidden sm:inline-flex items-center gap-1 font-mono-tabular text-[11px] font-bold text-[#38bdf8] shrink-0">
                      <Navigation className="w-3 h-3" />
                      {guidance.distMeters}m {guidance.direction}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                aria-label="Cerrar mapa"
                onClick={() => onSetExpanded(false)}
                className="pointer-events-auto inline-flex items-center justify-center w-9 h-9 sm:w-auto sm:h-9 sm:px-3 gap-1.5 rounded-full bg-black/85 hover:bg-red-600/80 backdrop-blur-md border border-white/25 text-white cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={2.5} />
                <span className="hidden sm:inline text-xs font-hud uppercase tracking-[0.12em] font-bold">Cerrar</span>
              </button>
            </div>

            {/* FLOATING FILTER CHIPS (icon-first pills) */}
            <div className="absolute top-14 left-2.5 flex items-center gap-1.5 overflow-x-auto max-w-[calc(100%-70px)] no-scrollbar pointer-events-auto">
              {filters.map((f) => {
                const active = activeFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveFilter(f.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-hud font-bold uppercase tracking-[0.06em] border backdrop-blur-md transition-colors cursor-pointer shrink-0 ${
                      active
                        ? 'bg-[#38bdf8] text-black border-[#38bdf8]'
                        : 'bg-black/75 text-white/80 border-white/20 hover:border-white/45'
                    }`}
                  >
                    {f.icon}
                    <span className="hidden sm:inline">{f.label}</span>
                  </button>
                );
              })}
            </div>

            {/* FLOATING ZOOM & CENTER CONTROLS (right side, touch-friendly) */}
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex flex-col gap-1.5 pointer-events-auto">
              <button
                type="button"
                aria-label="Acercar"
                onClick={() => setZoom((z) => Math.min(3.5, z * 1.35))}
                className="w-9 h-9 rounded-full bg-black/80 hover:bg-white/15 backdrop-blur-md border border-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Alejar"
                onClick={() =>
                  setZoom((z) => {
                    const next = Math.max(1, z * 0.74);
                    if (next <= 1.02) setPan({ x: 0, y: 0 });
                    return next;
                  })
                }
                className="w-9 h-9 rounded-full bg-black/80 hover:bg-white/15 backdrop-blur-md border border-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Centrar en mí"
                onClick={handleCenterPlayer}
                className="w-9 h-9 rounded-full bg-[#38bdf8]/90 hover:bg-[#38bdf8] backdrop-blur-md border border-white/40 text-black flex items-center justify-center cursor-pointer shadow-lg"
              >
                <LocateFixed className="w-4 h-4" strokeWidth={2.5} />
              </button>
              {zoom > 1.05 && (
                <button
                  type="button"
                  aria-label="Ver todo"
                  onClick={handleResetView}
                  className="w-9 h-9 rounded-full bg-black/80 hover:bg-white/15 backdrop-blur-md border border-white/25 text-white flex items-center justify-center cursor-pointer text-[10px] font-mono-tabular font-bold"
                >
                  1x
                </button>
              )}
            </div>

            {/* INTERACTIVE SELECTED POI MINI-CARD (appears only when tapping a blip!) */}
            {selectedPoi && selectedPoiDistance && (
              <div
                data-testid="sector-details"
                className="pointer-events-auto absolute bottom-16 left-2.5 right-2.5 sm:right-auto sm:w-auto flex items-center justify-between gap-3 px-3 py-2 rounded-2xl bg-black/88 backdrop-blur-md border border-white/25 shadow-2xl"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: selectedPoi.color }} />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-hud font-bold text-white truncate">
                      {selectedPoi.label}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular text-white/70">
                      <span>{selectedPoiDistance.m}m {selectedPoiDistance.dir}</span>
                      {selectedPoi.meta && <span>· {selectedPoi.meta}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {selectedPoi.kind === 'waypoint' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setWaypoint(null);
                        setSelectedPoi(null);
                      }}
                      className="px-2.5 py-1.5 rounded-full bg-red-500/85 text-white text-[10px] font-hud font-bold uppercase cursor-pointer"
                    >
                      Quitar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setWaypoint({ x: selectedPoi.x, y: selectedPoi.y })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[#facc15] text-black text-[10px] font-hud font-bold uppercase cursor-pointer"
                    >
                      <MapPin className="w-3 h-3" />
                      Ruta
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="Cerrar detalle"
                    onClick={() => setSelectedPoi(null)}
                    className="w-7 h-7 rounded-full bg-white/10 text-white/80 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* FLOATING BOTTOM BAR — Sector jump pills + compact icon legend */}
            <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
              <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-full bg-black/80 backdrop-blur-md border border-white/20">
                {SECTOR_ORDER.map((sid) => {
                  const sel = activeSector === sid;
                  const pwr = minimap.sectorPower[sid];
                  return (
                    <button
                      key={sid}
                      type="button"
                      data-sector-btn={sid}
                      title={SECTOR_NAMES[sid]}
                      onClick={() => handleJumpSector(sid)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-mono-tabular font-bold transition-colors cursor-pointer ${
                        sel ? 'bg-white text-black' : 'text-white/75 hover:text-white'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${pwr ? 'bg-emerald-400' : 'bg-red-500'}`} />
                      {sid}
                    </button>
                  );
                })}
              </div>

              {/* Ultra-compact icon legend (zero prose!) */}
              <div className="pointer-events-auto hidden md:flex items-center gap-3 px-3 py-1.5 rounded-full bg-black/80 backdrop-blur-md border border-white/20 text-[10px] font-mono-tabular text-white/80">
                <span className="inline-flex items-center gap-1 text-white"><Crosshair className="w-3 h-3 text-[#38bdf8]" /> Tú</span>
                <span className="inline-flex items-center gap-1"><MapPin className="w-3 h-3 text-[#facc15]" /> Pin</span>
                <span className="inline-flex items-center gap-1"><Puzzle className="w-3 h-3 text-[#c084fc]" /> Pz</span>
                <span className="inline-flex items-center gap-1"><Flag className="w-3 h-3 text-[#4ade80]" /> Salida</span>
                <span className="inline-flex items-center gap-1"><Star className="w-3 h-3 text-[#facc15]" /> ★</span>
                <span className="inline-flex items-center gap-1"><Users className="w-3 h-3 text-[#34d399]" /> Aliado</span>
                <span className="inline-flex items-center gap-1"><Skull className="w-3 h-3 text-[#ef4444]" /> Jefe</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
});
