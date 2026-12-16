import * as THREE from 'three';
import { BlockState, PowerUpType, Quat, Vec3, ZoneCallTarget } from '../types';

/**
 * Session-scoped Adaptive AI Memory.
 *
 * Adapts ONLY while the current lobby/session is active — persists across rematches
 * in the same lobby, and resets completely when leaving the lobby or starting a new session.
 * Layered dynamically on top of whichever live AI model (`getActiveBotModel()`) is active!
 */
export interface AdaptiveSessionState {
  sessionId: number;
  matchesInLobby: number;
  humanMovesObserved: number;

  // 1. Human pull-zone & slot habits
  humanZonePulls: Record<ZoneCallTarget, number>;
  humanCenterPulls: number;
  humanEdgePulls: number;
  humanMysteryPulls: number;

  // 2. Human item / ability usage habits
  humanAbilityUses: number;
  humanOffenseUses: number;
  humanDefenseUses: number;
  humanStandoffUses: number;
  humanPowerUpCounts: Partial<Record<PowerUpType, number>>;

  // 3. Human block rotation & flip habits
  humanPlacementsObserved: number;
  humanFlippedPlacements: number;
  humanCrookedPlacements: number;
  humanOverhangPlacements: number;

  // 4. Live tower angle / lean & block looseness memory (reset each round/rematch)
  towerLeanDeg: number;
  towerTiltX: number;
  towerTiltZ: number;
  knownTightBlockIds: Set<number>;
  knownLooseBlockIds: Set<number>;

  // 5. Live player skill & combat threat tracking (drives mid-match Adaptive AI escalation!)
  humanMovesSurvived: number;
  humanMatchWins: number;
  botMatchWins: number;
  humanStandoffWins: number;
  botStandoffWins: number;
  humanDmgToBot: number;
  botDmgToHuman: number;
  humanHeadshotsOnBot: number;
}

const OFFENSIVE_POWER_UPS = new Set<PowerUpType>([
  'BURNING_HAND',
  'INFERNO',
  'LEAD_BLOCK',
  'TUNGSTEN_BLOCK',
  'DOUBLE_PULL',
  'SHOT_CLOCK',
  'SMOKE_SCREEN',
  'MIRAGE_BLOCK',
  'MIRAGE_HELL',
  'ZONE_CALL',
  'ROW_CALL',
  'ICE_BLOCK',
  'SMITE',
  'SUPER_SMITE',
  'BABY_OIL',
  'DIDDY_PARTY',
  'DISCO_FEVER',
  'PIGEON_LANDING',
  'EAGLE_LANDING',
  'THIS_AINT_MINE',
  'BOUNCY_CASTLE',
  'STANDOFF',
]);

function createEmptyAdaptiveSession(): AdaptiveSessionState {
  return {
    sessionId: Date.now(),
    matchesInLobby: 1,
    humanMovesObserved: 0,
    humanZonePulls: { BOTTOM: 0, MIDDLE: 0, TOP: 0 },
    humanCenterPulls: 0,
    humanEdgePulls: 0,
    humanMysteryPulls: 0,
    humanAbilityUses: 0,
    humanOffenseUses: 0,
    humanDefenseUses: 0,
    humanStandoffUses: 0,
    humanPowerUpCounts: {},
    humanPlacementsObserved: 0,
    humanFlippedPlacements: 0,
    humanCrookedPlacements: 0,
    humanOverhangPlacements: 0,
    towerLeanDeg: 0,
    towerTiltX: 0,
    towerTiltZ: 0,
    knownTightBlockIds: new Set<number>(),
    knownLooseBlockIds: new Set<number>(),
    humanMovesSurvived: 0,
    humanMatchWins: 0,
    botMatchWins: 0,
    humanStandoffWins: 0,
    botStandoffWins: 0,
    humanDmgToBot: 0,
    botDmgToHuman: 0,
    humanHeadshotsOnBot: 0,
  };
}

let session: AdaptiveSessionState = createEmptyAdaptiveSession();

/** Resets all adaptive memory when a lobby closes or a brand-new match session starts. */
export function resetAdaptiveAiSession(): void {
  session = createEmptyAdaptiveSession();
}

