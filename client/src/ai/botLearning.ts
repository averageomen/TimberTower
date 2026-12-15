import shippedWeightsJson from './trainedWeights.json';
import { supabaseMultiplayer } from '../network/supabaseClient';
import {
  BlockState,
  BotDifficulty,
  GamePresetMode,
  GameRulesMode,
  getHighestOccupiedLayer,
  PowerUpType,
  RoomState,
  ZoneCallTarget,
} from '../types';
import { APP_VERSION } from '../utils/updater';

const LOCAL_STORAGE_KEY = 'timberstack_ai_learning_v1';
const MAX_STORED_MOVES = 1800;
const MAX_STORED_ABILITIES = 900;
const MAX_STORED_STANDOFFS = 350;
const MAX_STORED_MATCHES = 350;
const MAX_STORED_REPORTS = 24;

export type BotArchetype = 'ARCHITECT' | 'TRICKSTER' | 'GAMBLER' | 'SNIPER';

export interface BotPullWeights {
  fullThreeCenter: number;
  fullThreeEdge: number;
  twoWithCenterEdge: number;
  twoCenterRisky: number;
  twoOuterRisky: number;
  singlePillar: number;
  layerHeightGain: number;
  upperLoadPenalty: number;
  tungstenPenalty: number;
  heavyPenalty: number;
  burnPenalty: number;
  icePenalty: number;
  oilPenalty: number;
  bouncyPenalty: number;
  poopedPenalty: number;
  mysteryWantedBonus: number;
  mysteryDenyBonus: number;
}

export interface BotPlacementWeights {
  supportAreaGain: number;
  supportCountGain: number;
  balanceErrorPenalty: number;
}

export interface LearnedAbilityProfile {
  uses: number;
  winRate: number;
  trapRate: number;
  survivalRate: number;
  /** Learned ideal tower risk band where this ability wins most often. */
  sweetSpotRisk: number;
  /** -20..+25 tactical value adjustment learned from match & 2-turn outcomes. */
  usePriorityDelta: number;
  bestZone?: ZoneCallTarget;
}

export interface BotAbilityWeights {
  divineMinRisk: number;
  lawAndOrderMinRisk: number;
  doublePullMinRisk: number;
  speedrunMaxRisk: number;
  offTurnAmbushDelayMs: number;
  powerUpPreference: Partial<Record<PowerUpType, number>>;
  abilityProfiles?: Partial<Record<PowerUpType, LearnedAbilityProfile>>;
}

export interface BotStandoffWeights {
  /** Angular aim jitter in radians (lower = crisper aim). */
  aimSpreadRad: number;
  /** Probability of aiming at head hitbox vs chest (0.15..0.68). */
  headshotBias: number;
  /** Base ms between bot revolver shots (390..760). */
  fireCooldownMs: number;
  /** Probability of ducking/crouching when taking bullet fire. */
  crouchOnHitChance: number;
  /** Minimum safe distance from tower cliff edge when strafing. */
  edgeMargin: number;
  /** Average ms between strafe direction changes. */
  strafeIntervalMs: number;
  /** 0.2..0.95 willingness to close distance vs hold cover. */
  aggression: number;
}

export interface BotTrainedModel {
  trainedForVersion: string;
  generation: number;
  trainedAt: string;
  evaluatedMatches: number;
  evaluatedMoves: number;
  evaluatedStandoffs?: number;
  pullWeights: BotPullWeights;
  placementWeights: BotPlacementWeights;
  abilityWeights: BotAbilityWeights;
  standoffWeights: BotStandoffWeights;
}

export interface PullFeatureVector {
  fullThreeCenter: number;
  fullThreeEdge: number;
  twoWithCenterEdge: number;
  twoCenterRisky: number;
  twoOuterRisky: number;
  singlePillar: number;
  layerHeightNorm: number;
  upperLoadNorm: number;
  isTungsten: number;
  isHeavy: number;
  isBurn: number;
  isIce: number;
  isOiled: number;
  isBouncy: number;
  isPooped: number;
  mysteryWanted: number;
  mysteryDeny: number;
}

export interface RecordedMoveSample {
  ts: number;
  ver: string;
  actorIsBot: boolean;
  difficulty: BotDifficulty;
  archetype?: BotArchetype;
  riskAppetite?: number;
  features: PullFeatureVector;
  placement?: {
    supportArea: number;
    supportCount: number;
    balanceErr: number;
  };
  survived: boolean;
  causedNextTurnCollapse?: boolean;
}

export interface RecordedAbilitySample {
  ts: number;
  ver: string;
  actorIsBot: boolean;
  powerUp: PowerUpType;
  timing: 'PRE_PULL' | 'POST_COMMIT' | 'OFF_TURN';
  towerRisk: number;
  highestLayer?: number;
  singleBlockLayers?: number;
  opponentHasPowerUp?: boolean;
  targetZone?: ZoneCallTarget;
  targetRow?: number;
  targetLayerRatio?: number;
  archetype?: BotArchetype;
  /** Did the actor survive their own turn after activating? */
  survivedOwnTurn?: boolean;
  /** Did an opponent collapse/eliminate within 2 turns of this ability? */
  causedOpponentCollapseSoon?: boolean;
  actorWonMatch: boolean;
}

export interface RecordedStandoffSample {
  ts: number;
  ver: string;
  difficulty: BotDifficulty;
  isFreeForAll: boolean;
  fighterCount: number;
  botWon: boolean;
  reason: 'ELIMINATED' | 'FELL_OFF';
  botFellOff: boolean;
  shotsFired: number;
  shotsHit: number;
  headshots: number;
  damageDealt: number;
  damageTaken: number;
  crouchTimeSec: number;
  duelDurationMs: number;
}

