/* ============================================
   The Word Alchemist — Web Audio API Synthesizer
   All sounds generated procedurally. No external files.
   ============================================ */

var CMAudio = (function() {

    var ctx = null;
    var masterGain = null;
    var muted = false;
    var ambientInterval = null;

    function ensureCtx() {
        if (!ctx) {
            ctx = new (window.AudioContext || window.webkitAudioContext)();
            masterGain = ctx.createGain();
            masterGain.gain.value = 0.25;
            masterGain.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
    }

    function playTone(freq, duration, type, gainVal, delay) {
        var c = ensureCtx();
        if (muted) return;
        var t = c.currentTime + (delay || 0);
        var osc = c.createOscillator();
        var g = c.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(gainVal || 0.3, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + duration);
    }

    function playNoise(duration, gainVal, delay, filterFreq) {
        var c = ensureCtx();
        if (muted) return;
        var t = c.currentTime + (delay || 0);
        var bufferSize = Math.floor(c.sampleRate * duration);
        var buffer = c.createBuffer(1, bufferSize, c.sampleRate);
        var data = buffer.getChannelData(0);
        for (var i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * 0.2;
        }
        var src = c.createBufferSource();
        src.buffer = buffer;
        var g = c.createGain();
        g.gain.setValueAtTime(gainVal || 0.1, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        var filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = filterFreq || 4000;
        src.connect(filter);
        filter.connect(g);
        g.connect(masterGain);
        src.start(t);
        src.stop(t + duration);
    }

    function playSweep(startFreq, endFreq, duration, delay) {
        var c = ensureCtx();
        if (muted) return;
        var t = c.currentTime + (delay || 0);
        var bufferSize = Math.floor(c.sampleRate * duration);
        var buffer = c.createBuffer(1, bufferSize, c.sampleRate);
        var data = buffer.getChannelData(0);
        for (var i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1);
        }
        var src = c.createBufferSource();
        src.buffer = buffer;
        var filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 8;
        filter.frequency.setValueAtTime(startFreq, t);
        filter.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
        var g = c.createGain();
        g.gain.setValueAtTime(0.15, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        src.connect(filter);
        filter.connect(g);
        g.connect(masterGain);
        src.start(t);
        src.stop(t + duration);
    }

    return {
        unlock: function() { ensureCtx(); },
        setMuted: function(val) { muted = !!val; },
        isMuted: function() { return muted; },

        /** Soft glass clink — ingredient select */
        select: function() {
            playTone(800, 0.1, 'sine', 0.2, 0);
        },

        /** Ascending sparkle arpeggio — correct brew (C5 E5 G5) */
        correct: function() {
            playTone(523.25, 0.12, 'triangle', 0.25, 0);
            playTone(659.25, 0.12, 'triangle', 0.25, 0.08);
            playTone(783.99, 0.2, 'triangle', 0.3, 0.16);
        },

        /** Bubbly fizzle — wrong brew */
        wrong: function() {
            playNoise(0.4, 0.08, 0, 1000);
            playTone(300, 0.4, 'sine', 0.1, 0);
            playTone(100, 0.3, 'sine', 0.08, 0.15);
        },

        /** Gentle plonk — potion to cabinet */
        plonk: function() {
            playTone(600, 0.08, 'sine', 0.2, 0);
            playTone(550, 0.06, 'sine', 0.15, 0.03);
        },

        /** Triumphant fanfare — chapter complete (C4 E4 G4 C5) */
        chapterComplete: function() {
            playTone(261.63, 0.18, 'square', 0.15, 0);
            playTone(329.63, 0.18, 'square', 0.15, 0.15);
            playTone(392.00, 0.18, 'square', 0.15, 0.30);
            playTone(523.25, 0.35, 'square', 0.2, 0.45);
        },

        /** Shimmering ascending sweep — streak milestone */
        streak: function() {
            playSweep(500, 2000, 0.6, 0);
        },

        /** Soft pop — button tap */
        tap: function() {
            playTone(400, 0.03, 'sine', 0.15, 0);
        },

        /** Full celebration — game complete (C4 E4 G4 C5 with harmonics) */
        gameComplete: function() {
            playTone(261.63, 0.2, 'triangle', 0.2, 0);
            playTone(329.63, 0.2, 'triangle', 0.2, 0.15);
            playTone(392.00, 0.2, 'triangle', 0.2, 0.30);
            playTone(523.25, 0.2, 'triangle', 0.2, 0.45);
            playTone(659.25, 0.2, 'triangle', 0.25, 0.60);
            playTone(783.99, 0.5, 'triangle', 0.3, 0.75);
            playSweep(500, 3000, 0.8, 0.6);
        },

        /** Ambient cauldron bubble loop */
        startAmbient: function() {
            if (ambientInterval) return;
            ambientInterval = setInterval(function() {
                if (muted) return;
                var freq = 80 + Math.random() * 70;
                playTone(freq, 0.05, 'sine', 0.04, 0);
            }, 500 + Math.random() * 1000);
        },

        stopAmbient: function() {
            if (ambientInterval) {
                clearInterval(ambientInterval);
                ambientInterval = null;
            }
        },

        /** Timer tick for speed forge */
        tick: function() {
            playTone(1000, 0.04, 'sine', 0.12, 0);
        },

        /** Cauldron overflow (Triple Threat wrong) */
        overflow: function() {
            playNoise(0.6, 0.12, 0, 600);
            playTone(200, 0.5, 'sine', 0.1, 0);
            playTone(150, 0.4, 'sine', 0.08, 0.2);
        },

        /** Magical chime — joker activated */
        joker: function() {
            playTone(700, 0.15, 'sine', 0.2, 0);
            playTone(900, 0.15, 'sine', 0.2, 0.1);
            playTone(1200, 0.2, 'sine', 0.25, 0.2);
            playSweep(800, 1600, 0.4, 0.15);
        },

        /** Score counting tick */
        scoreTick: function() {
            playTone(600 + Math.random() * 400, 0.03, 'sine', 0.06, 0);
        }
    };
})();
