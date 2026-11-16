/* ============================================
   Word Hunt — Web Audio scaffold (Stage 1)
   No-op shells. Real procedural sounds added when later stages need them.
   Prefix: WH
   ============================================ */

var WHAudio = (function() {

    var ctx = null;
    var masterGain = null;
    var muted = false;

    function ensureCtx() {
        if (!ctx) {
            try {
                ctx = new (window.AudioContext || window.webkitAudioContext)();
                masterGain = ctx.createGain();
                masterGain.gain.value = 0.22;
                masterGain.connect(ctx.destination);
            } catch (e) {
                ctx = null;
            }
        }
        if (ctx && ctx.state === 'suspended') ctx.resume();
        return ctx;
    }

    function playTone(freq, duration, type, gainVal, delay) {
        var c = ensureCtx();
        if (!c || muted) return;
        var t = c.currentTime + (delay || 0);
        var osc = c.createOscillator();
        var g = c.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(gainVal || 0.1, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(t);
        osc.stop(t + duration);
    }

    function playNoise(duration, gainVal, delay, filterFreq) {
        var c = ensureCtx();
        if (!c || muted) return;
        var t = c.currentTime + (delay || 0);
        var bufferSize = Math.max(1, Math.floor(c.sampleRate * duration));
        var buffer = c.createBuffer(1, bufferSize, c.sampleRate);
        var data = buffer.getChannelData(0);
        for (var i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * 0.18;
        var src = c.createBufferSource();
        var filter = c.createBiquadFilter();
        var g = c.createGain();
        src.buffer = buffer;
        filter.type = 'bandpass';
        filter.frequency.value = filterFreq || 1200;
        g.gain.setValueAtTime(gainVal || 0.04, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        src.connect(filter);
        filter.connect(g);
        g.connect(masterGain);
        src.start(t);
        src.stop(t + duration);
    }

    return {
        unlock: function() { ensureCtx(); },
        setMuted: function(v) { muted = !!v; },
        isMuted: function() { return muted; },
        select: function() {
            playTone(620, 0.045, 'sine', 0.055, 0);
        },
        correct: function() {
            playTone(523.25, 0.09, 'triangle', 0.11, 0);
            playTone(659.25, 0.12, 'triangle', 0.09, 0.07);
        },
        wrong: function() {
            playTone(392, 0.12, 'sine', 0.055, 0);
            playTone(330, 0.18, 'sine', 0.045, 0.08);
        },
        joker: function() {
            playNoise(0.18, 0.035, 0, 1800);
            playTone(700, 0.08, 'sine', 0.06, 0.04);
        },
        chapterEnd: function() {
            playTone(392, 0.09, 'triangle', 0.08, 0);
            playTone(493.88, 0.09, 'triangle', 0.08, 0.07);
            playTone(659.25, 0.16, 'triangle', 0.09, 0.14);
        },
        tap: function() {
            playTone(520, 0.035, 'sine', 0.04, 0);
        }
    };
})();
