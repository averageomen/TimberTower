import { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import {
  ALL_POWER_UPS,
  GUN_JENGA_PUNISHMENTS,
  GunJengaPunishment,
  GunJengaRewardState,
  Player,
  POWER_UP_META,
  PowerUpType,
  SUPER_UPGRADE_MAP,
} from '../types';

interface GunJengaPostStandoffModalProps {
  reward: GunJengaRewardState;
  players: Player[];
  myPlayerId: string | null;
  nowMs: number;
  onSelectPowerUp: (powerUp: PowerUpType) => void;
  onSelectRaceoffRows?: (rows: number[]) => void;
}

const PUNISHMENT_WEDGE_STYLES: Record<
  GunJengaPunishment,
  { color: string; shortLabel: string; effectHint: string }
> = {
  BURNING_HAND: {
    color: '#ea580c',
    shortLabel: 'Burn',
    effectHint: 'Your next pulled block ignites — place within 10s!',
  },
  LEAD_BLOCK: {
    color: '#4f46e5',
    shortLabel: 'Lead',
    effectHint: 'Your next pulled block becomes 3× heavy metal!',
  },
  DOUBLE_PULL: {
    color: '#d97706',
    shortLabel: '2× Pull',
    effectHint: 'You must pull & stack 2 blocks in a row on your next turn!',
  },
  SHOT_CLOCK: {
    color: '#dc2626',
    shortLabel: '22.5s',
    effectHint: 'Your next turn timer is cut in half (22.5s)!',
  },
  SMOKE_SCREEN: {
    color: '#475569',
    shortLabel: 'Smoke',
    effectHint: 'Thick fog shrouds the bottom half of the tower on your turn!',
  },
  ZONE_CALL: {
    color: '#0d9488',
    shortLabel: 'Zone',
    effectHint: 'You are locked to pulling from a single random third of the tower!',
  },
  SPEEDRUN_WAGER: {
    color: '#ca8a04',
    shortLabel: '6s Rush',
    effectHint: 'Only 6 seconds on the clock for your next turn!',
  },
  PIGEON_LANDING: {
    color: '#0284c7',
    shortLabel: 'Pigeon',
    effectHint: 'A plump waddling pigeon drops onto the top of the tower!',
  },
  DISCO_FEVER: {
    color: '#9333ea',
    shortLabel: 'Disco',
    effectHint: 'Disco ball drops & bounces the table for 10 seconds!',
  },
  BABY_OIL: {
    color: '#be185d',
    shortLabel: 'Oil',
    effectHint: 'Top layer gets coated in ultra-slippery Baby Oil!',
  },
  ICE_BLOCK: {
    color: '#0891b2',
    shortLabel: 'Ice',
    effectHint: '3 random blocks freeze super slippery on your turn!',
  },
  MIRAGE_BLOCK: {
    color: '#7c3aed',
    shortLabel: 'Mirage',
    effectHint: 'A fake trap Mirage Block spawns inside an empty gap!',
  },
};

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeWedge(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`;
}

export function GunJengaPostStandoffModal({
  reward,
  players,
  myPlayerId,
  nowMs,
  onSelectPowerUp,
  onSelectRaceoffRows,
}: GunJengaPostStandoffModalProps) {
  const isDuelPunishment = reward.mode === 'DUEL_PUNISHMENT';
  const isRaceoffPunishment = reward.mode === 'RACEOFF_PUNISHMENT';
  const winnerObj = players.find((p) => p.id === reward.winnerId) ?? null;
  const isRaceoffWinnerHuman =
    isRaceoffPunishment &&
    !winnerObj?.isBot &&
    Boolean((myPlayerId && myPlayerId === reward.winnerId) || !myPlayerId);
  const isWinner = !isDuelPunishment && !isRaceoffPunishment && Boolean(myPlayerId && myPlayerId === reward.winnerId);
  const [searchQuery, setSearchQuery] = useState('');
  const [pickedRows, setPickedRows] = useState<number[]>([]);

  // Winner's optional Super Upgrade if they currently hold a Super-capable base power-up
  const currentBasePowerUp = reward.winnerCurrentPowerUp;
  const availableSuperUpgrade: PowerUpType | null =
    currentBasePowerUp && SUPER_UPGRADE_MAP[currentBasePowerUp]
      ? SUPER_UPGRADE_MAP[currentBasePowerUp]!
      : null;

  const filteredPowerUps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ALL_POWER_UPS;
    return ALL_POWER_UPS.filter((p) => {
      const m = POWER_UP_META[p];
      return m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q);
    });
  }, [searchQuery]);

  // Loser wheel state
  const focusLoserId = useMemo(() => {
    if (myPlayerId && reward.loserPunishments[myPlayerId]) return myPlayerId;
    const keys = Object.keys(reward.loserPunishments);
    return keys[0] ?? null;
  }, [myPlayerId, reward.loserPunishments]);

  const focusLoserPlayer = useMemo(
    () => players.find((p) => p.id === focusLoserId) ?? null,
    [players, focusLoserId]
  );

  const myPunishment: GunJengaPunishment =
    (focusLoserId ? reward.loserPunishments[focusLoserId] : null) ?? 'BURNING_HAND';

  const wedgeAngle = 360 / GUN_JENGA_PUNISHMENTS.length;
  const targetIdx = Math.max(0, GUN_JENGA_PUNISHMENTS.indexOf(myPunishment));
  const targetCenterDeg = targetIdx * wedgeAngle + wedgeAngle / 2;
  const totalRotationDeg = 360 * 5 + (360 - targetCenterDeg);

  const [angleDeg, setAngleDeg] = useState(0);
  const [landed, setLanded] = useState(false);
  const playedNonceRef = useRef<number>(-1);
  const lastWedgeTickRef = useRef<number>(-1);

  const elapsedMs = Math.max(0, nowMs - reward.startedAt);
  const durationMs = reward.wheelDurationMs || 3800;

  useEffect(() => {
    if (isWinner) return;
    setLanded(false);
    lastWedgeTickRef.current = -1;

    const spinMs = Math.min(2650, Math.max(1900, durationMs - 1050));
    const animStartPerf = performance.now() - Math.min(elapsedMs, spinMs);
    let rafId = 0;

    const tick = () => {
      const t = Math.min(1, Math.max(0, (performance.now() - animStartPerf) / spinMs));
      const eased = 1 - Math.pow(1 - t, 3.6);
      const curAngle = totalRotationDeg * eased;
      setAngleDeg(curAngle);

      const wedgeTick = Math.floor(curAngle / wedgeAngle);
      if (wedgeTick !== lastWedgeTickRef.current && t < 0.995) {
        lastWedgeTickRef.current = wedgeTick;
        soundEngine.playCountdownTick();
      }

      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setLanded(true);
        if (playedNonceRef.current !== reward.wheelSpinNonce) {
          playedNonceRef.current = reward.wheelSpinNonce;
          soundEngine.playAbility(myPunishment, false);
        }
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isWinner, reward.wheelSpinNonce, totalRotationDeg, wedgeAngle, durationMs, myPunishment]);

  const loserEntries = useMemo(() => {
    return Object.entries(reward.loserPunishments).map(([pid, punishment]) => {
      const p = players.find((pl) => pl.id === pid);
      return {
        playerId: pid,
        name: p?.name ?? 'Player',
        punishment,
        meta: POWER_UP_META[punishment],
      };
    });
  }, [reward.loserPunishments, players]);

  // 0. RACEOFF WINNER 2-ROW PUNISHMENT PICKER
  if (isRaceoffWinnerHuman) {
    const selectable = reward.selectableRows ?? [];
    const maxPick = Math.min(2, selectable.length);
    const chosen = reward.winnerChosenRows ?? null;
    const toggleRow = (row: number) => {
      setPickedRows((prev) => {
        if (prev.includes(row)) return prev.filter((r) => r !== row);
        if (prev.length >= maxPick) return [...prev.slice(1), row];
        return [...prev, row].sort((a, b) => a - b);
      });
    };

    return (
      <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#0d0907]/84 p-4 backdrop-blur-md">
        <div className="neu-surface flex max-h-[90vh] w-full max-w-xl flex-col rounded-[28px] p-6 text-center">
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/55 bg-fuchsia-500/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-fuchsia-200">
            🏁 Raceoff Champion • {reward.winnerName}
          </div>
          <h2 className="mt-2 text-2xl font-black tracking-tight text-white">
            Choose {maxPick} Row{maxPick === 1 ? '' : 's'} for {reward.loserName ?? 'the Loser'}!
          </h2>
          <p className="mt-1 text-xs text-stone-300">
            {reward.loserName ?? 'The loser'} loses their held ability, gets a spun bad ability, and can{' '}
            <strong className="text-fuchsia-200">ONLY pull from the {maxPick} rows you pick</strong>!
          </p>

          {chosen && chosen.length > 0 ? (
            <div className="neu-inset my-6 rounded-2xl border border-emerald-400/40 px-5 py-5">
              <div className="text-lg font-black text-emerald-300">
                ✅ Locked Rows {chosen.map((r) => `#${r + 1}`).join(' & ')}!
              </div>
              <div className="mt-1 text-xs text-stone-300">
                Waiting for {reward.loserName ?? 'the loser'}&apos;s Punishment Wheel to finish spinning...
              </div>
            </div>
          ) : (
            <>
              <div className="mt-4 grid max-h-64 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                {[...selectable].reverse().map((row) => {
                  const selected = pickedRows.includes(row);
                  return (
                    <button
                      key={row}
                      type="button"
                      onClick={() => toggleRow(row)}
                      className={`rounded-2xl border px-3 py-2.5 text-center transition cursor-pointer ${
                        selected
                          ? 'border-fuchsia-400 bg-fuchsia-500/25 text-fuchsia-100 shadow-[0_0_18px_rgba(217,70,239,0.45)]'
                          : 'neu-btn border-stone-700/70 text-stone-200 hover:border-fuchsia-400/50'
                      }`}
                    >
                      <div className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
                        Row
                      </div>
                      <div className="font-mono text-lg font-black">#{row + 1}</div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={pickedRows.length < maxPick}
                onClick={() => onSelectRaceoffRows?.(pickedRows)}
                className="mt-5 w-full rounded-2xl bg-gradient-to-r from-fuchsia-500 via-purple-500 to-amber-500 px-5 py-3 text-sm font-black text-white shadow-lg shadow-fuchsia-500/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                {pickedRows.length < maxPick
                  ? `Select ${maxPick - pickedRows.length} More Row${maxPick - pickedRows.length === 1 ? '' : 's'}`
                  : `🔒 Lock Rows ${pickedRows.map((r) => `#${r + 1}`).join(' & ')}`}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // 1. WINNER POWER-UP PICKER MENU
  if (isWinner) {
    const chosenMeta = reward.winnerChosenPowerUp
      ? POWER_UP_META[reward.winnerChosenPowerUp]
      : null;
    const superMeta = availableSuperUpgrade ? POWER_UP_META[availableSuperUpgrade] : null;
    const baseMeta = currentBasePowerUp ? POWER_UP_META[currentBasePowerUp] : null;

    return (
      <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#0d0907]/82 p-4 backdrop-blur-md">
        <div className="neu-surface flex max-h-[90vh] w-full max-w-3xl flex-col rounded-[28px] p-5">
          {/* Header */}
          <div className="text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-500/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-amber-300">
              👑 GunJenga Standoff Winner
            </div>
            <h2 className="mt-1.5 text-2xl font-black tracking-tight text-white">
              Choose Your Power-Up Reward!
            </h2>
            <p className="mt-0.5 text-xs text-stone-400">
              Pick any power-up to equip in your inventory
              {superMeta ? ' — or upgrade your current power-up straight to SUPER!' : '.'}
            </p>
          </div>

          {chosenMeta ? (
            <div className="my-8 flex flex-col items-center justify-center gap-3 rounded-2xl border border-emerald-400/55 bg-emerald-950/35 px-6 py-6 text-center">
              <img
                src={chosenMeta.iconPath}
                alt={chosenMeta.name}
                className="h-16 w-16 rounded-2xl border border-emerald-300/60 object-cover shadow-lg"
              />
              <div className="text-lg font-black text-emerald-200">
                ✅ Equipped {chosenMeta.emoji} {chosenMeta.name}!
              </div>
              <div className="text-xs text-stone-300">
                Waiting for the losers&apos; Punishment Wheels to finish spinning...
              </div>
            </div>
          ) : (
            <>
              {/* Optional Super Upgrade Banner if winner already holds a Super-capable base power-up */}
              {availableSuperUpgrade && superMeta && baseMeta && (
                <button
                  type="button"
                  onClick={() => onSelectPowerUp(availableSuperUpgrade)}
                  className="group mt-3.5 flex items-center justify-between gap-4 rounded-2xl border-2 border-purple-400/85 bg-gradient-to-r from-purple-950/90 via-fuchsia-950/75 to-purple-950/90 px-4 py-3 text-left shadow-[0_0_28px_rgba(168,85,247,0.35)] transition hover:scale-[1.01] hover:border-purple-300"
                >
                  <div className="flex items-center gap-3">
                    <div className="relative flex items-center gap-1.5">
                      <img
                        src={baseMeta.iconPath}
                        alt={baseMeta.name}
                        className="h-10 w-10 rounded-xl border border-stone-600 object-cover opacity-80"
                      />
                      <span className="text-sm font-black text-purple-300">→</span>
                      <img
                        src={superMeta.iconPath}
                        alt={superMeta.name}
                        className="h-12 w-12 rounded-xl border-2 border-purple-300 object-cover shadow-[0_0_16px_rgba(192,132,252,0.75)]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-purple-500/35 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-widest text-purple-200">
                          ⚡ SUPER UPGRADE
                        </span>
                        <span className="text-sm font-black text-white">
                          Upgrade {baseMeta.name} → {superMeta.name}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-purple-200/90">
                        {superMeta.description}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-xl bg-purple-500 px-3 py-1.5 text-xs font-black text-white shadow group-hover:bg-purple-400">
                    Upgrade
                  </span>
                </button>
              )}

              {/* Search Filter */}
              <div className="mt-3 flex items-center justify-between gap-3">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search all power-ups..."
                  className="w-full rounded-xl border border-stone-700/80 bg-stone-900/90 px-3 py-1.5 text-xs text-amber-50 placeholder-stone-500 outline-none focus:border-amber-400/70"
                />
                {currentBasePowerUp && baseMeta && (
                  <div className="shrink-0 rounded-xl border border-stone-700/80 bg-stone-900/85 px-2.5 py-1.5 text-[11px] text-stone-300">
                    Held: <span className="font-bold text-amber-200">{baseMeta.emoji} {baseMeta.name}</span>
                  </div>
                )}
              </div>

              {/* Scrollable Grid of All Power-Ups */}
              <div className="mt-3 grid flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                {filteredPowerUps.map((p) => {
                  const meta = POWER_UP_META[p];
                  const hasSuper = Boolean(SUPER_UPGRADE_MAP[p]);
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onSelectPowerUp(p)}
                      className="group flex items-start gap-2.5 rounded-xl border border-stone-800 bg-stone-900/80 p-2.5 text-left transition hover:border-amber-400/75 hover:bg-amber-950/35"
                    >
                      <img
                        src={meta.iconPath}
                        alt={meta.name}
                        className="h-10 w-10 shrink-0 rounded-lg border border-stone-700/80 object-cover transition group-hover:scale-105 group-hover:border-amber-400/70"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-extrabold text-amber-50 group-hover:text-amber-200">
                            {meta.name}
                          </span>
                          {hasSuper && (
                            <span
                              title="Can be upgraded to Super on a future win!"
                              className="shrink-0 text-[9px] font-black text-purple-300"
                            >
                              ⚡
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-stone-400">
                          {meta.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Losers' Spun Punishments Strip */}
          {loserEntries.length > 0 && (
            <div className="mt-3 border-t border-stone-800/90 pt-2.5">
              <div className="mb-1.5 text-center text-[10px] font-bold uppercase tracking-widest text-rose-300/85">
                🎡 Losers&apos; Punishment Wheel Rolls
              </div>
              <div className="flex flex-wrap justify-center gap-1.5">
                {loserEntries.map((entry) => (
                  <div
                    key={entry.playerId}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-950/35 px-2.5 py-0.5 text-[11px] font-semibold text-rose-100"
                  >
                    <span className="max-w-[90px] truncate text-stone-200">{entry.name}:</span>
                    <span>
                      {entry.meta.emoji} {entry.meta.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. LOSER / SPECTATOR / 1v1 DUEL SPINNING PUNISHMENT WHEEL VIEW
  const landedMeta = POWER_UP_META[myPunishment];
  const landedStyle = PUNISHMENT_WEDGE_STYLES[myPunishment];
  const isLoserSelf = Boolean(myPlayerId && reward.loserPunishments[myPlayerId]);
  const lostPowerUpMeta = reward.lostPowerUp ? POWER_UP_META[reward.lostPowerUp] : null;
  const duelLoserDisplayName =
    reward.loserName ?? focusLoserPlayer?.name ?? 'The Loser';

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#0d0907]/80 p-4 backdrop-blur-md">
      <div className="neu-surface w-full max-w-md rounded-[28px] p-5 text-center">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/45 bg-rose-950/60 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-300">
          {isDuelPunishment
            ? '🔫 Standoff Duel • Punishment Wheel'
            : '🔫 GunJenga • Punishment Wheel'}
        </div>
        <h2 className="mt-2 text-lg font-black tracking-tight text-white">
          {isDuelPunishment
            ? isLoserSelf
              ? 'You Lost the Duel!'
              : `${duelLoserDisplayName} Lost the Duel!`
            : isLoserSelf
              ? 'You Lost the Standoff!'
              : focusLoserPlayer
                ? `${focusLoserPlayer.name}'s Punishment Wheel`
                : 'Punishment Wheel Spin'}
        </h2>
        <p className="text-[11px] text-stone-400">
          {isDuelPunishment ? (
            <>
              <span className="font-bold text-amber-200">{reward.winnerName}</span> won the 1v1
              Standoff! Turn skips to{' '}
              <span className="font-bold text-rose-200">{duelLoserDisplayName}</span>.
            </>
          ) : (
            <>
              <span className="font-bold text-amber-200">{reward.winnerName}</span> won the
              Standoff &amp; is picking a Power-Up!
            </>
          )}
        </p>
        {isDuelPunishment && lostPowerUpMeta && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-red-400/50 bg-red-950/60 px-3 py-1 text-[11px] font-bold text-red-200">
            <span>❌ Lost Held Ability:</span>
            <span>
              {lostPowerUpMeta.emoji} {lostPowerUpMeta.name}
            </span>
          </div>
        )}

        {/* Spinning SVG Punishment Wheel (All 12 Punishing Power-Ups) */}
        <div className="relative mx-auto mt-4 flex h-60 w-60 items-center justify-center">
          {/* Top Pointer */}
          <div className="absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 drop-shadow-[0_3px_6px_rgba(0,0,0,0.9)]">
            <div className="h-0 w-0 border-x-[11px] border-t-[18px] border-x-transparent border-t-amber-300" />
          </div>

          {/* Outer Glow Ring */}
          <div
            className={`absolute inset-0 rounded-full transition duration-300 ${
              landed
                ? 'ring-4 ring-rose-400/85 shadow-[0_0_32px_rgba(244,63,94,0.5)]'
                : 'ring-2 ring-rose-500/35'
            }`}
          />

          <svg
            viewBox="0 0 220 220"
            className="h-full w-full drop-shadow-xl"
            style={{ transform: `rotate(${angleDeg}deg)` }}
          >
            {GUN_JENGA_PUNISHMENTS.map((punishment, idx) => {
              const startAngle = idx * wedgeAngle;
              const endAngle = startAngle + wedgeAngle;
              const midAngle = startAngle + wedgeAngle / 2;
              const style = PUNISHMENT_WEDGE_STYLES[punishment];
              const meta = POWER_UP_META[punishment];
              const emojiPos = polarToCartesian(110, 110, 76, midAngle);
              const labelPos = polarToCartesian(110, 110, 50, midAngle);

              return (
                <g key={punishment}>
                  <path
                    d={describeWedge(110, 110, 104, startAngle, endAngle)}
                    fill={style.color}
                    stroke="#1c1917"
                    strokeWidth="2"
                  />
                  <text
                    x={emojiPos.x}
                    y={emojiPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="14"
                    transform={`rotate(${midAngle}, ${emojiPos.x}, ${emojiPos.y})`}
                  >
                    {meta.emoji}
                  </text>
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#fffbeb"
                    fontSize="6.4"
                    fontWeight="800"
                    transform={`rotate(${midAngle}, ${labelPos.x}, ${labelPos.y})`}
                  >
                    {style.shortLabel}
                  </text>
                </g>
              );
            })}
            <circle cx="110" cy="110" r="104" fill="none" stroke="#fb7185" strokeWidth="4" />
            <circle cx="110" cy="110" r="18" fill="#1c1917" stroke="#fb7185" strokeWidth="3" />
            <text
              x="110"
              y="111"
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="12"
            >
              💀
            </text>
          </svg>
        </div>

        {/* Landed Reveal Banner */}
        <div
          className={`mt-4 min-h-[62px] rounded-2xl border px-3.5 py-2.5 transition-all ${
            landed
              ? 'border-rose-400/65 bg-rose-950/55 opacity-100'
              : 'border-stone-800 bg-stone-900/60 opacity-75'
          }`}
        >
          {landed ? (
            <>
              <div className="flex items-center justify-center gap-2 text-sm font-black text-rose-100">
                <span className="text-lg">{landedMeta.emoji}</span>
                <span>{landedMeta.name}!</span>
              </div>
              <div className="mt-0.5 text-[11px] text-rose-200/85">
                {landedStyle.effectHint}
              </div>
            </>
          ) : (
            <div className="flex h-full items-center justify-center text-xs font-semibold text-stone-400">
              {isDuelPunishment
                ? isLoserSelf
                  ? 'Spinning a bad ability against you for this turn...'
                  : `Spinning a bad ability against ${duelLoserDisplayName}...`
                : 'Spinning your Punishment for your next turn...'}
            </div>
          )}
        </div>

        {/* All Losers' Punishments Strip (GunJenga FFA multi-loser view) */}
        {!isDuelPunishment && (
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {loserEntries.map((entry) => {
              const isMe = entry.playerId === focusLoserId;
              return (
                <div
                  key={entry.playerId}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    isMe
                      ? 'border-rose-400/65 bg-rose-500/20 text-rose-100'
                      : 'border-stone-700/80 bg-stone-900/85 text-stone-300'
                  }`}
                >
                  <span className="max-w-[78px] truncate">{entry.name}:</span>
                  <span>
                    {landed || !isMe ? `${entry.meta.emoji} ${entry.meta.name}` : 'Spinning...'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer Status */}
        <div className="mt-3 text-[11px] font-semibold text-amber-300/90">
          {isDuelPunishment
            ? landed
              ? `⚡ Applying ${landedMeta.emoji} ${landedMeta.name} to ${isLoserSelf ? 'your' : `${duelLoserDisplayName}'s`} turn...`
              : '🎡 Spinning the Wheel of Bad Abilities...'
            : reward.winnerChosenPowerUp
              ? `✅ ${reward.winnerName} locked in their Power-Up! Returning to the tower...`
              : `⏳ Waiting for ${reward.winnerName} to choose their Power-Up...`}
        </div>
      </div>
    </div>
  );
}
