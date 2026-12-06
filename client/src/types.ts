export type RoomStatus = 'WAITING' | 'PLAYING' | 'SETTLING' | 'GAME_OVER';

export type GameOverReason =
  | 'TOWER_COLLAPSED'
  | 'TIMEOUT'
  | 'PLAYER_DISCONNECTED'
  | null;

export type GameMode = 'ONLINE' | 'LOCAL';

export type GameRulesMode = 'CLASSIC' | 'ELIMINATION';

export type GamePresetMode = 'CLASSIC' | 'STANDARD' | 'HOT_TOWER' | 'GROUP_EFFORT' | 'CUSTOM';

export type GroupEffortDebuff =
  | 'ICE_BLOCK'
  | 'BURNING_HAND'
  | 'LEAD_BLOCK'
  | 'SUPERGLUE'
  | 'MIRAGE_BLOCK';

export const GROUP_EFFORT_DEBUFFS: readonly GroupEffortDebuff[] = [
  'ICE_BLOCK',
  'BURNING_HAND',
  'LEAD_BLOCK',
  'SUPERGLUE',
  'MIRAGE_BLOCK',
];

export const GROUP_EFFORT_HELPFUL_POWER_UPS: readonly PowerUpType[] = [
  'EASY_EXTRACT',
  'BLINK_PLACE',
];

export interface GroupEffortPlayerState {
  playerId: string;
  debuff: GroupEffortDebuff | null;
  activeBlockId: number | null;
  completedRound: boolean;
  easyExtractActive?: boolean;
  blinkPlaceArmed?: boolean;
  burningBlock?: BurningBlockState | null;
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
}

export interface DiscoFeverState {
  startedAt: number;
  durationMs: number;
  triggeredBy: string;
}

export interface BackseatDriverState {
  driverPlayerId: string;
  driverName: string;
  startedAt: number;
  durationMs: number;
}

export interface RemoteCameraHijackPayload {
  driverPlayerId: string;
  camPos: Vec3;
  target: Vec3;
  updatedAt: number;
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
  | 'TREMOR_BLUFF'
  | 'KARATE_FLICK'
  | 'SPEEDRUN_WAGER'
  | 'LOOSEST_PING'
  | 'SHIM'
  | 'ZONE_CALL'
  | 'PIGEON_LANDING'
  | 'DISCO_FEVER'
  | 'BOUNCY_CASTLE'
  | 'BACKSEAT_DRIVER';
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
  'TREMOR_BLUFF',
  'KARATE_FLICK',
  'SPEEDRUN_WAGER',
  'LOOSEST_PING',
  'SHIM',
  'ZONE_CALL',
  'PIGEON_LANDING',
  'DISCO_FEVER',
  'BOUNCY_CASTLE',
  'BACKSEAT_DRIVER',
];

export const DEFAULT_POWER_UP_SPAWN_RATE = 0.45;

export function createDefaultCustomConfig(): CustomGameConfig {
  return {
    enabledPowerUps: [...ALL_POWER_UPS],
    spawnRate: DEFAULT_POWER_UP_SPAWN_RATE,
  };
}

