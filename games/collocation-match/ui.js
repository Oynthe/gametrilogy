/* ============================================
   The Word Alchemist — Collocation Match UI
   ============================================ */
var CMGameInit = (function() {

var engine, audio, gameArea, wrapper;
var gameStartTime = 0;
var elapsedInterval = null;
var audioUnlocked = false;
var selectedBase = null, selectedPartner = null;
var progressUpdateInterval = null;

// REV-6: autonomy state — chapter routing and pause/resume
var chapterQueue = [0, 1, 2, 3, 4];
var queuePosition = 0;
var gameRoute = 'full'; // 'full' | 'quick' | 'single'
var isPaused = false;
var pauseStartTime = 0;
var speedForgeTick = null; // reference exposed by showSpeedForge so pause can freeze it

// --- Helpers ---

function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
}

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function unlockAudio() {
    if (!audioUnlocked) { CMAudio.unlock(); audioUnlocked = true; }
}

function formatElapsed(ms) {
    var sec = Math.floor(ms / 1000);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function startElapsedTimer() {
    if (elapsedInterval) clearInterval(elapsedInterval);
    elapsedInterval = setInterval(function() {
        var span = document.getElementById('cmElapsed');
        if (span) span.textContent = formatElapsed(Date.now() - gameStartTime);
    }, 1000);
}

// --- Wrong-answer flavour text ---

var WRONG_MSGS = [
    'Hmm, that recipe didn\'t quite work.',
    'The cauldron says no \u2014 try a different mix!',
    'Not this combination. The right partner is still on the shelf.',
    'Close! But these ingredients don\'t bond.'
];

// ========================
// SVG GENERATORS
// ========================

/**
 * Cauldron SVG with upgrade tiers (0-5).
 * Returns an SVG markup string.
 */
function svgCauldron(upgradeLevel) {
    var lvl = upgradeLevel || 0;

    // Rim colour upgrades
    var rimColour = '#5A5A5A';
    if (lvl >= 1) rimColour = '#CD7F32'; // bronze
    if (lvl >= 3) rimColour = '#D4A843'; // golden at lvl 3+

    // Bubble colour
    var bubbleColour = 'rgba(180,130,255,0.6)';
    if (lvl >= 2) bubbleColour = 'rgba(80,160,255,0.7)'; // blue bubbles

    // Bubble class for rainbow at lvl 5
    var bubbleClass = lvl >= 5 ? ' cm-rainbow-bubbles' : '';

    // Golden glow filter (lvl 4+)
    var glowFilter = '';
    var potFilter = '';
    if (lvl >= 4) {
        glowFilter =
            '<defs>' +
                '<filter id="cmCauldronGlow">' +
                    '<feGaussianBlur stdDeviation="3" result="blur"/>' +
                    '<feFlood flood-color="#D4A843" flood-opacity="0.4" result="color"/>' +
                    '<feComposite in="color" in2="blur" operator="in" result="glow"/>' +
                    '<feMerge><feMergeNode in="glow"/><feMergeNode in="SourceGraphic"/></feMerge>' +
                '</filter>' +
            '</defs>';
        potFilter = ' filter="url(#cmCauldronGlow)"';
    }

    // Stirrer element (lvl 3+)
    var stirrer = '';
    if (lvl >= 3) {
        stirrer =
            '<line x1="110" y1="15" x2="85" y2="60" stroke="#D4A843" stroke-width="3" stroke-linecap="round"/>' +
            '<circle cx="110" cy="13" r="4" fill="#D4A843"/>';
    }

    var svg =
        '<svg viewBox="0 0 160 120" xmlns="http://www.w3.org/2000/svg" class="cm-cauldron-svg' + bubbleClass + '">' +
            glowFilter +
            // Pot body
            '<ellipse cx="80" cy="95" rx="52" ry="14" fill="#3A3A3A"/>' +  // shadow
            '<path d="M30,45 Q28,90 45,100 Q65,110 80,110 Q95,110 115,100 Q132,90 130,45 Z" fill="#4A4A4A"' + potFilter + '/>' +
            // Liquid surface
            '<ellipse cx="80" cy="50" rx="48" ry="12" fill="#6B3FA0"/>' +
            // Rim
            '<ellipse cx="80" cy="45" rx="50" ry="8" fill="none" stroke="' + rimColour + '" stroke-width="4"/>' +
            // Handles
            '<path d="M28,55 Q15,55 15,70 Q15,80 30,80" fill="none" stroke="#5A5A5A" stroke-width="3"/>' +
            '<path d="M132,55 Q145,55 145,70 Q145,80 130,80" fill="none" stroke="#5A5A5A" stroke-width="3"/>' +
            // Legs
            '<line x1="45" y1="108" x2="40" y2="118" stroke="#4A4A4A" stroke-width="3" stroke-linecap="round"/>' +
            '<line x1="115" y1="108" x2="120" y2="118" stroke="#4A4A4A" stroke-width="3" stroke-linecap="round"/>' +
            // Animated bubbles
            '<circle cx="65" cy="48" r="3" fill="' + bubbleColour + '">' +
                '<animate attributeName="cy" values="48;30;20" dur="2.5s" repeatCount="indefinite"/>' +
                '<animate attributeName="opacity" values="0.7;0.9;0" dur="2.5s" repeatCount="indefinite"/>' +
            '</circle>' +
            '<circle cx="85" cy="50" r="2.5" fill="' + bubbleColour + '">' +
                '<animate attributeName="cy" values="50;35;22" dur="3s" begin="0.8s" repeatCount="indefinite"/>' +
                '<animate attributeName="opacity" values="0.6;0.8;0" dur="3s" begin="0.8s" repeatCount="indefinite"/>' +
            '</circle>' +
            '<circle cx="75" cy="46" r="2" fill="' + bubbleColour + '">' +
                '<animate attributeName="cy" values="46;28;18" dur="2s" begin="1.5s" repeatCount="indefinite"/>' +
                '<animate attributeName="opacity" values="0.5;0.7;0" dur="2s" begin="1.5s" repeatCount="indefinite"/>' +
            '</circle>' +
            '<circle cx="95" cy="49" r="2" fill="' + bubbleColour + '">' +
                '<animate attributeName="cy" values="49;32;24" dur="2.8s" begin="0.4s" repeatCount="indefinite"/>' +
                '<animate attributeName="opacity" values="0.6;0.85;0" dur="2.8s" begin="0.4s" repeatCount="indefinite"/>' +
            '</circle>' +
            stirrer +
        '</svg>';

    return svg;
}

/**
 * Small ingredient bottle SVG (inline).
 * colour: fill hex e.g. '#E8725A'
 */
function svgBottle(colour) {
    return '<svg viewBox="0 0 18 28" xmlns="http://www.w3.org/2000/svg" class="cm-bottle-svg">' +
        '<rect x="6" y="0" width="6" height="6" rx="1" fill="#8B7355"/>' +     // cork
        '<rect x="5" y="5" width="8" height="4" rx="1" fill="#A0926B"/>' +      // neck
        '<path d="M5,9 Q2,12 2,16 L2,24 Q2,27 5,27 L13,27 Q16,27 16,24 L16,16 Q16,12 13,9 Z" fill="' + colour + '"/>' + // body
        '<ellipse cx="9" cy="10" rx="4" ry="1.5" fill="' + colour + '" opacity="0.6"/>' + // liquid top
    '</svg>';
}

/**
 * Large bottle for cabinet / expanded view.
 */
function svgBottleLarge(colour) {
    return '<svg viewBox="0 0 24 34" xmlns="http://www.w3.org/2000/svg" class="cm-bottle-lg-svg">' +
        '<rect x="8" y="0" width="8" height="7" rx="1.5" fill="#8B7355"/>' +    // cork
        '<rect x="7" y="6" width="10" height="5" rx="1.5" fill="#A0926B"/>' +   // neck
        '<path d="M7,11 Q3,15 3,20 L3,30 Q3,33 7,33 L17,33 Q21,33 21,30 L21,20 Q21,15 17,11 Z" fill="' + colour + '"/>' + // body
        '<ellipse cx="12" cy="12" rx="5" ry="2" fill="' + colour + '" opacity="0.6"/>' + // liquid top
        '<ellipse cx="12" cy="26" rx="3" ry="1" fill="rgba(255,255,255,0.15)"/>' + // highlight
    '</svg>';
}

// ========================
// PARTICLES
// ========================

/**
 * Creates atmospheric floating particles.
 * CSS animation (cm-drift) is defined in style.css.
 */
function createParticles() {
    var container = el('div', 'cm-particles');
    for (var i = 0; i < 12; i++) {
        var p = el('div', 'cm-particle');
        p.style.left = (Math.random() * 100) + '%';
        p.style.animationDelay = (Math.random() * 8).toFixed(1) + 's';
        container.appendChild(p);
    }
    return container;
}

// ========================
// WITCH CHARACTER
// ========================

var witchMoodTimer = null;

/**
 * Witch character image.
 * Uses the resized PNG from public assets directory.
 * CSS animations on the wrapper handle all mood states.
 */
/**
 * Detailed SVG witch character matching the original witch.png design.
 * Features: purple hat with gold buckle/stars/moon/botanical decorations,
 * wavy auburn hair, blue eyes, pointy ears, purple dress with striped bodice,
 * cat brooch, patches, gold scalloped hem, wooden spoon, potion bottle, boots.
 * All parts have CSS-targetable classes for mood-based facial animations.
 */
function svgWitch() {
    return '<svg viewBox="0 0 120 180" xmlns="http://www.w3.org/2000/svg" class="cm-witch-svg">' +

    // --- Sparkle particles (shown by mood CSS) ---
    '<g class="cm-w-sparkles" opacity="0">' +
        '<circle cx="12" cy="30" r="2.5" fill="#F5C542"><animate attributeName="opacity" values="0;1;0" dur="0.8s" repeatCount="indefinite"/></circle>' +
        '<circle cx="108" cy="22" r="2" fill="#FFD700"><animate attributeName="opacity" values="0;1;0" dur="1s" begin="0.3s" repeatCount="indefinite"/></circle>' +
        '<circle cx="105" cy="55" r="2.5" fill="#F5C542"><animate attributeName="opacity" values="0;1;0" dur="0.7s" begin="0.5s" repeatCount="indefinite"/></circle>' +
        '<circle cx="15" cy="65" r="2" fill="#FFD700"><animate attributeName="opacity" values="0;1;0" dur="0.9s" begin="0.2s" repeatCount="indefinite"/></circle>' +
    '</g>' +

    // --- Hair back layer (behind body) ---
    '<g class="cm-w-hair-back">' +
        '<path d="M30,52 Q22,70 18,95 Q16,110 22,125 Q20,115 24,100 Q26,85 30,70 Z" fill="#8B5E3C"/>' +
        '<path d="M90,52 Q98,70 102,95 Q104,110 98,128 Q100,115 96,100 Q94,85 90,70 Z" fill="#8B5E3C"/>' +
        '<path d="M25,52 Q18,75 20,105 Q18,95 16,115" stroke="#A67345" stroke-width="2" fill="none" opacity="0.5"/>' +
        '<path d="M95,52 Q102,75 100,105 Q102,95 104,115" stroke="#A67345" stroke-width="2" fill="none" opacity="0.5"/>' +
    '</g>' +

    // --- Legs + boots ---
    '<g class="cm-w-legs">' +
        // Striped stockings
        '<rect x="42" y="146" width="10" height="18" rx="4" fill="#7B5EA7"/>' +
        '<rect x="68" y="146" width="10" height="18" rx="4" fill="#7B5EA7"/>' +
        '<line x1="42" y1="150" x2="52" y2="150" stroke="#9B7BC7" stroke-width="1.5"/>' +
        '<line x1="42" y1="154" x2="52" y2="154" stroke="#9B7BC7" stroke-width="1.5"/>' +
        '<line x1="42" y1="158" x2="52" y2="158" stroke="#9B7BC7" stroke-width="1.5"/>' +
        '<line x1="68" y1="150" x2="78" y2="150" stroke="#9B7BC7" stroke-width="1.5"/>' +
        '<line x1="68" y1="154" x2="78" y2="154" stroke="#9B7BC7" stroke-width="1.5"/>' +
        '<line x1="68" y1="158" x2="78" y2="158" stroke="#9B7BC7" stroke-width="1.5"/>' +
        // Boots
        '<path d="M38,161 L38,170 Q38,175 43,175 L55,175 Q56,175 56,173 L56,164 Q52,161 42,161 Z" fill="#6B4423"/>' +
        '<path d="M64,161 L64,170 Q64,175 69,175 L81,175 Q82,175 82,173 L82,164 Q78,161 68,161 Z" fill="#6B4423"/>' +
        '<path d="M38,164 L56,164" stroke="#5A3A1C" stroke-width="1.5"/>' +
        '<path d="M64,164 L82,164" stroke="#5A3A1C" stroke-width="1.5"/>' +
    '</g>' +

    // --- Dress / body ---
    '<g class="cm-w-dress">' +
        // Skirt (flared)
        '<path d="M36,108 Q30,128 28,148 L92,148 Q90,128 84,108 Z" fill="#7B5EA7"/>' +
        // Skirt decorations: moon, star, leaf
        '<text x="45" y="130" font-size="7" fill="#F5C542" opacity="0.7">\u263D</text>' +
        '<text x="68" y="125" font-size="5" fill="#F5C542" opacity="0.6">\u2605</text>' +
        '<text x="55" y="140" font-size="6" fill="#6B8E4E" opacity="0.5">\u2766</text>' +
        // Patches on skirt
        '<rect x="38" y="118" width="5" height="5" rx="1" fill="#4A90D9" opacity="0.6"/>' +
        '<rect x="75" y="132" width="5" height="5" rx="1" fill="#E8725A" opacity="0.6"/>' +
        '<rect x="60" y="142" width="4" height="4" rx="1" fill="#4CAF50" opacity="0.5"/>' +
        // Gold scalloped hem
        '<path d="M28,148 Q32,152 36,148 Q40,152 44,148 Q48,152 52,148 Q56,152 60,148 Q64,152 68,148 Q72,152 76,148 Q80,152 84,148 Q88,152 92,148" stroke="#D4A843" stroke-width="2" fill="none"/>' +

        // Bodice (striped)
        '<path d="M42,85 L36,108 L84,108 L78,85 Z" fill="#7B5EA7"/>' +
        '<line x1="44" y1="88" x2="39" y2="105" stroke="#5A4078" stroke-width="2.5" opacity="0.5"/>' +
        '<line x1="50" y1="87" x2="46" y2="106" stroke="#5A4078" stroke-width="2.5" opacity="0.5"/>' +
        '<line x1="56" y1="86" x2="53" y2="106" stroke="#5A4078" stroke-width="2.5" opacity="0.5"/>' +
        '<line x1="62" y1="86" x2="60" y2="106" stroke="#5A4078" stroke-width="2.5" opacity="0.5"/>' +
        '<line x1="68" y1="86" x2="67" y2="106" stroke="#5A4078" stroke-width="2.5" opacity="0.5"/>' +
        '<line x1="74" y1="87" x2="74" y2="106" stroke="#5A4078" stroke-width="2.5" opacity="0.5"/>' +

        // Cat brooch at neckline
        '<circle cx="60" cy="86" r="4" fill="#3D2B1F"/>' +
        '<circle cx="58" cy="85" r="1" fill="#F5C542"/>' +
        '<circle cx="62" cy="85" r="1" fill="#F5C542"/>' +
        '<path d="M56,83 L57,80 L59,83" fill="#3D2B1F"/>' +
        '<path d="M61,83 L63,80 L64,83" fill="#3D2B1F"/>' +

        // Patches on bodice
        '<rect x="44" y="93" width="4" height="4" rx="1" fill="#D4845A" opacity="0.6"/>' +
        '<rect x="72" y="96" width="4" height="4" rx="1" fill="#4A90D9" opacity="0.5"/>' +
    '</g>' +

    // --- Left arm + potion bottle ---
    '<g class="cm-w-arm-l">' +
        // Sleeve
        '<path d="M42,88 Q32,92 26,98 Q24,100 26,102 L34,102 Q38,98 42,94 Z" fill="#7B5EA7"/>' +
        // Hand
        '<circle cx="28" cy="100" r="5" fill="#F5DEB3"/>' +
        // Potion bottle
        '<rect x="22" y="88" width="6" height="4" rx="1" fill="#A0926B"/>' +
        '<rect x="21" y="91" width="8" height="3" rx="1" fill="#B8A88A"/>' +
        '<path d="M20,94 Q18,97 18,100 L18,107 Q18,109 20,109 L30,109 Q32,109 32,107 L32,100 Q32,97 30,94 Z" fill="rgba(180,220,255,0.5)" stroke="#88B8D8" stroke-width="0.8"/>' +
        '<rect x="19" y="100" width="12" height="8" rx="1" fill="#4A90D9" opacity="0.7"/>' +
        '<ellipse cx="25" cy="100" rx="5" ry="2" fill="#6BB3E0" opacity="0.4"/>' +
    '</g>' +

    // --- Right arm + wooden spoon ---
    '<g class="cm-w-arm-r">' +
        // Sleeve
        '<path d="M78,88 Q88,86 94,82 Q96,80 94,78 L88,80 Q82,84 78,86 Z" fill="#7B5EA7"/>' +
        // Hand
        '<circle cx="92" cy="80" r="5" fill="#F5DEB3"/>' +
        // Wooden spoon handle
        '<line x1="90" y1="78" x2="98" y2="52" stroke="#8B6914" stroke-width="3" stroke-linecap="round"/>' +
        // Spoon bowl
        '<ellipse cx="99" cy="49" rx="6" ry="4" fill="#A08050" transform="rotate(-15,99,49)"/>' +
        '<ellipse cx="99" cy="49" rx="4.5" ry="2.8" fill="#8B6914" transform="rotate(-15,99,49)"/>' +
    '</g>' +

    // --- Head group (tilts on disappointment) ---
    '<g class="cm-w-head">' +

        // Hair front layer (frames face)
        '<path d="M34,52 Q28,58 26,68 Q28,62 32,58 Z" fill="#8B5E3C"/>' +
        '<path d="M86,52 Q92,58 94,68 Q92,62 88,58 Z" fill="#8B5E3C"/>' +
        // Wavy locks framing face
        '<path d="M32,52 Q26,60 24,75 Q28,65 34,58" fill="#A67345" opacity="0.6"/>' +
        '<path d="M88,52 Q94,60 96,75 Q92,65 86,58" fill="#A67345" opacity="0.6"/>' +
        // Some hair over the forehead
        '<path d="M40,48 Q45,52 50,50 Q55,48 60,50 Q65,48 70,50 Q75,52 80,48" stroke="#8B5E3C" stroke-width="4" fill="none" stroke-linecap="round"/>' +

        // Face
        '<circle cx="60" cy="68" r="18" fill="#F5DEB3"/>' +

        // Pointy ears
        '<path d="M38,65 L28,58 L36,70" fill="#F5DEB3"/>' +
        '<path d="M38,65 L30,59 L36,68" fill="#EDCFA5" opacity="0.5"/>' +
        '<path d="M82,65 L92,58 L84,70" fill="#F5DEB3"/>' +
        '<path d="M82,65 L90,59 L84,68" fill="#EDCFA5" opacity="0.5"/>' +

        // Rosy cheeks
        '<circle cx="48" cy="73" r="4" fill="#E8A0A0" opacity="0.4"/>' +
        '<circle cx="72" cy="73" r="4" fill="#E8A0A0" opacity="0.4"/>' +

        // Eyes - OPEN state (default)
        '<g class="cm-w-eyes-open">' +
            '<g class="cm-w-eye-l">' +
                '<circle cx="52" cy="66" r="5" fill="white"/>' +
                '<circle cx="52" cy="66" r="4" fill="#4A90D9"/>' +
                '<circle cx="52" cy="66" r="2.2" fill="#1A1A2E"/>' +
                '<circle cx="53.5" cy="64.5" r="1.2" fill="white"/>' +
                '<circle cx="50.5" cy="67" r="0.6" fill="rgba(255,255,255,0.5)"/>' +
            '</g>' +
            '<g class="cm-w-eye-r">' +
                '<circle cx="68" cy="66" r="5" fill="white"/>' +
                '<circle cx="68" cy="66" r="4" fill="#4A90D9"/>' +
                '<circle cx="68" cy="66" r="2.2" fill="#1A1A2E"/>' +
                '<circle cx="69.5" cy="64.5" r="1.2" fill="white"/>' +
                '<circle cx="66.5" cy="67" r="0.6" fill="rgba(255,255,255,0.5)"/>' +
            '</g>' +
        '</g>' +

        // Eyes - HAPPY state (curved arcs)
        '<g class="cm-w-eyes-happy">' +
            '<path d="M46,67 Q52,61 58,67" stroke="#1A1A2E" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
            '<path d="M62,67 Q68,61 74,67" stroke="#1A1A2E" stroke-width="2.5" fill="none" stroke-linecap="round"/>' +
        '</g>' +

        // Eyes - BLINK state (thin lines)
        '<g class="cm-w-eyes-blink">' +
            '<line x1="47" y1="66" x2="57" y2="66" stroke="#1A1A2E" stroke-width="2" stroke-linecap="round"/>' +
            '<line x1="63" y1="66" x2="73" y2="66" stroke="#1A1A2E" stroke-width="2" stroke-linecap="round"/>' +
        '</g>' +

        // Mouth - SMILE (default open smile)
        '<g class="cm-w-mouth-smile">' +
            '<path d="M53,76 Q60,83 67,76" stroke="#C0392B" stroke-width="1.5" fill="#E8725A"/>' +
            '<path d="M55,76 L65,76" stroke="white" stroke-width="1" opacity="0.7"/>' +
        '</g>' +

        // Mouth - GRIN (bigger excited smile)
        '<g class="cm-w-mouth-grin">' +
            '<path d="M51,75 Q60,86 69,75" stroke="#C0392B" stroke-width="1.5" fill="#E8725A"/>' +
            '<path d="M53,75 L67,75" stroke="white" stroke-width="1.5" opacity="0.8"/>' +
        '</g>' +

        // Mouth - FLAT (disappointed neutral)
        '<g class="cm-w-mouth-flat">' +
            '<line x1="54" y1="78" x2="66" y2="79" stroke="#C0392B" stroke-width="2" stroke-linecap="round"/>' +
        '</g>' +

        // Nose (subtle)
        '<circle cx="60" cy="71" r="1" fill="#EDCFA5"/>' +

        // --- Hat ---
        '<g class="cm-w-hat">' +
            // Hat brim
            '<ellipse cx="60" cy="52" rx="32" ry="6" fill="#6B4E8E"/>' +
            '<ellipse cx="60" cy="51" rx="30" ry="5" fill="#7B5EA7"/>' +

            // Hat cone body
            '<path d="M32,52 Q35,30 42,20 L60,12 Q65,10 72,5 Q70,15 65,25 Q80,28 85,50 Z" fill="#6B4E8E"/>' +
            '<path d="M34,50 Q37,32 44,22 L60,14 Q64,12 70,8 Q68,18 63,27 Q78,30 83,48" fill="#7B5EA7" opacity="0.7"/>' +

            // Hat band + buckle
            '<rect x="33" y="46" width="54" height="7" rx="2" fill="#5A3E7A"/>' +
            '<rect x="54" y="45" width="12" height="9" rx="2" fill="#D4A843"/>' +
            '<rect x="57" y="47" width="6" height="5" rx="1" fill="#5A3E7A"/>' +

            // Stars on hat
            '<text x="42" y="38" font-size="6" fill="#F5C542" opacity="0.8">\u2605</text>' +
            '<text x="62" y="28" font-size="5" fill="#F5C542" opacity="0.7">\u2605</text>' +
            '<text x="50" y="45" font-size="4" fill="#F5C542" opacity="0.6">\u2605</text>' +
            '<text x="74" y="42" font-size="5" fill="#F5C542" opacity="0.7">\u2605</text>' +

            // Crescent moon
            '<text x="66" y="22" font-size="9" fill="#F5C542" opacity="0.85">\u263D</text>' +

            // Stitch marks on hat
            '<line x1="45" y1="30" x2="48" y2="28" stroke="#9B7BC7" stroke-width="0.8" opacity="0.5"/>' +
            '<line x1="46" y1="31" x2="47" y2="27" stroke="#9B7BC7" stroke-width="0.8" opacity="0.5"/>' +
            '<line x1="70" y1="35" x2="73" y2="33" stroke="#9B7BC7" stroke-width="0.8" opacity="0.5"/>' +
            '<line x1="71" y1="36" x2="72" y2="32" stroke="#9B7BC7" stroke-width="0.8" opacity="0.5"/>' +

            // Botanical decorations — leaf sprig left
            '<g transform="translate(30,42) rotate(-20)">' +
                '<line x1="0" y1="0" x2="0" y2="-12" stroke="#5A8E3C" stroke-width="1.2"/>' +
                '<ellipse cx="-3" cy="-6" rx="2.5" ry="4" fill="#6B8E4E" transform="rotate(20,-3,-6)"/>' +
                '<ellipse cx="3" cy="-9" rx="2" ry="3.5" fill="#6B8E4E" transform="rotate(-15,3,-9)"/>' +
                '<circle cx="-1" cy="-13" r="2" fill="#7B5EA7"/>' +
                '<circle cx="1" cy="-15" r="1.8" fill="#8B6EA7"/>' +
                '<circle cx="3" cy="-13" r="1.5" fill="#7B5EA7"/>' +
            '</g>' +

            // Botanical — berries right
            '<g transform="translate(88,44) rotate(10)">' +
                '<line x1="0" y1="0" x2="2" y2="-10" stroke="#5A8E3C" stroke-width="1"/>' +
                '<ellipse cx="4" cy="-5" rx="2" ry="3" fill="#6B8E4E" transform="rotate(-20,4,-5)"/>' +
                '<circle cx="0" cy="-11" r="2" fill="#E8725A"/>' +
                '<circle cx="3" cy="-12" r="1.8" fill="#D4645A"/>' +
                '<circle cx="5" cy="-10" r="1.5" fill="#E8725A"/>' +
            '</g>' +
        '</g>' +

    '</g>' +  // end head group

    '</svg>';
}

function setWitchMood(mood, speechText) {
    var wrap = document.getElementById('cmWitch');
    if (!wrap) return;

    // Clear previous mood timer
    if (witchMoodTimer) { clearTimeout(witchMoodTimer); witchMoodTimer = null; }

    // Remove all mood classes
    var moods = ['cm-witch-idle', 'cm-witch-happy', 'cm-witch-disappointed',
                 'cm-witch-excited', 'cm-witch-celebrating'];
    for (var i = 0; i < moods.length; i++) {
        wrap.classList.remove(moods[i]);
    }

    // Force reflow for animation restart
    void wrap.offsetWidth;
    wrap.classList.add('cm-witch-' + mood);

    // Speech bubble
    var speech = document.getElementById('cmWitchSpeech');
    if (speech && speechText) {
        speech.textContent = speechText;
        speech.classList.add('cm-show');
        setTimeout(function() { speech.classList.remove('cm-show'); }, 2000);
    }

    // Auto-return to idle after mood duration (except idle and celebrating)
    if (mood !== 'idle' && mood !== 'celebrating') {
        var duration = mood === 'happy' ? 1500 : mood === 'excited' ? 2500 : 2000;
        witchMoodTimer = setTimeout(function() {
            setWitchMood('idle');
        }, duration);
    }
}

var WITCH_HAPPY_MSGS = ['Wonderful!', 'Well brewed!', 'Splendid!', 'Excellent mix!'];
var WITCH_SAD_MSGS = ['Hmm...', 'Try again...', 'Not quite...', 'Almost...'];
var WITCH_STREAK_MSGS = ['Incredible streak!', 'You\'re on fire!', 'Unstoppable!'];

// ========================
// JOKER UI HELPERS
// ========================

function renderJokerBar() {
    var jokers = engine.getJokerState();
    return '<div class="cm-joker-bar" id="cmJokerBar">' +
        '<button class="cm-joker-btn" id="cmJokerReveal" ' + (jokers.reveal <= 0 ? 'disabled' : '') + '>' +
            '<span class="cm-joker-icon">\uD83D\uDD2E</span>' +
            '<span class="cm-joker-label">Reveal</span>' +
            (jokers.reveal > 0 ? '<span class="cm-joker-badge">' + jokers.reveal + '</span>' : '') +
        '</button>' +
        '<button class="cm-joker-btn" id="cmJokerEliminate" ' + (jokers.eliminate <= 0 ? 'disabled' : '') + '>' +
            '<span class="cm-joker-icon">\u2728</span>' +
            '<span class="cm-joker-label">Banish</span>' +
            (jokers.eliminate > 0 ? '<span class="cm-joker-badge">' + jokers.eliminate + '</span>' : '') +
        '</button>' +
        '<button class="cm-joker-btn" id="cmJokerFreeze" ' + (jokers.freeze <= 0 ? 'disabled' : '') + '>' +
            '<span class="cm-joker-icon">\u2744\uFE0F</span>' +
            '<span class="cm-joker-label">Freeze</span>' +
            (jokers.freeze > 0 ? '<span class="cm-joker-badge">' + jokers.freeze + '</span>' : '') +
        '</button>' +
    '</div>';
}

function attachJokerListeners() {
    var revealBtn = document.getElementById('cmJokerReveal');
    var elimBtn = document.getElementById('cmJokerEliminate');
    var freezeBtn = document.getElementById('cmJokerFreeze');

    if (revealBtn) {
        revealBtn.addEventListener('click', function() {
            if (!selectedBase) {
                setWitchMood('disappointed', 'Select an ingredient first!');
                return;
            }
            var partner = engine.useRevealJoker(selectedBase);
            if (!partner) return;
            CMAudio.joker();
            revealBtn.disabled = true;
            revealBtn.classList.add('cm-joker-used');
            var badge = revealBtn.querySelector('.cm-joker-badge');
            if (badge) badge.remove();
            setWitchMood('excited', 'I see the answer!');

            // Highlight the correct partner with strong shimmer
            var target = document.querySelector('#cmPartners .cm-partner[data-word="' + escAttr(partner) + '"]');
            if (target) {
                target.classList.add('cm-hint-shimmer');
                target.style.boxShadow = '0 0 16px 6px rgba(255,215,0,0.7)';
                setTimeout(function() {
                    target.classList.remove('cm-hint-shimmer');
                    target.style.boxShadow = '';
                }, 3000);
            }
        });
    }

    if (elimBtn) {
        elimBtn.addEventListener('click', function() {
            if (!selectedBase) {
                setWitchMood('disappointed', 'Select an ingredient first!');
                return;
            }
            var toRemove = engine.useEliminateJoker(selectedBase);
            if (!toRemove) return;
            CMAudio.joker();
            elimBtn.disabled = true;
            elimBtn.classList.add('cm-joker-used');
            var badge = elimBtn.querySelector('.cm-joker-badge');
            if (badge) badge.remove();
            setWitchMood('excited', 'Begone, wrong answers!');

            // Grey out wrong partners
            for (var i = 0; i < toRemove.length; i++) {
                var el = document.querySelector('#cmPartners .cm-partner[data-word="' + escAttr(toRemove[i]) + '"]');
                if (el && !el.classList.contains('cm-matched')) {
                    el.classList.add('cm-eliminated');
                }
            }
        });
    }

    if (freezeBtn) {
        freezeBtn.addEventListener('click', function() {
            var used = engine.useFreezeJoker();
            if (!used) return;
            CMAudio.joker();
            freezeBtn.disabled = true;
            freezeBtn.classList.add('cm-joker-used');
            var badge = freezeBtn.querySelector('.cm-joker-badge');
            if (badge) badge.remove();
            setWitchMood('excited', 'Time stands still!');

            // Visual indicator: glow on the timer area
            var elapsed = document.getElementById('cmElapsed');
            if (elapsed) elapsed.classList.add('cm-freeze-active');
            setTimeout(function() {
                if (elapsed) elapsed.classList.remove('cm-freeze-active');
            }, 15000);
        });
    }
}

/**
 * REV-4: Show the Turkish gloss as a tooltip anchored to the base word.
 * Auto-dismisses after 4 s or on outside click. Does not mutate any game
 * state — no markMatchStart, no selection change.
 */
var currentTrTooltip = null;
var currentTrTimer = null;
var currentTrDismiss = null;

function hideTranslationTooltip() {
    if (currentTrTooltip && currentTrTooltip.parentNode) {
        currentTrTooltip.parentNode.removeChild(currentTrTooltip);
    }
    currentTrTooltip = null;
    if (currentTrTimer) { clearTimeout(currentTrTimer); currentTrTimer = null; }
    if (currentTrDismiss) {
        document.removeEventListener('click', currentTrDismiss, true);
        currentTrDismiss = null;
    }
}

function showTranslationTooltip(hostEl, baseWord) {
    hideTranslationTooltip();
    if (!hostEl) return;
    var gloss = engine.getTranslation ? engine.getTranslation(baseWord) : '';
    if (!gloss) return;

    CMAudio.tap();

    var tip = document.createElement('div');
    tip.className = 'cm-tr-tooltip';
    tip.textContent = gloss;
    if (hostEl.style.position !== 'absolute' && hostEl.style.position !== 'relative') {
        hostEl.style.position = 'relative';
    }
    hostEl.appendChild(tip);
    currentTrTooltip = tip;

    currentTrTimer = setTimeout(hideTranslationTooltip, 4000);
    currentTrDismiss = function(e) {
        if (tip.contains(e.target)) return;
        hideTranslationTooltip();
    };
    // Defer so the opening click doesn't instantly close it.
    setTimeout(function() {
        if (currentTrDismiss) {
            document.addEventListener('click', currentTrDismiss, true);
        }
    }, 0);
}

function clearEliminatedPartners() {
    var eliminated = document.querySelectorAll('#cmPartners .cm-eliminated');
    for (var i = 0; i < eliminated.length; i++) {
        eliminated[i].classList.remove('cm-eliminated');
    }
}

// ========================
// HEADER
// ========================

function renderHeader() {
    var h = el('div', 'cm-header');
    var chapterLabel = '';
    if (engine && engine.chapterState && engine.chapterState.chapter) {
        chapterLabel = engine.chapterState.chapter.title || '';
    }
    h.innerHTML =
        '<div class="cm-header-score">\u2B50 <span id="cmScore">0</span></div>' +
        '<span id="cmChapterLabel" class="cm-header-chapter">' + chapterLabel + '</span>' +
        '<div class="cm-header-elapsed"><span id="cmElapsed">00:00</span></div>' +
        '<div class="cm-header-streak" id="cmStreak">' +
            '<span class="fire">\uD83D\uDD25</span><span id="cmStreakNum">0</span>' +
        '</div>' +
        '<button class="cm-sound-toggle" id="cmPauseBtn" aria-label="Pause">\u23F8</button>' +
        '<button class="cm-sound-toggle" id="cmSoundBtn">\uD83D\uDD0A</button>';
    return h;
}

function updateHeader() {
    var scoreEl = document.getElementById('cmScore');
    var chapterEl = document.getElementById('cmChapterLabel');
    var elapsedEl = document.getElementById('cmElapsed');
    var streakEl = document.getElementById('cmStreak');
    var streakNum = document.getElementById('cmStreakNum');

    if (scoreEl && engine) {
        scoreEl.textContent = engine.score;
    }
    if (chapterEl && engine && engine.chapterState && engine.chapterState.chapter) {
        chapterEl.textContent = engine.chapterState.chapter.title || '';
    }
    if (elapsedEl) {
        elapsedEl.textContent = formatElapsed(Date.now() - gameStartTime);
    }
    if (streakEl) {
        if (engine && engine.streak >= 2) {
            streakEl.classList.add('visible');
            if (streakNum) streakNum.textContent = engine.streak;
        } else {
            streakEl.classList.remove('visible');
        }
    }
}

function setupSoundToggle() {
    var btn = document.getElementById('cmSoundBtn');
    if (!btn) return;
    var muted = false;
    btn.addEventListener('click', function() {
        muted = !muted;
        CMAudio.setMuted(muted);
        btn.textContent = muted ? '\uD83D\uDD07' : '\uD83D\uDD0A';
    });
    setupPauseToggle();
}

/**
 * REV-6: Pause/Resume button. Freezes the elapsed clock and the Speed
 * Forge countdown, hides workshop interactions behind a full-screen
 * overlay. Resume restores elapsed accounting by advancing
 * gameStartTime by the paused duration.
 */
function setupPauseToggle() {
    var btn = document.getElementById('cmPauseBtn');
    if (!btn) return;
    btn.addEventListener('click', function() {
        CMAudio.tap();
        if (isPaused) resumeGame(); else pauseGame();
    });
}

function pauseGame() {
    if (isPaused) return;
    isPaused = true;
    pauseStartTime = Date.now();
    if (elapsedInterval) { clearInterval(elapsedInterval); elapsedInterval = null; }

    var overlay = document.getElementById('cmPauseOverlay');
    if (!overlay) {
        overlay = document.createElement('div');
        overlay.id = 'cmPauseOverlay';
        overlay.className = 'cm-pause-overlay';
        overlay.innerHTML = '<div class="cm-pause-card">' +
            '<div class="cm-pause-title">Paused</div>' +
            '<div class="cm-pause-sub">Tap to resume</div>' +
            '</div>';
        overlay.addEventListener('click', function() {
            CMAudio.tap();
            resumeGame();
        });
        document.body.appendChild(overlay);
    }
    overlay.classList.add('cm-show');
}

function resumeGame() {
    if (!isPaused) return;
    var pausedFor = Date.now() - pauseStartTime;
    gameStartTime += pausedFor;
    isPaused = false;
    pauseStartTime = 0;

    var overlay = document.getElementById('cmPauseOverlay');
    if (overlay) {
        overlay.classList.remove('cm-show');
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }
    startElapsedTimer();
}



var currentChapterIndex = 0;
var completedChapters = 0;
var chapterCompleteInProgress = false;

/* ----- 1. showScreen ----- */

function showScreen(buildFn) {
    wrapper.innerHTML = '';
    var screen = el('div', 'cm-screen');
    wrapper.appendChild(screen);
    buildFn(screen);
}

/* ----- REV-6: Chapter selector ----- */

function isFinalInQueue() {
    return queuePosition >= chapterQueue.length - 1;
}

function startQueue(route, queue) {
    gameRoute = route;
    chapterQueue = queue.slice();
    queuePosition = 0;
    showChapterIntro(chapterQueue[queuePosition]);
}

function goToNextInQueue() {
    queuePosition++;
    if (queuePosition >= chapterQueue.length) {
        showGameComplete();
    } else {
        showChapterIntro(chapterQueue[queuePosition]);
    }
}

function showChapterSelector() {
    showScreen(function(screen) {
        var chapters = (engine && engine.chapters) || GAME_CONFIG.chapters || [];

        var html = '<div class="cm-selector">';
        html += '<div class="cm-witch-wrap cm-witch-idle" style="margin:0 auto 12px">' + svgWitch() + '</div>';
        html += '<div class="cm-intro-title">Choose Your Brew</div>';
        html += '<div class="cm-selector-sub">Pick how much you\'d like to play.</div>';
        html += '<div class="cm-selector-routes">';
        html += '<button class="cm-btn cm-btn-gold cm-route-btn" data-route="full">Full Brew<span class="cm-route-sub">All ' +
            chapters.length + ' chapters</span></button>';
        html += '<button class="cm-btn cm-btn-primary cm-route-btn" data-route="quick">Quick Brew<span class="cm-route-sub">Pick 2 chapters</span></button>';
        html += '<button class="cm-btn cm-btn-primary cm-route-btn" data-route="single">Single Chapter<span class="cm-route-sub">Pick 1 chapter</span></button>';
        html += '</div>';

        // Hidden chapter-picker grid for quick/single routes
        html += '<div class="cm-selector-picker" id="cmPicker" hidden>';
        html += '<div class="cm-picker-instruction" id="cmPickerInstruction"></div>';
        html += '<div class="cm-picker-grid">';
        for (var i = 0; i < chapters.length; i++) {
            html += '<button class="cm-picker-card" data-index="' + i + '">' +
                '<div class="cm-picker-num">Chapter ' + (i + 1) + '</div>' +
                '<div class="cm-picker-title">' + escHtml(chapters[i].title) + '</div>' +
                '</button>';
        }
        html += '</div>';
        html += '<button class="cm-btn cm-btn-gold" id="cmPickerConfirm" disabled>Begin</button>';
        html += '</div>';
        html += '</div>';

        screen.innerHTML = html;

        var picker = document.getElementById('cmPicker');
        var pickerInstruction = document.getElementById('cmPickerInstruction');
        var confirmBtn = document.getElementById('cmPickerConfirm');
        var picked = [];
        var pendingRoute = null;

        function refreshPickerUi() {
            var limit = pendingRoute === 'single' ? 1 : 2;
            pickerInstruction.textContent = limit === 1
                ? 'Tap the chapter you want to practise.'
                : 'Tap two chapters. They\'ll play in order.';
            var cards = picker.querySelectorAll('.cm-picker-card');
            for (var i = 0; i < cards.length; i++) {
                var idx = parseInt(cards[i].getAttribute('data-index'), 10);
                cards[i].classList.toggle('cm-picker-selected', picked.indexOf(idx) !== -1);
            }
            if (confirmBtn) confirmBtn.disabled = picked.length !== limit;
        }

        var routeBtns = screen.querySelectorAll('.cm-route-btn');
        for (var r = 0; r < routeBtns.length; r++) {
            (function(btn) {
                btn.addEventListener('click', function() {
                    unlockAudio();
                    CMAudio.tap();
                    var route = btn.getAttribute('data-route');
                    if (route === 'full') {
                        startQueue('full', [0, 1, 2, 3, 4]);
                        return;
                    }
                    pendingRoute = route;
                    picked = [];
                    picker.hidden = false;
                    refreshPickerUi();
                    picker.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                });
            })(routeBtns[r]);
        }

        var cards = screen.querySelectorAll('.cm-picker-card');
        for (var c = 0; c < cards.length; c++) {
            (function(card) {
                card.addEventListener('click', function() {
                    CMAudio.select();
                    var idx = parseInt(card.getAttribute('data-index'), 10);
                    var limit = pendingRoute === 'single' ? 1 : 2;
                    var pos = picked.indexOf(idx);
                    if (pos !== -1) {
                        picked.splice(pos, 1);
                    } else if (picked.length < limit) {
                        picked.push(idx);
                    } else if (limit === 1) {
                        picked = [idx];
                    }
                    refreshPickerUi();
                });
            })(cards[c]);
        }

        if (confirmBtn) {
            confirmBtn.addEventListener('click', function() {
                if (picked.length === 0) return;
                CMAudio.tap();
                startQueue(pendingRoute, picked.slice());
            });
        }
    });
}

/* ----- 2. showChapterIntro ----- */

function showChapterIntro(chapterIndex) {
    showScreen(function(screen) {
        var chapters = engine.chapters || GAME_CONFIG.chapters;
        var chapter = chapters[chapterIndex];
        var totalChapters = engine.getChapterCount();
        var pairCount = chapter.pairs.length;

        var html = '<div class="cm-intro">';
        html += '<div class="cm-witch-wrap cm-witch-idle" style="margin:0 auto 12px">' + svgWitch() + '</div>';
        html += '<div class="cm-intro-chapter">Chapter ' + (chapterIndex + 1) + ' of ' + totalChapters + '</div>';
        html += '<div class="cm-intro-title">' + escHtml(chapter.title) + '</div>';
        html += '<div class="cm-intro-scroll">' + escHtml(chapter.flavour) + '</div>';
        html += '<div class="cm-intro-count">' + pairCount + ' potions to brew</div>';

        if (chapterIndex === 4) {
            html += '<div class="cm-intro-scroll" style="margin-top:0;font-style:normal;color:#F5C542;">';
            html += 'The Master\'s Challenge features special brewing techniques!';
            html += '</div>';

            // REV-6 refinement: if the learner skipped ahead, let them know
            // Ch5 is extended to cover the material they haven't seen yet.
            var skippedSet = (engine && engine.skippedChapterIndices) || [];
            if (skippedSet.length > 0) {
                html += '<div class="cm-intro-scroll" style="margin-top:8px;font-style:normal;">';
                html += 'You skipped ahead. The Master\'s Challenge will cover the remaining material.';
                html += '</div>';
            }
        } else {
            // Standard matching instructions for chapters 1-4
            html += '<div class="cm-activity-instructions">';
            html += '<div class="cm-activity-instructions-title">How to brew</div>';
            html += '<ol class="cm-activity-instructions-list">';
            html += '<li>Tap a word from the <b>Ingredients</b> shelf.</li>';
            html += '<li>Tap the word from the <b>Partners</b> shelf that pairs with it.</li>';
            html += '<li>Hit <b>Brew!</b> to mix them into a potion.</li>';
            html += '</ol>';
            html += '<div class="cm-activity-instructions-hint">Answer fast for a time bonus. Stuck? Use a joker \u2014 Reveal, Banish, or Freeze.</div>';
            html += '</div>';

            if (chapter.finale_variant) {
                var finaleLabel = chapter.finale_variant === 'triple' ? 'Triple Threat'
                    : chapter.finale_variant === 'reverse' ? 'Reverse Brew'
                    : chapter.finale_variant === 'speed' ? 'Speed Forge'
                    : '';
                if (finaleLabel) {
                    html += '<div class="cm-intro-scroll" style="margin-top:4px;font-style:normal;color:#F5C542;">';
                    html += 'This chapter ends with a bonus round: ' + finaleLabel + '.';
                    html += '</div>';
                }
            }
        }

        html += '<button class="cm-btn cm-btn-gold" id="cmBeginBtn">Begin Brewing</button>';
        html += '</div>';

        screen.innerHTML = html;

        var beginBtn = document.getElementById('cmBeginBtn');
        beginBtn.addEventListener('click', function() {
            beginBtn.disabled = true;
            unlockAudio();
            CMAudio.tap();
            showWorkshop(chapterIndex);
        });
    });
}

/* ----- 3. showWorkshop ----- */

function showWorkshop(chapterIndex) {
    chapterCompleteInProgress = false;
    var chapter = engine.startChapter(chapterIndex);
    currentChapterIndex = chapterIndex;

    // Chapter 5 delegates to a separate handler (part 3)
    if (engine.isChapter5()) {
        showChapter5();
        return;
    }

    var shelf = engine.getShelfItems();
    // REV-2: cabinet slots reflect classic matching rounds only. Any pair(s)
    // consumed by a finale variant have already been removed from
    // remainingPairs inside engine._setupFinaleVariant.
    var totalPairs = engine.chapterState.remainingPairs.length;

    showScreen(function(screen) {
        // Render header as DOM element, then extract its outerHTML for string building
        var headerEl = renderHeader();
        var html = headerEl.outerHTML;

        // Workshop container
        html += '<div class="cm-workshop">';

        // Base ingredients shelf
        html += '<div class="cm-shelf">';
        html += '<div class="cm-shelf-label">Ingredients</div>';
        html += '<div class="cm-shelf-items" id="cmBases">';
        for (var i = 0; i < shelf.bases.length; i++) {
            var baseWord = shelf.bases[i];
            var translation = engine.getTranslation ? engine.getTranslation(baseWord) : '';
            html += '<div class="cm-ingredient cm-base" data-word="' + escAttr(baseWord) + '">';
            html += escHtml(baseWord);
            if (translation) {
                // REV-4: Tr gloss button — display-only, no effect on scoring
                html += '<button class="cm-tr-button" type="button" data-word="' +
                    escAttr(baseWord) + '" aria-label="Turkish translation">Tr</button>';
            }
            html += '</div>';
        }
        html += '</div></div>';

        // Partner shelf
        html += '<div class="cm-shelf">';
        html += '<div class="cm-shelf-label">Partners</div>';
        html += '<div class="cm-shelf-items" id="cmPartners">';
        for (var i = 0; i < shelf.partners.length; i++) {
            html += '<div class="cm-ingredient cm-partner" data-word="' + escAttr(shelf.partners[i]) + '">';
            html += escHtml(shelf.partners[i]);
            html += '</div>';
        }
        html += '</div></div>';

        // Witch + Cauldron area
        html += '<div class="cm-witch-area">';
        html += '<div class="cm-witch-wrap cm-witch-idle" id="cmWitch">';
        html += svgWitch();
        html += '<div class="cm-witch-speech" id="cmWitchSpeech"></div>';
        html += '</div>';
        html += '<div class="cm-cauldron-area" id="cmCauldronArea">';
        html += '<div class="cm-cauldron-wrap" id="cmCauldronWrap">';
        html += svgCauldron(completedChapters);
        html += '</div>';
        // REV-7: visible time-bonus indicator (populated by startTimeBonusDisplay)
        html += '<div class="cm-time-bonus" id="cmTimeBonus" aria-hidden="true"></div>';
        html += '<button class="cm-brew-btn" id="cmBrewBtn" disabled>Brew!</button>';
        html += '</div>';
        html += '</div>';

        // Joker bar
        html += renderJokerBar();

        // Potion cabinet
        html += '<div class="cm-cabinet">';
        html += '<div class="cm-cabinet-label">Potion Cabinet</div>';
        html += '<div class="cm-cabinet-grid" id="cmCabinet">';
        for (var i = 0; i < totalPairs; i++) {
            html += '<div class="cm-cabinet-slot" data-slot="' + i + '"></div>';
        }
        html += '</div></div>';

        html += '</div>'; // close cm-workshop

        screen.innerHTML = html;

        // Attach event listeners after innerHTML is set
        attachIngredientListeners();
        attachBrewListener();
        attachJokerListeners();
        setupSoundToggle();
        updateHeader();

        // Start ambient cauldron sound
        CMAudio.startAmbient();
    });
}

/* ----- Helper: escape for HTML attributes ----- */

function escAttr(str) {
    return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ----- 4. Ingredient Selection Logic ----- */

function attachIngredientListeners() {
    var basesContainer = document.getElementById('cmBases');
    var partnersContainer = document.getElementById('cmPartners');

    if (basesContainer) {
        basesContainer.addEventListener('click', function(e) {
            // REV-4: Tr button lookup — show gloss without selecting the base.
            var trBtn = e.target.closest('.cm-tr-button');
            if (trBtn) {
                e.stopPropagation();
                var word = trBtn.getAttribute('data-word');
                var host = trBtn.closest('.cm-base');
                if (host) showTranslationTooltip(host, word);
                return;
            }

            var item = e.target.closest('.cm-base');
            if (!item || item.classList.contains('cm-matched')) return;

            var word = item.getAttribute('data-word');

            // Deselect any previously selected base
            var prev = basesContainer.querySelector('.cm-base.cm-selected');
            if (prev) prev.classList.remove('cm-selected');

            // Select this one
            item.classList.add('cm-selected');
            selectedBase = word;

            // Mark match start for time bonus
            engine.markMatchStart(word);
            startTimeBonusDisplay();

            CMAudio.select();

            // Show brew button if both selected
            toggleBrewButton();

            // Check hint after brief delay
            setTimeout(function() {
                var hintPartner = engine.getHintPartner(word);
                if (hintPartner) {
                    // Remove any existing shimmer
                    var allPartners = document.querySelectorAll('#cmPartners .cm-partner');
                    for (var i = 0; i < allPartners.length; i++) {
                        allPartners[i].classList.remove('cm-hint-shimmer');
                    }
                    // Add shimmer to the correct partner
                    var target = document.querySelector('#cmPartners .cm-partner[data-word="' + escAttr(hintPartner) + '"]');
                    if (target && !target.classList.contains('cm-matched')) {
                        target.classList.add('cm-hint-shimmer');
                    }
                }
            }, 300);
        });
    }

    if (partnersContainer) {
        partnersContainer.addEventListener('click', function(e) {
            var item = e.target.closest('.cm-partner');
            if (!item || item.classList.contains('cm-matched') || item.classList.contains('cm-eliminated')) return;

            var word = item.getAttribute('data-word');

            // Deselect any previously selected partner
            var prev = partnersContainer.querySelector('.cm-partner.cm-selected');
            if (prev) prev.classList.remove('cm-selected');

            // Select this one
            item.classList.add('cm-selected');
            selectedPartner = word;

            CMAudio.select();

            // Show brew button if both selected
            toggleBrewButton();
        });
    }
}

function toggleBrewButton() {
    var brewBtn = document.getElementById('cmBrewBtn');
    if (!brewBtn) return;

    if (selectedBase && selectedPartner) {
        brewBtn.classList.add('cm-visible');
        brewBtn.disabled = false;
    } else {
        brewBtn.classList.remove('cm-visible');
        brewBtn.disabled = true;
    }
}

function attachBrewListener() {
    var brewBtn = document.getElementById('cmBrewBtn');
    if (!brewBtn) return;

    brewBtn.addEventListener('click', function() {
        if (!selectedBase || !selectedPartner) return;
        brewBtn.disabled = true;
        // REV-7: bonus locks in at the moment of the attempt
        stopTimeBonusDisplay();
        handleBrew();
    });
}

/* ----- REV-7: visible time-bonus indicator ----- */

var timeBonusInterval = null;
var timeBonusStart = 0;

function startTimeBonusDisplay() {
    stopTimeBonusDisplay();
    timeBonusStart = Date.now();
    var el = document.getElementById('cmTimeBonus');
    if (!el) return;
    el.classList.add('cm-visible');
    updateTimeBonusTick();
    timeBonusInterval = setInterval(updateTimeBonusTick, 120);
}

function updateTimeBonusTick() {
    var el = document.getElementById('cmTimeBonus');
    if (!el || !engine || !engine.settings) return;
    if (isPaused) return;
    var settings = engine.settings;
    var max = settings.time_bonus_max || 50;
    var fast = settings.time_bonus_fast_seconds || 5;
    var win = settings.time_bonus_window_seconds || 15;
    var elapsed = (engine.isTimeFrozen && engine.isTimeFrozen())
        ? 0
        : (Date.now() - timeBonusStart) / 1000;
    var bonus;
    if (elapsed <= fast) {
        bonus = max;
    } else if (elapsed < win) {
        bonus = Math.round(max * (1 - (elapsed - fast) / (win - fast)));
    } else {
        bonus = 0;
    }

    el.textContent = '+' + bonus;
    el.classList.remove('cm-time-bonus-gold', 'cm-time-bonus-silver', 'cm-time-bonus-grey');
    if (elapsed <= fast) {
        el.classList.add('cm-time-bonus-gold');
    } else if (elapsed < win) {
        // Midway between fast and window is the gold→silver→grey transition
        var progress = (elapsed - fast) / (win - fast);
        el.classList.add(progress < 0.5 ? 'cm-time-bonus-silver' : 'cm-time-bonus-grey');
    } else {
        el.classList.add('cm-time-bonus-grey');
    }

    if (bonus <= 0) stopTimeBonusDisplay();
}

function stopTimeBonusDisplay() {
    if (timeBonusInterval) { clearInterval(timeBonusInterval); timeBonusInterval = null; }
    var el = document.getElementById('cmTimeBonus');
    if (el) {
        el.classList.remove('cm-visible', 'cm-time-bonus-gold', 'cm-time-bonus-silver', 'cm-time-bonus-grey');
        el.textContent = '';
    }
}

/* ----- 5. handleBrew ----- */

function handleBrew() {
    var base = selectedBase;
    var partner = selectedPartner;
    var result = engine.attemptMatch(base, partner);

    if (!result) {
        resetSelections();
        return;
    }

    if (result.correct) {
        CMAudio.correct();

        // Witch reacts — escalate with streaks
        if (result.streakCount >= 5) {
            setWitchMood('excited', pick(WITCH_STREAK_MSGS));
        } else if (result.streakCount >= 3) {
            setWitchMood('excited', pick(WITCH_STREAK_MSGS));
        } else {
            setWitchMood('happy', pick(WITCH_HAPPY_MSGS));
        }

        // Clear any eliminated partners from previous joker use
        clearEliminatedPartners();

        // Find and mark matched ingredients
        var baseEl = document.querySelector('#cmBases .cm-base[data-word="' + escAttr(base) + '"]');
        var partnerEl = document.querySelector('#cmPartners .cm-partner[data-word="' + escAttr(partner) + '"]');

        if (baseEl) {
            baseEl.classList.remove('cm-selected');
            baseEl.classList.add('cm-matched');
        }
        if (partnerEl) {
            partnerEl.classList.remove('cm-selected', 'cm-hint-shimmer');
            partnerEl.classList.add('cm-matched');
        }

        // Score popup near cauldron
        showScorePopup(result.pointsEarned, document.getElementById('cmCauldronWrap'));

        // Cauldron glow
        var cauldronWrap = document.getElementById('cmCauldronWrap');
        if (cauldronWrap) {
            cauldronWrap.classList.add('cm-cauldron-glow');
            setTimeout(function() {
                cauldronWrap.classList.remove('cm-cauldron-glow');
            }, 800);
        }

        // Build feedback HTML
        var feedbackHtml = '<div class="cm-feedback-collocation">' + escHtml(result.pair.collocation) + '</div>';
        if (result.pair.example) {
            feedbackHtml += '<div class="cm-feedback-example">' + escHtml(result.pair.example) + '</div>';
        }
        var pointsLabel = '+' + result.pointsEarned;
        if (result.timeBonus > 0) pointsLabel += ' (time +' + result.timeBonus + ')';
        feedbackHtml += '<div class="cm-feedback-points">' + pointsLabel + '</div>';

        // Streak bonus display
        if (result.streakBonus > 0) {
            feedbackHtml += '<div class="cm-feedback-points" style="color:#E8725A;">';
            feedbackHtml += 'Streak x' + result.streakCount + '! +' + result.streakBonus;
            feedbackHtml += '</div>';
            CMAudio.streak();
        }

        // Update potion cabinet
        updateCabinet();

        // Update header (score, streak)
        updateHeader();

        // Submit answer to API
        var timeTaken = 0;
        if (engine.chapterState && engine.chapterState.matchStartTimes[base]) {
            timeTaken = Date.now() - engine.chapterState.matchStartTimes[base];
        }
        submitAnswer(
            engine.questionIndex - 1,
            base + ' + ' + partner,
            true,
            timeTaken,
            result.pointsEarned
        );

        // Show feedback, then check completion
        showFeedback('correct', feedbackHtml, 2500);

        resetSelections();

        // After feedback clears, check if chapter is complete
        setTimeout(function() {
            // Each correct match queues one of these 2.6s checks, so a fast
            // learner can have several queued up. If an earlier one has
            // already transitioned the chapter (launched the finale variant
            // or started chapter-complete), bail out so we don't render the
            // chapter-complete screen on top of the variant intro.
            var alreadyTransitioned =
                chapterCompleteInProgress ||
                (engine.chapterState && engine.chapterState.variants);
            if (alreadyTransitioned) return;

            if (engine.isChapterComplete()) {
                // REV-2: if a finale variant is queued, launch it instead of
                // going straight to the chapter-complete screen. Wrapped in
                // try/catch so any render failure falls back to chapter
                // complete rather than leaving the learner on a stuck screen.
                if (engine.chapterState && engine.chapterState.pendingFinale) {
                    var fv = engine.chapterState.pendingFinale;
                    engine.chapterState.variants = [fv];
                    engine.chapterState.variantIndex = 0;
                    engine.chapterState.pendingFinale = null;
                    CMAudio.stopAmbient();
                    try {
                        showVariant(fv);
                    } catch (e) {
                        console.error('[CollocationMatch] Finale variant render failed:', e);
                        handleChapterComplete();
                    }
                } else {
                    handleChapterComplete();
                }
            }
        }, 2600);

    } else {
        // Wrong match
        CMAudio.wrong();

        // Witch reacts — gentle disappointment
        setWitchMood('disappointed', pick(WITCH_SAD_MSGS));

        // Smoke puff on cauldron
        showSmokePuff();

        // REV-5: on the 2nd+ wrong attempt on a given base, reveal the
        // correct collocation and its example. First miss keeps the
        // flavour-only prompt so the answer isn't given away immediately.
        var wfSettings = engine.settings || {};
        var wrongDuration = wfSettings.wrong_feedback_duration_ms || 3000;
        var revealAfter = (wfSettings.wrong_feedback_reveal_after_attempts == null)
            ? 1 : wfSettings.wrong_feedback_reveal_after_attempts;
        var priorWrongs = 0;
        if (engine.chapterState && engine.chapterState.wrongAttemptsPerBase) {
            priorWrongs = (engine.chapterState.wrongAttemptsPerBase[base] || 1) - 1;
        }
        var shouldReveal = result && result.pair && priorWrongs >= revealAfter;

        var wrongHtml = '<div class="cm-feedback-msg">' + escHtml(pick(WRONG_MSGS)) + '</div>';
        if (shouldReveal) {
            var revealColl = result.pair.collocation || '';
            var revealExample = result.pair.example || '';
            wrongHtml += '<div class="cm-feedback-collocation">' + escHtml(revealColl) + '</div>';
            if (revealExample) {
                var highlighted = revealExample;
                if (revealColl) {
                    var esc = revealColl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    highlighted = revealExample.replace(new RegExp(esc, 'i'), function(m) {
                        return '<b>' + escHtml(m) + '</b>';
                    });
                    if (highlighted === revealExample) {
                        highlighted = escHtml(revealExample);
                    }
                } else {
                    highlighted = escHtml(revealExample);
                }
                wrongHtml += '<div class="cm-feedback-example">' + highlighted + '</div>';
            }
        } else {
            wrongHtml += '<div class="cm-feedback-example" style="opacity:0.8;">Try another partner.</div>';
        }
        showFeedback('wrong', wrongHtml, wrongDuration);

        // Deselect both ingredients visually
        var baseEl = document.querySelector('#cmBases .cm-base.cm-selected');
        var partnerEl = document.querySelector('#cmPartners .cm-partner.cm-selected');
        if (baseEl) baseEl.classList.remove('cm-selected');
        if (partnerEl) partnerEl.classList.remove('cm-selected');

        // Submit wrong answer to API
        submitAnswer(
            engine.questionIndex,
            base + ' + ' + partner,
            false,
            0,
            0
        );

        resetSelections();
        updateHeader();
    }
}

function resetSelections() {
    selectedBase = null;
    selectedPartner = null;
    toggleBrewButton();
}

/* ----- 6. showFeedback ----- */

function showFeedback(type, html, duration) {
    // Reuse existing feedback element or create one
    var fb = document.getElementById('cmFeedback');
    if (!fb) {
        fb = document.createElement('div');
        fb.id = 'cmFeedback';
        fb.className = 'cm-feedback';
        document.body.appendChild(fb);
    }

    // Reset classes
    fb.classList.remove('cm-show', 'cm-feedback-correct', 'cm-feedback-wrong');
    fb.className = 'cm-feedback';

    // Set type class
    fb.classList.add(type === 'correct' ? 'cm-feedback-correct' : 'cm-feedback-wrong');

    fb.innerHTML = html;

    // Trigger reflow so animation restarts cleanly
    void fb.offsetWidth;

    // Slide in
    fb.classList.add('cm-show');

    // Slide out after duration
    setTimeout(function() {
        fb.classList.remove('cm-show');
    }, duration);
}

/* ----- 7. showScorePopup ----- */

function showScorePopup(points, targetEl) {
    if (!targetEl || points <= 0) return;

    var popup = document.createElement('div');
    popup.className = 'cm-score-popup';
    popup.textContent = '+' + points;

    // Position near the target element (cauldron)
    var parent = targetEl.closest('.cm-cauldron-area') || targetEl.parentNode;

    popup.style.left = (targetEl.offsetWidth / 2 - 20) + 'px';
    popup.style.top = '-10px';

    if (parent.style.position !== 'absolute' && parent.style.position !== 'relative') {
        parent.style.position = 'relative';
    }

    parent.appendChild(popup);

    // Remove after float-up animation completes
    setTimeout(function() {
        if (popup.parentNode) popup.parentNode.removeChild(popup);
    }, 850);
}

/* ----- Smoke Puff (wrong answer) ----- */

function showSmokePuff() {
    var cauldronWrap = document.getElementById('cmCauldronWrap');
    if (!cauldronWrap) return;

    var area = cauldronWrap.closest('.cm-cauldron-area');
    if (!area) area = cauldronWrap.parentNode;

    for (var i = 0; i < 3; i++) {
        var puff = document.createElement('div');
        puff.className = 'cm-smoke';
        var size = 20 + Math.random() * 30;
        puff.style.width = size + 'px';
        puff.style.height = size + 'px';
        puff.style.left = (cauldronWrap.offsetLeft + cauldronWrap.offsetWidth / 2 - size / 2 + (Math.random() - 0.5) * 40) + 'px';
        puff.style.top = (cauldronWrap.offsetTop - 10 + (Math.random() - 0.5) * 20) + 'px';

        (function(p) {
            area.appendChild(p);
            setTimeout(function() {
                if (p.parentNode) p.parentNode.removeChild(p);
            }, 650);
        })(puff);
    }
}

/* ----- 8. updateCabinet ----- */

function updateCabinet() {
    var cabinetGrid = document.getElementById('cmCabinet');
    if (!cabinetGrid) return;

    var matched = engine.chapterState.matchedPairs;
    var slots = cabinetGrid.querySelectorAll('.cm-cabinet-slot');

    for (var i = 0; i < matched.length && i < slots.length; i++) {
        if (!slots[i].classList.contains('cm-filled')) {
            slots[i].classList.add('cm-filled');
            var colour = engine.chapterState.chapter.potion_colour || '#E8725A';
            slots[i].innerHTML = svgBottle(colour);

            // Play plonk for newly filled slot
            CMAudio.plonk();
        }
    }
}

/* ----- 9. handleChapterComplete ----- */

function handleChapterComplete() {
    if (chapterCompleteInProgress) return;

    // Safety net: if a finale variant is still queued (i.e. the inline
    // dispatch in handleBrew didn't fire for any reason), launch it
    // instead of ending the chapter prematurely. This guarantees the
    // Ch2/3/4 Reverse Brew / Speed Forge / Triple Threat bonus round
    // runs before the Chapter Complete screen ever shows.
    if (engine && engine.chapterState && engine.chapterState.pendingFinale) {
        var pendingFv = engine.chapterState.pendingFinale;
        engine.chapterState.variants = [pendingFv];
        engine.chapterState.variantIndex = 0;
        engine.chapterState.pendingFinale = null;
        CMAudio.stopAmbient();
        showVariant(pendingFv);
        return;
    }

    chapterCompleteInProgress = true;

    stopTimeBonusDisplay(); // REV-7: tear down ticker on scene change
    CMAudio.stopAmbient();
    CMAudio.chapterComplete();

    completedChapters++;

    setTimeout(function() {
        var results = engine.completeChapter();
        showChapterComplete(results);
    }, 500);
}

var UPGRADES = [
    'Bronze Trim \u2014 Your cauldron gleams with a bronze rim!',
    'Blue Flame \u2014 The bubbles shimmer with a mystical blue!',
    'Golden Stirrer \u2014 A magical stirring rod appears!',
    'Enchanted Glow \u2014 Your cauldron pulses with golden light!',
    'Master\'s Cauldron \u2014 All enchantments active!'
];

function showChapter5() {
    var variant = engine.getCurrentVariant();
    if (variant) {
        showVariant(variant);
    }
}

function showVariant(variant) {
    showVariantIntro(variant, function() {
        if (variant.type === 'triple') {
            showTripleThreat(variant);
        } else if (variant.type === 'reverse') {
            showReverseBrew(variant);
        } else if (variant.type === 'speed') {
            showSpeedForge(variant);
        }
    });
}

/**
 * Instruction screen shown before each variant activity. Nothing ticks
 * down until the learner taps Begin, so the Speed Forge timer (and the
 * Triple/Reverse flows) always start from a known "player is ready" state.
 */
function showVariantIntro(variant, onStart) {
    var isCh5 = currentChapterIndex === 4;
    var info = variantInstructions(variant.type, isCh5);

    showScreen(function(screen) {
        var headerEl = renderHeader();
        screen.appendChild(headerEl);
        setupSoundToggle();

        var content = el('div', 'cm-variant-intro');
        var html = '<div class="cm-witch-wrap cm-witch-idle" style="margin:0 auto 12px">' +
            svgWitch() + '</div>';
        html += '<div class="cm-variant-label">' + escHtml(info.label) + '</div>';
        html += '<div class="cm-variant-intro-title">' + escHtml(info.title) + '</div>';
        html += '<div class="cm-activity-instructions">';
        html += '<div class="cm-activity-instructions-title">How to play</div>';
        html += '<ol class="cm-activity-instructions-list">';
        for (var i = 0; i < info.steps.length; i++) {
            html += '<li>' + info.steps[i] + '</li>';
        }
        html += '</ol>';
        if (info.hint) {
            html += '<div class="cm-activity-instructions-hint">' + info.hint + '</div>';
        }
        html += '</div>';
        html += '<button class="cm-btn cm-btn-gold" id="cmVariantStart">' +
            escHtml(info.startLabel) + '</button>';
        content.innerHTML = html;
        screen.appendChild(content);

        var startBtn = document.getElementById('cmVariantStart');
        if (startBtn) {
            startBtn.addEventListener('click', function() {
                startBtn.disabled = true;
                CMAudio.tap();
                onStart();
            });
        }
    });
}

function variantInstructions(type, isCh5) {
    if (type === 'triple') {
        return {
            label: 'Triple Threat',
            title: isCh5 ? 'Match three expressions to their meanings' : 'Brew three potions at once',
            steps: isCh5 ? [
                'Tap a slot on the left to make it active.',
                'Tap the word on the right that means the same thing.',
                'Fill all three slots, then hit <b>Brew All!</b> to finish them in one go.'
            ] : [
                'Tap an empty slot on the left to make it active.',
                'Tap the partner that completes that collocation.',
                'Fill all three, then hit <b>Brew All!</b> to brew them together.'
            ],
            hint: 'Tap an assigned slot to release its partner and try a different word.',
            startLabel: 'Let\u2019s Brew! \u2192'
        };
    }
    if (type === 'reverse') {
        // Reverse Brew always draws from the Ch1-4 collocation pool
        // (even inside Ch5 via _setupChapter5's review pool), so the
        // instructions stay collocation-focused regardless of chapter.
        return {
            label: 'Reverse Brew',
            title: 'Fill in the missing ingredients',
            steps: [
                'Read the sentence carefully \u2014 one collocation is missing.',
                'Pick the correct <b>Base</b> word from the first shelf.',
                'Pick the correct <b>Partner</b> word from the second shelf.',
                'Hit <b>Brew!</b> to restore the sentence.'
            ],
            hint: 'Take your time \u2014 there is no clock on this round.',
            startLabel: 'Begin \u2192'
        };
    }
    if (type === 'speed') {
        var seconds = (engine && engine.settings && engine.settings.speed_forge_timer_seconds) || 8;
        // Speed Forge always draws from the Ch1-4 collocation pool
        // (even inside Ch5 via _setupChapter5's review pool), so the
        // instructions stay collocation-focused regardless of chapter.
        return {
            label: 'Speed Forge',
            title: 'Grab the right partner before time runs out',
            steps: [
                'A single base word appears at the top of the screen.',
                'Four possible partners show below it.',
                'Tap the right partner before the timer hits zero.'
            ],
            hint: 'You have about ' + seconds + ' seconds once you begin. Wrong taps dim that option; keep trying with the others.',
            startLabel: 'Start Timer \u2192'
        };
    }
    return { label: '', title: '', steps: [], hint: '', startLabel: 'Begin \u2192' };
}

function advanceToNextVariant() {
    var next = engine.advanceVariant();
    if (!next) {
        handleChapterComplete();
        return;
    }
    // showVariant shows its own intro screen — no need for an extra transition card.
    showVariant(next);
}

function showTripleThreat(variant) {
    var pairs = variant.data;
    var bases = [];
    var partners = [];
    for (var i = 0; i < pairs.length; i++) {
        bases.push(pairs[i].base);
        partners.push(pairs[i].partner);
    }
    CMEngine.shuffle(partners);

    var assignments = {};

    showScreen(function(screen) {
        var headerEl = renderHeader();
        screen.appendChild(headerEl);
        setupSoundToggle();

        // Ch5 is meaning-matching (idiom <-> single-word synonym); Ch1-4
        // finales are collocation-matching. Swap instruction text only.
        var isCh5 = currentChapterIndex === 4;
        var tripleInstruction = isCh5
            ? 'Match each expression to its meaning, then brew them together!'
            : 'Match all three pairs, then brew them together!';
        var content = el('div', 'cm-triple');
        var html = '<div class="cm-variant-label">Triple Threat</div>' +
            '<div class="cm-triple-title">' + tripleInstruction + '</div>';
        if (isCh5) {
            html += '<div class="cm-triple-subtitle" style="font-size:13px;color:rgba(255,248,240,0.6);font-style:italic;margin-top:-4px;margin-bottom:8px;text-align:center;">' +
                'These are common English expressions. Match each one to a word that means the same thing.' +
                '</div>';
        }
        html += '<div class="cm-triple-grid">';

        for (var i = 0; i < bases.length; i++) {
            html += '<div class="cm-triple-row">' +
                '<div class="cm-triple-base">' + escHtml(bases[i]) + '</div>' +
                '<div class="cm-triple-arrow">\u2192</div>' +
                '<div class="cm-triple-partner-slot" data-base="' + escAttr(bases[i]) + '">' +
                '<span style="color:rgba(255,248,240,0.3)">tap to assign</span></div>' +
                '</div>';
        }
        html += '</div>';

        html += '<div class="cm-triple-options">';
        for (var i = 0; i < partners.length; i++) {
            html += '<div class="cm-triple-option" data-partner="' + escAttr(partners[i]) + '">' +
                escHtml(partners[i]) + '</div>';
        }
        html += '</div>';

        html += '<button class="cm-brew-btn" id="cmBrewAll" disabled>Brew All!</button>';
        content.innerHTML = html;
        screen.appendChild(content);

        // Currently selected slot
        var activeSlot = null;

        // Slot click: select it for assignment
        var slots = content.querySelectorAll('.cm-triple-partner-slot');
        for (var i = 0; i < slots.length; i++) {
            (function(slot) {
                slot.addEventListener('click', function() {
                    CMAudio.select();
                    var base = slot.getAttribute('data-base');
                    // If slot has assignment, release it
                    if (assignments[base]) {
                        var releasedPartner = assignments[base];
                        delete assignments[base];
                        slot.innerHTML = '<span style="color:rgba(255,248,240,0.3)">tap to assign</span>';
                        slot.classList.remove('cm-assigned');
                        // Un-grey the option
                        var opts = content.querySelectorAll('.cm-triple-option');
                        for (var j = 0; j < opts.length; j++) {
                            if (opts[j].getAttribute('data-partner') === releasedPartner) {
                                opts[j].classList.remove('cm-used');
                            }
                        }
                    }
                    // Mark this slot as active
                    for (var j = 0; j < slots.length; j++) {
                        slots[j].style.borderColor = '';
                    }
                    slot.style.borderColor = '#F5C542';
                    activeSlot = base;
                    updateBrewAllBtn();
                });
            })(slots[i]);
        }

        // Option click: assign to active slot
        var options = content.querySelectorAll('.cm-triple-option');
        for (var i = 0; i < options.length; i++) {
            (function(opt) {
                opt.addEventListener('click', function() {
                    if (opt.classList.contains('cm-used')) return;
                    CMAudio.select();
                    var partner = opt.getAttribute('data-partner');

                    // Find a slot to assign to: prefer activeSlot, else first empty
                    var targetBase = activeSlot;
                    if (!targetBase || assignments[targetBase]) {
                        targetBase = null;
                        for (var j = 0; j < bases.length; j++) {
                            if (!assignments[bases[j]]) {
                                targetBase = bases[j];
                                break;
                            }
                        }
                    }
                    if (!targetBase) return;

                    assignments[targetBase] = partner;
                    opt.classList.add('cm-used');

                    // Update slot display
                    for (var j = 0; j < slots.length; j++) {
                        if (slots[j].getAttribute('data-base') === targetBase) {
                            slots[j].textContent = partner;
                            slots[j].classList.add('cm-assigned');
                            slots[j].style.borderColor = '';
                        }
                    }

                    // Move activeSlot to next empty
                    activeSlot = null;
                    for (var j = 0; j < bases.length; j++) {
                        if (!assignments[bases[j]]) {
                            activeSlot = bases[j];
                            for (var k = 0; k < slots.length; k++) {
                                if (slots[k].getAttribute('data-base') === bases[j]) {
                                    slots[k].style.borderColor = '#F5C542';
                                }
                            }
                            break;
                        }
                    }
                    updateBrewAllBtn();
                });
            })(options[i]);
        }

        function updateBrewAllBtn() {
            var allAssigned = true;
            for (var j = 0; j < bases.length; j++) {
                if (!assignments[bases[j]]) { allAssigned = false; break; }
            }
            var btn = document.getElementById('cmBrewAll');
            if (btn) btn.disabled = !allAssigned;
            if (btn && allAssigned) btn.classList.add('cm-visible');
            else if (btn) btn.classList.remove('cm-visible');
        }

        // Brew All button
        var brewAllBtn = document.getElementById('cmBrewAll');
        if (brewAllBtn) {
            brewAllBtn.addEventListener('click', function() {
                var assignArr = [];
                for (var j = 0; j < bases.length; j++) {
                    assignArr.push({ base: bases[j], partner: assignments[bases[j]] });
                }
                var result = engine.attemptTripleMatch(assignArr);
                if (!result) return;

                if (result.allCorrect) {
                    brewAllBtn.disabled = true;
                    CMAudio.correct();
                    // Show celebration
                    var feedHtml = '<div class="cm-feedback-collocation">All three potions brewed!</div>';
                    for (var j = 0; j < pairs.length; j++) {
                        feedHtml += '<div style="font-size:13px;margin-top:4px;">' +
                            escHtml(pairs[j].collocation) + '</div>';
                    }
                    if (result.pointsEarned > 0) {
                        feedHtml += '<div class="cm-feedback-points">+' + result.pointsEarned + ' Alchemy Points</div>';
                    }
                    showFeedback('correct', feedHtml, 3000);
                    updateHeader();

                    // Submit answers
                    for (var j = 0; j < pairs.length; j++) {
                        submitAnswer(engine.questionIndex - pairs.length + j,
                            pairs[j].base + ' + ' + pairs[j].partner, true, 0,
                            Math.round(result.pointsEarned / pairs.length));
                    }

                    setTimeout(function() {
                        advanceToNextVariant();
                    }, 3200);
                } else {
                    CMAudio.overflow();
                    showFeedback('wrong',
                        '<div class="cm-feedback-msg">The cauldron overflows! Not all recipes were correct. Try again!</div>',
                        2000);

                    // Reset assignments
                    assignments = {};
                    activeSlot = bases[0];
                    setTimeout(function() {
                        for (var j = 0; j < slots.length; j++) {
                            slots[j].innerHTML = '<span style="color:rgba(255,248,240,0.3)">tap to assign</span>';
                            slots[j].classList.remove('cm-assigned');
                            slots[j].style.borderColor = '';
                        }
                        slots[0].style.borderColor = '#F5C542';
                        for (var j = 0; j < options.length; j++) {
                            options[j].classList.remove('cm-used');
                        }
                        updateBrewAllBtn();
                    }, 500);
                }
            });
        }

        // Auto-select first slot
        if (slots[0]) {
            activeSlot = bases[0];
            slots[0].style.borderColor = '#F5C542';
        }
    });
}

function showReverseBrew(variant) {
    var pair = variant.data;

    // Create blanked sentence — try exact match, then case-insensitive regex
    var sentence = pair.example;
    var collocation = pair.collocation;
    var blanked = sentence.replace(collocation, '______');
    if (blanked === sentence) {
        // Case-insensitive regex replacement
        var escaped = collocation.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        var re = new RegExp(escaped, 'i');
        blanked = sentence.replace(re, '______');
    }
    if (blanked === sentence) {
        // Final fallback: blank the base + partner words individually
        var words = [pair.base, pair.partner];
        blanked = sentence;
        for (var wi = 0; wi < words.length; wi++) {
            var esc = words[wi].replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            blanked = blanked.replace(new RegExp(esc, 'i'), '___');
        }
    }

    // Build distractors from all chapters
    var allBases = [];
    var allPartners = [];
    var chapters = GAME_CONFIG.chapters || [];
    for (var i = 0; i < chapters.length; i++) {
        for (var j = 0; j < chapters[i].pairs.length; j++) {
            var p = chapters[i].pairs[j];
            if (p.base !== pair.base) allBases.push(p.base);
            if (p.partner !== pair.partner) allPartners.push(p.partner);
        }
    }
    CMEngine.shuffle(allBases);
    CMEngine.shuffle(allPartners);

    var baseOptions = [pair.base].concat(allBases.slice(0, 3));
    var partnerOptions = [pair.partner].concat(allPartners.slice(0, 3));
    CMEngine.shuffle(baseOptions);
    CMEngine.shuffle(partnerOptions);

    var selBase = null;
    var selPartner = null;

    showScreen(function(screen) {
        var headerEl = renderHeader();
        screen.appendChild(headerEl);
        setupSoundToggle();

        // Reverse Brew always uses Ch1-4 collocation content, so the
        // instruction stays collocation-focused even inside Ch5.
        var reverseInstruction = 'Which ingredients complete this potion?';
        var content = el('div', 'cm-reverse');
        var html = '<div class="cm-variant-label">Reverse Brew</div>' +
            '<div class="cm-reverse-title">' + reverseInstruction + '</div>';
        html += '<div class="cm-reverse-sentence">' + escHtml(blanked) + '</div>';

        html += '<div class="cm-shelf"><div class="cm-shelf-label">Base Word</div>' +
            '<div class="cm-shelf-items">';
        for (var i = 0; i < baseOptions.length; i++) {
            html += '<div class="cm-ingredient cm-base" data-base="' + escAttr(baseOptions[i]) + '">' +
                escHtml(baseOptions[i]) + '</div>';
        }
        html += '</div></div>';

        html += '<div class="cm-shelf"><div class="cm-shelf-label">Partner</div>' +
            '<div class="cm-shelf-items">';
        for (var i = 0; i < partnerOptions.length; i++) {
            html += '<div class="cm-ingredient cm-partner" data-partner="' + escAttr(partnerOptions[i]) + '">' +
                escHtml(partnerOptions[i]) + '</div>';
        }
        html += '</div></div>';

        html += '<button class="cm-brew-btn" id="cmReverseBrew" disabled>Brew!</button>';
        content.innerHTML = html;
        screen.appendChild(content);

        // Attach listeners
        var baseEls = content.querySelectorAll('.cm-base');
        for (var i = 0; i < baseEls.length; i++) {
            (function(el) {
                el.addEventListener('click', function() {
                    CMAudio.select();
                    for (var j = 0; j < baseEls.length; j++) baseEls[j].classList.remove('cm-selected');
                    el.classList.add('cm-selected');
                    selBase = el.getAttribute('data-base');
                    checkReverseBrew();
                });
            })(baseEls[i]);
        }

        var partnerEls = content.querySelectorAll('.cm-partner');
        for (var i = 0; i < partnerEls.length; i++) {
            (function(el) {
                el.addEventListener('click', function() {
                    CMAudio.select();
                    for (var j = 0; j < partnerEls.length; j++) partnerEls[j].classList.remove('cm-selected');
                    el.classList.add('cm-selected');
                    selPartner = el.getAttribute('data-partner');
                    checkReverseBrew();
                });
            })(partnerEls[i]);
        }

        function checkReverseBrew() {
            var btn = document.getElementById('cmReverseBrew');
            if (selBase && selPartner) {
                if (btn) { btn.disabled = false; btn.classList.add('cm-visible'); }
            } else {
                if (btn) { btn.disabled = true; btn.classList.remove('cm-visible'); }
            }
        }

        var brewBtn = document.getElementById('cmReverseBrew');
        if (brewBtn) {
            brewBtn.addEventListener('click', function() {
                var result = engine.attemptReverseBrew(selBase, selPartner);
                if (!result) return;

                if (result.correct) {
                    brewBtn.disabled = true;
                    CMAudio.correct();
                    showFeedback('correct',
                        '<div class="cm-feedback-collocation">' + escHtml(pair.collocation) + '</div>' +
                        '<div class="cm-feedback-example">' + escHtml(pair.example) + '</div>' +
                        (result.pointsEarned > 0 ? '<div class="cm-feedback-points">+' + result.pointsEarned + ' Alchemy Points</div>' : ''),
                        2500);
                    updateHeader();
                    submitAnswer(engine.questionIndex - 1, pair.base + ' + ' + pair.partner, true, 0, result.pointsEarned);
                    setTimeout(function() { advanceToNextVariant(); }, 2700);
                } else {
                    CMAudio.wrong();
                    showFeedback('wrong',
                        '<div class="cm-feedback-msg">' + pick(WRONG_MSGS) + '</div>', 1500);
                    // Deselect
                    for (var j = 0; j < baseEls.length; j++) baseEls[j].classList.remove('cm-selected');
                    for (var j = 0; j < partnerEls.length; j++) partnerEls[j].classList.remove('cm-selected');
                    selBase = null;
                    selPartner = null;
                    checkReverseBrew();
                }
            });
        }
    });
}

function showSpeedForge(variant) {
    var pair = variant.data;
    var distractors = pair._distractors || [];
    var options = [pair.partner].concat(distractors);
    CMEngine.shuffle(options);

    var timerSeconds = engine.settings.speed_forge_timer_seconds || 8;
    // If freeze joker is available, allow using it to add 5 seconds
    var frozenBonus = engine.isTimeFrozen() ? 5 : 0;
    var timeLeft = timerSeconds + frozenBonus;
    var speedTimer = null;
    var answered = false;

    showScreen(function(screen) {
        var headerEl = renderHeader();
        screen.appendChild(headerEl);
        setupSoundToggle();

        // Speed Forge always uses Ch1-4 collocation content, so the
        // instruction stays collocation-focused even inside Ch5.
        var speedInstruction = 'Quick! Find the right partner!';
        var content = el('div', 'cm-speed');
        var html = '<div class="cm-variant-label">Speed Forge</div>' +
            '<div class="cm-speed-title">' + speedInstruction + '</div>';
        html += '<div class="cm-speed-timer" id="cmSpeedTimer">' + timeLeft + '</div>' +
            '<div class="cm-speed-base">' + escHtml(pair.base) + '</div>' +
            '<div class="cm-speed-options">';

        for (var i = 0; i < options.length; i++) {
            html += '<div class="cm-speed-option" data-partner="' + escAttr(options[i]) + '">' +
                escHtml(options[i]) + '</div>';
        }
        html += '</div>';
        content.innerHTML = html;
        screen.appendChild(content);

        // Attach option listeners
        var optEls = content.querySelectorAll('.cm-speed-option');
        for (var i = 0; i < optEls.length; i++) {
            (function(opt) {
                opt.addEventListener('click', function() {
                    if (answered) return;
                    var selected = opt.getAttribute('data-partner');
                    var result = engine.attemptSpeedForge(selected);
                    if (!result) return;

                    if (result.correct) {
                        answered = true;
                        clearInterval(speedTimer);
                        opt.classList.add('cm-correct-flash');
                        CMAudio.correct();
                        showFeedback('correct',
                            '<div class="cm-feedback-collocation">' + escHtml(pair.collocation) + '</div>' +
                            '<div class="cm-feedback-example">' + escHtml(pair.example) + '</div>' +
                            (result.pointsEarned > 0 ? '<div class="cm-feedback-points">+' + result.pointsEarned + ' Alchemy Points</div>' : ''),
                            2500);
                        updateHeader();
                        submitAnswer(engine.questionIndex - 1, pair.base + ' + ' + pair.partner, true, 0, result.pointsEarned);
                        setTimeout(function() { advanceToNextVariant(); }, 2700);
                    } else {
                        opt.classList.add('cm-wrong-flash');
                        CMAudio.wrong();
                        setTimeout(function() {
                            opt.classList.remove('cm-wrong-flash');
                            opt.style.opacity = '0.4';
                            opt.style.pointerEvents = 'none';
                        }, 400);
                    }
                });
            })(optEls[i]);
        }

        // Start countdown
        speedTimer = setInterval(function() {
            if (isPaused) return; // REV-6: pause freezes the Speed Forge timer
            timeLeft--;
            var timerEl = document.getElementById('cmSpeedTimer');
            if (timerEl) {
                timerEl.textContent = timeLeft;
                if (timeLeft <= 3) {
                    timerEl.classList.add('cm-urgent');
                    CMAudio.tick();
                }
            }
            if (timeLeft <= 0) {
                clearInterval(speedTimer);
                if (!answered) {
                    answered = true;
                    engine.speedForgeTimeout();
                    // Highlight correct answer
                    for (var j = 0; j < optEls.length; j++) {
                        if (optEls[j].getAttribute('data-partner') === pair.partner) {
                            optEls[j].classList.add('cm-correct-flash');
                        }
                    }
                    showFeedback('wrong',
                        '<div class="cm-feedback-msg">Time\'s up!</div>' +
                        '<div style="margin-top:4px;font-size:14px;">The answer was: <b>' + escHtml(pair.collocation) + '</b></div>',
                        2500);
                    submitAnswer(engine.questionIndex - 1, 'timeout', false, timerSeconds * 1000, 0);
                    setTimeout(function() { advanceToNextVariant(); }, 2700);
                }
            }
        }, 1000);
    });
}


/**
 * Returns every potion brewed during `chapterIdx`, pulled from
 * engine.allBrewedPotions (which includes classic matches, Triple
 * Threat pairs, and — after the engine changes paired with this —
 * Reverse Brew / Speed Forge finale pairs).
 */
function collectChapterBrewed(chapterIdx) {
    if (!engine || !engine.allBrewedPotions) return [];
    var out = [];
    for (var i = 0; i < engine.allBrewedPotions.length; i++) {
        if (engine.allBrewedPotions[i].chapterIndex === chapterIdx) {
            out.push(engine.allBrewedPotions[i]);
        }
    }
    return out;
}

function showChapterComplete(results) {
    CMAudio.stopAmbient();

    showScreen(function(screen) {
        var content = el('div', 'cm-chapter-complete');

        // Celebrating witch
        var html = '<div class="cm-witch-wrap cm-witch-celebrating" id="cmWitch" style="margin:0 auto 12px">' +
            svgWitch() + '</div>';
        html += '<div class="cm-complete-title">Chapter Complete!</div>';

        // Stars
        html += '<div class="cm-stars">';
        for (var i = 0; i < 3; i++) {
            if (i < results.stars) {
                html += '<span class="cm-star cm-filled" style="animation-delay:' + (i * 0.2) + 's">&#9733;</span>';
            } else {
                html += '<span class="cm-star" style="color:rgba(255,248,240,0.2)">&#9734;</span>';
            }
        }
        html += '</div>';

        // Stats
        var accuracy = results.totalPairs > 0
            ? Math.round(results.firstTryCount / results.totalPairs * 100) : 0;
        var timeStr = formatElapsed(results.timeElapsed);

        html += '<div class="cm-complete-stats">' +
            '<div class="cm-complete-stat"><div class="cm-complete-stat-value" style="color:#4CAF50">' + accuracy + '%</div><div class="cm-complete-stat-label">First Try</div></div>' +
            '<div class="cm-complete-stat"><div class="cm-complete-stat-value" style="color:#F5C542">' + engine.score + '</div><div class="cm-complete-stat-label">Total Score</div></div>' +
            '<div class="cm-complete-stat"><div class="cm-complete-stat-value" style="color:#E8725A">' + timeStr + '</div><div class="cm-complete-stat-label">Time</div></div>' +
            '</div>';

        // Bonus lines
        if (results.chapterBonus > 0) {
            html += '<div class="cm-bonus-line">+' + results.chapterBonus + ' Chapter Bonus!</div>';
        }
        if (results.isPerfect) {
            html += '<div class="cm-bonus-line" style="font-size:16px;">Perfect Chapter!</div>';
        }

        // Cauldron upgrade
        var upgradeIdx = results.chapterIndex;
        if (upgradeIdx >= 0 && upgradeIdx < UPGRADES.length) {
            html += '<div class="cm-upgrade-notice">New Upgrade: ' + UPGRADES[upgradeIdx] + '</div>';
        }

        // Post-round summary: the potions this learner just brewed, with
        // their example sentences. Shown here (not before the chapter)
        // so the pairs are tied to what they actually practised.
        var brewed = collectChapterBrewed(results.chapterIndex);
        if (brewed.length > 0) {
            html += '<div class="cm-brew-summary">';
            html += '<div class="cm-brew-summary-label">Potions you brewed</div>';
            for (var bi = 0; bi < brewed.length; bi++) {
                var bp = brewed[bi];
                var bColour = bp.potionColour || results.potionColour || '#F5C542';
                var bColl = (bp.pair && bp.pair.collocation) || '';
                var bExample = (bp.pair && bp.pair.example) || '';
                var bHighlighted = bExample;
                if (bExample && bColl) {
                    var bEsc = bColl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    bHighlighted = bExample.replace(new RegExp(bEsc, 'i'), function(m) {
                        return '<b>' + escHtml(m) + '</b>';
                    });
                    if (bHighlighted === bExample) {
                        bHighlighted = escHtml(bExample);
                    }
                } else {
                    bHighlighted = escHtml(bExample);
                }
                html += '<div class="cm-brew-summary-item" style="border-left-color:' + bColour + '">';
                html += '<div class="cm-brew-summary-collocation">' + escHtml(bColl) + '</div>';
                if (bExample) {
                    html += '<div class="cm-brew-summary-example">' + bHighlighted + '</div>';
                }
                html += '</div>';
            }
            html += '</div>';
        }

        content.innerHTML = html;

        // Primary advance button (routes through the queue — REV-6)
        var isFinal = isFinalInQueue();
        var btnText = isFinal ? 'See Results' : 'Next Chapter';
        var btn = el('button', 'cm-btn cm-btn-gold', btnText + ' \u2192');
        btn.style.marginTop = '20px';
        btn.addEventListener('click', function() {
            btn.disabled = true;
            CMAudio.tap();
            if (isFinal) {
                showGameComplete();
            } else {
                goToNextInQueue();
            }
        });
        content.appendChild(btn);

        // REV-6: Skip to Master's Challenge — only meaningful on Full/Quick
        // routes that still have a pre-Ch5 chapter left in the queue.
        var mastersIndex = engine.getChapterCount() - 1;
        var masterAlreadyDone = (currentChapterIndex === mastersIndex);
        var masterInQueueAfterHere = false;
        for (var qi = queuePosition + 1; qi < chapterQueue.length; qi++) {
            if (chapterQueue[qi] === mastersIndex) { masterInQueueAfterHere = true; break; }
        }
        var canSkip = gameRoute !== 'single'
            && !masterAlreadyDone
            && !isFinal;
        if (canSkip) {
            var skipBtn = el('button', 'cm-btn cm-btn-ghost', 'Skip to Master\'s Challenge \u2192');
            skipBtn.style.marginTop = '10px';
            skipBtn.addEventListener('click', function() {
                skipBtn.disabled = true;
                btn.disabled = true;
                CMAudio.tap();
                // REV-6 refinement: tell the engine which chapters got
                // skipped so Ch5 can append catch-up variant rounds for
                // their pairs. Must happen BEFORE the Ch5 transition,
                // since _setupChapter5 reads skippedChapterIndices.
                if (engine.markChaptersSkipped) {
                    engine.markChaptersSkipped(currentChapterIndex);
                }
                // Collapse the remainder of the queue into just Ch5.
                var head = chapterQueue.slice(0, queuePosition + 1);
                chapterQueue = masterInQueueAfterHere
                    ? head.concat([mastersIndex])
                    : head.concat([mastersIndex]);
                queuePosition = chapterQueue.length - 2; // goToNextInQueue will ++
                goToNextInQueue();
            });
            content.appendChild(skipBtn);
        }

        screen.appendChild(content);
    });
}

function showGameComplete() {
    CMAudio.stopAmbient();
    CMAudio.gameComplete();

    var results = engine.getGameResults();

    showScreen(function(screen) {
        var content = el('div', 'cm-end');

        // Celebrating witch
        var html = '<div class="cm-witch-wrap cm-witch-celebrating" id="cmWitch" style="margin:0 auto 12px">' +
            svgWitch() + '</div>';

        // Title and rank
        html += '<div class="cm-end-title">Journey Complete!</div>' +
            '<div class="cm-end-subtitle">Your potions have filled the cabinet</div>' +
            '<div class="cm-end-rank">' + escHtml(results.title) + '</div>';

        // Average stars
        html += '<div class="cm-stars" style="margin-bottom:16px">';
        var roundedStars = Math.round(results.avgStars);
        for (var i = 0; i < 3; i++) {
            if (i < roundedStars) {
                html += '<span class="cm-star cm-filled">&#9733;</span>';
            } else {
                html += '<span class="cm-star" style="color:rgba(255,248,240,0.2)">&#9734;</span>';
            }
        }
        html += '</div>';

        // Stats row
        html += '<div class="cm-end-stats">' +
            '<div class="cm-end-stat"><div class="cm-end-stat-value" style="color:#F5C542">' + results.score + '</div><div class="cm-end-stat-label">Score</div></div>' +
            '<div class="cm-end-stat"><div class="cm-end-stat-value" style="color:#4CAF50">' + results.accuracy + '%</div><div class="cm-end-stat-label">Accuracy</div></div>' +
            '<div class="cm-end-stat"><div class="cm-end-stat-value" style="color:#E8725A">' + results.bestStreak + '</div><div class="cm-end-stat-label">Best Streak</div></div>' +
            '<div class="cm-end-stat"><div class="cm-end-stat-value" style="color:#9B59B6">' + results.allPotions.length + '</div><div class="cm-end-stat-label">Potions</div></div>' +
            '</div>';

        // Chapter star breakdown
        html += '<div style="margin:16px 0;width:100%"><div style="font-size:13px;color:rgba(255,248,240,0.5);margin-bottom:8px;text-align:center">Chapter Results</div>';
        for (var i = 0; i < results.chapterResults.length; i++) {
            var cr = results.chapterResults[i];
            var starStr = '';
            for (var j = 0; j < 3; j++) {
                starStr += j < cr.stars ? '&#9733;' : '&#9734;';
            }
            html += '<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 8px;font-size:13px">' +
                '<span style="color:rgba(255,248,240,0.7)">' + escHtml(cr.chapterTitle) + '</span>' +
                '<span style="color:#F5C542">' + starStr + '</span></div>';
        }
        html += '</div>';

        // Recipe Book
        html += '<div class="cm-recipe-book"><div class="cm-recipe-title">Recipe Book</div>';
        for (var i = 0; i < results.allPotions.length; i++) {
            var pot = results.allPotions[i];
            html += '<div class="cm-recipe-item" style="border-left-color:' + (pot.potionColour || '#F5C542') + '">' +
                '<div class="cm-recipe-collocation">' + escHtml(pot.pair.collocation) + '</div>' +
                '<div class="cm-recipe-example">' + escHtml(pot.pair.example) + '</div>' +
                '</div>';
        }
        html += '</div>';

        content.innerHTML = html;

        // Finish button
        var finBtn = el('button', 'cm-btn cm-btn-gold', 'Finish \u2192');
        finBtn.style.marginTop = '20px';
        finBtn.addEventListener('click', function() {
            finishAndRedirect(finBtn);
        });
        content.appendChild(finBtn);

        // REV-6: Review Mode — replay each brewed potion as a flashcard
        if (results.allPotions && results.allPotions.length > 0) {
            var reviewBtn = el('button', 'cm-btn cm-btn-primary', 'Review Mode');
            reviewBtn.style.marginTop = '10px';
            reviewBtn.style.marginBottom = '40px';
            reviewBtn.addEventListener('click', function() {
                CMAudio.tap();
                showReviewMode(results);
            });
            content.appendChild(reviewBtn);
        } else {
            finBtn.style.marginBottom = '40px';
        }

        screen.appendChild(content);
    });
}

/**
 * REV-6: finish POST + redirect, reused by Finish and Review Mode Done.
 */
function finishAndRedirect(btn) {
    CMAudio.tap();
    window.location.href = '../../index.html';
}

/**
 * REV-6: Review Mode — self-paced flashcards for every potion brewed
 * this session. Collocation + example + (optional) Turkish gloss. No
 * scoring; tapping Done runs the same finish POST as the Finish button.
 */
function showReviewMode(results) {
    var potions = (results && results.allPotions) || [];
    if (potions.length === 0) return;
    var idx = 0;

    function render() {
        showScreen(function(screen) {
            var pot = potions[idx];
            var pair = pot.pair || {};
            var colour = pot.potionColour || '#F5C542';

            var html = '<div class="cm-review">';
            html += '<div class="cm-review-meta">Review ' + (idx + 1) + ' of ' + potions.length + '</div>';
            html += '<div class="cm-review-card" style="border-left-color:' + colour + '">';
            html += '<div class="cm-review-collocation">' + escHtml(pair.collocation || '') + '</div>';
            if (pair.example) {
                html += '<div class="cm-review-example">' + escHtml(pair.example) + '</div>';
            }
            if (pair.translation_tr) {
                html += '<div class="cm-review-translation">' + escHtml(pair.translation_tr) + '</div>';
            }
            html += '</div>';

            html += '<div class="cm-review-nav">';
            html += '<button class="cm-btn cm-btn-primary" id="cmReviewPrev"' + (idx === 0 ? ' disabled' : '') + '>\u2190 Prev</button>';
            html += '<button class="cm-btn cm-btn-primary" id="cmReviewNext"' + (idx === potions.length - 1 ? ' disabled' : '') + '>Next \u2192</button>';
            html += '</div>';
            html += '<button class="cm-btn cm-btn-gold" id="cmReviewDone" style="margin-top:16px">Done</button>';
            html += '</div>';

            screen.innerHTML = html;

            var prevBtn = document.getElementById('cmReviewPrev');
            var nextBtn = document.getElementById('cmReviewNext');
            var doneBtn = document.getElementById('cmReviewDone');
            if (prevBtn) prevBtn.addEventListener('click', function() {
                if (idx > 0) { idx--; CMAudio.tap(); render(); }
            });
            if (nextBtn) nextBtn.addEventListener('click', function() {
                if (idx < potions.length - 1) { idx++; CMAudio.tap(); render(); }
            });
            if (doneBtn) doneBtn.addEventListener('click', function() {
                finishAndRedirect(doneBtn);
            });
        });
    }
    render();
}

// Return the init function from the IIFE
return function cmInit(config, area) {
    try {
        gameArea = area;
        document.body.classList.add('cm-active');

        wrapper = el('div', 'cm-game');
        gameArea.innerHTML = '';
        gameArea.appendChild(wrapper);

        engine = CMEngine.create(config);
        audio = CMAudio;
        gameStartTime = Date.now();
        startElapsedTimer();

        // Atmospheric particles
        var particles = createParticles();
        document.body.appendChild(particles);

        // REV-6: chapter selector runs first; defaults to Full Brew on "Begin".
        showChapterSelector();

        // Progress update interval (every 10 seconds)
        progressUpdateInterval = setInterval(function() {
            if (!engine || !playerId) return;
            var prog = engine.getProgressData();
            fetch(BASE_URL + '/api/answers.php', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    action: 'progress',
                    player_id: parseInt(playerId),
                    session_id: SESSION_ID,
                    score: prog.score,
                    current_question: prog.current_question,
                    correct_answers: prog.correct_answers,
                    wrong_answers: prog.wrong_answers,
                    streak: prog.streak,
                    best_streak: prog.best_streak
                })
            }).catch(function() {});
        }, 10000);
    } catch (err) {
        console.error('[CollocationMatch] Init error:', err);
        area.innerHTML = '<div style="padding:2rem;text-align:center;color:red">' +
            '<h3>Game failed to load</h3><p>' + err.message + '</p></div>';
    }
};

})();

// MODULE REGISTRATION (global scope)
if (typeof GameModules !== 'undefined') {
    GameModules['collocation_match'] = { init: CMGameInit };
}

// Self-start: game.js IIFE already ran, so we trigger init ourselves
if (typeof GAME_TYPE !== 'undefined' && GAME_TYPE === 'collocation_match') {
    var _ga = document.getElementById('gameArea');
    if (_ga && typeof CMGameInit === 'function') {
        CMGameInit(GAME_CONFIG, _ga);
    }
}
