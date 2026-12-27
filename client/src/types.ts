export type RoomStatus = 'WAITING' | 'PLAYING' | 'SETTLING' | 'GAME_OVER';

export type GameOverReason =
  | 'TOWER_COLLAPSED'
  | 'TIMEOUT'
  | 'PLAYER_DISCONNECTED'
  | null;

export type GameMode = 'ONLINE' | 'LOCAL';

export type GameRulesMode = 'CLASSIC' | 'ELIMINATION';

export type GamePresetMode =
  | 'CLASSIC'
  | 'STANDARD'
  | 'SUPER_STACK'
  | 'HOT_TOWER'
  | 'BOUNCE_HOUSE'
  | 'GROUP_EFFORT'
  | 'GUN_JENGA'
  | 'CUSTOM';

export type GunJengaPunishment =
  | 'BURNING_HAND'
  | 'LEAD_BLOCK'
  | 'DOUBLE_PULL'
  | 'SHOT_CLOCK'
  | 'SMOKE_SCREEN'
  | 'ZONE_CALL'
  | 'SPEEDRUN_WAGER'
  | 'PIGEON_LANDING'
  | 'DISCO_FEVER'
  | 'BABY_OIL'
  | 'ICE_BLOCK'
  | 'MIRAGE_BLOCK';

export const GUN_JENGA_PUNISHMENTS: readonly GunJengaPunishment[] = [
  'BURNING_HAND',
  'LEAD_BLOCK',
  'DOUBLE_PULL',
  'SHOT_CLOCK',
  'SMOKE_SCREEN',
  'ZONE_CALL',
  'SPEEDRUN_WAGER',
  'PIGEON_LANDING',
  'DISCO_FEVER',
  'BABY_OIL',
  'ICE_BLOCK',
  'MIRAGE_BLOCK',
];

export interface GunJengaRewardState {
  id: number;
  /** 'GUN_JENGA_FFA' = winner picks power-up + losers spin; 'DUEL_PUNISHMENT' = 1v1 duel loser spins wheel; 'RACEOFF_PUNISHMENT' = loser spins wheel + winner picks 2 rows loser must pull from. */
  mode?: 'GUN_JENGA_FFA' | 'DUEL_PUNISHMENT' | 'RACEOFF_PUNISHMENT';
  winnerId: string;
  winnerName: string;
  loserId?: string | null;
  loserName?: string | null;
  /** Held ability stripped from the loser in a 1v1 Standoff duel or Raceoff (shown on the wheel modal). */
  lostPowerUp?: PowerUpType | null;
  winnerCurrentPowerUp: PowerUpType | null;
  winnerChosenPowerUp: PowerUpType | null;
  /** For RACEOFF_PUNISHMENT: selectable tower row indices and the 2 rows chosen by the race winner. */
  selectableRows?: number[];
  winnerChosenRows?: number[] | null;
  loserPunishments: Record<string, GunJengaPunishment>;
  startedAt: number;
  wheelDurationMs: number;
  wheelSpinNonce: number;
}

export type GroupEffortDebuff =
  | 'ICE_BLOCK'
  | 'BURNING_HAND'
  | 'LEAD_BLOCK'
  | 'SUPERGLUE'
  | 'MIRAGE_BLOCK'
  | 'BOUNCY_CASTLE'
  | 'PIGEON_LANDING'
  | 'BABY_OIL';

export const GROUP_EFFORT_DEBUFFS: readonly GroupEffortDebuff[] = [
  'ICE_BLOCK',
  'BURNING_HAND',
  'LEAD_BLOCK',
  'SUPERGLUE',
  'MIRAGE_BLOCK',
  'BOUNCY_CASTLE',
  'PIGEON_LANDING',
  'BABY_OIL',
];

export const GROUP_EFFORT_HELPFUL_POWER_UPS: readonly PowerUpType[] = [
  'EASY_EXTRACT',
  'BLINK_PLACE',
  'PIECE_ON_HAND',
  'LOOSEST_PING',
];

export interface GroupEffortPlayerState {
  playerId: string;
  debuff: GroupEffortDebuff | null;
  activeBlockId: number | null;
  pieceOnHandBlockId?: number | null;
  completedRound: boolean;
  easyExtractActive?: boolean;
  blinkPlaceArmed?: boolean;
  burningBlock?: BurningBlockState | null;
}

export interface LoosestPingState {
  blockId: number;
  startedAt: number;
  durationMs: number;
  triggeredBy: string;
  visibleToAll?: boolean;
}

export interface GroupEffortState {
  roundNumber: number;
  roundsSurvived: number;
  peakLayers: number;
  wheelSpinStartedAt: number | null;
  wheelSpinDurationMs: number;
  wheelSpinNonce: number;
  playerStates: Record<string, GroupEffortPlayerState>;
}

export interface RemoteCoopDragPayload {
  playerId: string;
  blockId: number;
  position: Vec3;
  quaternion: Quat;
  phase: 'PULLING' | 'PLACING';
  hasClearedTop: boolean;
  updatedAt: number;
}

export interface CoopPlaceRequestPayload {
  playerId: string;
  blockId: number;
  dropPos: Vec3;
  quaternion: Quat;
  layer: number;
  slot: number;
  isBlink?: boolean;
}

export interface CustomGameConfig {
  enabledPowerUps: PowerUpType[];
  spawnRate: number; // 0.0 to 1.0 chance per turn
  superPowerUpsEnabled?: boolean; // default true
  superUpgradeChance?: number; // 0.0 to 1.0 chance when rolling a Super-capable base ability (default 1/3 ≈ 33% = 1:3)
}

export type ZoneCallTarget = 'BOTTOM' | 'MIDDLE' | 'TOP';

export interface ShimWedgeState {
  id: number;
  blockId: number;
  layer: number;
  position: Vec3;
  quaternion: Quat;
}

export interface PigeonLandingState {
  id: number;
  cornerIndex: number; // 0..3
  spawnedAt: number;
  ownerId: string;
  turnsRemaining: number;
  isEagle?: boolean;
}

export interface MirageHellMistState {
  id: number;
  startedAt: number;
  durationMs: number;
  triggeredByName: string;
}

export interface DiscoFeverState {
  startedAt: number;
  durationMs: number;
  triggeredBy: string;
}

export interface BabyOilPuddleState {
  id: number;
  spawnedAt: number;
  triggeredBy: string;
  turnsRemaining: number;
  roundsTotal: number;
  isDiddyParty?: boolean;
}

export interface RaptureState {
  id: number;
  blockId: number;
  ownerId: string;
  startedAt: number;
  originPos: Vec3;
  targetHoldPos: Vec3;
  targetQuat: Quat;
}

export interface DivineInterventionState {
  armedByPlayerId: string;
  armedByName: string;
  activatedOnOpponentTurn: boolean;
  persistentForTurn?: boolean;
}

export interface DivineAscensionEffect {
  id: number;
  position: Vec3;
  quaternion: Quat;
  spawnedAt: number;
  isSuper?: boolean;
}

export interface SmiteEffectState {
  id: number;
  blockId: number;
  position: Vec3;
  triggeredAt: number;
  activatedOnOpponentTurn: boolean;
  protectionExpiresAt: number;
  triggeredByName: string;
  isSuper?: boolean;
  chainedTargets?: Array<{ blockId: number; position: Vec3; quaternion?: Quat }>;
}

export interface KarateSmashState {
  id: number;
  blockId: number;
  origin: Vec3;
  quaternion: Quat;
  launchDir: Vec3;
  blastPos: Vec3;
  startedAt: number;
  impactDurationMs: number;
  flightDurationMs: number;
  koDurationMs: number;
  triggeredByName: string;
}

export interface LawAndOrderMove {
  blockId: number;
  fromPos: Vec3;
  fromQuat: Quat;
  toPos: Vec3;
  toQuat: Quat;
  toLayer: number;
  toSlot: number;
}

export interface LawAndOrderState {
  id: number;
  startedAt: number;
  durationMs: number;
  triggeredByName: string;
  moves: LawAndOrderMove[];
  isPerfectAlignment?: boolean;
  spawnBlocks?: BlockState[];
}

export interface ThisAintMineState {
  id: number;
  blockId: number;
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  startedAt: number;
  durationMs: number;
}

export interface StandoffFighter {
  playerId: string;
  playerName: string;
  spawn: Vec3;
  color: string;
  helmetColor: string;
  xrayColor: string;
}

export interface StandoffState {
  id: number;
  challengerId: string;
  challengerName: string;
  opponentId: string;
  opponentName: string;
  startedAt: number;
  towerTopY: number;
  challengerSpawn: Vec3;
  opponentSpawn: Vec3;
  /** True during GunJenga all-player free-for-all Standoffs. */
  isFreeForAll?: boolean;
  /** All participating fighters (2 for 1v1, N for GunJenga FFA). */
  fighters?: StandoffFighter[];
  phase: 'INTRO' | 'ACTIVE' | 'OUTRO';
  winnerId?: string | null;
  winnerName?: string | null;
  loserId?: string | null;
  loserName?: string | null;
  reason?: 'ELIMINATED' | 'FELL_OFF' | 'TIMEOUT' | null;
  endedAt?: number | null;
}

export interface StandoffPosePayload {
  standoffId: number;
  playerId: string;
  position: Vec3;
  yaw: number;
  pitch: number;
  hp: number;
  ammo: number;
  reloading: boolean;
  walking: boolean;
  crouching: boolean;
  eliminated?: boolean;
  eliminatedReason?: 'ELIMINATED' | 'FELL_OFF' | null;
  ts: number;
}

export interface StandoffShotPayload {
  standoffId: number;
  shooterId: string;
  origin: Vec3;
  endPoint: Vec3;
  hitTargetId?: string | null;
  damage?: number;
  isHeadshot?: boolean;
  ts: number;
}

export interface StandoffHitPayload {
  standoffId: number;
  shooterId: string;
  targetId: string;
  damage: number;
  isHeadshot: boolean;
  newHp: number;
  hitPoint: Vec3;
  ts: number;
}

export interface StandoffElimPayload {
  standoffId: number;
  playerId: string;
  killerId: string | null;
  reason: 'ELIMINATED' | 'FELL_OFF';
  ts: number;
}

export interface StandoffFighterHudInfo {
  playerId: string;
  name: string;
  hp: number;
  ammo: number;
  reloading: boolean;
  eliminated: boolean;
  color: string;
  isMe: boolean;
}

export interface StandoffHudSnapshot {
  myHp: number;
  enemyHp: number;
  myName: string;
  enemyName: string;
  ammo: number;
  enemyAmmo: number;
  maxAmmo: number;
  reloading: boolean;
  enemyReloading: boolean;
  reloadProgress: number;
  crouching: boolean;
  riftFlashOpacity: number;
  pointerLocked: boolean;
  hitMarker: { isHeadshot: boolean; id: number } | null;
  damageFlashId: number;
  phase: 'INTRO' | 'COUNTDOWN' | 'ACTIVE' | 'OUTRO';
  introStage?: 'ZOOM_OUT' | 'RIFTS_SPAWN' | 'RIFT_WARP';
  countdownSec?: number;
  timeRemainingSec?: number;
  fightFlash?: boolean;
  isParticipant: boolean;
  isFreeForAll?: boolean;
  myEliminated?: boolean;
  aliveCount?: number;
  totalFighters?: number;
  fighters?: StandoffFighterHudInfo[];
  winnerName?: string | null;
  loserName?: string | null;
  reason?: 'ELIMINATED' | 'FELL_OFF' | 'TIMEOUT' | null;
}

export type RaceoffBiome = 'FOREST' | 'TAIGA' | 'SAVANNAH' | 'CITY' | 'BEACH';

export interface RaceoffRacer {
  playerId: string;
  playerName: string;
  color: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  gridIndex: number;
}

export interface RaceoffState {
  id: number;
  seed: number;
  activatedById: string;
  activatedByName: string;
  racers: RaceoffRacer[];
  phase: 'LOADING' | 'INTRO' | 'COUNTDOWN' | 'RACING' | 'OUTRO';
  readyPlayerIds: string[];
  startedAt: number;
  introStartedAt?: number | null;
  countdownStartedAt?: number | null;
  raceStartedAt?: number | null;
  outroStartedAt?: number | null;
  winnerId?: string | null;
  winnerName?: string | null;
  loserId?: string | null;
  loserName?: string | null;
  finishOrder?: Array<{ playerId: string; playerName: string; finishMs: number; laps: number }>;
  reason?: 'FINISHED' | 'TIMEOUT' | null;
  /** Exact snapshot of the Jenga tower saved before transforming into the racetrack. */
  savedBlocks: BlockState[];
}

export interface RaceoffPosePayload {
  raceoffId: number;
  playerId: string;
  position: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steer: number;
  lap: number;
  progress: number;
  drifting: boolean;
  braking: boolean;
  finished: boolean;
  ts: number;
}

export interface RaceoffReadyPayload {
  raceoffId: number;
  playerId: string;
  ts: number;
}

export interface RaceoffFinishPayload {
  raceoffId: number;
  playerId: string;
  playerName: string;
  loserId?: string | null;
  loserName?: string | null;
  finishMs: number;
  laps: number;
  ts: number;
}

export interface RaceoffRacerHudInfo {
  playerId: string;
  name: string;
  color: string;
  isBot: boolean;
  positionRank: number;
  lap: number;
  progress: number;
  speedKmh: number;
  finished: boolean;
  mapX: number;
  mapZ: number;
}

export interface RaceoffHudSnapshot {
  raceoffId: number;
  phase: 'LOADING' | 'INTRO' | 'COUNTDOWN' | 'RACING' | 'OUTRO';
  isParticipant: boolean;
  myPlayerId: string | null;
  myRank: number;
  myLap: number;
  totalLaps: number;
  speedKmh: number;
  gear: number;
  rpmNorm: number;
  driftCharge: number;
  wrongWay: boolean;
  countdownSec: number;
  raceRemainingSec: number;
  readyPlayerIds: string[];
  racers: RaceoffRacerHudInfo[];
  winnerName?: string | null;
  reason?: 'FINISHED' | 'TIMEOUT' | null;
  spectatorMode: 'BIRDS_EYE' | 'FOLLOW';
  spectatorTargetId: string | null;
  riftFlashOpacity: number;
  trackPreviewPts: Array<[number, number]>;
}

