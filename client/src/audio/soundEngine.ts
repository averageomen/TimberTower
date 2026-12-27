import type { PowerUpType } from '../types';

export type MusicTrack = 'MENU' | 'WAITING' | 'GAME' | 'NONE';

export type BlockSoundMaterial = 'WOOD' | 'METAL' | 'ICE' | 'GLUE';

export type GlobalSoundEvent =
  | { type: 'SELECT'; material?: BlockSoundMaterial }
  | { type: 'PLACE'; material?: BlockSoundMaterial }
  | { type: 'IMPACT'; intensity: number; material?: BlockSoundMaterial }
  | { type: 'SLIDE'; speed: number; material?: BlockSoundMaterial }
  | { type: 'STOP_SLIDE' }
  | { type: 'COLLAPSE' }
  | { type: 'EXPLOSION' }
  | { type: 'MC_BURN' }
  | { type: 'ABILITY'; ability: PowerUpType }
  | { type: 'POWERUP_SPAWN' }
  | { type: 'POWERUP_COLLECT' }
  | { type: 'LEAD_TRANSFORM' }
  | { type: 'SUPERGLUE_BOND' }
  | { type: 'MIRAGE_TRAP' }
  | { type: 'BLINK_TELEPORT' }
  | { type: 'BOUNCY_BOUNCE' }
  | { type: 'PIGEON_POOP' }
  | { type: 'HEAVENLY_DISALLOW' }
  | { type: 'SMASH_KO' }
  | { type: 'TUNGSTEN_TRANSFORM' }
  | { type: 'SUPER_PULL' }
  | { type: 'INFERNO_BURN' };

type SoundKey =
  | 'wood_tap'
  | 'wood_place'
  | 'wood_slide'
  | 'metal_tap'
  | 'metal_place'
  | 'metal_impact'
  | 'powerup_spawn'
  | 'lego_break'
  | 'crash'
  | 'explosion'
  | 'turn_chime'
  | 'tick'
  | 'mc_burn'
  | 'meme_ice_block'
  | 'meme_burning_hand'
  | 'meme_return_receipt'
  | 'meme_lead_block'
  | 'meme_superglue'
  | 'meme_superglue_bond'
  | 'meme_double_pull'
  | 'meme_easy_extract'
  | 'meme_shot_clock'
  | 'meme_mirage_spawn'
  | 'meme_mirage_trap'
  | 'meme_blink_place'
  | 'meme_smoke_screen'
  | 'meme_karate_flick'
  | 'meme_smash_ko'
  | 'meme_speedrun_wager'
  | 'meme_loosest_ping'
  | 'meme_shim'
  | 'meme_zone_call'
  | 'meme_pigeon_landing'
  | 'meme_disco_fever'
  | 'meme_bouncy_castle'
  | 'meme_piece_on_hand'
  | 'meme_baby_oil'
  | 'meme_the_rapture'
  | 'heavenly_disallow'
  | 'meme_divine_intervention'
  | 'meme_smite'
  | 'meme_this_aint_mine'
  | 'meme_law_and_order'
  | 'meme_tungsten_block'
  | 'meme_eagle_landing'
  | 'meme_mirage_hell'
  | 'meme_super_pull'
  | 'meme_inferno_burn'
  | 'meme_pigeon_poop'
  | 'emote_fire'
  | 'emote_clap'
  | 'emote_shock'
  | 'emote_wood'
  | 'emote_laugh'
  | 'emote_boom';

const SOUND_SOURCES: Record<SoundKey, { local: string; remote: string }> = {
  wood_tap: {
    local: './sounds/wood_tap.ogg',
    remote: 'https://actions.google.com/sounds/v1/cartoon/wood_plank_flicks.ogg',
  },
  wood_place: {
    local: './sounds/wood_place.ogg',
    remote: 'https://actions.google.com/sounds/v1/doors/knock_on_wooden_door.ogg',
  },
  wood_slide: {
    local: './sounds/wood_slide.ogg',
    remote: 'https://actions.google.com/sounds/v1/doors/wood_door_open.ogg',
  },
  metal_tap: {
    local: './sounds/metal_tap.ogg',
    remote: 'https://actions.google.com/sounds/v1/impacts/crash_metal_sweetener_distant.ogg',
  },
  metal_place: {
    local: './sounds/metal_place.ogg',
    remote: 'https://actions.google.com/sounds/v1/impacts/dumpster_door_hit.ogg',
  },
  metal_impact: {
    local: './sounds/metal_impact.ogg',
    remote: 'https://actions.google.com/sounds/v1/impacts/metal_crash.ogg',
  },
  powerup_spawn: {
    local: './sounds/powerup_spawn.ogg',
    remote: 'https://actions.google.com/sounds/v1/cartoon/magic_chime.ogg',
  },
  lego_break: {
    local: './sounds/lego_break.mp3',
    remote: 'https://www.myinstants.com/media/sounds/lego-breaking.mp3',
  },
  crash: {
    local: './sounds/crash.ogg',
    remote: 'https://actions.google.com/sounds/v1/impacts/crash.ogg',
  },
  explosion: {
    local: './sounds/explosion.ogg',
    remote: 'https://actions.google.com/sounds/v1/weapons/big_explosion_cut_off.ogg',
  },
  turn_chime: {
    local: './sounds/turn_chime.ogg',
    remote: 'https://actions.google.com/sounds/v1/cartoon/pop.ogg',
  },
  tick: {
    local: './sounds/tick.ogg',
    remote: 'https://actions.google.com/sounds/v1/alarms/beep_short.ogg',
  },
  mc_burn: {
    local: './sounds/mc_burn.mp3',
    remote: 'https://www.myinstants.com/media/sounds/minecraft-damage_OTtnom6.mp3',
  },
  meme_ice_block: {
    local: './sounds/meme_ice_block.mp3',
    remote: 'https://www.myinstants.com/media/sounds/bing-chilling.mp3',
  },
  meme_burning_hand: {
    local: './sounds/meme_burning_hand.mp3',
    remote: 'https://www.myinstants.com/media/sounds/mama-dat-burn.mp3',
  },
  meme_return_receipt: {
    local: './sounds/meme_return_receipt.mp3',
    remote: 'https://www.myinstants.com/media/sounds/nope.mp3',
  },
  meme_lead_block: {
    local: './sounds/meme_lead_block.mp3',
    remote: 'https://www.myinstants.com/media/sounds/jixaw-metal-pipe-falling-sound.mp3',
  },
  meme_superglue: {
    local: './sounds/meme_superglue.mp3',
    remote: 'https://www.myinstants.com/media/sounds/thats-a-lotta-damage.mp3',
  },
  meme_superglue_bond: {
    local: './sounds/meme_superglue_bond.mp3',
    remote: 'https://www.myinstants.com/media/sounds/slap-sound-effect-free.mp3',
  },
  meme_double_pull: {
    local: './sounds/meme_double_pull.mp3',
    remote: 'https://www.myinstants.com/media/sounds/halo-double-kill.mp3',
  },
  meme_easy_extract: {
    local: './sounds/meme_easy_extract.mp3',
    remote: 'https://www.myinstants.com/media/sounds/za-warudo-stop-time-sound.mp3',
  },
  meme_shot_clock: {
    local: './sounds/meme_shot_clock.mp3',
    remote: 'https://www.myinstants.com/media/sounds/run-vine-sound-effect.mp3',
  },
  meme_mirage_spawn: {
    local: './sounds/meme_mirage_spawn.mp3',
    remote: 'https://www.myinstants.com/media/sounds/among-us-role-reveal-sound.mp3',
  },
  meme_mirage_trap: {
    local: './sounds/meme_mirage_trap.mp3',
    remote: 'https://www.myinstants.com/media/sounds/goofy-yell.mp3',
  },
  meme_blink_place: {
    local: './sounds/meme_blink_place.mp3',
    remote: 'https://www.myinstants.com/media/sounds/dbz-teleport.mp3',
  },
  meme_smoke_screen: {
    local: './sounds/meme_smoke_screen.mp3',
    remote: 'https://www.myinstants.com/media/sounds/snoop-dogg-smoke-weed-everyday.mp3',
  },
  meme_karate_flick: {
    local: './sounds/meme_karate_flick.mp3',
    remote: 'https://www.myinstants.com/media/sounds/finishing-hit-super-smash-bros-ultimate.mp3',
  },
  meme_smash_ko: {
    local: './sounds/meme_smash_ko.mp3',
    remote: 'https://www.myinstants.com/media/sounds/super-smash-bros-ultimate-blast-zone.mp3',
  },
  meme_speedrun_wager: {
    local: './sounds/meme_speedrun_wager.mp3',
    remote: 'https://www.myinstants.com/media/sounds/i-am-speed.mp3',
  },
  meme_loosest_ping: {
    local: './sounds/meme_loosest_ping.mp3',
    remote: 'https://www.myinstants.com/media/sounds/sonar-ping-effect.mp3',
  },
  meme_shim: {
    local: './sounds/meme_shim.mp3',
    remote: 'https://www.myinstants.com/media/sounds/improved-bonk-sound.mp3',
  },
  meme_zone_call: {
    local: './sounds/meme_zone_call.mp3',
    remote: 'https://www.myinstants.com/media/sounds/mlg-horns-sound-effect.mp3',
  },
  meme_pigeon_landing: {
    local: './sounds/meme_pigeon_landing.mp3',
    remote: 'https://www.myinstants.com/media/sounds/mourning-dove-call.mp3',
  },
  meme_disco_fever: {
    local: './sounds/meme_disco_fever.mp3',
    remote: 'https://www.myinstants.com/media/sounds/boogie-bomb.mp3',
  },
  meme_bouncy_castle: {
    local: './sounds/meme_bouncy_castle.mp3',
    remote: 'https://www.myinstants.com/media/sounds/cartoon-boing_7vRWDlc.mp3',
  },
  meme_piece_on_hand: {
    local: './sounds/meme_piece_on_hand.mp3',
    remote: 'https://www.myinstants.com/media/sounds/zelda-oot-item-get.mp3',
  },
  meme_baby_oil: {
    local: './sounds/meme_baby_oil.mp3',
    remote: 'https://www.myinstants.com/media/sounds/baby-oil.mp3',
  },
  meme_the_rapture: {
    local: './sounds/meme_the_rapture.mp3',
    remote: 'https://www.myinstants.com/media/sounds/angelchoirmarktreekort.mp3',
  },
  heavenly_disallow: {
    local: './sounds/heavenly_disallow.mp3',
    remote: 'https://www.myinstants.com/media/sounds/heaven-sound-effect.mp3',
  },
  meme_divine_intervention: {
    local: './sounds/meme_divine_intervention.mp3',
    remote: 'https://www.myinstants.com/media/sounds/heaven-sound-effect_SWUBRqc.mp3',
  },
  meme_smite: {
    local: './sounds/meme_smite.mp3',
    remote: 'https://www.myinstants.com/media/sounds/loud-lightning-strike.mp3',
  },
  meme_this_aint_mine: {
    local: './sounds/meme_this_aint_mine.mp3',
    remote: 'https://www.myinstants.com/media/sounds/yeet-sound-effect.mp3',
  },
  meme_law_and_order: {
    local: './sounds/meme_law_and_order.mp3',
    remote: 'https://www.myinstants.com/media/sounds/dun_dun_1.mp3',
  },
  meme_tungsten_block: {
    local: './sounds/meme_tungsten_block.mp3',
    remote: 'https://www.myinstants.com/media/sounds/minecraft-anvil-landing.mp3',
  },
  meme_eagle_landing: {
    local: './sounds/meme_eagle_landing.mp3',
    remote: 'https://www.myinstants.com/media/sounds/eagle-screech.mp3',
  },
  meme_mirage_hell: {
    local: './sounds/meme_mirage_hell.mp3',
    remote: 'https://www.myinstants.com/media/sounds/among-us-impostor-sound-effect-0-5x-speed.mp3',
  },
  meme_super_pull: {
    local: './sounds/meme_super_pull.mp3',
    remote: 'https://www.myinstants.com/media/sounds/01-power-up-mario.mp3',
  },
  meme_inferno_burn: {
    local: './sounds/meme_inferno_burn.mp3',
    remote: 'https://www.myinstants.com/media/sounds/fire-whoosh.mp3',
  },
  meme_pigeon_poop: {
    local: './sounds/meme_pigeon_poop.mp3',
    remote: 'https://www.myinstants.com/media/sounds/fart-with-reverb.mp3',
  },
  emote_fire: {
    local: './sounds/emote_fire.mp3',
    remote: 'https://www.myinstants.com/media/sounds/faaah.mp3',
  },
  emote_clap: {
    local: './sounds/emote_clap.mp3',
    remote: 'https://www.myinstants.com/media/sounds/claps-with-cheers-audience.mp3',
  },
  emote_shock: {
    local: './sounds/emote_shock.mp3',
    remote: 'https://www.myinstants.com/media/sounds/wthomg-pt-2.mp3',
  },
  emote_wood: {
    local: './sounds/emote_wood.mp3',
    remote: 'https://www.myinstants.com/media/sounds/bonk_7zPAD7C.mp3',
  },
  emote_laugh: {
    local: './sounds/emote_laugh.mp3',
    remote: 'https://www.myinstants.com/media/sounds/cat-laugh-meme-1.mp3',
  },
  emote_boom: {
    local: './sounds/emote_boom.mp3',
    remote: 'https://www.myinstants.com/media/sounds/vine-boom-sound-meme.mp3',
  },
};

