import { useEffect, useState } from 'react';
import { STANDOFF_MAX_HP, StandoffHudSnapshot } from '../types';

interface StandoffHUDProps {
  snapshot: StandoffHudSnapshot;
  isLocalMode: boolean;
}

/** Dedicated Spectator Broadcast UI showing both fighters' live 150 HP bars & ammo status. */
function StandoffSpectatorHUD({ snapshot }: { snapshot: StandoffHudSnapshot }) {
  const leftHpPct = Math.max(0, Math.min(100, (snapshot.myHp / STANDOFF_MAX_HP) * 100));
  const rightHpPct = Math.max(0, Math.min(100, (snapshot.enemyHp / STANDOFF_MAX_HP) * 100));

  return (
    <div className="pointer-events-none fixed inset-0 z-40 select-none">
      {/* Top Center: Live Spectator Badge */}
      <div className="fixed left-1/2 top-4 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/60 bg-stone-950/90 px-4 py-1.5 text-xs font-bold text-amber-200 shadow-xl backdrop-blur-md">
        <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
        <span>👁️ SPECTATING 1v1 STANDOFF</span>
        <span className="text-stone-500">•</span>
        <span className="font-medium text-stone-300">Orbit &amp; zoom freely to watch</span>
      </div>

      {/* Intro Banner for Spectators */}
      {snapshot.phase === 'INTRO' && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center">
          <div className="animate-pulse rounded-2xl border border-amber-400/80 bg-stone-950/92 px-7 py-4 text-center shadow-2xl backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              🔫 ROOFTOP 1v1 STANDOFF
            </div>
            <div className="mt-1 text-2xl font-black text-white">
              {snapshot.myName} vs {snapshot.enemyName}
            </div>
            <div className="mt-1 text-xs text-stone-300">
              Tower anchored — loser drops their power-up &amp; must place 5 blocks in a row!
            </div>
          </div>
        </div>
      )}

      {/* Bottom Center: Dedicated Dual-Fighter Spectator HP & Ammo Panel */}
      {snapshot.phase !== 'OUTRO' && (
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
              <span>{snapshot.reloading ? '🔄 Reloading...' : '🔫 Assault Rifle'}</span>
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
              <span>{snapshot.enemyReloading ? '🔄 Reloading...' : '🔫 Assault Rifle'}</span>
            </div>
          </div>
        </div>
      )}

      {/* Outro Victory Banner */}
      {snapshot.phase === 'OUTRO' && snapshot.winnerName && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center">
          <div className="rounded-3xl border-2 border-amber-400/90 bg-stone-950/95 px-8 py-5 text-center shadow-[0_0_50px_rgba(245,158,11,0.45)] backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              {snapshot.reason === 'FELL_OFF'
                ? '💀 FELL OFF THE TOWER!'
                : '🏆 STANDOFF COMPLETE!'}
            </div>
            <div className="mt-1 text-3xl font-black text-white">
              {snapshot.winnerName} Wins!
            </div>
            {snapshot.loserName && (
              <div className="mt-1.5 max-w-md text-xs font-semibold text-red-200">
                {snapshot.loserName} loses their power-up and must place{' '}
                <span className="font-black text-amber-300">5 blocks in a row</span> without
                picking up power-ups!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function StandoffHUD({ snapshot, isLocalMode }: StandoffHUDProps) {
  const [redFlash, setRedFlash] = useState(false);

  useEffect(() => {
    if (!snapshot.damageFlashId) return;
    setRedFlash(true);
    const t = window.setTimeout(() => setRedFlash(false), 180);
    return () => window.clearTimeout(t);
  }, [snapshot.damageFlashId]);

  // Spectators get their own separate dual-HP broadcast UI
  if (!snapshot.isParticipant) {
    return <StandoffSpectatorHUD snapshot={snapshot} />;
  }

  const myHpPct = Math.max(0, Math.min(100, (snapshot.myHp / STANDOFF_MAX_HP) * 100));

  return (
    <div className="pointer-events-none fixed inset-0 z-40 select-none">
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

      {/* Top Center: Compact Duel Match Pill (Participant View — own HP is on bottom-left HUD) */}
      <div className="fixed left-1/2 top-4 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-amber-400/55 bg-stone-950/90 px-4 py-1.5 shadow-xl backdrop-blur-md">
        <span className="rounded bg-gradient-to-r from-amber-500 to-red-500 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest text-stone-950">
          🔫 STANDOFF
        </span>
        <span className="text-xs font-extrabold text-emerald-300">{snapshot.myName}</span>
        <span className="text-[10px] font-black text-stone-500">VS</span>
        <span className="text-xs font-extrabold text-red-300">
          {snapshot.enemyName}
          {isLocalMode ? ' (Bot)' : ''}
        </span>
      </div>

      {/* Intro Banner */}
      {snapshot.phase === 'INTRO' && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center">
          <div className="animate-pulse rounded-2xl border border-amber-400/80 bg-stone-950/92 px-7 py-4 text-center shadow-2xl backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              🔫 ROOFTOP 1v1 STANDOFF
            </div>
            <div className="mt-1 text-2xl font-black text-white">DROP IN — GET READY!</div>
            <div className="mt-1 text-xs text-stone-300">
              Tower anchored • 25 Body / 42 Headshot • Don&apos;t fall off!
            </div>
          </div>
        </div>
      )}

      {/* Active FPS Center Crosshair + Hitmarker + Reload Progress Bar */}
      {snapshot.phase === 'ACTIVE' && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-10 w-10">
            <div className="absolute left-1/2 top-0.5 h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            <div className="absolute bottom-0.5 left-1/2 h-2.5 w-0.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            <div className="absolute left-0.5 top-1/2 h-0.5 w-2.5 -translate-y-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            <div className="absolute right-0.5 top-1/2 h-0.5 w-2.5 -translate-y-1/2 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,0.9)]" />
            <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-400" />

            {/* Crisp Hitmarker X (Gold on Headshot, White on Body Hit) */}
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
                Reloading... {Math.max(0.1, (1 - snapshot.reloadProgress) * 3).toFixed(1)}s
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

      {/* Pointer Lock Prompt if aim isn't locked yet */}
      {snapshot.phase === 'ACTIVE' && !snapshot.pointerLocked && (
        <div className="fixed left-1/2 top-16 -translate-x-1/2 rounded-full border border-amber-400/75 bg-stone-950/90 px-4 py-1.5 text-xs font-bold text-amber-200 shadow-lg">
          🎯 Click anywhere on the game to lock mouse aim • WASD Move • Space Jump • Left-Click Shoot • R Reload
        </div>
      )}

      {/* Bottom FPS HUD: Player HP Bar (left) + Controls Hint (center) + 30-Round AR Ammo Counter (right) */}
      {snapshot.phase !== 'OUTRO' && (
        <div className="fixed inset-x-6 bottom-6 flex items-end justify-between">
          {/* Player 150 HP Bar */}
          <div className="rounded-2xl border border-emerald-400/50 bg-stone-950/90 px-4 py-2.5 shadow-xl backdrop-blur-md">
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                HEALTH
              </span>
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
            WASD Move • Space Jump • LMB Shoot (25 / 42 Headshot) • R Reload (3s) • Don&apos;t Fall!
          </div>

          {/* AR Magazine Counter */}
          <div className="rounded-2xl border border-amber-400/50 bg-stone-950/90 px-4 py-2.5 text-right shadow-xl backdrop-blur-md">
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              ASSAULT RIFLE {snapshot.reloading ? '• RELOADING' : ''}
            </div>
            <div className="mt-0.5 flex items-baseline justify-end gap-1 font-mono">
              <span
                className={`text-3xl font-black ${
                  snapshot.ammo <= 6 ? 'text-red-400' : 'text-white'
                }`}
              >
                {snapshot.ammo}
              </span>
              <span className="text-sm font-bold text-stone-400">/ {snapshot.maxAmmo}</span>
            </div>
            <div className="mt-0.5 text-[10px] font-semibold text-stone-400">
              Press <span className="rounded bg-stone-800 px-1 py-0.5 text-amber-200">R</span> to reload
            </div>
          </div>
        </div>
      )}

      {/* Outro Victory / Defeat Banner */}
      {snapshot.phase === 'OUTRO' && snapshot.winnerName && (
        <div className="fixed inset-x-0 top-1/3 flex justify-center">
          <div className="rounded-3xl border-2 border-amber-400/90 bg-stone-950/95 px-8 py-5 text-center shadow-[0_0_50px_rgba(245,158,11,0.45)] backdrop-blur-md">
            <div className="text-xs font-black uppercase tracking-[0.28em] text-amber-300">
              {snapshot.reason === 'FELL_OFF'
                ? '💀 FELL OFF THE TOWER!'
                : '🏆 STANDOFF COMPLETE!'}
            </div>
            <div className="mt-1 text-3xl font-black text-white">
              {snapshot.winnerName} Wins!
            </div>
            {snapshot.loserName && (
              <div className="mt-1.5 max-w-md text-xs font-semibold text-red-200">
                {snapshot.loserName} loses their power-up and must place{' '}
                <span className="font-black text-amber-300">5 blocks in a row</span> without
                picking up power-ups!
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