export interface DramaticBannerState {
  id: number;
  title: string;
  subtitle?: string;
  tone: 'HEAVENLY' | 'DIVINE' | 'DIVINE_SUPER' | 'SMITE' | 'HOT_POTATO' | 'INFERNO';
  createdAt: number;
  durationMs: number;
}

export interface AbilityNoticeState {
  id: number;
  powerUp: PowerUpType;
  actorName: string;
  summary: string;
  isSuper: boolean;
  createdAt: number;
}

export interface SuperPullNoticeState {
  id: number;
  powerUp: PowerUpType;
  playerId: string;
  playerName: string;
  createdAt: number;
}

export type PowerUpType =
  | 'ICE_BLOCK'
  | 'BURNING_HAND'
  | 'RETURN_RECEIPT'
  | 'LEAD_BLOCK'
  | 'SUPERGLUE'
  | 'DOUBLE_PULL'
  | 'EASY_EXTRACT'
  | 'SHOT_CLOCK'
  | 'MIRAGE_BLOCK'
  | 'BLINK_PLACE'
  | 'SMOKE_SCREEN'
  | 'KARATE_FLICK'
  | 'SPEEDRUN_WAGER'
  | 'LOOSEST_PING'
  | 'SHIM'
  | 'ZONE_CALL'
  | 'PIGEON_LANDING'
  | 'DISCO_FEVER'
  | 'BOUNCY_CASTLE'
  | 'PIECE_ON_HAND'
  | 'BABY_OIL'
  | 'THE_RAPTURE'
  | 'DIVINE_INTERVENTION'
  | 'SMITE'
  | 'THIS_AINT_MINE'
  | 'LAW_AND_ORDER'
  | 'STANDOFF'
  | 'SUPER_SMITE'
  | 'EAGLE_LANDING'
  | 'MIRAGE_HELL'
  | 'TUNGSTEN_BLOCK'
  | 'ROW_CALL'
  | 'DIVINE_PROTECTION'
  | 'INFERNO'
  | 'DIDDY_PARTY'
  | 'PERFECT_ALIGNMENT'
  | 'RACEOFF';
export type BlockEffectType = 'ICE' | 'BURN';

export const ALL_POWER_UPS: readonly PowerUpType[] = [
  'ICE_BLOCK',
  'BURNING_HAND',
  'RETURN_RECEIPT',
  'LEAD_BLOCK',
  'SUPERGLUE',
  'DOUBLE_PULL',
  'EASY_EXTRACT',
  'SHOT_CLOCK',
  'MIRAGE_BLOCK',
  'BLINK_PLACE',
  'SMOKE_SCREEN',
  'KARATE_FLICK',
  'SPEEDRUN_WAGER',
  'LOOSEST_PING',
  'SHIM',
  'ZONE_CALL',
  'PIGEON_LANDING',
  'DISCO_FEVER',
  'BOUNCY_CASTLE',
  'PIECE_ON_HAND',
  'BABY_OIL',
  'THE_RAPTURE',
  'DIVINE_INTERVENTION',
  'SMITE',
  'THIS_AINT_MINE',
  'LAW_AND_ORDER',
  'STANDOFF',
];

export const DEFAULT_POWER_UP_SPAWN_RATE = 0.45;
export const SUPER_UPGRADE_CHANCE = 1 / 3; // 1:3 (~33%) chance to upgrade a base power-up into its Super version

export const SUPER_UPGRADE_MAP: Partial<Record<PowerUpType, PowerUpType>> = {
  SMITE: 'SUPER_SMITE',
  PIGEON_LANDING: 'EAGLE_LANDING',
  MIRAGE_BLOCK: 'MIRAGE_HELL',
  LEAD_BLOCK: 'TUNGSTEN_BLOCK',
  ZONE_CALL: 'ROW_CALL',
  DIVINE_INTERVENTION: 'DIVINE_PROTECTION',
  BURNING_HAND: 'INFERNO',
  BABY_OIL: 'DIDDY_PARTY',
  LAW_AND_ORDER: 'PERFECT_ALIGNMENT',
  STANDOFF: 'RACEOFF',
};

export const SUPER_STACK_POWER_UPS: readonly PowerUpType[] = Object.keys(
  SUPER_UPGRADE_MAP
) as PowerUpType[];

export function createDefaultCustomConfig(): CustomGameConfig {
  return {
    enabledPowerUps: [...ALL_POWER_UPS],
    spawnRate: DEFAULT_POWER_UP_SPAWN_RATE,
    superPowerUpsEnabled: true,
    superUpgradeChance: SUPER_UPGRADE_CHANCE,
  };
}

export function isSuperPowerUpsEnabledInRoom(state: RoomState): boolean {
  const preset = state.presetMode ?? (state.powerUpsEnabled === false ? 'CLASSIC' : 'STANDARD');
  if (preset === 'SUPER_STACK' || preset === 'GUN_JENGA') return true;
  if (preset === 'CUSTOM') {
    return state.customConfig?.superPowerUpsEnabled !== false;
  }
  if (preset === 'STANDARD' || preset === 'GROUP_EFFORT') {
    return state.superPowerUpsEnabled !== false;
  }
  return false;
}

export function getEffectiveSuperUpgradeChance(state: RoomState): number {
  if (!isSuperPowerUpsEnabledInRoom(state)) return 0;
  if (state.presetMode === 'CUSTOM') {
    const raw = state.customConfig?.superUpgradeChance;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return Math.max(0, Math.min(1, raw));
    }
  }
  return SUPER_UPGRADE_CHANCE;
}

export function pickRandomPowerUp(
  enabledPool?: readonly PowerUpType[],
  superChance: boolean | number = true
): PowerUpType | null {
  const pool =
    enabledPool && enabledPool.length > 0
      ? enabledPool.filter((p) => ALL_POWER_UPS.includes(p))
      : ALL_POWER_UPS;
  if (pool.length === 0) return null;
  const baseChoice = pool[Math.floor(Math.random() * pool.length)];
  const effectiveSuperChance =
    typeof superChance === 'number'
      ? Math.max(0, Math.min(1, superChance))
      : superChance
        ? SUPER_UPGRADE_CHANCE
        : 0;
  const superChoice = effectiveSuperChance > 0 ? SUPER_UPGRADE_MAP[baseChoice] : undefined;
  if (superChoice && Math.random() < effectiveSuperChance) {
    return superChoice;
  }
  return baseChoice;
}

export function isSuperPowerUp(powerUp?: PowerUpType | null): boolean {
  return Boolean(powerUp && POWER_UP_META[powerUp]?.isSuper);
}

export interface PowerUpMeta {
  name: string;
  emoji: string;
  iconPath: string;
  description: string;
  targetPrompt?: string;
  requiresTarget: boolean;
  highRiskWarning?: string;
  isSuper?: boolean;
  baseAbility?: PowerUpType;
}

export const POWER_UP_META: Record<PowerUpType, PowerUpMeta> = {
  ICE_BLOCK: {
    name: 'Ice Block',
    emoji: '🧊',
    iconPath: './icons/ice_block.png',
    description: 'Select 3 blocks to freeze slippery',
    targetPrompt: 'Click 3 blocks on the tower to freeze them',
    requiresTarget: true,
  },
  BURNING_HAND: {
    name: 'Burning Hand',
    emoji: '🔥',
    iconPath: './icons/burning_hand.png',
    description: "Ignite opponent's next pulled block (10s)",
    requiresTarget: false,
  },
  RETURN_RECEIPT: {
    name: 'Return Receipt',
    emoji: '↩️',
    iconPath: './icons/return_receipt.png',
    description: 'Return locked block & pick another',
    requiresTarget: false,
  },
  LEAD_BLOCK: {
    name: 'Lead Block',
    emoji: '⚓',
    iconPath: './icons/lead_block.png',
    description: "3x mass on opponent's next pull",
    requiresTarget: false,
  },
  SUPERGLUE: {
    name: 'Superglue',
    emoji: '🧴',
    iconPath: './icons/superglue.png',
    description: 'Bond your placed block rigidly',
    requiresTarget: false,
  },
  DOUBLE_PULL: {
    name: 'Double Pull',
    emoji: '✌️',
    iconPath: './icons/double_pull.png',
    description: 'Next player must stack 2 blocks',
    requiresTarget: false,
  },
  EASY_EXTRACT: {
    name: 'Easy Extract',
    emoji: '🔒',
    iconPath: './icons/easy_extract.png',
    description: 'Anchor tower while pulling block out',
    requiresTarget: false,
  },
  SHOT_CLOCK: {
    name: 'Shot Clock',
    emoji: '⏱️',
    iconPath: './icons/shot_clock.png',
    description: "Cut next player's turn timer in half",
    requiresTarget: false,
  },
  MIRAGE_BLOCK: {
    name: 'Mirage Block',
    emoji: '👻',
    iconPath: './icons/mirage_block.png',
    description: 'Spawn a trap block in an empty gap',
    requiresTarget: false,
  },
  BLINK_PLACE: {
    name: 'Blink Place',
    emoji: '⚡',
    iconPath: './icons/blink_place.png',
    description: 'Teleport extracted block straight to top',
    requiresTarget: false,
  },
  SMOKE_SCREEN: {
    name: 'Smoke Screen',
    emoji: '🌫️',
    iconPath: './icons/smoke_screen.png',
    description: 'Fog bottom half on next player’s turn',
    requiresTarget: false,
  },
  KARATE_FLICK: {
    name: 'Karate Flick',
    emoji: '🥋',
    iconPath: './icons/karate_flick.png',
    description: 'Final Smash a block straight out of play (skips placing!)',
    targetPrompt: 'Click any selectable block to unleash FINAL SMASH!',
    requiresTarget: true,
  },
  SPEEDRUN_WAGER: {
    name: 'Speedrun Wager',
    emoji: '⚡',
    iconPath: './icons/speedrun_wager.png',
    description: '6s clock on YOU; finish in time to lock next player to 6s!',
    requiresTarget: false,
    highRiskWarning:
      'HIGH-RISK GAMBIT: Cuts YOUR turn to 6 seconds right now! Finish stacking in time to trap the next player in a 6-second sprint!',
  },
  LOOSEST_PING: {
    name: 'Loosest Block Ping',
    emoji: '📡',
    iconPath: './icons/loosest_ping.png',
    description: 'Sonar-ping & highlight the safest, loosest block',
    requiresTarget: false,
  },
  SHIM: {
    name: 'Shim',
    emoji: '🪵',
    iconPath: './icons/shim.png',
    description: 'Tuck a wooden wedge into a leaning gap to stop tilt',
    targetPrompt: 'Click a block near a leaning gap to tuck a stabilizing shim wedge!',
    requiresTarget: true,
  },
  ZONE_CALL: {
    name: 'Zone Call',
    emoji: '🎯',
    iconPath: './icons/zone_call.png',
    description: 'Force next player to pull from Bottom, Middle, or Top third',
    requiresTarget: false,
  },
  PIGEON_LANDING: {
    name: 'Pigeon Landing',
    emoji: '🕊️',
    iconPath: './icons/pigeon_landing.png',
    description: 'Drop a plump waddling pigeon onto the top layer (your or opponent turn!)',
    requiresTarget: false,
  },
  DISCO_FEVER: {
    name: 'Disco Fever',
    emoji: '🪩',
    iconPath: './icons/disco_fever.png',
    description: 'Drop a disco ball & bounce the table for 10s (your or opponent turn!)',
    requiresTarget: false,
  },
  BOUNCY_CASTLE: {
    name: 'Bouncy Castle',
    emoji: '🏰',
    iconPath: './icons/bouncy_castle.png',
    description: 'Turn your placed block into a mini trampoline (use after locking block)',
    requiresTarget: false,
  },
  PIECE_ON_HAND: {
    name: 'Piece on Hand',
    emoji: '🖐️',
    iconPath: './icons/piece_on_hand.png',
    description: 'Spawn an extra ready-to-place block in mid-air (use before pulling)',
    requiresTarget: false,
  },
  BABY_OIL: {
    name: 'Baby Oil',
    emoji: '🛢️',
    iconPath: './icons/baby_oil.png',
    description:
      "Coat the top layer of blocks in slippery Baby Oil for 2 rounds — newly placed top blocks inherit the oil! (opponent's turn only!)",
    requiresTarget: false,
  },
  THE_RAPTURE: {
    name: 'The Rapture',
    emoji: '✨',
    iconPath: './icons/the_rapture.png',
    description: 'Beam a random block straight up to place — becomes Heavenly & untouchable for 10 turns',
    requiresTarget: false,
  },
  DIVINE_INTERVENTION: {
    name: 'Divine Intervention',
    emoji: '😇',
    iconPath: './icons/divine_intervention.png',
    description: 'Ascend a falling block to heaven & spawn a replacement in a gap (own or opponent turn!)',
    requiresTarget: false,
  },
  SMITE: {
    name: 'Smite',
    emoji: '⚡',
    iconPath: './icons/smite.png',
    description: 'Strike any block with pinpoint lightning to vaporize it into ash (own or opponent turn!)',
    targetPrompt: 'Click any block on the tower to SMITE it with lightning!',
    requiresTarget: true,
  },
  THIS_AINT_MINE: {
    name: "This ain't mine",
    emoji: '🥔',
    iconPath: './icons/this_aint_mine.png',
    description: 'Toss your pulled-out floating block to a random opponent — they get 7s to place it!',
    requiresTarget: false,
  },
  LAW_AND_ORDER: {
    name: 'Law & Order',
    emoji: '⚖️',
    iconPath: './icons/law_and_order.png',
    description:
      'Holographically realigns every block in the tower cleanly into its layer so nothing sticks out (pre-pull only)',
    requiresTarget: false,
  },
  STANDOFF: {
    name: 'Standoff',
    emoji: '🔫',
    iconPath: './icons/standoff.png',
    description:
      'Challenge another player to a 1st-person 1v1 6-shot Revolver duel on the anchored tower! Turn skips straight to the loser, who loses their held ability and must spin the Punishment Wheel of bad abilities for their turn!',
    requiresTarget: false,
  },
  SUPER_SMITE: {
    name: 'Super-Smite',
    emoji: '⚡',
    iconPath: './icons/super_smite.png',
    description:
      'SUPER: Vaporizes your target block and visibly chains sequential lightning to 2 more random blocks — destroying all 3 with no replacements!',
    targetPrompt: 'SUPER-SMITE: Click any block to unleash triple chain lightning!',
    requiresTarget: true,
    isSuper: true,
    baseAbility: 'SMITE',
  },
  EAGLE_LANDING: {
    name: 'Eagle Landing',
    emoji: '🦅',
    iconPath: './icons/eagle_landing.png',
    description:
      'SUPER: A fierce eagle lands on top, poops twice, then snatches an unpooped top-row block and flies off with it!',
    requiresTarget: false,
    isSuper: true,
    baseAbility: 'PIGEON_LANDING',
  },
  MIRAGE_HELL: {
    name: 'Mirage Hell',
    emoji: '🔮',
    iconPath: './icons/mirage_hell.png',
    description:
      'SUPER: Shrouds the entire tower in opaque purple mist for 3s and spawns 3 Mirage Blocks into empty gaps!',
    requiresTarget: false,
    isSuper: true,
    baseAbility: 'MIRAGE_BLOCK',
  },
  TUNGSTEN_BLOCK: {
    name: 'Tungsten Block',
    emoji: '🪨',
    iconPath: './icons/tungsten_block.png',
    description:
      'SUPER: Next player’s pulled block becomes an ultra-dense 10× mass Tungsten Block with an anvil drop!',
    requiresTarget: false,
    isSuper: true,
    baseAbility: 'LEAD_BLOCK',
  },
  ROW_CALL: {
    name: 'Row Call',
    emoji: '🎯',
    iconPath: './icons/row_call.png',
    description:
      'SUPER: Click any inner row on the tower (except bottom & top) — the next player MUST pull from that row!',
    targetPrompt: 'Click any row on the tower (except bottom & top) to lock it for next turn!',
    requiresTarget: true,
    isSuper: true,
    baseAbility: 'ZONE_CALL',
  },
  DIVINE_PROTECTION: {
    name: 'Divine Protection',
    emoji: '🛡️',
    iconPath: './icons/divine_protection.png',
    description:
      'SUPER: Keeps Divine Intervention active for the ENTIRE rest of the current player’s turn — even after triggering!',
    requiresTarget: false,
    isSuper: true,
    baseAbility: 'DIVINE_INTERVENTION',
  },
  INFERNO: {
    name: 'Inferno',
    emoji: '🔥',
    iconPath: './icons/inferno.png',
    description:
      'SUPER: Ignites victim’s pull AND engulfs every block touching it in unpullable purple hellfire for 3 turns!',
    requiresTarget: false,
    isSuper: true,
    baseAbility: 'BURNING_HAND',
  },
  DIDDY_PARTY: {
    name: 'Diddy Party',
    emoji: '🪩',
    iconPath: './icons/diddy_party.png',
    description:
      "SUPER: Use on an opponent's turn — drenches the ENTIRE tower in slippery purple oil for 2 turns!",
    requiresTarget: false,
    isSuper: true,
    baseAbility: 'BABY_OIL',
  },
  PERFECT_ALIGNMENT: {
    name: 'Perfect Alignment',
    emoji: '✨',
    iconPath: './icons/perfect_alignment.png',
    description:
      'SUPER: Use before pulling — straightens the entire tower AND fills every empty gap across all layers with new blocks!',
    requiresTarget: false,
    isSuper: true,
    baseAbility: 'LAW_AND_ORDER',
  },
  RACEOFF: {
    name: 'Raceoff',
    emoji: '🏎️',
    iconPath: './icons/raceoff.png',
    description:
      'SUPER: Saves the tower, rips open a giant cosmic rift, and transforms the blocks into a 3-lap random biome Grand Prix! First to finish 3 laps wins — losers spin the Punishment Wheel!',
    requiresTarget: false,
    isSuper: true,
    baseAbility: 'STANDOFF',
  },
};

