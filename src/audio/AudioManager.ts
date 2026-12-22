import * as THREE from 'three';
import { AudioSettings } from '../types/game';

type SoundKey =
  | 'wind'
  | 'horror_ambience'
  | 'menu_music'
  | 'boss_intro'
  | 'boss_drum'
  | 'ghost_breath'
  | 'creature_breath'
  | 'ghost_growl'
  | 'ghost_scream'
  | 'boss_roar'
  | 'ghost_hit'
  | 'punch_fast'
  | 'punch_heavy'
  | 'kick_impact'
  | 'player_effort'
  | 'thunder';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain!: GainNode;
  private musicGain!: GainNode;
  private ambienceGain!: GainNode;
  private sfxGain!: GainNode;
  private ghostVoicesGain!: GainNode;
  private reverbNode!: ConvolverNode;

  private buffers = new Map<SoundKey, AudioBuffer>();
  private loadingStarted = false;
  private settings: AudioSettings = { music: 0.7, ambience: 0.8, sfx: 0.9, ghostVoices: 0.85 };

  private windSource: AudioBufferSourceNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private menuMusicSource: AudioBufferSourceNode | null = null;
  private gameplayBgmSource: AudioBufferSourceNode | null = null;
  private gameplayBgmGain: GainNode | null = null;
  private bossMusicTimer: number | null = null;
  private activeGhostVoices = 0;
  private lastFootstepTime = 0;
  private inGameplay = false;
  private inBossFight = false;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.ambienceGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.ghostVoicesGain = this.ctx.createGain();

    this.musicGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.ghostVoicesGain.connect(this.masterGain);

    // Subtle forest reverb bus
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.createReverbImpulse(1.8, 2.8);
    const reverbGain = this.ctx.createGain();
    reverbGain.gain.value = 0.28;
    this.reverbNode.connect(reverbGain);
    reverbGain.connect(this.masterGain);

    this.applySettings(this.settings);
    this.preloadAllSounds();
  }

  private createReverbImpulse(duration: number, decay: number): AudioBuffer {
    const rate = this.ctx!.sampleRate;
    const len = Math.floor(rate * duration);
    const buf = this.ctx!.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return buf;
  }

  private async preloadAllSounds(): Promise<void> {
    if (this.loadingStarted || !this.ctx) return;
    this.loadingStarted = true;

    const keys: SoundKey[] = [
      'wind',
      'horror_ambience',
      'menu_music',
      'boss_intro',
      'boss_drum',
      'ghost_breath',
      'creature_breath',
      'ghost_growl',
      'ghost_scream',
      'boss_roar',
      'ghost_hit',
      'punch_fast',
      'punch_heavy',
      'kick_impact',
      'player_effort',
      'thunder'
    ];

    await Promise.all(
      keys.map(async (k) => {
        try {
          const res = await fetch(`/audio/${k}.mp3`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          if (this.ctx) {
            const decoded = await this.ctx.decodeAudioData(arr);
            this.buffers.set(k, decoded);
          }
        } catch {
          // Graceful fallback if offline or blocked
        }
      })
    );

    this.startForestAmbience();
    if (this.inGameplay) {
      this.startGameplayMusic();
      if (this.inBossFight) {
        this.startBossMusic();
      }
    } else {
      this.startMenuMusic();
    }
  }

  public applySettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(settings.music, now, 0.05);
    this.ambienceGain.gain.setTargetAtTime(settings.ambience, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(settings.sfx, now, 0.05);
    this.ghostVoicesGain.gain.setTargetAtTime(settings.ghostVoices ?? 0.85, now, 0.05);
  }

  public updateListener(position: THREE.Vector3, forward: THREE.Vector3, up: THREE.Vector3): void {
    if (!this.ctx || !this.ctx.listener) return;
    const l = this.ctx.listener;
    if (l.positionX) {
      l.positionX.value = position.x;
      l.positionY.value = position.y;
      l.positionZ.value = position.z;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
      l.upX.value = up.x;
      l.upY.value = up.y;
      l.upZ.value = up.z;
    }
  }

  private startForestAmbience(): void {
    if (!this.ctx) return;
    const windBuf = this.buffers.get('wind');
    if (windBuf && !this.windSource) {
      const src = this.ctx.createBufferSource();
      src.buffer = windBuf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0.28;
      src.connect(g);
      g.connect(this.ambienceGain);
      src.start();
      this.windSource = src;
    }

    const ambBuf = this.buffers.get('horror_ambience');
    if (ambBuf && !this.ambienceSource) {
      const src = this.ctx.createBufferSource();
      src.buffer = ambBuf;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0.22;
      src.connect(g);
      g.connect(this.ambienceGain);
      src.start();
      this.ambienceSource = src;
    }
  }

  public startMenuMusic(): void {
    this.inGameplay = false;
    this.inBossFight = false;
    this.stopGameplayMusic();
    if (!this.ctx || this.menuMusicSource) return;
    const buf = this.buffers.get('menu_music');
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = this.ctx.createGain();
    g.gain.value = 0.35;
    src.connect(g);
    g.connect(this.musicGain);
    src.start();
    this.menuMusicSource = src;
  }

  public stopMenuMusic(): void {
    if (this.menuMusicSource) {
      try {
        this.menuMusicSource.stop();
      } catch {
        // ignore
      }
      this.menuMusicSource = null;
    }
  }

  public startGameplayMusic(): void {
    this.inGameplay = true;
    this.inBossFight = false;
    this.stopMenuMusic();
    if (!this.ctx || this.gameplayBgmSource) return;
    const buf = this.buffers.get('horror_ambience');
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = 0.88; // Deeper dark horror drone & eerie strings

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1100;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, this.ctx.currentTime);
    g.gain.linearRampToValueAtTime(0.42, this.ctx.currentTime + 1.2);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start();
    this.gameplayBgmSource = src;
    this.gameplayBgmGain = g;
  }

  public stopGameplayMusic(): void {
    this.inGameplay = false;
    this.inBossFight = false;
    this.stopBossMusic();
    if (this.gameplayBgmSource && this.gameplayBgmGain && this.ctx) {
      const src = this.gameplayBgmSource;
      const g = this.gameplayBgmGain;
      this.gameplayBgmSource = null;
      this.gameplayBgmGain = null;
      try {
        g.gain.setTargetAtTime(0.001, this.ctx.currentTime, 0.25);
        window.setTimeout(() => {
          try {
            src.stop();
          } catch {
            // ignore
          }
        }, 650);
      } catch {
        // ignore
      }
    }
  }

  private playBuffer(
    key: SoundKey,
    dest: AudioNode,
    volume = 0.7,
    rate = 1.0,
    withReverb = false
  ): void {
    if (!this.ctx) return;
    const buf = this.buffers.get(key);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(dest);
    if (withReverb) {
      g.connect(this.reverbNode);
    }
    src.start();
  }

  private createPositionalDestination(pos?: THREE.Vector3): AudioNode {
    if (!this.ctx || !pos) return this.ghostVoicesGain;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 3.5;
    panner.maxDistance = 50;
    panner.rolloffFactor = 1.3;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y;
    panner.positionZ.value = pos.z;
    panner.connect(this.ghostVoicesGain);
    return panner;
  }

  public playFootstep(isRunning: boolean): void {
    if (!this.ctx) return;
    const now = performance.now();
    const interval = isRunning ? 290 : 460;
    if (now - this.lastFootstepTime < interval) return;
    this.lastFootstepTime = now;

    // Subtle low-pass soil/leaf crunch
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isRunning ? 95 : 75, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.07);
    gain.gain.setValueAtTime(isRunning ? 0.1 : 0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 0.085);
  }

  public playPunch(heavy = false): void {
    if (!this.ctx) return;
    this.playBuffer(heavy ? 'punch_heavy' : 'punch_fast', this.sfxGain, heavy ? 0.78 : 0.6, 0.95 + Math.random() * 0.12);
    if (heavy) {
      this.playBuffer('player_effort', this.sfxGain, 0.4, 0.95 + Math.random() * 0.1);
    }
  }

  public playKick(heavy = false): void {
    if (!this.ctx) return;
    this.playBuffer('kick_impact', this.sfxGain, heavy ? 0.8 : 0.62, heavy ? 0.9 : 1.08);
    this.playBuffer('player_effort', this.sfxGain, 0.38, 1.05);
  }

  public playPlayerHit(): void {
    if (!this.ctx) return;
    this.playBuffer('punch_heavy', this.sfxGain, 0.7, 0.75);
    this.playBuffer('player_effort', this.sfxGain, 0.55, 0.78);
  }

  public playPowerSound(type: 'fire' | 'lightning' | 'explosion' | 'dash' | 'shield'): void {
    if (!this.ctx) return;
    if (type === 'lightning') {
      this.playBuffer('thunder', this.sfxGain, 0.68, 1.15, true);
    } else if (type === 'explosion') {
      this.playBuffer('boss_drum', this.sfxGain, 0.75, 0.95, true);
    } else if (type === 'fire') {
      this.playBuffer('boss_intro', this.sfxGain, 0.55, 1.35, true);
    } else if (type === 'dash') {
      this.playBuffer('punch_fast', this.sfxGain, 0.55, 0.7, true);
    } else {
      this.playBuffer('horror_ambience', this.sfxGain, 0.45, 1.4, true);
    }
  }

  public playEnemyScream(pos: THREE.Vector3, isGhost = true): void {
    if (!this.ctx || this.activeGhostVoices >= 5) return;
    this.activeGhostVoices++;
    window.setTimeout(() => {
      this.activeGhostVoices = Math.max(0, this.activeGhostVoices - 1);
    }, 1100);

    const dest = this.createPositionalDestination(pos);
    const key: SoundKey = isGhost
      ? Math.random() < 0.5
        ? 'ghost_scream'
        : 'ghost_breath'
      : Math.random() < 0.5
        ? 'ghost_growl'
        : 'creature_breath';
    this.playBuffer(key, dest, 0.62, 0.88 + Math.random() * 0.24, true);
  }

  public playEnemyDeath(pos: THREE.Vector3): void {
    if (!this.ctx) return;
    const dest = this.createPositionalDestination(pos);
    this.playBuffer('ghost_hit', dest, 0.72, 0.85, true);
  }

  public playBossIntro(): void {
    if (!this.ctx) return;
    this.playBuffer('boss_intro', this.sfxGain, 0.85, 1.0, true);
    this.playBuffer('boss_roar', this.ghostVoicesGain, 0.78, 0.92, true);
  }

  public startBossMusic(): void {
    this.stopBossMusic();
    this.inBossFight = true;
    if (!this.ctx) return;
    // Smoothly intensify gameplay BGM during boss battle
    if (this.gameplayBgmGain) {
      this.gameplayBgmGain.gain.setTargetAtTime(0.58, this.ctx.currentTime, 0.6);
    }
    this.playBuffer('boss_drum', this.musicGain, 0.45, 1.0, false);
    this.bossMusicTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      this.playBuffer('boss_drum', this.musicGain, 0.42, 0.98 + Math.random() * 0.05, false);
    }, 2800);
  }

  public stopBossMusic(): void {
    this.inBossFight = false;
    if (this.gameplayBgmGain && this.ctx) {
      this.gameplayBgmGain.gain.setTargetAtTime(0.42, this.ctx.currentTime, 0.6);
    }
    if (this.bossMusicTimer !== null) {
      clearInterval(this.bossMusicTimer);
      this.bossMusicTimer = null;
    }
  }
}
