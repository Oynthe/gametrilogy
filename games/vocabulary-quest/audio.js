/* ============================================
   Vocabulary Quest — Web Audio API Synthesizer
   All sounds generated procedurally. No external files.
   ============================================ */

var VQAudio = (function() {
    'use strict';

    let ctx = null;
    let masterGain = null;
    let muted = false;

    function ensureCtx() {
        if (!ctx) {
            ctx = new (window.AudioContext || window.webkitAudioContext)();
            masterGain = ctx.createGain();
            masterGain.gain.value = 0.3;
            masterGain.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
    }

    function playTone(freq, duration, type, gainVal, delay) {
        const c = ensureCtx();
        if (muted) return;
        const t = c.currentTime + (delay || 0);
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(gainVal || 0.3, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + duration);
    }

    function playNoise(duration, gainVal, delay) {
        const c = ensureCtx();
        if (muted) return;
        const t = c.currentTime + (delay || 0);
        const bufferSize = c.sampleRate * duration;
        const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * 0.2;
        }
        const src = c.createBufferSource();
        src.buffer = buffer;
        const g = c.createGain();
        g.gain.setValueAtTime(gainVal || 0.1, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        const filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = 4000;
        src.connect(filter);
        filter.connect(g);
        g.connect(masterGain);
        src.start(t);
        src.stop(t + duration);
    }

    return {
        /** Unlock audio context on first user interaction */
        unlock() { ensureCtx(); },

        setMuted(val) { muted = !!val; },

        /** Bright ascending chime — correct answer */
        correct() {
            playTone(523.25, 0.15, 'sine', 0.3, 0);    // C5
            playTone(659.25, 0.2, 'sine', 0.3, 0.1);   // E5
        },

        /** Soft descending tone — wrong answer (gentle, NOT a buzzer) */
        wrong() {
            playTone(392, 0.25, 'sine', 0.15, 0);       // G4
            playTone(330, 0.35, 'sine', 0.12, 0.15);    // E4
        },

        /** Warm welcome whoosh — zone entry */
        zoneEntry() {
            playTone(262, 0.3, 'sine', 0.15, 0);        // C4
            playTone(330, 0.3, 'sine', 0.15, 0.1);      // E4
            playTone(392, 0.4, 'sine', 0.2, 0.2);       // G4
            playNoise(0.3, 0.05, 0);
        },

        /** Achievement jingle — streak milestone (5, 10) */
        streak() {
            playTone(523.25, 0.12, 'sine', 0.25, 0);    // C5
            playTone(659.25, 0.12, 'sine', 0.25, 0.1);  // E5
            playTone(783.99, 0.25, 'sine', 0.3, 0.2);   // G5
        },

        /** Triumphant mini-fanfare — zone complete */
        zoneComplete() {
            playTone(392, 0.15, 'triangle', 0.25, 0);       // G4
            playTone(493.88, 0.15, 'triangle', 0.25, 0.12); // B4
            playTone(587.33, 0.15, 'triangle', 0.25, 0.24); // D5
            playTone(783.99, 0.4, 'triangle', 0.3, 0.36);   // G5
        },

        /** Soft click/pop — button tap */
        tap() {
            playTone(800, 0.05, 'sine', 0.15, 0);
        },

        /** Gentle tick — timer (last 5 sec) */
        tick() {
            playTone(1000, 0.04, 'sine', 0.1, 0);
        },

        /** Full celebration melody — game complete */
        gameComplete() {
            playTone(392, 0.15, 'triangle', 0.25, 0);       // G4
            playTone(440, 0.15, 'triangle', 0.25, 0.15);    // A4
            playTone(493.88, 0.15, 'triangle', 0.25, 0.3);  // B4
            playTone(523.25, 0.15, 'triangle', 0.25, 0.45); // C5
            playTone(587.33, 0.15, 'triangle', 0.25, 0.6);  // D5
            playTone(659.25, 0.15, 'triangle', 0.25, 0.75); // E5
            playTone(783.99, 0.5, 'triangle', 0.35, 0.9);   // G5
        },

        /** Score counting tick for end screen */
        scoreTick() {
            playTone(600 + Math.random() * 400, 0.03, 'sine', 0.08, 0);
        }
    };
})();
