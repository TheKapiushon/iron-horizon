/**
 * Tactical Web Audio Synthesizer for Iron Horizon
 * Provides procedural sound effects, low ominous menu ambience, and master volume control.
 * Runs 100% offline with zero external audio assets.
 */
class SoundManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = parseFloat((typeof localStorage !== 'undefined' ? localStorage.getItem('iron_horizon_volume') : null) ?? 0.7);
    this._initialized = false;

    // Menu Ambience Nodes
    this.ambienceGain = null;
    this.ambienceOsc1 = null;
    this.ambienceOsc2 = null;
    this.ambienceFilter = null;
    this.ambienceLfo = null;
    this.isAmbiencePlaying = false;

    // Tactical Seeker & Combat Audio Nodes
    this.growlGain = null;
    this.growlOsc = null;
    this.isGrowlPlaying = false;

    this.lockGain = null;
    this.lockOsc = null;
    this.isLockPlaying = false;

    // RWR Radar Warning Receiver
    this.rwrGain = null;
    this.rwrOsc = null;
    this.rwrTimer = null;
    this.isRwrPlaying = false;

    // Weather Ambience & Thunder Synthesizer (Stage 7E)
    this.weatherNodes = null;
    this.currentWeatherPreset = null;

    // Transient Voice Limiter & Throttling
    this.activeVoices = 0;
    this.maxActiveVoices = 16;
    this.lastSoundTimes = {};
  }

  _init() {
    if (this._initialized) return;
    if (typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
        this._initialized = true;
      }
    } catch (e) {
      console.warn('AudioContext not supported or blocked:', e);
    }
  }

  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('iron_horizon_volume', this.volume.toString());
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    }
  }

  getVolume() {
    return this.volume;
  }

  /**
   * Pause combat audio, stop looping warning tones, and suspend AudioContext
   */
  pauseAudio() {
    this.stopSeekerGrowl();
    this.stopLockTone();
    this.stopRwrTone();
    if (this.ctx && this.ctx.state === 'running') {
      try {
        this.ctx.suspend();
      } catch (e) {}
    }
  }

  /**
   * Resume audio on unpause
   */
  resumeAudio() {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        this.ctx.resume();
      } catch (e) {}
    }
  }

  /**
   * Pre-warm Web Audio system during loading screen
   */
  primeAudio() {
    this._init();
    if (!this.ctx) return;
    try {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.00001, now);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.02);
    } catch (e) {}
  }

  _canPlayTransient(key, minInterval = 0.04) {
    if (!this.ctx || this.volume <= 0) return false;
    if (this.activeVoices >= this.maxActiveVoices) return false;
    const now = performance.now() * 0.001;
    if (key && this.lastSoundTimes[key] && (now - this.lastSoundTimes[key]) < minInterval) {
      return false;
    }
    if (key) this.lastSoundTimes[key] = now;
    return true;
  }

  _trackVoice(durationSec) {
    this.activeVoices++;
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, (durationSec + 0.05) * 1000);
  }

  /**
   * Low, ominous tactical command-bunker ambient drone for menus
   */
  startMenuAmbience() {
    this._init();
    if (!this.ctx || this.isAmbiencePlaying || this.volume <= 0) return;

    try {
      const now = this.ctx.currentTime;
      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.setValueAtTime(0.001, now);
      // Fade in over 1.2 seconds to a dark, deep rumble
      this.ambienceGain.gain.linearRampToValueAtTime(0.35, now + 1.2);

      // Low-pass filter for heavy underwater / armored bunker resonance
      this.ambienceFilter = this.ctx.createBiquadFilter();
      this.ambienceFilter.type = 'lowpass';
      this.ambienceFilter.frequency.setValueAtTime(120, now);
      this.ambienceFilter.Q.setValueAtTime(3.5, now);

      // LFO for slow breathing atmospheric pressure
      this.ambienceLfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      this.ambienceLfo.type = 'sine';
      this.ambienceLfo.frequency.setValueAtTime(0.08, now); // Very slow cycle
      lfoGain.gain.setValueAtTime(25, now);
      this.ambienceLfo.connect(lfoGain);
      lfoGain.connect(this.ambienceFilter.frequency);
      this.ambienceLfo.start(now);

      // Sub-bass detuned dual oscillators (49Hz & 53Hz)
      this.ambienceOsc1 = this.ctx.createOscillator();
      this.ambienceOsc2 = this.ctx.createOscillator();

      this.ambienceOsc1.type = 'sawtooth';
      this.ambienceOsc1.frequency.setValueAtTime(49.0, now);

      this.ambienceOsc2.type = 'triangle';
      this.ambienceOsc2.frequency.setValueAtTime(53.2, now);

      this.ambienceOsc1.connect(this.ambienceFilter);
      this.ambienceOsc2.connect(this.ambienceFilter);

      this.ambienceFilter.connect(this.ambienceGain);
      this.ambienceGain.connect(this.masterGain);

      this.ambienceOsc1.start(now);
      this.ambienceOsc2.start(now);

      this.isAmbiencePlaying = true;
    } catch (e) {
      console.warn('Could not start menu ambience:', e);
    }
  }

  stopMenuAmbience() {
    if (!this.ctx || !this.isAmbiencePlaying) return;
    try {
      const now = this.ctx.currentTime;
      if (this.ambienceGain) {
        this.ambienceGain.gain.setValueAtTime(this.ambienceGain.gain.value, now);
        this.ambienceGain.gain.linearRampToValueAtTime(0.001, now + 0.6);
      }
      setTimeout(() => {
        try {
          if (this.ambienceOsc1) { this.ambienceOsc1.stop(); this.ambienceOsc1.disconnect(); }
          if (this.ambienceOsc2) { this.ambienceOsc2.stop(); this.ambienceOsc2.disconnect(); }
          if (this.ambienceLfo) { this.ambienceLfo.stop(); this.ambienceLfo.disconnect(); }
        } catch (e) {}
        this.isAmbiencePlaying = false;
      }, 650);
    } catch (e) {
      this.isAmbiencePlaying = false;
    }
  }

  /**
   * Heavy mechanical solenoid / toggle switch click
   */
  playClick() {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    const now = this.ctx.currentTime;

    // 1. Sharp mechanical transient snap
    const snapOsc = this.ctx.createOscillator();
    const snapGain = this.ctx.createGain();
    const snapFilter = this.ctx.createBiquadFilter();

    snapFilter.type = 'bandpass';
    snapFilter.frequency.setValueAtTime(1600, now);
    snapFilter.Q.setValueAtTime(2.0, now);

    snapOsc.type = 'square';
    snapOsc.frequency.setValueAtTime(420, now);
    snapOsc.frequency.exponentialRampToValueAtTime(110, now + 0.022);

    snapGain.gain.setValueAtTime(0.24, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

    snapOsc.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(this.masterGain);

    snapOsc.start(now);
    snapOsc.stop(now + 0.022);

    // 2. Heavy low body thump (relay clunk)
    const thumpOsc = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();

    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(140, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(45, now + 0.045);

    thumpGain.gain.setValueAtTime(0.38, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(this.masterGain);

    thumpOsc.start(now);
    thumpOsc.stop(now + 0.045);
  }

  /**
   * Heavy tactical engagement / lock-on confirmation tone
   */
  playSelect() {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    const now = this.ctx.currentTime;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(180, now);
    osc1.frequency.exponentialRampToValueAtTime(360, now + 0.07);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(270, now);
    osc2.frequency.exponentialRampToValueAtTime(540, now + 0.07);

    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.08);
    osc2.stop(now + 0.08);
  }

  /**
   * Pneumatic disengagement / pause tone
   */
  playPause() {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.12);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.12);
  }

  /**
   * Stark, heavy military victory fanfare
   */
  playVictory() {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    // Low, solemn, triumphant brass chords
    const chord = [110.0, 164.81, 220.0, 277.18];
    chord.forEach((freq, idx) => {
      const now = this.ctx.currentTime + idx * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.65);
    });
  }

  /**
   * Stark, grim military defeat warning tone
   */
  playDefeat() {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    const notes = [174.61, 155.56, 138.59, 116.54];
    notes.forEach((freq, idx) => {
      const now = this.ctx.currentTime + idx * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.45);
    });
  }

  /**
   * Continuous growl for IR/radar seeker head in search mode
   */
  startSeekerGrowl() {
    this._init();
    if (!this.ctx || this.isGrowlPlaying || this.volume <= 0) return;
    try {
      const now = this.ctx.currentTime;
      this.growlGain = this.ctx.createGain();
      this.growlGain.gain.setValueAtTime(0.08, now);

      this.growlOsc = this.ctx.createOscillator();
      this.growlOsc.type = 'sawtooth';
      this.growlOsc.frequency.setValueAtTime(110, now);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, now);
      filter.Q.setValueAtTime(2.0, now);

      this.growlOsc.connect(filter);
      filter.connect(this.growlGain);
      this.growlGain.connect(this.masterGain);

      this.growlOsc.start(now);
      this.isGrowlPlaying = true;
    } catch (e) {}
  }

  stopSeekerGrowl() {
    if (!this.isGrowlPlaying || !this.growlOsc) return;
    try {
      this.growlOsc.stop();
      this.growlOsc.disconnect();
      this.growlOsc = null;
      this.isGrowlPlaying = false;
    } catch (e) {}
  }

  /**
   * High continuous solid tone for acquired lock
   */
  startLockTone() {
    this._init();
    if (!this.ctx || this.isLockPlaying || this.volume <= 0) return;
    try {
      const now = this.ctx.currentTime;
      this.lockGain = this.ctx.createGain();
      this.lockGain.gain.setValueAtTime(0.18, now);

      this.lockOsc = this.ctx.createOscillator();
      this.lockOsc.type = 'sine';
      this.lockOsc.frequency.setValueAtTime(950, now);

      this.lockOsc.connect(this.lockGain);
      this.lockGain.connect(this.masterGain);

      this.lockOsc.start(now);
      this.isLockPlaying = true;
    } catch (e) {}
  }

  stopLockTone() {
    if (!this.isLockPlaying || !this.lockOsc) return;
    try {
      this.lockOsc.stop();
      this.lockOsc.disconnect();
      this.lockOsc = null;
      this.isLockPlaying = false;
    } catch (e) {}
  }

  /**
   * Sonic boom: sharp double supersonic shockwave crack + deep sub-bass resonant boom
   */
  playSonicBoom(vol = 1.0) {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    try {
      const now = this.ctx.currentTime;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.85 * vol, now);
      gain.connect(this.masterGain);

      // 1. Sharp initial supersonic crack (N-wave positive shock)
      const crackOsc = this.ctx.createOscillator();
      const crackGain = this.ctx.createGain();
      const crackFilter = this.ctx.createBiquadFilter();
      crackFilter.type = 'highpass';
      crackFilter.frequency.setValueAtTime(800, now);

      crackOsc.type = 'sawtooth';
      crackOsc.frequency.setValueAtTime(240, now);
      crackOsc.frequency.exponentialRampToValueAtTime(45, now + 0.05);

      crackGain.gain.setValueAtTime(0.9, now);
      crackGain.gain.exponentialRampToValueAtTime(0.01, now + 0.06);

      crackOsc.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(gain);
      crackOsc.start(now);
      crackOsc.stop(now + 0.07);

      // 2. Second shockwave crack (N-wave negative shock ~35ms later)
      const crack2Osc = this.ctx.createOscillator();
      const crack2Gain = this.ctx.createGain();
      crack2Osc.type = 'sawtooth';
      crack2Osc.frequency.setValueAtTime(190, now + 0.035);
      crack2Osc.frequency.exponentialRampToValueAtTime(35, now + 0.085);
      crack2Gain.gain.setValueAtTime(0.0, now);
      crack2Gain.gain.setValueAtTime(0.75, now + 0.035);
      crack2Gain.gain.exponentialRampToValueAtTime(0.01, now + 0.095);

      crack2Osc.connect(crack2Gain);
      crack2Gain.connect(gain);
      crack2Osc.start(now + 0.035);
      crack2Osc.stop(now + 0.10);

      // 3. Deep resonant sub-bass boom body (75Hz down to 28Hz)
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(75, now);
      subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.6);

      subGain.gain.setValueAtTime(1.0, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

      subOsc.connect(subGain);
      subGain.connect(gain);
      subOsc.start(now);
      subOsc.stop(now + 0.75);

      // 4. Low-pass air rumble (filtered noise tail)
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.75);
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const whiteNoise = this.ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.setValueAtTime(120, now);
      noiseFilter.frequency.exponentialRampToValueAtTime(35, now + 0.7);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.65, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);

      whiteNoise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(gain);

      whiteNoise.start(now);
      whiteNoise.stop(now + 0.78);
    } catch (e) {}
  }

  /**
   * Missile ignition and thrust whoosh
   */
  playMissileLaunch() {
    this._init();
    if (!this._canPlayTransient('missile', 0.08)) return;
    this._trackVoice(0.55);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(70, now + 0.55);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  /**
   * Rapid rocket motor fire
   */
  playRocketFire() {
    this._init();
    if (!this._canPlayTransient('rocket', 0.05)) return;
    this._trackVoice(0.22);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.22);
    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /**
   * Heavy bomb pneumatic release clunk & rush
   */
  playBombDrop() {
    this._init();
    if (!this._canPlayTransient('bomb', 0.1)) return;
    this._trackVoice(0.35);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + 0.35);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.35);
  }

  /**
   * Flare deployment pneumatic pop
   */
  playFlareLaunch() {
    this._init();
    if (!this._canPlayTransient('flare', 0.06)) return;
    this._trackVoice(0.15);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.15);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /**
   * Start alternating urgent RWR (Radar Warning Receiver) missile inbound tone
   */
  startRwrTone() {
    this._init();
    if (!this.ctx || this.volume <= 0 || this.isRwrPlaying) return;
    try {
      this.isRwrPlaying = true;
      const now = this.ctx.currentTime;
      this.rwrGain = this.ctx.createGain();
      this.rwrGain.gain.setValueAtTime(0.24, now);

      this.rwrOsc = this.ctx.createOscillator();
      this.rwrOsc.type = 'sawtooth';
      this.rwrOsc.frequency.setValueAtTime(950, now);

      // Alternating frequency square LFO for urgent pulse
      const lfo = this.ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.setValueAtTime(8.0, now); // 8 Hz pulsing
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(350, now); // swings between 600Hz and 1300Hz
      lfo.connect(lfoGain);
      lfoGain.connect(this.rwrOsc.frequency);
      lfo.start(now);
      this.rwrLfo = lfo;

      this.rwrOsc.connect(this.rwrGain);
      this.rwrGain.connect(this.masterGain);
      this.rwrOsc.start(now);
    } catch (e) {
      this.isRwrPlaying = false;
    }
  }

  /**
   * Stop RWR alarm tone
   */
  stopRwrTone() {
    if (!this.isRwrPlaying) return;
    try {
      if (this.rwrGain && this.ctx) {
        this.rwrGain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
      if (this.rwrOsc) {
        this.rwrOsc.stop();
        this.rwrOsc.disconnect();
        this.rwrOsc = null;
      }
      if (this.rwrLfo) {
        this.rwrLfo.stop();
        this.rwrLfo.disconnect();
        this.rwrLfo = null;
      }
    } catch (e) {}
    this.isRwrPlaying = false;
  }

  /**
   * Heavy SAM booster ignition and missile launch
   */
  playSamLaunch() {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    const now = this.ctx.currentTime;

    // Heavy low roar
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.4);
    osc.frequency.exponentialRampToValueAtTime(80, now + 1.1);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.1);

    // Noise blast
    const noise = this._createNoiseNode(0.5);
    if (noise) {
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.3, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      noise.connect(nGain);
      nGain.connect(this.masterGain);
    }
  }

  /**
   * Helper to create procedural white noise buffer source
   */
  _createNoiseNode(duration = 1.0, loop = false) {
    if (!this.ctx) return null;
    const bufferSize = Math.floor(this.ctx.sampleRate * Math.max(0.1, duration));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = loop;
    return noise;
  }

  /**
   * Continuous environmental weather ambience synthesizer (Stage 7E)
   * Supports: clear, overcast, light_fog, rain, storm
   */
  startWeatherAmbience(presetKey = 'clear') {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    this.stopWeatherAmbience();
    this.currentWeatherPreset = presetKey;

    try {
      const now = this.ctx.currentTime;
      const nodes = [];
      const weatherMaster = this.ctx.createGain();
      weatherMaster.gain.setValueAtTime(0.001, now);

      if (presetKey === 'rain' || presetKey === 'storm') {
        const isStorm = (presetKey === 'storm');
        // 1. Continuous falling rain hiss (looping white noise with bandpass)
        const rainNoise = this._createNoiseNode(3.0, true);
        const rainFilter = this.ctx.createBiquadFilter();
        rainFilter.type = 'bandpass';
        rainFilter.frequency.setValueAtTime(isStorm ? 1100 : 850, now);
        rainFilter.Q.setValueAtTime(1.8, now);

        const rainGain = this.ctx.createGain();
        rainGain.gain.setValueAtTime(isStorm ? 0.28 : 0.20, now);

        rainNoise.connect(rainFilter);
        rainFilter.connect(rainGain);
        rainGain.connect(weatherMaster);
        rainNoise.start(now);
        nodes.push(rainNoise);

        // 2. Heavy gusting wind rumble
        const windOsc = this.ctx.createOscillator();
        windOsc.type = 'sawtooth';
        windOsc.frequency.setValueAtTime(isStorm ? 42 : 55, now);

        const windFilter = this.ctx.createBiquadFilter();
        windFilter.type = 'lowpass';
        windFilter.frequency.setValueAtTime(isStorm ? 160 : 110, now);
        windFilter.Q.setValueAtTime(4.0, now);

        const windLfo = this.ctx.createOscillator();
        windLfo.type = 'sine';
        windLfo.frequency.setValueAtTime(0.25, now);
        const windLfoGain = this.ctx.createGain();
        windLfoGain.gain.setValueAtTime(45, now);
        windLfo.connect(windLfoGain);
        windLfoGain.connect(windFilter.frequency);
        windLfo.start(now);
        nodes.push(windLfo);

        const windGain = this.ctx.createGain();
        windGain.gain.setValueAtTime(isStorm ? 0.35 : 0.16, now);

        windOsc.connect(windFilter);
        windFilter.connect(windGain);
        windGain.connect(weatherMaster);
        windOsc.start(now);
        nodes.push(windOsc);

        weatherMaster.gain.linearRampToValueAtTime(0.75, now + 1.2);
      } else if (presetKey === 'overcast' || presetKey === 'light_fog') {
        // Wind gusts and atmospheric whisper
        const isFog = (presetKey === 'light_fog');
        const noise = this._createNoiseNode(3.0, true);
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(isFog ? 95 : 220, now);
        filter.Q.setValueAtTime(2.5, now);

        const lfo = this.ctx.createOscillator();
        lfo.frequency.setValueAtTime(0.12, now);
        const lfoGain = this.ctx.createGain();
        lfoGain.gain.setValueAtTime(isFog ? 25 : 80, now);
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start(now);
        nodes.push(lfo);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(isFog ? 0.12 : 0.22, now);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(weatherMaster);
        noise.start(now);
        nodes.push(noise);

        weatherMaster.gain.linearRampToValueAtTime(0.50, now + 1.2);
      } else {
        // Clear subtle breeze
        const noise = this._createNoiseNode(3.0, true);
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(450, now);
        filter.Q.setValueAtTime(0.8, now);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.06, now);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(weatherMaster);
        noise.start(now);
        nodes.push(noise);

        weatherMaster.gain.linearRampToValueAtTime(0.35, now + 1.5);
      }

      weatherMaster.connect(this.masterGain);
      this.weatherNodes = { master: weatherMaster, sources: nodes };
    } catch (e) {
      console.warn('Weather audio error:', e);
    }
  }

  stopWeatherAmbience() {
    if (!this.weatherNodes) return;
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      if (this.weatherNodes.master && this.ctx) {
        this.weatherNodes.master.gain.setValueAtTime(this.weatherNodes.master.gain.value, now);
        this.weatherNodes.master.gain.linearRampToValueAtTime(0.001, now + 0.6);
      }
      setTimeout(() => {
        if (this.weatherNodes && this.weatherNodes.sources) {
          this.weatherNodes.sources.forEach(src => {
            try { src.stop(); src.disconnect(); } catch (e) {}
          });
        }
        if (this.weatherNodes && this.weatherNodes.master) {
          try { this.weatherNodes.master.disconnect(); } catch (e) {}
        }
        this.weatherNodes = null;
      }, 700);
    } catch (e) {
      this.weatherNodes = null;
    }
    this.currentWeatherPreset = null;
  }

  /**
   * Distant tactical thunder clap and rolling canyon/sea reverberation
   */
  playThunder(intensity = 1.0) {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    const now = this.ctx.currentTime;
    const dur = 3.2;

    try {
      // 1. Sub-bass ground impact thump (35Hz - 55Hz)
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(68, now);
      subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.9);

      subGain.gain.setValueAtTime(0.42 * intensity, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

      subOsc.connect(subGain);
      subGain.connect(this.masterGain);
      subOsc.start(now);
      subOsc.stop(now + 1.5);

      // 2. Rolling thunder rumble noise
      const noise = this._createNoiseNode(dur, false);
      if (noise) {
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(260, now);
        filter.frequency.exponentialRampToValueAtTime(65, now + dur);

        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.35 * intensity, now);
        nGain.gain.setValueAtTime(0.48 * intensity, now + 0.25); // Secondary rolling wave
        nGain.gain.setValueAtTime(0.28 * intensity, now + 0.85);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.masterGain);
        noise.start(now);
        noise.stop(now + dur);
      }
    } catch (e) {}
  }

  /**
   * Radar tracking chirp / lock ping
   */
  playRadarLockPing() {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1600, now);
    osc.frequency.setValueAtTime(2400, now + 0.04);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playRadarLock() {
    this.playRadarLockPing();
  }

  /**
   * High-fidelity procedural explosion sound synthesis (Graphics & Explosions Stage)
   * Scaled across weapon classes: bullet, shell, missile, bomb, cruise_missile, vehicle_death, ammo_cook_off
   * Includes distance falloff and low-pass frequency damping (muffled distant rumble).
   */
  playExplosion({ type = 'shell', distance = 0, surface = 'land' } = {}) {
    this._init();
    if (!this.ctx || this.volume <= 0) return;
    if (!this._canPlayTransient('expl_' + type, 0.03)) return;
    this._trackVoice(0.4);

    try {
      const now = this.ctx.currentTime;
      // Distance falloff
      const distClamp = Math.max(0, distance);
      const distGain = Math.max(0.04, 1.0 / (1.0 + 0.015 * distClamp));
      // Air absorption: higher frequencies drop off faster over distance
      const cutoffFreq = Math.max(160, 2600 / (1.0 + 0.008 * distClamp));

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoffFreq, now);

      const mainGain = this.ctx.createGain();
      mainGain.connect(filter);
      filter.connect(this.masterGain);

      if (type === 'bullet') {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(750, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.09);
        g.gain.setValueAtTime(0.25 * distGain, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(g);
        g.connect(mainGain);
        osc.start(now);
        osc.stop(now + 0.09);

        const noise = this._createNoiseNode(0.07);
        if (noise) {
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.3 * distGain, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
          noise.connect(ng);
          ng.connect(mainGain);
          noise.start(now);
        }
      } else if (type === 'shell') {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(45, now + 0.28);
        g.gain.setValueAtTime(0.55 * distGain, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(g);
        g.connect(mainGain);
        osc.start(now);
        osc.stop(now + 0.35);

        const noise = this._createNoiseNode(0.45);
        if (noise) {
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.45 * distGain, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
          noise.connect(ng);
          ng.connect(mainGain);
          noise.start(now);
        }
      } else if (type === 'missile') {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(50, now + 0.4);
        g.gain.setValueAtTime(0.6 * distGain, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(g);
        g.connect(mainGain);
        osc.start(now);
        osc.stop(now + 0.5);

        const noise = this._createNoiseNode(0.65);
        if (noise) {
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.55 * distGain, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
          noise.connect(ng);
          ng.connect(mainGain);
          noise.start(now);
        }
      } else if (type === 'bomb') {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(75, now);
        osc.frequency.exponentialRampToValueAtTime(28, now + 0.7);
        g.gain.setValueAtTime(0.85 * distGain, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
        osc.connect(g);
        g.connect(mainGain);
        osc.start(now);
        osc.stop(now + 0.85);

        const noise = this._createNoiseNode(1.1);
        if (noise) {
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.7 * distGain, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
          noise.connect(ng);
          ng.connect(mainGain);
          noise.start(now);
        }
      } else if (type === 'cruise_missile') {
        const osc1 = this.ctx.createOscillator();
        const g1 = this.ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(65, now);
        osc1.frequency.exponentialRampToValueAtTime(22, now + 1.2);
        g1.gain.setValueAtTime(1.0 * distGain, now);
        g1.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
        osc1.connect(g1);
        g1.connect(mainGain);
        osc1.start(now);
        osc1.stop(now + 1.4);

        const noise = this._createNoiseNode(1.6);
        if (noise) {
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.85 * distGain, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 1.6);
          noise.connect(ng);
          ng.connect(mainGain);
          noise.start(now);
        }
      } else if (type === 'vehicle_death') {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(35, now + 0.6);
        g.gain.setValueAtTime(0.75 * distGain, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
        osc.connect(g);
        g.connect(mainGain);
        osc.start(now);
        osc.stop(now + 0.7);

        const noise = this._createNoiseNode(0.9);
        if (noise) {
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.6 * distGain, now);
          ng.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
          noise.connect(ng);
          ng.connect(mainGain);
          noise.start(now);
        }
      } else if (type === 'ammo_cook_off') {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(420 + Math.random() * 300, now);
        osc.frequency.exponentialRampToValueAtTime(120, now + 0.12);
        g.gain.setValueAtTime(0.35 * distGain, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(g);
        g.connect(mainGain);
        osc.start(now);
        osc.stop(now + 0.12);
      }

      if (surface === 'sea' && type !== 'bullet') {
        const waterNoise = this._createNoiseNode(0.6);
        if (waterNoise) {
          const wFilter = this.ctx.createBiquadFilter();
          wFilter.type = 'bandpass';
          wFilter.frequency.setValueAtTime(650, now);
          wFilter.Q.setValueAtTime(2.0, now);
          const wg = this.ctx.createGain();
          wg.gain.setValueAtTime(0.35 * distGain, now);
          wg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
          waterNoise.connect(wFilter);
          wFilter.connect(wg);
          wg.connect(mainGain);
          waterNoise.start(now);
        }
      }
    } catch (e) {
      console.warn('Explosion sound synthesis error:', e);
    }
  }

  /**
   * Continuous high-speed flight audio synthesizer (Wind slipstream, Jet turbine, Afterburner)
   */
  updateFlightAudio(unit, dt = 0.016) {
    if (typeof window === 'undefined') return;
    this._init();
    if (!this.ctx || this.volume <= 0) return;

    const isAir = unit && (unit.domain === 'air' || unit.type === 'fighter' || unit.type === 'bomber') && unit.health > 0;
    if (!isAir) {
      this.stopFlightAudio();
      return;
    }

    const now = this.ctx.currentTime;
    if (!this.flightMasterGain) {
      this.flightMasterGain = this.ctx.createGain();
      this.flightMasterGain.gain.setValueAtTime(0, now);
      this.flightMasterGain.connect(this.masterGain);

      // 1. Wind Slipstream Noise
      const windNoise = this._createNoiseNode(4.0, true);
      this.flightWindFilter = this.ctx.createBiquadFilter();
      this.flightWindFilter.type = 'lowpass';
      this.flightWindFilter.frequency.setValueAtTime(300, now);
      this.flightWindFilter.Q.setValueAtTime(1.5, now);

      this.flightWindGain = this.ctx.createGain();
      this.flightWindGain.gain.setValueAtTime(0, now);

      if (windNoise) {
        windNoise.connect(this.flightWindFilter);
        this.flightWindFilter.connect(this.flightWindGain);
        this.flightWindGain.connect(this.flightMasterGain);
        windNoise.start(now);
        this.flightWindSource = windNoise;
      }

      // 2. High-Pitched Jet Turbine Whine
      this.flightTurbineOsc = this.ctx.createOscillator();
      this.flightTurbineOsc.type = 'sine';
      this.flightTurbineOsc.frequency.setValueAtTime(2200, now);

      this.flightTurbineFilter = this.ctx.createBiquadFilter();
      this.flightTurbineFilter.type = 'bandpass';
      this.flightTurbineFilter.frequency.setValueAtTime(2400, now);
      this.flightTurbineFilter.Q.setValueAtTime(3.0, now);

      this.flightTurbineGain = this.ctx.createGain();
      this.flightTurbineGain.gain.setValueAtTime(0, now);

      this.flightTurbineOsc.connect(this.flightTurbineFilter);
      this.flightTurbineFilter.connect(this.flightTurbineGain);
      this.flightTurbineGain.connect(this.flightMasterGain);
      this.flightTurbineOsc.start(now);

      // 3. Low-Frequency Afterburner Resonance
      this.flightAbOsc = this.ctx.createOscillator();
      this.flightAbOsc.type = 'sawtooth';
      this.flightAbOsc.frequency.setValueAtTime(68, now);

      this.flightAbFilter = this.ctx.createBiquadFilter();
      this.flightAbFilter.type = 'lowpass';
      this.flightAbFilter.frequency.setValueAtTime(180, now);

      this.flightAbGain = this.ctx.createGain();
      this.flightAbGain.gain.setValueAtTime(0, now);

      this.flightAbOsc.connect(this.flightAbFilter);
      this.flightAbFilter.connect(this.flightAbGain);
      this.flightAbGain.connect(this.flightMasterGain);
      this.flightAbOsc.start(now);
    }

    const maxSpd = unit.maxSpeed || 48.0;
    const curSpd = Math.abs(unit.speed || 0);
    const spdRatio = Math.max(0, Math.min(1.5, curSpd / maxSpd));
    const isWep = Boolean(unit.isWepActive || (unit.throttlePercent > 100) || unit.afterburnerActive);

    // Dynamic wind frequency: 220 Hz (subsonic) -> 1650 Hz (Mach 2 roar)
    const targetWindFreq = 220 + Math.pow(spdRatio, 1.4) * 1450;
    const targetWindVol = Math.min(0.42, 0.05 + Math.pow(spdRatio, 1.3) * 0.35);

    // Dynamic turbine pitch: 2000 Hz -> 3600 Hz
    const targetTurbineFreq = 2000 + (unit.throttlePercent || 100) * 14;
    const targetTurbineVol = Math.min(0.22, 0.04 + spdRatio * 0.16);

    // Afterburner flame rumble
    const targetAbVol = (isWep && unit.hasAfterburner !== false) ? 0.38 : 0.0;

    // Smooth ramp
    this.flightMasterGain.gain.setTargetAtTime(0.75, now, 0.1);
    this.flightWindFilter.frequency.setTargetAtTime(targetWindFreq, now, 0.1);
    this.flightWindGain.gain.setTargetAtTime(targetWindVol, now, 0.1);
    this.flightTurbineOsc.frequency.setTargetAtTime(targetTurbineFreq, now, 0.1);
    this.flightTurbineGain.gain.setTargetAtTime(targetTurbineVol, now, 0.1);
    this.flightAbGain.gain.setTargetAtTime(targetAbVol, now, 0.15);
  }

  stopFlightAudio() {
    if (this.flightMasterGain && this.ctx) {
      this.flightMasterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    }
  }
}

export const soundManager = new SoundManager();
