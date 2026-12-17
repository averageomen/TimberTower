import type { BotTrainedModel } from './botLearning';
import { APP_VERSION } from '../utils/updater';

export interface EvolutionCompetitor {
  slotIndex: number;
  name: string;
  traitTag: string;
  isChampionElite: boolean;
  model: BotTrainedModel;
  wins: number;
}

export interface EvolutionSessionState {
  active: boolean;
  round: number;
  completedRounds: number;
  baseGeneration: number;
  championModel: BotTrainedModel;
  championLabel: string;
  championTrait: string;
  championWinStreak: number;
  competitors: EvolutionCompetitor[];
  lastWinnerSummary: string | null;
}

const GREEK = ['α', 'β', 'γ', 'δ', 'ε'] as const;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function r3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function cloneModel(m: BotTrainedModel): BotTrainedModel {
  return JSON.parse(JSON.stringify(m)) as BotTrainedModel;
}

function jitter(val: number, pct: number, minAbs = 0.02): number {
  const span = Math.max(minAbs, Math.abs(val) * pct);
  // Sum of two uniforms -> bell-shaped around 0 (more natural small mutations, occasional bold jumps)
  const bell = (Math.random() + Math.random() - 1);
  return val + bell * span;
}

function describeMutationTrait(
  mutant: BotTrainedModel,
  base: BotTrainedModel
): string {
  const dCenter = mutant.pullWeights.fullThreeCenter - base.pullWeights.fullThreeCenter;
  const dMyst = mutant.pullWeights.mysteryWantedBonus - base.pullWeights.mysteryWantedBonus;
  const dBal = mutant.placementWeights.balanceErrorPenalty - base.placementWeights.balanceErrorPenalty;
  const dRisk = mutant.abilityWeights.doublePullMinRisk - base.abilityWeights.doublePullMinRisk;
  const dAgg = mutant.standoffWeights.aggression - base.standoffWeights.aggression;

  if (dMyst > 6) return 'Power-Up Hunter';
  if (dBal > 1.2) return 'Ultra-Balanced';
  if (dCenter > 8) return 'Center Sniper';
  if (dRisk < -0.02) return 'Bold Gambler';
  if (dAgg > 0.04) return 'Duelist';
  if (dCenter < -8) return 'Edge Trickster';
  return 'Tactical Mutant';
}

