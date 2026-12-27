import {
  BotArchetype,
  extractPullFeatures,
  getActiveBotModel,
  scorePullFeatures,
} from './botLearning';
import {
  getAdaptiveCounterProfile,
  getAdaptiveSession,
} from './adaptiveSession';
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
    pullSpeed: 1.6,
    probeTolerance: 0.15,
    maxProbes: 1,
    pullChoiceSpread: 6,
    placeChoiceSpread: 3,
    abilityUseChance: 0.55,
    judgmentNoise: 55,
  },
  NORMAL: {
    thinkMinMs: 1050,
    thinkMaxMs: 1850,
    pullSpeed: 1.3,
    probeTolerance: 0.11,
    maxProbes: 2,
    pullChoiceSpread: 2,
    placeChoiceSpread: 2,
    abilityUseChance: 0.82,
    judgmentNoise: 18,
  },
  HARD: {
    thinkMinMs: 750,
    thinkMaxMs: 1400,
    pullSpeed: 1.15,
    probeTolerance: 0.095,
    maxProbes: 2,
    pullChoiceSpread: 1,
    placeChoiceSpread: 1,
    abilityUseChance: 0.95,
    judgmentNoise: 4,
  },
  ADAPTIVE: {
    thinkMinMs: 650,
    thinkMaxMs: 1200,
    pullSpeed: 1.15,
    probeTolerance: 0.09,
    maxProbes: 2,
    pullChoiceSpread: 1,
    placeChoiceSpread: 1,
    abilityUseChance: 0.98,
    judgmentNoise: 3,
  },
};

export const BOT_NAMES: Record<BotDifficulty, string> = {
  EASY: '🤖 Rookie Bot',
  NORMAL: '🤖 Timber Bot',
  HARD: '🤖 Grandmaster Bot',
  ADAPTIVE: '🧠 Adaptive AI',
};

export const ALL_BOT_ARCHETYPES: readonly BotArchetype[] = [
  'ARCHITECT',
  'TRICKSTER',
  'GAMBLER',
  'SNIPER',
];

/** Picks a fresh playstyle archetype so every match plays differently. */
export function pickRandomBotArchetype(exclude?: BotArchetype | null): BotArchetype {
  const pool = exclude
    ? ALL_BOT_ARCHETYPES.filter((a) => a !== exclude)
    : [...ALL_BOT_ARCHETYPES];
  return pool[Math.floor(Math.random() * pool.length)] ?? 'SNIPER';
}

/**
 * Computes a dynamic 0..1 risk appetite based on archetype + live match pressure.
 * High risk appetite encourages bold pulls, traps, and high-stakes ability gambles.
 */
export function computeDynamicRiskAppetite(
  state: RoomState,
  botPlayer: Player | undefined,
  archetype: BotArchetype = 'SNIPER'
): number {
  let base =
    archetype === 'ARCHITECT'
      ? 0.25
      : archetype === 'SNIPER'
        ? 0.44
        : archetype === 'TRICKSTER'
          ? 0.6
          : 0.78; // GAMBLER

  const opponents = state.players.filter((p) => p.id !== botPlayer?.id && !p.eliminated);
  const opponentHasPowerUp = opponents.some((p) => Boolean(p.powerUp));
  if (opponentHasPowerUp && !botPlayer?.powerUp) base += 0.16;

  if (
    (state.pullsRemainingThisTurn ?? 1) >= 2 ||
    state.activeTurnSpeedrunWager ||
    state.activeTurnTungstenBlock
  ) {
    base += 0.12;
  }

  if (state.blocksMovedCount >= 12) base += 0.08;

  if (
    state.divineIntervention ||
    botPlayer?.powerUp === 'DIVINE_INTERVENTION' ||
    botPlayer?.powerUp === 'DIVINE_PROTECTION'
  ) {
    base += 0.22;
  }

  return Math.max(0.1, Math.min(0.96, base));
}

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

