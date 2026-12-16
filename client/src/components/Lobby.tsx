import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crosshair,
  Crown,
  Download,
  ExternalLink,
  FileText,
  Film,
  Flame,
  Gamepad2,
  Link2,
  Play,
  Plus,
  RefreshCw,
  Server,
  Settings,
  Sliders,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import {
  DEFAULT_SUPABASE_URL,
  SupabaseConfig,
  supabaseMultiplayer,
} from '../network/supabaseClient';
import {
  ALL_POWER_UPS,
  BotDifficulty,
  createDefaultCustomConfig,
  CustomGameConfig,
  GamePresetMode,
  GameRulesMode,
  POWER_UP_META,
  PowerUpType,
  RoomState,
  SelfPlayTrainingConfig,
  SUPER_STACK_POWER_UPS,
  SUPER_UPGRADE_CHANCE,
  SUPER_UPGRADE_MAP,
} from '../types';
import {
  APP_VERSION,
  AppUpdateInfo,
  checkForAppUpdate,
  compareSemver,
  findReleaseForVersion,
  getCurrentAppVersion,
  GITHUB_RELEASES_PAGE,
  ReleasePatchNote,
  SpecificVersionReleaseInfo,
  startAppSelfUpdate,
  subscribeUpdateEvents,
} from '../utils/updater';
import { BOT_NAMES } from '../ai/botBrain';
import {
  AiDataScope,
  AiLearningSummary,
  AiPatchResult,
  AiTrainingFocus,
  checkAndInstallLiveAiUpdate,
  deleteLocalModelSnapshot,
  getActiveBotModel,
  getAiLearningSummary,
  listAllSavedAndCloudModels,
  loadModelSnapshotLocally,
  patchAndUpgradeAiModel,
  saveCurrentModelSnapshot,
  SavedAiModelSnapshot,
  setGlobalLiveAiModel,
  subscribeAiLearning,
} from '../ai/botLearning';

const SECRET_AI_LAB_CODE = 'TRAINAI';

function formatReleaseDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function renderInlinePatchMarkdown(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex =
    /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={keyIdx++} className="font-semibold text-amber-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={keyIdx++}
          className="rounded bg-stone-800/90 px-1 py-0.5 font-mono text-[10px] text-amber-200"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (linkMatch) {
        nodes.push(
          <a
            key={keyIdx++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-amber-300 underline decoration-amber-400/50 underline-offset-2 hover:text-amber-200"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(
        <a
          key={keyIdx++}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-amber-300 underline decoration-amber-400/50 underline-offset-2 hover:text-amber-200"
        >
          {token}
        </a>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderPatchNoteBody(body: string): ReactNode {
  const lines = body
    .split(/\r?\n/)
    .map((raw) => raw.replace(/\s+$/, ''))
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return (
      <p className="text-[11px] italic text-stone-400">
        No detailed changelog notes were attached to this release.
      </p>
    );
  }

  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
          return (
            <div
              key={idx}
              className="pt-1 text-[11px] font-bold uppercase tracking-wider text-amber-300/90 first:pt-0"
            >
              {renderInlinePatchMarkdown(headingMatch[1])}
            </div>
          );
        }

        const subBulletMatch = rawLine.match(/^\s{2,}[-*•]\s+(.+)$/);
        if (subBulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-4 text-[11px] leading-relaxed text-stone-300">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-stone-500" />
              <span>{renderInlinePatchMarkdown(subBulletMatch[1])}</span>
            </div>
          );
        }

        const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-stone-200">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/80" />
              <span>{renderInlinePatchMarkdown(bulletMatch[1])}</span>
            </div>
          );
        }

        return (
          <p key={idx} className="text-[11.5px] leading-relaxed text-stone-300">
            {renderInlinePatchMarkdown(trimmed)}
          </p>
        );
      })}
    </div>
  );
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback for non-HTTPS or restricted webviews
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}

interface GameModePanelProps {
  rulesMode: GameRulesMode;
  presetMode: GamePresetMode;
  customConfig: CustomGameConfig;
  superPowerUpsEnabled: boolean;
  editable: boolean;
  isLocalMode?: boolean;
  isBotMatch?: boolean;
  onSelectGameMode: (rulesMode: GameRulesMode, presetMode: GamePresetMode) => void;
  onChangeCustomConfig: (config: CustomGameConfig) => void;
  onToggleSuperPowerUps: (enabled: boolean) => void;
}

type TopGameModeId =
  | 'CLASSIC'
  | 'STANDARD'
  | 'SUPER_STACK'
  | 'HOT_TOWER'
  | 'BOUNCE_HOUSE'
  | 'GUN_JENGA'
  | 'CUSTOM'
  | 'ELIMINATION'
  | 'GROUP_EFFORT';

const GAME_MODE_CARDS: Array<{
  id: TopGameModeId;
  title: string;
  subtitle: string;
  accent: string;
  fullWidth?: boolean;
}> = [
  {
    id: 'CLASSIC',
    title: '🪵 Classic',
    subtitle: 'No Power-Ups',
    accent: 'border-stone-400/70 bg-stone-700/35 text-stone-100',
  },
  {
    id: 'STANDARD',
    title: '✨ Standard',
    subtitle: `All ${ALL_POWER_UPS.length} Power-Ups`,
    accent: 'border-amber-400/75 bg-amber-500/20 text-amber-100',
  },
  {
    id: 'SUPER_STACK',
    title: '⚡ Super Stack',
    subtitle: 'Only Super-capable abilities (1:3)',
    accent: 'border-purple-400/85 bg-purple-500/25 text-purple-100',
  },
  {
    id: 'HOT_TOWER',
    title: '🔥 Hot Tower',
    subtitle: 'Every pulled block burns',
    accent: 'border-red-400/80 bg-red-500/20 text-red-100',
  },
  {
    id: 'BOUNCE_HOUSE',
    title: '🏰 Bounce House',
    subtitle: 'Every dropped block turns bouncy',
    accent: 'border-fuchsia-400/80 bg-fuchsia-500/20 text-fuchsia-100',
  },
  {
    id: 'CUSTOM',
    title: '⚙️ Custom',
    subtitle: 'Pick abilities, Supers & rate',
    accent: 'border-cyan-400/80 bg-cyan-500/20 text-cyan-100',
  },
  {
    id: 'ELIMINATION',
    title: '💥 Elimination Tower',
    subtitle: 'Last builder standing wins',
    accent: 'border-orange-400/80 bg-orange-500/20 text-orange-100',
  },
  {
    id: 'GROUP_EFFORT',
    title: '🤝 Group Effort',
    subtitle: 'Co-op turns • Debuff wheel',
    accent: 'border-emerald-400/80 bg-emerald-500/20 text-emerald-100',
  },
  {
    id: 'GUN_JENGA',
    title: '🔫 GunJenga',
    subtitle: 'All-player Standoff every 5 turns • Pick powers / Spin wheel',
    accent: 'border-rose-400/85 bg-rose-500/20 text-rose-100',
    fullWidth: true,
  },
];

const ELIMINATION_SUBMODES: Array<{
  id: 'CLASSIC' | 'STANDARD' | 'SUPER_STACK' | 'GUN_JENGA' | 'CUSTOM';
  title: string;
  subtitle: string;
  accent: string;
}> = [
  {
    id: 'CLASSIC',
    title: '🪵 Classic',
    subtitle: 'No abilities',
    accent: 'border-stone-400/75 bg-stone-700/45 text-stone-100',
  },
  {
    id: 'STANDARD',
    title: '✨ Standard',
    subtitle: 'All abilities',
    accent: 'border-amber-400/80 bg-amber-500/20 text-amber-100',
  },
  {
    id: 'SUPER_STACK',
    title: '⚡ Super Stack',
    subtitle: 'Super-capable only',
    accent: 'border-purple-400/85 bg-purple-500/25 text-purple-100',
  },
  {
    id: 'GUN_JENGA',
    title: '🔫 GunJenga',
    subtitle: 'FFA Standoff every 5 turns',
    accent: 'border-rose-400/85 bg-rose-500/20 text-rose-100',
  },
  {
    id: 'CUSTOM',
    title: '⚙️ Custom',
    subtitle: 'Pick abilities',
    accent: 'border-cyan-400/80 bg-cyan-500/20 text-cyan-100',
  },
];