export type AiMatchSource =
  | 'BOT_MATCH'
  | 'SELF_PLAY'
  | 'LOCAL_HUMAN'
  | 'ONLINE_HUMAN';

export interface RecordedMatchSample {
  ts: number;
  ver: string;
  source?: AiMatchSource;
  difficulty: BotDifficulty;
  presetMode: GamePresetMode;
  rulesMode: GameRulesMode;
  botWon: boolean;
  totalMoves: number;
  peakLayers: number;
  reason: string;
}

export interface AiUpdateEvaluationReport {
  version: string;
  evaluatedAt: string;
  generation: number;
  matchesAnalyzed: number;
  movesAnalyzed: number;
  standoffsAnalyzed: number;
  botWinRate: number;
  pullSurvivalRate: number;
  standoffWinRate: number | null;
  topAbilities: string[];
  adjustmentsSummary: string[];
}

export interface AiLearningDataset {
  schemaVersion: 1;
  lastEvaluatedVersion: string;
  totalMovesEver: number;
  totalMatchesEver: number;
  totalStandoffsEver: number;
  botWinsEver: number;
  learnedModel: BotTrainedModel;
  moves: RecordedMoveSample[];
  abilities: RecordedAbilitySample[];
  standoffs: RecordedStandoffSample[];
  matches: RecordedMatchSample[];
  updateReports: AiUpdateEvaluationReport[];
}

const DEFAULT_STANDOFF_WEIGHTS: BotStandoffWeights = {
  aimSpreadRad: 0.085,
  headshotBias: 0.34,
  fireCooldownMs: 470,
  crouchOnHitChance: 0.45,
  edgeMargin: 0.32,
  strafeIntervalMs: 820,
  aggression: 0.58,
};

const SHIPPED_MODEL: BotTrainedModel = {
  ...(shippedWeightsJson as BotTrainedModel),
  standoffWeights: {
    ...DEFAULT_STANDOFF_WEIGHTS,
    ...((shippedWeightsJson as Partial<BotTrainedModel>).standoffWeights ?? {}),
  },
  abilityWeights: {
    ...(shippedWeightsJson as BotTrainedModel).abilityWeights,
    abilityProfiles:
      (shippedWeightsJson as BotTrainedModel).abilityWeights?.abilityProfiles ?? {},
  },
};

