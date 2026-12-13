import React, { useEffect, useState } from 'react';
import {
  Axe,
  BatteryCharging,
  Crosshair,
  Flame,
  Flashlight,
  HeartPulse,
  Navigation,
  Sparkles,
  Sun,
  Sword,
  Swords,
  Tablet,
  Target,
  X,
} from 'lucide-react';
import { KeyBindings, matchesKeyboardCode } from '../game/config';
import { HudSnapshot, InventorySlotId } from '../game/types';
import { BindingBadge } from './Keycap';

interface InventoryWheelProps {
  hud: HudSnapshot;
  keybinds: KeyBindings;
  onUseSlot: (slot: InventorySlotId) => void;
  onClose: () => void;
}

interface WheelItem {
  id: InventorySlotId;
  keyLabel: string;
  keyCode: string;
  label: string;
  sublabel: string;
  detail: string;
  available: boolean;
  active?: boolean;
  danger?: boolean;
  icon: React.ReactNode;
}

export const InventoryWheel: React.FC<InventoryWheelProps> = ({
  hud,
  keybinds,
  onUseSlot,
  onClose,
}) => {
  const items: WheelItem[] = [
    {
      id: 'bat',
      keyLabel: keybinds.weapon1,
      keyCode: keybinds.weapon1,
      label: 'Bate',
      sublabel: hud.hasBat ? `${hud.batUses}/${hud.maxBatUses}` : '—',
      detail: hud.hasBat ? 'Aturde cuerpo a cuerpo' : 'No equipado',
      available: hud.hasBat && hud.batUses > 0,
      active: hud.equippedWeapon === 'bat',
      danger: hud.hasBat && hud.batUses <= 3,
      icon: <Sword className="w-4 h-4" />,
    },
    {
      id: 'axe',
      keyLabel: keybinds.weapon2,
      keyCode: keybinds.weapon2,
      label: 'Hacha',
      sublabel: hud.hasAxe ? `${hud.axeUses}/${hud.maxAxeUses}` : '—',
      detail: hud.hasAxe ? 'Corte pesado letal' : 'No equipada',
      available: hud.hasAxe && hud.axeUses > 0,
      active: hud.equippedWeapon === 'axe',
      danger: hud.hasAxe && hud.axeUses <= 2,
      icon: <Axe className="w-4 h-4" />,
    },
    {
      id: 'pistol',
      keyLabel: keybinds.weapon3,
      keyCode: keybinds.weapon3,
      label: '9mm',
      sublabel: hud.hasPistol ? `${hud.pistolMag}/${hud.pistolReserve}` : '—',
      detail: hud.hasPistol ? 'Pistola semiautomática' : 'No encontrada',
      available: hud.hasPistol,
      active: hud.equippedWeapon === 'pistol',
      danger: hud.hasPistol && hud.pistolMag === 0,
      icon: <Crosshair className="w-4 h-4" />,
    },
    {
      id: 'shotgun',
      keyLabel: keybinds.weapon4,
      keyCode: keybinds.weapon4,
      label: 'Escopeta',
      sublabel: hud.hasShotgun ? `${hud.shotgunMag}/${hud.shotgunReserve}` : '—',
      detail: hud.hasShotgun ? 'Perdigones de alto impacto' : 'No encontrada',
      available: hud.hasShotgun,
      active: hud.equippedWeapon === 'shotgun',
      danger: hud.hasShotgun && hud.shotgunMag === 0,
      icon: <Flame className="w-4 h-4" />,
    },
    {
      id: 'machete',
      keyLabel: keybinds.weapon5,
      keyCode: keybinds.weapon5,
      label: 'Machete',
      sublabel: hud.hasMachete ? `${hud.macheteUses}/${hud.maxMacheteUses}` : '—',
      detail: hud.hasMachete ? 'Corte rápido de gran alcance' : 'No encontrado',
      available: hud.hasMachete && hud.macheteUses > 0,
      active: hud.equippedWeapon === 'machete',
      danger: hud.hasMachete && hud.macheteUses <= 3,
      icon: <Swords className="w-4 h-4" />,
    },
    {
      id: 'rifle',
      keyLabel: keybinds.weapon6,
      keyCode: keybinds.weapon6,
      label: 'Rifle',
      sublabel: hud.hasRifle ? `${hud.rifleMag}/${hud.rifleReserve}` : '—',
      detail: hud.hasRifle ? 'Ráfaga rápida de largo alcance' : 'No encontrado',
      available: hud.hasRifle,
      active: hud.equippedWeapon === 'rifle',
      danger: hud.hasRifle && hud.rifleMag === 0,
      icon: <Target className="w-4 h-4" />,
    },
    {
      id: 'crossbow',
      keyLabel: keybinds.weapon7,
      keyCode: keybinds.weapon7,
      label: 'Ballesta',
      sublabel: hud.hasCrossbow ? `${hud.crossbowMag}/${hud.crossbowReserve}` : '—',
      detail: hud.hasCrossbow ? 'Virotes silenciosos letales' : 'No encontrada',
      available: hud.hasCrossbow,
      active: hud.equippedWeapon === 'crossbow',
      danger: hud.hasCrossbow && hud.crossbowMag === 0,
      icon: <Navigation className="w-4 h-4" />,
    },
    {
      id: 'flash',
      keyLabel: keybinds.weapon8,
      keyCode: keybinds.weapon8,
      label: 'Destello',
      sublabel: hud.hasFlash ? `${hud.flashCharges}/${hud.maxFlashCharges}` : '—',
      detail: hud.hasFlash ? 'Ciega enemigos y jefes 10s' : 'No encontrado',
      available: hud.hasFlash && hud.flashCharges > 0,
      active: hud.equippedWeapon === 'flash',
      danger: hud.hasFlash && hud.flashCharges === 0,
      icon: <Sparkles className="w-4 h-4" />,
    },
    {
      id: 'tablet',
      keyLabel: keybinds.cctv,
      keyCode: keybinds.cctv,
      label: 'Tablet',
      sublabel: !hud.hasTablet
        ? '—'
        : hud.tabletBroken
          ? 'Averiada'
          : hud.tabletCharging
            ? `En ${hud.tabletChargingSector}`
            : `${hud.tabletBattery}% · ${hud.tabletSurgeCount}/5`,
      detail: !hud.hasTablet
        ? 'Acceso remoto a cámaras'
        : hud.tabletBroken
          ? 'Irreparable'
          : hud.tabletCharging
            ? 'Cargando en habitación'
            : 'Cámaras remotas',
      available: hud.hasTablet && !hud.tabletBroken && !hud.tabletCharging && hud.tabletBattery > 1,
      active: hud.cctvOpen,
      danger: hud.tabletBroken || hud.tabletSurgeCount >= 3,
      icon: <Tablet className="w-4 h-4" />,
    },
    {
      id: 'battery',
      keyLabel: '9',
      keyCode: 'Digit9',
      label: 'Baterías',
      sublabel: `x${hud.spareBatteries}`,
      detail: `Linterna ${hud.battery}%`,
      available: hud.spareBatteries > 0 && hud.battery < 98,
      icon: <BatteryCharging className="w-4 h-4" />,
    },
    {
      id: 'medkit',
      keyLabel: '0',
      keyCode: 'Digit0',
      label: 'Botiquín',
      sublabel: `x${hud.medkits}`,
      detail: `Salud ${hud.hp}/${hud.maxHp}`,
      available: hud.medkits > 0 && (hud.hp < hud.maxHp || hud.weakenedTimer > 0),
      icon: <HeartPulse className="w-4 h-4" />,
    },
    {
      id: 'map_light',
      keyLabel: 'L',
      keyCode: 'KeyL',
      label: 'Bengala',
      sublabel: `x${hud.mapLightCharges}`,
      detail: 'Ilumina todo el mapa',
      available: hud.mapLightCharges > 0,
      active: hud.mapLightTime > 0,
      icon: <Sun className="w-4 h-4" />,
    },
    {
      id: 'flashlight',
      keyLabel: keybinds.flashlight,
      keyCode: keybinds.flashlight,
      label: 'Linterna',
      sublabel: hud.flashlightOn ? `ON · ${hud.battery}%` : `OFF · ${hud.battery}%`,
      detail: 'Encender o apagar',
      available: hud.battery > 1,
      active: hud.flashlightOn,
      icon: <Flashlight className="w-4 h-4" />,
    },
  ];

  const [hovered, setHovered] = useState<InventorySlotId>('flash');
  const activeItem = items.find((it) => it.id === hovered) ?? items[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || matchesKeyboardCode(keybinds.inventory, e.code)) {
        e.preventDefault();
        onClose();
        return;
      }
      const match = items.find((it) => matchesKeyboardCode(it.keyCode, e.code));
      if (match) {
        e.preventDefault();
        onUseSlot(match.id);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, keybinds.inventory, onUseSlot, onClose]);

  const radius = 194;

  return (
    <div
      data-testid="inventory-wheel"
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040508]/86 select-none overflow-hidden"
      onClick={onClose}
    >
      <div
        className="relative w-[516px] h-[516px] flex items-center justify-center [@media(max-height:540px)]:scale-[0.68] [@media(max-width:520px)]:scale-[0.72]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimalist Radial Ring */}
        <div className="absolute inset-3 rounded-full border border-white/18 bg-[#07080c]/75 shadow-[0_0_80px_rgba(0,0,0,0.95)] pointer-events-none" />
        <div className="absolute inset-[148px] rounded-full border border-white/15 bg-[#090b10]/94 pointer-events-none" />

        {/* 13 Symmetrical Radial Slots with Physical Keycaps & Pure White Typography */}
        {items.map((item, idx) => {
          const angleDeg = -90 + (idx * 360) / items.length;
          const rad = (angleDeg * Math.PI) / 180;
          const x = Math.cos(rad) * radius;
          const y = Math.sin(rad) * radius;
          const isSelected = hovered === item.id;
          return (
            <button
              key={item.id}
              data-testid={`inv-slot-${item.id}`}
              onMouseEnter={() => setHovered(item.id)}
              onClick={() => {
                onUseSlot(item.id);
                onClose();
              }}
              style={{
                transform: `translate(${x}px, ${y}px)`,
              }}
              className={`absolute w-[82px] h-[58px] flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer hud-text-shadow ${
                isSelected
                  ? 'scale-110 text-white z-20'
                  : item.available || item.active
                    ? 'text-white/85 hover:text-white'
                    : 'text-white/35 hover:text-white/60'
              }`}
            >
              <div className="flex items-center gap-1">
                <BindingBadge binding={item.keyCode} size="xs" active={isSelected || item.active} />
                <span className={item.danger ? 'text-[#dc2626]' : 'text-white'}>{item.icon}</span>
              </div>
              <span
                className={`font-hud text-[11px] font-bold uppercase tracking-[0.08em] leading-none mt-1 truncate max-w-[80px] pb-0.5 border-b ${
                  isSelected ? 'border-[#dc2626]' : item.active ? 'border-white/70' : 'border-transparent'
                }`}
              >
                {item.label}
              </span>
              <span className="font-mono-tabular text-[10px] text-white/65 leading-none truncate max-w-[80px]">
                {item.sublabel}
              </span>
            </button>
          );
        })}

        {/* Central Readout Hub */}
        <div className="relative z-10 w-[206px] h-[206px] rounded-full flex flex-col items-center justify-center text-center px-4">
          <div className="flex items-center gap-1.5 text-[10px] font-mono-tabular uppercase tracking-[0.2em] text-white/55">
            <span>Inventario</span>
            <BindingBadge binding={keybinds.inventory} size="xs" />
          </div>
          <span className="font-display text-lg font-bold uppercase tracking-[0.12em] text-white mt-1 leading-tight">
            {activeItem.label}
          </span>
          <span className="font-mono-tabular text-xs font-bold text-white/85 mt-0.5">
            {activeItem.sublabel}
          </span>
          <p className="font-hud text-xs text-white/60 mt-1 leading-snug">
            {activeItem.detail}
          </p>
          <div className="flex items-center gap-2.5 font-mono-tabular text-[10px] uppercase tracking-[0.12em] text-white/75 mt-1.5">
            <span>Tablas {hud.planks}/{hud.maxPlanks}</span>
            {hud.escapePartsTotal > 0 && (
              <span>Piezas {hud.escapePartsCollected}/{hud.escapePartsTotal}</span>
            )}
          </div>
          <button
            onClick={onClose}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-hud uppercase tracking-[0.16em] text-white/65 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
