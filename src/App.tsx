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
import { MultiplayerLobbyModal } from './components/MultiplayerLobbyModal';
import { PuzzleModal } from './components/PuzzleModal';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { WikiModal } from './components/WikiModal';
import { GlobalGameConfig, loadGlobalConfig, saveGlobalConfig } from './game/config';
import { PurgeGameEngine } from './game/engine';
import { MultiplayerClient } from './multiplayer/client';
import { RoomStatePayload } from './multiplayer/protocol';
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
  const [loadingScreen, setLoadingScreen] = useState<{
    mapId: MapId;
    storyMode: boolean;
    progress: number;
    stage: string;
    ready: boolean;
    kind: 'single' | 'coop';
  } | null>(null);
  const loadSessionRef = useRef(0);
  const [mpOpen, setMpOpen] = useState(false);
  const [mpConnected, setMpConnected] = useState(false);
  const [mpConnecting, setMpConnecting] = useState(false);
  const [mpError, setMpError] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<RoomStatePayload | null>(null);
  const [coopStarted, setCoopStarted] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState<
    (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }) | null
  >(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
    );
  });
  const [coopNotices, setCoopNotices] = useState<{ id: number; text: string }[]>([]);
  const coopNoticeSeqRef = useRef(0);
  const pushCoopNotice = useCallback((text: string, durationMs = 4500) => {
    const id = ++coopNoticeSeqRef.current;
    setCoopNotices((prev) => [...prev.slice(-3), { id, text }]);
    window.setTimeout(() => {
      setCoopNotices((prev) => prev.filter((n) => n.id !== id));
    }, durationMs);
  }, []);
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return window.localStorage.getItem('noche_de_purga_player_name') || 'Superviviente';
    } catch {
      return 'Superviviente';
    }
  });
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const mpRoomRef = useRef<RoomStatePayload | null>(null);
  const pendingRejoinCodeRef = useRef<string | null>(null);
  const playerNameRef = useRef(playerName);
  const skinIdRef = useRef(globalConfig.skinId);
  playerNameRef.current = playerName;
  skinIdRef.current = globalConfig.skinId;
  mpRoomRef.current = mpRoom;

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(
        e as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
      );
    };
    const onAppInstalled = () => {
      setIsStandalone(true);
      setDeferredInstallPrompt(null);
      pushCoopNotice('¡Listo! Abre "Noche de Purga" desde tu pantalla de inicio.', 5500);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [pushCoopNotice]);

  const handleInstallPwa = useCallback(async () => {
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setDeferredInstallPrompt(null);
        pushCoopNotice(
          'Descargando app en Android... Cuando termine, ábrela desde tu pantalla de inicio (en Xiaomi/MIUI permite accesos directos).',
          7500
        );
      }
    } else {
      pushCoopNotice(
        'En Chrome Android: menú (⋮) → "Instalar aplicación" o "Añadir a pantalla de inicio". Si ya la instalaste, ábrela desde el ícono.',
        7000
      );
    }
  }, [deferredInstallPrompt, pushCoopNotice]);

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
      onCoopWorldEvent: (event) => {
        mpClientRef.current?.sendWorldEvent(event);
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
      mpClientRef.current?.disconnect();
      mpClientRef.current = null;
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
      delete (window as unknown as { __purgeDebug?: unknown }).__purgeDebug;
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  // Periodic multiplayer sync loop (20Hz player state incl. pause heartbeats; Bun broadcasts 20Hz delta snapshots)
  useEffect(() => {
    if ((mode !== 'playing' && mode !== 'paused') || !coopStarted || !mpRoom) return;
    let lastX = NaN;
    let lastY = NaN;
    let lastFacing = NaN;
    let lastFlags = '';
    let lastSentAt = 0;
    const playerTimer = window.setInterval(() => {
      const client = mpClientRef.current;
      const engine = engineRef.current;
      if (!client?.isConnected() || !engine) return;
      const state = engine.getLocalPlayerSyncState();
      const flags = `${state.floor}|${state.hp}|${state.flashlightOn ? 1 : 0}|${state.sprinting ? 1 : 0}|${state.inVent ? 1 : 0}|${state.hiding ? 1 : 0}|${state.weapon}|${state.swinging ? 1 : 0}|${state.muzzleFlash ? 1 : 0}|${state.paused ? 1 : 0}|${state.alive ? 1 : 0}`;
      const now = performance.now();
      if (
        state.x !== lastX ||
        state.y !== lastY ||
        state.facing !== lastFacing ||
        flags !== lastFlags ||
        now - lastSentAt >= 500
      ) {
        lastX = state.x;
        lastY = state.y;
        lastFacing = state.facing;
        lastFlags = flags;
        lastSentAt = now;
        client.sendPlayerState(state);
      }
    }, 50);

    return () => {
      window.clearInterval(playerTimer);
    };
  }, [mode, coopStarted, mpRoom]);

  const getOrConnectMpClient = useCallback(async () => {
    if (!mpClientRef.current) {
      mpClientRef.current = new MultiplayerClient({
        onConnectionChange: (conn) => setMpConnected(conn),
        onRoomState: (state) => {
          setMpError(null);
          setMpRoom(state);
          pendingRejoinCodeRef.current = state.started ? null : state.code;
        },
        onGameStarted: (payload) => {
          pendingRejoinCodeRef.current = null;
          setMpOpen(false);
          setMapId(payload.mapId);
          setDifficulty(payload.difficulty);
          const myId = mpRoomRef.current?.youId ?? '';
          const isHost = payload.hostId === myId;
          setMpRoom((prev) => (prev ? { ...prev, started: true, seed: payload.seed } : prev));
          setCoopStarted(true);
          void tryEnterMobileLandscape();
          const engine = engineRef.current;
          if (!engine) return;
          // Initialize coop world state immediately so incoming 20Hz server snapshots & events apply during loading
          engine.initCoopWorldImmediate(
            payload.seed,
            payload.mapId,
            payload.difficulty,
            payload.playerCount,
            myId,
            playerNameRef.current,
            isHost,
            payload.players
          );
          mpClientRef.current?.sendPlayerState(engine.getLocalPlayerSyncState());

          const sessionId = ++loadSessionRef.current;
          const startedAt = performance.now();
          setLoadingScreen({
            mapId: payload.mapId,
            storyMode: false,
            progress: 0.06,
            stage: 'Sincronizando sala y texturas...',
            ready: false,
            kind: 'coop',
          });
          void engine
            .bakeVisualCachesAsync((progress, stage) => {
              if (loadSessionRef.current !== sessionId) return;
              setLoadingScreen((prev) =>
                prev ? { ...prev, progress: Math.max(prev.progress, progress), stage } : prev
              );
            }, 0.12)
            .then((ok) => {
              if (!ok || loadSessionRef.current !== sessionId) return;
              const remaining = Math.max(0, 700 - (performance.now() - startedAt));
              window.setTimeout(() => {
                if (loadSessionRef.current !== sessionId) return;
                setLoadingScreen((prev) =>
                  prev ? { ...prev, progress: 1, stage: 'Mapa y enemigos listos', ready: true } : prev
                );
              }, remaining);
            });
        },
        onRemotePlayerState: (fromId, state) => {
          engineRef.current?.upsertRemotePlayer({ ...state, id: fromId });
        },
        onRemotePlayerLeft: (fromId, leftName, reason) => {
          engineRef.current?.removeRemotePlayer(fromId);
          pushCoopNotice(
            reason === 'inactivity'
              ? `${leftName} fue expulsado por inactividad`
              : `${leftName} ha abandonado la sala`,
            4800
          );
        },
        onPlayerDied: ({ id, name, cause }) => {
          engineRef.current?.markRemotePlayerDead(id);
          pushCoopNotice(
            cause ? `${name} fue eliminado por ${cause}` : `${name} ha sido eliminado`,
            5200
          );
        },
        onTeamWiped: (cause) => {
          engineRef.current?.handleCoopTeamWiped(cause);
        },
        onInactivityWarning: ({ message }) => {
          pushCoopNotice(message, 6500);
        },
        onKicked: ({ message }) => {
          loadSessionRef.current++;
          setLoadingScreen(null);
          pendingRejoinCodeRef.current = null;
          setCoopStarted(false);
          setMpRoom(null);
          mpClientRef.current?.disconnect();
          engineRef.current?.clearCoopSession();
          engineRef.current?.returnToTitle();
          setMpError(message);
          pushCoopNotice(message, 6500);
        },
        onWorldSnapshot: (_fromId, snap) => {
          engineRef.current?.applyServerWorldSnapshot(snap);
        },
        onWorldEvent: (fromId, ev) => {
          engineRef.current?.applyCoopWorldEvent(ev, fromId);
        },
        onPlayerDamaged: (dmg) => {
          engineRef.current?.applyServerPlayerDamaged(dmg);
        },
        onError: (err) => setMpError(err.message),
      });
    }
    if (!mpClientRef.current.isConnected()) {
      setMpConnecting(true);
      setMpError(null);
      try {
        await mpClientRef.current.connect();
      } catch (err) {
        setMpError(err instanceof Error ? err.message : 'Error al conectar al servidor multijugador Bun');
        throw err;
      } finally {
        setMpConnecting(false);
      }
    }
    return mpClientRef.current;
  }, [pushCoopNotice]);

  // Auto-rejoin lobby room if mobile OS suspended the WebSocket while switching apps
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) return;
      const code = pendingRejoinCodeRef.current;
      if (!code || coopStarted) return;
      const client = mpClientRef.current;
      if (client && client.isConnected()) return;
      void getOrConnectMpClient()
        .then((c) => {
          if (pendingRejoinCodeRef.current === code) {
            c.joinRoom(code, playerNameRef.current, skinIdRef.current);
          }
        })
        .catch(() => {
          // Error surfaced via mpError
        });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [coopStarted, getOrConnectMpClient]);

  const handleChangePlayerName = (next: string) => {
    setPlayerName(next);
    try {
      window.localStorage.setItem('noche_de_purga_player_name', next);
    } catch {
      // Ignore
    }
  };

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

  const beginSinglePlayerLoad = useCallback(
    (targetMapId: MapId, targetDifficulty: DifficultyLevel, targetCompanions: number, showStory: boolean) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.clearCoopSession();
      void tryEnterMobileLandscape();

      const sessionId = ++loadSessionRef.current;
      const startedAt = performance.now();
      setLoadingScreen({
        mapId: targetMapId,
        storyMode: showStory,
        progress: 0.04,
        stage: 'Generando mundo y rutas IA...',
        ready: false,
        kind: 'single',
      });

      void engine
        .prepareMatchAsync(
          {
            mapId: targetMapId,
            difficulty: targetDifficulty,
            companionCount: targetCompanions,
          },
          (progress, stage) => {
            if (loadSessionRef.current !== sessionId) return;
            setLoadingScreen((prev) =>
              prev ? { ...prev, progress: Math.max(prev.progress, progress), stage } : prev
            );
          }
        )
        .then((ok) => {
          if (!ok || loadSessionRef.current !== sessionId) return;
          const minDurationMs = showStory ? 650 : 850;
          const remaining = Math.max(0, minDurationMs - (performance.now() - startedAt));
          window.setTimeout(() => {
            if (loadSessionRef.current !== sessionId) return;
            setLoadingScreen((prev) =>
              prev ? { ...prev, progress: 1, stage: 'Mapa y enemigos listos', ready: true } : prev
            );
          }, remaining);
        });
    },
    []
  );

  const handleRequestStartMatch = () => {
    beginSinglePlayerLoad(mapId, difficulty, companionCount, true);
  };

  const handleFinishLoadingScreen = useCallback(() => {
    setLoadingScreen((current) => {
      if (!current || !current.ready) return current;
      if (current.kind === 'coop') {
        engineRef.current?.activateCoopMatch();
      } else {
        engineRef.current?.activatePreparedMatch(true);
      }
      return null;
    });
  }, []);

  return (
    <main className="relative w-screen h-screen w-[100dvw] h-[100dvh] overflow-hidden bg-[#07080a]">
      {/* Isolated Canvas Container: React HUD updates never tear down or reset the 60fps loop */}
      <div ref={mountRef} className="fixed inset-0 w-full h-full" />

      {mode === 'title' && !loadingScreen && (
        <TitleOverlay
          mapId={mapId}
          onSelectMap={handleSelectMap}
          companionCount={companionCount}
          onSelectCompanions={handleSelectCompanions}
          difficulty={difficulty}
          onSelectDifficulty={handleSelectDifficulty}
          keybinds={globalConfig.keybinds}
          onOpenConfig={() => setConfigOpen(true)}
          onOpenWiki={() => setWikiOpen(true)}
          onOpenMultiplayer={() => {
            setMpError(null);
            setMpOpen(true);
          }}
          canInstallPwa={!isStandalone}
          onInstallPwa={() => void handleInstallPwa()}
          onStart={handleRequestStartMatch}
        />
      )}

      {loadingScreen && (
        <MapIntroCinematic
          mapId={loadingScreen.mapId}
          loadProgress={loadingScreen.progress}
          loadStage={loadingScreen.stage}
          isReady={loadingScreen.ready}
          storyMode={loadingScreen.storyMode}
          onFinish={handleFinishLoadingScreen}
        />
      )}

      {mode === 'playing' && (
        <GameHud
          hud={hud}
          keybinds={globalConfig.keybinds}
          mapExpanded={mapExpanded}
          onSetMapExpanded={(exp) => {
            if (exp) setInventoryState(false);
            engineRef.current?.clearInputs();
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
          onCycleSpectate={(dir) => engineRef.current?.cycleSpectateTarget(dir)}
          onLeaveSpectate={() => {
            setCoopStarted(false);
            setMpRoom(null);
            mpClientRef.current?.leaveRoom();
            engineRef.current?.clearCoopSession();
            engineRef.current?.returnToTitle();
          }}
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
          isMultiplayer={coopStarted || Boolean(mpRoom)}
          onChangeSensitivity={(sensitivity) =>
            handleUpdateGlobalConfig({ ...globalConfig, sensitivity })
          }
          onResume={() => engineRef.current?.togglePause()}
          onRestart={() => beginSinglePlayerLoad(mapId, difficulty, companionCount, false)}
          onTitle={() => {
            loadSessionRef.current++;
            setLoadingScreen(null);
            setCoopStarted(false);
            setMpRoom(null);
            mpClientRef.current?.leaveRoom();
            engineRef.current?.clearCoopSession();
            engineRef.current?.returnToTitle();
          }}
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

      {mpOpen && (
        <MultiplayerLobbyModal
          connected={mpConnected}
          connecting={mpConnecting}
          error={mpError}
          room={mpRoom}
          playerName={playerName}
          onChangePlayerName={handleChangePlayerName}
          defaultMapId={mapId}
          defaultDifficulty={difficulty}
          onCreateRoom={async (m, d) => {
            try {
              const client = await getOrConnectMpClient();
              client.createRoom(playerName, globalConfig.skinId, m, d);
            } catch {
              // Error already surfaced in mpError
            }
          }}
          onJoinRoom={async (code) => {
            try {
              const client = await getOrConnectMpClient();
              client.joinRoom(code, playerName, globalConfig.skinId);
            } catch {
              // Error already surfaced in mpError
            }
          }}
          onLeaveRoom={() => {
            pendingRejoinCodeRef.current = null;
            setCoopStarted(false);
            mpClientRef.current?.leaveRoom();
            setMpRoom(null);
            engineRef.current?.clearCoopSession();
          }}
          onUpdateSettings={(m, d) => {
            mpClientRef.current?.updateSettings(m, d);
          }}
          onToggleReady={(ready) => {
            mpClientRef.current?.setReady(ready);
          }}
          onStartGame={() => {
            mpClientRef.current?.startGame();
          }}
          onClose={() => setMpOpen(false)}
        />
      )}

      {coopNotices.length > 0 && (
        <div
          data-testid="coop-notices"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex flex-col items-center gap-1"
        >
          {coopNotices.map((notice) => (
            <div
              key={notice.id}
              data-testid="coop-leave-notice"
              className="font-hud text-sm sm:text-base font-bold tracking-[0.12em] text-white hud-text-shadow text-center"
            >
              {notice.text}
            </div>
          ))}
        </div>
      )}

      <LandscapeGuard onPortraitChange={handlePortraitChange} />
    </main>
  );
}
