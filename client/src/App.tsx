import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { soundEngine } from './audio/soundEngine';
import { GameHUD } from './components/GameHUD';
import { GunJengaPostStandoffModal } from './components/GunJengaPostStandoffModal';
import { Lobby } from './components/Lobby';
import { RaceoffHUD } from './components/RaceoffHUD';
import { ReplayViewer } from './components/ReplayViewer';
import { SettingsModal, SettingsTab } from './components/SettingsModal';
import { StandoffHUD } from './components/StandoffHUD';
import { LiveReplayBlockTransform, replayRecorder } from './replay/replayRecorder';
import { loadReplayFile } from './replay/replayStorage';
import { ReplayFile, ReplayStandoffSnap } from './replay/replayTypes';
import { getGraphicsFlags, getGraphicsQuality } from './utils/graphicsSettings';
import { APP_VERSION } from './utils/updater';
import {
  SupabaseConfig,
  supabaseMultiplayer,
} from './network/supabaseClient';
import { PostProcessingPipeline } from './scene/GraphicsEffects3D';
import { JengaTower } from './scene/JengaTower';
import { RaceoffArena3D } from './scene/RaceoffArena3D';
import {
  assessTowerRisk,
  BOT_NAMES,
  chooseSmartBotGunJengaReward,
  computeDynamicRiskAppetite,
  decideBotOffTurnAbility,
  decideBotPostCommitAbility,
  decideBotPrePullAbility,
  getBotProfile,
  pickRandomBotArchetype,
  shouldBotUseReturnReceipt,
} from './ai/botBrain';
import {
  AiLearningSummary,
  applyAndUploadEvolvedModel,
  BotArchetype,
  getActiveBotModel,
  getAiLearningSummary,
  initAiLearningSystem,
  patchAndUpgradeAiModel,
  recordBotAbilityActivation,
  recordBotMatchFinished,
  recordPendingPullMove,
  resolvePendingMoveOutcome,
  startNewBotMatchTelemetry,
  subscribeAiLearning,
} from './ai/botLearning';
import {
  advanceEvolutionWithWinner,
  buildEvolutionCloudModelPayload,
  EvolutionSessionState,
  setActiveEvolutionTurnIndex,
  startEvolutionSession,
  stopEvolutionSession,
} from './ai/evolutionTrainer';
import {
  observeAdaptiveMatchResult,
  observeHumanAbilityUse,
  observeHumanPlacement,
  observeHumanPull,
  observeHumanSurvivedMove,
  onAdaptiveAiRematch,
  resetAdaptiveAiSession,
} from './ai/adaptiveSession';
import {
  AbilityNoticeState,
  advanceBurningBlocksOnTurn,
  ALL_POWER_UPS,
  applyGunJengaPunishmentToTurn,
  applyLawAndOrderMovesToBlocks,
  BABY_OIL_ROUNDS,
  BlockState,
  BotDifficulty,
  BURN_DURATION_MS,
  BURN_MAX_TURNS,
  ChatMessage,
  clearAllPowerUpsOnBlocks,
  cloneBlocks,
  coatTopLayerWithBabyOil,
  coatWholeTowerWithBabyOil,
  CompactBlockTuple,
  computeLawAndOrderAlignment,
  computePerfectAlignment,
  computeStandoffArenaSpawns,
  computeStandoffFfaSpawns,
  CoopPlaceRequestPayload,
  createDefaultCustomConfig,
  createInitialBlocks,
  CustomGameConfig,
  DEFAULT_POWER_UP_SPAWN_RATE,
  DIDDY_PARTY_TURNS,
  DISCO_FEVER_DURATION_MS,
  DramaticBannerState,
  findEmptyGapSlot,
  findLoosestSafestBlock,
  findTouchingBlockIds,
  GameMode,
  GamePresetMode,
  GameRulesMode,
  getActiveBlockingAbilityLabel,
  getActiveMirageBlocks,
  getEffectiveRowCallConstraint,
  getEffectiveSuperUpgradeChance,
  getHighestOccupiedLayer,
  getInheritedBabyOilTurns,
  getSelectableRowCallLayers,
  getValidTopPlacements,
  GROUP_EFFORT_HELPFUL_POWER_UPS,
  GROUP_EFFORT_ROUND_DURATION_MS,
  GROUP_EFFORT_WHEEL_DURATION_MS,
  GUN_JENGA_STANDOFF_INTERVAL,
  GUN_JENGA_WHEEL_DURATION_MS,
  HEAVENLY_BLOCK_TURNS,
  ICE_BLOCK_MAX_TARGETS,
  INFERNO_BLOCK_TURNS,
  INITIAL_LAYERS,
  isBlockSelectable,
  isSuperPowerUp,
  KARATE_SMASH_FLIGHT_MS,
  KARATE_SMASH_IMPACT_MS,
  KARATE_SMASH_KO_MS,
  LAW_AND_ORDER_DURATION_MS,
  LOOSEST_PING_DURATION_MS,
  maybeSpawnMysteryBlock,
  MIRAGE_HELL_MIST_DURATION_MS,
  PERFECT_ALIGNMENT_DURATION_MS,
  pickRandomPowerUp,
  POWER_UP_META,
  PowerUpType,
  Quat,
  RACEOFF_COUNTDOWN_MS,
  RACEOFF_INTRO_MS,
  RACEOFF_OUTRO_MS,
  RaceoffFinishPayload,
  RaceoffHudSnapshot,
  RaceoffPosePayload,
  RaceoffRacer,
  RemoteCoopDragPayload,
  rollGroupEffortRound,
  rollGunJengaPunishments,
  RoomState,
  sanitizeStableBlocks,
  SelfPlayTrainingConfig,
  SETTLING_DURATION_MS,
  ShimWedgeState,
  SHOT_CLOCK_TURN_DURATION_MS,
  SMITE_PROTECTION_DURATION_MS,
  SPEEDRUN_WAGER_DURATION_MS,
  STANDOFF_FIGHTER_PALETTE,
  StandoffElimPayload,
  StandoffHitPayload,
  StandoffHudSnapshot,
  StandoffPosePayload,
  StandoffShotPayload,
  SUPER_STACK_POWER_UPS,
  SuperPullNoticeState,
  THIS_AINT_MINE_DURATION_MS,
  TURN_DURATION_MS,
  Vec3,
  ZoneCallTarget,
} from './types';

const CLEAR_LOCAL_ABILITIES = {
  turnDurationMs: TURN_DURATION_MS,
  pullsRemainingThisTurn: 1,
  activeTurnLeadBlock: false,
  activeTurnTungstenBlock: false,
  activeTurnBurningHand: false,
  activeTurnInferno: false,
  activeTurnShotClock: false,
  activeTurnSpeedrunWager: false,
  activeTurnSmokeScreen: false,
  activeTurnZoneCall: null,
  activeTurnRowCall: null,
  activeTurnRowCalls: null,
  activeTurnNoPowerUpPickup: false,
  pieceOnHandBlockId: null,
  superglueArmed: false,
  bouncyCastleArmed: false,
  easyExtractActive: false,
  blinkPlaceArmed: false,
  mirageBlock: null,
  mirageBlocks: [],
  mirageHellMist: null,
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
  standoff: null,
  standoffEndedAt: null,
  raceoff: null,
  gunJengaReward: null,
  dramaticBanner: null,
  abilityNotice: null,
  superPullNotice: null,
  nextTurnLeadBlock: false,
  nextTurnTungstenBlock: false,
  nextTurnBurningHand: false,
  nextTurnInferno: false,
  nextTurnDoublePull: false,
  nextTurnShotClock: false,
  nextTurnSpeedrunWager: false,
  nextTurnSmokeScreen: false,
  nextTurnZoneCall: null,
  nextTurnRowCall: null,
} as const;