export interface MirageBlockState {
  id: number;
  layer: number;
  slot: number;
  position: Vec3;
  quaternion: Quat;
  ownerId: string;
}

export interface BurningBlockState {
  blockId: number;
  playerId: string;
  startedAt: number;
  durationMs: number;
}

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];

export type CompactBlockTuple = [
  id: number,
  x: number,
  y: number,
  z: number,
  qx: number,
  qy: number,
  qz: number,
  qw: number
];

export interface Player {
  id: string;
  name: string;
  score: number;
  isHost: boolean;
  connected: boolean;
  eliminated?: boolean;
  powerUp?: PowerUpType | null;
  standoffPenaltyPulls?: number;
  pendingGunJengaPunishment?: GunJengaPunishment | null;
  clientVersion?: string;
  /** Local Bot Match: this player is controlled by the AI bot. */
  isBot?: boolean;
  botDifficulty?: BotDifficulty;
}

export type BotDifficulty = 'EASY' | 'NORMAL' | 'HARD' | 'ADAPTIVE';

export interface SelfPlayTrainingConfig {
  botCount: 2 | 3 | 4 | 6;
  difficultyMode: 'HARD_VS_HARD' | 'NORMAL_VS_HARD' | 'MIXED' | 'ADAPTIVE_EVOLUTION';
  presetMode: GamePresetMode;
  rulesMode: GameRulesMode;
  superPowerUpsEnabled: boolean;
  speedMultiplier: 1 | 2 | 3 | 5;
  /** 0 = Continuous infinite loop until stopped; >0 = stop auto-rematch after N matches */
  targetMatches: number;
  /** When true, automatically cycles through Standard, Super Stack, GunJenga, Hot Tower & Bounce House on rematch. */
  rotateModes?: boolean;
  /** When true and targetMatches > 0, automatically runs Evaluate & Patch AI when the batch finishes. */
  autoPatchOnFinish?: boolean;
  /** When true, runs 6 Adaptive AIs with distinct mutated weights; each match winner breeds the next generation! */
  evolutionMode?: boolean;
}

export interface BlockState {
  id: number;
  layer: number;
  slot: number;
  position: Vec3;
  quaternion: Quat;
  isRemoved: boolean;
  hasMysteryPowerUp?: boolean;
  effect?: BlockEffectType | null;
  burnTurnsRemaining?: number | null;
  isHeavy?: boolean;
  isTungsten?: boolean;
  isGlued?: boolean;
  gluedToBlockIds?: number[];
  isBouncy?: boolean;
  isPooped?: boolean;
  babyOilTurnsRemaining?: number | null;
  /** Local [minX, maxX, minZ, maxZ] oiled patches for underlayer blocks exposed beneath an incomplete top layer. */
  babyOilZones?: Array<[number, number, number, number]> | null;
  heavenlyTurnsRemaining?: number | null;
  infernoTurnsRemaining?: number | null;
}

export interface RoomState {
  roomId: string;
  status: RoomStatus;
  rulesMode: GameRulesMode;
  presetMode?: GamePresetMode;
  customConfig?: CustomGameConfig;
  powerUpsEnabled?: boolean;
  superPowerUpsEnabled?: boolean;
  players: Player[];
  currentTurnIndex: number;
  startingPlayerIndex: number;
  turnStartedAt: number;
  turnDurationMs: number;
  settlingStartedAt: number | null;
  settlingDurationMs: number;
  activeBlockId: number | null;
  blocksMovedCount: number;
  blocks: BlockState[];
  lastStableBlocks: BlockState[];
  towerRestoreVersion: number;
  lastEliminatedPlayerId: string | null;
  lastEliminatedAt: number | null;
  burningBlock?: BurningBlockState | null;
  pullsRemainingThisTurn?: number;
  activeTurnLeadBlock?: boolean;
  activeTurnTungstenBlock?: boolean;
  activeTurnBurningHand?: boolean;
  activeTurnInferno?: boolean;
  activeTurnShotClock?: boolean;
  activeTurnSpeedrunWager?: boolean;
  activeTurnSmokeScreen?: boolean;
  activeTurnZoneCall?: ZoneCallTarget | null;
  activeTurnRowCall?: number | null;
  /** Raceoff winner's 2-row lock: losing player may only pull from these row indices. */
  activeTurnRowCalls?: number[] | null;
  activeTurnNoPowerUpPickup?: boolean;
  pieceOnHandBlockId?: number | null;
  superglueArmed?: boolean;
  bouncyCastleArmed?: boolean;
  easyExtractActive?: boolean;
  blinkPlaceArmed?: boolean;
  mirageBlock?: MirageBlockState | null;
  mirageBlocks?: readonly MirageBlockState[];
  mirageHellMist?: MirageHellMistState | null;
  shimWedges?: readonly ShimWedgeState[];
  pigeonLanding?: PigeonLandingState | null;
  discoFever?: DiscoFeverState | null;
  babyOilPuddle?: BabyOilPuddleState | null;
  loosestPing?: LoosestPingState | null;
  raptureState?: RaptureState | null;
  divineIntervention?: DivineInterventionState | null;
  divineAscension?: DivineAscensionEffect | null;
  smiteEffect?: SmiteEffectState | null;
  karateSmash?: KarateSmashState | null;
  lawAndOrder?: LawAndOrderState | null;
  thisAintMine?: ThisAintMineState | null;
  standoff?: StandoffState | null;
  /** Super Standoff: all-player 3-lap 3D Grand Prix race with saved tower restoration. */
  raceoff?: RaceoffState | null;
  /** Timestamp when the most recent Standoff finished on this turn (guarantees a fresh full turn timer). */
  standoffEndedAt?: number | null;
  /** GunJenga mode: completed turns since last all-player FFA Standoff (triggers every 5 turns). */
  gunJengaTurnsSinceStandoff?: number;
  /** GunJenga mode: post-Standoff reward picker (winner) + punishment wheel spin (losers). */
  gunJengaReward?: GunJengaRewardState | null;
  dramaticBanner?: DramaticBannerState | null;
  abilityNotice?: AbilityNoticeState | null;
  superPullNotice?: SuperPullNoticeState | null;
  nextTurnLeadBlock?: boolean;
  nextTurnTungstenBlock?: boolean;
  nextTurnBurningHand?: boolean;
  nextTurnInferno?: boolean;
  nextTurnDoublePull?: boolean;
  nextTurnShotClock?: boolean;
  nextTurnSpeedrunWager?: boolean;
  nextTurnSmokeScreen?: boolean;
  nextTurnZoneCall?: ZoneCallTarget | null;
  nextTurnRowCall?: number | null;
  groupEffort?: GroupEffortState | null;
  winnerId: string | null;
  loserId: string | null;
  gameOverReason: GameOverReason;
  serverTimestampMs?: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  message: string;
  emoji?: string;
  system: boolean;
  timestamp: number;
}

export interface PlacementSlot {
  layer: number;
  slot: number;
  position: Vec3;
  quaternion: Quat;
}

export const BLOCK_WIDTH = 1.5;
export const BLOCK_HEIGHT = 0.5;
export const BLOCK_LENGTH = 4.5;
export const BLOCK_LATERAL_GAP = 0.015;
export const INITIAL_LAYERS = 18;
export const BLOCKS_PER_LAYER = 3;
export const TOTAL_BLOCKS = INITIAL_LAYERS * BLOCKS_PER_LAYER;

export const TURN_DURATION_MS = 45_000;
export const GROUP_EFFORT_ROUND_DURATION_MS = 60_000;
export const GROUP_EFFORT_WHEEL_DURATION_MS = 3_800;
export const SHOT_CLOCK_TURN_DURATION_MS = 22_500;
export const SPEEDRUN_WAGER_DURATION_MS = 6_000;
export const SETTLING_DURATION_MS = 3_000;
export const BURN_DURATION_MS = 10_000;
export const BURN_MAX_TURNS = 3;
export const INFERNO_BLOCK_TURNS = 3;
export const DISCO_FEVER_DURATION_MS = 10_000;
export const LOOSEST_PING_DURATION_MS = 4_800;
export const ICE_BLOCK_MAX_TARGETS = 3;
export const BABY_OIL_ROUNDS = 2;
export const DIDDY_PARTY_TURNS = 2;
export const BABY_OIL_TOWER_INNER_HALF = 1.8;
export const HEAVENLY_BLOCK_TURNS = 10;
export const RAPTURE_RISE_DURATION_MS = 2_200;
export const SMITE_PROTECTION_DURATION_MS = 5_000;
export const THIS_AINT_MINE_DURATION_MS = 7_000;
export const KARATE_SMASH_IMPACT_MS = 1_500;
export const KARATE_SMASH_FLIGHT_MS = 650;
export const KARATE_SMASH_KO_MS = 1_550;
export const LAW_AND_ORDER_DURATION_MS = 2_200;
export const PERFECT_ALIGNMENT_DURATION_MS = 2_600;
export const MIRAGE_HELL_MIST_DURATION_MS = 3_000;
export const STANDOFF_MAX_HP = 150;
export const STANDOFF_MAG_SIZE = 6;
export const STANDOFF_BODY_DAMAGE = 25;
export const STANDOFF_HEADSHOT_DAMAGE = 42;
export const STANDOFF_RELOAD_MS = 3_000;
export const STANDOFF_INTRO_MS = 4_400;
export const STANDOFF_COUNTDOWN_MS = 3_000;
export const STANDOFF_MAX_DURATION_MS = 60_000;
export const STANDOFF_OUTRO_MS = 3_600;
export const STANDOFF_PENALTY_PULLS = 2;
export const GUN_JENGA_STANDOFF_INTERVAL = 5;
export const GUN_JENGA_WHEEL_DURATION_MS = 3_800;
export const RACEOFF_TOTAL_LAPS = 3;
export const RACEOFF_MAX_DURATION_MS = 240_000; // 4 minutes max
export const RACEOFF_INTRO_MS = 5_400;
export const RACEOFF_COUNTDOWN_MS = 3_400;
export const RACEOFF_OUTRO_MS = 4_200;
export const RACEOFF_LOAD_TIMEOUT_MS = 7_500;

