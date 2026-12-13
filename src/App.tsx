/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GlobalConfigModal } from './components/GlobalConfigModal';
import { InventoryWheel } from './components/InventoryWheel';
import { LandscapeGuard, tryEnterMobileLandscape } from './components/LandscapeGuard';
import { MapIntroCinematic } from './components/MapIntroCinematic';
import { PuzzleModal } from './components/PuzzleModal';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { WikiModal } from './components/WikiModal';
import { GlobalGameConfig, loadGlobalConfig, saveGlobalConfig } from './game/config';
import { PurgeGameEngine } from './game/engine';
import {
  ActivePuzzleView,
  DifficultyLevel,
  GameModeState,
  HudSnapshot,
  InventorySlotId,
  MapId,
  RunStats,
} from './game/types';

const INITIAL_HUD: HudSnapshot = {
  mapId: 'vecindario',
  escapeKind: 'car',
  hp: 100,
  maxHp: 100,
  stamina: 100,
  battery: 100,
  planks: 2,
  maxPlanks: 8,
  spareBatteries: 1,
  medkits: 1,
  mapLightCharges: 0,
  floor: 0,
  playerSector: 'SW',
  hasBat: false,
  batUses: 0,
  maxBatUses: 22,
  hasAxe: false,
  axeUses: 0,
  maxAxeUses: 18,
  hasMachete: false,
  macheteUses: 0,
  maxMacheteUses: 28,
  hasPistol: false,
  pistolMag: 0,
  pistolMagSize: 10,
  pistolReserve: 0,
  ammo: 0,
  maxAmmo: 50,
  hasShotgun: false,
  shotgunMag: 0,
  shotgunMagSize: 6,
  shotgunReserve: 0,
  hasRifle: false,
  rifleMag: 0,
  rifleMagSize: 20,
  rifleReserve: 0,
  hasCrossbow: false,
  crossbowMag: 0,
  crossbowMagSize: 5,
  crossbowReserve: 0,
  hasFlash: false,
  flashCharges: 0,
  maxFlashCharges: 5,
  enemyBlindTimer: 0,
  gamepadConnected: false,
  equippedWeapon: 'none',
  reloading: false,
  reloadProgress: 0,
  hasCodeNote: false,
  discoveredCode: null,
  hasCircuitsSolved: false,
  hasKeypadSolved: false,
  hasWiresSolved: false,
  hasSequenceSolved: false,
  hasFrequencySolved: false,
  hasSignalActivated: false,
  escapePartsCollected: 0,
  escapePartsInstalled: 0,
  escapePartsTotal: 5,
  collectedPartNames: [],
  stolenResources: 0,
  requiredResources: 0,
  inVent: false,
  drivingCar: null,
  carKeysCount: 0,
  factoryPowerOn: true,
  factoryClueLevel: 0,
  finalAlertActive: false,
  activeHint: '',
  activeObjectiveLabel: '',
  activeObjectiveDist: 0,
  activeObjectiveFloor: 0,
  hasTakenTabletEver: false,
  hasTablet: false,
  tabletBattery: 0,
  tabletBroken: false,
  tabletSurgeCount: 0,
  tabletCharging: false,
  tabletChargingSector: null,
  mapLightTime: 0,
  weakenedTimer: 0,
  cursedTimer: 0,
  superBossAlert: null,
  superBossActive: false,
  superBossKind: 'gigante',
  superBossCountdown: 150,
  companions: [],
  hidingSpotLabel: null,
  flashlightOn: true,
  currentShelterName: null,
  clockText: '19:00',
  dayNumber: 1,
  phase: 'atardecer',
  phaseLabel: 'Atardecer',
  survivedSeconds: 0,
  cctvOpen: false,
  cctvIndex: 0,
  cctvCameraCode: 'CAM-01',
  cctvCameraLabel: 'Plaza',
  cctvPowered: true,
  cctvCount: 12,
  cctvSignalQuality: 98,
  nearCameraTerminal: false,
  canUseCctv: false,
  poweredSectors: 4,
  totalSectors: 4,
  activeKillers: 12,
  maxKillers: 16,
  missions: [],
  proximityAlerts: [],
  nearestKillerDist: 999,
  alertedKillers: 0,
  prompt: null,
  statusBanner: null,
  muted: false,
  secretEscapeUnlocked: false,
  matchTwist: {
    id: 'niebla_toxica',
    title: 'Niebla Tóxica',
    effectShort: 'Visión reducida',
  },
  activeChaosEvent: null,
  minimap: {
    mapId: 'vecindario',
    width: 10000,
    height: 7500,
    playerX: 1600,
    playerY: 4200,
    playerFacing: 0,
    playerFloor: 0,
    playerSector: 'SW',
    sectorPower: { NW: true, NE: true, SW: true, SE: true },
    riverRect: null,
    parkingRect: null,
    lockerRoomPos: null,
    cars: [],
    roads: [],
    shelters: [],
    breakers: [],
    cameraTerminals: [],
    cameras: [],
    chargingOutlets: [],
    puzzles: [],
    codeNotePos: null,
    stations: [],
    ventTunnels: [],
    escapeParts: [],
    escapeRoutes: [],
    powerUps: [],
    companions: [],
    superBoss: null,
    revealedKillers: [],
    secretEscape: null,
    supplyDrops: [],
    radarJammed: false,
  },
  sessionSeed: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PurgeGameEngine | null>(null);
  const modeRef = useRef<GameModeState>('title');
  const portraitAutoPausedRef = useRef(false);

  const [mode, setMode] = useState<GameModeState>('title');
  const [mapId, setMapId] = useState<MapId>('vecindario');
  const [companionCount, setCompanionCount] = useState<number>(1);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('normal');
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runStats, setRunStats] = useState<RunStats | null>(null);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [activePuzzle, setActivePuzzle] = useState<ActivePuzzleView | null>(null);
  const [globalConfig, setGlobalConfig] = useState<GlobalGameConfig>(() => loadGlobalConfig());
  const [configOpen, setConfigOpen] = useState(false);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [cinematicMapId, setCinematicMapId] = useState<MapId | null>(null);

  const handleUpdateGlobalConfig = useCallback((next: GlobalGameConfig) => {
    setGlobalConfig(next);
    saveGlobalConfig(next);
    engineRef.current?.setGlobalConfig(next);
  }, []);

  const setInventoryState = useCallback((open: boolean) => {
    setInventoryOpen(open);
    engineRef.current?.setInventoryOpen(open);
    if (open) setMapExpanded(false);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new PurgeGameEngine(container, {
      onStateChange: (next) => {
        modeRef.current = next;
        setMode(next);
        if (next !== 'playing') {
          setMapExpanded(false);
          setInventoryOpen(false);
          setActivePuzzle(null);
        }
      },
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        if (snapshot.cctvOpen) {
          setMapExpanded(false);
          setInventoryOpen(false);
        }
      },
      onRunEnd: (stats) => {
        setMapExpanded(false);
        setInventoryOpen(false);
        setActivePuzzle(null);
        setRunStats(stats);
      },
      onMapWheel: (deltaY) => {
        if (deltaY < 0) {
          setInventoryOpen(false);
          engineRef.current?.setInventoryOpen(false);
          setMapExpanded(true);
        } else if (deltaY > 0) {
          setMapExpanded(false);
        }
      },
      onToggleMap: () => {
        setMapExpanded((prev) => {
          const next = !prev;
          if (next) {
            setInventoryOpen(false);
            engineRef.current?.setInventoryOpen(false);
          }
          return next;
        });
      },
      onToggleInventory: () => {
        setInventoryOpen((prev) => {
          const next = !prev;
          engineRef.current?.setInventoryOpen(next);
          if (next) setMapExpanded(false);
          return next;
        });
      },
      onOpenPuzzle: (puzzle) => {
        if (puzzle) {
          setMapExpanded(false);
          setInventoryOpen(false);
          engineRef.current?.setInventoryOpen(false);
        }
        setActivePuzzle(puzzle);
      },
    });
    engine.setGlobalConfig(loadGlobalConfig());
    engineRef.current = engine;

    // Expose read-only test hook for automated verification
    (window as unknown as { __purgeDebug?: () => ReturnType<PurgeGameEngine['getDebugSnapshot']> }).__purgeDebug =
      () => engine.getDebugSnapshot();

    // Support ?autostart=1&map=factoria|selva|vecindario&companions=2 for direct links & automated tests
    const params = new URLSearchParams(window.location.search);
    const rawMap = params.get('map');
    const paramMap: MapId =
      rawMap === 'factoria' ? 'factoria' : rawMap === 'selva' ? 'selva' : 'vecindario';
    const rawComp = params.get('companions');
    const paramComp = rawComp !== null ? Math.max(0, Math.min(2, Number(rawComp) || 0)) : 1;

    if (rawMap) {
      setMapId(paramMap);
      engine.setMapId(paramMap);
      if (paramMap === 'factoria') {
        setDifficulty('dificil');
        engine.setDifficulty('dificil');
      }
    }
    if (rawComp !== null) {
      setCompanionCount(paramComp);
      engine.setCompanionCount(paramComp);
    }
    if (params.get('autostart') === '1') {
      engine.startNewGame(424242, false, paramMap, paramComp);
    }

    const unlockOnce = () => {
      engine.unlockAudio();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      delete (window as unknown as { __purgeDebug?: unknown }).__purgeDebug;
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleSelectMap = (nextMap: MapId) => {
    setMapId(nextMap);
    engineRef.current?.setMapId(nextMap);
    if (nextMap === 'factoria' && difficulty === 'normal') {
      setDifficulty('dificil');
      engineRef.current?.setDifficulty('dificil');
    }
  };

  const handleSelectCompanions = (count: number) => {
    const clamped = Math.max(0, Math.min(2, count));
    setCompanionCount(clamped);
    engineRef.current?.setCompanionCount(clamped);
  };

  const handleSelectDifficulty = (d: DifficultyLevel) => {
    setDifficulty(d);
    engineRef.current?.setDifficulty(d);
  };

  const handleUseInventorySlot = (slot: InventorySlotId) => {
    engineRef.current?.useInventorySlot(slot);
  };

  const handlePortraitChange = useCallback((isPortraitBlocked: boolean) => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isPortraitBlocked) {
      if (modeRef.current === 'playing') {
        portraitAutoPausedRef.current = true;
        engine.togglePause();
      }
    } else if (portraitAutoPausedRef.current) {
      portraitAutoPausedRef.current = false;
      if (modeRef.current === 'paused') {
        engine.togglePause();
      }
    }
  }, []);

  const handleRequestStartMatch = () => {
    void tryEnterMobileLandscape();
    if (globalConfig.showIntroCinematic) {
      setCinematicMapId(mapId);
    } else {
      engineRef.current?.startNewGame(undefined, true, mapId, companionCount);
    }
  };

  const handleFinishCinematic = useCallback(() => {
    setCinematicMapId(null);
    engineRef.current?.startNewGame(undefined, true, mapId, companionCount);
  }, [mapId, companionCount]);

  return (
    <main className="relative w-screen h-screen w-[100dvw] h-[100dvh] overflow-hidden bg-[#07080a]">
      {/* Isolated Canvas Container: React HUD updates never tear down or reset the 60fps loop */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {mode === 'title' && !cinematicMapId && (
        <TitleOverlay
          mapId={mapId}
          onSelectMap={handleSelectMap}
          companionCount={companionCount}
          onSelectCompanions={handleSelectCompanions}
          difficulty={difficulty}
          onSelectDifficulty={handleSelectDifficulty}
          showIntroCinematic={globalConfig.showIntroCinematic}
          onToggleIntroCinematic={(enabled) =>
            handleUpdateGlobalConfig({ ...globalConfig, showIntroCinematic: enabled })
          }
          keybinds={globalConfig.keybinds}
          onOpenConfig={() => setConfigOpen(true)}
          onOpenWiki={() => setWikiOpen(true)}
          onStart={handleRequestStartMatch}
        />
      )}

      {cinematicMapId && (
        <MapIntroCinematic mapId={cinematicMapId} onFinish={handleFinishCinematic} />
      )}

      {mode === 'playing' && (
        <GameHud
          hud={hud}
          keybinds={globalConfig.keybinds}
          mapExpanded={mapExpanded}
          onSetMapExpanded={(exp) => {
            if (exp) setInventoryState(false);
            setMapExpanded(exp);
          }}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleFlashlight={() => engineRef.current?.triggerFlashlightToggle()}
          onToggleCctv={() => engineRef.current?.triggerCctvToggle()}
          onSelectCamera={(idx) => engineRef.current?.selectCctv(idx)}
          onPanCamera={(dx, dy) => engineRef.current?.panActiveCamera(dx, dy)}
          onOpenInventory={() => setInventoryState(!inventoryOpen)}
          onInteract={() => engineRef.current?.triggerInteract()}
          onAttack={() => engineRef.current?.triggerAttack()}
          onCycleWeapon={() => engineRef.current?.cycleWeapon()}
          onSelectWeapon={(w) => engineRef.current?.selectWeapon(w)}
          onReload={() => engineRef.current?.triggerReload()}
          onTouchMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
          onTouchSprint={(held) => engineRef.current?.setTouchSprint(held)}
        />
      )}

      {mode === 'playing' && inventoryOpen && !activePuzzle && (
        <InventoryWheel
          hud={hud}
          keybinds={globalConfig.keybinds}
          onUseSlot={handleUseInventorySlot}
          onClose={() => setInventoryState(false)}
        />
      )}

      {mode === 'playing' && activePuzzle && (
        <PuzzleModal
          key={activePuzzle.nodeId}
          puzzle={activePuzzle}
          securityCode={engineRef.current?.getDebugSnapshot().securityCode ?? '472'}
          onSolve={(nodeId) => engineRef.current?.completePuzzle(nodeId)}
          onMistake={(nodeId) => engineRef.current?.triggerPuzzleMistake(nodeId)}
          onClose={() => engineRef.current?.closePuzzle()}
        />
      )}

      {(mode === 'paused' || mode === 'gameover') && (
        <StatusModal
          mode={mode}
          stats={runStats}
          sensitivity={globalConfig.sensitivity}
          onChangeSensitivity={(sensitivity) =>
            handleUpdateGlobalConfig({ ...globalConfig, sensitivity })
          }
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => engineRef.current?.startNewGame(undefined, true, mapId, companionCount)}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {configOpen && (
        <GlobalConfigModal
          config={globalConfig}
          onChange={handleUpdateGlobalConfig}
          onClose={() => setConfigOpen(false)}
        />
      )}

      {wikiOpen && <WikiModal onClose={() => setWikiOpen(false)} />}

      <LandscapeGuard onPortraitChange={handlePortraitChange} />
    </main>
  );
}
