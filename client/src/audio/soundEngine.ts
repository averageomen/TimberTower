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
  | { type: 'EASY_EXTRACT_UNLOCK' };

type SoundKey =
  | 'wood_tap'
  | 'wood_place'
  | 'wood_slide'
  | 'metal_tap'
  | 'metal_place'
  | 'metal_impact'
  | 'powerup_spawn'
  | 'anchor_lock'
  | 'lego_break'
  | 'crash'
  | 'explosion'
  | 'turn_chime'
  | 'tick'
  | 'mc_burn'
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
  anchor_lock: {
    local: './sounds/anchor_lock.ogg',
    remote: 'https://actions.google.com/sounds/v1/doors/deadbolt_lock.ogg',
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
    remote: 'https://www.myinstants.com/media/sounds/huh-cat-meme.mp3',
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

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private emoteSoundsMuted = false;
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
      const onFirstGesture = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', onFirstGesture, { once: true });
      window.addEventListener('keydown', onFirstGesture, { once: true });
    }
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
      case 'EASY_EXTRACT_UNLOCK':
        this.playEasyExtractUnlock(false);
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
        gain.connect(ctx.destination);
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
      gain.connect(ctx.destination);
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
      gain.gain.setValueAtTime(volume, startAt + Math.max(0.05, maxDurationSec - 0.08));
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + maxDurationSec);
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(startAt, 0, maxDurationSec + 0.02);
    } else {
      source.connect(gain);
      gain.connect(ctx.destination);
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
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + durationSec + 0.02);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    durationSec: number,
    volume: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q = 1.5,
    delaySec = 0
  ): void {
    const startAt = ctx.currentTime + delaySec;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startAt);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startAt + durationSec);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + Math.min(0.03, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startAt);
    src.stop(startAt + durationSec + 0.02);
  }

  private playSynthMetalRing(ctx: AudioContext, intensity = 0.7, pitchScale = 1, delaySec = 0): void {
    // Inharmonic steel/iron partials for unmistakable forged-lead weight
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
    this.playFilteredNoise(ctx, 0.07, 0.14 * intensity, 'highpass', 4800, 3200, 1.2, delaySec);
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
      audio.volume = MUSIC_VOLUME;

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
    if (this.muted || this.currentTrack === 'NONE') return;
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
    } else {
      this.ensureContext();
      this.startCurrentMusic(false);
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

    if (material === 'GLUE') {
      this.playBuffer('wood_place', 0.45, 0.88, 0, 0.35);
      this.playSuperglueBond(false);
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
      // Sparkling ascending mystery chime arpeggio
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
    const ctx = this.ensureContext();
    this.playBuffer('metal_place', 0.72, 0.78, 0, 0.55);
    this.playBuffer('metal_impact', 0.42, 0.84, 0.03, 0.45);
    if (ctx) {
      this.playSynthMetalRing(ctx, 0.9, 0.76);
      this.playTone(ctx, 140, 42, 0.28, 0.26, 'sawtooth');
    }
  }

  public playSuperglueBond(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'SUPERGLUE_BOND' });
    }
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    // Sticky wet adhesive squelch + solid locking seal
    this.playFilteredNoise(ctx, 0.16, 0.26, 'bandpass', 520, 1450, 3.8, 0);
    this.playFilteredNoise(ctx, 0.14, 0.2, 'bandpass', 1350, 420, 4.2, 0.09);
    this.playTone(ctx, 290, 560, 0.11, 0.15, 'sine', 0.02);
    this.playTone(ctx, 180, 95, 0.16, 0.18, 'triangle', 0.11);
  }

  public playEasyExtractUnlock(broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'EASY_EXTRACT_UNLOCK' });
    }
    if (this.muted) return;
    const ctx = this.ensureContext();
    this.playBuffer('anchor_lock', 0.55, 1.32, 0, 0.3);
    if (ctx) {
      this.playTone(ctx, 420, 740, 0.18, 0.1, 'triangle', 0.03);
      this.playTone(ctx, 640, 980, 0.22, 0.08, 'sine', 0.09);
    }
  }

  public playAbility(ability: PowerUpType, broadcast = true): void {
    if (broadcast && this.broadcaster) {
      this.broadcaster({ type: 'ABILITY', ability });
    }
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    switch (ability) {
      case 'ICE_BLOCK': {
        // Crystalline freeze burst + shimmering frost chimes
        this.playFilteredNoise(ctx, 0.36, 0.24, 'bandpass', 5200, 1400, 2.2, 0);
        const iceNotes = [1760, 2349.3, 2793.8, 3520, 4186];
        iceNotes.forEach((f, idx) => {
          this.playTone(ctx, f, f * 1.015, 0.32, 0.085, 'sine', idx * 0.04);
        });
        break;
      }

      case 'BURNING_HAND': {
        // Warm flame ignition whoosh + crackling embers
        this.playFilteredNoise(ctx, 0.45, 0.34, 'bandpass', 180, 1450, 1.4, 0);
        this.playFilteredNoise(ctx, 0.32, 0.18, 'highpass', 2400, 900, 1.2, 0.08);
        this.playTone(ctx, 130, 62, 0.28, 0.2, 'sawtooth', 0);
        this.playFilteredNoise(ctx, 0.04, 0.24, 'bandpass', 3800, 2200, 5, 0.14);
        this.playFilteredNoise(ctx, 0.035, 0.22, 'bandpass', 4400, 2600, 5, 0.23);
        break;
      }

      case 'STEADY_HAND': {
        // Calm zen focus resonance chord (pure harmonic shimmer)
        this.playTone(ctx, 349.23, 349.23, 0.65, 0.13, 'sine', 0);
        this.playTone(ctx, 523.25, 523.25, 0.62, 0.11, 'sine', 0.04);
        this.playTone(ctx, 698.46, 698.46, 0.58, 0.09, 'triangle', 0.09);
        this.playTone(ctx, 1046.5, 1046.5, 0.52, 0.06, 'sine', 0.14);
        break;
      }

      case 'RETURN_RECEIPT': {
        // Crisp rewind zip-back swoosh + paper/receipt latch snap
        this.playTone(ctx, 880, 320, 0.14, 0.14, 'triangle', 0);
        this.playTone(ctx, 340, 1080, 0.18, 0.15, 'triangle', 0.12);
        this.playFilteredNoise(ctx, 0.12, 0.18, 'bandpass', 1200, 3600, 2.5, 0.08);
        this.playBuffer('turn_chime', 0.35, 1.3, 0.24, 0.2);
        break;
      }

      case 'LEAD_BLOCK': {
        // Heavy iron curse clang + ominous sub drop
        this.playBuffer('metal_place', 0.72, 0.76, 0, 0.55);
        this.playBuffer('metal_impact', 0.38, 0.85, 0.04, 0.45);
        this.playSynthMetalRing(ctx, 0.85, 0.74, 0.02);
        this.playTone(ctx, 120, 38, 0.34, 0.25, 'sine', 0);
        break;
      }

      case 'SUPERGLUE': {
        // Bottle cap pop + sticky glue squeeze arming sound
        this.playBuffer('turn_chime', 0.38, 1.38, 0, 0.16);
        this.playFilteredNoise(ctx, 0.18, 0.22, 'bandpass', 650, 1750, 4.0, 0.06);
        this.playTone(ctx, 260, 480, 0.14, 0.13, 'sine', 0.07);
        break;
      }

      case 'DOUBLE_PULL': {
        // Punchy two-beat double accent ("1-2!")
        this.playTone(ctx, 440, 440, 0.14, 0.16, 'triangle', 0);
        this.playTone(ctx, 659.25, 659.25, 0.14, 0.12, 'sine', 0);
        this.playTone(ctx, 587.33, 587.33, 0.22, 0.18, 'triangle', 0.15);
        this.playTone(ctx, 880, 880, 0.24, 0.14, 'sine', 0.15);
        this.playBuffer('wood_tap', 0.38, 1.15, 0, 0.12);
        this.playBuffer('wood_tap', 0.46, 1.38, 0.15, 0.14);
        break;
      }

      case 'EASY_EXTRACT': {
        // Heavy mechanical deadbolt anchor lock + resonant stone freeze thrum
        this.playBuffer('anchor_lock', 0.78, 0.88, 0, 0.38);
        this.playTone(ctx, 220, 110, 0.26, 0.18, 'triangle', 0.04);
        this.playTone(ctx, 440, 330, 0.2, 0.1, 'sine', 0.08);
        break;
      }
    }
  }
}

export const soundEngine = new SoundEngine();
