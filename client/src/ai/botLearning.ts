import shippedWeightsJson from './trainedWeights.json';
import { supabaseMultiplayer } from '../network/supabaseClient';
import { getActiveEvolutionOverrideModel } from './evolutionTrainer';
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
  modelGeneration?: number;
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
  modelGeneration?: number;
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
  modelGeneration?: number;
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
  modelGeneration?: number;
  modelId?: string | null;
  modelLabel?: string | null;
  difficulty: BotDifficulty;
  presetMode: GamePresetMode;
  rulesMode: GameRulesMode;
  botWon: boolean;
  totalMoves: number;
  peakLayers: number;
  reason: string;
}

export type AiTrainingFocus =
  | 'BALANCED'
  | 'SURVIVAL'
  | 'TRAPS_AND_POWERUPS'
  | 'STANDOFF';

export type AiDataScope = 'LATEST_GEN' | 'LAST_2_GENS' | 'ALL_DATA';

export interface AiRewardBreakdown {
  avgNetReward: number;
  uniquenessPoints: number;
  humanLikenessPoints: number;
  trapSettingPoints: number;
  placementQualityPoints: number;
  powerUpMasteryPoints: number;
  standoffCombatPoints: number;
  repetitivenessPenalty: number;
  selfFaultLosses: number;
  abilitySelfSabotageCount: number;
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
  rewardBreakdown?: AiRewardBreakdown;
}

export interface SavedAiModelSnapshot {
  id: string;
  cloudId?: number;
  label: string;
  generation: number;
  trainedForVersion: string;
  trainedAt: string;
  evaluatedMatches: number;
  evaluatedMoves: number;
  evaluatedStandoffs: number;
  notes?: string;
  isLiveGlobal?: boolean;
  source: 'BUNDLED' | 'LOCAL_ARCHIVE' | 'SUPABASE_CLOUD';
  model: BotTrainedModel;
}

export interface AiOtaUpdateResult {
  status: 'up-to-date' | 'updated' | 'offline';
  fromGen: number;
  toGen: number;
  label?: string;
  modelId?: string;
}

export interface AiPatchResult {
  ok: boolean;
  prevGen: number;
  nextGen: number;
  filteredModelGen: number | null;
  skippedOldSamples: number;
  cloudTelemetryRows: number;
  totalMatches: number;
  totalMoves: number;
  totalStandoffs: number;
  botWinRatePct: number;
  survivalRatePct: number;
  rewardBreakdown?: AiRewardBreakdown;
  snapshot: SavedAiModelSnapshot;
  cloudSaved: boolean;
  publishedLive: boolean;
  error?: string;
}