const WEIGHT_BOUNDS: Record<keyof BotPullWeights, [number, number]> = {
  fullThreeCenter: [95, 220],
  fullThreeEdge: [80, 190],
  twoWithCenterEdge: [15, 98],
  twoCenterRisky: [-220, -45],
  twoOuterRisky: [-200, -40],
  singlePillar: [-480, -180],
  layerHeightGain: [0.6, 3.4],
  upperLoadPenalty: [-48, -4],
  tungstenPenalty: [-210, -55],
  heavyPenalty: [-120, -25],
  burnPenalty: [-75, -10],
  icePenalty: [-65, -6],
  oilPenalty: [-55, -5],
  bouncyPenalty: [-45, -4],
  poopedPenalty: [-30, -2],
  mysteryWantedBonus: [12, 72],
  mysteryDenyBonus: [0, 28],
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function cloneModel(m: BotTrainedModel): BotTrainedModel {
  return {
    ...m,
    pullWeights: { ...m.pullWeights },
    placementWeights: { ...m.placementWeights },
    abilityWeights: {
      ...m.abilityWeights,
      powerUpPreference: { ...(m.abilityWeights.powerUpPreference ?? {}) },
      abilityProfiles: { ...(m.abilityWeights.abilityProfiles ?? {}) },
    },
    standoffWeights: {
      ...DEFAULT_STANDOFF_WEIGHTS,
      ...(m.standoffWeights ?? {}),
    },
  };
}

function createEmptyDataset(): AiLearningDataset {
  return {
    schemaVersion: 1,
    lastEvaluatedVersion: '',
    totalMovesEver: SHIPPED_MODEL.evaluatedMoves ?? 0,
    totalMatchesEver: SHIPPED_MODEL.evaluatedMatches ?? 0,
    totalStandoffsEver: SHIPPED_MODEL.evaluatedStandoffs ?? 0,
    botWinsEver: 0,
    learnedModel: cloneModel(SHIPPED_MODEL),
    moves: [],
    abilities: [],
    standoffs: [],
    matches: [],
    updateReports: [],
  };
}

/** Extracts normalized structural & material features for a candidate block pull. */
export function extractPullFeatures(
  blocks: readonly BlockState[],
  b: BlockState,
  wantsMysteryPowerUp = false
): PullFeatureVector {
  let count = 0;
  let hasCenter = false;
  let maxLayer = 1;
  let blocksAbove = 0;
  for (const o of blocks) {
    if (o.isRemoved) continue;
    if (o.layer > maxLayer) maxLayer = o.layer;
    if (o.layer > b.layer) blocksAbove++;
    if (o.layer === b.layer) {
      count++;
      if (o.slot === 1) hasCenter = true;
    }
  }

  const fullThreeCenter = count >= 3 && b.slot === 1 ? 1 : 0;
  const fullThreeEdge = count >= 3 && b.slot !== 1 ? 1 : 0;
  const twoWithCenterEdge = count === 2 && hasCenter && b.slot !== 1 ? 1 : 0;
  const twoCenterRisky = count === 2 && hasCenter && b.slot === 1 ? 1 : 0;
  const twoOuterRisky = count === 2 && !hasCenter ? 1 : 0;
  const singlePillar = count <= 1 ? 1 : 0;

  return {
    fullThreeCenter,
    fullThreeEdge,
    twoWithCenterEdge,
    twoCenterRisky,
    twoOuterRisky,
    singlePillar,
    layerHeightNorm: b.layer,
    upperLoadNorm: Math.min(1, blocksAbove / 54),
    isTungsten: b.isTungsten ? 1 : 0,
    isHeavy: !b.isTungsten && b.isHeavy ? 1 : 0,
    isBurn: b.effect === 'BURN' ? 1 : 0,
    isIce: b.effect === 'ICE' ? 1 : 0,
    isOiled: (b.babyOilTurnsRemaining ?? 0) > 0 ? 1 : 0,
    isBouncy: b.isBouncy ? 1 : 0,
    isPooped: b.isPooped ? 1 : 0,
    mysteryWanted: b.hasMysteryPowerUp && wantsMysteryPowerUp ? 1 : 0,
    mysteryDeny: b.hasMysteryPowerUp && !wantsMysteryPowerUp ? 1 : 0,
  };
}

/** Scores a pull feature vector using the currently trained weights. */
export function scorePullFeatures(f: PullFeatureVector, w: BotPullWeights): number {
  return (
    f.fullThreeCenter * w.fullThreeCenter +
    f.fullThreeEdge * w.fullThreeEdge +
    f.twoWithCenterEdge * w.twoWithCenterEdge +
    f.twoCenterRisky * w.twoCenterRisky +
    f.twoOuterRisky * w.twoOuterRisky +
    f.singlePillar * w.singlePillar +
    f.layerHeightNorm * w.layerHeightGain +
    f.upperLoadNorm * w.upperLoadPenalty +
    f.isTungsten * w.tungstenPenalty +
    f.isHeavy * w.heavyPenalty +
    f.isBurn * w.burnPenalty +
    f.isIce * w.icePenalty +
    f.isOiled * w.oilPenalty +
    f.isBouncy * w.bouncyPenalty +
    f.isPooped * w.poopedPenalty +
    f.mysteryWanted * w.mysteryWantedBonus +
    f.mysteryDeny * w.mysteryDenyBonus
  );
}

/**
 * Evaluates accumulated pull, placement, per-ability, and Standoff combat telemetry
 * and trains updated weights anchored to the latest shipped baseline priors.
 */
export function evaluateAndTrainDataset(
  ds: AiLearningDataset,
  targetVersion: string,
  recordCheckpoint: boolean
): AiUpdateEvaluationReport {
  const nextModel = cloneModel(SHIPPED_MODEL);
  const prior = SHIPPED_MODEL.pullWeights;
  const w = nextModel.pullWeights;

  const totalMoves = ds.moves.length;
  const totalMatches = ds.matches.length;
  const botVsHumanMatches = ds.matches.filter(
    (m) => (m.source ?? 'BOT_MATCH') === 'BOT_MATCH'
  );
  const botWins = botVsHumanMatches.filter((m) => m.botWon).length;
  const survivedMoves = ds.moves.filter((m) => m.survived).length;

  const botWinRate =
    botVsHumanMatches.length > 0 ? botWins / botVsHumanMatches.length : 0.5;
  const baselineSurvival = totalMoves > 0 ? survivedMoves / totalMoves : 0.88;

  // 1. Train pull & placement weights via regularized advantage gradient updates
  if (totalMoves >= 3) {
    const lr = clamp(6.0 / Math.sqrt(totalMoves + 12), 0.35, 2.4);
    for (const sample of ds.moves) {
      const rawReward = sample.survived
        ? 1.0 + (sample.causedNextTurnCollapse ? 0.42 : 0)
        : -2.2;
      const advantage = rawReward - (baselineSurvival * 1.0 - (1 - baselineSurvival) * 2.2);
      const actorWeight = sample.actorIsBot ? 1.0 : 0.88;
      const step = lr * advantage * actorWeight;
      const f = sample.features;

      w.fullThreeCenter += step * f.fullThreeCenter;
      w.fullThreeEdge += step * f.fullThreeEdge;
      w.twoWithCenterEdge += step * f.twoWithCenterEdge;
      w.twoCenterRisky += step * f.twoCenterRisky;
      w.twoOuterRisky += step * f.twoOuterRisky;
      w.singlePillar += step * f.singlePillar;
      w.layerHeightGain += step * 0.015 * (f.layerHeightNorm / 18);
      w.upperLoadPenalty += step * 0.45 * f.upperLoadNorm;
      w.tungstenPenalty += step * 1.2 * f.isTungsten;
      w.heavyPenalty += step * 0.9 * f.isHeavy;
      w.burnPenalty += step * 0.7 * f.isBurn;
      w.icePenalty += step * 0.7 * f.isIce;
      w.oilPenalty += step * 0.7 * f.isOiled;
      w.bouncyPenalty += step * 0.6 * f.isBouncy;
      w.poopedPenalty += step * 0.4 * f.isPooped;
      w.mysteryWantedBonus += step * 0.65 * f.mysteryWanted;
      w.mysteryDenyBonus += step * 0.35 * f.mysteryDeny;

      if (sample.placement) {
        const pStep = step * 0.025;
        nextModel.placementWeights.supportAreaGain = Number(
          clamp(
            nextModel.placementWeights.supportAreaGain +
              pStep * (sample.placement.supportArea - 1.5),
            2.0,
            6.5
          ).toFixed(3)
        );
        nextModel.placementWeights.balanceErrorPenalty = Number(
          clamp(
            nextModel.placementWeights.balanceErrorPenalty -
              pStep * (sample.placement.balanceErr - 0.15) * 4.5,
            3.5,
            16.0
          ).toFixed(3)
        );
      }
    }

    for (const key of Object.keys(WEIGHT_BOUNDS) as Array<keyof BotPullWeights>) {
      const [lo, hi] = WEIGHT_BOUNDS[key];
      const blended = w[key] * 0.88 + prior[key] * 0.12;
      w[key] = Number(clamp(blended, lo, hi).toFixed(3));
    }
  }

  // 2. Deep per-ability evaluation & profile learning (sweet-spot risk, trap rate, best zone, priority delta!)
  const abBuckets = new Map<
    PowerUpType,
    {
      uses: number;
      wins: number;
      traps: number;
      survivedOwn: number;
      survivedOwnDenom: number;
      winRiskSum: number;
      winRiskCount: number;
      zoneWins: Record<ZoneCallTarget, { n: number; w: number }>;
    }
  >();

  for (const ab of ds.abilities) {
    const cur = abBuckets.get(ab.powerUp) ?? {
      uses: 0,
      wins: 0,
      traps: 0,
      survivedOwn: 0,
      survivedOwnDenom: 0,
      winRiskSum: 0,
      winRiskCount: 0,
      zoneWins: {
        BOTTOM: { n: 0, w: 0 },
        MIDDLE: { n: 0, w: 0 },
        TOP: { n: 0, w: 0 },
      },
    };
    cur.uses += 1;
    if (ab.actorWonMatch) {
      cur.wins += 1;
      cur.winRiskSum += ab.towerRisk;
      cur.winRiskCount += 1;
    }
    if (ab.causedOpponentCollapseSoon) cur.traps += 1;
    if (typeof ab.survivedOwnTurn === 'boolean') {
      cur.survivedOwnDenom += 1;
      if (ab.survivedOwnTurn) cur.survivedOwn += 1;
    }
    if (ab.targetZone && cur.zoneWins[ab.targetZone]) {
      cur.zoneWins[ab.targetZone].n += 1;
      if (ab.actorWonMatch || ab.causedOpponentCollapseSoon) {
        cur.zoneWins[ab.targetZone].w += 1;
      }
    }
    abBuckets.set(ab.powerUp, cur);
  }

  const profiles: Partial<Record<PowerUpType, LearnedAbilityProfile>> = {};
  const rankedAbilities: Array<{ powerUp: PowerUpType; lift: number; uses: number }> = [];

  for (const [pw, st] of abBuckets.entries()) {
    const smoothedWinRate = (st.wins + 1.5) / (st.uses + 3.0);
    const trapRate = st.uses > 0 ? st.traps / st.uses : 0;
    const ownSurvRate =
      st.survivedOwnDenom > 0 ? st.survivedOwn / st.survivedOwnDenom : 0.85;
    const sweetSpotRisk =
      st.winRiskCount > 0
        ? Number((st.winRiskSum / st.winRiskCount).toFixed(3))
        : 0.22;

    // Combine match win-rate + immediate 2-turn trap rate + own-turn survival penalty
    const combinedLift =
      (smoothedWinRate - 0.5) * 34 + trapRate * 16 - (1 - ownSurvRate) * 14;
    const clampedLift = Number(clamp(combinedLift, -20, 25).toFixed(2));

    let bestZone: ZoneCallTarget | undefined;
    if (pw === 'ZONE_CALL') {
      let bestZScore = -1;
      for (const z of ['BOTTOM', 'MIDDLE', 'TOP'] as const) {
        const zInfo = st.zoneWins[z];
        if (zInfo.n >= 2) {
          const zRate = (zInfo.w + 0.5) / (zInfo.n + 1);
          if (zRate > bestZScore) {
            bestZScore = zRate;
            bestZone = z;
          }
        }
      }
    }

    profiles[pw] = {
      uses: st.uses,
      winRate: Number(smoothedWinRate.toFixed(3)),
      trapRate: Number(trapRate.toFixed(3)),
      survivalRate: Number(ownSurvRate.toFixed(3)),
      sweetSpotRisk,
      usePriorityDelta: clampedLift,
      ...(bestZone ? { bestZone } : {}),
    };
    nextModel.abilityWeights.powerUpPreference[pw] = clampedLift;
    rankedAbilities.push({ powerUp: pw, lift: clampedLift, uses: st.uses });
  }
  nextModel.abilityWeights.abilityProfiles = profiles;
  rankedAbilities.sort((a, b) => b.lift - a.lift);

  // Adaptive risk thresholds from match win rate
  if (botVsHumanMatches.length >= 4) {
    if (botWinRate < 0.45) {
      nextModel.abilityWeights.divineMinRisk = Number(
        clamp(SHIPPED_MODEL.abilityWeights.divineMinRisk - 0.03, 0.14, 0.42).toFixed(3)
      );
      nextModel.abilityWeights.speedrunMaxRisk = Number(
        clamp(SHIPPED_MODEL.abilityWeights.speedrunMaxRisk - 0.04, 0.16, 0.48).toFixed(3)
      );
    } else if (botWinRate > 0.68) {
      nextModel.abilityWeights.divineMinRisk = Number(
        clamp(SHIPPED_MODEL.abilityWeights.divineMinRisk + 0.03, 0.16, 0.45).toFixed(3)
      );
    }
  }

  // 3. Train Standoff Combat Weights from Standoff Duel Telemetry!
  const standoffs = ds.standoffs ?? [];
  let standoffWinRate: number | null = null;
  if (standoffs.length > 0) {
    const sw = nextModel.standoffWeights;
    const sWins = standoffs.filter((s) => s.botWon).length;
    standoffWinRate = sWins / standoffs.length;
    const fellOffRate =
      standoffs.filter((s) => s.botFellOff).length / standoffs.length;
    const totalShots = standoffs.reduce((acc, s) => acc + Math.max(0, s.shotsFired), 0);
    const totalHits = standoffs.reduce((acc, s) => acc + Math.max(0, s.shotsHit), 0);
    const totalHeadshots = standoffs.reduce((acc, s) => acc + Math.max(0, s.headshots), 0);
    const accuracy = totalShots >= 6 ? totalHits / totalShots : 0.4;
    const hsRate = totalHits >= 4 ? totalHeadshots / totalHits : 0.28;

    // If bot is falling off the tower, widen cliff edge safety margin!
    if (fellOffRate > 0.1) {
      sw.edgeMargin = Number(
        clamp(sw.edgeMargin + fellOffRate * 0.25, 0.25, 0.65).toFixed(3)
      );
    }
    // If bot accuracy or win rate is below 50%, sharpen aim & fire cadence; if crushing (>78%), ease slightly
    if (standoffWinRate < 0.48 || accuracy < 0.34) {
      sw.aimSpreadRad = Number(clamp(sw.aimSpreadRad * 0.82, 0.032, 0.18).toFixed(4));
      sw.fireCooldownMs = Math.round(clamp(sw.fireCooldownMs * 0.9, 395, 720));
      sw.crouchOnHitChance = Number(clamp(sw.crouchOnHitChance + 0.1, 0.2, 0.8).toFixed(2));
      sw.strafeIntervalMs = Math.round(clamp(sw.strafeIntervalMs * 0.88, 480, 1200));
    } else if (standoffWinRate > 0.78 && standoffs.length >= 5) {
      sw.aimSpreadRad = Number(clamp(sw.aimSpreadRad * 1.08, 0.035, 0.18).toFixed(4));
    }
    if (hsRate < 0.22 && standoffWinRate < 0.55) {
      sw.headshotBias = Number(clamp(sw.headshotBias + 0.08, 0.2, 0.65).toFixed(2));
    }
  }

  const nextGen = Math.max(
    SHIPPED_MODEL.generation,
    (ds.learnedModel?.generation ?? 1) + (recordCheckpoint ? 1 : 0)
  );
  nextModel.trainedForVersion = targetVersion;
  nextModel.generation = nextGen;
  nextModel.trainedAt = new Date().toISOString();
  nextModel.evaluatedMatches = Math.max(ds.totalMatchesEver, totalMatches);
  nextModel.evaluatedMoves = Math.max(ds.totalMovesEver, totalMoves);
  nextModel.evaluatedStandoffs = Math.max(ds.totalStandoffsEver, standoffs.length);

  const adjustmentsSummary: string[] = [];
  for (const key of Object.keys(prior) as Array<keyof BotPullWeights>) {
    const delta = w[key] - prior[key];
    if (Math.abs(delta) >= 1.5 || (key === 'layerHeightGain' && Math.abs(delta) >= 0.08)) {
      adjustmentsSummary.push(
        `${key}: ${prior[key]} -> ${w[key]} (${delta >= 0 ? '+' : ''}${delta.toFixed(2)})`
      );
    }
  }
  if (standoffs.length > 0) {
    adjustmentsSummary.push(
      `standoff aim: ${nextModel.standoffWeights.aimSpreadRad}rad, hsBias: ${nextModel.standoffWeights.headshotBias}`
    );
  }

  const report: AiUpdateEvaluationReport = {
    version: targetVersion,
    evaluatedAt: nextModel.trainedAt,
    generation: nextGen,
    matchesAnalyzed: nextModel.evaluatedMatches,
    movesAnalyzed: nextModel.evaluatedMoves,
    standoffsAnalyzed: nextModel.evaluatedStandoffs ?? 0,
    botWinRate: Number((botWinRate * 100).toFixed(1)),
    pullSurvivalRate: Number((baselineSurvival * 100).toFixed(1)),
    standoffWinRate:
      standoffWinRate !== null ? Number((standoffWinRate * 100).toFixed(1)) : null,
    topAbilities: rankedAbilities.slice(0, 4).map((r) => r.powerUp),
    adjustmentsSummary:
      adjustmentsSummary.length > 0
        ? adjustmentsSummary.slice(0, 6)
        : ['Calibrated on shipped baseline priors'],
  };

  ds.learnedModel = nextModel;
  ds.lastEvaluatedVersion = targetVersion;
  if (recordCheckpoint) {
    ds.updateReports = [...ds.updateReports, report].slice(-MAX_STORED_REPORTS);
  }
  return report;
}

// ============================================================================
// Live Singleton Store + Disk / localStorage / Supabase Persistence
// ============================================================================

let dataset: AiLearningDataset = createEmptyDataset();
let initialized = false;
const listeners = new Set<() => void>();

let pendingMove: {
  actorId: string;
  actorIsBot: boolean;
  difficulty: BotDifficulty;
  archetype?: BotArchetype;
  riskAppetite?: number;
  features: PullFeatureVector;
  placement?: {
    supportArea: number;
    supportCount: number;
    balanceErr: number;
  };
} | null = null;

interface PendingAbilityEntry {
  actorId: string;
  actorIsBot: boolean;
  powerUp: PowerUpType;
  timing: 'PRE_PULL' | 'POST_COMMIT' | 'OFF_TURN';
  towerRisk: number;
  highestLayer?: number;
  singleBlockLayers?: number;
  opponentHasPowerUp?: boolean;
  targetZone?: ZoneCallTarget;
  targetRow?: number;
  targetLayerRatio?: number;
  archetype?: BotArchetype;
  turnsSinceActivated: number;
  survivedOwnTurn?: boolean;
  causedOpponentCollapseSoon?: boolean;
}

let currentMatchAbilities: PendingAbilityEntry[] = [];
let currentMatchMovesBuffer: RecordedMoveSample[] = [];
let currentMatchStandoffsBuffer: RecordedStandoffSample[] = [];

function notifyListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore
    }
  }
}