function mutateModel(base: BotTrainedModel, scale: number): BotTrainedModel {
  const m = cloneModel(base);
  const p = m.pullWeights;
  const pct = 0.14 * scale;

  p.fullThreeCenter = r3(clamp(jitter(p.fullThreeCenter, pct, 6), 110, 240));
  p.fullThreeEdge = r3(clamp(jitter(p.fullThreeEdge, pct, 6), 90, 215));
  p.twoWithCenterEdge = r3(clamp(jitter(p.twoWithCenterEdge, pct, 4), 15, 105));
  p.twoCenterRisky = r3(clamp(jitter(p.twoCenterRisky, pct, 6), -220, -55));
  p.twoOuterRisky = r3(clamp(jitter(p.twoOuterRisky, pct, 6), -210, -50));
  p.singlePillar = r3(clamp(jitter(p.singlePillar, pct, 12), -480, -210));
  p.layerHeightGain = r3(clamp(jitter(p.layerHeightGain, pct * 1.2, 0.15), 0.4, 2.8));
  p.upperLoadPenalty = r3(clamp(jitter(p.upperLoadPenalty, pct * 1.4, 1.5), -42, -2));
  p.icePenalty = r3(clamp(jitter(p.icePenalty, pct, 2), -65, -8));
  p.oilPenalty = r3(clamp(jitter(p.oilPenalty, pct, 3), -70, -10));
  p.poopedPenalty = r3(clamp(jitter(p.poopedPenalty, pct, 1.5), -32, -2));
  p.mysteryWantedBonus = r3(clamp(jitter(p.mysteryWantedBonus, pct * 1.2, 8), 55, 165));
  p.mysteryDenyBonus = r3(clamp(jitter(p.mysteryDenyBonus, pct * 1.2, 4), 6, 60));

  const pl = m.placementWeights;
  pl.supportAreaGain = r3(clamp(jitter(pl.supportAreaGain, pct, 0.4), 2.5, 10.5));
  pl.supportCountGain = r3(clamp(jitter(pl.supportCountGain, pct, 0.3), 1.2, 7.5));
  pl.balanceErrorPenalty = r3(clamp(jitter(pl.balanceErrorPenalty, pct, 1.2), 8, 28));

  const ab = m.abilityWeights;
  ab.divineMinRisk = r3(clamp(jitter(ab.divineMinRisk, pct * 1.5, 0.04), 0.08, 0.5));
  ab.lawAndOrderMinRisk = r3(clamp(jitter(ab.lawAndOrderMinRisk, pct * 1.5, 0.04), 0.12, 0.6));
  ab.doublePullMinRisk = r3(clamp(jitter(ab.doublePullMinRisk, pct * 1.5, 0.03), 0.03, 0.35));
  ab.speedrunMaxRisk = r3(clamp(jitter(ab.speedrunMaxRisk, pct * 1.5, 0.04), 0.1, 0.55));
  ab.offTurnAmbushDelayMs = Math.round(
    clamp(jitter(ab.offTurnAmbushDelayMs, pct, 180), 900, 3200)
  );

  // Mutate a random subset of 6 power-up preferences so each AI experiments with different items
  const prefKeys = Object.keys(ab.powerUpPreference);
  for (let i = 0; i < 6 && prefKeys.length > 0; i++) {
    const k = prefKeys[Math.floor(Math.random() * prefKeys.length)] as keyof typeof ab.powerUpPreference;
    const cur = ab.powerUpPreference[k];
    if (typeof cur === 'number') {
      ab.powerUpPreference[k] = r3(clamp(cur + (Math.random() - 0.5) * 6.0 * scale, -22, 26));
    }
  }

  const st = m.standoffWeights;
  st.aimSpreadRad = r3(clamp(jitter(st.aimSpreadRad, pct, 0.012), 0.075, 0.18));
  st.headshotBias = r3(clamp(jitter(st.headshotBias, pct, 0.03), 0.12, 0.38));
  st.fireCooldownMs = Math.round(clamp(jitter(st.fireCooldownMs, pct, 35), 440, 720));
  st.crouchOnHitChance = r3(clamp(jitter(st.crouchOnHitChance, pct, 0.05), 0.15, 0.78));
  st.edgeMargin = r3(clamp(jitter(st.edgeMargin, pct, 0.03), 0.18, 0.42));
  st.aggression = r3(clamp(jitter(st.aggression, pct, 0.06), 0.32, 0.88));

  return m;
}

function buildPopulationFromChampion(
  champion: BotTrainedModel,
  round: number,
  championTrait: string,
  championWinStreak: number
): EvolutionCompetitor[] {
  // Anneal mutation radius gently as generations advance so the population converges cleanly
  const scale = clamp(1.05 - (round - 1) * 0.08, 0.38, 1.05);
  const elite: EvolutionCompetitor = {
    slotIndex: 0,
    name: `👑 Evo Prime`,
    traitTag: championTrait,
    isChampionElite: true,
    model: cloneModel(champion),
    wins: championWinStreak,
  };

  const competitors: EvolutionCompetitor[] = [elite];
  for (let i = 0; i < 5; i++) {
    // Give mutant 5 a slightly wider exploratory jump so evolution never gets stuck in local optima
    const indivScale = i === 4 ? Math.min(1.25, scale * 1.45) : scale;
    const mutated = mutateModel(champion, indivScale);
    const trait = describeMutationTrait(mutated, champion);
    competitors.push({
      slotIndex: i + 1,
      name: `🧬 Evo ${GREEK[i]}`,
      traitTag: trait,
      isChampionElite: false,
      model: mutated,
      wins: 0,
    });
  }
  return competitors;
}

