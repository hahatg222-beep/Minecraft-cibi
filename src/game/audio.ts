import {
  idbDeleteCustomDisc,
  idbLoadAllCustomDiscs,
  idbSaveCustomDisc,
} from './saveStorage';

/**
 * Audio system combining:
 * - Procedural Web Audio API environmental/ambient audio (rain, wind, thunder, cave hum/drips/pebbles,
 *   water/lava flow, gentle splashes) + player hurt SFX.
 * - 8 switchable music discs selectable in Settings, with automatic advance to the next disc
 *   and optional local MP3 file overrides saved in IndexedDB.
 */

export interface MusicDiscInfo {
  id: string;
  title: string;
  artist: string;
  url: string;
  color: string;
  synthMode?: 'moog_city_2' | 'my_love_music';
  synthDurationSec?: number;
}

export interface MusicPlayerState {
  enabled: boolean;
  playing: boolean;
  discIndex: number;
  volume: number; // 0..1
  autoNext: boolean;
}

export const MUSIC_DISCS: readonly MusicDiscInfo[] = [
  {
    id: 'subwoofer_lullaby',
    title: 'Subwoofer Lullaby',
    artist: 'C418',
    url: '/assets/aistudio/03._Subwoofer_Lullaby_4b4c0449.mp3',
    color: '#62c95e',
  },
  {
    id: 'moog_city',
    title: 'Moog City',
    artist: 'C418',
    url: '/assets/aistudio/06._Moog_City_48043307.mp3',
    color: '#4cb5f5',
  },
  {
    id: 'haggstrom',
    title: 'Haggstrom',
    artist: 'C418',
    url: '/assets/aistudio/07._Haggstrom_7b439ee4.mp3',
    color: '#f5a142',
  },
  {
    id: 'minecraft',
    title: 'Minecraft',
    artist: 'C418',
    url: '/assets/aistudio/08._Minecraft_79a6d571.mp3',
    color: '#a569f5',
  },
  {
    id: 'sweden',
    title: 'Sweden',
    artist: 'C418',
    url: '/assets/aistudio/18._Sweden_f5b9e13e.mp3',
    color: '#f0d946',
  },
  {
    id: 'mice_on_venus',
    title: 'Mice on Venus',
    artist: 'C418',
    url: '/assets/aistudio/11._Mice_on_Venus_8d8e611e.mp3',
    color: '#f56eb3',
  },
  {
    id: 'moog_city_2',
    title: 'Moog City II',
    artist: 'C418',
    url: '/assets/aistudio/moogcity2_760ff7b4.mp3',
    color: '#fb923c',
  },
  {
    id: 'my_love_music',
    title: 'My Love Music',
    artist: 'Minecraft cibi',
    url: '/assets/aistudio/MyLoveMusic_74b6701d.mp3',
    color: '#f43f5e',
  },
  {
    id: 'cibi_melody',
    title: 'Cibi Melody',
    artist: 'Minecraft cibi OST',
    url: '/assets/aistudio/snaptik.vn_7573697838517931272_86616d32.mp3',
    color: '#8b5cf6',
  },
];

export function getNextMusicDiscIndex(currentIndex: number, total = MUSIC_DISCS.length): number {
  if (total <= 0) return 0;
  return (((Math.floor(currentIndex) + 1) % total) + total) % total;
}

export function getPrevMusicDiscIndex(currentIndex: number, total = MUSIC_DISCS.length): number {
  if (total <= 0) return 0;
  return (((Math.floor(currentIndex) - 1) % total) + total) % total;
}

const MUSIC_SETTINGS_KEY = 'khoi_the_gioi_music_v1';

class AmbientAudio {
  muted = false;
  userActivated = false;
  private ctx: AudioContext | null = null;
  private noiseBuf: AudioBuffer | null = null;

  // 8-disc music player state
  private musicEl: HTMLAudioElement | null = null;
  private musicEnabled = true;
  private musicPlaying = false;
  private discIndex = 0;
  private musicVolume = 0.55;
  private autoNext = true;
  private musicListeners = new Set<(state: MusicPlayerState) => void>();
  private synthTimer: ReturnType<typeof setInterval> | null = null;
  private synthStep = 0;
  private customDiscUrls = new Map<number, string>();
  private customDiscNames = new Map<number, string>();

  constructor() {
    this.loadMusicPrefs();
    void this.restoreCustomDiscs();
  }

