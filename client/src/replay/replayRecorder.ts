import { BlockState, Player, PowerUpType, RoomStatus, ZoneCallTarget } from '../types';
import { APP_VERSION } from '../utils/updater';
import { saveReplayFile } from './replayStorage';
import {
  isReplayRecordingEnabled,
  ReplayBlockSnap,
  ReplayEventMarker,
  ReplayFile,
  ReplayFrame,
  ReplayPlayerInfo,
  ReplayStandoffSnap,
} from './replayTypes';

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const PLAYER_COLORS = ['#f59e0b', '#38bdf8', '#a855f7', '#10b981', '#f43f5e', '#fb923c'];

export interface LiveReplayBlockTransform {
  id: number;
  p: [number, number, number];
  q: [number, number, number, number];
}

export interface ReplaySampleInput {
  status: RoomStatus;
  players: Player[];
  currentTurnIndex: number;
  turnTimeLeft: number | null;
  moveCount: number;
  layers: number;
  hoveredBlockId: number | null;
  activeBlockId: number | null;
  loosestPingBlockId?: number | null;
  abilityBanner?: string | null;
  abilityPowerUp?: PowerUpType | null;
  abilityNoticeId?: number | null;
  zoneCall?: ZoneCallTarget | null;
  rowCall?: number | null;
  winnerName?: string | null;
  lastEliminatedName?: string | null;
  lastEliminatedAt?: number | null;
  blocks: BlockState[];
  liveBlockTransforms?: Map<number, LiveReplayBlockTransform> | null;
  standoffSnap?: ReplayStandoffSnap | null;
}

class MatchReplayRecorder {
  private active = false;
  private replayId = '';
  private startedAt = 0;
  private modeLabel = 'Classic';
  private players: ReplayPlayerInfo[] = [];
  private frames: ReplayFrame[] = [];
  private events: ReplayEventMarker[] = [];
  private lastSampleAt = 0;
  private lastTurnIdx = -1;
  private lastAbilityNoticeId: number | null = null;
  private lastEliminatedAt: number | null = null;
  private inStandoff = false;
  private hadStandoff = false;
  private peakLayers = 18;
  private lastMoveCount = 0;
  private saved = false;

  public isRecording(): boolean {
    return this.active;
  }

