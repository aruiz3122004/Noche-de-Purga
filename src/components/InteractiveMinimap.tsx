import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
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

const SECTOR_NAMES: Record<SectorId, string> = {
  NW: 'Noroeste',
  NE: 'Noreste',
  SW: 'Suroeste',
  SE: 'Sureste',
};

const SECTOR_ORDER: SectorId[] = ['NW', 'NE', 'SW', 'SE'];

function getSectorRect(sid: SectorId, W: number, H: number): { name: string; rx: number; ry: number; rw: number; rh: number } {
  const hw = W / 2;
  const hh = H / 2;
  return {
    name: SECTOR_NAMES[sid],
    rx: sid.endsWith('E') ? hw : 0,
    ry: sid.startsWith('S') ? hh : 0,
    rw: hw,
    rh: hh,
  };
}

function getCardinalSpanish(dx: number, dy: number): string {
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg >= -22.5 && deg < 22.5) return 'Este';
  if (deg >= 22.5 && deg < 67.5) return 'Sureste';
  if (deg >= 67.5 && deg < 112.5) return 'Sur';
  if (deg >= 112.5 && deg < 157.5) return 'Suroeste';
  if (deg >= 157.5 || deg < -157.5) return 'Oeste';
  if (deg >= -157.5 && deg < -112.5) return 'Noroeste';
  if (deg >= -112.5 && deg < -67.5) return 'Norte';
  return 'Noreste';
}

function getBuildingOutline(category: LandmarkCategory, hasSecondFloor: boolean): {
  fill: string;
  stroke: string;
} {
  switch (category) {
    case 'hospital':
    case 'entrance':
      return { fill: 'rgba(185, 28, 28, 0.28)', stroke: '#f87171' };
    case 'police':
    case 'lab':
    case 'office':
      return { fill: 'rgba(37, 99, 235, 0.26)', stroke: '#60a5fa' };
    case 'school':
    case 'tower':
    case 'locker_room':
      return { fill: 'rgba(217, 119, 6, 0.28)', stroke: '#fbbf24' };
    case 'church':
    case 'altar':
    case 'foundry':
      return { fill: 'rgba(147, 51, 234, 0.26)', stroke: '#c084fc' };
    case 'temple':
    case 'warehouse':
      return { fill: 'rgba(16, 185, 129, 0.26)', stroke: '#34d399' };
    case 'cameras':
    case 'power_plant':
      return { fill: 'rgba(14, 165, 233, 0.34)', stroke: '#38bdf8' };
    case 'cabin':
      return { fill: 'rgba(180, 83, 9, 0.28)', stroke: '#f59e0b' };
    default:
      return hasSecondFloor
        ? { fill: 'rgba(15, 23, 42, 0.36)', stroke: 'rgba(241, 245, 249, 0.45)' }
        : { fill: 'rgba(15, 23, 42, 0.24)', stroke: 'rgba(203, 213, 225, 0.28)' };
  }
}