/** Keeps all learned player habits across rematches in the same lobby, clearing only per-tower block IDs. */
export function onAdaptiveAiRematch(): void {
  session.matchesInLobby += 1;
  session.towerLeanDeg = 0;
  session.towerTiltX = 0;
  session.towerTiltZ = 0;
  session.knownTightBlockIds.clear();
  session.knownLooseBlockIds.clear();
}

export function getAdaptiveSession(): AdaptiveSessionState {
  return session;
}

/** Records a human player's pull choice (zone, center vs edge, mystery '?' hunger). */
export function observeHumanPull(
  blocks: readonly BlockState[],
  blockId: number,
  highestLayer: number
): void {
  const b = blocks.find((x) => x.id === blockId);
  if (!b) return;
  session.humanMovesObserved += 1;
  const ratio = highestLayer > 0 ? b.layer / highestLayer : 0.5;
  const zone: ZoneCallTarget = ratio < 0.34 ? 'BOTTOM' : ratio < 0.67 ? 'MIDDLE' : 'TOP';
  session.humanZonePulls[zone] += 1;
  if (b.slot === 1) session.humanCenterPulls += 1;
  else session.humanEdgePulls += 1;
  if (b.hasMysteryPowerUp) session.humanMysteryPulls += 1;
}

/** Records a human player's block placement rotation, side-flip, and overhang style. */
export function observeHumanPlacement(
  position: Vec3,
  quaternion: Quat
): void {
  session.humanPlacementsObserved += 1;
  const q = new THREE.Quaternion(quaternion[0], quaternion[1], quaternion[2], quaternion[3]);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
  if (Math.abs(up.y) < 0.72) {
    session.humanFlippedPlacements += 1;
  } else {
    // Check yaw deviation from canonical 90° grid alignment
    const euler = new THREE.Euler().setFromQuaternion(q, 'YXZ');
    const deg = ((euler.y * 180) / Math.PI) % 90;
    const normDeg = Math.abs(deg > 45 ? deg - 90 : deg < -45 ? deg + 90 : deg);
    if (normDeg > 11) {
      session.humanCrookedPlacements += 1;
    }
  }
  const radial = Math.hypot(position[0], position[2]);
  if (radial > 1.85) {
    session.humanOverhangPlacements += 1;
  }
}

/** Records a human player's power-up / item activation. */
export function observeHumanAbilityUse(powerUp: PowerUpType): void {
  session.humanAbilityUses += 1;
  session.humanPowerUpCounts[powerUp] = (session.humanPowerUpCounts[powerUp] ?? 0) + 1;
  if (powerUp === 'STANDOFF') session.humanStandoffUses += 1;
  if (OFFENSIVE_POWER_UPS.has(powerUp)) session.humanOffenseUses += 1;
  else session.humanDefenseUses += 1;
}

/** Updates live tower lean angle & tilt vector from active physics bodies. */
export function updateAdaptiveTowerLean(
  leanDeg: number,
  tiltX: number,
  tiltZ: number
): void {
  session.towerLeanDeg = leanDeg;
  session.towerTiltX = tiltX;
  session.towerTiltZ = tiltZ;
}

/** Marks a block as tight/load-bearing or loose based on live physics probing. */
export function recordAdaptiveBlockLooseness(blockId: number, isLoose: boolean): void {
  if (isLoose) {
    session.knownLooseBlockIds.add(blockId);
    session.knownTightBlockIds.delete(blockId);
  } else {
    session.knownTightBlockIds.add(blockId);
    session.knownLooseBlockIds.delete(blockId);
  }
}

/** Records a human surviving a move cleanly so Adaptive AI learns how steady the player is. */
export function observeHumanSurvivedMove(): void {
  session.humanMovesSurvived += 1;
}

/** Records mid-Standoff bullet exchanges so Adaptive AI can ramp up immediately if the player is out-aiming it! */
export function observeAdaptiveStandoffHit(
  humanHitBot: boolean,
  damage: number,
  isHeadshot: boolean
): void {
  if (humanHitBot) {
    session.humanDmgToBot += damage;
    if (isHeadshot) session.humanHeadshotsOnBot += 1;
  } else {
    session.botDmgToHuman += damage;
  }
}