export interface AiLearningDataset {
  schemaVersion: 1;
  lastEvaluatedVersion: string;
  totalMovesEver: number;
  totalMatchesEver: number;
  totalStandoffsEver: number;
  botWinsEver: number;
  learnedModel: BotTrainedModel;
  installedLiveModelId?: string | null;
  activeModelLabel?: string | null;
  savedModels?: SavedAiModelSnapshot[];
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
  mysteryWantedBonus: [35, 135],
  mysteryDenyBonus: [5, 55],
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
 * using uniqueness, human-likeness, repetitiveness, and self-fault reward shaping.
 */
export function evaluateAndTrainDataset(
  ds: AiLearningDataset,
  targetVersion: string,
  recordCheckpoint: boolean,
  anchorOnCurrentModel = false,
  focus: AiTrainingFocus = 'BALANCED'
): AiUpdateEvaluationReport {
  const baseModel =
    anchorOnCurrentModel && ds.learnedModel
      ? normalizeTrainedModel(ds.learnedModel)
      : SHIPPED_MODEL;
  const nextModel = cloneModel(baseModel);
  const prior = baseModel.pullWeights;
  const w = nextModel.pullWeights;

  const focusSurvivalMult = focus === 'SURVIVAL' ? 1.45 : 1.0;
  const focusTrapMult = focus === 'TRAPS_AND_POWERUPS' ? 1.55 : 1.0;
  const focusStandoffMult = focus === 'STANDOFF' ? 1.5 : 1.0;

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

  // Build empirical Human Reference Profile from real human moves so we can reward human-like bot behavior!
  const humanMoves = ds.moves.filter((m) => !m.actorIsBot);
  const humanMysteryRate =
    humanMoves.length >= 4
      ? humanMoves.filter((m) => m.features.mysteryWanted > 0 || m.features.mysteryDeny > 0)
          .length / humanMoves.length
      : 0.42;
  const humanEdgeRate =
    humanMoves.length >= 4
      ? humanMoves.filter(
          (m) => m.features.fullThreeEdge > 0 || m.features.twoWithCenterEdge > 0
        ).length / humanMoves.length
      : 0.38;

  let totalNetReward = 0;
  let totalUniquenessPts = 0;
  let totalHumanLikePts = 0;
  let totalTrapSettingPts = 0;
  let totalPlacementQualPts = 0;
  let totalPowerUpMasteryPts = 0;
  let totalStandoffCombatPts = 0;
  let totalRepetitivePen = 0;
  let selfFaultLosses = 0;
  let abilitySelfSabotageCount = 0;
  const recentBotSigs: string[] = [];

  // 1. Train pull & placement weights via regularized advantage gradient updates
  //    with Uniqueness (+), Human-Likeness (+), Trap-Setting (+), Placement Quality (+/-),
  //    Repetitiveness (-), and Self-Fault Loss (-) shaping!
  if (totalMoves >= 3) {
    const lr = clamp(6.0 / Math.sqrt(totalMoves + 12), 0.35, 2.4);
    const baselineExpected = baselineSurvival * 1.05 - (1 - baselineSurvival) * 2.8;

    for (const sample of ds.moves) {
      const f = sample.features;
      let rawReward = 0;

      if (sample.survived) {
        rawReward = 1.0;
        if (sample.causedNextTurnCollapse) {
          const trapPts = 0.55 * focusTrapMult;
          rawReward += trapPts;
          totalTrapSettingPts += trapPts;
        }

        if (sample.actorIsBot) {
          const structTag = f.fullThreeCenter
            ? 'c3'
            : f.fullThreeEdge
              ? 'e3'
              : f.twoWithCenterEdge
                ? 'e2'
                : f.twoCenterRisky
                  ? 'rc2'
                  : f.twoOuterRisky
                    ? 'ro2'
                    : 'sp';
          const layerBucket = Math.round(f.layerHeightNorm);
          const moveSig = `${layerBucket}:${structTag}`;

          // A. Repetitiveness Punishment vs Uniqueness Reward
          const recentLast2 = recentBotSigs.slice(-2);
          const recentLast5 = recentBotSigs.slice(-5);
          if (recentLast2.includes(moveSig)) {
            rawReward -= 0.7;
            totalRepetitivePen += 0.7;
          } else if (recentLast5.includes(moveSig)) {
            rawReward -= 0.35;
            totalRepetitivePen += 0.35;
          } else {
            const uniqBonus = 0.25 + (f.layerHeightNorm <= 13 ? 0.12 : 0);
            rawReward += uniqBonus;
            totalUniquenessPts += uniqBonus;
          }
          recentBotSigs.push(moveSig);

          // B. Human-Likeness Reward (hunting '?' power-ups, mixing outer/mid-tower pulls like real players)
          let humanBonus = 0;
          if ((f.mysteryWanted > 0 || f.mysteryDeny > 0) && humanMysteryRate >= 0.2) {
            humanBonus += 0.36 * focusTrapMult;
          }
          if ((f.fullThreeEdge > 0 || f.twoWithCenterEdge > 0) && humanEdgeRate >= 0.2) {
            humanBonus += 0.18;
          }
          if (
            sample.placement &&
            sample.placement.balanceErr >= 0.03 &&
            sample.placement.balanceErr <= 0.18
          ) {
            humanBonus += 0.08;
          }
          rawReward += humanBonus;
          totalHumanLikePts += humanBonus;

          // C. Placement Quality Check: reward rock-solid multi-brick placements, punish lucky 1-brick pinnacles!
          if (sample.placement) {
            if (sample.placement.supportCount >= 2 && sample.placement.balanceErr <= 0.16) {
              const pq = 0.24 * focusSurvivalMult;
              rawReward += pq;
              totalPlacementQualPts += pq;
            } else if (sample.placement.supportCount <= 1) {
              const pPen = 0.45 * focusSurvivalMult;
              rawReward -= pPen;
              totalPlacementQualPts -= pPen;
            }
          }
        }
      } else {
        // D. Heavy Self-Fault Loss Punishment!
        if (sample.actorIsBot) {
          const isPullPhaseSelfFault = !sample.placement;
          const isBadPlacementSelfFault = Boolean(
            sample.placement &&
              (sample.placement.balanceErr > 0.25 || sample.placement.supportCount <= 1)
          );
          if (isPullPhaseSelfFault) {
            rawReward = -3.6 * focusSurvivalMult;
            selfFaultLosses += 1;
          } else if (isBadPlacementSelfFault) {
            rawReward = -3.4 * focusSurvivalMult;
            selfFaultLosses += 1;
          } else {
            rawReward = -2.6 * focusSurvivalMult;
            selfFaultLosses += 1;
          }
        } else {
          rawReward = -2.2;
        }
      }

      totalNetReward += rawReward;
      const advantage = rawReward - baselineExpected;
      const actorWeight = sample.actorIsBot ? 1.0 : 0.88;
      const step = lr * advantage * actorWeight;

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
      w.mysteryWantedBonus += step * 0.75 * f.mysteryWanted;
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
            16.5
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
    if (ab.causedOpponentCollapseSoon) {
      cur.traps += 1;
      if (ab.actorIsBot) {
        totalTrapSettingPts += 0.55 * focusTrapMult;
        totalPowerUpMasteryPts += 0.55 * focusTrapMult;
      }
    }
    if (typeof ab.survivedOwnTurn === 'boolean') {
      cur.survivedOwnDenom += 1;
      if (ab.survivedOwnTurn) {
        cur.survivedOwn += 1;
        if (ab.actorIsBot) totalPowerUpMasteryPts += 0.28 * focusTrapMult;
      } else if (ab.actorIsBot) {
        // Self-sabotage penalty (e.g. burning out after Burning Hand or losing Speedrun Wager!)
        abilitySelfSabotageCount += 1;
        totalPowerUpMasteryPts -= 0.85 * focusSurvivalMult;
      }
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
    for (const s of standoffs) {
      const sAcc = s.shotsFired > 0 ? s.shotsHit / s.shotsFired : 0;
      const sHs = s.shotsHit > 0 ? s.headshots / s.shotsHit : 0;
      if (s.botFellOff) {
        totalStandoffCombatPts -= 1.5 * focusStandoffMult;
      } else if (s.botWon) {
        totalStandoffCombatPts +=
          (0.5 + (sAcc >= 0.5 ? 0.25 : 0) + (sHs >= 0.3 ? 0.25 : 0)) * focusStandoffMult;
      } else {
        totalStandoffCombatPts -= 0.35 * focusStandoffMult;
      }
    }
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
      sw.aggression = Number(clamp(sw.aggression + 0.03, 0.35, 0.85).toFixed(2));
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

  const rewardBreakdown: AiRewardBreakdown = {
    avgNetReward: Number((totalMoves > 0 ? totalNetReward / totalMoves : 0).toFixed(2)),
    uniquenessPoints: Number(totalUniquenessPts.toFixed(1)),
    humanLikenessPoints: Number(totalHumanLikePts.toFixed(1)),
    trapSettingPoints: Number(totalTrapSettingPts.toFixed(1)),
    placementQualityPoints: Number(totalPlacementQualPts.toFixed(1)),
    powerUpMasteryPoints: Number(totalPowerUpMasteryPts.toFixed(1)),
    standoffCombatPoints: Number(totalStandoffCombatPts.toFixed(1)),
    repetitivenessPenalty: Number(totalRepetitivePen.toFixed(1)),
    selfFaultLosses,
    abilitySelfSabotageCount,
  };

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
    rewardBreakdown,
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
      installedLiveModelId:
        typeof parsed.installedLiveModelId === 'string' ? parsed.installedLiveModelId : null,
      activeModelLabel:
        typeof parsed.activeModelLabel === 'string' ? parsed.activeModelLabel : null,
      savedModels: Array.isArray(parsed.savedModels)
        ? parsed.savedModels.slice(-30)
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
  return getActiveEvolutionOverrideModel() ?? dataset.learnedModel;
}

export interface AiLearningSummary {
  generation: number;
  trainedForVersion: string;
  activeModelLabel: string | null;
  installedLiveModelId: string | null;
  savedModelsCount: number;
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
    activeModelLabel: dataset.activeModelLabel ?? null,
    installedLiveModelId: dataset.installedLiveModelId ?? null,
    savedModelsCount: dataset.savedModels?.length ?? 0,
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
    modelGeneration: dataset.learnedModel.generation,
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
    modelGeneration: dataset.learnedModel.generation,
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
          modelGeneration: matchSample.modelGeneration ?? dataset.learnedModel.generation,
          modelId:
            matchSample.modelId ??
            dataset.installedLiveModelId ??
            `bundled-gen-${dataset.learnedModel.generation}`,
          modelLabel:
            matchSample.modelLabel ??
            dataset.activeModelLabel ??
            `Gen #${dataset.learnedModel.generation} (v${dataset.learnedModel.trainedForVersion || APP_VERSION})`,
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
    modelGeneration: dataset.learnedModel.generation,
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

  const activeModelGen = dataset.learnedModel.generation;
  const activeModelId =
    dataset.installedLiveModelId ?? `bundled-gen-${activeModelGen}`;
  const activeModelLabel =
    dataset.activeModelLabel ??
    `Gen #${activeModelGen} (v${dataset.learnedModel.trainedForVersion || APP_VERSION})`;

  const matchSample: RecordedMatchSample = {
    ts: Date.now(),
    ver: APP_VERSION,
    source,
    modelGeneration: activeModelGen,
    modelId: activeModelId,
    modelLabel: activeModelLabel,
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

// ============================================================================
// Live OTA AI Model Updates, Model Archive & AI Lab Admin Distribution
// ============================================================================

const MAX_SAVED_MODELS = 30;

function normalizeTrainedModel(raw: Partial<BotTrainedModel> | null | undefined): BotTrainedModel {
  if (!raw || typeof raw !== 'object') return cloneModel(SHIPPED_MODEL);
  return {
    ...cloneModel(SHIPPED_MODEL),
    ...raw,
    pullWeights: {
      ...SHIPPED_MODEL.pullWeights,
      ...(raw.pullWeights ?? {}),
    },
    placementWeights: {
      ...SHIPPED_MODEL.placementWeights,
      ...(raw.placementWeights ?? {}),
    },
    abilityWeights: {
      ...SHIPPED_MODEL.abilityWeights,
      ...(raw.abilityWeights ?? {}),
      powerUpPreference: {
        ...(SHIPPED_MODEL.abilityWeights.powerUpPreference ?? {}),
        ...(raw.abilityWeights?.powerUpPreference ?? {}),
      },
      abilityProfiles: {
        ...(SHIPPED_MODEL.abilityWeights.abilityProfiles ?? {}),
        ...(raw.abilityWeights?.abilityProfiles ?? {}),
      },
    },
    standoffWeights: {
      ...SHIPPED_MODEL.standoffWeights,
      ...(raw.standoffWeights ?? {}),
    },
  };
}

function upsertLocalSavedModel(snapshot: SavedAiModelSnapshot): void {
  const existing = dataset.savedModels ?? [];
  const filtered = existing.filter((s) => s.id !== snapshot.id);
  dataset.savedModels = [snapshot, ...filtered].slice(0, MAX_SAVED_MODELS);
}

interface CloudAiModelRow {
  id: number;
  generation: number;
  label: string;
  client_version: string;
  evaluated_matches: number;
  evaluated_moves: number;
  evaluated_standoffs: number;
  notes?: string | null;
  weights: Partial<BotTrainedModel>;
  is_active: boolean;
  created_at: string;
}

function mapCloudRowToSnapshot(row: CloudAiModelRow): SavedAiModelSnapshot {
  const norm = normalizeTrainedModel(row.weights);
  norm.generation = Number(row.generation || norm.generation || 1);
  norm.trainedForVersion = row.client_version || norm.trainedForVersion || APP_VERSION;
  norm.evaluatedMatches = Number(row.evaluated_matches ?? norm.evaluatedMatches ?? 0);
  norm.evaluatedMoves = Number(row.evaluated_moves ?? norm.evaluatedMoves ?? 0);
  norm.evaluatedStandoffs = Number(row.evaluated_standoffs ?? norm.evaluatedStandoffs ?? 0);
  return {
    id: `cloud-${row.id}`,
    cloudId: row.id,
    label: row.label || `Gen #${norm.generation}`,
    generation: norm.generation,
    trainedForVersion: norm.trainedForVersion,
    trainedAt: row.created_at || norm.trainedAt || new Date().toISOString(),
    evaluatedMatches: norm.evaluatedMatches,
    evaluatedMoves: norm.evaluatedMoves,
    evaluatedStandoffs: norm.evaluatedStandoffs ?? 0,
    notes: row.notes ?? undefined,
    isLiveGlobal: Boolean(row.is_active),
    source: 'SUPABASE_CLOUD',
    model: norm,
  };
}

/** Fetches all saved AI models from Supabase `public.jenga_ai_models`. */
export async function fetchCloudAiModels(): Promise<{
  models: SavedAiModelSnapshot[];
  available: boolean;
}> {
  const cfg = supabaseMultiplayer.getConfig();
  if (!cfg.isConfigured || !cfg.url || !cfg.anonKey) {
    return { models: [], available: false };
  }
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `${cfg.url.replace(/\/+$/, '')}/rest/v1/jenga_ai_models?select=*&order=created_at.desc&limit=40`,
      {
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
        },
        signal: controller.signal,
      }
    );
    clearTimeout(tid);
    if (!res.ok) return { models: [], available: false };
    const rows = (await res.json()) as CloudAiModelRow[];
    if (!Array.isArray(rows)) return { models: [], available: false };
    return {
      models: rows.map(mapCloudRowToSnapshot),
      available: true,
    };
  } catch {
    return { models: [], available: false };
  }
}

/**
 * Checks Supabase for the live published AI model (`is_active = true`) when entering
 * "Local & Bot Mode". If a different model/Gen is live, downloads & hot-swaps it
 * immediately with ZERO client restart required!
 */
export async function checkAndInstallLiveAiUpdate(
  onProgress?: (percent: number, stage: string) => void
): Promise<AiOtaUpdateResult> {
  const fromGen = dataset.learnedModel.generation;
  const cfg = supabaseMultiplayer.getConfig();
  if (!cfg.isConfigured || !cfg.url || !cfg.anonKey) {
    return { status: 'offline', fromGen, toGen: fromGen };
  }

  try {
    onProgress?.(14, 'Checking for live AI Brain updates...');
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(
      `${cfg.url.replace(/\/+$/, '')}/rest/v1/jenga_ai_models?select=*&is_active=eq.true&order=created_at.desc&limit=1`,
      {
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${cfg.anonKey}`,
        },
        signal: controller.signal,
      }
    );
    clearTimeout(tid);
    if (!res.ok) {
      return { status: 'offline', fromGen, toGen: fromGen };
    }
    const rows = (await res.json()) as CloudAiModelRow[];
    const activeRow = Array.isArray(rows) ? rows[0] : null;
    if (!activeRow || !activeRow.weights) {
      return { status: 'up-to-date', fromGen, toGen: fromGen };
    }

    const remoteSnap = mapCloudRowToSnapshot(activeRow);
    const alreadyInstalled =
      dataset.installedLiveModelId === remoteSnap.id &&
      dataset.learnedModel.generation === remoteSnap.generation;

    if (alreadyInstalled) {
      return {
        status: 'up-to-date',
        fromGen,
        toGen: fromGen,
        label: remoteSnap.label,
        modelId: remoteSnap.id,
      };
    }

    // Smooth visual progress stages while hot-swapping & persisting the new AI Brain
    onProgress?.(42, `Downloading ${remoteSnap.label} (Gen #${remoteSnap.generation})...`);
    await new Promise((r) => setTimeout(r, 180));

    // Archive current model locally before swapping so user/admin never loses it
    if ((dataset.savedModels ?? []).length === 0) {
      upsertLocalSavedModel({
        id: `local-pre-ota-gen-${fromGen}-${Date.now()}`,
        label: dataset.activeModelLabel || `Previous Gen #${fromGen}`,
        generation: fromGen,
        trainedForVersion: dataset.learnedModel.trainedForVersion || APP_VERSION,
        trainedAt: dataset.learnedModel.trainedAt || new Date().toISOString(),
        evaluatedMatches: dataset.learnedModel.evaluatedMatches,
        evaluatedMoves: dataset.learnedModel.evaluatedMoves,
        evaluatedStandoffs: dataset.learnedModel.evaluatedStandoffs ?? 0,
        source: 'LOCAL_ARCHIVE',
        model: cloneModel(dataset.learnedModel),
      });
    }

    onProgress?.(74, `Applying Gen #${remoteSnap.generation} weights live...`);
    await new Promise((r) => setTimeout(r, 160));

    // Hot-swap active model immediately — zero client restart required!
    dataset.learnedModel = cloneModel(remoteSnap.model);
    dataset.installedLiveModelId = remoteSnap.id;
    dataset.activeModelLabel = remoteSnap.label;
    upsertLocalSavedModel(remoteSnap);
    await persistDataset();
    notifyListeners();

    onProgress?.(100, `AI Brain Gen #${remoteSnap.generation} is now active!`);
    return {
      status: 'updated',
      fromGen,
      toGen: remoteSnap.generation,
      label: remoteSnap.label,
      modelId: remoteSnap.id,
    };
  } catch {
    return { status: 'offline', fromGen, toGen: fromGen };
  }
}

/** Returns all saved local + Supabase cloud models + bundled baseline for the AI Lab Model Manager.
 *  When Supabase cloud is reachable, automatically prunes any locally cached models that no longer
 *  exist in the cloud (preserving only cloud models + the bundled baseline). */
export async function listAllSavedAndCloudModels(): Promise<{
  models: SavedAiModelSnapshot[];
  activeGlobalId: string | null;
  activeLocalGen: number;
  cloudAvailable: boolean;
  prunedLocalCount: number;
}> {
  const { models: cloudModels, available: cloudAvailable } = await fetchCloudAiModels();
  const byId = new Map<string, SavedAiModelSnapshot>();
  let activeGlobalId: string | null = null;

  for (const cm of cloudModels) {
    byId.set(cm.id, cm);
    if (cm.isLiveGlobal && !activeGlobalId) {
      activeGlobalId = cm.id;
    }
  }

  let prunedLocalCount = 0;
  if (cloudAvailable) {
    // Cloud is authoritative: remove any locally saved models that are no longer in Supabase cloud!
    const prevLocal = dataset.savedModels ?? [];
    const survivingLocal = prevLocal.filter(
      (lm) => lm.source === 'BUNDLED' || byId.has(lm.id)
    );
    prunedLocalCount = Math.max(0, prevLocal.length - survivingLocal.length);

    // Sync local savedModels cache cleanly with current cloud models
    const syncedCache = cloudModels.slice(0, MAX_SAVED_MODELS);
    const cacheChanged =
      prunedLocalCount > 0 || syncedCache.length !== prevLocal.length;
    dataset.savedModels = syncedCache;
    if (dataset.installedLiveModelId && !byId.has(dataset.installedLiveModelId)) {
      dataset.installedLiveModelId = null;
    }
    if (cacheChanged) {
      await persistDataset();
      notifyListeners();
    }
  } else {
    // Offline fallback: show local archive so user can still inspect cached models
    for (const lm of dataset.savedModels ?? []) {
      if (!byId.has(lm.id)) {
        byId.set(lm.id, { ...lm, isLiveGlobal: lm.id === activeGlobalId });
      }
    }
  }

  // Always include the bundled shipped model as a safe rollback baseline
  const bundledId = `bundled-v${SHIPPED_MODEL.trainedForVersion}-gen-${SHIPPED_MODEL.generation}`;
  if (!byId.has(bundledId)) {
    byId.set(bundledId, {
      id: bundledId,
      label: `Bundled Gen #${SHIPPED_MODEL.generation} (v${SHIPPED_MODEL.trainedForVersion})`,
      generation: SHIPPED_MODEL.generation,
      trainedForVersion: SHIPPED_MODEL.trainedForVersion,
      trainedAt: SHIPPED_MODEL.trainedAt,
      evaluatedMatches: SHIPPED_MODEL.evaluatedMatches,
      evaluatedMoves: SHIPPED_MODEL.evaluatedMoves,
      evaluatedStandoffs: SHIPPED_MODEL.evaluatedStandoffs ?? 0,
      source: 'BUNDLED',
      model: cloneModel(SHIPPED_MODEL),
    });
  }

  const merged = Array.from(byId.values()).sort((a, b) => {
    if (a.isLiveGlobal && !b.isLiveGlobal) return -1;
    if (!a.isLiveGlobal && b.isLiveGlobal) return 1;
    if (b.generation !== a.generation) return b.generation - a.generation;
    return new Date(b.trainedAt).getTime() - new Date(a.trainedAt).getTime();
  });

  return {
    models: merged,
    activeGlobalId,
    activeLocalGen: dataset.learnedModel.generation,
    cloudAvailable,
    prunedLocalCount,
  };
}

/** Uploads a model snapshot to Supabase `public.jenga_ai_models` and returns its cloud row snapshot. */
async function uploadModelSnapshotToCloud(
  snapshot: SavedAiModelSnapshot,
  isActive = false
): Promise<{ cloudSnapshot: SavedAiModelSnapshot | null; error?: string }> {
  const cfg = supabaseMultiplayer.getConfig();
  if (!cfg.isConfigured || !cfg.url || !cfg.anonKey) {
    return { cloudSnapshot: null, error: 'Supabase is not configured.' };
  }
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${cfg.url.replace(/\/+$/, '')}/rest/v1/jenga_ai_models`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
        Authorization: `Bearer ${cfg.anonKey}`,
        Prefer: 'return=representation',
      },
      body: JSON.stringify({
        generation: snapshot.generation,
        label: snapshot.label,
        client_version: snapshot.trainedForVersion || APP_VERSION,
        evaluated_matches: snapshot.evaluatedMatches,
        evaluated_moves: snapshot.evaluatedMoves,
        evaluated_standoffs: snapshot.evaluatedStandoffs,
        notes: snapshot.notes ?? null,
        weights: snapshot.model,
        is_active: isActive,
      }),
      signal: controller.signal,
    });
    clearTimeout(tid);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        cloudSnapshot: null,
        error: `Cloud upload failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 120)}` : ''}`,
      };
    }
    const rows = (await res.json()) as CloudAiModelRow[];
    const inserted = Array.isArray(rows) ? rows[0] : null;
    if (!inserted) return { cloudSnapshot: null, error: 'No row returned from Supabase.' };
    return { cloudSnapshot: mapCloudRowToSnapshot(inserted) };
  } catch (err) {
    return {
      cloudSnapshot: null,
      error: err instanceof Error ? err.message : 'Network error uploading model.',
    };
  }
}

/** Applies an evolved 6-AI champion model locally and uploads it to the Supabase cloud model list. */
export async function applyAndUploadEvolvedModel(
  evolvedModel: BotTrainedModel,
  label: string,
  notes: string
): Promise<{ snapshot: SavedAiModelSnapshot; cloudSaved: boolean; error?: string }> {
  let maxCloudGen = dataset.learnedModel.generation;
  try {
    const cloudRes = await fetchCloudAiModels();
    for (const cm of cloudRes.models) {
      if (cm.generation > maxCloudGen) maxCloudGen = cm.generation;
    }
  } catch {
    // Use local generation fallback
  }

  const nextGen = maxCloudGen + 1;
  const normalized = cloneModel(normalizeTrainedModel(evolvedModel));
  normalized.generation = nextGen;
  normalized.trainedForVersion = APP_VERSION;
  normalized.trainedAt = new Date().toISOString();
  normalized.evaluatedMatches = Math.max(normalized.evaluatedMatches, dataset.matches.length);
  normalized.evaluatedMoves = Math.max(normalized.evaluatedMoves, dataset.moves.length);
  normalized.evaluatedStandoffs = Math.max(
    normalized.evaluatedStandoffs ?? 0,
    dataset.standoffs.length
  );

  // Replace Gen # placeholder if label had a provisional generation number
  const finalLabel = label.replace(/Gen #\d+/i, `Gen #${nextGen}`).trim();

  dataset.learnedModel = normalized;
  dataset.activeModelLabel = finalLabel;

  const baseSnap: SavedAiModelSnapshot = {
    id: `evo-gen-${nextGen}-${Date.now()}`,
    label: finalLabel,
    generation: nextGen,
    trainedForVersion: APP_VERSION,
    trainedAt: normalized.trainedAt,
    evaluatedMatches: normalized.evaluatedMatches,
    evaluatedMoves: normalized.evaluatedMoves,
    evaluatedStandoffs: normalized.evaluatedStandoffs ?? 0,
    notes,
    source: 'LOCAL_ARCHIVE',
    model: normalized,
  };

  let finalSnap = baseSnap;
  let cloudSaved = false;
  let error: string | undefined;

  const up = await uploadModelSnapshotToCloud(baseSnap, false);
  if (up.cloudSnapshot) {
    finalSnap = up.cloudSnapshot;
    cloudSaved = true;
  } else {
    error = up.error;
  }

  upsertLocalSavedModel(finalSnap);
  await persistDataset();
  notifyListeners();
  return { snapshot: finalSnap, cloudSaved, error };
}

/** Saves the current active AI model to the local archive (and optionally Supabase cloud). */
export async function saveCurrentModelSnapshot(
  label?: string,
  notes?: string,
  uploadToCloud = true
): Promise<{ snapshot: SavedAiModelSnapshot; cloudSaved: boolean; error?: string }> {
  const cur = cloneModel(dataset.learnedModel);
  const nowIso = new Date().toISOString();
  const baseSnap: SavedAiModelSnapshot = {
    id: `local-gen-${cur.generation}-${Date.now()}`,
    label: label?.trim() || `Gen #${cur.generation} Snapshot (${cur.evaluatedMoves} moves)`,
    generation: cur.generation,
    trainedForVersion: cur.trainedForVersion || APP_VERSION,
    trainedAt: nowIso,
    evaluatedMatches: Math.max(cur.evaluatedMatches, dataset.matches.length),
    evaluatedMoves: Math.max(cur.evaluatedMoves, dataset.moves.length),
    evaluatedStandoffs: Math.max(cur.evaluatedStandoffs ?? 0, dataset.standoffs.length),
    notes: notes?.trim() || undefined,
    source: 'LOCAL_ARCHIVE',
    model: cur,
  };

  let finalSnap = baseSnap;
  let cloudSaved = false;
  let error: string | undefined;

  if (uploadToCloud) {
    const up = await uploadModelSnapshotToCloud(baseSnap, false);
    if (up.cloudSnapshot) {
      finalSnap = up.cloudSnapshot;
      cloudSaved = true;
    } else {
      error = up.error;
    }
  }

  upsertLocalSavedModel(finalSnap);
  await persistDataset();
  notifyListeners();
  return { snapshot: finalSnap, cloudSaved, error };
}

/** Instantly hot-swaps any saved/archived/previous AI model locally (zero restart). */
export async function loadModelSnapshotLocally(snapshot: SavedAiModelSnapshot): Promise<void> {
  dataset.learnedModel = cloneModel(normalizeTrainedModel(snapshot.model));
  dataset.activeModelLabel = snapshot.label;
  if (snapshot.source === 'SUPABASE_CLOUD') {
    dataset.installedLiveModelId = snapshot.id;
  }
  upsertLocalSavedModel(snapshot);
  await persistDataset();
  notifyListeners();
}

/** Deletes a local-only saved model snapshot from the local archive. */
export async function deleteLocalModelSnapshot(snapshotId: string): Promise<void> {
  dataset.savedModels = (dataset.savedModels ?? []).filter((s) => s.id !== snapshotId);
  await persistDataset();
  notifyListeners();
}

/**
 * Sets ANY saved model (upgrade OR rollback to an earlier Gen!) as the LIVE global model
 * in Supabase `public.jenga_ai_models` so all players auto-download it when opening Local & Bot Mode.
 */
export async function setGlobalLiveAiModel(
  snapshot: SavedAiModelSnapshot
): Promise<{ ok: boolean; cloudId?: number; error?: string }> {
  const cfg = supabaseMultiplayer.getConfig();
  if (!cfg.isConfigured || !cfg.url || !cfg.anonKey) {
    return { ok: false, error: 'Supabase is not configured.' };
  }

  let targetCloudId = snapshot.cloudId;
  let targetSnap = snapshot;

  // If this snapshot only exists locally/bundled, upload it to Supabase first!
  if (!targetCloudId) {
    const up = await uploadModelSnapshotToCloud(snapshot, false);
    if (!up.cloudSnapshot?.cloudId) {
      return { ok: false, error: up.error || 'Could not upload model to Supabase.' };
    }
    targetCloudId = up.cloudSnapshot.cloudId;
    targetSnap = up.cloudSnapshot;
  }

  const baseUrl = cfg.url.replace(/\/+$/, '');
  const headers = {
    'Content-Type': 'application/json',
    apikey: cfg.anonKey,
    Authorization: `Bearer ${cfg.anonKey}`,
  };

  try {
    // 1. Try atomic Postgres RPC first (cleanest, single transaction)
    const rpcRes = await fetch(`${baseUrl}/rest/v1/rpc/set_active_jenga_ai_model`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target_model_id: targetCloudId }),
    });