/** Returns the display name of an active/armed ability if one is currently in effect (blocks activating another ability). */
export function getActiveBlockingAbilityLabel(
  state: RoomState,
  nowMs: number
): string | null {
  if (state.presetMode === 'GROUP_EFFORT') return null;

  if (
    state.discoFever &&
    nowMs < state.discoFever.startedAt + state.discoFever.durationMs
  ) {
    return POWER_UP_META.DISCO_FEVER.name;
  }
  if (state.standoff) return POWER_UP_META.STANDOFF.name;
  if (state.raceoff) return POWER_UP_META.RACEOFF.name;
  if (state.gunJengaReward) return 'GunJenga Rewards';
  if (state.thisAintMine) return POWER_UP_META.THIS_AINT_MINE.name;
  if (state.raptureState) return POWER_UP_META.THE_RAPTURE.name;
  if (state.karateSmash && state.status === 'PLAYING') return POWER_UP_META.KARATE_FLICK.name;
  if (state.lawAndOrder) {
    return state.lawAndOrder.isPerfectAlignment
      ? POWER_UP_META.PERFECT_ALIGNMENT.name
      : POWER_UP_META.LAW_AND_ORDER.name;
  }
  if (state.pigeonLanding) return POWER_UP_META.PIGEON_LANDING.name;
  if (state.burningBlock || state.activeTurnBurningHand) {
    return POWER_UP_META.BURNING_HAND.name;
  }
  if (state.activeTurnSpeedrunWager) return POWER_UP_META.SPEEDRUN_WAGER.name;
  if (state.activeTurnShotClock) return POWER_UP_META.SHOT_CLOCK.name;
  if (state.activeTurnLeadBlock) return POWER_UP_META.LEAD_BLOCK.name;
  if (state.activeTurnTungstenBlock) return POWER_UP_META.TUNGSTEN_BLOCK.name;
  if (state.activeTurnSmokeScreen) return POWER_UP_META.SMOKE_SCREEN.name;
  if (state.activeTurnZoneCall) return POWER_UP_META.ZONE_CALL.name;
  if (typeof state.activeTurnRowCall === 'number') return POWER_UP_META.ROW_CALL.name;
  if (
    state.mirageHellMist &&
    nowMs < state.mirageHellMist.startedAt + state.mirageHellMist.durationMs
  ) {
    return POWER_UP_META.MIRAGE_HELL.name;
  }
  if ((state.pullsRemainingThisTurn ?? 1) > 1) return POWER_UP_META.DOUBLE_PULL.name;
  if (state.pieceOnHandBlockId !== null && state.pieceOnHandBlockId !== undefined) {
    return POWER_UP_META.PIECE_ON_HAND.name;
  }
  if (state.easyExtractActive) return POWER_UP_META.EASY_EXTRACT.name;
  if (state.superglueArmed) return POWER_UP_META.SUPERGLUE.name;
  if (state.bouncyCastleArmed) return POWER_UP_META.BOUNCY_CASTLE.name;
  if (state.blinkPlaceArmed) return POWER_UP_META.BLINK_PLACE.name;
  if (state.nextTurnBurningHand) return POWER_UP_META.BURNING_HAND.name;
  if (state.nextTurnLeadBlock) return POWER_UP_META.LEAD_BLOCK.name;
  if (state.nextTurnTungstenBlock) return POWER_UP_META.TUNGSTEN_BLOCK.name;
  if (state.nextTurnDoublePull) return POWER_UP_META.DOUBLE_PULL.name;
  if (state.nextTurnShotClock) return POWER_UP_META.SHOT_CLOCK.name;
  if (state.nextTurnSpeedrunWager) return POWER_UP_META.SPEEDRUN_WAGER.name;
  if (state.nextTurnSmokeScreen) return POWER_UP_META.SMOKE_SCREEN.name;
  if (state.nextTurnZoneCall) return POWER_UP_META.ZONE_CALL.name;
  if (typeof state.nextTurnRowCall === 'number') return POWER_UP_META.ROW_CALL.name;
  return null;
}

const EVEN_QUAT: Quat = [0, 0, 0, 1];
const ODD_QUAT: Quat = [0, Math.SQRT1_2, 0, Math.SQRT1_2];

export function getSlotPosition(layer: number, slot: number): Vec3 {
  const step = BLOCK_WIDTH + BLOCK_LATERAL_GAP;
  const offset = (slot - 1) * step;
  const y = BLOCK_HEIGHT / 2 + layer * BLOCK_HEIGHT;
  const isOddLayer = layer % 2 === 1;
  return isOddLayer ? [0, y, offset] : [offset, y, 0];
}

export function getLayerQuaternion(layer: number): Quat {
  return layer % 2 === 1 ? [...ODD_QUAT] : [...EVEN_QUAT];
}

/**
 * Computes clean aligned layer-grid moves for Law & Order:
 * Every non-removed block in each layer is assigned to the closest non-overlapping slot (0, 1, or 2)
 * in its current layer with flush orientation so no blocks stick out or overlap.
 */
export function computeLawAndOrderAlignment(
  blocks: readonly BlockState[],
  liveTransforms?: ReadonlyMap<number, { position: Vec3; quaternion: Quat }>
): LawAndOrderMove[] {
  const byLayer = new Map<number, BlockState[]>();
  for (const b of blocks) {
    if (b.isRemoved) continue;
    const arr = byLayer.get(b.layer) ?? [];
    arr.push(b);
    byLayer.set(b.layer, arr);
  }

  const slotStep = BLOCK_WIDTH + BLOCK_LATERAL_GAP;
  const slotCoord = (s: number) => (s - 1) * slotStep;
  const moves: LawAndOrderMove[] = [];
  const sortedLayers = Array.from(byLayer.keys()).sort((a, b) => a - b);

  for (const layer of sortedLayers) {
    const layerBlocks = byLayer.get(layer) ?? [];
    const isOdd = layer % 2 === 1;

    const entries = layerBlocks
      .map((b) => {
        const live = liveTransforms?.get(b.id);
        const fromPos: Vec3 = live ? [...live.position] : [...b.position];
        const fromQuat: Quat = live ? [...live.quaternion] : [...b.quaternion];
        const lateral = isOdd ? fromPos[2] : fromPos[0];
        return { block: b, fromPos, fromQuat, lateral };
      })
      .sort((a, b) => a.lateral - b.lateral);

    let assignedSlots: number[];
    if (entries.length === 1) {
      const lat = entries[0].lateral;
      let bestSlot = 1;
      let bestDist = Infinity;
      for (const s of [0, 1, 2]) {
        const d = Math.abs(lat - slotCoord(s));
        if (d < bestDist) {
          bestDist = d;
          bestSlot = s;
        }
      }
      assignedSlots = [bestSlot];
    } else if (entries.length === 2) {
      const pairs: Array<[number, number]> = [
        [0, 1],
        [0, 2],
        [1, 2],
      ];
      let bestPair: [number, number] = [0, 2];
      let bestCost = Infinity;
      for (const [s0, s1] of pairs) {
        const cost =
          Math.abs(entries[0].lateral - slotCoord(s0)) +
          Math.abs(entries[1].lateral - slotCoord(s1));
        if (cost < bestCost) {
          bestCost = cost;
          bestPair = [s0, s1];
        }
      }
      assignedSlots = [bestPair[0], bestPair[1]];
    } else {
      assignedSlots = entries.map((_, idx) => Math.min(2, idx));
    }

    const toQuat = getLayerQuaternion(layer);
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const toSlot = assignedSlots[i];
      const toPos = getSlotPosition(layer, toSlot);
      moves.push({
        blockId: e.block.id,
        fromPos: e.fromPos,
        fromQuat: e.fromQuat,
        toPos,
        toQuat: [...toQuat],
        toLayer: layer,
        toSlot,
      });
    }
  }

  return moves;
}

/**
 * Computes Perfect Alignment (SUPER Law & Order):
 * Aligns every existing non-removed block cleanly into its layer grid AND generates brand-new
 * solid blocks for every empty (layer, slot) gap from layer 0 up through the current highestLayer,
 * producing a complete, perfectly straight tower at the exact same layer height.
 */
export function computePerfectAlignment(
  blocks: readonly BlockState[],
  liveTransforms?: ReadonlyMap<number, { position: Vec3; quaternion: Quat }>
): { moves: LawAndOrderMove[]; spawnBlocks: BlockState[]; layerCount: number } {
  const moves = computeLawAndOrderAlignment(blocks, liveTransforms);
  const occupiedSlots = new Set<string>();
  let highestLayer = 0;
  for (const m of moves) {
    occupiedSlots.add(`${m.toLayer}:${m.toSlot}`);
    if (m.toLayer > highestLayer) highestLayer = m.toLayer;
  }
  let maxId = -1;
  for (const b of blocks) {
    if (b.id > maxId) maxId = b.id;
  }
  let nextId = maxId + 1;
  const spawnBlocks: BlockState[] = [];
  for (let layer = 0; layer <= highestLayer; layer++) {
    const quat = getLayerQuaternion(layer);
    for (let slot = 0; slot < 3; slot++) {
      if (occupiedSlots.has(`${layer}:${slot}`)) continue;
      spawnBlocks.push({
        id: nextId++,
        layer,
        slot,
        position: getSlotPosition(layer, slot),
        quaternion: [...quat],
        isRemoved: false,
        hasMysteryPowerUp: false,
        effect: null,
        burnTurnsRemaining: null,
        heavenlyTurnsRemaining: null,
        babyOilTurnsRemaining: null,
        babyOilZones: null,
        infernoTurnsRemaining: null,
        isHeavy: false,
        isTungsten: false,
        isGlued: false,
        gluedToBlockIds: [],
        isBouncy: false,
        isPooped: false,
      });
    }
  }
  return { moves, spawnBlocks, layerCount: highestLayer + 1 };
}

/** Applies completed Law & Order / Perfect Alignment moves (and optional gap-fill spawnBlocks) onto a BlockState array. */
export function applyLawAndOrderMovesToBlocks(
  blocks: readonly BlockState[],
  moves: readonly LawAndOrderMove[],
  spawnBlocks?: readonly BlockState[]
): BlockState[] {
  const moveMap = new Map<number, LawAndOrderMove>();
  for (const m of moves) {
    moveMap.set(m.blockId, m);
  }
  const existingIds = new Set<number>();
  const aligned: BlockState[] = blocks.map((b) => {
    existingIds.add(b.id);
    const m = moveMap.get(b.id);
    if (!m || b.isRemoved) return b;
    return {
      ...b,
      layer: m.toLayer,
      slot: m.toSlot,
      position: [...m.toPos] as Vec3,
      quaternion: [...m.toQuat] as Quat,
    };
  });
  if (spawnBlocks && spawnBlocks.length > 0) {
    for (const sb of spawnBlocks) {
      if (!existingIds.has(sb.id)) {
        aligned.push({
          ...sb,
          position: [...sb.position] as Vec3,
          quaternion: [...sb.quaternion] as Quat,
        });
        existingIds.add(sb.id);
      }
    }
  }
  return aligned;
}

export function seedMysteryPowerUpBlocks(
  blocks: BlockState[],
  count = 7
): BlockState[] {
  const candidates = blocks.filter(
    (b) =>
      !b.isRemoved &&
      !b.hasMysteryPowerUp &&
      !b.effect &&
      b.layer >= 1 &&
      b.layer <= 14 &&
      isBlockSelectable(blocks, b.id)
  );
  const chosenIds = new Set<number>();
  const pool = [...candidates];
  while (chosenIds.size < count && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    const [picked] = pool.splice(idx, 1);
    if (picked) chosenIds.add(picked.id);
  }
  return blocks.map((b) =>
    chosenIds.has(b.id) ? { ...b, hasMysteryPowerUp: true } : b
  );
}

export function maybeSpawnMysteryBlock(
  blocks: BlockState[],
  spawnRate = DEFAULT_POWER_UP_SPAWN_RATE
): BlockState[] {
  const clampedRate = Math.max(0, Math.min(1, spawnRate));
  if (clampedRate <= 0) return blocks;
  const maxActive = clampedRate >= 0.8 ? 8 : clampedRate >= 0.6 ? 6 : 4;
  const activeMysteryCount = blocks.filter(
    (b) => !b.isRemoved && b.hasMysteryPowerUp && isBlockSelectable(blocks, b.id)
  ).length;
  if (activeMysteryCount >= maxActive || Math.random() >= clampedRate) {
    return blocks;
  }
  const candidates = blocks.filter(
    (b) =>
      !b.isRemoved &&
      !b.hasMysteryPowerUp &&
      !b.effect &&
      isBlockSelectable(blocks, b.id)
  );
  if (candidates.length === 0) return blocks;
  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  return blocks.map((b) =>
    b.id === picked.id ? { ...b, hasMysteryPowerUp: true } : b
  );
}