function GameModePanel({
  rulesMode,
  presetMode,
  customConfig,
  superPowerUpsEnabled,
  editable,
  isLocalMode = false,
  isBotMatch = false,
  onSelectGameMode,
  onChangeCustomConfig,
  onToggleSuperPowerUps,
}: GameModePanelProps) {
  const availableAbilities =
    isLocalMode && !isBotMatch
      ? ALL_POWER_UPS.filter((a) => a !== 'BABY_OIL')
      : ALL_POWER_UPS;
  const visibleEnabledCount = customConfig.enabledPowerUps.filter((a) =>
    availableAbilities.includes(a)
  ).length;

  const isElimination = rulesMode === 'ELIMINATION';
  const activeTopMode: TopGameModeId = isElimination ? 'ELIMINATION' : presetMode;
  const eliminationSubmode: 'CLASSIC' | 'STANDARD' | 'SUPER_STACK' | 'GUN_JENGA' | 'CUSTOM' =
    presetMode === 'CLASSIC' ||
    presetMode === 'SUPER_STACK' ||
    presetMode === 'GUN_JENGA' ||
    presetMode === 'CUSTOM'
      ? presetMode
      : 'STANDARD';

  const handleTopModeClick = (id: TopGameModeId) => {
    if (!editable) return;
    if (id === 'ELIMINATION') {
      const nextSub =
        presetMode === 'CLASSIC' ||
        presetMode === 'STANDARD' ||
        presetMode === 'SUPER_STACK' ||
        presetMode === 'GUN_JENGA' ||
        presetMode === 'CUSTOM'
          ? presetMode
          : 'STANDARD';
      onSelectGameMode('ELIMINATION', nextSub);
      return;
    }
    onSelectGameMode('CLASSIC', id);
  };

  const toggleAbility = (ability: PowerUpType) => {
    if (!editable) return;
    const exists = customConfig.enabledPowerUps.includes(ability);
    const nextEnabled = exists
      ? customConfig.enabledPowerUps.filter((a) => a !== ability)
      : [...customConfig.enabledPowerUps, ability];
    onChangeCustomConfig({ ...customConfig, enabledPowerUps: nextEnabled });
  };

  const spawnPct = Math.round((customConfig.spawnRate ?? 0.45) * 100);
  const customSupersEnabled = customConfig.superPowerUpsEnabled !== false;
  const customSuperChancePct = Math.round(
    (customConfig.superUpgradeChance ?? SUPER_UPGRADE_CHANCE) * 100
  );

  return (
    <div className="space-y-2.5 rounded-xl border border-stone-800 bg-stone-950/60 p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
          <Sliders className="h-3.5 w-3.5 text-amber-400" />
          Game Mode
        </div>
        {!editable && (
          <span className="text-[10px] font-medium text-stone-500">Host controls mode</span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {GAME_MODE_CARDS.map((card) => {
          const active = activeTopMode === card.id;
          return (
            <button
              key={card.id}
              type="button"
              disabled={!editable}
              onClick={() => handleTopModeClick(card.id)}
              className={`rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                card.fullWidth ? 'col-span-2 ' : ''
              }${
                active
                  ? card.accent
                  : 'border-stone-800 bg-stone-900/70 text-stone-400 hover:text-stone-200'
              } ${!editable ? 'cursor-default' : ''}`}
            >
              <div className="font-bold">{card.title}</div>
              <div className="text-[10px] opacity-80">
                {card.id === 'STANDARD'
                  ? `All ${availableAbilities.length} Power-Ups`
                  : card.subtitle}
              </div>
            </button>
          );
        })}
      </div>

      {isElimination && (
        <div className="space-y-2 rounded-xl border border-orange-500/35 bg-orange-950/25 p-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-bold text-orange-200">
              <Flame className="h-3.5 w-3.5 text-orange-400" />
              Elimination Tower Rules
            </span>
            <span className="text-[10px] text-orange-200/70">
              Collapse eliminates 1 &amp; restores tower
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {ELIMINATION_SUBMODES.map((sub) => {
              const active = eliminationSubmode === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  disabled={!editable}
                  onClick={() => onSelectGameMode('ELIMINATION', sub.id)}
                  className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition ${
                    active
                      ? sub.accent
                      : 'border-stone-800 bg-stone-900/75 text-stone-400 hover:text-stone-200'
                  } ${!editable ? 'cursor-default' : ''}`}
                >
                  <div className="font-bold">{sub.title}</div>
                  <div className="text-[9.5px] opacity-80">{sub.subtitle}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {presetMode === 'STANDARD' && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-purple-500/35 bg-purple-950/30 px-3 py-2">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-200">
              <span>★ Super Power-Ups</span>
              <span className="rounded bg-purple-500/25 px-1.5 py-0.5 text-[9.5px] font-bold text-purple-200">
                1:3 Chance
              </span>
            </div>
            <div className="text-[10px] text-purple-200/70">
              Base abilities can upgrade into stronger purple Super forms
            </div>
          </div>
          <button
            type="button"
            disabled={!editable}
            onClick={() => onToggleSuperPowerUps(!superPowerUpsEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition ${
              superPowerUpsEnabled
                ? 'border-purple-400/80 bg-purple-500/80'
                : 'border-stone-700 bg-stone-800'
            } ${!editable ? 'cursor-default opacity-75' : 'cursor-pointer hover:brightness-110'}`}
            aria-pressed={superPowerUpsEnabled}
            title={superPowerUpsEnabled ? 'Disable Super Power-Ups' : 'Enable Super Power-Ups'}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                superPowerUpsEnabled ? 'translate-x-5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      )}

      {presetMode === 'GUN_JENGA' && (
        <div className="rounded-xl border border-rose-400/45 bg-gradient-to-br from-rose-950/55 to-amber-950/30 px-3 py-2.5 text-[11px] text-rose-100/90">
          <div className="flex items-center justify-between">
            <span className="font-bold text-rose-200">🔫 GunJenga Rules</span>
            <span className="rounded bg-rose-500/30 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-100">
              Every 5 Turns
            </span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-rose-100/80">
            No mystery power-up blocks spawn on the tower. Every 5 turns, <strong className="text-white">every player</strong> drops into an all-out revolver Standoff! The last survivor picks <strong className="text-amber-200">any power-up</strong> (or upgrades their held ability to <strong className="text-purple-200">SUPER</strong>), while every loser spins the <strong className="text-rose-200">Punishment Wheel</strong>!
          </p>
        </div>
      )}

      {presetMode === 'SUPER_STACK' && (
        <div className="rounded-xl border border-purple-400/45 bg-gradient-to-br from-purple-950/55 to-fuchsia-950/30 px-3 py-2.5 text-[11px] text-purple-100/90">
          <div className="flex items-center justify-between">
            <span className="font-bold text-purple-200">⚡ Super Stack Pool</span>
            <span className="rounded bg-purple-500/30 px-1.5 py-0.5 text-[9.5px] font-bold text-purple-100">
              1:3 Super Upgrade
            </span>
          </div>
          <p className="mt-1 text-[10px] text-purple-200/75">
            Only abilities with Super versions can spawn — base abilities remain active with a 1:3 chance to turn Super:
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {SUPER_STACK_POWER_UPS.map((basePw) => {
              const superPw = SUPER_UPGRADE_MAP[basePw];
              const baseMeta = POWER_UP_META[basePw];
              const superMeta = superPw ? POWER_UP_META[superPw] : null;
              return (
                <span
                  key={basePw}
                  className="inline-flex items-center gap-1 rounded-md border border-purple-400/35 bg-purple-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-purple-100"
                >
                  {baseMeta.name}
                  {superMeta ? <span className="text-fuchsia-300">→ {superMeta.name}</span> : null}
                </span>
              );
            })}
          </div>
        </div>
      )}

      {!isElimination && presetMode === 'GROUP_EFFORT' && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/35 px-3 py-2 text-[11px] leading-relaxed text-emerald-100/90">
          <div className="font-bold text-emerald-300">Co-op Survival Rules</div>
          <ul className="mt-1 space-y-0.5 text-[10.5px] text-emerald-100/80">
            <li>• Everyone plays at once — stack all teammates&apos; blocks to settle &amp; advance the round.</li>
            <li>• Each player spins a random debuff wheel: 🧊 Ice, 🔥 Burning Hand, ⚓ Lead, 🧴 Superglue, 👻 Mirage, 🏰 Bouncy Castle, 🕊️ Pigeon, or 🛢️ Baby Oil.</li>
            <li>• Mystery <span className="font-bold text-amber-300">?</span> blocks drop helpful co-op power-ups (🔒 Easy Extract, ⚡ Blink Place, 🖐️ Piece on Hand, 📡 Team Loosest Ping).</li>
            <li>• If any player fails or topples the tower, everyone loses — chase the highest tower &amp; rounds survived!</li>
          </ul>
        </div>
      )}

      {presetMode === 'CUSTOM' && (
        <div className="space-y-2.5 rounded-xl border border-cyan-500/25 bg-stone-900/80 p-2.5">
          {/* Super Power-Ups Toggle & Upgrade Chance Slider inside Custom Menu */}
          <div className="space-y-2 rounded-lg border border-purple-500/35 bg-purple-950/35 px-2.5 py-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-200">
                  <span>★ Super Power-Ups</span>
                  {customSupersEnabled && (
                    <span className="rounded bg-purple-500/30 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-purple-100">
                      {customSuperChancePct === 33 ? '33% (1:3)' : `${customSuperChancePct}%`}
                    </span>
                  )}
                </div>
                <div className="text-[9.5px] text-purple-200/70">
                  Allow enabled ★ abilities to upgrade into Super forms
                </div>
              </div>
              <button
                type="button"
                disabled={!editable}
                onClick={() =>
                  onChangeCustomConfig({
                    ...customConfig,
                    superPowerUpsEnabled: !customSupersEnabled,
                  })
                }
                className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full border transition ${
                  customSupersEnabled
                    ? 'border-purple-400/80 bg-purple-500/80'
                    : 'border-stone-700 bg-stone-800'
                } ${!editable ? 'cursor-default opacity-75' : 'cursor-pointer hover:brightness-110'}`}
                aria-pressed={customSupersEnabled}
                title={customSupersEnabled ? 'Disable Super Power-Ups' : 'Enable Super Power-Ups'}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition ${
                    customSupersEnabled ? 'translate-x-5' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {customSupersEnabled && (
              <div className="border-t border-purple-500/20 pt-1.5">
                <div className="mb-1 flex items-center justify-between text-[10.5px]">
                  <span className="font-semibold text-purple-200/90">
                    Super Upgrade Chance (when pulling base ★)
                  </span>
                  <span className="rounded bg-purple-900/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-fuchsia-200">
                    {customSuperChancePct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={100}
                  step={1}
                  disabled={!editable}
                  value={Math.max(5, Math.min(100, customSuperChancePct || 33))}
                  onChange={(e) =>
                    onChangeCustomConfig({
                      ...customConfig,
                      superUpgradeChance: Number(e.target.value) / 100,
                    })
                  }
                  className="h-1.5 w-full cursor-pointer accent-purple-400 disabled:cursor-default disabled:opacity-60"
                />
              </div>
            )}
          </div>

          {/* Spawn Rate Slider */}
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-stone-300">
                Power-Up Block Spawn Rate
              </span>
              <span className="rounded bg-cyan-950/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200">
                {spawnPct}% / turn
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={!editable}
              value={spawnPct}
              onChange={(e) =>
                onChangeCustomConfig({
                  ...customConfig,
                  spawnRate: Number(e.target.value) / 100,
                })
              }
              className="h-1.5 w-full cursor-pointer accent-cyan-400 disabled:cursor-default disabled:opacity-60"
            />
          </div>

          {/* Active Abilities Grid */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-semibold text-stone-300">
                Active Abilities ({visibleEnabledCount}/{availableAbilities.length})
              </span>
              {editable && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeCustomConfig({
                        ...customConfig,
                        enabledPowerUps: [...availableAbilities],
                      })
                    }
                    className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-300 hover:bg-stone-700"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeCustomConfig({
                        ...customConfig,
                        enabledPowerUps: [],
                      })
                    }
                    className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-semibold text-stone-400 hover:bg-stone-700"
                  >
                    None
                  </button>
                </div>
              )}
            </div>

            <div className="jenga-scroll grid max-h-36 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
              {availableAbilities.map((ability) => {
                const meta = POWER_UP_META[ability];
                const enabled = customConfig.enabledPowerUps.includes(ability);
                return (
                  <button
                    key={ability}
                    type="button"
                    disabled={!editable}
                    onClick={() => toggleAbility(ability)}
                    title={meta.highRiskWarning || meta.description}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition ${
                      enabled
                        ? 'border-emerald-400/50 bg-emerald-950/40 text-stone-100'
                        : 'border-stone-800 bg-stone-950/60 text-stone-500 opacity-65'
                    } ${!editable ? 'cursor-default' : 'hover:brightness-110'}`}
                  >
                    <img
                      src={meta.iconPath}
                      alt={meta.name}
                      className="h-5 w-5 shrink-0 rounded object-cover"
                    />
                    <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
                      {meta.name}
                    </span>
                    {SUPER_UPGRADE_MAP[ability] && (
                      <span
                        title={`Has Super version: ${POWER_UP_META[SUPER_UPGRADE_MAP[ability]!].name}`}
                        className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-black ${
                          customSupersEnabled
                            ? 'bg-purple-500/35 text-purple-200'
                            : 'bg-stone-800 text-stone-500'
                        }`}
                      >
                        ★
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface LobbyProps {
  roomState: RoomState | null;
  mySocketId: string | null;
  connected: boolean;
  supabaseConfig: SupabaseConfig;
  initialRoomCode: string;
  errorMessage: string | null;
  serverRequiredUpdate: { minVersion: string; currentVersion: string } | null;
  muted: boolean;
  standoffSensitivity: number;
  onChangeStandoffSensitivity: (val: number) => void;
  onToggleMute: () => void;
  onSaveSupabaseConfig: (url: string, anonKey: string) => void;
  onSetOnlineGameMode: (rulesMode: GameRulesMode, presetMode: GamePresetMode) => void;
  onSetOnlineCustomConfig: (customConfig: CustomGameConfig) => void;
  onSetOnlineSuperPowerUpsEnabled: (enabled: boolean) => void;
  onCreateOnlineRoom: (playerName: string) => void;
  onJoinOnlineRoom: (roomId: string, playerName: string) => void;
  onAddOnlineBot?: (difficulty: BotDifficulty) => void;
  onRemoveOnlineBot?: (botId: string) => void;
  onStartOnlineGame: () => void;
  onStartLocalGame: (
    playerNames: string[],
    rulesMode: GameRulesMode,
    presetMode: GamePresetMode,
    customConfig: CustomGameConfig,
    superPowerUpsEnabled: boolean,
    botOpponents?: BotDifficulty[] | null
  ) => void;
  onStartSelfPlayTraining?: (config: SelfPlayTrainingConfig) => void;
  initialOpenTrainingLab?: boolean;
  onLeaveOnlineRoom: () => void;
  onClearError: () => void;
  onOpenSettings?: (tab?: 'GENERAL' | 'AUDIO' | 'REPLAYS' | 'CONNECTION') => void;
}

export function Lobby({
  roomState,
  mySocketId,
  connected,
  supabaseConfig,
  initialRoomCode,
  errorMessage,
  serverRequiredUpdate,
  muted,
  standoffSensitivity,
  onChangeStandoffSensitivity,
  onToggleMute,
  onSaveSupabaseConfig,
  onSetOnlineGameMode,
  onSetOnlineCustomConfig,
  onSetOnlineSuperPowerUpsEnabled,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onAddOnlineBot,
  onRemoveOnlineBot,
  onStartOnlineGame,
  onStartLocalGame,
  onStartSelfPlayTraining,
  initialOpenTrainingLab = false,
  onLeaveOnlineRoom,
  onClearError,
  onOpenSettings,
}: LobbyProps) {
  const [tab, setTab] = useState<'ONLINE' | 'LOCAL'>('ONLINE');
  const [showSensConfig, setShowSensConfig] = useState(false);
  const [playerName, setPlayerName] = useState('Builder');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [urlDraft, setUrlDraft] = useState(supabaseConfig.url);
  const [keyDraft, setKeyDraft] = useState(supabaseConfig.anonKey);
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [localRulesMode, setLocalRulesMode] = useState<GameRulesMode>('CLASSIC');
  const [localPresetMode, setLocalPresetMode] = useState<GamePresetMode>('STANDARD');
  const [localSuperPowerUpsEnabled, setLocalSuperPowerUpsEnabled] = useState<boolean>(true);
  const [localCustomConfig, setLocalCustomConfig] = useState<CustomGameConfig>(() =>
    createDefaultCustomConfig()
  );
  const [localPlayers, setLocalPlayers] = useState<string[]>(['Player 1', 'Player 2']);
  const [localPlayStyle, setLocalPlayStyle] = useState<'BOT' | 'PASS_AND_PLAY'>('BOT');
  const [localBotOpponents, setLocalBotOpponents] = useState<BotDifficulty[]>(['NORMAL']);
  const [onlineBotDifficulty, setOnlineBotDifficulty] = useState<BotDifficulty>('NORMAL');
  const [aiSummary, setAiSummary] = useState<AiLearningSummary>(() => getAiLearningSummary());
  const [showCodePrompt, setShowCodePrompt] = useState(false);
  const [codeDraft, setCodeDraft] = useState('');
  const [codeError, setCodeError] = useState(false);
  const [trainingLabOpen, setTrainingLabOpen] = useState<boolean>(initialOpenTrainingLab);
  const [aiLabTab, setAiLabTab] = useState<'SELF_PLAY' | 'MODELS'>('SELF_PLAY');
  const [aiOtaState, setAiOtaState] = useState<{
    status: 'idle' | 'updating' | 'updated';
    percent: number;
    stage: string;
    fromGen?: number;
    toGen?: number;
    label?: string;
  }>({ status: 'idle', percent: 0, stage: '' });
  const aiOtaCheckingRef = useRef<boolean>(false);

  // AI Lab Model Manager & Live Distribution state
  const [savedModelsList, setSavedModelsList] = useState<SavedAiModelSnapshot[]>([]);
  const [liveGlobalModelId, setLiveGlobalModelId] = useState<string | null>(null);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [modelsCloudAvailable, setModelsCloudAvailable] = useState<boolean>(true);
  const [loadingModelsList, setLoadingModelsList] = useState<boolean>(false);
  const [patchLabelDraft, setPatchLabelDraft] = useState<string>('');
  const [patchNotesDraft, setPatchNotesDraft] = useState<string>('');
  const [patchPublishLive, setPatchPublishLive] = useState<boolean>(true);
  const [patchFocus, setPatchFocus] = useState<AiTrainingFocus>('BALANCED');
  const [patchDataScope, setPatchDataScope] = useState<AiDataScope>('LATEST_GEN');
  const [patchingAi, setPatchingAi] = useState<boolean>(false);
  const [patchProgress, setPatchProgress] = useState<{ pct: number; stage: string }>({
    pct: 0,
    stage: '',
  });
  const [lastPatchResult, setLastPatchResult] = useState<AiPatchResult | null>(null);
  const [modelActionStatus, setModelActionStatus] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [busyModelAction, setBusyModelAction] = useState<boolean>(false);

  const [selfPlayConfig, setSelfPlayConfig] = useState<SelfPlayTrainingConfig>({
    botCount: 2,
    difficultyMode: 'HARD_VS_HARD',
    presetMode: 'STANDARD',
    rulesMode: 'CLASSIC',
    superPowerUpsEnabled: true,
    speedMultiplier: 2,
    targetMatches: 0,
    rotateModes: false,
    autoPatchOnFinish: true,
  });
  const keySeqBufferRef = useRef<string>('');

  useEffect(() => {
    if (initialOpenTrainingLab) {
      setTrainingLabOpen(true);
    }
  }, [initialOpenTrainingLab]);

  // Secret keyboard code listener ("TRAINAI") anywhere on the Lobby screen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key.length !== 1 || !/[a-zA-Z0-9]/.test(e.key)) return;
      keySeqBufferRef.current = (keySeqBufferRef.current + e.key.toUpperCase()).slice(-12);
      if (keySeqBufferRef.current.endsWith(SECRET_AI_LAB_CODE)) {
        keySeqBufferRef.current = '';
        setShowCodePrompt(false);
        setCodeError(false);
        setTrainingLabOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSubmitSecretCode = () => {
    if (codeDraft.trim().toUpperCase() === SECRET_AI_LAB_CODE) {
      setCodeDraft('');
      setCodeError(false);
      setShowCodePrompt(false);
      setTrainingLabOpen(true);
    } else {
      setCodeError(true);
    }
  };

  useEffect(() => {
    setAiSummary(getAiLearningSummary());
    return subscribeAiLearning(() => {
      setAiSummary(getAiLearningSummary());
    });
  }, []);

  const refreshAiModelsRegistry = useCallback(async (showPruneNotice = false) => {
    setLoadingModelsList(true);
    try {
      const res = await listAllSavedAndCloudModels();
      setSavedModelsList(res.models);
      setLiveGlobalModelId(res.activeGlobalId);
      setModelsCloudAvailable(res.cloudAvailable);
      setSelectedModelId((prev) => {
        if (prev && res.models.some((m) => m.id === prev)) return prev;
        return res.activeGlobalId ?? res.models[0]?.id ?? '';
      });
      if (showPruneNotice && res.cloudAvailable) {
        setModelActionStatus({
          kind: 'ok',
          text:
            res.prunedLocalCount > 0
              ? `🔄 Synced with cloud — removed ${res.prunedLocalCount} old local model${res.prunedLocalCount === 1 ? '' : 's'} not in Supabase.`
              : '🔄 Synced cleanly with Supabase cloud models.',
        });
      }
    } finally {
      setLoadingModelsList(false);
    }
  }, []);

  useEffect(() => {
    if (trainingLabOpen) {
      void refreshAiModelsRegistry();
    }
  }, [trainingLabOpen, refreshAiModelsRegistry]);

  // Automatic live OTA AI-only update check whenever the user enters "Local / Bot Match"
  const triggerLiveAiOtaCheck = useCallback(async () => {
    if (aiOtaCheckingRef.current) return;
    aiOtaCheckingRef.current = true;
    let showedBar = false;
    try {
      const res = await checkAndInstallLiveAiUpdate((pct, stage) => {
        if (pct >= 30) {
          showedBar = true;
          setAiOtaState({ status: 'updating', percent: pct, stage });
        }
      });
      if (res.status === 'updated') {
        setAiOtaState({
          status: 'updated',
          percent: 100,
          stage: `AI Brain Gen #${res.toGen} active immediately — no restart needed!`,
          fromGen: res.fromGen,
          toGen: res.toGen,
          label: res.label,
        });
      } else if (showedBar) {
        setAiOtaState({ status: 'idle', percent: 0, stage: '' });
      }
    } finally {
      aiOtaCheckingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (tab === 'LOCAL') {
      void triggerLiveAiOtaCheck();
    }
  }, [tab, triggerLiveAiOtaCheck]);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [copyFallbackHint, setCopyFallbackHint] = useState(false);
  const [appVersion, setAppVersion] = useState(APP_VERSION);
  const [checkingUpdate, setCheckingUpdate] = useState(true);
  const [checkingOnlineUpdate, setCheckingOnlineUpdate] = useState(false);
  const [recheckingUpdate, setRecheckingUpdate] = useState(false);
  const [recheckStatusMessage, setRecheckStatusMessage] = useState<string | null>(null);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [customTargetRelease, setCustomTargetRelease] =
    useState<SpecificVersionReleaseInfo | null>(null);
  const [serverVersionCheck, setServerVersionCheck] = useState<{
    allowed: boolean;
    minVersion: string;
    currentVersion: string;
    serverKnown: boolean;
  } | null>(null);
  const [offlineDismissedUpdate, setOfflineDismissedUpdate] = useState(false);
  const [updatingNow, setUpdatingNow] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [showPatchNotes, setShowPatchNotes] = useState(true);
  const inviteInputRef = useRef<HTMLInputElement | null>(null);

  const isCustomServer = Boolean(supabaseConfig.isCustomServer);

  useEffect(() => {
    setUrlDraft(supabaseConfig.url);
    setKeyDraft(supabaseConfig.anonKey);
  }, [supabaseConfig.url, supabaseConfig.anonKey]);

  useEffect(() => {
    let active = true;
    void getCurrentAppVersion().then((v) => {
      if (active) setAppVersion(v);
    });

    const unsub = subscribeUpdateEvents(
      (pct) => {
        if (active) setUpdateProgress(pct);
      },
      (msg) => {
        if (active) {
          setUpdatingNow(false);
          setUpdateError(msg);
        }
      }
    );

    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Default server: checks latest GitHub release against Supabase's min_client_version.
  // Custom / test server: skips default update checks, checks ONLY the custom server's installed
  // version in Supabase, and if our client differs (older OR newer), searches GitHub for that exact
  // version so the user can upgrade/downgrade directly (or install manually if not on GitHub).
  useEffect(() => {
    let active = true;
    setRecheckStatusMessage(null);
    setUpdateError(null);
    setOfflineDismissedUpdate(false);

    if (isCustomServer) {
      setUpdateInfo(null);
      setCustomTargetRelease(null);
      setCheckingUpdate(true);
      void supabaseMultiplayer.checkServerVersion().then(async (serverCheck) => {
        if (!active) return;
        setServerVersionCheck(serverCheck);
        if (
          serverCheck.serverKnown &&
          compareSemver(serverCheck.currentVersion, serverCheck.minVersion) !== 0
        ) {
          const exactRel = await findReleaseForVersion(serverCheck.minVersion);
          if (!active) return;
          setCustomTargetRelease(exactRel);
        } else {
          setCustomTargetRelease(null);
        }
        setCheckingUpdate(false);
      });
      return () => {
        active = false;
      };
    }

    setCustomTargetRelease(null);
    setCheckingUpdate(true);
    void Promise.all([
      checkForAppUpdate(),
      supabaseMultiplayer.checkServerVersion(),
    ]).then(([info, serverCheck]) => {
      if (!active) return;
      setUpdateInfo(info);
      setServerVersionCheck(serverCheck);
      setCheckingUpdate(false);
    });

    return () => {
      active = false;
    };
  }, [isCustomServer, supabaseConfig.url, supabaseConfig.anonKey]);

  useEffect(() => {
    if (!serverRequiredUpdate || isCustomServer) return;
    let active = true;
    setOfflineDismissedUpdate(false);
    setTab('LOCAL');
    void checkForAppUpdate().then((info) => {
      if (!active) return;
      setUpdateInfo(info);
      setServerVersionCheck({
        allowed: false,
        minVersion: serverRequiredUpdate.minVersion,
        currentVersion: serverRequiredUpdate.currentVersion || info.currentVersion,
        serverKnown: true,
      });
    });
    return () => {
      active = false;
    };
  }, [serverRequiredUpdate, isCustomServer]);

  // Evaluate version gate:
  // - Default server: only show a GitHub update if GitHub's downloadable version matches Supabase's version;
  //   otherwise if Supabase requires a newer version not yet on GitHub, show "Servers Offline".
  // - Custom / test server: compare client version against custom Supabase version (exact match required);
  //   if mismatched, offer Upgrade/Downgrade from GitHub if found, or prompt manual installation.
  const effectiveServerMin =
    (serverVersionCheck?.serverKnown ? serverVersionCheck.minVersion : null) ??
    (!isCustomServer ? serverRequiredUpdate?.minVersion ?? null : null);
  const effectiveCurrentVer =
    serverVersionCheck?.currentVersion ||
    (!isCustomServer ? serverRequiredUpdate?.currentVersion : null) ||
    updateInfo?.currentVersion ||
    appVersion;

  const customVersionCmp =
    isCustomServer && effectiveServerMin
      ? compareSemver(effectiveCurrentVer, effectiveServerMin)
      : 0;
  const isCustomServerMismatch = Boolean(
    isCustomServer && effectiveServerMin && customVersionCmp !== 0
  );
  const isCustomDowngrade = isCustomServerMismatch && customVersionCmp > 0;
  const isCustomReleaseOnGithub = Boolean(
    isCustomServerMismatch &&
      customTargetRelease &&
      customTargetRelease.found &&
      customTargetRelease.downloadUrl &&
      effectiveServerMin &&
      compareSemver(customTargetRelease.version, effectiveServerMin) === 0
  );

  const serverBlocksClient = Boolean(
    !isCustomServer &&
      effectiveServerMin &&
      (serverVersionCheck?.allowed === false ||
        Boolean(serverRequiredUpdate) ||
        compareSemver(effectiveServerMin, effectiveCurrentVer) > 0)
  );
  const githubVersion = updateInfo?.latestVersion ?? '';
  const githubMatchesServer = Boolean(
    effectiveServerMin &&
      githubVersion &&
      compareSemver(githubVersion, effectiveServerMin) === 0
  );
  const isGithubUpdateReady = Boolean(
    serverBlocksClient && githubMatchesServer && updateInfo?.updateAvailable
  );
  const isServerOfflinePendingUpdate = Boolean(serverBlocksClient && !isGithubUpdateReady);
  const hasUpdateGate = isCustomServer
    ? isCustomServerMismatch
    : isGithubUpdateReady || isServerOfflinePendingUpdate;

  const effectiveUpdateInfo: AppUpdateInfo | null = isCustomServerMismatch
    ? {
        updateAvailable: isCustomReleaseOnGithub,
        currentVersion: effectiveCurrentVer,
        latestVersion: effectiveServerMin || effectiveCurrentVer,
        downloadUrl: isCustomReleaseOnGithub ? customTargetRelease?.downloadUrl ?? null : null,
        releaseNotes: isCustomReleaseOnGithub ? customTargetRelease?.releaseNotes ?? '' : '',
        patchNotes:
          isCustomReleaseOnGithub && customTargetRelease
            ? [
                {
                  version: customTargetRelease.version,
                  title: `v${customTargetRelease.version}`,
                  publishedAt: '',
                  body: customTargetRelease.releaseNotes,
                  url: customTargetRelease.releasePageUrl,
                },
              ]
            : [],
        releasePageUrl: customTargetRelease?.releasePageUrl ?? GITHUB_RELEASES_PAGE,
        canSelfUpdate: Boolean(isCustomReleaseOnGithub && customTargetRelease?.canSelfUpdate),
      }
    : hasUpdateGate
      ? {
          updateAvailable: isGithubUpdateReady,
          currentVersion: effectiveCurrentVer,
          latestVersion: effectiveServerMin || githubVersion || effectiveCurrentVer,
          downloadUrl: isGithubUpdateReady ? updateInfo?.downloadUrl ?? null : null,
          releaseNotes: isGithubUpdateReady ? updateInfo?.releaseNotes ?? '' : '',
          patchNotes: isGithubUpdateReady ? updateInfo?.patchNotes : [],
          releasePageUrl: updateInfo?.releasePageUrl ?? GITHUB_RELEASES_PAGE,
          canSelfUpdate: Boolean(isGithubUpdateReady && updateInfo?.canSelfUpdate),
        }
      : updateInfo;

  const hasUpdateAvailable = hasUpdateGate;

  const resolvedPatchNotes: ReleasePatchNote[] = (() => {
    if (!effectiveUpdateInfo || (!isGithubUpdateReady && !isCustomReleaseOnGithub)) return [];
    if (effectiveUpdateInfo.patchNotes && effectiveUpdateInfo.patchNotes.length > 0) {
      return effectiveUpdateInfo.patchNotes;
    }
    return [
      {
        version: effectiveUpdateInfo.latestVersion,
        title: `v${effectiveUpdateInfo.latestVersion}`,
        publishedAt: '',
        body: effectiveUpdateInfo.releaseNotes || '',
        url: effectiveUpdateInfo.releasePageUrl || GITHUB_RELEASES_PAGE,
      },
    ];
  })();

  const handleRecheckForUpdate = async () => {
    if (recheckingUpdate) return;
    setRecheckingUpdate(true);
    setRecheckStatusMessage(null);
    setUpdateError(null);
    try {
      if (isCustomServer) {
        const serverCheck = await supabaseMultiplayer.checkServerVersion();
        setServerVersionCheck(serverCheck);
        if (
          serverCheck.serverKnown &&
          compareSemver(serverCheck.currentVersion, serverCheck.minVersion) !== 0
        ) {
          const exactRel = await findReleaseForVersion(serverCheck.minVersion);
          setCustomTargetRelease(exactRel);
          if (!exactRel.found) {
            const timeStr = new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
            setRecheckStatusMessage(
              `Checked at ${timeStr} — v${serverCheck.minVersion} was not found on GitHub Releases.`
            );
          }
        } else {
          setCustomTargetRelease(null);
          setOfflineDismissedUpdate(false);
        }
        return;
      }

      const [info, serverCheck] = await Promise.all([
        checkForAppUpdate(),
        supabaseMultiplayer.checkServerVersion(),
      ]);
      setUpdateInfo(info);
      setServerVersionCheck(serverCheck);
      const targetMin = serverCheck.serverKnown
        ? serverCheck.minVersion
        : serverRequiredUpdate?.minVersion ?? null;
      const stillBlocked = Boolean(
        targetMin &&
          (!serverCheck.allowed || compareSemver(targetMin, serverCheck.currentVersion) > 0)
      );
      const matchesNow = Boolean(
        targetMin &&
          info.updateAvailable &&
          compareSemver(info.latestVersion, targetMin) === 0
      );
      if (stillBlocked && !matchesNow) {
        const timeStr = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setRecheckStatusMessage(
          `Checked at ${timeStr} — v${targetMin} is not on GitHub yet. Please check again shortly.`
        );
      } else if (!stillBlocked) {
        setOfflineDismissedUpdate(false);
      }
    } finally {
      setRecheckingUpdate(false);
    }
  };

  const handleStartUpdate = async () => {
    if (!effectiveUpdateInfo) return;
    if (isServerOfflinePendingUpdate || (isCustomServerMismatch && !isCustomReleaseOnGithub)) {
      setOfflineDismissedUpdate(false);
      await handleRecheckForUpdate();
      return;
    }
    setOfflineDismissedUpdate(false);
    setUpdateError(null);
    if (!effectiveUpdateInfo.downloadUrl) {
      await startAppSelfUpdate(null, effectiveUpdateInfo.releasePageUrl);
      return;
    }
    setUpdatingNow(true);
    setUpdateProgress(0);
    try {
      await startAppSelfUpdate(
        effectiveUpdateInfo.downloadUrl,
        effectiveUpdateInfo.releasePageUrl
      );
    } catch (err) {
      setUpdatingNow(false);
      setUpdateError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handlePlayOffline = () => {
    setOfflineDismissedUpdate(true);
    setTab('LOCAL');
  };

  const verifyUpToDateForOnline = async (): Promise<boolean> => {
    if (hasUpdateAvailable) {
      setOfflineDismissedUpdate(false);
      setTab('LOCAL');
      return false;
    }
    setCheckingOnlineUpdate(true);
    try {
      if (isCustomServer) {
        const serverCheck = await supabaseMultiplayer.checkServerVersion();
        setServerVersionCheck(serverCheck);
        if (
          serverCheck.serverKnown &&
          compareSemver(serverCheck.currentVersion, serverCheck.minVersion) !== 0
        ) {
          const exactRel = await findReleaseForVersion(serverCheck.minVersion);
          setCustomTargetRelease(exactRel);
          setOfflineDismissedUpdate(false);
          setTab('LOCAL');
          return false;
        }
        setCustomTargetRelease(null);
        return true;
      }

      const [info, serverCheck] = await Promise.all([
        checkForAppUpdate(),
        supabaseMultiplayer.checkServerVersion(),
      ]);
      setUpdateInfo(info);
      setServerVersionCheck(serverCheck);
      const needsUpdate =
        serverCheck.serverKnown &&
        (!serverCheck.allowed ||
          compareSemver(serverCheck.minVersion, serverCheck.currentVersion) > 0);
      if (needsUpdate) {
        setOfflineDismissedUpdate(false);
        setTab('LOCAL');
        return false;
      }
      return true;
    } finally {
      setCheckingOnlineUpdate(false);
    }
  };

  const handleCreateOnlineWithCheck = async () => {
    if (checkingOnlineUpdate) return;
    const ok = await verifyUpToDateForOnline();
    if (!ok) return;
    onCreateOnlineRoom(playerName);
  };

  const handleJoinOnlineWithCheck = async () => {
    if (checkingOnlineUpdate || joinCode.trim().length < 4) return;
    const ok = await verifyUpToDateForOnline();
    if (!ok) return;
    onJoinOnlineRoom(joinCode, playerName);
  };

  const isHost = Boolean(
    roomState && mySocketId && roomState.players.find((p) => p.id === mySocketId)?.isHost
  );

  const isWebHttp =
    typeof window !== 'undefined' && window.location.protocol.startsWith('http');

  const inviteUrl = roomState
    ? isWebHttp
      ? `${window.location.origin}${window.location.pathname}?room=${roomState.roomId}`
      : roomState.roomId
    : '';

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    const ok = await copyToClipboard(inviteUrl);
    if (ok) {
      setCopyFallbackHint(false);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } else {
      inviteInputRef.current?.focus();
      inviteInputRef.current?.select();
      setCopyFallbackHint(true);
      window.setTimeout(() => setCopyFallbackHint(false), 3000);
    }
  };

  const handleAddLocalPlayer = () => {
    if (localPlayers.length >= 6) return;
    setLocalPlayers([...localPlayers, `Player ${localPlayers.length + 1}`]);
  };

  const handleSelectLocalRulesMode = (nextMode: GameRulesMode) => {
    setLocalRulesMode(nextMode);
    if (nextMode === 'ELIMINATION' && localPlayers.length < 3) {
      const next = [...localPlayers];
      while (next.length < 3) {
        next.push(`Player ${next.length + 1}`);
      }
      setLocalPlayers(next);
    }
  };

  const handleRemoveLocalPlayer = (index: number) => {
    if (localPlayers.length <= 1) return;
    setLocalPlayers(localPlayers.filter((_, i) => i !== index));
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-sm">
      <div className="jenga-scroll max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-amber-500/25 bg-stone-900/95 shadow-2xl shadow-black/70">
        {/* Header */}
        <div className="border-b border-stone-800 bg-gradient-to-r from-amber-950/60 via-stone-900 to-stone-900 px-6 py-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <div className="relative flex items-center gap-2">
                  <h1 className="text-xl font-bold tracking-tight text-amber-50">
                    TIMBER STACK
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCodePrompt((v) => !v);
                      setCodeError(false);
                    }}
                    className="rounded-md bg-stone-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300/90 transition hover:bg-stone-700"
                    title="Version"
                  >
                    v{appVersion}
                  </button>
                  {showCodePrompt && (
                    <div className="absolute left-0 top-7 z-50 w-56 rounded-xl border border-stone-700 bg-stone-950/95 p-2.5 shadow-2xl backdrop-blur-md">
                      <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                        Access Code
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="password"
                          autoFocus
                          value={codeDraft}
                          onChange={(e) => {
                            setCodeDraft(e.target.value);
                            setCodeError(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSubmitSecretCode();
                            if (e.key === 'Escape') setShowCodePrompt(false);
                          }}
                          placeholder="Enter code..."
                          className="w-full rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 font-mono text-xs text-stone-100 outline-none focus:border-cyan-400"
                        />
                        <button
                          type="button"
                          onClick={handleSubmitSecretCode}
                          className="rounded-lg bg-cyan-500/25 px-2.5 py-1 text-[11px] font-bold text-cyan-200 ring-1 ring-cyan-400/40 hover:bg-cyan-500/35"
                        >
                          Go
                        </button>
                      </div>
                      {codeError && (
                        <div className="mt-1 text-[10px] text-rose-400">Invalid code</div>
                      )}
                    </div>
                  )}
                </div>
                <p className="text-xs text-amber-200/70">
                  3D Physics Multiplayer Jenga
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {onOpenSettings && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenSettings('REPLAYS')}
                    title="Watch & Manage Replays"
                    className="flex h-7 items-center gap-1 rounded-full border border-amber-500/40 bg-amber-950/45 px-2.5 text-[10px] font-semibold text-amber-200 transition hover:bg-amber-900/60 hover:brightness-110 cursor-pointer"
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>Replays</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSettings('GENERAL')}
                    title="Settings (Audio, Sensitivity, Replays, Supabase)"
                    className="flex h-7 items-center gap-1 rounded-full border border-stone-700 bg-stone-800/80 px-2.5 text-[10px] font-semibold text-amber-200 transition hover:border-amber-400/50 hover:brightness-110 cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5" />
                    <span>Settings</span>
                  </button>
                </>
              )}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowSensConfig((v) => !v)}
                  title="Standoff Mouse Sensitivity"
                  aria-label="Standoff Mouse Sensitivity"
                  className={`flex h-7 items-center gap-1 rounded-full border px-2 text-[10px] font-semibold transition hover:brightness-110 ${
                    showSensConfig
                      ? 'border-amber-400/75 bg-amber-950/75 text-amber-200'
                      : 'border-stone-700 bg-stone-800/80 text-amber-200'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span className="font-mono">{standoffSensitivity.toFixed(2)}×</span>
                </button>
                {showSensConfig && (
                  <div className="absolute right-0 top-9 z-40 w-60 rounded-2xl border border-amber-400/50 bg-stone-950/95 p-3 shadow-2xl backdrop-blur-md">
                    <div className="flex items-center justify-between text-[11px] font-bold text-amber-100">
                      <span>🔫 Standoff Sensitivity</span>
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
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
                      className="mt-2 h-1.5 w-full cursor-pointer accent-amber-400"
                    />
                    <div className="mt-1 flex items-center justify-between text-[9.5px] text-stone-400">
                      <span>0.2×</span>
                      <button
                        type="button"
                        onClick={() => onChangeStandoffSensitivity(1.0)}
                        className="rounded border border-stone-700 bg-stone-900 px-1.5 py-0.5 font-semibold text-stone-300 hover:border-amber-400/50 hover:text-amber-200"
                      >
                        Reset 1.0×
                      </button>
                      <span>3.0×</span>
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onToggleMute}
                title={muted ? 'Unmute music & sound effects' : 'Mute music & sound effects'}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className={`flex h-7 w-7 items-center justify-center rounded-full border transition hover:brightness-110 ${
                  muted
                    ? 'border-red-500/40 bg-red-950/50 text-red-300'
                    : 'border-stone-700 bg-stone-800/80 text-amber-200'
                }`}
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                title="Configure Supabase connection"
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition hover:brightness-110 ${
                  connected
                    ? isCustomServer
                      ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/35'
                      : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                    : 'bg-stone-800 text-stone-400 ring-1 ring-stone-700'
                }`}
              >
                <Wifi className="h-3 w-3" />
                {connected
                  ? isCustomServer
                    ? 'Test Server'
                    : 'Supabase Online'
                  : supabaseConfig.isConfigured
                    ? 'Connecting...'
                    : 'Setup Supabase'}
              </button>
            </div>
          </div>
        </div>

        <div className="p-6">
          {(showServerConfig ||
            (!hasUpdateAvailable &&
              !checkingUpdate &&
              !supabaseConfig.isConfigured &&
              tab === 'ONLINE' &&
              !roomState)) && (
            <div className="mb-4 space-y-2.5 rounded-xl border border-stone-700/80 bg-stone-950/75 p-3.5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                <span className="flex items-center gap-1.5">
                  <Server className="h-3.5 w-3.5 text-amber-400" />
                  Supabase Backend Setup
                  {isCustomServer && (
                    <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-sans text-[9px] font-bold text-cyan-300">
                      Custom Server
                    </span>
                  )}
                </span>
                <span className="font-mono text-[10px] text-stone-500">
                  {connected ? 'Connected' : 'Not Connected'}
                </span>
              </div>
              <input
                type="text"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="https://your-project-ref.supabase.co"
                className="w-full rounded-lg border border-stone-700 bg-stone-900 px-3 py-1.5 font-mono text-xs text-stone-100 outline-none focus:border-amber-400"
              />
              <div className="flex gap-2">
                <input
                  type="password"
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && urlDraft.trim() && keyDraft.trim()) {
                      onSaveSupabaseConfig(urlDraft, keyDraft);
                      setShowServerConfig(false);
                    }
                  }}
                  placeholder="Supabase Anon Public Key"
                  className="flex-1 rounded-lg border border-stone-700 bg-stone-900 px-3 py-1.5 font-mono text-xs text-stone-100 outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSaveSupabaseConfig(urlDraft, keyDraft);
                    setShowServerConfig(false);
                  }}
                  className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/40 transition hover:bg-amber-500/30"
                >
                  Save &amp; Connect
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-stone-400">
                  Run <span className="font-mono text-amber-300/90">supabase/schema.sql</span> in your Supabase SQL Editor first.
                </p>
                {isCustomServer && DEFAULT_SUPABASE_URL && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveSupabaseConfig('', '');
                      setShowServerConfig(false);
                    }}
                    className="shrink-0 rounded-md border border-stone-700 bg-stone-900 px-2 py-1 text-[10px] font-semibold text-stone-300 transition hover:border-amber-400/50 hover:text-amber-200"
                  >
                    Reset to Default
                  </button>
                )}
              </div>
            </div>
          )}

          {hasUpdateAvailable && effectiveUpdateInfo && !offlineDismissedUpdate ? (
            isCustomServerMismatch && !isCustomReleaseOnGithub ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-cyan-400/45 bg-gradient-to-br from-cyan-950/60 to-stone-950/90 p-5 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/45">
                    <Server className="h-6 w-6" />
                  </div>
                  <h2 className="text-lg font-bold text-cyan-50">
                    Custom Server Requires v{effectiveUpdateInfo.latestVersion}
                  </h2>
                  <p className="mt-1 text-xs text-stone-300">
                    Installed:{' '}
                    <span className="font-mono text-stone-400">
                      v{effectiveUpdateInfo.currentVersion}
                    </span>
                    {' • '}
                    Server:{' '}
                    <span className="font-mono font-semibold text-cyan-300">
                      v{effectiveUpdateInfo.latestVersion}
                    </span>
                  </p>
                  <p className="mt-2.5 text-xs leading-relaxed text-cyan-100/85">
                    This custom Supabase server is running{' '}
                    <span className="font-mono font-semibold text-cyan-200">
                      v{effectiveUpdateInfo.latestVersion}
                    </span>
                    , which could not be found on GitHub Releases. Please install{' '}
                    <span className="font-mono font-semibold text-cyan-200">
                      v{effectiveUpdateInfo.latestVersion}
                    </span>{' '}
                    manually to play on this server, or play offline in Local Mode.
                  </p>

                  {recheckStatusMessage && (
                    <div className="mt-3 rounded-xl border border-cyan-400/35 bg-stone-950/80 px-3 py-2 text-xs text-cyan-200/90">
                      {recheckStatusMessage}
                    </div>
                  )}

                  {updateError && (
                    <div className="mt-3 rounded-xl border border-red-500/40 bg-red-950/70 px-3 py-2 text-xs text-red-200">
                      {updateError}
                    </div>
                  )}

                  <div className="mt-5 space-y-2.5">
                    <button
                      type="button"
                      disabled={recheckingUpdate}
                      onClick={() => void handleRecheckForUpdate()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-amber-400 px-5 py-3 text-sm font-bold text-stone-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:opacity-65"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${recheckingUpdate ? 'animate-spin' : ''}`}
                      />
                      {recheckingUpdate ? 'Checking GitHub & Server...' : 'Check Again'}
                    </button>
                    <button
                      type="button"
                      onClick={handlePlayOffline}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-700 bg-stone-900/90 px-5 py-2.5 text-sm font-semibold text-stone-200 transition hover:bg-stone-800"
                    >
                      <Gamepad2 className="h-4 w-4 text-amber-400" />
                      Play Offline
                    </button>
                  </div>
                </div>
              </div>
            ) : isServerOfflinePendingUpdate ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-orange-400/45 bg-gradient-to-br from-orange-950/60 to-stone-950/90 p-5 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/45">
                    <Server className="h-6 w-6" />
                  </div>
                  <h2 className="text-lg font-bold text-orange-50">
                    Servers Offline — Update Incoming
                  </h2>
                  <p className="mt-1 text-xs text-stone-300">
                    Installed:{' '}
                    <span className="font-mono text-stone-400">
                      v{effectiveUpdateInfo.currentVersion}
                    </span>
                    {' • '}
                    Server:{' '}
                    <span className="font-mono font-semibold text-orange-300">
                      v{effectiveUpdateInfo.latestVersion}
                    </span>
                  </p>
                  <p className="mt-2.5 text-xs leading-relaxed text-orange-100/85">
                    The online servers are currently offline while an upcoming update is rolling out
                    and isn&apos;t available on GitHub yet. Please check for updates periodically —
                    or play offline in Local Mode while you wait!
                  </p>

                  {recheckStatusMessage && (
                    <div className="mt-3 rounded-xl border border-amber-400/35 bg-stone-950/80 px-3 py-2 text-xs text-amber-200/90">
                      {recheckStatusMessage}
                    </div>
                  )}

                  {updateError && (
                    <div className="mt-3 rounded-xl border border-red-500/40 bg-red-950/70 px-3 py-2 text-xs text-red-200">
                      {updateError}
                    </div>
                  )}

                  <div className="mt-5 space-y-2.5">
                    <button
                      type="button"
                      disabled={recheckingUpdate}
                      onClick={() => void handleRecheckForUpdate()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-5 py-3 text-sm font-bold text-stone-950 shadow-lg shadow-orange-500/20 transition hover:brightness-110 disabled:opacity-65"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${recheckingUpdate ? 'animate-spin' : ''}`}
                      />
                      {recheckingUpdate ? 'Checking for Update...' : 'Check for Update'}
                    </button>
                    <button
                      type="button"
                      onClick={handlePlayOffline}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-700 bg-stone-900/90 px-5 py-2.5 text-sm font-semibold text-stone-200 transition hover:bg-stone-800"
                    >
                      <Gamepad2 className="h-4 w-4 text-amber-400" />
                      Play Offline
                    </button>
                  </div>
                </div>
              </div>
            ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-950/60 to-stone-950/90 p-5 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40">
                  <ArrowUpCircle className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-bold text-amber-50">
                  {isCustomServerMismatch
                    ? isCustomDowngrade
                      ? `Downgrade Required for Custom Server (v${effectiveUpdateInfo.latestVersion})`
                      : `Upgrade Required for Custom Server (v${effectiveUpdateInfo.latestVersion})`
                    : `New Update Available (v${effectiveUpdateInfo.latestVersion})`}
                </h2>
                <p className="mt-1 text-xs text-stone-300">
                  Installed: <span className="font-mono text-stone-400">v{effectiveUpdateInfo.currentVersion}</span>
                  {' → '}
                  {isCustomServerMismatch ? 'Server: ' : 'Latest: '}
                  <span className="font-mono font-semibold text-emerald-300">v{effectiveUpdateInfo.latestVersion}</span>
                </p>
                <p className="mt-2 text-xs text-amber-200/80">
                  {isCustomServerMismatch
                    ? isCustomDowngrade
                      ? `This custom server runs v${effectiveUpdateInfo.latestVersion}. Downgrade from GitHub to join it, or play offline in Local Mode.`
                      : `This custom server runs v${effectiveUpdateInfo.latestVersion}. Upgrade from GitHub to join it, or play offline in Local Mode.`
                    : 'Update to play online with the newest features, or play offline in Local Mode.'}
                </p>

                {/* Patch Notes Viewer */}
                <div className="mt-4 overflow-hidden rounded-xl border border-stone-700/80 bg-stone-950/85 text-left">
                  <div className="flex items-center justify-between border-b border-stone-800/90 px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() => setShowPatchNotes((prev) => !prev)}
                      className="flex flex-1 items-center gap-2 text-left text-xs font-bold uppercase tracking-wider text-amber-200 transition hover:text-amber-100"
                    >
                      <FileText className="h-3.5 w-3.5 text-amber-400" />
                      <span>Patch Notes</span>
                      {resolvedPatchNotes.length > 1 && (
                        <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                          {resolvedPatchNotes.length} releases
                        </span>
                      )}
                      {showPatchNotes ? (
                        <ChevronUp className="ml-auto h-3.5 w-3.5 text-stone-400" />
                      ) : (
                        <ChevronDown className="ml-auto h-3.5 w-3.5 text-stone-400" />
                      )}
                    </button>
                    <a
                      href={effectiveUpdateInfo.releasePageUrl || GITHUB_RELEASES_PAGE}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open release notes on GitHub"
                      className="ml-2.5 inline-flex items-center gap-1 rounded-md border border-stone-700/80 bg-stone-900 px-2 py-0.5 text-[10px] font-semibold text-stone-300 transition hover:border-amber-400/50 hover:text-amber-200"
                    >
                      GitHub
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>

                  {showPatchNotes && (
                    <div className="jenga-scroll max-h-52 space-y-3 overflow-y-auto px-3.5 py-3">
                      {resolvedPatchNotes.map((entry, idx) => {
                        const dateLabel = formatReleaseDate(entry.publishedAt);
                        return (
                          <div
                            key={`${entry.version}-${idx}`}
                            className={idx > 0 ? 'border-t border-stone-800/80 pt-3' : ''}
                          >
                            <div className="mb-1.5 flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-emerald-300">
                                v{entry.version}
                                {idx === 0 && (
                                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-sans text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                                    Latest
                                  </span>
                                )}
                              </span>
                              {dateLabel && (
                                <span className="text-[10px] text-stone-500">{dateLabel}</span>
                              )}
                            </div>
                            {renderPatchNoteBody(entry.body)}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {updateError && (
                  <div className="mt-3 rounded-xl border border-red-500/40 bg-red-950/70 px-3 py-2 text-xs text-red-200">
                    {updateError}
                  </div>
                )}

                {updatingNow ? (
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-amber-200">
                      <span className="flex items-center gap-1.5">
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        {updateProgress >= 100
                          ? 'Installing & restarting...'
                          : 'Downloading update...'}
                      </span>
                      <span className="font-mono">{updateProgress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-stone-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-150"
                        style={{ width: `${updateProgress}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => void handleStartUpdate()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-amber-400 px-5 py-3 text-sm font-bold text-stone-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110"
                    >
                      <Download className="h-4 w-4" />
                      {isCustomServerMismatch
                        ? isCustomDowngrade
                          ? `Downgrade to v${effectiveUpdateInfo.latestVersion}`
                          : `Upgrade to v${effectiveUpdateInfo.latestVersion}`
                        : `Download Update (v${effectiveUpdateInfo.latestVersion})`}
                    </button>
                    <button
                      type="button"
                      onClick={handlePlayOffline}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-stone-700 bg-stone-900/90 px-5 py-2.5 text-sm font-semibold text-stone-200 transition hover:bg-stone-800"
                    >
                      <Gamepad2 className="h-4 w-4 text-amber-400" />
                      Play Offline
                    </button>
                  </div>
                )}
              </div>
            </div>
            )
          ) : checkingUpdate ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <RefreshCw className="h-7 w-7 animate-spin text-amber-400" />
              <div className="mt-3 text-sm font-semibold text-stone-200">
                Checking for updates...
              </div>
              <div className="mt-1 text-xs text-stone-400">
                Installed version v{appVersion}
              </div>
            </div>
          ) : (
            <>
          {errorMessage && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-red-500/40 bg-red-950/70 px-3.5 py-2.5 text-xs text-red-200">
              <span>{errorMessage}</span>
              <button
                onClick={onClearError}
                className="ml-3 rounded px-1.5 py-0.5 text-red-300 hover:bg-red-900/60"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Waiting Room View once inside an online room */}
          {roomState && roomState.status === 'WAITING' ? (
            <div className="space-y-5">
              <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-950/30 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-300/80">
                      Room Code
                    </div>
                    <div className="mt-0.5 font-mono text-2xl font-bold tracking-[0.2em] text-amber-100">
                      {roomState.roomId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="flex items-center gap-2 rounded-xl bg-amber-500/20 px-3.5 py-2.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/40 transition hover:bg-amber-500/30"
                  >
                    {copiedInvite ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-300" />
                        Copied Invite Link!
                      </>
                    ) : (
                      <>
                        <Link2 className="h-4 w-4" />
                        Copy Invite Link
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-1">
                  <input
                    ref={inviteInputRef}
                    type="text"
                    readOnly
                    value={inviteUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="Room invite link"
                    className="w-full rounded-lg border border-amber-500/20 bg-stone-950/80 px-3 py-1.5 font-mono text-xs text-amber-100/90 outline-none focus:border-amber-400"
                  />
                  {!isWebHttp && (
                    <div className="text-[11px] text-amber-200/75">
                      Share Room Code <span className="font-mono font-semibold">{roomState.roomId}</span> with friends using this app.
                    </div>
                  )}
                  {copyFallbackHint && (
                    <div className="text-[11px] text-amber-300">
                      Clipboard access blocked — link selected above, press ⌘C / Ctrl+C to copy.
                    </div>
                  )}
                </div>
              </div>

              <GameModePanel
                rulesMode={roomState.rulesMode}
                presetMode={
                  roomState.presetMode ??
                  (roomState.powerUpsEnabled === false ? 'CLASSIC' : 'STANDARD')
                }
                customConfig={roomState.customConfig ?? createDefaultCustomConfig()}
                superPowerUpsEnabled={roomState.superPowerUpsEnabled !== false}
                editable={isHost}
                onSelectGameMode={onSetOnlineGameMode}
                onChangeCustomConfig={onSetOnlineCustomConfig}
                onToggleSuperPowerUps={onSetOnlineSuperPowerUpsEnabled}
              />

              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-stone-400">
                  <span>Players at the Table ({roomState.players.length}/6)</span>
                  {isHost && onAddOnlineBot && roomState.players.length < 6 && (
                    <div className="flex items-center gap-1.5 normal-case">
                      <select
                        value={onlineBotDifficulty}
                        onChange={(e) => setOnlineBotDifficulty(e.target.value as BotDifficulty)}
                        className="rounded-lg border border-emerald-500/40 bg-stone-950 px-2 py-1 text-[11px] font-bold text-emerald-200 outline-none focus:border-emerald-400"
                        title="AI Bot Difficulty"
                      >
                        <option value="EASY">Easy AI</option>
                        <option value="NORMAL">Normal AI</option>
                        <option value="HARD">Hard AI</option>
                        <option value="ADAPTIVE">🧠 Adaptive AI</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => onAddOnlineBot(onlineBotDifficulty)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/30"
                      >
                        <Plus className="h-3 w-3" />
                        Add AI Bot
                      </button>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  {roomState.players.map((player) => (
                    <div
                      key={player.id}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                        player.isBot
                          ? 'border-emerald-500/35 bg-emerald-950/25'
                          : 'border-stone-800 bg-stone-950/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                            player.isBot
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {player.isBot ? '🤖' : player.name.slice(0, 1).toUpperCase()}
                        </div>
                        <span className="text-sm font-medium text-stone-100">
                          {player.name}
                          {player.id === mySocketId && (
                            <span className="ml-2 text-xs text-amber-300/80">(You)</span>
                          )}
                        </span>
                        {player.isBot && (
                          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                            {player.botDifficulty ?? 'NORMAL'} AI
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {player.isHost && (
                          <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                            <Crown className="h-3 w-3" />
                            Host
                          </span>
                        )}
                        {isHost && player.isBot && onRemoveOnlineBot && (
                          <button
                            type="button"
                            onClick={() => onRemoveOnlineBot(player.id)}
                            className="rounded-lg border border-stone-700 bg-stone-900 p-1 text-stone-400 transition hover:border-rose-500/50 hover:text-rose-300"
                            title="Remove AI Bot"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <button
                  onClick={onLeaveOnlineRoom}
                  className="rounded-xl border border-stone-700 bg-stone-800/80 px-4 py-2.5 text-sm font-medium text-stone-300 transition hover:bg-stone-800"
                >
                  Leave
                </button>
                {isHost ? (
                  <button
                    onClick={onStartOnlineGame}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2.5 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {roomState.players.length >= 2
                      ? 'Start Match'
                      : 'Start Solo / Waiting Match'}
                  </button>
                ) : (
                  <div className="flex-1 rounded-xl border border-stone-800 bg-stone-950/60 px-4 py-2.5 text-center text-sm text-stone-400">
                    Waiting for host to start...
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Mode Tabs */
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-stone-950/80 p-1 ring-1 ring-stone-800">
                {hasUpdateAvailable && effectiveUpdateInfo ? (
                  <button
                    type="button"
                    onClick={() => void handleStartUpdate()}
                    className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold text-stone-950 shadow transition hover:brightness-110 ${
                      isServerOfflinePendingUpdate ||
                      (isCustomServerMismatch && !isCustomReleaseOnGithub)
                        ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                        : 'bg-gradient-to-r from-emerald-400 to-amber-400'
                    }`}
                  >
                    {isServerOfflinePendingUpdate ||
                    (isCustomServerMismatch && !isCustomReleaseOnGithub) ? (
                      <>
                        <RefreshCw
                          className={`h-4 w-4 ${recheckingUpdate ? 'animate-spin' : ''}`}
                        />
                        Check for Update
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4" />
                        {isCustomServerMismatch
                          ? isCustomDowngrade
                            ? `Downgrade to v${effectiveUpdateInfo.latestVersion}`
                            : `Upgrade to v${effectiveUpdateInfo.latestVersion}`
                          : `Update to v${effectiveUpdateInfo.latestVersion}`}
                      </>
                    )}
                  </button>
                ) : (
                  <button
                    onClick={() => setTab('ONLINE')}
                    className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                      tab === 'ONLINE'
                        ? 'bg-amber-500 text-stone-950 shadow'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Users className="h-4 w-4" />
                    Online Multiplayer
                  </button>
                )}
                <button
                  onClick={() => {
                    setTab('LOCAL');
                    void triggerLiveAiOtaCheck();
                  }}
                  className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
                    tab === 'LOCAL' || hasUpdateAvailable
                      ? 'bg-amber-500 text-stone-950 shadow'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <Gamepad2 className="h-4 w-4" />
                  Local / Bot Match
                </button>
              </div>

              {tab === 'ONLINE' && !hasUpdateAvailable ? (
                <div className="space-y-4">
                  {initialRoomCode && (
                    <div className="flex items-center justify-between rounded-xl border border-amber-500/35 bg-amber-950/40 px-3.5 py-2 text-xs text-amber-200">
                      <span>
                        Invited to Room{' '}
                        <span className="font-mono font-bold tracking-wider text-amber-100">
                          {initialRoomCode}
                        </span>
                      </span>
                      <span className="text-[11px] text-amber-300/80">
                        Enter your name and click Join Room
                      </span>
                    </div>
                  )}

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-stone-400">
                      Your Display Name
                    </label>
                    <input
                      type="text"
                      maxLength={20}
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && joinCode.trim().length >= 4) {
                          void handleJoinOnlineWithCheck();
                        }
                      }}
                      placeholder="Enter your name"
                      className="w-full rounded-xl border border-stone-700 bg-stone-950/80 px-3.5 py-2.5 text-sm text-stone-100 outline-none transition focus:border-amber-400"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={checkingOnlineUpdate}
                    onClick={() => void handleCreateOnlineWithCheck()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-3 text-sm font-bold text-stone-950 shadow-lg shadow-amber-500/20 transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
                  >
                    {checkingOnlineUpdate ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        Checking for updates...
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Create New Room
                      </>
                    )}
                  </button>

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-stone-800" />
                    <span className="mx-3 text-[11px] font-medium uppercase tracking-wider text-stone-500">
                      or join with code
                    </span>
                    <div className="flex-grow border-t border-stone-800" />
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const match = raw.match(/[?&]room=([A-Za-z0-9]{4,8})/i);
                        const extracted = match ? match[1] : raw;
                        setJoinCode(extracted.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && joinCode.trim().length >= 4) {
                          void handleJoinOnlineWithCheck();
                        }
                      }}
                      placeholder="JNG42X"
                      className="w-36 rounded-xl border border-stone-700 bg-stone-950/80 px-3.5 py-2.5 text-center font-mono text-sm font-bold uppercase tracking-widest text-amber-200 outline-none transition focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => void handleJoinOnlineWithCheck()}
                      disabled={checkingOnlineUpdate || joinCode.trim().length < 4}
                      className="flex-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {checkingOnlineUpdate ? 'Checking...' : 'Join Room'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Live OTA AI-Only Update Progress Bar (hot-swaps Gen # with zero restart!) */}
                  {aiOtaState.status !== 'idle' && (
                    <div
                      className={`rounded-xl border px-3.5 py-2.5 text-xs shadow-lg transition ${
                        aiOtaState.status === 'updated'
                          ? 'border-emerald-400/60 bg-emerald-950/55 text-emerald-100'
                          : 'border-cyan-400/60 bg-cyan-950/55 text-cyan-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-bold">
                          {aiOtaState.status === 'updating' ? (
                            <RefreshCw className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                          ) : (
                            <span>🧠</span>
                          )}
                          <span>
                            {aiOtaState.status === 'updating'
                              ? 'AI Brain Update Installing...'
                              : `AI Brain Updated Live (Gen #${aiOtaState.fromGen} → Gen #${aiOtaState.toGen})`}
                          </span>
                        </div>
                        {aiOtaState.status === 'updating' ? (
                          <span className="font-mono text-[11px] font-bold text-cyan-200">
                            {aiOtaState.percent}%
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setAiOtaState({ status: 'idle', percent: 0, stage: '' })}
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold text-emerald-200/80 hover:bg-emerald-500/20 hover:text-emerald-100"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-stone-950/80">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            aiOtaState.status === 'updated'
                              ? 'bg-gradient-to-r from-emerald-400 to-cyan-300'
                              : 'bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-300'
                          }`}
                          style={{ width: `${Math.max(8, Math.min(100, aiOtaState.percent))}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10.5px] opacity-90">
                        <span>{aiOtaState.stage}</span>
                        {aiOtaState.label && (
                          <span className="font-mono text-[10px] text-emerald-200/90">
                            {aiOtaState.label}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Local Play Style Switcher: Bot Match vs Solo / Pass & Play */}
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-stone-800 bg-stone-950/85 p-1">
                    <button
                      type="button"
                      onClick={() => setLocalPlayStyle('BOT')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                        localPlayStyle === 'BOT'
                          ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 text-stone-950 shadow'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      <span>🤖</span>
                      <span>Bot Match (vs AI)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocalPlayStyle('PASS_AND_PLAY')}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                        localPlayStyle === 'PASS_AND_PLAY'
                          ? 'bg-amber-500 text-stone-950 shadow'
                          : 'text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>Solo / Pass &amp; Play</span>
                    </button>
                  </div>

                  <GameModePanel
                    rulesMode={localRulesMode}
                    presetMode={localPresetMode}
                    customConfig={localCustomConfig}
                    superPowerUpsEnabled={localSuperPowerUpsEnabled}
                    editable={true}
                    isLocalMode={true}
                    isBotMatch={localPlayStyle === 'BOT'}
                    onSelectGameMode={(nextRules, nextPreset) => {
                      handleSelectLocalRulesMode(nextRules);
                      setLocalPresetMode(nextPreset);
                    }}
                    onChangeCustomConfig={setLocalCustomConfig}
                    onToggleSuperPowerUps={setLocalSuperPowerUpsEnabled}
                  />

                  {localPlayStyle === 'BOT' ? (
                    <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                          Your Name
                        </label>
                        <input
                          type="text"
                          maxLength={20}
                          value={localPlayers[0] ?? 'Player 1'}
                          onChange={(e) => {
                            const updated = [...localPlayers];
                            updated[0] = e.target.value;
                            setLocalPlayers(updated);
                          }}
                          placeholder="Player 1"
                          className="w-full rounded-xl border border-stone-700 bg-stone-950/85 px-3 py-2 text-sm text-stone-100 outline-none focus:border-emerald-400"
                        />
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between text-[11px]">
                          <span className="font-semibold uppercase tracking-wider text-emerald-300/90">
                            AI Opponents ({localBotOpponents.length}/5)
                          </span>
                          <button
                            type="button"
                            disabled={localBotOpponents.length >= 5}
                            onClick={() =>
                              setLocalBotOpponents((prev) =>
                                prev.length >= 5 ? prev : [...prev, prev[prev.length - 1] ?? 'NORMAL']
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" />
                            Add AI Bot
                          </button>
                        </div>

                        <div className="jenga-scroll max-h-44 space-y-1.5 overflow-y-auto pr-1">
                          {localBotOpponents.map((diff, idx) => (
                            <div
                              key={idx}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-stone-950/80 px-2.5 py-2"
                            >
                              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-200">
                                <span>{diff === 'ADAPTIVE' ? '🧠' : '🤖'}</span>
                                <span>
                                  {localBotOpponents.length === 1
                                    ? BOT_NAMES[diff].replace(/^[🤖🧠]\s*/, '')
                                    : `${BOT_NAMES[diff].replace(/^[🤖🧠]\s*/, '')} #${idx + 1}`}
                                </span>
                              </div>
                              <div className="flex items-center gap-1">
                                {(['EASY', 'NORMAL', 'HARD', 'ADAPTIVE'] as const).map((tier) => (
                                  <button
                                    key={tier}
                                    type="button"
                                    onClick={() =>
                                      setLocalBotOpponents((prev) =>
                                        prev.map((d, i) => (i === idx ? tier : d))
                                      )
                                    }
                                    className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                                      diff === tier
                                        ? tier === 'ADAPTIVE'
                                          ? 'border-purple-400 bg-purple-500/30 text-purple-100'
                                          : 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                                        : 'border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {tier === 'EASY'
                                      ? 'Easy'
                                      : tier === 'NORMAL'
                                        ? 'Normal'
                                        : tier === 'HARD'
                                          ? 'Hard'
                                          : '🧠 Adaptive'}
                                  </button>
                                ))}
                                {localBotOpponents.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLocalBotOpponents((prev) => prev.filter((_, i) => i !== idx))
                                    }
                                    className="ml-0.5 rounded-lg border border-stone-800 bg-stone-900 p-1 text-stone-400 hover:text-rose-300"
                                    title="Remove AI Bot"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Persistent Update-to-Update AI Learning Status */}
                      <div
                        title={
                          aiSummary.latestReport
                            ? `Evaluated on v${aiSummary.latestReport.version}: ${aiSummary.latestReport.adjustmentsSummary.join(' • ')}`
                            : 'AI saves move & ability outcomes across updates and retrains automatically'
                        }
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-500/25 bg-stone-950/75 px-3 py-2 text-[11px]"
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-cyan-200">
                          <span>🧠 Adaptive AI Memory</span>
                          <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                            Gen #{aiSummary.generation} (v{aiSummary.trainedForVersion})
                          </span>
                        </div>
                        <div className="text-[10.5px] text-stone-300">
                          <span className="font-bold text-emerald-300">
                            {aiSummary.totalMovesLearned}
                          </span>{' '}
                          moves •{' '}
                          <span className="font-bold text-amber-200">
                            {aiSummary.totalMatchesLearned}
                          </span>{' '}
                          matches learned
                          {aiSummary.botWinRatePct !== null
                            ? ` (${aiSummary.botWinRatePct}% AI WR)`
                            : ''}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                          Local Players ({localPlayers.length}/6)
                        </span>
                        <button
                          type="button"
                          onClick={handleAddLocalPlayer}
                          disabled={localPlayers.length >= 6}
                          className="flex items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1 text-xs font-medium text-amber-300 transition hover:bg-stone-700 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Player
                        </button>
                      </div>

                      <div className="max-h-40 space-y-2 overflow-y-auto pr-1 jenga-scroll">
                        {localPlayers.map((name, idx) => (
                          <div key={idx} className="flex items-center gap-2">
                            <input
                              type="text"
                              maxLength={20}
                              value={name}
                              onChange={(e) => {
                                const updated = [...localPlayers];
                                updated[idx] = e.target.value;
                                setLocalPlayers(updated);
                              }}
                              className="flex-1 rounded-xl border border-stone-700 bg-stone-950/80 px-3.5 py-2 text-sm text-stone-100 outline-none focus:border-amber-400"
                            />
                            {localPlayers.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveLocalPlayer(idx)}
                                className="rounded-xl border border-stone-800 bg-stone-950 p-2 text-stone-400 hover:text-red-300"
                                title="Remove player"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onStartLocalGame(
                        localPlayStyle === 'BOT'
                          ? [(localPlayers[0] ?? '').trim() || 'Player 1']
                          : localPlayers.map((n, i) => n.trim() || `Player ${i + 1}`),
                        localRulesMode,
                        localPresetMode,
                        localCustomConfig,
                        localSuperPowerUpsEnabled,
                        localPlayStyle === 'BOT' ? localBotOpponents : null
                      )
                    }
                    className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-stone-950 shadow-lg transition hover:brightness-110 ${
                      localPlayStyle === 'BOT'
                        ? 'bg-gradient-to-r from-emerald-400 to-cyan-400 shadow-emerald-500/20'
                        : 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-amber-500/20'
                    }`}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {localPlayStyle === 'BOT'
                      ? localBotOpponents.length === 1
                        ? `Start Bot Match vs ${BOT_NAMES[localBotOpponents[0]].replace(/^🤖\s*/, '')}`
                        : `Start Bot Match vs ${localBotOpponents.length} AI Bots`
                      : localRulesMode === 'ELIMINATION'
                        ? 'Start Elimination Tower'
                        : localPlayers.length === 1
                          ? 'Start Solo Practice'
                          : 'Start Pass-and-Play'}
                  </button>
                </div>
              )}

              {/* Quick Controls Guide */}
              <div className="rounded-xl border border-stone-800/90 bg-stone-950/55 px-4 py-3 text-xs text-stone-400">
                <span className="font-semibold text-amber-200/90">How to Play:</span> Drag any
                block below the top layer out along its length, lift it onto a glowing top slot,
                and hold steady for 3 seconds. Drag empty space to orbit, right-drag or press Q/E
                to move up &amp; down tall towers.
              </div>
            </div>
          )}
            </>
          )}
        </div>
      </div>

      {/* Secret Code-Unlocked AI Self-Play Training Lab Modal */}
      {trainingLabOpen && (() => {
        const activeModel = getActiveBotModel();
        const pw = activeModel.pullWeights;
        const plw = activeModel.placementWeights;
        const topPrefEntries = Object.entries(activeModel.abilityWeights.powerUpPreference ?? {})
          .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
          .slice(0, 4);

        const selectedModelSnap =
          savedModelsList.find((m) => m.id === selectedModelId) ?? savedModelsList[0] ?? null;
        const liveGlobalSnap =
          savedModelsList.find((m) => m.id === liveGlobalModelId) ?? null;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/82 p-4 backdrop-blur-md">
            <div className="jenga-scroll max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-cyan-400/50 bg-gradient-to-b from-stone-900 via-stone-950 to-stone-950 p-5 text-stone-100 shadow-2xl shadow-cyan-500/20">
              <div className="flex items-start justify-between gap-3 border-b border-stone-800 pb-3.5">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-widest text-cyan-300">
                    🔐 Classified Access • AI Lab &amp; Distribution
                  </div>
                  <h2 className="mt-1.5 text-lg font-black tracking-tight text-white">
                    🧬 Timber Stack AI Command Lab
                  </h2>
                  <p className="text-[11px] text-stone-400">
                    Train via 3D Self-Play, evaluate global telemetry into new Gen models, save snapshots, and push live OTA upgrades or rollbacks to all players.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTrainingLabOpen(false)}
                  className="rounded-lg border border-stone-700 bg-stone-900 px-2.5 py-1 text-xs font-bold text-stone-300 hover:bg-stone-800"
                >
                  ✕
                </button>
              </div>

              {/* AI Lab Mode Tabs */}
              <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-stone-800 bg-stone-950/90 p-1">
                <button
                  type="button"
                  onClick={() => setAiLabTab('SELF_PLAY')}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    aiLabTab === 'SELF_PLAY'
                      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400 text-stone-950 shadow'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  🧬 Self-Play Trainer
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAiLabTab('MODELS');
                    void refreshAiModelsRegistry();
                  }}
                  className={`rounded-lg py-1.5 text-xs font-bold transition ${
                    aiLabTab === 'MODELS'
                      ? 'bg-gradient-to-r from-purple-400 via-cyan-400 to-emerald-400 text-stone-950 shadow'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  🧠 Model Manager &amp; Live Rollout
                </button>
              </div>

              {/* Live Neural Telemetry & Weights Snapshot */}
              <div className="mt-3 space-y-2 rounded-xl border border-cyan-500/25 bg-stone-900/75 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-cyan-200">
                    🧠 Active Local: Gen #{aiSummary.generation} (v{aiSummary.trainedForVersion})
                    {aiSummary.activeModelLabel ? ` · ${aiSummary.activeModelLabel}` : ''}
                  </span>
                  <span className="text-[11px] text-stone-300">
                    <strong className="text-emerald-300">{aiSummary.totalMovesLearned}</strong> moves •{' '}
                    <strong className="text-amber-200">{aiSummary.totalMatchesLearned}</strong> matches •{' '}
                    <strong className="text-purple-300">{aiSummary.totalStandoffsLearned}</strong> duels
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 font-mono text-[10px] text-stone-300">
                  <div className="rounded-lg bg-stone-950/80 px-2 py-1.5">
                    <div className="text-[9px] text-stone-500">3-Row Center</div>
                    <div className="font-bold text-emerald-300">{pw.fullThreeCenter}</div>
                  </div>
                  <div className="rounded-lg bg-stone-950/80 px-2 py-1.5">
                    <div className="text-[9px] text-stone-500">? Block Hunt</div>
                    <div className="font-bold text-purple-300">{pw.mysteryWantedBonus}</div>
                  </div>
                  <div className="rounded-lg bg-stone-950/80 px-2 py-1.5">
                    <div className="text-[9px] text-stone-500">Balance Pen.</div>
                    <div className="font-bold text-cyan-300">{plw.balanceErrorPenalty}</div>
                  </div>
                  <div className="rounded-lg bg-stone-950/80 px-2 py-1.5">
                    <div className="text-[9px] text-stone-500">Standoff Aim</div>
                    <div className="font-bold text-amber-300">
                      {activeModel.standoffWeights?.aimSpreadRad ?? 0.085}
                    </div>
                  </div>
                </div>
                {topPrefEntries.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px]">
                    <span className="text-stone-400">Learned Abilities:</span>
                    {topPrefEntries.map(([pwKey, score]) => {
                      const meta = POWER_UP_META[pwKey as PowerUpType];
                      if (!meta) return null;
                      return (
                        <span
                          key={pwKey}
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            (score ?? 0) >= 0
                              ? 'bg-emerald-500/20 text-emerald-200'
                              : 'bg-rose-500/20 text-rose-200'
                          }`}
                        >
                          {meta.emoji} {meta.name} {(score ?? 0) >= 0 ? `+${score}` : score}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {aiLabTab === 'MODELS' ? (
                <div className="mt-3.5 space-y-3.5">
                  {modelActionStatus && (
                    <div
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold ${
                        modelActionStatus.kind === 'ok'
                          ? 'border-emerald-400/50 bg-emerald-950/50 text-emerald-200'
                          : 'border-rose-400/50 bg-rose-950/50 text-rose-200'
                      }`}
                    >
                      <span>{modelActionStatus.text}</span>
                      <button
                        type="button"
                        onClick={() => setModelActionStatus(null)}
                        className="ml-2 text-[10px] opacity-75 hover:opacity-100"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  {/* 1. One-Click Patch & Upgrade Current AI */}
                  <div className="space-y-2.5 rounded-xl border border-purple-400/35 bg-purple-950/20 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-black uppercase tracking-wider text-purple-200">
                          ⚡ One-Click AI Patcher (Evaluate → Gen #{aiSummary.generation + 1})
                        </div>
                        <p className="text-[10.5px] text-stone-400">
                          Pulls global Supabase + local telemetry, evaluates all moves/abilities/duels, saves a new model snapshot, and optionally pushes it live to everyone.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={patchLabelDraft}
                        onChange={(e) => setPatchLabelDraft(e.target.value)}
                        placeholder={`Label (e.g. Gen #${aiSummary.generation + 1} Patch)`}
                        className="rounded-lg border border-stone-700 bg-stone-950/85 px-2.5 py-1.5 text-xs text-stone-100 outline-none focus:border-purple-400"
                      />
                      <input
                        type="text"
                        value={patchNotesDraft}
                        onChange={(e) => setPatchNotesDraft(e.target.value)}
                        placeholder="Optional patch notes..."
                        className="rounded-lg border border-stone-700 bg-stone-950/85 px-2.5 py-1.5 text-xs text-stone-100 outline-none focus:border-purple-400"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-stone-400">
                          Data Scope
                        </div>
                        <select
                          value={patchDataScope}
                          onChange={(e) => setPatchDataScope(e.target.value as AiDataScope)}
                          className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-[11px] font-bold text-cyan-200 outline-none focus:border-cyan-400"
                        >
                          <option value="LATEST_GEN">🎯 Latest Gen Only (Recommended)</option>
                          <option value="LAST_2_GENS">📊 Last 2 Generations</option>
                          <option value="ALL_DATA">🌐 All Recorded Data</option>
                        </select>
                      </div>
                      <div>
                        <div className="mb-1 text-[9.5px] font-bold uppercase tracking-wider text-stone-400">
                          Reward Focus
                        </div>
                        <select
                          value={patchFocus}
                          onChange={(e) => setPatchFocus(e.target.value as AiTrainingFocus)}
                          className="w-full rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-[11px] font-bold text-purple-200 outline-none focus:border-purple-400"
                        >
                          <option value="BALANCED">⚖️ Balanced All-Rounder</option>
                          <option value="SURVIVAL">🛡️ Survival &amp; Placement Stability</option>
                          <option value="TRAPS_AND_POWERUPS">😈 Trap-Setting &amp; Power-Ups</option>
                          <option value="STANDOFF">🔫 Standoff Combat Specialist</option>
                        </select>
                      </div>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] text-stone-300">
                      <input
                        type="checkbox"
                        checked={patchPublishLive}
                        onChange={(e) => setPatchPublishLive(e.target.checked)}
                        className="h-3.5 w-3.5 accent-emerald-400"
                      />
                      <span>Immediately publish new Gen live for all players (OTA auto-update)</span>
                    </label>
                    {patchingAi && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10.5px] text-cyan-200">
                          <span>{patchProgress.stage}</span>
                          <span className="font-mono font-bold">{patchProgress.pct}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-950">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-purple-400 via-cyan-400 to-emerald-400 transition-all duration-200"
                            style={{ width: `${patchProgress.pct}%` }}
                          />
                        </div>
                      </div>
                    )}
                    {lastPatchResult && !patchingAi && (
                      <div className="space-y-1 rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-2 text-[10.5px] text-emerald-200">
                        <div>
                          ✅ Patched <strong>Gen #{lastPatchResult.prevGen} → Gen #{lastPatchResult.nextGen}</strong>{' '}
                          ({lastPatchResult.totalMoves} moves, {lastPatchResult.totalMatches} matches,{' '}
                          {lastPatchResult.totalStandoffs} duels · {lastPatchResult.survivalRatePct}% survival)
                          {lastPatchResult.publishedLive
                            ? ' · 🟢 Published LIVE globally!'
                            : lastPatchResult.cloudSaved
                              ? ' · ☁️ Saved to cloud archive'
                              : ' · 💾 Saved locally'}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px] text-stone-300">
                          {lastPatchResult.filteredModelGen !== null && (
                            <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-cyan-200">
                              🎯 Latest Gen #{lastPatchResult.filteredModelGen} only
                              {lastPatchResult.skippedOldSamples > 0
                                ? ` (skipped ${lastPatchResult.skippedOldSamples} old)`
                                : ''}
                            </span>
                          )}
                          {lastPatchResult.rewardBreakdown && (
                            <>
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                                ✨ Uniqueness +{lastPatchResult.rewardBreakdown.uniquenessPoints}
                              </span>
                              <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-purple-200">
                                🧑 Human-Like +{lastPatchResult.rewardBreakdown.humanLikenessPoints}
                              </span>
                              <span className="rounded bg-orange-500/20 px-1.5 py-0.5 text-orange-200">
                                😈 Traps +{lastPatchResult.rewardBreakdown.trapSettingPoints}
                              </span>
                              <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-teal-200">
                                🧱 Placement {lastPatchResult.rewardBreakdown.placementQualityPoints >= 0 ? '+' : ''}
                                {lastPatchResult.rewardBreakdown.placementQualityPoints}
                              </span>
                              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-indigo-200">
                                ⚡ Abilities {lastPatchResult.rewardBreakdown.powerUpMasteryPoints >= 0 ? '+' : ''}
                                {lastPatchResult.rewardBreakdown.powerUpMasteryPoints}
                              </span>
                              <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-200">
                                🔫 Standoff {lastPatchResult.rewardBreakdown.standoffCombatPoints >= 0 ? '+' : ''}
                                {lastPatchResult.rewardBreakdown.standoffCombatPoints}
                              </span>
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-200">
                                🔁 Repetitive -{lastPatchResult.rewardBreakdown.repetitivenessPenalty}
                              </span>
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-200">
                                💥 Self-Faults: {lastPatchResult.rewardBreakdown.selfFaultLosses}
                                {lastPatchResult.rewardBreakdown.abilitySelfSabotageCount > 0
                                  ? ` (+${lastPatchResult.rewardBreakdown.abilitySelfSabotageCount} ability)`
                                  : ''}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={patchingAi || busyModelAction}
                      onClick={async () => {
                        setPatchingAi(true);
                        setModelActionStatus(null);
                        try {
                          const res = await patchAndUpgradeAiModel({
                            label: patchLabelDraft,
                            notes: patchNotesDraft,
                            publishLive: patchPublishLive,
                            focus: patchFocus,
                            dataScope: patchDataScope,
                            onProgress: (pct, stage) => setPatchProgress({ pct, stage }),
                          });
                          setLastPatchResult(res);
                          setPatchLabelDraft('');
                          setPatchNotesDraft('');
                          if (res.error) {
                            setModelActionStatus({
                              kind: 'err',
                              text: `Patched locally to Gen #${res.nextGen}, but cloud sync reported: ${res.error}`,
                            });
                          } else {
                            setModelActionStatus({
                              kind: 'ok',
                              text: res.publishedLive
                                ? `🚀 Gen #${res.nextGen} trained & pushed LIVE to all players!`
                                : `✅ Gen #${res.nextGen} trained & archived!`,
                            });
                          }
                          await refreshAiModelsRegistry();
                        } finally {
                          setPatchingAi(false);
                        }
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-500 via-cyan-400 to-emerald-400 px-4 py-2.5 text-xs font-black text-stone-950 shadow-lg shadow-purple-500/20 transition hover:brightness-110 disabled:opacity-50"
                    >
                      {patchingAi ? (
                        <>
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          Evaluating &amp; Patching AI...
                        </>
                      ) : (
                        <>⚡ Evaluate Data &amp; Patch AI → Gen #{aiSummary.generation + 1}</>
                      )}
                    </button>
                  </div>

                  {/* 2. Global Live Model Distribution Dropdown (Upgrade / Rollback for Everyone) */}
                  <div className="space-y-2.5 rounded-xl border border-emerald-400/35 bg-stone-900/80 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
                        🌍 Live Model for Everyone (Upgrade / Rollback)
                      </div>
                      <button
                        type="button"
                        disabled={loadingModelsList}
                        onClick={() => void refreshAiModelsRegistry(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-700 bg-stone-950 px-2 py-0.5 text-[10px] font-bold text-stone-300 hover:bg-stone-800"
                      >
                        <RefreshCw className={`h-3 w-3 ${loadingModelsList ? 'animate-spin' : ''}`} />
                        Refresh
                      </button>
                    </div>
                    <div className="rounded-lg border border-stone-800 bg-stone-950/80 px-2.5 py-1.5 text-[11px] text-stone-300">
                      Currently Live Globally:{' '}
                      {liveGlobalSnap ? (
                        <strong className="text-emerald-300">
                          🟢 Gen #{liveGlobalSnap.generation} — {liveGlobalSnap.label}
                        </strong>
                      ) : modelsCloudAvailable ? (
                        <span className="text-amber-300">
                          No live cloud model published yet (players use bundled Gen #{aiSummary.generation})
                        </span>
                      ) : (
                        <span className="text-rose-300">
                          Cloud registry table unavailable — run the Supabase SQL migration first
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[10.5px] font-bold uppercase tracking-wider text-stone-400">
                        Select AI Model Version (Upgrade or Rollback)
                      </label>
                      <select
                        value={selectedModelId}
                        onChange={(e) => setSelectedModelId(e.target.value)}
                        className="w-full rounded-xl border border-stone-700 bg-stone-950 px-3 py-2 text-xs font-semibold text-stone-100 outline-none focus:border-emerald-400"
                      >
                        {savedModelsList.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.isLiveGlobal ? '🟢 [LIVE] ' : m.source === 'SUPABASE_CLOUD' ? '☁️ ' : m.source === 'BUNDLED' ? '📦 ' : '💾 '}
                            Gen #{m.generation} — {m.label} ({m.evaluatedMoves} moves · {m.evaluatedMatches} matches)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!selectedModelSnap || busyModelAction || patchingAi}
                        onClick={async () => {
                          if (!selectedModelSnap) return;
                          setBusyModelAction(true);
                          setModelActionStatus(null);
                          try {
                            const res = await setGlobalLiveAiModel(selectedModelSnap);
                            if (res.ok) {
                              setModelActionStatus({
                                kind: 'ok',
                                text: `🌍 Gen #${selectedModelSnap.generation} (${selectedModelSnap.label}) is now LIVE for all players!`,
                              });
                              await refreshAiModelsRegistry();
                            } else {
                              setModelActionStatus({
                                kind: 'err',
                                text: res.error || 'Failed to publish model live.',
                              });
                            }
                          } finally {
                            setBusyModelAction(false);
                          }
                        }}
                        className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-stone-950 shadow transition hover:brightness-110 disabled:opacity-45"
                      >
                        🌍 Set Live for Everyone
                      </button>
                      <button
                        type="button"
                        disabled={!selectedModelSnap || busyModelAction || patchingAi}
                        onClick={async () => {
                          if (!selectedModelSnap) return;
                          setBusyModelAction(true);
                          setModelActionStatus(null);
                          try {
                            await loadModelSnapshotLocally(selectedModelSnap);
                            setModelActionStatus({
                              kind: 'ok',
                              text: `⚡ Hot-swapped local AI to Gen #${selectedModelSnap.generation} (${selectedModelSnap.label}) — active immediately!`,
                            });
                          } finally {
                            setBusyModelAction(false);
                          }
                        }}
                        className="rounded-xl border border-cyan-400/50 bg-cyan-500/15 px-3 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-45"
                      >
                        ⚡ Load Locally Only
                      </button>
                    </div>
                  </div>

                  {/* 3. Saved Models Archive */}
                  <div className="space-y-2 rounded-xl border border-stone-800 bg-stone-900/60 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-black uppercase tracking-wider text-stone-300">
                        💾 Saved Models Archive ({savedModelsList.length})
                      </div>
                      <button
                        type="button"
                        disabled={busyModelAction || patchingAi}
                        onClick={async () => {
                          setBusyModelAction(true);
                          setModelActionStatus(null);
                          try {
                            const res = await saveCurrentModelSnapshot(
                              patchLabelDraft || undefined,
                              patchNotesDraft || undefined,
                              true
                            );
                            setModelActionStatus({
                              kind: res.error ? 'err' : 'ok',
                              text: res.cloudSaved
                                ? `💾 Saved Gen #${res.snapshot.generation} to Local Archive & Supabase Cloud!`
                                : `💾 Saved Gen #${res.snapshot.generation} locally (${res.error ?? 'offline'}).`,
                            });
                            await refreshAiModelsRegistry();
                          } finally {
                            setBusyModelAction(false);
                          }
                        }}
                        className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-45"
                      >
                        + Save Current Model
                      </button>
                    </div>

                    <div className="jenga-scroll max-h-40 space-y-1.5 overflow-y-auto pr-1">
                      {savedModelsList.map((m) => (
                        <div
                          key={m.id}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                            m.isLiveGlobal
                              ? 'border-emerald-400/50 bg-emerald-950/35'
                              : 'border-stone-800 bg-stone-950/75'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate font-bold text-stone-100">
                              <span className="font-mono text-cyan-300">Gen #{m.generation}</span>
                              <span className="truncate">{m.label}</span>
                              {m.isLiveGlobal && (
                                <span className="rounded bg-emerald-500/25 px-1 py-0.5 text-[9px] font-black text-emerald-300">
                                  LIVE
                                </span>
                              )}
                            </div>
                            <div className="text-[9.5px] text-stone-400">
                              {m.evaluatedMoves} moves • {m.evaluatedMatches} matches • {m.evaluatedStandoffs} duels •{' '}
                              {formatReleaseDate(m.trainedAt)}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={busyModelAction}
                              onClick={async () => {
                                setBusyModelAction(true);
                                try {
                                  await loadModelSnapshotLocally(m);
                                  setModelActionStatus({
                                    kind: 'ok',
                                    text: `⚡ Loaded Gen #${m.generation} locally!`,
                                  });
                                } finally {
                                  setBusyModelAction(false);
                                }
                              }}
                              className="rounded border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25"
                            >
                              Load
                            </button>
                            {m.source === 'LOCAL_ARCHIVE' && (
                              <button
                                type="button"
                                disabled={busyModelAction}
                                onClick={async () => {
                                  await deleteLocalModelSnapshot(m.id);
                                  await refreshAiModelsRegistry();
                                }}
                                className="rounded border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/25"
                                title="Delete local snapshot"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
              /* Self-Play Configuration */
              <div className="mt-3.5 space-y-3">
                {/* Bot Count & Matchup */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-stone-400">
                      Bots in Match
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {([2, 3, 4] as const).map((cnt) => (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => setSelfPlayConfig((c) => ({ ...c, botCount: cnt }))}
                          className={`rounded-lg border py-1.5 text-xs font-bold transition ${
                            selfPlayConfig.botCount === cnt
                              ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                              : 'border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {cnt} Bots
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-stone-400">
                      Simulation Speed
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {([1, 2, 3, 5] as const).map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => setSelfPlayConfig((c) => ({ ...c, speedMultiplier: sp }))}
                          className={`rounded-lg border py-1.5 font-mono text-xs font-bold transition ${
                            selfPlayConfig.speedMultiplier === sp
                              ? 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                              : 'border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {sp}×
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Difficulty Pairing */}
                <div>
                  <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-stone-400">
                    Bot Intelligence Pairing
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'HARD_VS_HARD', label: 'Hard vs Hard', sub: 'Grandmaster' },
                        { id: 'NORMAL_VS_HARD', label: 'Normal vs Hard', sub: 'Sparring' },
                        { id: 'MIXED', label: 'Mixed Tiers', sub: 'Diverse data' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setSelfPlayConfig((c) => ({ ...c, difficultyMode: opt.id }))
                        }
                        className={`rounded-xl border px-2 py-1.5 text-center transition ${
                          selfPlayConfig.difficultyMode === opt.id
                            ? 'border-cyan-400/85 bg-cyan-500/20 text-cyan-100'
                            : 'border-stone-800 bg-stone-900/80 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        <div className="text-[11px] font-bold">{opt.label}</div>
                        <div className="text-[9.5px] opacity-75">{opt.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Training Game Mode */}
                <div>
                  <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-stone-400">
                    Training Mode
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { label: '✨ Standard', rules: 'CLASSIC', preset: 'STANDARD' },
                        { label: '⚡ Super Stack', rules: 'CLASSIC', preset: 'SUPER_STACK' },
                        { label: '🪵 Classic', rules: 'CLASSIC', preset: 'CLASSIC' },
                        { label: '🔫 GunJenga', rules: 'CLASSIC', preset: 'GUN_JENGA' },
                        { label: '💥 Elimination', rules: 'ELIMINATION', preset: 'STANDARD' },
                        { label: '🔥 Hot Tower', rules: 'CLASSIC', preset: 'HOT_TOWER' },
                      ] as const
                    ).map((m) => {
                      const active =
                        selfPlayConfig.rulesMode === m.rules &&
                        selfPlayConfig.presetMode === m.preset;
                      return (
                        <button
                          key={m.label}
                          type="button"
                          onClick={() =>
                            setSelfPlayConfig((c) => ({
                              ...c,
                              rulesMode: m.rules,
                              presetMode: m.preset,
                            }))
                          }
                          className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                            active
                              ? 'border-amber-400/80 bg-amber-500/20 text-amber-100'
                              : 'border-stone-800 bg-stone-900/80 text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Auto-Rematch Session Length */}
                <div>
                  <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-stone-400">
                    Auto-Rematch Training Loop
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { val: 0, label: '∞ Continuous' },
                        { val: 5, label: '5 Matches' },
                        { val: 10, label: '10 Matches' },
                        { val: 25, label: '25 Matches' },
                      ] as const
                    ).map((loop) => (
                      <button
                        key={loop.val}
                        type="button"
                        onClick={() =>
                          setSelfPlayConfig((c) => ({ ...c, targetMatches: loop.val }))
                        }
                        className={`rounded-lg border py-1.5 text-[11px] font-bold transition ${
                          selfPlayConfig.targetMatches === loop.val
                            ? 'border-purple-400 bg-purple-500/25 text-purple-100'
                            : 'border-stone-800 bg-stone-900 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {loop.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Training Automation Toggles */}
                <div className="grid grid-cols-1 gap-1.5 rounded-xl border border-stone-800 bg-stone-900/65 p-2.5 sm:grid-cols-3">
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-stone-200">
                    <input
                      type="checkbox"
                      checked={Boolean(selfPlayConfig.rotateModes)}
                      onChange={(e) =>
                        setSelfPlayConfig((c) => ({ ...c, rotateModes: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 accent-cyan-400"
                    />
                    <span>🔄 Rotate All Modes</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-stone-200">
                    <input
                      type="checkbox"
                      checked={selfPlayConfig.superPowerUpsEnabled}
                      onChange={(e) =>
                        setSelfPlayConfig((c) => ({
                          ...c,
                          superPowerUpsEnabled: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 accent-purple-400"
                    />
                    <span>⚡ Super Power-Ups</span>
                  </label>
                  <label
                    className={`flex cursor-pointer items-center gap-2 text-[11px] font-semibold ${
                      selfPlayConfig.targetMatches > 0 ? 'text-emerald-200' : 'text-stone-500'
                    }`}
                    title="Select 5, 10, or 25 Matches to enable automatic patching on batch finish"
                  >
                    <input
                      type="checkbox"
                      disabled={selfPlayConfig.targetMatches <= 0}
                      checked={Boolean(selfPlayConfig.autoPatchOnFinish) && selfPlayConfig.targetMatches > 0}
                      onChange={(e) =>
                        setSelfPlayConfig((c) => ({ ...c, autoPatchOnFinish: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 accent-emerald-400"
                    />
                    <span>🤖 Auto-Patch Batch</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setTrainingLabOpen(false);
                    onStartSelfPlayTraining?.(selfPlayConfig);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-300 px-4 py-3 text-sm font-black text-stone-950 shadow-lg shadow-cyan-500/25 transition hover:brightness-110"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Launch AI Self-Play Training ({selfPlayConfig.botCount} Bots • {selfPlayConfig.speedMultiplier}×)
                </button>
              </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
