import { BlockEffectType, PowerUpType, RoomStatus, ZoneCallTarget } from '../types';

export interface ReplayPlayerInfo {
  id: string;
  name: string;
  color: string;
  isBot?: boolean;
}

export interface ReplayMetadata {
  id: string;
  name: string;
  appVersion: string;
  recordedAt: number;
  durationMs: number;
  modeLabel: string;
  players: ReplayPlayerInfo[];
  winnerName: string | null;
  moveCount: number;
  peakLayers: number;
  frameCount: number;
  hadStandoff: boolean;
}

export interface ReplayBlockSnap {
  id: number;
  p: [number, number, number];
  q: [number, number, number, number];
  l: number;
  s: number;
  r?: 1;
  m?: 1;
  e?: BlockEffectType;
  h?: 1;
  tg?: 1;
  g?: 1;
  bo?: 1;
  po?: 1;
  oil?: 1;
  inf?: 1;
}

export interface ReplayStandoffFighterSnap {
  playerId: string;
  name: string;
  color: string;
  pos: [number, number, number];
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  ammo: number;
  reloading: boolean;
  crouching: boolean;
  eliminated: boolean;
}

export interface ReplayStandoffTracerSnap {
  origin: [number, number, number];
  endPoint: [number, number, number];
  isHeadshot: boolean;
}

export interface ReplayStandoffSnap {
  phase: 'INTRO' | 'COUNTDOWN' | 'ACTIVE' | 'OUTRO';
  fighters: ReplayStandoffFighterSnap[];
  tracers: ReplayStandoffTracerSnap[];
  winnerName?: string | null;
  countdownSec?: number;
}

export interface ReplayFrame {
  t: number;
  status: RoomStatus;
  turnIdx: number;
  turnName: string;
  turnColor: string;
  turnIsBot?: boolean;
  turnTimeLeft: number | null;
  moveCount: number;
  layers: number;
  hoveredBlockId: number | null;
  activeBlockId: number | null;
  loosestPingBlockId?: number | null;
  abilityBanner?: string | null;
  abilityPowerUp?: PowerUpType | null;
  zoneCall?: ZoneCallTarget | null;
  rowCall?: number | null;
  winnerName?: string | null;
  blocks: ReplayBlockSnap[];
  standoff?: ReplayStandoffSnap | null;
}

export interface ReplayEventMarker {
  t: number;
  kind: 'TURN' | 'ABILITY' | 'STANDOFF' | 'COLLAPSE';
  label: string;
}

export interface ReplayFile {
  meta: ReplayMetadata;
  events: ReplayEventMarker[];
  frames: ReplayFrame[];
}

export const REPLAY_RECORDING_STORAGE_KEY = 'timber_stack_record_replays_v1';

export function isReplayRecordingEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(REPLAY_RECORDING_STORAGE_KEY);
    if (raw === null) return true; // Enabled by default
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export function setReplayRecordingEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(REPLAY_RECORDING_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}
