import { useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import {
  GROUP_EFFORT_DEBUFFS,
  GroupEffortDebuff,
  GroupEffortState,
  Player,
  POWER_UP_META,
} from '../types';

interface DebuffWheelModalProps {
  groupEffort: GroupEffortState;
  players: Player[];
  myPlayerId: string | null;
  nowMs: number;
}

const WEDGE_STYLES: Record<
  GroupEffortDebuff,
  { color: string; stroke: string; shortLabel: string; effectHint: string }
> = {
  ICE_BLOCK: {
    color: '#0891b2',
    stroke: '#67e8f9',
    shortLabel: 'Ice Block',
    effectHint: 'A top-layer block just froze slippery!',
  },
  BURNING_HAND: {
    color: '#ea580c',
    stroke: '#fdba74',
    shortLabel: 'Burning Hand',
    effectHint: 'Your pulled block ignites — stack within 10s!',
  },
  LEAD_BLOCK: {
    color: '#4f46e5',
    stroke: '#a5b4fc',
    shortLabel: 'Lead Block',
    effectHint: 'Your pulled block becomes 3× heavy metal!',
  },
  SUPERGLUE: {
    color: '#65a30d',
    stroke: '#bef264',
    shortLabel: 'Superglue',
    effectHint: 'Your placed block glues rigidly onto the tower!',
  },
  MIRAGE_BLOCK: {
    color: '#9333ea',
    stroke: '#e9d5ff',
    shortLabel: 'Mirage Block',
    effectHint: 'A fake trap Mirage Block hid inside an empty gap!',
  },
  BOUNCY_CASTLE: {
    color: '#db2777',
    stroke: '#f9a8d4',
    shortLabel: 'Bouncy Castle',
    effectHint: 'Your placed block turns into a bouncy mini trampoline!',
  },
  PIGEON_LANDING: {
    color: '#0284c7',
    stroke: '#7dd3fc',
    shortLabel: 'Pigeon Landing',
    effectHint: 'A plump waddling pigeon swooped onto the top layer!',
  },
  BABY_OIL: {
    color: '#be185d',
    stroke: '#fbcfe8',
    shortLabel: 'Baby Oil',
    effectHint: 'Coats the top layer of blocks in slippery Baby Oil for 2 rounds — new top blocks inherit it!',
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

export function DebuffWheelModal({
  groupEffort,
  players,
  myPlayerId,
  nowMs,
}: DebuffWheelModalProps) {
  const startedAt = groupEffort.wheelSpinStartedAt;
  const durationMs = groupEffort.wheelSpinDurationMs || 3800;
  const elapsedMs = startedAt !== null ? Math.max(0, nowMs - startedAt) : durationMs + 1;
  const isVisible = startedAt !== null && elapsedMs < durationMs;

  const focusPlayer = useMemo(() => {
    if (myPlayerId) {
      const found = players.find((p) => p.id === myPlayerId);
      if (found && groupEffort.playerStates[found.id]) return found;
    }
    return players.find((p) => groupEffort.playerStates[p.id]) ?? players[0] ?? null;
  }, [myPlayerId, players, groupEffort.playerStates]);

  const myDebuff: GroupEffortDebuff =
    (focusPlayer ? groupEffort.playerStates[focusPlayer.id]?.debuff : null) ?? 'BURNING_HAND';

  const wedgeAngle = 360 / GROUP_EFFORT_DEBUFFS.length;
  const targetIdx = Math.max(0, GROUP_EFFORT_DEBUFFS.indexOf(myDebuff));
  // Center angle of target wedge in SVG coords (0° is top, clockwise)
  const targetCenterDeg = targetIdx * wedgeAngle + wedgeAngle / 2;
  // Rotate clockwise 5 full turns + offset so targetCenterDeg lands under top pointer (0° / 360°)
  const totalRotationDeg = 360 * 5 + (360 - targetCenterDeg);

  const [angleDeg, setAngleDeg] = useState(0);
  const [landed, setLanded] = useState(false);
  const playedNonceRef = useRef<number>(-1);
  const lastWedgeTickRef = useRef<number>(-1);

  useEffect(() => {
    if (!isVisible || startedAt === null) return;
    setLanded(false);
    lastWedgeTickRef.current = -1;

    const spinMs = Math.min(2550, Math.max(1800, durationMs - 1150));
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
        if (playedNonceRef.current !== groupEffort.wheelSpinNonce) {
          playedNonceRef.current = groupEffort.wheelSpinNonce;
          soundEngine.playAbility(myDebuff, false);
        }
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    isVisible,
    groupEffort.wheelSpinNonce,
    totalRotationDeg,
    wedgeAngle,
    durationMs,
    myDebuff,
    startedAt,
  ]);

  if (!isVisible) return null;

  const landedMeta = POWER_UP_META[myDebuff];
  const landedStyle = WEDGE_STYLES[myDebuff];

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-stone-950/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-amber-400/45 bg-gradient-to-b from-stone-900/95 via-stone-950/95 to-stone-950 p-5 text-center shadow-2xl shadow-black/80">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-950/60 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-widest text-emerald-300">
          🤝 Group Effort • Round {groupEffort.roundNumber}
        </div>
        <h2 className="mt-2 text-lg font-extrabold tracking-tight text-amber-50">
          {focusPlayer ? `${focusPlayer.name}'s Debuff Wheel` : 'Debuff Wheel Spin'}
        </h2>
        <p className="text-[11px] text-stone-400">
          Every teammate spins their own random debuff for this round!
        </p>

        {/* Wheel Container */}
        <div className="relative mx-auto mt-4 flex h-56 w-56 items-center justify-center">
          {/* Top Pointer */}
          <div className="absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 drop-shadow-[0_3px_6px_rgba(0,0,0,0.9)]">
            <div className="h-0 w-0 border-x-[11px] border-t-[18px] border-x-transparent border-t-amber-300" />
          </div>

          {/* Outer Glow Ring */}
          <div
            className={`absolute inset-0 rounded-full transition duration-300 ${
              landed ? 'ring-4 ring-amber-400/80 shadow-[0_0_32px_rgba(251,191,36,0.45)]' : 'ring-2 ring-amber-500/35'
            }`}
          />

          {/* Spinning SVG Wheel */}
          <svg
            viewBox="0 0 220 220"
            className="h-full w-full drop-shadow-xl"
            style={{ transform: `rotate(${angleDeg}deg)` }}
          >
            {GROUP_EFFORT_DEBUFFS.map((debuff, idx) => {
              const startAngle = idx * wedgeAngle;
              const endAngle = startAngle + wedgeAngle;
              const midAngle = startAngle + wedgeAngle / 2;
              const style = WEDGE_STYLES[debuff];
              const meta = POWER_UP_META[debuff];
              const emojiPos = polarToCartesian(110, 110, 68, midAngle);
              const labelPos = polarToCartesian(110, 110, 44, midAngle);

              return (
                <g key={debuff}>
                  <path
                    d={describeWedge(110, 110, 104, startAngle, endAngle)}
                    fill={style.color}
                    stroke="#1c1917"
                    strokeWidth="2.5"
                  />
                  <text
                    x={emojiPos.x}
                    y={emojiPos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="18"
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
                    fontSize="7.2"
                    fontWeight="800"
                    transform={`rotate(${midAngle}, ${labelPos.x}, ${labelPos.y})`}
                  >
                    {style.shortLabel.split(' ')[0]}
                  </text>
                </g>
              );
            })}
            <circle cx="110" cy="110" r="104" fill="none" stroke="#fbbf24" strokeWidth="4" />
            <circle cx="110" cy="110" r="18" fill="#1c1917" stroke="#fbbf24" strokeWidth="3" />
            <text
              x="110"
              y="111"
              textAnchor="middle"
              dominantBaseline="central"
              fontSize="12"
            >
              🎯
            </text>
          </svg>
        </div>

        {/* Landed Reveal Banner */}
        <div
          className={`mt-4 min-h-[60px] rounded-2xl border px-3.5 py-2.5 transition-all ${
            landed
              ? 'border-amber-400/60 bg-amber-950/55 opacity-100'
              : 'border-stone-800 bg-stone-900/60 opacity-75'
          }`}
        >
          {landed ? (
            <>
              <div className="flex items-center justify-center gap-2 text-sm font-extrabold text-amber-100">
                <span className="text-lg">{landedMeta.emoji}</span>
                <span>{landedMeta.name}!</span>
              </div>
              <div className="mt-0.5 text-[11px] text-amber-200/85">
                {landedStyle.effectHint}
              </div>
            </>
          ) : (
            <div className="flex h-full items-center justify-center text-xs font-semibold text-stone-400">
              Spinning fate for Round {groupEffort.roundNumber}...
            </div>
          )}
        </div>

        {/* All Players' Spins Strip */}
        <div className="mt-3 flex flex-wrap justify-center gap-1.5">
          {players.map((p) => {
            const ps = groupEffort.playerStates[p.id];
            if (!ps?.debuff) return null;
            const meta = POWER_UP_META[ps.debuff];
            const isMe = p.id === focusPlayer?.id;
            return (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  isMe
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                    : 'border-stone-700/80 bg-stone-900/85 text-stone-300'
                }`}
              >
                <span className="max-w-[78px] truncate">{p.name}:</span>
                <span>{landed ? `${meta.emoji} ${meta.name}` : '🎲 ...'}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