/** Decrements turn timers on active burning, inferno, heavenly, and baby-oiled blocks each turn. */
export function advanceBurningBlocksOnTurn(blocks: BlockState[]): {
  blocks: BlockState[];
  extinguishedCount: number;
} {
  const hasTimedEffect = blocks.some(
    (b) =>
      !b.isRemoved &&
      (b.effect === 'BURN' ||
        (b.infernoTurnsRemaining ?? 0) > 0 ||
        (b.heavenlyTurnsRemaining ?? 0) > 0 ||
        (b.babyOilTurnsRemaining ?? 0) > 0)
  );
  if (!hasTimedEffect) {
    return { blocks, extinguishedCount: 0 };
  }

  let extinguishedCount = 0;
  const nextBlocks = blocks.map((b) => {
    if (b.isRemoved) {
      return {
        ...b,
        effect: null,
        burnTurnsRemaining: null,
        infernoTurnsRemaining: null,
        heavenlyTurnsRemaining: null,
        babyOilTurnsRemaining: null,
        babyOilZones: null,
        hasMysteryPowerUp: false,
      };
    }
    let updated = b;
    if (updated.effect === 'BURN') {
      const nextRemaining = (updated.burnTurnsRemaining ?? BURN_MAX_TURNS) - 1;
      if (nextRemaining <= 0) {
        extinguishedCount++;
        updated = { ...updated, effect: null, burnTurnsRemaining: null };
      } else {
        updated = { ...updated, effect: 'BURN' as const, burnTurnsRemaining: nextRemaining };
      }
    }
    if ((updated.infernoTurnsRemaining ?? 0) > 0) {
      const nextInferno = (updated.infernoTurnsRemaining ?? 1) - 1;
      updated = {
        ...updated,
        infernoTurnsRemaining: nextInferno > 0 ? nextInferno : null,
      };
    }
    if ((updated.heavenlyTurnsRemaining ?? 0) > 0) {
      const nextHeaven = (updated.heavenlyTurnsRemaining ?? 1) - 1;
      updated = {
        ...updated,
        heavenlyTurnsRemaining: nextHeaven > 0 ? nextHeaven : null,
      };
    }
    if ((updated.babyOilTurnsRemaining ?? 0) > 0) {
      const nextOil = (updated.babyOilTurnsRemaining ?? 1) - 1;
      updated = {
        ...updated,
        babyOilTurnsRemaining: nextOil > 0 ? nextOil : null,
        ...(nextOil > 0 ? {} : { babyOilZones: null }),
      };
    }
    return updated;
  });

  return {
    blocks: nextBlocks,
    extinguishedCount,
  };
}

function rotateVecByQuat(v: Vec3, q: Quat): Vec3 {
  const [vx, vy, vz] = v;
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  const qx = q[0] / len;
  const qy = q[1] / len;
  const qz = q[2] / len;
  const qw = q[3] / len;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

function invertQuat(q: Quat): Quat {
  const len = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [-q[0] / len, -q[1] / len, -q[2] / len, q[3] / len];
}

export type BabyOilLocalRect = [number, number, number, number];

/** Computes a block's base local [minX, maxX, minZ, maxZ] Baby Oil patch inside the tower's 3.6x3.6 top zone. */
export function getBaseBabyOilLocalRect(block: BlockState): BabyOilLocalRect | null {
  const invQ = invertQuat(block.quaternion);
  const toCenterLocal = rotateVecByQuat([-block.position[0], 0, -block.position[2]], invQ);
  const halfW = BLOCK_WIDTH / 2;
  const halfL = BLOCK_LENGTH / 2;
  const minX = Math.max(-halfW + 0.05, toCenterLocal[0] - BABY_OIL_TOWER_INNER_HALF);
  const maxX = Math.min(halfW - 0.05, toCenterLocal[0] + BABY_OIL_TOWER_INNER_HALF);
  const minZ = Math.max(-halfL + 0.05, toCenterLocal[2] - BABY_OIL_TOWER_INNER_HALF);
  const maxZ = Math.min(halfL - 0.05, toCenterLocal[2] + BABY_OIL_TOWER_INNER_HALF);
  if (maxX - minX <= 0.14 || maxZ - minZ <= 0.18) return null;
  return [minX, maxX, minZ, maxZ];
}

/**
 * Clips local Baby Oil rectangles on `block` by subtracting the horizontal footprints of any
 * `coveringBlocks` resting above it so only exposed top-facing wood is coated/rendered.
 */
export function clipBabyOilZonesByCoveringBlocks(
  block: BlockState,
  initialRects: readonly BabyOilLocalRect[],
  coveringBlocks: readonly BlockState[]
): BabyOilLocalRect[] {
  if (initialRects.length === 0) return [];
  if (coveringBlocks.length === 0) return initialRects.map((r) => [...r] as BabyOilLocalRect);

  const invQ = invertQuat(block.quaternion);
  const halfW = BLOCK_WIDTH / 2;
  const halfL = BLOCK_LENGTH / 2;
  const pad = 0.03;
  const minDim = 0.18;

  let rects: BabyOilLocalRect[] = initialRects.map((r) => [...r] as BabyOilLocalRect);

  for (const cover of coveringBlocks) {
    if (cover.id === block.id || cover.isRemoved) continue;
    let cMinX = Infinity;
    let cMaxX = -Infinity;
    let cMinZ = Infinity;
    let cMaxZ = -Infinity;

    for (const sx of [-halfW, halfW]) {
      for (const sz of [-halfL, halfL]) {
        const wOff = rotateVecByQuat([sx, 0, sz], cover.quaternion);
        const relWorld: Vec3 = [
          cover.position[0] + wOff[0] - block.position[0],
          0,
          cover.position[2] + wOff[2] - block.position[2],
        ];
        const local = rotateVecByQuat(relWorld, invQ);
        if (local[0] < cMinX) cMinX = local[0];
        if (local[0] > cMaxX) cMaxX = local[0];
        if (local[2] < cMinZ) cMinZ = local[2];
        if (local[2] > cMaxZ) cMaxZ = local[2];
      }
    }

    cMinX -= pad;
    cMaxX += pad;
    cMinZ -= pad;
    cMaxZ += pad;

    const nextRects: BabyOilLocalRect[] = [];
    for (const [rMinX, rMaxX, rMinZ, rMaxZ] of rects) {
      const ix0 = Math.max(rMinX, cMinX);
      const ix1 = Math.min(rMaxX, cMaxX);
      const iz0 = Math.max(rMinZ, cMinZ);
      const iz1 = Math.min(rMaxZ, cMaxZ);
      if (ix0 >= ix1 || iz0 >= iz1) {
        nextRects.push([rMinX, rMaxX, rMinZ, rMaxZ]);
        continue;
      }
      // Left strip
      if (ix0 - rMinX >= minDim && rMaxZ - rMinZ >= minDim) {
        nextRects.push([rMinX, ix0, rMinZ, rMaxZ]);
      }
      // Right strip
      if (rMaxX - ix1 >= minDim && rMaxZ - rMinZ >= minDim) {
        nextRects.push([ix1, rMaxX, rMinZ, rMaxZ]);
      }
      // Bottom strip (between ix0 and ix1)
      if (ix1 - ix0 >= minDim && iz0 - rMinZ >= minDim) {
        nextRects.push([ix0, ix1, rMinZ, iz0]);
      }
      // Top strip (between ix0 and ix1)
      if (ix1 - ix0 >= minDim && rMaxZ - iz1 >= minDim) {
        nextRects.push([ix0, ix1, iz1, rMaxZ]);
      }
    }
    rects = nextRects;
    if (rects.length === 0) break;
  }

  return rects;
}

/**
 * Coats all non-removed, non-heavenly blocks on the current top layer with Baby Oil for `durationTurns`.
 * If the top layer is incomplete, also coats the exposed sticking-out sections of the layer immediately
 * below so the entire 3.6x3.6 top of the tower is covered without greasing underneath existing top blocks.
 */
export function coatTopLayerWithBabyOil(
  blocks: BlockState[],
  durationTurns: number,
  excludeBlockId?: number | null
): BlockState[] {
  if (durationTurns <= 0) return blocks;
  const { highestLayer } = getHighestOccupiedLayer(blocks, excludeBlockId);
  const topLayerBlocks = blocks.filter(
    (b) => !b.isRemoved && b.id !== excludeBlockId && b.layer >= highestLayer
  );

  return blocks.map((b) => {
    if (b.isRemoved || b.id === excludeBlockId) return b;
    if ((b.heavenlyTurnsRemaining ?? 0) > 0) return b;
    if (b.layer >= highestLayer) {
      return {
        ...b,
        babyOilTurnsRemaining: Math.max(b.babyOilTurnsRemaining ?? 0, durationTurns),
        babyOilZones: null,
      };
    }
    if (highestLayer > 0 && b.layer === highestLayer - 1) {
      const baseRect = getBaseBabyOilLocalRect(b);
      if (!baseRect) return b;
      const exposedZones = clipBabyOilZonesByCoveringBlocks(b, [baseRect], topLayerBlocks);
      if (exposedZones.length > 0) {
        const hadFullCoating = (b.babyOilTurnsRemaining ?? 0) > 0 && !b.babyOilZones;
        return {
          ...b,
          babyOilTurnsRemaining: Math.max(b.babyOilTurnsRemaining ?? 0, durationTurns),
          babyOilZones: hadFullCoating ? null : exposedZones,
        };
      }
    }
    return b;
  });
}

/**
 * Coats the ENTIRE tower (every non-removed, non-heavenly block) in Baby Oil for `durationTurns`
 * (used by Diddy Party, the Super version of Baby Oil).
 */
export function coatWholeTowerWithBabyOil(
  blocks: BlockState[],
  durationTurns: number,
  excludeBlockId?: number | null
): BlockState[] {
  if (durationTurns <= 0) return blocks;
  return blocks.map((b) => {
    if (b.isRemoved || b.id === excludeBlockId) return b;
    if ((b.heavenlyTurnsRemaining ?? 0) > 0) return b;
    return {
      ...b,
      babyOilTurnsRemaining: Math.max(b.babyOilTurnsRemaining ?? 0, durationTurns),
      babyOilZones: null,
    };
  });
}

/**
 * Computes the Baby Oil duration a newly placed block inherits from oiled blocks it lands on
 * (or shares the top layer with) so newly stacked top blocks inherit the remaining oil duration.
 */
export function getInheritedBabyOilTurns(
  blocks: BlockState[],
  placedBlockId: number,
  resolvedLayer: number,
  supportBlockIds: readonly number[] = []
): number | null {
  const placedBlock = blocks.find((b) => b.id === placedBlockId);
  if ((placedBlock?.heavenlyTurnsRemaining ?? 0) > 0) return null;

  let maxTurns = 0;
  const supportSet = new Set(supportBlockIds);

  for (const b of blocks) {
    if (b.id === placedBlockId || b.isRemoved) continue;
    const oil = b.babyOilTurnsRemaining ?? 0;
    if (oil <= 0) continue;
    const isDirectSupport = supportSet.has(b.id);
    const isSameTopLayer = b.layer === resolvedLayer;
    const isLayerBelow = supportSet.size === 0 && b.layer === Math.max(0, resolvedLayer - 1);
    if (isDirectSupport || isSameTopLayer || isLayerBelow) {
      if (oil > maxTurns) maxTurns = oil;
    }
  }

  return maxTurns > 0 ? maxTurns : null;
}

export function clearAllPowerUpsOnBlocks(blocks: BlockState[]): BlockState[] {
  return blocks.map((b) => ({
    ...b,
    hasMysteryPowerUp: false,
    effect: null,
    burnTurnsRemaining: null,
    heavenlyTurnsRemaining: null,
    babyOilTurnsRemaining: null,
    babyOilZones: null,
    isHeavy: false,
    isTungsten: false,
    isGlued: false,
    gluedToBlockIds: [],
    isBouncy: false,
    isPooped: false,
  }));
}

export function createInitialBlocks(_spawnPowerUps = true): BlockState[] {
  const blocks: BlockState[] = [];
  for (let layer = 0; layer < INITIAL_LAYERS; layer++) {
    for (let slot = 0; slot < BLOCKS_PER_LAYER; slot++) {
      const id = layer * BLOCKS_PER_LAYER + slot;
      blocks.push({
        id,
        layer,
        slot,
        position: getSlotPosition(layer, slot),
        quaternion: getLayerQuaternion(layer),
        isRemoved: false,
        hasMysteryPowerUp: false,
        effect: null,
        burnTurnsRemaining: null,
        isHeavy: false,
        isTungsten: false,
        isGlued: false,
        gluedToBlockIds: [],
      });
    }
  }
  return blocks;
}

export function cloneBlocks(blocks: BlockState[]): BlockState[] {
  return blocks.map((b) => ({
    ...b,
    position: [b.position[0], b.position[1], b.position[2]],
    quaternion: [b.quaternion[0], b.quaternion[1], b.quaternion[2], b.quaternion[3]],
    hasMysteryPowerUp: Boolean(b.hasMysteryPowerUp),
    effect: b.effect ?? null,
    burnTurnsRemaining:
      typeof b.burnTurnsRemaining === 'number' ? b.burnTurnsRemaining : null,
    isHeavy: Boolean(b.isHeavy),
    isTungsten: Boolean(b.isTungsten),
    isGlued: Boolean(b.isGlued),
    gluedToBlockIds: Array.isArray(b.gluedToBlockIds) ? [...b.gluedToBlockIds] : [],
  }));
}

export function sanitizeStableBlocks(
  candidateBlocks: BlockState[],
  fallbackSafeBlocks: BlockState[]
): BlockState[] {
  const fallbackMap = new Map<number, BlockState>();
  for (const fb of fallbackSafeBlocks) {
    fallbackMap.set(fb.id, fb);
  }

  const getFallbackFor = (block: BlockState): BlockState => {
    const fb = fallbackMap.get(block.id);
    if (fb) {
      return {
        ...fb,
        position: [fb.position[0], fb.position[1], fb.position[2]],
        quaternion: [
          fb.quaternion[0],
          fb.quaternion[1],
          fb.quaternion[2],
          fb.quaternion[3],
        ],
      };
    }
    return {
      ...block,
      position: getSlotPosition(block.layer, block.slot),
      quaternion: getLayerQuaternion(block.layer),
    };
  };

  let unsafeCount = 0;
  const unsafeFlags = candidateBlocks.map((b) => {
    if (b.isRemoved) return false;
    const [x, y, z] = b.position;
    const [qx, qy, qz, qw] = b.quaternion;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      !Number.isFinite(qx) ||
      !Number.isFinite(qy) ||
      !Number.isFinite(qz) ||
      !Number.isFinite(qw)
    ) {
      unsafeCount++;
      return true;
    }

    const expectedFlatY = BLOCK_HEIGHT / 2 + b.layer * BLOCK_HEIGHT;
    const isUnsafe =
      Math.abs(x) > 5.5 ||
      Math.abs(z) > 5.5 ||
      y < -0.25 ||
      (b.layer > 0 && expectedFlatY > 0.7 && y < BLOCK_HEIGHT * 0.45) ||
      y > expectedFlatY + 4.0;

    if (isUnsafe) {
      unsafeCount++;
    }
    return isUnsafe;
  });

  if (unsafeCount >= 4 && fallbackSafeBlocks.length > 0) {
    return cloneBlocks(fallbackSafeBlocks);
  }

  return candidateBlocks.map((b, idx) => {
    if (unsafeFlags[idx] && !b.isRemoved) {
      return getFallbackFor(b);
    }
    return {
      ...b,
      position: [b.position[0], b.position[1], b.position[2]],
      quaternion: [
        b.quaternion[0],
        b.quaternion[1],
        b.quaternion[2],
        b.quaternion[3],
      ],
    };
  });
}