let session: EvolutionSessionState | null = null;
let activeTurnSlotIndex: number | null = null;

export function startEvolutionSession(baseModel: BotTrainedModel): EvolutionSessionState {
  const champ = cloneModel(baseModel);
  const competitors = buildPopulationFromChampion(champ, 1, 'Base Elite', 0);
  session = {
    active: true,
    round: 1,
    completedRounds: 0,
    baseGeneration: baseModel.generation,
    championModel: champ,
    championLabel: `Base Gen #${baseModel.generation}`,
    championTrait: 'Base Elite',
    championWinStreak: 0,
    competitors,
    lastWinnerSummary: null,
  };
  activeTurnSlotIndex = 0;
  return session;
}

export function getEvolutionSession(): EvolutionSessionState | null {
  return session;
}

export function setActiveEvolutionTurnIndex(slotIndex: number | null): void {
  activeTurnSlotIndex = slotIndex;
}

export function getActiveEvolutionOverrideModel(): BotTrainedModel | null {
  if (!session || !session.active || activeTurnSlotIndex === null) return null;
  const comp = session.competitors[activeTurnSlotIndex];
  return comp ? comp.model : session.championModel;
}

export function advanceEvolutionWithWinner(winnerSlotIndex: number): EvolutionSessionState | null {
  if (!session || !session.active) return null;
  const winner =
    session.competitors[winnerSlotIndex] ?? session.competitors[0];
  const nextCompleted = session.completedRounds + 1;
  const nextRound = session.round + 1;
  const nextStreak = winner.isChampionElite ? session.championWinStreak + 1 : 1;

  const promoted = cloneModel(winner.model);
  promoted.trainedForVersion = APP_VERSION;
  promoted.trainedAt = new Date().toISOString();

  const nextCompetitors = buildPopulationFromChampion(
    promoted,
    nextRound,
    winner.traitTag,
    nextStreak
  );

  session = {
    ...session,
    round: nextRound,
    completedRounds: nextCompleted,
    championModel: promoted,
    championLabel: `${winner.name} (${winner.traitTag})`,
    championTrait: winner.traitTag,
    championWinStreak: nextStreak,
    competitors: nextCompetitors,
    lastWinnerSummary: `Round ${session.round} Winner: ${winner.name} [${winner.traitTag}] — spawned 5 new variants around it!`,
  };
  activeTurnSlotIndex = 0;
  return session;
}

export function buildEvolutionCloudModelPayload(
  nextGeneration: number
): { model: BotTrainedModel; label: string; notes: string } | null {
  if (!session) return null;
  const champ = cloneModel(session.championModel);
  champ.generation = nextGeneration;
  champ.trainedForVersion = APP_VERSION;
  champ.trainedAt = new Date().toISOString();

  const rounds = session.completedRounds;
  const label = `Evo Champion Gen #${nextGeneration} (6-AI · ${rounds} ${rounds === 1 ? 'Round' : 'Rounds'} · ${session.championTrait})`;
  const notes = [
    `Evolved via 6-AI Adaptive Evolutionary Arena (${rounds} completed 6-bot elimination rounds).`,
    `Winning lineage: ${session.championLabel} (streak: ${session.championWinStreak}).`,
    `Key evolved weights: fullThreeCenter=${champ.pullWeights.fullThreeCenter}, mysteryWanted=${champ.pullWeights.mysteryWantedBonus}, balanceErrPenalty=${champ.placementWeights.balanceErrorPenalty}, oilPenalty=${champ.pullWeights.oilPenalty}.`,
  ].join(' ');

  return { model: champ, label, notes };
}

export function stopEvolutionSession(): void {
  session = null;
  activeTurnSlotIndex = null;
}
