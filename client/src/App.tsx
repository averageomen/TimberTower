import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { soundEngine } from './audio/soundEngine';
import { GameHUD } from './components/GameHUD';
import { Lobby } from './components/Lobby';
import {
  SupabaseConfig,
  supabaseMultiplayer,
} from './network/supabaseClient';
import { JengaTower } from './scene/JengaTower';
import {
  advanceBurningBlocksOnTurn,
  ALL_POWER_UPS,
  applyLawAndOrderMovesToBlocks,
  BlockState,
  BURN_DURATION_MS,
  BURN_MAX_TURNS,
  ChatMessage,
  clearAllPowerUpsOnBlocks,
  cloneBlocks,
  CompactBlockTuple,
  computeLawAndOrderAlignment,
  CoopPlaceRequestPayload,
  createDefaultCustomConfig,
  createInitialBlocks,
  CustomGameConfig,
  DEFAULT_POWER_UP_SPAWN_RATE,
  DISCO_FEVER_DURATION_MS,
  DramaticBannerState,
  findEmptyGapSlot,
  findLoosestSafestBlock,
  GameMode,
  GamePresetMode,
  GameRulesMode,
  getActiveBlockingAbilityLabel,
  getActiveMirageBlocks,
  getHighestOccupiedLayer,
  getInheritedBabyOilTurns,
  getValidTopPlacements,
  GROUP_EFFORT_HELPFUL_POWER_UPS,
  GROUP_EFFORT_ROUND_DURATION_MS,
  GROUP_EFFORT_WHEEL_DURATION_MS,
  HEAVENLY_BLOCK_TURNS,
  ICE_BLOCK_MAX_TARGETS,
  INITIAL_LAYERS,
  isBlockSelectable,
  KARATE_SMASH_FLIGHT_MS,
  KARATE_SMASH_IMPACT_MS,
  KARATE_SMASH_KO_MS,
  LAW_AND_ORDER_DURATION_MS,
  LOOSEST_PING_DURATION_MS,
  maybeSpawnMysteryBlock,
  pickDivineReplacementSlot,
  pickRandomPowerUp,
  POWER_UP_META,
  PowerUpType,
  Quat,
  RemoteCoopDragPayload,
  rollGroupEffortRound,
  RoomState,
  sanitizeStableBlocks,
  SETTLING_DURATION_MS,
  ShimWedgeState,
  SHOT_CLOCK_TURN_DURATION_MS,
  SMITE_PROTECTION_DURATION_MS,
  SPEEDRUN_WAGER_DURATION_MS,
  THIS_AINT_MINE_DURATION_MS,
  TURN_DURATION_MS,
  Vec3,
  ZoneCallTarget,
} from './types';

const CLEAR_LOCAL_ABILITIES = {
  turnDurationMs: TURN_DURATION_MS,
  pullsRemainingThisTurn: 1,
  activeTurnLeadBlock: false,
  activeTurnBurningHand: false,
  activeTurnShotClock: false,
  activeTurnSpeedrunWager: false,
  activeTurnSmokeScreen: false,
  activeTurnZoneCall: null,
  pieceOnHandBlockId: null,
  superglueArmed: false,
  bouncyCastleArmed: false,
  easyExtractActive: false,
  blinkPlaceArmed: false,
  mirageBlock: null,
  mirageBlocks: [],
  shimWedges: [],
  pigeonLanding: null,
  discoFever: null,
  babyOilPuddle: null,
  loosestPing: null,
  raptureState: null,
  divineIntervention: null,
  divineAscension: null,
  smiteEffect: null,
  karateSmash: null,
  lawAndOrder: null,
  thisAintMine: null,
  dramaticBanner: null,
  nextTurnLeadBlock: false,
  nextTurnBurningHand: false,
  nextTurnDoublePull: false,
  nextTurnShotClock: false,
  nextTurnSpeedrunWager: false,
  nextTurnSmokeScreen: false,
  nextTurnZoneCall: null,
} as const;

function getLocalSpawnRate(state: RoomState): number {
  const preset = state.presetMode ?? (state.powerUpsEnabled === false ? 'CLASSIC' : 'STANDARD');
  if (preset === 'CLASSIC' || preset === 'HOT_TOWER' || preset === 'BOUNCE_HOUSE') return 0;
  if (preset === 'CUSTOM') {
    const enabled = state.customConfig?.enabledPowerUps ?? [];
    if (enabled.length === 0) return 0;
    return state.customConfig?.spawnRate ?? DEFAULT_POWER_UP_SPAWN_RATE;
  }
  return DEFAULT_POWER_UP_SPAWN_RATE;
}

function createLocalRoomState(
  playerNames: string[],
  rulesMode: GameRulesMode,
  presetMode: GamePresetMode = 'STANDARD',
  customConfig: CustomGameConfig = createDefaultCustomConfig()
): RoomState {
  const localCustomConfig: CustomGameConfig = {
    ...customConfig,
    enabledPowerUps: customConfig.enabledPowerUps.filter((p) => p !== 'BABY_OIL'),
  };
  const isGroupEffort = presetMode === 'GROUP_EFFORT';
  const powerUpsEnabled =
    presetMode === 'STANDARD' ||
    isGroupEffort ||
    (presetMode === 'CUSTOM' && localCustomConfig.enabledPowerUps.length > 0);
  const initialBlocks = createInitialBlocks(powerUpsEnabled);
  const players = playerNames.map((name, idx) => ({
    id: `local-${idx}`,
    name,
    score: 0,
    isHost: idx === 0,
    connected: true,
    eliminated: false,
  }));

  if (isGroupEffort) {
    const now = Date.now();
    const rolled = rollGroupEffortRound({
      players,
      blocks: initialBlocks,
      existingMirages: [],
      roundNumber: 1,
      roundsSurvived: 0,
      peakLayers: INITIAL_LAYERS,
      wheelSpinNonce: 1,
      nowMs: now,
    });
    const firstDebuff = rolled.groupEffort.playerStates[players[0]?.id]?.debuff ?? null;
    return {
      roomId: 'LOCAL',
      status: 'PLAYING',
      rulesMode: 'CLASSIC',
      presetMode: 'GROUP_EFFORT',
      customConfig: localCustomConfig,
      powerUpsEnabled: true,
      players,
      currentTurnIndex: 0,
      startingPlayerIndex: 0,
      settlingStartedAt: null,
      settlingDurationMs: SETTLING_DURATION_MS,
      activeBlockId: null,
      blocksMovedCount: 0,
      blocks: cloneBlocks(rolled.blocks),
      lastStableBlocks: cloneBlocks(rolled.blocks),
      towerRestoreVersion: 1,
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
      burningBlock: null,
      ...CLEAR_LOCAL_ABILITIES,
      turnStartedAt: now + GROUP_EFFORT_WHEEL_DURATION_MS,
      turnDurationMs: GROUP_EFFORT_ROUND_DURATION_MS,
      activeTurnLeadBlock: firstDebuff === 'LEAD_BLOCK',
      activeTurnBurningHand: firstDebuff === 'BURNING_HAND',
      superglueArmed: firstDebuff === 'SUPERGLUE',
      bouncyCastleArmed: firstDebuff === 'BOUNCY_CASTLE',
      mirageBlock: null,
      mirageBlocks: rolled.mirageBlocks,
      pigeonLanding: rolled.pigeonLanding,
      babyOilPuddle: rolled.babyOilPuddle,
      groupEffort: rolled.groupEffort,
      winnerId: null,
      loserId: null,
      gameOverReason: null,
    };
  }

  return {
    roomId: 'LOCAL',
    status: 'PLAYING',
    rulesMode,
    presetMode,
    customConfig: localCustomConfig,
    powerUpsEnabled,
    players,
    currentTurnIndex: 0,
    startingPlayerIndex: 0,
    turnStartedAt: Date.now(),
    settlingStartedAt: null,
    settlingDurationMs: SETTLING_DURATION_MS,
    activeBlockId: null,
    blocksMovedCount: 0,
    blocks: initialBlocks,
    lastStableBlocks: cloneBlocks(initialBlocks),
    towerRestoreVersion: 1,
    lastEliminatedPlayerId: null,
    lastEliminatedAt: null,
    burningBlock: null,
    ...CLEAR_LOCAL_ABILITIES,
    groupEffort: null,
    winnerId: null,
    loserId: null,
    gameOverReason: null,
  };
}

function findNextAliveLocalIndex(
  players: RoomState['players'],
  fromIndex: number
): number {
  const count = players.length;
  if (count === 0) return 0;
  for (let offset = 1; offset <= count; offset++) {
    const idx = (fromIndex + offset) % count;
    if (!players[idx]?.eliminated) return idx;
  }
  return (fromIndex + 1) % count;
}

