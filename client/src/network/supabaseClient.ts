import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { customAlphabet, nanoid } from 'nanoid';
import { GlobalSoundEvent, soundEngine } from '../audio/soundEngine';
import {
  APP_VERSION,
  compareSemver,
  getCurrentAppVersion,
} from '../utils/updater';
import {
  advanceBurningBlocksOnTurn,
  AbilityNoticeState,
  applyLawAndOrderMovesToBlocks,
  BABY_OIL_ROUNDS,
  BlockState,
  BotDifficulty,
  BURN_DURATION_MS,
  BURN_MAX_TURNS,
  ChatMessage,
  clearAllPowerUpsOnBlocks,
  cloneBlocks,
  applyGunJengaPunishmentToTurn,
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
  Player,
  POWER_UP_META,
  PowerUpType,
  Quat,
  RemoteCoopDragPayload,
  rollGroupEffortRound,
  rollGunJengaPunishments,
  RoomState,
  sanitizeStableBlocks,
  SETTLING_DURATION_MS,
  ShimWedgeState,
  SHOT_CLOCK_TURN_DURATION_MS,
  SMITE_PROTECTION_DURATION_MS,
  RACEOFF_COUNTDOWN_MS,
  RACEOFF_INTRO_MS,
  RACEOFF_LOAD_TIMEOUT_MS,
  RACEOFF_OUTRO_MS,
  RaceoffFinishPayload,
  RaceoffPosePayload,
  RaceoffRacer,
  RaceoffReadyPayload,
  SPEEDRUN_WAGER_DURATION_MS,
  STANDOFF_FIGHTER_PALETTE,
  StandoffElimPayload,
  StandoffHitPayload,
  StandoffPosePayload,
  StandoffShotPayload,
  SUPER_STACK_POWER_UPS,
  SuperPullNoticeState,
  THIS_AINT_MINE_DURATION_MS,
  TURN_DURATION_MS,
  Vec3,
  ZoneCallTarget,
} from '../types';

const CLEAR_TURN_ABILITIES = {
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
  raceoff: null,
  standoffEndedAt: null,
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

function getEffectiveSpawnRate(state: RoomState): number {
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

function getEffectivePowerUpPool(state: RoomState): readonly PowerUpType[] | undefined {
  if (state.presetMode === 'GROUP_EFFORT') {
    return GROUP_EFFORT_HELPFUL_POWER_UPS;
  }
  if (state.presetMode === 'SUPER_STACK') {
    return SUPER_STACK_POWER_UPS;
  }
  if (state.presetMode === 'CUSTOM') {
    return state.customConfig?.enabledPowerUps ?? [];
  }
  return undefined;
}

function isPowerUpsActiveInRoom(state: RoomState): boolean {
  const preset = state.presetMode ?? (state.powerUpsEnabled === false ? 'CLASSIC' : 'STANDARD');
  if (preset === 'CLASSIC' || preset === 'HOT_TOWER' || preset === 'BOUNCE_HOUSE') return false;
  if (preset === 'GROUP_EFFORT' || preset === 'SUPER_STACK' || preset === 'GUN_JENGA') return true;
  if (preset === 'CUSTOM') {
    return (state.customConfig?.enabledPowerUps?.length ?? 0) > 0;
  }
  return state.powerUpsEnabled !== false;
}

const STORAGE_URL_KEY = 'jenga_supabase_url';
const STORAGE_ANON_KEY = 'jenga_supabase_anon_key';
const SESSION_CLIENT_ID_KEY = 'jenga_client_id';
const MAX_PLAYERS_PER_ROOM = 6;
const DISCONNECT_GRACE_MS = 12_000;

const generateRoomCode = customAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 6);

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  isConfigured: boolean;
  isCustomServer: boolean;
}

export interface SupabaseRoomCallbacks {
  onConnectionChange: (connected: boolean) => void;
  onClientIdChange: (clientId: string) => void;
  onRoomState: (state: RoomState) => void;
  onPhysicsState: (blocks: CompactBlockTuple[]) => void;
  onBlockHovered: (payload: { blockId: number | null; playerId: string }) => void;
  onBlockGrabbed: (payload: { blockId: number; playerId: string; committed: boolean }) => void;
  onCoopDrag?: (payload: RemoteCoopDragPayload) => void;
  onCoopPlaceRequest?: (payload: CoopPlaceRequestPayload) => void;
  onStandoffPose?: (payload: StandoffPosePayload) => void;
  onStandoffShot?: (payload: StandoffShotPayload) => void;
  onStandoffHit?: (payload: StandoffHitPayload) => void;
  onStandoffElim?: (payload: StandoffElimPayload) => void;
  onRaceoffPose?: (payload: RaceoffPosePayload) => void;
  onSoundEvent: (event: GlobalSoundEvent) => void;
  onChatMessage: (message: ChatMessage) => void;
  onDramaticBanner?: (banner: DramaticBannerState) => void;
  onError: (message: string) => void;
  onUpdateRequired?: (info: { minVersion: string; currentVersion: string }) => void;
}

function getOrCreateClientId(): string {
  if (typeof window !== 'undefined') {
    try {
      const existing = window.sessionStorage.getItem(SESSION_CLIENT_ID_KEY);
      if (existing && existing.trim().length > 0) {
        return existing;
      }
      const fresh = `player-${nanoid(10)}`;
      window.sessionStorage.setItem(SESSION_CLIENT_ID_KEY, fresh);
      return fresh;
    } catch {
      // Fallback if sessionStorage is unavailable
    }
  }
  return `player-${nanoid(10)}`;
}

export function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const DEFAULT_SUPABASE_URL = normalizeSupabaseUrl(
  typeof import.meta.env.VITE_SUPABASE_URL === 'string'
    ? import.meta.env.VITE_SUPABASE_URL
    : ''
);

export function isCustomSupabaseUrl(url: string): boolean {
  const normalized = normalizeSupabaseUrl(url);
  if (!normalized || !DEFAULT_SUPABASE_URL) return false;
  return normalized.toLowerCase() !== DEFAULT_SUPABASE_URL.toLowerCase();
}

export function loadSupabaseConfig(): SupabaseConfig {
  let storedUrl = '';
  let storedKey = '';

  if (typeof window !== 'undefined') {
    try {
      storedUrl = window.localStorage.getItem(STORAGE_URL_KEY) ?? '';
      storedKey = window.localStorage.getItem(STORAGE_ANON_KEY) ?? '';
    } catch {
      // Ignore storage access restrictions
    }
  }

  const envUrl =
    typeof import.meta.env.VITE_SUPABASE_URL === 'string'
      ? import.meta.env.VITE_SUPABASE_URL
      : '';
  const envKey =
    typeof import.meta.env.VITE_SUPABASE_ANON_KEY === 'string'
      ? import.meta.env.VITE_SUPABASE_ANON_KEY
      : '';

  const url = normalizeSupabaseUrl(storedUrl || envUrl);
  const anonKey = (storedKey || envKey).trim();
  const isConfigured = /^https?:\/\/.+/.test(url) && anonKey.length > 16;
  const isCustomServer = isConfigured && isCustomSupabaseUrl(url);

  return { url, anonKey, isConfigured, isCustomServer };
}