export function getHighestOccupiedLayer(
  blocks: BlockState[],
  excludeBlockId?: number | null
): {
  highestLayer: number;
  countInHighest: number;
} {
  let highestLayer = 0;
  for (const block of blocks) {
    if (block.id === excludeBlockId || block.isRemoved) continue;
    if (block.layer > highestLayer) {
      highestLayer = block.layer;
    }
  }
  let countInHighest = 0;
  for (const block of blocks) {
    if (block.id === excludeBlockId || block.isRemoved) continue;
    if (block.layer === highestLayer) {
      countInHighest++;
    }
  }
  return { highestLayer, countInHighest };
}

export function getZoneCallLayerRange(
  blocks: BlockState[],
  zone: ZoneCallTarget
): { minLayer: number; maxLayer: number } {
  const { highestLayer, countInHighest } = getHighestOccupiedLayer(blocks);
  const maxLegalLayer = Math.max(
    0,
    countInHighest < BLOCKS_PER_LAYER ? highestLayer - 2 : highestLayer - 1
  );
  const totalLayers = maxLegalLayer + 1;
  const third = Math.max(1, Math.floor(totalLayers / 3));
  if (zone === 'BOTTOM') {
    return { minLayer: 0, maxLayer: Math.min(maxLegalLayer, third - 1) };
  }
  if (zone === 'TOP') {
    return {
      minLayer: Math.max(0, maxLegalLayer - third + 1),
      maxLayer: maxLegalLayer,
    };
  }
  // MIDDLE third
  const midStart = Math.min(maxLegalLayer, third);
  const midEnd = Math.max(midStart, maxLegalLayer - third);
  return { minLayer: midStart, maxLayer: midEnd };
}

/**
 * Finds all non-removed blocks physically touching `targetBlockId` (same-layer side neighbors
 * plus overlapping blocks on the layer directly above and directly below).
 */
export function findTouchingBlockIds(
  blocks: readonly BlockState[],
  targetBlockId: number
): number[] {
  const target = blocks.find((b) => b.id === targetBlockId);
  if (!target || target.isRemoved) return [];

  const invQ = invertQuat(target.quaternion);
  const halfW = BLOCK_WIDTH / 2;
  const halfL = BLOCK_LENGTH / 2;
  const touchEps = 0.24;
  const maxVerticalDelta = BLOCK_HEIGHT * 1.45;
  const touching: number[] = [];

  for (const other of blocks) {
    if (other.id === target.id || other.isRemoved) continue;
    const dy = Math.abs(other.position[1] - target.position[1]);
    if (dy > maxVerticalDelta && Math.abs(other.layer - target.layer) > 1) continue;
    if (dy > BLOCK_HEIGHT * 1.75) continue;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const sx of [-halfW, halfW]) {
      for (const sz of [-halfL, halfL]) {
        const wOff = rotateVecByQuat([sx, 0, sz], other.quaternion);
        const relWorld: Vec3 = [
          other.position[0] + wOff[0] - target.position[0],
          0,
          other.position[2] + wOff[2] - target.position[2],
        ];
        const local = rotateVecByQuat(relWorld, invQ);
        if (local[0] < minX) minX = local[0];
        if (local[0] > maxX) maxX = local[0];
        if (local[2] < minZ) minZ = local[2];
        if (local[2] > maxZ) maxZ = local[2];
      }
    }
    if (
      maxX >= -halfW - touchEps &&
      minX <= halfW + touchEps &&
      maxZ >= -halfL - touchEps &&
      minZ <= halfL + touchEps
    ) {
      touching.push(other.id);
    }
  }

  return touching;
}

/** Returns all 0-based layer indices selectable for Row Call (every row except bottom row 0 and top row). */
export function getSelectableRowCallLayers(blocks: BlockState[]): number[] {
  const { highestLayer } = getHighestOccupiedLayer(blocks);
  if (highestLayer <= 1) return [];
  const layers: number[] = [];
  for (let layer = 1; layer <= highestLayer - 1; layer++) {
    const hasPullable = blocks.some(
      (b) =>
        !b.isRemoved &&
        !b.isGlued &&
        (b.heavenlyTurnsRemaining ?? 0) <= 0 &&
        (b.infernoTurnsRemaining ?? 0) <= 0 &&
        b.layer === layer
    );
    if (hasPullable) {
      layers.push(layer);
    }
  }
  return layers;
}

export function getEffectiveRowCallConstraint(
  rowCall: number | null | undefined,
  rowCalls: number[] | null | undefined
): number | number[] | null {
  if (Array.isArray(rowCalls) && rowCalls.length > 0) return rowCalls;
  if (typeof rowCall === 'number') return rowCall;
  return null;
}

export function isBlockSelectable(
  blocks: BlockState[],
  blockId: number,
  zoneCall: ZoneCallTarget | null = null,
  rowCall: number | number[] | null = null
): boolean {
  const target = blocks.find((b) => b.id === blockId);
  if (
    !target ||
    target.isRemoved ||
    target.isGlued ||
    (target.heavenlyTurnsRemaining ?? 0) > 0 ||
    (target.infernoTurnsRemaining ?? 0) > 0
  ) {
    return false;
  }

  const { highestLayer, countInHighest } = getHighestOccupiedLayer(blocks);
  const maxLegalLayer =
    countInHighest < BLOCKS_PER_LAYER ? highestLayer - 2 : highestLayer - 1;

  const allowedRows = Array.isArray(rowCall)
    ? rowCall.filter((r) => typeof r === 'number' && r >= 1 && r < highestLayer)
    : typeof rowCall === 'number' && rowCall >= 1 && rowCall < highestLayer
      ? [rowCall]
      : [];

  if (allowedRows.length > 0) {
    const hasSelectableInRows = blocks.some(
      (b) =>
        !b.isRemoved &&
        !b.isGlued &&
        (b.heavenlyTurnsRemaining ?? 0) <= 0 &&
        (b.infernoTurnsRemaining ?? 0) <= 0 &&
        allowedRows.includes(b.layer)
    );
    if (hasSelectableInRows) {
      return allowedRows.includes(target.layer);
    }
  }

  if (target.layer > maxLegalLayer) {
    return false;
  }

  if (zoneCall) {
    const range = getZoneCallLayerRange(blocks, zoneCall);
    const hasSelectableInZone = blocks.some(
      (b) =>
        !b.isRemoved &&
        !b.isGlued &&
        (b.heavenlyTurnsRemaining ?? 0) <= 0 &&
        (b.infernoTurnsRemaining ?? 0) <= 0 &&
        b.layer >= range.minLayer &&
        b.layer <= range.maxLayer &&
        b.layer <= maxLegalLayer
    );
    if (hasSelectableInZone) {
      return target.layer >= range.minLayer && target.layer <= range.maxLayer;
    }
  }

  return true;
}

export function findLoosestSafestBlock(
  blocks: BlockState[],
  zoneCall: ZoneCallTarget | null = null,
  excludeIds?: ReadonlySet<number>,
  rowCall: number | number[] | null = null
): BlockState | null {
  const activeBlocks = blocks.filter((b) => !b.isRemoved);
  if (activeBlocks.length === 0) return null;

  const { highestLayer } = getHighestOccupiedLayer(blocks);
  const layerBlocksMap = new Map<number, BlockState[]>();
  const layerHasCenter = new Map<number, boolean>();

  // Helper: compute world-space horizontal half-extents (hx, hz) from a block's quaternion
  const halfExtentsById = new Map<number, { hx: number; hz: number }>();
  const lhx = BLOCK_WIDTH * 0.5;
  const lhy = BLOCK_HEIGHT * 0.5;
  const lhz = BLOCK_LENGTH * 0.5;

  for (const b of activeBlocks) {
    const arr = layerBlocksMap.get(b.layer) ?? [];
    arr.push(b);
    layerBlocksMap.set(b.layer, arr);
    if (b.slot === 1) layerHasCenter.set(b.layer, true);

    const [qx, qy, qz, qw] = b.quaternion;
    const xx = qx * qx;
    const yy = qy * qy;
    const zz = qz * qz;
    const xy = qx * qy;
    const xz = qx * qz;
    const yz = qy * qz;
    const wx = qw * qx;
    const wy = qw * qy;
    const wz = qw * qz;
    const m00 = 1 - 2 * (yy + zz);
    const m01 = 2 * (xy - wz);
    const m02 = 2 * (xz + wy);
    const m20 = 2 * (xz - wy);
    const m21 = 2 * (yz + wx);
    const m22 = 1 - 2 * (xx + yy);
    halfExtentsById.set(b.id, {
      hx: Math.abs(m00) * lhx + Math.abs(m01) * lhy + Math.abs(m02) * lhz,
      hz: Math.abs(m20) * lhx + Math.abs(m21) * lhy + Math.abs(m22) * lhz,
    });
  }

  let bestBlock: BlockState | null = null;
  let bestScore = -Infinity;

  for (const b of activeBlocks) {
    if (excludeIds?.has(b.id)) continue;
    if (!isBlockSelectable(blocks, b.id, zoneCall, rowCall)) continue;

    const inLayer = layerBlocksMap.get(b.layer) ?? [];
    const count = inLayer.length;
    const remainingSameLayer = inLayer.filter((o) => o.id !== b.id);
    const above1 = layerBlocksMap.get(b.layer + 1) ?? [];
    const above2 = layerBlocksMap.get(b.layer + 2) ?? [];
    const below1 = b.layer > 0 ? (layerBlocksMap.get(b.layer - 1) ?? []) : [];

    let score = 0;

    // 1. Same-layer structural redundancy
    if (count >= 3) {
      score += 140;
      // Center block in a full 3-block row leaves symmetric twin outer supports (zero CoM shift!)
      if (b.slot === 1) score += 36;
      else score += 8;
    } else if (count === 2) {
      // Removing an edge when center exists leaves a centered pillar; removing center or outer twin is risky
      if (layerHasCenter.get(b.layer) && b.slot !== 1) score += 42;
      else score -= 24;
    } else {
      // Single-block pillar — catastrophic!
      score -= 240;
    }

    // 2. Full-tower upper Center-of-Mass consequence check:
    //    Verify whether removing `b` leaves the upper tower's CoM centered inside remaining support!
    let upperMass = 0;
    let upperSumX = 0;
    let upperSumZ = 0;
    for (const ob of activeBlocks) {
      if (ob.layer <= b.layer) continue;
      const m = ob.isTungsten ? 10 : ob.isHeavy ? 3 : 1;
      upperMass += m;
      upperSumX += ob.position[0] * m;
      upperSumZ += ob.position[2] * m;
    }

    if (upperMass > 0 && remainingSameLayer.length > 0) {
      let remMinX = Infinity;
      let remMaxX = -Infinity;
      let remMinZ = Infinity;
      let remMaxZ = -Infinity;
      for (const rb of remainingSameLayer) {
        const ext = halfExtentsById.get(rb.id) ?? { hx: lhx, hz: lhz };
        if (rb.position[0] - ext.hx < remMinX) remMinX = rb.position[0] - ext.hx;
        if (rb.position[0] + ext.hx > remMaxX) remMaxX = rb.position[0] + ext.hx;
        if (rb.position[2] - ext.hz < remMinZ) remMinZ = rb.position[2] - ext.hz;
        if (rb.position[2] + ext.hz > remMaxZ) remMaxZ = rb.position[2] + ext.hz;
      }
      const upperComX = upperSumX / upperMass;
      const upperComZ = upperSumZ / upperMass;
      const remCx = (remMinX + remMaxX) * 0.5;
      const remCz = (remMinZ + remMaxZ) * 0.5;
      const remHalfW = Math.max(0.2, (remMaxX - remMinX) * 0.5);
      const remHalfD = Math.max(0.2, (remMaxZ - remMinZ) * 0.5);
      const tipRisk = Math.max(
        Math.abs(upperComX - remCx) / remHalfW,
        Math.abs(upperComZ - remCz) / remHalfD
      );
      score -= tipRisk * 115;
      if (tipRisk >= 0.72) score -= 160;

      // 3. Direct-upper block support loss check (catches loose top bricks resting solely on `b`!)
      for (const ub of above1) {
        const uExt = halfExtentsById.get(ub.id) ?? { hx: lhx, hz: lhz };
        let remSupArea = 0;
        for (const rb of remainingSameLayer) {
          const rExt = halfExtentsById.get(rb.id) ?? { hx: lhx, hz: lhz };
          const ox =
            Math.min(ub.position[0] + uExt.hx, rb.position[0] + rExt.hx) -
            Math.max(ub.position[0] - uExt.hx, rb.position[0] - rExt.hx);
          const oz =
            Math.min(ub.position[2] + uExt.hz, rb.position[2] + rExt.hz) -
            Math.max(ub.position[2] - uExt.hz, rb.position[2] - rExt.hz);
          if (ox > 0.04 && oz > 0.04) remSupArea += ox * oz;
        }
        if (remSupArea < 0.9) {
          score -= 180;
        }
      }
    }

    // 4. Neighboring fragile layers (avoid dragging loosely resting 1-block rows or twisting a 1-block fulcrum!)
    if (above1.length === 1) {
      score -= 145;
    } else if (above1.length === 2) {
      score -= above1.some((o) => o.slot === 1) ? 24 : 55;
    }
    if (above2.length === 1) {
      score -= 45;
    }
    if (b.layer > 0 && below1.length === 1) {
      score -= 95;
    }

    // 5. Full-tower sweet-spot height curve:
    //    NEVER blindly favor the wobbly top crown (where light upper bricks get dragged off by friction!).
    //    Prefer well-compressed mid-tower rows with stable load above and safe friction.
    if (highestLayer >= 6) {
      const distFromTop = highestLayer - b.layer;
      if (distFromTop <= 2) score -= 110;
      else if (distFromTop === 3) score -= 48;
      else if (distFromTop === 4) score -= 14;

      const ratio = b.layer / Math.max(1, highestLayer);
      // Peak stability sweet-spot around 30%–65% tower height
      score += 24 - Math.abs(ratio - 0.5) * 34;
      if (b.layer <= 1) score -= 16; // Very bottom has heaviest compression/friction
    }

    // 6. Block hazards & effects
    if (b.isGlued) score -= 260;
    if ((b.infernoTurnsRemaining ?? 0) > 0) score -= 300;
    if (b.isTungsten) score -= 140;
    if (b.isHeavy) score -= 75;
    if (b.effect === 'BURN') score -= 55;
    if ((b.babyOilTurnsRemaining ?? 0) > 0) score -= 34;
    if (b.effect === 'ICE') score -= 28;
    if (b.isBouncy) score -= 22;
    if (b.isPooped) score -= 16;
    if (b.hasMysteryPowerUp) score += 8;

    if (score > bestScore) {
      bestScore = score;
      bestBlock = b;
    }
  }

  return bestBlock;
}

