import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Copy,
  Crosshair,
  Flame,
  Layers,
  LogOut,
  MessageSquare,
  RotateCcw,
  Send,
  Settings,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { supabaseMultiplayer } from '../network/supabaseClient';
import { DebuffWheelModal } from './DebuffWheelModal';
import { copyToClipboard } from './Lobby';
import {
  AbilityNoticeState,
  ChatMessage,
  DramaticBannerState,
  findEmptyGapSlot,
  GameMode,
  getActiveBlockingAbilityLabel,
  getActiveMirageBlocks,
  getHighestOccupiedLayer,
  getSelectableRowCallLayers,
  GUN_JENGA_STANDOFF_INTERVAL,
  ICE_BLOCK_MAX_TARGETS,
  INITIAL_LAYERS,
  POWER_UP_META,
  PowerUpType,
  RoomState,
  SuperPullNoticeState,
  ZoneCallTarget,
} from '../types';

interface GameHUDProps {
  mode: GameMode;
  roomState: RoomState;
  mySocketId: string | null;
  chatMessages: ChatMessage[];
  floatingReactions: Array<{
    id: string;
    emoji: string;
    sender: string;
    jitterX: number;
  }>;
  muted: boolean;
  emoteMuted: boolean;
  standoffSensitivity: number;
  onChangeStandoffSensitivity: (val: number) => void;
  powerUpTargeting: PowerUpType | null;
  selectedIceBlockIds: readonly number[];
  loosestPingActive?: boolean;
  floatingBlockId?: number | null;
  dramaticBanner?: DramaticBannerState | null;
  onTogglePowerUpTargeting: () => void;
  onSelectZoneCall: (zone: ZoneCallTarget) => void;
  onSelectStandoffTarget: (playerId: string) => void;
  onToggleMute: () => void;
  onOpenSettings?: () => void;
  onToggleEmoteMute: () => void;
  onResetCamera: () => void;
  onSendChat: (message: string, emoji?: string) => void;
  onRematch: () => void;
  onExitToLobby: () => void;
}

const QUICK_EMOJIS = ['🔥', '👏', '😱', '🪵', '😂', '💥'];