/** Records Standoff duel outcome for session-level Adaptive escalation. */
export function observeAdaptiveStandoffResult(botWon: boolean): void {
  if (botWon) session.botStandoffWins += 1;
  else session.humanStandoffWins += 1;
}

/** Records Jenga match outcome for session-level Adaptive escalation across rematches. */
export function observeAdaptiveMatchResult(botWon: boolean): void {
  if (botWon) session.botMatchWins += 1;
  else session.humanMatchWins += 1;
}

/** Computes derived counter-play tendencies for the Adaptive AI from observed session habits. */
export function getAdaptiveCounterProfile(): {
  /** 0..1: how aggressively humans hunt '?' mystery blocks -> deny them! */
  mysteryDenyUrgency: number;
  /** 0..1: how aggressively humans use offensive abilities -> counter-arm defense & ambush! */
  antiOffenseUrgency: number;
  /** 0..1: how often humans flip/twist/overhang blocks -> mirror trickiness & dodge overhangs! */
  chaosMirrorLevel: number;
  /** 0..1: how strongly the player is outperforming the bot (escalates Adaptive AI live mid-match!). */
  playerSkillThreat: number;
  /** The zone humans AVOID most (best Zone Call trap against them!). */
  humanWeakestZone: ZoneCallTarget | null;
  /** Whether humans strongly prefer center pulls (so freezing/smiting center blocks hurts them most!). */
  humansFavorCenter: boolean;
  /** Live tower lean in degrees (>2.5° means tower is noticeably tilting). */
  towerLeanDeg: number;
  towerTiltX: number;
  towerTiltZ: number;
} {
  const m = Math.max(1, session.humanMovesObserved);
  const p = Math.max(1, session.humanPlacementsObserved);
  const mysteryRate = session.humanMovesObserved > 0 ? session.humanMysteryPulls / m : 0;
  const chaosRate =
    session.humanPlacementsObserved > 0
      ? (session.humanFlippedPlacements * 1.4 +
          session.humanCrookedPlacements +
          session.humanOverhangPlacements) /
        p
      : 0;

  let weakestZone: ZoneCallTarget | null = null;
  if (session.humanMovesObserved >= 2) {
    const zones: ZoneCallTarget[] = ['BOTTOM', 'MIDDLE', 'TOP'];
    let minCount = Infinity;
    for (const z of zones) {
      if (session.humanZonePulls[z] < minCount) {
        minCount = session.humanZonePulls[z];
        weakestZone = z;
      }
    }
  }

  // Live Player Skill Threat (0..1): escalates in real time whenever the human out-aims or outplays the bot!
  const dmgAdvantage = Math.max(0, session.humanDmgToBot - session.botDmgToHuman) / 140;
  const hsThreat = session.humanHeadshotsOnBot * 0.16;
  const standoffDeficit = Math.max(0, session.humanStandoffWins - session.botStandoffWins) * 0.28;
  const matchDeficit = Math.max(0, session.humanMatchWins - session.botMatchWins) * 0.26;
  const steadyPlayerThreat = Math.min(0.28, session.humanMovesSurvived * 0.035);
  const playerSkillThreat = Math.min(
    1,
    dmgAdvantage * 0.55 + hsThreat + standoffDeficit + matchDeficit + steadyPlayerThreat
  );

  return {
    mysteryDenyUrgency: Math.min(1, mysteryRate * 1.8 + (session.humanAbilityUses >= 2 ? 0.25 : 0)),
    antiOffenseUrgency: Math.min(1, session.humanOffenseUses * 0.28 + session.humanStandoffUses * 0.25),
    chaosMirrorLevel: Math.min(1, chaosRate * 0.9),
    playerSkillThreat,
    humanWeakestZone: weakestZone,
    humansFavorCenter:
      session.humanMovesObserved >= 2 && session.humanCenterPulls >= session.humanEdgePulls,
    towerLeanDeg: session.towerLeanDeg,
    towerTiltX: session.towerTiltX,
    towerTiltZ: session.towerTiltZ,
  };
}
