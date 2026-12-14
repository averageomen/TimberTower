import {
  extractPullFeatures,
  getActiveBotModel,
  scorePullFeatures,
} from './botLearning';
import {
  BlockState,
  BLOCK_HEIGHT,
  BotDifficulty,
  findEmptyGapSlot,
  getActiveMirageBlocks,
  getHighestOccupiedLayer,
  getSelectableRowCallLayers,
  isBlockSelectable,
  Player,
  PowerUpType,
  Quat,
  RoomState,
  ShimWedgeState,
  SUPER_UPGRADE_MAP,
  Vec3,
  ZoneCallTarget,
} from '../types';

/** Tunable per-difficulty personality for the local AI bot. */
export interface BotProfile {
  /** Thinking time before touching the tower (ms). */
  thinkMinMs: number;
  thinkMaxMs: number;
  /** Pull speed along the block axis (units / sec). */
  pullSpeed: number;
  /** Max upper-tower displacement tolerated while probing a block (units). 0 = no probing. */
  probeTolerance: number;
  /** How many probe attempts before committing to the best remaining block. */
  maxProbes: number;
  /** Picks randomly among the top-N ranked blocks (1 = always the best). */
  pullChoiceSpread: number;
  /** Picks randomly among the top-N placement spots. */
  placeChoiceSpread: number;
  /** Chance to use a "good right now" ability instead of holding it. */
  abilityUseChance: number;
  /** Random scoring noise added to each candidate block (imperfect judgment). */
  judgmentNoise: number;
}

export const BOT_PROFILES: Record<BotDifficulty, BotProfile> = {
  EASY: {
    thinkMinMs: 1500,
    thinkMaxMs: 2600,
    pullSpeed: 1.75,
    probeTolerance: 0,
    maxProbes: 0,
    pullChoiceSpread: 6,
    placeChoiceSpread: 3,
    abilityUseChance: 0.55,
    judgmentNoise: 55,
  },
  NORMAL: {
    thinkMinMs: 1100,
    thinkMaxMs: 2000,
    pullSpeed: 1.35,
    probeTolerance: 0.075,
    maxProbes: 2,
    pullChoiceSpread: 2,
    placeChoiceSpread: 2,
    abilityUseChance: 0.8,
    judgmentNoise: 18,
  },
  HARD: {
    thinkMinMs: 800,
    thinkMaxMs: 1500,
    pullSpeed: 1.15,
    probeTolerance: 0.04,
    maxProbes: 4,
    pullChoiceSpread: 1,
    placeChoiceSpread: 1,
    abilityUseChance: 0.95,
    judgmentNoise: 4,
  },
};

export const BOT_NAMES: Record<BotDifficulty, string> = {
  EASY: '🤖 Rookie Bot',
  NORMAL: '🤖 Timber Bot',
  HARD: '🤖 Grandmaster Bot',
};

export function getBotProfile(difficulty?: BotDifficulty | null): BotProfile {
  return BOT_PROFILES[difficulty ?? 'NORMAL'];
}

/** Learned + structural "how safe is this block to pull" score (higher = safer). */
export function scoreBlockSafety(
  blocks: readonly BlockState[],
  b: BlockState,
  wantsMysteryPowerUp = false
): number {
  const features = extractPullFeatures(blocks, b, wantsMysteryPowerUp);
  return scorePullFeatures(features, getActiveBotModel().pullWeights);
}