  private loadMusicPrefs() {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(MUSIC_SETTINGS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<{
        enabled: boolean;
        discIndex: number;
        volume: number;
        autoNext: boolean;
      }>;
      if (typeof parsed.enabled === 'boolean') this.musicEnabled = parsed.enabled;
      if (typeof parsed.autoNext === 'boolean') this.autoNext = parsed.autoNext;
      if (typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)) {
        this.musicVolume = Math.max(0, Math.min(1, parsed.volume));
      }
      if (typeof parsed.discIndex === 'number' && Number.isFinite(parsed.discIndex)) {
        this.discIndex = Math.max(0, Math.min(MUSIC_DISCS.length - 1, Math.floor(parsed.discIndex)));
      }
    } catch {
      // ignore storage errors
    }
  }

  private saveMusicPrefs() {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        MUSIC_SETTINGS_KEY,
        JSON.stringify({
          enabled: this.musicEnabled,
          discIndex: this.discIndex,
          volume: this.musicVolume,
          autoNext: this.autoNext,
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  private emitMusicChange() {
    const snap = this.getMusicState();
    for (const cb of this.musicListeners) {
      try {
        cb(snap);
      } catch {
        // ignore listener failure
      }
    }
  }

  onMusicChange(cb: (state: MusicPlayerState) => void): () => void {
    this.musicListeners.add(cb);
    return () => {
      this.musicListeners.delete(cb);
    };
  }

  getMusicState(): MusicPlayerState {
    return {
      enabled: this.musicEnabled,
      playing: this.musicPlaying,
      discIndex: this.discIndex,
      volume: this.musicVolume,
      autoNext: this.autoNext,
    };
  }

  private async restoreCustomDiscs() {
    if (typeof window === 'undefined' || typeof URL === 'undefined') return;
    const rows = await idbLoadAllCustomDiscs();
    for (const row of rows) {
      try {
        const blob = new Blob([row.data], { type: row.mimeType || 'audio/mpeg' });
        const url = URL.createObjectURL(blob);
        this.customDiscUrls.set(row.discIndex, url);
        this.customDiscNames.set(row.discIndex, row.name);
      } catch {
        // ignore broken blob
      }
    }
    this.emitMusicChange();
  }

  getCustomDiscName(discIndex: number): string | null {
    return this.customDiscNames.get(discIndex) ?? null;
  }

  async setCustomDiscFile(discIndex: number, file: File): Promise<void> {
    const safeIdx = ((Math.floor(discIndex) % MUSIC_DISCS.length) + MUSIC_DISCS.length) % MUSIC_DISCS.length;
    const buf = await file.arrayBuffer();
    await idbSaveCustomDisc({
      discIndex: safeIdx,
      name: file.name,
      mimeType: file.type || 'audio/mpeg',
      data: buf,
    });
    const oldUrl = this.customDiscUrls.get(safeIdx);
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    const url = URL.createObjectURL(new Blob([buf], { type: file.type || 'audio/mpeg' }));
    this.customDiscUrls.set(safeIdx, url);
    this.customDiscNames.set(safeIdx, file.name);
    this.playMusicDisc(safeIdx, true);
  }

  async clearCustomDiscFile(discIndex: number): Promise<void> {
    const oldUrl = this.customDiscUrls.get(discIndex);
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    this.customDiscUrls.delete(discIndex);
    this.customDiscNames.delete(discIndex);
    await idbDeleteCustomDisc(discIndex);
    if (this.discIndex === discIndex && this.musicPlaying) {
      this.playMusicDisc(discIndex, true);
    } else {
      this.emitMusicChange();
    }
  }

  private stopSynthMusic() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  private playSynthNote(freq: number, duration: number, gain: number, type: OscillatorType, attack = 0.03) {
    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.0005, gain), now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  private startSynthMusic(mode: 'moog_city_2' | 'my_love_music', maxSeconds: number) {
    this.stopSynthMusic();
    this.synthStep = 0;
    const stepMs = mode === 'moog_city_2' ? 420 : 520;
    const maxSteps = Math.max(24, Math.floor((maxSeconds * 1000) / stepMs));

    const moogChords = [
      [130.81, 196.0, 246.94, 329.63], // Cmaj7
      [110.0, 164.81, 220.0, 261.63],  // Am7
      [174.61, 220.0, 261.63, 349.23], // Fmaj7
      [146.83, 220.0, 293.66, 392.0],  // Dm11
    ];
    const moogLead = [523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 440.0, 523.25];

    const loveChords = [
      [146.83, 220.0, 293.66, 349.23], // Dm7
      [116.54, 174.61, 233.08, 293.66], // Bbmaj7
      [130.81, 196.0, 261.63, 329.63], // C
      [110.0, 164.81, 220.0, 277.18],  // A
    ];
    const loveMelody = [587.33, 659.25, 698.46, 587.33, 523.25, 587.33, 440.0, 392.0];

    const tick = () => {
      if (!this.musicEnabled || this.muted) {
        this.stopSynthMusic();
        this.musicPlaying = false;
        this.emitMusicChange();
        return;
      }
      if (this.synthStep >= maxSteps) {
        this.stopSynthMusic();
        if (this.autoNext) {
          this.playMusicDisc(getNextMusicDiscIndex(this.discIndex, MUSIC_DISCS.length), true);
        } else {
          this.musicPlaying = false;
          this.emitMusicChange();
        }
        return;
      }
      const vol = this.musicVolume * 0.24;
      const bar = Math.floor(this.synthStep / 4) % 4;
      const beat = this.synthStep % 4;

      if (mode === 'moog_city_2') {
        const chord = moogChords[bar];
        if (beat === 0) {
          this.playSynthNote(chord[0], 1.75, vol * 0.72, 'triangle', 0.14);
          this.playSynthNote(chord[1], 1.65, vol * 0.55, 'sine', 0.12);
          this.playSynthNote(chord[2], 1.65, vol * 0.45, 'sine', 0.12);
        }
        const leadFreq = moogLead[(this.synthStep + bar) % moogLead.length];
        this.playSynthNote(leadFreq, 0.75, vol * 0.48, beat % 2 === 0 ? 'sine' : 'triangle', 0.02);
      } else {
        const chord = loveChords[bar];
        if (beat === 0 || beat === 2) {
          const note = chord[beat === 0 ? 0 : 2];
          this.playSynthNote(note, 1.4, vol * 0.65, 'sine', 0.06);
          this.playSynthNote(chord[1], 1.3, vol * 0.45, 'triangle', 0.08);
        }
        if (beat % 2 === 1 || this.synthStep % 6 === 0) {
          const mel = loveMelody[(this.synthStep + bar * 2) % loveMelody.length];
          this.playSynthNote(mel, 0.9, vol * 0.42, 'sine', 0.02);
        }
      }
      this.synthStep += 1;
    };

    this.musicPlaying = true;
    this.emitMusicChange();
    tick();
    this.synthTimer = setInterval(tick, stepMs);
  }

  private ensureMusicElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!this.musicEl) {
      const el = new Audio();
      el.preload = 'metadata';
      el.volume = this.muted ? 0 : this.musicVolume;
      el.addEventListener('play', () => {
        this.musicPlaying = true;
        this.emitMusicChange();
      });
      el.addEventListener('pause', () => {
        if (!this.synthTimer) {
          this.musicPlaying = false;
          this.emitMusicChange();
        }
      });
      el.addEventListener('ended', () => {
        if (!this.musicEnabled) {
          this.musicPlaying = false;
          this.emitMusicChange();
          return;
        }
        if (this.autoNext) {
          const nextIdx = getNextMusicDiscIndex(this.discIndex, MUSIC_DISCS.length);
          this.playMusicDisc(nextIdx, true);
        } else {
          this.musicPlaying = false;
          this.emitMusicChange();
        }
      });
      el.addEventListener('error', () => {
        if (!this.synthTimer) {
          this.musicPlaying = false;
          this.emitMusicChange();
        }
      });
      this.musicEl = el;
    }
    return this.musicEl;
  }

  playMusicDisc(index: number, forcePlay = true) {
    const safeIdx = ((Math.floor(index) % MUSIC_DISCS.length) + MUSIC_DISCS.length) % MUSIC_DISCS.length;
    const disc = MUSIC_DISCS[safeIdx];
    const changed = this.discIndex !== safeIdx;
    this.discIndex = safeIdx;
    if (forcePlay) this.musicEnabled = true;
    this.saveMusicPrefs();
    this.stopSynthMusic();

    const customUrl = this.customDiscUrls.get(safeIdx);
    const el = this.ensureMusicElement();

    if (disc.synthMode && !customUrl) {
      if (el && !el.paused) el.pause();
      if (forcePlay && this.musicEnabled && !this.muted) {
        this.startSynthMusic(disc.synthMode, disc.synthDurationSec ?? 120);
      } else {
        this.musicPlaying = false;
        this.emitMusicChange();
      }
      return;
    }

    if (!el) {
      this.emitMusicChange();
      return;
    }
    const targetSrc = customUrl || disc.url;
    const currentAttr = el.getAttribute('src') ?? '';
    if (currentAttr !== targetSrc || changed) {
      el.src = targetSrc;
      el.currentTime = 0;
    }
    el.volume = this.muted ? 0 : this.musicVolume;

    if (forcePlay && this.musicEnabled && !this.muted) {
      el.play()
        .then(() => {
          this.musicPlaying = true;
          this.emitMusicChange();
        })
        .catch(() => {
          this.musicPlaying = false;
          this.emitMusicChange();
        });
    } else {
      this.emitMusicChange();
    }
  }

  toggleMusicPlay() {
    this.userActivated = true;
    const el = this.musicEl;
    if (this.musicPlaying && (this.synthTimer || (el && !el.paused))) {
      this.musicEnabled = false;
      this.stopSynthMusic();
      if (el) el.pause();
      this.musicPlaying = false;
      this.saveMusicPrefs();
      this.emitMusicChange();
    } else {
      this.musicEnabled = true;
      this.saveMusicPrefs();
      this.playMusicDisc(this.discIndex, true);
    }
  }

  nextMusicDisc() {
    this.userActivated = true;
    this.playMusicDisc(getNextMusicDiscIndex(this.discIndex, MUSIC_DISCS.length), true);
  }

  prevMusicDisc() {
    this.userActivated = true;
    this.playMusicDisc(getPrevMusicDiscIndex(this.discIndex, MUSIC_DISCS.length), true);
  }

  setMusicVolume(volume: number) {
    this.musicVolume = Math.max(0, Math.min(1, volume));
    if (this.musicEl) {
      this.musicEl.volume = this.muted ? 0 : this.musicVolume;
    }
    this.saveMusicPrefs();
    this.emitMusicChange();
  }

  setMusicAutoNext(autoNext: boolean) {
    this.autoNext = Boolean(autoNext);
    this.saveMusicPrefs();
    this.emitMusicChange();
  }

  setMusicEnabled(enabled: boolean) {
    this.musicEnabled = Boolean(enabled);
    this.saveMusicPrefs();
    const el = this.musicEl;
    if (!this.musicEnabled) {
      this.stopSynthMusic();
      if (el) el.pause();
      this.musicPlaying = false;
      this.emitMusicChange();
    } else {
      this.playMusicDisc(this.discIndex, true);
    }
  }

  private ensureCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuf) {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuf = buf;
    }
    return this.noiseBuf;
  }

  private playFilteredNoise(opts: {
    duration: number;
    gain: number;
    type: BiquadFilterType;
    freq: number;
    q?: number;
    pan?: number;
    attack?: number;
  }) {
    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.type;
    filter.frequency.setValueAtTime(opts.freq, now);
    if (opts.q !== undefined) filter.Q.setValueAtTime(opts.q, now);

    const g = ctx.createGain();
    const atk = opts.attack ?? Math.min(0.08, opts.duration * 0.25);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.0005, opts.gain), now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    src.connect(filter);
    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, opts.pan)), now);
      filter.connect(g);
      g.connect(panner);
      panner.connect(ctx.destination);
    } else {
      filter.connect(g);
      g.connect(ctx.destination);
    }
    src.start(now, Math.random() * 1.1);
    src.stop(now + opts.duration + 0.04);
  }

  private playTone(opts: {
    freqStart: number;
    freqEnd?: number;
    duration: number;
    gain: number;
    type?: OscillatorType;
    pan?: number;
  }) {
    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freqStart, now);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.freqEnd), now + opts.duration);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(opts.gain, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    osc.connect(g);
    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, opts.pan)), now);
      g.connect(panner);
      panner.connect(ctx.destination);
    } else {
      g.connect(ctx.destination);
    }
    osc.start(now);
    osc.stop(now + opts.duration + 0.03);
  }

  private playPannedEnvelope(
    opts: {
      freqStart: number;
      freqEnd?: number;
      duration: number;
      gain: number;
      type?: OscillatorType;
      pan?: number;
      delay?: number;
      filterType?: BiquadFilterType;
      filterFreq?: number;
      filterQ?: number;
      attack?: number;
      vibratoHz?: number;
      vibratoDepth?: number;
    }
  ) {
    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = opts.type ?? 'triangle';
    osc.frequency.setValueAtTime(Math.max(25, opts.freqStart), now);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, opts.freqEnd), now + opts.duration);
    }

    let lfo: OscillatorNode | null = null;
    if (opts.vibratoHz && opts.vibratoDepth) {
      lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.setValueAtTime(opts.vibratoHz, now);
      lfoGain.gain.setValueAtTime(opts.vibratoDepth, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(now);
      lfo.stop(now + opts.duration + 0.04);
    }

    const g = ctx.createGain();
    const atk = opts.attack ?? Math.min(0.014, opts.duration * 0.2);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.0005, opts.gain), now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    let tail: AudioNode = g;
    if (opts.filterType && opts.filterFreq) {
      const f = ctx.createBiquadFilter();
      f.type = opts.filterType;
      f.frequency.setValueAtTime(opts.filterFreq, now);
      if (opts.filterQ !== undefined) f.Q.setValueAtTime(opts.filterQ, now);
      osc.connect(f);
      f.connect(g);
    } else {
      osc.connect(g);
    }

    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, opts.pan)), now);
      tail.connect(panner);
      panner.connect(ctx.destination);
    } else {
      tail.connect(ctx.destination);
    }

    osc.start(now);
    osc.stop(now + opts.duration + 0.04);
  }

  private playFilteredNoiseDelayed(opts: {
    duration: number;
    gain: number;
    type: BiquadFilterType;
    freq: number;
    q?: number;
    pan?: number;
    attack?: number;
    delay?: number;
  }) {
    const ctx = this.ensureCtx();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.type;
    filter.frequency.setValueAtTime(opts.freq, now);
    if (opts.q !== undefined) filter.Q.setValueAtTime(opts.q, now);

    const g = ctx.createGain();
    const atk = opts.attack ?? Math.min(0.025, opts.duration * 0.25);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.0005, opts.gain), now + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    src.connect(filter);
    if (typeof ctx.createStereoPanner === 'function' && opts.pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, opts.pan)), now);
      filter.connect(g);
      g.connect(panner);
      panner.connect(ctx.destination);
    } else {
      filter.connect(g);
      g.connect(ctx.destination);
    }
    src.start(now, Math.random() * 1.1);
    src.stop(now + opts.duration + 0.04);
  }

  private jitter(base = 1, spread = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  setListener(_x: number, _y: number) {}
  preloadSfx() {}

  playIntro() {
    this.userActivated = true;
    this.ensureCtx();
    if (this.musicEnabled && !this.musicPlaying) {
      this.playMusicDisc(this.discIndex, true);
    }
  }

  playBackgroundMusic(_isNight = false, _isWinter = false, force = false) {
    if (!this.userActivated || !this.musicEnabled || this.muted) return;
    if (force || !this.musicPlaying) {
      this.playMusicDisc(this.discIndex, true);
    }
  }

  playAmbientChord(_isNight = false) {}

  stopCurrentMusic() {
    if (this.musicEl) {
      this.musicEl.pause();
    }
    this.musicPlaying = false;
    this.emitMusicChange();
  }

  // === MINECRAFT-AUTHENTIC MOVEMENT, BLOCK & ANIMAL SOUNDS ===
  footstep(material = 'grass') {
    const j = this.jitter(1, 0.09);
    switch (material) {
      case 'wood':
        this.playPannedEnvelope({ freqStart: 185 * j, freqEnd: 98 * j, duration: 0.06, gain: 0.055, type: 'triangle' });
        this.playFilteredNoiseDelayed({ duration: 0.045, gain: 0.032, type: 'bandpass', freq: 720 * j, q: 1.4, attack: 0.005 });
        break;
      case 'stone':
      case 'metal':
        this.playPannedEnvelope({ freqStart: 270 * j, freqEnd: 135 * j, duration: 0.048, gain: 0.048, type: 'triangle' });
        this.playFilteredNoiseDelayed({ duration: 0.04, gain: 0.036, type: 'bandpass', freq: (material === 'metal' ? 1950 : 1450) * j, q: 1.8, attack: 0.004 });
        break;
      case 'sand':
      case 'snow':
        this.playFilteredNoiseDelayed({ duration: 0.075, gain: 0.048, type: 'bandpass', freq: (material === 'snow' ? 2350 : 1750) * j, q: 1.1, attack: 0.008 });
        break;
      case 'wool':
        this.playFilteredNoiseDelayed({ duration: 0.055, gain: 0.03, type: 'lowpass', freq: 380 * j, attack: 0.008 });
        break;
      case 'leaves':
        this.playFilteredNoiseDelayed({ duration: 0.07, gain: 0.046, type: 'bandpass', freq: 1450 * j, q: 0.85, attack: 0.006 });
        break;
      case 'dirt':
        this.playPannedEnvelope({ freqStart: 115 * j, freqEnd: 65 * j, duration: 0.055, gain: 0.042, type: 'sine' });
        this.playFilteredNoiseDelayed({ duration: 0.06, gain: 0.042, type: 'bandpass', freq: 760 * j, q: 1.0, attack: 0.005 });
        break;
      case 'grass':
      default:
        this.playPannedEnvelope({ freqStart: 128 * j, freqEnd: 74 * j, duration: 0.05, gain: 0.036, type: 'sine' });
        this.playFilteredNoiseDelayed({ duration: 0.065, gain: 0.044, type: 'bandpass', freq: 1280 * j, q: 0.9, attack: 0.005 });
        break;
    }
  }

  land(material = 'grass', hard = false) {
    const mult = hard ? 1.55 : 1.0;
    const j = this.jitter(1, 0.07);
    this.playPannedEnvelope({ freqStart: 110 * j, freqEnd: 48 * j, duration: hard ? 0.14 : 0.085, gain: 0.068 * mult, type: 'sine' });
    this.footstep(material);
    if (hard) {
      this.playFilteredNoiseDelayed({ duration: 0.11, gain: 0.06, type: 'lowpass', freq: 920 * j, attack: 0.005 });
    }
  }

  jump() {
    const j = this.jitter(1, 0.06);
    this.playPannedEnvelope({ freqStart: 155 * j, freqEnd: 235 * j, duration: 0.07, gain: 0.042, type: 'sine', attack: 0.006 });
    this.playFilteredNoiseDelayed({ duration: 0.055, gain: 0.025, type: 'bandpass', freq: 980 * j, q: 1.1, attack: 0.006 });
  }

  mineHit(material = 'stone', pan = 0, volume = 1) {
    const v = Math.max(0.1, Math.min(1, volume));
    const j = this.jitter(1, 0.1);
    switch (material) {
      case 'wood':
        this.playPannedEnvelope({ freqStart: 250 * j, freqEnd: 135 * j, duration: 0.065, gain: 0.062 * v, type: 'triangle', pan });
        this.playFilteredNoiseDelayed({ duration: 0.045, gain: 0.036 * v, type: 'bandpass', freq: 880 * j, q: 1.6, pan, attack: 0.004 });
        break;
      case 'metal':
      case 'stone':
        this.playPannedEnvelope({ freqStart: (material === 'metal' ? 680 : 380) * j, freqEnd: 195 * j, duration: 0.055, gain: 0.055 * v, type: 'triangle', pan });
        this.playFilteredNoiseDelayed({ duration: 0.05, gain: 0.045 * v, type: 'bandpass', freq: (material === 'metal' ? 2200 : 1520) * j, q: 2.2, pan, attack: 0.004 });
        break;
      case 'glass':
        this.playPannedEnvelope({ freqStart: 1450 * j, freqEnd: 980 * j, duration: 0.045, gain: 0.042 * v, type: 'sine', pan });
        break;
      case 'sand':
      case 'snow':
      case 'leaves':
        this.playFilteredNoiseDelayed({ duration: 0.07, gain: 0.048 * v, type: 'bandpass', freq: (material === 'snow' ? 2200 : 1450) * j, q: 1.0, pan, attack: 0.006 });
        break;
      case 'dirt':
      case 'grass':
      default:
        this.playPannedEnvelope({ freqStart: 140 * j, freqEnd: 78 * j, duration: 0.055, gain: 0.045 * v, type: 'sine', pan });
        this.playFilteredNoiseDelayed({ duration: 0.06, gain: 0.045 * v, type: 'bandpass', freq: (material === 'grass' ? 1180 : 720) * j, q: 1.0, pan, attack: 0.005 });
        break;
    }
  }

  blockBreak(material = 'stone', pan = 0, volume = 1) {
    const v = Math.max(0.15, Math.min(1, volume));
    const j = this.jitter(1, 0.08);
    if (material === 'glass') {
      this.playPannedEnvelope({ freqStart: 2400 * j, freqEnd: 1100 * j, duration: 0.14, gain: 0.075 * v, type: 'sine', pan });
      this.playFilteredNoiseDelayed({ duration: 0.18, gain: 0.09 * v, type: 'highpass', freq: 3100 * j, pan, attack: 0.003 });
      this.playFilteredNoiseDelayed({ duration: 0.12, gain: 0.06 * v, type: 'highpass', freq: 4200 * j, pan, delay: 0.035, attack: 0.003 });
      return;
    }
    if (material === 'wood') {
      this.playPannedEnvelope({ freqStart: 245 * j, freqEnd: 92 * j, duration: 0.11, gain: 0.09 * v, type: 'triangle', pan });
      this.playFilteredNoiseDelayed({ duration: 0.11, gain: 0.07 * v, type: 'bandpass', freq: 920 * j, q: 1.3, pan, attack: 0.005 });
      return;
    }
    if (material === 'stone' || material === 'metal') {
      this.playPannedEnvelope({ freqStart: (material === 'metal' ? 540 : 290) * j, freqEnd: 105 * j, duration: 0.12, gain: 0.082 * v, type: 'triangle', pan });
      this.playFilteredNoiseDelayed({ duration: 0.13, gain: 0.085 * v, type: 'bandpass', freq: 1450 * j, q: 1.5, pan, attack: 0.004 });
      return;
    }
    // dirt / grass / sand / snow / leaves / wool
    this.playPannedEnvelope({ freqStart: 135 * j, freqEnd: 62 * j, duration: 0.1, gain: 0.068 * v, type: 'sine', pan });
    this.playFilteredNoiseDelayed({ duration: 0.13, gain: 0.078 * v, type: 'bandpass', freq: (material === 'snow' || material === 'sand' ? 1900 : 1120) * j, q: 0.9, pan, attack: 0.005 });
  }

  blockPlace(material = 'stone', pan = 0, volume = 1) {
    const v = Math.max(0.15, Math.min(1, volume));
    const j = this.jitter(1, 0.07);
    const baseFreq = material === 'wood' ? 215 : material === 'stone' || material === 'metal' ? 310 : 155;
    this.playPannedEnvelope({ freqStart: baseFreq * j, freqEnd: baseFreq * 0.56 * j, duration: 0.075, gain: 0.072 * v, type: 'triangle', pan });
    this.playFilteredNoiseDelayed({ duration: 0.055, gain: 0.042 * v, type: 'bandpass', freq: (material === 'leaves' ? 1500 : 880) * j, q: 1.2, pan, attack: 0.004 });
  }

  mobVoice(kind: string, event: 'ambient' | 'hurt' | 'death' = 'ambient', pan = 0, volume = 1) {
    const v = Math.max(0.12, Math.min(1, volume));
    const hurtShift = event === 'hurt' ? 1.18 : event === 'death' ? 0.78 : 1.0;
    const durScale = event === 'death' ? 1.35 : event === 'hurt' ? 0.75 : 1.0;
    const j = this.jitter(hurtShift, 0.08);

    switch (kind) {
      case 'cow':
      case 'mooshroom':
        // Warm low Minecraft "Moooo" formant
        this.playPannedEnvelope({
          freqStart: 122 * j,
          freqEnd: 88 * j,
          duration: 0.48 * durScale,
          gain: 0.085 * v,
          type: 'sawtooth',
          pan,
          filterType: 'lowpass',
          filterFreq: 390 * j,
          filterQ: 2.2,
          attack: 0.045,
        });
        break;
      case 'pig':
        // Double nasal Minecraft "Oink-oink"
        this.playPannedEnvelope({
          freqStart: 195 * j,
          freqEnd: 255 * j,
          duration: 0.11 * durScale,
          gain: 0.072 * v,
          type: 'sawtooth',
          pan,
          filterType: 'bandpass',
          filterFreq: 640 * j,
          filterQ: 2.4,
          attack: 0.012,
        });
        if (event === 'ambient') {
          this.playPannedEnvelope({
            freqStart: 205 * j,
            freqEnd: 240 * j,
            duration: 0.09,
            gain: 0.056 * v,
            type: 'sawtooth',
            pan,
            delay: 0.13,
            filterType: 'bandpass',
            filterFreq: 660 * j,
            filterQ: 2.2,
            attack: 0.01,
          });
        }
        break;
      case 'sheep':
        // Vibrato "Baaaa"
        this.playPannedEnvelope({
          freqStart: 265 * j,
          freqEnd: 220 * j,
          duration: 0.36 * durScale,
          gain: 0.072 * v,
          type: 'sawtooth',
          pan,
          filterType: 'bandpass',
          filterFreq: 820 * j,
          filterQ: 1.9,
          attack: 0.025,
          vibratoHz: 18,
          vibratoDepth: 14,
        });
        break;
      case 'chicken':
        // Staccato "Cluck-cluck"
        this.playPannedEnvelope({ freqStart: 430 * j, freqEnd: 650 * j, duration: 0.065, gain: 0.056 * v, type: 'triangle', pan, attack: 0.008 });
        this.playPannedEnvelope({ freqStart: 560 * j, freqEnd: 360 * j, duration: 0.07, gain: 0.048 * v, type: 'triangle', pan, delay: 0.085, attack: 0.008 });
        break;
      case 'wolf':
        if (event === 'hurt' || event === 'death') {
          this.playPannedEnvelope({ freqStart: 540 * j, freqEnd: 320 * j, duration: 0.24 * durScale, gain: 0.07 * v, type: 'triangle', pan, attack: 0.015 });
        } else {
          this.playPannedEnvelope({ freqStart: 270 * j, freqEnd: 135 * j, duration: 0.14, gain: 0.075 * v, type: 'sawtooth', pan, filterType: 'lowpass', filterFreq: 880, attack: 0.01 });
        }
        break;
      case 'fox':
        this.playPannedEnvelope({ freqStart: 690 * j, freqEnd: 940 * j, duration: 0.11, gain: 0.058 * v, type: 'sine', pan, attack: 0.01 });
        this.playPannedEnvelope({ freqStart: 920 * j, freqEnd: 560 * j, duration: 0.1, gain: 0.046 * v, type: 'sine', pan, delay: 0.08, attack: 0.01 });
        break;
      case 'cat':
      case 'ocelot':
        this.playPannedEnvelope({ freqStart: 520 * j, freqEnd: 780 * j, duration: 0.14, gain: 0.056 * v, type: 'sine', pan, attack: 0.018 });
        this.playPannedEnvelope({ freqStart: 760 * j, freqEnd: 430 * j, duration: 0.18 * durScale, gain: 0.052 * v, type: 'triangle', pan, delay: 0.11, attack: 0.015 });
        break;
      case 'horse':
        this.playPannedEnvelope({
          freqStart: 420 * j,
          freqEnd: 290 * j,
          duration: 0.34 * durScale,
          gain: 0.072 * v,
          type: 'sawtooth',
          pan,
          filterType: 'bandpass',
          filterFreq: 960 * j,
          filterQ: 2.0,
          vibratoHz: 22,
          vibratoDepth: 36,
          attack: 0.02,
        });
        break;
      case 'donkey':
        this.playPannedEnvelope({ freqStart: 520 * j, freqEnd: 440 * j, duration: 0.15, gain: 0.068 * v, type: 'sawtooth', pan, filterType: 'bandpass', filterFreq: 920, attack: 0.015 });
        this.playPannedEnvelope({ freqStart: 275 * j, freqEnd: 215 * j, duration: 0.22 * durScale, gain: 0.072 * v, type: 'sawtooth', pan, delay: 0.17, filterType: 'bandpass', filterFreq: 680, attack: 0.018 });
        break;
      case 'llama':
        this.playPannedEnvelope({ freqStart: 220 * j, freqEnd: 255 * j, duration: 0.26 * durScale, gain: 0.058 * v, type: 'triangle', pan, attack: 0.03 });
        break;
      case 'goat':
        this.playPannedEnvelope({
          freqStart: 360 * j,
          freqEnd: 310 * j,
          duration: 0.28 * durScale,
          gain: 0.066 * v,
          type: 'sawtooth',
          pan,
          filterType: 'bandpass',
          filterFreq: 980,
          vibratoHz: 24,
          vibratoDepth: 18,
          attack: 0.02,
        });
        break;
      case 'bee':
        this.playPannedEnvelope({
          freqStart: 168 * j,
          freqEnd: 158 * j,
          duration: 0.22,
          gain: 0.042 * v,
          type: 'sawtooth',
          pan,
          filterType: 'bandpass',
          filterFreq: 440,
          vibratoHz: 32,
          vibratoDepth: 10,
          attack: 0.02,
        });
        break;
      case 'parrot':
        this.playPannedEnvelope({ freqStart: 1320 * j, freqEnd: 1780 * j, duration: 0.08, gain: 0.05 * v, type: 'sine', pan, attack: 0.008 });
        this.playPannedEnvelope({ freqStart: 1620 * j, freqEnd: 1180 * j, duration: 0.09, gain: 0.044 * v, type: 'sine', pan, delay: 0.095, attack: 0.008 });
        break;
      case 'frog':
        this.playPannedEnvelope({ freqStart: 135 * j, freqEnd: 225 * j, duration: 0.14 * durScale, gain: 0.064 * v, type: 'triangle', pan, filterType: 'lowpass', filterFreq: 520, attack: 0.015 });
        break;
      case 'dolphin':
        this.playPannedEnvelope({ freqStart: 1750 * j, freqEnd: 2550 * j, duration: 0.12, gain: 0.048 * v, type: 'sine', pan, attack: 0.008 });
        this.playPannedEnvelope({ freqStart: 2250 * j, freqEnd: 1850 * j, duration: 0.1, gain: 0.036 * v, type: 'sine', pan, delay: 0.13, attack: 0.008 });
        break;
      case 'polar_bear':
      case 'camel':
        this.playPannedEnvelope({ freqStart: 105 * j, freqEnd: 76 * j, duration: 0.34 * durScale, gain: 0.075 * v, type: 'sawtooth', pan, filterType: 'lowpass', filterFreq: 310, attack: 0.03 });
        break;
      case 'panda':
        this.playPannedEnvelope({ freqStart: 335 * j, freqEnd: 275 * j, duration: 0.24 * durScale, gain: 0.058 * v, type: 'triangle', pan, attack: 0.025 });
        break;
      case 'rabbit':
      case 'axolotl':
      case 'bat':
        this.playPannedEnvelope({
          freqStart: (kind === 'bat' ? 2100 : kind === 'axolotl' ? 1280 : 980) * j,
          freqEnd: (kind === 'bat' ? 1550 : kind === 'axolotl' ? 1640 : 760) * j,
          duration: 0.095,
          gain: 0.042 * v,
          type: 'sine',
          pan,
          attack: 0.008,
        });
        break;
      case 'turtle':
        this.playFilteredNoiseDelayed({ duration: 0.16, gain: 0.036 * v, type: 'lowpass', freq: 540 * j, pan, attack: 0.02 });
        break;
      case 'villager':
        // Classic Minecraft "Hmm!"
        this.playPannedEnvelope({
          freqStart: 188 * j,
          freqEnd: 162 * j,
          duration: 0.22 * durScale,
          gain: 0.068 * v,
          type: 'sawtooth',
          pan,
          filterType: 'bandpass',
          filterFreq: 560 * j,
          filterQ: 2.3,
          attack: 0.022,
        });
        break;
      case 'iron_golem':
        if (event !== 'ambient') {
          this.playPannedEnvelope({ freqStart: 240 * j, freqEnd: 110 * j, duration: 0.18, gain: 0.08 * v, type: 'triangle', pan, attack: 0.008 });
          this.playPannedEnvelope({ freqStart: 510 * j, freqEnd: 340 * j, duration: 0.14, gain: 0.045 * v, type: 'sine', pan, attack: 0.006 });
        }
        break;
      default:
        // Hostile monsters stay unobtrusive during ambient wandering; only short impact thud if hurt
        if (event !== 'ambient') {
          this.playPannedEnvelope({ freqStart: 145 * j, freqEnd: 82 * j, duration: 0.11, gain: 0.045 * v, type: 'triangle', pan, attack: 0.008 });
        }
        break;
    }
  }

  playerHurt() {
    this.playPannedEnvelope({ freqStart: 195, freqEnd: 72, duration: 0.14, gain: 0.14, type: 'triangle', attack: 0.004 });
    this.playFilteredNoiseDelayed({ duration: 0.11, gain: 0.11, type: 'lowpass', freq: 940, attack: 0.003 });
  }

  drownHurt() {
    this.playPannedEnvelope({ freqStart: 240, freqEnd: 110, duration: 0.14, gain: 0.075, type: 'sine' });
    this.waterSplash(0.8);
  }

  creeperHiss(pan = 0, volume = 1) {
    this.playFilteredNoiseDelayed({
      duration: 0.72,
      gain: 0.095 * Math.min(1, volume),
      type: 'highpass',
      freq: 1950,
      pan,
      attack: 0.025,
    });
  }

  ambientBird() {
    const f = 1450 + Math.random() * 400;
    this.playPannedEnvelope({
      freqStart: f,
      freqEnd: f * 1.28,
      duration: 0.12,
      gain: 0.038,
      type: 'sine',
      pan: (Math.random() - 0.5) * 0.9,
      attack: 0.01,
    });
    this.playPannedEnvelope({
      freqStart: f * 1.35,
      freqEnd: f * 1.02,
      duration: 0.14,
      gain: 0.032,
      type: 'sine',
      delay: 0.1,
      pan: (Math.random() - 0.5) * 0.9,
      attack: 0.01,
    });
  }

  ambientCricket() {
    const f = 3200 + Math.random() * 600;
    this.playPannedEnvelope({
      freqStart: f,
      freqEnd: f,
      duration: 0.06,
      gain: 0.022,
      type: 'triangle',
      pan: (Math.random() - 0.5) * 0.8,
      attack: 0.005,
    });
  }

  updateEnvironmentAmbient(dimension: string, isRaining: boolean, biome: string, isUnderground: boolean, inWater: boolean) {
    if (this.muted) return;
    if (dimension === 'nether') {
      if (Math.random() < 0.28) this.ambientLava((Math.random() - 0.5) * 0.8, 0.7);
    } else if (inWater) {
      if (Math.random() < 0.35) this.waterSwim();
    } else if (isUnderground) {
      const r = Math.random();
      if (r < 0.25) this.ambientCave();
      else if (r < 0.45) this.ambientDrip();
      else if (r < 0.6) this.ambientCavePebble();
    } else if (isRaining) {
      this.ambientRain(false);
    } else {
      const r = Math.random();
      if (biome === 'forest' || biome === 'birch_forest' || biome === 'flower_forest' || biome === 'meadow') {
        if (r < 0.32) this.ambientBird();
        else if (r < 0.52) this.ambientWind();
      } else {
        if (r < 0.35) this.ambientWind();
      }
    }
  }

  uiClick() {
    this.playPannedEnvelope({ freqStart: 620, freqEnd: 520, duration: 0.04, gain: 0.036, type: 'triangle', attack: 0.004 });
  }

  craft() {
    this.playPannedEnvelope({ freqStart: 420, freqEnd: 630, duration: 0.075, gain: 0.052, type: 'triangle', attack: 0.006 });
    this.playPannedEnvelope({ freqStart: 640, freqEnd: 840, duration: 0.08, gain: 0.045, type: 'sine', delay: 0.055, attack: 0.006 });
  }

  pickup() {
    const j = this.jitter(1, 0.1);
    this.playPannedEnvelope({ freqStart: 640 * j, freqEnd: 1180 * j, duration: 0.055, gain: 0.048, type: 'sine', attack: 0.004 });
  }

  trade() {
    this.playPannedEnvelope({ freqStart: 520, freqEnd: 780, duration: 0.09, gain: 0.055, type: 'sine', attack: 0.008 });
    this.playPannedEnvelope({ freqStart: 780, freqEnd: 1040, duration: 0.11, gain: 0.055, type: 'sine', delay: 0.08, attack: 0.008 });
  }

  chestOpen() {
    this.playPannedEnvelope({ freqStart: 195, freqEnd: 265, duration: 0.14, gain: 0.055, type: 'triangle', attack: 0.015 });
  }

  door(opening = true) {
    this.playPannedEnvelope({
      freqStart: opening ? 210 : 175,
      freqEnd: opening ? 155 : 115,
      duration: 0.11,
      gain: 0.06,
      type: 'triangle',
      attack: 0.008,
    });
    this.playFilteredNoiseDelayed({ duration: 0.055, gain: 0.035, type: 'bandpass', freq: 720, q: 1.4, delay: 0.025 });
  }

  sleep() {}

  eat() {
    this.playPannedEnvelope({ freqStart: 380, freqEnd: 560, duration: 0.1, gain: 0.045, type: 'sine', attack: 0.008 });
  }

  eatCrunch() {
    const j = this.jitter(1, 0.12);
    this.playFilteredNoiseDelayed({ duration: 0.075, gain: 0.052, type: 'bandpass', freq: 1450 * j, q: 1.2, attack: 0.005 });
  }

  drinkWater() {
    this.playFilteredNoise({ duration: 0.25, gain: 0.04, type: 'bandpass', freq: 720, q: 1.6 });
  }

  bowShoot(pan = 0, volume = 1) {
    const v = Math.max(0.2, Math.min(1, volume));
    this.playPannedEnvelope({ freqStart: 380, freqEnd: 165, duration: 0.09, gain: 0.055 * v, type: 'triangle', pan, attack: 0.004 });
    this.playFilteredNoiseDelayed({ duration: 0.08, gain: 0.045 * v, type: 'bandpass', freq: 1850, q: 1.4, pan, attack: 0.004 });
  }

  shear() {
    this.playFilteredNoiseDelayed({ duration: 0.04, gain: 0.055, type: 'highpass', freq: 2800, attack: 0.003 });
    this.playFilteredNoiseDelayed({ duration: 0.045, gain: 0.05, type: 'highpass', freq: 3200, delay: 0.06, attack: 0.003 });
  }

  milkCow() {
    this.playFilteredNoiseDelayed({ duration: 0.18, gain: 0.048, type: 'bandpass', freq: 880, q: 1.5, attack: 0.015 });
  }

  tillDirt() {
    this.blockPlace('dirt', 0, 0.85);
  }

  boneMeal() {
    this.playPannedEnvelope({ freqStart: 540, freqEnd: 920, duration: 0.11, gain: 0.045, type: 'sine', attack: 0.006 });
  }

  hitMob() {
    const j = this.jitter(1, 0.09);
    this.playPannedEnvelope({ freqStart: 155 * j, freqEnd: 58 * j, duration: 0.08, gain: 0.085, type: 'triangle', attack: 0.004 });
    this.playFilteredNoiseDelayed({ duration: 0.06, gain: 0.052, type: 'lowpass', freq: 920 * j, attack: 0.003 });
  }

  switchMode() {
    this.uiClick();
  }

  swing() {
    this.playFilteredNoiseDelayed({ duration: 0.07, gain: 0.028, type: 'bandpass', freq: 680, q: 1.1, attack: 0.006 });
  }

  // === KEPT: ENVIRONMENTAL & WEATHER AMBIENCE ===
  thunder() {
    this.playFilteredNoise({ duration: 2.8, gain: 0.22, type: 'lowpass', freq: 180, attack: 0.04 });
    this.playFilteredNoise({ duration: 1.6, gain: 0.14, type: 'bandpass', freq: 95, q: 0.7, attack: 0.12 });
  }

  explosion(pan = 0, volume = 1) {
    this.playFilteredNoise({
      duration: 0.75,
      gain: 0.18 * Math.min(1, volume),
      type: 'lowpass',
      freq: 260,
      pan,
      attack: 0.01,
    });
  }

  lavaHiss(pan = 0, volume = 1) {
    this.playFilteredNoise({
      duration: 0.55,
      gain: 0.065 * Math.min(1, volume),
      type: 'highpass',
      freq: 2600,
      pan,
      attack: 0.02,
    });
  }

  waterSplash(intensity = 1) {
    const k = Math.max(0.3, Math.min(1.4, intensity));
    this.playFilteredNoise({ duration: 0.28, gain: 0.075 * k, type: 'bandpass', freq: 980, q: 0.9, attack: 0.01 });
  }

  waterSwim() {
    this.playFilteredNoise({ duration: 0.22, gain: 0.032, type: 'bandpass', freq: 620, q: 1.2, attack: 0.03 });
  }

  ambientRain(isThunder = false) {
    this.playFilteredNoise({
      duration: 0.95,
      gain: isThunder ? 0.075 : 0.048,
      type: 'bandpass',
      freq: isThunder ? 1400 : 1850,
      q: 0.55,
      attack: 0.15,
    });
  }

  ambientWind() {
    this.playFilteredNoise({
      duration: 2.8,
      gain: 0.035,
      type: 'bandpass',
      freq: 380 + Math.random() * 220,
      q: 1.8,
      attack: 0.85,
    });
  }

  ambientCave() {
    this.playTone({ freqStart: 58 + Math.random() * 14, freqEnd: 46, duration: 3.6, gain: 0.03, type: 'sine' });
    this.playFilteredNoise({ duration: 2.6, gain: 0.02, type: 'lowpass', freq: 140, attack: 0.9 });
  }

  ambientDrip() {
    const f = 920 + Math.random() * 520;
    this.playTone({
      freqStart: f,
      freqEnd: f * 0.62,
      duration: 0.11,
      gain: 0.032,
      type: 'sine',
      pan: (Math.random() - 0.5) * 0.8,
    });
  }

  ambientCavePebble() {
    this.playFilteredNoise({
      duration: 0.16,
      gain: 0.026,
      type: 'highpass',
      freq: 2100,
      pan: (Math.random() - 0.5) * 0.9,
      attack: 0.01,
    });
  }

  ambientLava(pan = 0, volume = 1) {
    this.playFilteredNoise({
      duration: 1.1,
      gain: 0.04 * Math.min(1, volume),
      type: 'lowpass',
      freq: 240,
      pan,
      attack: 0.2,
    });
  }

  ambientWater(pan = 0, volume = 1) {
    this.playFilteredNoise({
      duration: 1.25,
      gain: 0.034 * Math.min(1, volume),
      type: 'bandpass',
      freq: 820,
      q: 0.9,
      pan,
      attack: 0.25,
    });
  }

  ambientBiome(biome?: string, _isNight = false, isWinter = false) {
    // Only gentle wind / ocean waves / rustling leaves — NO bird/cricket cries!
    if (biome === 'ocean' || biome === 'warm_ocean' || biome === 'stony_shore') {
      this.ambientWater((Math.random() - 0.5) * 0.5, 1.1);
    } else if (isWinter || biome === 'mountains' || biome === 'snowy_plains' || biome === 'ice_spikes' || biome === 'desert' || biome === 'badlands') {
      this.ambientWind();
    } else if (Math.random() < 0.65) {
      this.playFilteredNoise({
        duration: 2.1,
        gain: 0.022,
        type: 'bandpass',
        freq: 520 + Math.random() * 180,
        q: 1.4,
        attack: 0.7,
      });
    }
  }

  flintIgnite() {
    this.playFilteredNoise({
      duration: 0.14,
      gain: 0.14,
      type: 'highpass',
      freq: 2200,
      q: 1.5,
      attack: 0.004,
    });
    this.playTone({
      freqStart: 1350,
      freqEnd: 780,
      duration: 0.08,
      gain: 0.07,
      type: 'triangle',
    });
  }

  portalTravel() {
    this.playFilteredNoise({
      duration: 0.75,
      gain: 0.12,
      type: 'bandpass',
      freq: 520,
      q: 1.1,
      attack: 0.18,
    });
    this.playTone({
      freqStart: 190,
      freqEnd: 460,
      duration: 0.62,
      gain: 0.085,
      type: 'sine',
    });
  }
}

export const audio = new AmbientAudio();