function sectorOfPos(x: number, y: number, W: number, H: number): SectorId {
  const east = x >= W / 2;
  const south = y >= H / 2;
  if (!south && !east) return 'NW';
  if (!south && east) return 'NE';
  if (south && !east) return 'SW';
  return 'SE';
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

  const guidance = useMemo(() => {
    const px = minimap.playerX;
    const py = minimap.playerY;
    const currentBuilding = minimap.shelters.find(
      (s) =>
        px >= s.bounds.x &&
        px <= s.bounds.x + s.bounds.w &&
        py >= s.bounds.y &&
        py <= s.bounds.y + s.bounds.h
    );
    const inParking =
      minimap.parkingRect !== null &&
      px >= minimap.parkingRect.x &&
      px <= minimap.parkingRect.x + minimap.parkingRect.w &&
      py >= minimap.parkingRect.y &&
      py <= minimap.parkingRect.y + minimap.parkingRect.h;

    const locationText = currentBuilding
      ? `${currentBuilding.shortName} (${minimap.playerFloor === 1 ? 'P2' : 'PB'})`
      : inParking
        ? 'Estacionamiento'
        : `Sector ${minimap.playerSector} (${SECTOR_NAMES[minimap.playerSector]})`;

    if (!activeMission) {
      return {
        locationText,
        direction: '',
        distMeters: 0,
        stepText: 'Busca la salida',
      };
    }

    const dx = activeMission.x - px;
    const dy = activeMission.y - py;
    const distMeters = Math.max(1, Math.round(Math.hypot(dx, dy) / 18));
    const direction = getCardinalSpanish(dx, dy);

    return {
      locationText,
      direction,
      distMeters,
      stepText: `${activeMission.shortLabel} · hacia el ${direction} (${distMeters}m)`,
    };
  }, [minimap, activeMission]);

  const sectorInfo = useMemo(() => {
    const s = activeSector;
    const powered = minimap.sectorPower[s];
    const shelters = minimap.shelters.filter((sh) => sh.sector === s);
    const puzzlesHere = minimap.puzzles.filter((pz) => pz.sector === s);
    const partsHere = minimap.escapeParts.filter((ep) => !ep.collected && ep.sector === s);
    const hasCodeNote = minimap.codeNotePos?.sector === s;
    const escapes = minimap.escapeRoutes.filter((e) => e.sector === s);
    const tablets = minimap.powerUps.filter((p) => p.sector === s && p.kind === 'tablet_cctv').length;
    const lights = minimap.powerUps.filter((p) => p.sector === s && p.kind === 'map_light').length;
    const camsHere = minimap.cameras.filter((c) => c.sector === s).length;
    const carsHere = minimap.cars.filter((c) => !c.broken && sectorOfPos(c.x, c.y, W, H) === s).length;
    const chargingTabletHere = minimap.chargingOutlets.some((o) => o.sector === s && o.hasTablet);
    const compsHere = minimap.companions.filter(
      (c) => c.alive && sectorOfPos(c.x, c.y, W, H) === s
    );
    const bossHere =
      minimap.superBoss && sectorOfPos(minimap.superBoss.x, minimap.superBoss.y, W, H) === s
        ? minimap.superBoss
        : null;

    const entries: { label: string; emphasis?: 'danger' | 'bright' | 'dim' }[] = [];
    if (bossHere) {
      entries.push({ label: `${bossHere.name.toUpperCase()} AQUÍ`, emphasis: 'danger' });
    }
    if (minimap.parkingRect && s === 'SW') {
      entries.push({ label: `Estacionamiento (${carsHere} autos)`, emphasis: 'bright' });
    }

    for (const sh of shelters) {
      if (
        sh.category === 'hospital' ||
        sh.category === 'police' ||
        sh.category === 'school' ||
        sh.category === 'church' ||
        sh.category === 'temple' ||
        sh.category === 'lab' ||
        sh.category === 'tower' ||
        sh.category === 'altar' ||
        sh.category === 'power_plant' ||
        sh.category === 'entrance' ||
        sh.category === 'warehouse' ||
        sh.category === 'foundry' ||
        sh.category === 'office' ||
        sh.category === 'locker_room' ||
        sh.isCameraRoom ||
        sh.category === 'market' ||
        sh.category === 'pharmacy' ||
        sh.category === 'bank'
      ) {
        entries.push({
          label: sh.shortName,
          emphasis:
            sh.isCameraRoom || sh.category === 'power_plant' || sh.category === 'locker_room'
              ? 'bright'
              : undefined,
        });
      }
    }

    for (const ep of partsHere) {
      entries.push({ label: `Pieza: ${ep.label}`, emphasis: 'bright' });
    }

    for (const pz of puzzlesHere) {
      entries.push({
        label: pz.solved ? `${pz.shortLabel} ✓` : pz.shortLabel,
        emphasis: pz.solved ? 'dim' : undefined,
      });
    }

    for (const st of minimap.stations.filter((x) => x.sector === s && x.kind === 'resource_stash')) {
      entries.push({
        label: st.done ? `${st.label} ✓` : st.label,
        emphasis: st.done ? 'dim' : 'bright',
      });
    }

    if (camsHere > 0) entries.push({ label: `${camsHere} cámaras` });
    if (chargingTabletHere) entries.push({ label: 'Tablet cargando', emphasis: 'bright' });

    for (const comp of compsHere) {
      entries.push({
        label: comp.betrayed ? `${comp.name} (Traidor)` : comp.name,
        emphasis: comp.betrayed ? 'danger' : undefined,
      });
    }

    if (hasCodeNote) entries.push({ label: 'Nota PIN', emphasis: 'bright' });
    if (tablets > 0) entries.push({ label: 'Tablet' });
    if (lights > 0) entries.push({ label: 'Bengala' });
    if (escapes.length > 0) {
      entries.push({ label: escapes[0].name, emphasis: 'bright' });
    }
    if (minimap.secretEscape && minimap.secretEscape.sector === s) {
      entries.push({ label: `★ ${minimap.secretEscape.name}`, emphasis: 'bright' });
    }
    const dropsHere = minimap.supplyDrops.filter((d) => d.sector === s).length;
    if (dropsHere > 0) {
      entries.push({ label: `Suministro aéreo (${dropsHere})`, emphasis: 'bright' });
    }

    const missionHere = activeMission && activeMission.sector === s ? activeMission : null;

    return {
      code: s,
      name: SECTOR_NAMES[s],
      powered,
      entries,
      missionHere,
    };
  }, [activeSector, minimap, activeMission, W, H]);

  const escapeLegendLabel = isFactoria
    ? 'Puerta de Entrada'
    : isSelva
      ? 'Bote del Río'
      : 'Auto de Escape';

  const bossLegendLabel = isFactoria ? 'Camioneta' : isSelva ? 'Chamán' : 'Gigante';

  // Ultra-fast 2D canvas renderer for the always-visible compact corner radar (replaces 300+ SVG DOM nodes!)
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
    const vw = 3600;
    const vh = 2700;
    const vx = Math.max(0, Math.min(W - vw, px - vw * 0.5));
    const vy = Math.max(0, Math.min(H - vh, py - vh * 0.5));

    ctx.fillStyle = '#06090e';
    ctx.fillRect(0, 0, cw, ch);

    // 1. Blit pre-baked static tactical minimap base (1 drawImage call!)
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

    // 2. Blackout sector tint
    for (const sid of SECTOR_ORDER) {
      if (minimap.sectorPower[sid]) continue;
      const meta = getSectorRect(sid, W, H);
      ctx.fillStyle = 'rgba(127, 29, 29, 0.28)';
      ctx.fillRect(toX(meta.rx), toY(meta.ry), (meta.rw / vw) * cw, (meta.rh / vh) * ch);
    }

    // 3. Stealable cars (Factoría)
    for (const c of minimap.cars) {
      const cx = toX(c.x);
      const cy = toY(c.y);
      if (cx < -10 || cx > cw + 10 || cy < -10 || cy > ch + 10) continue;
      ctx.fillStyle = c.broken ? '#27272a' : c.hasKey ? '#22c55e' : '#eab308';
      ctx.fillRect(cx - 5, cy - 3, 10, 6);
    }

    // 4. Stations
    for (const st of minimap.stations) {
      const cx = toX(st.x);
      const cy = toY(st.y);
      if (cx < -10 || cx > cw + 10 || cy < -10 || cy > ch + 10) continue;
      const col = st.kind === 'power_plant' ? (st.done ? '#38bdf8' : '#dc2626') : st.done ? '#4ade80' : '#ffffff';
      ctx.fillStyle = col;
      ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);
    }

    // 5. Uncollected escape parts (white diamonds)
    for (const ep of minimap.escapeParts) {
      if (ep.collected) continue;
      const cx = toX(ep.x);
      const cy = toY(ep.y);
      if (cx < -12 || cx > cw + 12 || cy < -12 || cy > ch + 12) continue;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#04060a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 5.5);
      ctx.lineTo(cx + 5.5, cy);
      ctx.lineTo(cx, cy + 5.5);
      ctx.lineTo(cx - 5.5, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 6. CCTV Cameras
    for (const cam of minimap.cameras) {
      const cx = toX(cam.x);
      const cy = toY(cam.y);
      if (cx < -8 || cx > cw + 8 || cy < -8 || cy > ch + 8) continue;
      ctx.fillStyle = cam.powered ? '#38bdf8' : '#dc2626';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Breakers
    for (const b of minimap.breakers) {
      const cx = toX(b.x);
      const cy = toY(b.y);
      if (cx < -10 || cx > cw + 10 || cy < -10 || cy > ch + 10) continue;
      ctx.fillStyle = b.powered ? '#fbbf24' : '#ef4444';
      ctx.beginPath();
      ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 8. Puzzles
    for (const pz of minimap.puzzles) {
      const cx = toX(pz.x);
      const cy = toY(pz.y);
      if (cx < -10 || cx > cw + 10 || cy < -10 || cy > ch + 10) continue;
      ctx.fillStyle = pz.solved ? '#4ade80' : '#c084fc';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 4.5);
      ctx.lineTo(cx + 4.5, cy);
      ctx.lineTo(cx, cy + 4.5);
      ctx.lineTo(cx - 4.5, cy);
      ctx.closePath();
      ctx.fill();
    }

    // 9. Escape routes & secret escape
    for (const er of minimap.escapeRoutes) {
      const cx = toX(er.x);
      const cy = toY(er.y);
      if (cx < -16 || cx > cw + 16 || cy < -16 || cy > ch + 16) continue;
      ctx.fillStyle = er.ready ? 'rgba(34, 197, 94, 0.38)' : 'rgba(220, 38, 38, 0.28)';
      ctx.strokeStyle = er.ready ? '#4ade80' : '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (minimap.secretEscape) {
      const cx = toX(minimap.secretEscape.x);
      const cy = toY(minimap.secretEscape.y);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 10. Supply drops
    for (const drop of minimap.supplyDrops) {
      const cx = toX(drop.x);
      const cy = toY(drop.y);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(cx - 4, cy - 4, 8, 8);
    }

    // 11. Dashed route line to active objective + off-screen edge arrow
    if (activeMission) {
      const mx = toX(activeMission.x);
      const my = toY(activeMission.y);
      const ptx = toX(px);
      const pty = toY(py);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(ptx, pty);
      ctx.lineTo(mx, my);
      ctx.stroke();
      ctx.setLineDash([]);

      const inside = mx >= 10 && mx <= cw - 10 && my >= 10 && my <= ch - 10;
      if (inside) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, 9, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const ang = Math.atan2(my - ch * 0.5, mx - cw * 0.5);
        const padX = cw * 0.43;
        const padY = ch * 0.41;
        const tx = Math.abs(Math.cos(ang)) > 0.001 ? padX / Math.abs(Math.cos(ang)) : 99999;
        const ty = Math.abs(Math.sin(ang)) > 0.001 ? padY / Math.abs(Math.sin(ang)) : 99999;
        const t = Math.min(tx, ty);
        const ax = cw * 0.5 + Math.cos(ang) * t;
        const ay = ch * 0.5 + Math.sin(ang) * t;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(ang);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#04060a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-4, -4);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-4, 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 12. Companions, revealed killers & super-boss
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
      ctx.arc(toX(k.x), toY(k.y), 3.5, 0, Math.PI * 2);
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

    // 13. Player "TÚ" beacon + directional cone
    const ptx = toX(px);
    const pty = toY(py);
    ctx.save();
    ctx.translate(ptx, pty);
    ctx.save();
    ctx.rotate(minimap.playerFacing);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 22, -0.42, 0.42);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.rotate(minimap.playerFacing);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#04060a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(7, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.font = '800 10px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#04060a';
    ctx.lineWidth = 3;
    ctx.strokeText('TÚ', 0, -12);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('TÚ', 0, -12);
    ctx.restore();

    // 14. North compass badge
    ctx.fillStyle = 'rgba(4,6,10,0.72)';
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cw - 14, 15, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 9px "Cinzel", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', cw - 14, 18);

    if (minimap.radarJammed) {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.18)';
      ctx.fillRect(0, 0, cw, ch);
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('INTERFERENCIA DE RADAR', cw * 0.5, 22);
    }
  }, [expanded, minimap, activeMission, W, H]);

  const renderMapSvg = (isLarge: boolean) => {
    const px = minimap.playerX;
    const py = minimap.playerY;
    const deg = (minimap.playerFacing * 180) / Math.PI;

    // Compact corner radar zooms onto a crisp 3600x2700 window centered on the player so the player
    // IMMEDIATELY understands where they are, which buildings surround them, and which way to go!
    const vw = isLarge ? W : 3600;
    const vh = isLarge ? H : 2700;
    const vx = isLarge ? 0 : Math.max(0, Math.min(W - vw, px - vw * 0.5));
    const vy = isLarge ? 0 : Math.max(0, Math.min(H - vh, py - vh * 0.5));
    const kScale = isLarge ? 1 : 0.42;

    // Edge pointer for off-screen objective on compact zoomed radar
    let edgeObjArrow: { x: number; y: number; deg: number } | null = null;
    if (!isLarge && activeMission) {
      const inside =
        activeMission.x >= vx + 120 &&
        activeMission.x <= vx + vw - 120 &&
        activeMission.y >= vy + 120 &&
        activeMission.y <= vy + vh - 120;
      if (!inside) {
        const cx = vx + vw * 0.5;
        const cy = vy + vh * 0.5;
        const dx = activeMission.x - cx;
        const dy = activeMission.y - cy;
        const ang = Math.atan2(dy, dx);
        const padX = vw * 0.43;
        const padY = vh * 0.41;
        const tx = Math.abs(Math.cos(ang)) > 0.001 ? padX / Math.abs(Math.cos(ang)) : 99999;
        const ty = Math.abs(Math.sin(ang)) > 0.001 ? padY / Math.abs(Math.sin(ang)) : 99999;
        const t = Math.min(tx, ty);
        edgeObjArrow = {
          x: cx + Math.cos(ang) * t,
          y: cy + Math.sin(ang) * t,
          deg: (ang * 180) / Math.PI,
        };
      }
    }

    return (
      <svg
        viewBox={`${vx} ${vy} ${vw} ${vh}`}
        className="w-full h-full block select-none"
        preserveAspectRatio={isLarge ? 'xMidYMid meet' : 'xMidYMid slice'}
      >
        {/* High-detail AI-generated tactical terrain backdrop */}
        <rect x={0} y={0} width={W} height={H} fill="#070a0f" />
        <image
          href={mapBackdrop}
          x={0}
          y={0}
          width={W}
          height={H}
          preserveAspectRatio="none"
          opacity={isLarge ? 0.84 : 0.9}
        />
        {/* Subtle dark contrast glaze so tactical icons & labels pop cleanly */}
        <rect
          x={0}
          y={0}
          width={W}
          height={H}
          fill={isLarge ? 'rgba(6, 9, 14, 0.34)' : 'rgba(6, 9, 14, 0.24)'}
        />

        {/* Eastern River highlight in La Selva */}
        {minimap.riverRect && (
          <g>
            <rect
              x={minimap.riverRect.x}
              y={minimap.riverRect.y}
              width={minimap.riverRect.w}
              height={minimap.riverRect.h}
              fill="rgba(14, 116, 144, 0.35)"
            />
            <line
              x1={minimap.riverRect.x}
              y1={0}
              x2={minimap.riverRect.x}
              y2={H}
              stroke="#38bdf8"
              strokeWidth={24 * kScale}
              strokeOpacity={0.75}
            />
            {isLarge && (
              <text
                x={minimap.riverRect.x + minimap.riverRect.w * 0.5}
                y={H * 0.5}
                textAnchor="middle"
                fill="#e0f2fe"
                stroke="#04070c"
                strokeWidth={26}
                paintOrder="stroke"
                fontFamily="Cinzel, Georgia, serif"
                fontWeight="700"
                fontSize="175"
                letterSpacing="26"
                transform={`rotate(-90 ${minimap.riverRect.x + minimap.riverRect.w * 0.5} ${H * 0.5})`}
              >
                RÍO
              </text>
            )}
          </g>
        )}

        {/* Estacionamiento Zone (La Factoría SW) */}
        {minimap.parkingRect && (
          <g>
            <rect
              x={minimap.parkingRect.x}
              y={minimap.parkingRect.y}
              width={minimap.parkingRect.w}
              height={minimap.parkingRect.h}
              rx={26}
              fill="rgba(250, 204, 21, 0.14)"
              stroke="#facc15"
              strokeWidth={24 * kScale}
              strokeDasharray={`${70 * kScale} ${40 * kScale}`}
            />
            <text
              x={minimap.parkingRect.x + minimap.parkingRect.w * 0.5}
              y={minimap.parkingRect.y + 150}
              textAnchor="middle"
              fill="#fef08a"
              stroke="#05070b"
              strokeWidth={isLarge ? 26 : 16}
              paintOrder="stroke"
              fontFamily="Barlow Condensed, sans-serif"
              fontWeight="700"
              fontSize={isLarge ? 132 : 92}
              letterSpacing="6"
            >
              ESTACIONAMIENTO
            </text>
          </g>
        )}

        {/* 4 Sector Quadrants (blackout tint + interactive selection in expanded view) */}
        {SECTOR_ORDER.map((sid) => {
          const meta = getSectorRect(sid, W, H);
          const powered = minimap.sectorPower[sid];
          const isSelected = isLarge && activeSector === sid;

          return (
            <g
              key={sid}
              onClick={
                isLarge
                  ? (e) => {
                      e.stopPropagation();
                      setSelectedSector(sid);
                    }
                  : undefined
              }
              onMouseEnter={isLarge ? () => setSelectedSector(sid) : undefined}
              className={isLarge ? 'cursor-pointer' : undefined}
            >
              <rect
                x={meta.rx}
                y={meta.ry}
                width={meta.rw}
                height={meta.rh}
                fill={
                  !powered
                    ? 'rgba(127, 29, 29, 0.28)'
                    : isSelected
                      ? 'rgba(255, 255, 255, 0.06)'
                      : 'transparent'
                }
                stroke={isSelected ? '#ffffff' : 'rgba(255,255,255,0.12)'}
                strokeWidth={isSelected ? 34 : 12 * kScale}
              />
              {isLarge && (
                <>
                  <text
                    x={meta.rx + (sid.endsWith('W') ? 180 : meta.rw - 180)}
                    y={meta.ry + (sid.startsWith('N') ? 290 : meta.rh - 140)}
                    textAnchor={sid.endsWith('W') ? 'start' : 'end'}
                    fill={!powered ? '#f87171' : isSelected ? '#ffffff' : 'rgba(255,255,255,0.75)'}
                    stroke="#04060a"
                    strokeWidth={32}
                    paintOrder="stroke"
                    fontFamily="Cinzel, Georgia, serif"
                    fontWeight="700"
                    fontSize={220}
                    letterSpacing="12"
                  >
                    {sid}
                  </text>
                  <text
                    x={meta.rx + (sid.endsWith('W') ? 180 : meta.rw - 180)}
                    y={meta.ry + (sid.startsWith('N') ? 430 : meta.rh - 340)}
                    textAnchor={sid.endsWith('W') ? 'start' : 'end'}
                    fill={!powered ? '#fca5a5' : 'rgba(255,255,255,0.82)'}
                    stroke="#04060a"
                    strokeWidth={24}
                    paintOrder="stroke"
                    fontFamily="Barlow Condensed, sans-serif"
                    fontWeight="700"
                    fontSize="190"
                  >
                    {meta.name.toUpperCase()} {!powered ? '· SIN LUZ' : ''}
                  </text>
                </>
              )}
            </g>
          );
        })}

        {/* Crisp Road Overlays aligned with actual walkable streets */}
        {minimap.roads.map((r, i) => (
          <rect
            key={i}
            x={r.x}
            y={r.y}
            width={r.w}
            height={r.h}
            fill={isSelva ? 'rgba(120, 90, 56, 0.25)' : 'rgba(148, 163, 184, 0.16)'}
            stroke={isFactoria ? 'rgba(250, 204, 21, 0.22)' : 'rgba(255, 255, 255, 0.12)'}
            strokeWidth={8 * kScale}
          />
        ))}

        {/* Building Footprints & High-Contrast Labels */}
        {minimap.shelters.map((s) => {
          const style = getBuildingOutline(s.category, s.hasSecondFloor);
          const isMajor =
            s.category === 'hospital' ||
            s.category === 'police' ||
            s.category === 'school' ||
            s.category === 'church' ||
            s.category === 'temple' ||
            s.category === 'lab' ||
            s.category === 'tower' ||
            s.category === 'altar' ||
            s.category === 'power_plant' ||
            s.category === 'entrance' ||
            s.category === 'locker_room' ||
            s.isCameraRoom;
          return (
            <g key={s.id}>
              <rect
                x={s.bounds.x}
                y={s.bounds.y}
                width={s.bounds.w}
                height={s.bounds.h}
                rx={18}
                fill={style.fill}
                stroke={style.stroke}
                strokeWidth={(isMajor ? 26 : 14) * kScale}
              />
              <text
                x={s.bounds.x + s.bounds.w / 2}
                y={s.bounds.y + s.bounds.h - (isLarge ? 34 : 22)}
                textAnchor="middle"
                fill="#ffffff"
                stroke="#04060a"
                strokeWidth={isLarge ? 26 : 16}
                paintOrder="stroke"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize={isLarge ? (isMajor ? 170 : 132) : isMajor ? 84 : 68}
              >
                {s.shortName}
              </text>
            </g>
          );
        })}

        {/* La Factoría Ventilation Duct Network */}
        {minimap.ventTunnels.map((vt, idx) => {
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
              strokeOpacity={0.75}
              strokeWidth={28 * kScale}
              strokeDasharray={`${80 * kScale} ${50 * kScale}`}
            />
          );
        })}

        {/* Stealable Cars (La Factoría) */}
        {minimap.cars.map((c) => (
          <g key={c.id} transform={`translate(${c.x}, ${c.y})`}>
            <rect
              x={-84 * kScale}
              y={-52 * kScale}
              width={168 * kScale}
              height={104 * kScale}
              rx={20 * kScale}
              fill={c.broken ? '#27272a' : c.hasKey ? '#22c55e' : '#eab308'}
              stroke="#04060a"
              strokeWidth={18 * kScale}
            />
            {isLarge && !c.broken && (
              <text
                y={-72}
                textAnchor="middle"
                fill={c.hasKey ? '#86efac' : '#fef08a'}
                stroke="#04060a"
                strokeWidth={18}
                paintOrder="stroke"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                fontSize="82"
              >
                {c.occupied ? 'AUTO' : c.hasKey ? 'LLAVE' : 'AUTO'}
              </text>
            )}
          </g>
        ))}

        {/* Facility Stations (Power Plant & Resource Stashes) */}
        {minimap.stations.map((st) => {
          const color =
            st.kind === 'power_plant'
              ? st.done
                ? '#38bdf8'
                : '#dc2626'
              : st.done
                ? '#4ade80'
                : '#ffffff';
          return (
            <g key={st.id} transform={`translate(${st.x}, ${st.y})`}>
              <rect
                x={-84 * kScale}
                y={-84 * kScale}
                width={168 * kScale}
                height={168 * kScale}
                rx={20 * kScale}
                fill="rgba(10,12,18,0.85)"
                stroke={color}
                strokeWidth={24 * kScale}
              />
              <circle r={34 * kScale} fill={color} />
            </g>
          );
        })}

        {/* Uncollected Escape Parts */}
        {minimap.escapeParts
          .filter((ep) => !ep.collected)
          .map((ep) => (
            <g key={ep.id} transform={`translate(${ep.x}, ${ep.y})`}>
              <polygon
                points={`0,${-140 * kScale} ${140 * kScale},0 0,${140 * kScale} ${-140 * kScale},0`}
                fill="rgba(255, 255, 255, 0.28)"
                stroke="#ffffff"
                strokeWidth={24 * kScale}
              />
              <circle r={46 * kScale} fill="#ffffff" />
              <text
                y={-166 * kScale}
                textAnchor="middle"
                fill="#ffffff"
                stroke="#04060a"
                strokeWidth={isLarge ? 24 : 14}
                paintOrder="stroke"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize={isLarge ? 118 : 82}
              >
                {ep.label}
              </text>
            </g>
          ))}

        {/* CCTV Cameras */}
        {minimap.cameras.map((cam) => (
          <g key={cam.id} transform={`translate(${cam.x}, ${cam.y})`}>
            <circle
              r={54 * kScale}
              fill={cam.powered ? 'rgba(56, 189, 248, 0.3)' : 'rgba(220, 38, 38, 0.32)'}
              stroke={cam.powered ? '#38bdf8' : '#dc2626'}
              strokeWidth={16 * kScale}
            />
            <circle r={24 * kScale} fill={cam.powered ? '#e0f2fe' : '#fca5a5'} />
          </g>
        ))}

        {/* Charging Outlets (Tablet plugged in) */}
        {minimap.chargingOutlets.map((o) =>
          o.hasTablet ? (
            <g key={o.id} transform={`translate(${o.x}, ${o.y})`}>
              <circle
                r={140 * kScale}
                fill="rgba(34, 211, 238, 0.34)"
                stroke="#22d3ee"
                strokeWidth={24 * kScale}
              />
              <rect
                x={-44 * kScale}
                y={-30 * kScale}
                width={88 * kScale}
                height={60 * kScale}
                rx={10 * kScale}
                fill="#ffffff"
                stroke="#083344"
                strokeWidth={12 * kScale}
              />
            </g>
          ) : null
        )}

        {/* Power Breakers */}
        {minimap.breakers.map((b) => (
          <g key={b.id} transform={`translate(${b.x}, ${b.y})`}>
            <circle
              r={92 * kScale}
              fill={b.powered ? 'rgba(15, 23, 42, 0.72)' : 'rgba(220, 38, 38, 0.45)'}
              stroke={b.powered ? '#f59e0b' : '#dc2626'}
              strokeWidth={20 * kScale}
            />
            <polygon
              points={`${14 * kScale},${-52 * kScale} ${-36 * kScale},${10 * kScale} ${2 * kScale},${10 * kScale} ${-16 * kScale},${54 * kScale} ${36 * kScale},${-10 * kScale} ${-2 * kScale},${-10 * kScale}`}
              fill={b.powered ? '#fbbf24' : '#fca5a5'}
            />
          </g>
        ))}

        {/* Power-ups */}
        {minimap.powerUps.map((p, idx) => (
          <g key={`${p.kind}-${idx}`} transform={`translate(${p.x}, ${p.y})`}>
            <circle
              r={82 * kScale}
              fill="rgba(15, 23, 42, 0.65)"
              stroke={p.kind === 'tablet_cctv' ? '#38bdf8' : '#facc15'}
              strokeWidth={18 * kScale}
            />
            {p.kind === 'tablet_cctv' ? (
              <rect x={-32 * kScale} y={-22 * kScale} width={64 * kScale} height={44 * kScale} rx={8 * kScale} fill="#ffffff" />
            ) : (
              <circle r={32 * kScale} fill="#facc15" />
            )}
          </g>
        ))}

        {/* Interactive Puzzle Nodes */}
        {minimap.puzzles.map((pz, idx) => (
          <g key={pz.id} transform={`translate(${pz.x}, ${pz.y})`}>
            <polygon
              points={`0,${-120 * kScale} ${120 * kScale},0 0,${120 * kScale} ${-120 * kScale},0`}
              fill={pz.solved ? 'rgba(34, 197, 94, 0.32)' : 'rgba(168, 85, 247, 0.42)'}
              stroke={pz.solved ? '#4ade80' : '#c084fc'}
              strokeWidth={22 * kScale}
            />
            <circle r={38 * kScale} fill={pz.solved ? '#86efac' : '#ffffff'} />
            {isLarge && (
              <text
                y={-148}
                textAnchor="middle"
                fill="#ffffff"
                stroke="#04060a"
                strokeWidth={22}
                paintOrder="stroke"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                fontSize="102"
              >
                P{idx + 1}·{pz.floor === 1 ? 'P2' : 'PB'}
              </text>
            )}
          </g>
        ))}

        {/* Dynamic Code Note Pin */}
        {minimap.codeNotePos && (
          <g transform={`translate(${minimap.codeNotePos.x}, ${minimap.codeNotePos.y})`}>
            <circle r={98 * kScale} fill="rgba(15,23,42,0.75)" stroke="#ffffff" strokeWidth={20 * kScale} />
            <rect x={-32 * kScale} y={-40 * kScale} width={64 * kScale} height={80 * kScale} rx={6 * kScale} fill="#ffffff" />
          </g>
        )}

        {/* Escape Point (Car / Boat / Entrance Gate) */}
        {minimap.escapeRoutes.map((er) => (
          <g key={er.id} transform={`translate(${er.x}, ${er.y})`}>
            <circle
              r={180 * kScale}
              fill={er.ready ? 'rgba(34, 197, 94, 0.38)' : 'rgba(220, 38, 38, 0.28)'}
              stroke={er.ready ? '#4ade80' : '#ffffff'}
              strokeWidth={28 * kScale}
            />
            <polygon
              points={`0,${-78 * kScale} ${68 * kScale},${50 * kScale} ${-68 * kScale},${50 * kScale}`}
              fill={er.ready ? '#4ade80' : '#ffffff'}
            />
            <text
              x={er.x < 1200 ? -120 * kScale : er.x > W - 1200 ? 120 * kScale : 0}
              y={-212 * kScale}
              textAnchor={er.x < 1200 ? 'start' : er.x > W - 1200 ? 'end' : 'middle'}
              fill={er.ready ? '#86efac' : '#ffffff'}
              stroke="#04060a"
              strokeWidth={isLarge ? 26 : 16}
              paintOrder="stroke"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="700"
              fontSize={isLarge ? 128 : 86}
            >
              {er.name.toUpperCase()}
            </text>
          </g>
        ))}

        {/* Revealed Secret Second Ending Escape (ONLY visible after solving all 5 puzzles!) */}
        {minimap.secretEscape && (
          <g transform={`translate(${minimap.secretEscape.x}, ${minimap.secretEscape.y})`}>
            <circle
              r={220 * kScale}
              fill="rgba(250, 204, 21, 0.34)"
              stroke="#facc15"
              strokeWidth={32 * kScale}
              className="animate-pulse"
            />
            <polygon
              points={`0,${-110 * kScale} ${110 * kScale},0 0,${110 * kScale} ${-110 * kScale},0`}
              fill="#facc15"
              stroke="#04060a"
              strokeWidth={22 * kScale}
            />
            <text
              y={-230 * kScale}
              textAnchor="middle"
              fill="#fef08a"
              stroke="#04060a"
              strokeWidth={isLarge ? 28 : 16}
              paintOrder="stroke"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="700"
              fontSize={isLarge ? 132 : 88}
            >
              ★ {minimap.secretEscape.name.toUpperCase()}
            </text>
          </g>
        )}

        {/* Active Supply Drop Flare Beacons */}
        {minimap.supplyDrops.map((drop) => (
          <g key={drop.id} transform={`translate(${drop.x}, ${drop.y})`}>
            <circle
              r={155 * kScale}
              fill="rgba(245, 158, 11, 0.34)"
              stroke="#f59e0b"
              strokeWidth={24 * kScale}
              className="animate-pulse"
            />
            <rect
              x={-58 * kScale}
              y={-58 * kScale}
              width={116 * kScale}
              height={116 * kScale}
              rx={14 * kScale}
              fill="#f59e0b"
              stroke="#04060a"
              strokeWidth={18 * kScale}
            />
            {isLarge && (
              <text
                y={-180}
                textAnchor="middle"
                fill="#fde68a"
                stroke="#04060a"
                strokeWidth={22}
                paintOrder="stroke"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize="110"
              >
                SUMINISTRO
              </text>
            )}
          </g>
        ))}

        {/* Bright Dashed Route Line from Player to Active Objective */}
        {activeMission && (
          <g>
            <line
              x1={px}
              y1={py}
              x2={activeMission.x}
              y2={activeMission.y}
              stroke="#38bdf8"
              strokeOpacity={0.8}
              strokeWidth={24 * kScale}
              strokeDasharray={`${95 * kScale} ${65 * kScale}`}
            />
            <circle
              cx={activeMission.x}
              cy={activeMission.y}
              r={260 * kScale}
              fill="none"
              stroke="#ffffff"
              strokeWidth={26 * kScale}
              strokeDasharray={`${72 * kScale} ${48 * kScale}`}
            />
          </g>
        )}

        {/* Companions */}
        {minimap.companions
          .filter((c) => c.alive)
          .map((c) => (
            <g key={c.id} transform={`translate(${c.x}, ${c.y})`}>
              <circle
                r={104 * kScale}
                fill={c.betrayed ? 'rgba(220, 38, 38, 0.42)' : 'rgba(52, 211, 153, 0.36)'}
                stroke={c.betrayed ? '#dc2626' : '#34d399'}
                strokeWidth={22 * kScale}
              />
              <circle r={44 * kScale} fill={c.betrayed ? '#dc2626' : '#ffffff'} />
              {isLarge && (
                <text
                  y={-130}
                  textAnchor="middle"
                  fill="#ffffff"
                  stroke="#04060a"
                  strokeWidth={20}
                  paintOrder="stroke"
                  fontFamily="Barlow Condensed, sans-serif"
                  fontWeight="700"
                  fontSize="106"
                >
                  {c.name}
                </text>
              )}
            </g>
          ))}

        {/* Revealed Enemies */}
        {minimap.revealedKillers.map((k, idx) => (
          <g key={idx} transform={`translate(${k.x}, ${k.y})`}>
            <circle r={104 * kScale} fill="rgba(220, 38, 38, 0.44)" />
            <circle
              r={52 * kScale}
              fill={k.chasing ? '#ff3b30' : '#ef4444'}
              stroke="#04060a"
              strokeWidth={18 * kScale}
            />
          </g>
        ))}

        {/* Active Super-Boss Marker */}
        {minimap.superBoss && (
          <g transform={`translate(${minimap.superBoss.x}, ${minimap.superBoss.y})`}>
            <circle
              r={260 * kScale}
              fill="rgba(220, 38, 38, 0.38)"
              stroke="#dc2626"
              strokeWidth={34 * kScale}
            />
            <polygon
              points={`0,${-130 * kScale} ${120 * kScale},0 0,${130 * kScale} ${-120 * kScale},0`}
              fill="#dc2626"
              stroke="#ffffff"
              strokeWidth={22 * kScale}
            />
            <text
              y={-195 * kScale}
              textAnchor="middle"
              fill="#ffffff"
              stroke="#04060a"
              strokeWidth={isLarge ? 26 : 16}
              paintOrder="stroke"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="700"
              fontSize={isLarge ? 136 : 92}
            >
              {minimap.superBoss.name.toUpperCase()}
            </text>
          </g>
        )}

        {/* UNMISTAKABLE PULSING "TÚ" PLAYER BEACON + DIRECTIONAL FLASHLIGHT CONE */}
        <g transform={`translate(${px}, ${py})`}>
          {/* Directional view cone */}
          <g transform={`rotate(${deg})`}>
            <path
              d={`M 0 0 L ${340 * kScale} ${-145 * kScale} A ${370 * kScale} ${370 * kScale} 0 0 1 ${340 * kScale} ${145 * kScale} Z`}
              fill="rgba(56, 189, 248, 0.24)"
            />
          </g>
          {/* High-contrast cyan/white concentric radar rings */}
          <circle
            r={275 * kScale}
            fill="rgba(56, 189, 248, 0.16)"
            stroke="#38bdf8"
            strokeWidth={22 * kScale}
            className="animate-pulse"
          />
          <circle
            r={165 * kScale}
            fill="rgba(56, 189, 248, 0.32)"
            stroke="#ffffff"
            strokeWidth={20 * kScale}
          />
          <g transform={`rotate(${deg})`}>
            <polygon
              points={`${135 * kScale},0 ${-86 * kScale},${-74 * kScale} ${-44 * kScale},0 ${-86 * kScale},${74 * kScale}`}
              fill="#ffffff"
              stroke="#04060a"
              strokeWidth={22 * kScale}
            />
          </g>
          {/* Crisp high-contrast "TÚ" label */}
          <text
            y={-215 * kScale}
            textAnchor="middle"
            fill="#ffffff"
            stroke="#04060a"
            strokeWidth={isLarge ? 32 : 20}
            paintOrder="stroke"
            fontFamily="Barlow Condensed, sans-serif"
            fontWeight="800"
            fontSize={isLarge ? 168 : 118}
            letterSpacing="8"
          >
            TÚ
          </text>
        </g>

        {/* Compact Radar Off-Screen Objective Arrow & North Compass */}
        {!isLarge && edgeObjArrow && (
          <g transform={`translate(${edgeObjArrow.x}, ${edgeObjArrow.y}) rotate(${edgeObjArrow.deg})`}>
            <polygon
              points="75,0 -48,-46 -22,0 -48,46"
              fill="#facc15"
              stroke="#04060a"
              strokeWidth={14}
            />
          </g>
        )}
        {!isLarge && (
          <g transform={`translate(${vx + vw - 155}, ${vy + 165})`}>
            <circle r={92} fill="rgba(4,6,10,0.72)" stroke="rgba(255,255,255,0.45)" strokeWidth={12} />
            <text
              y={34}
              textAnchor="middle"
              fill="#ffffff"
              fontFamily="Cinzel, Georgia, serif"
              fontWeight="700"
              fontSize="94"
            >
              N
            </text>
          </g>
        )}
        {minimap.radarJammed && (
          <g>
            <rect x={vx} y={vy} width={vw} height={vh} fill="rgba(220, 38, 38, 0.12)" />
            <text
              x={vx + vw * 0.5}
              y={vy + vh * 0.14}
              textAnchor="middle"
              fill="#fca5a5"
              stroke="#04060a"
              strokeWidth={isLarge ? 26 : 16}
              paintOrder="stroke"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
              fontSize={isLarge ? 140 : 94}
            >
              INTERFERENCIA DE RADAR
            </text>
          </g>
        )}
      </svg>
    );
  };

  return (
    <>
      {/* COMPACT CORNER LOCAL RADAR — zoomed around player with unmistakable TÚ beacon */}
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
          className="pointer-events-auto hidden md:flex [@media(max-height:520px)]:hidden flex-col gap-1.5 cursor-pointer w-[248px] group"
        >
          <div className="flex items-center justify-between text-[11px] font-hud uppercase tracking-[0.12em] text-white hud-text-shadow">
            <span className="font-bold truncate">
              {guidance.locationText}
            </span>
            <span className="inline-flex items-center gap-1 text-white/70 shrink-0 ml-2">
              <BindingBadge binding={mapToggleBinding} size="xs" />
              <span>Mapa</span>
            </span>
          </div>
          <div className="w-full aspect-[4/3] relative border border-white/35 group-hover:border-white/75 transition-colors shadow-[0_10px_28px_rgba(0,0,0,0.9)] overflow-hidden bg-[#06090e]">
            <canvas
              ref={compactCanvasRef}
              width={320}
              height={240}
              className="w-full h-full block"
            />
          </div>
          {activeMission && (
            <div className="flex items-center justify-between text-[11px] font-hud tracking-[0.06em] text-white/95 hud-text-shadow">
              <span className="truncate">
                <span className="text-[#dc2626] mr-1">▸</span>
                {activeMission.shortLabel}
              </span>
              <span className="font-mono-tabular text-[10px] text-white/75 shrink-0 ml-2">
                {guidance.direction} {guidance.distMeters}m
              </span>
            </div>
          )}
        </button>
      )}

      {/* EXPANDED INTERACTIVE TACTICAL MAP — Full AI Satellite Map + Crystal-Clear Guidance */}
      {expanded && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isFactoria ? 'Mapa de La Factoría' : isSelva ? 'Mapa de La Selva' : 'Mapa del Vecindario'}
          data-testid="minimap-expanded"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onSetExpanded(false)}
          className="fixed inset-0 z-30 pointer-events-auto bg-[#040508]/95 flex items-center justify-center p-2 sm:p-4"
        >
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-6xl max-h-[97dvh] flex flex-col gap-2.5 [@media(max-height:560px)]:grid [@media(max-height:560px)]:grid-cols-[minmax(0,1.45fr)_minmax(220px,0.85fr)] [@media(max-height:560px)]:gap-2.5 [@media(max-height:560px)]:items-stretch"
          >
            {/* Full Interactive Tactical Map Body — fills almost full height in landscape mobile! */}
            <div className="order-2 [@media(max-height:560px)]:order-1 flex items-center justify-center min-h-0">
              <div className="relative aspect-[4/3] h-[62vh] [@media(max-height:560px)]:h-[calc(100dvh-20px)] max-w-full max-h-full mx-auto border border-white/30 bg-[#070a0f] overflow-hidden shadow-[0_12px_36px_rgba(0,0,0,0.85)]">
                {renderMapSvg(true)}
              </div>
            </div>

            {/* Header, Guidance, Missions, Sectors & Legend */}
            <div className="order-1 [@media(max-height:560px)]:order-2 flex flex-col justify-between gap-2 [@media(max-height:560px)]:gap-1.5 min-h-0">
              <div className="flex flex-col gap-2 [@media(max-height:560px)]:gap-1.5">
                {/* Header — Title left, X Cerrar ALWAYS pinned top-right on same line */}
                <div className="flex items-center justify-between gap-2 pb-1.5 [@media(max-height:560px)]:pb-1 border-b border-white/15">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="font-display text-base sm:text-xl [@media(max-height:560px)]:text-sm font-bold tracking-[0.14em] uppercase text-white hud-title-shadow truncate">
                      {isFactoria ? 'La Factoría' : isSelva ? 'La Selva' : 'Vecindario'}
                    </span>
                    <span className="font-mono-tabular text-[10px] sm:text-xs text-white/65 shrink-0">
                      {activeKillers}/{maxKillers}
                      <span className="[@media(max-height:560px)]:hidden"> · {minimap.cameras.length} cámaras</span>
                      {mapLightActive ? ' · Radar' : ''}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-label="Cerrar mapa"
                    onClick={() => onSetExpanded(false)}
                    className="inline-flex items-center gap-1 bg-transparent border-0 p-1 -mr-1 text-xs [@media(max-height:560px)]:text-[11px] font-hud uppercase tracking-[0.14em] text-white/90 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" strokeWidth={2.4} />
                    <span>Cerrar</span>
                  </button>
                </div>

                {/* Clean Compact Guidance Card: Estás en -> Próximo paso */}
                <div
                  data-testid="minimap-guidance"
                  className="flex flex-wrap [@media(max-height:560px)]:flex-col items-start sm:items-center [@media(max-height:560px)]:items-start justify-between gap-x-6 gap-y-1 [@media(max-height:560px)]:bg-white/[0.04] [@media(max-height:560px)]:border [@media(max-height:560px)]:border-white/10 [@media(max-height:560px)]:px-2.5 [@media(max-height:560px)]:py-1.5 text-xs sm:text-sm [@media(max-height:560px)]:text-[11px] font-hud tracking-[0.05em] text-white hud-text-shadow"
                >
                  <span className="leading-snug">
                    <span className="text-[#38bdf8] font-bold uppercase mr-1.5">Estás en:</span>
                    <span className="font-semibold">{guidance.locationText}</span>
                  </span>
                  <span className="leading-snug">
                    <span className="text-[#dc2626] font-bold uppercase mr-1.5">▸ Paso:</span>
                    <span className="font-semibold">{guidance.stepText}</span>
                  </span>
                </div>

                {/* Mission Progress Row (hidden on ultra-compact landscape to avoid text clutter) */}
                <div className="flex [@media(max-height:560px)]:hidden flex-wrap items-center gap-x-4 gap-y-1 text-xs font-hud tracking-[0.08em]">
                  {missions.map((m) => {
                    const isCurrent = activeMission?.id === m.id && !m.done;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedSector(m.sector)}
                        className={`inline-flex items-center gap-1.5 pb-0.5 border-b transition-colors cursor-pointer ${
                          m.done
                            ? 'border-transparent text-white/35 line-through'
                            : isCurrent
                              ? 'border-[#dc2626] text-white font-semibold'
                              : 'border-transparent text-white/70 hover:text-white'
                        }`}
                      >
                        <span>{m.shortLabel}</span>
                        <span className="font-mono-tabular text-[10px] text-white/50">{m.sector}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Sector Selector + Concise Sector Details */}
                <div className="flex flex-col gap-1.5 [@media(max-height:560px)]:gap-1 pt-1 border-t border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3.5 [@media(max-height:560px)]:gap-2.5">
                      {SECTOR_ORDER.map((sid) => {
                        const sel = activeSector === sid;
                        const pwr = minimap.sectorPower[sid];
                        return (
                          <button
                            key={sid}
                            type="button"
                            data-sector-btn={sid}
                            onClick={() => setSelectedSector(sid)}
                            className={`font-mono-tabular text-xs [@media(max-height:560px)]:text-[11px] font-bold tracking-[0.14em] pb-0.5 border-b-2 transition-colors cursor-pointer ${
                              sel
                                ? 'border-[#dc2626] text-white'
                                : !pwr
                                  ? 'border-transparent text-white/40 hover:text-white'
                                  : 'border-transparent text-white/65 hover:text-white'
                            }`}
                          >
                            {sid}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2 font-hud text-xs [@media(max-height:560px)]:text-[11px] uppercase tracking-[0.1em] shrink-0">
                      <span className="font-bold text-white [@media(max-height:560px)]:hidden">
                        {sectorInfo.code} · {sectorInfo.name}
                      </span>
                      <span
                        className={`font-mono-tabular text-[10px] ${
                          sectorInfo.powered ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {sectorInfo.powered ? 'Luz ON' : 'Sin luz'}
                      </span>
                    </div>
                  </div>

                  <div
                    className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs [@media(max-height:560px)]:text-[11px] font-hud tracking-[0.04em] [@media(max-height:560px)]:max-h-[76px] [@media(max-height:560px)]:overflow-y-auto"
                    data-testid="sector-details"
                  >
                    {sectorInfo.entries.map((entry, i) => (
                      <React.Fragment key={i}>
                        {i > 0 && <span className="text-white/25">·</span>}
                        <span
                          className={
                            entry.emphasis === 'danger'
                              ? 'text-white font-bold underline decoration-[#dc2626] underline-offset-2'
                              : entry.emphasis === 'bright'
                                ? 'text-white font-semibold'
                                : entry.emphasis === 'dim'
                                  ? 'text-white/35 line-through'
                                  : 'text-white/70'
                          }
                        >
                          {entry.label}
                        </span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              </div>

              {/* Clean Minimal Legend pinned at bottom */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 border-t border-white/12 text-[10px] sm:text-[11px] text-white/70 font-mono-tabular">
                <span className="inline-flex items-center gap-1 text-white font-semibold">
                  <i className="inline-block w-2 h-2 rounded-full border-2 border-[#38bdf8] bg-white" /> Tú
                </span>
                {!isFactoria && (
                  <span className="inline-flex items-center gap-1">
                    <i className="inline-block w-2 h-2 border border-white rotate-45" /> Piezas
                  </span>
                )}
                {isFactoria && (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <i className="inline-block w-2.5 h-1.5 bg-[#eab308]" /> Autos
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <i className="inline-block w-2.5 h-0.5 bg-[#38bdf8]" /> Ductos
                    </span>
                  </>
                )}
                <span className="inline-flex items-center gap-1">
                  <i className="inline-block w-2 h-2 rounded-full bg-[#38bdf8]" /> Cám
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="inline-block w-2 h-2 bg-[#c084fc] rotate-45" /> Puzzle
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="inline-block w-2 h-2 bg-[#dc2626] rotate-45" /> {bossLegendLabel}
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="inline-block w-2 h-2 rounded-full bg-[#4ade80]" /> {escapeLegendLabel}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
});
