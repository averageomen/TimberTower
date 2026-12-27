import { useEffect, useState } from 'react';
import { STANDOFF_MAX_HP, StandoffHudSnapshot } from '../types';

interface StandoffHUDProps {
  snapshot: StandoffHudSnapshot;
  isLocalMode: boolean;
  mouseSensitivity: number;
  onChangeMouseSensitivity: (val: number) => void;
}

/** Dedicated Spectator Broadcast UI showing ALL fighters' live 150 HP bars & 6-shot Revolver ammo. */
function StandoffSpectatorHUD({ snapshot }: { snapshot: StandoffHudSnapshot }) {
  const fightersList = snapshot.fighters && snapshot.fighters.length > 0 ? snapshot.fighters : null;
  const isFfa = Boolean(snapshot.isFreeForAll || (fightersList && fightersList.length > 2));
  const leftHpPct = Math.max(0, Math.min(100, (snapshot.myHp / STANDOFF_MAX_HP) * 100));
  const rightHpPct = Math.max(0, Math.min(100, (snapshot.enemyHp / STANDOFF_MAX_HP) * 100));

  return (
    <div className="pointer-events-none fixed inset-0 z-40 select-none">
      {/* Top Center: Live Spectator Badge */}
      <div className="fixed left-1/2 top-4 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/60 bg-stone-950/90 px-4 py-1.5 text-xs font-bold text-amber-200 shadow-xl backdrop-blur-md">
        <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
        <span>
          {snapshot.myEliminated
            ? `💀 ELIMINATED • SPECTATING (${snapshot.aliveCount ?? 0} ALIVE)`
            : isFfa
              ? `👁️ SPECTATING GUNJENGA STANDOFF (${snapshot.aliveCount ?? fightersList?.length ?? 0} ALIVE)`
              : '👁️ SPECTATING 1v1 STANDOFF'}
        </span>
        <span className="text-stone-500">•</span>
        {snapshot.phase === 'ACTIVE' && typeof snapshot.timeRemainingSec === 'number' && (
          <>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-black ${
                snapshot.timeRemainingSec <= 10
                  ? 'animate-pulse bg-red-500/30 text-red-200'
                  : 'bg-stone-800/90 text-amber-200'
              }`}
            >
              ⏱️ {snapshot.timeRemainingSec}s
            </span>
            <span className="text-stone-500">•</span>
          </>
        )}
        <span className="font-medium text-stone-300">Orbit &amp; zoom freely to watch</span>
      </div>

      {/* Intro Banner for Spectators */}
      {snapshot.phase === 'INTRO' && (
        <div className="fixed inset-x-0 top-1/4 flex justify-center">
          <div className="rounded-2xl border border-cyan-400/80 bg-stone-950/90 px-7 py-4 text-center shadow-[0_0_35px_rgba(56,189,248,0.3)] backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-cyan-300">
              {snapshot.introStage === 'RIFTS_SPAWN' || snapshot.introStage === 'RIFT_WARP'
                ? '⚡ RIFTING SOLDIERS IN!'
                : isFfa
                  ? '🔫 GUNJENGA ALL-OUT STANDOFF'
                  : '🔫 ROOFTOP 1v1 STANDOFF'}
            </div>
            <div className="mt-1 text-2xl font-black text-white">
              {isFfa
                ? `${snapshot.totalFighters ?? fightersList?.length ?? 0}-Player Free-For-All!`
                : `${snapshot.myName} vs ${snapshot.enemyName}`}
            </div>
            <div className="mt-1 text-xs text-stone-300">
              {isFfa
                ? 'Last player standing picks a Power-Up (or Super Upgrade) • Losers spin the Punishment Wheel!'
                : '6-Shot Revolvers • Tower anchored — loser loses their held ability & spins the Punishment Wheel!'}
            </div>
          </div>
        </div>
      )}

      {/* 3-2-1 Countdown Overlay for Spectators */}
      {snapshot.phase === 'COUNTDOWN' && (snapshot.countdownSec ?? 0) > 0 && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center">
          <div className="rounded-3xl border-2 border-amber-400/85 bg-stone-950/90 px-9 py-5 text-center shadow-[0_0_45px_rgba(251,191,36,0.35)] backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              GET READY
            </div>
            <div className="mt-1 font-mono text-6xl font-black text-white drop-shadow-[0_0_16px_rgba(250,204,21,0.75)]">
              {snapshot.countdownSec}
            </div>
          </div>
        </div>
      )}

      {snapshot.fightFlash && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center">
          <div className="rounded-2xl border-2 border-red-400/90 bg-red-950/90 px-8 py-3 text-center shadow-[0_0_40px_rgba(239,68,68,0.65)]">
            <div className="text-4xl font-black uppercase tracking-[0.22em] text-amber-200">
              FIGHT!
            </div>
          </div>
        </div>
      )}

      {/* Bottom Center: Dedicated Multi-Fighter or Dual-Fighter Spectator HP & Revolver Panel */}
      {snapshot.phase !== 'OUTRO' && (
        isFfa && fightersList ? (
          <div className="fixed bottom-5 left-1/2 flex max-w-[94vw] -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-stone-700/80 bg-stone-950/92 px-4 py-3 shadow-2xl backdrop-blur-md">
            {fightersList.map((f) => {
              const hpPct = Math.max(0, Math.min(100, (f.hp / STANDOFF_MAX_HP) * 100));
              return (
                <div
                  key={f.playerId}
                  className={`w-44 rounded-xl border px-3 py-2 transition ${
                    f.eliminated
                      ? 'border-stone-800 bg-stone-900/55 opacity-55'
                      : 'border-stone-700/80 bg-stone-900/90'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 truncate">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: f.eliminated ? '#57534e' : f.color,
                          boxShadow: f.eliminated ? 'none' : `0 0 8px ${f.color}`,
                        }}
                      />
                      <span className="truncate text-[11px] font-extrabold text-stone-100">
                        {f.name}
                        {f.isMe ? ' (You)' : ''}
                      </span>
                    </div>
                    {f.eliminated ? (
                      <span className="text-[10px] font-black uppercase tracking-wider text-red-400">
                        💀 OUT
                      </span>
                    ) : (
                      <span className="font-mono text-xs font-black text-white">
                        {f.hp}
                        <span className="text-[9px] font-semibold text-stone-400">
                          /{STANDOFF_MAX_HP}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-stone-800">
                    <div
                      className="h-full rounded-full transition-all duration-75"
                      style={{
                        width: `${f.eliminated ? 0 : hpPct}%`,
                        backgroundColor: f.color,
                      }}
                    />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[9.5px] font-semibold text-stone-400">
                    <span>
                      {f.eliminated
                        ? 'Eliminated'
                        : f.reloading
                          ? '🔄 Reloading...'
                          : '🔫 Revolver'}
                    </span>
                    {!f.eliminated && (
                      <span className="font-mono text-stone-300">
                        {f.ammo}/{snapshot.maxAmmo}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="fixed bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-4 rounded-2xl border border-stone-700/80 bg-stone-950/92 px-5 py-3.5 shadow-2xl backdrop-blur-md">
            {/* Fighter 1 (Emerald Tactical) */}
            <div className="w-52">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-1.5 truncate">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_#4ade80]" />
                  <span className="truncate text-xs font-extrabold text-emerald-200">
                    {snapshot.myName}
                  </span>
                </div>
                <span className="font-mono text-sm font-black text-white">
                  {snapshot.myHp}
                  <span className="text-[10px] font-semibold text-stone-400">/{STANDOFF_MAX_HP}</span>
                </span>
              </div>
              <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-lime-400 transition-all duration-75"
                  style={{ width: `${leftHpPct}%` }}
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-stone-400">
                <span>{snapshot.reloading ? '🔄 Reloading...' : '🔫 Revolver'}</span>
                <span className="font-mono text-stone-300">
                  {snapshot.ammo}/{snapshot.maxAmmo}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center px-1">
              <span className="rounded-lg bg-gradient-to-b from-amber-400 to-orange-500 px-2.5 py-1 text-xs font-black tracking-widest text-stone-950 shadow">
                VS
              </span>
            </div>

            {/* Fighter 2 (Crimson Tactical) */}
            <div className="w-52">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-sm font-black text-white">
                  {snapshot.enemyHp}
                  <span className="text-[10px] font-semibold text-stone-400">/{STANDOFF_MAX_HP}</span>
                </span>
                <div className="flex items-center gap-1.5 truncate">
                  <span className="truncate text-xs font-extrabold text-red-200">
                    {snapshot.enemyName}
                  </span>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
                </div>
              </div>
              <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-stone-800">
                <div
                  className="ml-auto h-full rounded-full bg-gradient-to-l from-red-500 to-orange-400 transition-all duration-75"
                  style={{ width: `${rightHpPct}%` }}
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[10px] font-semibold text-stone-400">
                <span className="font-mono text-stone-300">
                  {snapshot.enemyAmmo}/{snapshot.maxAmmo}
                </span>
                <span>{snapshot.enemyReloading ? '🔄 Reloading...' : '🔫 Revolver'}</span>
              </div>
            </div>
          </div>
        )
      )}

      {/* Outro Victory / Draw Banner */}
      {snapshot.phase === 'OUTRO' && (snapshot.winnerName || snapshot.reason === 'TIMEOUT') && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center">
          <div className="rounded-3xl border-2 border-amber-400/90 bg-stone-950/95 px-8 py-5 text-center shadow-[0_0_50px_rgba(245,158,11,0.45)] backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              {snapshot.reason === 'TIMEOUT'
                ? '⏱️ TIME LIMIT REACHED (60s)'
                : snapshot.reason === 'FELL_OFF'
                  ? '💀 FELL OFF THE TOWER!'
                  : isFfa
                    ? '👑 LAST SOLDIER STANDING!'
                    : '🏆 STANDOFF COMPLETE!'}
            </div>
            <div className="mt-1 text-3xl font-black text-white">
              {snapshot.reason === 'TIMEOUT'
                ? 'Standoff Draw!'
                : `${snapshot.winnerName} Wins!`}
            </div>
            {snapshot.reason === 'TIMEOUT' ? (
              <div className="mt-1.5 max-w-md text-xs font-semibold text-cyan-200">
                Both fighters are rifted out — <span className="font-black text-white">no punishment</span> for either player!
              </div>
            ) : isFfa ? (
              <div className="mt-1.5 max-w-md text-xs font-semibold text-amber-200">
                <span className="font-black text-white">{snapshot.winnerName}</span> gets to pick a Power-Up — all losers spin the{' '}
                <span className="font-black text-rose-300">Punishment Wheel</span>!
              </div>
            ) : (
              snapshot.loserName && (
                <div className="mt-1.5 max-w-md text-xs font-semibold text-red-200">
                  Turn skips straight to <span className="font-black text-white">{snapshot.loserName}</span> — loses their held ability &amp; spins the{' '}
                  <span className="font-black text-rose-300">Punishment Wheel</span>!
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function StandoffHUD({
  snapshot,
  isLocalMode,
  mouseSensitivity,
  onChangeMouseSensitivity,
}: StandoffHUDProps) {
  const [redFlash, setRedFlash] = useState(false);

  useEffect(() => {
    if (!snapshot.damageFlashId) return;
    setRedFlash(true);
    const t = window.setTimeout(() => setRedFlash(false), 180);
    return () => window.clearTimeout(t);
  }, [snapshot.damageFlashId]);

  if (!snapshot.isParticipant) {
    return <StandoffSpectatorHUD snapshot={snapshot} />;
  }

  const myHpPct = Math.max(0, Math.min(100, (snapshot.myHp / STANDOFF_MAX_HP) * 100));
  const showCombatHud = snapshot.phase === 'COUNTDOWN' || snapshot.phase === 'ACTIVE';

  return (
    <div className="pointer-events-none fixed inset-0 z-40 select-none">
      {/* Cosmic Purple Galaxy Spacetime Rift Warp Flash when diving through the camera rift */}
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

      {/* Red Hit Vignette when taking bullet damage */}
      {redFlash && (
        <div
          className="fixed inset-0 transition-opacity duration-150"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(239,68,68,0) 48%, rgba(220,38,38,0.52) 100%)',
          }}
        />
      )}

      {/* Top Center: Compact Duel Match Pill */}
      <div className="fixed left-1/2 top-4 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-amber-400/55 bg-stone-950/90 px-4 py-1.5 shadow-xl backdrop-blur-md">
        <span className="rounded bg-gradient-to-r from-amber-500 to-red-500 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-stone-950">
          {snapshot.isFreeForAll ? '🔫 GUNJENGA FFA' : '🔫 STANDOFF'}
        </span>
        {snapshot.isFreeForAll ? (
          <>
            <span className="text-xs font-extrabold text-amber-200">
              👥 {snapshot.aliveCount ?? 0} / {snapshot.totalFighters ?? 0} Alive
            </span>
            <span className="text-stone-600">•</span>
            <span className="text-[11px] font-semibold text-stone-300">Last Standing Wins!</span>
          </>
        ) : (
          <>
            <span className="text-xs font-extrabold text-emerald-300">{snapshot.myName}</span>
            <span className="text-[10px] font-black text-stone-500">VS</span>
            <span className="text-xs font-extrabold text-red-300">
              {snapshot.enemyName}
              {isLocalMode ? ' (Bot)' : ''}
            </span>
          </>
        )}
        {snapshot.phase === 'ACTIVE' && typeof snapshot.timeRemainingSec === 'number' && (
          <>
            <span className="text-stone-600">•</span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-black ${
                snapshot.timeRemainingSec <= 10
                  ? 'animate-pulse bg-red-500/35 text-red-200'
                  : 'bg-stone-800/90 text-amber-200'
              }`}
            >
              ⏱️ {snapshot.timeRemainingSec}s
            </span>
          </>
        )}
      </div>

      {/* Cinematic Intro Stage Banner */}
      {snapshot.phase === 'INTRO' && snapshot.riftFlashOpacity < 0.35 && (
        <div className="fixed inset-x-0 top-1/4 flex justify-center">
          <div className="rounded-2xl border border-cyan-400/80 bg-stone-950/90 px-7 py-4 text-center shadow-[0_0_35px_rgba(56,189,248,0.32)] backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-cyan-300">
              {snapshot.introStage === 'RIFT_WARP'
                ? '⚡ ENTERING RIFT...'
                : snapshot.introStage === 'RIFTS_SPAWN'
                  ? '⚡ RIFTS OPENING ON TOWER!'
                  : snapshot.isFreeForAll
                    ? '🔫 GUNJENGA ALL-PLAYER STANDOFF'
                    : '🔫 ROOFTOP 1v1 STANDOFF'}
            </div>
            <div className="mt-1 text-2xl font-black text-white">
              {snapshot.introStage === 'RIFT_WARP'
                ? 'WARPING TO SOLDIER!'
                : snapshot.isFreeForAll
                  ? `${snapshot.totalFighters ?? 2}-PLAYER REVOLVER FREE-FOR-ALL`
                  : '6-SHOT REVOLVER SHOWDOWN'}
            </div>
            <div className="mt-1 text-xs text-stone-300">
              Tower anchored • 25 Body / 42 Headshot • Enemies glow through blocks!
            </div>
          </div>
        </div>
      )}

      {/* Pre-Fight 3-2-1 Freeze Countdown */}
      {snapshot.phase === 'COUNTDOWN' && (snapshot.countdownSec ?? 0) > 0 && (
        <div className="fixed inset-x-0 top-1/4 flex justify-center">
          <div className="rounded-3xl border-2 border-amber-400/90 bg-stone-950/90 px-9 py-4 text-center shadow-[0_0_45px_rgba(251,191,36,0.4)] backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              HOLD POSITION — WEAPONS LOCKED
            </div>
            <div className="mt-1 font-mono text-6xl font-black text-white drop-shadow-[0_0_16px_rgba(250,204,21,0.8)]">
              {snapshot.countdownSec}
            </div>
            <div className="mt-1 text-[11px] font-semibold text-stone-300">
              {snapshot.pointerLocked
                ? 'Mouse aim locked — get ready!'
                : 'Click to lock mouse aim before the fight starts!'}
            </div>
          </div>
        </div>
      )}

      {/* Brief FIGHT! Flash */}
      {snapshot.fightFlash && (
        <div className="fixed inset-x-0 top-1/4 flex justify-center">
          <div className="rounded-2xl border-2 border-red-400/95 bg-red-950/90 px-8 py-2.5 text-center shadow-[0_0_40px_rgba(239,68,68,0.7)]">
            <div className="text-4xl font-black uppercase tracking-[0.22em] text-amber-200">
              FIGHT!
            </div>
          </div>
        </div>
      )}

      {/* Active FPS Center Crosshair + Hitmarker + Reload Bar */}
      {showCombatHud && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-10 w-10">
            <div className="absolute left-1/2 top-0.5 h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            <div className="absolute bottom-0.5 left-1/2 h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            <div className="absolute left-0.5 top-1/2 h-0.5 w-2.5 -translate-y-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            <div className="absolute right-0.5 top-1/2 h-0.5 w-2.5 -translate-y-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-400" />

            {snapshot.hitMarker && (
              <div className="absolute inset-0 flex items-center justify-center">
                <div
                  className={`h-6 w-0.5 rotate-45 rounded-full ${
                    snapshot.hitMarker.isHeadshot
                      ? 'bg-yellow-300 shadow-[0_0_8px_#facc15]'
                      : 'bg-white shadow-[0_0_6px_#ffffff]'
                  }`}
                />
                <div
                  className={`absolute h-6 w-0.5 -rotate-45 rounded-full ${
                    snapshot.hitMarker.isHeadshot
                      ? 'bg-yellow-300 shadow-[0_0_8px_#facc15]'
                      : 'bg-white shadow-[0_0_6px_#ffffff]'
                  }`}
                />
              </div>
            )}
          </div>

          {snapshot.reloading && (
            <div className="mt-2 flex flex-col items-center">
              <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 drop-shadow">
                Reloading Cylinder... {Math.max(0.1, (1 - snapshot.reloadProgress) * 3).toFixed(1)}s
              </div>
              <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full border border-amber-400/50 bg-stone-950/85">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-yellow-200"
                  style={{ width: `${Math.round(snapshot.reloadProgress * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Pointer Lock Prompt + Interactive Mid-Standoff Sensitivity Control (press Esc anytime to tweak!) */}
      {showCombatHud && !snapshot.pointerLocked && (
        <div className="fixed left-1/2 top-16 flex -translate-x-1/2 flex-col items-center gap-2">
          <div className="rounded-full border border-amber-400/75 bg-stone-950/90 px-4 py-1.5 text-xs font-bold text-amber-200 shadow-lg">
            🎯 Click game to lock aim • WASD Move • Ctrl/C Crouch • Space Jump • LMB Shoot • R Reload • Esc Sensitivity
          </div>
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-amber-400/45 bg-stone-950/92 px-3.5 py-2 shadow-xl backdrop-blur-md"
          >
            <span className="text-[11px] font-bold text-amber-100">Aim Sens:</span>
            <input
              type="range"
              min={0.2}
              max={3.0}
              step={0.05}
              value={mouseSensitivity}
              onChange={(e) => onChangeMouseSensitivity(Number(e.target.value))}
              className="h-1.5 w-32 cursor-pointer accent-amber-400"
            />
            <span className="w-10 text-right font-mono text-[11px] font-bold text-amber-200">
              {mouseSensitivity.toFixed(2)}×
            </span>
            {Math.abs(mouseSensitivity - 1.0) > 0.01 && (
              <button
                type="button"
                onClick={() => onChangeMouseSensitivity(1.0)}
                className="rounded border border-stone-700 bg-stone-900 px-1.5 py-0.5 text-[10px] font-semibold text-stone-300 hover:border-amber-400/50 hover:text-amber-200"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom FPS HUD: Own 150 HP Bar + Controls + 6-Shot Revolver Chamber Counter */}
      {showCombatHud && (
        <div className="fixed inset-x-6 bottom-6 flex items-end justify-between">
          {/* Player 150 HP Bar */}
          <div className="rounded-2xl border border-emerald-400/50 bg-stone-950/90 px-4 py-2.5 shadow-xl backdrop-blur-md">
            <div className="flex items-baseline justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  HEALTH
                </span>
                {snapshot.crouching && (
                  <span className="rounded bg-cyan-500/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-cyan-200">
                    CROUCHED
                  </span>
                )}
              </div>
              <span className="font-mono text-2xl font-black text-white">
                {snapshot.myHp}
                <span className="text-xs font-bold text-stone-400"> / {STANDOFF_MAX_HP}</span>
              </span>
            </div>
            <div className="mt-1.5 h-3 w-52 overflow-hidden rounded-full bg-stone-800">
              <div
                className={`h-full rounded-full transition-all duration-75 ${
                  myHpPct > 45
                    ? 'bg-gradient-to-r from-emerald-500 to-lime-400'
                    : myHpPct > 20
                      ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                      : 'bg-gradient-to-r from-red-600 to-orange-500'
                }`}
                style={{ width: `${myHpPct}%` }}
              />
            </div>
          </div>

          {/* Controls Pill */}
          <div className="hidden rounded-full border border-stone-700/70 bg-stone-950/80 px-4 py-1.5 text-[11px] font-semibold text-stone-300 backdrop-blur-md md:block">
            WASD Move • Ctrl/C Crouch • Space Jump • LMB Shoot (25 / 42 Head) • R Reload (3s)
          </div>

          {/* 6-Shot Revolver Chamber Counter */}
          <div className="rounded-2xl border border-amber-400/50 bg-stone-950/90 px-4 py-2.5 text-right shadow-xl backdrop-blur-md">
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              REVOLVER {snapshot.reloading ? '• RELOADING' : ''}
            </div>
            <div className="mt-1 flex items-center justify-end gap-2">
              <div className="flex items-center gap-1">
                {Array.from({ length: snapshot.maxAmmo }, (_, i) => {
                  const loaded = i < snapshot.ammo;
                  return (
                    <span
                      key={i}
                      className={`h-3.5 w-2 rounded-t-full border transition ${
                        loaded
                          ? 'border-amber-200 bg-gradient-to-t from-amber-500 to-yellow-200 shadow-[0_0_6px_rgba(251,191,36,0.7)]'
                          : 'border-stone-700 bg-stone-800/70'
                      }`}
                    />
                  );
                })}
              </div>
              <div className="font-mono">
                <span
                  className={`text-2xl font-black ${
                    snapshot.ammo <= 1 ? 'text-red-400' : 'text-white'
                  }`}
                >
                  {snapshot.ammo}
                </span>
                <span className="text-xs font-bold text-stone-400">/{snapshot.maxAmmo}</span>
              </div>
            </div>
            <div className="mt-0.5 text-[10px] font-semibold text-stone-400">
              Press <span className="rounded bg-stone-800 px-1 py-0.5 text-amber-200">R</span> to reload
            </div>
          </div>
        </div>
      )}

      {/* Outro Victory / Defeat / Draw Banner (positioned high so 1st-person Rift Exit stays center-screen!) */}
      {snapshot.phase === 'OUTRO' && (snapshot.winnerName || snapshot.reason === 'TIMEOUT') && (
        <div className="fixed inset-x-0 top-16 flex justify-center">
          <div className="rounded-3xl border-2 border-amber-400/90 bg-stone-950/92 px-8 py-4 text-center shadow-[0_0_50px_rgba(245,158,11,0.45)] backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              {snapshot.reason === 'TIMEOUT'
                ? '⏱️ TIME LIMIT REACHED (60s)'
                : snapshot.reason === 'FELL_OFF'
                  ? '💀 FELL OFF THE TOWER!'
                  : snapshot.isFreeForAll
                    ? '👑 LAST SOLDIER STANDING!'
                    : '🏆 STANDOFF COMPLETE!'}
            </div>
            <div className="mt-1 text-3xl font-black text-white">
              {snapshot.reason === 'TIMEOUT'
                ? 'Standoff Draw!'
                : `${snapshot.winnerName} Wins!`}
            </div>
            {snapshot.reason === 'TIMEOUT' ? (
              <div className="mt-1.5 max-w-md text-xs font-semibold text-cyan-200">
                Both fighters are rifted out — <span className="font-black text-white">no punishment</span> for either player!
              </div>
            ) : snapshot.isFreeForAll ? (
              <div className="mt-1.5 max-w-md text-xs font-semibold text-amber-200">
                <span className="font-black text-white">{snapshot.winnerName}</span> gets to pick a Power-Up — all losers spin the{' '}
                <span className="font-black text-rose-300">Punishment Wheel</span>!
              </div>
            ) : (
              snapshot.loserName && (
                <div className="mt-1.5 max-w-md text-xs font-semibold text-red-200">
                  Turn skips straight to <span className="font-black text-white">{snapshot.loserName}</span> — loses their held ability &amp; spins the{' '}
                  <span className="font-black text-rose-300">Punishment Wheel</span>!
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
