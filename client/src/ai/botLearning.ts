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
} from '../types';
import { APP_VERSION } from '../utils/updater';

const LOCAL_STORAGE_KEY = 'timberstack_ai_learning_v1';
const MAX_STORED_MOVES = 1500;
const MAX_STORED_ABILITIES = 600;
const MAX_STORED_MATCHES = 300;
const MAX_STORED_REPORTS = 24;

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

export interface BotAbilityWeights {
  divineMinRisk: number;
  lawAndOrderMinRisk: number;
  doublePullMinRisk: number;
  speedrunMaxRisk: number;
  offTurnAmbushDelayMs: number;
  powerUpPreference: Partial<Record<PowerUpType, number>>;
}

export interface BotTrainedModel {
  trainedForVersion: string;
  generation: number;
  trainedAt: string;
  evaluatedMatches: number;
  evaluatedMoves: number;
  pullWeights: BotPullWeights;
  placementWeights: BotPlacementWeights;
  abilityWeights: BotAbilityWeights;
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
  actorWonMatch: boolean;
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
  botWinRate: number;
  pullSurvivalRate: number;
  topAbilities: string[];
  adjustmentsSummary: string[];
}

export interface AiLearningDataset {
  schemaVersion: 1;
  lastEvaluatedVersion: string;
  totalMovesEver: number;
  totalMatchesEver: number;
  botWinsEver: number;
  learnedModel: BotTrainedModel;
  moves: RecordedMoveSample[];
  abilities: RecordedAbilitySample[];
  matches: RecordedMatchSample[];
  updateReports: AiUpdateEvaluationReport[];
}

const SHIPPED_MODEL: BotTrainedModel = shippedWeightsJson as BotTrainedModel;

const WEIGHT_BOUNDS: Record<keyof BotPullWeights, [number, number]> = {
  fullThreeCenter: [95, 220],
  fullThreeEdge: [80, 190],
  twoWithCenterEdge: [15, 95],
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
    },
  };
}