export function getActiveMirageBlocks(
  state?: Pick<RoomState, 'mirageBlock' | 'mirageBlocks'> | null
): MirageBlockState[] {
  if (!state) return [];
  if (Array.isArray(state.mirageBlocks)) {
    return [...state.mirageBlocks];
  }
  return state.mirageBlock ? [state.mirageBlock] : [];
}

export function findEmptyGapSlot(
  blocks: BlockState[],
  existingMirages: readonly MirageBlockState[] = []
): PlacementSlot | null {
  const { highestLayer, countInHighest } = getHighestOccupiedLayer(blocks);
  const maxGapLayer =
    countInHighest < BLOCKS_PER_LAYER ? highestLayer - 2 : highestLayer - 1;
  if (maxGapLayer < 0) return null;

  const candidates: PlacementSlot[] = [];
  for (let layer = 0; layer <= maxGapLayer; layer++) {
    const layerBlocks = blocks.filter((b) => !b.isRemoved && b.layer === layer);
    if (layerBlocks.length === 0 || layerBlocks.length >= BLOCKS_PER_LAYER) {
      continue;
    }
    const layerMirages = existingMirages.filter((m) => m.layer === layer);
    if (layerBlocks.length + layerMirages.length >= BLOCKS_PER_LAYER) {
      continue;
    }
    const occupiedSlots = new Set<number>([
      ...layerBlocks.map((b) => b.slot),
      ...layerMirages.map((m) => m.slot),
    ]);
    const isOdd = layer % 2 === 1;

    // Align flush with the actual settled neighbor blocks in this layer
    const avgY =
      layerBlocks.reduce((acc, b) => acc + b.position[1], 0) / layerBlocks.length;
    const avgLongitudinal =
      layerBlocks.reduce((acc, b) => acc + (isOdd ? b.position[0] : b.position[2]), 0) /
      layerBlocks.length;
    const refQuat: Quat = [...layerBlocks[0].quaternion];

    for (let slot = 0; slot < BLOCKS_PER_LAYER; slot++) {
      if (occupiedSlots.has(slot)) continue;
      const nominalPos = getSlotPosition(layer, slot);
      const alignedPos: Vec3 = isOdd
        ? [avgLongitudinal, avgY, nominalPos[2]]
        : [nominalPos[0], avgY, avgLongitudinal];

      // Require generous clearance against both real blocks and existing Mirage Blocks
      const overlapsReal = layerBlocks.some((b) => {
        const lateralDist = isOdd
          ? Math.abs(b.position[2] - alignedPos[2])
          : Math.abs(b.position[0] - alignedPos[0]);
        return lateralDist < BLOCK_WIDTH * 0.94;
      });
      const overlapsMirage = layerMirages.some((m) => {
        const lateralDist = isOdd
          ? Math.abs(m.position[2] - alignedPos[2])
          : Math.abs(m.position[0] - alignedPos[0]);
        return lateralDist < BLOCK_WIDTH * 0.94;
      });
      if (!overlapsReal && !overlapsMirage) {
        candidates.push({
          layer,
          slot,
          position: alignedPos,
          quaternion: refQuat,
        });
      }
    }
  }

  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/**
 * Picks a safe empty slot in the tower for Divine Intervention's replacement block:
 * - If removing the ascended block left its layer structurally unstable (0 blocks, or 1 outer edge block),
 *   prioritizes refilling an open slot on that exact layer so the restored tower stands cleanly.
 * - Otherwise picks a random open internal gap in the tower (or falls back to the top layer).
 */
export function pickDivineReplacementSlot(
  afterAscension: BlockState[],
  fallenBlock: BlockState | undefined,
  existingMirages: readonly MirageBlockState[] = []
): PlacementSlot {
  if (fallenBlock) {
    const remainingOnLayer = afterAscension.filter(
      (b) => !b.isRemoved && b.layer === fallenBlock.layer
    );
    const layerUnstable =
      remainingOnLayer.length === 0 ||
      (remainingOnLayer.length === 1 && remainingOnLayer[0].slot !== 1);
    if (layerUnstable) {
      const occupied = new Set(remainingOnLayer.map((b) => b.slot));
      const preferredOrder = [fallenBlock.slot, 1, 0, 2];
      const chosenSlot = preferredOrder.find((s) => !occupied.has(s)) ?? fallenBlock.slot;
      const nominalPos = getSlotPosition(fallenBlock.layer, chosenSlot);
      if (remainingOnLayer.length > 0) {
        const isOdd = fallenBlock.layer % 2 === 1;
        const avgY =
          remainingOnLayer.reduce((acc, b) => acc + b.position[1], 0) /
          remainingOnLayer.length;
        const avgLong =
          remainingOnLayer.reduce(
            (acc, b) => acc + (isOdd ? b.position[0] : b.position[2]),
            0
          ) / remainingOnLayer.length;
        return {
          layer: fallenBlock.layer,
          slot: chosenSlot,
          position: isOdd
            ? [avgLong, avgY, nominalPos[2]]
            : [nominalPos[0], avgY, avgLong],
          quaternion: [...remainingOnLayer[0].quaternion],
        };
      }
      return {
        layer: fallenBlock.layer,
        slot: chosenSlot,
        position: nominalPos,
        quaternion: getLayerQuaternion(fallenBlock.layer),
      };
    }
  }

  return (
    findEmptyGapSlot(afterAscension, existingMirages) ??
    getValidTopPlacements(afterAscension)[0]
  );
}

export function getValidTopPlacements(
  blocks: BlockState[],
  movingBlockId?: number | null
): PlacementSlot[] {
  const { highestLayer, countInHighest } = getHighestOccupiedLayer(blocks, movingBlockId);
  const targetLayer = countInHighest < BLOCKS_PER_LAYER ? highestLayer : highestLayer + 1;
  const occupiedSlots = new Set(
    blocks
      .filter((b) => b.id !== movingBlockId && !b.isRemoved && b.layer === targetLayer)
      .map((b) => b.slot)
  );

  const slots: PlacementSlot[] = [];
  for (let slot = 0; slot < BLOCKS_PER_LAYER; slot++) {
    if (!occupiedSlots.has(slot)) {
      slots.push({
        layer: targetLayer,
        slot,
        position: getSlotPosition(targetLayer, slot),
        quaternion: getLayerQuaternion(targetLayer),
      });
    }
  }

  if (slots.length === 0) {
    const fallbackLayer = targetLayer + 1;
    slots.push({
      layer: fallbackLayer,
      slot: 1,
      position: getSlotPosition(fallbackLayer, 1),
      quaternion: getLayerQuaternion(fallbackLayer),
    });
  }

  return slots;
}

export function rollGroupEffortRound(params: {
  players: Player[];
  blocks: BlockState[];
  existingMirages: readonly MirageBlockState[];
  existingBabyOil?: BabyOilPuddleState | null;
  roundNumber: number;
  roundsSurvived: number;
  peakLayers: number;
  wheelSpinNonce: number;
  nowMs: number;
}): {
  blocks: BlockState[];
  mirageBlocks: MirageBlockState[];
  pigeonLanding: PigeonLandingState | null;
  babyOilPuddle: BabyOilPuddleState | null;
  groupEffort: GroupEffortState;
  announcements: string[];
} {
  const {
    players,
    existingMirages,
    existingBabyOil = null,
    roundNumber,
    roundsSurvived,
    wheelSpinNonce,
    nowMs,
  } = params;

  let nextBlocks = params.blocks.map((b) => ({ ...b }));
  const nextMirages: MirageBlockState[] = existingMirages.map((m) => ({ ...m }));
  let nextPigeon: PigeonLandingState | null = null;
  let nextBabyOil: BabyOilPuddleState | null =
    existingBabyOil && existingBabyOil.turnsRemaining > 1
      ? { ...existingBabyOil, turnsRemaining: existingBabyOil.turnsRemaining - 1 }
      : null;
  const announcements: string[] = [];
  const playerStates: Record<string, GroupEffortPlayerState> = {};

  const { highestLayer } = getHighestOccupiedLayer(nextBlocks);
  const currentLayers = Math.max(INITIAL_LAYERS, highestLayer + 1);
  const nextPeakLayers = Math.max(params.peakLayers, currentLayers);

  const activePlayers = players.filter((p) => p.connected && !p.eliminated);
  const participating = activePlayers.length > 0 ? activePlayers : players;

  for (const player of participating) {
    const canSpawnMirage = Boolean(findEmptyGapSlot(nextBlocks, nextMirages));
    const pool: GroupEffortDebuff[] = canSpawnMirage
      ? [...GROUP_EFFORT_DEBUFFS]
      : GROUP_EFFORT_DEBUFFS.filter((d) => d !== 'MIRAGE_BLOCK');
    const debuff = pool[Math.floor(Math.random() * pool.length)];

    playerStates[player.id] = {
      playerId: player.id,
      debuff,
      activeBlockId: null,
      pieceOnHandBlockId: null,
      completedRound: false,
      easyExtractActive: false,
      blinkPlaceArmed: false,
      burningBlock: null,
    };

    if (debuff === 'ICE_BLOCK') {
      const topLayerIceCandidates = nextBlocks.filter(
        (b) =>
          !b.isRemoved &&
          b.layer === highestLayer &&
          !b.effect &&
          !b.isGlued
      );
      const fallbackTopCandidates =
        topLayerIceCandidates.length > 0
          ? topLayerIceCandidates
          : (() => {
              const unfrozen = nextBlocks.filter(
                (b) => !b.isRemoved && !b.effect && !b.isGlued
              );
              if (unfrozen.length === 0) return [];
              const maxUnfrozenLayer = Math.max(...unfrozen.map((b) => b.layer));
              return unfrozen.filter((b) => b.layer === maxUnfrozenLayer);
            })();

      if (fallbackTopCandidates.length > 0) {
        const picked =
          fallbackTopCandidates[Math.floor(Math.random() * fallbackTopCandidates.length)];
        nextBlocks = nextBlocks.map((b) =>
          b.id === picked.id
            ? {
                ...b,
                effect: 'ICE' as const,
                burnTurnsRemaining: null,
                hasMysteryPowerUp: false,
              }
            : b
        );
        announcements.push(
          `🧊 ${player.name}'s wheel froze top-layer Block #${picked.id + 1}!`
        );
      } else {
        announcements.push(`🧊 ${player.name} spun Ice Block!`);
      }
    } else if (debuff === 'MIRAGE_BLOCK') {
      const gap = findEmptyGapSlot(nextBlocks, nextMirages);
      if (gap) {
        nextMirages.push({
          id: nowMs * 10 + nextMirages.length + Math.floor(Math.random() * 1000),
          layer: gap.layer,
          slot: gap.slot,
          position: gap.position,
          quaternion: gap.quaternion,
          ownerId: player.id,
        });
        announcements.push(`👻 ${player.name}'s wheel hid a Mirage Block inside the tower!`);
      } else {
        announcements.push(`👻 ${player.name} spun Mirage Block!`);
      }
    } else if (debuff === 'BURNING_HAND') {
      announcements.push(`🔥 ${player.name} spun Burning Hand (10s burn on pull)!`);
    } else if (debuff === 'LEAD_BLOCK') {
      announcements.push(`⚓ ${player.name} spun Lead Block (3× heavy pull)!`);
    } else if (debuff === 'SUPERGLUE') {
      announcements.push(`🧴 ${player.name} spun Superglue (placed block bonds rigidly)!`);
    } else if (debuff === 'BOUNCY_CASTLE') {
      announcements.push(`🏰 ${player.name} spun Bouncy Castle (placed block becomes a mini trampoline)!`);
    } else if (debuff === 'PIGEON_LANDING') {
      nextPigeon = {
        id: nowMs + Math.floor(Math.random() * 1000),
        cornerIndex: Math.floor(Math.random() * 4),
        spawnedAt: nowMs + GROUP_EFFORT_WHEEL_DURATION_MS,
        ownerId: player.id,
        turnsRemaining: 1,
      };
      announcements.push(`🕊️ ${player.name}'s wheel dropped a Plump Pigeon onto the top layer!`);
    } else if (debuff === 'BABY_OIL') {
      nextBlocks = coatTopLayerWithBabyOil(nextBlocks, BABY_OIL_ROUNDS);
      nextBabyOil = {
        id: nowMs + Math.floor(Math.random() * 1000),
        spawnedAt: nowMs + GROUP_EFFORT_WHEEL_DURATION_MS,
        triggeredBy: player.name,
        turnsRemaining: BABY_OIL_ROUNDS,
        roundsTotal: BABY_OIL_ROUNDS,
      };
      announcements.push(`🛢️ ${player.name}'s wheel coated the top layer in slippery Baby Oil for ${BABY_OIL_ROUNDS} rounds!`);
    }
  }

  return {
    blocks: nextBlocks,
    mirageBlocks: nextMirages,
    pigeonLanding: nextPigeon,
    babyOilPuddle: nextBabyOil,
    groupEffort: {
      roundNumber,
      roundsSurvived,
      peakLayers: nextPeakLayers,
      wheelSpinStartedAt: nowMs,
      wheelSpinDurationMs: GROUP_EFFORT_WHEEL_DURATION_MS,
      wheelSpinNonce,
      playerStates,
    },
    announcements,
  };
}

/**
 * Samples the highest walkable Jenga block top-surface Y directly beneath world (x, z)
 * within stepUpMax of currentFeetY, plus returns any taller step blocks that should block horizontal motion.
 */
export function sampleStandoffTowerFloorY(
  x: number,
  z: number,
  currentFeetY: number,
  topBlocks: readonly BlockState[],
  footMargin = 0.14,
  stepUpMax = 0.36
): number {
  const halfW = BLOCK_WIDTH / 2 + footMargin;
  const halfL = BLOCK_LENGTH / 2 + footMargin;
  let bestFloorY = -Infinity;

  for (const b of topBlocks) {
    if (b.isRemoved) continue;
    const [bx, by, bz] = b.position;
    const [qx, qy, qz, qw] = b.quaternion;
    const yaw = Math.atan2(2 * (qw * qy + qx * qz), 1 - 2 * (qy * qy + qz * qz));
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const dx = x - bx;
    const dz = z - bz;
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL) {
      const topY = by + BLOCK_HEIGHT / 2;
      if (topY <= currentFeetY + stepUpMax && topY > bestFloorY) {
        bestFloorY = topY;
      }
    }
  }
  return bestFloorY;
}