/** Ranks every legal block for the bot's pull (best first), with archetype variety & dynamic risk-taking. */
export function rankBotPullCandidates(
  blocks: readonly BlockState[],
  zoneCall: ZoneCallTarget | null,
  rowCall: number | number[] | null,
  difficulty: BotDifficulty,
  exclude?: ReadonlySet<number>,
  pingedBlockId?: number | null,
  wantsMysteryPowerUp = false,
  archetype: BotArchetype = 'SNIPER',
  riskAppetite = 0.45
): number[] {
  const profile = getBotProfile(difficulty);
  const list = [...blocks];
  const { highestLayer } = getHighestOccupiedLayer(list);
  const scored: Array<{ id: number; score: number }> = [];

  // Safe organic variety noise so openings & mid-games vary naturally every match
  const varietyNoise =
    difficulty === 'HARD' || difficulty === 'ADAPTIVE' ? 14 : difficulty === 'NORMAL' ? 24 : 52;
  const isAdaptive = difficulty === 'ADAPTIVE';
  const adaptProfile = isAdaptive ? getAdaptiveCounterProfile() : null;
  const adaptSess = isAdaptive ? getAdaptiveSession() : null;

  for (const b of list) {
    if (exclude?.has(b.id)) continue;
    if (!isBlockSelectable(list, b.id, zoneCall, rowCall)) continue;

    const inLayer = list.filter((o) => !o.isRemoved && o.layer === b.layer);
    const layerRatio = highestLayer > 0 ? b.layer / highestLayer : 0.5;
    let score =
      scoreBlockSafety(list, b, wantsMysteryPowerUp) +
      (Math.random() - 0.5) * Math.max(profile.judgmentNoise, varietyNoise);

    // Strongly avoid pulling from the wobbly top crown (1-3 layers below highestLayer) where
    // lightly-loaded / loose top bricks rest on top and get dragged/flung off by sliding friction!
    // Telemetry across 726 bot moves: mid_6_11 has 8.6% fail vs high_12_15 25.8% and crown_16+ 47.9%!
    const distFromTop = highestLayer - b.layer;
    if (highestLayer >= 6) {
      if (distFromTop <= 2) score -= 135;
      else if (distFromTop === 3 && highestLayer >= 8) score -= 55;
      else if (distFromTop === 4 && highestLayer >= 10) score -= 22;
      if (highestLayer >= 12) {
        if (b.layer >= 4 && b.layer <= 11) score += 22;
        else if (b.layer >= 12 && distFromTop >= 4) score -= 14;
      }
    }

    // Archetype & calculated risk-taking adjustments (mid-tower 0.25..0.78 has 90%+ survival!)
    if (archetype === 'ARCHITECT') {
      if (layerRatio >= 0.35 && layerRatio <= 0.78) score += 12;
      if (inLayer.length === 3 && b.slot === 1) score += 10;
    } else if (archetype === 'TRICKSTER') {
      if (b.hasMysteryPowerUp) score += 28;
      if (inLayer.length === 3 && b.slot !== 1) score += 14; // Leaves an asymmetric 2-block row trap
      if (layerRatio >= 0.26 && layerRatio <= 0.72) score += 11;
    } else if (archetype === 'GAMBLER') {
      if (b.hasMysteryPowerUp) score += 24;
      if (layerRatio >= 0.2 && layerRatio <= 0.65) score += 14 * riskAppetite;
      if (inLayer.length === 2 && inLayer.some((o) => o.slot === 1) && b.slot !== 1) {
        score += 24 * riskAppetite;
      }
      if (inLayer.length === 3 && b.slot === 1) score += 12 * riskAppetite;
    } else {
      // SNIPER: surgical mid-tower traps that thin rows for the opponent
      if (layerRatio >= 0.25 && layerRatio <= 0.7) score += 12;
      if (inLayer.length === 3 && b.slot === 1) score += 16 * riskAppetite;
    }

    // Grandmaster Trap-Setting: on NORMAL/HARD, prefer safe mid-tower 3-block pulls that leave
    // nastier 2-block rows for the next player!
    if (difficulty !== 'EASY' && inLayer.length === 3 && layerRatio >= 0.22 && layerRatio <= 0.72) {
      score += b.slot === 1 ? 9 : 5;
    }

    // Structural load-bearing check: avoid pulling blocks that directly support thin/fragile upper layers
    // or loose top bricks (which get dragged/flung off the tower by friction!)
    const aboveLayer = list.filter((o) => !o.isRemoved && o.layer === b.layer + 1);
    const above2Layer = list.filter((o) => !o.isRemoved && o.layer === b.layer + 2);
    const belowLayer =
      b.layer > 0 ? list.filter((o) => !o.isRemoved && o.layer === b.layer - 1) : [];
    const supportsFragileUpper = aboveLayer.length === 1;
    if (supportsFragileUpper) {
      // Single loose pillar resting directly on this row -> pulling here drags or flings the upper brick
      score -= b.slot === 1 ? 140 : 95;
    } else if (aboveLayer.length === 2 && !aboveLayer.some((o) => o.slot === 1)) {
      // Two outer bricks resting on this row without center support -> risky friction & torque
      score -= 52;
    } else if (aboveLayer.length === 2 && distFromTop <= 4) {
      // Two lightly-loaded bricks near the top -> easily dragged off when pulling underneath
      score -= 65;
    }
    if (above2Layer.length === 1) {
      score -= 45;
    }
    if (b.layer > 0 && belowLayer.length === 1) {
      // Directly above a 1-block fulcrum -> pulling here twists the pivot!
      score -= 68;
    }

    // Active Power-Up Hunter: when a '?' mystery block sits on a structurally safe, non-load-bearing row,
    // strongly prioritize grabbing it like a real human player!
    if (b.hasMysteryPowerUp) {
      const isStructurallySafeRow =
        !supportsFragileUpper &&
        (highestLayer < 6 || distFromTop >= 3) &&
        (inLayer.length >= 3 ||
          (inLayer.length === 2 && inLayer.some((o) => o.slot === 1) && b.slot !== 1));
      if (isStructurallySafeRow) {
        if (wantsMysteryPowerUp) {
          score += difficulty === 'EASY' ? 48 : 88;
        } else {
          // Strongly deny '?' blocks from opponents on HARD/ADAPTIVE so they can't get comeback abilities
          score +=
            difficulty === 'ADAPTIVE'
              ? 36 + Math.round((adaptProfile?.mysteryDenyUrgency ?? 0) * 52)
              : difficulty === 'HARD'
                ? 36
                : 24;
        }
      }
    }

    // Adaptive AI Session Counter-Play:
    // - Uses live block looseness memory, tower lean direction, and human habit counter-traps!
    if (isAdaptive && adaptProfile && adaptSess) {
      if (adaptSess.knownLooseBlockIds.has(b.id)) score += 95;
      if (adaptSess.knownTightBlockIds.has(b.id)) score -= 130;

      // Tower angle awareness: when leaning, avoid pulling bricks crushed on the leaning side
      // and prefer pulling unloaded bricks on the opposite side!
      if (adaptProfile.towerLeanDeg >= 2.0) {
        const tiltDot = b.position[0] * adaptProfile.towerTiltX + b.position[2] * adaptProfile.towerTiltZ;
        if (tiltDot > 0.25) {
          score -= Math.min(45, adaptProfile.towerLeanDeg * 6);
        } else if (tiltDot < -0.25) {
          score += Math.min(22, adaptProfile.towerLeanDeg * 3.5);
        }
      }

      // If humans strongly favor center pulls, strip center blocks early to push them out of their comfort zone!
      if (adaptProfile.humansFavorCenter && inLayer.length === 3 && b.slot === 1) {
        score += 14 + Math.round(adaptProfile.playerSkillThreat * 16);
      }

      // Live skill escalation: as the player proves stronger, sharpen mid-tower trap-setting!
      if (adaptProfile.playerSkillThreat >= 0.35 && inLayer.length === 3 && layerRatio >= 0.22 && layerRatio <= 0.72) {
        score += Math.round(adaptProfile.playerSkillThreat * 14);
      }
    }

    // Dynamic risk boost when trailing / holding Divine safety net
    if (riskAppetite >= 0.68 && inLayer.length === 2 && inLayer.some((o) => o.slot === 1) && b.slot !== 1) {
      score += 18 * (riskAppetite - 0.5);
    }

    if (pingedBlockId === b.id) score += 500;
    scored.push({ id: b.id, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const ids = scored.map((s) => s.id);

  if (ids.length > 1 && pingedBlockId == null) {
    // Pick among the top equally-safe band so even HARD bots never repeat identical openings
    const topScore = scored[0].score;
    const safeBandTolerance = difficulty === 'HARD' ? 18 : difficulty === 'NORMAL' ? 28 : 55;
    let safeBandCount = 1;
    for (let i = 1; i < Math.min(ids.length, Math.max(3, profile.pullChoiceSpread)); i++) {
      if (topScore - scored[i].score <= safeBandTolerance) safeBandCount++;
      else break;
    }
    const spread = Math.max(profile.pullChoiceSpread, safeBandCount);
    const effectiveSpread = Math.min(spread, ids.length);
    if (effectiveSpread > 1) {
      const pickIdx = Math.floor(Math.random() * effectiveSpread);
      const [picked] = ids.splice(pickIdx, 1);
      ids.unshift(picked);
    }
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

/** Zone Call: lock the opponent into the third with the fewest comfortable pulls (guided by learned & adaptive zone traps). */
export function chooseBotZoneCall(
  blocks: readonly BlockState[],
  difficulty: BotDifficulty = 'NORMAL'
): ZoneCallTarget {
  const list = [...blocks];
  const zones: ZoneCallTarget[] = ['BOTTOM', 'MIDDLE', 'TOP'];
  const learnedZoneProfile = getActiveBotModel().abilityWeights.abilityProfiles?.ZONE_CALL;
  const preferredLearnedZone =
    learnedZoneProfile && learnedZoneProfile.uses >= 3 ? learnedZoneProfile.bestZone : undefined;
  const adaptiveWeakZone =
    difficulty === 'ADAPTIVE' ? getAdaptiveCounterProfile().humanWeakestZone : null;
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
    if (preferredLearnedZone === z) ease *= 0.88;
    // Adaptive AI forces humans into the exact tower zone they avoid!
    if (adaptiveWeakZone === z) ease *= 0.72;
    // Small variety tie-break so it doesn't robotically call the exact same zone when equal
    ease *= 0.96 + Math.random() * 0.08;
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

/** Ice: freeze the opponent's comfiest pulls (Adaptive AI specifically freezes center/loose favorites!). */
export function chooseBotIceTargets(
  blocks: readonly BlockState[],
  count = 3,
  difficulty: BotDifficulty = 'NORMAL'
): number[] {
  const list = [...blocks];
  const isAdaptive = difficulty === 'ADAPTIVE';
  const adapt = isAdaptive ? getAdaptiveCounterProfile() : null;
  const adaptSess = isAdaptive ? getAdaptiveSession() : null;
  return list
    .filter(
      (b) =>
        isBlockSelectable(list, b.id, null, null) &&
        b.effect !== 'ICE' &&
        (b.heavenlyTurnsRemaining ?? 0) <= 0
    )
    .map((b) => {
      let s = scoreBlockSafety(list, b);
      if (isAdaptive && adapt && adaptSess) {
        if (adapt.humansFavorCenter && b.slot === 1) s += 35;
        if (adaptSess.knownLooseBlockIds.has(b.id)) s += 50;
      }
      return { id: b.id, s };
    })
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
 * Uses per-ability learned profiles, playstyle archetype, and dynamic risk appetite.
 * Returns null to hold the ability.
 */
export function decideBotPrePullAbility(
  state: RoomState,
  difficulty: BotDifficulty,
  archetype: BotArchetype = 'SNIPER',
  riskAppetite?: number
): BotAbilityDecision | null {
  const bot = state.players[state.currentTurnIndex];
  const pw = bot?.powerUp ?? null;
  if (!bot || !pw) return null;
  const profile = getBotProfile(difficulty);
  const learnedAb = getActiveBotModel().abilityWeights;
  const abProfile = learnedAb.abilityProfiles?.[pw];
  const effectiveRiskAppetite = riskAppetite ?? computeDynamicRiskAppetite(state, bot, archetype);
  const prefDelta = abProfile ? abProfile.usePriorityDelta : (learnedAb.powerUpPreference[pw] ?? 0);
  const prefBoost = prefDelta / 75; // -0.24 .. +0.32 probability adjustment
  const archetypeAggro = archetype === 'GAMBLER' ? 0.08 : archetype === 'TRICKSTER' ? 0.05 : 0;
  const roll = (extraBias = 0) =>
    Math.random() <
    Math.max(0.22, Math.min(0.99, profile.abilityUseChance + prefBoost + archetypeAggro + extraBias));
  const risk = assessTowerRisk(state.blocks);
  const opponents = state.players.filter((p, idx) => idx !== state.currentTurnIndex && !p.eliminated);
  const target = opponents.find((p) => !p.isBot) ?? opponents[0] ?? null;

  // Learned sweet-spot risk for this specific ability (if enough samples exist)
  const hasSweetSpot = Boolean(abProfile && abProfile.uses >= 3);
  const sweetSpotDelta = hasSweetSpot ? Math.abs(risk.risk - (abProfile!.sweetSpotRisk ?? 0.25)) : 0;
  const sweetSpotBonus = hasSweetSpot && sweetSpotDelta <= 0.14 ? 0.14 : 0;

  switch (pw) {
    // ---- Self-help before pulling ----
    case 'EASY_EXTRACT':
      return risk.risk > 0.14 || roll(sweetSpotBonus) ? { powerUp: pw } : null;
    case 'LOOSEST_PING':
    case 'PIECE_ON_HAND':
    case 'THE_RAPTURE':
    case 'SUPERGLUE':
      return roll(sweetSpotBonus) ? { powerUp: pw } : null;
    case 'SHIM': {
      const wedge = risk.risk >= 0.08 ? chooseBotShimWedge(state.blocks) : null;
      return wedge && roll(sweetSpotBonus) ? { powerUp: pw, blockId: wedge.blockId, shimWedge: wedge } : null;
    }
    case 'DIVINE_INTERVENTION':
    case 'DIVINE_PROTECTION': {
      const adaptDefenseBoost =
        difficulty === 'ADAPTIVE' ? getAdaptiveCounterProfile().antiOffenseUrgency * 0.08 : 0;
      const minRisk =
        difficulty === 'EASY'
          ? Math.max(0.14, learnedAb.divineMinRisk - 0.08)
          : hasSweetSpot
            ? Math.max(0.1, Math.min(learnedAb.divineMinRisk, abProfile!.sweetSpotRisk) - adaptDefenseBoost)
            : Math.max(0.1, Math.min(0.18, learnedAb.divineMinRisk) - adaptDefenseBoost);
      return risk.risk >= minRisk ||
        Boolean(state.activeTurnSpeedrunWager) ||
        Boolean(state.activeTurnTungstenBlock) ||
        Boolean(state.burningBlock) ||
        Boolean(state.babyOilPuddle) ||
        (state.pullsRemainingThisTurn ?? 1) >= 2
        ? { powerUp: pw }
        : null;
    }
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
      return roll(sweetSpotBonus) ? { powerUp: pw } : null;
    case 'DOUBLE_PULL':
      return risk.risk >= learnedAb.doublePullMinRisk ||
        state.blocksMovedCount >= 2 ||
        effectiveRiskAppetite >= 0.62 ||
        difficulty === 'EASY'
        ? { powerUp: pw }
        : null;
    case 'SPEEDRUN_WAGER': {
      // GAMBLER / high risk appetite will take calculated Speedrun Wager gambles!
      const wagerCeiling =
        learnedAb.speedrunMaxRisk + (effectiveRiskAppetite >= 0.68 ? 0.16 : 0);
      return risk.risk <= wagerCeiling &&
        (state.pullsRemainingThisTurn ?? 1) === 1 &&
        roll(sweetSpotBonus + (archetype === 'GAMBLER' ? 0.15 : 0))
        ? { powerUp: pw }
        : null;
    }
    case 'MIRAGE_BLOCK':
    case 'MIRAGE_HELL': {
      const gap = findEmptyGapSlot([...state.blocks], getActiveMirageBlocks(state));
      return (gap || (pw === 'MIRAGE_HELL' && state.blocksMovedCount >= 2)) && roll(sweetSpotBonus)
        ? { powerUp: pw }
        : null;
    }
    case 'ZONE_CALL':
      return roll(sweetSpotBonus)
        ? { powerUp: pw, zoneCall: chooseBotZoneCall(state.blocks, difficulty) }
        : null;
    case 'ROW_CALL': {
      const row = chooseBotRowCall(state.blocks);
      return row !== null && roll(sweetSpotBonus) ? { powerUp: pw, rowCall: row } : null;
    }
    case 'ICE_BLOCK': {
      const ids = chooseBotIceTargets(state.blocks, 3, difficulty);
      return ids.length > 0 && roll(sweetSpotBonus) ? { powerUp: pw, iceBlockIds: ids } : null;
    }
    case 'SMITE': {
      const id = chooseBotSmiteTarget(state.blocks);
      return id !== null && risk.risk < 0.55 && roll(sweetSpotBonus) ? { powerUp: pw, blockId: id } : null;
    }
    case 'SUPER_SMITE': {
      // Chain lightning hits random blocks -> healthy tower, or bold gamble when riskAppetite is high
      const id = chooseBotSmiteTarget(state.blocks);
      const maxSuperSmiteRisk = effectiveRiskAppetite >= 0.72 ? 0.32 : 0.2;
      return id !== null &&
        (risk.singleBlockLayers === 0 || effectiveRiskAppetite >= 0.78) &&
        risk.risk < maxSuperSmiteRisk &&
        roll(sweetSpotBonus)
        ? { powerUp: pw, blockId: id }
        : null;
    }
    case 'KARATE_FLICK': {
      const ranked = rankBotPullCandidates(
        state.blocks,
        state.activeTurnZoneCall ?? null,
        (state.activeTurnRowCalls && state.activeTurnRowCalls.length > 0
          ? state.activeTurnRowCalls
          : state.activeTurnRowCall) ?? null,
        'HARD',
        undefined,
        null,
        false,
        archetype,
        effectiveRiskAppetite
      );
      return ranked[0] !== undefined && roll(sweetSpotBonus) ? { powerUp: pw, blockId: ranked[0] } : null;
    }
    case 'STANDOFF': {
      // Factor in learned Standoff confidence & risk appetite!
      const standW = getActiveBotModel().standoffWeights;
      const duelConfidence = standW ? (standW.aggression - 0.5) * 0.3 : 0;
      return target && roll(sweetSpotBonus + duelConfidence + (effectiveRiskAppetite >= 0.65 ? 0.12 : 0))
        ? { powerUp: pw, standoffTargetId: target.id }
        : null;
    }
    case 'RACEOFF': {
      return roll(sweetSpotBonus + 0.18) ? { powerUp: pw } : null;
    }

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
  if (!activePlayer || activePlayer.id === botPlayer.id) return null;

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

/** Smart power-up selection when the AI Bot wins a GunJenga Standoff (weighted by learned per-ability profiles & variety)! */
export function chooseSmartBotGunJengaReward(
  winnerCurrentPowerUp: PowerUpType | null,
  difficulty: BotDifficulty
): PowerUpType {
  if (winnerCurrentPowerUp && SUPER_UPGRADE_MAP[winnerCurrentPowerUp]) {
    if (difficulty !== 'EASY' || Math.random() < 0.65) {
      return SUPER_UPGRADE_MAP[winnerCurrentPowerUp]!;
    }
  }
  const abW = getActiveBotModel().abilityWeights;
  const prefs = abW.powerUpPreference;
  const profiles = abW.abilityProfiles ?? {};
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
    .map((p) => {
      const prof = profiles[p];
      const learnedBoost = prof ? prof.usePriorityDelta + prof.trapRate * 14 : (prefs[p] ?? 0);
      return { p, s: 10 + learnedBoost + Math.random() * 11 };
    })
    .sort((a, b) => b.s - a.s);
  return scored[0]?.p ?? 'EASY_EXTRACT';
}