/** Ranks every legal block for the bot's pull (best first), with difficulty-based judgment noise. */
export function rankBotPullCandidates(
  blocks: readonly BlockState[],
  zoneCall: ZoneCallTarget | null,
  rowCall: number | null,
  difficulty: BotDifficulty,
  exclude?: ReadonlySet<number>,
  pingedBlockId?: number | null,
  wantsMysteryPowerUp = false
): number[] {
  const profile = getBotProfile(difficulty);
  const list = [...blocks];
  const scored: Array<{ id: number; score: number }> = [];
  for (const b of list) {
    if (exclude?.has(b.id)) continue;
    if (!isBlockSelectable(list, b.id, zoneCall, rowCall)) continue;
    let score =
      scoreBlockSafety(list, b, wantsMysteryPowerUp) +
      (Math.random() - 0.5) * profile.judgmentNoise;
    if (pingedBlockId === b.id) score += 500;
    scored.push({ id: b.id, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const ids = scored.map((s) => s.id);
  if (profile.pullChoiceSpread > 1 && ids.length > 1 && pingedBlockId == null) {
    const spread = Math.min(profile.pullChoiceSpread, ids.length);
    const pickIdx = Math.floor(Math.random() * spread);
    const [picked] = ids.splice(pickIdx, 1);
    ids.unshift(picked);
  }
  return ids;
}

export interface TowerRisk {
  highestLayer: number;
  singleBlockLayers: number;
  shakyTwoBlockLayers: number;
  missingBlocks: number;
  /** 0 (pristine) .. ~1+ (very risky) */
  risk: number;
}

export function assessTowerRisk(blocks: readonly BlockState[]): TowerRisk {
  const list = [...blocks];
  const { highestLayer } = getHighestOccupiedLayer(list);
  let singleBlockLayers = 0;
  let shakyTwoBlockLayers = 0;
  let missingBlocks = 0;
  for (let layer = 0; layer < highestLayer; layer++) {
    const inLayer = list.filter((b) => !b.isRemoved && b.layer === layer);
    missingBlocks += Math.max(0, 3 - inLayer.length);
    if (inLayer.length === 1) singleBlockLayers++;
    else if (inLayer.length === 2 && !inLayer.some((b) => b.slot === 1)) shakyTwoBlockLayers++;
  }
  const risk =
    singleBlockLayers * 0.22 +
    shakyTwoBlockLayers * 0.08 +
    Math.max(0, highestLayer - 18) * 0.045 +
    missingBlocks * 0.012;
  return { highestLayer, singleBlockLayers, shakyTwoBlockLayers, missingBlocks, risk };
}

/** Zone Call: lock the opponent into the third with the fewest comfortable pulls. */
export function chooseBotZoneCall(blocks: readonly BlockState[]): ZoneCallTarget {
  const list = [...blocks];
  const zones: ZoneCallTarget[] = ['BOTTOM', 'MIDDLE', 'TOP'];
  let best: ZoneCallTarget = 'BOTTOM';
  let bestEase = Infinity;
  for (const z of zones) {
    let ease = 0;
    for (const b of list) {
      if (!isBlockSelectable(list, b.id, z, null)) continue;
      ease += Math.max(0, scoreBlockSafety(list, b));
    }
    // Lower layers carry more weight -> slightly harder to pull
    if (z === 'BOTTOM') ease *= 0.85;
    if (ease < bestEase) {
      bestEase = ease;
      best = z;
    }
  }
  return best;
}

/** Row Call: pick the inner row that is nastiest to pull from. */
export function chooseBotRowCall(blocks: readonly BlockState[]): number | null {
  const list = [...blocks];
  const rows = getSelectableRowCallLayers(list);
  if (rows.length === 0) return null;
  let bestRow = rows[0];
  let bestNastiness = -Infinity;
  for (const row of rows) {
    const inRow = list.filter((b) => !b.isRemoved && b.layer === row);
    const hasCenter = inRow.some((b) => b.slot === 1);
    let nasty = 0;
    if (inRow.length === 1) nasty = 100;
    else if (inRow.length === 2 && !hasCenter) nasty = 80;
    else if (inRow.length === 2) nasty = 35;
    else nasty = 10;
    nasty += (20 - row) * 0.6 + Math.random() * 3;
    if (nasty > bestNastiness) {
      bestNastiness = nasty;
      bestRow = row;
    }
  }
  return bestRow;
}

/** Ice: freeze the opponent's comfiest pulls. */
export function chooseBotIceTargets(blocks: readonly BlockState[], count = 3): number[] {
  const list = [...blocks];
  return list
    .filter(
      (b) =>
        isBlockSelectable(list, b.id, null, null) &&
        b.effect !== 'ICE' &&
        (b.heavenlyTurnsRemaining ?? 0) <= 0
    )
    .map((b) => ({ id: b.id, s: scoreBlockSafety(list, b) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, count)
    .map((x) => x.id);
}

/** Smite: vaporize the opponent's safest pull — but only one that can't topple the tower. */
export function chooseBotSmiteTarget(blocks: readonly BlockState[]): number | null {
  const list = [...blocks];
  const candidates = list
    .filter((b) => isBlockSelectable(list, b.id, null, null))
    .filter((b) => list.filter((o) => !o.isRemoved && o.layer === b.layer).length >= 3)
    .map((b) => ({ id: b.id, s: scoreBlockSafety(list, b) }))
    .sort((a, b) => b.s - a.s);
  return candidates[0]?.id ?? null;
}

export type BotAbilityDecision = {
  powerUp: PowerUpType;
  blockId?: number;
  zoneCall?: ZoneCallTarget;
  rowCall?: number;
  iceBlockIds?: number[];
  standoffTargetId?: string;
  shimWedge?: Omit<ShimWedgeState, 'id'>;
};

/** Picks a block in a thinned-out lower/mid layer to stabilize with a wooden Shim wedge. */
function chooseBotShimWedge(blocks: readonly BlockState[]): Omit<ShimWedgeState, 'id'> | null {
  const list = [...blocks];
  const { highestLayer } = getHighestOccupiedLayer(list);
  const candidates = list.filter((b) => !b.isRemoved && b.layer >= 1 && b.layer < highestLayer);
  if (candidates.length === 0) return null;
  // Prefer a block sitting in a 1- or 2-block layer
  let chosen = candidates[0];
  let bestScore = -Infinity;
  for (const b of candidates) {
    const rowCount = list.filter((o) => !o.isRemoved && o.layer === b.layer).length;
    const score = (rowCount === 1 ? 60 : rowCount === 2 ? 35 : 8) + Math.random() * 6;
    if (score > bestScore) {
      bestScore = score;
      chosen = b;
    }
  }
  const dx = chosen.position[0] || 1;
  const dz = chosen.position[2] || 0;
  const len = Math.hypot(dx, dz) || 1;
  const lx = dx / len;
  const lz = dz / len;
  const position: Vec3 = [
    chosen.position[0] + lx * 0.82,
    Math.max(0.09, chosen.position[1] - BLOCK_HEIGHT * 0.44),
    chosen.position[2] + lz * 0.82,
  ];
  const yaw = -Math.atan2(lz, lx);
  const half = yaw / 2;
  const quaternion: Quat = [0, Math.sin(half), 0, Math.cos(half)];
  return {
    blockId: chosen.id,
    layer: chosen.layer,
    position,
    quaternion,
  };
}

/**
 * Decides whether the bot should fire its held ability BEFORE pulling a block this turn.
 * Returns null to hold the ability.
 */
export function decideBotPrePullAbility(
  state: RoomState,
  difficulty: BotDifficulty
): BotAbilityDecision | null {
  const bot = state.players[state.currentTurnIndex];
  const pw = bot?.powerUp ?? null;
  if (!bot || !pw) return null;
  const profile = getBotProfile(difficulty);
  const learnedAb = getActiveBotModel().abilityWeights;
  const prefBoost = (learnedAb.powerUpPreference[pw] ?? 0) / 80; // -0.22 .. +0.30 probability adjustment
  const roll = () =>
    Math.random() < Math.max(0.2, Math.min(0.99, profile.abilityUseChance + prefBoost));
  const risk = assessTowerRisk(state.blocks);
  const opponents = state.players.filter((p, idx) => idx !== state.currentTurnIndex && !p.eliminated);
  const target = opponents.find((p) => !p.isBot) ?? opponents[0] ?? null;

  switch (pw) {
    // ---- Self-help before pulling ----
    case 'EASY_EXTRACT':
      return risk.risk > 0.15 || roll() ? { powerUp: pw } : null;
    case 'LOOSEST_PING':
    case 'PIECE_ON_HAND':
    case 'THE_RAPTURE':
    case 'SUPERGLUE':
      return roll() ? { powerUp: pw } : null;
    case 'SHIM': {
      const wedge = risk.risk >= 0.08 ? chooseBotShimWedge(state.blocks) : null;
      return wedge && roll() ? { powerUp: pw, blockId: wedge.blockId, shimWedge: wedge } : null;
    }
    case 'DIVINE_INTERVENTION':
    case 'DIVINE_PROTECTION':
      // Arm protection using trained risk threshold
      return risk.risk >=
        (difficulty === 'EASY'
          ? Math.max(0.14, learnedAb.divineMinRisk - 0.08)
          : learnedAb.divineMinRisk) ||
        Boolean(state.activeTurnSpeedrunWager) ||
        Boolean(state.activeTurnTungstenBlock) ||
        (state.pullsRemainingThisTurn ?? 1) >= 2
        ? { powerUp: pw }
        : null;
    case 'LAW_AND_ORDER':
      return risk.risk >= learnedAb.lawAndOrderMinRisk || state.blocksMovedCount >= 5
        ? { powerUp: pw }
        : null;
    case 'PERFECT_ALIGNMENT':
      return risk.missingBlocks >= 4 || risk.risk >= learnedAb.lawAndOrderMinRisk
        ? { powerUp: pw }
        : null;

    // ---- Offense armed for the next player ----
    case 'BURNING_HAND':
    case 'INFERNO':
    case 'LEAD_BLOCK':
    case 'TUNGSTEN_BLOCK':
    case 'SHOT_CLOCK':
    case 'SMOKE_SCREEN':
      return roll() ? { powerUp: pw } : null;
    case 'DOUBLE_PULL':
      return risk.risk >= learnedAb.doublePullMinRisk ||
        state.blocksMovedCount >= 2 ||
        difficulty === 'EASY'
        ? { powerUp: pw }
        : null;
    case 'SPEEDRUN_WAGER':
      return risk.risk <= learnedAb.speedrunMaxRisk &&
        (state.pullsRemainingThisTurn ?? 1) === 1 &&
        roll()
        ? { powerUp: pw }
        : null;
    case 'MIRAGE_BLOCK':
    case 'MIRAGE_HELL': {
      const gap = findEmptyGapSlot([...state.blocks], getActiveMirageBlocks(state));
      return (gap || (pw === 'MIRAGE_HELL' && state.blocksMovedCount >= 2)) && roll()
        ? { powerUp: pw }
        : null;
    }
    case 'ZONE_CALL':
      return roll() ? { powerUp: pw, zoneCall: chooseBotZoneCall(state.blocks) } : null;
    case 'ROW_CALL': {
      const row = chooseBotRowCall(state.blocks);
      return row !== null && roll() ? { powerUp: pw, rowCall: row } : null;
    }
    case 'ICE_BLOCK': {
      const ids = chooseBotIceTargets(state.blocks);
      return ids.length > 0 && roll() ? { powerUp: pw, iceBlockIds: ids } : null;
    }
    case 'SMITE': {
      const id = chooseBotSmiteTarget(state.blocks);
      return id !== null && risk.risk < 0.5 && roll() ? { powerUp: pw, blockId: id } : null;
    }
    case 'SUPER_SMITE': {
      // Chain lightning hits random blocks -> only gamble on a healthy tower
      const id = chooseBotSmiteTarget(state.blocks);
      return id !== null && risk.singleBlockLayers === 0 && risk.risk < 0.2 && roll()
        ? { powerUp: pw, blockId: id }
        : null;
    }
    case 'KARATE_FLICK': {
      const ranked = rankBotPullCandidates(state.blocks, state.activeTurnZoneCall ?? null, state.activeTurnRowCall ?? null, 'HARD');
      return ranked[0] !== undefined && roll() ? { powerUp: pw, blockId: ranked[0] } : null;
    }
    case 'STANDOFF':
      return target && roll() ? { powerUp: pw, standoffTargetId: target.id } : null;

    // Post-commit / off-turn / unsupported -> hold for now
    default:
      return null;
  }
}

/** Decides whether to fire an ability AFTER the bot has committed to a pulled block. */
export function decideBotPostCommitAbility(
  state: RoomState,
  difficulty: BotDifficulty
): BotAbilityDecision | null {
  const bot = state.players[state.currentTurnIndex];
  const pw = bot?.powerUp ?? null;
  if (!bot || !pw || state.activeBlockId === null) return null;
  const profile = getBotProfile(difficulty);
  const roll = () => Math.random() < profile.abilityUseChance;
  switch (pw) {
    case 'THIS_AINT_MINE': {
      const others = state.players.filter((p, idx) => idx !== state.currentTurnIndex && !p.eliminated);
      return others.length > 0 && roll() ? { powerUp: pw, blockId: state.activeBlockId } : null;
    }
    case 'BLINK_PLACE':
      return assessTowerRisk(state.blocks).risk > 0.1 || roll() ? { powerUp: pw } : null;
    case 'BOUNCY_CASTLE':
      // Don't arm Bouncy Castle on pull 1 of a Double Pull (avoid bouncing our own 2nd block!)
      return (state.pullsRemainingThisTurn ?? 1) <= 1 && roll() ? { powerUp: pw } : null;
    case 'SUPERGLUE':
      return !state.superglueArmed && roll() ? { powerUp: pw } : null;
    default:
      return null;
  }
}

/**
 * Decides whether the bot should ambush the human player DURING the human's turn
 * with an off-turn reactive ability (Baby Oil, Diddy Party, Disco Fever, Pigeon/Eagle Landing, Smite).
 */
export function decideBotOffTurnAbility(
  state: RoomState,
  botPlayer: Player,
  difficulty: BotDifficulty,
  turnElapsedMs: number
): BotAbilityDecision | null {
  const pw = botPlayer.powerUp ?? null;
  if (!pw || state.status !== 'PLAYING') return null;
  const activePlayer = state.players[state.currentTurnIndex];
  if (!activePlayer || activePlayer.id === botPlayer.id || activePlayer.isBot) return null;

  const profile = getBotProfile(difficulty);
  const humanGrabbedBlock = state.activeBlockId !== null;

  switch (pw) {
    case 'BABY_OIL':
    case 'DIDDY_PARTY':
      if (state.babyOilPuddle) return null;
      if (humanGrabbedBlock || turnElapsedMs >= 2100) {
        return Math.random() < Math.max(0.75, profile.abilityUseChance) ? { powerUp: pw } : null;
      }
      return null;

    case 'DISCO_FEVER':
      if (state.discoFever) return null;
      if (humanGrabbedBlock || turnElapsedMs >= 2400) {
        return Math.random() < profile.abilityUseChance ? { powerUp: pw } : null;
      }
      return null;

    case 'PIGEON_LANDING':
    case 'EAGLE_LANDING':
      if (state.pigeonLanding) return null;
      if (turnElapsedMs >= 1900) {
        return Math.random() < profile.abilityUseChance ? { powerUp: pw } : null;
      }
      return null;

    case 'SMITE':
    case 'SUPER_SMITE': {
      // Ambush mid-turn before they lock a block by vaporizing a safe 3-block-row piece
      if (humanGrabbedBlock || turnElapsedMs < 2500) return null;
      const risk = assessTowerRisk(state.blocks);
      if (pw === 'SUPER_SMITE' && (risk.singleBlockLayers > 0 || risk.risk >= 0.24)) return null;
      const targetId = chooseBotSmiteTarget(state.blocks);
      if (targetId !== null && Math.random() < profile.abilityUseChance * 0.65) {
        return { powerUp: pw, blockId: targetId };
      }
      return null;
    }

    default:
      return null;
  }
}

/** Emergency Return Receipt trigger if the bot's committed block is burning out or stuck. */
export function shouldBotUseReturnReceipt(
  state: RoomState,
  pullStuckMs: number,
  nowMs: number
): boolean {
  const bot = state.players[state.currentTurnIndex];
  if (!bot || bot.powerUp !== 'RETURN_RECEIPT' || state.activeBlockId === null) return false;
  if (state.burningBlock && state.burningBlock.blockId === state.activeBlockId) {
    const remBurn =
      state.burningBlock.startedAt + state.burningBlock.durationMs - nowMs;
    if (remBurn <= 2800) return true;
  }
  return pullStuckMs >= 4200;
}

/** Smart power-up selection when the AI Bot wins a GunJenga Standoff (weighted by learned match win-rates)! */
export function chooseSmartBotGunJengaReward(
  winnerCurrentPowerUp: PowerUpType | null,
  difficulty: BotDifficulty
): PowerUpType {
  if (winnerCurrentPowerUp && SUPER_UPGRADE_MAP[winnerCurrentPowerUp]) {
    if (difficulty !== 'EASY' || Math.random() < 0.65) {
      return SUPER_UPGRADE_MAP[winnerCurrentPowerUp]!;
    }
  }
  const prefs = getActiveBotModel().abilityWeights.powerUpPreference;
  const topPicks: PowerUpType[] = [
    'THE_RAPTURE',
    'PIECE_ON_HAND',
    'THIS_AINT_MINE',
    'BURNING_HAND',
    'ZONE_CALL',
    'MIRAGE_BLOCK',
    'BABY_OIL',
    'PIGEON_LANDING',
    'SMITE',
    'LAW_AND_ORDER',
    'KARATE_FLICK',
    'DOUBLE_PULL',
    'LEAD_BLOCK',
  ];
  const scored = topPicks
    .map((p) => ({ p, s: 10 + (prefs[p] ?? 0) + Math.random() * 5 }))
    .sort((a, b) => b.s - a.s);
  return scored[0]?.p ?? 'EASY_EXTRACT';
}