    if (!rpcRes.ok) {
      // 2. Fallback: deactivate all active rows, then activate targetCloudId
      await fetch(`${baseUrl}/rest/v1/jenga_ai_models?is_active=eq.true`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ is_active: false }),
      });
      const actRes = await fetch(`${baseUrl}/rest/v1/jenga_ai_models?id=eq.${targetCloudId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ is_active: true }),
      });
      if (!actRes.ok) {
        const txt = await actRes.text().catch(() => '');
        return {
          ok: false,
          error: `Failed to publish live model (HTTP ${actRes.status})${txt ? `: ${txt.slice(0, 120)}` : ''}`,
        };
      }
    }

    // Also hot-swap locally so admin immediately runs the newly published model
    dataset.savedModels = (dataset.savedModels ?? []).map((s) => ({
      ...s,
      isLiveGlobal: false,
    }));
    const liveSnap: SavedAiModelSnapshot = {
      ...targetSnap,
      cloudId: targetCloudId,
      id: `cloud-${targetCloudId}`,
      isLiveGlobal: true,
      source: 'SUPABASE_CLOUD',
    };
    dataset.learnedModel = cloneModel(normalizeTrainedModel(liveSnap.model));
    dataset.installedLiveModelId = liveSnap.id;
    dataset.activeModelLabel = liveSnap.label;
    upsertLocalSavedModel(liveSnap);
    await persistDataset();
    notifyListeners();

    return { ok: true, cloudId: targetCloudId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error publishing live model.',
    };
  }
}

/**
 * One-Click AI Lab Patcher:
 * 1. Fetches global telemetry from Supabase `public.jenga_ai_telemetry` and merges with local data.
 * 2. Evaluates all moves, abilities & standoffs and trains a brand-new `Gen #(N+1)` model.
 * 3. Saves the new model to both local archive & Supabase `public.jenga_ai_models`.
 * 4. Optionally publishes it live for everyone immediately!
 */
export async function patchAndUpgradeAiModel(options?: {
  label?: string;
  notes?: string;
  publishLive?: boolean;
  focus?: AiTrainingFocus;
  dataScope?: AiDataScope;
  onProgress?: (pct: number, stage: string) => void;
}): Promise<AiPatchResult> {
  const prevGen = dataset.learnedModel.generation;
  options?.onProgress?.(15, 'Fetching global Supabase telemetry...');

  let cloudRowsCount = 0;
  const cfg = supabaseMultiplayer.getConfig();
  if (cfg.isConfigured && cfg.url && cfg.anonKey) {
    try {
      const controller = new AbortController();
      const tid = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(
        `${cfg.url.replace(/\/+$/, '')}/rest/v1/jenga_ai_telemetry?select=*&order=created_at.desc&limit=400`,
        {
          headers: {
            apikey: cfg.anonKey,
            Authorization: `Bearer ${cfg.anonKey}`,
          },
          signal: controller.signal,
        }
      );
      clearTimeout(tid);
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          created_at?: string;
          client_version?: string;
          difficulty?: BotDifficulty;
          preset_mode?: GamePresetMode;
          rules_mode?: GameRulesMode;
          bot_won?: boolean;
          total_moves?: number;
          peak_layers?: number;
          payload?: {
            source?: AiMatchSource;
            modelGeneration?: number;
            modelId?: string | null;
            modelLabel?: string | null;
            moves?: RecordedMoveSample[];
            abilities?: RecordedAbilitySample[];
            standoffs?: RecordedStandoffSample[];
            reason?: string;
          };
        }>;
        if (Array.isArray(rows)) {
          cloudRowsCount = rows.length;
          // Merge & deduplicate cloud telemetry into dataset (preserving each row's modelGeneration!)
          const seenMoves = new Set(
            dataset.moves.map(
              (m) => `${m.ts}-${m.actorIsBot ? 1 : 0}-${m.survived ? 1 : 0}-${m.features.layerHeightNorm}`
            )
          );
          const seenStandoffs = new Set(
            dataset.standoffs.map(
              (s) => `${s.ts}-${s.botWon ? 1 : 0}-${s.shotsFired}-${s.damageDealt}`
            )
          );
          const seenMatches = new Set(
            dataset.matches.map((mt) => `${mt.ts}-${mt.difficulty}-${mt.totalMoves}-${mt.botWon ? 1 : 0}`)
          );
          for (const row of rows) {
            const rowGen =
              typeof row.payload?.modelGeneration === 'number'
                ? row.payload.modelGeneration
                : undefined;
            const mt: RecordedMatchSample = {
              ts: new Date(row.created_at || Date.now()).getTime(),
              ver: row.client_version || APP_VERSION,
              source: row.payload?.source ?? 'BOT_MATCH',
              modelGeneration: rowGen,
              modelId: row.payload?.modelId ?? null,
              modelLabel: row.payload?.modelLabel ?? null,
              difficulty: row.difficulty || 'NORMAL',
              presetMode: row.preset_mode || 'STANDARD',
              rulesMode: row.rules_mode || 'CLASSIC',
              botWon: Boolean(row.bot_won),
              totalMoves: Number(row.total_moves || 0),
              peakLayers: Number(row.peak_layers || 18),
              reason: row.payload?.reason || 'COLLAPSE',
            };
            const mKey = `${mt.ts}-${mt.difficulty}-${mt.totalMoves}-${mt.botWon ? 1 : 0}`;
            if (!seenMatches.has(mKey)) {
              seenMatches.add(mKey);
              dataset.matches.push(mt);
            }
            if (Array.isArray(row.payload?.moves)) {
              for (const mv of row.payload.moves) {
                if (!mv?.features) continue;
                const k = `${mv.ts}-${mv.actorIsBot ? 1 : 0}-${mv.survived ? 1 : 0}-${mv.features.layerHeightNorm}`;
                if (!seenMoves.has(k)) {
                  seenMoves.add(k);
                  dataset.moves.push({
                    ...mv,
                    modelGeneration: mv.modelGeneration ?? rowGen,
                  });
                }
              }
            }
            if (Array.isArray(row.payload?.abilities)) {
              for (const ab of row.payload.abilities) {
                if (ab?.powerUp) {
                  dataset.abilities.push({
                    ...ab,
                    modelGeneration: ab.modelGeneration ?? rowGen,
                  });
                }
              }
            }
            if (Array.isArray(row.payload?.standoffs)) {
              for (const st of row.payload.standoffs) {
                if (!st) continue;
                const sk = `${st.ts}-${st.botWon ? 1 : 0}-${st.shotsFired}-${st.damageDealt}`;
                if (!seenStandoffs.has(sk)) {
                  seenStandoffs.add(sk);
                  dataset.standoffs.push({
                    ...st,
                    modelGeneration: st.modelGeneration ?? rowGen,
                  });
                }
              }
            }
          }
          dataset.moves = dataset.moves.slice(-MAX_STORED_MOVES);
          dataset.abilities = dataset.abilities.slice(-MAX_STORED_ABILITIES);
          dataset.standoffs = dataset.standoffs.slice(-MAX_STORED_STANDOFFS);
          dataset.matches = dataset.matches.slice(-MAX_STORED_MATCHES);
          dataset.totalMovesEver = Math.max(dataset.totalMovesEver, dataset.moves.length);
          dataset.totalMatchesEver = Math.max(dataset.totalMatchesEver, dataset.matches.length);
          dataset.totalStandoffsEver = Math.max(
            dataset.totalStandoffsEver,
            dataset.standoffs.length
          );
        }
      }
    } catch {
      // Proceed with local data if offline
    }
  }

  // Filter telemetry strictly to data recorded by the MOST UPDATED AI model (not old gens!)
  // Keep human reference moves so human-likeness reward scoring stays accurate.
  const allTaggedGens = [
    ...dataset.moves.map((m) => m.modelGeneration),
    ...dataset.matches.map((m) => m.modelGeneration),
    ...dataset.standoffs.map((s) => s.modelGeneration),
  ].filter((g): g is number => typeof g === 'number' && Number.isFinite(g));

  const dataScope: AiDataScope = options?.dataScope ?? 'LATEST_GEN';
  const focus: AiTrainingFocus = options?.focus ?? 'BALANCED';

  let targetFilterGen: number | null = null;
  if (dataScope !== 'ALL_DATA') {
    const baseGen = allTaggedGens.some((g) => g >= prevGen)
      ? prevGen
      : allTaggedGens.length > 0
        ? Math.max(...allTaggedGens)
        : null;
    if (baseGen !== null) {
      targetFilterGen = dataScope === 'LAST_2_GENS' ? Math.max(1, baseGen - 1) : baseGen;
    }
  }

  const filteredMoves =
    targetFilterGen !== null
      ? dataset.moves.filter(
          (m) =>
            !m.actorIsBot ||
            (typeof m.modelGeneration === 'number' && m.modelGeneration >= targetFilterGen!)
        )
      : dataset.moves;
  const filteredAbilities =
    targetFilterGen !== null
      ? dataset.abilities.filter(
          (a) =>
            !a.actorIsBot ||
            (typeof a.modelGeneration === 'number' && a.modelGeneration >= targetFilterGen!)
        )
      : dataset.abilities;
  const filteredStandoffs =
    targetFilterGen !== null
      ? dataset.standoffs.filter(
          (s) => typeof s.modelGeneration === 'number' && s.modelGeneration >= targetFilterGen!
        )
      : dataset.standoffs;
  const filteredMatches =
    targetFilterGen !== null
      ? dataset.matches.filter(
          (mt) =>
            typeof mt.modelGeneration === 'number' && mt.modelGeneration >= targetFilterGen!
        )
      : dataset.matches;

  const skippedOldSamples =
    Math.max(0, dataset.moves.length - filteredMoves.length) +
    Math.max(0, dataset.matches.length - filteredMatches.length);

  options?.onProgress?.(
    52,
    targetFilterGen !== null
      ? `Evaluating Gen #${targetFilterGen} data (${filteredMoves.length} moves, skipped ${skippedOldSamples} old)...`
      : 'Evaluating dataset & training next Gen weights...'
  );

  // Archive previous model before patching
  upsertLocalSavedModel({
    id: `local-gen-${prevGen}-${Date.now() - 1}`,
    label: dataset.activeModelLabel || `Gen #${prevGen} (Pre-Patch)`,
    generation: prevGen,
    trainedForVersion: dataset.learnedModel.trainedForVersion || APP_VERSION,
    trainedAt: dataset.learnedModel.trainedAt || new Date().toISOString(),
    evaluatedMatches: dataset.learnedModel.evaluatedMatches,
    evaluatedMoves: dataset.learnedModel.evaluatedMoves,
    evaluatedStandoffs: dataset.learnedModel.evaluatedStandoffs ?? 0,
    source: 'LOCAL_ARCHIVE',
    model: cloneModel(dataset.learnedModel),
  });

  // Train incrementally on top of the CURRENT active model using ONLY the filtered latest-gen dataset!
  const trainingSlice: AiLearningDataset = {
    ...dataset,
    moves: filteredMoves,
    abilities: filteredAbilities,
    standoffs: filteredStandoffs,
    matches: filteredMatches,
  };
  const report = evaluateAndTrainDataset(trainingSlice, APP_VERSION, true, true, focus);
  dataset.learnedModel = cloneModel(trainingSlice.learnedModel);
  dataset.updateReports = [...dataset.updateReports, report].slice(-MAX_STORED_REPORTS);

  // Guarantee generation strictly increments by +1 on manual patch
  if (dataset.learnedModel.generation <= prevGen) {
    dataset.learnedModel.generation = prevGen + 1;
    report.generation = dataset.learnedModel.generation;
  }
  const nextGen = dataset.learnedModel.generation;
  const patchLabel =
    options?.label?.trim() ||
    `Gen #${nextGen} Patch (${filteredMoves.length} moves · ${filteredStandoffs.length} duels)`;
  dataset.activeModelLabel = patchLabel;

  options?.onProgress?.(78, `Saving Gen #${nextGen} to archive & Supabase...`);
  const saved = await saveCurrentModelSnapshot(patchLabel, options?.notes, true);

  let publishedLive = false;
  let pubError = saved.error;
  if (options?.publishLive) {
    options?.onProgress?.(92, `Publishing Gen #${nextGen} live for all players...`);
    const pub = await setGlobalLiveAiModel(saved.snapshot);
    publishedLive = pub.ok;
    if (!pub.ok) pubError = pub.error;
  }

  options?.onProgress?.(100, `Gen #${nextGen} ready!`);
  return {
    ok: true,
    prevGen,
    nextGen,
    filteredModelGen: targetFilterGen,
    skippedOldSamples,
    cloudTelemetryRows: cloudRowsCount,
    totalMatches: filteredMatches.length,
    totalMoves: filteredMoves.length,
    totalStandoffs: filteredStandoffs.length,
    botWinRatePct: Math.round(report.botWinRate),
    survivalRatePct: Math.round(report.pullSurvivalRate),
    rewardBreakdown: report.rewardBreakdown,
    snapshot: saved.snapshot,
    cloudSaved: saved.cloudSaved,
    publishedLive,
    error: pubError,
  };
}