export function pickRandomPowerUp(
  enabledPool?: readonly PowerUpType[]
): PowerUpType | null {
  const pool =
    enabledPool && enabledPool.length > 0
      ? enabledPool.filter((p) => ALL_POWER_UPS.includes(p))
      : ALL_POWER_UPS;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

export interface PowerUpMeta {
  name: string;
  emoji: string;
  iconPath: string;
  description: string;
  targetPrompt?: string;
  requiresTarget: boolean;
  highRiskWarning?: string;
}

export const POWER_UP_META: Record<PowerUpType, PowerUpMeta> = {
  ICE_BLOCK: {
    name: 'Ice Block',
    emoji: '🧊',
    iconPath: './icons/ice_block.png',
    description: 'Make a block slippery',
    targetPrompt: 'Click any block on tower',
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
  TREMOR_BLUFF: {
    name: 'Tremor Bluff',
    emoji: '🌋',
    iconPath: './icons/tremor_bluff.png',
    description: 'Quake YOUR turn; survive to force opponent to bottom 5 layers',
    requiresTarget: false,
    highRiskWarning:
      'HIGH-RISK GAMBIT: Shakes the tower on YOUR turn! Survive to force the next player to pull only from the bottom 5 layers.',
  },
  KARATE_FLICK: {
    name: 'Karate Flick',
    emoji: '🥋',
    iconPath: './icons/karate_flick.png',
    description: 'Blast a block horizontally out of play (skips placing!)',
    targetPrompt: 'Click any selectable block to KARATE FLICK it out!',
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
    description: 'Drop a disco ball & bounce the table to funky beats for 10s!',
    requiresTarget: false,
  },
  BOUNCY_CASTLE: {
    name: 'Bouncy Castle',
    emoji: '🏰',
    iconPath: './icons/bouncy_castle.png',
    description: 'Turn your placed block into a mini trampoline (use after locking block)',
    requiresTarget: false,
  },
  BACKSEAT_DRIVER: {
    name: 'Backseat Driver',
    emoji: '🎮',
    iconPath: './icons/backseat_driver.png',
    description: "Hijack your opponent's camera angle during their turn!",
    requiresTarget: false,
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
  clientVersion?: string;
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
  isGlued?: boolean;
  gluedToBlockIds?: number[];
  isBouncy?: boolean;
  isPooped?: boolean;
}

export interface RoomState {
  roomId: string;
  status: RoomStatus;
  rulesMode: GameRulesMode;
  presetMode?: GamePresetMode;
  customConfig?: CustomGameConfig;
  powerUpsEnabled?: boolean;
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
  activeTurnBurningHand?: boolean;
  activeTurnShotClock?: boolean;
  activeTurnSpeedrunWager?: boolean;
  activeTurnSmokeScreen?: boolean;
  activeTurnBottomFiveOnly?: boolean;
  activeTurnZoneCall?: ZoneCallTarget | null;
  superglueArmed?: boolean;
  bouncyCastleArmed?: boolean;
  easyExtractActive?: boolean;
  blinkPlaceArmed?: boolean;
  tremorQuakeNonce?: number;
  mirageBlock?: MirageBlockState | null;
  mirageBlocks?: readonly MirageBlockState[];
  shimWedges?: readonly ShimWedgeState[];
  pigeonLanding?: PigeonLandingState | null;
  discoFever?: DiscoFeverState | null;
  backseatDriver?: BackseatDriverState | null;
  nextTurnLeadBlock?: boolean;
  nextTurnBurningHand?: boolean;
  nextTurnDoublePull?: boolean;
  nextTurnShotClock?: boolean;
  nextTurnSpeedrunWager?: boolean;
  nextTurnSmokeScreen?: boolean;
  nextTurnBottomFiveOnly?: boolean;
  nextTurnZoneCall?: ZoneCallTarget | null;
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
export const TREMOR_QUAKE_DURATION_MS = 2_400;
export const DISCO_FEVER_DURATION_MS = 10_000;
export const LOOSEST_PING_DURATION_MS = 4_800;
export const BACKSEAT_DRIVER_DURATION_MS = 9_000;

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

/** Decrements turn timers on active burning blocks and extinguishes them after 3 turns. */
export function advanceBurningBlocksOnTurn(blocks: BlockState[]): {
  blocks: BlockState[];
  extinguishedCount: number;
} {
  const hasActiveBurning = blocks.some((b) => !b.isRemoved && b.effect === 'BURN');
  if (!hasActiveBurning) {
    return { blocks, extinguishedCount: 0 };
  }

  let extinguishedCount = 0;
  const nextBlocks = blocks.map((b) => {
    if (b.isRemoved) {
      return {
        ...b,
        effect: null,
        burnTurnsRemaining: null,
        hasMysteryPowerUp: false,
      };
    }
    if (b.effect === 'BURN') {
      const nextRemaining = (b.burnTurnsRemaining ?? BURN_MAX_TURNS) - 1;
      if (nextRemaining <= 0) {
        extinguishedCount++;
        return { ...b, effect: null, burnTurnsRemaining: null };
      }
      return { ...b, effect: 'BURN' as const, burnTurnsRemaining: nextRemaining };
    }
    return b;
  });

  return {
    blocks: nextBlocks,
    extinguishedCount,
  };
}

export function clearAllPowerUpsOnBlocks(blocks: BlockState[]): BlockState[] {
  return blocks.map((b) => ({
    ...b,
    hasMysteryPowerUp: false,
    effect: null,
    burnTurnsRemaining: null,
    isHeavy: false,
    isGlued: false,
    gluedToBlockIds: [],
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
      Math.abs(x) > 2.65 ||
      Math.abs(z) > 2.65 ||
      y < Math.max(0.15, expectedFlatY - 1.2) ||
      y > expectedFlatY + 1.5;

    if (isUnsafe) {
      unsafeCount++;
    }
    return isUnsafe;
  });

  if (unsafeCount > 1 && fallbackSafeBlocks.length > 0) {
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

export function isBlockSelectable(
  blocks: BlockState[],
  blockId: number,
  bottomFiveOnly = false,
  zoneCall: ZoneCallTarget | null = null
): boolean {
  const target = blocks.find((b) => b.id === blockId);
  if (!target || target.isRemoved || target.isGlued) {
    return false;
  }

  const { highestLayer, countInHighest } = getHighestOccupiedLayer(blocks);
  const maxLegalLayer =
    countInHighest < BLOCKS_PER_LAYER ? highestLayer - 2 : highestLayer - 1;
  if (target.layer > maxLegalLayer) {
    return false;
  }

  if (bottomFiveOnly) {
    const hasSelectableBottomFive = blocks.some(
      (b) => !b.isRemoved && !b.isGlued && b.layer <= 4 && b.layer <= maxLegalLayer
    );
    if (hasSelectableBottomFive) {
      return target.layer <= 4;
    }
  }

  if (zoneCall) {
    const range = getZoneCallLayerRange(blocks, zoneCall);
    const hasSelectableInZone = blocks.some(
      (b) =>
        !b.isRemoved &&
        !b.isGlued &&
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
  bottomFiveOnly = false,
  zoneCall: ZoneCallTarget | null = null
): BlockState | null {
  const layerCounts = new Map<number, number>();
  const layerHasCenter = new Map<number, boolean>();
  for (const b of blocks) {
    if (b.isRemoved) continue;
    layerCounts.set(b.layer, (layerCounts.get(b.layer) ?? 0) + 1);
    if (b.slot === 1) layerHasCenter.set(b.layer, true);
  }

  let bestBlock: BlockState | null = null;
  let bestScore = -Infinity;

  for (const b of blocks) {
    if (!isBlockSelectable(blocks, b.id, bottomFiveOnly, zoneCall)) continue;
    const count = layerCounts.get(b.layer) ?? 1;
    let score = 0;

    if (count >= 3) {
      score += 120;
      // Center block in a full 3-block layer leaves symmetric twin outer supports
      if (b.slot === 1) score += 28;
      else score += 10;
    } else if (count === 2) {
      // Removing the edge block when center exists is safer than removing center
      if (layerHasCenter.get(b.layer) && b.slot !== 1) score += 45;
      else if (b.slot === 1) score += 12;
      else score += 8;
    } else {
      // Single-block layer is extremely risky — last resort only
      score -= 100;
    }

    // Higher legal layers have less tower weight pressing down (physically looser)
    score += b.layer * 1.6;
    if (b.isHeavy) score -= 55;
    if (b.effect === 'BURN') score -= 25;
    if (b.effect === 'ICE') score -= 18;
    if (b.isBouncy) score -= 12;
    if (b.hasMysteryPowerUp) score += 4;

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
  roundNumber: number;
  roundsSurvived: number;
  peakLayers: number;
  wheelSpinNonce: number;
  nowMs: number;
}): {
  blocks: BlockState[];
  mirageBlocks: MirageBlockState[];
  groupEffort: GroupEffortState;
  announcements: string[];
} {
  const {
    players,
    existingMirages,
    roundNumber,
    roundsSurvived,
    wheelSpinNonce,
    nowMs,
  } = params;

  let nextBlocks = params.blocks.map((b) => ({ ...b }));
  const nextMirages: MirageBlockState[] = existingMirages.map((m) => ({ ...m }));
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
    }
  }

  return {
    blocks: nextBlocks,
    mirageBlocks: nextMirages,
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