const ABILITY_MEME_MAP: Record<PowerUpType, { key: SoundKey; volume: number; maxDur?: number }> = {
  ICE_BLOCK: { key: 'meme_ice_block', volume: 0.62, maxDur: 2.2 },
  BURNING_HAND: { key: 'meme_burning_hand', volume: 0.62, maxDur: 3.2 },
  RETURN_RECEIPT: { key: 'meme_return_receipt', volume: 0.62, maxDur: 1.8 },
  LEAD_BLOCK: { key: 'meme_lead_block', volume: 0.52, maxDur: 2.2 },
  SUPERGLUE: { key: 'meme_superglue', volume: 0.62, maxDur: 2.2 },
  DOUBLE_PULL: { key: 'meme_double_pull', volume: 0.62, maxDur: 2.2 },
  EASY_EXTRACT: { key: 'meme_easy_extract', volume: 0.56, maxDur: 2.8 },
  SHOT_CLOCK: { key: 'meme_shot_clock', volume: 0.56, maxDur: 2.8 },
  MIRAGE_BLOCK: { key: 'meme_mirage_spawn', volume: 0.56, maxDur: 2.6 },
  BLINK_PLACE: { key: 'meme_blink_place', volume: 0.64, maxDur: 1.5 },
  SMOKE_SCREEN: { key: 'meme_smoke_screen', volume: 0.56, maxDur: 2.8 },
  KARATE_FLICK: { key: 'meme_karate_flick', volume: 0.86, maxDur: 3.2 },
  SPEEDRUN_WAGER: { key: 'meme_speedrun_wager', volume: 0.62, maxDur: 3.2 },
  LOOSEST_PING: { key: 'meme_loosest_ping', volume: 0.85, maxDur: 3.4 },
  SHIM: { key: 'meme_shim', volume: 0.66, maxDur: 1.8 },
  ZONE_CALL: { key: 'meme_zone_call', volume: 0.56, maxDur: 2.6 },
  PIGEON_LANDING: { key: 'meme_pigeon_landing', volume: 0.72, maxDur: 2.8 },
  DISCO_FEVER: { key: 'meme_disco_fever', volume: 0.0, maxDur: 0.05 }, // Handled by 10s looping disco music track
  BOUNCY_CASTLE: { key: 'meme_bouncy_castle', volume: 0.68, maxDur: 1.6 },
  PIECE_ON_HAND: { key: 'meme_piece_on_hand', volume: 0.68, maxDur: 2.8 },
  BABY_OIL: { key: 'meme_baby_oil', volume: 0.66, maxDur: 3.6 },
  THE_RAPTURE: { key: 'meme_the_rapture', volume: 0.78, maxDur: 3.4 },
  DIVINE_INTERVENTION: { key: 'meme_divine_intervention', volume: 0.74, maxDur: 3.2 },
  SMITE: { key: 'meme_smite', volume: 0.78, maxDur: 2.6 },
  THIS_AINT_MINE: { key: 'meme_this_aint_mine', volume: 0.78, maxDur: 2.4 },
  LAW_AND_ORDER: { key: 'meme_law_and_order', volume: 0.85, maxDur: 2.6 },
  STANDOFF: { key: 'meme_karate_flick', volume: 0.0, maxDur: 0.05 }, // Handled by procedural showdown horn in playAbility
  SUPER_SMITE: { key: 'meme_smite', volume: 0.92, maxDur: 3.0 },
  EAGLE_LANDING: { key: 'meme_eagle_landing', volume: 0.82, maxDur: 3.0 },
  MIRAGE_HELL: { key: 'meme_mirage_hell', volume: 0.8, maxDur: 3.2 },
  TUNGSTEN_BLOCK: { key: 'meme_tungsten_block', volume: 0.88, maxDur: 2.2 },
  ROW_CALL: { key: 'meme_zone_call', volume: 0.68, maxDur: 2.6 },
  DIVINE_PROTECTION: { key: 'meme_divine_intervention', volume: 0.84, maxDur: 3.4 },
  INFERNO: { key: 'meme_inferno_burn', volume: 0.88, maxDur: 2.4 },
  DIDDY_PARTY: { key: 'meme_baby_oil', volume: 0.84, maxDur: 3.8 },
  PERFECT_ALIGNMENT: { key: 'meme_law_and_order', volume: 0.92, maxDur: 2.8 },
  RACEOFF: { key: 'meme_karate_flick', volume: 0.0, maxDur: 0.05 }, // Handled by procedural rift + turbo rev in playAbility
};

