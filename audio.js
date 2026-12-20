// Synthesized playful classroom sound effects via Web Audio API
(function (global) {
  let ctx = null;
  let muted = localStorage.getItem('wings_muted') === '1';

  function getCtx() {
    if (muted) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, startOffset, duration, type, volume) {
    const ac = getCtx();
    if (!ac) return;
    const now = ac.currentTime + startOffset;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume || 0.14, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  const WingsAudio = {
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      localStorage.setItem('wings_muted', muted ? '1' : '0');
      return muted;
    },
    click() {
      tone(520, 0, 0.06, 'triangle', 0.09);
    },
    match() {
      tone(523.25, 0, 0.12, 'triangle', 0.14);
      tone(659.25, 0.07, 0.14, 'triangle', 0.14);
      tone(783.99, 0.14, 0.22, 'sine', 0.16);
    },
    wrong() {
      tone(240, 0, 0.13, 'sawtooth', 0.07);
      tone(195, 0.1, 0.18, 'sawtooth', 0.07);
    },
    vote() {
      tone(587.33, 0, 0.1, 'sine', 0.12);
      tone(880, 0.08, 0.18, 'sine', 0.14);
    },
    roundStart() {
      tone(440, 0, 0.1, 'triangle', 0.13);
      tone(554.37, 0.09, 0.1, 'triangle', 0.13);
      tone(659.25, 0.18, 0.18, 'triangle', 0.15);
    },
    fanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => tone(n, i * 0.11, 0.3, 'triangle', 0.15));
      tone(1046.5, 0.45, 0.55, 'sine', 0.14);
    }
  };

  global.WingsAudio = WingsAudio;
})(window);
