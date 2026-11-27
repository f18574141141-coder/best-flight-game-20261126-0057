// Ridgeline Courier — synthesised sound.
// One job: every sound the game makes, built with WebAudio oscillators and
// filtered noise. No audio files, no network: the engine hum, the wind, the
// ring chime, the touchdown and the crash are all generated here.

export function createAudio() {
  const api = {
    enabled: true,
    context: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    engineFilter: null,
    windSource: null,
    windGain: null,
    windFilter: null,
    muted: false,
    init() {
      if (this.context) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.context = new AC();
        // Engine: two detuned saws through a low-pass, pitch follows throttle.
        this.engineOsc = this.context.createOscillator();
        this.engineOsc.type = 'sawtooth';
        this.engineOsc.frequency.value = 55;
        this.engineOsc2 = this.context.createOscillator();
        this.engineOsc2.type = 'square';
        this.engineOsc2.frequency.value = 110;
        this.engineFilter = this.context.createBiquadFilter();
        this.engineFilter.type = 'lowpass';
        this.engineFilter.frequency.value = 420;
        this.engineGain = this.context.createGain();
        this.engineGain.gain.value = 0;
        this.engineOsc.connect(this.engineFilter);
        this.engineOsc2.connect(this.engineFilter);
        this.engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.context.destination);
        this.engineOsc.start();
        this.engineOsc2.start();
        // Wind: looped noise through a band-pass, loudness follows airspeed.
        const len = this.context.sampleRate * 2;
        const buffer = this.context.createBuffer(1, len, this.context.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.windSource = this.context.createBufferSource();
        this.windSource.buffer = buffer;
        this.windSource.loop = true;
        this.windFilter = this.context.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.frequency.value = 700;
        this.windFilter.Q.value = 0.6;
        this.windGain = this.context.createGain();
        this.windGain.gain.value = 0;
        this.windSource.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.context.destination);
        this.windSource.start();
      } catch (e) {
        this.context = null;
      }
    },
    resume() {
      if (this.context && this.context.state === 'suspended') this.context.resume();
    },
    // Called every frame while flying: engine pitch + wind from the state.
    update(throttle, speed, airborne) {
      if (!this.context || this.muted) return;
      const t = this.context.currentTime;
      const rpm = 55 + throttle * 95;
      this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.1);
      this.engineOsc2.frequency.setTargetAtTime(rpm * 2.02, t, 0.1);
      this.engineFilter.frequency.setTargetAtTime(320 + throttle * 900, t, 0.1);
      this.engineGain.gain.setTargetAtTime(airborne ? 0.05 + throttle * 0.075 : 0.02 + throttle * 0.03, t, 0.15);
      const wind = Math.min(1, speed / 85);
      this.windGain.gain.setTargetAtTime(airborne ? wind * wind * 0.16 : 0, t, 0.2);
      this.windFilter.frequency.setTargetAtTime(500 + wind * 900, t, 0.2);
    },
    setMuted(muted) {
      this.muted = muted;
      if (!this.context) return;
      const t = this.context.currentTime;
      const g = muted ? 0 : 1;
      if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      if (this.windGain) this.windGain.gain.setTargetAtTime(0, t, 0.05);
      if (!muted) {
        // update() restores the levels on the next frame.
      }
      void g;
    },
    chime() {
      if (!this.context || this.muted) return;
      const t = this.context.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc = this.context.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const gain = this.context.createGain();
        gain.gain.setValueAtTime(0, t + i * 0.07);
        gain.gain.linearRampToValueAtTime(0.22, t + i * 0.07 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.5);
        osc.connect(gain);
        gain.connect(this.context.destination);
        osc.start(t + i * 0.07);
        osc.stop(t + i * 0.07 + 0.55);
      });
    },
    thud() {
      if (!this.context || this.muted) return;
      const t = this.context.currentTime;
      const osc = this.context.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(45, t + 0.25);
      const gain = this.context.createGain();
      gain.gain.setValueAtTime(0.5, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(gain);
      gain.connect(this.context.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    },
    crash() {
      if (!this.context || this.muted) return;
      const t = this.context.currentTime;
      const len = this.context.sampleRate * 0.6;
      const buffer = this.context.createBuffer(1, len, this.context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.context.createBufferSource();
      src.buffer = buffer;
      const filter = this.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      const gain = this.context.createGain();
      gain.gain.setValueAtTime(0.6, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.context.destination);
      src.start(t);
    },
    beep() {
      if (!this.context || this.muted) return;
      const t = this.context.currentTime;
      const osc = this.context.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 880;
      const gain = this.context.createGain();
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain);
      gain.connect(this.context.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    },
  };
  return api;
}