function parseDatasetJson(raw: string | null): AiLearningDataset | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AiLearningDataset>;
    if (!parsed || typeof parsed !== 'object') return null;
    const base = createEmptyDataset();
    return {
      schemaVersion: 1,
      lastEvaluatedVersion:
        typeof parsed.lastEvaluatedVersion === 'string' ? parsed.lastEvaluatedVersion : '',
      totalMovesEver:
        typeof parsed.totalMovesEver === 'number'
          ? parsed.totalMovesEver
          : base.totalMovesEver,
      totalMatchesEver:
        typeof parsed.totalMatchesEver === 'number'
          ? parsed.totalMatchesEver
          : base.totalMatchesEver,
      totalStandoffsEver:
        typeof parsed.totalStandoffsEver === 'number'
          ? parsed.totalStandoffsEver
          : base.totalStandoffsEver,
      botWinsEver: typeof parsed.botWinsEver === 'number' ? parsed.botWinsEver : 0,
      learnedModel: parsed.learnedModel
        ? {
            ...cloneModel(SHIPPED_MODEL),
            ...parsed.learnedModel,
            pullWeights: {
              ...SHIPPED_MODEL.pullWeights,
              ...(parsed.learnedModel.pullWeights ?? {}),
            },
            placementWeights: {
              ...SHIPPED_MODEL.placementWeights,
              ...(parsed.learnedModel.placementWeights ?? {}),
            },
            abilityWeights: {
              ...SHIPPED_MODEL.abilityWeights,
              ...(parsed.learnedModel.abilityWeights ?? {}),
              powerUpPreference: {
                ...(SHIPPED_MODEL.abilityWeights.powerUpPreference ?? {}),
                ...(parsed.learnedModel.abilityWeights?.powerUpPreference ?? {}),
              },
              abilityProfiles: {
                ...(SHIPPED_MODEL.abilityWeights.abilityProfiles ?? {}),
                ...(parsed.learnedModel.abilityWeights?.abilityProfiles ?? {}),
              },
            },
            standoffWeights: {
              ...SHIPPED_MODEL.standoffWeights,
              ...(parsed.learnedModel.standoffWeights ?? {}),
            },
          }
        : base.learnedModel,
      moves: Array.isArray(parsed.moves) ? parsed.moves.slice(-MAX_STORED_MOVES) : [],
      abilities: Array.isArray(parsed.abilities)
        ? parsed.abilities.slice(-MAX_STORED_ABILITIES)
        : [],
      standoffs: Array.isArray(parsed.standoffs)
        ? parsed.standoffs.slice(-MAX_STORED_STANDOFFS)
        : [],
      matches: Array.isArray(parsed.matches) ? parsed.matches.slice(-MAX_STORED_MATCHES) : [],
      updateReports: Array.isArray(parsed.updateReports)
        ? parsed.updateReports.slice(-MAX_STORED_REPORTS)
        : [],
    };
  } catch {
    return null;
  }
}