const EMOTE_SOUND_MAP: Record<string, SoundKey> = {
  '🔥': 'emote_fire',
  '👏': 'emote_clap',
  '😱': 'emote_shock',
  '🪵': 'emote_wood',
  '😂': 'emote_laugh',
  '💥': 'emote_boom',
};

const MUSIC_SOURCES: Record<Exclude<MusicTrack, 'NONE'>, { local: string; remote: string }> = {
  MENU: {
    local: './sounds/jazz_menu.mp3',
    remote: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Lobby%20Time.mp3',
  },
  WAITING: {
    local: './sounds/jazz_waiting.mp3',
    remote: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Jazz%20Brunch.mp3',
  },
  GAME: {
    local: './sounds/jazz_game.mp3',
    remote: 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Bossa%20Antigua.mp3',
  },
};

const MUSIC_VOLUME = 0.22;
const EMOTE_VOLUME = 0.28;
const SFX_VOL_STORAGE_KEY = 'timber_stack_sfx_volume_v1';
const MUSIC_VOL_STORAGE_KEY = 'timber_stack_music_volume_v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxMasterGain: GainNode | null = null;
  private muted = false;
  private sfxVolume = 1.0;
  private musicVolume = 1.0;
  private emoteSoundsMuted = false;

  // Raceoff continuous realistic engine audio nodes & Mario Kart style procedural music timer
  private raceEngineNodes: {
    oscSub: OscillatorNode;
    oscMain: OscillatorNode;
    oscHarm: OscillatorNode;
    intakeFilter: BiquadFilterNode;
    exhaustFilter: BiquadFilterNode;
    masterGain: GainNode;
    tireNoise: AudioBufferSourceNode;
    tireFilter: BiquadFilterNode;
    tireGain: GainNode;
  } | null = null;
  private raceMusicIntervalId: number | null = null;
  private raceMusicStep = 0;
  private raceMusicFinalLap = false;
  private buffers = new Map<SoundKey, AudioBuffer>();
  private loadingPromise: Promise<void> | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private slideSource: AudioBufferSourceNode | null = null;
  private slideGain: GainNode | null = null;
  private metalSlideSource: AudioBufferSourceNode | null = null;
  private metalSlideGain: GainNode | null = null;
  private iceSlideSource: AudioBufferSourceNode | null = null;
  private iceSlideGain: GainNode | null = null;

  private currentTrack: MusicTrack = 'NONE';
  private musicElements = new Map<Exclude<MusicTrack, 'NONE'>, HTMLAudioElement>();
  private discoAudio: HTMLAudioElement | null = null;
  private discoMusicActive = false;

  private broadcaster: ((event: GlobalSoundEvent) => void) | null = null;
  private slideStopTimeout: number | null = null;

  private lastImpactAt = 0;
  private lastImpactBroadcastAt = 0;
  private lastHoverAt = 0;
  private lastPlaceAt = 0;
  private lastSlideBroadcastAt = 0;
  private lastCollapseAt = 0;
  private lastExplosionAt = 0;
  private lastPowerUpSpawnAt = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const savedSfx = window.localStorage.getItem(SFX_VOL_STORAGE_KEY);
        if (savedSfx !== null) {
          const v = Number(savedSfx);
          if (Number.isFinite(v)) this.sfxVolume = Math.max(0, Math.min(1, v));
        }
        const savedMusic = window.localStorage.getItem(MUSIC_VOL_STORAGE_KEY);
        if (savedMusic !== null) {
          const v = Number(savedMusic);
          if (Number.isFinite(v)) this.musicVolume = Math.max(0, Math.min(1, v));
        }
      } catch {
        // Ignore storage errors
      }
      const onFirstGesture = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', onFirstGesture, { once: true });
      window.addEventListener('keydown', onFirstGesture, { once: true });
    }
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public setSfxVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 1));
    this.sfxVolume = clamped;
    if (this.sfxMasterGain && this.ctx) {
      this.sfxMasterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
    try {
      window.localStorage.setItem(SFX_VOL_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore
    }
  }

  public getMusicVolume(): number {
    return this.musicVolume;
  }

  public setMusicVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 1));
    this.musicVolume = clamped;
    for (const audio of this.musicElements.values()) {
      audio.volume = MUSIC_VOLUME * clamped;
    }
    if (this.discoAudio) {
      this.discoAudio.volume = 0.5 * clamped;
    }
    try {
      window.localStorage.setItem(MUSIC_VOL_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore
    }
  }

  private getSfxOutput(ctx: AudioContext): AudioNode {
    if (!this.sfxMasterGain) {
      this.sfxMasterGain = ctx.createGain();
      this.sfxMasterGain.gain.value = this.sfxVolume;
      this.sfxMasterGain.connect(ctx.destination);
    }
    return this.sfxMasterGain;
  }

  public setBroadcaster(fn: ((event: GlobalSoundEvent) => void) | null): void {
    this.broadcaster = fn;
  }

  public playRemoteEvent(event: GlobalSoundEvent): void {
    switch (event.type) {
      case 'SELECT':
        this.playSelect(false, event.material ?? 'WOOD');
        break;
      case 'PLACE':
        this.playPlace(false, event.material ?? 'WOOD');
        break;
      case 'IMPACT':
        this.playImpact(event.intensity, false, event.material ?? 'WOOD');
        break;
      case 'SLIDE':
        this.updateSlide(event.speed, false, event.material ?? 'WOOD');
        break;
      case 'STOP_SLIDE':
        this.stopSlide(false);
        break;
      case 'COLLAPSE':
        this.playCollapse(false);
        break;
      case 'EXPLOSION':
        this.playExplosion(false);
        break;
      case 'MC_BURN':
        this.playBurnTick(false);
        break;
      case 'ABILITY':
        this.playAbility(event.ability, false);
        break;
      case 'POWERUP_SPAWN':
        this.playPowerUpSpawn(false);
        break;
      case 'POWERUP_COLLECT':
        this.playPowerUpCollect(false);
        break;
      case 'LEAD_TRANSFORM':
        this.playLeadTransform(false);
        break;
      case 'SUPERGLUE_BOND':
        this.playSuperglueBond(false);
        break;
      case 'MIRAGE_TRAP':
        this.playMirageTrap(false);
        break;
      case 'BLINK_TELEPORT':
        this.playBlinkTeleport(false);
        break;
      case 'BOUNCY_BOUNCE':
        this.playBouncyBounce(false);
        break;
      case 'PIGEON_POOP':
        this.playPigeonPoop(false);
        break;
      case 'HEAVENLY_DISALLOW':
        this.playHeavenlyDisallow(false);
        break;
      case 'SMASH_KO':
        this.playSmashKo(false);
        break;
      case 'TUNGSTEN_TRANSFORM':
        this.playTungstenTransform(false);
        break;
      case 'SUPER_PULL':
        this.playSuperPull(false);
        break;
      case 'INFERNO_BURN':
        this.playInfernoBurn(false);
        break;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.loadingPromise) {
      this.loadingPromise = this.preloadAll(this.ctx);
    }

    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private async fetchAndDecode(
    ctx: AudioContext,
    url: string
  ): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  private async preloadAll(ctx: AudioContext): Promise<void> {
    const keys = Object.keys(SOUND_SOURCES) as SoundKey[];
    await Promise.all(
      keys.map(async (key) => {
        const entry = SOUND_SOURCES[key];
        const decoded =
          (await this.fetchAndDecode(ctx, entry.local)) ??
          (await this.fetchAndDecode(ctx, entry.remote));
        if (decoded) {
          this.buffers.set(key, decoded);
        }
      })
    );
    this.ensureSlideLoops(ctx);
  }

  private ensureSlideLoops(ctx: AudioContext): void {
    // 1. Wood slide loop
    if (!this.slideSource || !this.slideGain) {
      const buffer = this.buffers.get('wood_slide');
      if (buffer) {
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1800;

        const gain = ctx.createGain();
        gain.gain.value = 0;

        source.connect(filter);
        filter.connect(gain);
        gain.connect(this.getSfxOutput(ctx));
        source.start();

        this.slideSource = source;
        this.slideGain = gain;
      }
    }

    // 2. Heavy Metal scrape loop (for Lead Blocks)
    if (!this.metalSlideSource || !this.metalSlideGain) {
      const noise = this.getNoiseBuffer(ctx);
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;

      const lowGrind = ctx.createBiquadFilter();
      lowGrind.type = 'bandpass';
      lowGrind.frequency.value = 420;
      lowGrind.Q.value = 4.2;

      const steelRing = ctx.createBiquadFilter();
      steelRing.type = 'bandpass';
      steelRing.frequency.value = 1650;
      steelRing.Q.value = 7.5;

      const highShriek = ctx.createBiquadFilter();
      highShriek.type = 'bandpass';
      highShriek.frequency.value = 3120;
      highShriek.Q.value = 10;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      const g1 = ctx.createGain();
      g1.gain.value = 0.7;
      const g2 = ctx.createGain();
      g2.gain.value = 0.45;
      const g3 = ctx.createGain();
      g3.gain.value = 0.22;

      source.connect(lowGrind);
      source.connect(steelRing);
      source.connect(highShriek);
      lowGrind.connect(g1);
      steelRing.connect(g2);
      highShriek.connect(g3);
      g1.connect(gain);
      g2.connect(gain);
      g3.connect(gain);
      gain.connect(this.getSfxOutput(ctx));
      source.start();

      this.metalSlideSource = source;
      this.metalSlideGain = gain;
    }

    // 3. Slippery Ice glide loop (for Ice Blocks)
    if (!this.iceSlideSource || !this.iceSlideGain) {
      const noise = this.getNoiseBuffer(ctx);
      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;

      const frostFilter = ctx.createBiquadFilter();
      frostFilter.type = 'bandpass';
      frostFilter.frequency.value = 4400;
      frostFilter.Q.value = 2.6;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      source.connect(frostFilter);
      frostFilter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.iceSlideSource = source;
      this.iceSlideGain = gain;
    }
  }

  private playBuffer(
    key: SoundKey,
    volume = 0.7,
    playbackRate = 1,
    delaySec = 0,
    maxDurationSec?: number
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const buffer = this.buffers.get(key);
    if (!buffer) return;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = playbackRate;

    const gain = ctx.createGain();
    const startAt = ctx.currentTime + delaySec;
    gain.gain.setValueAtTime(volume, startAt);

    if (maxDurationSec && maxDurationSec < buffer.duration) {
      gain.gain.setValueAtTime(volume, startAt + Math.max(0.05, maxDurationSec - 0.1));
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + maxDurationSec);
      source.connect(gain);
      gain.connect(this.getSfxOutput(ctx));
      source.start(startAt, 0, maxDurationSec + 0.02);
    } else {
      source.connect(gain);
      gain.connect(this.getSfxOutput(ctx));
      source.start(startAt);
    }
  }

  private playTone(
    ctx: AudioContext,
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    volume: number,
    type: OscillatorType = 'sine',
    delaySec = 0
  ): void {
    const startAt = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), startAt);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startAt + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + Math.min(0.015, durationSec * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

    osc.connect(gain);
    gain.connect(this.getSfxOutput(ctx));
    osc.start(startAt);
    osc.stop(startAt + durationSec + 0.02);
  }

  private playSynthMetalRing(ctx: AudioContext, intensity = 0.7, pitchScale = 1, delaySec = 0): void {
    const base = 390 * pitchScale;
    const partials: Array<[number, number, number]> = [
      [1.0, 0.22, 0.28],
      [2.14, 0.14, 0.22],
      [3.41, 0.09, 0.16],
      [5.18, 0.05, 0.11],
    ];
    for (const [ratio, amp, dur] of partials) {
      this.playTone(
        ctx,
        base * ratio,
        base * ratio * 0.992,
        dur,
        amp * intensity,
        ratio === 1 ? 'triangle' : 'sine',
        delaySec
      );
    }
    this.playTone(ctx, 130 * pitchScale, 48 * pitchScale, 0.16, 0.26 * intensity, 'sine', delaySec);
  }

  private playSynthIceClink(ctx: AudioContext, intensity = 0.65, pitchScale = 1, delaySec = 0): void {
    const freqs = [2450, 3680, 5240];
    freqs.forEach((f, idx) => {
      this.playTone(
        ctx,
        f * pitchScale,
        f * pitchScale * 1.01,
        0.13 - idx * 0.025,
        (0.11 - idx * 0.025) * intensity,
        'sine',
        delaySec + idx * 0.008
      );
    });
  }

  private getOrCreateMusicElement(
    track: Exclude<MusicTrack, 'NONE'>
  ): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;

    let audio = this.musicElements.get(track);
    if (!audio) {
      const source = MUSIC_SOURCES[track];
      audio = new Audio(source.local);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = MUSIC_VOLUME * this.musicVolume;

      let triedRemote = false;
      audio.addEventListener('error', () => {
        if (triedRemote) return;
        triedRemote = true;
        audio!.src = source.remote;
        audio!.load();
        if (this.currentTrack === track && !this.muted) {
          void audio!.play().catch(() => {});
        }
      });

      this.musicElements.set(track, audio);
    }
    return audio;
  }

  private startCurrentMusic(resetTime = false): void {
    if (this.muted || this.currentTrack === 'NONE' || this.discoMusicActive) return;
    const audio = this.getOrCreateMusicElement(this.currentTrack);
    if (!audio) return;

    if (resetTime) {
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore if audio metadata is not ready yet
      }
    }

    if (audio.paused) {
      void audio.play().catch(() => {});
    }
  }

  public setDiscoMusicActive(active: boolean): void {
    if (this.discoMusicActive === active) return;
    this.discoMusicActive = active;

    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;

    if (active) {
      // Mute/pause base jazz music while Disco Fever is active
      for (const audio of this.musicElements.values()) {
        if (!audio.paused) {
          audio.pause();
        }
      }
      if (!this.discoAudio) {
        const src = SOUND_SOURCES.meme_disco_fever;
        const audio = new Audio(src.local);
        audio.loop = true;
        audio.preload = 'auto';
        audio.volume = 0.5 * this.musicVolume;
        let triedRemote = false;
        audio.addEventListener('error', () => {
          if (triedRemote) return;
          triedRemote = true;
          audio.src = src.remote;
          audio.load();
          if (this.discoMusicActive && !this.muted) {
            void audio.play().catch(() => {});
          }
        });
        this.discoAudio = audio;
      }
      try {
        this.discoAudio.currentTime = 0;
      } catch {
        // Ignore
      }
      if (!this.muted) {
        void this.discoAudio.play().catch(() => {});
      }
    } else {
      if (this.discoAudio && !this.discoAudio.paused) {
        this.discoAudio.pause();
      }
      if (!this.muted) {
        this.startCurrentMusic(false);
      }
    }
  }

  public setMusicTrack(track: MusicTrack): void {
    const changed = this.currentTrack !== track;
    this.currentTrack = track;

    for (const [key, audio] of this.musicElements.entries()) {
      if (key !== track && !audio.paused) {
        audio.pause();
      }
    }

    if (track === 'NONE' || this.muted) {
      return;
    }

    this.startCurrentMusic(changed);
  }

  public unlock(): void {
    this.ensureContext();
    this.startCurrentMusic(false);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      if (this.ctx) {
        const now = this.ctx.currentTime;
        this.slideGain?.gain.setTargetAtTime(0, now, 0.03);
        this.metalSlideGain?.gain.setTargetAtTime(0, now, 0.03);
        this.iceSlideGain?.gain.setTargetAtTime(0, now, 0.03);
      }
      for (const audio of this.musicElements.values()) {
        if (!audio.paused) {
          audio.pause();
        }
      }
      if (this.discoAudio && !this.discoAudio.paused) {
        this.discoAudio.pause();
      }
    } else {
      this.ensureContext();
      if (this.discoMusicActive && this.discoAudio) {
        void this.discoAudio.play().catch(() => {});
      } else {
        this.startCurrentMusic(false);
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setEmoteSoundsMuted(muted: boolean): void {
    this.emoteSoundsMuted = muted;
  }

  public isEmoteSoundsMuted(): boolean {
    return this.emoteSoundsMuted;
  }

  public playEmote(emoji: string): void {
    if (this.muted || this.emoteSoundsMuted) return;
    const key = EMOTE_SOUND_MAP[emoji];
    if (!key) return;
    this.playBuffer(key, EMOTE_VOLUME, 1.0);
  }

  public updateSlide(
    speed: number,
    broadcast = true,
    material: BlockSoundMaterial = 'WOOD'
  ): void {
    const clamped = Math.min(Math.max(speed, 0), 10);
    const nowMs = performance.now();

    if (broadcast && this.broadcaster && nowMs - this.lastSlideBroadcastAt >= 80) {
      this.lastSlideBroadcastAt = nowMs;
      this.broadcaster({ type: 'SLIDE', speed: clamped, material });
    }

    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureSlideLoops(ctx);

    if (this.slideStopTimeout !== null) {
      window.clearTimeout(this.slideStopTimeout);
      this.slideStopTimeout = null;
    }

    if (!broadcast && clamped > 0.12) {
      this.slideStopTimeout = window.setTimeout(() => {
        this.slideStopTimeout = null;
        this.stopSlide(false);
      }, 220);
    }

    const now = ctx.currentTime;
    const isActive = clamped > 0.12;

    if (material === 'METAL') {
      const metalGainVal = isActive ? Math.min(0.28, clamped * 0.05) : 0;
      this.slideGain?.gain.setTargetAtTime(0, now, 0.03);
      this.iceSlideGain?.gain.setTargetAtTime(0, now, 0.03);
      this.metalSlideGain?.gain.setTargetAtTime(metalGainVal, now, 0.04);
      this.metalSlideSource?.playbackRate.setTargetAtTime(0.72 + clamped * 0.06, now, 0.05);
      return;
    }

    if (material === 'ICE') {
      const iceGainVal = isActive ? Math.min(0.22, clamped * 0.04) : 0;
      this.slideGain?.gain.setTargetAtTime(0, now, 0.03);
      this.metalSlideGain?.gain.setTargetAtTime(0, now, 0.03);
      this.iceSlideGain?.gain.setTargetAtTime(iceGainVal, now, 0.04);
      this.iceSlideSource?.playbackRate.setTargetAtTime(0.95 + clamped * 0.07, now, 0.05);
      return;
    }

    const activeGain = isActive ? Math.min(0.32, clamped * 0.055) : 0;
    this.metalSlideGain?.gain.setTargetAtTime(0, now, 0.03);
    this.iceSlideGain?.gain.setTargetAtTime(0, now, 0.03);
    this.slideGain?.gain.setTargetAtTime(activeGain, now, 0.04);
    this.slideSource?.playbackRate.setTargetAtTime(0.85 + clamped * 0.08, now, 0.05);
  }

  public stopSlide(broadcast = true): void {
    if (this.slideStopTimeout !== null) {
      window.clearTimeout(this.slideStopTimeout);
      this.slideStopTimeout = null;
    }
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'STOP_SLIDE' });
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.slideGain?.gain.setTargetAtTime(0, now, 0.03);
    this.metalSlideGain?.gain.setTargetAtTime(0, now, 0.03);
    this.iceSlideGain?.gain.setTargetAtTime(0, now, 0.03);
  }

  public playHover(legal = true, material: BlockSoundMaterial = 'WOOD'): void {
    const nowMs = performance.now();
    if (nowMs - this.lastHoverAt < 75) return;
    this.lastHoverAt = nowMs;

    if (this.muted) return;
    const ctx = this.ensureContext();

    if (material === 'METAL') {
      this.playBuffer('metal_tap', legal ? 0.2 : 0.12, legal ? 1.45 : 0.78, 0, 0.14);
      if (ctx) {
        this.playTone(ctx, legal ? 1480 : 620, legal ? 1420 : 540, 0.07, legal ? 0.06 : 0.04, 'triangle');
      }
      return;
    }

    if (material === 'ICE') {
      if (ctx) {
        this.playSynthIceClink(ctx, legal ? 0.35 : 0.2, legal ? 1.1 : 0.75);
      }
      return;
    }

    if (material === 'GLUE') {
      if (ctx) {
        this.playTone(ctx, 210, 120, 0.08, 0.12, 'sine');
      }
      return;
    }

    this.playBuffer('wood_tap', legal ? 0.18 : 0.12, legal ? 1.35 : 0.72, 0, 0.12);
  }

  public playSelect(broadcast = true, material: BlockSoundMaterial = 'WOOD'): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'SELECT', material });
    }
    if (this.muted) return;
    const ctx = this.ensureContext();

    if (material === 'METAL') {
      this.playBuffer('metal_place', 0.44, 1.22, 0, 0.26);
      if (ctx) {
        this.playSynthMetalRing(ctx, 0.55, 1.12);
      }
      return;
    }

    if (material === 'ICE') {
      if (ctx) {
        this.playSynthIceClink(ctx, 0.75, 1.05);
      }
      return;
    }

    this.playBuffer('wood_tap', 0.42, 1.05, 0, 0.25);
  }

  public playPlace(broadcast = true, material: BlockSoundMaterial = 'WOOD'): void {
    const nowMs = performance.now();
    if (nowMs - this.lastPlaceAt < 250) return;
    this.lastPlaceAt = nowMs;

    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'PLACE', material });
    }
    if (this.muted) return;
    const ctx = this.ensureContext();

    if (material === 'METAL') {
      this.playBuffer('metal_place', 0.78, 0.84, 0, 0.55);
      this.playBuffer('metal_impact', 0.34, 0.92, 0.015, 0.42);
      if (ctx) {
        this.playSynthMetalRing(ctx, 0.85, 0.82);
      }
      return;
    }

    if (material === 'ICE') {
      this.playBuffer('wood_place', 0.32, 1.25, 0, 0.28);
      if (ctx) {
        this.playSynthIceClink(ctx, 0.85, 0.96);
      }
      return;
    }

    this.playBuffer('wood_place', 0.55, 1.0, 0, 0.42);
  }

  public playImpact(
    intensity = 0.5,
    broadcast = true,
    material: BlockSoundMaterial = 'WOOD'
  ): void {
    const nowMs = performance.now();
    if (nowMs - this.lastImpactAt < 45) return;
    this.lastImpactAt = nowMs;

    const clamped = Math.min(Math.max(intensity, 0.12), 1);
    if (broadcast && this.broadcaster && nowMs - this.lastImpactBroadcastAt >= 90) {
      this.lastImpactBroadcastAt = nowMs;
      this.broadcaster({ type: 'IMPACT', intensity: clamped, material });
    }
    if (this.muted) return;
    const ctx = this.ensureContext();

    if (material === 'METAL') {
      const rate = 0.85 + Math.random() * 0.3;
      this.playBuffer(
        clamped > 0.55 ? 'metal_impact' : 'metal_tap',
        clamped * 0.62,
        rate,
        0,
        0.34
      );
      if (ctx) {
        this.playSynthMetalRing(ctx, clamped * 0.65, rate);
      }
      return;
    }

    if (material === 'ICE') {
      if (ctx) {
        this.playSynthIceClink(ctx, clamped * 0.8, 0.9 + Math.random() * 0.24);
      }
      return;
    }

    const rate = 0.88 + Math.random() * 0.28;
    this.playBuffer('wood_tap', clamped * 0.6, rate, 0, 0.25);
  }

  public playCollapse(broadcast = true): void {
    const nowMs = performance.now();
    if (nowMs - this.lastCollapseAt < 1500) return;
    this.lastCollapseAt = nowMs;

    this.stopSlide(false);
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'COLLAPSE' });
    }
    this.playBuffer('lego_break', 0.95, 1.0);
  }

  public playExplosion(broadcast = true): void {
    const nowMs = performance.now();
    if (nowMs - this.lastExplosionAt < 1200) return;
    this.lastExplosionAt = nowMs;

    this.stopSlide(false);
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'EXPLOSION' });
    }
    this.playBuffer('explosion', 0.95, 1.0);
    this.playBuffer('crash', 0.75, 0.92, 0.08);
  }

  public playTurnChime(): void {
    this.playBuffer('turn_chime', 0.35, 1.05);
  }

  public playCountdownTick(): void {
    this.playBuffer('tick', 0.28, 1.1, 0, 0.18);
  }

  public playBurnTick(broadcast = false): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'MC_BURN' });
    }
    this.playBuffer('mc_burn', 0.85, 1.0);
  }

  public playPowerUpSpawn(broadcast = false): void {
    const nowMs = performance.now();
    if (nowMs - this.lastPowerUpSpawnAt < 500) return;
    this.lastPowerUpSpawnAt = nowMs;

    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'POWERUP_SPAWN' });
    }
    if (this.muted) return;
    const ctx = this.ensureContext();
    this.playBuffer('powerup_spawn', 0.38, 1.08, 0, 1.35);
    if (ctx) {
      const notes = [1046.5, 1318.5, 1567.98, 2093.0];
      notes.forEach((freq, idx) => {
        this.playTone(ctx, freq, freq * 1.006, 0.28, 0.075, 'sine', idx * 0.065);
      });
    }
  }

  public playPowerUpCollect(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'POWERUP_COLLECT' });
    }
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const notes = [783.99, 987.77, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      this.playTone(ctx, freq, freq, 0.24, 0.11, 'triangle', idx * 0.055);
    });
  }

  public playLeadTransform(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'LEAD_TRANSFORM' });
    }
    if (this.muted) return;
    // Iconic Metal Pipe Falling meme clang when opponent's block turns into a 3x Lead Block
    this.playBuffer('meme_lead_block', 0.56, 1.0, 0, 2.2);
  }

  public playSuperglueBond(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'SUPERGLUE_BOND' });
    }
    if (this.muted) return;
    // Flex Tape slap meme sound on permanent superglue bond
    this.playBuffer('meme_superglue_bond', 0.62, 1.0, 0, 1.5);
  }

  public playMirageTrap(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'MIRAGE_TRAP' });
    }
    if (this.muted) return;
    // Goofy yell meme sound as the mirage trap yanks the tower skyward
    this.playBuffer('meme_mirage_trap', 0.68, 1.0, 0, 2.4);
  }

  public playBlinkTeleport(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'BLINK_TELEPORT' });
    }
    if (this.muted) return;
    // DBZ Instant Transmission teleport sound
    this.playBuffer('meme_blink_place', 0.66, 1.0, 0, 1.5);
  }

  public playBouncyBounce(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'BOUNCY_BOUNCE' });
    }
    if (this.muted) return;
    this.playBuffer('meme_bouncy_castle', 0.62, 0.95 + Math.random() * 0.2, 0, 1.2);
  }

  public playPigeonPoop(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'PIGEON_POOP' });
    }
    if (this.muted) return;
    this.playBuffer('meme_pigeon_poop', 0.72, 1.0, 0, 2.2);
  }

  public playHeavenlyDisallow(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'HEAVENLY_DISALLOW' });
    }
    if (this.muted) return;
    this.playBuffer('heavenly_disallow', 0.88, 1.0, 0, 2.6);
  }

  public playSmashKo(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'SMASH_KO' });
    }
    if (this.muted) return;
    this.playBuffer('meme_smash_ko', 0.88, 1.0, 0, 2.8);
  }

  public playTungstenTransform(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'TUNGSTEN_TRANSFORM' });
    }
    if (this.muted) return;
    // Minecraft anvil landing clang when opponent's block turns into a 10x mass Tungsten Block!
    this.playBuffer('meme_tungsten_block', 0.88, 0.92, 0, 2.2);
  }

  public playSuperPull(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'SUPER_PULL' });
    }
    if (this.muted) return;
    this.playBuffer('meme_super_pull', 0.72, 1.05, 0, 2.2);
  }

  public playInfernoBurn(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'INFERNO_BURN' });
    }
    if (this.muted) return;
    this.playBuffer('meme_inferno_burn', 0.86, 1.0, 0, 1.9);
    this.playBuffer('mc_burn', 0.75, 0.92, 0.04, 0.8);
    // Layered sizzling flame hiss so touching an Inferno block feels scorching hot
    const ctx = this.ensureContext();
    if (ctx) {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, ctx.currentTime);
      filter.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + 0.55);
      filter.Q.value = 1.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.58);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(ctx.currentTime);
      src.stop(ctx.currentTime + 0.6);
    }
  }

  public playAbility(ability: PowerUpType, broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'ABILITY', ability });
    }
    if (this.muted) return;
    if (ability === 'SUPER_SMITE') {
      this.playSuperSmiteChainSfx();
      return;
    }
    if (ability === 'STANDOFF') {
      this.playStandoffStartSfx();
      return;
    }
    if (ability === 'RACEOFF') {
      this.playStandoffRift(true);
      const ctx = this.ensureContext();
      if (ctx) {
        // Sports-car twin-turbo rev surge into the spacetime rift
        this.playTone(ctx, 88, 290, 0.58, 0.22, 'sawtooth', 0.14);
        this.playTone(ctx, 176, 580, 0.54, 0.14, 'triangle', 0.16);
      }
      return;
    }
    const entry = ABILITY_MEME_MAP[ability];
    if (!entry || entry.volume <= 0) return;
    this.playBuffer(entry.key, entry.volume, 1.0, 0, entry.maxDur);
  }

  public playStandoffStartSfx(): void {
    if (this.muted) return;
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      // Dramatic western-tactical standoff horn + metallic rifle rack
      this.playTone(ctx, 293.66, 293.66, 0.24, 0.2, 'sawtooth', 0);
      this.playTone(ctx, 349.23, 349.23, 0.22, 0.18, 'sawtooth', 0.24);
      this.playTone(ctx, 440.0, 415.3, 0.55, 0.24, 'sawtooth', 0.46);
      this.playTone(ctx, 146.83, 110.0, 0.72, 0.24, 'triangle', 0.46);
      this.playStandoffReload('BOLT', 0.82);
    } catch {
      // Ignore WebAudio errors
    }
  }

  public playStandoffShot(isLocal = true): void {
    if (this.muted) return;
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const volScale = isLocal ? 1.0 : 0.52;
      const pitchJitter = 0.95 + Math.random() * 0.1;

      // Heavy six-shooter revolver boom (deep punch + hammer metallic snap + crisp canyon tail)
      this.playTone(ctx, 165 * pitchJitter, 38, 0.18, 0.34 * volScale, 'triangle', 0);
      this.playTone(ctx, 88 * pitchJitter, 28, 0.24, 0.22 * volScale, 'sine', 0);
      this.playTone(ctx, 2100 * pitchJitter, 780, 0.045, 0.13 * volScale, 'square', 0.003);

      // High-impact revolver gunpowder crack + echoing tail
      const noise = this.getNoiseBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1650 * pitchJitter, now);
      filter.frequency.exponentialRampToValueAtTime(290, now + 0.24);
      filter.Q.value = 0.72;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.46 * volScale, now + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.3);
    } catch {
      // Ignore WebAudio errors
    }
  }

  /** Iconic Fortnite-style dimensional Rift crack, shimmer & resonant spatial whoosh */
  public playStandoffRift(isCameraWarp = false): void {
    if (this.muted) return;
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const vol = isCameraWarp ? 1.0 : 0.85;

      // 1. Crystalline glass-crack rift tear
      this.playTone(ctx, 1850, 2950, 0.09, 0.14 * vol, 'triangle', 0);
      this.playTone(ctx, 2420, 1480, 0.14, 0.11 * vol, 'sine', 0.04);
      this.playTone(ctx, 3120, 4200, 0.18, 0.08 * vol, 'sine', 0.07);

      // 2. Dimensional spatial chord hum (ethereal cyan energy shimmer)
      this.playTone(ctx, 220, 440, 0.58, 0.18 * vol, 'sine', 0.03);
      this.playTone(ctx, 329.63, 659.25, 0.62, 0.14 * vol, 'triangle', 0.06);
      if (isCameraWarp) {
        // Extra warp acceleration sweep as the camera dives into the rift
        this.playTone(ctx, 140, 920, 0.68, 0.22, 'sawtooth', 0.1);
        this.playTone(ctx, 90, 32, 0.55, 0.3, 'sine', 0.52);
      } else {
        this.playTone(ctx, 110, 40, 0.48, 0.24 * vol, 'sine', 0.12);
      }

      // 3. Dimensional air whoosh noise burst
      const noise = this.getNoiseBuffer(ctx);
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isCameraWarp ? 500 : 1200, now);
      filter.frequency.exponentialRampToValueAtTime(isCameraWarp ? 3600 : 2800, now + 0.32);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.78);
      filter.Q.value = 2.2;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28 * vol, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.85);
    } catch {
      // Ignore WebAudio errors
    }
  }

  public playStandoffHit(isHeadshot: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (isHeadshot) {
      // Crisp metallic helmet DINK! (Fortnite-style headshot feedback)
      this.playTone(ctx, 2180, 1920, 0.14, 0.22, 'triangle', 0);
      this.playTone(ctx, 3260, 2940, 0.16, 0.16, 'sine', 0.008);
      this.playTone(ctx, 980, 420, 0.06, 0.14, 'square', 0);
    } else {
      // Classic snappy FPS body hitmarker tick
      this.playTone(ctx, 1650, 880, 0.048, 0.18, 'triangle', 0);
      this.playTone(ctx, 640, 320, 0.04, 0.1, 'sine', 0);
    }
  }

  public playStandoffDryFire(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playTone(ctx, 1180, 720, 0.025, 0.12, 'square', 0);
  }

  public playStandoffCountdownTick(isGo: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (isGo) {
      this.playTone(ctx, 880, 1174.66, 0.24, 0.22, 'triangle', 0);
      this.playTone(ctx, 587.33, 880, 0.26, 0.18, 'sawtooth', 0.02);
    } else {
      this.playTone(ctx, 660, 520, 0.11, 0.18, 'triangle', 0);
    }
  }

  public playStandoffReload(stage: 'MAG_OUT' | 'MAG_IN' | 'BOLT', delaySec = 0): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (stage === 'MAG_OUT') {
      this.playTone(ctx, 520, 260, 0.08, 0.14, 'triangle', delaySec);
      this.playTone(ctx, 920, 640, 0.04, 0.09, 'square', delaySec + 0.03);
    } else if (stage === 'MAG_IN') {
      this.playTone(ctx, 320, 680, 0.075, 0.18, 'triangle', delaySec);
      this.playTone(ctx, 1340, 980, 0.04, 0.12, 'square', delaySec + 0.04);
    } else {
      this.playTone(ctx, 880, 1420, 0.06, 0.14, 'sawtooth', delaySec);
      this.playTone(ctx, 1520, 740, 0.08, 0.18, 'square', delaySec + 0.1);
    }
  }

  public playStandoffOutcome(won: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (won) {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        this.playTone(ctx, freq, freq, 0.32, 0.16, 'triangle', idx * 0.08);
      });
    } else {
      [329.63, 293.66, 246.94, 196.0].forEach((freq, idx) => {
        this.playTone(ctx, freq, freq * 0.96, 0.34, 0.18, 'sawtooth', idx * 0.11);
      });
    }
  }

  /**
   * 3 distinct sequential lightning strike sounds timed to match Super-Smite's visible chain:
   * - Strike 1 (0.00s): Crisp sky thunderbolt crack
   * - Strike 2 (0.48s): High-voltage electric arc whip & crackle
   * - Strike 3 (0.96s): Heavy supercharged resonant thunderclap finisher
   */
  private playSuperSmiteChainSfx(): void {
    // 1. Strike #1 (t = 0.00s) — Sky Bolt Crack
    this.playBuffer('meme_smite', 0.86, 0.96, 0, 0.95);
    // 2. Strike #2 (t = 0.48s) — Higher-pitched Electric Chain Arc Zap
    this.playBuffer('meme_smite', 0.82, 1.28, 0.48, 0.82);
    // 3. Strike #3 (t = 0.96s) — Deep Overloaded Resonant Thunderclap Finisher
    this.playBuffer('meme_smite', 0.96, 0.76, 0.96, 1.95);

    const ctx = this.ensureContext();
    if (!ctx) return;
    const base = ctx.currentTime;
    const noise = this.getNoiseBuffer(ctx);

    const scheduleNoiseBurst = (
      offsetSec: number,
      durationSec: number,
      filterType: BiquadFilterType,
      freqStart: number,
      freqEnd: number,
      qVal: number,
      peakGain: number
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.Q.value = qVal;
      filter.frequency.setValueAtTime(freqStart, base + offsetSec);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqEnd),
        base + offsetSec + durationSec
      );
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, base + offsetSec);
      gain.gain.linearRampToValueAtTime(peakGain, base + offsetSec + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, base + offsetSec + durationSec);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(base + offsetSec);
      src.stop(base + offsetSec + durationSec + 0.04);
    };

    // Strike 1 layer (0.00s): sharp sky snap + sub punch
    this.playTone(ctx, 135, 42, 0.34, 0.24, 'sine', 0);
    scheduleNoiseBurst(0, 0.36, 'bandpass', 3600, 820, 1.4, 0.26);

    // Strike 2 layer (0.48s): high-voltage electric chain whip + sizzling spark crackle
    this.playTone(ctx, 1680, 310, 0.24, 0.14, 'sawtooth', 0.48);
    this.playTone(ctx, 920, 1940, 0.14, 0.1, 'square', 0.46);
    scheduleNoiseBurst(0.48, 0.3, 'highpass', 2900, 1400, 1.2, 0.24);

    // Strike 3 layer (0.96s): overloaded plasma surge + massive deep rolling thunderclap
    this.playTone(ctx, 480, 1820, 0.11, 0.12, 'sawtooth', 0.93);
    this.playTone(ctx, 98, 26, 0.72, 0.32, 'sine', 0.96);
    scheduleNoiseBurst(0.96, 0.85, 'lowpass', 2200, 260, 1.1, 0.32);
  }

  // ===================== RACEOFF REALISTIC ENGINE & MARIO KART MUSIC =====================

  /** Starts a crisp, multi-harmonic sports car engine + tire drift synthesizer. */
  public startRaceEngine(): void {
    if (this.raceEngineNodes) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const oscSub = ctx.createOscillator();
    const oscMain = ctx.createOscillator();
    const oscHarm = ctx.createOscillator();
    oscSub.type = 'sawtooth';
    oscMain.type = 'sawtooth';
    oscHarm.type = 'triangle';

    oscSub.frequency.setValueAtTime(42, now);
    oscMain.frequency.setValueAtTime(84, now);
    oscHarm.frequency.setValueAtTime(168, now);

    const gSub = ctx.createGain();
    const gMain = ctx.createGain();
    const gHarm = ctx.createGain();
    gSub.gain.value = 0.42;
    gMain.gain.value = 0.52;
    gHarm.gain.value = 0.24;

    // Warm saturation waveshaper for realistic exhaust growl
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i * 2) / 256 - 1;
      curve[i] = ((3 + 12) * x * 20 * (Math.PI / 180)) / (Math.PI + 12 * Math.abs(x));
    }
    shaper.curve = curve;

    const exhaustFilter = ctx.createBiquadFilter();
    exhaustFilter.type = 'lowpass';
    exhaustFilter.frequency.setValueAtTime(340, now);
    exhaustFilter.Q.value = 2.4;

    const intakeFilter = ctx.createBiquadFilter();
    intakeFilter.type = 'peaking';
    intakeFilter.frequency.setValueAtTime(520, now);
    intakeFilter.Q.value = 1.8;
    intakeFilter.gain.value = 5.5;

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);

    oscSub.connect(gSub);
    oscMain.connect(gMain);
    oscHarm.connect(gHarm);
    gSub.connect(shaper);
    gMain.connect(shaper);
    gHarm.connect(shaper);
    shaper.connect(exhaustFilter);
    exhaustFilter.connect(intakeFilter);
    intakeFilter.connect(masterGain);
    masterGain.connect(ctx.destination);

    // Tire screech loop for high-speed drifts
    const tireNoise = ctx.createBufferSource();
    tireNoise.buffer = this.getNoiseBuffer(ctx);
    tireNoise.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.setValueAtTime(1850, now);
    tireFilter.Q.value = 5.2;
    const tireGain = ctx.createGain();
    tireGain.gain.setValueAtTime(0.0001, now);

    tireNoise.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(ctx.destination);

    oscSub.start(now);
    oscMain.start(now);
    oscHarm.start(now);
    tireNoise.start(now);

    this.raceEngineNodes = {
      oscSub,
      oscMain,
      oscHarm,
      intakeFilter,
      exhaustFilter,
      masterGain,
      tireNoise,
      tireFilter,
      tireGain,
    };
  }

  /** Updates engine RPM pitch, throttle growl, turbo intake, and drift tire screech in real time. */
  public updateRaceEngine(
    rpmNorm: number,
    throttle: number,
    drifting: boolean,
    boosting: boolean
  ): void {
    const nodes = this.raceEngineNodes;
    const ctx = this.ctx;
    if (!nodes || !ctx) return;

    const now = ctx.currentTime;
    const clampedRpm = Math.max(0, Math.min(1.15, rpmNorm));
    const vol = this.muted ? 0 : this.sfxVolume;

    // Sports V6/V8 pitch range: crisp idle ~48Hz -> screaming redline ~198Hz fundamental
    const baseHz = 48 + clampedRpm * 145 + (boosting ? 18 : 0);
    nodes.oscSub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.035);
    nodes.oscMain.frequency.setTargetAtTime(baseHz, now, 0.03);
    nodes.oscHarm.frequency.setTargetAtTime(baseHz * 2.02, now, 0.03);

    const filterCut = 260 + clampedRpm * 1650 + throttle * 750 + (boosting ? 650 : 0);
    nodes.exhaustFilter.frequency.setTargetAtTime(filterCut, now, 0.04);
    nodes.intakeFilter.frequency.setTargetAtTime(380 + clampedRpm * 1100, now, 0.05);

    const targetGain = (0.045 + throttle * 0.065 + clampedRpm * 0.045) * vol;
    nodes.masterGain.gain.setTargetAtTime(Math.max(0.0001, targetGain), now, 0.045);

    const screechTarget = drifting && clampedRpm > 0.25 ? 0.075 * vol : 0.0001;
    nodes.tireFilter.frequency.setTargetAtTime(1650 + clampedRpm * 720, now, 0.05);
    nodes.tireGain.gain.setTargetAtTime(screechTarget, now, 0.05);
  }

  public playRaceGearShift(): void {
    if (this.muted || this.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Crisp exhaust pop / blow-off valve chirp on upshift
    const vol = 0.08 * this.sfxVolume;
    this.playTone(ctx, 170, 68, 0.075, vol, 'sawtooth', 0);
    this.playTone(ctx, 980, 420, 0.05, vol * 0.45, 'triangle', 0.01);
  }

  public stopRaceEngine(): void {
    const nodes = this.raceEngineNodes;
    if (!nodes) return;
    this.raceEngineNodes = null;
    try {
      nodes.oscSub.stop();
      nodes.oscMain.stop();
      nodes.oscHarm.stop();
      nodes.tireNoise.stop();
      nodes.masterGain.disconnect();
      nodes.tireGain.disconnect();
    } catch {
      // Ignore already-stopped oscillators
    }
  }

  /**
   * Starts upbeat Mario Kart–style procedural arcade Grand Prix music (140 BPM, brassy lead,
   * funky slap bass, crisp snare/kick/hat groove; accelerates 1.13x on Final Lap!).
   */
  public startRaceMusic(finalLap = false): void {
    this.raceMusicFinalLap = finalLap;
    if (this.raceMusicIntervalId !== null) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.raceMusicStep = 0;

    // 32-step upbeat racing circuit melody in F Major / G Mixolydian (MIDI notes, 0 = rest)
    const leadMelody = [
      72, 0, 74, 76, 79, 0, 76, 74,
      72, 74, 76, 79, 84, 0, 81, 0,
      79, 0, 76, 74, 72, 0, 74, 76,
      74, 0, 71, 74, 79, 0, 0, 0,
      76, 0, 79, 81, 84, 0, 83, 81,
      79, 76, 74, 76, 79, 0, 72, 0,
      74, 76, 79, 81, 84, 83, 81, 79,
      81, 0, 83, 0, 84, 0, 0, 0,
    ];
    const bassLine = [
      48, 0, 48, 55, 52, 0, 55, 0,
      53, 0, 53, 60, 57, 0, 55, 0,
      50, 0, 50, 57, 53, 0, 57, 0,
      55, 0, 55, 59, 62, 59, 55, 53,
    ];

    const midiToHz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

    const scheduleStep = () => {
      if (this.raceMusicIntervalId === null) return;
      const c = this.ctx;
      const mVol = this.muted ? 0 : this.musicVolume * 0.24;
      if (c && mVol > 0.002) {
        const now = c.currentTime;
        const step = this.raceMusicStep;
        const leadMidi = leadMelody[step % leadMelody.length];
        const bassMidi = bassLine[step % bassLine.length];

        // Brassy Mario Kart lead synth
        if (leadMidi > 0) {
          const osc = c.createOscillator();
          const filt = c.createBiquadFilter();
          const gain = c.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(midiToHz(leadMidi), now);
          filt.type = 'lowpass';
          filt.frequency.setValueAtTime(2800, now);
          filt.frequency.exponentialRampToValueAtTime(950, now + 0.14);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(mVol * 0.55, now + 0.012);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
          osc.connect(filt);
          filt.connect(gain);
          gain.connect(c.destination);
          osc.start(now);
          osc.stop(now + 0.18);
        }

        // Funky octave slap bass
        if (bassMidi > 0) {
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(midiToHz(bassMidi), now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(mVol * 0.85, now + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
          osc.connect(gain);
          gain.connect(c.destination);
          osc.start(now);
          osc.stop(now + 0.16);
        }

        // Punchy four-on-the-floor kick + offbeat hi-hat + snare on 2 & 4
        const beatPos = step % 8;
        if (beatPos === 0 || beatPos === 4) {
          const kOsc = c.createOscillator();
          const kGain = c.createGain();
          kOsc.type = 'sine';
          kOsc.frequency.setValueAtTime(145, now);
          kOsc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
          kGain.gain.setValueAtTime(mVol * 0.95, now);
          kGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
          kOsc.connect(kGain);
          kGain.connect(c.destination);
          kOsc.start(now);
          kOsc.stop(now + 0.12);
        }
        if (beatPos === 2 || beatPos === 6) {
          const nSrc = c.createBufferSource();
          nSrc.buffer = this.getNoiseBuffer(c);
          const nFilt = c.createBiquadFilter();
          nFilt.type = 'highpass';
          nFilt.frequency.value = 1600;
          const nGain = c.createGain();
          nGain.gain.setValueAtTime(mVol * 0.32, now);
          nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
          nSrc.connect(nFilt);
          nFilt.connect(nGain);
          nGain.connect(c.destination);
          nSrc.start(now);
          nSrc.stop(now + 0.08);
        } else if (step % 2 === 1) {
          const hSrc = c.createBufferSource();
          hSrc.buffer = this.getNoiseBuffer(c);
          const hFilt = c.createBiquadFilter();
          hFilt.type = 'highpass';
          hFilt.frequency.value = 7200;
          const hGain = c.createGain();
          hGain.gain.setValueAtTime(mVol * 0.12, now);
          hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
          hSrc.connect(hFilt);
          hFilt.connect(hGain);
          hGain.connect(c.destination);
          hSrc.start(now);
          hSrc.stop(now + 0.045);
        }
      }

      this.raceMusicStep += 1;
      const stepMs = this.raceMusicFinalLap ? 94 : 108;
      this.raceMusicIntervalId = window.setTimeout(scheduleStep, stepMs);
    };

    this.raceMusicIntervalId = window.setTimeout(scheduleStep, 40);
  }

  public setRaceMusicFinalLap(isFinalLap: boolean): void {
    if (isFinalLap && !this.raceMusicFinalLap) {
      this.playRaceLapChime(true);
    }
    this.raceMusicFinalLap = isFinalLap;
  }

  public stopRaceMusic(): void {
    if (this.raceMusicIntervalId !== null) {
      window.clearTimeout(this.raceMusicIntervalId);
      this.raceMusicIntervalId = null;
    }
    this.raceMusicFinalLap = false;
  }

  public playRaceCountdownBeep(isGo: boolean): void {
    if (this.muted || this.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const v = 0.22 * this.sfxVolume;
    if (isGo) {
      this.playTone(ctx, 880, 1318.5, 0.32, v, 'sawtooth', 0);
      this.playTone(ctx, 1318.5, 1760, 0.36, v * 0.85, 'triangle', 0.03);
    } else {
      this.playTone(ctx, 440, 440, 0.14, v * 0.85, 'triangle', 0);
    }
  }

  public playRaceLapChime(isFinalLap: boolean): void {
    if (this.muted || this.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const v = 0.2 * this.sfxVolume;
    const notes = isFinalLap
      ? [587.33, 739.99, 880, 1174.66, 1479.98]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(ctx, f, f, 0.2, v, 'triangle', idx * 0.065);
    });
  }

  public playRaceFinishFanfare(won: boolean): void {
    if (this.muted || this.sfxVolume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const v = 0.22 * this.sfxVolume;
    const notes = won
      ? [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.5]
      : [440, 392, 349.23, 329.63];
    notes.forEach((f, idx) => {
      this.playTone(ctx, f, f, 0.28, v, won ? 'triangle' : 'sawtooth', idx * 0.09);
    });
  }
}

export const soundEngine = new SoundEngine();