export function saveSupabaseConfig(rawUrl: string, rawAnonKey: string): SupabaseConfig {
  const url = normalizeSupabaseUrl(rawUrl);
  const anonKey = rawAnonKey.trim();

  if (typeof window !== 'undefined') {
    try {
      if (url) {
        window.localStorage.setItem(STORAGE_URL_KEY, url);
      } else {
        window.localStorage.removeItem(STORAGE_URL_KEY);
      }
      if (anonKey) {
        window.localStorage.setItem(STORAGE_ANON_KEY, anonKey);
      } else {
        window.localStorage.removeItem(STORAGE_ANON_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (!url && !anonKey) {
    return loadSupabaseConfig();
  }

  const isConfigured = /^https?:\/\/.+/.test(url) && anonKey.length > 16;
  return {
    url,
    anonKey,
    isConfigured,
    isCustomServer: isConfigured && isCustomSupabaseUrl(url),
  };
}

function sanitizePlayerName(rawName: string): string {
  const trimmed = rawName.trim().slice(0, 20);
  return trimmed.length > 0 ? trimmed : 'Player';
}

interface RoomRow {
  room_id: string;
  status: string;
  state: RoomState;
  updated_at: string;
}

class SupabaseRoomController {
  private client: SupabaseClient | null = null;
  private config: SupabaseConfig = loadSupabaseConfig();
  private clientId: string = getOrCreateClientId();
  private clientVersion: string = APP_VERSION;
  private channel: RealtimeChannel | null = null;
  private roomState: RoomState | null = null;
  private callbacks: SupabaseRoomCallbacks | null = null;

  private turnTimeoutId: number | null = null;
  private settlingTimeoutId: number | null = null;
  private burnTimeoutId: number | null = null;
  private gunJengaRewardTimeoutId: number | null = null;
  private disconnectTimers = new Map<string, number>();
  private lastRestoreOrCollapseAt = 0;
  private desiredSettlingPaused: boolean | null = null;
  private settlingPauseInFlight = false;
  private serverTimeOffsetMs = 0;
  private hasSyncedServerClock = false;
  private unloadListenerAttached = false;
  private lastFocusResyncAt = 0;

  private readonly handleWindowFocusOrVisible = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!this.roomState || !this.client) return;
    const now = Date.now();
    if (now - this.lastFocusResyncAt < 450) return;
    this.lastFocusResyncAt = now;
    void this.resyncRoomStateFromDb();
  };

  public async resyncRoomStateFromDb(): Promise<void> {
    if (!this.client || !this.roomState) return;
    const roomId = this.roomState.roomId;
    try {
      const { data, error } = await this.client
        .from('jenga_rooms')
        .select('state, updated_at')
        .eq('room_id', roomId)
        .maybeSingle();
      if (error || !data?.state) return;
      const incoming = data.state as RoomState;
      if (
        !this.roomState ||
        this.roomState.roomId !== roomId ||
        this.shouldAdoptDbState(this.roomState, incoming) ||
        (incoming.serverTimestampMs ?? 0) > (this.roomState.serverTimestampMs ?? 0)
      ) {
        this.applyLocalRoomState(incoming);
      } else {
        // Re-sync coordinator timers immediately in case timers were throttled while unfocused
        this.syncCoordinatorTimers(this.roomState);
      }
    } catch {
      // Ignore transient resync errors
    }
  }

  private readonly handleWindowUnload = (): void => {
    if (!this.roomState || !this.config.isConfigured) return;
    const otherConnected = this.roomState.players.filter(
      (p) => p.id !== this.clientId && p.connected
    );
    if (otherConnected.length > 0) return;

    const url = `${this.config.url}/rest/v1/jenga_rooms?room_id=eq.${encodeURIComponent(
      this.roomState.roomId
    )}`;
    try {
      void fetch(url, {
        method: 'DELETE',
        keepalive: true,
        headers: {
          apikey: this.config.anonKey,
          Authorization: `Bearer ${this.config.anonKey}`,
          'X-Client-Info': `timberstack-jenga/${this.clientVersion}`,
        },
      });
    } catch {
      // Ignore unload network errors
    }
  };

  public getClientId(): string {
    return this.clientId;
  }

  public getConfig(): SupabaseConfig {
    return this.config;
  }

  public getServerNow(): number {
    return Math.round(Date.now() + this.serverTimeOffsetMs);
  }

  private calibrateServerClock(
    serverMs?: number | null,
    updatedAtIso?: string | null,
    referenceLocalMs = Date.now()
  ): void {
    let resolvedServerMs: number | null = null;
    if (typeof serverMs === 'number' && Number.isFinite(serverMs) && serverMs > 0) {
      resolvedServerMs = serverMs;
    } else if (typeof updatedAtIso === 'string' && updatedAtIso.length > 0) {
      const parsed = Date.parse(updatedAtIso);
      if (Number.isFinite(parsed) && parsed > 0) {
        resolvedServerMs = parsed;
      }
    }

    if (resolvedServerMs === null) return;
    const candidateOffset = resolvedServerMs - referenceLocalMs;
    if (!this.hasSyncedServerClock) {
      this.serverTimeOffsetMs = candidateOffset;
      this.hasSyncedServerClock = true;
    } else {
      // Smoothly blend clock offset to filter out transient network jitter
      this.serverTimeOffsetMs = this.serverTimeOffsetMs * 0.7 + candidateOffset * 0.3;
    }
  }

  public async syncServerClock(): Promise<void> {
    if (!this.client) return;
    try {
      const t0 = Date.now();
      const { data, error } = await this.client.rpc('get_server_time_ms');
      const t1 = Date.now();
      if (!error && (typeof data === 'number' || typeof data === 'string')) {
        const serverMs = Number(data);
        if (Number.isFinite(serverMs) && serverMs > 0) {
          const midpointLocalMs = t0 + (t1 - t0) / 2;
          this.serverTimeOffsetMs = serverMs - midpointLocalMs;
          this.hasSyncedServerClock = true;
        }
      }
    } catch {
      // Ignore if RPC has not been installed yet; row updated_at/serverTimestampMs will still calibrate
    }
  }

  private async resolveClientVersion(): Promise<string> {
    try {
      const resolved = await getCurrentAppVersion();
      if (resolved && resolved.trim().length > 0) {
        this.clientVersion = resolved.trim();
      }
    } catch {
      // Fall back to embedded APP_VERSION
    }
    return this.clientVersion;
  }

  public async checkServerVersion(): Promise<{
    allowed: boolean;
    minVersion: string;
    currentVersion: string;
    serverKnown: boolean;
  }> {
    const currentVersion = await this.resolveClientVersion();
    if (!this.client || !this.config.isConfigured) {
      return { allowed: true, minVersion: currentVersion, currentVersion, serverKnown: false };
    }

    try {
      const { data, error } = await this.client.rpc('check_client_version', {
        client_ver: currentVersion,
      });
      if (!error && data && typeof data === 'object') {
        const res = data as {
          allowed?: boolean;
          minClientVersion?: string;
        };
        const minVersion = String(res.minClientVersion || currentVersion);
        const allowed = Boolean(res.allowed);
        if (!allowed && !this.config.isCustomServer) {
          this.callbacks?.onUpdateRequired?.({ minVersion, currentVersion });
        }
        return { allowed, minVersion, currentVersion, serverKnown: Boolean(res.minClientVersion) };
      }

      // Fallback if RPC isn't installed yet: check jenga_app_config table directly
      const { data: cfg } = await this.client
        .from('jenga_app_config')
        .select('min_client_version')
        .eq('id', 1)
        .maybeSingle();
      const minVer = (cfg as { min_client_version?: string } | null)?.min_client_version;
      if (minVer) {
        const allowed = compareSemver(currentVersion, minVer) >= 0;
        if (!allowed && !this.config.isCustomServer) {
          this.callbacks?.onUpdateRequired?.({ minVersion: minVer, currentVersion });
        }
        return { allowed, minVersion: minVer, currentVersion, serverKnown: true };
      }
    } catch {
      // Server write trigger will still enforce version check authoritatively
    }

    return { allowed: true, minVersion: currentVersion, currentVersion, serverKnown: false };
  }

  public initialize(callbacks: SupabaseRoomCallbacks): void {
    this.callbacks = callbacks;
    callbacks.onClientIdChange(this.clientId);
    if (typeof window !== 'undefined' && !this.unloadListenerAttached) {
      window.addEventListener('beforeunload', this.handleWindowUnload);
      window.addEventListener('pagehide', this.handleWindowUnload);
      window.addEventListener('focus', this.handleWindowFocusOrVisible);
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this.handleWindowFocusOrVisible);
      }
      this.unloadListenerAttached = true;
    }
    this.rebuildClient();
    void this.resolveClientVersion().then((resolved) => {
      if (resolved !== APP_VERSION) {
        this.rebuildClient();
      }
    });
  }

  public updateConfig(rawUrl: string, rawAnonKey: string): SupabaseConfig {
    this.config = saveSupabaseConfig(rawUrl, rawAnonKey);
    void this.leaveRoom();
    this.rebuildClient();
    return this.config;
  }

  private rebuildClient(): void {
    if (this.client) {
      void this.client.removeAllChannels();
      this.client = null;
    }

    if (!this.config.isConfigured) {
      this.callbacks?.onConnectionChange(false);
      return;
    }

    this.client = createClient(this.config.url, this.config.anonKey, {
      global: {
        headers: {
          'X-Client-Info': `timberstack-jenga/${this.clientVersion}`,
        },
      },
      realtime: {
        params: {
          eventsPerSecond: 30,
        },
      },
    });

    void this.verifyConnection();
  }

  private async verifyConnection(): Promise<void> {
    if (!this.client) {
      this.callbacks?.onConnectionChange(false);
      return;
    }
    const { error } = await this.client.from('jenga_rooms').select('room_id').limit(1);
    if (error) {
      this.callbacks?.onConnectionChange(false);
      if (/CLIENT_UPDATE_REQUIRED/i.test(error.message)) {
        if (!this.config.isCustomServer) {
          const matched = error.message.match(/v(\d+\.\d+\.\d+)/i);
          const minVersion = matched ? matched[1] : 'latest';
          this.callbacks?.onUpdateRequired?.({
            minVersion,
            currentVersion: this.clientVersion,
          });
        }
        this.callbacks?.onError(
          `Your game version (v${this.clientVersion}) is outdated on this server.`
        );
        return;
      }
      this.callbacks?.onError(`Supabase connection check failed: ${error.message}`);
      return;
    }
    void this.syncServerClock();
    this.callbacks?.onConnectionChange(true);
  }

  private clearTimers(): void {
    if (this.turnTimeoutId !== null) {
      window.clearTimeout(this.turnTimeoutId);
      this.turnTimeoutId = null;
    }
    if (this.settlingTimeoutId !== null) {
      window.clearTimeout(this.settlingTimeoutId);
      this.settlingTimeoutId = null;
    }
    if (this.burnTimeoutId !== null) {
      window.clearTimeout(this.burnTimeoutId);
      this.burnTimeoutId = null;
    }
    if (this.gunJengaRewardTimeoutId !== null) {
      window.clearTimeout(this.gunJengaRewardTimeoutId);
      this.gunJengaRewardTimeoutId = null;
    }
    for (const timer of this.disconnectTimers.values()) {
      window.clearTimeout(timer);
    }
    this.disconnectTimers.clear();
  }

  private isCoordinator(): boolean {
    if (!this.roomState) return false;
    const myPlayer = this.roomState.players.find((p) => p.id === this.clientId);
    if (myPlayer?.isHost && myPlayer.connected) return true;
    const firstConnectedHuman = this.roomState.players.find((p) => p.connected && !p.isBot);
    return firstConnectedHuman?.id === this.clientId;
  }

  private canControlActiveTurn(active?: Player | null): boolean {
    return Boolean(
      active && (active.id === this.clientId || (active.isBot && this.isCoordinator()))
    );
  }

  private syncCoordinatorTimers(state: RoomState): void {
    if (this.turnTimeoutId !== null) {
      window.clearTimeout(this.turnTimeoutId);
      this.turnTimeoutId = null;
    }
    if (this.settlingTimeoutId !== null) {
      window.clearTimeout(this.settlingTimeoutId);
      this.settlingTimeoutId = null;
    }
    if (this.burnTimeoutId !== null) {
      window.clearTimeout(this.burnTimeoutId);
      this.burnTimeoutId = null;
    }
    if (this.gunJengaRewardTimeoutId !== null) {
      window.clearTimeout(this.gunJengaRewardTimeoutId);
      this.gunJengaRewardTimeoutId = null;
    }

    const isCoord = this.isCoordinator();
    const isGroupEffort = state.presetMode === 'GROUP_EFFORT' && Boolean(state.groupEffort);
    const activePlayer = state.players[state.currentTurnIndex];
    const isActiveTurnPlayer = activePlayer?.id === this.clientId;

    // Schedule post-Standoff wheel completion (GunJenga FFA & 1v1 Duel Punishment Wheel)
    if (state.status === 'PLAYING' && state.gunJengaReward) {
      const rw = state.gunJengaReward;
      const serverNowRw = this.getServerNow();
      if (rw.mode === 'DUEL_PUNISHMENT') {
        if (isCoord || isActiveTurnPlayer) {
          const wheelRem =
            Math.max(0, rw.startedAt + rw.wheelDurationMs - serverNowRw) + (isCoord ? 120 : 750);
          this.gunJengaRewardTimeoutId = window.setTimeout(() => {
            void this.finalizeGunJengaReward(!isCoord);
          }, wheelRem);
        }
        return;
      }
      if (isCoord) {
        if (rw.winnerChosenPowerUp) {
          const wheelRem = Math.max(0, rw.startedAt + rw.wheelDurationMs - serverNowRw) + 120;
          this.gunJengaRewardTimeoutId = window.setTimeout(() => {
            void this.finalizeGunJengaReward();
          }, wheelRem);
        } else {
          // 30s safety fallback in case winner disconnects/AFKs on the reward picker
          const fallbackRem = Math.max(0, rw.startedAt + 30_000 - serverNowRw);
          this.gunJengaRewardTimeoutId = window.setTimeout(() => {
            void this.selectGunJengaReward('EASY_EXTRACT', true);
          }, fallbackRem);
        }
      }
      return;
    }

    // Coordinator runs primary timer; in standard modes active player runs a +650ms backup timer
    if (isGroupEffort) {
      if (!isCoord) return;
    } else if (!isCoord && !isActiveTurnPlayer) {
      return;
    }
    const backupDelayMs = isCoord ? 0 : 650;
    const serverNow = this.getServerNow();

    if (state.status === 'PLAYING' && !state.standoff && !state.raceoff && !state.gunJengaReward) {
      const effectiveTurnStart = Math.max(state.turnStartedAt, state.standoffEndedAt ?? 0);
      const remaining = Math.max(0, effectiveTurnStart + state.turnDurationMs - serverNow);
      this.turnTimeoutId = window.setTimeout(() => {
        void this.handleTurnTimeout(!isCoord);
      }, remaining + backupDelayMs);

      if (isGroupEffort && state.groupEffort) {
        let earliestBurnMs = Infinity;
        for (const ps of Object.values(state.groupEffort.playerStates)) {
          if (ps.burningBlock && !ps.completedRound) {
            const endAt = ps.burningBlock.startedAt + ps.burningBlock.durationMs;
            if (endAt < earliestBurnMs) earliestBurnMs = endAt;
          }
        }
        if (Number.isFinite(earliestBurnMs)) {
          const burnRemaining = Math.max(0, earliestBurnMs - serverNow);
          this.burnTimeoutId = window.setTimeout(() => {
            void this.handleBurnTimeout(!isCoord);
          }, burnRemaining + backupDelayMs);
        }
      } else if (state.burningBlock) {
        const burnElapsed = Math.max(0, serverNow - state.burningBlock.startedAt);
        const burnRemaining = Math.min(
          state.burningBlock.durationMs,
          Math.max(0, state.burningBlock.durationMs - burnElapsed)
        );
        this.burnTimeoutId = window.setTimeout(() => {
          void this.handleBurnTimeout(!isCoord);
        }, burnRemaining + backupDelayMs);
      }
    } else if (state.status === 'SETTLING' && state.settlingStartedAt) {
      const elapsed = Math.max(0, serverNow - state.settlingStartedAt);
      const remaining = Math.min(
        state.settlingDurationMs,
        Math.max(0, state.settlingDurationMs - elapsed)
      );
      this.settlingTimeoutId = window.setTimeout(() => {
        void this.completeSettlingPhase(!isCoord);
      }, remaining + backupDelayMs);
    }
  }

  private async handleBurnTimeout(allowBackup = false): Promise<void> {
    if (
      !this.roomState ||
      this.roomState.status !== 'PLAYING' ||
      (!this.isCoordinator() && !allowBackup)
    ) {
      return;
    }

    if (this.roomState.presetMode === 'GROUP_EFFORT' && this.roomState.groupEffort) {
      const serverNow = this.getServerNow();
      let expiredPlayerId: string | null = null;
      let expiredBlockId: number | null = null;
      for (const ps of Object.values(this.roomState.groupEffort.playerStates)) {
        if (ps.burningBlock && !ps.completedRound) {
          if (serverNow >= ps.burningBlock.startedAt + ps.burningBlock.durationMs - 50) {
            expiredPlayerId = ps.playerId;
            expiredBlockId = ps.burningBlock.blockId;
            break;
          }
        }
      }
      if (!expiredPlayerId || expiredBlockId === null) return;
      const burnedPlayer = this.roomState.players.find((p) => p.id === expiredPlayerId);
      const updatedBlocks = this.roomState.blocks.map((b) =>
        b.id === expiredBlockId
          ? {
              ...b,
              isRemoved: true,
              effect: null,
              burnTurnsRemaining: null,
              hasMysteryPowerUp: false,
            }
          : b
      );
      const ended = this.buildEndedState(
        { ...this.roomState, blocks: updatedBlocks },
        expiredPlayerId,
        'TOWER_COLLAPSED'
      );
      await this.commitAndBroadcastState(ended);
      await this.broadcastSystemChat(
        `🔥 ${burnedPlayer?.name ?? 'A teammate'}'s Burning Hand block burned to ash! Group Effort over!`,
        '🔥'
      );
      return;
    }

    if (!this.roomState.burningBlock) {
      return;
    }

    const burnBlockId = this.roomState.burningBlock.blockId;
    const active = this.roomState.players[this.roomState.currentTurnIndex];
    const loserId = active?.id ?? this.roomState.burningBlock.playerId ?? null;

    const updatedBlocks = this.roomState.blocks.map((b) =>
      b.id === burnBlockId
        ? {
            ...b,
            isRemoved: true,
            effect: null,
            burnTurnsRemaining: null,
            hasMysteryPowerUp: false,
          }
        : b
    );
    const updatedStableBlocks = this.roomState.lastStableBlocks.map((b) =>
      b.id === burnBlockId
        ? { ...b, effect: null, burnTurnsRemaining: null, hasMysteryPowerUp: false }
        : b
    );

    this.roomState = {
      ...this.roomState,
      blocks: updatedBlocks,
      lastStableBlocks: updatedStableBlocks,
      burningBlock: null,
    };

    if (this.roomState.rulesMode === 'ELIMINATION' && loserId) {
      await this.eliminatePlayerAndRestore(
        loserId,
        `${active?.name ?? 'Active player'}'s block burned away after 10s and they were ELIMINATED!`
      );
      return;
    }

    const ended = this.buildEndedState(this.roomState, loserId, 'TOWER_COLLAPSED');
    await this.commitAndBroadcastState(ended);
    await this.broadcastSystemChat(
      `🔥 ${active?.name ?? 'Active player'}'s block burned to ash! Game Over!`,
      '🔥'
    );
  }

  private async handleTurnTimeout(allowBackup = false): Promise<void> {
    if (
      !this.roomState ||
      this.roomState.status !== 'PLAYING' ||
      Boolean(this.roomState.standoff) ||
      Boolean(this.roomState.raceoff) ||
      Boolean(this.roomState.gunJengaReward) ||
      (!this.isCoordinator() && !allowBackup)
    ) {
      return;
    }

    if (this.roomState.presetMode === 'GROUP_EFFORT' && this.roomState.groupEffort) {
      const unfinished = this.roomState.players.find(
        (p) =>
          p.connected &&
          this.roomState!.groupEffort!.playerStates[p.id] &&
          !this.roomState!.groupEffort!.playerStates[p.id].completedRound
      );
      const ended = this.buildEndedState(this.roomState, unfinished?.id ?? null, 'TIMEOUT');
      await this.commitAndBroadcastState(ended);
      await this.broadcastSystemChat(
        `⏰ Time's up! ${unfinished ? `${unfinished.name} didn't finish stacking in time.` : 'The team ran out of time!'} Group Effort over!`,
        '⏰'
      );
      return;
    }

    const timedOutPlayer = this.roomState.players[this.roomState.currentTurnIndex];
    const loserId = timedOutPlayer?.id ?? null;

    if (this.roomState.rulesMode === 'ELIMINATION' && loserId) {
      await this.eliminatePlayerAndRestore(
        loserId,
        `${timedOutPlayer?.name ?? 'Active player'} ran out of time and was ELIMINATED!`
      );
      return;
    }

    const nextState = this.buildEndedState(this.roomState, loserId, 'TIMEOUT');
    await this.commitAndBroadcastState(nextState);
    await this.broadcastSystemChat(
      `${timedOutPlayer?.name ?? 'Active player'} ran out of time!`,
      '⏰'
    );
  }

  private async completeSettlingPhase(allowBackup = false): Promise<void> {
    if (
      !this.roomState ||
      this.roomState.status !== 'SETTLING' ||
      !this.roomState.settlingStartedAt ||
      Date.now() - this.lastRestoreOrCollapseAt < 2500 ||
      (!this.isCoordinator() && !allowBackup)
    ) {
      return;
    }
    const sanitized = sanitizeStableBlocks(
      this.roomState.blocks,
      this.roomState.lastStableBlocks
    );
    const powerUpsOn = isPowerUpsActiveInRoom(this.roomState);
    const spawnRate = getEffectiveSpawnRate(this.roomState);

    // Group Effort: all players finished this round and the tower survived settling -> spin next round's debuff wheels!
    if (this.roomState.presetMode === 'GROUP_EFFORT' && this.roomState.groupEffort) {
      const burnStep = advanceBurningBlocksOnTurn(sanitized);
      const withMystery = maybeSpawnMysteryBlock(burnStep.blocks, spawnRate);
      const serverNow = this.getServerNow();
      const prevGe = this.roomState.groupEffort;
      const rolled = rollGroupEffortRound({
        players: this.roomState.players,
        blocks: withMystery,
        existingMirages: getActiveMirageBlocks(this.roomState),
        existingBabyOil: this.roomState.babyOilPuddle ?? null,
        roundNumber: prevGe.roundNumber + 1,
        roundsSurvived: prevGe.roundsSurvived + 1,
        peakLayers: prevGe.peakLayers,
        wheelSpinNonce: prevGe.wheelSpinNonce + 1,
        nowMs: serverNow,
      });

      const nextState: RoomState = {
        ...this.roomState,
        ...CLEAR_TURN_ABILITIES,
        status: 'PLAYING',
        settlingStartedAt: null,
        turnStartedAt: serverNow + GROUP_EFFORT_WHEEL_DURATION_MS,
        turnDurationMs: GROUP_EFFORT_ROUND_DURATION_MS,
        activeBlockId: null,
        burningBlock: null,
        mirageBlock: null,
        mirageBlocks: rolled.mirageBlocks,
        pigeonLanding: rolled.pigeonLanding,
        babyOilPuddle: rolled.babyOilPuddle,
        groupEffort: rolled.groupEffort,
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
        blocks: cloneBlocks(rolled.blocks),
        lastStableBlocks: cloneBlocks(rolled.blocks),
      };
      const committed = await this.commitAndBroadcastState(nextState, false, 'SETTLING');
      if (!committed) return;
      await this.broadcastSystemChat(
        `🤝 Round ${prevGe.roundNumber} survived! Starting Round ${rolled.groupEffort.roundNumber} (Peak: ${rolled.groupEffort.peakLayers} layers)!`,
        '🤝'
      );
      for (const note of rolled.announcements) {
        await this.broadcastSystemChat(note, '🎡');
      }
      return;
    }

    const pullsRemaining = this.roomState.pullsRemainingThisTurn ?? 1;

    // Double Pull: same player must extract & stack a 2nd block this turn
    if (pullsRemaining > 1) {
      const samePlayer = this.roomState.players[this.roomState.currentTurnIndex];
      const nextState: RoomState = {
        ...this.roomState,
        status: 'PLAYING',
        settlingStartedAt: null,
        turnStartedAt: this.getServerNow(),
        burningBlock: null,
        pullsRemainingThisTurn: pullsRemaining - 1,
        superglueArmed: false,
        easyExtractActive: false,
        blinkPlaceArmed: false,
        karateSmash: null,
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
        blocks: cloneBlocks(sanitized),
        lastStableBlocks: cloneBlocks(sanitized),
      };
      const committed = await this.commitAndBroadcastState(nextState, false, 'SETTLING');
      if (!committed) return;
      await this.broadcastSystemChat(
        this.roomState.activeTurnNoPowerUpPickup
          ? `🔫 Standoff Penalty! ${samePlayer?.name ?? 'Player'} must stack ${pullsRemaining - 1} more block${pullsRemaining - 1 === 1 ? '' : 's'} (no power-ups)!`
          : `✌️ Double Pull! ${samePlayer?.name ?? 'Player'} must stack 1 more block!`,
        this.roomState.activeTurnNoPowerUpPickup ? '🔫' : '✌️'
      );
      return;
    }

    const nextTurnIndex = this.findNextConnectedPlayerIndex(
      this.roomState,
      this.roomState.currentTurnIndex
    );
    const nextPlayerObj = this.roomState.players[nextTurnIndex];
    const nextPenaltyPulls = nextPlayerObj?.standoffPenaltyPulls ?? 0;
    const applyStandoffPenaltyNext = nextPenaltyPulls > 0;
    const isGunJenga = this.roomState.presetMode === 'GUN_JENGA';
    const nextGunJengaTurns = isGunJenga
      ? (this.roomState.gunJengaTurnsSinceStandoff ?? 0) + 1
      : 0;
    const activeGunJengaPlayers = isGunJenga
      ? this.roomState.players.filter((p) => p.connected && !p.eliminated)
      : [];
    const triggerGunJengaStandoff =
      isGunJenga &&
      nextGunJengaTurns >= GUN_JENGA_STANDOFF_INTERVAL &&
      activeGunJengaPlayers.length >= 2;

    const pendingPunishment =
      !triggerGunJengaStandoff && isGunJenga
        ? nextPlayerObj?.pendingGunJengaPunishment ?? null
        : null;

    let nextTurnPlayers = this.roomState.players.map((p, idx) => {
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

    const burnStep =
      powerUpsOn || this.roomState.presetMode === 'HOT_TOWER'
        ? advanceBurningBlocksOnTurn(sanitized)
        : { blocks: sanitized, extinguishedCount: 0 };
    let stableBlocks = powerUpsOn && spawnRate > 0
      ? maybeSpawnMysteryBlock(burnStep.blocks, spawnRate)
      : burnStep.blocks;
    let nextMirages = getActiveMirageBlocks(this.roomState);

    const serverNow = this.getServerNow();
    const punishmentApplied =
      pendingPunishment && nextPlayerObj
        ? applyGunJengaPunishmentToTurn({
            punishment: pendingPunishment,
            victimId: nextPlayerObj.id,
            victimName: nextPlayerObj.name,
            blocks: stableBlocks,
            mirageBlocks: nextMirages,
            nowMs: serverNow,
          })
        : null;
    if (punishmentApplied) {
      stableBlocks = punishmentApplied.blocks;
      nextMirages = punishmentApplied.mirageBlocks;
    }

    const applyLeadNext =
      (powerUpsOn && Boolean(this.roomState.nextTurnLeadBlock)) ||
      Boolean(punishmentApplied?.activeTurnLeadBlock);
    const applyTungstenNext = powerUpsOn && Boolean(this.roomState.nextTurnTungstenBlock);
    const applyBurnNext =
      (powerUpsOn && Boolean(this.roomState.nextTurnBurningHand)) ||
      Boolean(punishmentApplied?.activeTurnBurningHand);
    const applyInfernoNext = powerUpsOn && Boolean(this.roomState.nextTurnInferno);
    const applyDoublePullNext =
      (powerUpsOn && Boolean(this.roomState.nextTurnDoublePull)) ||
      (punishmentApplied?.pullsRemainingThisTurn ?? 1) > 1;
    const applySpeedrunNext =
      (powerUpsOn && Boolean(this.roomState.nextTurnSpeedrunWager)) ||
      Boolean(punishmentApplied?.activeTurnSpeedrunWager);
    const applyShotClockNext =
      !applySpeedrunNext &&
      ((powerUpsOn && Boolean(this.roomState.nextTurnShotClock)) ||
        Boolean(punishmentApplied?.activeTurnShotClock));
    const applySmokeNext =
      (powerUpsOn && Boolean(this.roomState.nextTurnSmokeScreen)) ||
      Boolean(punishmentApplied?.activeTurnSmokeScreen);
    const applyZoneCallNext =
      (powerUpsOn ? this.roomState.nextTurnZoneCall ?? null : null) ??
      punishmentApplied?.activeTurnZoneCall ??
      null;
    const applyRowCallNext =
      powerUpsOn && typeof this.roomState.nextTurnRowCall === 'number'
        ? this.roomState.nextTurnRowCall
        : null;

    const prevOil = this.roomState.babyOilPuddle ?? null;
    const nextBabyOil =
      punishmentApplied?.babyOilPuddle ??
      (prevOil && prevOil.turnsRemaining > 1
        ? { ...prevOil, turnsRemaining: prevOil.turnsRemaining - 1 }
        : null);

    let gunJengaStandoffState = null;
    if (triggerGunJengaStandoff) {
      const { towerTopY, fighters } = computeStandoffFfaSpawns(
        stableBlocks,
        activeGunJengaPlayers
      );
      const f0 = fighters[0];
      const f1 = fighters[1];
      gunJengaStandoffState = {
        id: Date.now() + Math.floor(Math.random() * 10000),
        challengerId: f0.playerId,
        challengerName: f0.playerName,
        opponentId: f1.playerId,
        opponentName: f1.playerName,
        startedAt: serverNow,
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
    }

    const nextState: RoomState = {
      ...this.roomState,
      players: nextTurnPlayers,
      status: 'PLAYING',
      settlingStartedAt: null,
      turnStartedAt: serverNow,
      standoffEndedAt: null,
      gunJengaTurnsSinceStandoff: triggerGunJengaStandoff ? 0 : nextGunJengaTurns,
      standoff: gunJengaStandoffState,
      turnDurationMs: applySpeedrunNext
        ? SPEEDRUN_WAGER_DURATION_MS
        : applyShotClockNext
          ? SHOT_CLOCK_TURN_DURATION_MS
          : TURN_DURATION_MS,
      currentTurnIndex: nextTurnIndex,
      burningBlock: null,
      pullsRemainingThisTurn: Math.max(applyDoublePullNext ? 2 : 1, nextPenaltyPulls),
      activeTurnNoPowerUpPickup: false,
      activeTurnLeadBlock: applyLeadNext,
      activeTurnTungstenBlock: applyTungstenNext,
      activeTurnBurningHand: applyBurnNext,
      activeTurnInferno: applyInfernoNext,
      activeTurnShotClock: applyShotClockNext,
      activeTurnSpeedrunWager: applySpeedrunNext,
      activeTurnSmokeScreen: applySmokeNext,
      activeTurnZoneCall: applyZoneCallNext,
      activeTurnRowCall: applyRowCallNext,
      activeTurnRowCalls: null,
      pieceOnHandBlockId: null,
      superglueArmed: false,
      bouncyCastleArmed: false,
      easyExtractActive: false,
      blinkPlaceArmed: false,
      mirageBlock: nextMirages[0] ?? null,
      mirageBlocks: nextMirages,
      mirageHellMist: null,
      pigeonLanding: punishmentApplied?.pigeonLanding ?? null,
      discoFever: punishmentApplied?.discoFever ?? this.roomState.discoFever ?? null,
      babyOilPuddle: nextBabyOil,
      raptureState: null,
      divineIntervention: null,
      divineAscension: null,
      smiteEffect: null,
      karateSmash: null,
      lawAndOrder: null,
      thisAintMine: null,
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
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
      ...(punishmentApplied && pendingPunishment && nextPlayerObj
        ? {
            abilityNotice: {
              id: Date.now() + Math.floor(Math.random() * 10000),
              powerUp: pendingPunishment,
              actorName: nextPlayerObj.name,
              summary: punishmentApplied.summary,
              isSuper: false,
              createdAt: serverNow,
            },
          }
        : {}),
      blocks: cloneBlocks(stableBlocks),
      lastStableBlocks: cloneBlocks(stableBlocks),
    };
    const committed = await this.commitAndBroadcastState(nextState, false, 'SETTLING');
    if (committed && triggerGunJengaStandoff) {
      soundEngine.playAbility('STANDOFF', true);
    }
    if (!committed) return;
  }

  private findNextConnectedPlayerIndex(
    state: RoomState,
    fromIndex: number,
    playersOverride?: Player[]
  ): number {
    const list = playersOverride ?? state.players;
    const count = list.length;
    if (count === 0) return 0;
    for (let offset = 1; offset <= count; offset++) {
      const idx = (fromIndex + offset) % count;
      if (list[idx]?.connected && !list[idx]?.eliminated) return idx;
    }
    for (let offset = 1; offset <= count; offset++) {
      const idx = (fromIndex + offset) % count;
      if (!list[idx]?.eliminated) return idx;
    }
    return (fromIndex + 1) % count;
  }

  private async eliminatePlayerAndRestore(
    loserId: string,
    reasonMessage: string
  ): Promise<void> {
    if (!this.roomState) return;
    this.lastRestoreOrCollapseAt = Date.now();
    const updatedPlayers = this.roomState.players.map((p) =>
      p.id === loserId ? { ...p, eliminated: true } : p
    );
    const alivePlayers = updatedPlayers.filter((p) => !p.eliminated && p.connected);
    const now = this.getServerNow();

    if (alivePlayers.length <= 1) {
      const winner = alivePlayers[0] ?? updatedPlayers.find((p) => !p.eliminated) ?? null;
      const ended: RoomState = {
        ...this.roomState,
        ...CLEAR_TURN_ABILITIES,
        status: 'GAME_OVER',
        players: updatedPlayers.map((p) => ({ ...p, powerUp: null })),
        settlingStartedAt: null,
        activeBlockId: null,
        burningBlock: null,
        blocks: clearAllPowerUpsOnBlocks(this.roomState.blocks),
        lastStableBlocks: clearAllPowerUpsOnBlocks(this.roomState.lastStableBlocks),
        lastEliminatedPlayerId: loserId,
        lastEliminatedAt: now,
        loserId,
        winnerId: winner?.id ?? null,
        gameOverReason: 'TOWER_COLLAPSED',
      };
      await this.commitAndBroadcastState(ended);
      await this.broadcastSystemChat(
        `${reasonMessage} ${winner ? `${winner.name} is the last survivor!` : ''}`,
        '💥'
      );
      return;
    }

    const powerUpsOn = isPowerUpsActiveInRoom(this.roomState);
    const spawnRate = getEffectiveSpawnRate(this.roomState);
    const sanitizedRestore = sanitizeStableBlocks(
      this.roomState.lastStableBlocks.length > 0
        ? this.roomState.lastStableBlocks
        : createInitialBlocks(powerUpsOn),
      createInitialBlocks(powerUpsOn)
    );
    const burnStep = powerUpsOn
      ? advanceBurningBlocksOnTurn(sanitizedRestore)
      : { blocks: sanitizedRestore, extinguishedCount: 0 };
    const restoredBlocks = powerUpsOn
      ? maybeSpawnMysteryBlock(burnStep.blocks, spawnRate)
      : burnStep.blocks;
    const nextTurnIndex = this.findNextConnectedPlayerIndex(
      this.roomState,
      this.roomState.currentTurnIndex,
      updatedPlayers
    );

    const restoredState: RoomState = {
      ...this.roomState,
      ...CLEAR_TURN_ABILITIES,
      status: 'PLAYING',
      players: updatedPlayers,
      currentTurnIndex: nextTurnIndex,
      turnStartedAt: now,
      settlingStartedAt: null,
      activeBlockId: null,
      burningBlock: null,
      blocks: restoredBlocks,
      lastStableBlocks: cloneBlocks(restoredBlocks),
      towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 1) + 1,
      lastEliminatedPlayerId: loserId,
      lastEliminatedAt: now,
    };

    await this.commitAndBroadcastState(restoredState);
    await this.broadcastSystemChat(
      `${reasonMessage} Tower restored (${alivePlayers.length} players left)!`,
      '💥'
    );
  }

  private buildEndedState(
    state: RoomState,
    loserId: string | null,
    reason: RoomState['gameOverReason']
  ): RoomState {
    const isGroupEffort = state.presetMode === 'GROUP_EFFORT' && Boolean(state.groupEffort);
    const { highestLayer } = getHighestOccupiedLayer(state.blocks);
    const currentLayers = Math.max(INITIAL_LAYERS, highestLayer + 1);
    const updatedGroupEffort =
      isGroupEffort && state.groupEffort
        ? {
            ...state.groupEffort,
            peakLayers: Math.max(state.groupEffort.peakLayers, currentLayers),
            wheelSpinStartedAt: null,
          }
        : state.groupEffort ?? null;

    const candidates = state.players.filter((p) => p.id !== loserId && p.connected);
    const fallback = state.players.filter((p) => p.id !== loserId);
    const pool = candidates.length > 0 ? candidates : fallback;
    const winner = isGroupEffort
      ? null
      : pool.length > 0
        ? [...pool].sort((a, b) => b.score - a.score)[0]
        : null;

    return {
      ...state,
      ...CLEAR_TURN_ABILITIES,
      status: 'GAME_OVER',
      players: state.players.map((p) => ({ ...p, powerUp: null })),
      blocks: clearAllPowerUpsOnBlocks(state.blocks),
      lastStableBlocks: clearAllPowerUpsOnBlocks(state.lastStableBlocks),
      settlingStartedAt: null,
      activeBlockId: null,
      burningBlock: null,
      groupEffort: updatedGroupEffort,
      loserId,
      winnerId: winner?.id ?? null,
      gameOverReason: reason,
    };
  }

  private isStaleOverGameOver(local: RoomState | null, incoming: RoomState): boolean {
    if (!local || local.status !== 'GAME_OVER') return false;
    if (incoming.status === 'SETTLING') return true;
    if (incoming.status === 'PLAYING') {
      const isRematch =
        (incoming.towerRestoreVersion ?? 1) > (local.towerRestoreVersion ?? 1) ||
        incoming.blocksMovedCount === 0;
      if (!isRematch) return true;
    }
    return false;
  }

  private applyLocalRoomState(nextState: RoomState): void {
    const prev = this.roomState;
    if (this.isStaleOverGameOver(prev, nextState)) {
      return;
    }
    if (
      prev &&
      prev.status !== 'WAITING' &&
      nextState.status !== 'WAITING' &&
      (nextState.towerRestoreVersion ?? 1) < (prev.towerRestoreVersion ?? 1)
    ) {
      return;
    }
    const normalized: RoomState = { ...nextState };
    if (normalized.status !== 'SETTLING') {
      this.desiredSettlingPaused = null;
    }
    const serverNow = this.getServerNow();

    // Ensure freshly transitioned timers never have future start timestamps due to residual clock skew
    const isFreshSettling =
      normalized.status === 'SETTLING' &&
      (!prev ||
        prev.status !== 'SETTLING' ||
        prev.settlingStartedAt === null ||
        prev.blocksMovedCount !== normalized.blocksMovedCount);
    if (normalized.status === 'SETTLING' && normalized.settlingStartedAt) {
      if (isFreshSettling && Math.abs(serverNow - normalized.settlingStartedAt) > 600) {
        normalized.settlingStartedAt = serverNow;
      } else if (normalized.settlingStartedAt > serverNow) {
        normalized.settlingStartedAt = serverNow;
      }
    }

    const isGroupEffortWheelDelay =
      normalized.presetMode === 'GROUP_EFFORT' &&
      Boolean(normalized.groupEffort?.wheelSpinStartedAt) &&
      normalized.turnStartedAt <=
        (normalized.groupEffort?.wheelSpinStartedAt ?? 0) +
          (normalized.groupEffort?.wheelSpinDurationMs ?? GROUP_EFFORT_WHEEL_DURATION_MS) +
          500;

    const isFreshTurn =
      normalized.status === 'PLAYING' &&
      (!prev ||
        prev.status !== 'PLAYING' ||
        prev.currentTurnIndex !== normalized.currentTurnIndex ||
        (prev.towerRestoreVersion !== normalized.towerRestoreVersion &&
          Boolean(normalized.lastEliminatedPlayerId)) ||
        (!prev.activeTurnSpeedrunWager && Boolean(normalized.activeTurnSpeedrunWager)) ||
        (Boolean(prev.standoff) && !normalized.standoff) ||
        (Boolean(prev.gunJengaReward) && !normalized.gunJengaReward));

    if (normalized.status === 'PLAYING') {
      if (normalized.standoffEndedAt && normalized.standoffEndedAt > normalized.turnStartedAt) {
        normalized.turnStartedAt = normalized.standoffEndedAt;
      }
      if (isFreshTurn) {
        if (!isGroupEffortWheelDelay && Math.abs(serverNow - normalized.turnStartedAt) > 900) {
          normalized.turnStartedAt = serverNow;
        }
      } else if (prev?.status === 'PLAYING' && normalized.turnStartedAt > prev.turnStartedAt) {
        // Never allow mid-turn block grabs, ability uses, or Return Receipt to reset the turn timer
        normalized.turnStartedAt = prev.turnStartedAt;
      }
      if (!isGroupEffortWheelDelay && normalized.turnStartedAt > serverNow) {
        normalized.turnStartedAt = serverNow;
      }
    }

    if (normalized.burningBlock) {
      const isFreshBurn =
        !prev?.burningBlock ||
        prev.burningBlock.blockId !== normalized.burningBlock.blockId;
      if (isFreshBurn) {
        if (Math.abs(serverNow - normalized.burningBlock.startedAt) > 600) {
          normalized.burningBlock = {
            ...normalized.burningBlock,
            startedAt: serverNow,
          };
        } else if (normalized.burningBlock.startedAt > serverNow) {
          normalized.burningBlock = {
            ...normalized.burningBlock,
            startedAt: serverNow,
          };
        }
      } else if (
        prev?.burningBlock &&
        normalized.burningBlock.startedAt > prev.burningBlock.startedAt
      ) {
        // Never allow mid-turn ability activations or state updates to reset Burning Hand back to 10s
        normalized.burningBlock = {
          ...normalized.burningBlock,
          startedAt: prev.burningBlock.startedAt,
        };
      }
    }

    if (
      prev &&
      ((normalized.towerRestoreVersion ?? 1) > (prev.towerRestoreVersion ?? 1) ||
        (normalized.lastEliminatedAt &&
          normalized.lastEliminatedAt !== prev.lastEliminatedAt) ||
        (normalized.status === 'GAME_OVER' && prev.status !== 'GAME_OVER'))
    ) {
      this.lastRestoreOrCollapseAt = Date.now();
    }
    this.roomState = normalized;
    this.callbacks?.onRoomState(normalized);
    this.syncCoordinatorTimers(normalized);
  }

  private async persistState(
    state: RoomState,
    throwOnError = false,
    isCreate = false
  ): Promise<RoomState> {
    if (!this.client) return state;
    const t0 = Date.now();
    // Use INSERT only on room creation and UPDATE for all room mutations so Postgres BEFORE INSERT
    // triggers never run on existing rooms (ON CONFLICT DO UPDATE fires BEFORE INSERT first!).
    const query = isCreate
      ? this.client
          .from('jenga_rooms')
          .insert({
            room_id: state.roomId,
            status: state.status,
            state,
            writer_client_version: this.clientVersion,
            updated_at: new Date(this.getServerNow()).toISOString(),
          })
          .select('state, updated_at')
          .single()
      : this.client
          .from('jenga_rooms')
          .update({
            status: state.status,
            state,
            writer_client_version: this.clientVersion,
            updated_at: new Date(this.getServerNow()).toISOString(),
          })
          .eq('room_id', state.roomId)
          .select('state, updated_at')
          .single();
    const { data, error } = await query;
    const t1 = Date.now();

    if (error) {
      if (/CLIENT_UPDATE_REQUIRED/i.test(error.message)) {
        if (!this.config.isCustomServer) {
          const matched = error.message.match(/v(\d+\.\d+\.\d+)/i);
          const minVersion = matched ? matched[1] : 'latest';
          this.callbacks?.onUpdateRequired?.({
            minVersion,
            currentVersion: this.clientVersion,
          });
        }
        this.callbacks?.onError(
          `Your game version (v${this.clientVersion}) is outdated on this server.`
        );
        throw new Error(error.message);
      }
      this.callbacks?.onError(`Failed to sync room state: ${error.message}`);
      if (throwOnError) {
        throw new Error(error.message);
      }
      return state;
    }

    const row = data as { state?: RoomState; updated_at?: string } | null;
    if (row?.state) {
      const midpoint = t0 + (t1 - t0) / 2;
      if (
        typeof row.state.serverTimestampMs === 'number' &&
        row.state.serverTimestampMs !== state.serverTimestampMs
      ) {
        this.calibrateServerClock(row.state.serverTimestampMs, null, midpoint);
      }
      return row.state;
    }
    return state;
  }

  private async persistStateIfStatus(
    state: RoomState,
    expectedStatus: RoomState['status'],
    throwOnError = false
  ): Promise<RoomState | null> {
    if (!this.client) return state;
    const t0 = Date.now();
    const { data, error } = await this.client
      .from('jenga_rooms')
      .update({
        status: state.status,
        state,
        writer_client_version: this.clientVersion,
        updated_at: new Date(this.getServerNow()).toISOString(),
      })
      .eq('room_id', state.roomId)
      .eq('status', expectedStatus)
      .select('state, updated_at')
      .maybeSingle();
    const t1 = Date.now();

    if (error) {
      if (/CLIENT_UPDATE_REQUIRED/i.test(error.message)) {
        if (!this.config.isCustomServer) {
          const matched = error.message.match(/v(\d+\.\d+\.\d+)/i);
          const minVersion = matched ? matched[1] : 'latest';
          this.callbacks?.onUpdateRequired?.({
            minVersion,
            currentVersion: this.clientVersion,
          });
        }
        this.callbacks?.onError(
          `Your game version (v${this.clientVersion}) is outdated on this server.`
        );
        throw new Error(error.message);
      }
      this.callbacks?.onError(`Failed to sync room state: ${error.message}`);
      if (throwOnError) {
        throw new Error(error.message);
      }
      return null;
    }

    const row = data as { state?: RoomState; updated_at?: string } | null;
    if (!row?.state) {
      // Conditional UPDATE matched 0 rows because the room already left `expectedStatus` (e.g. SETTLING -> GAME_OVER).
      return null;
    }
    const midpoint = t0 + (t1 - t0) / 2;
    if (
      typeof row.state.serverTimestampMs === 'number' &&
      row.state.serverTimestampMs !== state.serverTimestampMs
    ) {
      this.calibrateServerClock(row.state.serverTimestampMs, null, midpoint);
    }
    return row.state;
  }

  private async commitAndBroadcastState(
    state: RoomState,
    throwOnError = false,
    expectedStatus?: RoomState['status']
  ): Promise<boolean> {
    // Persist to Supabase Postgres first so the DB trigger enforces client version & stamps authoritative server timestamps
    const authoritativeState = expectedStatus
      ? await this.persistStateIfStatus(state, expectedStatus, throwOnError)
      : await this.persistState(state, throwOnError);
    if (!authoritativeState) {
      return false;
    }
    if (expectedStatus && this.roomState && this.roomState.status !== expectedStatus) {
      return false;
    }
    this.applyLocalRoomState(authoritativeState);
    if (this.channel) {
      await this.channel.send({
        type: 'broadcast',
        event: 'room:state',
        payload: authoritativeState,
      });
    }
    return true;
  }

  private async broadcastSystemChat(message: string, emoji?: string): Promise<void> {
    const chat: ChatMessage = {
      id: `sys-${Date.now()}-${nanoid(5)}`,
      senderId: 'system',
      senderName: 'Jenga Referee',
      message,
      emoji,
      system: true,
      timestamp: this.getServerNow(),
    };
    this.callbacks?.onChatMessage(chat);
    if (this.channel) {
      await this.channel.send({
        type: 'broadcast',
        event: 'chat:system',
        payload: chat,
      });
    }
  }

  private async subscribeToRoomChannel(roomId: string): Promise<void> {
    if (!this.client) return;

    if (this.channel) {
      await this.client.removeChannel(this.channel);
      this.channel = null;
    }

    const channel = this.client.channel(`jenga:room:${roomId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: this.clientId },
      },
    });

    channel
      .on('broadcast', { event: 'room:state' }, ({ payload }) => {
        if (payload) {
          const incoming = payload as RoomState;
          if (
            Array.isArray(incoming.players) &&
            incoming.players.some((p) => !p.clientVersion)
          ) {
            return;
          }
          this.applyLocalRoomState(incoming);
        }
      })
      .on('broadcast', { event: 'physics:state' }, ({ payload }) => {
        if (Date.now() - this.lastRestoreOrCollapseAt < 900) return;
        if (
          !this.roomState ||
          (this.roomState.status !== 'PLAYING' && this.roomState.status !== 'SETTLING')
        ) {
          return;
        }
        if (Array.isArray(payload)) {
          const compact = payload as CompactBlockTuple[];
          if (this.roomState) {
            for (const tuple of compact) {
              if (!Array.isArray(tuple) || tuple.length < 8) continue;
              const [id, x, y, z, qx, qy, qz, qw] = tuple;
              const direct = this.roomState.blocks[id];
              const block =
                direct && direct.id === id
                  ? direct
                  : this.roomState.blocks.find((b) => b.id === id);
              if (block) {
                block.position = [x, y, z];
                block.quaternion = [qx, qy, qz, qw];
              }
            }
          }
          this.callbacks?.onPhysicsState(compact);
        }
      })
      .on('broadcast', { event: 'block:hovered' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onBlockHovered(
            payload as { blockId: number | null; playerId: string }
          );
        }
      })
      .on('broadcast', { event: 'block:grabbed' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onBlockGrabbed(
            payload as { blockId: number; playerId: string; committed: boolean }
          );
        }
      })
      .on('broadcast', { event: 'chat:system' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onChatMessage(payload as ChatMessage);
        }
      })
      .on('broadcast', { event: 'chat:message' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onChatMessage(payload as ChatMessage);
        }
      })
      .on('broadcast', { event: 'sfx:event' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onSoundEvent(payload as GlobalSoundEvent);
        }
      })
      .on('broadcast', { event: 'banner:show' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onDramaticBanner?.(payload as DramaticBannerState);
        }
      })
      .on('broadcast', { event: 'coop:drag' }, ({ payload }) => {
        if (payload && this.isCoordinator()) {
          this.callbacks?.onCoopDrag?.(payload as RemoteCoopDragPayload);
        }
      })
      .on('broadcast', { event: 'coop:place_request' }, ({ payload }) => {
        if (payload && this.isCoordinator()) {
          this.callbacks?.onCoopPlaceRequest?.(payload as CoopPlaceRequestPayload);
        }
      })
      .on('broadcast', { event: 'standoff:pose' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onStandoffPose?.(payload as StandoffPosePayload);
        }
      })
      .on('broadcast', { event: 'standoff:shot' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onStandoffShot?.(payload as StandoffShotPayload);
        }
      })
      .on('broadcast', { event: 'standoff:hit' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onStandoffHit?.(payload as StandoffHitPayload);
        }
      })
      .on('broadcast', { event: 'standoff:elim' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onStandoffElim?.(payload as StandoffElimPayload);
        }
      })
      .on('broadcast', { event: 'raceoff:pose' }, ({ payload }) => {
        if (payload) {
          this.callbacks?.onRaceoffPose?.(payload as RaceoffPosePayload);
        }
      })
      .on('broadcast', { event: 'raceoff:ready' }, ({ payload }) => {
        if (payload) {
          void this.handleIncomingRaceoffReady(payload as RaceoffReadyPayload);
        }
      })
      .on('broadcast', { event: 'raceoff:finish' }, ({ payload }) => {
        if (payload) {
          void this.handleIncomingRaceoffFinish(payload as RaceoffFinishPayload);
        }
      })
      .on('broadcast', { event: 'coop:grab' }, ({ payload }) => {
        if (payload && this.isCoordinator()) {
          const p = payload as { playerId: string; blockId: number; committed: boolean };
          void this.applyGroupEffortGrab(p.playerId, p.blockId, p.committed);
        }
      })
      .on('broadcast', { event: 'coop:powerup' }, ({ payload }) => {
        if (payload && this.isCoordinator()) {
          const p = payload as { playerId: string; powerUp: PowerUpType };
          void this.applyGroupEffortPowerUp(p.playerId, p.powerUp);
        }
      })
      .on('broadcast', { event: 'coop:clear_easy_extract' }, ({ payload }) => {
        if (payload && this.isCoordinator()) {
          const p = payload as { playerId: string };
          void this.clearGroupEffortEasyExtract(p.playerId);
        }
      })
      .on('broadcast', { event: 'coop:collapse' }, ({ payload }) => {
        if (payload && this.isCoordinator()) {
          const p = payload as { playerId?: string | null; reasonText?: string };
          void this.reportCollapse(p.playerId ?? null, p.reasonText);
        }
      })
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'jenga_rooms',
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const row = payload.new as RoomRow | undefined;
          if (!row?.state) return;
          if (!this.roomState || this.shouldAdoptDbState(this.roomState, row.state)) {
            this.applyLocalRoomState(row.state);
          }
        }
      )
      .on('presence', { event: 'join' }, ({ key }) => {
        const timer = this.disconnectTimers.get(key);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          this.disconnectTimers.delete(key);
        }
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        this.handlePeerPresenceLeave(key);
      });

    await new Promise<void>((resolve, reject) => {
      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          this.callbacks?.onConnectionChange(true);
          await channel.track({
            clientId: this.clientId,
            joinedAt: this.getServerNow(),
          });
          resolve();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          reject(new Error(`Realtime subscription failed (${status}).`));
        }
      });
    });

    this.channel = channel;
  }

  private shouldAdoptDbState(local: RoomState, incoming: RoomState): boolean {
    if (this.isStaleOverGameOver(local, incoming)) return false;
    if (
      local.status !== 'WAITING' &&
      incoming.status !== 'WAITING' &&
      (incoming.towerRestoreVersion ?? 1) < (local.towerRestoreVersion ?? 1)
    ) {
      return false;
    }
    if ((incoming.towerRestoreVersion ?? 1) > (local.towerRestoreVersion ?? 1)) return true;
    if (incoming.rulesMode !== local.rulesMode) return true;
    if (Boolean(incoming.powerUpsEnabled ?? true) !== Boolean(local.powerUpsEnabled ?? true)) {
      return true;
    }
    if (incoming.blocksMovedCount > local.blocksMovedCount) return true;
    if (incoming.status !== local.status) return true;
    if (incoming.currentTurnIndex !== local.currentTurnIndex) return true;
    if (incoming.turnStartedAt !== local.turnStartedAt) return true;
    if (incoming.settlingStartedAt !== local.settlingStartedAt) return true;
    if ((incoming.burningBlock?.blockId ?? null) !== (local.burningBlock?.blockId ?? null)) {
      return true;
    }
    if (incoming.players.length !== local.players.length) return true;
    if (incoming.players.some((p, i) => p.powerUp !== local.players[i]?.powerUp)) return true;
    if (incoming.activeBlockId !== local.activeBlockId) return true;
    if (incoming.presetMode !== local.presetMode) return true;
    if ((incoming.superPowerUpsEnabled !== false) !== (local.superPowerUpsEnabled !== false)) {
      return true;
    }
    if (
      JSON.stringify(incoming.customConfig ?? null) !==
      JSON.stringify(local.customConfig ?? null)
    ) {
      return true;
    }
    if (
      JSON.stringify(incoming.groupEffort ?? null) !==
      JSON.stringify(local.groupEffort ?? null)
    ) {
      return true;
    }
    if (incoming.turnDurationMs !== local.turnDurationMs) return true;
    if ((incoming.pullsRemainingThisTurn ?? 1) !== (local.pullsRemainingThisTurn ?? 1)) return true;
    if (Boolean(incoming.activeTurnLeadBlock) !== Boolean(local.activeTurnLeadBlock)) return true;
    if (Boolean(incoming.activeTurnTungstenBlock) !== Boolean(local.activeTurnTungstenBlock)) return true;
    if (Boolean(incoming.activeTurnBurningHand) !== Boolean(local.activeTurnBurningHand)) return true;
    if (Boolean(incoming.activeTurnInferno) !== Boolean(local.activeTurnInferno)) return true;
    if (Boolean(incoming.activeTurnShotClock) !== Boolean(local.activeTurnShotClock)) return true;
    if (Boolean(incoming.activeTurnSpeedrunWager) !== Boolean(local.activeTurnSpeedrunWager)) return true;
    if (Boolean(incoming.activeTurnSmokeScreen) !== Boolean(local.activeTurnSmokeScreen)) return true;
    if ((incoming.activeTurnZoneCall ?? null) !== (local.activeTurnZoneCall ?? null)) return true;
    if ((incoming.activeTurnRowCall ?? null) !== (local.activeTurnRowCall ?? null)) return true;
    if ((incoming.pieceOnHandBlockId ?? null) !== (local.pieceOnHandBlockId ?? null)) return true;
    if (Boolean(incoming.superglueArmed) !== Boolean(local.superglueArmed)) return true;
    if (Boolean(incoming.easyExtractActive) !== Boolean(local.easyExtractActive)) return true;
    if (Boolean(incoming.blinkPlaceArmed) !== Boolean(local.blinkPlaceArmed)) return true;
    if (
      getActiveMirageBlocks(incoming)
        .map((m) => m.id)
        .join(',') !==
      getActiveMirageBlocks(local)
        .map((m) => m.id)
        .join(',')
    ) {
      return true;
    }
    if (Boolean(incoming.nextTurnLeadBlock) !== Boolean(local.nextTurnLeadBlock)) return true;
    if (Boolean(incoming.nextTurnBurningHand) !== Boolean(local.nextTurnBurningHand)) return true;
    if (Boolean(incoming.nextTurnDoublePull) !== Boolean(local.nextTurnDoublePull)) return true;
    if (Boolean(incoming.nextTurnShotClock) !== Boolean(local.nextTurnShotClock)) return true;
    if (Boolean(incoming.nextTurnSpeedrunWager) !== Boolean(local.nextTurnSpeedrunWager)) return true;
    if (Boolean(incoming.nextTurnSmokeScreen) !== Boolean(local.nextTurnSmokeScreen)) return true;
    if ((incoming.activeTurnZoneCall ?? null) !== (local.activeTurnZoneCall ?? null)) return true;
    if ((incoming.nextTurnZoneCall ?? null) !== (local.nextTurnZoneCall ?? null)) return true;
    if ((incoming.nextTurnRowCall ?? null) !== (local.nextTurnRowCall ?? null)) return true;
    if (Boolean(incoming.nextTurnTungstenBlock) !== Boolean(local.nextTurnTungstenBlock)) return true;
    if ((incoming.mirageHellMist?.id ?? null) !== (local.mirageHellMist?.id ?? null)) return true;
    if ((incoming.abilityNotice?.id ?? null) !== (local.abilityNotice?.id ?? null)) return true;
    if ((incoming.superPullNotice?.id ?? null) !== (local.superPullNotice?.id ?? null)) return true;
    if (Boolean(incoming.bouncyCastleArmed) !== Boolean(local.bouncyCastleArmed)) return true;
    if ((incoming.shimWedges?.length ?? 0) !== (local.shimWedges?.length ?? 0)) return true;
    if ((incoming.pigeonLanding?.id ?? null) !== (local.pigeonLanding?.id ?? null)) return true;
    if ((incoming.discoFever?.startedAt ?? null) !== (local.discoFever?.startedAt ?? null)) return true;
    if ((incoming.babyOilPuddle?.id ?? null) !== (local.babyOilPuddle?.id ?? null)) return true;
    if (
      (incoming.babyOilPuddle?.turnsRemaining ?? 0) !==
      (local.babyOilPuddle?.turnsRemaining ?? 0)
    ) {
      return true;
    }
    if ((incoming.loosestPing?.startedAt ?? null) !== (local.loosestPing?.startedAt ?? null)) {
      return true;
    }
    if ((incoming.raptureState?.id ?? null) !== (local.raptureState?.id ?? null)) {
      return true;
    }
    if (
      (incoming.divineIntervention?.armedByPlayerId ?? null) !==
      (local.divineIntervention?.armedByPlayerId ?? null)
    ) {
      return true;
    }
    if ((incoming.divineAscension?.id ?? null) !== (local.divineAscension?.id ?? null)) {
      return true;
    }
    if ((incoming.smiteEffect?.id ?? null) !== (local.smiteEffect?.id ?? null)) {
      return true;
    }
    if ((incoming.karateSmash?.id ?? null) !== (local.karateSmash?.id ?? null)) {
      return true;
    }
    if ((incoming.lawAndOrder?.id ?? null) !== (local.lawAndOrder?.id ?? null)) {
      return true;
    }
    if ((incoming.thisAintMine?.id ?? null) !== (local.thisAintMine?.id ?? null)) {
      return true;
    }
    if ((incoming.standoff?.id ?? null) !== (local.standoff?.id ?? null)) {
      return true;
    }
    if ((incoming.standoff?.phase ?? null) !== (local.standoff?.phase ?? null)) {
      return true;
    }
    if (
      Boolean(incoming.activeTurnNoPowerUpPickup) !==
      Boolean(local.activeTurnNoPowerUpPickup)
    ) {
      return true;
    }
    if ((incoming.dramaticBanner?.id ?? null) !== (local.dramaticBanner?.id ?? null)) {
      return true;
    }
    if (incoming.blocks.length !== local.blocks.length) return true;
    if (
      incoming.blocks.some(
        (b, i) =>
          b.layer !== local.blocks[i]?.layer ||
          b.slot !== local.blocks[i]?.slot ||
          b.effect !== local.blocks[i]?.effect ||
          b.burnTurnsRemaining !== local.blocks[i]?.burnTurnsRemaining ||
          b.hasMysteryPowerUp !== local.blocks[i]?.hasMysteryPowerUp ||
          b.isRemoved !== local.blocks[i]?.isRemoved ||
          Boolean(b.isHeavy) !== Boolean(local.blocks[i]?.isHeavy) ||
          Boolean(b.isTungsten) !== Boolean(local.blocks[i]?.isTungsten) ||
          Boolean(b.isGlued) !== Boolean(local.blocks[i]?.isGlued) ||
          Boolean(b.isBouncy) !== Boolean(local.blocks[i]?.isBouncy) ||
          Boolean(b.isPooped) !== Boolean(local.blocks[i]?.isPooped) ||
          (b.babyOilTurnsRemaining ?? 0) !== (local.blocks[i]?.babyOilTurnsRemaining ?? 0) ||
          (b.babyOilZones?.length ?? 0) !== (local.blocks[i]?.babyOilZones?.length ?? 0) ||
          (b.heavenlyTurnsRemaining ?? 0) !== (local.blocks[i]?.heavenlyTurnsRemaining ?? 0)
      )
    ) {
      return true;
    }
    return false;
  }

  private handlePeerPresenceLeave(departedClientId: string): void {
    if (!this.roomState || departedClientId === this.clientId) return;
    const idx = this.roomState.players.findIndex((p) => p.id === departedClientId);
    if (idx === -1) return;

    const departed = this.roomState.players[idx];

    if (this.roomState.status === 'WAITING') {
      const remaining = this.roomState.players.filter((p) => p.id !== departedClientId);
      if (remaining.length === 0 && this.client) {
        void this.client.from('jenga_rooms').delete().eq('room_id', this.roomState.roomId);
        return;
      }
      if (remaining.length > 0 && !remaining.some((p) => p.isHost)) {
        remaining[0] = { ...remaining[0], isHost: true };
      }
      const nextState: RoomState = {
        ...this.roomState,
        players: remaining,
        currentTurnIndex: 0,
      };
      if (nextState.players[0]?.id === this.clientId) {
        void this.commitAndBroadcastState(nextState);
        void this.broadcastSystemChat(`${departed.name} left the lobby.`, '👋');
      } else {
        this.applyLocalRoomState(nextState);
      }
      return;
    }

    // Active / finished match: mark disconnected and let coordinator enforce 12s grace period
    const updatedPlayers = this.roomState.players.map((p) =>
      p.id === departedClientId ? { ...p, connected: false } : p
    );
    if (departed.isHost) {
      const firstConnectedIdx = updatedPlayers.findIndex((p) => p.connected);
      if (firstConnectedIdx !== -1) {
        updatedPlayers.forEach((p, i) => {
          updatedPlayers[i] = { ...p, isHost: i === firstConnectedIdx };
        });
      }
    }

    const updatedState: RoomState = {
      ...this.roomState,
      players: updatedPlayers,
    };
    this.applyLocalRoomState(updatedState);

    if (!this.isCoordinator()) return;

    void this.persistState(updatedState);
    if (updatedState.status === 'PLAYING' || updatedState.status === 'SETTLING') {
      void this.broadcastSystemChat(
        `${departed.name} disconnected. Waiting ${DISCONNECT_GRACE_MS / 1000}s for reconnection...`,
        '⚡'
      );

      const existing = this.disconnectTimers.get(departedClientId);
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }

      const timer = window.setTimeout(() => {
        this.disconnectTimers.delete(departedClientId);
        void this.finalizeDisconnectedPlayer(departedClientId, departed.name);
      }, DISCONNECT_GRACE_MS);

      this.disconnectTimers.set(departedClientId, timer);
    }
  }

  private async finalizeDisconnectedPlayer(
    departedId: string,
    departedName: string
  ): Promise<void> {
    if (!this.roomState || !this.isCoordinator()) return;
    if (this.roomState.status !== 'PLAYING' && this.roomState.status !== 'SETTLING') return;

    const target = this.roomState.players.find((p) => p.id === departedId);
    if (!target || target.connected) return;

    const remainingConnected = this.roomState.players.filter((p) => p.connected);
    if (remainingConnected.length <= 1) {
      const ended = this.buildEndedState(
        this.roomState,
        target.id,
        'PLAYER_DISCONNECTED'
      );
      await this.commitAndBroadcastState(ended);
      await this.broadcastSystemChat(
        `${departedName} failed to reconnect and forfeited the match.`,
        '🏳️'
      );
      return;
    }

    const activePlayer = this.roomState.players[this.roomState.currentTurnIndex];
    if (activePlayer?.id === target.id) {
      const nextState: RoomState = {
        ...this.roomState,
        activeBlockId: null,
        status: 'PLAYING',
        settlingStartedAt: null,
        turnStartedAt: this.getServerNow(),
        currentTurnIndex: this.findNextConnectedPlayerIndex(
          this.roomState,
          this.roomState.currentTurnIndex
        ),
      };
      await this.commitAndBroadcastState(nextState);
    }
    await this.broadcastSystemChat(
      `${departedName} timed out from disconnect. Match continues.`,
      '➡️'
    );
  }

  public async createRoom(rawPlayerName: string): Promise<void> {
    if (!this.client || !this.config.isConfigured) {
      this.callbacks?.onError('Please enter your Supabase URL and Anon Key first.');
      return;
    }

    const versionCheck = await this.checkServerVersion();
    if (!versionCheck.allowed) {
      this.callbacks?.onError(
        `Update required: your client (v${versionCheck.currentVersion}) is older than the minimum online version (v${versionCheck.minVersion}).`
      );
      return;
    }

    await this.leaveRoom();
    await this.syncServerClock();

    let roomId = generateRoomCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data } = await this.client
        .from('jenga_rooms')
        .select('room_id')
        .eq('room_id', roomId)
        .maybeSingle();
      if (!data) break;
      roomId = generateRoomCode();
    }

    const initialBlocks = createInitialBlocks();
    const hostPlayer: Player = {
      id: this.clientId,
      name: sanitizePlayerName(rawPlayerName),
      score: 0,
      isHost: true,
      connected: true,
      eliminated: false,
      clientVersion: this.clientVersion,
    };

    const initialState: RoomState = {
      roomId,
      status: 'WAITING',
      rulesMode: 'CLASSIC',
      presetMode: 'STANDARD',
      customConfig: createDefaultCustomConfig(),
      powerUpsEnabled: true,
      superPowerUpsEnabled: true,
      players: [hostPlayer],
      currentTurnIndex: 0,
      startingPlayerIndex: 0,
      turnStartedAt: this.getServerNow(),
      turnDurationMs: TURN_DURATION_MS,
      settlingStartedAt: null,
      settlingDurationMs: SETTLING_DURATION_MS,
      activeBlockId: null,
      blocksMovedCount: 0,
      blocks: initialBlocks,
      lastStableBlocks: cloneBlocks(initialBlocks),
      towerRestoreVersion: 1,
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
      winnerId: null,
      loserId: null,
      gameOverReason: null,
    };

    try {
      const authoritativeState = await this.persistState(initialState, true, true);
      await this.subscribeToRoomChannel(roomId);
      this.applyLocalRoomState(authoritativeState);
    } catch (error) {
      if (!(error instanceof Error && /CLIENT_UPDATE_REQUIRED/i.test(error.message))) {
        const msg = error instanceof Error ? error.message : 'Failed to create Supabase room.';
        this.callbacks?.onError(msg);
      }
    }
  }

  public async joinRoom(rawRoomId: string, rawPlayerName: string): Promise<void> {
    if (!this.client || !this.config.isConfigured) {
      this.callbacks?.onError('Please enter your Supabase URL and Anon Key first.');
      return;
    }

    const roomId = rawRoomId.trim().toUpperCase();
    if (roomId.length < 4) {
      this.callbacks?.onError('Please enter a valid 6-character room code.');
      return;
    }

    const versionCheck = await this.checkServerVersion();
    if (!versionCheck.allowed) {
      this.callbacks?.onError(
        `Update required: your client (v${versionCheck.currentVersion}) is older than the minimum online version (v${versionCheck.minVersion}).`
      );
      return;
    }

    await this.syncServerClock();

    const { data, error } = await this.client
      .from('jenga_rooms')
      .select('state, updated_at')
      .eq('room_id', roomId)
      .maybeSingle();

    if (error) {
      if (/CLIENT_UPDATE_REQUIRED/i.test(error.message)) {
        if (!this.config.isCustomServer) {
          const matched = error.message.match(/v(\d+\.\d+\.\d+)/i);
          const minVersion = matched ? matched[1] : 'latest';
          this.callbacks?.onUpdateRequired?.({
            minVersion,
            currentVersion: this.clientVersion,
          });
        }
        this.callbacks?.onError(
          `Your game version (v${this.clientVersion}) is outdated on this server.`
        );
        return;
      }
      this.callbacks?.onError(`Could not look up room: ${error.message}`);
      return;
    }

    if (!data?.state) {
      this.callbacks?.onError(`Room "${roomId}" was not found.`);
      return;
    }

    const room = data.state as RoomState;
    const playerName = sanitizePlayerName(rawPlayerName);

    let updatedPlayers = [...room.players];
    let reconnected = false;

    const existingById = updatedPlayers.findIndex((p) => p.id === this.clientId);
    const disconnectedByName = updatedPlayers.findIndex(
      (p) => !p.connected && p.name.toLowerCase() === playerName.toLowerCase()
    );

    if (existingById !== -1) {
      updatedPlayers[existingById] = {
        ...updatedPlayers[existingById],
        name: playerName,
        connected: true,
        clientVersion: this.clientVersion,
      };
      reconnected = true;
    } else if (disconnectedByName !== -1) {
      const oldId = updatedPlayers[disconnectedByName].id;
      updatedPlayers[disconnectedByName] = {
        ...updatedPlayers[disconnectedByName],
        id: this.clientId,
        connected: true,
        clientVersion: this.clientVersion,
      };
      if (room.winnerId === oldId) room.winnerId = this.clientId;
      if (room.loserId === oldId) room.loserId = this.clientId;
      reconnected = true;
    } else {
      if (room.status !== 'WAITING') {
        this.callbacks?.onError('This match is already in progress.');
        return;
      }
      if (updatedPlayers.length >= MAX_PLAYERS_PER_ROOM) {
        this.callbacks?.onError(
          `Room "${roomId}" is full (max ${MAX_PLAYERS_PER_ROOM} players).`
        );
        return;
      }

      const duplicateName = updatedPlayers.some(
        (p) => p.name.toLowerCase() === playerName.toLowerCase()
      );
      const uniqueName = duplicateName
        ? `${playerName.slice(0, 16)} #${updatedPlayers.length + 1}`
        : playerName;

      updatedPlayers.push({
        id: this.clientId,
        name: uniqueName,
        score: 0,
        isHost: updatedPlayers.length === 0,
        connected: true,
        clientVersion: this.clientVersion,
      });
    }

    const nextState: RoomState = {
      ...room,
      players: updatedPlayers,
    };

    try {
      await this.leaveRoom();
      const authoritativeState = await this.persistState(nextState, true);
      await this.subscribeToRoomChannel(roomId);
      this.applyLocalRoomState(authoritativeState);
      if (this.channel) {
        await this.channel.send({
          type: 'broadcast',
          event: 'room:state',
          payload: authoritativeState,
        });
      }

      const joinedPlayer = updatedPlayers.find((p) => p.id === this.clientId);
      await this.broadcastSystemChat(
        reconnected
          ? `${joinedPlayer?.name ?? 'A player'} reconnected!`
          : `${joinedPlayer?.name ?? 'A player'} joined the table.`,
        reconnected ? '🔌' : '🪵'
      );
    } catch (err) {
      if (!(err instanceof Error && /CLIENT_UPDATE_REQUIRED/i.test(err.message))) {
        const msg = err instanceof Error ? err.message : 'Failed to join room.';
        this.callbacks?.onError(msg);
      }
    }
  }

  public async setGameMode(
    rulesMode: GameRulesMode,
    presetMode: GamePresetMode
  ): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'WAITING') return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me?.isHost) return;
    const customConfig = this.roomState.customConfig ?? createDefaultCustomConfig();
    const effectiveRulesMode: GameRulesMode =
      presetMode === 'GROUP_EFFORT' ||
      presetMode === 'HOT_TOWER' ||
      presetMode === 'BOUNCE_HOUSE'
        ? 'CLASSIC'
        : rulesMode;
    const powerUpsOn =
      presetMode === 'STANDARD' ||
      presetMode === 'SUPER_STACK' ||
      presetMode === 'GROUP_EFFORT' ||
      presetMode === 'GUN_JENGA' ||
      (presetMode === 'CUSTOM' && customConfig.enabledPowerUps.length > 0);
    const freshBlocks = createInitialBlocks(powerUpsOn && presetMode !== 'GUN_JENGA');
    const nextState: RoomState = {
      ...this.roomState,
      rulesMode: effectiveRulesMode,
      presetMode,
      customConfig,
      powerUpsEnabled: powerUpsOn,
      blocks: freshBlocks,
      lastStableBlocks: cloneBlocks(freshBlocks),
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async setSuperPowerUpsEnabled(enabled: boolean): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'WAITING') return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me?.isHost) return;
    const nextState: RoomState = {
      ...this.roomState,
      superPowerUpsEnabled: enabled,
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async setRulesMode(rulesMode: GameRulesMode): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'WAITING') return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me?.isHost) return;
    const nextState: RoomState = {
      ...this.roomState,
      rulesMode,
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async setPresetMode(presetMode: GamePresetMode): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'WAITING') return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me?.isHost) return;
    const customConfig = this.roomState.customConfig ?? createDefaultCustomConfig();
    const powerUpsOn =
      presetMode === 'STANDARD' ||
      presetMode === 'SUPER_STACK' ||
      presetMode === 'GROUP_EFFORT' ||
      presetMode === 'GUN_JENGA' ||
      (presetMode === 'CUSTOM' && customConfig.enabledPowerUps.length > 0);
    const freshBlocks = createInitialBlocks(powerUpsOn && presetMode !== 'GUN_JENGA');
    const nextState: RoomState = {
      ...this.roomState,
      presetMode,
      customConfig,
      powerUpsEnabled: powerUpsOn,
      blocks: freshBlocks,
      lastStableBlocks: cloneBlocks(freshBlocks),
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async setCustomConfig(customConfig: CustomGameConfig): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'WAITING') return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me?.isHost) return;
    const powerUpsOn = customConfig.enabledPowerUps.length > 0;
    const nextState: RoomState = {
      ...this.roomState,
      presetMode: 'CUSTOM',
      customConfig,
      powerUpsEnabled: powerUpsOn,
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async setPowerUpsEnabled(enabled: boolean): Promise<void> {
    await this.setPresetMode(enabled ? 'STANDARD' : 'CLASSIC');
  }

  public async addBotPlayer(difficulty: BotDifficulty = 'NORMAL'): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'WAITING') return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me?.isHost) {
      this.callbacks?.onError('Only the host can add AI bots.');
      return;
    }
    if (this.roomState.players.length >= 6) {
      this.callbacks?.onError('Lobby is full (max 6 players).');
      return;
    }
    const existingBots = this.roomState.players.filter((p) => p.isBot).length;
    const baseName =
      difficulty === 'ADAPTIVE'
        ? '🧠 Adaptive AI'
        : difficulty === 'EASY'
          ? '🤖 Rookie Bot'
          : difficulty === 'HARD'
            ? '🤖 Grandmaster Bot'
            : '🤖 Timber Bot';
    const botName = existingBots === 0 ? baseName : `${baseName} #${existingBots + 1}`;
    const botPlayer: Player = {
      id: `bot-${nanoid(8)}`,
      name: botName,
      score: 0,
      isHost: false,
      connected: true,
      eliminated: false,
      isBot: true,
      botDifficulty: difficulty,
      clientVersion: APP_VERSION,
    };
    const nextState: RoomState = {
      ...this.roomState,
      players: [...this.roomState.players, botPlayer],
    };
    await this.commitAndBroadcastState(nextState, false, 'WAITING');
  }

  public async removeBotPlayer(botId: string): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'WAITING') return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me?.isHost) return;
    const target = this.roomState.players.find((p) => p.id === botId && p.isBot);
    if (!target) return;
    const nextState: RoomState = {
      ...this.roomState,
      players: this.roomState.players.filter((p) => p.id !== botId),
    };
    await this.commitAndBroadcastState(nextState, false, 'WAITING');
  }

  public async startGame(): Promise<void> {
    if (!this.roomState) return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me?.isHost) {
      this.callbacks?.onError('Only the host can start the match.');
      return;
    }
    if (this.roomState.status !== 'WAITING') return;

    const isGroupEffort = this.roomState.presetMode === 'GROUP_EFFORT';
    const isGunJenga = this.roomState.presetMode === 'GUN_JENGA';
    const powerUpsOn = isGroupEffort || isGunJenga || this.roomState.powerUpsEnabled !== false;
    const freshBlocks = createInitialBlocks(powerUpsOn && !isGunJenga);
    const resetPlayers = this.roomState.players.map((p) => ({
      ...p,
      score: 0,
      eliminated: false,
      powerUp: null,
      standoffPenaltyPulls: 0,
      pendingGunJengaPunishment: null,
    }));
    const serverNow = this.getServerNow();

    if (isGroupEffort) {
      const rolled = rollGroupEffortRound({
        players: resetPlayers,
        blocks: freshBlocks,
        existingMirages: [],
        roundNumber: 1,
        roundsSurvived: 0,
        peakLayers: INITIAL_LAYERS,
        wheelSpinNonce: 1,
        nowMs: serverNow,
      });
      const nextState: RoomState = {
        ...this.roomState,
        ...CLEAR_TURN_ABILITIES,
        powerUpsEnabled: true,
        status: 'PLAYING',
        startingPlayerIndex: 0,
        currentTurnIndex: 0,
        turnStartedAt: serverNow + GROUP_EFFORT_WHEEL_DURATION_MS,
        turnDurationMs: GROUP_EFFORT_ROUND_DURATION_MS,
        settlingStartedAt: null,
        activeBlockId: null,
        blocksMovedCount: 0,
        players: resetPlayers,
        winnerId: null,
        loserId: null,
        gameOverReason: null,
        burningBlock: null,
        mirageBlock: null,
        mirageBlocks: rolled.mirageBlocks,
        pigeonLanding: rolled.pigeonLanding,
        babyOilPuddle: rolled.babyOilPuddle,
        groupEffort: rolled.groupEffort,
        blocks: cloneBlocks(rolled.blocks),
        lastStableBlocks: cloneBlocks(rolled.blocks),
        towerRestoreVersion: 1,
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      await this.broadcastSystemChat(
        '🤝 Group Effort started! Everyone plays at once — spin your debuff wheel & stack together!',
        '🤝'
      );
      for (const note of rolled.announcements) {
        await this.broadcastSystemChat(note, '🎡');
      }
      return;
    }

    const nextState: RoomState = {
      ...this.roomState,
      ...CLEAR_TURN_ABILITIES,
      powerUpsEnabled: powerUpsOn,
      status: 'PLAYING',
      startingPlayerIndex: 0,
      currentTurnIndex: 0,
      turnStartedAt: serverNow,
      settlingStartedAt: null,
      activeBlockId: null,
      blocksMovedCount: 0,
      players: resetPlayers,
      winnerId: null,
      loserId: null,
      gameOverReason: null,
      burningBlock: null,
      groupEffort: null,
      gunJengaTurnsSinceStandoff: 0,
      gunJengaReward: null,
      blocks: freshBlocks,
      lastStableBlocks: cloneBlocks(freshBlocks),
      towerRestoreVersion: 1,
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
    };

    await this.commitAndBroadcastState(nextState);
    await this.broadcastSystemChat(
      nextState.presetMode === 'BOUNCE_HOUSE'
        ? 'Bounce House started! Every dropped block turns into a bouncy block!'
        : nextState.presetMode === 'GUN_JENGA'
          ? '🔫 GunJenga started! Every 5 turns everyone drops into an all-player Standoff — winner picks a Power-Up, losers spin the Punishment Wheel!'
          : nextState.presetMode === 'SUPER_STACK'
            ? 'Super Stack started! Only abilities with Super forms are enabled (1:3 Super chance)!'
            : nextState.rulesMode === 'ELIMINATION'
              ? 'Elimination Tower started! Last builder standing wins!'
              : 'Match started! Pull any block below the top layer.',
      nextState.presetMode === 'BOUNCE_HOUSE'
        ? '🏰'
        : nextState.presetMode === 'GUN_JENGA'
          ? '🔫'
        : nextState.presetMode === 'SUPER_STACK'
          ? '⚡'
          : nextState.rulesMode === 'ELIMINATION'
            ? '💥'
            : '🎯'
    );
  }

  public hoverBlock(blockId: number | null): void {
    if (!this.channel || !this.roomState || this.roomState.status !== 'PLAYING') return;
    if (this.roomState.presetMode !== 'GROUP_EFFORT') {
      const active = this.roomState.players[this.roomState.currentTurnIndex];
      if (active?.id !== this.clientId) return;
    }

    void this.channel.send({
      type: 'broadcast',
      event: 'block:hovered',
      payload: { blockId, playerId: this.clientId },
    });
  }

  public sendCoopDrag(payload: RemoteCoopDragPayload): void {
    if (!this.channel || !this.roomState || this.roomState.status !== 'PLAYING') return;
    if (this.roomState.presetMode !== 'GROUP_EFFORT') return;
    void this.channel.send({
      type: 'broadcast',
      event: 'coop:drag',
      payload,
    });
  }

  public sendCoopPlaceRequest(payload: CoopPlaceRequestPayload): void {
    if (!this.channel || !this.roomState || this.roomState.status !== 'PLAYING') return;
    if (this.roomState.presetMode !== 'GROUP_EFFORT') return;
    void this.channel.send({
      type: 'broadcast',
      event: 'coop:place_request',
      payload,
    });
  }

  public async markBlockPooped(blockId: number): Promise<void> {
    if (!this.roomState || (this.roomState.status !== 'PLAYING' && this.roomState.status !== 'SETTLING')) {
      return;
    }
    const target = this.roomState.blocks.find((b) => b.id === blockId);
    if (!target || target.isRemoved || target.isPooped) return;

    const mark = (b: typeof target) =>
      b.id === blockId ? { ...b, isPooped: true } : b;
    const nextState: RoomState = {
      ...this.roomState,
      blocks: this.roomState.blocks.map(mark),
      lastStableBlocks: this.roomState.lastStableBlocks.map(mark),
    };
    await this.commitAndBroadcastState(nextState);
    soundEngine.playPigeonPoop(true);
  }

  public async eagleGrabBlock(blockId: number): Promise<void> {
    if (
      !this.roomState ||
      (this.roomState.status !== 'PLAYING' && this.roomState.status !== 'SETTLING')
    ) {
      return;
    }
    const target = this.roomState.blocks.find((b) => b.id === blockId);
    if (!target || target.isRemoved || (target.heavenlyTurnsRemaining ?? 0) > 0) return;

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
    const nextState: RoomState = {
      ...this.roomState,
      blocks: this.roomState.blocks.map(removeBlock),
      lastStableBlocks: this.roomState.lastStableBlocks.map(removeBlock),
    };
    await this.commitAndBroadcastState(nextState);
    soundEngine.playAbility('EAGLE_LANDING', true);
  }

  private async applyGroupEffortGrab(
    playerId: string,
    blockId: number,
    committed: boolean
  ): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING') return;
    const ge = this.roomState.groupEffort;
    if (this.roomState.presetMode !== 'GROUP_EFFORT' || !ge) return;
    const ps = ge.playerStates[playerId];
    if (!ps || ps.completedRound) return;

    // Prevent grabbing a block already locked by another teammate
    const lockedByOther = Object.values(ge.playerStates).some(
      (other) => other.playerId !== playerId && !other.completedRound && other.activeBlockId === blockId
    );
    if (lockedByOther) return;
    if (ps.pieceOnHandBlockId === blockId) return;
    if (ps.activeBlockId !== null && ps.activeBlockId !== blockId) return;
    if (!isBlockSelectable(this.roomState.blocks, blockId)) return;
    if (!committed) return;

    const player = this.roomState.players.find((p) => p.id === playerId);
    const targetBlock = this.roomState.blocks.find((b) => b.id === blockId);
    if (!targetBlock || targetBlock.isRemoved) return;

    const collectedPowerUp = Boolean(targetBlock.hasMysteryPowerUp);
    const applyBurnNow =
      (ps.debuff === 'BURNING_HAND' || targetBlock.effect === 'BURN') &&
      ps.burningBlock?.blockId !== blockId;
    const applyLeadNow = ps.debuff === 'LEAD_BLOCK' && !targetBlock.isHeavy;

    const needsCommit =
      ps.activeBlockId !== blockId || collectedPowerUp || applyBurnNow || applyLeadNow;
    if (!needsCommit) return;

    let grantedPowerUp: PowerUpType | null = null;
    let nextPlayers = this.roomState.players;
    let nextBlocks = this.roomState.blocks;
    let nextStableBlocks = this.roomState.lastStableBlocks;
    let nextBurning = ps.burningBlock ?? null;

    if (collectedPowerUp) {
      grantedPowerUp = pickRandomPowerUp(
        GROUP_EFFORT_HELPFUL_POWER_UPS,
        getEffectiveSuperUpgradeChance(this.roomState)
      );
      if (grantedPowerUp) {
        nextPlayers = nextPlayers.map((p) =>
          p.id === playerId ? { ...p, powerUp: grantedPowerUp } : p
        );
      }
      nextBlocks = nextBlocks.map((b) =>
        b.id === blockId ? { ...b, hasMysteryPowerUp: false } : b
      );
      nextStableBlocks = nextStableBlocks.map((b) =>
        b.id === blockId ? { ...b, hasMysteryPowerUp: false } : b
      );
    }

    if (applyLeadNow) {
      nextBlocks = nextBlocks.map((b) =>
        b.id === blockId ? { ...b, isHeavy: true } : b
      );
      nextStableBlocks = nextStableBlocks.map((b) =>
        b.id === blockId ? { ...b, isHeavy: true } : b
      );
    }

    if (applyBurnNow) {
      nextBurning = {
        blockId,
        playerId,
        startedAt: this.getServerNow(),
        durationMs: BURN_DURATION_MS,
      };
      nextBlocks = nextBlocks.map((b) =>
        b.id === blockId
          ? { ...b, effect: 'BURN' as const, burnTurnsRemaining: BURN_MAX_TURNS }
          : b
      );
      nextStableBlocks = nextStableBlocks.map((b) =>
        b.id === blockId
          ? { ...b, effect: 'BURN' as const, burnTurnsRemaining: BURN_MAX_TURNS }
          : b
      );
    }

    const nextGe = {
      ...ge,
      playerStates: {
        ...ge.playerStates,
        [playerId]: {
          ...ps,
          activeBlockId: blockId,
          burningBlock: nextBurning,
        },
      },
    };

    const nextState: RoomState = {
      ...this.roomState,
      players: nextPlayers,
      blocks: nextBlocks,
      lastStableBlocks: nextStableBlocks,
      groupEffort: nextGe,
      ...(grantedPowerUp && isSuperPowerUp(grantedPowerUp)
        ? {
            superPullNotice: {
              id: Date.now() + Math.floor(Math.random() * 1000),
              powerUp: grantedPowerUp,
              playerId,
              playerName: player?.name ?? 'Teammate',
              createdAt: this.getServerNow(),
            },
          }
        : {}),
      ...(applyLeadNow
        ? {
            abilityNotice: {
              id: Date.now() + Math.floor(Math.random() * 1000) + 1,
              powerUp: 'LEAD_BLOCK' as PowerUpType,
              actorName: player?.name ?? 'Teammate',
              summary: `Block #${blockId + 1} turned into a 3× heavy Lead Block!`,
              isSuper: false,
              createdAt: this.getServerNow(),
            },
          }
        : applyBurnNow
          ? {
              abilityNotice: {
                id: Date.now() + Math.floor(Math.random() * 1000) + 1,
                powerUp: 'BURNING_HAND' as PowerUpType,
                actorName: player?.name ?? 'Teammate',
                summary: `Block #${blockId + 1} IGNITED — stack it within 10s!`,
                isSuper: false,
                createdAt: this.getServerNow(),
              },
            }
          : {}),
    };

    await this.commitAndBroadcastState(nextState);
    if (grantedPowerUp) {
      if (isSuperPowerUp(grantedPowerUp)) {
        soundEngine.playSuperPull(true);
      } else {
        soundEngine.playPowerUpCollect(true);
      }
    }
  }

  private async applyGroupEffortPowerUp(
    playerId: string,
    powerUp: PowerUpType
  ): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING') return;
    const ge = this.roomState.groupEffort;
    if (this.roomState.presetMode !== 'GROUP_EFFORT' || !ge) return;
    const ps = ge.playerStates[playerId];
    const player = this.roomState.players.find((p) => p.id === playerId);
    if (!ps || ps.completedRound || !player || player.powerUp !== powerUp) return;

    const nextPlayers = this.roomState.players.map((p) =>
      p.id === playerId ? { ...p, powerUp: null } : p
    );

    if (powerUp === 'EASY_EXTRACT') {
      if (ps.activeBlockId !== null) return;
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        abilityNotice: {
          id: Date.now() + Math.floor(Math.random() * 10000),
          powerUp: 'EASY_EXTRACT',
          actorName: player.name,
          summary: 'Anchored the tower during pull!',
          isSuper: false,
          createdAt: this.getServerNow(),
        },
        groupEffort: {
          ...ge,
          playerStates: {
            ...ge.playerStates,
            [playerId]: { ...ps, easyExtractActive: true },
          },
        },
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('EASY_EXTRACT', true);
      return;
    }

    if (powerUp === 'BLINK_PLACE') {
      if (ps.activeBlockId === null) return;
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        abilityNotice: {
          id: Date.now() + Math.floor(Math.random() * 10000),
          powerUp: 'BLINK_PLACE',
          actorName: player.name,
          summary: `Teleporting Block #${ps.activeBlockId + 1} straight to the top!`,
          isSuper: false,
          createdAt: this.getServerNow(),
        },
        groupEffort: {
          ...ge,
          playerStates: {
            ...ge.playerStates,
            [playerId]: { ...ps, blinkPlaceArmed: true },
          },
        },
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('BLINK_PLACE', true);
      return;
    }

    if (powerUp === 'PIECE_ON_HAND') {
      if (ps.activeBlockId !== null) return;
      const topSlot = getValidTopPlacements(this.roomState.blocks)[0];
      const newBlockId =
        this.roomState.blocks.reduce((max, b) => Math.max(max, b.id), -1) + 1;
      const pIdx = Math.max(
        0,
        this.roomState.players.findIndex((p) => p.id === playerId)
      );
      const angle = (pIdx * Math.PI * 2) / Math.max(1, this.roomState.players.length);
      const spawnedPos: Vec3 = [
        Number((Math.cos(angle) * 5.95).toFixed(3)),
        topSlot.position[1] + 0.85,
        Number((Math.sin(angle) * 5.95).toFixed(3)),
      ];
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
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        blocks: [...this.roomState.blocks, newBlock],
        abilityNotice: {
          id: Date.now() + Math.floor(Math.random() * 10000),
          powerUp: 'PIECE_ON_HAND',
          actorName: player.name,
          summary: 'Conjured an extra piece in mid-air — ready to place!',
          isSuper: false,
          createdAt: this.getServerNow(),
        },
        groupEffort: {
          ...ge,
          playerStates: {
            ...ge.playerStates,
            [playerId]: {
              ...ps,
              activeBlockId: newBlockId,
              pieceOnHandBlockId: newBlockId,
            },
          },
        },
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('PIECE_ON_HAND', true);
      return;
    }

    if (powerUp === 'LOOSEST_PING') {
      if (ps.activeBlockId !== null) return;
      const lockedByTeam = new Set<number>();
      for (const other of Object.values(ge.playerStates)) {
        if (!other.completedRound && other.activeBlockId !== null) {
          lockedByTeam.add(other.activeBlockId);
        }
      }
      const best = findLoosestSafestBlock(this.roomState.blocks, null, lockedByTeam);
      if (!best) return;
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        loosestPing: {
          blockId: best.id,
          startedAt: this.getServerNow(),
          durationMs: LOOSEST_PING_DURATION_MS,
          triggeredBy: player.name,
          visibleToAll: true,
        },
        abilityNotice: {
          id: Date.now() + Math.floor(Math.random() * 10000),
          powerUp: 'LOOSEST_PING',
          actorName: player.name,
          summary: `Scanned the tower — Block #${best.id + 1} is highlighted for everyone!`,
          isSuper: false,
          createdAt: this.getServerNow(),
        },
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('LOOSEST_PING', true);
      return;
    }

    if (powerUp === 'RETURN_RECEIPT') {
      if (ps.activeBlockId === null) return;
      const returnedBlockId = ps.activeBlockId;
      const orig = this.roomState.lastStableBlocks.find((b) => b.id === returnedBlockId);
      const nextBlocks = orig
        ? this.roomState.blocks.map((b) =>
            b.id === returnedBlockId
              ? {
                  ...b,
                  position: [...orig.position] as Vec3,
                  quaternion: [...orig.quaternion] as Quat,
                  layer: orig.layer,
                  slot: orig.slot,
                }
              : b
          )
        : this.roomState.blocks;
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        blocks: cloneBlocks(nextBlocks),
        abilityNotice: {
          id: Date.now() + Math.floor(Math.random() * 10000),
          powerUp: 'RETURN_RECEIPT',
          actorName: player.name,
          summary: `Safely returned Block #${returnedBlockId + 1}!`,
          isSuper: false,
          createdAt: this.getServerNow(),
        },
        groupEffort: {
          ...ge,
          playerStates: {
            ...ge.playerStates,
            [playerId]: {
              ...ps,
              activeBlockId: null,
              burningBlock: null,
              blinkPlaceArmed: false,
            },
          },
        },
        towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 1) + 1,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('RETURN_RECEIPT', true);
    }
  }

  private async clearGroupEffortEasyExtract(playerId: string): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING') return;
    const ge = this.roomState.groupEffort;
    if (this.roomState.presetMode !== 'GROUP_EFFORT' || !ge) return;
    const ps = ge.playerStates[playerId];
    if (!ps || !ps.easyExtractActive) return;

    const nextState: RoomState = {
      ...this.roomState,
      groupEffort: {
        ...ge,
        playerStates: {
          ...ge.playerStates,
          [playerId]: { ...ps, easyExtractActive: false },
        },
      },
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async completeGroupEffortPlayerPlacement(
    playerId: string,
    blockId: number,
    finalTransform: { position: Vec3; quaternion: Quat },
    targetLayer?: number,
    targetSlot?: number,
    supportBlockIds: number[] = []
  ): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING') return;
    const ge = this.roomState.groupEffort;
    if (this.roomState.presetMode !== 'GROUP_EFFORT' || !ge) return;
    if (!this.isCoordinator()) return;

    const ps = ge.playerStates[playerId];
    if (!ps || ps.completedRound) return;
    const player = this.roomState.players.find((p) => p.id === playerId);

    const fallbackSlot = getValidTopPlacements(this.roomState.blocks, blockId)[0];
    const resolvedLayer =
      typeof targetLayer === 'number' ? targetLayer : fallbackSlot.layer;
    const resolvedSlot =
      typeof targetSlot === 'number' ? targetSlot : fallbackSlot.slot;
    const applyGlue = ps.debuff === 'SUPERGLUE';
    const applyBouncy = ps.debuff === 'BOUNCY_CASTLE';

    const resolvedSupportIds = applyGlue
      ? supportBlockIds.length > 0
        ? supportBlockIds
        : this.roomState.blocks
            .filter(
              (b) =>
                !b.isRemoved &&
                b.id !== blockId &&
                b.layer === Math.max(0, resolvedLayer - 1)
            )
            .map((b) => b.id)
      : [];

    const inheritedOilTurns = getInheritedBabyOilTurns(
      this.roomState.blocks,
      blockId,
      resolvedLayer,
      supportBlockIds
    );

    const nextPlayers = this.roomState.players.map((p) =>
      p.id === playerId ? { ...p, score: p.score + 1 } : p
    );

    const nextBlocks = this.roomState.blocks.map((b) =>
      b.id === blockId
        ? {
            ...b,
            layer: resolvedLayer,
            slot: resolvedSlot,
            position: finalTransform.position,
            quaternion: finalTransform.quaternion,
            isRemoved: false,
            effect: null,
            burnTurnsRemaining: null,
            babyOilTurnsRemaining: inheritedOilTurns,
            babyOilZones: null,
            isGlued: applyGlue ? true : Boolean(b.isGlued),
            gluedToBlockIds: applyGlue ? resolvedSupportIds : b.gluedToBlockIds ?? [],
            isBouncy: applyBouncy ? true : Boolean(b.isBouncy),
          }
        : b
    );

    const nextPlayerStates = {
      ...ge.playerStates,
      [playerId]: {
        ...ps,
        activeBlockId: null,
        pieceOnHandBlockId: null,
        completedRound: true,
        easyExtractActive: false,
        blinkPlaceArmed: false,
        burningBlock: null,
      },
    };

    const { highestLayer } = getHighestOccupiedLayer(nextBlocks);
    const nextPeakLayers = Math.max(ge.peakLayers, Math.max(INITIAL_LAYERS, highestLayer + 1));

    const participatingIds = this.roomState.players
      .filter((p) => p.connected && !p.eliminated && nextPlayerStates[p.id])
      .map((p) => p.id);
    const allCompleted =
      participatingIds.length > 0 &&
      participatingIds.every((id) => nextPlayerStates[id]?.completedRound);

    const nextState: RoomState = {
      ...this.roomState,
      status: allCompleted ? 'SETTLING' : 'PLAYING',
      settlingStartedAt: allCompleted ? this.getServerNow() : null,
      blocksMovedCount: this.roomState.blocksMovedCount + 1,
      players: nextPlayers,
      blocks: nextBlocks,
      ...(applyGlue
        ? {
            abilityNotice: {
              id: Date.now() + Math.floor(Math.random() * 10000),
              powerUp: 'SUPERGLUE' as PowerUpType,
              actorName: player?.name ?? 'Teammate',
              summary: `Superglued Block #${blockId + 1} onto Row #${Math.max(1, resolvedLayer)}!`,
              isSuper: false,
              createdAt: this.getServerNow(),
            },
          }
        : {}),
      groupEffort: {
        ...ge,
        peakLayers: nextPeakLayers,
        playerStates: nextPlayerStates,
      },
    };

    await this.commitAndBroadcastState(nextState);
    if (applyGlue) {
      soundEngine.playSuperglueBond(true);
    }
    if (allCompleted) {
      await this.broadcastSystemChat(
        `✅ All teammates placed their blocks! Settling tower for 3s...`,
        '✅'
      );
    }
  }

  public broadcastSound(event: GlobalSoundEvent): void {
    if (!this.channel || !this.roomState) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'sfx:event',
      payload: event,
    });
  }

  public broadcastDramaticBanner(banner: DramaticBannerState): void {
    this.callbacks?.onDramaticBanner?.(banner);
    if (!this.channel || !this.roomState) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'banner:show',
      payload: banner,
    });
  }

  public grabBlock(blockId: number, committed: boolean): void {
    if (!this.channel || !this.roomState || this.roomState.status !== 'PLAYING') return;

    if (this.roomState.presetMode === 'GROUP_EFFORT' && this.roomState.groupEffort) {
      const ge = this.roomState.groupEffort;
      const myPs = ge.playerStates[this.clientId];
      if (!myPs || myPs.completedRound) return;
      const lockedByOther = Object.values(ge.playerStates).some(
        (other) =>
          other.playerId !== this.clientId &&
          !other.completedRound &&
          other.activeBlockId === blockId
      );
      if (lockedByOther) {
        this.callbacks?.onError('A teammate is already pulling that block!');
        return;
      }
      if (myPs.pieceOnHandBlockId === blockId) {
        void this.channel.send({
          type: 'broadcast',
          event: 'block:grabbed',
          payload: { blockId, playerId: this.clientId, committed: true },
        });
        return;
      }
      if (myPs.activeBlockId !== null && myPs.activeBlockId !== blockId) {
        this.callbacks?.onError('Single-block rule: finish moving your committed block first.');
        return;
      }
      if (!isBlockSelectable(this.roomState.blocks, blockId)) {
        this.callbacks?.onError('Illegal move: cannot pull from the top layer or incomplete top layer.');
        return;
      }
      void this.channel.send({
        type: 'broadcast',
        event: 'block:grabbed',
        payload: { blockId, playerId: this.clientId, committed },
      });
      if (!committed) return;
      if (this.isCoordinator()) {
        void this.applyGroupEffortGrab(this.clientId, blockId, true);
      } else {
        void this.channel.send({
          type: 'broadcast',
          event: 'coop:grab',
          payload: { playerId: this.clientId, blockId, committed: true },
        });
      }
      return;
    }

    const active = this.roomState.players[this.roomState.currentTurnIndex];
    if (!this.canControlActiveTurn(active)) return;
    const actingPlayerId = active!.id;

    // A block conjured via "Piece on Hand" is already pulled & committed in hand; allow immediate dragging/placing
    if (this.roomState.pieceOnHandBlockId === blockId) {
      void this.channel.send({
        type: 'broadcast',
        event: 'block:grabbed',
        payload: { blockId, playerId: actingPlayerId, committed: true },
      });
      return;
    }

    // A block levitated via "The Rapture" is already committed for the activating player to place on top
    if (this.roomState.raptureState?.blockId === blockId) {
      void this.channel.send({
        type: 'broadcast',
        event: 'block:grabbed',
        payload: { blockId, playerId: actingPlayerId, committed: true },
      });
      return;
    }

    // A hot-potato block tossed via "This ain't mine" is already pulled out & floating for the targeted player to place
    if (this.roomState.thisAintMine?.blockId === blockId) {
      void this.channel.send({
        type: 'broadcast',
        event: 'block:grabbed',
        payload: { blockId, playerId: actingPlayerId, committed: true },
      });
      return;
    }

    const clickedBlock = this.roomState.blocks.find((b) => b.id === blockId);
    if ((clickedBlock?.heavenlyTurnsRemaining ?? 0) > 0) {
      soundEngine.playHeavenlyDisallow(true);
      this.broadcastDramaticBanner({
        id: Date.now() + Math.floor(Math.random() * 1000),
        title: 'The heavens disallow this',
        subtitle: `Block #${blockId + 1} is protected by heavenly light (${clickedBlock?.heavenlyTurnsRemaining ?? 1} turns left)!`,
        tone: 'HEAVENLY',
        createdAt: this.getServerNow(),
        durationMs: 2800,
      });
      return;
    }

    if (this.roomState.activeBlockId !== null && this.roomState.activeBlockId !== blockId) {
      this.callbacks?.onError('Single-block rule: finish moving your committed block first.');
      return;
    }

    if (
      !isBlockSelectable(
        this.roomState.blocks,
        blockId,
        this.roomState.activeTurnZoneCall ?? null,
        getEffectiveRowCallConstraint(
          this.roomState.activeTurnRowCall,
          this.roomState.activeTurnRowCalls
        )
      )
    ) {
      const clicked = this.roomState.blocks.find((b) => b.id === blockId);
      if ((clicked?.infernoTurnsRemaining ?? 0) > 0) {
        soundEngine.playInfernoBurn(true);
        return;
      }
      const multiRows = this.roomState.activeTurnRowCalls;
      this.callbacks?.onError(
        Array.isArray(multiRows) && multiRows.length > 0
          ? `Raceoff Lock: You must pull from Rows ${multiRows.map((r) => `#${r + 1}`).join(' or ')}!`
          : typeof this.roomState.activeTurnRowCall === 'number'
            ? `Row Call: You must pull from Row #${this.roomState.activeTurnRowCall + 1}!`
            : this.roomState.activeTurnZoneCall
              ? `Zone Call: You must pull from the ${this.roomState.activeTurnZoneCall.toLowerCase()} third of the tower!`
              : 'Illegal move: cannot pull from the top layer or incomplete top layer.'
      );
      return;
    }

    void this.channel.send({
      type: 'broadcast',
      event: 'block:grabbed',
      payload: { blockId, playerId: this.clientId, committed },
    });

    if (!committed) return;

    const targetBlock = this.roomState.blocks.find((b) => b.id === blockId);
    const powerUpsOn = isPowerUpsActiveInRoom(this.roomState);
    const isHotTower = this.roomState.presetMode === 'HOT_TOWER';
    let grantedPowerUp: PowerUpType | null = null;
    const collectedPowerUp =
      powerUpsOn &&
      !this.roomState.activeTurnNoPowerUpPickup &&
      Boolean(targetBlock?.hasMysteryPowerUp);
    const applyInfernoCurseNow =
      powerUpsOn &&
      Boolean(this.roomState.activeTurnInferno) &&
      this.roomState.activeBlockId === null;
    const applyBurnCurseNow =
      ((powerUpsOn &&
        (Boolean(this.roomState.activeTurnBurningHand) || applyInfernoCurseNow)) ||
        isHotTower) &&
      this.roomState.burningBlock?.blockId !== blockId;
    const startedBurn =
      (powerUpsOn || isHotTower) &&
      (targetBlock?.effect === 'BURN' || applyBurnCurseNow) &&
      this.roomState.burningBlock?.blockId !== blockId;
    const applyLeadNow =
      powerUpsOn &&
      Boolean(this.roomState.activeTurnLeadBlock) &&
      !targetBlock?.isHeavy &&
      !targetBlock?.isTungsten;
    const applyTungstenNow =
      powerUpsOn &&
      Boolean(this.roomState.activeTurnTungstenBlock) &&
      !targetBlock?.isTungsten;
    const needsCommit =
      this.roomState.activeBlockId !== blockId ||
      collectedPowerUp ||
      startedBurn ||
      applyInfernoCurseNow ||
      applyLeadNow ||
      applyTungstenNow;

    if (!needsCommit) return;

    let nextPlayers = this.roomState.players;
    let nextBlocks = this.roomState.blocks;
    let nextStableBlocks = this.roomState.lastStableBlocks;
    let nextBurning = this.roomState.burningBlock ?? null;
    let nextActiveTurnLead = Boolean(this.roomState.activeTurnLeadBlock);
    let nextActiveTurnTungsten = Boolean(this.roomState.activeTurnTungstenBlock);
    let nextActiveTurnBurn = Boolean(this.roomState.activeTurnBurningHand);
    let nextActiveTurnInferno = Boolean(this.roomState.activeTurnInferno);
    let nextSuperPullNotice: SuperPullNoticeState | null | undefined = undefined;
    let nextAbilityNotice: AbilityNoticeState | null | undefined = undefined;
    const serverNow = this.getServerNow();

    if (collectedPowerUp) {
      grantedPowerUp = pickRandomPowerUp(
        getEffectivePowerUpPool(this.roomState),
        getEffectiveSuperUpgradeChance(this.roomState)
      );
      if (grantedPowerUp) {
        nextPlayers = nextPlayers.map((p, idx) =>
          idx === this.roomState!.currentTurnIndex ? { ...p, powerUp: grantedPowerUp } : p
        );
        if (isSuperPowerUp(grantedPowerUp)) {
          nextSuperPullNotice = {
            id: Date.now() + Math.floor(Math.random() * 1000),
            powerUp: grantedPowerUp,
            playerId: active.id,
            playerName: active.name,
            createdAt: serverNow,
          };
        }
      }
      nextBlocks = nextBlocks.map((b) =>
        b.id === blockId ? { ...b, hasMysteryPowerUp: false } : b
      );
      nextStableBlocks = nextStableBlocks.map((b) =>
        b.id === blockId ? { ...b, hasMysteryPowerUp: false } : b
      );
    }

    if (applyTungstenNow) {
      nextActiveTurnTungsten = false;
      nextBlocks = nextBlocks.map((b) =>
        b.id === blockId ? { ...b, isTungsten: true, isHeavy: false } : b
      );
      nextStableBlocks = nextStableBlocks.map((b) =>
        b.id === blockId ? { ...b, isTungsten: true, isHeavy: false } : b
      );
      nextAbilityNotice = {
        id: Date.now() + Math.floor(Math.random() * 1000) + 2,
        powerUp: 'TUNGSTEN_BLOCK',
        actorName: active.name,
        summary: `Block #${blockId + 1} turned into an ultra-heavy 10× Tungsten Block!`,
        isSuper: true,
        createdAt: serverNow,
      };
    } else if (applyLeadNow) {
      nextActiveTurnLead = false;
      nextBlocks = nextBlocks.map((b) =>
        b.id === blockId ? { ...b, isHeavy: true } : b
      );
      nextStableBlocks = nextStableBlocks.map((b) =>
        b.id === blockId ? { ...b, isHeavy: true } : b
      );
      nextAbilityNotice = {
        id: Date.now() + Math.floor(Math.random() * 1000) + 2,
        powerUp: 'LEAD_BLOCK',
        actorName: active.name,
        summary: `Block #${blockId + 1} turned into a 3× heavy Lead Block!`,
        isSuper: false,
        createdAt: serverNow,
      };
    }

    if (applyInfernoCurseNow) {
      nextActiveTurnInferno = false;
      const touchingIds = new Set(findTouchingBlockIds(nextBlocks, blockId));
      const infernoTurns = INFERNO_BLOCK_TURNS + 1;
      const markInferno = (b: BlockState) =>
        touchingIds.has(b.id)
          ? {
              ...b,
              infernoTurnsRemaining: Math.max(b.infernoTurnsRemaining ?? 0, infernoTurns),
            }
          : b;
      nextBlocks = nextBlocks.map(markInferno);
      nextStableBlocks = nextStableBlocks.map(markInferno);
      nextAbilityNotice = {
        id: Date.now() + Math.floor(Math.random() * 1000) + 3,
        powerUp: 'INFERNO',
        actorName: active.name,
        summary: `Inferno engulfed ${touchingIds.size} touching block${touchingIds.size === 1 ? '' : 's'} in cursed purple flames for 3 turns!`,
        isSuper: true,
        createdAt: serverNow,
      };
    }

    if (applyBurnCurseNow) {
      nextActiveTurnBurn = false;
      nextBlocks = nextBlocks.map((b) =>
        b.id === blockId
          ? { ...b, effect: 'BURN' as const, burnTurnsRemaining: BURN_MAX_TURNS }
          : b
      );
      nextStableBlocks = nextStableBlocks.map((b) =>
        b.id === blockId
          ? { ...b, effect: 'BURN' as const, burnTurnsRemaining: BURN_MAX_TURNS }
          : b
      );
    }

    if (startedBurn) {
      nextBurning = {
        blockId,
        playerId: active.id,
        startedAt: serverNow,
        durationMs: BURN_DURATION_MS,
      };
    }

    const nextState: RoomState = {
      ...this.roomState,
      activeBlockId: blockId,
      activeTurnLeadBlock: nextActiveTurnLead,
      activeTurnTungstenBlock: nextActiveTurnTungsten,
      activeTurnBurningHand: nextActiveTurnBurn,
      activeTurnInferno: nextActiveTurnInferno,
      players: nextPlayers,
      blocks: nextBlocks,
      lastStableBlocks: nextStableBlocks,
      burningBlock: nextBurning,
      ...(nextSuperPullNotice ? { superPullNotice: nextSuperPullNotice } : {}),
      ...(nextAbilityNotice ? { abilityNotice: nextAbilityNotice } : {}),
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
    };

    void this.commitAndBroadcastState(nextState);

    if (grantedPowerUp) {
      if (isSuperPowerUp(grantedPowerUp)) {
        soundEngine.playSuperPull(true);
      } else {
        soundEngine.playPowerUpCollect(true);
      }
    }
    if (applyInfernoCurseNow) {
      soundEngine.playInfernoBurn(true);
    }
    if (applyTungstenNow) {
      soundEngine.playTungstenTransform(true);
    } else if (applyLeadNow) {
      soundEngine.playLeadTransform(true);
    }
  }

  public async reportMirageGrabbed(): Promise<void> {
    if (
      !this.roomState ||
      this.roomState.status !== 'PLAYING' ||
      getActiveMirageBlocks(this.roomState).length === 0
    ) {
      return;
    }
    if (this.roomState.presetMode === 'GROUP_EFFORT') {
      const me = this.roomState.players.find((p) => p.id === this.clientId);
      if (!this.isCoordinator() && this.channel) {
        window.setTimeout(() => {
          void this.channel?.send({
            type: 'broadcast',
            event: 'coop:collapse',
            payload: {
              playerId: this.clientId,
              reasonText: `👻 ${me?.name ?? 'A teammate'} triggered a Mirage Block! Group Effort over!`,
            },
          });
        }, 680);
      }
      return;
    }

    const active = this.roomState.players[this.roomState.currentTurnIndex];
    if (!active || active.id !== this.clientId) return;

    const nextState: RoomState = {
      ...this.roomState,
      abilityNotice: {
        id: Date.now() + Math.floor(Math.random() * 10000),
        powerUp: 'MIRAGE_BLOCK',
        actorName: active.name,
        summary: "IT'S A TRAP! Grabbed a Mirage Block and yanked the tower skyward!",
        isSuper: false,
        createdAt: this.getServerNow(),
      },
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async clearEasyExtract(): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING') return;
    if (this.roomState.presetMode === 'GROUP_EFFORT' && this.roomState.groupEffort) {
      if (this.isCoordinator()) {
        await this.clearGroupEffortEasyExtract(this.clientId);
      } else if (this.channel) {
        void this.channel.send({
          type: 'broadcast',
          event: 'coop:clear_easy_extract',
          payload: { playerId: this.clientId },
        });
      }
      return;
    }

    const active = this.roomState.players[this.roomState.currentTurnIndex];
    if (!active || active.id !== this.clientId) return;
    if (!this.roomState.easyExtractActive) return;

    const nextState: RoomState = {
      ...this.roomState,
      easyExtractActive: false,
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async usePowerUp(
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
  ): Promise<void> {
    if (
      !this.roomState ||
      this.roomState.status !== 'PLAYING' ||
      this.roomState.powerUpsEnabled === false
    ) {
      return;
    }
    if (this.roomState.presetMode === 'GROUP_EFFORT' && this.roomState.groupEffort) {
      const me = this.roomState.players.find((p) => p.id === this.clientId);
      if (!me?.powerUp) return;
      if (this.isCoordinator()) {
        await this.applyGroupEffortPowerUp(this.clientId, me.powerUp);
      } else if (this.channel) {
        void this.channel.send({
          type: 'broadcast',
          event: 'coop:powerup',
          payload: { playerId: this.clientId, powerUp: me.powerUp },
        });
      }
      return;
    }

    const active = this.roomState.players[this.roomState.currentTurnIndex];
    const requestedActorId = options?.actorPlayerId;
    const requestedActor = requestedActorId
      ? this.roomState.players.find((p) => p.id === requestedActorId)
      : null;
    const actingForBot = Boolean(requestedActor?.isBot && this.isCoordinator());
    const effectiveActorId = actingForBot && requestedActor ? requestedActor.id : this.clientId;
    const meIdx = this.roomState.players.findIndex((p) => p.id === effectiveActorId);
    const me = meIdx >= 0 ? this.roomState.players[meIdx] : null;
    if (!me || !me.powerUp) return;

    const powerUp = me.powerUp;
    const isMyTurn = active?.id === effectiveActorId;

    const blockingAbility = getActiveBlockingAbilityLabel(
      this.roomState,
      this.getServerNow()
    );
    if (blockingAbility) {
      this.callbacks?.onError(
        `Cannot activate abilities while ${blockingAbility} is currently active!`
      );
      return;
    }

    const makeNotice = (
      pw: PowerUpType,
      actorName: string,
      summary: string
    ): AbilityNoticeState => ({
      id: Date.now() + Math.floor(Math.random() * 10000),
      powerUp: pw,
      actorName,
      summary,
      isSuper: isSuperPowerUp(pw),
      createdAt: this.getServerNow(),
    });

    // Any-turn abilities (usable on your own turn OR an opponent's turn!)
    if (powerUp === 'PIGEON_LANDING' || powerUp === 'EAGLE_LANDING') {
      const isEagle = powerUp === 'EAGLE_LANDING';
      const nextPlayers = this.roomState.players.map((p, idx) =>
        idx === meIdx ? { ...p, powerUp: null } : p
      );
      const cornerIndex = Math.floor(Math.random() * 4);
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        pigeonLanding: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          cornerIndex,
          spawnedAt: this.getServerNow(),
          ownerId: me.id,
          turnsRemaining: 1,
          isEagle,
        },
        abilityNotice: makeNotice(
          powerUp,
          me.name,
          isEagle
            ? 'A fierce Bald Eagle swoops onto the top row — poops twice & snatches an unpooped block!'
            : 'Summoned a plump pigeon onto the top of the tower!'
        ),
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility(powerUp, true);
      return;
    }

    if (powerUp === 'DISCO_FEVER') {
      const nextPlayers = this.roomState.players.map((p, idx) =>
        idx === meIdx ? { ...p, powerUp: null } : p
      );
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        discoFever: {
          startedAt: this.getServerNow(),
          durationMs: DISCO_FEVER_DURATION_MS,
          triggeredBy: me.name,
        },
        abilityNotice: makeNotice(
          'DISCO_FEVER',
          me.name,
          'Dropped the disco ball — groove through the bounce for 10s!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      return;
    }

    if (powerUp === 'BABY_OIL' || powerUp === 'DIDDY_PARTY') {
      const isDiddyParty = powerUp === 'DIDDY_PARTY';
      if (isMyTurn) {
        this.callbacks?.onError(
          `${POWER_UP_META[powerUp].name} can only be used on an opponent's turn!`
        );
        return;
      }
      const nextPlayers = this.roomState.players.map((p, idx) =>
        idx === meIdx ? { ...p, powerUp: null } : p
      );
      const aliveCount = Math.max(
        1,
        this.roomState.players.filter((p) => !p.eliminated && p.connected).length
      );
      const durationTurns = isDiddyParty
        ? DIDDY_PARTY_TURNS
        : aliveCount * BABY_OIL_ROUNDS;
      const oiledBlocks = isDiddyParty
        ? coatWholeTowerWithBabyOil(
            this.roomState.blocks,
            durationTurns,
            this.roomState.pieceOnHandBlockId
          )
        : coatTopLayerWithBabyOil(
            this.roomState.blocks,
            durationTurns,
            this.roomState.pieceOnHandBlockId
          );
      const oiledStable = isDiddyParty
        ? coatWholeTowerWithBabyOil(
            this.roomState.lastStableBlocks,
            durationTurns,
            this.roomState.pieceOnHandBlockId
          )
        : coatTopLayerWithBabyOil(
            this.roomState.lastStableBlocks,
            durationTurns,
            this.roomState.pieceOnHandBlockId
          );
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        blocks: oiledBlocks,
        lastStableBlocks: oiledStable,
        babyOilPuddle: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          spawnedAt: this.getServerNow(),
          triggeredBy: me.name,
          turnsRemaining: durationTurns,
          roundsTotal: isDiddyParty ? DIDDY_PARTY_TURNS : BABY_OIL_ROUNDS,
          ...(isDiddyParty ? { isDiddyParty: true } : {}),
        },
        abilityNotice: makeNotice(
          powerUp,
          me.name,
          isDiddyParty
            ? `DIDDY PARTY! Drenched the ENTIRE tower in slippery purple oil for ${DIDDY_PARTY_TURNS} turns!`
            : `Coated the top of the tower in slippery Baby Oil for ${BABY_OIL_ROUNDS} rounds!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility(powerUp, true);
      return;
    }

    if (powerUp === 'DIVINE_INTERVENTION' || powerUp === 'DIVINE_PROTECTION') {
      const isSuper = powerUp === 'DIVINE_PROTECTION';
      if (isMyTurn && this.roomState.activeBlockId !== null) {
        this.callbacks?.onError(
          `${POWER_UP_META[powerUp].name} can only be activated before pulling a block on your turn.`
        );
        return;
      }
      const nextPlayers = this.roomState.players.map((p, idx) =>
        idx === meIdx ? { ...p, powerUp: null } : p
      );
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        divineIntervention: {
          armedByPlayerId: me.id,
          armedByName: me.name,
          activatedOnOpponentTurn: !isMyTurn,
          persistentForTurn: isSuper,
        },
        abilityNotice: makeNotice(
          powerUp,
          me.name,
          isSuper
            ? 'Blessed the ENTIRE rest of this turn — tower restores every time it falls!'
            : isMyTurn
              ? 'Blessed this turn — any tower fall will be restored to its last stable state!'
              : `Watching over ${active?.name ?? 'this turn'} from above!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility(powerUp, true);
      return;
    }

    if (powerUp === 'SMITE' || powerUp === 'SUPER_SMITE') {
      const isSuper = powerUp === 'SUPER_SMITE';
      if (typeof blockId !== 'number') return;
      const smiteTarget = this.roomState.blocks.find((b) => b.id === blockId);
      if (!smiteTarget || smiteTarget.isRemoved) return;
      if ((smiteTarget.heavenlyTurnsRemaining ?? 0) > 0) {
        soundEngine.playHeavenlyDisallow(true);
        this.broadcastDramaticBanner({
          id: Date.now() + Math.floor(Math.random() * 1000),
          title: 'The heavens disallow this',
          subtitle: `Block #${blockId + 1} is protected by heavenly light (${smiteTarget.heavenlyTurnsRemaining} turns left)!`,
          tone: 'HEAVENLY',
          createdAt: this.getServerNow(),
          durationMs: 2800,
        });
        return;
      }
      const serverNow = this.getServerNow();
      const nextPlayers = this.roomState.players.map((p, idx) =>
        idx === meIdx ? { ...p, powerUp: null } : p
      );

      // For Super-Smite, lightning jumps to 2 random other non-removed, non-heavenly blocks!
      const chainedBlocks: BlockState[] = [];
      if (isSuper) {
        const eligibleChain = this.roomState.blocks.filter(
          (b) =>
            !b.isRemoved &&
            b.id !== blockId &&
            (b.heavenlyTurnsRemaining ?? 0) <= 0
        );
        const shuffled = [...eligibleChain].sort(() => Math.random() - 0.5);
        chainedBlocks.push(...shuffled.slice(0, 2));
      }
      const destroyedIds = new Set<number>([blockId, ...chainedBlocks.map((b) => b.id)]);

      const nextBlocks = this.roomState.blocks.map((b) =>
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
        this.roomState.activeBlockId !== null && destroyedIds.has(this.roomState.activeBlockId);
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        blocks: nextBlocks,
        activeBlockId: smitedWasActive ? null : this.roomState.activeBlockId,
        pieceOnHandBlockId:
          this.roomState.pieceOnHandBlockId !== null &&
          this.roomState.pieceOnHandBlockId !== undefined &&
          destroyedIds.has(this.roomState.pieceOnHandBlockId)
            ? null
            : this.roomState.pieceOnHandBlockId ?? null,
        raptureState:
          this.roomState.raptureState && destroyedIds.has(this.roomState.raptureState.blockId)
            ? null
            : this.roomState.raptureState ?? null,
        burningBlock:
          this.roomState.burningBlock && destroyedIds.has(this.roomState.burningBlock.blockId)
            ? null
            : this.roomState.burningBlock ?? null,
        smiteEffect: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          blockId,
          position: [...smiteTarget.position],
          triggeredAt: serverNow,
          activatedOnOpponentTurn: !isMyTurn,
          protectionExpiresAt: serverNow + SMITE_PROTECTION_DURATION_MS,
          triggeredByName: me.name,
          isSuper,
          chainedTargets: chainedBlocks.map((b) => ({
            blockId: b.id,
            position: [...b.position],
            quaternion: [...b.quaternion],
          })),
        },
        abilityNotice: makeNotice(
          powerUp,
          me.name,
          isSuper
            ? `Unleashed triple chain lightning — vaporized Block #${blockId + 1} and chained to ${chainedBlocks.length} more block${chainedBlocks.length === 1 ? '' : 's'}!`
            : `Called down pinpoint lightning and vaporized Block #${blockId + 1} into ash!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility(powerUp, true);
      return;
    }

    if (!isMyTurn) return;

    const nextPlayers = this.roomState.players.map((p, idx) =>
      idx === this.roomState!.currentTurnIndex ? { ...p, powerUp: null } : p
    );

    if (powerUp === 'THIS_AINT_MINE') {
      const pulledBlockId =
        typeof blockId === 'number' ? blockId : this.roomState.activeBlockId;
      if (pulledBlockId === null) {
        this.callbacks?.onError("Pull a block out of the tower before using This ain't mine!");
        return;
      }
      const connectedOpponents = this.roomState.players.filter(
        (p) => p.id !== active.id && p.connected && !p.eliminated
      );
      const fallbackOpponents = this.roomState.players.filter(
        (p) => p.id !== active.id && !p.eliminated
      );
      const targetPool =
        connectedOpponents.length > 0 ? connectedOpponents : fallbackOpponents;
      if (targetPool.length === 0) {
        this.callbacks?.onError("Need another active player to pass the block to!");
        return;
      }
      const targetPlayer = targetPool[Math.floor(Math.random() * targetPool.length)];
      const targetIdx = this.roomState.players.findIndex((p) => p.id === targetPlayer.id);
      if (targetIdx === -1) return;

      const serverNow = this.getServerNow();
      const topSlot = getValidTopPlacements(this.roomState.blocks, pulledBlockId)[0];
      const floatingPos: Vec3 = [5.85, topSlot.position[1] + 0.85, 0];
      const floatingQuat: Quat = [...topSlot.quaternion];
      const nextBlocks = this.roomState.blocks.map((b) =>
        b.id === pulledBlockId
          ? {
              ...b,
              position: floatingPos,
              quaternion: floatingQuat,
            }
          : b
      );

      const nextState: RoomState = {
        ...this.roomState,
        status: 'PLAYING',
        settlingStartedAt: null,
        players: nextPlayers,
        currentTurnIndex: targetIdx,
        turnStartedAt: serverNow,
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
          fromPlayerId: active.id,
          fromPlayerName: active.name,
          toPlayerId: targetPlayer.id,
          toPlayerName: targetPlayer.name,
          startedAt: serverNow,
          durationMs: THIS_AINT_MINE_DURATION_MS,
        },
        dramaticBanner: {
          id: Date.now() + Math.floor(Math.random() * 1000) + 1,
          title: "This ain't mine!",
          subtitle: `${active.name} tossed Block #${pulledBlockId + 1} to ${targetPlayer.name} — 7 SECONDS to place it!`,
          tone: 'HOT_POTATO',
          createdAt: serverNow,
          durationMs: 2800,
        },
        abilityNotice: makeNotice(
          'THIS_AINT_MINE',
          active.name,
          `Tossed Block #${pulledBlockId + 1} to ${targetPlayer.name} — 7 SECONDS to place it!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('THIS_AINT_MINE', true);
      return;
    }

    if (powerUp === 'THE_RAPTURE') {
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError('The Rapture can only be used before pulling a block.');
        return;
      }
      const candidates = this.roomState.blocks.filter((b) =>
        isBlockSelectable(
          this.roomState!.blocks,
          b.id,
          this.roomState!.activeTurnZoneCall ?? null,
          this.roomState!.activeTurnRowCall ?? null
        )
      );
      if (candidates.length === 0) {
        this.callbacks?.onError('No eligible block available for The Rapture!');
        return;
      }
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      const topSlot = getValidTopPlacements(this.roomState.blocks, chosen.id)[0];
      const serverNow = this.getServerNow();
      const targetHoldPos: Vec3 = [
        chosen.position[0],
        topSlot.position[1] + 0.9,
        chosen.position[2],
      ];
      const nextBlocks = this.roomState.blocks.map((b) =>
        b.id === chosen.id
          ? {
              ...b,
              heavenlyTurnsRemaining: HEAVENLY_BLOCK_TURNS + 1,
              effect: null,
              burnTurnsRemaining: null,
              hasMysteryPowerUp: false,
            }
          : b
      );
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        activeBlockId: chosen.id,
        blocks: nextBlocks,
        raptureState: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          blockId: chosen.id,
          ownerId: active.id,
          startedAt: serverNow,
          originPos: [...chosen.position],
          targetHoldPos,
          targetQuat: [...topSlot.quaternion],
        },
        abilityNotice: makeNotice(
          'THE_RAPTURE',
          active.name,
          `Heavenly light lifted Block #${chosen.id + 1} straight to the top — blessed for ${HEAVENLY_BLOCK_TURNS} turns!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('THE_RAPTURE', true);
      return;
    }

    if (powerUp === 'LOOSEST_PING') {
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError('Loosest Block Ping can only be used before pulling a block.');
        return;
      }
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        abilityNotice: makeNotice(
          'LOOSEST_PING',
          me.name,
          'Scanned the tower with sonar for the loosest, safest block!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('LOOSEST_PING', true);
      return;
    }

    if (powerUp === 'SHIM') {
      if (this.roomState.activeBlockId !== null || !options?.shimWedge) {
        this.callbacks?.onError('Shim can only be tucked before pulling a block.');
        return;
      }
      const existingShims = this.roomState.shimWedges ?? [];
      const newWedge: ShimWedgeState = {
        ...options.shimWedge,
        id: Date.now() + Math.floor(Math.random() * 1000),
      };
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        shimWedges: [...existingShims, newWedge],
        abilityNotice: makeNotice(
          'SHIM',
          me.name,
          `Tucked a stabilizing wooden Shim wedge into Row #${newWedge.layer + 1}!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('SHIM', true);
      return;
    }

    if (powerUp === 'ROW_CALL') {
      const selectable = getSelectableRowCallLayers(this.roomState.blocks);
      const chosenRow =
        typeof options?.rowCall === 'number' && selectable.includes(options.rowCall)
          ? options.rowCall
          : selectable[0];
      if (typeof chosenRow !== 'number') {
        this.callbacks?.onError('No eligible inner row available for Row Call.');
        return;
      }
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        nextTurnRowCall: chosenRow,
        abilityNotice: makeNotice(
          'ROW_CALL',
          me.name,
          `Locked the next player strictly into Row #${chosenRow + 1}!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('ROW_CALL', true);
      return;
    }

    if (powerUp === 'ZONE_CALL') {
      const zone: ZoneCallTarget = options?.zoneCall ?? 'MIDDLE';
      const zoneLabel = zone === 'BOTTOM' ? 'Bottom' : zone === 'TOP' ? 'Top' : 'Middle';
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        nextTurnZoneCall: zone,
        abilityNotice: makeNotice(
          'ZONE_CALL',
          me.name,
          `Locked the next player into the ${zoneLabel} third of the tower!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('ZONE_CALL', true);
      return;
    }

    if (powerUp === 'PIECE_ON_HAND') {
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError('Piece on Hand can only be used before pulling a block.');
        return;
      }
      const topSlot = getValidTopPlacements(this.roomState.blocks)[0];
      const newBlockId =
        this.roomState.blocks.reduce((max, b) => Math.max(max, b.id), -1) + 1;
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
        isTungsten: false,
        isGlued: false,
        gluedToBlockIds: [],
      };
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        activeBlockId: newBlockId,
        pieceOnHandBlockId: newBlockId,
        blocks: [...this.roomState.blocks, newBlock],
        abilityNotice: makeNotice(
          'PIECE_ON_HAND',
          me.name,
          'Conjured an extra piece straight into mid-air — ready to place!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('PIECE_ON_HAND', true);
      return;
    }

    if (powerUp === 'BOUNCY_CASTLE') {
      if (this.roomState.activeBlockId === null) {
        this.callbacks?.onError('Bouncy Castle can only be activated after pulling/locking a block.');
        return;
      }
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        bouncyCastleArmed: true,
        abilityNotice: makeNotice(
          'BOUNCY_CASTLE',
          me.name,
          'Next placed block will turn into a bouncy trampoline!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('BOUNCY_CASTLE', true);
      return;
    }

    // Non-targeted instant / self-buff / next-turn curse abilities
    if (powerUp === 'BURNING_HAND' || powerUp === 'INFERNO') {
      const isInferno = powerUp === 'INFERNO';
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        ...(isInferno ? { nextTurnInferno: true } : { nextTurnBurningHand: true }),
        abilityNotice: makeNotice(
          powerUp,
          active.name,
          isInferno
            ? "Armed INFERNO — all blocks touching the next player's pull will burn & lock for 3 turns!"
            : "Next player's pulled block will ignite with a 10s burn timer!"
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility(powerUp, true);
      return;
    }

    if (powerUp === 'SHOT_CLOCK') {
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        nextTurnShotClock: true,
        abilityNotice: makeNotice(
          'SHOT_CLOCK',
          active.name,
          "Cut the next player's turn timer in half (22.5s)!"
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('SHOT_CLOCK', true);
      return;
    }

    if (powerUp === 'MIRAGE_BLOCK' || powerUp === 'MIRAGE_HELL') {
      const isSuper = powerUp === 'MIRAGE_HELL';
      const targetCount = isSuper ? 3 : 1;
      const existingMirages = getActiveMirageBlocks(this.roomState);
      const nextMirages = [...existingMirages];
      let spawnedCount = 0;
      for (let i = 0; i < targetCount; i++) {
        const gap = findEmptyGapSlot(this.roomState.blocks, nextMirages);
        if (!gap) break;
        nextMirages.push({
          id: Date.now() * 10 + nextMirages.length + Math.floor(Math.random() * 1000) + i * 17,
          layer: gap.layer,
          slot: gap.slot,
          position: gap.position,
          quaternion: gap.quaternion,
          ownerId: active.id,
        });
        spawnedCount++;
      }
      if (spawnedCount === 0) {
        this.callbacks?.onError(
          `${POWER_UP_META[powerUp].name} needs an unoccupied empty gap in the tower first.`
        );
        return;
      }
      const serverNow = this.getServerNow();
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        mirageBlock: null,
        mirageBlocks: nextMirages,
        ...(isSuper
          ? {
              mirageHellMist: {
                id: Date.now() + Math.floor(Math.random() * 1000),
                startedAt: serverNow,
                durationMs: MIRAGE_HELL_MIST_DURATION_MS,
                triggeredByName: active.name,
              },
            }
          : {}),
        abilityNotice: makeNotice(
          powerUp,
          active.name,
          isSuper
            ? `Shrouded the tower in 3s purple mist & spawned ${spawnedCount} Mirage Blocks into the gaps!`
            : 'Secretly spawned a Mirage Block somewhere in the tower...'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility(powerUp, true);
      return;
    }

    if (powerUp === 'BLINK_PLACE') {
      if (this.roomState.activeBlockId === null) {
        this.callbacks?.onError('Blink Place requires a locked block first.');
        return;
      }
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        blinkPlaceArmed: true,
        abilityNotice: makeNotice(
          'BLINK_PLACE',
          active.name,
          'Armed Blink Place — extracted block will teleport straight onto the top!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('BLINK_PLACE', true);
      return;
    }

    if (powerUp === 'SMOKE_SCREEN') {
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        nextTurnSmokeScreen: true,
        abilityNotice: makeNotice(
          'SMOKE_SCREEN',
          active.name,
          'Dense fog will blanket the bottom half on the next turn!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('SMOKE_SCREEN', true);
      return;
    }

    if (powerUp === 'RETURN_RECEIPT') {
      if (this.roomState.activeBlockId === null) {
        this.callbacks?.onError('Return Receipt requires a locked block in your hand first.');
        return;
      }
      const returnedBlockId = this.roomState.activeBlockId;
      const restored = sanitizeStableBlocks(
        this.roomState.lastStableBlocks.length > 0
          ? this.roomState.lastStableBlocks
          : this.roomState.blocks,
        this.roomState.lastStableBlocks
      );
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        activeBlockId: null,
        pieceOnHandBlockId: null,
        burningBlock:
          this.roomState.burningBlock?.blockId === returnedBlockId
            ? null
            : this.roomState.burningBlock ?? null,
        easyExtractActive: false,
        blocks: cloneBlocks(restored),
        lastStableBlocks: cloneBlocks(restored),
        towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 1) + 1,
        abilityNotice: makeNotice(
          'RETURN_RECEIPT',
          active.name,
          'Returned their locked block cleanly to pick another one!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('RETURN_RECEIPT', true);
      return;
    }

    if (powerUp === 'TUNGSTEN_BLOCK') {
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        nextTurnTungstenBlock: true,
        abilityNotice: makeNotice(
          'TUNGSTEN_BLOCK',
          active.name,
          "Next player's pulled block will become a 10× MASS Tungsten Block!"
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('TUNGSTEN_BLOCK', true);
      return;
    }

    if (powerUp === 'LEAD_BLOCK') {
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        nextTurnLeadBlock: true,
        abilityNotice: makeNotice(
          'LEAD_BLOCK',
          active.name,
          "Next player's pulled block will have 3× mass!"
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('LEAD_BLOCK', true);
      return;
    }

    if (powerUp === 'SUPERGLUE') {
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        superglueArmed: true,
        abilityNotice: makeNotice(
          'SUPERGLUE',
          active.name,
          'Next placed block will permanently bond to the layer below!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('SUPERGLUE', true);
      return;
    }

    if (powerUp === 'DOUBLE_PULL') {
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        nextTurnDoublePull: true,
        abilityNotice: makeNotice(
          'DOUBLE_PULL',
          active.name,
          'Next player must extract & stack 2 blocks in one turn!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('DOUBLE_PULL', true);
      return;
    }

    if (powerUp === 'EASY_EXTRACT') {
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError('Easy Extract can only be used before pulling a block.');
        return;
      }
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        easyExtractActive: true,
        abilityNotice: makeNotice(
          'EASY_EXTRACT',
          active.name,
          'Anchored the tower completely still while pulling their block!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('EASY_EXTRACT', true);
      return;
    }

    if (powerUp === 'SPEEDRUN_WAGER') {
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError('Speedrun Wager can only be activated before pulling a block.');
        return;
      }
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        turnStartedAt: this.getServerNow(),
        turnDurationMs: SPEEDRUN_WAGER_DURATION_MS,
        activeTurnSpeedrunWager: true,
        nextTurnSpeedrunWager: true,
        abilityNotice: makeNotice(
          'SPEEDRUN_WAGER',
          active.name,
          '6 SECONDS to stack or bust — finish in time to trap the next player!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('SPEEDRUN_WAGER', true);
      return;
    }

    if (powerUp === 'LAW_AND_ORDER' || powerUp === 'PERFECT_ALIGNMENT') {
      const isPerfect = powerUp === 'PERFECT_ALIGNMENT';
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError(
          `${POWER_UP_META[powerUp].name} can only be used before pulling a block.`
        );
        return;
      }
      const serverNow = this.getServerNow();
      const perfectData = isPerfect
        ? computePerfectAlignment(this.roomState.blocks)
        : null;
      const moves = perfectData
        ? perfectData.moves
        : computeLawAndOrderAlignment(this.roomState.blocks);
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        shimWedges: [],
        ...(isPerfect ? { mirageBlock: null, mirageBlocks: [] } : {}),
        lawAndOrder: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          startedAt: serverNow,
          durationMs: isPerfect
            ? PERFECT_ALIGNMENT_DURATION_MS
            : LAW_AND_ORDER_DURATION_MS,
          triggeredByName: active.name,
          moves,
          ...(isPerfect
            ? {
                isPerfectAlignment: true,
                spawnBlocks: perfectData?.spawnBlocks ?? [],
              }
            : {}),
        },
        abilityNotice: makeNotice(
          powerUp,
          active.name,
          isPerfect
            ? `PERFECT ALIGNMENT! Rebuilding all ${perfectData?.layerCount ?? 18} layers & filling ${perfectData?.spawnBlocks.length ?? 0} empty gap${(perfectData?.spawnBlocks.length ?? 0) === 1 ? '' : 's'} with solid blocks!`
            : 'Holographically realigning every block in the tower flush into its layer!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility(powerUp, true);
      return;
    }

    if (powerUp === 'STANDOFF') {
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError('Standoff can only be used before pulling a block.');
        return;
      }
      const targetId = options?.standoffTargetId;
      const opponent = this.roomState.players.find(
        (p) => p.id === targetId && p.id !== active.id && !p.eliminated && p.connected
      );
      if (!opponent) {
        this.callbacks?.onError('Pick another active player for the Standoff!');
        return;
      }
      const serverNow = this.getServerNow();
      const { towerTopY, challengerSpawn, opponentSpawn } = computeStandoffArenaSpawns(
        this.roomState.blocks
      );
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        standoff: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          challengerId: active.id,
          challengerName: active.name,
          opponentId: opponent.id,
          opponentName: opponent.name,
          startedAt: serverNow,
          towerTopY,
          challengerSpawn,
          opponentSpawn,
          phase: 'INTRO',
        },
        abilityNotice: makeNotice(
          'STANDOFF',
          active.name,
          `Challenged ${opponent.name} to a 1v1 rooftop Revolver Standoff!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('STANDOFF', true);
      return;
    }

    if (powerUp === 'RACEOFF') {
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError('Raceoff can only be used before pulling a block.');
        return;
      }
      const serverNow = this.getServerNow();
      const activeRacers = this.roomState.players.filter((p) => !p.eliminated && p.connected);
      const racers: RaceoffRacer[] = activeRacers.map((p, idx) => ({
        playerId: p.id,
        playerName: p.name,
        color: STANDOFF_FIGHTER_PALETTE[idx % STANDOFF_FIGHTER_PALETTE.length].color,
        isBot: Boolean(p.isBot),
        botDifficulty: p.botDifficulty,
        gridIndex: idx,
      }));
      const savedBlocks = this.roomState.blocks.map((b) => ({
        ...b,
        position: [...b.position] as [number, number, number],
        quaternion: [...b.quaternion] as [number, number, number, number],
      }));
      const raceId = Date.now() + Math.floor(Math.random() * 1000);
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        raceoff: {
          id: raceId,
          seed: Math.floor(Math.random() * 900_000) + 100_000,
          activatedById: active.id,
          activatedByName: active.name,
          racers,
          phase: 'LOADING',
          readyPlayerIds: racers.filter((r) => r.isBot).map((r) => r.playerId),
          startedAt: serverNow,
          savedBlocks,
        },
        abilityNotice: makeNotice(
          'RACEOFF',
          active.name,
          'Ripped open reality — transformed the tower into a 3-Lap Grand Prix!'
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('RACEOFF', true);
      // Safety fallback: auto-start countdown if any client lags during loading
      window.setTimeout(() => {
        void this.maybeStartRaceoffCountdown(raceId, true);
      }, RACEOFF_LOAD_TIMEOUT_MS);
      return;
    }

    if (powerUp === 'KARATE_FLICK') {
      if (this.roomState.activeBlockId !== null) {
        this.callbacks?.onError('Karate Flick can only be used before pulling a block.');
        return;
      }
      if (typeof blockId !== 'number') return;
      const flickTarget = this.roomState.blocks.find((b) => b.id === blockId);
      if (!flickTarget || flickTarget.isRemoved) return;
      if ((flickTarget.heavenlyTurnsRemaining ?? 0) > 0) {
        soundEngine.playHeavenlyDisallow(true);
        this.broadcastDramaticBanner({
          id: Date.now() + Math.floor(Math.random() * 1000),
          title: 'The heavens disallow this',
          subtitle: `Block #${blockId + 1} is protected by heavenly light (${flickTarget.heavenlyTurnsRemaining} turns left)!`,
          tone: 'HEAVENLY',
          createdAt: this.getServerNow(),
          durationMs: 2800,
        });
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
      const serverNow = this.getServerNow();
      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        activeBlockId: blockId,
        karateSmash: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          blockId,
          origin: smashGeo ? [...smashGeo.origin] : fallbackOrigin,
          quaternion: smashGeo ? [...smashGeo.quaternion] : [...flickTarget.quaternion],
          launchDir: smashGeo ? [...smashGeo.launchDir] : fallbackLaunchDir,
          blastPos: smashGeo ? [...smashGeo.blastPos] : fallbackBlastPos,
          startedAt: serverNow,
          impactDurationMs: KARATE_SMASH_IMPACT_MS,
          flightDurationMs: KARATE_SMASH_FLIGHT_MS,
          koDurationMs: KARATE_SMASH_KO_MS,
          triggeredByName: active.name,
        },
        abilityNotice: makeNotice(
          'KARATE_FLICK',
          active.name,
          `Unleashed a Final Smash Karate Kick on Block #${blockId + 1}!`
        ),
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(nextState);
      soundEngine.playAbility('KARATE_FLICK', true);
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
        const b = this.roomState?.blocks.find((blk) => blk.id === id);
        return Boolean(b && !b.isRemoved && (b.heavenlyTurnsRemaining ?? 0) <= 0);
      });
    if (validTargetIds.length === 0) return;
    const targetIdSet = new Set(validTargetIds);

    const nextBlocks = this.roomState.blocks.map((b) =>
      targetIdSet.has(b.id)
        ? {
            ...b,
            effect: 'ICE' as const,
            burnTurnsRemaining: null,
            hasMysteryPowerUp: false,
          }
        : b
    );
    const nextStableBlocks = this.roomState.lastStableBlocks.map((b) =>
      targetIdSet.has(b.id)
        ? {
            ...b,
            effect: 'ICE' as const,
            burnTurnsRemaining: null,
            hasMysteryPowerUp: false,
          }
        : b
    );

    const frozenLabels = validTargetIds.map((id) => `#${id + 1}`).join(', ');
    const nextState: RoomState = {
      ...this.roomState,
      players: nextPlayers,
      blocks: nextBlocks,
      lastStableBlocks: nextStableBlocks,
      abilityNotice: makeNotice(
        'ICE_BLOCK',
        active.name,
        `Froze ${validTargetIds.length} block${validTargetIds.length > 1 ? 's' : ''} (${frozenLabels}) into slippery ice!`
      ),
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
    };

    await this.commitAndBroadcastState(nextState);
    soundEngine.playAbility('ICE_BLOCK', true);
  }

  public syncPhysics(compactBlocks: CompactBlockTuple[]): void {
    if (!this.channel || !this.roomState) return;
    if (this.roomState.status !== 'PLAYING' && this.roomState.status !== 'SETTLING') return;
    if (this.roomState.presetMode === 'GROUP_EFFORT') {
      if (!this.isCoordinator()) return;
    } else {
      const active = this.roomState.players[this.roomState.currentTurnIndex];
      if (!this.canControlActiveTurn(active)) return;
    }

    // Keep local roomState blocks aligned with latest simulated transforms
    for (const tuple of compactBlocks) {
      if (!Array.isArray(tuple) || tuple.length < 8) continue;
      const [id, x, y, z, qx, qy, qz, qw] = tuple;
      const direct = this.roomState.blocks[id];
      const block =
        direct && direct.id === id
          ? direct
          : this.roomState.blocks.find((b) => b.id === id);
      if (block) {
        block.position = [x, y, z];
        block.quaternion = [qx, qy, qz, qw];
      }
    }

    void this.channel.send({
      type: 'broadcast',
      event: 'physics:state',
      payload: compactBlocks,
    });
  }

  public async placeBlock(
    blockId: number,
    finalTransform: { position: Vec3; quaternion: Quat },
    targetLayer?: number,
    targetSlot?: number,
    supportBlockIds: number[] = []
  ): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING') return;
    if (this.roomState.presetMode === 'GROUP_EFFORT' && this.roomState.groupEffort) {
      await this.completeGroupEffortPlayerPlacement(
        this.clientId,
        blockId,
        finalTransform,
        targetLayer,
        targetSlot,
        supportBlockIds
      );
      return;
    }

    const active = this.roomState.players[this.roomState.currentTurnIndex];
    if (!this.canControlActiveTurn(active)) return;

    const fallbackSlot = getValidTopPlacements(this.roomState.blocks, blockId)[0];
    const resolvedLayer =
      typeof targetLayer === 'number' ? targetLayer : fallbackSlot.layer;
    const resolvedSlot =
      typeof targetSlot === 'number' ? targetSlot : fallbackSlot.slot;
    const applyGlue =
      this.roomState.powerUpsEnabled !== false && Boolean(this.roomState.superglueArmed);
    const applyBouncy =
      this.roomState.presetMode === 'BOUNCE_HOUSE' ||
      (this.roomState.powerUpsEnabled !== false && Boolean(this.roomState.bouncyCastleArmed));

    const resolvedSupportIds = applyGlue
      ? supportBlockIds.length > 0
        ? supportBlockIds
        : this.roomState.blocks
            .filter(
              (b) =>
                !b.isRemoved &&
                b.id !== blockId &&
                b.layer === Math.max(0, resolvedLayer - 1)
            )
            .map((b) => b.id)
      : [];

    const inheritedOilTurns = getInheritedBabyOilTurns(
      this.roomState.blocks,
      blockId,
      resolvedLayer,
      supportBlockIds
    );

    const nextPlayers = this.roomState.players.map((p, idx) =>
      idx === this.roomState!.currentTurnIndex ? { ...p, score: p.score + 1 } : p
    );

    const nextBlocks = this.roomState.blocks.map((b) =>
      b.id === blockId
        ? {
            ...b,
            layer: resolvedLayer,
            slot: resolvedSlot,
            position: finalTransform.position,
            quaternion: finalTransform.quaternion,
            isRemoved: false,
            effect: null,
            burnTurnsRemaining: null,
            babyOilTurnsRemaining: inheritedOilTurns,
            babyOilZones: null,
            isGlued: applyGlue ? true : Boolean(b.isGlued),
            gluedToBlockIds: applyGlue ? resolvedSupportIds : b.gluedToBlockIds ?? [],
            isBouncy: applyBouncy ? true : Boolean(b.isBouncy),
          }
        : b
    );

    const nextState: RoomState = {
      ...this.roomState,
      status: 'SETTLING',
      settlingStartedAt: this.getServerNow(),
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
      blocksMovedCount: this.roomState.blocksMovedCount + 1,
      players: nextPlayers,
      blocks: nextBlocks,
    };

    await this.commitAndBroadcastState(nextState);
    if (applyGlue) {
      soundEngine.playSuperglueBond(true);
    }
  }

  public async setSettlingPaused(paused: boolean): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'SETTLING') {
      this.desiredSettlingPaused = null;
      return;
    }
    if (paused && Date.now() - this.lastRestoreOrCollapseAt < 2500) return;
    if (this.roomState.presetMode === 'GROUP_EFFORT') {
      if (!this.isCoordinator()) return;
    } else {
      const active = this.roomState.players[this.roomState.currentTurnIndex];
      if (!this.canControlActiveTurn(active)) return;
    }

    this.desiredSettlingPaused = paused;
    if (this.settlingPauseInFlight) return;

    this.settlingPauseInFlight = true;
    try {
      while (this.desiredSettlingPaused !== null) {
        if (!this.roomState || this.roomState.status !== 'SETTLING') {
          this.desiredSettlingPaused = null;
          break;
        }
        const targetPaused: boolean = this.desiredSettlingPaused;
        const currentlyPaused = this.roomState.settlingStartedAt === null;
        if (targetPaused === currentlyPaused) {
          this.desiredSettlingPaused = null;
          break;
        }
        const nextState: RoomState = {
          ...this.roomState,
          settlingStartedAt: targetPaused ? null : this.getServerNow(),
        };
        const authoritativeState = await this.persistStateIfStatus(
          nextState,
          'SETTLING',
          false
        );
        if (!authoritativeState) {
          this.desiredSettlingPaused = null;
          break;
        }
        if (!this.roomState || this.roomState.status !== 'SETTLING') {
          this.desiredSettlingPaused = null;
          break;
        }
        const latestDesired: boolean | null = this.desiredSettlingPaused;
        if (latestDesired !== null && latestDesired !== targetPaused) {
          continue;
        }
        this.applyLocalRoomState(authoritativeState);
        if (this.channel) {
          await this.channel.send({
            type: 'broadcast',
            event: 'room:state',
            payload: authoritativeState,
          });
        }
        if (this.desiredSettlingPaused === targetPaused) {
          this.desiredSettlingPaused = null;
        }
      }
    } finally {
      this.settlingPauseInFlight = false;
    }
  }

  public async completeKarateFlick(blockId: number): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING') return;
    const active = this.roomState.players[this.roomState.currentTurnIndex];
    if (!this.canControlActiveTurn(active)) return;

    const nextPlayers = this.roomState.players.map((p, idx) =>
      idx === this.roomState!.currentTurnIndex ? { ...p, score: p.score + 1 } : p
    );
    const nextBlocks = this.roomState.blocks.map((b) =>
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
    const nextState: RoomState = {
      ...this.roomState,
      status: 'SETTLING',
      settlingStartedAt: this.getServerNow(),
      activeBlockId: null,
      burningBlock: null,
      superglueArmed: false,
      easyExtractActive: false,
      blinkPlaceArmed: false,
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
      blocksMovedCount: this.roomState.blocksMovedCount + 1,
      players: nextPlayers,
      blocks: nextBlocks,
    };
    await this.commitAndBroadcastState(nextState);
  }

  public async completeLawAndOrder(): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING' || !this.roomState.lawAndOrder) {
      return;
    }
    const active = this.roomState.players[this.roomState.currentTurnIndex];
    if (!this.canControlActiveTurn(active)) return;

    const isPerfect = Boolean(this.roomState.lawAndOrder.isPerfectAlignment);
    const aligned = applyLawAndOrderMovesToBlocks(
      this.roomState.blocks,
      this.roomState.lawAndOrder.moves,
      this.roomState.lawAndOrder.spawnBlocks
    );
    const nextState: RoomState = {
      ...this.roomState,
      lawAndOrder: null,
      shimWedges: [],
      ...(isPerfect ? { mirageBlock: null, mirageBlocks: [] } : {}),
      blocks: cloneBlocks(aligned),
      lastStableBlocks: cloneBlocks(aligned),
    };
    await this.commitAndBroadcastState(nextState);
  }

  public sendStandoffPose(payload: StandoffPosePayload): void {
    if (!this.channel || !this.roomState?.standoff) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'standoff:pose',
      payload,
    });
  }

  public sendStandoffShot(payload: StandoffShotPayload): void {
    if (!this.channel || !this.roomState?.standoff) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'standoff:shot',
      payload,
    });
  }

  public sendStandoffHit(payload: StandoffHitPayload): void {
    if (!this.channel || !this.roomState?.standoff) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'standoff:hit',
      payload,
    });
  }

  public sendStandoffElim(payload: StandoffElimPayload): void {
    if (!this.channel || !this.roomState?.standoff) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'standoff:elim',
      payload,
    });
  }

  public sendRaceoffPose(payload: RaceoffPosePayload): void {
    if (!this.channel || !this.roomState?.raceoff) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'raceoff:pose',
      payload,
    });
  }

  public sendRaceoffReady(raceoffId: number): void {
    const payload: RaceoffReadyPayload = {
      raceoffId,
      playerId: this.clientId,
      ts: this.getServerNow(),
    };
    if (this.isCoordinator()) {
      void this.handleIncomingRaceoffReady(payload);
    } else if (this.channel) {
      void this.channel.send({
        type: 'broadcast',
        event: 'raceoff:ready',
        payload,
      });
    }
  }

  private async handleIncomingRaceoffReady(payload: RaceoffReadyPayload): Promise<void> {
    if (!this.isCoordinator() || !this.roomState?.raceoff) return;
    const ro = this.roomState.raceoff;
    if (ro.id !== payload.raceoffId || ro.phase !== 'LOADING') return;
    if (ro.readyPlayerIds.includes(payload.playerId)) return;
    const nextReady = [...ro.readyPlayerIds, payload.playerId];
    const allReady = ro.racers.every((r) => r.isBot || nextReady.includes(r.playerId));
    if (allReady) {
      await this.maybeStartRaceoffCountdown(ro.id, true, nextReady);
    } else {
      await this.commitAndBroadcastState({
        ...this.roomState,
        raceoff: { ...ro, readyPlayerIds: nextReady },
      });
    }
  }

  private async maybeStartRaceoffCountdown(
    raceoffId: number,
    force = false,
    readyOverride?: string[]
  ): Promise<void> {
    if (!this.isCoordinator() || !this.roomState?.raceoff) return;
    const ro = this.roomState.raceoff;
    if (ro.id !== raceoffId || ro.phase !== 'LOADING') return;
    const readyList = readyOverride ?? ro.readyPlayerIds;
    const allReady = force || ro.racers.every((r) => r.isBot || readyList.includes(r.playerId));
    if (!allReady) return;
    const serverNow = this.getServerNow();
    await this.commitAndBroadcastState({
      ...this.roomState,
      raceoff: {
        ...ro,
        phase: 'INTRO',
        readyPlayerIds: readyList,
        introStartedAt: serverNow,
      },
    });
    window.setTimeout(() => {
      void this.startRaceoffCountdownAfterIntro(raceoffId);
    }, RACEOFF_INTRO_MS);
  }

  private async startRaceoffCountdownAfterIntro(raceoffId: number): Promise<void> {
    if (!this.isCoordinator() || !this.roomState?.raceoff) return;
    const ro = this.roomState.raceoff;
    if (ro.id !== raceoffId || ro.phase !== 'INTRO') return;
    const serverNow = this.getServerNow();
    await this.commitAndBroadcastState({
      ...this.roomState,
      raceoff: {
        ...ro,
        phase: 'COUNTDOWN',
        countdownStartedAt: serverNow,
      },
    });
    window.setTimeout(() => {
      void this.startRaceoffGreenLight(raceoffId);
    }, RACEOFF_COUNTDOWN_MS);
  }

  private async startRaceoffGreenLight(raceoffId: number): Promise<void> {
    if (!this.isCoordinator() || !this.roomState?.raceoff) return;
    const ro = this.roomState.raceoff;
    if (ro.id !== raceoffId || ro.phase !== 'COUNTDOWN') return;
    const serverNow = this.getServerNow();
    await this.commitAndBroadcastState({
      ...this.roomState,
      raceoff: {
        ...ro,
        phase: 'RACING',
        raceStartedAt: serverNow,
      },
    });
  }

  public reportRaceoffFinish(payload: RaceoffFinishPayload): void {
    if (this.isCoordinator()) {
      void this.handleIncomingRaceoffFinish(payload);
    } else if (this.channel) {
      void this.channel.send({
        type: 'broadcast',
        event: 'raceoff:finish',
        payload,
      });
    }
  }

  private async handleIncomingRaceoffFinish(payload: RaceoffFinishPayload): Promise<void> {
    if (!this.isCoordinator() || !this.roomState?.raceoff) return;
    const ro = this.roomState.raceoff;
    if (ro.id !== payload.raceoffId || ro.phase !== 'RACING') return;
    const serverNow = this.getServerNow();
    await this.commitAndBroadcastState({
      ...this.roomState,
      raceoff: {
        ...ro,
        phase: 'OUTRO',
        outroStartedAt: serverNow,
        winnerId: payload.playerId,
        winnerName: payload.playerName,
        loserId: payload.loserId ?? ro.racers.find((r) => r.playerId !== payload.playerId)?.playerId ?? null,
        loserName: payload.loserName ?? ro.racers.find((r) => r.playerId !== payload.playerId)?.playerName ?? null,
        reason: 'FINISHED',
        finishOrder: [
          ...(ro.finishOrder ?? []),
          {
            playerId: payload.playerId,
            playerName: payload.playerName,
            finishMs: payload.finishMs,
            laps: payload.laps,
          },
        ],
      },
    });
    window.setTimeout(() => {
      void this.finishRaceoff(ro.id);
    }, RACEOFF_OUTRO_MS);
  }

  public async triggerRaceoffTimeout(): Promise<void> {
    if (!this.isCoordinator() || !this.roomState?.raceoff) return;
    const ro = this.roomState.raceoff;
    if (ro.phase !== 'RACING') return;
    const serverNow = this.getServerNow();
    await this.commitAndBroadcastState({
      ...this.roomState,
      raceoff: {
        ...ro,
        phase: 'OUTRO',
        outroStartedAt: serverNow,
        winnerId: null,
        winnerName: null,
        reason: 'TIMEOUT',
      },
    });
    window.setTimeout(() => {
      void this.finishRaceoff(ro.id);
    }, RACEOFF_OUTRO_MS);
  }

  public async finishRaceoff(raceoffId: number): Promise<void> {
    if (!this.isCoordinator() || !this.roomState?.raceoff) return;
    const ro = this.roomState.raceoff;
    if (ro.id !== raceoffId) return;
    const serverNow = this.getServerNow();
    const restoredBlocks = cloneBlocks(ro.savedBlocks);

    // 4-Minute Timeout Draw -> restore exact tower with NO punishment
    if (ro.reason === 'TIMEOUT' || !ro.winnerId) {
      await this.commitAndBroadcastState({
        ...this.roomState,
        blocks: restoredBlocks,
        lastStableBlocks: cloneBlocks(restoredBlocks),
        towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 0) + 1,
        raceoff: null,
        turnStartedAt: serverNow,
        standoffEndedAt: serverNow,
        turnDurationMs: TURN_DURATION_MS,
        abilityNotice: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          powerUp: 'RACEOFF',
          actorName: 'Raceoff',
          summary: '⏱️ 4:00 Time Limit! Everyone rifted back cleanly — Draw, no punishment!',
          isSuper: true,
          createdAt: serverNow,
        },
      });
      return;
    }

    // Winner finished 3 laps -> Same punishment as Standoff (strip loser's held ability + spin Punishment Wheel)
    // PLUS Winner chooses the 2 rows the loser can pull from!
    const winnerId = ro.winnerId;
    const winnerPlayer = this.roomState.players.find((p) => p.id === winnerId);
    const winnerName = ro.winnerName ?? winnerPlayer?.name ?? 'Winner';
    const loserId =
      ro.loserId ??
      ro.racers.find((r) => r.playerId !== winnerId)?.playerId ??
      this.roomState.players.find((p) => p.id !== winnerId && !p.eliminated)?.id ??
      winnerId;
    const loserPlayer = this.roomState.players.find((p) => p.id === loserId);
    const loserName = ro.loserName ?? loserPlayer?.name ?? 'Loser';
    const lostPowerUp = loserPlayer?.powerUp ?? null;
    const foundLoserIdx = this.roomState.players.findIndex((p) => p.id === loserId);
    const targetTurnIndex = foundLoserIdx >= 0 ? foundLoserIdx : this.roomState.currentTurnIndex;
    const skippedActivatorTurn = targetTurnIndex !== this.roomState.currentTurnIndex;

    const loserPunishments = rollGunJengaPunishments(
      [{ playerId: loserId }],
      winnerId,
      restoredBlocks,
      getActiveMirageBlocks(this.roomState)
    );
    const rolledPunishment = loserPunishments[loserId] ?? 'BURNING_HAND';
    const selectableRows = getSelectableRowCallLayers(restoredBlocks);

    await this.commitAndBroadcastState({
      ...this.roomState,
      players: this.roomState.players.map((p) =>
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
      blocks: restoredBlocks,
      lastStableBlocks: cloneBlocks(restoredBlocks),
      towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 0) + 1,
      raceoff: null,
      turnStartedAt: serverNow,
      standoffEndedAt: serverNow,
      turnDurationMs: TURN_DURATION_MS,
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
        id: serverNow + Math.floor(Math.random() * 10000),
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
        startedAt: serverNow,
        wheelDurationMs: GUN_JENGA_WHEEL_DURATION_MS,
        wheelSpinNonce: serverNow,
      },
    });
  }

  public async selectRaceoffRows(rows: number[], allowBotCoordinator = false): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING' || !this.roomState.gunJengaReward) {
      return;
    }
    const rw = this.roomState.gunJengaReward;
    if (rw.mode !== 'RACEOFF_PUNISHMENT') return;
    if (rw.winnerChosenRows && rw.winnerChosenRows.length > 0) return;
    const isWinnerBot = Boolean(
      this.roomState.players.find((p) => p.id === rw.winnerId)?.isBot
    );
    if (rw.winnerId !== this.clientId && !(allowBotCoordinator && isWinnerBot && this.isCoordinator())) {
      return;
    }
    const cleanRows = Array.from(new Set(rows)).slice(0, 2).sort((a, b) => a - b);
    const serverNow = this.getServerNow();
    const wheelAlreadyDone = serverNow >= rw.startedAt + rw.wheelDurationMs;
    const updatedReward = { ...rw, winnerChosenRows: cleanRows };
    if (wheelAlreadyDone) {
      await this.commitFinalizedGunJengaReward(
        { ...this.roomState, gunJengaReward: updatedReward },
        serverNow
      );
      return;
    }
    await this.commitAndBroadcastState(
      { ...this.roomState, gunJengaReward: updatedReward },
      false,
      'PLAYING'
    );
  }

  public async resolveStandoff(
    winnerId: string | null,
    loserId: string | null,
    reason: 'ELIMINATED' | 'FELL_OFF' | 'TIMEOUT'
  ): Promise<void> {
    if (
      !this.roomState ||
      this.roomState.status !== 'PLAYING' ||
      !this.roomState.standoff ||
      this.roomState.standoff.phase === 'OUTRO'
    ) {
      return;
    }
    const st = this.roomState.standoff;
    const isParticipant =
      this.clientId === st.challengerId ||
      this.clientId === st.opponentId ||
      Boolean(st.fighters?.some((f) => f.playerId === this.clientId));
    if (!isParticipant && !this.isCoordinator()) return;

    const serverNow = this.getServerNow();
    if (reason === 'TIMEOUT') {
      const nextState: RoomState = {
        ...this.roomState,
        standoff: {
          ...st,
          phase: 'OUTRO',
          winnerId: null,
          winnerName: null,
          loserId: null,
          loserName: null,
          reason: 'TIMEOUT',
          endedAt: serverNow,
        },
      };
      await this.commitAndBroadcastState(nextState, false, 'PLAYING');
      return;
    }

    const winnerName =
      st.fighters?.find((f) => f.playerId === winnerId)?.playerName ??
      this.roomState.players.find((p) => p.id === winnerId)?.name ??
      (winnerId === st.challengerId ? st.challengerName : st.opponentName);
    const loserName =
      st.fighters?.find((f) => f.playerId === loserId)?.playerName ??
      this.roomState.players.find((p) => p.id === loserId)?.name ??
      (loserId === st.challengerId ? st.challengerName : st.opponentName);
    const nextState: RoomState = {
      ...this.roomState,
      standoff: {
        ...st,
        phase: 'OUTRO',
        winnerId,
        winnerName,
        loserId,
        loserName,
        reason,
        endedAt: serverNow,
      },
    };
    await this.commitAndBroadcastState(nextState, false, 'PLAYING');
  }

  public async finishStandoff(): Promise<void> {
    if (
      !this.roomState ||
      this.roomState.status !== 'PLAYING' ||
      !this.roomState.standoff ||
      this.roomState.standoff.phase !== 'OUTRO'
    ) {
      return;
    }
    const st = this.roomState.standoff;
    const active = this.roomState.players[this.roomState.currentTurnIndex];
    // Prefer winner / challenger / active player / coordinator to commit cleanup once
    if (
      this.clientId !== st.winnerId &&
      this.clientId !== st.challengerId &&
      this.clientId !== active?.id &&
      !this.isCoordinator()
    ) {
      return;
    }

    const serverNow = this.getServerNow();

    // 1-minute Standoff TIMEOUT Draw -> rift everyone out cleanly with NO punishment for anyone!
    if (st.reason === 'TIMEOUT') {
      const nextState: RoomState = {
        ...this.roomState,
        standoff: null,
        standoffEndedAt: serverNow,
        turnStartedAt: serverNow,
        abilityNotice: {
          id: Date.now() + Math.floor(Math.random() * 10000),
          powerUp: 'STANDOFF',
          actorName: 'Standoff',
          summary: '⏱️ 60s Time Limit! Both players rifted out — Draw, no punishment!',
          isSuper: false,
          createdAt: serverNow,
        },
      };
      await this.commitAndBroadcastState(nextState, false, 'PLAYING');
      return;
    }

    // GunJenga FFA Standoff -> open Winner Power-Up Picker + Losers' Spinning Punishment Wheel!
    if (st.isFreeForAll) {
      const winnerId = st.winnerId ?? st.challengerId;
      const winnerPlayer = this.roomState.players.find((p) => p.id === winnerId);
      const winnerName = st.winnerName ?? winnerPlayer?.name ?? 'Winner';
      const fighters =
        st.fighters && st.fighters.length >= 2
          ? st.fighters
          : [
              { playerId: st.challengerId },
              { playerId: st.opponentId },
            ];
      const loserPunishments = rollGunJengaPunishments(
        fighters,
        winnerId,
        this.roomState.blocks,
        getActiveMirageBlocks(this.roomState)
      );
      const nextPlayers = this.roomState.players.map((p) =>
        loserPunishments[p.id]
          ? { ...p, pendingGunJengaPunishment: loserPunishments[p.id] }
          : p
      );

      const nextState: RoomState = {
        ...this.roomState,
        players: nextPlayers,
        standoff: null,
        standoffEndedAt: serverNow,
        turnStartedAt: serverNow,
        gunJengaReward: {
          id: Date.now() + Math.floor(Math.random() * 10000),
          winnerId,
          winnerName,
          winnerCurrentPowerUp: winnerPlayer?.powerUp ?? null,
          winnerChosenPowerUp: null,
          loserPunishments,
          startedAt: serverNow,
          wheelDurationMs: GUN_JENGA_WHEEL_DURATION_MS,
          wheelSpinNonce: Date.now(),
        },
      };
      await this.commitAndBroadcastState(nextState, false, 'PLAYING');
      return;
    }

    // Classic 1v1 Standoff Duel -> skip straight to loser's turn, strip their held ability, & spin the Punishment Wheel of bad abilities!
    const winnerId = st.winnerId ?? st.challengerId;
    const loserId = st.loserId ?? st.opponentId;
    const foundLoserIdx = this.roomState.players.findIndex((p) => p.id === loserId);
    const targetTurnIndex =
      foundLoserIdx >= 0 ? foundLoserIdx : this.roomState.currentTurnIndex;
    const skippedActivatorTurn = targetTurnIndex !== this.roomState.currentTurnIndex;
    const winnerName = st.winnerName ?? 'Winner';
    const loserPlayer = this.roomState.players.find((p) => p.id === loserId);
    const loserName = st.loserName ?? loserPlayer?.name ?? 'Loser';
    const lostPowerUp = loserPlayer?.powerUp ?? null;

    const loserPunishments = rollGunJengaPunishments(
      [{ playerId: loserId }],
      winnerId,
      this.roomState.blocks,
      getActiveMirageBlocks(this.roomState)
    );
    const rolledPunishment = loserPunishments[loserId] ?? 'BURNING_HAND';

    const nextPlayers = this.roomState.players.map((p) =>
      p.id === loserId
        ? {
            ...p,
            powerUp: null,
            standoffPenaltyPulls: 0,
            pendingGunJengaPunishment: rolledPunishment,
          }
        : p
    );

    const nextState: RoomState = {
      ...this.roomState,
      players: nextPlayers,
      currentTurnIndex: targetTurnIndex,
      activeBlockId: null,
      pieceOnHandBlockId: null,
      burningBlock: null,
      standoff: null,
      turnDurationMs: TURN_DURATION_MS,
      turnStartedAt: serverNow,
      standoffEndedAt: serverNow,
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
        id: Date.now() + Math.floor(Math.random() * 10000),
        mode: 'DUEL_PUNISHMENT',
        winnerId,
        winnerName,
        loserId,
        loserName,
        lostPowerUp,
        winnerCurrentPowerUp: null,
        winnerChosenPowerUp: null,
        loserPunishments: { [loserId]: rolledPunishment },
        startedAt: serverNow,
        wheelDurationMs: GUN_JENGA_WHEEL_DURATION_MS + 400,
        wheelSpinNonce: Date.now(),
      },
    };
    await this.commitAndBroadcastState(nextState, false, 'PLAYING');
  }

  public async selectGunJengaReward(
    powerUp: PowerUpType,
    allowCoordinatorFallback = false
  ): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING' || !this.roomState.gunJengaReward) {
      return;
    }
    const rw = this.roomState.gunJengaReward;
    if (rw.winnerChosenPowerUp) return;
    if (this.clientId !== rw.winnerId && !(allowCoordinatorFallback && this.isCoordinator())) {
      return;
    }

    const serverNow = this.getServerNow();
    const updatedPlayers = this.roomState.players.map((p) =>
      p.id === rw.winnerId ? { ...p, powerUp } : p
    );
    const wheelAlreadyDone = serverNow >= rw.startedAt + rw.wheelDurationMs;

    if (wheelAlreadyDone) {
      await this.commitFinalizedGunJengaReward(
        {
          ...this.roomState,
          players: updatedPlayers,
          gunJengaReward: { ...rw, winnerChosenPowerUp: powerUp },
        },
        serverNow
      );
      return;
    }

    const nextState: RoomState = {
      ...this.roomState,
      players: updatedPlayers,
      gunJengaReward: {
        ...rw,
        winnerChosenPowerUp: powerUp,
      },
    };
    await this.commitAndBroadcastState(nextState, false, 'PLAYING');
  }

  public async finalizeGunJengaReward(allowActiveFallback = false): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING' || !this.roomState.gunJengaReward) {
      return;
    }
    const rw = this.roomState.gunJengaReward;
    const active = this.roomState.players[this.roomState.currentTurnIndex];
    const canFinalize =
      this.isCoordinator() ||
      (allowActiveFallback && rw.mode === 'DUEL_PUNISHMENT' && active?.id === this.clientId);
    if (!canFinalize) return;
    if (rw.mode === 'RACEOFF_PUNISHMENT') {
      if (!rw.winnerChosenRows || rw.winnerChosenRows.length === 0) return;
    } else if (rw.mode !== 'DUEL_PUNISHMENT' && !rw.winnerChosenPowerUp) {
      return;
    }
    await this.commitFinalizedGunJengaReward(this.roomState, this.getServerNow());
  }

  private async commitFinalizedGunJengaReward(
    baseState: RoomState,
    serverNow: number
  ): Promise<void> {
    const rw = baseState.gunJengaReward;
    const activeIdx = baseState.currentTurnIndex;
    const activePlayer = baseState.players[activeIdx];
    const pendingPunishment = activePlayer?.pendingGunJengaPunishment ?? null;

    let nextPlayers = baseState.players;
    let nextBlocks = baseState.blocks;
    let nextMirages = getActiveMirageBlocks(baseState);
    let applied: ReturnType<typeof applyGunJengaPunishmentToTurn> | null = null;

    if (pendingPunishment && activePlayer) {
      nextPlayers = baseState.players.map((p, idx) =>
        idx === activeIdx ? { ...p, pendingGunJengaPunishment: null } : p
      );
      applied = applyGunJengaPunishmentToTurn({
        punishment: pendingPunishment,
        victimId: activePlayer.id,
        victimName: activePlayer.name,
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        nowMs: serverNow,
      });
      nextBlocks = applied.blocks;
      nextMirages = applied.mirageBlocks;
    }

    const chosenRows =
      rw?.mode === 'RACEOFF_PUNISHMENT' && rw.winnerChosenRows && rw.winnerChosenRows.length > 0
        ? [...rw.winnerChosenRows]
        : null;
    const chosenMeta = rw?.winnerChosenPowerUp ? POWER_UP_META[rw.winnerChosenPowerUp] : null;
    const nextState: RoomState = {
      ...baseState,
      players: nextPlayers,
      gunJengaReward: null,
      turnStartedAt: serverNow,
      standoffEndedAt: serverNow,
      turnDurationMs: applied?.turnDurationMs ?? TURN_DURATION_MS,
      pullsRemainingThisTurn: applied?.pullsRemainingThisTurn ?? 1,
      activeTurnBurningHand: Boolean(applied?.activeTurnBurningHand),
      activeTurnLeadBlock: Boolean(applied?.activeTurnLeadBlock),
      activeTurnShotClock: Boolean(applied?.activeTurnShotClock),
      activeTurnSpeedrunWager: Boolean(applied?.activeTurnSpeedrunWager),
      activeTurnSmokeScreen: Boolean(applied?.activeTurnSmokeScreen),
      activeTurnZoneCall: chosenRows ? null : applied?.activeTurnZoneCall ?? null,
      activeTurnRowCall: chosenRows ? null : baseState.activeTurnRowCall ?? null,
      activeTurnRowCalls: chosenRows,
      pigeonLanding: applied?.pigeonLanding ?? baseState.pigeonLanding ?? null,
      discoFever: applied?.discoFever ?? baseState.discoFever ?? null,
      babyOilPuddle: applied?.babyOilPuddle ?? baseState.babyOilPuddle ?? null,
      mirageBlock: nextMirages[0] ?? null,
      mirageBlocks: nextMirages,
      blocks: cloneBlocks(nextBlocks),
      lastStableBlocks: cloneBlocks(nextBlocks),
      abilityNotice: applied && pendingPunishment && activePlayer
        ? {
            id: Date.now() + Math.floor(Math.random() * 10000),
            powerUp: chosenRows ? 'RACEOFF' : pendingPunishment,
            actorName: activePlayer.name,
            summary: chosenRows
              ? `${applied.summary} • Locked to Rows ${chosenRows.map((r) => `#${r + 1}`).join(' & ')}!`
              : applied.summary,
            isSuper: Boolean(chosenRows),
            createdAt: serverNow,
          }
        : rw && chosenMeta
          ? {
              id: Date.now() + Math.floor(Math.random() * 10000),
              powerUp: rw.winnerChosenPowerUp!,
              actorName: rw.winnerName,
              summary: `Won GunJenga Standoff & equipped ${chosenMeta.emoji} ${chosenMeta.name}!`,
              isSuper: Boolean(chosenMeta.isSuper),
              createdAt: serverNow,
            }
          : baseState.abilityNotice ?? null,
    };
    await this.commitAndBroadcastState(nextState, false, 'PLAYING');
  }

  public async blinkPlaceFallback(blockId: number): Promise<void> {
    if (!this.roomState || this.roomState.status !== 'PLAYING') return;
    const active = this.roomState.players[this.roomState.currentTurnIndex];
    if (!this.canControlActiveTurn(active)) return;

    const powerUpsOn = isPowerUpsActiveInRoom(this.roomState);
    const restored = sanitizeStableBlocks(
      this.roomState.lastStableBlocks.length > 0
        ? this.roomState.lastStableBlocks
        : this.roomState.blocks,
      this.roomState.lastStableBlocks
    );
    const nextTurnIndex = this.findNextConnectedPlayerIndex(
      this.roomState,
      this.roomState.currentTurnIndex
    );
    const nextPlayerObj = this.roomState.players[nextTurnIndex];
    const nextPenaltyPulls = nextPlayerObj?.standoffPenaltyPulls ?? 0;
    const applyStandoffPenaltyNext = nextPenaltyPulls > 0;
    const nextTurnPlayers = applyStandoffPenaltyNext
      ? this.roomState.players.map((p, idx) =>
          idx === nextTurnIndex ? { ...p, standoffPenaltyPulls: 0 } : p
        )
      : this.roomState.players;

    const applyLeadNext = powerUpsOn && Boolean(this.roomState.nextTurnLeadBlock);
    const applyTungstenNext = powerUpsOn && Boolean(this.roomState.nextTurnTungstenBlock);
    const applyBurnNext = powerUpsOn && Boolean(this.roomState.nextTurnBurningHand);
    const applyInfernoNext = powerUpsOn && Boolean(this.roomState.nextTurnInferno);
    const applyDoublePullNext = powerUpsOn && Boolean(this.roomState.nextTurnDoublePull);
    const applySpeedrunNext = powerUpsOn && Boolean(this.roomState.nextTurnSpeedrunWager);
    const applyShotClockNext =
      !applySpeedrunNext && powerUpsOn && Boolean(this.roomState.nextTurnShotClock);
    const applySmokeNext = powerUpsOn && Boolean(this.roomState.nextTurnSmokeScreen);
    const applyZoneCallNext = powerUpsOn ? this.roomState.nextTurnZoneCall ?? null : null;
    const applyRowCallNext =
      powerUpsOn && typeof this.roomState.nextTurnRowCall === 'number'
        ? this.roomState.nextTurnRowCall
        : null;
    const prevOil = this.roomState.babyOilPuddle ?? null;
    const nextBabyOil =
      prevOil && prevOil.turnsRemaining > 1
        ? { ...prevOil, turnsRemaining: prevOil.turnsRemaining - 1 }
        : null;

    const nextState: RoomState = {
      ...this.roomState,
      players: nextTurnPlayers,
      status: 'PLAYING',
      settlingStartedAt: null,
      turnStartedAt: this.getServerNow(),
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
      pullsRemainingThisTurn: Math.max(applyDoublePullNext ? 2 : 1, nextPenaltyPulls),
      activeTurnNoPowerUpPickup: applyStandoffPenaltyNext,
      activeTurnLeadBlock: applyLeadNext,
      activeTurnTungstenBlock: applyTungstenNext,
      activeTurnBurningHand: applyBurnNext,
      activeTurnInferno: applyInfernoNext,
      activeTurnShotClock: applyShotClockNext,
      activeTurnSpeedrunWager: applySpeedrunNext,
      activeTurnSmokeScreen: applySmokeNext,
      activeTurnZoneCall: applyZoneCallNext,
      activeTurnRowCall: applyRowCallNext,
      activeTurnRowCalls: null,
      superglueArmed: false,
      bouncyCastleArmed: false,
      easyExtractActive: false,
      blinkPlaceArmed: false,
      mirageHellMist: null,
      pigeonLanding: null,
      babyOilPuddle: nextBabyOil,
      raptureState: null,
      divineIntervention: null,
      divineAscension: null,
      smiteEffect: null,
      karateSmash: null,
      lawAndOrder: null,
      thisAintMine: null,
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
      abilityNotice: {
        id: Date.now() + Math.floor(Math.random() * 1000),
        powerUp: 'BLINK_PLACE',
        actorName: active.name,
        summary: `Blink Place couldn't fit Block #${blockId + 1} — returned to original spot!`,
        isSuper: false,
        createdAt: this.getServerNow(),
      },
      blocks: cloneBlocks(restored),
      lastStableBlocks: cloneBlocks(restored),
      towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 1) + 1,
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
    };

    await this.commitAndBroadcastState(nextState);
  }

  public async triggerDivineIntervention(
    _fallenBlockId: number,
    transform: { position: Vec3; quaternion: Quat }
  ): Promise<void> {
    if (!this.roomState || !this.roomState.divineIntervention) return;
    if (this.roomState.status !== 'PLAYING' && this.roomState.status !== 'SETTLING') return;
    if (Date.now() - this.lastRestoreOrCollapseAt < 1400) return;

    const currentRoom = this.roomState;
    const di = currentRoom.divineIntervention!;
    const stayArmed = Boolean(di.persistentForTurn);
    // Synchronously disarm (unless persistent Divine Protection) & set cooldown before awaiting Postgres
    this.roomState = { ...currentRoom, divineIntervention: stayArmed ? di : null };
    this.lastRestoreOrCollapseAt = Date.now();
    const serverNow = this.getServerNow();

    // Restore the ENTIRE tower cleanly to its last stable state so a whole-tower fall is completely saved!
    const restoredStable =
      currentRoom.lastStableBlocks.length > 0
        ? cloneBlocks(currentRoom.lastStableBlocks)
        : sanitizeStableBlocks(currentRoom.blocks, currentRoom.lastStableBlocks);

    // If a block fell during SETTLING, undo the premature +1 score since the player resumes their turn
    const wasSettling = currentRoom.status === 'SETTLING';
    const nextPlayers = wasSettling
      ? currentRoom.players.map((p, idx) =>
          idx === currentRoom.currentTurnIndex
            ? { ...p, score: Math.max(0, p.score - 1) }
            : p
        )
      : currentRoom.players;

    const bannerTitle = di.activatedOnOpponentTurn
      ? "Another player didn't let this happen on their watch"
      : stayArmed
        ? 'Divine Protection!'
        : 'Divine Intervention!';
    const bannerSubtitle = stayArmed
      ? `${di.armedByName}'s Divine Protection restored the tower to its last stable state — and stays active for the rest of this turn!`
      : di.activatedOnOpponentTurn
        ? `${di.armedByName} saved the falling tower and restored it to its last stable state!`
        : 'The tower was restored cleanly to its last stable state!';

    const nextState: RoomState = {
      ...currentRoom,
      status: 'PLAYING',
      settlingStartedAt: null,
      activeBlockId: null,
      pieceOnHandBlockId: null,
      raptureState: null,
      thisAintMine: null,
      burningBlock: null,
      divineIntervention: stayArmed ? di : null,
      smiteEffect: null,
      players: nextPlayers,
      blocksMovedCount: wasSettling
        ? Math.max(0, currentRoom.blocksMovedCount - 1)
        : currentRoom.blocksMovedCount,
      divineAscension: {
        id: Date.now() + Math.floor(Math.random() * 1000),
        position: [...transform.position],
        quaternion: [...transform.quaternion],
        spawnedAt: serverNow,
        isSuper: stayArmed,
      },
      dramaticBanner: {
        id: Date.now() + Math.floor(Math.random() * 1000) + 1,
        title: bannerTitle,
        subtitle: bannerSubtitle,
        tone: stayArmed ? 'DIVINE_SUPER' : 'DIVINE',
        createdAt: serverNow,
        durationMs: 3800,
      },
      blocks: cloneBlocks(restoredStable),
      lastStableBlocks: cloneBlocks(restoredStable),
      towerRestoreVersion: (currentRoom.towerRestoreVersion ?? 1) + 1,
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
    };

    await this.commitAndBroadcastState(nextState);
    soundEngine.playAbility(stayArmed ? 'DIVINE_PROTECTION' : 'DIVINE_INTERVENTION', true);
  }

  public async reportCollapse(
    overrideLoserId?: string | null,
    overrideReasonText?: string
  ): Promise<void> {
    if (!this.roomState) return;
    if (this.roomState.status !== 'PLAYING' && this.roomState.status !== 'SETTLING') return;
    if (Date.now() - this.lastRestoreOrCollapseAt < 2500) return;

    // Defense in depth: if Divine Intervention is armed, ALWAYS intercept instead of ending the game!
    if (this.roomState.divineIntervention) {
      const fallbackBlock =
        (this.roomState.activeBlockId !== null
          ? this.roomState.blocks.find((b) => b.id === this.roomState!.activeBlockId)
          : null) ??
        this.roomState.blocks.find((b) => !b.isRemoved);
      if (fallbackBlock) {
        await this.triggerDivineIntervention(fallbackBlock.id, {
          position: [...fallbackBlock.position],
          quaternion: [...fallbackBlock.quaternion],
        });
        return;
      }
    }

    if (this.roomState.presetMode === 'GROUP_EFFORT' && this.roomState.groupEffort) {
      if (!this.isCoordinator()) {
        void this.channel?.send({
          type: 'broadcast',
          event: 'coop:collapse',
          payload: { playerId: overrideLoserId ?? this.clientId, reasonText: overrideReasonText },
        });
        return;
      }
      this.lastRestoreOrCollapseAt = Date.now();
      const ended = this.buildEndedState(
        this.roomState,
        overrideLoserId ?? null,
        'TOWER_COLLAPSED'
      );
      await this.commitAndBroadcastState(ended);
      await this.broadcastSystemChat(
        overrideReasonText ||
          `💥 TIMBER! The tower collapsed in Round ${this.roomState.groupEffort.roundNumber} — Group Effort over!`,
        '💥'
      );
      return;
    }

    // If an opponent-turn Smite caused the tower to fall, restore the tower to before the fall!
    if (
      this.roomState.smiteEffect?.activatedOnOpponentTurn &&
      this.getServerNow() <= this.roomState.smiteEffect.protectionExpiresAt
    ) {
      this.lastRestoreOrCollapseAt = Date.now();
      const serverNow = this.getServerNow();
      const smiteBy = this.roomState.smiteEffect.triggeredByName;
      const restored = sanitizeStableBlocks(
        this.roomState.lastStableBlocks.length > 0
          ? this.roomState.lastStableBlocks
          : this.roomState.blocks,
        this.roomState.lastStableBlocks
      );
      const restoredState: RoomState = {
        ...this.roomState,
        status: 'PLAYING',
        settlingStartedAt: null,
        activeBlockId: null,
        pieceOnHandBlockId: null,
        raptureState: null,
        burningBlock: null,
        smiteEffect: null,
        blocks: cloneBlocks(restored),
        lastStableBlocks: cloneBlocks(restored),
        towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 1) + 1,
        dramaticBanner: {
          id: Date.now() + Math.floor(Math.random() * 1000),
          title: 'This shall not happen',
          subtitle: `Tower restored to before ${smiteBy}'s opponent-turn Smite caused the fall!`,
          tone: 'SMITE',
          createdAt: serverNow,
          durationMs: 3600,
        },
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
      };
      await this.commitAndBroadcastState(restoredState);
      soundEngine.playHeavenlyDisallow(true);
      return;
    }

    this.lastRestoreOrCollapseAt = Date.now();

    const active = this.roomState.players[this.roomState.currentTurnIndex];
    const loserId = active?.id ?? null;

    if (this.roomState.rulesMode === 'ELIMINATION' && loserId) {
      await this.eliminatePlayerAndRestore(
        loserId,
        `${active?.name ?? 'A player'} toppled the tower and was ELIMINATED!`
      );
      return;
    }

    const ended = this.buildEndedState(this.roomState, loserId, 'TOWER_COLLAPSED');

    await this.commitAndBroadcastState(ended);
    await this.broadcastSystemChat(
      `TIMBER! The tower collapsed on ${active?.name ?? 'a player'}'s turn!`,
      '💥'
    );
  }

  public async rematch(): Promise<void> {
    if (!this.roomState) return;
    const resetPlayers = this.roomState.players.map((p) => ({
      ...p,
      score: 0,
      eliminated: false,
      powerUp: null,
      standoffPenaltyPulls: 0,
      pendingGunJengaPunishment: null,
    }));
    const isGroupEffort = this.roomState.presetMode === 'GROUP_EFFORT';
    const isGunJenga = this.roomState.presetMode === 'GUN_JENGA';
    const powerUpsOn = isGroupEffort || isGunJenga || this.roomState.powerUpsEnabled !== false;
    const freshBlocks = createInitialBlocks(powerUpsOn && !isGunJenga);
    const serverNow = this.getServerNow();

    if (isGroupEffort) {
      const rolled = rollGroupEffortRound({
        players: resetPlayers,
        blocks: freshBlocks,
        existingMirages: [],
        roundNumber: 1,
        roundsSurvived: 0,
        peakLayers: INITIAL_LAYERS,
        wheelSpinNonce: (this.roomState.groupEffort?.wheelSpinNonce ?? 0) + 1,
        nowMs: serverNow,
      });
      const nextState: RoomState = {
        ...this.roomState,
        ...CLEAR_TURN_ABILITIES,
        powerUpsEnabled: true,
        status: 'PLAYING',
        startingPlayerIndex: 0,
        currentTurnIndex: 0,
        turnStartedAt: serverNow + GROUP_EFFORT_WHEEL_DURATION_MS,
        turnDurationMs: GROUP_EFFORT_ROUND_DURATION_MS,
        settlingStartedAt: null,
        activeBlockId: null,
        burningBlock: null,
        mirageBlock: null,
        mirageBlocks: rolled.mirageBlocks,
        pigeonLanding: rolled.pigeonLanding,
        babyOilPuddle: rolled.babyOilPuddle,
        groupEffort: rolled.groupEffort,
        blocksMovedCount: 0,
        players: resetPlayers,
        blocks: cloneBlocks(rolled.blocks),
        lastStableBlocks: cloneBlocks(rolled.blocks),
        towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 1) + 1,
        lastEliminatedPlayerId: null,
        lastEliminatedAt: null,
        winnerId: null,
        loserId: null,
        gameOverReason: null,
      };
      await this.commitAndBroadcastState(nextState);
      await this.broadcastSystemChat(
        '🤝 Group Effort Rematch! Spin your debuff wheels & build higher than before!',
        '🔄'
      );
      for (const note of rolled.announcements) {
        await this.broadcastSystemChat(note, '🎡');
      }
      return;
    }

    const nextStarter = this.findNextConnectedPlayerIndex(
      this.roomState,
      this.roomState.startingPlayerIndex,
      resetPlayers
    );

    const nextState: RoomState = {
      ...this.roomState,
      ...CLEAR_TURN_ABILITIES,
      powerUpsEnabled: powerUpsOn,
      status: 'PLAYING',
      startingPlayerIndex: nextStarter,
      currentTurnIndex: nextStarter,
      turnStartedAt: serverNow,
      settlingStartedAt: null,
      activeBlockId: null,
      burningBlock: null,
      groupEffort: null,
      gunJengaTurnsSinceStandoff: 0,
      gunJengaReward: null,
      blocksMovedCount: 0,
      players: resetPlayers,
      blocks: freshBlocks,
      lastStableBlocks: cloneBlocks(freshBlocks),
      towerRestoreVersion: (this.roomState.towerRestoreVersion ?? 1) + 1,
      lastEliminatedPlayerId: null,
      lastEliminatedAt: null,
      winnerId: null,
      loserId: null,
      gameOverReason: null,
    };

    await this.commitAndBroadcastState(nextState);
    const starter = nextState.players[nextState.currentTurnIndex];
    await this.broadcastSystemChat(
      `Rematch started! ${starter?.name ?? 'Player 1'} goes first.`,
      '🔄'
    );
  }

  public async sendChat(message: string, emoji?: string): Promise<void> {
    if (!this.channel || !this.roomState) return;
    const me = this.roomState.players.find((p) => p.id === this.clientId);
    if (!me) return;

    const cleanMessage = message.trim().slice(0, 180);
    const cleanEmoji = emoji ? emoji.trim().slice(0, 8) : undefined;
    if (!cleanMessage && !cleanEmoji) return;

    const chat: ChatMessage = {
      id: `msg-${Date.now()}-${nanoid(5)}`,
      senderId: me.id,
      senderName: me.name,
      message: cleanMessage,
      emoji: cleanEmoji,
      system: false,
      timestamp: this.getServerNow(),
    };

    this.callbacks?.onChatMessage(chat);
    await this.channel.send({
      type: 'broadcast',
      event: 'chat:message',
      payload: chat,
    });
  }

  public async leaveRoom(): Promise<void> {
    this.clearTimers();

    if (this.roomState && this.client) {
      const currentRoom = this.roomState;
      const otherConnected = currentRoom.players.filter(
        (p) => p.id !== this.clientId && p.connected
      );

      try {
        if (otherConnected.length === 0) {
          // Last connected player left (in WAITING, PLAYING, SETTLING, or GAME_OVER) -> delete room
          await this.client
            .from('jenga_rooms')
            .delete()
            .eq('room_id', currentRoom.roomId);
        } else if (currentRoom.status === 'WAITING') {
          const remaining = currentRoom.players.filter((p) => p.id !== this.clientId);
          if (!remaining.some((p) => p.isHost)) {
            remaining[0] = { ...remaining[0], isHost: true };
          }
          const updated: RoomState = {
            ...currentRoom,
            players: remaining,
            currentTurnIndex: 0,
          };
          await this.persistState(updated);
          if (this.channel) {
            await this.channel.send({
              type: 'broadcast',
              event: 'room:state',
              payload: updated,
            });
          }
        } else {
          // Mark self disconnected so the final remaining player knows when to delete the room
          const updatedPlayers = currentRoom.players.map((p) =>
            p.id === this.clientId ? { ...p, connected: false, isHost: false } : p
          );
          if (!updatedPlayers.some((p) => p.connected && p.isHost)) {
            const firstConnectedIdx = updatedPlayers.findIndex((p) => p.connected);
            if (firstConnectedIdx !== -1) {
              updatedPlayers[firstConnectedIdx] = {
                ...updatedPlayers[firstConnectedIdx],
                isHost: true,
              };
            }
          }
          const updated: RoomState = {
            ...currentRoom,
            players: updatedPlayers,
          };
          await this.persistState(updated);
          if (this.channel) {
            await this.channel.send({
              type: 'broadcast',
              event: 'room:state',
              payload: updated,
            });
          }
        }
      } catch {
        // Ignore cleanup errors on exit
      }
    }

    if (this.channel && this.client) {
      try {
        await this.channel.untrack();
        await this.client.removeChannel(this.channel);
      } catch {
        // Ignore cleanup errors
      }
      this.channel = null;
    }

    this.roomState = null;
  }
}

export const supabaseMultiplayer = new SupabaseRoomController();