function createEmptyDataset(): AiLearningDataset {
  return {
    schemaVersion: 1,
    lastEvaluatedVersion: '',
    totalMovesEver: SHIPPED_MODEL.evaluatedMoves ?? 0,
    totalMatchesEver: SHIPPED_MODEL.evaluatedMatches ?? 0,
    botWinsEver: 0,
    learnedModel: cloneModel(SHIPPED_MODEL),
    moves: [],
    abilities: [],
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
 * Evaluates accumulated AI move & match telemetry and trains updated weights
 * anchored to the latest shipped baseline priors.
 */
export function evaluateAndTrainDataset(
  ds: AiLearningDataset,
  targetVersion: string,
  recordCheckpoint: boolean
): AiUpdateEvaluationReport {
  // Start from shipped baseline priors (which themselves get updated every release via npm run ai:train!)
  const nextModel = cloneModel(SHIPPED_MODEL);
  const prior = SHIPPED_MODEL.pullWeights;
  const w = nextModel.pullWeights;

  const totalMoves = ds.moves.length;
  const totalMatches = ds.matches.length;
  const botWins = ds.matches.filter((m) => m.botWon).length;
  const survivedMoves = ds.moves.filter((m) => m.survived).length;

  const botWinRate = totalMatches > 0 ? botWins / totalMatches : 0.5;
  const baselineSurvival = totalMoves > 0 ? survivedMoves / totalMoves : 0.88;

  // 1. Train pull feature weights via regularized advantage gradient updates
  if (totalMoves >= 3) {
    const lr = clamp(6.0 / Math.sqrt(totalMoves + 12), 0.35, 2.4);
    for (const sample of ds.moves) {
      // Moves that survived earn positive advantage; collapses earn strong negative signal;
      // moves that trapped the next player into collapsing earn an extra tactical bonus!
      const rawReward = sample.survived
        ? 1.0 + (sample.causedNextTurnCollapse ? 0.35 : 0)
        : -2.2;
      const advantage = rawReward - (baselineSurvival * 1.0 - (1 - baselineSurvival) * 2.2);
      // Learn from both Bot moves and Human moves (imitation + reinforcement)
      const actorWeight = sample.actorIsBot ? 1.0 : 0.85;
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

      // Train placement balance vs support area weights
      if (sample.placement) {
        const pStep = step * 0.025;
        nextModel.placementWeights.supportAreaGain = clamp(
          nextModel.placementWeights.supportAreaGain +
            pStep * (sample.placement.supportArea - 1.5),
          2.0,
          6.5
        );
        nextModel.placementWeights.balanceErrorPenalty = clamp(
          nextModel.placementWeights.balanceErrorPenalty -
            pStep * (sample.placement.balanceErr - 0.15) * 4.5,
          3.5,
          16.0
        );
      }
    }

    // L2 shrinkage toward shipped prior + hard physical safety bounds
    for (const key of Object.keys(WEIGHT_BOUNDS) as Array<keyof BotPullWeights>) {
      const [lo, hi] = WEIGHT_BOUNDS[key];
      const blended = w[key] * 0.88 + prior[key] * 0.12;
      w[key] = Number(clamp(blended, lo, hi).toFixed(3));
    }
  }

  // 2. Evaluate & train per-ability win-rate preference multipliers
  const abilityStats = new Map<PowerUpType, { uses: number; wins: number; avgRisk: number }>();
  for (const ab of ds.abilities) {
    const cur = abilityStats.get(ab.powerUp) ?? { uses: 0, wins: 0, avgRisk: 0 };
    cur.uses += 1;
    if (ab.actorWonMatch) cur.wins += 1;
    cur.avgRisk += ab.towerRisk;
    abilityStats.set(ab.powerUp, cur);
  }

  const rankedAbilities: Array<{ powerUp: PowerUpType; lift: number; uses: number }> = [];
  for (const [pw, st] of abilityStats.entries()) {
    // Laplace-smoothed win rate vs baseline 0.5
    const smoothedWinRate = (st.wins + 1.5) / (st.uses + 3.0);
    const lift = Number(((smoothedWinRate - 0.5) * 40).toFixed(2));
    nextModel.abilityWeights.powerUpPreference[pw] = clamp(lift, -18, 24);
    rankedAbilities.push({ powerUp: pw, lift, uses: st.uses });
  }
  rankedAbilities.sort((a, b) => b.lift - a.lift);

  // Adaptive risk thresholds if bot is losing too many aggressive gambits or hoarding blessings
  if (totalMatches >= 4) {
    if (botWinRate < 0.45) {
      // Play tighter: trigger Divine Intervention / Law & Order earlier, require safer tower for Speedrun Wager
      nextModel.abilityWeights.divineMinRisk = clamp(
        SHIPPED_MODEL.abilityWeights.divineMinRisk - 0.04,
        0.14,
        0.42
      );
      nextModel.abilityWeights.speedrunMaxRisk = clamp(
        SHIPPED_MODEL.abilityWeights.speedrunMaxRisk - 0.06,
        0.22,
        0.55
      );
    } else if (botWinRate > 0.68) {
      // Save Divine Intervention for deeper late-game emergencies
      nextModel.abilityWeights.divineMinRisk = clamp(
        SHIPPED_MODEL.abilityWeights.divineMinRisk + 0.03,
        0.16,
        0.45
      );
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

  const adjustmentsSummary: string[] = [];
  for (const key of Object.keys(prior) as Array<keyof BotPullWeights>) {
    const delta = w[key] - prior[key];
    if (Math.abs(delta) >= 1.5 || (key === 'layerHeightGain' && Math.abs(delta) >= 0.08)) {
      adjustmentsSummary.push(
        `${key}: ${prior[key]} -> ${w[key]} (${delta >= 0 ? '+' : ''}${delta.toFixed(2)})`
      );
    }
  }

  const report: AiUpdateEvaluationReport = {
    version: targetVersion,
    evaluatedAt: nextModel.trainedAt,
    generation: nextGen,
    matchesAnalyzed: nextModel.evaluatedMatches,
    movesAnalyzed: nextModel.evaluatedMoves,
    botWinRate: Number((botWinRate * 100).toFixed(1)),
    pullSurvivalRate: Number((baselineSurvival * 100).toFixed(1)),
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
  features: PullFeatureVector;
  placement?: {
    supportArea: number;
    supportCount: number;
    balanceErr: number;
  };
} | null = null;

let currentMatchAbilities: Array<{
  actorId: string;
  actorIsBot: boolean;
  powerUp: PowerUpType;
  timing: 'PRE_PULL' | 'POST_COMMIT' | 'OFF_TURN';
  towerRisk: number;
}> = [];

let currentMatchMovesBuffer: RecordedMoveSample[] = [];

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
            },
          }
        : base.learnedModel,
      moves: Array.isArray(parsed.moves) ? parsed.moves.slice(-MAX_STORED_MOVES) : [],
      abilities: Array.isArray(parsed.abilities)
        ? parsed.abilities.slice(-MAX_STORED_ABILITIES)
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

  // Pick whichever store has richer accumulated telemetry (disk survives reinstalls/updates!)
  if (diskDs && localDs) {
    dataset =
      diskDs.totalMovesEver >= localDs.totalMovesEver ? diskDs : localDs;
  } else if (diskDs) {
    dataset = diskDs;
  } else if (localDs) {
    dataset = localDs;
  }

  // Every app update (or first launch on this version): evaluate saved data & retrain!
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
  botWinRatePct: number | null;
  latestReport: AiUpdateEvaluationReport | null;
}

export function getAiLearningSummary(): AiLearningSummary {
  const matches = dataset.totalMatchesEver;
  const wins = dataset.botWinsEver;
  return {
    generation: dataset.learnedModel.generation,
    trainedForVersion: dataset.learnedModel.trainedForVersion || APP_VERSION,
    totalMovesLearned: Math.max(
      dataset.totalMovesEver,
      dataset.learnedModel.evaluatedMoves,
      dataset.moves.length
    ),
    totalMatchesLearned: Math.max(
      matches,
      dataset.learnedModel.evaluatedMatches,
      dataset.matches.length
    ),
    botWinRatePct:
      dataset.matches.length > 0
        ? Math.round(
            (dataset.matches.filter((m) => m.botWon).length / dataset.matches.length) * 100
          )
        : matches > 0
          ? Math.round((wins / matches) * 100)
          : null,
    latestReport:
      dataset.updateReports[dataset.updateReports.length - 1] ?? null,
  };
}

/** Resets transient per-match buffers when a new Bot Match starts or rematches. */
export function startNewBotMatchTelemetry(): void {
  pendingMove = null;
  currentMatchAbilities = [];
  currentMatchMovesBuffer = [];
}

/** Records a committed block pull (from Bot OR Human in local/online play) for AI learning. */
export function recordPendingPullMove(params: {
  blocks: readonly BlockState[];
  blockId: number;
  actorId?: string;
  actorIsBot: boolean;
  difficulty: BotDifficulty;
  wantsMysteryPowerUp: boolean;
}): void {
  const target = params.blocks.find((b) => b.id === params.blockId);
  if (!target) return;
  pendingMove = {
    actorId: params.actorId ?? (params.actorIsBot ? 'bot' : 'human'),
    actorIsBot: params.actorIsBot,
    difficulty: params.difficulty,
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
  if (!pendingMove) {
    // Even if collapse happened before committing 0.35 units, credit the previous opponent move as a successful trap!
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
    features: pendingMove.features,
    ...(pendingMove.placement ? { placement: pendingMove.placement } : {}),
    survived,
  };
  pendingMove = null;

  dataset.moves = [...dataset.moves, sample].slice(-MAX_STORED_MOVES);
  dataset.totalMovesEver += 1;
  currentMatchMovesBuffer.push(sample);

  // Incremental online weight update every 4 resolved moves so the bot adapts mid-session too!
  if (dataset.moves.length % 4 === 0) {
    evaluateAndTrainDataset(dataset, APP_VERSION, false);
    void persistDataset();
    notifyListeners();
  }
}

/** Records an ability activation during ANY match (Bot Match, Self-Play, Local Human, or Online Human). */
export function recordBotAbilityActivation(params: {
  actorId?: string;
  actorIsBot: boolean;
  powerUp: PowerUpType;
  timing: 'PRE_PULL' | 'POST_COMMIT' | 'OFF_TURN';
  towerRisk: number;
}): void {
  currentMatchAbilities.push({
    actorId: params.actorId ?? (params.actorIsBot ? 'bot' : 'human'),
    actorIsBot: params.actorIsBot,
    powerUp: params.powerUp,
    timing: params.timing,
    towerRisk: Number(params.towerRisk.toFixed(3)),
  });
}

/** Quietly uploads anonymized match telemetry to Supabase so `npm run ai:train` can train on global data every update. */
async function uploadTelemetryToSupabase(
  matchSample: RecordedMatchSample,
  movesBatch: RecordedMoveSample[],
  abilitiesBatch: RecordedAbilitySample[]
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
          reason: matchSample.reason,
        },
      }),
      signal: controller.signal,
    });
    clearTimeout(tid);
  } catch {
    // Completely silent when offline or if table hasn't been created yet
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
  currentMatchAbilities = [];
  currentMatchMovesBuffer = [];

  evaluateAndTrainDataset(dataset, APP_VERSION, false);
  void persistDataset();
  notifyListeners();
  if (options?.uploadToCloud !== false) {
    void uploadTelemetryToSupabase(matchSample, movesToUpload, resolvedAbilities);
  }
}