async function persistDataset(): Promise<void> {
  const jsonStr = JSON.stringify(dataset);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, jsonStr);
    } catch {
      // Ignore quota errors
    }
    if (window.jengaUpdater?.saveAiLearningData) {
      try {
        await window.jengaUpdater.saveAiLearningData(jsonStr);
      } catch {
        // Ignore IPC errors
      }
    }
  }
}

/** Initializes persistent AI memory and automatically runs update-boundary evaluation & training! */
export async function initAiLearningSystem(): Promise<void> {
  if (initialized) return;
  initialized = true;

  let localDs: AiLearningDataset | null = null;
  let diskDs: AiLearningDataset | null = null;

  if (typeof window !== 'undefined') {
    try {
      localDs = parseDatasetJson(window.localStorage.getItem(LOCAL_STORAGE_KEY));
    } catch {
      localDs = null;
    }
    if (window.jengaUpdater?.loadAiLearningData) {
      try {
        const rawDisk = await window.jengaUpdater.loadAiLearningData();
        diskDs = parseDatasetJson(rawDisk);
      } catch {
        diskDs = null;
      }
    }
  }

  if (diskDs && localDs) {
    dataset =
      diskDs.totalMovesEver >= localDs.totalMovesEver ? diskDs : localDs;
  } else if (diskDs) {
    dataset = diskDs;
  } else if (localDs) {
    dataset = localDs;
  }

  if (dataset.lastEvaluatedVersion !== APP_VERSION) {
    evaluateAndTrainDataset(dataset, APP_VERSION, true);
    await persistDataset();
  }
  notifyListeners();
}