  public startSession(params: {
    modeLabel: string;
    players: Player[];
  }): void {
    if (!isReplayRecordingEnabled()) {
      this.active = false;
      return;
    }
    const now = Date.now();
    this.active = true;
    this.saved = false;
    this.replayId = `rep_${now}_${Math.random().toString(36).slice(2, 7)}`;
    this.startedAt = now;
    this.modeLabel = params.modeLabel || 'Classic';
    this.players = params.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length],
      isBot: Boolean(p.isBot),
    }));
    this.frames = [];
    this.events = [];
    this.lastSampleAt = 0;
    this.lastTurnIdx = -1;
    this.lastAbilityNoticeId = null;
    this.lastEliminatedAt = null;
    this.inStandoff = false;
    this.hadStandoff = false;
    this.peakLayers = 18;
    this.lastMoveCount = 0;
  }

  public sample(input: ReplaySampleInput): void {
    if (!this.active || this.saved) return;
    if (this.frames.length >= 12000) return;

    const now = Date.now();
    const minIntervalMs = input.standoffSnap ? 62 : 100;
    if (now - this.lastSampleAt < minIntervalMs && input.status !== 'GAME_OVER') {
      return;
    }
    this.lastSampleAt = now;
    const t = Math.max(0, now - this.startedAt);

    if (input.players.length > this.players.length) {
      this.players = input.players.map((p, i) => ({
        id: p.id,
        name: p.name,
        color: PLAYER_COLORS[i % PLAYER_COLORS.length],
        isBot: Boolean(p.isBot),
      }));
    }

    const curPlayer = input.players[input.currentTurnIndex] ?? input.players[0];
    const turnName = curPlayer?.name ?? 'Player';
    const turnColor = PLAYER_COLORS[Math.max(0, input.currentTurnIndex) % PLAYER_COLORS.length];
    const turnIsBot = Boolean(curPlayer?.isBot);

    if (input.layers > this.peakLayers) this.peakLayers = input.layers;
    if (input.moveCount > this.lastMoveCount) this.lastMoveCount = input.moveCount;

    // Event markers
    if (input.currentTurnIndex !== this.lastTurnIdx && input.status === 'PLAYING') {
      this.lastTurnIdx = input.currentTurnIndex;
      this.events.push({
        t,
        kind: 'TURN',
        label: `${turnName}'s Turn`,
      });
    }
    if (
      input.abilityNoticeId &&
      input.abilityNoticeId !== this.lastAbilityNoticeId &&
      input.abilityBanner
    ) {
      this.lastAbilityNoticeId = input.abilityNoticeId;
      this.events.push({
        t,
        kind: 'ABILITY',
        label: input.abilityBanner.slice(0, 64),
      });
    }
    if (input.standoffSnap && !this.inStandoff) {
      this.inStandoff = true;
      this.hadStandoff = true;
      this.events.push({
        t,
        kind: 'STANDOFF',
        label: 'Standoff Showdown',
      });
    } else if (!input.standoffSnap && this.inStandoff) {
      this.inStandoff = false;
    }
    if (
      input.lastEliminatedAt &&
      input.lastEliminatedAt !== this.lastEliminatedAt &&
      input.lastEliminatedName
    ) {
      this.lastEliminatedAt = input.lastEliminatedAt;
      this.events.push({
        t,
        kind: 'COLLAPSE',
        label: `Eliminated: ${input.lastEliminatedName}`,
      });
    }

    const liveMap = input.liveBlockTransforms;
    const blockSnaps: ReplayBlockSnap[] = input.blocks.map((b) => {
      const live = liveMap?.get(b.id);
      const px = live ? live.p[0] : b.position[0];
      const py = live ? live.p[1] : b.position[1];
      const pz = live ? live.p[2] : b.position[2];
      const qx = live ? live.q[0] : b.quaternion[0];
      const qy = live ? live.q[1] : b.quaternion[1];
      const qz = live ? live.q[2] : b.quaternion[2];
      const qw = live ? live.q[3] : b.quaternion[3];

      const snap: ReplayBlockSnap = {
        id: b.id,
        p: [r3(px), r3(py), r3(pz)],
        q: [r3(qx), r3(qy), r3(qz), r3(qw)],
        l: b.layer,
        s: b.slot,
      };
      if (b.isRemoved) snap.r = 1;
      if (b.hasMysteryPowerUp) snap.m = 1;
      if (b.effect) snap.e = b.effect;
      if (b.isHeavy) snap.h = 1;
      if (b.isTungsten) snap.tg = 1;
      if (b.isGlued) snap.g = 1;
      if (b.isBouncy) snap.bo = 1;
      if (b.isPooped) snap.po = 1;
      if ((b.babyOilTurnsRemaining ?? 0) > 0) snap.oil = 1;
      if ((b.infernoTurnsRemaining ?? 0) > 0) snap.inf = 1;
      return snap;
    });

    const frame: ReplayFrame = {
      t,
      status: input.status,
      turnIdx: input.currentTurnIndex,
      turnName,
      turnColor,
      turnIsBot,
      turnTimeLeft:
        input.turnTimeLeft !== null ? Math.round(input.turnTimeLeft * 10) / 10 : null,
      moveCount: input.moveCount,
      layers: input.layers,
      hoveredBlockId: input.hoveredBlockId,
      activeBlockId: input.activeBlockId,
      loosestPingBlockId: input.loosestPingBlockId ?? null,
      abilityBanner: input.abilityBanner ?? null,
      abilityPowerUp: input.abilityPowerUp ?? null,
      zoneCall: input.zoneCall ?? null,
      rowCall: input.rowCall ?? null,
      winnerName: input.winnerName ?? null,
      blocks: blockSnaps,
      standoff: input.standoffSnap ?? null,
    };

    this.frames.push(frame);
  }

  public async finishAndSave(winnerName: string | null): Promise<boolean> {
    if (!this.active || this.saved) return false;
    this.active = false;
    this.saved = true;

    if (this.frames.length < 12) {
      this.frames = [];
      return false;
    }

    const durationMs = this.frames[this.frames.length - 1]?.t ?? 0;
    if (durationMs < 2500) {
      this.frames = [];
      return false;
    }

    if (winnerName) {
      this.events.push({
        t: durationMs,
        kind: 'COLLAPSE',
        label: `Winner: ${winnerName}`,
      });
    }

    const playerNames = this.players.map((p) => p.name).slice(0, 3).join(' vs ');
    const defaultName = playerNames
      ? `${this.modeLabel} — ${playerNames}`
      : `${this.modeLabel} Match`;

    const file: ReplayFile = {
      meta: {
        id: this.replayId,
        name: defaultName.slice(0, 76),
        appVersion: APP_VERSION,
        recordedAt: this.startedAt,
        durationMs,
        modeLabel: this.modeLabel,
        players: this.players,
        winnerName: winnerName || null,
        moveCount: this.lastMoveCount,
        peakLayers: this.peakLayers,
        frameCount: this.frames.length,
        hadStandoff: this.hadStandoff,
      },
      events: this.events,
      frames: this.frames,
    };

    this.frames = [];
    this.events = [];
    return await saveReplayFile(file);
  }

  public discard(): void {
    this.active = false;
    this.saved = false;
    this.frames = [];
    this.events = [];
  }
}

export const replayRecorder = new MatchReplayRecorder();