export function GameHUD({
  mode,
  roomState,
  mySocketId,
  chatMessages,
  floatingReactions,
  muted,
  emoteMuted,
  standoffSensitivity,
  onChangeStandoffSensitivity,
  powerUpTargeting,
  selectedIceBlockIds,
  loosestPingActive = false,
  floatingBlockId = null,
  dramaticBanner = null,
  onTogglePowerUpTargeting,
  onSelectZoneCall,
  onSelectStandoffTarget,
  onToggleMute,
  onOpenSettings,
  onToggleEmoteMute,
  onResetCamera,
  onSendChat,
  onRematch,
  onExitToLobby,
}: GameHUDProps) {
  const getClockNow = () =>
    mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();

  const [nowMs, setNowMs] = useState(() => getClockNow());
  const [chatOpen, setChatOpen] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [zonePickerOpen, setZonePickerOpen] = useState(false);
  const [standoffPickerOpen, setStandoffPickerOpen] = useState(false);
  const [sensOpen, setSensOpen] = useState(false);
  const [eliminationBanner, setEliminationBanner] = useState<string | null>(null);
  const [smashOverlayPhase, setSmashOverlayPhase] = useState<'IMPACT' | 'KO' | null>(null);
  const [visibleAbilityNotice, setVisibleAbilityNotice] = useState<AbilityNoticeState | null>(null);
  const [visibleSuperPull, setVisibleSuperPull] = useState<SuperPullNoticeState | null>(null);
  const lastAbilityNoticeIdRef = useRef<number | null>(null);
  const lastSuperPullIdRef = useRef<number | null>(null);
  const lastTickSecondRef = useRef<number | null>(null);
  const lastBurnTickSecondRef = useRef<number | null>(null);
  const lastElimShownRef = useRef<string | null>(null);
  const elimShownLocalAtRef = useRef<number>(0);
  const elimBannerTimeoutRef = useRef<number | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (elimBannerTimeoutRef.current !== null) {
        window.clearTimeout(elimBannerTimeoutRef.current);
        elimBannerTimeoutRef.current = null;
      }
    };
  }, []);

  const elimKey = roomState.lastEliminatedPlayerId
    ? `${roomState.roomId}-${roomState.towerRestoreVersion}-${roomState.lastEliminatedPlayerId}`
    : null;

  useEffect(() => {
    if (!elimKey) {
      lastElimShownRef.current = null;
      setEliminationBanner(null);
      if (elimBannerTimeoutRef.current !== null) {
        window.clearTimeout(elimBannerTimeoutRef.current);
        elimBannerTimeoutRef.current = null;
      }
      return;
    }
    if (elimKey === lastElimShownRef.current) return;
    lastElimShownRef.current = elimKey;
    elimShownLocalAtRef.current =
      mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now();

    const elimPlayer = roomState.players.find(
      (p) => p.id === roomState.lastEliminatedPlayerId
    );
    setEliminationBanner(elimPlayer?.name ?? 'A player');

    if (elimBannerTimeoutRef.current !== null) {
      window.clearTimeout(elimBannerTimeoutRef.current);
    }
    elimBannerTimeoutRef.current = window.setTimeout(() => {
      setEliminationBanner(null);
      elimBannerTimeoutRef.current = null;
    }, 3000);
  }, [mode, elimKey, roomState.lastEliminatedPlayerId, roomState.players]);

  const isGameOverStatus = roomState.status === 'GAME_OVER';

  useEffect(() => {
    const smash = roomState.karateSmash;
    if (!smash || isGameOverStatus) {
      setSmashOverlayPhase(null);
      return;
    }
    setSmashOverlayPhase('IMPACT');
    const impactMs = smash.impactDurationMs || 1500;
    const flightMs = smash.flightDurationMs || 650;
    const tEndImpact = window.setTimeout(() => {
      setSmashOverlayPhase(null);
    }, impactMs);
    const tKoFlash = window.setTimeout(() => {
      setSmashOverlayPhase('KO');
    }, impactMs + flightMs);
    const tEndKo = window.setTimeout(() => {
      setSmashOverlayPhase(null);
    }, impactMs + flightMs + 420);
    return () => {
      window.clearTimeout(tEndImpact);
      window.clearTimeout(tKoFlash);
      window.clearTimeout(tEndKo);
    };
  }, [roomState.karateSmash?.id, isGameOverStatus]);

  useEffect(() => {
    const notice = roomState.abilityNotice;
    if (!notice || isGameOverStatus) {
      if (isGameOverStatus) setVisibleAbilityNotice(null);
      return;
    }
    if (notice.id === lastAbilityNoticeIdRef.current) return;
    lastAbilityNoticeIdRef.current = notice.id;
    setVisibleAbilityNotice(notice);
    const timer = window.setTimeout(() => {
      setVisibleAbilityNotice((cur) => (cur?.id === notice.id ? null : cur));
    }, 3450);
    return () => window.clearTimeout(timer);
  }, [roomState.abilityNotice?.id, isGameOverStatus]);

  useEffect(() => {
    const pull = roomState.superPullNotice;
    if (!pull || isGameOverStatus) {
      if (isGameOverStatus) setVisibleSuperPull(null);
      return;
    }
    if (pull.id === lastSuperPullIdRef.current) return;
    lastSuperPullIdRef.current = pull.id;
    setVisibleSuperPull(pull);
    const timer = window.setTimeout(() => {
      setVisibleSuperPull((cur) => (cur?.id === pull.id ? null : cur));
    }, 2850);
    return () => window.clearTimeout(timer);
  }, [roomState.superPullNotice?.id, isGameOverStatus]);

  useEffect(() => {
    setNowMs(mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now());
    const interval = window.setInterval(() => {
      setNowMs(mode === 'ONLINE' ? supabaseMultiplayer.getServerNow() : Date.now());
    }, 100);
    return () => window.clearInterval(interval);
  }, [mode]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages]);

  const activePlayer = roomState.players[roomState.currentTurnIndex];
  const isBotMatch = mode === 'LOCAL' && roomState.players.some((p) => p.isBot);
  const isSelfPlayMatch =
    mode === 'LOCAL' &&
    roomState.players.length > 0 &&
    roomState.players.every((p) => p.isBot);
  const isGroupEffort =
    roomState.presetMode === 'GROUP_EFFORT' && Boolean(roomState.groupEffort);
  const groupEffort = isGroupEffort ? roomState.groupEffort ?? null : null;
  const myPlayer =
    mode === 'LOCAL'
      ? isSelfPlayMatch
        ? undefined
        : isBotMatch
          ? roomState.players.find((p) => !p.isBot) ?? activePlayer
          : activePlayer
      : roomState.players.find((p) => p.id === mySocketId);
  const myPlayerId = myPlayer?.id ?? null;
  const myGroupState =
    groupEffort && myPlayerId ? groupEffort.playerStates[myPlayerId] ?? null : null;
  const wheelSpinActive = Boolean(
    groupEffort?.wheelSpinStartedAt &&
      nowMs - groupEffort.wheelSpinStartedAt < (groupEffort.wheelSpinDurationMs || 3800)
  );

  const isMyTurn = isGroupEffort
    ? Boolean(
        roomState.status === 'PLAYING' &&
          !wheelSpinActive &&
          myGroupState &&
          !myGroupState.completedRound &&
          (!isBotMatch || activePlayer?.id === myPlayerId)
      )
    : isBotMatch
      ? Boolean(myPlayerId && activePlayer?.id === myPlayerId)
      : mode === 'LOCAL' || (Boolean(mySocketId) && activePlayer?.id === mySocketId);

  const myActiveBlockId = isGroupEffort
    ? myGroupState?.activeBlockId ?? null
    : roomState.activeBlockId;

  const participatingStates = groupEffort
    ? roomState.players
        .filter((p) => p.connected && !p.eliminated && groupEffort.playerStates[p.id])
        .map((p) => groupEffort.playerStates[p.id])
    : [];
  const completedCount = participatingStates.filter((ps) => ps.completedRound).length;
  const totalParticipants = participatingStates.length;

  const effectiveTurnStartedAt = Math.max(
    roomState.turnStartedAt,
    roomState.standoffEndedAt ?? 0
  );
  const turnElapsedMs = roomState.gunJengaReward
    ? 0
    : Math.max(0, nowMs - effectiveTurnStartedAt);
  const turnRemainingMs = Math.min(
    roomState.turnDurationMs,
    Math.max(0, roomState.turnDurationMs - turnElapsedMs)
  );
  const turnRemainingSec = Math.ceil(turnRemainingMs / 1000);
  const turnPct = Math.min(100, Math.max(0, (turnRemainingMs / roomState.turnDurationMs) * 100));

  const settlingElapsedMs =
    roomState.status === 'SETTLING' && roomState.settlingStartedAt
      ? Math.max(0, nowMs - roomState.settlingStartedAt)
      : 0;
  const settlingRemainingMs =
    roomState.status === 'SETTLING' && roomState.settlingStartedAt
      ? Math.min(
          roomState.settlingDurationMs,
          Math.max(0, roomState.settlingDurationMs - settlingElapsedMs)
        )
      : 0;
  const settlingSec = (settlingRemainingMs / 1000).toFixed(1);

  const burnBlock = isGroupEffort
    ? myGroupState?.burningBlock ?? null
    : roomState.burningBlock;
  const burnElapsedMs =
    burnBlock && roomState.status === 'PLAYING'
      ? Math.max(0, nowMs - burnBlock.startedAt)
      : 0;
  const burnRemainingMs =
    burnBlock && roomState.status === 'PLAYING'
      ? Math.min(burnBlock.durationMs, Math.max(0, burnBlock.durationMs - burnElapsedMs))
      : 0;
  const burnRemainingSec = burnRemainingMs > 0 ? Math.ceil(burnRemainingMs / 1000) : 0;
  const pullsRemaining = roomState.pullsRemainingThisTurn ?? 1;

  useEffect(() => {
    if (roomState.status !== 'PLAYING' || !burnBlock || burnRemainingSec <= 0) {
      lastBurnTickSecondRef.current = null;
      return;
    }
    if (lastBurnTickSecondRef.current !== burnRemainingSec) {
      lastBurnTickSecondRef.current = burnRemainingSec;
      soundEngine.playBurnTick(false);
    }
  }, [roomState.status, burnBlock, burnRemainingSec]);

  useEffect(() => {
    if (roomState.status !== 'PLAYING' || wheelSpinActive) {
      lastTickSecondRef.current = null;
      return;
    }
    if (turnRemainingSec <= 5 && turnRemainingSec >= 1 && lastTickSecondRef.current !== turnRemainingSec) {
      lastTickSecondRef.current = turnRemainingSec;
      soundEngine.playCountdownTick();
    }
  }, [roomState.status, wheelSpinActive, turnRemainingSec]);

  const { highestLayer } = getHighestOccupiedLayer(roomState.blocks);
  const myPowerUp = myPlayer?.powerUp ?? null;
  const discoRemainingSec =
    roomState.discoFever && roomState.status !== 'GAME_OVER'
      ? Math.max(
          0,
          Math.ceil(
            (roomState.discoFever.startedAt + roomState.discoFever.durationMs - nowMs) / 1000
          )
        )
      : 0;

  const hudBlockingAbility =
    getActiveBlockingAbilityLabel(roomState, nowMs) ??
    (!isGroupEffort && loosestPingActive ? POWER_UP_META.LOOSEST_PING.name : null);

  useEffect(() => {
    if (
      myPowerUp !== 'ZONE_CALL' ||
      !isMyTurn ||
      roomState.status !== 'PLAYING' ||
      Boolean(hudBlockingAbility)
    ) {
      setZonePickerOpen(false);
    }
    if (
      myPowerUp !== 'STANDOFF' ||
      !isMyTurn ||
      roomState.status !== 'PLAYING' ||
      Boolean(hudBlockingAbility) ||
      myActiveBlockId !== null
    ) {
      setStandoffPickerOpen(false);
    }
  }, [myPowerUp, isMyTurn, roomState.status, hudBlockingAbility, myActiveBlockId]);
  const winner = roomState.players.find((p) => p.id === roomState.winnerId);
  const loser = roomState.players.find((p) => p.id === roomState.loserId);

  const handleCopyInvite = async () => {
    const url =
      window.location.protocol.startsWith('http')
        ? `${window.location.origin}${window.location.pathname}?room=${roomState.roomId}`
        : roomState.roomId;
    const ok = await copyToClipboard(url);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    onSendChat(chatInput.trim());
    setChatInput('');
  };

  if (roomState.standoff && roomState.status === 'PLAYING') {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4">
      {/* Top Bar */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-3">
        {/* Left: Room & Player Turn Badges */}
        <div className="pointer-events-auto flex min-w-0 flex-col gap-2 justify-self-start">
          <div className="flex flex-wrap items-center gap-2">
            {mode === 'ONLINE' ? (
              <button
                type="button"
                onClick={handleCopyInvite}
                className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-stone-900/85 px-3 py-1.5 text-xs font-semibold text-amber-200 shadow-lg backdrop-blur-md transition hover:bg-stone-800/90"
                title="Copy invite link"
              >
                <span className="font-mono tracking-wider">{roomState.roomId}</span>
                {copiedCode ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-[11px] text-emerald-300">Copied!</span>
                  </>
                ) : (
                  <Copy className="h-3.5 w-3.5 text-amber-400" />
                )}
              </button>
            ) : (
              <div
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold backdrop-blur-md ${
                  isSelfPlayMatch
                    ? 'border-cyan-400/55 bg-cyan-950/75 text-cyan-200'
                    : isBotMatch
                      ? 'border-emerald-400/50 bg-emerald-950/75 text-emerald-200'
                      : 'border-stone-700/80 bg-stone-900/85 text-amber-200'
                }`}
              >
                {isSelfPlayMatch
                  ? '🧬 AI Self-Play'
                  : isBotMatch
                    ? '🤖 Bot Match'
                    : 'Local Mode'}
              </div>
            )}

            <div className="flex items-center gap-1.5 rounded-xl border border-stone-700/80 bg-stone-900/85 px-3 py-1.5 text-xs text-stone-300 backdrop-blur-md">
              <Layers className="h-3.5 w-3.5 text-amber-400" />
              <span>Moves:</span>
              <span className="font-bold text-stone-100">{roomState.blocksMovedCount}</span>
              <span className="mx-1 text-stone-600">•</span>
              <span>Layers:</span>
              <span className="font-bold text-stone-100">{highestLayer + 1}</span>
            </div>

            {roomState.rulesMode === 'ELIMINATION' && (
              <div className="flex items-center gap-1.5 rounded-xl border border-orange-500/40 bg-orange-950/75 px-3 py-1.5 text-xs font-semibold text-orange-200 backdrop-blur-md">
                <Flame className="h-3.5 w-3.5 text-orange-400" />
                Elimination Tower
              </div>
            )}

            {roomState.presetMode === 'SUPER_STACK' && (
              <div className="flex items-center gap-1.5 rounded-xl border border-purple-400/60 bg-purple-950/85 px-3 py-1.5 text-xs font-semibold text-purple-100 shadow-sm shadow-purple-500/20 backdrop-blur-md">
                ⚡ Super Stack
              </div>
            )}

            {roomState.presetMode === 'GUN_JENGA' && (() => {
              const turnsDone = roomState.gunJengaTurnsSinceStandoff ?? 0;
              const turnsLeft = Math.max(1, GUN_JENGA_STANDOFF_INTERVAL - turnsDone);
              const isNext = turnsLeft === 1;
              return (
                <div
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold backdrop-blur-md ${
                    isNext
                      ? 'animate-pulse border-rose-400/90 bg-rose-950/90 text-rose-100 shadow-sm shadow-rose-500/35'
                      : 'border-rose-400/55 bg-rose-950/80 text-rose-100'
                  }`}
                >
                  <span>🔫 GunJenga</span>
                  <span className="text-rose-400/70">•</span>
                  <span className="font-bold text-amber-200">
                    {isNext ? 'Standoff NEXT!' : `Standoff in ${turnsLeft}`}
                  </span>
                </div>
              );
            })()}

            {roomState.presetMode === 'HOT_TOWER' && (
              <div className="flex items-center gap-1.5 rounded-xl border border-red-500/50 bg-red-950/80 px-3 py-1.5 text-xs font-semibold text-red-200 backdrop-blur-md">
                🔥 Hot Tower
              </div>
            )}

            {roomState.presetMode === 'BOUNCE_HOUSE' && (
              <div className="flex items-center gap-1.5 rounded-xl border border-fuchsia-500/50 bg-fuchsia-950/80 px-3 py-1.5 text-xs font-semibold text-fuchsia-200 backdrop-blur-md">
                🏰 Bounce House
              </div>
            )}

            {roomState.presetMode === 'CUSTOM' && (
              <div className="flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-950/75 px-3 py-1.5 text-xs font-semibold text-cyan-200 backdrop-blur-md">
                ⚙️ Custom
              </div>
            )}

            {isGroupEffort && groupEffort && (
              <div className="flex items-center gap-1.5 rounded-xl border border-emerald-400/55 bg-emerald-950/80 px-3 py-1.5 text-xs font-semibold text-emerald-200 backdrop-blur-md">
                🤝 Group Effort • Round {groupEffort.roundNumber}
                <span className="mx-0.5 text-emerald-500/70">•</span>
                <span className="font-mono text-emerald-100">
                  {groupEffort.roundsSurvived} survived
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {roomState.players.map((player, idx) => {
              const gePs = groupEffort?.playerStates[player.id] ?? null;
              const isTurn = isGroupEffort
                ? roomState.status === 'PLAYING' && Boolean(gePs && !gePs.completedRound)
                : idx === roomState.currentTurnIndex &&
                  roomState.status !== 'GAME_OVER' &&
                  !player.eliminated;
              const isMe =
                (mode === 'ONLINE' && player.id === mySocketId) ||
                (isBotMatch && !player.isBot);
              const isLocalFocused =
                mode === 'LOCAL' && !isBotMatch && idx === roomState.currentTurnIndex;
              const debuffMeta = gePs?.debuff ? POWER_UP_META[gePs.debuff] : null;
              return (
                <div
                  key={player.id}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs backdrop-blur-md transition ${
                    player.eliminated
                      ? 'border-red-900/60 bg-red-950/40 text-stone-500 opacity-70'
                      : isGroupEffort && gePs?.completedRound
                        ? 'border-emerald-500/60 bg-emerald-950/65 text-emerald-100'
                        : isTurn || isLocalFocused
                          ? 'border-amber-400/80 bg-amber-950/80 text-amber-100 shadow-lg shadow-amber-500/15'
                          : 'border-stone-700/70 bg-stone-900/75 text-stone-300'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      player.eliminated || !player.connected
                        ? 'bg-red-500'
                        : isGroupEffort && gePs?.completedRound
                          ? 'bg-emerald-400'
                          : isTurn
                            ? 'animate-pulse bg-amber-400'
                            : 'bg-emerald-400'
                    }`}
                  />
                  <span className={`font-semibold ${player.eliminated ? 'line-through' : ''}`}>
                    {player.name}
                    {isMe ? ' (You)' : ''}
                  </span>
                  {player.isBot && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-300">
                      AI
                    </span>
                  )}
                  {player.isBot &&
                    player.powerUp &&
                    !player.eliminated &&
                    roomState.powerUpsEnabled !== false && (
                      <span
                        title="Bot is holding a secret Power-Up!"
                        className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200"
                      >
                        ⚡
                      </span>
                    )}
                  {(player.standoffPenaltyPulls ?? 0) > 0 && !player.eliminated && (
                    <span
                      title={`Standoff loser penalty: must pull ${player.standoffPenaltyPulls} blocks under a 22.5s Shot Clock`}
                      className="rounded bg-red-600/80 px-1.5 py-0.5 text-[10px] font-black text-white shadow"
                    >
                      🔫 {player.standoffPenaltyPulls}×
                    </span>
                  )}
                  {player.pendingGunJengaPunishment && !player.eliminated && (
                    <span
                      title={`Pending GunJenga Punishment on next turn: ${POWER_UP_META[player.pendingGunJengaPunishment].name}`}
                      className="rounded bg-rose-700/80 px-1.5 py-0.5 text-[10px] font-bold text-rose-100 shadow"
                    >
                      🎡 {POWER_UP_META[player.pendingGunJengaPunishment].emoji}
                    </span>
                  )}
                  {isGroupEffort && debuffMeta && (
                    <span
                      title={`${debuffMeta.name}: ${debuffMeta.description}`}
                      className="rounded bg-black/35 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
                    >
                      {debuffMeta.emoji}
                    </span>
                  )}
                  {isGroupEffort && gePs ? (
                    gePs.completedRound ? (
                      <span className="rounded bg-emerald-600/35 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        ✓ Done
                      </span>
                    ) : (
                      <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                        {player.score}
                      </span>
                    )
                  ) : player.eliminated ? (
                    <span className="rounded bg-red-900/70 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-200">
                      Out
                    </span>
                  ) : (
                    <span className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">
                      {player.score}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Center: Turn Banner & Timer */}
        {roomState.status !== 'GAME_OVER' ? (
          <div className="pointer-events-auto justify-self-center flex min-w-[260px] max-w-sm flex-col items-center rounded-2xl border border-stone-700/80 bg-stone-900/85 px-4 py-2.5 shadow-xl backdrop-blur-md">
            <div className="flex w-full items-center justify-between gap-4 text-xs font-semibold">
              <span className={isMyTurn ? 'text-amber-300' : 'text-emerald-300'}>
                {roomState.status === 'SETTLING'
                  ? roomState.settlingStartedAt === null
                    ? 'Tower Moving — Settling Paused!'
                    : 'Settling Tower for Next Round...'
                  : isGroupEffort
                    ? wheelSpinActive
                      ? '🎡 Spinning Debuff Wheel...'
                      : myGroupState?.completedRound
                        ? `✓ Block Placed! Waiting (${completedCount}/${totalParticipants})`
                        : mode === 'LOCAL'
                          ? `${activePlayer?.name ?? 'Player'}'s Pull (${completedCount}/${totalParticipants})`
                          : `🤝 Pull Together! (${completedCount}/${totalParticipants} Placed)`
                    : mode === 'LOCAL' && !isBotMatch
                      ? `${activePlayer?.name ?? 'Player'}'s Turn`
                      : isMyTurn
                        ? 'Your Turn!'
                        : `${activePlayer?.name ?? 'Opponent'}'s Turn`}
              </span>
              <span
                className={`flex items-center gap-1 font-mono ${
                  turnRemainingSec <= 8 ? 'animate-pulse text-red-400' : 'text-amber-200'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                {turnRemainingSec}s
              </span>
            </div>

            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-stone-800">
              <div
                className={`h-full rounded-full transition-all duration-150 ${
                  turnRemainingSec <= 8
                    ? 'bg-red-500'
                    : turnRemainingSec <= 15
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`}
                style={{ width: `${turnPct}%` }}
              />
            </div>

            {roomState.status === 'PLAYING' && (
              <div className="mt-1.5 text-[11px] text-stone-400">
                {roomState.thisAintMine && isMyTurn
                  ? "🥔 THIS AIN'T MINE! Click & drag the floating block onto the tower before the 7s timer expires! (R: Rotate • F: Flip)"
                  : roomState.raptureState && isMyTurn
                    ? '✨ Heavenly beam levitating your block to the top — click & place it once it arrives! (Protected 10 turns)'
                  : ((isGroupEffort
                      ? myGroupState?.pieceOnHandBlockId
                      : roomState.pieceOnHandBlockId) !== null &&
                      (isGroupEffort
                        ? myGroupState?.pieceOnHandBlockId
                        : roomState.pieceOnHandBlockId) !== undefined &&
                      isMyTurn)
                    ? '🖐️ Extra piece floating in mid-air — click & drag it onto the tower! (R: Rotate • F: Flip)'
                    : myActiveBlockId !== null
                      ? `Block #${myActiveBlockId + 1} locked — R / Right-Click: Rotate • F: Flip on Side`
                      : isGroupEffort
                        ? myGroupState?.completedRound
                          ? 'Teammates are still stacking their blocks...'
                          : 'Pull & stack a block together — if anyone fails, everyone loses!'
                        : isMyTurn
                          ? roomState.activeTurnZoneCall
                            ? `🎯 Zone Call: Pull ONLY from the ${roomState.activeTurnZoneCall.toLowerCase()} third!`
                            : 'Pull any block below the top layer'
                          : activePlayer?.isBot
                            ? '🤖 Bot is reading the tower & making its move...'
                            : 'Watch your opponent move'}
              </div>
            )}

            {discoRemainingSec > 0 && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                <span className="animate-pulse rounded-lg border border-fuchsia-400/80 bg-fuchsia-950/90 px-2.5 py-0.5 text-[10px] font-extrabold text-fuchsia-200 shadow">
                  🪩 DISCO FEVER! ({discoRemainingSec}s)
                </span>
              </div>
            )}

            {isGroupEffort &&
              roomState.status === 'PLAYING' &&
              myGroupState &&
              (myGroupState.debuff || myGroupState.easyExtractActive || myGroupState.blinkPlaceArmed) && (
                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                  {myGroupState.debuff && (
                    <span className="rounded-lg border border-orange-400/65 bg-orange-950/80 px-2 py-0.5 text-[10px] font-bold text-orange-200">
                      {POWER_UP_META[myGroupState.debuff].emoji} Your Debuff:{' '}
                      {POWER_UP_META[myGroupState.debuff].name}
                    </span>
                  )}
                  {myGroupState.easyExtractActive && (
                    <span className="rounded-lg border border-blue-400/70 bg-blue-950/85 px-2 py-0.5 text-[10px] font-bold text-blue-200">
                      🔒 Easy Extract Active
                    </span>
                  )}
                  {myGroupState.blinkPlaceArmed && (
                    <span className="rounded-lg border border-cyan-400/70 bg-cyan-950/85 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                      ⚡ Blink Place Armed
                    </span>
                  )}
                </div>
              )}

            {roomState.status === 'PLAYING' &&
              (pullsRemaining > 1 ||
                roomState.activeTurnSpeedrunWager ||
                roomState.activeTurnShotClock ||
                roomState.activeTurnLeadBlock ||
                roomState.activeTurnTungstenBlock ||
                roomState.activeTurnBurningHand ||
                roomState.activeTurnInferno ||
                roomState.activeTurnSmokeScreen ||
                roomState.activeTurnZoneCall ||
                typeof roomState.activeTurnRowCall === 'number' ||
                roomState.activeTurnNoPowerUpPickup ||
                roomState.pieceOnHandBlockId !== null && roomState.pieceOnHandBlockId !== undefined ||
                roomState.superglueArmed ||
                roomState.bouncyCastleArmed ||
                roomState.pigeonLanding ||
                roomState.babyOilPuddle ||
                roomState.raptureState ||
                roomState.divineIntervention ||
                roomState.thisAintMine ||
                roomState.easyExtractActive ||
                roomState.blinkPlaceArmed ||
                roomState.nextTurnLeadBlock ||
                roomState.nextTurnTungstenBlock ||
                roomState.nextTurnBurningHand ||
                roomState.nextTurnInferno ||
                roomState.nextTurnDoublePull ||
                roomState.nextTurnSpeedrunWager ||
                roomState.nextTurnShotClock ||
                roomState.nextTurnSmokeScreen ||
                roomState.nextTurnZoneCall ||
                typeof roomState.nextTurnRowCall === 'number') && (
                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                  {roomState.pieceOnHandBlockId !== null &&
                    roomState.pieceOnHandBlockId !== undefined && (
                      <span className="animate-pulse rounded-lg border border-amber-400/80 bg-amber-950/90 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        🖐️ Piece on Hand Ready!
                      </span>
                    )}
                  {roomState.raptureState && (
                    <span className="animate-pulse rounded-lg border border-amber-300/90 bg-amber-950/90 px-2 py-0.5 text-[10px] font-bold text-amber-100 shadow shadow-amber-400/30">
                      ✨ The Rapture Active!
                    </span>
                  )}
                  {roomState.divineIntervention && (
                    <span
                      className={`animate-pulse rounded-lg border px-2 py-0.5 text-[10px] font-bold shadow ${
                        roomState.divineIntervention.persistentForTurn
                          ? 'border-purple-400/90 bg-purple-950/90 text-purple-100 shadow-purple-500/40'
                          : 'border-sky-300/90 bg-sky-950/90 text-amber-100 shadow-sky-400/30'
                      }`}
                    >
                      {roomState.divineIntervention.persistentForTurn
                        ? '🛡️ Divine Protection (Whole Turn!)'
                        : '😇 Divine Intervention Armed'}
                    </span>
                  )}
                  {roomState.thisAintMine && (
                    <span className="animate-pulse rounded-lg border border-orange-400/90 bg-orange-950/95 px-2 py-0.5 text-[10px] font-extrabold text-orange-100 shadow shadow-orange-500/40">
                      🥔 Hot Potato! {roomState.thisAintMine.toPlayerName} has {turnRemainingSec}s!
                    </span>
                  )}
                  {roomState.activeTurnNoPowerUpPickup && (
                    <span className="animate-pulse rounded-lg border border-red-400/85 bg-red-950/90 px-2 py-0.5 text-[10px] font-extrabold text-red-100 shadow shadow-red-500/35">
                      🔫 Standoff Penalty: {pullsRemaining} block{pullsRemaining === 1 ? '' : 's'} left • No Power-Ups!
                    </span>
                  )}
                  {pullsRemaining > 1 && !roomState.activeTurnNoPowerUpPickup && (
                    <span className="rounded-lg border border-fuchsia-400/50 bg-fuchsia-950/75 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                      ✌️ Double Pull ({pullsRemaining} blocks left)
                    </span>
                  )}
                  {roomState.activeTurnSpeedrunWager && (
                    <span className="animate-pulse rounded-lg border border-yellow-400/80 bg-red-950/90 px-2 py-0.5 text-[10px] font-bold text-yellow-200">
                      ⚡ Speedrun Wager (6s!)
                    </span>
                  )}
                  {roomState.activeTurnShotClock && !roomState.activeTurnSpeedrunWager && (
                    <span className="animate-pulse rounded-lg border border-red-400/70 bg-red-950/85 px-2 py-0.5 text-[10px] font-bold text-red-200">
                      ⏱️ Shot Clock (Half Time!)
                    </span>
                  )}
                  {roomState.activeTurnInferno && (
                    <span className="animate-pulse rounded-lg border border-fuchsia-400/85 bg-gradient-to-r from-purple-950/95 to-orange-950/90 px-2 py-0.5 text-[10px] font-bold text-fuchsia-100 shadow shadow-fuchsia-500/40">
                      ★ 🔥 Inferno (Touching Blocks Burn 3 Turns!)
                    </span>
                  )}
                  {roomState.activeTurnBurningHand && (
                    <span className="rounded-lg border border-orange-400/70 bg-orange-950/85 px-2 py-0.5 text-[10px] font-bold text-orange-200">
                      🔥 Burning Hand (Next Pull Ignites)
                    </span>
                  )}
                  {roomState.activeTurnTungstenBlock && (
                    <span className="rounded-lg border border-purple-400/80 bg-purple-950/90 px-2 py-0.5 text-[10px] font-bold text-purple-100 shadow shadow-purple-500/30">
                      🪨 Tungsten Block (10× Mass!)
                    </span>
                  )}
                  {roomState.activeTurnLeadBlock && (
                    <span className="rounded-lg border border-slate-400/60 bg-slate-900/90 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                      ⚓ Lead Block (3× Mass)
                    </span>
                  )}
                  {roomState.activeTurnSmokeScreen && (
                    <span className="rounded-lg border border-teal-400/60 bg-teal-950/80 px-2 py-0.5 text-[10px] font-bold text-teal-200">
                      🌫️ Smoke Screen
                    </span>
                  )}
                  {typeof roomState.activeTurnRowCall === 'number' && (
                    <span className="rounded-lg border border-purple-400/85 bg-purple-950/90 px-2 py-0.5 text-[10px] font-bold text-purple-100 shadow shadow-purple-500/30">
                      🎯 Row Call: Row #{roomState.activeTurnRowCall + 1} Only!
                    </span>
                  )}
                  {roomState.activeTurnZoneCall && typeof roomState.activeTurnRowCall !== 'number' && (
                    <span className="rounded-lg border border-rose-400/75 bg-rose-950/85 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                      🎯 Zone Call: {roomState.activeTurnZoneCall} Third Only!
                    </span>
                  )}
                  {roomState.bouncyCastleArmed && (
                    <span className="rounded-lg border border-pink-400/75 bg-pink-950/85 px-2 py-0.5 text-[10px] font-bold text-pink-200">
                      🏰 Bouncy Castle Armed
                    </span>
                  )}
                  {roomState.pigeonLanding && (
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                        roomState.pigeonLanding.isEagle
                          ? 'border-purple-400/80 bg-purple-950/90 text-purple-100'
                          : 'border-sky-400/70 bg-sky-950/85 text-sky-200'
                      }`}
                    >
                      {roomState.pigeonLanding.isEagle
                        ? '🦅 Bald Eagle on Top!'
                        : '🕊️ Plump Pigeon on Top!'}
                    </span>
                  )}
                  {roomState.babyOilPuddle && (() => {
                    if (roomState.babyOilPuddle.isDiddyParty) {
                      const turnsLeft = Math.max(1, roomState.babyOilPuddle.turnsRemaining);
                      return (
                        <span className="animate-pulse rounded-lg border border-purple-400/90 bg-purple-950/95 px-2 py-0.5 text-[10px] font-extrabold text-purple-100 shadow-md shadow-purple-500/35">
                          ★ 🪩 Diddy Party! Whole Tower Oiled ({turnsLeft} {turnsLeft === 1 ? 'turn' : 'turns'} left)
                        </span>
                      );
                    }
                    const roundsLeft = isGroupEffort
                      ? Math.max(1, roomState.babyOilPuddle.turnsRemaining)
                      : Math.max(
                          1,
                          Math.ceil(
                            roomState.babyOilPuddle.turnsRemaining /
                              Math.max(
                                1,
                                roomState.players.filter((p) => !p.eliminated && p.connected).length
                              )
                          )
                        );
                    return (
                      <span className="animate-pulse rounded-lg border border-pink-400/80 bg-pink-950/90 px-2 py-0.5 text-[10px] font-bold text-pink-100">
                        🛢️ Baby Oil Coating! ({roundsLeft} {roundsLeft === 1 ? 'round' : 'rounds'} left)
                      </span>
                    );
                  })()}
                  {typeof roomState.nextTurnRowCall === 'number' && (
                    <span className="rounded-lg border border-purple-400/75 bg-purple-950/85 px-2 py-0.5 text-[10px] font-bold text-purple-100">
                      🎯 Next Turn: Row #{roomState.nextTurnRowCall + 1} Only
                    </span>
                  )}
                  {roomState.nextTurnZoneCall && (
                    <span className="rounded-lg border border-rose-400/50 bg-rose-950/70 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                      🎯 Next Turn: {roomState.nextTurnZoneCall} Third
                    </span>
                  )}
                  {roomState.superglueArmed && (
                    <span className="rounded-lg border border-lime-400/60 bg-lime-950/80 px-2 py-0.5 text-[10px] font-bold text-lime-200">
                      🧴 Superglue Armed
                    </span>
                  )}
                  {roomState.easyExtractActive && (
                    <span className="rounded-lg border border-sky-400/60 bg-sky-950/80 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                      🔒 Tower Anchored (Pull Free)
                    </span>
                  )}
                  {roomState.blinkPlaceArmed && (
                    <span className="rounded-lg border border-cyan-400/70 bg-cyan-950/80 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                      ⚡ Blink Place Ready
                    </span>
                  )}
                  {roomState.nextTurnTungstenBlock && (
                    <span className="rounded-lg border border-purple-400/75 bg-purple-950/85 px-2 py-0.5 text-[10px] font-bold text-purple-100">
                      Next: 🪨 Tungsten 10×
                    </span>
                  )}
                  {roomState.nextTurnLeadBlock && (
                    <span className="rounded-lg border border-slate-500/40 bg-stone-950/80 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                      Next: ⚓ Lead
                    </span>
                  )}
                  {roomState.nextTurnInferno && (
                    <span className="rounded-lg border border-fuchsia-400/80 bg-purple-950/90 px-2 py-0.5 text-[10px] font-bold text-fuchsia-100">
                      Next: ★ 🔥 Inferno
                    </span>
                  )}
                  {roomState.nextTurnBurningHand && (
                    <span className="rounded-lg border border-orange-500/40 bg-stone-950/80 px-2 py-0.5 text-[10px] font-semibold text-orange-300">
                      Next: 🔥 Burn
                    </span>
                  )}
                  {roomState.nextTurnDoublePull && (
                    <span className="rounded-lg border border-fuchsia-500/40 bg-stone-950/80 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-300">
                      Next: ✌️ Double Pull
                    </span>
                  )}
                  {roomState.nextTurnSpeedrunWager && (
                    <span className="rounded-lg border border-yellow-500/50 bg-stone-950/80 px-2 py-0.5 text-[10px] font-semibold text-yellow-300">
                      Next: ⚡ 6s Speedrun
                    </span>
                  )}
                  {roomState.nextTurnShotClock && !roomState.nextTurnSpeedrunWager && (
                    <span className="rounded-lg border border-red-500/40 bg-stone-950/80 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                      Next: ⏱️ Half Time
                    </span>
                  )}
                  {roomState.nextTurnSmokeScreen && (
                    <span className="rounded-lg border border-teal-500/40 bg-stone-950/80 px-2 py-0.5 text-[10px] font-semibold text-teal-300">
                      Next: 🌫️ Smoke
                    </span>
                  )}
                </div>
              )}
          </div>
        ) : (
          <div />
        )}

        {/* Right: Audio, Standoff Sensitivity, Camera & Exit Controls */}
        <div className="pointer-events-auto relative flex items-center gap-2 justify-self-end">
          <div className="relative">
            <button
              type="button"
              onClick={() => setSensOpen((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium backdrop-blur-md transition ${
                sensOpen
                  ? 'border-amber-400/75 bg-amber-950/85 text-amber-100'
                  : 'border-stone-700/80 bg-stone-900/85 text-stone-200 hover:bg-stone-800'
              }`}
              title="Standoff Mouse Sensitivity"
            >
              <Crosshair className="h-4 w-4 text-amber-300" />
              <span className="hidden lg:inline font-mono">{standoffSensitivity.toFixed(2)}×</span>
            </button>
            {sensOpen && (
              <div className="absolute right-0 top-12 z-30 w-64 rounded-2xl border border-amber-400/45 bg-stone-950/95 p-3.5 shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between text-xs font-bold text-amber-100">
                  <span>🔫 Standoff Sensitivity</span>
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                    {standoffSensitivity.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={3.0}
                  step={0.05}
                  value={standoffSensitivity}
                  onChange={(e) => onChangeStandoffSensitivity(Number(e.target.value))}
                  className="mt-2.5 h-1.5 w-full cursor-pointer accent-amber-400"
                />
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-stone-400">
                  <span>0.2× Slow</span>
                  <button
                    type="button"
                    onClick={() => onChangeStandoffSensitivity(1.0)}
                    className="rounded border border-stone-700 bg-stone-900 px-1.5 py-0.5 font-semibold text-stone-300 hover:border-amber-400/50 hover:text-amber-200"
                  >
                    Reset 1.0×
                  </button>
                  <span>3.0× Fast</span>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={onResetCamera}
            className="flex items-center gap-1.5 rounded-xl border border-stone-700/80 bg-stone-900/85 px-3 py-2 text-xs font-medium text-stone-200 backdrop-blur-md transition hover:bg-stone-800"
            title="Reset Camera"
          >
            <Camera className="h-4 w-4 text-amber-300" />
            <span className="hidden sm:inline">Reset View</span>
          </button>

          {onOpenSettings && (
            <button
              onClick={onOpenSettings}
              className="rounded-xl border border-stone-700/80 bg-stone-900/85 p-2 text-stone-200 backdrop-blur-md transition hover:bg-stone-800 hover:text-amber-200 cursor-pointer"
              title="Settings (Audio, Sensitivity, Replays)"
            >
              <Settings className="h-4 w-4 text-amber-300" />
            </button>
          )}

          <button
            onClick={onToggleMute}
            className="rounded-xl border border-stone-700/80 bg-stone-900/85 p-2 text-stone-200 backdrop-blur-md transition hover:bg-stone-800"
            title={muted ? 'Unmute Sound' : 'Mute Sound'}
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-stone-400" />
            ) : (
              <Volume2 className="h-4 w-4 text-amber-300" />
            )}
          </button>

          <button
            onClick={onExitToLobby}
            className="flex items-center gap-1.5 rounded-xl border border-stone-700/80 bg-stone-900/85 px-3 py-2 text-xs font-medium text-stone-300 backdrop-blur-md transition hover:border-red-500/40 hover:text-red-200"
            title="Leave Match"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Center Overlay: Settling Tower Countdown */}
      {roomState.status === 'SETTLING' && (
        <div className="pointer-events-none flex items-center justify-center">
          <div
            className={`rounded-2xl border px-6 py-4 text-center shadow-2xl backdrop-blur-md ${
              roomState.settlingStartedAt === null
                ? 'animate-pulse border-orange-400/75 bg-orange-950/85'
                : 'border-amber-400/50 bg-stone-950/85'
            }`}
          >
            <div
              className={`text-xs font-bold uppercase tracking-[0.2em] ${
                roomState.settlingStartedAt === null ? 'text-orange-300' : 'text-amber-300'
              }`}
            >
              {roomState.settlingStartedAt === null ? 'Tower Still Moving!' : 'Settling Tower...'}
            </div>
            <div className="mt-1 font-mono text-3xl font-extrabold text-amber-100">
              {roomState.settlingStartedAt === null ? 'Paused' : `${settlingSec}s`}
            </div>
            <div className="mt-1 text-xs text-stone-300">
              {roomState.settlingStartedAt === null
                ? 'Waiting for all blocks to stay still again...'
                : 'Hands off while checking stability'}
            </div>
          </div>
        </div>
      )}

      {/* Prominent UI Ability Activation Notice Banner (replaces chat spam) */}
      {visibleAbilityNotice && roomState.status !== 'GAME_OVER' && (() => {
        const noticeMeta = POWER_UP_META[visibleAbilityNotice.powerUp];
        const isSuper = visibleAbilityNotice.isSuper;
        return (
          <div
            key={`ability-notice-${visibleAbilityNotice.id}`}
            className="pointer-events-none fixed inset-x-0 top-28 z-30 flex justify-center px-4"
          >
            <div
              className={`animate-ability-notice relative flex max-w-xl items-center gap-3.5 overflow-hidden rounded-2xl border-2 px-4 py-2.5 shadow-2xl backdrop-blur-md ${
                isSuper
                  ? 'border-purple-400/95 bg-gradient-to-r from-purple-950/95 via-fuchsia-950/95 to-indigo-950/95 shadow-purple-500/45'
                  : 'border-amber-400/80 bg-gradient-to-r from-stone-950/95 via-amber-950/90 to-stone-950/95 shadow-amber-500/25'
              }`}
            >
              {isSuper && (
                <div className="animate-super-shimmer pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-purple-300/25 to-transparent" />
              )}
              <img
                src={noticeMeta.iconPath}
                alt={noticeMeta.name}
                className={`h-12 w-12 shrink-0 rounded-xl border-2 object-cover shadow-lg ${
                  isSuper
                    ? 'border-purple-300 shadow-purple-500/50'
                    : 'border-amber-300/70'
                }`}
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {isSuper && (
                    <span className="rounded-md bg-gradient-to-r from-purple-500 to-fuchsia-500 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-white shadow">
                      ★ SUPER
                    </span>
                  )}
                  <span
                    className={`text-sm font-black tracking-tight ${
                      isSuper ? 'text-purple-100' : 'text-amber-100'
                    }`}
                  >
                    {noticeMeta.name}
                  </span>
                  <span className="text-xs font-semibold text-stone-300">
                    • {visibleAbilityNotice.actorName}
                  </span>
                </div>
                <div
                  className={`mt-0.5 text-xs font-medium leading-snug ${
                    isSuper ? 'text-purple-200/95' : 'text-amber-100/85'
                  }`}
                >
                  {visibleAbilityNotice.summary}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Special Cosmic Purple Reveal Animation When a Super Power-Up Is Pulled! */}
      {visibleSuperPull && roomState.status !== 'GAME_OVER' && (() => {
        const pullMeta = POWER_UP_META[visibleSuperPull.powerUp];
        return (
          <div
            key={`super-pull-${visibleSuperPull.id}`}
            className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center px-4"
          >
            <div className="animate-super-pull-burst relative flex max-w-md flex-col items-center overflow-hidden rounded-3xl border-2 border-purple-300 bg-gradient-to-b from-purple-900/95 via-fuchsia-950/95 to-indigo-950/95 px-8 py-6 text-center shadow-[0_0_70px_rgba(168,85,247,0.85)] backdrop-blur-md">
              <div className="animate-super-shimmer pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent" />
              <div className="rounded-full border border-purple-300/80 bg-gradient-to-r from-purple-500 via-fuchsia-500 to-purple-500 px-3 py-0.5 text-[11px] font-black uppercase tracking-[0.26em] text-white shadow-lg">
                ★ Super Power-Up Pulled! ★
              </div>
              <div className="relative mt-4">
                <div className="absolute -inset-2.5 animate-ping rounded-2xl bg-purple-400/35" />
                <img
                  src={pullMeta.iconPath}
                  alt={pullMeta.name}
                  className="relative h-20 w-20 rounded-2xl border-2 border-purple-200 object-cover shadow-2xl shadow-purple-400/60"
                />
              </div>
              <div className="mt-3 text-2xl font-black tracking-tight text-white drop-shadow-[0_2px_14px_rgba(216,180,254,0.85)]">
                {pullMeta.name}
              </div>
              <div className="mt-1 text-xs font-semibold text-purple-200">
                {visibleSuperPull.playerName} hit the 1-in-10 Super upgrade!
              </div>
            </div>
          </div>
        );
      })()}

      {/* Center Overlay: Law & Order / Perfect Alignment Holographic Realignment */}
      {roomState.status === 'PLAYING' && roomState.lawAndOrder && (() => {
        const isPerfect = Boolean(roomState.lawAndOrder.isPerfectAlignment);
        const gapCount = roomState.lawAndOrder.spawnBlocks?.length ?? 0;
        return (
          <div className="pointer-events-none flex items-center justify-center">
            <div
              className={`rounded-2xl border px-6 py-3.5 text-center shadow-2xl backdrop-blur-md ${
                isPerfect
                  ? 'border-purple-400/85 bg-gradient-to-br from-purple-950/95 via-fuchsia-950/90 to-indigo-950/95 shadow-purple-500/40'
                  : 'border-cyan-400/70 bg-slate-950/88 shadow-cyan-500/25'
              }`}
            >
              <div
                className={`text-xs font-extrabold uppercase tracking-[0.24em] ${
                  isPerfect ? 'text-fuchsia-300' : 'text-cyan-300'
                }`}
              >
                {isPerfect ? '★ ✨ Perfect Alignment' : '⚖️ Law & Order'}
              </div>
              <div
                className={`mt-0.5 text-lg font-black ${
                  isPerfect ? 'text-purple-50' : 'text-amber-100'
                }`}
              >
                {isPerfect
                  ? `Rebuilding Tower & Filling ${gapCount} Gap${gapCount === 1 ? '' : 's'}...`
                  : 'Holographic Realignment...'}
              </div>
              <div
                className={`mt-0.5 text-xs ${
                  isPerfect ? 'text-purple-200/85' : 'text-cyan-100/80'
                }`}
              >
                {isPerfect
                  ? 'Hands off — straightening every layer and materializing solid blocks into all empty spaces'
                  : 'Hands off — squaring every block cleanly into its layer'}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Center Overlay: 10s Burning Hand Block Countdown */}
      {roomState.status === 'PLAYING' && burnBlock && burnRemainingSec > 0 && (
        <div className="pointer-events-none flex items-center justify-center">
          <div className="animate-pulse rounded-2xl border border-red-500/80 bg-red-950/90 px-6 py-3.5 text-center shadow-2xl shadow-red-950/60 backdrop-blur-md">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-orange-300">
              🔥 Burning Block!
            </div>
            <div className="mt-0.5 font-mono text-3xl font-extrabold text-red-100">
              {burnRemainingSec}s
            </div>
            <div className="mt-0.5 text-xs text-red-200/85">
              Place it on top before it burns away!
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Super Smash Bros. Ultimate Final Smash Impact Frame & Blast-Zone KO Flash */}
      {smashOverlayPhase === 'IMPACT' && roomState.karateSmash && roomState.status !== 'GAME_OVER' && (
        <div
          key={`smash-impact-ui-${roomState.karateSmash.id}`}
          className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
        >
          {/* Deep crimson & pitch-black radial Kill Spark framing (leaves zoomed block clear in center!) */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(255,30,66,0.03) 14%, rgba(220,38,38,0.44) 48%, rgba(127,29,29,0.86) 76%, rgba(0,0,0,0.96) 100%)',
            }}
          />

          {/* High-contrast Smash Bros comic sunburst speed-lines */}
          <div
            className="animate-smash-rays absolute -inset-16 opacity-85 mix-blend-multiply"
            style={{
              backgroundImage:
                'repeating-conic-gradient(from 0deg at 50% 50%, rgba(0,0,0,0.88) 0deg 4deg, transparent 4deg 13deg, rgba(185,28,28,0.6) 13deg 15.5deg, transparent 15.5deg 24deg)',
              WebkitMaskImage:
                'radial-gradient(circle at 50% 50%, transparent 18%, black 52%)',
              maskImage:
                'radial-gradient(circle at 50% 50%, transparent 18%, black 52%)',
            }}
          />

          {/* Iconic SSBU red, black & white jagged kill-spark lightning bolts radiating from center */}
          <svg
            viewBox="0 0 1000 600"
            preserveAspectRatio="none"
            className="animate-smash-jitter absolute inset-0 h-full w-full"
          >
            {/* Outer thick black comic bolt outlines */}
            <g fill="none" stroke="#09090b" strokeWidth="18" strokeLinejoin="miter" strokeLinecap="square">
              <polyline points="440,260 320,185 350,150 185,60 220,35 20,-10" />
              <polyline points="560,260 680,190 650,155 815,65 785,38 985,-10" />
              <polyline points="435,345 310,415 340,450 175,540 205,568 15,610" />
              <polyline points="565,345 690,420 660,455 830,545 795,570 990,610" />
              <polyline points="410,300 245,285 275,325 90,305 120,340 -10,315" />
              <polyline points="590,300 755,315 725,275 910,295 880,260 1010,285" />
            </g>
            {/* Vivid crimson-red Smash Ultimate lightning bolts */}
            <g fill="none" stroke="#ef4444" strokeWidth="10" strokeLinejoin="miter" strokeLinecap="square">
              <polyline points="440,260 320,185 350,150 185,60 220,35 20,-10" />
              <polyline points="560,260 680,190 650,155 815,65 785,38 985,-10" />
              <polyline points="435,345 310,415 340,450 175,540 205,568 15,610" />
              <polyline points="565,345 690,420 660,455 830,545 795,570 990,610" />
              <polyline points="410,300 245,285 275,325 90,305 120,340 -10,315" />
              <polyline points="590,300 755,315 725,275 910,295 880,260 1010,285" />
            </g>
            {/* Blinding white inner bolt cores */}
            <g fill="none" stroke="#ffffff" strokeWidth="3.5" strokeLinejoin="miter" strokeLinecap="square">
              <polyline points="440,260 320,185 350,150 185,60 220,35 20,-10" />
              <polyline points="560,260 680,190 650,155 815,65 785,38 985,-10" />
              <polyline points="435,345 310,415 340,450 175,540 205,568 15,610" />
              <polyline points="565,345 690,420 660,455 830,545 795,570 990,610" />
              <polyline points="410,300 245,285 275,325 90,305 120,340 -10,315" />
              <polyline points="590,300 755,315 725,275 910,295 880,260 1010,285" />
            </g>
          </svg>

          {/* Dramatic cinematic letterbox bars */}
          <div className="absolute inset-x-0 top-0 h-11 bg-black/95 shadow-[0_8px_24px_rgba(220,38,38,0.55)]" />
          <div className="absolute inset-x-0 bottom-0 h-11 bg-black/95 shadow-[0_-8px_24px_rgba(220,38,38,0.55)]" />

          {/* Initial blinding white-to-crimson impact flash */}
          <div className="animate-smash-flash absolute inset-0" />
        </div>
      )}

      {smashOverlayPhase === 'KO' && roomState.karateSmash && roomState.status !== 'GAME_OVER' && (
        <div
          key={`smash-ko-ui-${roomState.karateSmash.id}`}
          className="animate-smash-ko-flash pointer-events-none fixed inset-0 z-40"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.22) 0%, rgba(56,189,248,0.34) 55%, rgba(239,68,68,0.52) 100%)',
          }}
        />
      )}

      {/* Center Overlay: Dramatic Heavenly / Divine / Smite Banner */}
      {dramaticBanner && roomState.status !== 'GAME_OVER' && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center px-6">
          <div
            className={`max-w-2xl animate-bounce rounded-3xl border-2 px-8 py-6 text-center shadow-2xl backdrop-blur-md ${
              dramaticBanner.tone === 'HEAVENLY'
                ? 'border-amber-300/95 bg-gradient-to-b from-amber-950/95 via-yellow-950/90 to-stone-950/95 shadow-amber-400/40'
                : dramaticBanner.tone === 'DIVINE_SUPER'
                  ? 'border-purple-300/95 bg-gradient-to-b from-purple-950/95 via-fuchsia-950/90 to-indigo-950/95 shadow-purple-400/55'
                  : dramaticBanner.tone === 'INFERNO'
                    ? 'border-fuchsia-400/95 bg-gradient-to-b from-purple-950/95 via-fuchsia-950/95 to-orange-950/95 shadow-fuchsia-500/55'
                    : dramaticBanner.tone === 'DIVINE'
                      ? 'border-sky-300/95 bg-gradient-to-b from-sky-950/95 via-indigo-950/90 to-amber-950/95 shadow-sky-300/40'
                      : dramaticBanner.tone === 'HOT_POTATO'
                        ? 'border-orange-400/95 bg-gradient-to-b from-orange-950/95 via-red-950/90 to-amber-950/95 shadow-orange-500/45'
                        : 'border-cyan-300/95 bg-gradient-to-b from-cyan-950/95 via-slate-950/95 to-indigo-950/95 shadow-cyan-400/40'
            }`}
          >
            <div
              className={`text-xs font-extrabold uppercase tracking-[0.28em] ${
                dramaticBanner.tone === 'HEAVENLY'
                  ? 'text-amber-300'
                  : dramaticBanner.tone === 'DIVINE_SUPER'
                    ? 'text-fuchsia-200'
                    : dramaticBanner.tone === 'INFERNO'
                      ? 'text-fuchsia-300'
                      : dramaticBanner.tone === 'DIVINE'
                        ? 'text-sky-200'
                        : dramaticBanner.tone === 'HOT_POTATO'
                          ? 'text-orange-300'
                          : 'text-cyan-300'
              }`}
            >
              {dramaticBanner.tone === 'HEAVENLY'
                ? '✨ Heavenly Decree ✨'
                : dramaticBanner.tone === 'DIVINE_SUPER'
                  ? '★ 🛡️ Divine Protection 🛡️ ★'
                  : dramaticBanner.tone === 'INFERNO'
                    ? '★ 🔥 Scorching Inferno 🔥 ★'
                    : dramaticBanner.tone === 'DIVINE'
                      ? '😇 Divine Intervention 😇'
                      : dramaticBanner.tone === 'HOT_POTATO'
                        ? '🥔 Hot Potato Toss 🥔'
                        : '⚡ Smite Reversal ⚡'}
            </div>
            <div className="mt-2 text-3xl font-black tracking-tight text-white drop-shadow-[0_3px_14px_rgba(253,224,71,0.55)] sm:text-4xl">
              {dramaticBanner.title}
            </div>
            {dramaticBanner.subtitle && (
              <div className="mt-2 text-sm font-semibold text-amber-100/90">
                {dramaticBanner.subtitle}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Center Overlay: Elimination Blast Alert */}
      {eliminationBanner &&
        roomState.status !== 'GAME_OVER' &&
        nowMs - elimShownLocalAtRef.current < 3100 && (
          <div className="pointer-events-none flex items-center justify-center">
            <div className="animate-pulse rounded-2xl border border-red-500/70 bg-red-950/90 px-6 py-4 text-center shadow-2xl backdrop-blur-md">
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-red-300">
                Player Eliminated!
              </div>
              <div className="mt-1 text-2xl font-extrabold text-white">
                💥 {eliminationBanner} is OUT!
              </div>
              <div className="mt-1 text-xs text-red-200/80">
                Tower restored to last playable state
              </div>
            </div>
          </div>
        )}

      {/* Bottom Row: Emoji Reactions, Power-Up Bar & Chat Panel */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
        <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-2 justify-self-start">
          {/* Quick Reaction Bar with bottom-left floating icons */}
          <div className="relative flex items-center gap-1.5 rounded-2xl border border-stone-700/80 bg-stone-900/85 px-2.5 py-1.5 shadow-lg backdrop-blur-md">
            {QUICK_EMOJIS.map((emoji, idx) => (
              <div key={emoji} className="relative flex items-center justify-center">
                <div className="pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2">
                  {floatingReactions
                    .filter(
                      (r) =>
                        r.emoji === emoji ||
                        (idx === 0 && !QUICK_EMOJIS.includes(r.emoji))
                    )
                    .map((reaction) => (
                      <div
                        key={reaction.id}
                        style={{ marginLeft: `${reaction.jitterX}px` }}
                        className="absolute bottom-0 left-1/2 -translate-x-1/2"
                      >
                        <div className="animate-emoji-float select-none text-2xl drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                          {reaction.emoji}
                        </div>
                      </div>
                    ))}
                </div>
                <button
                  onClick={() => onSendChat('', emoji)}
                  className="rounded-xl px-2 py-1 text-lg transition hover:scale-125 hover:bg-stone-800"
                  title={`React ${emoji}`}
                >
                  {emoji}
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onToggleEmoteMute}
            title={emoteMuted ? 'Turn emote sounds on' : 'Turn emote sounds off'}
            aria-label={emoteMuted ? 'Unmute emote sounds' : 'Mute emote sounds'}
            className={`flex items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-semibold shadow-lg backdrop-blur-md transition hover:brightness-110 ${
              emoteMuted
                ? 'border-red-500/40 bg-red-950/75 text-red-200'
                : 'border-stone-700/80 bg-stone-900/85 text-amber-200 hover:bg-stone-800'
            }`}
          >
            {emoteMuted ? (
              <VolumeX className="h-4 w-4 text-red-300" />
            ) : (
              <Volume2 className="h-4 w-4 text-amber-300" />
            )}
            <span>{emoteMuted ? 'Emotes Muted' : 'Emote SFX'}</span>
          </button>
        </div>

        {/* Bottom Center: Power-Up Inventory Slot */}
        {roomState.powerUpsEnabled !== false ? (
          <div className="pointer-events-auto flex items-center justify-self-center">
            {myPowerUp ? (() => {
              const meta = POWER_UP_META[myPowerUp];
              const needsLockedBlock =
                (myPowerUp === 'RETURN_RECEIPT' ||
                  myPowerUp === 'BLINK_PLACE' ||
                  myPowerUp === 'BOUNCY_CASTLE') &&
                myActiveBlockId === null;
              const requiresPulledOutBlock =
                myPowerUp === 'THIS_AINT_MINE' && floatingBlockId === null;
              const standoffEligibleOpponents = roomState.players.filter(
                (p) =>
                  p.id !== activePlayer?.id &&
                  !p.eliminated &&
                  (mode === 'LOCAL' || p.connected)
              );
              const needsAnotherPlayer =
                (myPowerUp === 'THIS_AINT_MINE' || myPowerUp === 'STANDOFF') &&
                standoffEligibleOpponents.length === 0;
              const requiresUnpulledBlock =
                (myPowerUp === 'KARATE_FLICK' ||
                  myPowerUp === 'EASY_EXTRACT' ||
                  myPowerUp === 'SPEEDRUN_WAGER' ||
                  myPowerUp === 'LOOSEST_PING' ||
                  myPowerUp === 'SHIM' ||
                  myPowerUp === 'PIECE_ON_HAND' ||
                  myPowerUp === 'THE_RAPTURE' ||
                  myPowerUp === 'LAW_AND_ORDER' ||
                  myPowerUp === 'PERFECT_ALIGNMENT' ||
                  myPowerUp === 'STANDOFF' ||
                  ((myPowerUp === 'DIVINE_INTERVENTION' || myPowerUp === 'DIVINE_PROTECTION') &&
                    isMyTurn)) &&
                myActiveBlockId !== null;
              const needsEmptyGap =
                (myPowerUp === 'MIRAGE_BLOCK' || myPowerUp === 'MIRAGE_HELL') &&
                findEmptyGapSlot(roomState.blocks, getActiveMirageBlocks(roomState)) === null;
              const needsSelectableRow =
                myPowerUp === 'ROW_CALL' && getSelectableRowCallLayers(roomState.blocks).length === 0;
              const activeBlockingAbility =
                getActiveBlockingAbilityLabel(roomState, nowMs) ??
                (!isGroupEffort && loosestPingActive ? POWER_UP_META.LOOSEST_PING.name : null);
              const isOpponentTurnOnly = myPowerUp === 'BABY_OIL' || myPowerUp === 'DIDDY_PARTY';
              const isAnyTurnAbility =
                myPowerUp === 'PIGEON_LANDING' ||
                myPowerUp === 'EAGLE_LANDING' ||
                myPowerUp === 'DISCO_FEVER' ||
                myPowerUp === 'DIVINE_INTERVENTION' ||
                myPowerUp === 'DIVINE_PROTECTION' ||
                myPowerUp === 'SMITE' ||
                myPowerUp === 'SUPER_SMITE';
              const canActivateNow =
                roomState.status === 'PLAYING' &&
                (isOpponentTurnOnly
                  ? (mode === 'ONLINE' || isBotMatch) && !isMyTurn
                  : isAnyTurnAbility
                    ? true
                    : isMyTurn);
              const isDisabled =
                !canActivateNow ||
                Boolean(activeBlockingAbility) ||
                needsLockedBlock ||
                requiresPulledOutBlock ||
                needsAnotherPlayer ||
                requiresUnpulledBlock ||
                needsEmptyGap ||
                needsSelectableRow;
              const isHighRisk = Boolean(meta.highRiskWarning);
              const isSuper = Boolean(meta.isSuper);
              const iceTargetGoal = Math.min(
                ICE_BLOCK_MAX_TARGETS,
                Math.max(
                  1,
                  roomState.blocks.filter(
                    (b) => !b.isRemoved && b.effect !== 'ICE' && (b.heavenlyTurnsRemaining ?? 0) <= 0
                  ).length
                )
              );
              return (
                <div className="flex flex-col items-center gap-1.5">
                  {myPowerUp === 'ZONE_CALL' && zonePickerOpen && isMyTurn && roomState.status === 'PLAYING' && (
                    <div className="flex items-center gap-1.5 rounded-2xl border border-rose-400/75 bg-stone-950/95 px-3 py-2 shadow-xl backdrop-blur-md">
                      <span className="mr-1 text-[11px] font-bold text-rose-200">
                        🎯 Pick Zone:
                      </span>
                      {(
                        [
                          { id: 'BOTTOM', label: '⬇️ Bottom' },
                          { id: 'MIDDLE', label: '↔️ Middle' },
                          { id: 'TOP', label: '⬆️ Top' },
                        ] as const
                      ).map((z) => (
                        <button
                          key={z.id}
                          type="button"
                          onClick={() => {
                            setZonePickerOpen(false);
                            onSelectZoneCall(z.id);
                          }}
                          className="rounded-lg border border-rose-400/60 bg-rose-600/80 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-rose-500"
                        >
                          {z.label}
                        </button>
                      ))}
                    </div>
                  )}
                  {myPowerUp === 'STANDOFF' &&
                    standoffPickerOpen &&
                    isMyTurn &&
                    roomState.status === 'PLAYING' && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-amber-400/80 bg-stone-950/95 px-3 py-2 shadow-xl backdrop-blur-md">
                        <span className="mr-1 text-[11px] font-bold text-amber-200">
                          🔫 Choose Opponent for 1v1 Standoff:
                        </span>
                        {standoffEligibleOpponents.map((opp) => (
                          <button
                            key={opp.id}
                            type="button"
                            onClick={() => {
                              setStandoffPickerOpen(false);
                              onSelectStandoffTarget(opp.id);
                            }}
                            className="rounded-lg border border-red-400/70 bg-gradient-to-r from-red-600/90 to-amber-600/90 px-2.5 py-1 text-xs font-extrabold text-white transition hover:brightness-110"
                          >
                            🔫 {opp.name}
                          </button>
                        ))}
                      </div>
                    )}
                  {isHighRisk && (
                    <div className="max-w-sm rounded-xl border border-red-500/70 bg-red-950/90 px-3 py-1.5 text-center text-[11px] font-semibold text-amber-200 shadow-lg backdrop-blur-md">
                      <span className="mr-1 rounded bg-red-500/80 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                        ⚠️ High-Risk Gambit
                      </span>
                      {meta.highRiskWarning?.replace(/^HIGH-RISK GAMBIT:\s*/i, '')}
                    </div>
                  )}
                  <div
                    className={`relative flex items-center gap-3 overflow-hidden rounded-2xl border px-3 py-2 shadow-xl backdrop-blur-md transition ${
                      powerUpTargeting || zonePickerOpen || standoffPickerOpen
                        ? 'border-violet-400/90 bg-violet-950/90 shadow-violet-500/35'
                        : isSuper
                          ? 'border-purple-400/95 bg-gradient-to-r from-purple-950/95 via-fuchsia-950/90 to-indigo-950/95 shadow-[0_0_26px_rgba(168,85,247,0.55)]'
                          : isHighRisk
                            ? 'border-red-500/75 bg-stone-900/95 shadow-red-950/40'
                            : 'border-amber-500/40 bg-stone-900/90'
                    }`}
                  >
                    {isSuper && (
                      <div className="animate-super-shimmer pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-purple-300/20 to-transparent" />
                    )}
                    <img
                      src={meta.iconPath}
                      alt={meta.name}
                      className={`relative h-11 w-11 rounded-xl border object-cover shadow ${
                        isSuper
                          ? 'border-purple-300/90 ring-2 ring-purple-400/60 shadow-purple-500/50'
                          : 'border-stone-700/80'
                      }`}
                    />
                    <div className="relative min-w-[155px] max-w-[235px]">
                      <div
                        className={`flex items-center gap-1.5 text-xs font-bold ${
                          isSuper ? 'text-purple-100' : 'text-amber-100'
                        }`}
                      >
                        <span>{meta.name}</span>
                        {isSuper && (
                          <span className="rounded bg-gradient-to-r from-purple-500 to-fuchsia-500 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white shadow">
                            ★ SUPER
                          </span>
                        )}
                        {myPowerUp === 'STANDOFF' &&
                    standoffPickerOpen &&
                    isMyTurn &&
                    roomState.status === 'PLAYING' && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-amber-400/80 bg-stone-950/95 px-3 py-2 shadow-xl backdrop-blur-md">
                        <span className="mr-1 text-[11px] font-bold text-amber-200">
                          🔫 Choose Opponent for 1v1 Standoff:
                        </span>
                        {standoffEligibleOpponents.map((opp) => (
                          <button
                            key={opp.id}
                            type="button"
                            onClick={() => {
                              setStandoffPickerOpen(false);
                              onSelectStandoffTarget(opp.id);
                            }}
                            className="rounded-lg border border-red-400/70 bg-gradient-to-r from-red-600/90 to-amber-600/90 px-2.5 py-1 text-xs font-extrabold text-white transition hover:brightness-110"
                          >
                            🔫 {opp.name}
                          </button>
                        ))}
                      </div>
                    )}
                  {isHighRisk && (
                          <span className="rounded bg-red-600/85 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white">
                            High Risk
                          </span>
                        )}
                      </div>
                      <div className={`text-[11px] ${isSuper ? 'text-purple-200/90' : 'text-stone-300'}`}>
                        {powerUpTargeting === 'ICE_BLOCK'
                          ? `Select ${iceTargetGoal} blocks to freeze (${selectedIceBlockIds.length}/${iceTargetGoal} selected)`
                          : powerUpTargeting
                            ? POWER_UP_META[powerUpTargeting].targetPrompt || 'Click a target block'
                            : activeBlockingAbility
                              ? `Unavailable while ${activeBlockingAbility} is active`
                              : isOpponentTurnOnly && mode === 'LOCAL' && !isBotMatch
                                ? "Online or Bot Match opponent's turn only"
                                : isOpponentTurnOnly && isMyTurn
                                  ? "Use during opponent's turn only"
                                  : needsLockedBlock
                                    ? 'Grab & lock a block first'
                                    : requiresPulledOutBlock
                                      ? 'Pull a block out of the tower first'
                                      : needsAnotherPlayer
                                        ? 'Needs another active player'
                                        : requiresUnpulledBlock
                                          ? 'Use before pulling a block'
                                          : needsEmptyGap
                                            ? 'Wait for an empty gap in the tower'
                                            : needsSelectableRow
                                              ? 'No valid inner rows available'
                                              : meta.description}
                      </div>
                    </div>
                    {canActivateNow ? (
                      <button
                        type="button"
                        disabled={isDisabled}
                        onClick={() => {
                          if (myPowerUp === 'ZONE_CALL') {
                            setZonePickerOpen((prev) => !prev);
                            return;
                          }
                          if (myPowerUp === 'STANDOFF') {
                            setStandoffPickerOpen((prev) => !prev);
                            return;
                          }
                          onTogglePowerUpTargeting();
                        }}
                        title={
                          activeBlockingAbility
                            ? `Unavailable while ${activeBlockingAbility} is active`
                            : needsLockedBlock
                              ? 'Lock a block in your hand first'
                              : requiresUnpulledBlock
                                ? 'Can only be used before pulling a block'
                                : needsEmptyGap
                                  ? 'Requires at least one empty gap in the tower'
                                  : meta.highRiskWarning || `Use ${meta.name}`
                        }
                        className={`relative rounded-xl px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                          powerUpTargeting || zonePickerOpen || standoffPickerOpen
                            ? 'bg-red-500/80 text-white hover:bg-red-500'
                            : isSuper
                              ? 'bg-gradient-to-r from-purple-500 via-fuchsia-500 to-violet-500 text-white shadow-lg shadow-purple-500/40 hover:brightness-110'
                              : isHighRisk
                                ? 'bg-gradient-to-r from-red-500 to-amber-500 text-stone-950 hover:brightness-110'
                                : 'bg-gradient-to-r from-amber-400 to-orange-400 text-stone-950 hover:brightness-110'
                        }`}
                      >
                        {powerUpTargeting || zonePickerOpen || standoffPickerOpen
                          ? 'Cancel'
                          : isHighRisk
                            ? 'Gamble'
                            : 'Use'}
                      </button>
                    ) : (
                      <span className="rounded-xl bg-stone-800/80 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                        {isOpponentTurnOnly ? 'Opponent Turn' : 'Your Turn Only'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })() : (
              <div className="hidden items-center gap-2 rounded-2xl border border-dashed border-stone-700/80 bg-stone-900/65 px-3.5 py-2 text-xs text-stone-400 backdrop-blur-md md:flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-950/60 font-bold text-amber-300">
                  ?
                </span>
                <span>Pull glowing blocks for Power-Ups</span>
              </div>
            )}
          </div>
        ) : (
          <div />
        )}

        {/* Chat Drawer */}
        <div className="pointer-events-auto flex flex-col items-end justify-self-end">
          {chatOpen ? (
            <div className="w-72 overflow-hidden rounded-2xl border border-stone-700/80 bg-stone-900/85 shadow-xl backdrop-blur-md sm:w-80">
              <div className="flex items-center justify-between border-b border-stone-800 px-3 py-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-300">
                  <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
                  Table Chat
                </div>
                <button
                  onClick={() => setChatOpen(false)}
                  className="rounded px-1.5 py-0.5 text-[11px] text-stone-400 hover:bg-stone-800 hover:text-stone-200"
                >
                  Hide
                </button>
              </div>

              <div
                ref={chatScrollRef}
                className="jenga-scroll max-h-36 space-y-1.5 overflow-y-auto px-3 py-2 text-xs"
              >
                {chatMessages.length === 0 ? (
                  <div className="py-3 text-center text-stone-500">
                    Say hello or send a reaction!
                  </div>
                ) : (
                  chatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={
                        msg.system
                          ? 'rounded-lg bg-amber-950/40 px-2 py-1 text-amber-200/90'
                          : 'text-stone-200'
                      }
                    >
                      {msg.system ? (
                        <span>
                          {msg.emoji ? `${msg.emoji} ` : ''}
                          {msg.message}
                        </span>
                      ) : (
                        <span>
                          <span className="font-semibold text-amber-300">
                            {msg.senderName}:{' '}
                          </span>
                          {msg.emoji && <span className="mr-1">{msg.emoji}</span>}
                          {msg.message}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleSubmitChat}
                className="flex items-center gap-1.5 border-t border-stone-800 p-2"
              >
                <input
                  type="text"
                  maxLength={140}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Message table..."
                  className="flex-1 rounded-lg bg-stone-950/90 px-2.5 py-1.5 text-xs text-stone-100 outline-none ring-1 ring-stone-800 focus:ring-amber-400"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-amber-500 p-1.5 text-stone-950 transition hover:bg-amber-400"
                  title="Send message"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          ) : (
            <button
              onClick={() => setChatOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-stone-700/80 bg-stone-900/85 px-3 py-2 text-xs font-semibold text-stone-200 shadow-lg backdrop-blur-md hover:bg-stone-800"
            >
              <MessageSquare className="h-3.5 w-3.5 text-amber-400" />
              Chat ({chatMessages.length})
            </button>
          )}
        </div>
      </div>

      {/* Group Effort Per-Round Debuff Wheel Modal */}
      {isGroupEffort && groupEffort && roomState.status === 'PLAYING' && (
        <DebuffWheelModal
          groupEffort={groupEffort}
          players={roomState.players}
          myPlayerId={myPlayerId}
          nowMs={nowMs}
        />
      )}

      {/* Game Over / Rematch Modal */}
      {roomState.status === 'GAME_OVER' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/35 bg-stone-900/95 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40">
              <Trophy className="h-7 w-7" />
            </div>

            {isGroupEffort && groupEffort ? (
              <>
                <div className="mb-1 inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-950/70 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-emerald-300">
                  🤝 Group Effort Co-op
                </div>
                <h2 className="text-2xl font-extrabold text-amber-50">
                  {roomState.gameOverReason === 'TIMEOUT' ? "TIME'S UP!" : 'TOWER TOPPLED!'}
                </h2>
                <p className="mt-1 text-sm text-stone-300">
                  {loser
                    ? roomState.gameOverReason === 'TIMEOUT'
                      ? `${loser.name} ran out of time — all players lose!`
                      : `${loser.name} failed to hold the tower — all players lose!`
                    : 'The tower collapsed — all players lose!'}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-950/60 to-stone-950/90 p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300/80">
                      🏗️ Peak Tower Height
                    </div>
                    <div className="mt-1 font-mono text-2xl font-black text-amber-100">
                      {Math.max(groupEffort.peakLayers, highestLayer + 1)}
                      <span className="ml-1 text-xs font-semibold text-amber-300">layers</span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-stone-400">
                      +{Math.max(0, Math.max(groupEffort.peakLayers, highestLayer + 1) - INITIAL_LAYERS)}{' '}
                      layers built
                    </div>
                  </div>
                  <div className="rounded-2xl border border-emerald-400/40 bg-gradient-to-br from-emerald-950/60 to-stone-950/90 p-3.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300/80">
                      🛡️ Rounds Survived
                    </div>
                    <div className="mt-1 font-mono text-2xl font-black text-emerald-100">
                      {groupEffort.roundsSurvived}
                      <span className="ml-1 text-xs font-semibold text-emerald-300">
                        {groupEffort.roundsSurvived === 1 ? 'round' : 'rounds'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-stone-400">
                      {roomState.blocksMovedCount} total blocks stacked
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <h2 className="text-2xl font-extrabold text-amber-50">
                  {roomState.rulesMode === 'ELIMINATION'
                    ? 'LAST BUILDER STANDING!'
                    : roomState.gameOverReason === 'TIMEOUT'
                      ? "TIME'S UP!"
                      : roomState.gameOverReason === 'PLAYER_DISCONNECTED'
                        ? 'MATCH FORFEITED'
                        : 'TIMBER!'}
                </h2>

                <p className="mt-1 text-sm text-stone-300">
                  {winner
                    ? roomState.rulesMode === 'ELIMINATION'
                      ? `${winner.name} survived Elimination Tower!`
                      : `${winner.name} wins the round!`
                    : loser
                      ? `${loser.name} toppled the tower after ${roomState.blocksMovedCount} moves.`
                      : 'The tower collapsed!'}
                </p>
                {winner && loser && (
                  <p className="mt-0.5 text-xs text-stone-400">
                    {loser.name}{' '}
                    {roomState.gameOverReason === 'TIMEOUT'
                      ? 'ran out of time.'
                      : roomState.gameOverReason === 'PLAYER_DISCONNECTED'
                        ? 'disconnected.'
                        : 'knocked over the tower.'}
                  </p>
                )}
              </>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2 text-left">
              {roomState.players.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-xl border px-3 py-2 ${
                    p.id === winner?.id
                      ? 'border-emerald-500/50 bg-emerald-950/40'
                      : 'border-stone-800 bg-stone-950/60'
                  }`}
                >
                  <div className="text-xs font-semibold text-stone-200">{p.name}</div>
                  <div className="mt-0.5 text-[11px] text-amber-300">
                    {p.score} blocks stacked
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={onExitToLobby}
                className="flex-1 rounded-xl border border-stone-700 bg-stone-800 px-4 py-2.5 text-sm font-semibold text-stone-200 transition hover:bg-stone-700"
              >
                Lobby
              </button>
              <button
                onClick={onRematch}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110"
              >
                <RotateCcw className="h-4 w-4" />
                Rematch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