function getLocalSpawnRate(state: RoomState): number {
  const preset = state.presetMode ?? (state.powerUpsEnabled === false ? 'CLASSIC' : 'STANDARD');
  if (
    preset === 'CLASSIC' ||
    preset === 'HOT_TOWER' ||
    preset === 'BOUNCE_HOUSE' ||
    preset === 'GUN_JENGA'
  ) {
    return 0;
  }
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
  customConfig: CustomGameConfig = createDefaultCustomConfig(),
  superPowerUpsEnabled: boolean = true,
  botOpponents: BotDifficulty[] | null = null,
  selfPlayBots: Array<{ name: string; difficulty: BotDifficulty }> | null = null
): RoomState {
  const isSelfPlay = Boolean(selfPlayBots && selfPlayBots.length >= 2);
  const isBotMatch = isSelfPlay || Boolean(botOpponents && botOpponents.length > 0);
  const localCustomConfig: CustomGameConfig = {
    ...customConfig,
    enabledPowerUps: isBotMatch
      ? [...customConfig.enabledPowerUps]
      : customConfig.enabledPowerUps.filter((p) => p !== 'BABY_OIL'),
  };
  const isGroupEffort = presetMode === 'GROUP_EFFORT';
  const isGunJenga = presetMode === 'GUN_JENGA';
  const powerUpsEnabled =
    presetMode === 'STANDARD' ||
    presetMode === 'SUPER_STACK' ||
    isGroupEffort ||
    isGunJenga ||
    (presetMode === 'CUSTOM' && localCustomConfig.enabledPowerUps.length > 0);
  const initialBlocks = createInitialBlocks(powerUpsEnabled && !isGunJenga);
  const players = isSelfPlay && selfPlayBots
    ? selfPlayBots.map((b, idx) => ({
        id: `bot-${idx}`,
        name: b.name,
        score: 0,
        isHost: idx === 0,
        connected: true,
        eliminated: false,
        isBot: true,
        botDifficulty: b.difficulty,
      }))
    : isBotMatch && botOpponents && botOpponents.length > 0
      ? [
          {
            id: 'local-0',
            name: playerNames[0]?.trim() || 'Player 1',
            score: 0,
            isHost: true,
            connected: true,
            eliminated: false,
            isBot: false,
          },
          ...botOpponents.slice(0, 5).map((diff, idx) => ({
            id: `bot-${idx + 1}`,
            name:
              botOpponents.length === 1
                ? BOT_NAMES[diff]
                : `${BOT_NAMES[diff]} #${idx + 1}`,
            score: 0,
            isHost: false,
            connected: true,
            eliminated: false,
            isBot: true,
            botDifficulty: diff,
          })),
        ]
      : playerNames.map((name, idx) => ({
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
      superPowerUpsEnabled,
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
    superPowerUpsEnabled,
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
    gunJengaTurnsSinceStandoff: 0,
    gunJengaReward: null,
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
  const [botReadyToMove, setBotReadyToMove] = useState<boolean>(false);
  const [botHoveredBlockId, setBotHoveredBlockId] = useState<number | null>(null);
  const botOffTurnCheckedKeyRef = useRef<string>('');
  const botArchetypesRef = useRef<{
    ver: number;
    prevMap: Record<string, BotArchetype>;
    map: Record<string, BotArchetype>;
  }>({ ver: 0, prevMap: {}, map: {} });
  const getBotArchetypeForPlayer = useCallback(
    (playerId: string | undefined): BotArchetype => {
      if (!playerId) return 'SNIPER';
      const store = botArchetypesRef.current;
      if (store.ver !== matchResetVersion) {
        store.prevMap = { ...store.map };
        store.map = {};
        store.ver = matchResetVersion;
      }
      if (!store.map[playerId]) {
        store.map[playerId] = pickRandomBotArchetype(store.prevMap[playerId] ?? null);
      }
      return store.map[playerId];
    },
    [matchResetVersion]
  );
  const [selfPlaySession, setSelfPlaySession] = useState<{
    speed: 1 | 2 | 3 | 5;
    targetMatches: number;
    completedMatches: number;
    paused: boolean;
    sessionStartMoves: number;
    rotateModes: boolean;
    autoPatchOnFinish: boolean;
    autoPatched?: boolean;
    evolutionMode?: boolean;
    evoState?: EvolutionSessionState | null;
    evoSaving?: boolean;
  } | null>(null);
  const [openLabOnLobbyReturn, setOpenLabOnLobbyReturn] = useState<boolean>(false);
  const [liveAiSummary, setLiveAiSummary] = useState<AiLearningSummary>(() =>
    getAiLearningSummary()
  );
  const selfPlaySpeedRef = useRef<1 | 2 | 3 | 5>(1);
  selfPlaySpeedRef.current = selfPlaySession?.speed ?? 1;

  const remotePhysicsFrames = useRef<
    Map<number, { pos: THREE.Vector3; quat: THREE.Quaternion }>
  >(new Map());
  const localTurnTimeoutRef = useRef<number | null>(null);
  const localSettlingTimeoutRef = useRef<number | null>(null);
  const localBurnTimeoutRef = useRef<number | null>(null);
  const reactionTimeoutsRef = useRef<number[]>([]);
  const prevOnlineRoomRef = useRef<RoomState | null>(null);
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
  const standoffPosesRef = useRef<Map<string, StandoffPosePayload>>(new Map());
  const standoffShotsRef = useRef<StandoffShotPayload[]>([]);
  const standoffHitsRef = useRef<StandoffHitPayload[]>([]);
  const standoffElimsRef = useRef<StandoffElimPayload[]>([]);
  const [standoffHud, setStandoffHud] = useState<StandoffHudSnapshot | null>(null);
  const raceoffPosesRef = useRef<Map<string, RaceoffPosePayload>>(new Map());
  const [raceoffHud, setRaceoffHud] = useState<RaceoffHudSnapshot | null>(null);
  const [raceoffSpecMode, setRaceoffSpecMode] = useState<'BIRDS_EYE' | 'FOLLOW'>('BIRDS_EYE');
  const [raceoffSpecTargetId, setRaceoffSpecTargetId] = useState<string | null>(null);
  const localRaceoffCountdownRef = useRef<number | null>(null);
  const localRaceoffOutroRef = useRef<number | null>(null);
  const [standoffSensitivity, setStandoffSensitivity] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('jenga_standoff_sensitivity'));
      if (Number.isFinite(saved) && saved >= 0.2 && saved <= 3.0) return saved;
    } catch {
      // ignore
    }
    return 1.0;
  });
  const handleChangeStandoffSensitivity = useCallback((val: number) => {
    const clamped = Math.round(Math.max(0.2, Math.min(3.0, val)) * 20) / 20;
    setStandoffSensitivity(clamped);
    try {
      window.localStorage.setItem('jenga_standoff_sensitivity', String(clamped));
    } catch {
      // ignore
    }
  }, []);

  const activeRoomState = mode === 'LOCAL' ? localRoomState : onlineRoomState;

  // Settings Modal & Local Replay System state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('GENERAL');
  const [activeReplay, setActiveReplay] = useState<ReplayFile | null>(null);
  const replayTransformsRef = useRef<Map<number, LiveReplayBlockTransform>>(new Map());
  const replayStandoffRef = useRef<ReplayStandoffSnap | null>(null);
  const localHoveredBlockIdRef = useRef<number | null>(null);
  const replaySessionKeyRef = useRef<string | null>(null);

  const handleOpenSettings = useCallback((tab: SettingsTab = 'GENERAL') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const handleWatchReplay = useCallback(async (replayId: string) => {
    const file = await loadReplayFile(replayId);
    if (!file || file.meta.appVersion !== APP_VERSION || file.frames.length === 0) {
      return;
    }
    setActiveReplay(file);
  }, []);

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
        const prev = prevOnlineRoomRef.current;
        prevOnlineRoomRef.current = nextState;
        const isFreshMatch =
          nextState.blocksMovedCount === 0 &&
          nextState.status === 'PLAYING' &&
          (!prev || prev.status !== 'PLAYING' || prev.blocksMovedCount > 0);
        const isTowerRestored = Boolean(
          prev &&
            (nextState.towerRestoreVersion ?? 1) > (prev.towerRestoreVersion ?? 1)
        );
        if (isFreshMatch || isTowerRestored) {
          remotePhysicsFrames.current.clear();
          setMatchResetVersion((v) => v + 1);
        }
        setOnlineRoomState(nextState);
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
      onStandoffPose: (payload) => {
        standoffPosesRef.current.set(payload.playerId, payload);
      },
      onStandoffShot: (payload) => {
        standoffShotsRef.current.push(payload);
      },
      onStandoffHit: (payload) => {
        standoffHitsRef.current.push(payload);
      },
      onStandoffElim: (payload) => {
        standoffElimsRef.current.push(payload);
      },
      onRaceoffPose: (payload) => {
        raceoffPosesRef.current.set(payload.playerId, payload);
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
    prevOnlineRoomRef.current = null;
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
    } else if (activeRoomState.raceoff && activeRoomState.status === 'PLAYING') {
      soundEngine.setMusicTrack('NONE');
    } else if (activeRoomState.status === 'WAITING') {
      soundEngine.setMusicTrack('WAITING');
    } else {
      soundEngine.setMusicTrack('GAME');
    }
  }, [activeRoomState]);

  // Clear Raceoff transient HUD/pose state whenever no race is active
  useEffect(() => {
    if (!activeRoomState?.raceoff) {
      setRaceoffHud(null);
      raceoffPosesRef.current.clear();
      setRaceoffSpecMode('BIRDS_EYE');
      setRaceoffSpecTargetId(null);
    }
  }, [activeRoomState?.raceoff?.id]);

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
      resolvePendingMoveOutcome(false);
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
        const allowSpawn = powerUpsOn && getLocalSpawnRate(prev) > 0;
        const sanitizedRestore = sanitizeStableBlocks(
          prev.lastStableBlocks.length > 0
            ? prev.lastStableBlocks
            : createInitialBlocks(allowSpawn),
          createInitialBlocks(allowSpawn)
        );
        const burnStep = powerUpsOn
          ? advanceBurningBlocksOnTurn(sanitizedRestore)
          : { blocks: sanitizedRestore, extinguishedCount: 0 };
        const restored = allowSpawn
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

    if (
      localRoomState.status === 'PLAYING' &&
      !localRoomState.standoff &&
      !localRoomState.raceoff &&
      !localRoomState.gunJengaReward
    ) {
      if (localTurnTimeoutRef.current !== null) {
        window.clearTimeout(localTurnTimeoutRef.current);
      }
      const effectiveTurnStart = Math.max(
        localRoomState.turnStartedAt,
        localRoomState.standoffEndedAt ?? 0
      );
      const remaining = Math.max(
        0,
        effectiveTurnStart + localRoomState.turnDurationMs - Date.now()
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
    localRoomState?.standoffEndedAt,
    localRoomState?.turnDurationMs,
    localRoomState?.standoff?.id,
    localRoomState?.raceoff?.id,
    localRoomState?.gunJengaReward?.id,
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
    resetAdaptiveAiSession();
    setMode('ONLINE');
    setChatMessages([]);
    setLobbyError(null);
    void supabaseMultiplayer.createRoom(playerName);
  };

  const handleJoinOnlineRoom = (roomId: string, playerName: string) => {
    soundEngine.unlock();
    resetAdaptiveAiSession();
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
    resetAdaptiveAiSession();
    prevOnlineRoomRef.current = null;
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

  const handleSetOnlineSuperPowerUpsEnabled = (enabled: boolean) => {
    void supabaseMultiplayer.setSuperPowerUpsEnabled(enabled);
  };

  const handleStartLocalGame = (
    playerNames: string[],
    rulesMode: GameRulesMode,
    presetMode: GamePresetMode,
    customConfig: CustomGameConfig,
    superPowerUpsEnabled: boolean,
    botOpponents: BotDifficulty[] | null = null
  ) => {
    soundEngine.unlock();
    clearLocalTimers();
    latestLocalSimTransformsRef.current.clear();
    setBotReadyToMove(false);
    setBotHoveredBlockId(null);
    setSelfPlaySession(null);
    setOpenLabOnLobbyReturn(false);
    resetAdaptiveAiSession();
    startNewBotMatchTelemetry();
    setMode('LOCAL');
    const rosterNames =
      botOpponents && botOpponents.length > 0
        ? [
            playerNames[0]?.trim() || 'Player 1',
            ...botOpponents.slice(0, 5).map((d, idx) =>
              botOpponents.length === 1 ? BOT_NAMES[d] : `${BOT_NAMES[d]} #${idx + 1}`
            ),
          ]
        : playerNames;
    const modeLabel =
      presetMode === 'GROUP_EFFORT'
        ? '🤝 Group Effort'
        : presetMode === 'GUN_JENGA'
          ? '🔫 GunJenga'
          : presetMode === 'SUPER_STACK'
            ? '⚡ Super Stack'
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
            ? `🤝 Group Effort started with ${rosterNames.join(', ')}! Work together & survive the debuff wheel!`
            : presetMode === 'BOUNCE_HOUSE'
              ? `🏰 Bounce House started with ${rosterNames.join(', ')}! Every dropped block turns into a bouncy block!`
              : presetMode === 'SUPER_STACK'
                ? `⚡ Super Stack started with ${rosterNames.join(', ')}! Only abilities with Super forms are enabled (1:3 Super chance)!`
                : rulesMode === 'ELIMINATION'
                  ? `${modeLabel} (Elimination Tower) started with ${rosterNames.join(', ')}!`
                  : `${modeLabel} started with ${rosterNames.join(', ')}!`,
        emoji:
          presetMode === 'GROUP_EFFORT'
            ? '🤝'
            : presetMode === 'SUPER_STACK'
              ? '⚡'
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
    setLocalRoomState(
      createLocalRoomState(
        playerNames,
        rulesMode,
        presetMode,
        customConfig,
        superPowerUpsEnabled,
        botOpponents
      )
    );
    setMatchResetVersion((v) => v + 1);
  };

  const handleStartSelfPlayTraining = (cfg: SelfPlayTrainingConfig) => {
    soundEngine.unlock();
    clearLocalTimers();
    latestLocalSimTransformsRef.current.clear();
    setBotReadyToMove(false);
    setBotHoveredBlockId(null);
    setOpenLabOnLobbyReturn(false);
    resetAdaptiveAiSession();
    startNewBotMatchTelemetry();
    setMode('LOCAL');

    let botsRoster: Array<{ name: string; difficulty: BotDifficulty }> = [];
    let evoInitState: EvolutionSessionState | null = null;

    if (cfg.evolutionMode) {
      evoInitState = startEvolutionSession(getActiveBotModel());
      botsRoster = evoInitState.competitors.map((c) => ({
        name: `${c.name} (${c.traitTag})`,
        difficulty: 'ADAPTIVE' as BotDifficulty,
      }));
    } else {
      stopEvolutionSession();
      const alphaLabels = ['Alpha', 'Beta', 'Gamma', 'Omega'];
      for (let i = 0; i < cfg.botCount; i++) {
        let diff: BotDifficulty = 'HARD';
        if (cfg.difficultyMode === 'NORMAL_VS_HARD') {
          diff = i % 2 === 0 ? 'HARD' : 'NORMAL';
        } else if (cfg.difficultyMode === 'MIXED') {
          diff = (['HARD', 'NORMAL', 'EASY', 'HARD'] as const)[i] ?? 'HARD';
        }
        const tierTag = diff === 'HARD' ? 'GM' : diff === 'NORMAL' ? 'Smart' : 'Rookie';
        botsRoster.push({
          name: `🤖 ${alphaLabels[i] ?? `Bot ${i + 1}`} (${tierTag})`,
          difficulty: diff,
        });
      }
    }

    setSelfPlaySession({
      speed: cfg.speedMultiplier,
      targetMatches: cfg.evolutionMode ? 0 : cfg.targetMatches,
      completedMatches: 0,
      paused: false,
      sessionStartMoves: getAiLearningSummary().totalMovesLearned,
      rotateModes: Boolean(cfg.rotateModes),
      autoPatchOnFinish: Boolean(cfg.autoPatchOnFinish),
      autoPatched: false,
      evolutionMode: Boolean(cfg.evolutionMode),
      evoState: evoInitState,
      evoSaving: false,
    });

    setChatMessages([
      {
        id: `selfplay-start-${Date.now()}`,
        senderId: 'system',
        senderName: cfg.evolutionMode ? '6-AI Evolution Arena' : 'AI Training Lab',
        message: cfg.evolutionMode
          ? `🧬 6-AI Adaptive Evolution Round #1 started! 1 Elite Champion vs 5 mutated variants at ${cfg.speedMultiplier}× speed.`
          : `🧬 AI Self-Play Training started (${botsRoster.map((b) => b.name).join(' vs ')}) at ${cfg.speedMultiplier}× speed!`,
        emoji: '🧬',
        system: true,
        timestamp: Date.now(),
      },
    ]);

    setLocalRoomState(
      createLocalRoomState(
        [],
        cfg.evolutionMode ? 'ELIMINATION' : cfg.rulesMode,
        cfg.presetMode,
        createDefaultCustomConfig(),
        cfg.superPowerUpsEnabled,
        null,
        botsRoster
      )
    );
    setMatchResetVersion((v) => v + 1);
  };

  const handleHoverBlock = useCallback(
    (blockId: number | null) => {
      localHoveredBlockIdRef.current = blockId;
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
        const collected =
          powerUpsOn &&
          !localRoomState.activeTurnNoPowerUpPickup &&
          Boolean(target?.hasMysteryPowerUp);
        const hasBotInMatch = localRoomState.players.some((p) => p.isBot);
        if (localRoomState.activeBlockId === null) {
          const botObj = localRoomState.players.find((p) => p.isBot);
          const actorArch = activePlayer?.isBot
            ? getBotArchetypeForPlayer(activePlayer.id)
            : undefined;
          const actorRisk =
            activePlayer?.isBot && actorArch
              ? computeDynamicRiskAppetite(localRoomState, activePlayer, actorArch)
              : undefined;
          recordPendingPullMove({
            blocks: localRoomState.blocks,
            blockId,
            actorId: activePlayer?.id,
            actorIsBot: Boolean(activePlayer?.isBot),
            difficulty: botObj?.botDifficulty ?? 'HARD',
            archetype: actorArch,
            riskAppetite: actorRisk,
            wantsMysteryPowerUp: Boolean(!activePlayer?.powerUp && powerUpsOn),
          });
          if (!activePlayer?.isBot) {
            const { highestLayer } = getHighestOccupiedLayer(localRoomState.blocks);
            observeHumanPull(localRoomState.blocks, blockId, highestLayer);
          }
        }
        const localPool = (
          localRoomState.presetMode === 'GROUP_EFFORT'
            ? GROUP_EFFORT_HELPFUL_POWER_UPS
            : localRoomState.presetMode === 'SUPER_STACK'
              ? SUPER_STACK_POWER_UPS
              : localRoomState.presetMode === 'CUSTOM'
                ? (localRoomState.customConfig?.enabledPowerUps ?? [])
                : ALL_POWER_UPS
        ).filter((p) => hasBotInMatch || p !== 'BABY_OIL');
        const grantedPowerUp: PowerUpType | null = collected
          ? pickRandomPowerUp(localPool, getEffectiveSuperUpgradeChance(localRoomState))
          : null;
        const applyInfernoNow = Boolean(
          powerUpsOn &&
            localRoomState.activeTurnInferno &&
            localRoomState.activeBlockId === null
        );
        const applyBurnCurseNow = Boolean(
          ((powerUpsOn && (localRoomState.activeTurnBurningHand || applyInfernoNow)) ||
            isHotTower) &&
            localRoomState.burningBlock?.blockId !== blockId
        );
        const startedBurn = Boolean(
          (powerUpsOn || isHotTower) &&
            (target?.effect === 'BURN' || applyBurnCurseNow) &&
            localRoomState.burningBlock?.blockId !== blockId
        );
        const applyTungstenNow = Boolean(
          powerUpsOn && localRoomState.activeTurnTungstenBlock && !target?.isTungsten
        );
        const applyLeadNow = Boolean(
          powerUpsOn &&
            !applyTungstenNow &&
            localRoomState.activeTurnLeadBlock &&
            !target?.isHeavy &&
            !target?.isTungsten
        );

        if (
          localRoomState.activeBlockId === blockId &&
          !collected &&
          !startedBurn &&
          !applyInfernoNow &&
          !applyLeadNow &&
          !applyTungstenNow
        ) {
          return;
        }

        const touchingForInferno = applyInfernoNow
          ? findTouchingBlockIds(localRoomState.blocks, blockId)
          : [];
        const now = Date.now();
        const actorName = activePlayer?.name ?? 'Player';
        const superPullNoticeToStamp: SuperPullNoticeState | null =
          grantedPowerUp && isSuperPowerUp(grantedPowerUp)
            ? {
                id: now + Math.floor(Math.random() * 1000),
                powerUp: grantedPowerUp,
                playerId: activePlayer?.id ?? 'local',
                playerName: actorName,
                createdAt: now,
              }
            : null;
        const grabAbilityNotice: AbilityNoticeState | null = applyInfernoNow
          ? {
              id: now + Math.floor(Math.random() * 1000) + 1,
              powerUp: 'INFERNO',
              actorName,
              summary: `Inferno engulfed ${touchingForInferno.length} touching block${touchingForInferno.length === 1 ? '' : 's'} in cursed purple flames for 3 turns!`,
              isSuper: true,
              createdAt: now,
            }
          : applyTungstenNow
            ? {
                id: now + Math.floor(Math.random() * 1000) + 1,
                powerUp: 'TUNGSTEN_BLOCK',
                actorName,
                summary: `Block #${blockId + 1} turned into an ultra-heavy 10× Tungsten Block!`,
                isSuper: true,
                createdAt: now,
              }
            : applyLeadNow
              ? {
                  id: now + Math.floor(Math.random() * 1000) + 1,
                  powerUp: 'LEAD_BLOCK',
                  actorName,
                  summary: `Block #${blockId + 1} turned into a 3× heavy Lead Block!`,
                  isSuper: false,
                  createdAt: now,
                }
              : startedBurn
                ? {
                    id: now + Math.floor(Math.random() * 1000) + 1,
                    powerUp: 'BURNING_HAND',
                    actorName,
                    summary: `Block #${blockId + 1} IGNITED — place it within 10s!`,
                    isSuper: false,
                    createdAt: now,
                  }
                : null;

        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING') return prev;
          const prevTarget = prev.blocks.find((b) => b.id === blockId);
          const prevPowerUpsOn = prev.powerUpsEnabled !== false;
          const prevHotTower = prev.presetMode === 'HOT_TOWER';
          const canCollect =
            prevPowerUpsOn && Boolean(prevTarget?.hasMysteryPowerUp) && grantedPowerUp;
          const canInferno =
            prevPowerUpsOn && Boolean(prev.activeTurnInferno) && prev.activeBlockId === null;
          const canBurnCurse =
            ((prevPowerUpsOn && (Boolean(prev.activeTurnBurningHand) || canInferno)) ||
              prevHotTower) &&
            prev.burningBlock?.blockId !== blockId;
          const canBurn =
            (prevPowerUpsOn || prevHotTower) &&
            (prevTarget?.effect === 'BURN' || canBurnCurse) &&
            prev.burningBlock?.blockId !== blockId;
          const canTungsten =
            prevPowerUpsOn &&
            Boolean(prev.activeTurnTungstenBlock) &&
            !prevTarget?.isTungsten;
          const canLead =
            prevPowerUpsOn &&
            !canTungsten &&
            Boolean(prev.activeTurnLeadBlock) &&
            !prevTarget?.isHeavy &&
            !prevTarget?.isTungsten;
          const infernoTouchSet = canInferno
            ? new Set(findTouchingBlockIds(prev.blocks, blockId))
            : null;
          const infernoTurns = INFERNO_BLOCK_TURNS + 1;

          const updateBlock = (b: BlockState) => {
            let nextB = b;
            if (infernoTouchSet?.has(b.id)) {
              nextB = {
                ...nextB,
                infernoTurnsRemaining: Math.max(nextB.infernoTurnsRemaining ?? 0, infernoTurns),
              };
            }
            if (b.id !== blockId) return nextB;
            return {
              ...nextB,
              ...(canCollect ? { hasMysteryPowerUp: false } : {}),
              ...(canTungsten ? { isTungsten: true, isHeavy: false } : {}),
              ...(canLead ? { isHeavy: true } : {}),
              ...(canBurnCurse
                ? { effect: 'BURN' as const, burnTurnsRemaining: BURN_MAX_TURNS }
                : {}),
            };
          };

          const mutateBlocks = Boolean(
            canCollect || canTungsten || canLead || canBurnCurse || canInferno
          );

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
            activeTurnTungstenBlock: canTungsten
              ? false
              : Boolean(prev.activeTurnTungstenBlock),
            activeTurnLeadBlock: canLead ? false : Boolean(prev.activeTurnLeadBlock),
            activeTurnBurningHand: canBurnCurse
              ? false
              : Boolean(prev.activeTurnBurningHand),
            activeTurnInferno: canInferno ? false : Boolean(prev.activeTurnInferno),
            ...(superPullNoticeToStamp ? { superPullNotice: superPullNoticeToStamp } : {}),
            ...(grabAbilityNotice ? { abilityNotice: grabAbilityNotice } : {}),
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
          if (isSuperPowerUp(grantedPowerUp)) {
            soundEngine.playSuperPull(false);
          } else {
            soundEngine.playPowerUpCollect(false);
          }
        }
        if (applyInfernoNow) {
          soundEngine.playInfernoBurn(false);
        }
        if (applyTungstenNow) {
          soundEngine.playTungstenTransform(false);
        } else if (applyLeadNow) {
          soundEngine.playLeadTransform(false);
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
      const now = Date.now();
      setLocalRoomState((prev) =>
        prev
          ? {
              ...prev,
              abilityNotice: {
                id: now + Math.floor(Math.random() * 1000),
                powerUp: 'MIRAGE_BLOCK',
                actorName: activeName,
                summary: "IT'S A TRAP! Grabbed a Mirage Block and yanked the tower skyward!",
                isSuper: false,
                createdAt: now,
              },
            }
          : prev
      );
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
    (
      blocks: BlockState[],
      zoneCall: ZoneCallTarget | null,
      rowCall: number | null = null
    ) => {
      const best = findLoosestSafestBlock(blocks, zoneCall, undefined, rowCall);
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

  const handleInfernoDisallow = useCallback(
    (blockId: number) => {
      const target = activeRoomState?.blocks.find((b) => b.id === blockId);
      const turnsLeft = target?.infernoTurnsRemaining ?? 1;
      const now = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
      const banner: DramaticBannerState = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        title: 'OUCH! Too Hot to Pull!',
        subtitle: `Block #${blockId + 1} is engulfed in Inferno flames (${turnsLeft} turn${turnsLeft === 1 ? '' : 's'} remaining)!`,
        tone: 'INFERNO',
        createdAt: now,
        durationMs: 2200,
      };
      soundEngine.playInfernoBurn(mode === 'ONLINE');
      if (mode === 'ONLINE') {
        supabaseMultiplayer.broadcastDramaticBanner(banner);
      } else {
        showDramaticBanner(banner);
      }
    },
    [activeRoomState, mode, showDramaticBanner]
  );

  const handleDivineInterventionTrigger = useCallback(
    (_fallenBlockId: number, transform: { position: Vec3; quaternion: Quat }) => {
      if (mode === 'LOCAL') {
        if (!localRoomState || !localRoomState.divineIntervention) return;
        clearLocalTimers();
        latestLocalSimTransformsRef.current.clear();
        const di = localRoomState.divineIntervention;
        const isPersistent = Boolean(di.persistentForTurn);
        const now = Date.now();

        setLocalRoomState((prev) => {
          if (!prev || !prev.divineIntervention) return prev;
          const restoredStable = sanitizeStableBlocks(
            prev.lastStableBlocks.length > 0 ? prev.lastStableBlocks : prev.blocks,
            prev.lastStableBlocks
          );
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
            divineIntervention: prev.divineIntervention.persistentForTurn
              ? prev.divineIntervention
              : null,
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
              isSuper: isPersistent,
            },
            dramaticBanner: {
              id: Date.now() + Math.floor(Math.random() * 1000) + 1,
              title: isPersistent
                ? 'Divine Protection!'
                : di.activatedOnOpponentTurn
                  ? "Another player didn't let this happen on their watch"
                  : 'Divine Intervention!',
              subtitle: isPersistent
                ? 'Tower restored to its last stable state — Divine Protection remains active for the rest of this turn!'
                : 'The tower was restored to its last stable state!',
              tone: isPersistent ? 'DIVINE_SUPER' : 'DIVINE',
              createdAt: now,
              durationMs: 3800,
            },
            abilityNotice: {
              id: now + Math.floor(Math.random() * 1000) + 2,
              powerUp: isPersistent ? 'DIVINE_PROTECTION' : 'DIVINE_INTERVENTION',
              actorName: di.armedByName,
              summary: isPersistent
                ? 'Saved the tower to its last stable state — protection remains active this turn!'
                : 'Saved the tower and restored it to its last stable state!',
              isSuper: isPersistent,
              createdAt: now,
            },
            blocks: cloneBlocks(restoredStable),
            lastStableBlocks: cloneBlocks(restoredStable),
            towerRestoreVersion: prev.towerRestoreVersion + 1,
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
          };
        });

        soundEngine.playAbility(
          isPersistent ? 'DIVINE_PROTECTION' : 'DIVINE_INTERVENTION',
          false
        );
        return;
      }

      if (!onlineRoomState) return;
      void supabaseMultiplayer.triggerDivineIntervention(_fallenBlockId, transform);
    },
    [mode, localRoomState, onlineRoomState, clearLocalTimers]
  );

  const handleApplyPowerUp = useCallback(
    (
      blockId?: number,
      options?: {
        actorPlayerId?: string;
        zoneCall?: ZoneCallTarget;
        rowCall?: number;
        standoffTargetId?: string;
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
        const hasBotInMatch = localRoomState.players.some((p) => p.isBot);
        const resolvedActorIdx = options?.actorPlayerId
          ? localRoomState.players.findIndex((p) => p.id === options.actorPlayerId)
          : hasBotInMatch
            ? localRoomState.players.findIndex((p) => !p.isBot)
            : localRoomState.currentTurnIndex;
        const actorIdx =
          resolvedActorIdx >= 0 ? resolvedActorIdx : localRoomState.currentTurnIndex;
        const actorPlayer = localRoomState.players[actorIdx];
        const actorId = actorPlayer?.id ?? activePlayer?.id ?? 'local';
        const isActorOnTurn = actorIdx === localRoomState.currentTurnIndex;
        const powerUp = actorPlayer?.powerUp ?? null;
        if (!powerUp) return;

        const clearActorPowerUp = (players: RoomState['players']) =>
          players.map((p) => (p.id === actorId ? { ...p, powerUp: null } : p));

        const blockingAbility =
          getActiveBlockingAbilityLabel(localRoomState, Date.now()) ??
          (loosestPingBlockId !== null ? POWER_UP_META.LOOSEST_PING.name : null);
        if (blockingAbility) return;

        {
          const timing: 'PRE_PULL' | 'POST_COMMIT' | 'OFF_TURN' = !isActorOnTurn
            ? 'OFF_TURN'
            : localRoomState.activeBlockId !== null
              ? 'POST_COMMIT'
              : 'PRE_PULL';
          const riskSummary = assessTowerRisk(localRoomState.blocks);
          const targetBlk =
            typeof blockId === 'number'
              ? localRoomState.blocks.find((b) => b.id === blockId)
              : undefined;
          const oppHasPowerUp = localRoomState.players.some(
            (p) => p.id !== actorId && !p.eliminated && Boolean(p.powerUp)
          );
          recordBotAbilityActivation({
            actorId,
            actorIsBot: Boolean(actorPlayer?.isBot),
            powerUp,
            timing,
            towerRisk: riskSummary.risk,
            highestLayer: riskSummary.highestLayer,
            singleBlockLayers: riskSummary.singleBlockLayers,
            opponentHasPowerUp: oppHasPowerUp,
            targetZone: options?.zoneCall,
            targetRow: options?.rowCall,
            targetLayerRatio:
              targetBlk && riskSummary.highestLayer > 0
                ? targetBlk.layer / riskSummary.highestLayer
                : undefined,
            archetype: actorPlayer?.isBot ? getBotArchetypeForPlayer(actorId) : undefined,
          });
          if (!actorPlayer?.isBot) {
            observeHumanAbilityUse(powerUp);
          }
        }

        const actorName = actorPlayer?.name ?? 'Player';
        const makeNotice = (pw: PowerUpType, summary: string): AbilityNoticeState => ({
          id: Date.now() + Math.floor(Math.random() * 10000),
          powerUp: pw,
          actorName,
          summary,
          isSuper: isSuperPowerUp(pw),
          createdAt: Date.now(),
        });

        if (powerUp === 'LOOSEST_PING') {
          if (localRoomState.activeBlockId !== null) return;
          const best = findLoosestSafestBlock(
            localRoomState.blocks,
            localRoomState.activeTurnZoneCall ?? null,
            undefined,
            localRoomState.activeTurnRowCall ?? null
          );
          if (best) {
            triggerLoosestPingVisual(
              localRoomState.blocks,
              localRoomState.activeTurnZoneCall ?? null,
              localRoomState.activeTurnRowCall ?? null
            );
          }
          const notice = makeNotice(
            'LOOSEST_PING',
            best && localRoomState.presetMode === 'GROUP_EFFORT'
              ? `Scanned the tower — Block #${best.id + 1} is highlighted for everyone!`
              : 'Scanned the tower for the loosest, safest block!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              loosestPing:
                prev.presetMode === 'GROUP_EFFORT' && best
                  ? {
                      blockId: best.id,
                      startedAt: Date.now(),
                      durationMs: LOOSEST_PING_DURATION_MS,
                      triggeredBy: actorName,
                      visibleToAll: true,
                    }
                  : prev.loosestPing ?? null,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('LOOSEST_PING', false);
          return;
        }

        if (powerUp === 'SHIM') {
          if (localRoomState.activeBlockId !== null || !options?.shimWedge) return;
          const newWedge: ShimWedgeState = {
            ...options.shimWedge,
            id: Date.now() + Math.floor(Math.random() * 1000),
          };
          const notice = makeNotice(
            'SHIM',
            `Tucked a wooden Shim wedge into Row #${newWedge.layer + 1}!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              shimWedges: [...(prev.shimWedges ?? []), newWedge],
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SHIM', false);
          return;
        }

        if (powerUp === 'ZONE_CALL') {
          const zone: ZoneCallTarget = options?.zoneCall ?? 'MIDDLE';
          const zoneLabel = zone === 'BOTTOM' ? 'Bottom' : zone === 'TOP' ? 'Top' : 'Middle';
          const notice = makeNotice(
            'ZONE_CALL',
            `Locked the next player into the ${zoneLabel} third!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              nextTurnZoneCall: zone,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('ZONE_CALL', false);
          return;
        }

        if (powerUp === 'ROW_CALL') {
          const selectableRows = getSelectableRowCallLayers(localRoomState.blocks);
          if (selectableRows.length === 0) return;
          const chosenRow =
            typeof options?.rowCall === 'number' && selectableRows.includes(options.rowCall)
              ? options.rowCall
              : selectableRows[0];
          const notice = makeNotice(
            'ROW_CALL',
            `Locked the next player into Row #${chosenRow + 1} ONLY!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              nextTurnRowCall: chosenRow,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('ROW_CALL', false);
          return;
        }

        if (powerUp === 'PIGEON_LANDING' || powerUp === 'EAGLE_LANDING') {
          const isEagle = powerUp === 'EAGLE_LANDING';
          const notice = makeNotice(
            powerUp,
            isEagle
              ? 'An Eagle swooped onto the top row — pooping twice and snatching a top block!'
              : 'A plump pigeon swooped onto the top corner of the tower!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              pigeonLanding: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                cornerIndex: Math.floor(Math.random() * 4),
                spawnedAt: Date.now(),
                ownerId: activePlayer?.id ?? 'local',
                turnsRemaining: 1,
                isEagle,
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility(powerUp, false);
          return;
        }

        if (powerUp === 'DISCO_FEVER') {
          const notice = makeNotice(
            'DISCO_FEVER',
            'Dropped the disco ball — groove for 10 seconds!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              discoFever: {
                startedAt: Date.now(),
                durationMs: DISCO_FEVER_DURATION_MS,
                triggeredBy: actorName,
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          return;
        }

        if (powerUp === 'BOUNCY_CASTLE') {
          if (localRoomState.activeBlockId === null) return;
          const notice = makeNotice(
            'BOUNCY_CASTLE',
            'Armed Bouncy Castle — placed block will become a bouncy trampoline!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId === null) return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              bouncyCastleArmed: true,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('BOUNCY_CASTLE', false);
          return;
        }

        if (powerUp === 'PIECE_ON_HAND') {
          if (localRoomState.activeBlockId !== null) return;
          const notice = makeNotice(
            'PIECE_ON_HAND',
            'Conjured an extra piece straight into mid-air — ready to place!'
          );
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
              players: clearActorPowerUp(prev.players),
              activeBlockId: newBlockId,
              pieceOnHandBlockId: newBlockId,
              blocks: [...prev.blocks, newBlock],
              abilityNotice: notice,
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
          return;
        }

        if (powerUp === 'BURNING_HAND' || powerUp === 'INFERNO') {
          const isInferno = powerUp === 'INFERNO';
          const notice = makeNotice(
            powerUp,
            isInferno
              ? "Armed INFERNO — all blocks touching the next player's pull will burn & lock for 3 turns!"
              : "Armed Burning Hand — next player's pulled block will ignite (10s to place)!"
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              ...(isInferno ? { nextTurnInferno: true } : { nextTurnBurningHand: true }),
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility(powerUp, false);
          return;
        }

        if (powerUp === 'SHOT_CLOCK') {
          const notice = makeNotice(
            'SHOT_CLOCK',
            "Armed Shot Clock — next player's turn timer is cut in half (22.5s)!"
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              nextTurnShotClock: true,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SHOT_CLOCK', false);
          return;
        }

        if (powerUp === 'MIRAGE_BLOCK' || powerUp === 'MIRAGE_HELL') {
          const isHell = powerUp === 'MIRAGE_HELL';
          const existingMirages = getActiveMirageBlocks(localRoomState);
          const countToSpawn = isHell ? 3 : 1;
          const newlySpawned: Array<{
            id: number;
            layer: number;
            slot: number;
            position: Vec3;
            quaternion: Quat;
            ownerId: string;
          }> = [];
          const runningMirages = [...existingMirages];
          for (let i = 0; i < countToSpawn; i++) {
            const gap = findEmptyGapSlot(localRoomState.blocks, runningMirages);
            if (!gap) break;
            const entry = {
              id: Date.now() * 10 + runningMirages.length + i + Math.floor(Math.random() * 1000),
              layer: gap.layer,
              slot: gap.slot,
              position: gap.position,
              quaternion: gap.quaternion,
              ownerId: activePlayer?.id ?? 'local',
            };
            newlySpawned.push(entry);
            runningMirages.push(entry);
          }
          if (newlySpawned.length === 0 && !isHell) return;
          const now = Date.now();
          const notice = makeNotice(
            powerUp,
            isHell
              ? `Shrouded the tower in purple mist for 3s & spawned ${newlySpawned.length} Mirage Block${newlySpawned.length === 1 ? '' : 's'}!`
              : 'Secretly spawned a Mirage Block somewhere in the tower...'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            const prevMirages = getActiveMirageBlocks(prev);
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              mirageBlock: null,
              mirageBlocks: [...prevMirages, ...newlySpawned],
              ...(isHell
                ? {
                    mirageHellMist: {
                      id: now + Math.floor(Math.random() * 1000),
                      startedAt: now,
                      durationMs: MIRAGE_HELL_MIST_DURATION_MS,
                      triggeredByName: actorName,
                    },
                  }
                : {}),
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility(powerUp, false);
          return;
        }

        if (powerUp === 'BLINK_PLACE') {
          if (localRoomState.activeBlockId === null) return;
          const notice = makeNotice(
            'BLINK_PLACE',
            'Armed Blink Place — extracted block will teleport straight onto the top!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId === null) return prev;
            const activePid = prev.players[prev.currentTurnIndex]?.id ?? null;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              blinkPlaceArmed: true,
              abilityNotice: notice,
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
          return;
        }

        if (powerUp === 'SMOKE_SCREEN') {
          const notice = makeNotice(
            'SMOKE_SCREEN',
            'Armed Smoke Screen — dense fog will hide the bottom half next turn!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              nextTurnSmokeScreen: true,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SMOKE_SCREEN', false);
          return;
        }

        if (powerUp === 'RETURN_RECEIPT') {
          if (localRoomState.activeBlockId === null) {
            return;
          }
          const returnedBlockId = localRoomState.activeBlockId;
          const notice = makeNotice(
            'RETURN_RECEIPT',
            'Returned their locked block and can choose a new one!'
          );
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
              players: clearActorPowerUp(prev.players),
              activeBlockId: null,
              pieceOnHandBlockId: null,
              burningBlock:
                prev.burningBlock?.blockId === returnedBlockId ? null : prev.burningBlock ?? null,
              easyExtractActive: false,
              blinkPlaceArmed: false,
              abilityNotice: notice,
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
          return;
        }

        if (powerUp === 'LEAD_BLOCK' || powerUp === 'TUNGSTEN_BLOCK') {
          const isTungsten = powerUp === 'TUNGSTEN_BLOCK';
          const notice = makeNotice(
            powerUp,
            isTungsten
              ? "Armed Tungsten Block — next player's pulled block will have 10× MASS!"
              : "Armed Lead Block — next player's pulled block will have 3× mass!"
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              ...(isTungsten ? { nextTurnTungstenBlock: true } : { nextTurnLeadBlock: true }),
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility(powerUp, false);
          return;
        }

        if (powerUp === 'SUPERGLUE') {
          const notice = makeNotice(
            'SUPERGLUE',
            'Armed Superglue — next placed block will permanently bond to the layer below!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              superglueArmed: true,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SUPERGLUE', false);
          return;
        }

        if (powerUp === 'DOUBLE_PULL') {
          const notice = makeNotice(
            'DOUBLE_PULL',
            'Cast Double Pull — next player must extract & stack 2 blocks!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              nextTurnDoublePull: true,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('DOUBLE_PULL', false);
          return;
        }

        if (powerUp === 'EASY_EXTRACT') {
          if (localRoomState.activeBlockId !== null) return;
          const notice = makeNotice(
            'EASY_EXTRACT',
            'Anchored the tower until their block is pulled free!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            const activePid = prev.players[prev.currentTurnIndex]?.id ?? null;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              easyExtractActive: true,
              abilityNotice: notice,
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
          return;
        }

        if (powerUp === 'SPEEDRUN_WAGER') {
          if (localRoomState.activeBlockId !== null) return;
          const notice = makeNotice(
            'SPEEDRUN_WAGER',
            'HIGH-RISK GAMBIT — 6 SECONDS to stack or bust!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              turnStartedAt: Date.now(),
              turnDurationMs: SPEEDRUN_WAGER_DURATION_MS,
              activeTurnSpeedrunWager: true,
              nextTurnSpeedrunWager: true,
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('SPEEDRUN_WAGER', false);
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
          const notice = makeNotice(
            'THIS_AINT_MINE',
            `Tossed Block #${pulledBlockId + 1} to ${targetPlayer.name} — 7 SECONDS to place it!`
          );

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
              players: clearActorPowerUp(prev.players),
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
              activeTurnRowCall: null,
  activeTurnRowCalls: null,
              activeTurnSpeedrunWager: false,
              activeTurnShotClock: false,
              blocks: nextBlocks,
              thisAintMine: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                blockId: pulledBlockId,
                fromPlayerId: activePlayer?.id ?? 'local',
                fromPlayerName: actorName,
                toPlayerId: targetPlayer.id,
                toPlayerName: targetPlayer.name,
                startedAt: now,
                durationMs: THIS_AINT_MINE_DURATION_MS,
              },
              dramaticBanner: {
                id: Date.now() + Math.floor(Math.random() * 1000) + 1,
                title: "This ain't mine!",
                subtitle: `${actorName} tossed Block #${pulledBlockId + 1} to ${targetPlayer.name} — 7 SECONDS to place it!`,
                tone: 'HOT_POTATO',
                createdAt: now,
                durationMs: 2800,
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('THIS_AINT_MINE', false);
          return;
        }

        if (powerUp === 'THE_RAPTURE') {
          if (localRoomState.activeBlockId !== null) return;
          const candidates = localRoomState.blocks.filter((b) =>
            isBlockSelectable(
              localRoomState.blocks,
              b.id,
              localRoomState.activeTurnZoneCall ?? null,
              localRoomState.activeTurnRowCall ?? null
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
          const notice = makeNotice(
            'THE_RAPTURE',
            `Lifted Block #${chosen.id + 1} straight to the top — protected for ${HEAVENLY_BLOCK_TURNS} turns!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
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
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('THE_RAPTURE', false);
          return;
        }

        if (powerUp === 'LAW_AND_ORDER' || powerUp === 'PERFECT_ALIGNMENT') {
          if (localRoomState.activeBlockId !== null) return;
          const isPerfect = powerUp === 'PERFECT_ALIGNMENT';
          const now = Date.now();
          const precomputed = isPerfect
            ? computePerfectAlignment(
                localRoomState.blocks,
                latestLocalSimTransformsRef.current
              )
            : null;
          const notice = makeNotice(
            powerUp,
            isPerfect
              ? `PERFECT ALIGNMENT! Rebuilding all ${precomputed?.layerCount ?? 18} layers & filling ${precomputed?.spawnBlocks.length ?? 0} gap${(precomputed?.spawnBlocks.length ?? 0) === 1 ? '' : 's'} with new blocks!`
              : 'DUN-DUN! Holographically realigning every block in the tower!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            const perfectData = isPerfect
              ? computePerfectAlignment(prev.blocks, latestLocalSimTransformsRef.current)
              : null;
            const moves = perfectData
              ? perfectData.moves
              : computeLawAndOrderAlignment(
                  prev.blocks,
                  latestLocalSimTransformsRef.current
                );
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              shimWedges: [],
              ...(isPerfect ? { mirageBlock: null, mirageBlocks: [] } : {}),
              lawAndOrder: {
                id: now + Math.floor(Math.random() * 1000),
                startedAt: now,
                durationMs: isPerfect
                  ? PERFECT_ALIGNMENT_DURATION_MS
                  : LAW_AND_ORDER_DURATION_MS,
                triggeredByName: actorName,
                moves,
                ...(isPerfect
                  ? {
                      isPerfectAlignment: true,
                      spawnBlocks: perfectData?.spawnBlocks ?? [],
                    }
                  : {}),
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility(powerUp, false);
          return;
        }

        if (powerUp === 'STANDOFF') {
          if (localRoomState.activeBlockId !== null) return;
          const targetId = options?.standoffTargetId;
          const opp = localRoomState.players.find(
            (p) => p.id === targetId && p.id !== activePlayer.id && !p.eliminated
          );
          if (!opp) return;
          const now = Date.now();
          const notice = makeNotice(
            'STANDOFF',
            `Challenged ${opp.name} to a 1v1 rooftop Revolver Standoff!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            const liveBlocks = prev.blocks.map((b) => {
              const live = latestLocalSimTransformsRef.current.get(b.id);
              return live
                ? { ...b, position: [...live.position] as Vec3, quaternion: [...live.quaternion] as Quat }
                : b;
            });
            const { towerTopY, challengerSpawn, opponentSpawn } =
              computeStandoffArenaSpawns(liveBlocks);
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              standoff: {
                id: now + Math.floor(Math.random() * 1000),
                challengerId: activePlayer.id,
                challengerName: activePlayer.name,
                opponentId: opp.id,
                opponentName: opp.name,
                startedAt: now,
                towerTopY,
                challengerSpawn,
                opponentSpawn,
                phase: 'INTRO',
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('STANDOFF', false);
          return;
        }

        if (powerUp === 'RACEOFF') {
          if (localRoomState.activeBlockId !== null) return;
          const now = Date.now();
          const notice = makeNotice(
            'RACEOFF',
            '★ RACEOFF! Ripping open a giant spacetime rift — tower transforming into a 3-lap Grand Prix!'
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            const liveBlocks = prev.blocks.map((b) => {
              const live = latestLocalSimTransformsRef.current.get(b.id);
              return live
                ? {
                    ...b,
                    position: [...live.position] as Vec3,
                    quaternion: [...live.quaternion] as Quat,
                  }
                : b;
            });
            const savedBlocks = cloneBlocks(liveBlocks);
            const activeRacers = prev.players.filter((p) => !p.eliminated);
            const racers: RaceoffRacer[] = activeRacers.map((p, idx) => ({
              playerId: p.id,
              playerName: p.name,
              color: STANDOFF_FIGHTER_PALETTE[idx % STANDOFF_FIGHTER_PALETTE.length].color,
              isBot: Boolean(p.isBot),
              botDifficulty: p.botDifficulty,
              gridIndex: idx,
            }));
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              raceoff: {
                id: now + Math.floor(Math.random() * 10000),
                seed: ((now ^ (Math.floor(Math.random() * 0x7fffffff))) >>> 0) || 1337,
                activatedById: activePlayer.id,
                activatedByName: activePlayer.name,
                racers,
                phase: 'LOADING',
                readyPlayerIds: racers.filter((r) => r.isBot).map((r) => r.playerId),
                startedAt: now,
                savedBlocks,
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('RACEOFF', false);
          return;
        }

        if (powerUp === 'DIVINE_INTERVENTION' || powerUp === 'DIVINE_PROTECTION') {
          if (isActorOnTurn && localRoomState.activeBlockId !== null) return;
          const isPersistent = powerUp === 'DIVINE_PROTECTION';
          const notice = makeNotice(
            powerUp,
            isPersistent
              ? 'Blessed the ENTIRE rest of this turn — tower restores every time it falls!'
              : isActorOnTurn
                ? 'Blessed this turn — any tower fall will be restored to its last stable state!'
                : `Watching over ${activePlayer?.name ?? 'this turn'} from above!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || (isActorOnTurn && prev.activeBlockId !== null)) {
              return prev;
            }
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              divineIntervention: {
                armedByPlayerId: actorId,
                armedByName: actorName,
                activatedOnOpponentTurn: !isActorOnTurn,
                persistentForTurn: isPersistent,
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility(powerUp, false);
          return;
        }

        if (powerUp === 'SMITE' || powerUp === 'SUPER_SMITE') {
          const isSuper = powerUp === 'SUPER_SMITE';
          if (typeof blockId !== 'number') return;
          const smiteTarget = localRoomState.blocks.find((b) => b.id === blockId);
          if (!smiteTarget || smiteTarget.isRemoved) return;
          if ((smiteTarget.heavenlyTurnsRemaining ?? 0) > 0) {
            handleHeavenlyDisallow(blockId);
            return;
          }
          const now = Date.now();
          const chainedBlocks: BlockState[] = [];
          if (isSuper) {
            const eligibleChain = localRoomState.blocks.filter(
              (b) =>
                !b.isRemoved &&
                b.id !== blockId &&
                (b.heavenlyTurnsRemaining ?? 0) <= 0
            );
            const shuffled = [...eligibleChain].sort(() => Math.random() - 0.5);
            chainedBlocks.push(...shuffled.slice(0, 2));
          }
          const destroyedIds = new Set<number>([blockId, ...chainedBlocks.map((b) => b.id)]);
          const liveTargetTransform = latestLocalSimTransformsRef.current.get(blockId);
          const smiteTargetPos: Vec3 = liveTargetTransform
            ? [...liveTargetTransform.position]
            : [...smiteTarget.position];
          const chainedTargetEntries = chainedBlocks.map((b) => {
            const live = latestLocalSimTransformsRef.current.get(b.id);
            return {
              blockId: b.id,
              position: (live ? [...live.position] : [...b.position]) as Vec3,
              quaternion: (live ? [...live.quaternion] : [...b.quaternion]) as Quat,
            };
          });
          const notice = makeNotice(
            powerUp,
            isSuper
              ? `Unleashed triple chain lightning — vaporized Block #${blockId + 1} and chained to ${chainedBlocks.length} more block${chainedBlocks.length === 1 ? '' : 's'}!`
              : `Called down pinpoint lightning and vaporized Block #${blockId + 1} into ash!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            const nextBlocks = prev.blocks.map((b) =>
              destroyedIds.has(b.id)
                ? {
                    ...b,
                    isRemoved: true,
                    effect: null,
                    burnTurnsRemaining: null,
                    hasMysteryPowerUp: false,
                  }
                : b
            );
            const smitedWasActive =
              prev.activeBlockId !== null && destroyedIds.has(prev.activeBlockId);
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              blocks: nextBlocks,
              activeBlockId: smitedWasActive ? null : prev.activeBlockId,
              pieceOnHandBlockId:
                prev.pieceOnHandBlockId !== null &&
                prev.pieceOnHandBlockId !== undefined &&
                destroyedIds.has(prev.pieceOnHandBlockId)
                  ? null
                  : prev.pieceOnHandBlockId ?? null,
              raptureState:
                prev.raptureState && destroyedIds.has(prev.raptureState.blockId)
                  ? null
                  : prev.raptureState ?? null,
              burningBlock:
                prev.burningBlock && destroyedIds.has(prev.burningBlock.blockId)
                  ? null
                  : prev.burningBlock ?? null,
              smiteEffect: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                blockId,
                position: smiteTargetPos,
                triggeredAt: now,
                activatedOnOpponentTurn: !isActorOnTurn,
                protectionExpiresAt: now + SMITE_PROTECTION_DURATION_MS,
                triggeredByName: actorName,
                isSuper,
                chainedTargets: chainedTargetEntries,
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility(powerUp, false);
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
          const notice = makeNotice(
            'KARATE_FLICK',
            `FINAL SMASH! Blasted Block #${blockId + 1} straight out of the arena!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING' || prev.activeBlockId !== null) return prev;
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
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
                triggeredByName: actorName,
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility('KARATE_FLICK', false);
          return;
        }

        if (powerUp === 'BABY_OIL' || powerUp === 'DIDDY_PARTY') {
          if (isActorOnTurn) return;
          const isDiddyParty = powerUp === 'DIDDY_PARTY';
          const aliveCount = Math.max(
            1,
            localRoomState.players.filter((p) => !p.eliminated).length
          );
          const durationTurns = isDiddyParty
            ? DIDDY_PARTY_TURNS
            : aliveCount * BABY_OIL_ROUNDS;
          const notice = makeNotice(
            powerUp,
            isDiddyParty
              ? `DIDDY PARTY! Drenched the ENTIRE tower in slippery purple oil for ${DIDDY_PARTY_TURNS} turns!`
              : `Coated the top of the tower in slippery Baby Oil for ${BABY_OIL_ROUNDS} rounds!`
          );
          setLocalRoomState((prev) => {
            if (!prev || prev.status !== 'PLAYING') return prev;
            const oiledBlocks = isDiddyParty
              ? coatWholeTowerWithBabyOil(prev.blocks, durationTurns, prev.pieceOnHandBlockId)
              : coatTopLayerWithBabyOil(prev.blocks, durationTurns, prev.pieceOnHandBlockId);
            const oiledStable = isDiddyParty
              ? coatWholeTowerWithBabyOil(
                  prev.lastStableBlocks,
                  durationTurns,
                  prev.pieceOnHandBlockId
                )
              : coatTopLayerWithBabyOil(
                  prev.lastStableBlocks,
                  durationTurns,
                  prev.pieceOnHandBlockId
                );
            return {
              ...prev,
              players: clearActorPowerUp(prev.players),
              blocks: oiledBlocks,
              lastStableBlocks: oiledStable,
              babyOilPuddle: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                spawnedAt: Date.now(),
                triggeredBy: actorName,
                turnsRemaining: durationTurns,
                roundsTotal: isDiddyParty ? DIDDY_PARTY_TURNS : BABY_OIL_ROUNDS,
                ...(isDiddyParty ? { isDiddyParty: true } : {}),
              },
              abilityNotice: notice,
              lastEliminatedPlayerId: null,
              lastEliminatedAt: null,
            };
          });
          soundEngine.playAbility(powerUp, false);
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
        const frozenLabels = validTargetIds.map((id) => `#${id + 1}`).join(', ');
        const iceNotice = makeNotice(
          'ICE_BLOCK',
          `Froze ${validTargetIds.length} block${validTargetIds.length > 1 ? 's' : ''} (${frozenLabels})!`
        );

        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING') return prev;
          const curActor = prev.players.find((p) => p.id === actorId);
          if (!curActor?.powerUp) return prev;
          return {
            ...prev,
            abilityNotice: iceNotice,
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
            players: clearActorPowerUp(prev.players),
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
          onlineRoomState.activeTurnZoneCall ?? null,
          onlineRoomState.activeTurnRowCall ?? null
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
    const curSpSpeed = selfPlaySpeedRef.current;
    const effectiveSettleMs =
      curSpSpeed >= 3 ? 1100 : curSpSpeed >= 2 ? 1750 : SETTLING_DURATION_MS;
    localSettlingTimeoutRef.current = window.setTimeout(() => {
      localSettlingTimeoutRef.current = null;
      let groupEffortNextMsgs: string[] = [];
      setLocalRoomState((prev) => {
        if (!prev || prev.status !== 'SETTLING' || prev.settlingStartedAt === null) {
          return prev;
        }
        resolvePendingMoveOutcome(true);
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
        const spawnRate = getLocalSpawnRate(prev);
        let settledBlocks =
          powerUpsOn && spawnRate > 0
            ? maybeSpawnMysteryBlock(burnStep.blocks, spawnRate)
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
        const nextLocalPlayer = prev.players[nextTurnIndex];
        const nextPenaltyPulls = continueSamePlayer
          ? 0
          : nextLocalPlayer?.standoffPenaltyPulls ?? 0;
        const applyStandoffPenaltyNext = !continueSamePlayer && nextPenaltyPulls > 0;

        const isGunJenga = prev.presetMode === 'GUN_JENGA';
        const nextGunJengaTurns =
          !continueSamePlayer && isGunJenga
            ? (prev.gunJengaTurnsSinceStandoff ?? 0) + 1
            : prev.gunJengaTurnsSinceStandoff ?? 0;
        const activeGunJengaPlayers = isGunJenga
          ? prev.players.filter((p) => p.connected && !p.eliminated)
          : [];
        const triggerGunJengaStandoff =
          !continueSamePlayer &&
          isGunJenga &&
          nextGunJengaTurns >= GUN_JENGA_STANDOFF_INTERVAL &&
          activeGunJengaPlayers.length >= 2;
        const pendingPunishment =
          !continueSamePlayer && !triggerGunJengaStandoff && isGunJenga
            ? nextLocalPlayer?.pendingGunJengaPunishment ?? null
            : null;

        const nextLocalPlayers = prev.players.map((p, idx) => {
          if (idx !== nextTurnIndex) return p;
          let changed = false;
          const copy = { ...p };
          if (applyStandoffPenaltyNext) {
            copy.standoffPenaltyPulls = 0;
            changed = true;
          }
          if (pendingPunishment) {
            copy.pendingGunJengaPunishment = null;
            changed = true;
          }
          return changed ? copy : p;
        });

        const now = Date.now();
        let nextMirages = getActiveMirageBlocks(prev);
        const punishmentApplied =
          pendingPunishment && nextLocalPlayer
            ? applyGunJengaPunishmentToTurn({
                punishment: pendingPunishment,
                victimId: nextLocalPlayer.id,
                victimName: nextLocalPlayer.name,
                blocks: settledBlocks,
                mirageBlocks: nextMirages,
                nowMs: now,
              })
            : null;
        if (punishmentApplied) {
          settledBlocks = punishmentApplied.blocks;
          nextMirages = punishmentApplied.mirageBlocks;
        }

        let gunJengaStandoffState = null;
        if (triggerGunJengaStandoff) {
          const { towerTopY, fighters } = computeStandoffFfaSpawns(
            settledBlocks,
            activeGunJengaPlayers
          );
          const f0 = fighters[0];
          const f1 = fighters[1];
          gunJengaStandoffState = {
            id: now + Math.floor(Math.random() * 10000),
            challengerId: f0.playerId,
            challengerName: f0.playerName,
            opponentId: f1.playerId,
            opponentName: f1.playerName,
            startedAt: now,
            towerTopY,
            challengerSpawn: f0.spawn,
            opponentSpawn: f1.spawn,
            isFreeForAll: true,
            fighters,
            phase: 'INTRO' as const,
            winnerId: null,
            winnerName: null,
            loserId: null,
            loserName: null,
            reason: null,
            endedAt: null,
          };
          soundEngine.playAbility('STANDOFF', true);
        }

        const applySpeedrunNext =
          !continueSamePlayer &&
          (Boolean(prev.nextTurnSpeedrunWager) || Boolean(punishmentApplied?.activeTurnSpeedrunWager));
        const applyShotClockNext =
          !continueSamePlayer &&
          !applySpeedrunNext &&
          (Boolean(prev.nextTurnShotClock) || Boolean(punishmentApplied?.activeTurnShotClock));
        const applyDoublePullNext =
          !continueSamePlayer &&
          (Boolean(prev.nextTurnDoublePull) ||
            (punishmentApplied?.pullsRemainingThisTurn ?? 1) > 1);
        const curName = prev.players[prev.currentTurnIndex]?.name ?? 'Player';
        return {
          ...prev,
          players: nextLocalPlayers,
          status: 'PLAYING',
          settlingStartedAt: null,
          turnStartedAt: now,
          standoffEndedAt: null,
          gunJengaTurnsSinceStandoff: triggerGunJengaStandoff ? 0 : nextGunJengaTurns,
          standoff: gunJengaStandoffState,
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
            : Math.max(applyDoublePullNext ? 2 : 1, nextPenaltyPulls),
          activeTurnNoPowerUpPickup: false,
          activeTurnLeadBlock: continueSamePlayer
            ? Boolean(prev.activeTurnLeadBlock)
            : Boolean(prev.nextTurnLeadBlock) || Boolean(punishmentApplied?.activeTurnLeadBlock),
          activeTurnTungstenBlock: continueSamePlayer
            ? Boolean(prev.activeTurnTungstenBlock)
            : Boolean(prev.nextTurnTungstenBlock),
          activeTurnBurningHand: continueSamePlayer
            ? Boolean(prev.activeTurnBurningHand)
            : Boolean(prev.nextTurnBurningHand) || Boolean(punishmentApplied?.activeTurnBurningHand),
          activeTurnInferno: continueSamePlayer
            ? Boolean(prev.activeTurnInferno)
            : Boolean(prev.nextTurnInferno),
          activeTurnShotClock: continueSamePlayer
            ? Boolean(prev.activeTurnShotClock)
            : applyShotClockNext,
          activeTurnSpeedrunWager: continueSamePlayer
            ? Boolean(prev.activeTurnSpeedrunWager)
            : applySpeedrunNext,
          activeTurnSmokeScreen: continueSamePlayer
            ? Boolean(prev.activeTurnSmokeScreen)
            : Boolean(prev.nextTurnSmokeScreen) || Boolean(punishmentApplied?.activeTurnSmokeScreen),
          activeTurnZoneCall: continueSamePlayer
            ? prev.activeTurnZoneCall ?? null
            : (prev.nextTurnZoneCall ?? null) ?? punishmentApplied?.activeTurnZoneCall ?? null,
          activeTurnRowCall: continueSamePlayer
            ? prev.activeTurnRowCall ?? null
            : prev.nextTurnRowCall ?? null,
          activeTurnRowCalls: continueSamePlayer ? prev.activeTurnRowCalls ?? null : null,
          pieceOnHandBlockId: null,
          nextTurnDoublePull: continueSamePlayer ? Boolean(prev.nextTurnDoublePull) : false,
          nextTurnLeadBlock: continueSamePlayer ? Boolean(prev.nextTurnLeadBlock) : false,
          nextTurnTungstenBlock: continueSamePlayer
            ? Boolean(prev.nextTurnTungstenBlock)
            : false,
          nextTurnBurningHand: continueSamePlayer ? Boolean(prev.nextTurnBurningHand) : false,
          nextTurnInferno: continueSamePlayer ? Boolean(prev.nextTurnInferno) : false,
          nextTurnShotClock: continueSamePlayer ? Boolean(prev.nextTurnShotClock) : false,
          nextTurnSpeedrunWager: continueSamePlayer
            ? Boolean(prev.nextTurnSpeedrunWager)
            : false,
          nextTurnSmokeScreen: continueSamePlayer ? Boolean(prev.nextTurnSmokeScreen) : false,
          nextTurnZoneCall: continueSamePlayer ? prev.nextTurnZoneCall ?? null : null,
          nextTurnRowCall: continueSamePlayer ? prev.nextTurnRowCall ?? null : null,
          superglueArmed: false,
          bouncyCastleArmed: false,
          mirageBlock: nextMirages[0] ?? null,
          mirageBlocks: nextMirages,
          pigeonLanding: continueSamePlayer
            ? prev.pigeonLanding ?? null
            : punishmentApplied?.pigeonLanding ?? null,
          discoFever: punishmentApplied?.discoFever ?? prev.discoFever ?? null,
          babyOilPuddle: punishmentApplied?.babyOilPuddle ?? prev.babyOilPuddle ?? null,
          mirageHellMist: null,
          raptureState: null,
          divineIntervention: continueSamePlayer ? prev.divineIntervention ?? null : null,
          divineAscension: continueSamePlayer ? prev.divineAscension ?? null : null,
          smiteEffect: continueSamePlayer ? prev.smiteEffect ?? null : null,
          karateSmash: null,
          lawAndOrder: null,
          thisAintMine: null,
          easyExtractActive: false,
          blinkPlaceArmed: false,
          burningBlock: null,
          ...(continueSamePlayer
            ? {
                abilityNotice: {
                  id: now + Math.floor(Math.random() * 1000),
                  powerUp: 'DOUBLE_PULL' as PowerUpType,
                  actorName: curName,
                  summary: `Must extract & stack ${remainingPulls - 1} more block!`,
                  isSuper: false,
                  createdAt: now,
                },
              }
            : punishmentApplied && pendingPunishment && nextLocalPlayer
              ? {
                  abilityNotice: {
                    id: now + Math.floor(Math.random() * 1000),
                    powerUp: pendingPunishment,
                    actorName: nextLocalPlayer.name,
                    summary: punishmentApplied.summary,
                    isSuper: false,
                    createdAt: now,
                  },
                }
              : {}),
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
    }, effectiveSettleMs);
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
        const activePl = localRoomState?.players[localRoomState.currentTurnIndex];
        const activePlayerName = activePl?.name ?? 'Player';
        if (activePl && !activePl.isBot) {
          observeHumanPlacement(finalTransform.position, finalTransform.quaternion);
          observeHumanSurvivedMove();
        }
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
          const now = Date.now();
          setLocalRoomState((prev) =>
            prev
              ? {
                  ...prev,
                  abilityNotice: {
                    id: now + Math.floor(Math.random() * 1000),
                    powerUp: 'SUPERGLUE',
                    actorName: activePlayerName,
                    summary: `Permanently superglued Block #${blockId + 1} onto the tower!`,
                    isSuper: false,
                    createdAt: now,
                  },
                }
              : prev
          );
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
        const isPerfect = Boolean(prev.lawAndOrder.isPerfectAlignment);
        const aligned = applyLawAndOrderMovesToBlocks(
          prev.blocks,
          prev.lawAndOrder.moves,
          prev.lawAndOrder.spawnBlocks
        );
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
          ...(isPerfect ? { mirageBlock: null, mirageBlocks: [] } : {}),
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
          const nextLocalPlayer = prev.players[nextTurnIndex];
          const nextPenaltyPulls = nextLocalPlayer?.standoffPenaltyPulls ?? 0;
          const applyStandoffPenaltyNext = nextPenaltyPulls > 0;
          const nextLocalPlayers = applyStandoffPenaltyNext
            ? prev.players.map((p, idx) =>
                idx === nextTurnIndex ? { ...p, standoffPenaltyPulls: 0 } : p
              )
            : prev.players;
          const applySpeedrunNext = Boolean(prev.nextTurnSpeedrunWager);
          const applyShotClockNext = !applySpeedrunNext && Boolean(prev.nextTurnShotClock);
          return {
            ...prev,
            players: nextLocalPlayers,
            status: 'PLAYING',
            settlingStartedAt: null,
            turnStartedAt: Date.now(),
            standoffEndedAt: null,
            turnDurationMs: applySpeedrunNext
              ? SPEEDRUN_WAGER_DURATION_MS
              : applyShotClockNext
                ? SHOT_CLOCK_TURN_DURATION_MS
                : TURN_DURATION_MS,
            currentTurnIndex: nextTurnIndex,
            activeBlockId: null,
            pieceOnHandBlockId: null,
            burningBlock: null,
            pullsRemainingThisTurn: Math.max(prev.nextTurnDoublePull ? 2 : 1, nextPenaltyPulls),
            activeTurnNoPowerUpPickup: applyStandoffPenaltyNext,
            activeTurnLeadBlock: Boolean(prev.nextTurnLeadBlock),
            activeTurnTungstenBlock: Boolean(prev.nextTurnTungstenBlock),
            activeTurnBurningHand: Boolean(prev.nextTurnBurningHand),
            activeTurnInferno: Boolean(prev.nextTurnInferno),
            activeTurnShotClock: applyShotClockNext,
            activeTurnSpeedrunWager: applySpeedrunNext,
            activeTurnSmokeScreen: Boolean(prev.nextTurnSmokeScreen),
            activeTurnZoneCall: prev.nextTurnZoneCall ?? null,
            activeTurnRowCall: prev.nextTurnRowCall ?? null,
            activeTurnRowCalls: null,
            nextTurnDoublePull: false,
            nextTurnLeadBlock: false,
            nextTurnTungstenBlock: false,
            nextTurnBurningHand: false,
            nextTurnInferno: false,
            nextTurnShotClock: false,
            nextTurnSpeedrunWager: false,
            nextTurnSmokeScreen: false,
            nextTurnZoneCall: null,
            nextTurnRowCall: null,
            superglueArmed: false,
            bouncyCastleArmed: false,
            pigeonLanding: null,
            mirageHellMist: null,
            raptureState: null,
            divineIntervention: null,
            divineAscension: null,
            smiteEffect: null,
            thisAintMine: null,
            easyExtractActive: false,
            blinkPlaceArmed: false,
            abilityNotice: {
              id: Date.now() + Math.floor(Math.random() * 1000),
              powerUp: 'BLINK_PLACE',
              actorName: prev.players[prev.currentTurnIndex]?.name ?? 'Player',
              summary: `Blink Place couldn't fit Block #${blockId + 1} — returned to original spot!`,
              isSuper: false,
              createdAt: Date.now(),
            },
            blocks: cloneBlocks(restored),
            lastStableBlocks: cloneBlocks(restored),
            towerRestoreVersion: prev.towerRestoreVersion + 1,
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
          };
        });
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
      // Opponent-turn Smite protection (matches online multiplayer behavior)
      if (
        localRoomState?.smiteEffect?.activatedOnOpponentTurn &&
        Date.now() <= localRoomState.smiteEffect.protectionExpiresAt
      ) {
        const smiteBy = localRoomState.smiteEffect.triggeredByName;
        latestLocalSimTransformsRef.current.clear();
        setLocalRoomState((prev) => {
          if (!prev) return prev;
          const restored = sanitizeStableBlocks(
            prev.lastStableBlocks.length > 0 ? prev.lastStableBlocks : prev.blocks,
            prev.lastStableBlocks
          );
          const now = Date.now();
          return {
            ...prev,
            status: 'PLAYING',
            settlingStartedAt: null,
            activeBlockId: null,
            pieceOnHandBlockId: null,
            raptureState: null,
            burningBlock: null,
            smiteEffect: null,
            blocks: cloneBlocks(restored),
            lastStableBlocks: cloneBlocks(restored),
            towerRestoreVersion: (prev.towerRestoreVersion ?? 1) + 1,
            dramaticBanner: {
              id: now + Math.floor(Math.random() * 1000),
              title: 'This shall not happen',
              subtitle: `Tower restored to before ${smiteBy}'s opponent-turn Smite caused the fall!`,
              tone: 'SMITE',
              createdAt: now,
              durationMs: 3600,
            },
            lastEliminatedPlayerId: null,
            lastEliminatedAt: null,
          };
        });
        soundEngine.playHeavenlyDisallow(true);
        return;
      }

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
    onAdaptiveAiRematch();
    if (mode === 'LOCAL') {
      clearLocalTimers();
      latestLocalSimTransformsRef.current.clear();
      startNewBotMatchTelemetry();
      setLocalRoomState((prev) => {
        if (!prev) return prev;
        if (prev.presetMode === 'GROUP_EFFORT') {
          const allBots = prev.players.length >= 2 && prev.players.every((p) => p.isBot);
          const existingBots = prev.players.filter((p) => p.isBot);
          const fresh = createLocalRoomState(
            prev.players.map((p) => p.name),
            'CLASSIC',
            'GROUP_EFFORT',
            prev.customConfig,
            prev.superPowerUpsEnabled !== false,
            allBots
              ? null
              : existingBots.length > 0
                ? existingBots.map((b) => b.botDifficulty ?? 'NORMAL')
                : null,
            allBots
              ? prev.players.map((p) => ({
                  name: p.name,
                  difficulty: p.botDifficulty ?? 'HARD',
                }))
              : null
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
        const isGunJenga = prev.presetMode === 'GUN_JENGA';
        const freshBlocks = createInitialBlocks(prev.powerUpsEnabled !== false && !isGunJenga);
        return {
          ...prev,
          status: 'PLAYING',
          startingPlayerIndex: nextStarter,
          currentTurnIndex: nextStarter,
          turnStartedAt: Date.now(),
          settlingStartedAt: null,
          activeBlockId: null,
          blocksMovedCount: 0,
          gunJengaTurnsSinceStandoff: 0,
          players: prev.players.map((p) => ({
            ...p,
            score: 0,
            eliminated: false,
            powerUp: null,
            standoffPenaltyPulls: 0,
            pendingGunJengaPunishment: null,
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
    if (replayRecorder.isRecording()) {
      const winnerName =
        activeRoomState?.players.find((p) => p.id === activeRoomState.winnerId)?.name ?? null;
      void replayRecorder.finishAndSave(winnerName);
    }
    replaySessionKeyRef.current = null;
    clearLocalTimers();
    stopEvolutionSession();
    setSelfPlaySession(null);
    if (mode === 'ONLINE') {
      handleLeaveOnlineRoom();
    } else {
      resetAdaptiveAiSession();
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
  const isPhysicsHost = useMemo(() => {
    if (mode === 'LOCAL') return true;
    if (!activeRoomState || !mySocketId) return false;
    const me = activeRoomState.players.find((p) => p.id === mySocketId);
    if (me?.isHost && me.connected) return true;
    const firstConnectedHuman = activeRoomState.players.find((p) => p.connected && !p.isBot);
    return firstConnectedHuman?.id === mySocketId;
  }, [mode, activeRoomState, mySocketId]);

  const isBotMatch = Boolean(
    activeRoomState?.players.some((p) => p.isBot) &&
      (mode === 'LOCAL' || (mode === 'ONLINE' && isPhysicsHost))
  );
  const isSelfPlayMatch = Boolean(
    mode === 'LOCAL' &&
      activeRoomState &&
      activeRoomState.players.length > 0 &&
      activeRoomState.players.every((p) => p.isBot)
  );
  const myPlayerId = useMemo(() => {
    if (!activeRoomState) return null;
    if (mode === 'LOCAL') {
      if (isSelfPlayMatch) {
        return null;
      }
      if (isBotMatch) {
        return activeRoomState.players.find((p) => !p.isBot)?.id ?? null;
      }
      return activeRoomState.players[activeRoomState.currentTurnIndex]?.id ?? null;
    }
    return mySocketId;
  }, [activeRoomState, mode, mySocketId, isBotMatch, isSelfPlayMatch]);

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
      if (isBotMatch) {
        return Boolean(
          myGroupEffortState &&
            !myGroupEffortState.completedRound &&
            activeRoomState.players[activeRoomState.currentTurnIndex]?.id === myPlayerId
        );
      }
      return Boolean(myGroupEffortState && !myGroupEffortState.completedRound);
    }
    if (mode === 'LOCAL') {
      if (isBotMatch) {
        const activePlayer = activeRoomState.players[activeRoomState.currentTurnIndex];
        return Boolean(myPlayerId && activePlayer?.id === myPlayerId);
      }
      return true;
    }
    const activePlayer = activeRoomState.players[activeRoomState.currentTurnIndex];
    return Boolean(mySocketId && activePlayer?.id === mySocketId);
  }, [
    activeRoomState,
    mode,
    mySocketId,
    isGroupEffort,
    wheelSpinActive,
    myGroupEffortState,
    isBotMatch,
    myPlayerId,
  ]);

  const activeBotPlayer = useMemo(() => {
    if (!isBotMatch || !activeRoomState) return null;
    const cur = activeRoomState.players[activeRoomState.currentTurnIndex];
    return cur?.isBot ? cur : null;
  }, [isBotMatch, activeRoomState]);

  const isBotTurn = Boolean(
    isBotMatch &&
      activeRoomState?.status === 'PLAYING' &&
      activeBotPlayer &&
      !wheelSpinActive &&
      !activeRoomState.gunJengaReward &&
      !activeRoomState.standoff &&
      !activeRoomState.raceoff
  );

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
      if (localRaceoffCountdownRef.current !== null) {
        window.clearTimeout(localRaceoffCountdownRef.current);
      }
      if (localRaceoffOutroRef.current !== null) {
        window.clearTimeout(localRaceoffOutroRef.current);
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

  const handleSelectStandoffTarget = useCallback(
    (targetPlayerId: string) => {
      handleApplyPowerUp(undefined, { standoffTargetId: targetPlayerId });
    },
    [handleApplyPowerUp]
  );

  const handleStandoffResolve = useCallback(
    (
      winnerId: string | null,
      loserId: string | null,
      reason: 'ELIMINATED' | 'FELL_OFF' | 'TIMEOUT'
    ) => {
      if (mode === 'LOCAL') {
        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING' || !prev.standoff || prev.standoff.phase === 'OUTRO') {
            return prev;
          }
          const st = prev.standoff;
          if (reason === 'TIMEOUT') {
            return {
              ...prev,
              standoff: {
                ...st,
                phase: 'OUTRO',
                winnerId: null,
                winnerName: null,
                loserId: null,
                loserName: null,
                reason: 'TIMEOUT',
                endedAt: Date.now(),
              },
            };
          }
          const winnerName =
            st.fighters?.find((f) => f.playerId === winnerId)?.playerName ??
            prev.players.find((p) => p.id === winnerId)?.name ??
            (winnerId === st.challengerId ? st.challengerName : st.opponentName);
          const loserName =
            st.fighters?.find((f) => f.playerId === loserId)?.playerName ??
            prev.players.find((p) => p.id === loserId)?.name ??
            (loserId === st.challengerId ? st.challengerName : st.opponentName);
          return {
            ...prev,
            standoff: {
              ...st,
              phase: 'OUTRO',
              winnerId,
              winnerName,
              loserId,
              loserName,
              reason,
              endedAt: Date.now(),
            },
          };
        });
        return;
      }
      void supabaseMultiplayer.resolveStandoff(winnerId, loserId, reason);
    },
    [mode]
  );

  const scheduleLocalRaceoffFinishRestore = useCallback((raceId: number) => {
    if (localRaceoffOutroRef.current !== null) {
      window.clearTimeout(localRaceoffOutroRef.current);
    }
    localRaceoffOutroRef.current = window.setTimeout(() => {
      localRaceoffOutroRef.current = null;
      latestLocalSimTransformsRef.current.clear();
      setLocalRoomState((prev) => {
        if (!prev || prev.raceoff?.id !== raceId) return prev;
        const ro = prev.raceoff;
        const restored = cloneBlocks(ro.savedBlocks);
        const now = Date.now();

        if (ro.reason === 'TIMEOUT' || !ro.winnerId) {
          return {
            ...prev,
            raceoff: null,
            blocks: restored,
            lastStableBlocks: cloneBlocks(restored),
            activeBlockId: null,
            towerRestoreVersion: (prev.towerRestoreVersion ?? 1) + 1,
            turnStartedAt: now,
            standoffEndedAt: now,
            abilityNotice: {
              id: now + Math.floor(Math.random() * 10000),
              powerUp: 'RACEOFF',
              actorName: 'Raceoff',
              summary: '⏱️ 4:00 Time Limit! Everyone rifted back cleanly — Draw, no punishment!',
              isSuper: true,
              createdAt: now,
            },
          };
        }

        // Same punishment as Standoff + Winner chooses the 2 rows loser can pull from!
        const winnerId = ro.winnerId;
        const winnerPlayer = prev.players.find((p) => p.id === winnerId);
        const winnerName = ro.winnerName ?? winnerPlayer?.name ?? 'Winner';
        const loserId =
          ro.loserId ??
          ro.racers.find((r) => r.playerId !== winnerId)?.playerId ??
          prev.players.find((p) => p.id !== winnerId && !p.eliminated)?.id ??
          winnerId;
        const loserPlayer = prev.players.find((p) => p.id === loserId);
        const loserName = ro.loserName ?? loserPlayer?.name ?? 'Loser';
        const lostPowerUp = loserPlayer?.powerUp ?? null;
        const foundLoserIdx = prev.players.findIndex((p) => p.id === loserId);
        const targetTurnIndex = foundLoserIdx >= 0 ? foundLoserIdx : prev.currentTurnIndex;
        const skippedActivatorTurn = targetTurnIndex !== prev.currentTurnIndex;

        const loserPunishments = rollGunJengaPunishments(
          [{ playerId: loserId }],
          winnerId,
          restored,
          getActiveMirageBlocks(prev)
        );
        const rolledPunishment = loserPunishments[loserId] ?? 'BURNING_HAND';
        const selectableRows = getSelectableRowCallLayers(restored);

        return {
          ...prev,
          players: prev.players.map((p) =>
            p.id === loserId
              ? {
                  ...p,
                  powerUp: null,
                  standoffPenaltyPulls: 0,
                  pendingGunJengaPunishment: rolledPunishment,
                }
              : p
          ),
          currentTurnIndex: targetTurnIndex,
          raceoff: null,
          blocks: restored,
          lastStableBlocks: cloneBlocks(restored),
          activeBlockId: null,
          pieceOnHandBlockId: null,
          burningBlock: null,
          towerRestoreVersion: (prev.towerRestoreVersion ?? 1) + 1,
          turnDurationMs: TURN_DURATION_MS,
          turnStartedAt: now,
          standoffEndedAt: now,
          pullsRemainingThisTurn: 1,
          activeTurnNoPowerUpPickup: false,
          activeTurnShotClock: false,
          ...(skippedActivatorTurn
            ? {
                activeTurnLeadBlock: false,
                activeTurnTungstenBlock: false,
                activeTurnBurningHand: false,
                activeTurnInferno: false,
                activeTurnSpeedrunWager: false,
                activeTurnSmokeScreen: false,
                activeTurnZoneCall: null,
                activeTurnRowCall: null,
                activeTurnRowCalls: null,
                superglueArmed: false,
                bouncyCastleArmed: false,
                easyExtractActive: false,
                blinkPlaceArmed: false,
                divineIntervention: null,
                divineAscension: null,
              }
            : {}),
          gunJengaReward: {
            id: now + Math.floor(Math.random() * 10000),
            mode: 'RACEOFF_PUNISHMENT',
            winnerId,
            winnerName,
            loserId,
            loserName,
            lostPowerUp,
            winnerCurrentPowerUp: winnerPlayer?.powerUp ?? null,
            winnerChosenPowerUp: null,
            selectableRows,
            winnerChosenRows: null,
            loserPunishments,
            startedAt: now,
            wheelDurationMs: GUN_JENGA_WHEEL_DURATION_MS,
            wheelSpinNonce: now,
          },
        };
      });
      setMatchResetVersion((v) => v + 1);
    }, RACEOFF_OUTRO_MS);
  }, []);

  const handleRaceoffLocalLoaded = useCallback(() => {
    const ro = activeRoomState?.raceoff;
    if (!ro) return;
    if (mode === 'ONLINE') {
      void supabaseMultiplayer.sendRaceoffReady(ro.id);
      return;
    }
    if (ro.phase !== 'LOADING') return;
    const now = Date.now();
    const raceId = ro.id;
    setLocalRoomState((prev) => {
      if (!prev || prev.raceoff?.id !== raceId || prev.raceoff.phase !== 'LOADING') return prev;
      const allIds = Array.from(
        new Set([...prev.raceoff.readyPlayerIds, ...prev.raceoff.racers.map((r) => r.playerId)])
      );
      return {
        ...prev,
        raceoff: {
          ...prev.raceoff,
          readyPlayerIds: allIds,
          phase: 'INTRO',
          introStartedAt: now,
        },
      };
    });
    if (localRaceoffCountdownRef.current !== null) {
      window.clearTimeout(localRaceoffCountdownRef.current);
    }
    localRaceoffCountdownRef.current = window.setTimeout(() => {
      setLocalRoomState((prev) => {
        if (!prev || prev.raceoff?.id !== raceId || prev.raceoff.phase !== 'INTRO') {
          return prev;
        }
        return {
          ...prev,
          raceoff: {
            ...prev.raceoff,
            phase: 'COUNTDOWN',
            countdownStartedAt: Date.now(),
          },
        };
      });
      localRaceoffCountdownRef.current = window.setTimeout(() => {
        localRaceoffCountdownRef.current = null;
        setLocalRoomState((prev) => {
          if (!prev || prev.raceoff?.id !== raceId || prev.raceoff.phase !== 'COUNTDOWN') {
            return prev;
          }
          return {
            ...prev,
            raceoff: {
              ...prev.raceoff,
              phase: 'RACING',
              raceStartedAt: Date.now(),
            },
          };
        });
      }, RACEOFF_COUNTDOWN_MS);
    }, RACEOFF_INTRO_MS);
  }, [activeRoomState?.raceoff, mode]);

  const handleRaceoffReportFinish = useCallback(
    (payload: RaceoffFinishPayload) => {
      soundEngine.playRaceFinishFanfare(payload.playerId === myPlayerId);
      if (mode === 'ONLINE') {
        void supabaseMultiplayer.reportRaceoffFinish(payload);
        return;
      }
      setLocalRoomState((prev) => {
        if (!prev || !prev.raceoff || prev.raceoff.id !== payload.raceoffId || prev.raceoff.phase === 'OUTRO') {
          return prev;
        }
        const winner = prev.raceoff.racers.find((r) => r.playerId === payload.playerId);
        const fallbackLoser = prev.raceoff.racers.find((r) => r.playerId !== payload.playerId);
        return {
          ...prev,
          raceoff: {
            ...prev.raceoff,
            phase: 'OUTRO',
            outroStartedAt: Date.now(),
            winnerId: payload.playerId,
            winnerName: winner?.playerName ?? payload.playerName ?? 'Winner',
            loserId: payload.loserId ?? fallbackLoser?.playerId ?? null,
            loserName: payload.loserName ?? fallbackLoser?.playerName ?? null,
            reason: 'FINISHED',
          },
        };
      });
      scheduleLocalRaceoffFinishRestore(payload.raceoffId);
    },
    [mode, myPlayerId, scheduleLocalRaceoffFinishRestore]
  );

  const handleRaceoffTimeout = useCallback(() => {
    const ro = activeRoomState?.raceoff;
    if (!ro || ro.phase === 'OUTRO') return;
    if (mode === 'ONLINE') {
      void supabaseMultiplayer.triggerRaceoffTimeout();
      return;
    }
    setLocalRoomState((prev) => {
      if (!prev || prev.raceoff?.id !== ro.id || prev.raceoff.phase === 'OUTRO') return prev;
      return {
        ...prev,
        raceoff: {
          ...prev.raceoff,
          phase: 'OUTRO',
          outroStartedAt: Date.now(),
          winnerId: null,
          winnerName: null,
          reason: 'TIMEOUT',
        },
      };
    });
    scheduleLocalRaceoffFinishRestore(ro.id);
  }, [activeRoomState?.raceoff, mode, scheduleLocalRaceoffFinishRestore]);

  const finalizeLocalGunJengaReward = useCallback(
    (
      prev: RoomState,
      chosenPowerUp: PowerUpType | null,
      chosenRowsOverride?: number[] | null
    ): RoomState => {
      const rw = prev.gunJengaReward;
      if (!rw) return prev;
      const now = Date.now();
      let nextPlayers = chosenPowerUp
        ? prev.players.map((p) => (p.id === rw.winnerId ? { ...p, powerUp: chosenPowerUp } : p))
        : [...prev.players];
      const activeIdx = prev.currentTurnIndex;
      const activePlayer = nextPlayers[activeIdx];
      const pendingPunishment = activePlayer?.pendingGunJengaPunishment ?? null;

      let nextBlocks = prev.blocks;
      let nextMirages = getActiveMirageBlocks(prev);
      let applied: ReturnType<typeof applyGunJengaPunishmentToTurn> | null = null;

      if (pendingPunishment && activePlayer) {
        nextPlayers = nextPlayers.map((p, idx) =>
          idx === activeIdx ? { ...p, pendingGunJengaPunishment: null } : p
        );
        applied = applyGunJengaPunishmentToTurn({
          punishment: pendingPunishment,
          victimId: activePlayer.id,
          victimName: activePlayer.name,
          blocks: nextBlocks,
          mirageBlocks: nextMirages,
          nowMs: now,
        });
        nextBlocks = applied.blocks;
        nextMirages = applied.mirageBlocks;
      }

      const chosenRows =
        rw.mode === 'RACEOFF_PUNISHMENT'
          ? (chosenRowsOverride ?? rw.winnerChosenRows ?? null)
          : null;
      const chosenMeta = chosenPowerUp ? POWER_UP_META[chosenPowerUp] : null;
      return {
        ...prev,
        players: nextPlayers,
        gunJengaReward: null,
        turnStartedAt: now,
        standoffEndedAt: now,
        turnDurationMs: applied?.turnDurationMs ?? TURN_DURATION_MS,
        pullsRemainingThisTurn: applied?.pullsRemainingThisTurn ?? 1,
        activeTurnBurningHand: Boolean(applied?.activeTurnBurningHand),
        activeTurnLeadBlock: Boolean(applied?.activeTurnLeadBlock),
        activeTurnShotClock: Boolean(applied?.activeTurnShotClock),
        activeTurnSpeedrunWager: Boolean(applied?.activeTurnSpeedrunWager),
        activeTurnSmokeScreen: Boolean(applied?.activeTurnSmokeScreen),
        activeTurnZoneCall:
          chosenRows && chosenRows.length > 0 ? null : applied?.activeTurnZoneCall ?? null,
        activeTurnRowCall:
          chosenRows && chosenRows.length > 0 ? null : prev.activeTurnRowCall ?? null,
        activeTurnRowCalls: chosenRows && chosenRows.length > 0 ? [...chosenRows] : null,
        pigeonLanding: applied?.pigeonLanding ?? prev.pigeonLanding ?? null,
        discoFever: applied?.discoFever ?? prev.discoFever ?? null,
        babyOilPuddle: applied?.babyOilPuddle ?? prev.babyOilPuddle ?? null,
        mirageBlock: nextMirages[0] ?? null,
        mirageBlocks: nextMirages,
        blocks: cloneBlocks(nextBlocks),
        lastStableBlocks: cloneBlocks(nextBlocks),
        abilityNotice:
          applied && pendingPunishment && activePlayer
            ? {
                id: now + Math.floor(Math.random() * 10000),
                powerUp: chosenRows && chosenRows.length > 0 ? 'RACEOFF' : pendingPunishment,
                actorName: activePlayer.name,
                summary:
                  chosenRows && chosenRows.length > 0
                    ? `${applied.summary} • Locked to Rows ${chosenRows.map((r) => `#${r + 1}`).join(' & ')}!`
                    : applied.summary,
                isSuper: Boolean(chosenRows && chosenRows.length > 0),
                createdAt: now,
              }
            : chosenPowerUp && chosenMeta
              ? {
                  id: now + Math.floor(Math.random() * 10000),
                  powerUp: chosenPowerUp,
                  actorName: rw.winnerName,
                  summary: `Won GunJenga Standoff & equipped ${chosenMeta.emoji} ${chosenMeta.name}!`,
                  isSuper: Boolean(chosenMeta.isSuper),
                  createdAt: now,
                }
              : prev.abilityNotice ?? null,
      };
    },
    []
  );

  const handleSelectGunJengaReward = useCallback(
    (powerUp: PowerUpType) => {
      if (mode === 'LOCAL') {
        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING' || !prev.gunJengaReward) return prev;
          return finalizeLocalGunJengaReward(prev, powerUp);
        });
        return;
      }
      void supabaseMultiplayer.selectGunJengaReward(powerUp);
    },
    [mode, finalizeLocalGunJengaReward]
  );

  const handleSelectRaceoffRows = useCallback(
    (rows: number[]) => {
      const cleanRows = Array.from(new Set(rows)).slice(0, 2).sort((a, b) => a - b);
      if (mode === 'LOCAL') {
        setLocalRoomState((prev) => {
          if (!prev || prev.status !== 'PLAYING' || !prev.gunJengaReward) return prev;
          const rw = prev.gunJengaReward;
          if (rw.mode !== 'RACEOFF_PUNISHMENT') return prev;
          const wheelDone = Date.now() >= rw.startedAt + rw.wheelDurationMs;
          if (wheelDone) {
            return finalizeLocalGunJengaReward(prev, null, cleanRows);
          }
          return {
            ...prev,
            gunJengaReward: { ...rw, winnerChosenRows: cleanRows },
          };
        });
        return;
      }
      void supabaseMultiplayer.selectRaceoffRows(cleanRows);
    },
    [mode, finalizeLocalGunJengaReward]
  );

  // In Local Mode, auto-finalize the 1v1 Duel Punishment Wheel, Raceoff Punishment (once winner picks 2 rows or bot auto-picks), or bot GunJenga FFA reward
  useEffect(() => {
    if (
      mode !== 'LOCAL' ||
      !localRoomState ||
      localRoomState.status !== 'PLAYING' ||
      !localRoomState.gunJengaReward
    ) {
      return;
    }
    const rw = localRoomState.gunJengaReward;
    if (rw.mode === 'DUEL_PUNISHMENT') {
      const remaining = Math.max(0, rw.startedAt + rw.wheelDurationMs + 200 - Date.now());
      const tId = window.setTimeout(() => {
        setLocalRoomState((prev) => {
          if (!prev || !prev.gunJengaReward || prev.gunJengaReward.id !== rw.id) return prev;
          return finalizeLocalGunJengaReward(prev, null);
        });
      }, remaining);
      return () => window.clearTimeout(tId);
    }

    if (rw.mode === 'RACEOFF_PUNISHMENT') {
      const winnerObj = localRoomState.players.find((p) => p.id === rw.winnerId);
      const remaining = Math.max(0, rw.startedAt + rw.wheelDurationMs + 250 - Date.now());
      // If winner already picked their 2 rows, finalize as soon as the wheel finishes spinning!
      if (rw.winnerChosenRows && rw.winnerChosenRows.length > 0) {
        const tId = window.setTimeout(() => {
          setLocalRoomState((prev) => {
            if (!prev || !prev.gunJengaReward || prev.gunJengaReward.id !== rw.id) return prev;
            return finalizeLocalGunJengaReward(prev, null);
          });
        }, remaining);
        return () => window.clearTimeout(tId);
      }
      // If an AI Bot won Raceoff, automatically pick 2 tricky selectable rows!
      if (winnerObj?.isBot) {
        const tId = window.setTimeout(() => {
          const pool = rw.selectableRows ?? getSelectableRowCallLayers(localRoomState.blocks);
          const sorted = [...pool].sort((a, b) => a - b);
          const pick =
            sorted.length >= 2
              ? [sorted[0], sorted[Math.floor(sorted.length * 0.5)]]
              : sorted.slice(0, 2);
          setLocalRoomState((prev) => {
            if (!prev || !prev.gunJengaReward || prev.gunJengaReward.id !== rw.id) return prev;
            return finalizeLocalGunJengaReward(prev, null, pick);
          });
        }, remaining + 450);
        return () => window.clearTimeout(tId);
      }
      return;
    }

    const winnerObj = localRoomState.players.find((p) => p.id === rw.winnerId);
    if (!winnerObj?.isBot) return;

    const remaining = Math.max(0, rw.startedAt + rw.wheelDurationMs + 950 - Date.now());
    const tId = window.setTimeout(() => {
      const botPick = chooseSmartBotGunJengaReward(
        rw.winnerCurrentPowerUp,
        winnerObj.botDifficulty ?? 'NORMAL'
      );
      setLocalRoomState((prev) => {
        if (!prev || !prev.gunJengaReward || prev.gunJengaReward.id !== rw.id) return prev;
        return finalizeLocalGunJengaReward(prev, botPick);
      });
    }, remaining);
    return () => window.clearTimeout(tId);
  }, [
    mode,
    localRoomState?.status,
    localRoomState?.gunJengaReward?.id,
    localRoomState?.gunJengaReward?.winnerChosenRows?.length,
    localRoomState?.currentTurnIndex,
    finalizeLocalGunJengaReward,
  ]);

  // Online GunJenga / Raceoff Reward Auto-Pick when an Online AI Bot wins (Host executes)
  useEffect(() => {
    if (
      mode !== 'ONLINE' ||
      !isPhysicsHost ||
      !onlineRoomState ||
      onlineRoomState.status !== 'PLAYING' ||
      !onlineRoomState.gunJengaReward
    ) {
      return;
    }
    const rw = onlineRoomState.gunJengaReward;
    const winnerObj = onlineRoomState.players.find((p) => p.id === rw.winnerId);
    if (!winnerObj?.isBot) return;

    if (rw.mode === 'RACEOFF_PUNISHMENT') {
      if (rw.winnerChosenRows && rw.winnerChosenRows.length > 0) return;
      const tId = window.setTimeout(() => {
        const pool = rw.selectableRows ?? getSelectableRowCallLayers(onlineRoomState.blocks);
        const sorted = [...pool].sort((a, b) => a - b);
        const pick =
          sorted.length >= 2
            ? [sorted[0], sorted[Math.floor(sorted.length * 0.5)]]
            : sorted.slice(0, 2);
        void supabaseMultiplayer.selectRaceoffRows(pick, true);
      }, 950);
      return () => window.clearTimeout(tId);
    }

    if (rw.winnerChosenPowerUp) return;
    const tId = window.setTimeout(() => {
      const botPick = chooseSmartBotGunJengaReward(
        rw.winnerCurrentPowerUp,
        winnerObj.botDifficulty ?? 'NORMAL'
      );
      void supabaseMultiplayer.selectGunJengaReward(botPick, true);
    }, 900);
    return () => window.clearTimeout(tId);
  }, [
    mode,
    isPhysicsHost,
    onlineRoomState?.status,
    onlineRoomState?.gunJengaReward?.id,
    onlineRoomState?.gunJengaReward?.winnerChosenPowerUp,
    onlineRoomState?.gunJengaReward?.winnerChosenRows?.length,
  ]);

  const handleStandoffOutroDone = useCallback(() => {
    setStandoffHud(null);
    standoffPosesRef.current.clear();
    standoffShotsRef.current.length = 0;
    standoffHitsRef.current.length = 0;
    standoffElimsRef.current.length = 0;
    if (mode === 'LOCAL') {
      setLocalRoomState((prev) => {
        if (!prev || prev.status !== 'PLAYING' || !prev.standoff) return prev;
        const st = prev.standoff;
        const now = Date.now();

        // 1-minute Standoff TIMEOUT Draw -> rift everyone out cleanly with NO punishment for anyone!
        if (st.reason === 'TIMEOUT') {
          return {
            ...prev,
            standoff: null,
            standoffEndedAt: now,
            turnStartedAt: now,
            abilityNotice: {
              id: now + Math.floor(Math.random() * 10000),
              powerUp: 'STANDOFF',
              actorName: 'Standoff',
              summary: '⏱️ 60s Time Limit! Both players rifted out — Draw, no punishment!',
              isSuper: false,
              createdAt: now,
            },
          };
        }

        // GunJenga FFA Standoff -> open Winner Power-Up Picker + Losers' Punishment Wheel!
        if (st.isFreeForAll) {
          const winnerId = st.winnerId ?? st.challengerId;
          const winnerPlayer = prev.players.find((p) => p.id === winnerId);
          const winnerName = st.winnerName ?? winnerPlayer?.name ?? 'Winner';
          const fighters =
            st.fighters && st.fighters.length >= 2
              ? st.fighters
              : [{ playerId: st.challengerId }, { playerId: st.opponentId }];
          const loserPunishments = rollGunJengaPunishments(
            fighters,
            winnerId,
            prev.blocks,
            getActiveMirageBlocks(prev)
          );
          const nextPlayers = prev.players.map((p) =>
            loserPunishments[p.id]
              ? { ...p, pendingGunJengaPunishment: loserPunishments[p.id] }
              : p
          );
          return {
            ...prev,
            players: nextPlayers,
            standoff: null,
            standoffEndedAt: now,
            turnStartedAt: now,
            gunJengaReward: {
              id: now + Math.floor(Math.random() * 10000),
              winnerId,
              winnerName,
              winnerCurrentPowerUp: winnerPlayer?.powerUp ?? null,
              winnerChosenPowerUp: null,
              loserPunishments,
              startedAt: now,
              wheelDurationMs: GUN_JENGA_WHEEL_DURATION_MS,
              wheelSpinNonce: now,
            },
          };
        }

        // Classic 1v1 Standoff Duel -> skip straight to loser's turn, strip their held ability, & spin the Punishment Wheel of bad abilities!
        const winnerId = st.winnerId ?? st.challengerId;
        const loserId = st.loserId ?? st.opponentId;
        const foundLoserIdx = prev.players.findIndex((p) => p.id === loserId);
        const targetTurnIndex = foundLoserIdx >= 0 ? foundLoserIdx : prev.currentTurnIndex;
        const skippedActivatorTurn = targetTurnIndex !== prev.currentTurnIndex;
        const winnerName = st.winnerName ?? 'Winner';
        const loserPlayer = prev.players.find((p) => p.id === loserId);
        const loserName = st.loserName ?? loserPlayer?.name ?? 'Loser';
        const lostPowerUp = loserPlayer?.powerUp ?? null;

        const loserPunishments = rollGunJengaPunishments(
          [{ playerId: loserId }],
          winnerId,
          prev.blocks,
          getActiveMirageBlocks(prev)
        );
        const rolledPunishment = loserPunishments[loserId] ?? 'BURNING_HAND';

        return {
          ...prev,
          players: prev.players.map((p) =>
            p.id === loserId
              ? {
                  ...p,
                  powerUp: null,
                  standoffPenaltyPulls: 0,
                  pendingGunJengaPunishment: rolledPunishment,
                }
              : p
          ),
          currentTurnIndex: targetTurnIndex,
          activeBlockId: null,
          pieceOnHandBlockId: null,
          burningBlock: null,
          standoff: null,
          turnDurationMs: TURN_DURATION_MS,
          turnStartedAt: now,
          standoffEndedAt: now,
          pullsRemainingThisTurn: 1,
          activeTurnNoPowerUpPickup: false,
          activeTurnShotClock: false,
          ...(skippedActivatorTurn
            ? {
                activeTurnLeadBlock: false,
                activeTurnTungstenBlock: false,
                activeTurnBurningHand: false,
                activeTurnInferno: false,
                activeTurnSpeedrunWager: false,
                activeTurnSmokeScreen: false,
                activeTurnZoneCall: null,
                activeTurnRowCall: null,
  activeTurnRowCalls: null,
                superglueArmed: false,
                bouncyCastleArmed: false,
                easyExtractActive: false,
                blinkPlaceArmed: false,
                divineIntervention: null,
                divineAscension: null,
              }
            : {}),
          gunJengaReward: {
            id: now + Math.floor(Math.random() * 10000),
            mode: 'DUEL_PUNISHMENT',
            winnerId,
            winnerName,
            loserId,
            loserName,
            lostPowerUp,
            winnerCurrentPowerUp: null,
            winnerChosenPowerUp: null,
            loserPunishments: { [loserId]: rolledPunishment },
            startedAt: now,
            wheelDurationMs: GUN_JENGA_WHEEL_DURATION_MS + 400,
            wheelSpinNonce: now,
          },
        };
      });
      return;
    }
    void supabaseMultiplayer.finishStandoff();
  }, [mode]);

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
        return;
      }
      if (!onlineRoomState) return;
      void supabaseMultiplayer.markBlockPooped(blockId);
    },
    [mode, onlineRoomState]
  );

  const handleEagleGrabBlock = useCallback(
    (blockId: number) => {
      if (mode === 'LOCAL') {
        setLocalRoomState((prev) => {
          if (!prev || (prev.status !== 'PLAYING' && prev.status !== 'SETTLING')) return prev;
          const target = prev.blocks.find((b) => b.id === blockId);
          if (!target || target.isRemoved) return prev;
          const removeBlock = (b: BlockState) =>
            b.id === blockId
              ? {
                  ...b,
                  isRemoved: true,
                  effect: null,
                  burnTurnsRemaining: null,
                  hasMysteryPowerUp: false,
                }
              : b;
          const now = Date.now();
          return {
            ...prev,
            blocks: prev.blocks.map(removeBlock),
            lastStableBlocks: prev.lastStableBlocks.map(removeBlock),
            abilityNotice: {
              id: now + Math.floor(Math.random() * 1000),
              powerUp: 'EAGLE_LANDING',
              actorName: 'Eagle',
              summary: `Snatched Block #${blockId + 1} straight off the top row and flew away!`,
              isSuper: true,
              createdAt: now,
            },
          };
        });
        soundEngine.playAbility('EAGLE_LANDING', false);
        return;
      }
      if (!onlineRoomState) return;
      void supabaseMultiplayer.eagleGrabBlock(blockId);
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
      (!isMyTurn && powerUpTargeting !== 'SMITE' && powerUpTargeting !== 'SUPER_SMITE') ||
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
      if (powerUpTargeting === 'ROW_CALL') {
        if (!activeRoomState || activeRoomState.status !== 'PLAYING') return;
        const clicked = activeRoomState.blocks.find((b) => b.id === blockId && !b.isRemoved);
        if (!clicked) return;
        const validRows = getSelectableRowCallLayers(activeRoomState.blocks);
        if (!validRows.includes(clicked.layer)) {
          soundEngine.playHover(false, 'WOOD');
          return;
        }
        handleApplyPowerUp(undefined, { rowCall: clicked.layer });
        return;
      }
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

  // Initialize persistent AI learning store (runs update-boundary evaluation & training automatically!)
  useEffect(() => {
    void initAiLearningSystem();
    return subscribeAiLearning(() => {
      setLiveAiSummary(getAiLearningSummary());
    });
  }, []);

  // Finalize & persist AI learning telemetry whenever ANY Local Match (Bot, Self-Play, or Human Pass & Play) concludes
  const lastRecordedBotGameOverRef = useRef<number>(-1);
  useEffect(() => {
    if (
      mode !== 'LOCAL' ||
      !localRoomState ||
      localRoomState.status !== 'GAME_OVER'
    ) {
      return;
    }
    const matchKey = localRoomState.towerRestoreVersion * 10000 + localRoomState.blocksMovedCount;
    if (lastRecordedBotGameOverRef.current === matchKey) return;
    lastRecordedBotGameOverRef.current = matchKey;
    recordBotMatchFinished(localRoomState);
    if (localRoomState.players.some((p) => p.isBot) && localRoomState.players.some((p) => !p.isBot)) {
      const winner = localRoomState.players.find((p) => p.id === localRoomState.winnerId);
      observeAdaptiveMatchResult(Boolean(winner?.isBot));
    }

    if (selfPlaySession) {
      setSelfPlaySession((prev) =>
        prev ? { ...prev, completedMatches: prev.completedMatches + 1 } : null
      );
    }
  }, [
    mode,
    localRoomState?.status,
    localRoomState?.towerRestoreVersion,
    localRoomState?.blocksMovedCount,
    Boolean(selfPlaySession),
  ]);

  // Sync per-turn mutated genome override during 6-AI Adaptive Evolutionary Training
  useEffect(() => {
    if (mode === 'LOCAL' && selfPlaySession?.evolutionMode && localRoomState) {
      setActiveEvolutionTurnIndex(localRoomState.currentTurnIndex);
    } else {
      setActiveEvolutionTurnIndex(null);
    }
  }, [mode, selfPlaySession?.evolutionMode, localRoomState?.currentTurnIndex]);

  const handleCancelAndTrainEvolution = useCallback(async () => {
    if (!selfPlaySession?.evolutionMode || selfPlaySession.evoSaving) return;
    setSelfPlaySession((prev) => (prev ? { ...prev, evoSaving: true, paused: true } : null));
    try {
      const payload = buildEvolutionCloudModelPayload(liveAiSummary.generation + 1);
      if (payload) {
        await applyAndUploadEvolvedModel(payload.model, payload.label, payload.notes);
      }
    } finally {
      stopEvolutionSession();
      setOpenLabOnLobbyReturn(true);
      handleExitToLobby();
    }
  }, [selfPlaySession?.evolutionMode, selfPlaySession?.evoSaving, liveAiSummary.generation, handleExitToLobby]);

  // Auto-Rematch loop (with optional Mode Rotation, 6-AI Evolution breeding, & Auto-Patch on Finish!) for AI Self-Play Training Lab
  useEffect(() => {
    if (
      mode !== 'LOCAL' ||
      !selfPlaySession ||
      selfPlaySession.paused ||
      !localRoomState ||
      localRoomState.status !== 'GAME_OVER'
    ) {
      return;
    }
    if (
      selfPlaySession.targetMatches > 0 &&
      selfPlaySession.completedMatches >= selfPlaySession.targetMatches
    ) {
      if (selfPlaySession.autoPatchOnFinish && !selfPlaySession.autoPatched) {
        setSelfPlaySession((prev) => (prev ? { ...prev, autoPatched: true } : null));
        void patchAndUpgradeAiModel({
          label: `Auto-Patch (${selfPlaySession.completedMatches} Self-Play matches)`,
          publishLive: false,
        }).then((res) => {
          setChatMessages((prev) => [
            ...prev.slice(-40),
            {
              id: `autopatch-${Date.now()}`,
              senderId: 'system',
              senderName: 'AI Training Lab',
              message: `🧬 Auto-Patched Gen #${res.prevGen} → Gen #${res.nextGen} (${res.totalMoves} moves · ${res.survivalRatePct}% survival)!`,
              emoji: '🧬',
              system: true,
              timestamp: Date.now(),
            },
          ]);
        });
      }
      return;
    }
    const delayMs =
      selfPlaySession.speed >= 5
        ? 450
        : selfPlaySession.speed >= 3
          ? 850
          : selfPlaySession.speed >= 2
            ? 1150
            : 1550;
    const tid = window.setTimeout(() => {
      if (selfPlaySession.evolutionMode) {
        const winnerIdx = Math.max(
          0,
          localRoomState.players.findIndex((p) => p.id === localRoomState.winnerId)
        );
        const nextEvo = advanceEvolutionWithWinner(winnerIdx);
        if (nextEvo) {
          setSelfPlaySession((prev) =>
            prev ? { ...prev, evoState: nextEvo } : null
          );
          const rotation: GamePresetMode[] = [
            'STANDARD',
            'SUPER_STACK',
            'GUN_JENGA',
            'HOT_TOWER',
            'BOUNCE_HOUSE',
          ];
          const nextPreset = selfPlaySession.rotateModes
            ? rotation[nextEvo.completedRounds % rotation.length]
            : (localRoomState.presetMode ?? 'STANDARD');
          const nextBots = nextEvo.competitors.map((c) => ({
            name: `${c.name} (${c.traitTag})`,
            difficulty: 'ADAPTIVE' as BotDifficulty,
          }));
          setChatMessages((prev) => [
            ...prev.slice(-40),
            {
              id: `evo-next-${Date.now()}`,
              senderId: 'system',
              senderName: '6-AI Evolution Arena',
              message: `🧬 ${nextEvo.lastWinnerSummary ?? `Starting Evo Round #${nextEvo.round}`}`,
              emoji: '🧬',
              system: true,
              timestamp: Date.now(),
            },
          ]);
          setLocalRoomState((prev) => {
            if (!prev) return prev;
            const fresh = createLocalRoomState(
              [],
              'ELIMINATION',
              nextPreset,
              prev.customConfig,
              prev.superPowerUpsEnabled !== false,
              null,
              nextBots
            );
            return {
              ...fresh,
              towerRestoreVersion: prev.towerRestoreVersion + 1,
            };
          });
          setMatchResetVersion((v) => v + 1);
          startNewBotMatchTelemetry();
        }
      } else if (selfPlaySession.rotateModes) {
        const rotation: GamePresetMode[] = [
          'STANDARD',
          'SUPER_STACK',
          'GUN_JENGA',
          'HOT_TOWER',
          'BOUNCE_HOUSE',
        ];
        const nextPreset = rotation[selfPlaySession.completedMatches % rotation.length];
        setLocalRoomState((prev) => {
          if (!prev) return prev;
          const allBots = prev.players.map((p) => ({
            name: p.name,
            difficulty: p.botDifficulty ?? 'HARD',
          }));
          const fresh = createLocalRoomState(
            [],
            'CLASSIC',
            nextPreset,
            prev.customConfig,
            prev.superPowerUpsEnabled !== false,
            null,
            allBots
          );
          return {
            ...fresh,
            towerRestoreVersion: prev.towerRestoreVersion + 1,
          };
        });
        setMatchResetVersion((v) => v + 1);
        startNewBotMatchTelemetry();
      } else {
        handleRematch();
      }
    }, delayMs);
    return () => window.clearTimeout(tid);
  }, [
    mode,
    selfPlaySession?.paused,
    selfPlaySession?.completedMatches,
    selfPlaySession?.targetMatches,
    selfPlaySession?.speed,
    selfPlaySession?.rotateModes,
    selfPlaySession?.autoPatchOnFinish,
    selfPlaySession?.autoPatched,
    localRoomState?.status,
    handleRematch,
  ]);

  // Capture Online Human vs Human Multiplayer moves, abilities, & match outcomes for AI training!
  const onlineAiTrackRef = useRef<{
    status: string;
    activeBlockId: number | null;
    blocksMovedCount: number;
    abilityNoticeId: number | null;
    lastElimAt: number | null;
    blocks: BlockState[];
  }>({
    status: 'WAITING',
    activeBlockId: null,
    blocksMovedCount: 0,
    abilityNoticeId: null,
    lastElimAt: null,
    blocks: [],
  });

  useEffect(() => {
    if (mode !== 'ONLINE' || !onlineRoomState) return;
    const prev = onlineAiTrackRef.current;
    const cur = onlineRoomState;

    // 1. Fresh online match started or rematched
    if (
      cur.status === 'PLAYING' &&
      cur.blocksMovedCount === 0 &&
      (prev.status === 'WAITING' || prev.status === 'GAME_OVER' || prev.blocksMovedCount > 0)
    ) {
      startNewBotMatchTelemetry();
    }

    // 2. Any online human player committed to pulling a block
    if (
      cur.status === 'PLAYING' &&
      cur.activeBlockId !== null &&
      prev.activeBlockId !== cur.activeBlockId &&
      cur.pieceOnHandBlockId !== cur.activeBlockId &&
      cur.raptureState?.blockId !== cur.activeBlockId &&
      cur.thisAintMine?.blockId !== cur.activeBlockId
    ) {
      const turnPlayer = cur.players[cur.currentTurnIndex];
      recordPendingPullMove({
        blocks: prev.blocks.length > 0 ? prev.blocks : cur.blocks,
        blockId: cur.activeBlockId,
        actorId: turnPlayer?.id,
        actorIsBot: Boolean(turnPlayer?.isBot),
        difficulty: 'HARD',
        wantsMysteryPowerUp: Boolean(!turnPlayer?.powerUp && cur.powerUpsEnabled !== false),
      });
      if (turnPlayer && !turnPlayer.isBot) {
        const refBlocks = prev.blocks.length > 0 ? prev.blocks : cur.blocks;
        const { highestLayer } = getHighestOccupiedLayer(refBlocks);
        observeHumanPull(refBlocks, cur.activeBlockId, highestLayer);
      }
    }

    // 3. Any online human player activated a power-up
    const notice = cur.abilityNotice;
    if (notice && notice.id !== prev.abilityNoticeId && cur.status === 'PLAYING') {
      const actor = cur.players.find((p) => p.name === notice.actorName);
      const turnPlayer = cur.players[cur.currentTurnIndex];
      const isOffTurn = Boolean(actor && turnPlayer && actor.id !== turnPlayer.id);
      const riskSummary = assessTowerRisk(cur.blocks);
      const actorIdResolved = actor?.id ?? turnPlayer?.id;
      const oppHasPowerUp = cur.players.some(
        (p) => p.id !== actorIdResolved && !p.eliminated && Boolean(p.powerUp)
      );
      recordBotAbilityActivation({
        actorId: actorIdResolved,
        actorIsBot: Boolean(actor?.isBot),
        powerUp: notice.powerUp,
        timing: isOffTurn
          ? 'OFF_TURN'
          : prev.activeBlockId !== null
            ? 'POST_COMMIT'
            : 'PRE_PULL',
        towerRisk: riskSummary.risk,
        highestLayer: riskSummary.highestLayer,
        singleBlockLayers: riskSummary.singleBlockLayers,
        opponentHasPowerUp: oppHasPowerUp,
        targetZone: cur.activeTurnZoneCall ?? undefined,
        targetRow: cur.activeTurnRowCall ?? undefined,
      });
      if (actor && !actor.isBot) {
        observeHumanAbilityUse(notice.powerUp);
      }
    }

    // 4. Online move settled cleanly!
    if (cur.blocksMovedCount > prev.blocksMovedCount && cur.status === 'PLAYING') {
      resolvePendingMoveOutcome(true);
      const prevTurnPlayer = prev.blocks.length > 0 ? cur.players[cur.currentTurnIndex] : null;
      if (prev.activeBlockId !== null && (!prevTurnPlayer || !prevTurnPlayer.isBot)) {
        const placedBlk = cur.blocks.find((b) => b.id === prev.activeBlockId);
        if (placedBlk) {
          observeHumanPlacement(placedBlk.position, placedBlk.quaternion);
        }
      }
    }

    // 5. Elimination collapse / timeout occurred mid-match
    if (
      cur.lastEliminatedAt &&
      cur.lastEliminatedAt !== prev.lastElimAt &&
      cur.status === 'PLAYING'
    ) {
      resolvePendingMoveOutcome(false);
    }

    // 6. Online match ended -> every client learns locally; Host uploads once to Supabase!
    if (cur.status === 'GAME_OVER' && prev.status !== 'GAME_OVER') {
      recordBotMatchFinished(cur, {
        source: 'ONLINE_HUMAN',
        uploadToCloud: isPhysicsHost,
      });
    }

    onlineAiTrackRef.current = {
      status: cur.status,
      activeBlockId: cur.activeBlockId,
      blocksMovedCount: cur.blocksMovedCount,
      abilityNoticeId: cur.abilityNotice?.id ?? null,
      lastElimAt: cur.lastEliminatedAt ?? null,
      blocks: cur.blocks,
    };
  }, [mode, onlineRoomState, isPhysicsHost]);

  // Local & Online (Host-authoritative) Bot Match: Pre-pull thinking + intelligent pre-pull ability execution
  const activeBotRoomRef = useRef<RoomState | null>(null);
  activeBotRoomRef.current = mode === 'LOCAL' ? localRoomState : onlineRoomState;
  const handleApplyPowerUpRef = useRef(handleApplyPowerUp);
  handleApplyPowerUpRef.current = handleApplyPowerUp;

  useEffect(() => {
    const botRoom = mode === 'LOCAL' ? localRoomState : onlineRoomState;
    if (!isBotTurn || !botRoom || botRoom.status !== 'PLAYING') {
      setBotReadyToMove(false);
      setBotHoveredBlockId(null);
      return;
    }
    const curBot = botRoom.players[botRoom.currentTurnIndex];
    if (!curBot?.isBot) {
      setBotReadyToMove(false);
      return;
    }
    // Wait while blocking cinematics (Law & Order, Karate Smash, Standoff, Reward Wheel) are running
    if (
      botRoom.lawAndOrder ||
      botRoom.karateSmash ||
      botRoom.standoff ||
      botRoom.gunJengaReward
    ) {
      setBotReadyToMove(false);
      return;
    }
    // Hot potato ("This ain't mine") -> react fast!
    if (botRoom.thisAintMine) {
      const fastId = window.setTimeout(() => setBotReadyToMove(true), 240);
      return () => window.clearTimeout(fastId);
    }

    setBotReadyToMove(false);
    const diff = curBot.botDifficulty ?? 'NORMAL';
    const profile = getBotProfile(diff);
    const urgentTurn =
      Boolean(botRoom.activeTurnSpeedrunWager) ||
      Boolean(botRoom.burningBlock);
    const spSpeed = mode === 'LOCAL' ? selfPlaySpeedRef.current : 1;
    const rawThinkMs = urgentTurn
      ? 260
      : Math.round(
          profile.thinkMinMs +
            Math.random() * Math.max(100, profile.thinkMaxMs - profile.thinkMinMs)
        );
    const thinkMs = spSpeed > 1 ? Math.max(110, Math.round(rawThinkMs / (spSpeed * 1.15))) : rawThinkMs;

    let postAbilityTimer: number | null = null;
    const thinkTimer = window.setTimeout(() => {
      const latest = activeBotRoomRef.current;
      if (!latest || latest.status !== 'PLAYING') return;
      const latestBot = latest.players[latest.currentTurnIndex];
      if (!latestBot?.isBot) return;

      if (
        latest.powerUpsEnabled !== false &&
        latest.activeBlockId === null &&
        latestBot.powerUp
      ) {
        const botArch = getBotArchetypeForPlayer(latestBot.id);
        const botRiskAppetite = computeDynamicRiskAppetite(latest, latestBot, botArch);
        const decision = decideBotPrePullAbility(latest, diff, botArch, botRiskAppetite);
        if (decision) {
          handleApplyPowerUpRef.current(decision.blockId, {
            actorPlayerId: latestBot.id,
            zoneCall: decision.zoneCall,
            rowCall: decision.rowCall,
            iceBlockIds: decision.iceBlockIds,
            standoffTargetId: decision.standoffTargetId,
            shimWedge: decision.shimWedge,
          });
          if (
            decision.powerUp !== 'STANDOFF' &&
            decision.powerUp !== 'KARATE_FLICK' &&
            decision.powerUp !== 'LAW_AND_ORDER' &&
            decision.powerUp !== 'PERFECT_ALIGNMENT'
          ) {
            postAbilityTimer = window.setTimeout(() => {
              setBotReadyToMove(true);
            }, 480);
          }
          return;
        }
      }
      setBotReadyToMove(true);
    }, thinkMs);

    return () => {
      window.clearTimeout(thinkTimer);
      if (postAbilityTimer !== null) window.clearTimeout(postAbilityTimer);
    };
  }, [
    mode,
    isBotTurn,
    activeRoomState?.status,
    activeRoomState?.currentTurnIndex,
    activeRoomState?.turnStartedAt,
    activeRoomState?.pullsRemainingThisTurn,
    activeRoomState?.towerRestoreVersion,
    Boolean(activeRoomState?.lawAndOrder),
    Boolean(activeRoomState?.karateSmash),
    Boolean(activeRoomState?.standoff),
    Boolean(activeRoomState?.gunJengaReward),
    activeRoomState?.thisAintMine?.id,
  ]);

  // Local & Online (Host-authoritative) Bot Match: Off-turn reactive ambush during an opponent's turn!
  useEffect(() => {
    const botRoom = mode === 'LOCAL' ? localRoomState : onlineRoomState;
    if (
      !isBotMatch ||
      !botRoom ||
      botRoom.status !== 'PLAYING' ||
      botRoom.powerUpsEnabled === false
    ) {
      return;
    }
    const activeTurnPlayer = botRoom.players[botRoom.currentTurnIndex];
    const ambushBot = botRoom.players.find(
      (p) => p.isBot && p.id !== activeTurnPlayer?.id && !p.eliminated && p.powerUp
    );
    if (!ambushBot) return;

    const interval = window.setInterval(() => {
      const latest = activeBotRoomRef.current;
      if (!latest || latest.status !== 'PLAYING') return;
      if (latest.standoff || latest.gunJengaReward || latest.lawAndOrder || latest.karateSmash) {
        return;
      }
      const curBot = latest.players.find((p) => p.id === ambushBot.id);
      if (!curBot?.powerUp) return;
      const checkKey = `${latest.turnStartedAt}-${curBot.id}-${curBot.powerUp}-${latest.activeBlockId ?? 'none'}`;
      if (botOffTurnCheckedKeyRef.current === checkKey) return;
      const minAmbushDelay = mode === 'LOCAL' && selfPlaySpeedRef.current > 1 ? 650 : 1800;
      const clockNow = mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();
      const elapsed = clockNow - latest.turnStartedAt;
      if (elapsed < minAmbushDelay) return;
      botOffTurnCheckedKeyRef.current = checkKey;

      const decision = decideBotOffTurnAbility(
        latest,
        curBot,
        curBot.botDifficulty ?? 'NORMAL',
        elapsed
      );
      if (decision) {
        handleApplyPowerUpRef.current(decision.blockId, {
          actorPlayerId: curBot.id,
        });
      }
    }, 550);

    return () => window.clearInterval(interval);
  }, [
    mode,
    isBotMatch,
    activeRoomState?.status,
    activeRoomState?.currentTurnIndex,
    activeRoomState?.turnStartedAt,
    activeRoomState?.powerUpsEnabled,
    activeRoomState?.players,
  ]);

  const handleBotClearedTower = useCallback((clearedBlockId: number) => {
    const latest = activeBotRoomRef.current;
    if (!latest || latest.status !== 'PLAYING') return;
    const curBot = latest.players[latest.currentTurnIndex];
    if (!curBot?.isBot || !curBot.powerUp) return;
    const decision = decideBotPostCommitAbility(
      { ...latest, activeBlockId: clearedBlockId },
      curBot.botDifficulty ?? 'NORMAL'
    );
    if (decision) {
      handleApplyPowerUpRef.current(decision.blockId ?? clearedBlockId, {
        actorPlayerId: curBot.id,
      });
    }
  }, []);

  const handleBotStuckCommitted = useCallback((_stuckBlockId: number, stuckMs: number) => {
    const latest = activeBotRoomRef.current;
    if (!latest || latest.status !== 'PLAYING') return;
    const curBot = latest.players[latest.currentTurnIndex];
    if (!curBot?.isBot) return;
    if (shouldBotUseReturnReceipt(latest, stuckMs, Date.now())) {
      handleApplyPowerUpRef.current(undefined, { actorPlayerId: curBot.id });
    }
  }, []);

  const showLobby = !activeRoomState || activeRoomState.status === 'WAITING';

  // Keep latest match state in a ref for lightweight 10-16fps replay sampling
  const replaySampleStateRef = useRef({
    activeRoomState,
    mode,
    botHoveredBlockId,
    remoteHoveredBlockId,
    loosestPingBlockId,
    effectiveActiveBlockId,
  });
  replaySampleStateRef.current = {
    activeRoomState,
    mode,
    botHoveredBlockId,
    remoteHoveredBlockId,
    loosestPingBlockId,
    effectiveActiveBlockId,
  };

  // Start / finish local match replay recording automatically
  // Note: Do NOT key on matchResetVersion — Elimination Tower increments matchResetVersion on
  // each mid-match elimination round, and we want ONE continuous replay of the entire match!
  useEffect(() => {
    if (selfPlaySession || activeReplay || !activeRoomState) {
      if (selfPlaySession && replayRecorder.isRecording()) {
        replayRecorder.discard();
        replaySessionKeyRef.current = null;
      }
      return;
    }

    if (activeRoomState.status === 'WAITING') {
      replaySessionKeyRef.current = null;
      return;
    }

    const sessionKey = `${mode}:${activeRoomState.roomId}`;
    if (
      activeRoomState.status === 'PLAYING' &&
      replaySessionKeyRef.current !== sessionKey
    ) {
      replaySessionKeyRef.current = sessionKey;
      const modeTag =
        mode === 'LOCAL'
          ? activeRoomState.players.some((p) => p.isBot)
            ? 'Bot Match'
            : 'Local'
          : 'Online';
      const presetTag = activeRoomState.presetMode || activeRoomState.rulesMode || 'Classic';
      replayRecorder.startSession({
        modeLabel: `${modeTag} · ${presetTag}`,
        players: activeRoomState.players,
      });
    } else if (activeRoomState.status === 'GAME_OVER' && replayRecorder.isRecording()) {
      const s = replaySampleStateRef.current;
      const rs = s.activeRoomState;
      const winnerName =
        activeRoomState.players.find((p) => p.id === activeRoomState.winnerId)?.name ?? null;
      if (rs) {
        const layers = getHighestOccupiedLayer(rs.blocks).highestLayer + 1;
        replayRecorder.sample({
          status: rs.status,
          players: rs.players,
          currentTurnIndex: rs.currentTurnIndex,
          turnTimeLeft: null,
          moveCount: rs.blocksMovedCount,
          layers,
          hoveredBlockId: null,
          activeBlockId: null,
          loosestPingBlockId: s.loosestPingBlockId,
          abilityBanner: rs.abilityNotice?.summary ?? null,
          abilityPowerUp: rs.abilityNotice?.powerUp ?? null,
          abilityNoticeId: rs.abilityNotice?.id ?? null,
          zoneCall: rs.activeTurnZoneCall ?? null,
          rowCall: rs.activeTurnRowCall ?? null,
          winnerName,
          lastEliminatedName:
            rs.players.find((p) => p.id === rs.lastEliminatedPlayerId)?.name ?? null,
          lastEliminatedAt: rs.lastEliminatedAt ?? null,
          blocks: rs.blocks,
          liveBlockTransforms: replayTransformsRef.current,
          standoffSnap: replayStandoffRef.current,
        });
      }
      void replayRecorder.finishAndSave(winnerName);
      // Allow a fresh replay to start if players click Rematch in the same room!
      replaySessionKeyRef.current = null;
    }
  }, [
    activeRoomState?.status,
    activeRoomState?.roomId,
    activeRoomState?.winnerId,
    mode,
    selfPlaySession,
    activeReplay,
  ]);

  // Periodic frame sampler for active replay recording
  useEffect(() => {
    if (showLobby || selfPlaySession || activeReplay) return;
    const tid = window.setInterval(() => {
      if (!replayRecorder.isRecording()) return;
      const s = replaySampleStateRef.current;
      const rs = s.activeRoomState;
      if (!rs || rs.status === 'WAITING') return;
      const layers = getHighestOccupiedLayer(rs.blocks).highestLayer + 1;
      const turnLeft =
        rs.status === 'PLAYING' && rs.turnDurationMs > 0
          ? Math.max(0, (rs.turnStartedAt + rs.turnDurationMs - Date.now()) / 1000)
          : null;
      const winnerName =
        rs.players.find((p) => p.id === rs.winnerId)?.name ?? null;
      const curPlayer = rs.players[rs.currentTurnIndex];
      const hovered =
        curPlayer?.isBot
          ? s.botHoveredBlockId
          : s.mode === 'ONLINE'
            ? (localHoveredBlockIdRef.current ?? s.remoteHoveredBlockId)
            : localHoveredBlockIdRef.current;
      replayRecorder.sample({
        status: rs.status,
        players: rs.players,
        currentTurnIndex: rs.currentTurnIndex,
        turnTimeLeft: turnLeft,
        moveCount: rs.blocksMovedCount,
        layers,
        hoveredBlockId: hovered,
        activeBlockId: s.effectiveActiveBlockId,
        loosestPingBlockId: s.loosestPingBlockId,
        abilityBanner: rs.abilityNotice?.summary ?? null,
        abilityPowerUp: rs.abilityNotice?.powerUp ?? null,
        abilityNoticeId: rs.abilityNotice?.id ?? null,
        zoneCall: rs.activeTurnZoneCall ?? null,
        rowCall: rs.activeTurnRowCall ?? null,
        winnerName,
        lastEliminatedName:
          rs.players.find((p) => p.id === rs.lastEliminatedPlayerId)?.name ?? null,
        lastEliminatedAt: rs.lastEliminatedAt ?? null,
        blocks: rs.blocks,
        liveBlockTransforms: replayTransformsRef.current,
        standoffSnap: rs.standoff ? replayStandoffRef.current : null,
      });
    }, 70);
    return () => window.clearInterval(tid);
  }, [showLobby, selfPlaySession, activeReplay]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-stone-950">
      {!activeReplay && (
        <Canvas
          shadows="soft"
          dpr={[1, 1.5]}
          gl={{
            stencil: true,
            antialias: true,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.06,
          }}
          camera={{ position: [11.5, 10.5, 11.5], fov: 44, near: 0.1, far: 320 }}
          onPointerDown={() => soundEngine.unlock()}
        >
        <Suspense fallback={null}>
          {activeRoomState?.raceoff && activeRoomState.status === 'PLAYING' ? (
            (() => {
              const gfx = getGraphicsFlags(getGraphicsQuality());
              return (
                <>
                  <Environment resolution={128} frames={1}>
                    <Lightformer
                      form="circle"
                      intensity={3.0}
                      color="#fff3d6"
                      position={[50, 75, 45]}
                      scale={36}
                    />
                    <Lightformer
                      form="ring"
                      intensity={1.4}
                      color="#93c5fd"
                      position={[0, 48, 0]}
                      rotation={[Math.PI / 2, 0, 0]}
                      scale={90}
                    />
                    <Lightformer
                      form="rect"
                      intensity={1.1}
                      color="#fbcfe8"
                      position={[-60, 22, -55]}
                      scale={[50, 22, 1]}
                    />
                  </Environment>
                  <PostProcessingPipeline hdrBloom={gfx.hdrBloom} motionBlur={gfx.motionBlur} />
                  <RaceoffArena3D
                    raceoff={activeRoomState.raceoff}
                    mode={mode}
                    myPlayerId={myPlayerId}
                    isAuthority={mode === 'LOCAL' || isPhysicsHost}
                    remotePosesRef={raceoffPosesRef}
                    spectatorMode={raceoffSpecMode}
                    spectatorTargetId={raceoffSpecTargetId}
                    onLocalLoaded={handleRaceoffLocalLoaded}
                    onBroadcastPose={(pose) => supabaseMultiplayer.sendRaceoffPose(pose)}
                    onReportFinish={handleRaceoffReportFinish}
                    onRaceTimeout={handleRaceoffTimeout}
                    onHudUpdate={setRaceoffHud}
                  />
                </>
              );
            })()
          ) : (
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
            activeRowCall={getEffectiveRowCallConstraint(
              activeRoomState?.activeTurnRowCall,
              activeRoomState?.activeTurnRowCalls
            )}
            loosestPingBlockId={effectiveLoosestPingBlockId}
            shimWedges={activeRoomState?.shimWedges ?? []}
            pigeonLanding={activeRoomState?.pigeonLanding ?? null}
            mirageHellMist={activeRoomState?.mirageHellMist ?? null}
            discoFeverActive={discoFeverActive}
            babyOilPuddle={activeRoomState?.babyOilPuddle ?? null}
            isSettlingPaused={Boolean(
              activeRoomState?.status === 'SETTLING' && activeRoomState.settlingStartedAt === null
            )}
            raptureState={activeRoomState?.raptureState ?? null}
            divineInterventionArmed={Boolean(activeRoomState?.divineIntervention)}
            divineProtectionActive={Boolean(
              activeRoomState?.divineIntervention?.persistentForTurn
            )}
            divineAscension={activeRoomState?.divineAscension ?? null}
            smiteEffect={activeRoomState?.smiteEffect ?? null}
            karateSmash={activeRoomState?.karateSmash ?? null}
            lawAndOrder={activeRoomState?.lawAndOrder ?? null}
            standoff={activeRoomState?.standoff ?? null}
            standoffSensitivity={standoffSensitivity}
            isLocalMode={mode === 'LOCAL'}
            isBotTurn={isBotTurn}
            isBotSettling={Boolean(
              activeBotPlayer &&
                activeRoomState?.status === 'SETTLING' &&
                (mode === 'LOCAL' || isPhysicsHost)
            )}
            botFighterIds={
              activeRoomState?.players.filter((p) => p.isBot).map((p) => p.id) ?? []
            }
            botDifficulty={activeBotPlayer?.botDifficulty ?? 'NORMAL'}
            botArchetype={getBotArchetypeForPlayer(activeBotPlayer?.id)}
            botRiskAppetite={
              activeBotPlayer && activeRoomState
                ? computeDynamicRiskAppetite(
                    activeRoomState,
                    activeBotPlayer,
                    getBotArchetypeForPlayer(activeBotPlayer.id)
                  )
                : 0.45
            }
            botReadyToMove={botReadyToMove}
            botWantsMysteryPowerUp={Boolean(
              activeBotPlayer &&
                !activeBotPlayer.powerUp &&
                activeRoomState?.powerUpsEnabled !== false &&
                !activeRoomState?.activeTurnNoPowerUpPickup
            )}
            botSpeedMultiplier={selfPlaySession?.speed ?? 1}
            speedrunUrgent={Boolean(activeRoomState?.activeTurnSpeedrunWager)}
            onBotHoverBlock={setBotHoveredBlockId}
            onBotClearedTower={handleBotClearedTower}
            onBotStuckCommitted={handleBotStuckCommitted}
            standoffPosesRef={standoffPosesRef}
            standoffShotsRef={standoffShotsRef}
            standoffHitsRef={standoffHitsRef}
            standoffElimsRef={standoffElimsRef}
            onSendStandoffPose={(pose) => supabaseMultiplayer.sendStandoffPose(pose)}
            onSendStandoffShot={(shot) => supabaseMultiplayer.sendStandoffShot(shot)}
            onSendStandoffHit={(hit) => supabaseMultiplayer.sendStandoffHit(hit)}
            onSendStandoffElim={(elim) => supabaseMultiplayer.sendStandoffElim(elim)}
            onStandoffHudUpdate={setStandoffHud}
            onStandoffResolve={handleStandoffResolve}
            onStandoffOutroDone={handleStandoffOutroDone}
            replayTransformsRef={replayTransformsRef}
            replayStandoffRef={replayStandoffRef}
            thisAintMine={activeRoomState?.thisAintMine ?? null}
            mirageBlocks={getActiveMirageBlocks(activeRoomState)}
            remoteHoveredBlockId={mode === 'LOCAL' ? botHoveredBlockId : remoteHoveredBlockId}
            remoteGrabbedBlockId={
              mode === 'LOCAL' && isBotTurn
                ? effectiveActiveBlockId
                : remoteGrabbedBlockId
            }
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
            onEagleGrabBlock={handleEagleGrabBlock}
            onHeavenlyDisallow={handleHeavenlyDisallow}
            onInfernoDisallow={handleInfernoDisallow}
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
          )}
        </Suspense>
        </Canvas>
      )}

      {showLobby && !activeReplay && (
        <Lobby
          roomState={onlineRoomState}
          mySocketId={mySocketId}
          connected={connected}
          supabaseConfig={supabaseConfig}
          initialRoomCode={initialRoomCode}
          errorMessage={lobbyError}
          serverRequiredUpdate={serverRequiredUpdate}
          muted={muted}
          standoffSensitivity={standoffSensitivity}
          onChangeStandoffSensitivity={handleChangeStandoffSensitivity}
          onToggleMute={handleToggleMute}
          onSaveSupabaseConfig={handleSaveSupabaseConfig}
          onSetOnlineGameMode={handleSetOnlineGameMode}
          onSetOnlineCustomConfig={handleSetOnlineCustomConfig}
          onSetOnlineSuperPowerUpsEnabled={handleSetOnlineSuperPowerUpsEnabled}
          onCreateOnlineRoom={handleCreateOnlineRoom}
          onJoinOnlineRoom={handleJoinOnlineRoom}
          onAddOnlineBot={(diff) => void supabaseMultiplayer.addBotPlayer(diff)}
          onRemoveOnlineBot={(botId) => void supabaseMultiplayer.removeBotPlayer(botId)}
          onStartOnlineGame={handleStartOnlineGame}
          onStartLocalGame={handleStartLocalGame}
          onStartSelfPlayTraining={handleStartSelfPlayTraining}
          initialOpenTrainingLab={openLabOnLobbyReturn}
          onLeaveOnlineRoom={handleLeaveOnlineRoom}
          onClearError={() => setLobbyError(null)}
          onOpenSettings={handleOpenSettings}
        />
      )}

      {/* Floating Live AI Self-Play / 6-AI Evolutionary Training Lab Control Banner */}
      {selfPlaySession && activeRoomState && !showLobby && (
        <div
          className={`pointer-events-auto fixed bottom-5 left-4 z-50 w-80 rounded-2xl border bg-stone-950/92 p-3 text-xs text-stone-200 shadow-2xl backdrop-blur-md ${
            selfPlaySession.evolutionMode
              ? 'border-fuchsia-400/60 shadow-fuchsia-500/20'
              : 'border-cyan-400/55 shadow-cyan-500/15'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className={`flex items-center gap-1.5 font-extrabold ${
                selfPlaySession.evolutionMode ? 'text-fuchsia-300' : 'text-cyan-300'
              }`}
            >
              <span
                className={`h-2 w-2 animate-pulse rounded-full ${
                  selfPlaySession.evolutionMode ? 'bg-fuchsia-400' : 'bg-cyan-400'
                }`}
              />
              <span>
                {selfPlaySession.evolutionMode
                  ? '🧬 6-AI EVOLUTION ARENA'
                  : '🧬 AI SELF-PLAY LAB'}
              </span>
            </div>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                selfPlaySession.evolutionMode
                  ? 'bg-fuchsia-500/20 text-fuchsia-200'
                  : 'bg-cyan-500/20 text-cyan-200'
              }`}
            >
              {selfPlaySession.evolutionMode
                ? `Round #${selfPlaySession.evoState?.round ?? 1}`
                : `Gen #${liveAiSummary.generation}`}
            </span>
          </div>

          {selfPlaySession.evolutionMode && selfPlaySession.evoState && (
            <div className="mt-1.5 rounded-xl border border-fuchsia-500/25 bg-fuchsia-950/35 px-2.5 py-1.5 text-[11px] space-y-0.5">
              <div className="flex items-center justify-between">
                <span className="text-fuchsia-200/80">Current Best:</span>
                <span className="font-bold text-amber-200 truncate max-w-[175px]">
                  👑 {selfPlaySession.evoState.championLabel}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-stone-300">
                <span>
                  Alive:{' '}
                  <strong className="text-emerald-300">
                    {activeRoomState.players.filter((p) => !p.eliminated).length}/6
                  </strong>
                </span>
                <span>
                  Generations Evolved:{' '}
                  <strong className="text-fuchsia-200">
                    {selfPlaySession.evoState.completedRounds}
                  </strong>
                </span>
              </div>
            </div>
          )}

          <div className="mt-1.5 flex items-center justify-between text-[11px] text-stone-300">
            <span>
              Matches:{' '}
              <strong className="text-white">
                {selfPlaySession.completedMatches}
                {selfPlaySession.targetMatches > 0
                  ? ` / ${selfPlaySession.targetMatches}`
                  : ' (∞)'}
              </strong>
            </span>
            <span>
              Moves:{' '}
              <strong className="text-emerald-300">
                +{Math.max(0, liveAiSummary.totalMovesLearned - selfPlaySession.sessionStartMoves)}
              </strong>{' '}
              <span className="text-stone-400">({liveAiSummary.totalMovesLearned})</span>
            </span>
          </div>

          {selfPlaySession.evolutionMode && (
            <button
              type="button"
              disabled={Boolean(selfPlaySession.evoSaving)}
              onClick={() => void handleCancelAndTrainEvolution()}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-500 via-purple-500 to-emerald-400 px-3 py-2 text-xs font-black text-white shadow-lg shadow-fuchsia-500/25 transition hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              <span>
                {selfPlaySession.evoSaving
                  ? '⏳ Saving Best AI to Cloud...'
                  : '🧬 Cancel and Train (Upload Best AI)'}
              </span>
            </button>
          )}

          <div className="mt-2 flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1">
              {([1, 2, 3, 5] as const).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() =>
                    setSelfPlaySession((prev) => (prev ? { ...prev, speed: sp } : null))
                  }
                  className={`rounded-lg border px-2 py-1 font-mono text-[10.5px] font-bold transition cursor-pointer ${
                    selfPlaySession.speed === sp
                      ? 'border-cyan-400 bg-cyan-500/30 text-cyan-100'
                      : 'border-stone-700 bg-stone-900 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {sp}×
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setSelfPlaySession((prev) =>
                    prev ? { ...prev, paused: !prev.paused } : null
                  )
                }
                className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-[10.5px] font-semibold text-amber-200 hover:border-amber-400/50 cursor-pointer"
              >
                {selfPlaySession.paused ? '▶ Auto' : '⏸ Pause'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenLabOnLobbyReturn(true);
                  handleExitToLobby();
                }}
                className="rounded-lg border border-rose-500/50 bg-rose-950/70 px-2 py-1 text-[10.5px] font-bold text-rose-200 hover:bg-rose-900/80 cursor-pointer"
              >
                ⏹ {selfPlaySession.evolutionMode ? 'Discard' : 'Lab'}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeRoomState?.standoff &&
        activeRoomState.status === 'PLAYING' &&
        standoffHud && (
          <StandoffHUD
            snapshot={standoffHud}
            isLocalMode={mode === 'LOCAL'}
            mouseSensitivity={standoffSensitivity}
            onChangeMouseSensitivity={handleChangeStandoffSensitivity}
          />
        )}

      {activeRoomState?.raceoff &&
        activeRoomState.status === 'PLAYING' &&
        raceoffHud && (
          <RaceoffHUD
            snapshot={raceoffHud}
            onChangeSpectatorView={(m, id) => {
              setRaceoffSpecMode(m);
              setRaceoffSpecTargetId(id);
            }}
          />
        )}

      {activeRoomState?.gunJengaReward &&
        activeRoomState.status === 'PLAYING' && (
          <GunJengaPostStandoffModal
            reward={activeRoomState.gunJengaReward}
            players={activeRoomState.players}
            myPlayerId={myPlayerId}
            nowMs={mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now()}
            onSelectPowerUp={handleSelectGunJengaReward}
            onSelectRaceoffRows={handleSelectRaceoffRows}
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
          standoffSensitivity={standoffSensitivity}
          onChangeStandoffSensitivity={handleChangeStandoffSensitivity}
          powerUpTargeting={powerUpTargeting}
          selectedIceBlockIds={selectedIceBlockIds}
          loosestPingActive={effectiveLoosestPingBlockId !== null}
          floatingBlockId={floatingBlockId}
          dramaticBanner={activeDramaticBanner}
          onSelectZoneCall={handleSelectZoneCall}
          onSelectStandoffTarget={handleSelectStandoffTarget}
          onTogglePowerUpTargeting={() => {
            const activePlayer = activeRoomState.players[activeRoomState.currentTurnIndex];
            const myPlayer =
              mode === 'LOCAL'
                ? isBotMatch
                  ? activeRoomState.players.find((p) => !p.isBot) ?? activePlayer
                  : activePlayer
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
            const canUseOpponentTurnOnly =
              (mode === 'ONLINE' || isBotMatch) && !isMyTurn;
            const canUseOffTurn =
              pw === 'PIGEON_LANDING' ||
              pw === 'EAGLE_LANDING' ||
              pw === 'DISCO_FEVER' ||
              pw === 'DIVINE_INTERVENTION' ||
              pw === 'DIVINE_PROTECTION' ||
              pw === 'SMITE' ||
              pw === 'SUPER_SMITE' ||
              ((pw === 'BABY_OIL' || pw === 'DIDDY_PARTY') && canUseOpponentTurnOnly);
            if (!isMyTurn && !canUseOffTurn) {
              setPowerUpTargeting(null);
              setSelectedIceBlockIds([]);
              return;
            }
            if ((pw === 'BABY_OIL' || pw === 'DIDDY_PARTY') && !canUseOpponentTurnOnly) {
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
                pw === 'PERFECT_ALIGNMENT' ||
                pw === 'STANDOFF' ||
                pw === 'RACEOFF' ||
                ((pw === 'DIVINE_INTERVENTION' || pw === 'DIVINE_PROTECTION') && isMyTurn)) &&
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
          onOpenSettings={() => handleOpenSettings('GENERAL')}
          onToggleEmoteMute={handleToggleEmoteMute}
          onResetCamera={() => setCameraResetTrigger((v) => v + 1)}
          onSendChat={handleSendChat}
          onRematch={handleRematch}
          onExitToLobby={handleExitToLobby}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        standoffSensitivity={standoffSensitivity}
        onChangeStandoffSensitivity={handleChangeStandoffSensitivity}
        supabaseConfig={supabaseConfig}
        onSaveSupabaseConfig={handleSaveSupabaseConfig}
        onWatchReplay={(id) => void handleWatchReplay(id)}
        inActiveMatch={!showLobby}
      />

      {activeReplay && (
        <ReplayViewer
          replay={activeReplay}
          onExit={() => setActiveReplay(null)}
        />
      )}
    </div>
  );
}
