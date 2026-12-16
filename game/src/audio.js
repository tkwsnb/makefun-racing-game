// Procedural WebAudio synthesizer for engine tone, tire skid noise, boost, countdown, and fanfare.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOscA = null;
  let engineOscB = null;
  let engineFilter = null;
  let engineGain = null;
  let skidGain = null;
  let skidFilter = null;
  let muted = false;
  let started = false;

  function ensureStarted() {
    if (started || muted) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0.24;
      master.connect(ctx.destination);

      // Continuous dual-oscillator engine synth
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 260;

      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0001;

      engineOscA = ctx.createOscillator();
      engineOscA.type = 'sawtooth';
      engineOscA.frequency.value = 62;

      engineOscB = ctx.createOscillator();
      engineOscB.type = 'triangle';
      engineOscB.frequency.value = 124;

      engineOscA.connect(engineFilter);
      engineOscB.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOscA.start();
      engineOscB.start();

      // Filtered white noise loop for tire screech / drift
      const noiseLen = ctx.sampleRate;
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass';
      skidFilter.frequency.value = 1350;
      skidFilter.Q.value = 3.2;

      skidGain = ctx.createGain();
      skidGain.gain.value = 0.0001;

      noiseSrc.connect(skidFilter);
      skidFilter.connect(skidGain);
      skidGain.connect(master);
      noiseSrc.start();

      started = true;
    } catch {
      ctx = null;
    }
  }

  function unlock() {
    ensureStarted();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.24, ctx.currentTime, 0.03);
    }
  }

  function toggleMute() {
    setMuted(!muted);
    return muted;
  }

  function updateEngine(speedRatio, driftIntensity, boostActive, active) {
    if (!started || !ctx || muted) return;
    const now = ctx.currentTime;
    if (!active) {
      engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
      skidGain.gain.setTargetAtTime(0.0001, now, 0.05);
      return;
    }
    const clamped = Math.max(0, Math.min(1.35, speedRatio));
    const baseFreq = 58 + clamped * 135 + (boostActive ? 34 : 0);
    engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.04);
    engineOscB.frequency.setTargetAtTime(baseFreq * 1.995, now, 0.04);
    engineFilter.frequency.setTargetAtTime(240 + clamped * 640 + (boostActive ? 360 : 0), now, 0.05);
    engineGain.gain.setTargetAtTime(0.14 + clamped * 0.14, now, 0.05);

    const skidTarget = Math.min(0.22, Math.max(0, driftIntensity) * 0.2);
    skidGain.gain.setTargetAtTime(skidTarget > 0.01 ? skidTarget : 0.0001, now, 0.04);
    skidFilter.frequency.setTargetAtTime(1150 + clamped * 550, now, 0.05);
  }

  function playTone(freq, duration, type = 'triangle', volume = 0.22, slideTo = null) {
    if (!started || !ctx || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playCountdown(isGo) {
    if (isGo) {
      playTone(880, 0.34, 'sawtooth', 0.26, 1046);
      playTone(1318, 0.38, 'triangle', 0.2);
    } else {
      playTone(440, 0.18, 'triangle', 0.24);
    }
  }

  function playBoost() {
    playTone(220, 0.36, 'sawtooth', 0.24, 680);
    playTone(440, 0.28, 'triangle', 0.16, 980);
  }

  function playCheckpoint(isLap) {
    if (isLap) {
      playTone(659, 0.14, 'triangle', 0.22);
      setTimeout(() => playTone(988, 0.22, 'triangle', 0.24), 95);
    } else {
      playTone(587, 0.11, 'sine', 0.14);
    }
  }

  function playScrape() {
    playTone(165, 0.1, 'sawtooth', 0.16, 95);
  }

  function playFinish(won) {
    const notes = won ? [523, 659, 784, 1046] : [440, 523, 659, 784];
    notes.forEach((f, i) => {
      setTimeout(() => playTone(f, 0.26, 'triangle', 0.24), i * 110);
    });
  }

  return {
    unlock,
    toggleMute,
    isMuted: () => muted,
    updateEngine,
    playCountdown,
    playBoost,
    playCheckpoint,
    playScrape,
    playFinish,
  };
}