export function subscribeAiLearning(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getActiveBotModel(): BotTrainedModel {
  return dataset.learnedModel;
}

export interface AiLearningSummary {
  generation: number;
  trainedForVersion: string;
  totalMovesLearned: number;
  totalMatchesLearned: number;
  totalStandoffsLearned: number;
  botWinRatePct: number | null;
  latestReport: AiUpdateEvaluationReport | null;
}

export function getAiLearningSummary(): AiLearningSummary {
  const botMatches = dataset.matches.filter(
    (m) => (m.source ?? 'BOT_MATCH') === 'BOT_MATCH'
  );
  return {
    generation: dataset.learnedModel.generation,
    trainedForVersion: dataset.learnedModel.trainedForVersion || APP_VERSION,
    totalMovesLearned: Math.max(
      dataset.totalMovesEver,
      dataset.learnedModel.evaluatedMoves,
      dataset.moves.length
    ),
    totalMatchesLearned: Math.max(
      dataset.totalMatchesEver,
      dataset.learnedModel.evaluatedMatches,
      dataset.matches.length
    ),
    totalStandoffsLearned: Math.max(
      dataset.totalStandoffsEver,
      dataset.learnedModel.evaluatedStandoffs ?? 0,
      dataset.standoffs.length
    ),
    botWinRatePct:
      botMatches.length > 0
        ? Math.round(
            (botMatches.filter((m) => m.botWon).length / botMatches.length) * 100
          )
        : null,
    latestReport:
      dataset.updateReports[dataset.updateReports.length - 1] ?? null,
  };
}

/** Resets transient per-match buffers when a new match starts or rematches. */
export function startNewBotMatchTelemetry(): void {
  pendingMove = null;
  currentMatchAbilities = [];
  currentMatchMovesBuffer = [];
  currentMatchStandoffsBuffer = [];
}

/** Records a committed block pull (from Bot OR Human in local/online play) for AI learning. */
export function recordPendingPullMove(params: {
  blocks: readonly BlockState[];
  blockId: number;
  actorId?: string;
  actorIsBot: boolean;
  difficulty: BotDifficulty;
  wantsMysteryPowerUp: boolean;
  archetype?: BotArchetype;
  riskAppetite?: number;
}): void {
  const target = params.blocks.find((b) => b.id === params.blockId);
  if (!target) return;
  pendingMove = {
    actorId: params.actorId ?? (params.actorIsBot ? 'bot' : 'human'),
    actorIsBot: params.actorIsBot,
    difficulty: params.difficulty,
    archetype: params.archetype,
    riskAppetite: params.riskAppetite,
    features: extractPullFeatures(params.blocks, target, params.wantsMysteryPowerUp),
  };
}

/** Attaches top-layer placement support & balance metrics to the active move before settling. */
export function recordPendingPlacementMetrics(
  supportArea: number,
  supportCount: number,
  balanceErr: number
): void {
  if (!pendingMove) return;
  pendingMove.placement = {
    supportArea: Number(supportArea.toFixed(3)),
    supportCount,
    balanceErr: Number(balanceErr.toFixed(3)),
  };
}

/** Resolves the active move once SETTLING succeeds (survived=true) or COLLAPSE/TIMEOUT occurs (survived=false). */
export function resolvePendingMoveOutcome(survived: boolean): void {
  const actorIdOfMove = pendingMove?.actorId ?? null;

  // Update short-horizon ability effectiveness tracking (did actor survive own turn? did opponent collapse within 2 turns?)
  for (const ab of currentMatchAbilities) {
    if (ab.turnsSinceActivated === 0 && actorIdOfMove && ab.actorId === actorIdOfMove) {
      ab.survivedOwnTurn = survived;
    } else if (
      !survived &&
      ab.turnsSinceActivated <= 2 &&
      (!actorIdOfMove || ab.actorId !== actorIdOfMove)
    ) {
      ab.causedOpponentCollapseSoon = true;
    }
    ab.turnsSinceActivated += 1;
  }

  if (!pendingMove) {
    if (!survived && dataset.moves.length > 0) {
      const prev = dataset.moves[dataset.moves.length - 1];
      if (prev && Date.now() - prev.ts < 60_000) {
        prev.causedNextTurnCollapse = true;
      }
    }
    return;
  }

  if (!survived && dataset.moves.length > 0) {
    const prev = dataset.moves[dataset.moves.length - 1];
    if (prev && Date.now() - prev.ts < 60_000) {
      prev.causedNextTurnCollapse = true;
    }
  }

  const sample: RecordedMoveSample = {
    ts: Date.now(),
    ver: APP_VERSION,
    actorIsBot: pendingMove.actorIsBot,
    difficulty: pendingMove.difficulty,
    ...(pendingMove.archetype ? { archetype: pendingMove.archetype } : {}),
    ...(typeof pendingMove.riskAppetite === 'number'
      ? { riskAppetite: Number(pendingMove.riskAppetite.toFixed(2)) }
      : {}),
    features: pendingMove.features,
    ...(pendingMove.placement ? { placement: pendingMove.placement } : {}),
    survived,
  };
  pendingMove = null;

  dataset.moves = [...dataset.moves, sample].slice(-MAX_STORED_MOVES);
  dataset.totalMovesEver += 1;
  currentMatchMovesBuffer.push(sample);

  if (dataset.moves.length % 4 === 0) {
    evaluateAndTrainDataset(dataset, APP_VERSION, false);
    void persistDataset();
    notifyListeners();
  }
}

/** Records a detailed ability activation with rich board & tactical context. */
export function recordBotAbilityActivation(params: {
  actorId?: string;
  actorIsBot: boolean;
  powerUp: PowerUpType;
  timing: 'PRE_PULL' | 'POST_COMMIT' | 'OFF_TURN';
  towerRisk: number;
  highestLayer?: number;
  singleBlockLayers?: number;
  opponentHasPowerUp?: boolean;
  targetZone?: ZoneCallTarget;
  targetRow?: number;
  targetLayerRatio?: number;
  archetype?: BotArchetype;
}): void {
  currentMatchAbilities.push({
    actorId: params.actorId ?? (params.actorIsBot ? 'bot' : 'human'),
    actorIsBot: params.actorIsBot,
    powerUp: params.powerUp,
    timing: params.timing,
    towerRisk: Number(params.towerRisk.toFixed(3)),
    highestLayer: params.highestLayer,
    singleBlockLayers: params.singleBlockLayers,
    opponentHasPowerUp: params.opponentHasPowerUp,
    targetZone: params.targetZone,
    targetRow: params.targetRow,
    targetLayerRatio:
      typeof params.targetLayerRatio === 'number'
        ? Number(params.targetLayerRatio.toFixed(3))
        : undefined,
    archetype: params.archetype,
    turnsSinceActivated: 0,
  });
}

/** Records a completed Standoff duel's combat telemetry and immediately updates Standoff AI weights! */
export function recordStandoffTelemetry(
  sample: Omit<RecordedStandoffSample, 'ts' | 'ver'>
): void {
  const full: RecordedStandoffSample = {
    ts: Date.now(),
    ver: APP_VERSION,
    ...sample,
  };
  dataset.standoffs = [...(dataset.standoffs ?? []), full].slice(-MAX_STORED_STANDOFFS);
  dataset.totalStandoffsEver = (dataset.totalStandoffsEver ?? 0) + 1;
  currentMatchStandoffsBuffer.push(full);
  evaluateAndTrainDataset(dataset, APP_VERSION, false);
  void persistDataset();
  notifyListeners();
}

/** Quietly uploads anonymized match telemetry to Supabase so `npm run ai:train` can train on global data every update. */
async function uploadTelemetryToSupabase(
  matchSample: RecordedMatchSample,
  movesBatch: RecordedMoveSample[],
  abilitiesBatch: RecordedAbilitySample[],
  standoffsBatch: RecordedStandoffSample[]
): Promise<void> {
  try {
    const cfg = supabaseMultiplayer.getConfig();
    if (!cfg.isConfigured || !cfg.url || !cfg.anonKey) return;
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 4500);
    await fetch(`${cfg.url.replace(/\/+$/, '')}/rest/v1/jenga_ai_telemetry`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        client_version: APP_VERSION,
        difficulty: matchSample.difficulty,
        preset_mode: matchSample.presetMode,
        rules_mode: matchSample.rulesMode,
        bot_won: matchSample.botWon,
        total_moves: matchSample.totalMoves,
        peak_layers: matchSample.peakLayers,
        payload: {
          source: matchSample.source ?? 'BOT_MATCH',
          moves: movesBatch.slice(-60),
          abilities: abilitiesBatch.slice(-30),
          standoffs: standoffsBatch.slice(-10),
          reason: matchSample.reason,
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(tid);
  } catch {
    // Completely silent when offline
  }
}

/**
 * Finalizes ANY completed match (Bot Match, Bot-vs-Bot Self-Play, Local Human, or Online Human):
 * labels per-player ability outcomes, retrains weights, saves to disk, & optionally syncs to Supabase!
 */
export function recordBotMatchFinished(
  state: RoomState,
  options?: {
    source?: AiMatchSource;
    uploadToCloud?: boolean;
  }
): void {
  if (pendingMove) {
    resolvePendingMoveOutcome(false);
  }

  const bots = state.players.filter((p) => p.isBot);
  const humans = state.players.filter((p) => !p.isBot);
  const source: AiMatchSource =
    options?.source ??
    (bots.length > 0 && humans.length === 0
      ? 'SELF_PLAY'
      : bots.length > 0
        ? 'BOT_MATCH'
        : 'LOCAL_HUMAN');

  const didPlayerWin = (pid: string): boolean => {
    if (state.winnerId) return state.winnerId === pid;
    if (state.loserId) {
      const pl = state.players.find((p) => p.id === pid);
      return state.loserId !== pid && !pl?.eliminated;
    }
    return false;
  };

  const primaryBot = bots[0] ?? null;
  const anyBotWon = bots.some((b) => didPlayerWin(b.id));
  const botWon =
    source === 'SELF_PLAY'
      ? true
      : primaryBot
        ? anyBotWon
        : Boolean(state.winnerId);
  const difficulty: BotDifficulty = primaryBot?.botDifficulty ?? 'HARD';
  const { highestLayer } = getHighestOccupiedLayer([...state.blocks]);

  const resolvedAbilities: RecordedAbilitySample[] = currentMatchAbilities.map((ab) => ({
    ts: Date.now(),
    ver: APP_VERSION,
    actorIsBot: ab.actorIsBot,
    powerUp: ab.powerUp,
    timing: ab.timing,
    towerRisk: ab.towerRisk,
    ...(ab.highestLayer !== undefined ? { highestLayer: ab.highestLayer } : {}),
    ...(ab.singleBlockLayers !== undefined ? { singleBlockLayers: ab.singleBlockLayers } : {}),
    ...(ab.opponentHasPowerUp !== undefined ? { opponentHasPowerUp: ab.opponentHasPowerUp } : {}),
    ...(ab.targetZone ? { targetZone: ab.targetZone } : {}),
    ...(ab.targetRow !== undefined ? { targetRow: ab.targetRow } : {}),
    ...(ab.targetLayerRatio !== undefined ? { targetLayerRatio: ab.targetLayerRatio } : {}),
    ...(ab.archetype ? { archetype: ab.archetype } : {}),
    ...(ab.survivedOwnTurn !== undefined ? { survivedOwnTurn: ab.survivedOwnTurn } : {}),
    ...(ab.causedOpponentCollapseSoon !== undefined
      ? { causedOpponentCollapseSoon: ab.causedOpponentCollapseSoon }
      : {}),
    actorWonMatch: didPlayerWin(ab.actorId),
  }));

  const matchSample: RecordedMatchSample = {
    ts: Date.now(),
    ver: APP_VERSION,
    source,
    difficulty,
    presetMode: state.presetMode ?? 'STANDARD',
    rulesMode: state.rulesMode,
    botWon,
    totalMoves: state.blocksMovedCount,
    peakLayers: highestLayer + 1,
    reason: state.gameOverReason ?? 'COLLAPSE',
  };

  dataset.abilities = [...dataset.abilities, ...resolvedAbilities].slice(-MAX_STORED_ABILITIES);
  dataset.matches = [...dataset.matches, matchSample].slice(-MAX_STORED_MATCHES);
  dataset.totalMatchesEver += 1;
  if (source === 'BOT_MATCH' && botWon) {
    dataset.botWinsEver += 1;
  }

  const movesToUpload = [...currentMatchMovesBuffer];
  const standoffsToUpload = [...currentMatchStandoffsBuffer];
  currentMatchAbilities = [];
  currentMatchMovesBuffer = [];
  currentMatchStandoffsBuffer = [];

  evaluateAndTrainDataset(dataset, APP_VERSION, false);
  void persistDataset();
  notifyListeners();
  if (options?.uploadToCloud !== false) {
    void uploadTelemetryToSupabase(
      matchSample,
      movesToUpload,
      resolvedAbilities,
      standoffsToUpload
    );
  }
}
