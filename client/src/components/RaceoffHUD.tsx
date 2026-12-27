import { Check, Eye, Flag, Gauge, Loader2, Trophy } from 'lucide-react';
import type { RaceoffHudSnapshot } from '../types';

interface RaceoffHUDProps {
  snapshot: RaceoffHudSnapshot;
  onChangeSpectatorView: (mode: 'BIRDS_EYE' | 'FOLLOW', targetId: string | null) => void;
}

function formatRaceClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function formatOrdinal(rank: number): string {
  if (rank === 1) return '1ST';
  if (rank === 2) return '2ND';
  if (rank === 3) return '3RD';
  return `${rank}TH`;
}

export function RaceoffHUD({ snapshot, onChangeSpectatorView }: RaceoffHUDProps) {
  const showDrivingHud = snapshot.phase === 'COUNTDOWN' || snapshot.phase === 'RACING';
  const showSpectatorControls =
    showDrivingHud && !snapshot.isParticipant && snapshot.racers.length > 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 select-none">
      {/* Cosmic Purple Galaxy Rift Warp Flash */}
      {snapshot.riftFlashOpacity > 0.01 && (
        <div
          className="fixed inset-0"
          style={{
            opacity: snapshot.riftFlashOpacity,
            background:
              'radial-gradient(circle at 50% 50%, #ffffff 0%, #f0abfc 34%, #7e22ce 68%, #1e1038 100%)',
          }}
        />
      )}

      {/* SYNCHRONIZED RIFT TELEPORT LOADING SCREEN (waits until every connected player loads!) */}
      {snapshot.phase === 'LOADING' && (
        <div className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-[#0d0716]/78 p-4 backdrop-blur-md">
          <div className="neu-surface w-full max-w-md rounded-[28px] p-6 text-center">
            <div className="neu-inset mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl text-purple-300">
              <Loader2 className="h-7 w-7 animate-spin" />
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/50 bg-fuchsia-950/60 px-3 py-0.5 text-[10px] font-black uppercase tracking-[0.22em] text-fuchsia-200">
              ★ SUPER ABILITY • RACEOFF
            </div>
            <h2 className="mt-2 text-2xl font-black tracking-tight text-amber-50">
              Ripping Into Grand Prix...
            </h2>
            <p className="mt-1 text-xs text-stone-300">
              Saving tower state &amp; synchronizing random biome circuit for every player so nobody gets a head start!
            </p>

            <div className="mt-4 space-y-1.5 text-left">
              {snapshot.racers.map((r) => {
                const ready = r.isBot || snapshot.readyPlayerIds.includes(r.playerId);
                return (
                  <div
                    key={r.playerId}
                    className="neu-inset flex items-center justify-between rounded-2xl px-3.5 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: r.color }}
                      />
                      <span className="font-semibold text-stone-100">
                        {r.isBot ? '🤖 ' : ''}
                        {r.name}
                      </span>
                    </div>
                    {ready ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        <Check className="h-3 w-3" />
                        Loaded
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Loading...
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* CINEMATIC INTRO BANNER (World Materializing -> Camera Rifting to Car) */}
      {snapshot.phase === 'INTRO' && (
        <div className="fixed inset-x-0 bottom-8 flex flex-col items-center">
          <div className="neu-pill rounded-full border border-fuchsia-400/45 px-6 py-2 text-center shadow-2xl">
            <span className="text-[11px] font-black uppercase tracking-[0.26em] text-fuchsia-200">
              ★ RACEOFF • ENTERING GRAND PRIX RIFT
            </span>
          </div>
        </div>
      )}

      {/* MARIO KART COUNTDOWN LIGHTS (3... 2... 1... GO!) */}
      {snapshot.phase === 'COUNTDOWN' && (
        <div className="fixed inset-x-0 top-1/4 flex flex-col items-center">
          <div className="neu-surface rounded-[26px] px-8 py-4 text-center">
            <div className="text-[10px] font-black uppercase tracking-[0.28em] text-fuchsia-300">
              🏎️ RACEOFF GRAND PRIX • 3 LAPS
            </div>
            <div className="mt-1 font-mono text-6xl font-black text-amber-300 drop-shadow-[0_0_24px_rgba(251,191,36,0.6)]">
              {snapshot.countdownSec > 0 ? snapshot.countdownSec : 'GO!'}
            </div>
            <div className="mt-1 text-[11px] font-semibold text-stone-300">
              WASD / Arrows: Drive • Space: Drift Boost • R: Reset to Road
            </div>
          </div>
        </div>
      )}

      {/* LIVE RACING HUD */}
      {showDrivingHud && (
        <>
          {/* Top-Left: Position, Lap & Leaderboard */}
          <div className="fixed left-4 top-4 flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="neu-pill rounded-2xl px-4 py-2 text-center">
                <div className="text-[9px] font-bold uppercase tracking-widest text-amber-300/80">
                  POS
                </div>
                <div className="font-mono text-2xl font-black text-amber-100">
                  {formatOrdinal(snapshot.myRank)}
                  <span className="text-xs font-semibold text-stone-400">
                    /{snapshot.racers.length}
                  </span>
                </div>
              </div>
              <div className="neu-pill rounded-2xl px-4 py-2 text-center">
                <div className="flex items-center justify-center gap-1 text-[9px] font-bold uppercase tracking-widest text-fuchsia-300">
                  <Flag className="h-3 w-3" />
                  LAP
                </div>
                <div className="font-mono text-2xl font-black text-white">
                  {snapshot.myLap}
                  <span className="text-xs font-semibold text-stone-400">
                    /{snapshot.totalLaps}
                  </span>
                </div>
              </div>
              <div className="neu-pill rounded-2xl px-4 py-2 text-center">
                <div className="text-[9px] font-bold uppercase tracking-widest text-stone-400">
                  TIME LEFT
                </div>
                <div
                  className={`font-mono text-xl font-black ${
                    snapshot.raceRemainingSec <= 30 ? 'animate-pulse text-rose-400' : 'text-emerald-300'
                  }`}
                >
                  {formatRaceClock(snapshot.raceRemainingSec)}
                </div>
              </div>
            </div>

            {/* Live Standings List */}
            <div className="neu-surface w-56 space-y-1 rounded-2xl p-2.5">
              {snapshot.racers.map((r) => (
                <div
                  key={r.playerId}
                  className={`flex items-center justify-between rounded-xl px-2.5 py-1 text-[11px] ${
                    r.playerId === snapshot.myPlayerId
                      ? 'neu-btn-active font-bold text-amber-100'
                      : 'text-stone-300'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <span className="w-4 font-mono text-[10px] font-black text-amber-300">
                      #{r.positionRank}
                    </span>
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    <span className="truncate">
                      {r.isBot ? '🤖 ' : ''}
                      {r.name}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-stone-400">
                    {r.finished ? '🏁 FIN' : `L${r.lap}`}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Wrong-Way Warning */}
          {snapshot.wrongWay && snapshot.isParticipant && (
            <div className="fixed inset-x-0 top-24 flex justify-center">
              <div className="animate-bounce rounded-2xl border-2 border-rose-400 bg-rose-950/90 px-5 py-2 text-sm font-black uppercase tracking-widest text-rose-100 shadow-2xl">
                ⚠️ WRONG WAY — TURN AROUND!
              </div>
            </div>
          )}

          {/* Top-Right: Live Circuit Mini-Map */}
          {snapshot.trackPreviewPts.length > 2 && (
            <div className="neu-surface fixed right-4 top-4 h-40 w-40 rounded-2xl p-2.5">
              <svg viewBox="-0.1 -0.1 1.2 1.2" className="h-full w-full overflow-visible">
                <polygon
                  points={snapshot.trackPreviewPts.map(([x, z]) => `${x},${z}`).join(' ')}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="0.065"
                  strokeLinejoin="round"
                  opacity="0.35"
                />
                <polygon
                  points={snapshot.trackPreviewPts.map(([x, z]) => `${x},${z}`).join(' ')}
                  fill="none"
                  stroke="#e7e5e4"
                  strokeWidth="0.032"
                  strokeLinejoin="round"
                />
                {/* Start Line Marker */}
                <circle
                  cx={snapshot.trackPreviewPts[0][0]}
                  cy={snapshot.trackPreviewPts[0][1]}
                  r="0.045"
                  fill="#ffffff"
                  stroke="#111827"
                  strokeWidth="0.015"
                />
                {/* Moving Racer Dots */}
                {snapshot.racers.map((r) => (
                  <circle
                    key={r.playerId}
                    cx={r.mapX}
                    cy={r.mapZ}
                    r={r.playerId === snapshot.myPlayerId ? '0.062' : '0.045'}
                    fill={r.color}
                    stroke="#ffffff"
                    strokeWidth="0.018"
                  />
                ))}
              </svg>
            </div>
          )}

          {/* Bottom-Right: Neumorphic Speedometer, Gear, RPM & Drift Boost Gauge */}
          <div className="neu-surface fixed bottom-5 right-5 w-56 rounded-[24px] p-3.5">
            <div className="flex items-end justify-between">
              <div>
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  <Gauge className="h-3.5 w-3.5 text-amber-400" />
                  SPEED
                </div>
                <div className="font-mono text-3xl font-black leading-none text-amber-100">
                  {snapshot.speedKmh}
                  <span className="ml-1 text-[10px] font-bold text-stone-400">KM/H</span>
                </div>
              </div>
              <div className="neu-inset flex h-11 w-11 flex-col items-center justify-center rounded-2xl">
                <span className="text-[8px] font-bold text-stone-400">GEAR</span>
                <span className="font-mono text-lg font-black leading-none text-emerald-300">
                  {snapshot.gear}
                </span>
              </div>
            </div>

            {/* RPM Bar */}
            <div className="neu-inset mt-2.5 h-2.5 w-full overflow-hidden rounded-full p-[1px]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                style={{ width: `${Math.min(100, Math.round(snapshot.rpmNorm * 100))}%` }}
              />
            </div>

            {/* Drift Boost Charge */}
            {snapshot.driftCharge > 0.05 && (
              <div className="mt-2">
                <div className="mb-0.5 flex justify-between text-[9px] font-bold uppercase text-cyan-300">
                  <span>⚡ Drift Turbo</span>
                  <span>{snapshot.driftCharge > 0.55 ? 'RELEASE!' : 'CHARGING'}</span>
                </div>
                <div className="neu-inset h-1.5 w-full overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-400"
                    style={{ width: `${Math.round(snapshot.driftCharge * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Bottom-Center: Spectator Camera Switcher (Bird's-Eye View vs Any Player's Perspective) */}
          {showSpectatorControls && (
            <div className="pointer-events-auto neu-surface fixed bottom-5 left-1/2 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-2xl px-4 py-2.5">
              <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <Eye className="h-3.5 w-3.5" />
                Spectate:
              </span>
              <button
                type="button"
                onClick={() => onChangeSpectatorView('BIRDS_EYE', snapshot.spectatorTargetId)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                  snapshot.spectatorMode === 'BIRDS_EYE'
                    ? 'neu-btn-primary'
                    : 'neu-btn text-stone-200'
                }`}
              >
                🦅 Bird&apos;s-Eye View
              </button>
              {snapshot.racers.map((r) => {
                const active =
                  snapshot.spectatorMode === 'FOLLOW' &&
                  snapshot.spectatorTargetId === r.playerId;
                return (
                  <button
                    key={r.playerId}
                    type="button"
                    onClick={() => onChangeSpectatorView('FOLLOW', r.playerId)}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      active ? 'neu-btn-active text-amber-100' : 'neu-btn text-stone-200'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: r.color }}
                    />
                    <span>{r.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* OUTRO VICTORY BANNER WHILE CAMERA SOFTLY PULLS BACK INTO EXIT RIFT */}
      {snapshot.phase === 'OUTRO' && (
        <div className="fixed inset-x-0 top-14 flex justify-center px-4">
          <div className="neu-surface rounded-[28px] px-8 py-4 text-center">
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.22em] text-fuchsia-300">
              <Trophy className="h-4 w-4 text-amber-300" />
              RACEOFF COMPLETE
            </div>
            <h2 className="mt-1 text-2xl font-black text-amber-50">
              {snapshot.winnerName
                ? `🏆 ${snapshot.winnerName} Wins the Grand Prix!`
                : '⏱️ 4-Minute Time Limit Reached!'}
            </h2>
            <p className="mt-1 text-xs text-purple-200/80">
              🌀 Returning through the rift &amp; restoring your exact Jenga tower...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