export default function App() {
  const initialRoomCode = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') ?? '').trim().toUpperCase().slice(0, 6);
  }, []);

  const [mode, setMode] = useState<GameMode>('ONLINE');
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(() =>
    supabaseMultiplayer.getConfig()
  );
  const [connected, setConnected] = useState(false);
  const [mySocketId, setMySocketId] = useState<string | null>(null);
  const [onlineRoomState, setOnlineRoomState] = useState<RoomState | null>(null);
  const [localRoomState, setLocalRoomState] = useState<RoomState | null>(null);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [serverRequiredUpdate, setServerRequiredUpdate] = useState<{
    minVersion: string;
    currentVersion: string;
  } | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: string; emoji: string; sender: string; jitterX: number }>
  >([]);

  const [remoteHoveredBlockId, setRemoteHoveredBlockId] = useState<number | null>(null);
  const [remoteGrabbedBlockId, setRemoteGrabbedBlockId] = useState<number | null>(null);
  const [matchResetVersion, setMatchResetVersion] = useState(1);
  const [cameraResetTrigger, setCameraResetTrigger] = useState(0);
  const [muted, setMuted] = useState(false);
  const [emoteMuted, setEmoteMuted] = useState(false);
  const [wheelTick, setWheelTick] = useState(0);
  const [discoTick, setDiscoTick] = useState(0);
  const [pingTick, setPingTick] = useState(0);
  const [bannerTick, setBannerTick] = useState(0);
  const [localBanner, setLocalBanner] = useState<DramaticBannerState | null>(null);
  const localBannerTimeoutRef = useRef<number | null>(null);
  const [loosestPingBlockId, setLoosestPingBlockId] = useState<number | null>(null);
  const loosestPingTimeoutRef = useRef<number | null>(null);
  const remoteCoopDragsRef = useRef<Map<string, RemoteCoopDragPayload>>(new Map());
  const pendingCoopReleasesRef = useRef<CoopPlaceRequestPayload[]>([]);
  const [powerUpTargeting, setPowerUpTargeting] = useState<PowerUpType | null>(null);
  const [selectedIceBlockIds, setSelectedIceBlockIds] = useState<number[]>([]);
  const [floatingBlockId, setFloatingBlockId] = useState<number | null>(null);

  const remotePhysicsFrames = useRef<
    Map<number, { pos: THREE.Vector3; quat: THREE.Quaternion }>
  >(new Map());
  const localTurnTimeoutRef = useRef<number | null>(null);
  const localSettlingTimeoutRef = useRef<number | null>(null);
  const localBurnTimeoutRef = useRef<number | null>(null);
  const reactionTimeoutsRef = useRef<number[]>([]);
  const prevTurnMarkerRef = useRef<string | null>(null);
  const lastExplosionAtRef = useRef<string | null>(null);
  const prevMovesStateRef = useRef<{
    roomId: string;
    moves: number;
    layersById: Map<number, number>;
  } | null>(null);
  const prevMysteryIdsRef = useRef<{ roomId: string; ids: Set<number> } | null>(null);
  const prevCollapseGameOverRef = useRef<string | null>(null);
  const latestLocalSimTransformsRef = useRef<Map<number, { position: Vec3; quaternion: Quat }>>(
    new Map()
  );

  const activeRoomState = mode === 'LOCAL' ? localRoomState : onlineRoomState;

  const clearLocalTimers = useCallback(() => {
    if (localTurnTimeoutRef.current !== null) {
      window.clearTimeout(localTurnTimeoutRef.current);
      localTurnTimeoutRef.current = null;
    }
    if (localSettlingTimeoutRef.current !== null) {
      window.clearTimeout(localSettlingTimeoutRef.current);
      localSettlingTimeoutRef.current = null;
    }
    if (localBurnTimeoutRef.current !== null) {
      window.clearTimeout(localBurnTimeoutRef.current);
      localBurnTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      for (const id of reactionTimeoutsRef.current) {
        window.clearTimeout(id);
      }
      reactionTimeoutsRef.current = [];
    };
  }, []);

  const showFloatingEmoji = useCallback((id: string, emoji: string, sender: string) => {
    soundEngine.playEmote(emoji);
    const jitterX = (Math.random() - 0.5) * 14;
    setFloatingReactions((prev) => [...prev.slice(-11), { id, emoji, sender, jitterX }]);
    const timer = window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== id));
      reactionTimeoutsRef.current = reactionTimeoutsRef.current.filter((t) => t !== timer);
    }, 1850);
    reactionTimeoutsRef.current.push(timer);
  }, []);

  const showDramaticBanner = useCallback((banner: DramaticBannerState) => {
    setLocalBanner(banner);
    if (localBannerTimeoutRef.current !== null) {
      window.clearTimeout(localBannerTimeoutRef.current);
    }
    localBannerTimeoutRef.current = window.setTimeout(() => {
      setLocalBanner((prev) => (prev?.id === banner.id ? null : prev));
      localBannerTimeoutRef.current = null;
    }, Math.max(1200, banner.durationMs));
  }, []);

  // Initialize Supabase Realtime + Postgres room controller
  useEffect(() => {
    supabaseMultiplayer.initialize({
      onConnectionChange: (isOnline) => {
        setConnected(isOnline);
      },
      onClientIdChange: (clientId) => {
        setMySocketId(clientId);
      },
      onRoomState: (nextState) => {
        setOnlineRoomState((prev) => {
          const isFreshMatch =
            nextState.blocksMovedCount === 0 &&
            nextState.status === 'PLAYING' &&
            (!prev || prev.status !== 'PLAYING' || prev.blocksMovedCount > 0);
          const isTowerRestored = Boolean(
            prev &&
              (nextState.towerRestoreVersion ?? 1) !== (prev.towerRestoreVersion ?? 1)
          );
          if (isFreshMatch || isTowerRestored) {
            remotePhysicsFrames.current.clear();
            setMatchResetVersion((v) => v + 1);
          }
          return nextState;
        });
        setRemoteHoveredBlockId(null);
        if (nextState.activeBlockId === null) {
          setRemoteGrabbedBlockId(null);
        }
        setLobbyError(null);
      },
      onPhysicsState: (compactBlocks) => {
        for (const tuple of compactBlocks) {
          const [id, x, y, z, qx, qy, qz, qw] = tuple;
          let entry = remotePhysicsFrames.current.get(id);
          if (!entry) {
            entry = {
              pos: new THREE.Vector3(x, y, z),
              quat: new THREE.Quaternion(qx, qy, qz, qw),
            };
            remotePhysicsFrames.current.set(id, entry);
          } else {
            entry.pos.set(x, y, z);
            entry.quat.set(qx, qy, qz, qw);
          }
        }
      },
      onBlockHovered: (payload) => {
        setRemoteHoveredBlockId(payload.blockId);
      },
      onBlockGrabbed: (payload) => {
        setRemoteGrabbedBlockId(payload.blockId);
      },
      onCoopDrag: (payload) => {
        remoteCoopDragsRef.current.set(payload.playerId, {
          ...payload,
          updatedAt: performance.now(),
        });
      },
      onCoopPlaceRequest: (payload) => {
        pendingCoopReleasesRef.current.push(payload);
      },
      onSoundEvent: (event) => {
        soundEngine.playRemoteEvent(event);
      },
      onChatMessage: (msg) => {
        setChatMessages((prev) => [...prev.slice(-60), msg]);
        if (!msg.system && msg.emoji && !msg.message) {
          showFloatingEmoji(msg.id, msg.emoji, msg.senderName);
        }
      },
      onDramaticBanner: (banner) => {
        showDramaticBanner(banner);
      },
      onError: (message) => {
        setLobbyError(message);
      },
      onUpdateRequired: (info) => {
        setServerRequiredUpdate(info);
      },
    });

    soundEngine.setBroadcaster((event) => {
      supabaseMultiplayer.broadcastSound(event);
    });

    return () => {
      soundEngine.setBroadcaster(null);
      void supabaseMultiplayer.leaveRoom();
    };
  }, [showFloatingEmoji, showDramaticBanner]);

  const handleSaveSupabaseConfig = useCallback((url: string, anonKey: string) => {
    setLobbyError(null);
    setServerRequiredUpdate(null);
    setOnlineRoomState(null);
    setChatMessages([]);
    remotePhysicsFrames.current.clear();
    const updated = supabaseMultiplayer.updateConfig(url, anonKey);
    setSupabaseConfig(updated);
  }, []);

  // Switch background jazz track between Main Menu, Waiting Lobby, and Active Game
  useEffect(() => {
    if (!activeRoomState) {
      soundEngine.setMusicTrack('MENU');
    } else if (activeRoomState.status === 'WAITING') {
      soundEngine.setMusicTrack('WAITING');
    } else {
      soundEngine.setMusicTrack('GAME');
    }
  }, [activeRoomState]);

  // Trigger explosion & Lego collapse audio once per elimination event
  const elimAudioKey = activeRoomState?.lastEliminatedPlayerId
    ? `${activeRoomState.roomId}-${activeRoomState.towerRestoreVersion}-${activeRoomState.lastEliminatedPlayerId}-${activeRoomState.status === 'GAME_OVER' ? 'end' : 'play'}`
    : null;

  useEffect(() => {
    if (elimAudioKey && elimAudioKey !== lastExplosionAtRef.current) {
      lastExplosionAtRef.current = elimAudioKey;
      soundEngine.playCollapse(false);
      soundEngine.playExplosion(false);
    } else if (!elimAudioKey) {
      lastExplosionAtRef.current = null;
    }
  }, [elimAudioKey]);

  // State-sync fallback for global tower collapse, block placement & mystery power-up spawn audio
  useEffect(() => {
    if (!activeRoomState) {
      prevMovesStateRef.current = null;
      prevMysteryIdsRef.current = null;
      prevCollapseGameOverRef.current = null;
      return;
    }

    const currentMysteryIds = new Set<number>(
      activeRoomState.blocks
        .filter((b) => !b.isRemoved && b.hasMysteryPowerUp)
        .map((b) => b.id)
    );
    const prevMystery = prevMysteryIdsRef.current;
    if (
      prevMystery &&
      prevMystery.roomId === activeRoomState.roomId &&
      activeRoomState.powerUpsEnabled !== false &&
      (activeRoomState.status === 'PLAYING' || activeRoomState.status === 'SETTLING')
    ) {
      let spawnedNew = false;
      for (const id of currentMysteryIds) {
        if (!prevMystery.ids.has(id)) {
          spawnedNew = true;
          break;
        }
      }
      if (spawnedNew) {
        soundEngine.playPowerUpSpawn(false);
      }
    }
    prevMysteryIdsRef.current = {
      roomId: activeRoomState.roomId,
      ids: currentMysteryIds,
    };

    const prevMoves = prevMovesStateRef.current;
    const activePlayer = activeRoomState.players[activeRoomState.currentTurnIndex];
    const isRemoteViewer =
      mode === 'ONLINE' && Boolean(mySocketId) && activePlayer?.id !== mySocketId;
    if (
      isRemoteViewer &&
      prevMoves &&
      prevMoves.roomId === activeRoomState.roomId &&
      activeRoomState.blocksMovedCount > prevMoves.moves &&
      activeRoomState.blocksMovedCount > 0
    ) {
      const movedBlock = activeRoomState.blocks.find(
        (b) => prevMoves.layersById.get(b.id) !== b.layer
      );
      const mat = movedBlock?.isHeavy
        ? 'METAL'
        : movedBlock?.effect === 'ICE'
          ? 'ICE'
          : 'WOOD';
      soundEngine.playPlace(false, mat);
    }
    const nextLayersById = new Map<number, number>();
    for (const b of activeRoomState.blocks) {
      nextLayersById.set(b.id, b.layer);
    }
    prevMovesStateRef.current = {
      roomId: activeRoomState.roomId,
      moves: activeRoomState.blocksMovedCount,
      layersById: nextLayersById,
    };

    if (
      activeRoomState.status === 'GAME_OVER' &&
      activeRoomState.gameOverReason === 'TOWER_COLLAPSED'
    ) {
      const marker = `${activeRoomState.roomId}-${activeRoomState.blocksMovedCount}-${activeRoomState.towerRestoreVersion}-${activeRoomState.turnStartedAt}`;
      if (prevCollapseGameOverRef.current !== marker) {
        prevCollapseGameOverRef.current = marker;
        soundEngine.playCollapse(false);
      }
    } else {
      prevCollapseGameOverRef.current = null;
    }
  }, [activeRoomState, mode, mySocketId]);

  // Turn audio chime when turn shifts to user
  useEffect(() => {
    if (!activeRoomState || activeRoomState.status !== 'PLAYING') return;
    const activePlayer = activeRoomState.players[activeRoomState.currentTurnIndex];
    const marker = `${activeRoomState.roomId}-${activeRoomState.blocksMovedCount}-${activeRoomState.towerRestoreVersion}-${activePlayer?.id}`;
    if (prevTurnMarkerRef.current !== marker) {
      prevTurnMarkerRef.current = marker;
      if (mode === 'LOCAL' || activePlayer?.id === mySocketId) {
        soundEngine.playTurnChime();
      }
    }
  }, [activeRoomState, mode, mySocketId]);

  const applyLocalElimination = useCallback((reasonLabel: string) => {
    setLocalRoomState((prev) => {
      if (!prev || (prev.status !== 'PLAYING' && prev.status !== 'SETTLING')) return prev;
      const loser = prev.players[prev.currentTurnIndex];
      const now = Date.now();

      if (prev.presetMode === 'GROUP_EFFORT' && prev.groupEffort) {
        const { highestLayer } = getHighestOccupiedLayer(prev.blocks);
        const peakLayers = Math.max(
          prev.groupEffort.peakLayers,
          Math.max(INITIAL_LAYERS, highestLayer + 1)
        );
        return {
          ...prev,
          ...CLEAR_LOCAL_ABILITIES,
          status: 'GAME_OVER',
          players: prev.players.map((p) => ({ ...p, powerUp: null })),
          blocks: clearAllPowerUpsOnBlocks(prev.blocks),
          lastStableBlocks: clearAllPowerUpsOnBlocks(prev.lastStableBlocks),
          settlingStartedAt: null,
          activeBlockId: null,
          burningBlock: null,
          groupEffort: {
            ...prev.groupEffort,
            peakLayers,
            wheelSpinStartedAt: null,
          },
          lastEliminatedPlayerId: null,
          lastEliminatedAt: null,
          loserId: loser?.id ?? null,
          winnerId: null,
          gameOverReason: reasonLabel === 'TIMEOUT' ? 'TIMEOUT' : 'TOWER_COLLAPSED',
        };
      }

      const updatedPlayers = prev.players.map((p, idx) =>
        idx === prev.currentTurnIndex ? { ...p, eliminated: true } : p
      );
      const alivePlayers = updatedPlayers.filter((p) => !p.eliminated);

      if (prev.rulesMode === 'ELIMINATION' && alivePlayers.length >= 2) {
        const powerUpsOn = prev.powerUpsEnabled !== false;
        const sanitizedRestore = sanitizeStableBlocks(
          prev.lastStableBlocks.length > 0
            ? prev.lastStableBlocks
            : createInitialBlocks(powerUpsOn),
          createInitialBlocks(powerUpsOn)
        );
        const burnStep = powerUpsOn
          ? advanceBurningBlocksOnTurn(sanitizedRestore)
          : { blocks: sanitizedRestore, extinguishedCount: 0 };
        const restored = powerUpsOn
          ? maybeSpawnMysteryBlock(burnStep.blocks, getLocalSpawnRate(prev))
          : burnStep.blocks;
        const nextTurn = findNextAliveLocalIndex(updatedPlayers, prev.currentTurnIndex);
        latestLocalSimTransformsRef.current.clear();
        return {
          ...prev,
          ...CLEAR_LOCAL_ABILITIES,
          status: 'PLAYING',
          players: updatedPlayers,
          currentTurnIndex: nextTurn,
          turnStartedAt: now,
          settlingStartedAt: null,
          activeBlockId: null,
          burningBlock: null,
          blocks: restored,
          lastStableBlocks: cloneBlocks(restored),
          towerRestoreVersion: prev.towerRestoreVersion + 1,
          lastEliminatedPlayerId: loser?.id ?? null,
          lastEliminatedAt: now,
        };
      }

      const winner =
        alivePlayers[0] ??
        (() => {
          const candidates = prev.players.filter((p) => p.id !== loser?.id);
          return candidates.length > 0
            ? [...candidates].sort((a, b) => b.score - a.score)[0]
            : null;
        })();

      return {
        ...prev,
        ...CLEAR_LOCAL_ABILITIES,
        status: 'GAME_OVER',
        players: updatedPlayers.map((p) => ({ ...p, powerUp: null })),
        blocks: clearAllPowerUpsOnBlocks(prev.blocks),
        lastStableBlocks: clearAllPowerUpsOnBlocks(prev.lastStableBlocks),
        settlingStartedAt: null,
        activeBlockId: null,
        burningBlock: null,
        lastEliminatedPlayerId: prev.rulesMode === 'ELIMINATION' ? loser?.id ?? null : null,
        lastEliminatedAt: prev.rulesMode === 'ELIMINATION' ? now : null,
        loserId: loser?.id ?? null,
        winnerId: winner?.id ?? null,
        gameOverReason: reasonLabel === 'TIMEOUT' ? 'TIMEOUT' : 'TOWER_COLLAPSED',
      };
    });
  }, []);

  // Local mode 45s turn timer
  useEffect(() => {
    if (mode !== 'LOCAL' || !localRoomState) {
      clearLocalTimers();
      return;
    }

    if (localRoomState.status === 'PLAYING') {
      if (localTurnTimeoutRef.current !== null) {
        window.clearTimeout(localTurnTimeoutRef.current);
      }
      const remaining = Math.max(
        0,
        localRoomState.turnStartedAt + localRoomState.turnDurationMs - Date.now()
      );
      localTurnTimeoutRef.current = window.setTimeout(() => {
        const currentPlayer = localRoomState.players[localRoomState.currentTurnIndex];
        applyLocalElimination('TIMEOUT');
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id: `timeout-${Date.now()}`,
            senderId: 'system',
            senderName: 'Jenga Referee',
            message:
              localRoomState.rulesMode === 'ELIMINATION'
                ? `${currentPlayer?.name ?? 'Player'} ran out of time and was ELIMINATED!`
                : `${currentPlayer?.name ?? 'Player'} ran out of time!`,
            emoji: localRoomState.rulesMode === 'ELIMINATION' ? '💥' : '⏰',
            system: true,
            timestamp: Date.now(),
          },
        ]);
      }, remaining);
    }

    return () => {
      if (localTurnTimeoutRef.current !== null) {
        window.clearTimeout(localTurnTimeoutRef.current);
        localTurnTimeoutRef.current = null;
      }
    };
  }, [
    mode,
    localRoomState?.status,
    localRoomState?.currentTurnIndex,
    localRoomState?.turnStartedAt,
    localRoomState?.turnDurationMs,
    clearLocalTimers,
    applyLocalElimination,
  ]);

  // Local mode 10s Burning Hand block countdown timer
  useEffect(() => {
    if (localBurnTimeoutRef.current !== null) {
      window.clearTimeout(localBurnTimeoutRef.current);
      localBurnTimeoutRef.current = null;
    }

    if (
      mode !== 'LOCAL' ||
      !localRoomState ||
      localRoomState.status !== 'PLAYING' ||
      !localRoomState.burningBlock
    ) {
      return;
    }

    const burning = localRoomState.burningBlock;
    const elapsed = Date.now() - burning.startedAt;
    const remaining = Math.max(0, burning.durationMs - elapsed);

    localBurnTimeoutRef.current = window.setTimeout(() => {
      const currentPlayer = localRoomState.players[localRoomState.currentTurnIndex];
      setLocalRoomState((prev) => {
        if (!prev || prev.status !== 'PLAYING' || !prev.burningBlock) return prev;
        return {
          ...prev,
          blocks: prev.blocks.map((b) =>
            b.id === burning.blockId
              ? {
                  ...b,
                  isRemoved: true,
                  effect: null,
                  burnTurnsRemaining: null,
                  hasMysteryPowerUp: false,
                }
              : b
          ),
          lastStableBlocks: prev.lastStableBlocks.map((b) =>
            b.id === burning.blockId
              ? {
                  ...b,
                  effect: null,
                  burnTurnsRemaining: null,
                  hasMysteryPowerUp: false,
                }
              : b
          ),
          burningBlock: null,
        };
      });
      applyLocalElimination('COLLAPSE');
      setChatMessages((prev) => [
        ...prev.slice(-60),
        {
          id: `burn-${Date.now()}`,
          senderId: 'system',
          senderName: 'Jenga Referee',
          message:
            localRoomState.rulesMode === 'ELIMINATION'
              ? `🔥 ${currentPlayer?.name ?? 'Player'}'s block burned away and they were ELIMINATED!`
              : `🔥 ${currentPlayer?.name ?? 'Player'}'s block burned to ash! Game Over!`,
          emoji: '🔥',
          system: true,
          timestamp: Date.now(),
        },
      ]);
    }, remaining);

    return () => {
      if (localBurnTimeoutRef.current !== null) {
        window.clearTimeout(localBurnTimeoutRef.current);
        localBurnTimeoutRef.current = null;
      }
    };
  }, [
    mode,
    localRoomState?.status,
    localRoomState?.burningBlock?.blockId,
    localRoomState?.burningBlock?.startedAt,
    localRoomState?.burningBlock?.durationMs,
    applyLocalElimination,
  ]);

  const handleCreateOnlineRoom = (playerName: string) => {
    soundEngine.unlock();
    setMode('ONLINE');
    setChatMessages([]);
    setLobbyError(null);
    void supabaseMultiplayer.createRoom(playerName);
  };

  const handleJoinOnlineRoom = (roomId: string, playerName: string) => {
    soundEngine.unlock();
    setMode('ONLINE');
    setChatMessages([]);
    setLobbyError(null);
    void supabaseMultiplayer.joinRoom(roomId, playerName);
  };

  const handleStartOnlineGame = () => {
    if (!onlineRoomState) return;
    soundEngine.unlock();
    void supabaseMultiplayer.startGame();
  };

  const handleLeaveOnlineRoom = () => {
    void supabaseMultiplayer.leaveRoom();
    setOnlineRoomState(null);
    setChatMessages([]);
    remotePhysicsFrames.current.clear();
  };

  const handleSetOnlineGameMode = (
    rulesMode: GameRulesMode,
    presetMode: GamePresetMode
  ) => {
    void supabaseMultiplayer.setGameMode(rulesMode, presetMode);
  };

  const handleSetOnlineCustomConfig = (customConfig: CustomGameConfig) => {
    void supabaseMultiplayer.setCustomConfig(customConfig);
  };

  const handleStartLocalGame = (
    playerNames: string[],
    rulesMode: GameRulesMode,
    presetMode: GamePresetMode,
    customConfig: CustomGameConfig
  ) => {
    soundEngine.unlock();
    clearLocalTimers();
    latestLocalSimTransformsRef.current.clear();
    setMode('LOCAL');
    const modeLabel =
      presetMode === 'GROUP_EFFORT'
        ? '🤝 Group Effort'
        : presetMode === 'HOT_TOWER'
          ? '🔥 Hot Tower'
          : presetMode === 'BOUNCE_HOUSE'
            ? '🏰 Bounce House'
            : presetMode === 'CUSTOM'
              ? '⚙️ Custom Mode'
              : presetMode === 'CLASSIC'
                ? '🪵 Classic Mode'
                : '✨ Standard Mode';
    setChatMessages([
      {
        id: `local-start-${Date.now()}`,
        senderId: 'system',
        senderName: 'Jenga Referee',
        message:
          presetMode === 'GROUP_EFFORT'
            ? `🤝 Group Effort started with ${playerNames.join(', ')}! Work together & survive the debuff wheel!`
            : presetMode === 'BOUNCE_HOUSE'
              ? `🏰 Bounce House started with ${playerNames.join(', ')}! Every dropped block turns into a bouncy block!`
              : rulesMode === 'ELIMINATION'
                ? `${modeLabel} (Elimination Tower) started with ${playerNames.join(', ')}!`
                : `${modeLabel} started with ${playerNames.join(', ')}!`,
        emoji:
          presetMode === 'GROUP_EFFORT'
            ? '🤝'
            : presetMode === 'HOT_TOWER'
              ? '🔥'
              : presetMode === 'BOUNCE_HOUSE'
                ? '🏰'
                : rulesMode === 'ELIMINATION'
                  ? '💥'
                  : '🪵',
        system: true,
        timestamp: Date.now(),
      },
    ]);
    setLocalRoomState(createLocalRoomState(playerNames, rulesMode, presetMode, customConfig));
    setMatchResetVersion((v) => v + 1);
  };

  const handleHoverBlock = useCallback(
    (blockId: number | null) => {
      if (mode !== 'ONLINE' || !onlineRoomState) return;
      supabaseMultiplayer.hoverBlock(blockId);
    },
    [mode, onlineRoomState]
  );

  const handleGrabBlock = useCallback(
    (blockId: number, committed: boolean) => {
      if (mode === 'LOCAL') {
        if (!committed || !localRoomState || localRoomState.status !== 'PLAYING') return;
        if (localRoomState.pieceOnHandBlockId === blockId) return;
        if (localRoomState.raptureState?.blockId === blockId) return;
        if (localRoomState.thisAintMine?.blockId === blockId) return;

        const activePlayer = localRoomState.players[localRoomState.currentTurnIndex];
        const target = localRoomState.blocks.find((b) => b.id === blockId);
        const powerUpsOn = localRoomState.powerUpsEnabled !== false;
        const isHotTower = localRoomState.presetMode === 'HOT_TOWER';
        const collected = powerUpsOn && Boolean(target?.hasMysteryPowerUp);
        const localPool = (
          localRoomState.presetMode === 'GROUP_EFFORT'
            ? GROUP_EFFORT_HELPFUL_POWER_UPS
            : localRoomState.presetMode === 'CUSTOM'
              ? (localRoomState.customConfig?.enabledPowerUps ?? [])
              : ALL_POWER_UPS
        ).filter((p) => p !== 'BABY_OIL');
        const grantedPowerUp: PowerUpType | null = collected
          ? pickRandomPowerUp(localPool)
          : null;
        const applyBurnCurseNow = Boolean(
          ((powerUpsOn && localRoomState.activeTurnBurningHand) || isHotTower) &&
            localRoomState.burningBlock?.blockId !== blockId
        );
        const startedBurn = Boolean(
          (powerUpsOn || isHotTower) &&
            (target?.effect === 'BURN' || applyBurnCurseNow) &&
            localRoomState.burningBlock?.blockId !== blockId
        );
        const applyLeadNow = Boolean(
          powerUpsOn && localRoomState.activeTurnLeadBlock && !target?.isHeavy
        );

        if (
          localRoomState.activeBlockId === blockId &&
          !collected &&
          !startedBurn &&
          !applyLeadNow
        ) {
          return;
        }

        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING') return prev;
          const prevTarget = prev.blocks.find((b) => b.id === blockId);
          const prevPowerUpsOn = prev.powerUpsEnabled !== false;
          const prevHotTower = prev.presetMode === 'HOT_TOWER';
          const canCollect =
            prevPowerUpsOn && Boolean(prevTarget?.hasMysteryPowerUp) && grantedPowerUp;
          const canBurnCurse =
            ((prevPowerUpsOn && Boolean(prev.activeTurnBurningHand)) || prevHotTower) &&
            prev.burningBlock?.blockId !== blockId;
          const canBurn =
            (prevPowerUpsOn || prevHotTower) &&
            (prevTarget?.effect === 'BURN' || canBurnCurse) &&
            prev.burningBlock?.blockId !== blockId;
          const canLead =
            prevPowerUpsOn && Boolean(prev.activeTurnLeadBlock) && !prevTarget?.isHeavy;

          const updateBlock = (b: BlockState) => {
            if (b.id !== blockId) return b;
            return {
              ...b,
              ...(canCollect ? { hasMysteryPowerUp: false } : {}),
              ...(canLead ? { isHeavy: true } : {}),
              ...(canBurnCurse
                ? { effect: 'BURN' as const, burnTurnsRemaining: BURN_MAX_TURNS }
                : {}),
            };
          };

          const mutateBlocks = Boolean(canCollect || canLead || canBurnCurse);

          const nextBurning = canBurn
            ? {
                blockId,
                playerId: prev.players[prev.currentTurnIndex]?.id ?? 'local',
                startedAt: Date.now(),
                durationMs: BURN_DURATION_MS,
              }
            : prev.burningBlock ?? null;
          const nextActiveBlockId = prev.activeBlockId ?? blockId;
          const activePid = prev.players[prev.currentTurnIndex]?.id ?? null;
          const nextGroupEffort =
            prev.presetMode === 'GROUP_EFFORT' && prev.groupEffort && activePid && prev.groupEffort.playerStates[activePid]
              ? {
                  ...prev.groupEffort,
                  playerStates: {
                    ...prev.groupEffort.playerStates,
                    [activePid]: {
                      ...prev.groupEffort.playerStates[activePid],
                      activeBlockId: nextActiveBlockId,
                      burningBlock: nextBurning,
                    },
                  },
                }
              : prev.groupEffort;

          return {
            ...prev,
            activeBlockId: nextActiveBlockId,
            activeTurnLeadBlock: canLead ? false : Boolean(prev.activeTurnLeadBlock),
            activeTurnBurningHand: canBurnCurse
              ? false
              : Boolean(prev.activeTurnBurningHand),
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
            players: canCollect
              ? prev.players.map((p, idx) =>
                  idx === prev.currentTurnIndex ? { ...p, powerUp: grantedPowerUp } : p
                )
              : prev.players,
            blocks: mutateBlocks ? prev.blocks.map(updateBlock) : prev.blocks,
            lastStableBlocks: mutateBlocks
              ? prev.lastStableBlocks.map(updateBlock)
              : prev.lastStableBlocks,
            burningBlock: nextBurning,
            groupEffort: nextGroupEffort,
          };
        });

        if (grantedPowerUp) {
          soundEngine.playPowerUpCollect(false);
          const meta = POWER_UP_META[grantedPowerUp];
          setChatMessages((prev) => [
            ...prev.slice(-60),
            {
              id: `pw-${Date.now()}`,
              senderId: 'system',
              senderName: 'Jenga Referee',
              message: `${activePlayer?.name ?? 'Player'} unlocked ${meta.emoji} ${meta.name} from a Mystery Block!`,
              emoji: meta.emoji,
              system: true,
              timestamp: Date.now(),
            },
          ]);
        }
        if (applyLeadNow) {
          soundEngine.playLeadTransform(false);
          setChatMessages((prev) => [
            ...prev.slice(-60),
            {
              id: `lead-now-${Date.now()}`,
              senderId: 'system',
              senderName: 'Jenga Referee',
              message: `⚓ ${activePlayer?.name ?? 'Player'}'s pulled block turned into a 3× heavy Lead Block!`,
              emoji: '⚓',
              system: true,
              timestamp: Date.now(),
            },
          ]);
        }
        if (startedBurn) {
          setChatMessages((prev) => [
            ...prev.slice(-60),
            {
              id: `burn-start-${Date.now()}`,
              senderId: 'system',
              senderName: 'Jenga Referee',
              message: `🔥 ${activePlayer?.name ?? 'Player'}'s pulled block IGNITED! Place it within 10s!`,
              emoji: '🔥',
              system: true,
              timestamp: Date.now(),
            },
          ]);
        }
        return;
      }

      if (!onlineRoomState) return;
      supabaseMultiplayer.grabBlock(blockId, committed);
    },
    [mode, localRoomState, onlineRoomState]
  );

  const handleGrabMirageBlock = useCallback(() => {
    if (mode === 'LOCAL') {
      const activeName =
        localRoomState?.players[localRoomState.currentTurnIndex]?.name ?? 'Player';
      setChatMessages((prev) => [
        ...prev.slice(-60),
        {
          id: `mirage-trap-${Date.now()}`,
          senderId: 'system',
          senderName: 'Jenga Referee',
          message: `👻 IT'S A TRAP! ${activeName} grabbed a Mirage Block and yanked the tower skyward!`,
          emoji: '👻',
          system: true,
          timestamp: Date.now(),
        },
      ]);
      return;
    }
    if (!onlineRoomState) return;
    void supabaseMultiplayer.reportMirageGrabbed();
  }, [mode, localRoomState, onlineRoomState]);

  const handleBlockClearedTower = useCallback(() => {
    if (mode === 'LOCAL') {
      setLocalRoomState((prev) => {
        if (!prev || prev.status !== 'PLAYING' || !prev.easyExtractActive) return prev;
        const activePid = prev.players[prev.currentTurnIndex]?.id ?? null;
        return {
          ...prev,
          easyExtractActive: false,
          groupEffort:
            prev.presetMode === 'GROUP_EFFORT' &&
            prev.groupEffort &&
            activePid &&
            prev.groupEffort.playerStates[activePid]
              ? {
                  ...prev.groupEffort,
                  playerStates: {
                    ...prev.groupEffort.playerStates,
                    [activePid]: {
                      ...prev.groupEffort.playerStates[activePid],
                      easyExtractActive: false,
                    },
                  },
                }
              : prev.groupEffort,
        };
      });
      return;
    }
    if (!onlineRoomState) return;
    void supabaseMultiplayer.clearEasyExtract();
  }, [mode, onlineRoomState]);

  const triggerLoosestPingVisual = useCallback(
    (blocks: BlockState[], zoneCall: ZoneCallTarget | null) => {
      const best = findLoosestSafestBlock(blocks, zoneCall);
      if (!best) return;
      setLoosestPingBlockId(best.id);
      if (loosestPingTimeoutRef.current !== null) {
        window.clearTimeout(loosestPingTimeoutRef.current);
      }
      loosestPingTimeoutRef.current = window.setTimeout(() => {
        setLoosestPingBlockId(null);
        loosestPingTimeoutRef.current = null;
      }, LOOSEST_PING_DURATION_MS);
    },
    []
  );

  const handleHeavenlyDisallow = useCallback(
    (blockId: number) => {
      const target = activeRoomState?.blocks.find((b) => b.id === blockId);
      const turnsLeft = target?.heavenlyTurnsRemaining ?? 1;
      const now = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
      const banner: DramaticBannerState = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        title: 'The heavens disallow this',
        subtitle: `Block #${blockId + 1} is protected by heavenly light (${turnsLeft} turn${turnsLeft === 1 ? '' : 's'} remaining)!`,
        tone: 'HEAVENLY',
        createdAt: now,
        durationMs: 2800,
      };
      soundEngine.playHeavenlyDisallow(mode === 'ONLINE');
      if (mode === 'ONLINE') {
        supabaseMultiplayer.broadcastDramaticBanner(banner);
      } else {
        showDramaticBanner(banner);
      }
    },
    [activeRoomState, mode, showDramaticBanner]
  );

  const handleDivineInterventionTrigger = useCallback(
    (fallenBlockId: number, transform: { position: Vec3; quaternion: Quat }) => {
      if (mode === 'LOCAL') {
        if (!localRoomState || !localRoomState.divineIntervention) return;
        clearLocalTimers();
        latestLocalSimTransformsRef.current.clear();
        const di = localRoomState.divineIntervention;
        const now = Date.now();
        let spawnedLayer = 0;

        setLocalRoomState((prev) => {
          if (!prev || !prev.divineIntervention) return prev;
          const baseStable = sanitizeStableBlocks(
            prev.lastStableBlocks.length > 0 ? prev.lastStableBlocks : prev.blocks,
            prev.lastStableBlocks
          );
          const fallenStable = baseStable.find((b) => b.id === fallenBlockId);
          const afterAscension = baseStable.map((b) =>
            b.id === fallenBlockId
              ? {
                  ...b,
                  isRemoved: true,
                  effect: null,
                  burnTurnsRemaining: null,
                  hasMysteryPowerUp: false,
                }
              : b
          );
          const spawnSlot = pickDivineReplacementSlot(
            afterAscension,
            fallenStable,
            getActiveMirageBlocks(prev)
          );
          spawnedLayer = spawnSlot.layer;
          const newBlockId =
            afterAscension.reduce((max, b) => Math.max(max, b.id), -1) + 1;
          const replacementBlock: BlockState = {
            id: newBlockId,
            layer: spawnSlot.layer,
            slot: spawnSlot.slot,
            position: [...spawnSlot.position],
            quaternion: [...spawnSlot.quaternion],
            isRemoved: false,
            hasMysteryPowerUp: false,
            effect: null,
            burnTurnsRemaining: null,
            isHeavy: false,
            isGlued: false,
            gluedToBlockIds: [],
            isBouncy: false,
            isPooped: false,
            heavenlyTurnsRemaining: null,
          };
          const nextBlocks = [...afterAscension, replacementBlock];
          const wasSettling = prev.status === 'SETTLING';
          const nextPlayers = wasSettling
            ? prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex
                  ? { ...p, score: Math.max(0, p.score - 1) }
                  : p
              )
            : prev.players;
          return {
            ...prev,
            status: 'PLAYING',
            settlingStartedAt: null,
            activeBlockId: null,
            pieceOnHandBlockId: null,
            raptureState: null,
            thisAintMine: null,
            burningBlock: null,
            divineIntervention: null,
            smiteEffect: null,
            players: nextPlayers,
            blocksMovedCount: wasSettling
              ? Math.max(0, prev.blocksMovedCount - 1)
              : prev.blocksMovedCount,
            divineAscension: {
              id: Date.now() + Math.floor(Math.random() * 1000),
              position: [...transform.position],
              quaternion: [...transform.quaternion],
              spawnedAt: now,
            },
            dramaticBanner: {
              id: Date.now() + Math.floor(Math.random() * 1000) + 1,
              title: di.activatedOnOpponentTurn
                ? "Another player didn't let this happen on their watch"
                : 'Divine Intervention!',
              subtitle: `The fallen block ascended to heaven and a replacement spawned in Row #${spawnSlot.layer + 1}!`,
              tone: 'DIVINE',
              createdAt: now,
              durationMs: 3800,
            },
            blocks: cloneBlocks(nextBlocks),
            lastStableBlocks: cloneBlocks(nextBlocks),
            towerRestoreVersion: prev.towerRestoreVersion + 1,
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
          };
        });

        soundEngine.playAbility('DIVINE_INTERVENTION', false);
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id: `divine-save-${Date.now()}`,
            senderId: 'system',
            senderName: 'Jenga Referee',
            message: di.activatedOnOpponentTurn
              ? `😇 "Another player didn't let this happen on their watch" — Divine Intervention ascended the fallen block & spawned a replacement in Row #${spawnedLayer + 1}!`
              : `😇 DIVINE INTERVENTION! The fallen block ascended to heaven and a replacement spawned in Row #${spawnedLayer + 1}!`,
            emoji: '😇',
            system: true,
            timestamp: Date.now(),
          },
        ]);
        return;
      }

      if (!onlineRoomState) return;
      void supabaseMultiplayer.triggerDivineIntervention(fallenBlockId, transform);
    },
    [mode, localRoomState, onlineRoomState, clearLocalTimers]
  );

  const handleApplyPowerUp = useCallback(
    (
      blockId?: number,
      options?: {
        zoneCall?: ZoneCallTarget;
        shimWedge?: Omit<ShimWedgeState, 'id'>;
        iceBlockIds?: number[];
        karateSmash?: {
          origin: Vec3;
          quaternion: Quat;
          launchDir: Vec3;
          blastPos: Vec3;
        };
      }
    ) => {
      setPowerUpTargeting(null);
      setSelectedIceBlockIds([]);
      if (mode === 'LOCAL') {
        if (
          !localRoomState ||
          localRoomState.status !== 'PLAYING' ||
          localRoomState.powerUpsEnabled === false
        ) {
          return;
        }
        const activePlayer = localRoomState.players[localRoomState.currentTurnIndex];
        const powerUp = activePlayer?.powerUp ?? null;
        if (!powerUp) return;

        const blockingAbility =
          getActiveBlockingAbilityLabel(localRoomState, Date.now()) ??
          (loosestPingBlockId !== null ? POWER_UP_META.LOOSEST_PING.name : null);
        if (blockingAbility) return;

        const pushSystemMsg = (message: string, emoji: string) => {
          setChatMessages((prev) => [
            ...prev.slice(-60),
            {
              id: `use-pw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              senderId: 'system',
              senderName: 'Jenga Referee',
              message,
              emoji,
              system: true,
              timestamp: Date.now(),
            },
          ]);
        };

        if (powerUp === 'LOOSEST_PING') {
          if (localRoomState.activeBlockId !== null) return;
          const best = findLoosestSafestBlock(
            localRoomState.blocks,
            localRoomState.activeTurnZoneCall ?? null
          );
          if (best) {
            triggerLoosestPingVisual(
              localRoomState.blocks,
              localRoomState.activeTurnZoneCall ?? null
            );
          }
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              loosestPing:
                prev.presetMode === 'GROUP_EFFORT' && best
                  ? {
                      blockId: best.id,
                      startedAt: Date.now(),
                      durationMs: LOOSEST_PING_DURATION_MS,
                      triggeredBy: activePlayer?.name ?? 'Player',
                      visibleToAll: true,
                    }
                  : prev.loosestPing ?? null,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('LOOSEST_PING', false);
          pushSystemMsg(
            best && localRoomState.presetMode === 'GROUP_EFFORT'
              ? `📡 PING! ${activePlayer?.name ?? 'Player'} scanned the tower — Block #${best.id + 1} is highlighted for everyone!`
              : `📡 PING! ${activePlayer?.name ?? 'Player'} scanned the tower for the loosest, safest block!`,
            '📡'
          );
          return;
        }

        if (powerUp === 'SHIM') {
          if (localRoomState.activeBlockId !== null || !options?.shimWedge) return;
          const newWedge: ShimWedgeState = {
            ...options.shimWedge,
            id: Date.now() + Math.floor(Math.random() * 1000),
          };
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              shimWedges: [...(prev.shimWedges ?? []), newWedge],
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SHIM', false);
          pushSystemMsg(
            `🪵 ${activePlayer?.name ?? 'Player'} tucked a wooden Shim wedge into Row #${newWedge.layer + 1}!`,
            '🪵'
          );
          return;
        }

        if (powerUp === 'ZONE_CALL') {
          const zone: ZoneCallTarget = options?.zoneCall ?? 'MIDDLE';
          const zoneLabel = zone === 'BOTTOM' ? 'Bottom' : zone === 'TOP' ? 'Top' : 'Middle';
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              nextTurnZoneCall: zone,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('ZONE_CALL', false);
          pushSystemMsg(
            `🎯 ZONE CALL! ${activePlayer?.name ?? 'Player'} locked the next player into the ${zoneLabel} third!`,
            '🎯'
          );
          return;
        }

        if (powerUp === 'PIGEON_LANDING') {
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              pigeonLanding: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                cornerIndex: Math.floor(Math.random() * 4),
                spawnedAt: Date.now(),
                ownerId: activePlayer?.id ?? 'local',
                turnsRemaining: 1,
              },
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('PIGEON_LANDING', false);
          pushSystemMsg(
            `🕊️ PIGEON LANDING! A plump pigeon swooped onto the top corner of the tower!`,
            '🕊️'
          );
          return;
        }

        if (powerUp === 'DISCO_FEVER') {
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              discoFever: {
                startedAt: Date.now(),
                durationMs: DISCO_FEVER_DURATION_MS,
                triggeredBy: activePlayer?.name ?? 'Player',
              },
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          pushSystemMsg(
            `🪩 DISCO FEVER! ${activePlayer?.name ?? 'Player'} dropped the disco ball — groove for 10 seconds!`,
            '🪩'
          );
          return;
        }

        if (powerUp === 'BOUNCY_CASTLE') {
          if (localRoomState.activeBlockId === null) return;
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId === null) return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              bouncyCastleArmed: true,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('BOUNCY_CASTLE', false);
          pushSystemMsg(
            `🏰 BOUNCY CASTLE! ${activePlayer?.name ?? 'Player'}'s placed block will turn into a bouncy trampoline!`,
            '🏰'
          );
          return;
        }

        if (powerUp === 'PIECE_ON_HAND') {
          if (localRoomState.activeBlockId !== null) return;
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            const topSlot = getValidTopPlacements(prev.blocks)[0];
            const newBlockId =
              prev.blocks.reduce((max, b) => Math.max(max, b.id), -1) + 1;
            const spawnedPos: Vec3 = [5.85, topSlot.position[1] + 0.85, 0];
            const newBlock: BlockState = {
              id: newBlockId,
              layer: topSlot.layer,
              slot: topSlot.slot,
              position: spawnedPos,
              quaternion: [...topSlot.quaternion],
              isRemoved: false,
              hasMysteryPowerUp: false,
              effect: null,
              burnTurnsRemaining: null,
              isHeavy: false,
              isGlued: false,
              gluedToBlockIds: [],
            };
            const activePid = prev.players[prev.currentTurnIndex]?.id ?? null;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              activeBlockId: newBlockId,
              pieceOnHandBlockId: newBlockId,
              blocks: [...prev.blocks, newBlock],
              groupEffort:
                prev.presetMode === 'GROUP_EFFORT' &&
                prev.groupEffort &&
                activePid &&
                prev.groupEffort.playerStates[activePid]
                  ? {
                      ...prev.groupEffort,
                      playerStates: {
                        ...prev.groupEffort.playerStates,
                        [activePid]: {
                          ...prev.groupEffort.playerStates[activePid],
                          activeBlockId: newBlockId,
                          pieceOnHandBlockId: newBlockId,
                        },
                      },
                    }
                  : prev.groupEffort,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('PIECE_ON_HAND', false);
          pushSystemMsg(
            `🖐️ PIECE ON HAND! ${activePlayer?.name ?? 'Player'} conjured an extra piece straight into mid-air — ready to place!`,
            '🖐️'
          );
          return;
        }

        if (powerUp === 'BURNING_HAND') {
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              nextTurnBurningHand: true,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('BURNING_HAND', false);
          pushSystemMsg(
            `🔥 ${activePlayer?.name ?? 'Player'} armed Burning Hand — the next player's pulled block will ignite (10s to place)!`,
            '🔥'
          );
          return;
        }

        if (powerUp === 'SHOT_CLOCK') {
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              nextTurnShotClock: true,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SHOT_CLOCK', false);
          pushSystemMsg(
            `⏱️ ${activePlayer?.name ?? 'Player'} armed Shot Clock — the next player's turn timer is cut in half (22.5s)!`,
            '⏱️'
          );
          return;
        }

        if (powerUp === 'MIRAGE_BLOCK') {
          const existingMirages = getActiveMirageBlocks(localRoomState);
          const gap = findEmptyGapSlot(localRoomState.blocks, existingMirages);
          if (!gap) return;
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            const prevMirages = getActiveMirageBlocks(prev);
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              mirageBlock: null,
              mirageBlocks: [
                ...prevMirages,
                {
                  id: Date.now() * 10 + prevMirages.length + Math.floor(Math.random() * 1000),
                  layer: gap.layer,
                  slot: gap.slot,
                  position: gap.position,
                  quaternion: gap.quaternion,
                  ownerId: activePlayer?.id ?? 'local',
                },
              ],
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('MIRAGE_BLOCK', false);
          pushSystemMsg(
            `👻 ${activePlayer?.name ?? 'Player'} secretly spawned a Mirage Block somewhere in the tower...`,
            '👻'
          );
          return;
        }

        if (powerUp === 'BLINK_PLACE') {
          if (localRoomState.activeBlockId === null) return;
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId === null) return prev;
            const activePid = prev.players[prev.currentTurnIndex]?.id ?? null;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              blinkPlaceArmed: true,
              groupEffort:
                prev.presetMode === 'GROUP_EFFORT' &&
                prev.groupEffort &&
                activePid &&
                prev.groupEffort.playerStates[activePid]
                  ? {
                      ...prev.groupEffort,
                      playerStates: {
                        ...prev.groupEffort.playerStates,
                        [activePid]: {
                          ...prev.groupEffort.playerStates[activePid],
                          blinkPlaceArmed: true,
                        },
                      },
                    }
                  : prev.groupEffort,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('BLINK_PLACE', false);
          pushSystemMsg(
            `⚡ ${activePlayer?.name ?? 'Player'} armed Blink Place — their extracted block will teleport straight onto the top!`,
            '⚡'
          );
          return;
        }

        if (powerUp === 'SMOKE_SCREEN') {
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              nextTurnSmokeScreen: true,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SMOKE_SCREEN', false);
          pushSystemMsg(
            `🌫️ ${activePlayer?.name ?? 'Player'} armed Smoke Screen — dense fog will hide the bottom half on the next turn!`,
            '🌫️'
          );
          return;
        }

        if (powerUp === 'RETURN_RECEIPT') {
          if (localRoomState.activeBlockId === null) {
            return;
          }
          const returnedBlockId = localRoomState.activeBlockId;
          latestLocalSimTransformsRef.current.clear();
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId === null) return prev;
            const restored = sanitizeStableBlocks(
              prev.lastStableBlocks.length > 0 ? prev.lastStableBlocks : prev.blocks,
              prev.lastStableBlocks
            );
            const activePid = prev.players[prev.currentTurnIndex]?.id ?? null;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              activeBlockId: null,
              pieceOnHandBlockId: null,
              burningBlock:
                prev.burningBlock?.blockId === returnedBlockId ? null : prev.burningBlock ?? null,
              easyExtractActive: false,
              blinkPlaceArmed: false,
              groupEffort:
                prev.presetMode === 'GROUP_EFFORT' &&
                prev.groupEffort &&
                activePid &&
                prev.groupEffort.playerStates[activePid]
                  ? {
                      ...prev.groupEffort,
                      playerStates: {
                        ...prev.groupEffort.playerStates,
                        [activePid]: {
                          ...prev.groupEffort.playerStates[activePid],
                          activeBlockId: null,
                          burningBlock: null,
                          easyExtractActive: false,
                          blinkPlaceArmed: false,
                        },
                      },
                    }
                  : prev.groupEffort,
              blocks: cloneBlocks(restored),
              lastStableBlocks: cloneBlocks(restored),
              towerRestoreVersion: prev.towerRestoreVersion + 1,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('RETURN_RECEIPT', false);
          pushSystemMsg(
            `↩️ ${activePlayer?.name ?? 'Player'} used Return Receipt to return their locked block and choose a new one!`,
            '↩️'
          );
          return;
        }

        if (powerUp === 'LEAD_BLOCK') {
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              nextTurnLeadBlock: true,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('LEAD_BLOCK', false);
          pushSystemMsg(
            `⚓ ${activePlayer?.name ?? 'Player'} armed Lead Block — the next player's pulled block will have 3× mass!`,
            '⚓'
          );
          return;
        }

        if (powerUp === 'SUPERGLUE') {
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              superglueArmed: true,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SUPERGLUE', false);
          pushSystemMsg(
            `🧴 ${activePlayer?.name ?? 'Player'} armed Superglue — their next placed block will permanently bond to the layer below!`,
            '🧴'
          );
          return;
        }

        if (powerUp === 'DOUBLE_PULL') {
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              nextTurnDoublePull: true,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('DOUBLE_PULL', false);
          pushSystemMsg(
            `✌️ ${activePlayer?.name ?? 'Player'} cast Double Pull — the next player must extract & stack 2 blocks!`,
            '✌️'
          );
          return;
        }

        if (powerUp === 'EASY_EXTRACT') {
          if (localRoomState.activeBlockId !== null) return;
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            const activePid = prev.players[prev.currentTurnIndex]?.id ?? null;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              easyExtractActive: true,
              groupEffort:
                prev.presetMode === 'GROUP_EFFORT' &&
                prev.groupEffort &&
                activePid &&
                prev.groupEffort.playerStates[activePid]
                  ? {
                      ...prev.groupEffort,
                      playerStates: {
                        ...prev.groupEffort.playerStates,
                        [activePid]: {
                          ...prev.groupEffort.playerStates[activePid],
                          easyExtractActive: true,
                        },
                      },
                    }
                  : prev.groupEffort,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('EASY_EXTRACT', false);
          pushSystemMsg(
            `🔒 ${activePlayer?.name ?? 'Player'} activated Easy Extract — the tower is anchored until their block is pulled free!`,
            '🔒'
          );
          return;
        }

        if (powerUp === 'SPEEDRUN_WAGER') {
          if (localRoomState.activeBlockId !== null) return;
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              turnStartedAt: Date.now(),
              turnDurationMs: SPEEDRUN_WAGER_DURATION_MS,
              activeTurnSpeedrunWager: true,
              nextTurnSpeedrunWager: true,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SPEEDRUN_WAGER', false);
          pushSystemMsg(
            `⚡ HIGH-RISK GAMBIT! ${activePlayer?.name ?? 'Player'} activated Speedrun Wager — 6 SECONDS to stack or bust!`,
            '⚡'
          );
          return;
        }

        if (powerUp === 'THIS_AINT_MINE') {
          const pulledBlockId =
            typeof blockId === 'number' ? blockId : localRoomState.activeBlockId;
          if (pulledBlockId === null) return;
          const otherAliveIndices = localRoomState.players
            .map((p, idx) => ({ p, idx }))
            .filter(({ p, idx }) => idx !== localRoomState.currentTurnIndex && !p.eliminated);
          if (otherAliveIndices.length === 0) return;
          const chosenEntry =
            otherAliveIndices[Math.floor(Math.random() * otherAliveIndices.length)];
          const targetIdx = chosenEntry.idx;
          const targetPlayer = chosenEntry.p;
          const now = Date.now();
          const topSlot = getValidTopPlacements(localRoomState.blocks, pulledBlockId)[0];
          const floatingPos: Vec3 = [5.85, topSlot.position[1] + 0.85, 0];
          const floatingQuat: Quat = [...topSlot.quaternion];

          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            const nextBlocks = prev.blocks.map((b) => {
              if (b.id === pulledBlockId) {
                return {
                  ...b,
                  position: floatingPos,
                  quaternion: floatingQuat,
                };
              }
              const live = latestLocalSimTransformsRef.current.get(b.id);
              return live && !b.isRemoved
                ? { ...b, position: live.position, quaternion: live.quaternion }
                : b;
            });
            return {
              ...prev,
              status: 'PLAYING',
              settlingStartedAt: null,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              currentTurnIndex: targetIdx,
              turnStartedAt: now,
              turnDurationMs: THIS_AINT_MINE_DURATION_MS,
              pullsRemainingThisTurn: 1,
              activeBlockId: pulledBlockId,
              pieceOnHandBlockId: null,
              raptureState: null,
              burningBlock: null,
              superglueArmed: false,
              bouncyCastleArmed: false,
              easyExtractActive: false,
              blinkPlaceArmed: false,
              divineIntervention: null,
              activeTurnZoneCall: null,
              activeTurnSpeedrunWager: false,
              activeTurnShotClock: false,
              blocks: nextBlocks,
              thisAintMine: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                blockId: pulledBlockId,
                fromPlayerId: activePlayer?.id ?? 'local',
                fromPlayerName: activePlayer?.name ?? 'Player',
                toPlayerId: targetPlayer.id,
                toPlayerName: targetPlayer.name,
                startedAt: now,
                durationMs: THIS_AINT_MINE_DURATION_MS,
              },
              dramaticBanner: {
                id: Date.now() + Math.floor(Math.random() * 1000) + 1,
                title: "This ain't mine!",
                subtitle: `${activePlayer?.name ?? 'Player'} tossed Block #${pulledBlockId + 1} to ${targetPlayer.name} — 7 SECONDS to place it!`,
                tone: 'HOT_POTATO',
                createdAt: now,
                durationMs: 2800,
              },
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('THIS_AINT_MINE', false);
          pushSystemMsg(
            `🥔 THIS AIN'T MINE! ${activePlayer?.name ?? 'Player'} tossed Block #${pulledBlockId + 1} to ${targetPlayer.name} — 7 SECONDS to place it!`,
            '🥔'
          );
          return;
        }

        if (powerUp === 'THE_RAPTURE') {
          if (localRoomState.activeBlockId !== null) return;
          const candidates = localRoomState.blocks.filter((b) =>
            isBlockSelectable(
              localRoomState.blocks,
              b.id,
              localRoomState.activeTurnZoneCall ?? null
            )
          );
          if (candidates.length === 0) return;
          const chosen = candidates[Math.floor(Math.random() * candidates.length)];
          const topSlot = getValidTopPlacements(localRoomState.blocks, chosen.id)[0];
          const now = Date.now();
          const targetHoldPos: Vec3 = [
            chosen.position[0],
            topSlot.position[1] + 0.9,
            chosen.position[2],
          ];
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              activeBlockId: chosen.id,
              blocks: prev.blocks.map((b) =>
                b.id === chosen.id
                  ? {
                      ...b,
                      heavenlyTurnsRemaining: HEAVENLY_BLOCK_TURNS + 1,
                      effect: null,
                      burnTurnsRemaining: null,
                      hasMysteryPowerUp: false,
                    }
                  : b
              ),
              raptureState: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                blockId: chosen.id,
                ownerId: activePlayer?.id ?? 'local',
                startedAt: now,
                originPos: [...chosen.position],
                targetHoldPos,
                targetQuat: [...topSlot.quaternion],
              },
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('THE_RAPTURE', false);
          pushSystemMsg(
            `✨ THE RAPTURE! A beam of heavenly light lifted Block #${chosen.id + 1} straight to the top — protected for ${HEAVENLY_BLOCK_TURNS} turns!`,
            '✨'
          );
          return;
        }

        if (powerUp === 'LAW_AND_ORDER') {
          if (localRoomState.activeBlockId !== null) return;
          const now = Date.now();
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            const moves = computeLawAndOrderAlignment(
              prev.blocks,
              latestLocalSimTransformsRef.current
            );
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              shimWedges: [],
              lawAndOrder: {
                id: now + Math.floor(Math.random() * 1000),
                startedAt: now,
                durationMs: LAW_AND_ORDER_DURATION_MS,
                triggeredByName: activePlayer?.name ?? 'Player',
                moves,
              },
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('LAW_AND_ORDER', false);
          pushSystemMsg(
            `⚖️ DUN-DUN! ${activePlayer?.name ?? 'Player'} activated Law & Order — holographically realigning every block in the tower!`,
            '⚖️'
          );
          return;
        }

        if (powerUp === 'DIVINE_INTERVENTION') {
          if (localRoomState.activeBlockId !== null) return;
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              divineIntervention: {
                armedByPlayerId: activePlayer?.id ?? 'local',
                armedByName: activePlayer?.name ?? 'Player',
                activatedOnOpponentTurn: false,
              },
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('DIVINE_INTERVENTION', false);
          pushSystemMsg(
            `😇 DIVINE INTERVENTION! ${activePlayer?.name ?? 'Player'} blessed this turn — any fallen block will ascend to heaven & be replaced!`,
            '😇'
          );
          return;
        }

        if (powerUp === 'SMITE') {
          if (typeof blockId !== 'number') return;
          const smiteTarget = localRoomState.blocks.find((b) => b.id === blockId);
          if (!smiteTarget || smiteTarget.isRemoved) return;
          if ((smiteTarget.heavenlyTurnsRemaining ?? 0) > 0) {
            handleHeavenlyDisallow(blockId);
            return;
          }
          const now = Date.now();
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            const smitedWasActive = prev.activeBlockId === blockId;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              blocks: prev.blocks.map((b) =>
                b.id === blockId
                  ? {
                      ...b,
                      isRemoved: true,
                      effect: null,
                      burnTurnsRemaining: null,
                      hasMysteryPowerUp: false,
                    }
                  : b
              ),
              activeBlockId: smitedWasActive ? null : prev.activeBlockId,
              pieceOnHandBlockId:
                prev.pieceOnHandBlockId === blockId ? null : prev.pieceOnHandBlockId ?? null,
              raptureState:
                prev.raptureState?.blockId === blockId ? null : prev.raptureState ?? null,
              burningBlock:
                prev.burningBlock?.blockId === blockId ? null : prev.burningBlock ?? null,
              smiteEffect: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                blockId,
                position: [...smiteTarget.position],
                triggeredAt: now,
                activatedOnOpponentTurn: false,
                protectionExpiresAt: now + SMITE_PROTECTION_DURATION_MS,
                triggeredByName: activePlayer?.name ?? 'Player',
              },
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SMITE', false);
          pushSystemMsg(
            `⚡ SMITE! ${activePlayer?.name ?? 'Player'} called down lightning and vaporized Block #${blockId + 1} into ash!`,
            '⚡'
          );
          return;
        }

        if (powerUp === 'KARATE_FLICK') {
          if (localRoomState.activeBlockId !== null) return;
          if (typeof blockId !== 'number') return;
          const flickTarget = localRoomState.blocks.find((b) => b.id === blockId);
          if (!flickTarget || flickTarget.isRemoved) return;
          if ((flickTarget.heavenlyTurnsRemaining ?? 0) > 0) {
            handleHeavenlyDisallow(blockId);
            return;
          }
          const smashGeo = options?.karateSmash;
          const fallbackOrigin: Vec3 = [...flickTarget.position];
          const fallbackLaunchDir: Vec3 = [0.76, 0.56, -0.33];
          const fallbackBlastPos: Vec3 = [
            fallbackOrigin[0] + fallbackLaunchDir[0] * 16,
            Math.max(fallbackOrigin[1] + 6.8, 12),
            fallbackOrigin[2] + fallbackLaunchDir[2] * 16,
          ];
          const now = Date.now();
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: prev.players.map((p, idx) =>
                idx === prev.currentTurnIndex ? { ...p, powerUp: null } : p
              ),
              activeBlockId: blockId,
              karateSmash: {
                id: now + Math.floor(Math.random() * 1000),
                blockId,
                origin: smashGeo ? [...smashGeo.origin] : fallbackOrigin,
                quaternion: smashGeo ? [...smashGeo.quaternion] : [...flickTarget.quaternion],
                launchDir: smashGeo ? [...smashGeo.launchDir] : fallbackLaunchDir,
                blastPos: smashGeo ? [...smashGeo.blastPos] : fallbackBlastPos,
                startedAt: now,
                impactDurationMs: KARATE_SMASH_IMPACT_MS,
                flightDurationMs: KARATE_SMASH_FLIGHT_MS,
                koDurationMs: KARATE_SMASH_KO_MS,
                triggeredByName: activePlayer?.name ?? 'Player',
              },
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('KARATE_FLICK', false);
          pushSystemMsg(
            `🥋 FINAL SMASH! ${activePlayer?.name ?? 'Player'} unleashed a Smash Bros Karate Kick on Block #${blockId + 1}!`,
            '🥋'
          );
          return;
        }

        if (powerUp === 'BABY_OIL') {
          return;
        }

        // Targeted ability: ICE_BLOCK (freezes up to 3 selected blocks!)
        const rawIds =
          options?.iceBlockIds && options.iceBlockIds.length > 0
            ? options.iceBlockIds
            : typeof blockId === 'number'
              ? [blockId]
              : [];
        const validTargetIds = Array.from(new Set(rawIds))
          .slice(0, ICE_BLOCK_MAX_TARGETS)
          .filter((id) => {
            const b = localRoomState.blocks.find((blk) => blk.id === id);
            return Boolean(b && !b.isRemoved && (b.heavenlyTurnsRemaining ?? 0) <= 0);
          });
        if (validTargetIds.length === 0) return;
        const targetIdSet = new Set(validTargetIds);

        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING') return prev;
          const activeIdx = prev.currentTurnIndex;
          const curActive = prev.players[activeIdx];
          if (!curActive?.powerUp) return prev;
          return {
            ...prev,
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
            players: prev.players.map((p, idx) =>
              idx === activeIdx ? { ...p, powerUp: null } : p
            ),
            blocks: prev.blocks.map((b) =>
              targetIdSet.has(b.id)
                ? {
                    ...b,
                    effect: 'ICE' as const,
                    burnTurnsRemaining: null,
                    hasMysteryPowerUp: false,
                  }
                : b
            ),
            lastStableBlocks: prev.lastStableBlocks.map((b) =>
              targetIdSet.has(b.id)
                ? {
                    ...b,
                    effect: 'ICE' as const,
                    burnTurnsRemaining: null,
                    hasMysteryPowerUp: false,
                  }
                : b
            ),
          };
        });

        soundEngine.playAbility('ICE_BLOCK', false);
        const frozenLabels = validTargetIds.map((id) => `#${id + 1}`).join(', ');
        pushSystemMsg(
          `🧊 ${activePlayer?.name ?? 'Player'} froze ${validTargetIds.length} block${validTargetIds.length > 1 ? 's' : ''} (${frozenLabels}) with Ice Block!`,
          '🧊'
        );
        return;
      }

      if (!onlineRoomState) return;
      const onlineBlocking =
        getActiveBlockingAbilityLabel(onlineRoomState, supabaseMultiplayer.getServerNow()) ??
        (loosestPingBlockId !== null ? POWER_UP_META.LOOSEST_PING.name : null);
      if (onlineBlocking) return;
      const myOnline = onlineRoomState.players.find((p) => p.id === mySocketId);
      if (
        onlineRoomState.presetMode !== 'GROUP_EFFORT' &&
        myOnline?.powerUp === 'LOOSEST_PING' &&
        onlineRoomState.activeBlockId === null
      ) {
        triggerLoosestPingVisual(
          onlineRoomState.blocks,
          onlineRoomState.activeTurnZoneCall ?? null
        );
      }
      void supabaseMultiplayer.usePowerUp(blockId, options);
    },
    [
      mode,
      localRoomState,
      onlineRoomState,
      mySocketId,
      loosestPingBlockId,
      triggerLoosestPingVisual,
      handleHeavenlyDisallow,
    ]
  );

  const scheduleLocalSettlingCompletion = useCallback(() => {
    if (localSettlingTimeoutRef.current !== null) {
      window.clearTimeout(localSettlingTimeoutRef.current);
    }
    localSettlingTimeoutRef.current = window.setTimeout(() => {
      localSettlingTimeoutRef.current = null;
      let doublePullRemainderMsg: string | null = null;
      let groupEffortNextMsgs: string[] = [];
      setLocalRoomState((prev) => {
        if (!prev || prev.status !== 'SETTLING' || prev.settlingStartedAt === null) {
          return prev;
        }
        const candidateBlocks: BlockState[] = prev.blocks.map((b) => {
          const live = latestLocalSimTransformsRef.current.get(b.id);
          return live && !b.isRemoved
            ? { ...b, position: live.position, quaternion: live.quaternion }
            : b;
        });
        const sanitized = sanitizeStableBlocks(candidateBlocks, prev.lastStableBlocks);
        const powerUpsOn = prev.powerUpsEnabled !== false;
        const burnStep =
          powerUpsOn || prev.presetMode === 'HOT_TOWER'
            ? advanceBurningBlocksOnTurn(sanitized)
            : { blocks: sanitized, extinguishedCount: 0 };
        const settledBlocks = powerUpsOn
          ? maybeSpawnMysteryBlock(burnStep.blocks, getLocalSpawnRate(prev))
          : burnStep.blocks;

        if (prev.presetMode === 'GROUP_EFFORT' && prev.groupEffort) {
          const now = Date.now();
          const prevGe = prev.groupEffort;
          const rolled = rollGroupEffortRound({
            players: prev.players,
            blocks: settledBlocks,
            existingMirages: getActiveMirageBlocks(prev),
            existingBabyOil: prev.babyOilPuddle ?? null,
            roundNumber: prevGe.roundNumber + 1,
            roundsSurvived: prevGe.roundsSurvived + 1,
            peakLayers: prevGe.peakLayers,
            wheelSpinNonce: prevGe.wheelSpinNonce + 1,
            nowMs: now,
          });
          groupEffortNextMsgs = [
            `🤝 Round ${prevGe.roundNumber} survived! Starting Round ${rolled.groupEffort.roundNumber} (Peak: ${rolled.groupEffort.peakLayers} layers)!`,
            ...rolled.announcements,
          ];
          const firstDebuff =
            rolled.groupEffort.playerStates[prev.players[0]?.id]?.debuff ?? null;
          return {
            ...prev,
            ...CLEAR_LOCAL_ABILITIES,
            status: 'PLAYING',
            settlingStartedAt: null,
            currentTurnIndex: 0,
            turnStartedAt: now + GROUP_EFFORT_WHEEL_DURATION_MS,
            turnDurationMs: GROUP_EFFORT_ROUND_DURATION_MS,
            activeTurnLeadBlock: firstDebuff === 'LEAD_BLOCK',
            activeTurnBurningHand: firstDebuff === 'BURNING_HAND',
            superglueArmed: firstDebuff === 'SUPERGLUE',
            bouncyCastleArmed: firstDebuff === 'BOUNCY_CASTLE',
            mirageBlock: null,
            mirageBlocks: rolled.mirageBlocks,
            pigeonLanding: rolled.pigeonLanding,
            babyOilPuddle: rolled.babyOilPuddle,
            groupEffort: rolled.groupEffort,
            burningBlock: null,
            blocks: cloneBlocks(rolled.blocks),
            lastStableBlocks: cloneBlocks(rolled.blocks),
          };
        }

        const remainingPulls = prev.pullsRemainingThisTurn ?? 1;
        const continueSamePlayer = remainingPulls > 1;
        const nextTurnIndex = continueSamePlayer
          ? prev.currentTurnIndex
          : findNextAliveLocalIndex(prev.players, prev.currentTurnIndex);

        if (continueSamePlayer) {
          const curName = prev.players[prev.currentTurnIndex]?.name ?? 'Player';
          doublePullRemainderMsg = `✌️ Double Pull! ${curName} must extract & stack ${remainingPulls - 1} more block!`;
        }

        const applySpeedrunNext =
          !continueSamePlayer && Boolean(prev.nextTurnSpeedrunWager);
        const applyShotClockNext =
          !continueSamePlayer && !applySpeedrunNext && Boolean(prev.nextTurnShotClock);
        return {
          ...prev,
          status: 'PLAYING',
          settlingStartedAt: null,
          turnStartedAt: Date.now(),
          turnDurationMs: continueSamePlayer
            ? prev.turnDurationMs
            : applySpeedrunNext
              ? SPEEDRUN_WAGER_DURATION_MS
              : applyShotClockNext
                ? SHOT_CLOCK_TURN_DURATION_MS
                : TURN_DURATION_MS,
          currentTurnIndex: nextTurnIndex,
          pullsRemainingThisTurn: continueSamePlayer
            ? remainingPulls - 1
            : prev.nextTurnDoublePull
              ? 2
              : 1,
          activeTurnLeadBlock: continueSamePlayer
            ? Boolean(prev.activeTurnLeadBlock)
            : Boolean(prev.nextTurnLeadBlock),
          activeTurnBurningHand: continueSamePlayer
            ? Boolean(prev.activeTurnBurningHand)
            : Boolean(prev.nextTurnBurningHand),
          activeTurnShotClock: continueSamePlayer
            ? Boolean(prev.activeTurnShotClock)
            : applyShotClockNext,
          activeTurnSpeedrunWager: continueSamePlayer
            ? Boolean(prev.activeTurnSpeedrunWager)
            : applySpeedrunNext,
          activeTurnSmokeScreen: continueSamePlayer
            ? Boolean(prev.activeTurnSmokeScreen)
            : Boolean(prev.nextTurnSmokeScreen),
          activeTurnZoneCall: continueSamePlayer
            ? prev.activeTurnZoneCall ?? null
            : prev.nextTurnZoneCall ?? null,
          pieceOnHandBlockId: null,
          nextTurnDoublePull: continueSamePlayer ? Boolean(prev.nextTurnDoublePull) : false,
          nextTurnLeadBlock: continueSamePlayer ? Boolean(prev.nextTurnLeadBlock) : false,
          nextTurnBurningHand: continueSamePlayer ? Boolean(prev.nextTurnBurningHand) : false,
          nextTurnShotClock: continueSamePlayer ? Boolean(prev.nextTurnShotClock) : false,
          nextTurnSpeedrunWager: continueSamePlayer
            ? Boolean(prev.nextTurnSpeedrunWager)
            : false,
          nextTurnSmokeScreen: continueSamePlayer ? Boolean(prev.nextTurnSmokeScreen) : false,
          nextTurnZoneCall: continueSamePlayer ? prev.nextTurnZoneCall ?? null : null,
          superglueArmed: false,
          bouncyCastleArmed: false,
          pigeonLanding: continueSamePlayer ? prev.pigeonLanding ?? null : null,
          raptureState: null,
          divineIntervention: continueSamePlayer ? prev.divineIntervention ?? null : null,
          smiteEffect: continueSamePlayer ? prev.smiteEffect ?? null : null,
          karateSmash: null,
          lawAndOrder: null,
          thisAintMine: null,
          easyExtractActive: false,
          blinkPlaceArmed: false,
          burningBlock: null,
          blocks: cloneBlocks(settledBlocks),
          lastStableBlocks: cloneBlocks(settledBlocks),
        };
      });
      if (groupEffortNextMsgs.length > 0) {
        const msgs = groupEffortNextMsgs;
        setChatMessages((prev) => [
          ...prev.slice(-55),
          ...msgs.map((msg, idx) => ({
            id: `ge-rnd-${Date.now()}-${idx}`,
            senderId: 'system',
            senderName: 'Jenga Referee',
            message: msg,
            emoji: idx === 0 ? '🤝' : '🎡',
            system: true,
            timestamp: Date.now(),
          })),
        ]);
      }
      if (doublePullRemainderMsg) {
        const msg = doublePullRemainderMsg;
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id: `dp-rem-${Date.now()}`,
            senderId: 'system',
            senderName: 'Jenga Referee',
            message: msg,
            emoji: '✌️',
            system: true,
            timestamp: Date.now(),
          },
        ]);
      }
    }, SETTLING_DURATION_MS);
  }, []);

  const handleSettlingStabilityChange = useCallback(
    (isStill: boolean) => {
      if (mode === 'LOCAL') {
        if (!isStill) {
          if (localSettlingTimeoutRef.current !== null) {
            window.clearTimeout(localSettlingTimeoutRef.current);
            localSettlingTimeoutRef.current = null;
          }
          setLocalRoomState((prev) =>
            prev && prev.status === 'SETTLING' && prev.settlingStartedAt !== null
              ? { ...prev, settlingStartedAt: null }
              : prev
          );
          return;
        }
        setLocalRoomState((prev) =>
          prev && prev.status === 'SETTLING' && prev.settlingStartedAt === null
            ? { ...prev, settlingStartedAt: Date.now() }
            : prev
        );
        scheduleLocalSettlingCompletion();
        return;
      }

      if (!onlineRoomState || onlineRoomState.status !== 'SETTLING') return;
      void supabaseMultiplayer.setSettlingPaused(!isStill);
    },
    [mode, onlineRoomState, scheduleLocalSettlingCompletion]
  );

  const handlePlaceBlock = useCallback(
    (
      blockId: number,
      finalTransform: { position: Vec3; quaternion: Quat },
      targetLayer: number,
      targetSlot: number,
      supportBlockIds: number[]
    ) => {
      if (mode === 'LOCAL') {
        const gluedThisPlacement = Boolean(localRoomState?.superglueArmed);
        const activePlayerName =
          localRoomState?.players[localRoomState.currentTurnIndex]?.name ?? 'Player';
        const isLocalGroupEffort =
          localRoomState?.presetMode === 'GROUP_EFFORT' && Boolean(localRoomState.groupEffort);
        let groupEffortAllDone = false;

        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING') return prev;
          const nextPlayers = prev.players.map((p, idx) =>
            idx === prev.currentTurnIndex ? { ...p, score: p.score + 1 } : p
          );
          const applySuperglue = Boolean(prev.superglueArmed);
          const applyBouncy =
            Boolean(prev.bouncyCastleArmed) || prev.presetMode === 'BOUNCE_HOUSE';
          const inheritedOilTurns = getInheritedBabyOilTurns(
            prev.blocks,
            blockId,
            targetLayer,
            supportBlockIds
          );
          const nextBlocks = prev.blocks.map((b) =>
            b.id === blockId
              ? {
                  ...b,
                  layer: targetLayer,
                  slot: targetSlot,
                  position: finalTransform.position,
                  quaternion: finalTransform.quaternion,
                  effect: null,
                  burnTurnsRemaining: null,
                  babyOilTurnsRemaining: inheritedOilTurns,
                  babyOilZones: null,
                  ...(applySuperglue
                    ? {
                        isGlued: true,
                        gluedToBlockIds: supportBlockIds,
                      }
                    : {}),
                  ...(applyBouncy ? { isBouncy: true } : {}),
                }
              : b
          );

          if (prev.presetMode === 'GROUP_EFFORT' && prev.groupEffort) {
            const curPid = prev.players[prev.currentTurnIndex]?.id;
            const curPs = curPid ? prev.groupEffort.playerStates[curPid] : null;
            const nextPlayerStates =
              curPid && curPs
                ? {
                    ...prev.groupEffort.playerStates,
                    [curPid]: {
                      ...curPs,
                      activeBlockId: null,
                      pieceOnHandBlockId: null,
                      completedRound: true,
                      easyExtractActive: false,
                      blinkPlaceArmed: false,
                      burningBlock: null,
                    },
                  }
                : prev.groupEffort.playerStates;
            const { highestLayer } = getHighestOccupiedLayer(nextBlocks);
            const nextPeakLayers = Math.max(
              prev.groupEffort.peakLayers,
              Math.max(INITIAL_LAYERS, highestLayer + 1)
            );
            const nextUnplacedIdx = prev.players.findIndex(
              (p) => nextPlayerStates[p.id] && !nextPlayerStates[p.id].completedRound
            );

            if (nextUnplacedIdx !== -1) {
              const nextPid = prev.players[nextUnplacedIdx]?.id;
              const nextDebuff = nextPid ? nextPlayerStates[nextPid]?.debuff ?? null : null;
              return {
                ...prev,
                status: 'PLAYING',
                currentTurnIndex: nextUnplacedIdx,
                activeBlockId: null,
                pieceOnHandBlockId: null,
                burningBlock: null,
                activeTurnLeadBlock: nextDebuff === 'LEAD_BLOCK',
                activeTurnBurningHand: nextDebuff === 'BURNING_HAND',
                superglueArmed: nextDebuff === 'SUPERGLUE',
                bouncyCastleArmed: nextDebuff === 'BOUNCY_CASTLE',
                easyExtractActive: false,
                blinkPlaceArmed: false,
                blocksMovedCount: prev.blocksMovedCount + 1,
                players: nextPlayers,
                blocks: nextBlocks,
                groupEffort: {
                  ...prev.groupEffort,
                  peakLayers: nextPeakLayers,
                  playerStates: nextPlayerStates,
                },
              };
            }

            groupEffortAllDone = true;
            return {
              ...prev,
              status: 'SETTLING',
              settlingStartedAt: Date.now(),
              activeBlockId: null,
              burningBlock: null,
              superglueArmed: false,
              easyExtractActive: false,
              blinkPlaceArmed: false,
              blocksMovedCount: prev.blocksMovedCount + 1,
              players: nextPlayers,
              blocks: nextBlocks,
              groupEffort: {
                ...prev.groupEffort,
                peakLayers: nextPeakLayers,
                playerStates: nextPlayerStates,
              },
            };
          }

          return {
            ...prev,
            status: 'SETTLING',
            settlingStartedAt: Date.now(),
            activeBlockId: null,
            pieceOnHandBlockId: null,
            raptureState: null,
            thisAintMine: null,
            burningBlock: null,
            superglueArmed: false,
            bouncyCastleArmed: false,
            easyExtractActive: false,
            blinkPlaceArmed: false,
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
            blocksMovedCount: prev.blocksMovedCount + 1,
            players: nextPlayers,
            blocks: nextBlocks,
          };
        });

        if (gluedThisPlacement) {
          soundEngine.playSuperglueBond(false);
          setChatMessages((prev) => [
            ...prev.slice(-60),
            {
              id: `glue-${Date.now()}`,
              senderId: 'system',
              senderName: 'Jenga Referee',
              message: `🧴 ${activePlayerName} permanently superglued Block #${blockId + 1} onto the tower!`,
              emoji: '🧴',
              system: true,
              timestamp: Date.now(),
            },
          ]);
        }

        if (isLocalGroupEffort && !groupEffortAllDone) {
          return;
        }

        scheduleLocalSettlingCompletion();
        return;
      }

      if (!onlineRoomState) return;
      void supabaseMultiplayer.placeBlock(
        blockId,
        finalTransform,
        targetLayer,
        targetSlot,
        supportBlockIds
      );
    },
    [mode, localRoomState, onlineRoomState, scheduleLocalSettlingCompletion]
  );

  const handleKarateFlickComplete = useCallback(
    (blockId: number) => {
      if (mode === 'LOCAL') {
        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING') return prev;
          const nextPlayers = prev.players.map((p, idx) =>
            idx === prev.currentTurnIndex ? { ...p, score: p.score + 1 } : p
          );
          const nextBlocks = prev.blocks.map((b) =>
            b.id === blockId
              ? {
                  ...b,
                  isRemoved: true,
                  effect: null,
                  burnTurnsRemaining: null,
                  hasMysteryPowerUp: false,
                }
              : b
          );
          return {
            ...prev,
            status: 'SETTLING',
            settlingStartedAt: Date.now(),
            activeBlockId: null,
            pieceOnHandBlockId: null,
            raptureState: null,
            thisAintMine: null,
            burningBlock: null,
            superglueArmed: false,
            bouncyCastleArmed: false,
            easyExtractActive: false,
            blinkPlaceArmed: false,
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
            blocksMovedCount: prev.blocksMovedCount + 1,
            players: nextPlayers,
            blocks: nextBlocks,
          };
        });
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id: `kf-del-${Date.now()}`,
            senderId: 'system',
            senderName: 'Jenga Referee',
            message: `🥋 Block #${blockId + 1} blasted out of play by Karate Flick!`,
            emoji: '🥋',
            system: true,
            timestamp: Date.now(),
          },
        ]);

        scheduleLocalSettlingCompletion();
        return;
      }

      if (!onlineRoomState) return;
      void supabaseMultiplayer.completeKarateFlick(blockId);
    },
    [mode, onlineRoomState, scheduleLocalSettlingCompletion]
  );

  const handleLawAndOrderComplete = useCallback(() => {
    if (mode === 'LOCAL') {
      setLocalRoomState((prev) => {
        if (!prev || prev.status !== 'PLAYING' || !prev.lawAndOrder) return prev;
        const aligned = applyLawAndOrderMovesToBlocks(prev.blocks, prev.lawAndOrder.moves);
        latestLocalSimTransformsRef.current.clear();
        for (const b of aligned) {
          if (!b.isRemoved) {
            latestLocalSimTransformsRef.current.set(b.id, {
              position: [...b.position],
              quaternion: [...b.quaternion],
            });
          }
        }
        return {
          ...prev,
          lawAndOrder: null,
          shimWedges: [],
          blocks: cloneBlocks(aligned),
          lastStableBlocks: cloneBlocks(aligned),
        };
      });
      return;
    }

    if (!onlineRoomState) return;
    void supabaseMultiplayer.completeLawAndOrder();
  }, [mode, onlineRoomState]);

  const handleBlinkPlaceFallback = useCallback(
    (blockId: number) => {
      if (mode === 'LOCAL') {
        latestLocalSimTransformsRef.current.clear();
        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING') return prev;
          const restored = sanitizeStableBlocks(
            prev.lastStableBlocks.length > 0 ? prev.lastStableBlocks : prev.blocks,
            prev.lastStableBlocks
          );
          const nextTurnIndex = findNextAliveLocalIndex(prev.players, prev.currentTurnIndex);
          const applySpeedrunNext = Boolean(prev.nextTurnSpeedrunWager);
          const applyShotClockNext = !applySpeedrunNext && Boolean(prev.nextTurnShotClock);
          return {
            ...prev,
            status: 'PLAYING',
            settlingStartedAt: null,
            turnStartedAt: Date.now(),
            turnDurationMs: applySpeedrunNext
              ? SPEEDRUN_WAGER_DURATION_MS
              : applyShotClockNext
                ? SHOT_CLOCK_TURN_DURATION_MS
                : TURN_DURATION_MS,
            currentTurnIndex: nextTurnIndex,
            activeBlockId: null,
            pieceOnHandBlockId: null,
            burningBlock: null,
            pullsRemainingThisTurn: prev.nextTurnDoublePull ? 2 : 1,
            activeTurnLeadBlock: Boolean(prev.nextTurnLeadBlock),
            activeTurnBurningHand: Boolean(prev.nextTurnBurningHand),
            activeTurnShotClock: applyShotClockNext,
            activeTurnSpeedrunWager: applySpeedrunNext,
            activeTurnSmokeScreen: Boolean(prev.nextTurnSmokeScreen),
            activeTurnZoneCall: prev.nextTurnZoneCall ?? null,
            nextTurnDoublePull: false,
            nextTurnLeadBlock: false,
            nextTurnBurningHand: false,
            nextTurnShotClock: false,
            nextTurnSpeedrunWager: false,
            nextTurnSmokeScreen: false,
            nextTurnZoneCall: null,
            superglueArmed: false,
            bouncyCastleArmed: false,
            pigeonLanding: null,
            raptureState: null,
            divineIntervention: null,
            smiteEffect: null,
            thisAintMine: null,
            easyExtractActive: false,
            blinkPlaceArmed: false,
            blocks: cloneBlocks(restored),
            lastStableBlocks: cloneBlocks(restored),
            towerRestoreVersion: prev.towerRestoreVersion + 1,
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
          };
        });
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id: `blink-fb-${Date.now()}`,
            senderId: 'system',
            senderName: 'Jenga Referee',
            message: `⚡ Blink Place couldn't fit Block #${blockId + 1} after 5 tries — returned to original spot & skipped to next turn!`,
            emoji: '⚡',
            system: true,
            timestamp: Date.now(),
          },
        ]);
        return;
      }

      if (!onlineRoomState) return;
      void supabaseMultiplayer.blinkPlaceFallback(blockId);
    },
    [mode, onlineRoomState]
  );

  const handlePhysicsSync = useCallback(
    (compactBlocks: CompactBlockTuple[]) => {
      if (mode === 'LOCAL') {
        for (const tuple of compactBlocks) {
          if (!Array.isArray(tuple) || tuple.length < 8) continue;
          const [id, x, y, z, qx, qy, qz, qw] = tuple;
          latestLocalSimTransformsRef.current.set(id, {
            position: [x, y, z],
            quaternion: [qx, qy, qz, qw],
          });
        }
        return;
      }
      if (!onlineRoomState) return;
      supabaseMultiplayer.syncPhysics(compactBlocks);
    },
    [mode, onlineRoomState]
  );

  const handleCollapse = useCallback(() => {
    if (mode === 'LOCAL') {
      if (localRoomState?.divineIntervention) {
        const fallbackBlock =
          (localRoomState.activeBlockId !== null
            ? localRoomState.blocks.find((b) => b.id === localRoomState.activeBlockId)
            : null) ??
          localRoomState.blocks.find((b) => !b.isRemoved);
        if (fallbackBlock) {
          const live = latestLocalSimTransformsRef.current.get(fallbackBlock.id);
          handleDivineInterventionTrigger(fallbackBlock.id, {
            position: live ? [...live.position] : [...fallbackBlock.position],
            quaternion: live ? [...live.quaternion] : [...fallbackBlock.quaternion],
          });
          return;
        }
      }
      clearLocalTimers();
      const activeName =
        localRoomState?.players[localRoomState.currentTurnIndex]?.name ?? 'Player';
      const isElim = localRoomState?.rulesMode === 'ELIMINATION';
      applyLocalElimination('COLLAPSE');
      setChatMessages((prev) => [
        ...prev.slice(-60),
        {
          id: `collapse-${Date.now()}`,
          senderId: 'system',
          senderName: 'Jenga Referee',
          message: isElim
            ? `${activeName} toppled the tower and was ELIMINATED!`
            : 'TIMBER! The tower collapsed!',
          emoji: '💥',
          system: true,
          timestamp: Date.now(),
        },
      ]);
      return;
    }

    if (!onlineRoomState) return;
    void supabaseMultiplayer.reportCollapse();
  }, [
    mode,
    localRoomState,
    onlineRoomState,
    clearLocalTimers,
    applyLocalElimination,
    handleDivineInterventionTrigger,
  ]);

  const handleRematch = useCallback(() => {
    soundEngine.unlock();
    if (mode === 'LOCAL') {
      clearLocalTimers();
      latestLocalSimTransformsRef.current.clear();
      setLocalRoomState((prev) => {
        if (!prev) return prev;
        if (prev.presetMode === 'GROUP_EFFORT') {
          const fresh = createLocalRoomState(
            prev.players.map((p) => p.name),
            'CLASSIC',
            'GROUP_EFFORT',
            prev.customConfig
          );
          return {
            ...fresh,
            towerRestoreVersion: prev.towerRestoreVersion + 1,
            groupEffort: fresh.groupEffort
              ? {
                  ...fresh.groupEffort,
                  wheelSpinNonce: (prev.groupEffort?.wheelSpinNonce ?? 0) + 1,
                }
              : null,
          };
        }
        const nextStarter = (prev.startingPlayerIndex + 1) % prev.players.length;
        const freshBlocks = createInitialBlocks(prev.powerUpsEnabled !== false);
        return {
          ...prev,
          status: 'PLAYING',
          startingPlayerIndex: nextStarter,
          currentTurnIndex: nextStarter,
          turnStartedAt: Date.now(),
          settlingStartedAt: null,
          activeBlockId: null,
          blocksMovedCount: 0,
          players: prev.players.map((p) => ({
            ...p,
            score: 0,
            eliminated: false,
            powerUp: null,
          })),
          blocks: freshBlocks,
          lastStableBlocks: cloneBlocks(freshBlocks),
          towerRestoreVersion: prev.towerRestoreVersion + 1,
          lastEliminatedPlayerId: null,
          lastEliminatedAt: null,
          burningBlock: null,
          ...CLEAR_LOCAL_ABILITIES,
          winnerId: null,
          loserId: null,
          gameOverReason: null,
        };
      });
      setMatchResetVersion((v) => v + 1);
      return;
    }

    if (!onlineRoomState) return;
    void supabaseMultiplayer.rematch();
  }, [mode, onlineRoomState, clearLocalTimers]);

  const handleExitToLobby = useCallback(() => {
    clearLocalTimers();
    if (mode === 'ONLINE') {
      handleLeaveOnlineRoom();
    } else {
      setLocalRoomState(null);
      setMode('ONLINE');
      setChatMessages([]);
    }
    setMatchResetVersion((v) => v + 1);
  }, [mode, clearLocalTimers]);

  const handleSendChat = useCallback(
    (message: string, emoji?: string) => {
      if (mode === 'LOCAL') {
        const sender =
          localRoomState?.players[localRoomState.currentTurnIndex]?.name ?? 'Player';
        const id = `local-chat-${Date.now()}`;
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id,
            senderId: 'local',
            senderName: sender,
            message,
            emoji,
            system: false,
            timestamp: Date.now(),
          },
        ]);
        if (emoji && !message) {
          showFloatingEmoji(id, emoji, sender);
        }
        return;
      }

      if (!onlineRoomState) return;
      void supabaseMultiplayer.sendChat(message, emoji);
    },
    [mode, localRoomState, onlineRoomState, showFloatingEmoji]
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleToggleEmoteMute = useCallback(() => {
    setEmoteMuted((prev) => {
      const next = !prev;
      soundEngine.setEmoteSoundsMuted(next);
      return next;
    });
  }, []);

  const showcaseBlocks = useMemo(() => createInitialBlocks(false), []);
  const sceneBlocks = activeRoomState ? activeRoomState.blocks : showcaseBlocks;
  const sceneStatus = activeRoomState ? activeRoomState.status : 'WAITING';

  const isGroupEffort = Boolean(
    activeRoomState?.presetMode === 'GROUP_EFFORT' && activeRoomState.groupEffort
  );
  const myPlayerId = useMemo(() => {
    if (!activeRoomState) return null;
    if (mode === 'LOCAL') {
      return activeRoomState.players[activeRoomState.currentTurnIndex]?.id ?? null;
    }
    return mySocketId;
  }, [activeRoomState, mode, mySocketId]);

  const isPhysicsHost = useMemo(() => {
    if (mode === 'LOCAL') return true;
    if (!activeRoomState || !mySocketId) return false;
    const me = activeRoomState.players.find((p) => p.id === mySocketId);
    return Boolean(me?.isHost);
  }, [mode, activeRoomState, mySocketId]);

  // Re-render right when the Group Effort wheel spin finishes so controls unlock immediately
  useEffect(() => {
    const ge = activeRoomState?.groupEffort;
    if (!isGroupEffort || !ge?.wheelSpinStartedAt || activeRoomState?.status !== 'PLAYING') {
      return;
    }
    const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
    const remaining = ge.wheelSpinStartedAt + (ge.wheelSpinDurationMs || 3800) - clockNow;
    if (remaining <= 0) return;
    const tid = window.setTimeout(() => setWheelTick((t) => t + 1), remaining + 40);
    return () => window.clearTimeout(tid);
  }, [
    isGroupEffort,
    activeRoomState?.status,
    activeRoomState?.groupEffort?.wheelSpinStartedAt,
    activeRoomState?.groupEffort?.wheelSpinDurationMs,
    activeRoomState?.groupEffort?.wheelSpinNonce,
    mode,
  ]);

  const wheelSpinActive = useMemo(() => {
    void wheelTick;
    const ge = activeRoomState?.groupEffort;
    if (!isGroupEffort || !ge?.wheelSpinStartedAt || activeRoomState?.status !== 'PLAYING') {
      return false;
    }
    const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
    return clockNow - ge.wheelSpinStartedAt < (ge.wheelSpinDurationMs || 3800);
  }, [isGroupEffort, activeRoomState?.status, activeRoomState?.groupEffort, mode, wheelTick]);

  const myGroupEffortState =
    isGroupEffort && activeRoomState?.groupEffort && myPlayerId
      ? activeRoomState.groupEffort.playerStates[myPlayerId] ?? null
      : null;

  const isMyTurn = useMemo(() => {
    if (!activeRoomState || activeRoomState.status === 'WAITING' || activeRoomState.status === 'GAME_OVER') {
      return false;
    }
    if (isGroupEffort) {
      if (activeRoomState.status !== 'PLAYING' || wheelSpinActive) return false;
      return Boolean(myGroupEffortState && !myGroupEffortState.completedRound);
    }
    if (mode === 'LOCAL') return true;
    const activePlayer = activeRoomState.players[activeRoomState.currentTurnIndex];
    return Boolean(mySocketId && activePlayer?.id === mySocketId);
  }, [activeRoomState, mode, mySocketId, isGroupEffort, wheelSpinActive, myGroupEffortState]);

  const effectiveActiveBlockId = isGroupEffort
    ? myGroupEffortState?.activeBlockId ?? null
    : activeRoomState?.activeBlockId ?? null;

  const effectiveEasyExtractActive = isGroupEffort
    ? Boolean(
        activeRoomState?.groupEffort &&
          Object.values(activeRoomState.groupEffort.playerStates).some(
            (ps) => !ps.completedRound && ps.easyExtractActive
          )
      )
    : Boolean(activeRoomState?.easyExtractActive);

  const effectiveBlinkPlaceArmed = isGroupEffort
    ? Boolean(myGroupEffortState?.blinkPlaceArmed)
    : Boolean(activeRoomState?.blinkPlaceArmed);

  const effectiveBurningBlockId = isGroupEffort
    ? myGroupEffortState?.burningBlock?.blockId ?? null
    : activeRoomState?.burningBlock?.blockId ?? null;

  const effectivePieceOnHandBlockId = isGroupEffort
    ? myGroupEffortState?.pieceOnHandBlockId ?? null
    : activeRoomState?.pieceOnHandBlockId ?? null;

  // Re-render when shared Group Effort Loosest Block Ping expires
  useEffect(() => {
    const lp = activeRoomState?.loosestPing;
    if (!lp || !lp.visibleToAll || activeRoomState?.status !== 'PLAYING') return;
    const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
    const remaining = lp.startedAt + lp.durationMs - clockNow;
    if (remaining <= 0) return;
    const tid = window.setTimeout(() => setPingTick((t) => t + 1), remaining + 40);
    return () => window.clearTimeout(tid);
  }, [
    activeRoomState?.status,
    activeRoomState?.loosestPing?.startedAt,
    activeRoomState?.loosestPing?.durationMs,
    activeRoomState?.loosestPing?.visibleToAll,
    mode,
  ]);

  const effectiveLoosestPingBlockId = useMemo(() => {
    void pingTick;
    const lp = activeRoomState?.loosestPing;
    if (lp && lp.visibleToAll && activeRoomState?.status === 'PLAYING') {
      const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
      if (clockNow < lp.startedAt + lp.durationMs) {
        return lp.blockId;
      }
    }
    return loosestPingBlockId;
  }, [activeRoomState?.status, activeRoomState?.loosestPing, mode, pingTick, loosestPingBlockId]);

  const handleCoopDragStream = useCallback((payload: RemoteCoopDragPayload) => {
    supabaseMultiplayer.sendCoopDrag(payload);
  }, []);

  const handleCoopPlaceRequest = useCallback((payload: CoopPlaceRequestPayload) => {
    supabaseMultiplayer.sendCoopPlaceRequest(payload);
  }, []);

  const handleCoopPlayerPlaced = useCallback(
    (
      playerId: string,
      blockId: number,
      finalTransform: { position: Vec3; quaternion: Quat },
      targetLayer: number,
      targetSlot: number,
      supportBlockIds: number[]
    ) => {
      void supabaseMultiplayer.completeGroupEffortPlayerPlacement(
        playerId,
        blockId,
        finalTransform,
        targetLayer,
        targetSlot,
        supportBlockIds
      );
    },
    []
  );

  // Re-render & toggle Disco Fever music cleanly for exactly 10 seconds
  useEffect(() => {
    const df = activeRoomState?.discoFever;
    if (
      !df ||
      !activeRoomState ||
      activeRoomState.status === 'WAITING' ||
      activeRoomState.status === 'GAME_OVER'
    ) {
      soundEngine.setDiscoMusicActive(false);
      return;
    }
    const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
    const remaining = df.startedAt + df.durationMs - clockNow;
    if (remaining <= 0) {
      soundEngine.setDiscoMusicActive(false);
      return;
    }
    soundEngine.setDiscoMusicActive(true);
    const tid = window.setTimeout(() => {
      soundEngine.setDiscoMusicActive(false);
      setDiscoTick((t) => t + 1);
    }, remaining + 30);
    return () => {
      window.clearTimeout(tid);
    };
  }, [
    activeRoomState?.status,
    activeRoomState?.discoFever?.startedAt,
    activeRoomState?.discoFever?.durationMs,
    mode,
  ]);

  useEffect(() => {
    return () => {
      soundEngine.setDiscoMusicActive(false);
      if (loosestPingTimeoutRef.current !== null) {
        window.clearTimeout(loosestPingTimeoutRef.current);
      }
      if (localBannerTimeoutRef.current !== null) {
        window.clearTimeout(localBannerTimeoutRef.current);
      }
    };
  }, []);

  // Auto-expire roomState.dramaticBanner cleanly
  useEffect(() => {
    const db = activeRoomState?.dramaticBanner;
    if (!db) return;
    const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
    const remaining = db.createdAt + db.durationMs - clockNow;
    if (remaining <= 0) return;
    const tid = window.setTimeout(() => setBannerTick((t) => t + 1), remaining + 40);
    return () => window.clearTimeout(tid);
  }, [activeRoomState?.dramaticBanner?.id, activeRoomState?.dramaticBanner?.createdAt, activeRoomState?.dramaticBanner?.durationMs, mode]);

  const activeDramaticBanner = useMemo<DramaticBannerState | null>(() => {
    void bannerTick;
    if (localBanner) return localBanner;
    const db = activeRoomState?.dramaticBanner;
    if (!db) return null;
    const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
    return clockNow < db.createdAt + db.durationMs ? db : null;
  }, [localBanner, activeRoomState?.dramaticBanner, mode, bannerTick]);

  const discoFeverActive = useMemo(() => {
    void discoTick;
    const df = activeRoomState?.discoFever;
    if (
      !df ||
      !activeRoomState ||
      activeRoomState.status === 'WAITING' ||
      activeRoomState.status === 'GAME_OVER'
    ) {
      return false;
    }
    const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
    return clockNow < df.startedAt + df.durationMs;
  }, [activeRoomState?.status, activeRoomState?.discoFever, mode, discoTick]);

  const handleApplyShim = useCallback(
    (blockId: number, wedge: Omit<ShimWedgeState, 'id'>) => {
      handleApplyPowerUp(blockId, { shimWedge: wedge });
    },
    [handleApplyPowerUp]
  );

  const handleSelectZoneCall = useCallback(
    (zone: ZoneCallTarget) => {
      handleApplyPowerUp(undefined, { zoneCall: zone });
    },
    [handleApplyPowerUp]
  );

  const handlePigeonPoopBlock = useCallback(
    (blockId: number) => {
      if (mode === 'LOCAL') {
        setLocalRoomState((prev) => {
          if (!prev || (prev.status !== 'PLAYING' && prev.status !== 'SETTLING')) return prev;
          const target = prev.blocks.find((b) => b.id === blockId);
          if (!target || target.isRemoved || target.isPooped) return prev;
          const mark = (b: BlockState) => (b.id === blockId ? { ...b, isPooped: true } : b);
          return {
            ...prev,
            blocks: prev.blocks.map(mark),
            lastStableBlocks: prev.lastStableBlocks.map(mark),
          };
        });
        soundEngine.playPigeonPoop(false);
        setChatMessages((prev) => [
          ...prev.slice(-60),
          {
            id: `pigeon-poop-${Date.now()}`,
            senderId: 'system',
            senderName: 'Jenga Referee',
            message: `🕊️💩 EW! The pigeon took a slippery dump on Block #${blockId + 1} — blocks placed on it will slide!`,
            emoji: '💩',
            system: true,
            timestamp: Date.now(),
          },
        ]);
        return;
      }
      if (!onlineRoomState) return;
      void supabaseMultiplayer.markBlockPooped(blockId);
    },
    [mode, onlineRoomState]
  );

  const activeBlockingAbility = useMemo(() => {
    void discoTick;
    if (!activeRoomState || activeRoomState.presetMode === 'GROUP_EFFORT') return null;
    const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
    return (
      getActiveBlockingAbilityLabel(activeRoomState, clockNow) ??
      (loosestPingBlockId !== null ? POWER_UP_META.LOOSEST_PING.name : null)
    );
  }, [activeRoomState, mode, discoTick, loosestPingBlockId]);

  useEffect(() => {
    if (
      (!isMyTurn && powerUpTargeting !== 'SMITE') ||
      activeRoomState?.status !== 'PLAYING' ||
      Boolean(activeBlockingAbility) ||
      ((powerUpTargeting === 'KARATE_FLICK' || powerUpTargeting === 'SHIM') &&
        effectiveActiveBlockId !== null)
    ) {
      setPowerUpTargeting(null);
      setSelectedIceBlockIds([]);
    }
  }, [
    isMyTurn,
    activeRoomState?.status,
    activeBlockingAbility,
    effectiveActiveBlockId,
    powerUpTargeting,
  ]);

  useEffect(() => {
    if (powerUpTargeting !== 'ICE_BLOCK' && selectedIceBlockIds.length > 0) {
      setSelectedIceBlockIds([]);
    }
  }, [powerUpTargeting, selectedIceBlockIds.length]);

  const handleTargetPowerUpBlock = useCallback(
    (
      blockId: number,
      options?: {
        karateSmash?: {
          origin: Vec3;
          quaternion: Quat;
          launchDir: Vec3;
          blastPos: Vec3;
        };
      }
    ) => {
      if (activeRoomState) {
        const clicked = activeRoomState.blocks.find((b) => b.id === blockId);
        if ((clicked?.heavenlyTurnsRemaining ?? 0) > 0) {
          handleHeavenlyDisallow(blockId);
          return;
        }
      }
      if (powerUpTargeting === 'ICE_BLOCK') {
        if (!activeRoomState || activeRoomState.status !== 'PLAYING') return;
        const target = activeRoomState.blocks.find((b) => b.id === blockId);
        if (!target || target.isRemoved || target.effect === 'ICE') {
          soundEngine.playHover(false, 'ICE');
          return;
        }
        const alreadySelected = selectedIceBlockIds.includes(blockId);
        if (alreadySelected) {
          setSelectedIceBlockIds((prev) => prev.filter((id) => id !== blockId));
          soundEngine.playHover(true, 'ICE');
          return;
        }
        const unfrozenCount = activeRoomState.blocks.filter(
          (b) => !b.isRemoved && b.effect !== 'ICE' && (b.heavenlyTurnsRemaining ?? 0) <= 0
        ).length;
        const targetGoal = Math.min(ICE_BLOCK_MAX_TARGETS, Math.max(1, unfrozenCount));
        const nextSelected = [...selectedIceBlockIds, blockId];
        if (nextSelected.length >= targetGoal) {
          setSelectedIceBlockIds([]);
          handleApplyPowerUp(undefined, { iceBlockIds: nextSelected });
        } else {
          setSelectedIceBlockIds(nextSelected);
          soundEngine.playSelect(false, 'ICE');
        }
        return;
      }
      handleApplyPowerUp(blockId, options);
    },
    [
      powerUpTargeting,
      activeRoomState,
      selectedIceBlockIds,
      handleApplyPowerUp,
      handleHeavenlyDisallow,
    ]
  );

  const showLobby = !activeRoomState || activeRoomState.status === 'WAITING';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-stone-950">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [11.5, 10.5, 11.5], fov: 44, near: 0.1, far: 320 }}
        onPointerDown={() => soundEngine.unlock()}
      >
        <Suspense fallback={null}>
          <JengaTower
            blocks={sceneBlocks}
            status={sceneStatus}
            isMyTurn={isMyTurn}
            isGroupEffort={isGroupEffort}
            isPhysicsHost={isPhysicsHost}
            myPlayerId={myPlayerId}
            groupEffort={activeRoomState?.groupEffort ?? null}
            wheelSpinActive={wheelSpinActive}
            activeBlockId={effectiveActiveBlockId}
            pieceOnHandBlockId={effectivePieceOnHandBlockId}
            powerUpTargeting={powerUpTargeting}
            selectedIceBlockIds={selectedIceBlockIds}
            burningBlockId={effectiveBurningBlockId}
            easyExtractActive={effectiveEasyExtractActive}
            blinkPlaceArmed={effectiveBlinkPlaceArmed}
            smokeScreenActive={Boolean(activeRoomState?.activeTurnSmokeScreen)}
            activeZoneCall={activeRoomState?.activeTurnZoneCall ?? null}
            loosestPingBlockId={effectiveLoosestPingBlockId}
            shimWedges={activeRoomState?.shimWedges ?? []}
            pigeonLanding={activeRoomState?.pigeonLanding ?? null}
            discoFeverActive={discoFeverActive}
            babyOilPuddle={activeRoomState?.babyOilPuddle ?? null}
            raptureState={activeRoomState?.raptureState ?? null}
            divineInterventionArmed={Boolean(activeRoomState?.divineIntervention)}
            divineAscension={activeRoomState?.divineAscension ?? null}
            smiteEffect={activeRoomState?.smiteEffect ?? null}
            karateSmash={activeRoomState?.karateSmash ?? null}
            lawAndOrder={activeRoomState?.lawAndOrder ?? null}
            thisAintMine={activeRoomState?.thisAintMine ?? null}
            mirageBlocks={getActiveMirageBlocks(activeRoomState)}
            remoteHoveredBlockId={remoteHoveredBlockId}
            remoteGrabbedBlockId={remoteGrabbedBlockId}
            remotePhysicsFrames={remotePhysicsFrames}
            remoteCoopDragsRef={remoteCoopDragsRef}
            pendingCoopReleasesRef={pendingCoopReleasesRef}
            matchResetVersion={matchResetVersion + (activeRoomState?.towerRestoreVersion ?? 0)}
            cameraResetTrigger={cameraResetTrigger}
            onHoverBlock={handleHoverBlock}
            onGrabBlock={handleGrabBlock}
            onGrabMirageBlock={handleGrabMirageBlock}
            onBlockClearedTower={handleBlockClearedTower}
            onApplyPowerUp={handleTargetPowerUpBlock}
            onApplyShim={handleApplyShim}
            onPigeonPoopBlock={handlePigeonPoopBlock}
            onHeavenlyDisallow={handleHeavenlyDisallow}
            onDivineInterventionTrigger={handleDivineInterventionTrigger}
            onFloatingBlockChange={setFloatingBlockId}
            onBlinkPlaceFallback={handleBlinkPlaceFallback}
            onKarateFlickComplete={handleKarateFlickComplete}
            onLawAndOrderComplete={handleLawAndOrderComplete}
            onCoopDragStream={handleCoopDragStream}
            onCoopPlaceRequest={handleCoopPlaceRequest}
            onCoopPlayerPlaced={handleCoopPlayerPlaced}
            onPlaceBlock={handlePlaceBlock}
            onPhysicsSync={handlePhysicsSync}
            onSettlingStabilityChange={handleSettlingStabilityChange}
            onCollapse={handleCollapse}
          />
        </Suspense>
      </Canvas>

      {showLobby && (
        <Lobby
          roomState={onlineRoomState}
          mySocketId={mySocketId}
          connected={connected}
          supabaseConfig={supabaseConfig}
          initialRoomCode={initialRoomCode}
          errorMessage={lobbyError}
          serverRequiredUpdate={serverRequiredUpdate}
          muted={muted}
          onToggleMute={handleToggleMute}
          onSaveSupabaseConfig={handleSaveSupabaseConfig}
          onSetOnlineGameMode={handleSetOnlineGameMode}
          onSetOnlineCustomConfig={handleSetOnlineCustomConfig}
          onCreateOnlineRoom={handleCreateOnlineRoom}
          onJoinOnlineRoom={handleJoinOnlineRoom}
          onStartOnlineGame={handleStartOnlineGame}
          onStartLocalGame={handleStartLocalGame}
          onLeaveOnlineRoom={handleLeaveOnlineRoom}
          onClearError={() => setLobbyError(null)}
        />
      )}

      {activeRoomState && activeRoomState.status !== 'WAITING' && (
        <GameHUD
          mode={mode}
          roomState={activeRoomState}
          mySocketId={mySocketId}
          chatMessages={chatMessages}
          floatingReactions={floatingReactions}
          muted={muted}
          emoteMuted={emoteMuted}
          powerUpTargeting={powerUpTargeting}
          selectedIceBlockIds={selectedIceBlockIds}
          loosestPingActive={effectiveLoosestPingBlockId !== null}
          floatingBlockId={floatingBlockId}
          dramaticBanner={activeDramaticBanner}
          onSelectZoneCall={handleSelectZoneCall}
          onTogglePowerUpTargeting={() => {
            const activePlayer = activeRoomState.players[activeRoomState.currentTurnIndex];
            const myPlayer =
              mode === 'LOCAL'
                ? activePlayer
                : activeRoomState.players.find((p) => p.id === mySocketId);
            if (
              activeRoomState.status !== 'PLAYING' ||
              activeRoomState.powerUpsEnabled === false ||
              !myPlayer?.powerUp ||
              Boolean(activeBlockingAbility)
            ) {
              setPowerUpTargeting(null);
              setSelectedIceBlockIds([]);
              return;
            }
            const pw = myPlayer.powerUp;
            const canUseOffTurn =
              pw === 'PIGEON_LANDING' ||
              pw === 'DISCO_FEVER' ||
              pw === 'DIVINE_INTERVENTION' ||
              pw === 'SMITE' ||
              (pw === 'BABY_OIL' && mode === 'ONLINE' && !isMyTurn);
            if (!isMyTurn && !canUseOffTurn) {
              setPowerUpTargeting(null);
              setSelectedIceBlockIds([]);
              return;
            }
            if (pw === 'BABY_OIL' && (isMyTurn || mode !== 'ONLINE')) {
              setPowerUpTargeting(null);
              setSelectedIceBlockIds([]);
              return;
            }
            if (
              (pw === 'KARATE_FLICK' ||
                pw === 'EASY_EXTRACT' ||
                pw === 'SPEEDRUN_WAGER' ||
                pw === 'LOOSEST_PING' ||
                pw === 'SHIM' ||
                pw === 'PIECE_ON_HAND' ||
                pw === 'THE_RAPTURE' ||
                pw === 'LAW_AND_ORDER' ||
                (pw === 'DIVINE_INTERVENTION' && isMyTurn)) &&
              effectiveActiveBlockId !== null
            ) {
              setPowerUpTargeting(null);
              setSelectedIceBlockIds([]);
              return;
            }
            if (
              (pw === 'BLINK_PLACE' || pw === 'RETURN_RECEIPT' || pw === 'BOUNCY_CASTLE') &&
              effectiveActiveBlockId === null
            ) {
              setPowerUpTargeting(null);
              setSelectedIceBlockIds([]);
              return;
            }
            if (pw === 'THIS_AINT_MINE') {
              const aliveOthers = activeRoomState.players.filter(
                (p) => p.id !== activePlayer?.id && !p.eliminated && (mode === 'LOCAL' || p.connected)
              );
              if (!isMyTurn || floatingBlockId === null || aliveOthers.length === 0) {
                setPowerUpTargeting(null);
                setSelectedIceBlockIds([]);
                return;
              }
              setPowerUpTargeting(null);
              setSelectedIceBlockIds([]);
              handleApplyPowerUp(floatingBlockId);
              return;
            }
            const meta = POWER_UP_META[pw];
            if (!meta.requiresTarget) {
              setPowerUpTargeting(null);
              setSelectedIceBlockIds([]);
              handleApplyPowerUp();
              return;
            }
            setSelectedIceBlockIds([]);
            setPowerUpTargeting((prev) => (prev ? null : pw));
          }}
          onToggleMute={handleToggleMute}
          onToggleEmoteMute={handleToggleEmoteMute}
          onResetCamera={() => setCameraResetTrigger((v) => v + 1)}
          onSendChat={handleSendChat}
          onRematch={handleRematch}
          onExitToLobby={handleExitToLobby}
        />
      )}
    </div>
  );
}