/**
 * Computes opposite-side solid spawn coordinates on top of the current Jenga tower for Standoff 1v1.
 */
export function computeStandoffArenaSpawns(
  blocks: readonly BlockState[]
): { towerTopY: number; challengerSpawn: Vec3; opponentSpawn: Vec3 } {
  const active = blocks.filter((b) => !b.isRemoved);
  const { highestLayer } = getHighestOccupiedLayer(active);
  const topBlocks = active.filter((b) => b.layer >= Math.max(0, highestLayer - 2));
  let maxTopY = (highestLayer + 1) * BLOCK_HEIGHT;
  for (const b of topBlocks) {
    const ty = b.position[1] + BLOCK_HEIGHT / 2;
    if (ty > maxTopY) maxTopY = ty;
  }

  const pickSpawn = (candidates: Array<[number, number]>): Vec3 => {
    for (const [cx, cz] of candidates) {
      const y = sampleStandoffTowerFloorY(cx, cz, maxTopY + 1, topBlocks, 0.02, 2.5);
      if (Number.isFinite(y)) {
        return [cx, y, cz];
      }
    }
    const fallback = topBlocks[0];
    if (fallback) {
      return [fallback.position[0], fallback.position[1] + BLOCK_HEIGHT / 2, fallback.position[2]];
    }
    return [0, maxTopY, 0];
  };

  const challengerSpawn = pickSpawn([
    [-1.75, 0],
    [-1.6, 0.8],
    [-1.6, -0.8],
    [0, -1.75],
    [-1.1, 0],
  ]);
  const opponentSpawn = pickSpawn([
    [1.75, 0],
    [1.6, -0.8],
    [1.6, 0.8],
    [0, 1.75],
    [1.1, 0],
  ]);

  return {
    towerTopY: maxTopY,
    challengerSpawn,
    opponentSpawn,
  };
}

export const STANDOFF_FIGHTER_PALETTE: ReadonlyArray<{
  color: string;
  helmetColor: string;
  xrayColor: string;
}> = [
  { color: '#22c55e', helmetColor: '#166534', xrayColor: '#22ffa8' }, // Emerald
  { color: '#ef4444', helmetColor: '#991b1b', xrayColor: '#ff2e55' }, // Crimson
  { color: '#38bdf8', helmetColor: '#075985', xrayColor: '#38e8ff' }, // Sky Cyan
  { color: '#f59e0b', helmetColor: '#92400e', xrayColor: '#ffd43b' }, // Amber Gold
  { color: '#a855f7', helmetColor: '#581c87', xrayColor: '#d96bff' }, // Violet
  { color: '#ec4899', helmetColor: '#831843', xrayColor: '#ff5eb8' }, // Hot Pink
  { color: '#84cc16', helmetColor: '#3f6212', xrayColor: '#b4ff39' }, // Lime
  { color: '#f97316', helmetColor: '#9a3412', xrayColor: '#ff8533' }, // Blaze Orange
];

/**
 * Computes evenly distributed solid spawn coordinates around the top of the current Jenga tower
 * for an all-player GunJenga Free-For-All Standoff (2 to N players).
 */
export function computeStandoffFfaSpawns(
  blocks: readonly BlockState[],
  players: readonly Pick<Player, 'id' | 'name'>[]
): { towerTopY: number; fighters: StandoffFighter[] } {
  const active = blocks.filter((b) => !b.isRemoved);
  const { highestLayer } = getHighestOccupiedLayer(active);
  const topBlocks = active.filter((b) => b.layer >= Math.max(0, highestLayer - 2));
  let maxTopY = (highestLayer + 1) * BLOCK_HEIGHT;
  for (const b of topBlocks) {
    const ty = b.position[1] + BLOCK_HEIGHT / 2;
    if (ty > maxTopY) maxTopY = ty;
  }

  const count = Math.max(1, players.length);
  const fighters: StandoffFighter[] = players.map((p, idx) => {
    const palette = STANDOFF_FIGHTER_PALETTE[idx % STANDOFF_FIGHTER_PALETTE.length];
    const baseAngle = (idx / count) * Math.PI * 2;
    const candidateRadii = [1.75, 1.45, 1.1, 0.75, 0.35];
    const angleOffsets = [0, 0.25, -0.25, 0.55, -0.55];
    let spawn: Vec3 | null = null;

    for (const r of candidateRadii) {
      for (const aOff of angleOffsets) {
        const ang = baseAngle + aOff;
        const cx = Math.cos(ang) * r;
        const cz = Math.sin(ang) * r;
        const y = sampleStandoffTowerFloorY(cx, cz, maxTopY + 1, topBlocks, 0.02, 2.5);
        if (Number.isFinite(y)) {
          spawn = [cx, y, cz];
          break;
        }
      }
      if (spawn) break;
    }

    if (!spawn) {
      const fb = topBlocks[idx % Math.max(1, topBlocks.length)];
      spawn = fb
        ? [fb.position[0], fb.position[1] + BLOCK_HEIGHT / 2, fb.position[2]]
        : [Math.cos(baseAngle) * 1.2, maxTopY, Math.sin(baseAngle) * 1.2];
    }

    return {
      playerId: p.id,
      playerName: p.name,
      spawn,
      color: palette.color,
      helmetColor: palette.helmetColor,
      xrayColor: palette.xrayColor,
    };
  });

  return { towerTopY: maxTopY, fighters };
}

/** Rolls a random punishment from GUN_JENGA_PUNISHMENTS for every losing player in a GunJenga Standoff. */
export function rollGunJengaPunishments(
  fighters: readonly Pick<StandoffFighter, 'playerId'>[],
  winnerId: string,
  blocks: readonly BlockState[],
  existingMirages: readonly MirageBlockState[]
): Record<string, GunJengaPunishment> {
  const canSpawnMirage = Boolean(findEmptyGapSlot([...blocks], [...existingMirages]));
  const pool: GunJengaPunishment[] = canSpawnMirage
    ? [...GUN_JENGA_PUNISHMENTS]
    : GUN_JENGA_PUNISHMENTS.filter((p) => p !== 'MIRAGE_BLOCK');
  const result: Record<string, GunJengaPunishment> = {};
  for (const f of fighters) {
    if (f.playerId === winnerId) continue;
    result[f.playerId] = pool[Math.floor(Math.random() * pool.length)];
  }
  return result;
}

/**
 * Applies a losing player's spun GunJenga Punishment immediately at the start of their turn.
 */
export function applyGunJengaPunishmentToTurn(params: {
  punishment: GunJengaPunishment;
  victimId: string;
  victimName: string;
  blocks: readonly BlockState[];
  mirageBlocks: readonly MirageBlockState[];
  nowMs: number;
}): {
  blocks: BlockState[];
  mirageBlocks: MirageBlockState[];
  turnDurationMs?: number;
  pullsRemainingThisTurn?: number;
  activeTurnBurningHand?: boolean;
  activeTurnLeadBlock?: boolean;
  activeTurnShotClock?: boolean;
  activeTurnSpeedrunWager?: boolean;
  activeTurnSmokeScreen?: boolean;
  activeTurnZoneCall?: ZoneCallTarget | null;
  pigeonLanding?: PigeonLandingState | null;
  discoFever?: DiscoFeverState | null;
  babyOilPuddle?: BabyOilPuddleState | null;
  summary: string;
} {
  const { punishment, victimId, victimName, nowMs } = params;
  let nextBlocks = params.blocks.map((b) => ({ ...b }));
  const nextMirages = params.mirageBlocks.map((m) => ({ ...m }));

  switch (punishment) {
    case 'BURNING_HAND':
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        activeTurnBurningHand: true,
        summary: `🔥 Punishment Wheel: ${victimName}'s pulled block ignites (10s to place)!`,
      };
    case 'LEAD_BLOCK':
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        activeTurnLeadBlock: true,
        summary: `⚓ Punishment Wheel: ${victimName}'s pulled block is 3× heavy Lead!`,
      };
    case 'DOUBLE_PULL':
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        pullsRemainingThisTurn: 2,
        summary: `✌️ Punishment Wheel: ${victimName} must pull & stack 2 blocks!`,
      };
    case 'SHOT_CLOCK':
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        activeTurnShotClock: true,
        turnDurationMs: SHOT_CLOCK_TURN_DURATION_MS,
        summary: `⏱️ Punishment Wheel: ${victimName}'s turn clock is halved to 22.5s!`,
      };
    case 'SMOKE_SCREEN':
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        activeTurnSmokeScreen: true,
        summary: `🌫️ Punishment Wheel: Smoke Screen hides the lower tower for ${victimName}!`,
      };
    case 'ZONE_CALL': {
      const zones: ZoneCallTarget[] = ['BOTTOM', 'MIDDLE', 'TOP'];
      const picked = zones[Math.floor(Math.random() * zones.length)];
      const label = picked === 'BOTTOM' ? 'Bottom' : picked === 'MIDDLE' ? 'Middle' : 'Top';
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        activeTurnZoneCall: picked,
        summary: `🎯 Punishment Wheel: ${victimName} must pull from the ${label} third!`,
      };
    }
    case 'SPEEDRUN_WAGER':
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        activeTurnSpeedrunWager: true,
        turnDurationMs: SPEEDRUN_WAGER_DURATION_MS,
        summary: `⚡ Punishment Wheel: ${victimName} only has 6 seconds on the clock!`,
      };
    case 'PIGEON_LANDING':
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        pigeonLanding: {
          id: nowMs + Math.floor(Math.random() * 1000),
          cornerIndex: Math.floor(Math.random() * 4),
          spawnedAt: nowMs,
          ownerId: victimId,
          turnsRemaining: 1,
        },
        summary: `🕊️ Punishment Wheel: A plump pigeon swooped onto the tower for ${victimName}'s turn!`,
      };
    case 'DISCO_FEVER':
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        discoFever: {
          startedAt: nowMs,
          durationMs: DISCO_FEVER_DURATION_MS,
          triggeredBy: 'Punishment Wheel',
        },
        summary: `🪩 Punishment Wheel: Disco Fever bounces the table for ${victimName}'s turn!`,
      };
    case 'BABY_OIL':
      nextBlocks = coatTopLayerWithBabyOil(nextBlocks, BABY_OIL_ROUNDS);
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        babyOilPuddle: {
          id: nowMs + Math.floor(Math.random() * 1000),
          spawnedAt: nowMs,
          triggeredBy: 'Punishment Wheel',
          turnsRemaining: BABY_OIL_ROUNDS,
          roundsTotal: BABY_OIL_ROUNDS,
        },
        summary: `🛢️ Punishment Wheel: Baby Oil coated the top layer for ${victimName}'s turn!`,
      };
    case 'ICE_BLOCK': {
      const candidates = nextBlocks.filter(
        (b) =>
          !b.isRemoved &&
          !b.effect &&
          !b.isGlued &&
          (b.heavenlyTurnsRemaining ?? 0) <= 0
      );
      const shuffled = [...candidates].sort(() => Math.random() - 0.5);
      const chosenIds = new Set(shuffled.slice(0, ICE_BLOCK_MAX_TARGETS).map((b) => b.id));
      nextBlocks = nextBlocks.map((b) =>
        chosenIds.has(b.id)
          ? { ...b, effect: 'ICE' as const, burnTurnsRemaining: null, hasMysteryPowerUp: false }
          : b
      );
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        summary: `🧊 Punishment Wheel: Froze ${chosenIds.size} blocks slippery on ${victimName}'s turn!`,
      };
    }
    case 'MIRAGE_BLOCK': {
      const gap = findEmptyGapSlot(nextBlocks, nextMirages);
      if (gap) {
        nextMirages.push({
          id: nowMs * 10 + nextMirages.length + Math.floor(Math.random() * 1000),
          layer: gap.layer,
          slot: gap.slot,
          position: gap.position,
          quaternion: gap.quaternion,
          ownerId: victimId,
        });
      }
      return {
        blocks: nextBlocks,
        mirageBlocks: nextMirages,
        summary: `👻 Punishment Wheel: Hid a fake trap Mirage Block in the tower for ${victimName}!`,
      };
    }
  }
}
