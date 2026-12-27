import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Crosshair,
  Database,
  Film,
  Pencil,
  Play,
  RefreshCw,
  Settings,
  Sliders,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import {
  DEFAULT_SUPABASE_URL,
  SupabaseConfig,
} from '../network/supabaseClient';
import {
  deleteSavedReplay,
  listSavedReplays,
  renameSavedReplay,
} from '../replay/replayStorage';
import {
  isReplayRecordingEnabled,
  ReplayMetadata,
  setReplayRecordingEnabled,
} from '../replay/replayTypes';
import { APP_VERSION } from '../utils/updater';
import {
  getGraphicsQuality,
  GraphicsQuality,
  setGraphicsQuality,
} from '../utils/graphicsSettings';

export type SettingsTab = 'GENERAL' | 'AUDIO' | 'REPLAYS' | 'CONNECTION';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
  standoffSensitivity: number;
  onChangeStandoffSensitivity: (val: number) => void;
  supabaseConfig: SupabaseConfig;
  onSaveSupabaseConfig: (url: string, anonKey: string) => void;
  onWatchReplay?: (replayId: string) => void;
  inActiveMatch?: boolean;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDateTime(ts: number): { date: string; time: string } {
  const d = new Date(ts);
  return {
    date: d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
    time: d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab = 'GENERAL',
  onClose,
  standoffSensitivity,
  onChangeStandoffSensitivity,
  supabaseConfig,
  onSaveSupabaseConfig,
  onWatchReplay,
  inActiveMatch = false,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [recordReplays, setRecordReplays] = useState<boolean>(() =>
    isReplayRecordingEnabled()
  );
  const [graphicsQuality, setGraphicsQualityLocal] = useState<GraphicsQuality>(() =>
    getGraphicsQuality()
  );
  const [sfxVol, setSfxVol] = useState<number>(() => soundEngine.getSfxVolume());
  const [musicVol, setMusicVol] = useState<number>(() => soundEngine.getMusicVolume());
  const [urlDraft, setUrlDraft] = useState(supabaseConfig.url);
  const [keyDraft, setKeyDraft] = useState(supabaseConfig.anonKey);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Replay folder state
  const [replays, setReplays] = useState<ReplayMetadata[]>([]);
  const [loadingReplays, setLoadingReplays] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setRecordReplays(isReplayRecordingEnabled());
      setGraphicsQualityLocal(getGraphicsQuality());
      setSfxVol(soundEngine.getSfxVolume());
      setMusicVol(soundEngine.getMusicVolume());
      setUrlDraft(supabaseConfig.url);
      setKeyDraft(supabaseConfig.anonKey);
      setSavedNotice(null);
    }
  }, [open, initialTab, supabaseConfig.url, supabaseConfig.anonKey]);

  const refreshReplays = useCallback(async () => {
    setLoadingReplays(true);
    try {
      const list = await listSavedReplays();
      setReplays(list);
      const drafts: Record<string, string> = {};
      for (const r of list) {
        drafts[r.id] = r.name;
      }
      setNameDrafts(drafts);
    } finally {
      setLoadingReplays(false);
    }
  }, []);

  useEffect(() => {
    if (open && tab === 'REPLAYS') {
      void refreshReplays();
    }
  }, [open, tab, refreshReplays]);

  if (!open) return null;

  const handleToggleRecordReplays = () => {
    const next = !recordReplays;
    setRecordReplays(next);
    setReplayRecordingEnabled(next);
  };

  const handleSfxChange = (val: number) => {
    setSfxVol(val);
    soundEngine.setSfxVolume(val);
  };

  const handleMusicChange = (val: number) => {
    setMusicVol(val);
    soundEngine.setMusicVolume(val);
  };

  const handleRenameSave = async (id: string) => {
    const draft = (nameDrafts[id] ?? '').trim();
    if (!draft) return;
    const ok = await renameSavedReplay(id, draft);
    if (ok) {
      setReplays((prev) =>
        prev.map((r) => (r.id === id ? { ...r, name: draft } : r))
      );
    }
  };

  const handleDeleteReplay = async (id: string) => {
    const ok = await deleteSavedReplay(id);
    if (ok) {
      setReplays((prev) => prev.filter((r) => r.id !== id));
    }
  };

  const handleSaveSupabase = () => {
    onSaveSupabaseConfig(urlDraft.trim(), keyDraft.trim());
    setSavedNotice('Supabase connection saved!');
    setTimeout(() => setSavedNotice(null), 2400);
  };

  const handleResetSupabase = () => {
    setUrlDraft(DEFAULT_SUPABASE_URL);
    setKeyDraft('');
    onSaveSupabaseConfig('', '');
    setSavedNotice('Restored default Timber Stack server.');
    setTimeout(() => setSavedNotice(null), 2400);
  };

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'GENERAL', label: 'General & Controls', icon: <Sliders className="w-4 h-4" /> },
    { id: 'AUDIO', label: 'Audio', icon: <Volume2 className="w-4 h-4" /> },
    { id: 'REPLAYS', label: 'Replays', icon: <Film className="w-4 h-4" /> },
    { id: 'CONNECTION', label: 'Supabase', icon: <Database className="w-4 h-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0d0907]/78 backdrop-blur-md p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="neu-surface w-full max-w-3xl max-h-[86vh] flex flex-col rounded-[28px] overflow-hidden text-amber-50">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-amber-200/[0.06]">
          <div className="flex items-center gap-3.5">
            <div className="neu-inset w-10 h-10 rounded-2xl flex items-center justify-center text-amber-300">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight text-amber-50">
                Settings &amp; Replays
              </h2>
              <p className="text-xs text-amber-200/60">
                Timber Stack <span className="font-mono text-amber-300">v{APP_VERSION}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="neu-btn p-2 rounded-xl text-amber-200/80 hover:text-white cursor-pointer"
            aria-label="Close Settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3.5 pb-2">
          <div className="neu-inset flex gap-1.5 p-1.5 rounded-2xl overflow-x-auto">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    if (t.id !== 'REPLAYS') setEditMode(false);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'neu-btn-active text-amber-100'
                      : 'text-amber-100/60 hover:text-amber-100'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content Body */}
        <div className="jenga-scroll flex-1 overflow-y-auto p-6 pt-3 space-y-4">
          {tab === 'GENERAL' && (
            <>
              {/* Version Info */}
              <div className="neu-inset rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-amber-100">Client Version</div>
                  <div className="text-xs text-amber-200/60 mt-0.5">
                    Replays recorded on this version can only be watched on v{APP_VERSION}.
                  </div>
                </div>
                <span className="neu-btn px-3.5 py-1.5 rounded-xl font-mono text-sm font-bold text-amber-300">
                  v{APP_VERSION}
                </span>
              </div>

              {/* Record Replays Toggle */}
              <div className="neu-inset rounded-2xl p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-amber-100 flex items-center gap-2">
                    <Film className="w-4 h-4 text-amber-400" />
                    <span>Record Match Replays</span>
                  </div>
                  <div className="text-xs text-amber-200/60 mt-0.5">
                    Automatically save local replays of your matches (including Standoffs &amp; turns) so you can rewatch them anytime.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleRecordReplays}
                  className={`relative w-12 h-7 rounded-full transition-all cursor-pointer shrink-0 ${
                    recordReplays ? 'bg-emerald-500/85 shadow-[inset_2px_2px_6px_rgba(0,0,0,0.45)]' : 'neu-inset'
                  }`}
                  aria-pressed={recordReplays}
                >
                  <span
                    className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-amber-50 shadow-md transition-transform ${
                      recordReplays ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Graphics Quality Preset */}
              <div className="neu-inset rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-amber-100">
                      Graphics Quality
                    </div>
                    <div className="text-xs text-amber-200/60 mt-0.5">
                      PBR Clearcoat, Normal/Alpha Maps, Planar Reflections, Volumetric Light, GPU Particles, HDR Bloom &amp; Motion Blur.
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'ULTRA', label: 'Ultra (All FX)', desc: 'HDR Bloom + Motion Blur + 512p Reflections' },
                      { id: 'HIGH', label: 'High', desc: 'HDR Bloom + Reflections (No Motion Blur)' },
                      { id: 'BALANCED', label: 'Balanced', desc: 'PBR + Volumetric + Particles (Max FPS)' },
                    ] as const
                  ).map((opt) => {
                    const active = graphicsQuality === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setGraphicsQualityLocal(opt.id);
                          setGraphicsQuality(opt.id);
                        }}
                        className={`rounded-2xl p-3 text-left transition cursor-pointer ${
                          active
                            ? 'neu-btn-active text-amber-100'
                            : 'neu-btn text-amber-100/70'
                        }`}
                      >
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className="text-[10px] opacity-75 mt-0.5 leading-snug">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Standoff Mouse Sensitivity */}
              <div className="neu-inset rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-100">
                    <Crosshair className="w-4 h-4 text-rose-400" />
                    <span>Standoff Mouse Sensitivity</span>
                  </div>
                  <span className="font-mono text-sm font-bold text-amber-300">
                    {standoffSensitivity.toFixed(2)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  value={standoffSensitivity}
                  onChange={(e) => onChangeStandoffSensitivity(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] text-amber-200/50">
                  <span>0.25× (Slow)</span>
                  <button
                    type="button"
                    onClick={() => onChangeStandoffSensitivity(1.0)}
                    className="text-amber-300/80 hover:text-amber-200 underline cursor-pointer"
                  >
                    Reset to 1.00×
                  </button>
                  <span>2.50× (Fast)</span>
                </div>
              </div>
            </>
          )}

          {tab === 'AUDIO' && (
            <div className="space-y-4">
              {/* SFX Volume */}
              <div className="neu-inset rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-100">
                    {sfxVol <= 0 ? (
                      <VolumeX className="w-4 h-4 text-rose-400" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-amber-400" />
                    )}
                    <span>Sound Effects (SFX) Volume</span>
                  </div>
                  <span className="font-mono text-sm font-bold text-amber-300">
                    {Math.round(sfxVol * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={sfxVol}
                  onChange={(e) => handleSfxChange(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-amber-200/50">
                  <button
                    type="button"
                    onClick={() => handleSfxChange(sfxVol > 0 ? 0 : 1)}
                    className="text-amber-300/80 hover:text-amber-200 underline cursor-pointer"
                  >
                    {sfxVol > 0 ? 'Mute SFX' : 'Unmute SFX'}
                  </button>
                  <button
                    type="button"
                    onClick={() => soundEngine.playSelect(false, 'WOOD')}
                    className="text-amber-300/80 hover:text-amber-200 underline cursor-pointer"
                  >
                    Test SFX
                  </button>
                </div>
              </div>

              {/* Music Volume */}
              <div className="neu-inset rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-100">
                    {musicVol <= 0 ? (
                      <VolumeX className="w-4 h-4 text-rose-400" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-emerald-400" />
                    )}
                    <span>Music Volume</span>
                  </div>
                  <span className="font-mono text-sm font-bold text-emerald-300">
                    {Math.round(musicVol * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={musicVol}
                  onChange={(e) => handleMusicChange(Number(e.target.value))}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-amber-200/50">
                  <button
                    type="button"
                    onClick={() => handleMusicChange(musicVol > 0 ? 0 : 1)}
                    className="text-emerald-300/80 hover:text-emerald-200 underline cursor-pointer"
                  >
                    {musicVol > 0 ? 'Mute Music' : 'Unmute Music'}
                  </button>
                  <span>Background &amp; Disco Fever music</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'REPLAYS' && (
            <div className="space-y-3">
              {/* Replay Folder Header with Edit Button */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div>
                  <div className="text-sm font-bold text-amber-100 flex items-center gap-2">
                    <Film className="w-4 h-4 text-amber-400" />
                    <span>Local Replay Folder</span>
                    <span className="text-xs font-mono text-amber-300/70">
                      ({replays.length})
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-200/55">
                    Only replays recorded on <span className="font-mono text-amber-300">v{APP_VERSION}</span> can be watched.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void refreshReplays()}
                    className="neu-btn px-3 py-1.5 rounded-xl text-xs text-amber-100/85 flex items-center gap-1.5 cursor-pointer"
                    title="Refresh replays"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingReplays ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditMode((v) => !v)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
                      editMode
                        ? 'neu-btn-primary'
                        : 'neu-btn text-amber-100'
                    }`}
                  >
                    {editMode ? <Check className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                    <span>{editMode ? 'Done Editing' : 'Edit'}</span>
                  </button>
                </div>
              </div>

              {inActiveMatch && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-xs text-amber-200/90">
                  Leave your current match to launch a replay.
                </div>
              )}

              {loadingReplays ? (
                <div className="py-12 text-center text-sm text-amber-200/60">
                  Loading saved replays...
                </div>
              ) : replays.length === 0 ? (
                <div className="py-12 text-center rounded-xl bg-white/[0.02] border border-dashed border-white/10">
                  <Film className="w-8 h-8 text-amber-400/40 mx-auto mb-2" />
                  <div className="text-sm font-semibold text-amber-100/80">
                    No replays saved yet
                  </div>
                  <div className="text-xs text-amber-200/50 mt-1">
                    {recordReplays
                      ? 'Finish a match and it will automatically appear here.'
                      : 'Enable "Record Match Replays" in General settings to start recording.'}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {replays.map((rep) => {
                    const compatible = rep.appVersion === APP_VERSION;
                    const dt = formatDateTime(rep.recordedAt);
                    return (
                      <div
                        key={rep.id}
                        className={`neu-inset rounded-2xl p-3.5 transition-all ${
                          compatible ? '' : 'opacity-70'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex-1 min-w-[200px] space-y-1.5">
                            {editMode ? (
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={nameDrafts[rep.id] ?? rep.name}
                                  onChange={(e) =>
                                    setNameDrafts((prev) => ({
                                      ...prev,
                                      [rep.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') void handleRenameSave(rep.id);
                                  }}
                                  maxLength={80}
                                  className="flex-1 px-2.5 py-1 rounded-lg bg-black/50 border border-amber-400/40 text-sm text-amber-50 focus:outline-none focus:border-amber-300"
                                />
                                <button
                                  type="button"
                                  onClick={() => void handleRenameSave(rep.id)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-semibold cursor-pointer"
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-amber-50">
                                  {rep.name}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                                    compatible
                                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                                      : 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                                  }`}
                                >
                                  v{rep.appVersion}
                                  {!compatible ? ' (Incompatible)' : ''}
                                </span>
                                {rep.hadStandoff && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-500/15 text-rose-200 border border-rose-400/30">
                                    🔫 Standoff
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-amber-200/65">
                              <span>📅 {dt.date} · {dt.time}</span>
                              <span>⏱ {formatDuration(rep.durationMs)}</span>
                              <span>🧱 {rep.moveCount} moves</span>
                              <span className="text-amber-300/80">{rep.modeLabel}</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {rep.players.map((p) => {
                                const isWinner =
                                  Boolean(rep.winnerName) && rep.winnerName === p.name;
                                return (
                                  <span
                                    key={p.id}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                                      isWinner
                                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 font-semibold'
                                        : 'bg-white/5 border-white/10 text-amber-100/75'
                                    }`}
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full"
                                      style={{ backgroundColor: p.color }}
                                    />
                                    <span>{p.isBot ? `🤖 ${p.name}` : p.name}</span>
                                    {isWinner && <Trophy className="w-3 h-3 text-amber-300" />}
                                  </span>
                                );
                              })}
                              {rep.winnerName &&
                                !rep.players.some((p) => p.name === rep.winnerName) && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-amber-500/20 border border-amber-400/50 text-amber-200 font-semibold">
                                    <Trophy className="w-3 h-3 text-amber-300" />
                                    Winner: {rep.winnerName}
                                  </span>
                                )}
                              {!rep.winnerName && (
                                <span className="text-[11px] text-amber-200/45 italic">
                                  No winner recorded
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {editMode ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteReplay(rep.id)}
                                className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!compatible || inActiveMatch || !onWatchReplay}
                                onClick={() => {
                                  if (compatible && onWatchReplay) {
                                    onWatchReplay(rep.id);
                                    onClose();
                                  }
                                }}
                                title={
                                  !compatible
                                    ? `Recorded on v${rep.appVersion} (current version is v${APP_VERSION})`
                                    : inActiveMatch
                                      ? 'Leave your current match to watch replays'
                                      : 'Watch Replay'
                                }
                                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                                  compatible && !inActiveMatch && onWatchReplay
                                    ? 'neu-btn-primary cursor-pointer'
                                    : 'neu-inset text-amber-100/30 cursor-not-allowed'
                                }`}
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span>Play</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'CONNECTION' && (
            <div className="space-y-4">
              <div className="neu-inset rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold text-amber-100">
                    Supabase Server Configuration
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      supabaseConfig.isCustomServer
                        ? 'bg-purple-500/20 text-purple-200 border border-purple-400/30'
                        : 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                    }`}
                  >
                    {supabaseConfig.isCustomServer ? 'Custom Server' : 'Default Server'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-amber-200/75">
                    Supabase Project URL
                  </label>
                  <input
                    type="text"
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder="https://xxxx.supabase.co"
                    className="neu-input w-full px-3.5 py-2.5 rounded-xl text-xs font-mono text-amber-50"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-amber-200/75">
                    Supabase Anon Public Key
                  </label>
                  <input
                    type="password"
                    value={keyDraft}
                    onChange={(e) => setKeyDraft(e.target.value)}
                    placeholder="eyJ..."
                    className="neu-input w-full px-3.5 py-2.5 rounded-xl text-xs font-mono text-amber-50"
                  />
                </div>

                {savedNotice && (
                  <div className="text-xs text-emerald-300 font-medium">{savedNotice}</div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveSupabase}
                    className="neu-btn-primary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Save Connection
                  </button>
                  <button
                    type="button"
                    onClick={handleResetSupabase}
                    className="neu-btn px-3.5 py-2 rounded-xl text-amber-100/85 text-xs font-semibold cursor-pointer"
                  >
                    Reset to Default
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
