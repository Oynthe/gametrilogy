/* ============================================
   Word Hunt — Visual Pack (Stage 4)
   Drop-in additive layer. Loaded AFTER ui.js. Touches the DOM only via
   classes/data-attrs the existing CSS recognises, plus its own decorative
   nodes injected behind real content. Never mutates engine state.

   Public surface (exposed on window.WordHuntVisuals):
     init(opts)                  - call once on game start (ui.js does this)
     applyChapterTheme(chapterId, screen)
     decorateScreen(screen)      - add chapter-tinted scene + icons
     getWordIcon(word)           - { svg, tone, label }
     onProgress(info)            - ui.js calls this on every refreshTargetList

   No external deps.
   Prefix: wh-vis-
   ============================================ */
(function() {
    'use strict';

    /* ============================================================
       Hand-drawn SVG mark library
       ------------------------------------------------------------
       Each mark is a small inline SVG, ~24x24 viewBox, styled with
       currentColor so it inherits the chip's accent. Strokes use
       a slightly wobbly path geometry to feel hand-drawn. Designed
       to read at 22px (mini), 32px (normal) and 46px (large) sizes.
       ============================================================ */
    function svgWrap(inner) {
        return '<svg viewBox="0 0 24 24" class="wh-vis-mark" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
    }

    var MARKS = {
        // Question / consider — speech bubble + question dot
        consider:
            svgWrap(
                '<path d="M4.4 7.2 Q4 5.2 6.2 4.7 L17.4 4.6 Q19.7 4.7 19.6 7 L19.5 13.6 Q19.3 15.7 17.2 15.7 L11 15.8 L7.6 19 L7.8 15.7 L6.2 15.7 Q4.2 15.6 4.3 13.5 Z"/>' +
                '<path d="M10 9.6 Q10.5 8.2 12 8.2 Q13.6 8.3 13.6 9.7 Q13.5 10.9 12.2 11.6 Q11.6 12 11.6 12.8"/>' +
                '<circle cx="11.6" cy="14.4" r="0.55" fill="currentColor"/>'
            ),

        // Agriculture — wheat stalk
        agriculture:
            svgWrap(
                '<path d="M12 21 L12 7"/>' +
                '<path d="M12 8.4 Q9.4 7.6 8.6 5 Q11.2 5 12 7.8"/>' +
                '<path d="M12 8.4 Q14.6 7.6 15.4 5 Q12.8 5 12 7.8"/>' +
                '<path d="M12 11.4 Q9.2 10.6 8.4 8 Q11 8 11.9 10.8"/>' +
                '<path d="M12 11.4 Q14.8 10.6 15.6 8 Q13 8 12.1 10.8"/>' +
                '<path d="M12 14.4 Q9.4 13.6 8.6 11 Q11.2 11 12 13.8"/>' +
                '<path d="M12 14.4 Q14.6 13.6 15.4 11 Q12.8 11 12 13.8"/>'
            ),

        // Hunger — bowl with steam
        hunger:
            svgWrap(
                '<path d="M3.5 12.6 Q3.4 11.8 4.4 11.7 L19.6 11.7 Q20.6 11.8 20.5 12.6 Q20 17.6 16.6 18.6 L7.4 18.6 Q4 17.6 3.5 12.6 Z"/>' +
                '<path d="M3 12 L21 12"/>' +
                '<path d="M9 8.6 Q9.6 7.5 9 6.4 Q8.4 5.3 9 4.2"/>' +
                '<path d="M12 9 Q12.7 7.6 12 6 Q11.3 4.4 12 3"/>' +
                '<path d="M15 8.6 Q15.6 7.5 15 6.4 Q14.4 5.3 15 4.2"/>'
            ),

        // React — lightning bolt
        react:
            svgWrap(
                '<path d="M13.4 3.2 L7.2 12.6 L11.4 12.4 L9.2 20.8 L16.4 10.8 L12 11 Z"/>'
            ),

        // Brain food — fork + stylised brain lobes
        'brain food':
            svgWrap(
                '<path d="M7 4.8 Q4.4 5.6 4.4 8.6 Q4.2 10.4 5.6 11.6 Q4.4 13.4 5.4 15.4 Q6.4 17.2 8.4 17 Q9.2 18.6 11.4 18.4 Q12.6 18.2 13 16.8"/>' +
                '<path d="M13 4.8 Q15.6 5.6 15.6 8.6 Q15.8 10.4 14.4 11.6 Q15.6 13.4 14.6 15.4 Q13.6 17.2 11.6 17 Q10.8 18.6 8.6 18.4"/>' +
                '<path d="M10 8 Q11 7 12 8"/>' +
                '<path d="M9.4 11.8 Q10.4 11 11.4 11.8"/>' +
                '<path d="M19 4 L19 11 M17.6 4 L17.6 7 M20.4 4 L20.4 7 M19 11 L19 21"/>'
            ),

        // Concentration — concentric target
        concentration:
            svgWrap(
                '<circle cx="12" cy="12" r="8.2"/>' +
                '<circle cx="12" cy="12" r="5.4"/>' +
                '<circle cx="12" cy="12" r="2.6"/>' +
                '<circle cx="12" cy="12" r="0.8" fill="currentColor"/>'
            ),

        // Recommended — five-point star
        recommended:
            svgWrap(
                '<path d="M12 3.4 L14.4 9 L20.4 9.4 L15.8 13.2 L17.4 19 L12 15.8 L6.6 19 L8.2 13.2 L3.6 9.4 L9.6 9 Z"/>'
            ),

        // Temporary — hourglass
        temporary:
            svgWrap(
                '<path d="M6 3.6 L18 3.6"/>' +
                '<path d="M6 20.4 L18 20.4"/>' +
                '<path d="M6.6 3.6 Q6.6 9.6 12 12 Q17.4 14.4 17.4 20.4"/>' +
                '<path d="M17.4 3.6 Q17.4 9.6 12 12 Q6.6 14.4 6.6 20.4"/>' +
                '<path d="M9 17.6 Q12 16.2 15 17.6"/>'
            ),

        // Find out — magnifying glass
        'find out':
            svgWrap(
                '<circle cx="10.4" cy="10.4" r="5.6"/>' +
                '<path d="M14.6 14.6 L20 20"/>' +
                '<path d="M8 9.4 Q8.6 7.6 10.4 7.4"/>'
            ),

        // Point out — pointing hand / arrow
        'point out':
            svgWrap(
                '<path d="M3 12 L18 12"/>' +
                '<path d="M13 7.4 L18 12 L13 16.6"/>' +
                '<path d="M19.6 7 Q21.2 9 21.6 12 Q21.2 15 19.6 17"/>'
            ),

        // Give up — flag
        'give up':
            svgWrap(
                '<path d="M5.4 4 L5.4 21"/>' +
                '<path d="M5.4 4.6 L16.6 4.6 Q14.6 7.4 16.6 10.2 L5.4 10.2"/>' +
                '<path d="M5.4 12 Q9 10.6 12 12 Q15 13.4 18.6 12 L18.6 5.6"/>'
            ),

        // Turn into — circular arrow / transformation
        'turn into':
            svgWrap(
                '<path d="M5 12 Q5 6 11 5.2 Q16.4 4.8 19 8.4"/>' +
                '<path d="M19 8.4 L19 4.6 M19 8.4 L15.4 8.6"/>' +
                '<path d="M19 12 Q19 18 13 18.8 Q7.6 19.2 5 15.6"/>' +
                '<path d="M5 15.6 L5 19.4 M5 15.6 L8.6 15.4"/>'
            ),

        // Debate — two opposing speech bubbles
        debate:
            svgWrap(
                '<path d="M3.4 7.4 Q3.2 5.6 5 5.4 L11 5.4 Q12.8 5.6 12.6 7.4 L12.6 11.4 Q12.7 13.2 10.9 13.2 L7 13.2 L4.4 15.4 L4.6 13.2 Q3.4 13.2 3.4 11.4 Z"/>' +
                '<path d="M21 11.6 Q21.2 9.8 19.4 9.6 L15 9.6 Q13.4 9.8 13.6 11.6 L13.6 15.4 Q13.4 17.2 15.2 17.2 L17.6 17.2 L20 19.4 L19.8 17.2 Q21.2 17.2 21 15.4 Z"/>'
            ),

        // Evidence — folder / dossier with paperclip stripe
        evidence:
            svgWrap(
                '<path d="M3.6 7.6 Q3.4 5.6 5.4 5.4 L9.6 5.4 L11.4 7 L18.6 7 Q20.6 7.2 20.4 9 L20.4 17.4 Q20.6 19.4 18.4 19.4 L5.6 19.4 Q3.4 19.4 3.6 17.4 Z"/>' +
                '<path d="M7.4 12 L16.6 12"/>' +
                '<path d="M7.4 14.8 L13.4 14.8"/>'
            ),

        // Ring a bell — bell with motion lines
        'ring a bell':
            svgWrap(
                '<path d="M6.4 16.4 Q6.2 12.6 7.4 10.2 Q8.6 7.4 12 7.4 Q15.4 7.4 16.6 10.2 Q17.8 12.6 17.6 16.4 Z"/>' +
                '<path d="M5.4 16.4 L18.6 16.4"/>' +
                '<path d="M10.4 18.4 Q11 19.6 12 19.6 Q13 19.6 13.6 18.4"/>' +
                '<path d="M12 5.6 L12 7.4"/>' +
                '<path d="M3.6 9 Q4.6 8 5.6 8.6"/>' +
                '<path d="M20.4 9 Q19.4 8 18.4 8.6"/>'
            ),

        // Pick and choose — three items, one ticked
        'pick and choose':
            svgWrap(
                '<rect x="3.6" y="5.4" width="5" height="5" rx="0.8"/>' +
                '<rect x="10.4" y="5.4" width="5" height="5" rx="0.8"/>' +
                '<rect x="3.6" y="13.6" width="5" height="5" rx="0.8"/>' +
                '<rect x="10.4" y="13.6" width="5" height="5" rx="0.8"/>' +
                '<path d="M11.6 16 L13 17.4 L15.4 14.4"/>' +
                '<path d="M5.2 7 L7 8.6"/>'
            ),

        // Expedition — compass / north arrow
        expedition:
            svgWrap(
                '<circle cx="12" cy="12" r="8.2"/>' +
                '<path d="M12 4.6 L12 6.4"/>' +
                '<path d="M12 17.6 L12 19.4"/>' +
                '<path d="M4.6 12 L6.4 12"/>' +
                '<path d="M17.6 12 L19.4 12"/>' +
                '<path d="M9 15 L12 8 L15 15 L12 13 Z" fill="currentColor" fill-opacity="0.18"/>'
            ),

        // Default fallback — small X mark
        _default:
            svgWrap(
                '<path d="M5 12 Q5 6 12 5.4 Q19 6 19 12 Q19 18 12 18.6 Q5 18 5 12 Z"/>' +
                '<path d="M9 9.6 L15 14.4 M15 9.6 L9 14.4"/>'
            )
    };

    // ---------- Word icon registry ----------
    // Each word maps to a hand-drawn SVG mark + a tone (chip color).
    var WORD_ICONS = {
        // Site 1 — agriculture / hunger
        'consider':       { mark: 'consider',         tone: 'lilac', label: 'Question mark' },
        'agriculture':    { mark: 'agriculture',      tone: 'wheat', label: 'Wheat stalk' },
        'hunger':         { mark: 'hunger',           tone: 'amber', label: 'Steaming bowl' },
        'react':          { mark: 'react',            tone: 'spark', label: 'Lightning bolt' },
        // Site 2 — brain food / concentration / recommended / temporary
        'brain food':     { mark: 'brain food',      tone: 'rose',  label: 'Brain and fork' },
        'concentration':  { mark: 'concentration',   tone: 'teal',  label: 'Target rings' },
        'recommended':    { mark: 'recommended',     tone: 'sun',   label: 'Star' },
        'temporary':      { mark: 'temporary',       tone: 'sand',  label: 'Hourglass' },
        // Site 3 — phrasal verbs
        'find out':       { mark: 'find out',        tone: 'teal',  label: 'Magnifying glass' },
        'point out':      { mark: 'point out',       tone: 'amber', label: 'Pointing arrow' },
        'give up':        { mark: 'give up',         tone: 'mauve', label: 'Flag' },
        'turn into':      { mark: 'turn into',       tone: 'lilac', label: 'Transformation arrows' },
        // Site 4 — debate / evidence / idioms
        'debate':         { mark: 'debate',          tone: 'rose',  label: 'Speech bubbles' },
        'evidence':       { mark: 'evidence',        tone: 'sand',  label: 'Folder' },
        'ring a bell':    { mark: 'ring a bell',     tone: 'sun',   label: 'Bell' },
        'pick and choose':{ mark: 'pick and choose', tone: 'wheat', label: 'Selected items' },
        // Briefing
        'expedition':     { mark: 'expedition',      tone: 'teal',  label: 'Compass' }
    };

    function normalize(w) {
        return String(w || '').toLowerCase().replace(/\s+/g, ' ').trim();
    }

    function getWordIcon(word) {
        var key = normalize(word);
        var entry = WORD_ICONS[key] || { mark: '_default', tone: 'sand', label: 'Mark' };
        return {
            svg: MARKS[entry.mark] || MARKS._default,
            tone: entry.tone,
            label: entry.label
        };
    }

    // ---------- Chapter themes ----------
    var CHAPTER_THEMES = {
        'site_1_failing_farm': {
            label: 'Failing farm', short: 'Farm',
            accent: '#B36C28', accent2: '#5E8C45',
            tint: '#F4E5C8', scene: 'wheat'
        },
        'site_2_nutrition_lab': {
            label: 'Nutrition lab', short: 'Lab',
            accent: '#3F6E7A', accent2: '#C45A7E',
            tint: '#E5F0EE', scene: 'beakers'
        },
        'site_3_field_interview': {
            label: 'Field interview', short: 'Interview',
            accent: '#7A4D8A', accent2: '#D9B870',
            tint: '#EDE3F0', scene: 'paper'
        },
        'site_4_heated_briefing_room': {
            label: 'Briefing room', short: 'Briefing',
            accent: '#C4582A', accent2: '#3F6E7A',
            tint: '#F6E0D2', scene: 'sparks'
        },
        'final_briefing': {
            label: 'Final briefing', short: 'Final',
            accent: '#4A3526', accent2: '#D9B870',
            tint: '#E8DCC0', scene: 'compass'
        }
    };

    // Default site progression for the field map. The engine is the source
    // of truth — we read engine.chapters at init — but if it isn't ready
    // we fall back to this fixed order.
    var DEFAULT_FIELD_ORDER = [
        'site_1_failing_farm',
        'site_2_nutrition_lab',
        'site_3_field_interview',
        'site_4_heated_briefing_room',
        'final_briefing'
    ];

    function getThemeForChapter(chapterId) {
        return CHAPTER_THEMES[chapterId] || CHAPTER_THEMES['final_briefing'];
    }

    // ---------- State ----------
    var state = {
        variation: 'journal',
        showIcons: true,
        sceneIntensity: 'subtle',
        animations: 'playful',
        themeOverride: 'auto',
        showFieldMap: true,
        chapterId: null,
        chapterIndex: 0,
        observer: null,
        // Field map progress: per chapterId, % spine completion (0..1)
        progress: {}
    };

    // ---------- Wrapper helpers ----------
    function getWrapper() { return document.querySelector('.wh-game'); }

    function applyVariation(name) {
        var w = getWrapper();
        if (!w) return;
        ['journal', 'vivid', 'postcard', 'neon'].forEach(function(n) {
            w.classList.remove('wh-vis-var-' + n);
        });
        w.classList.add('wh-vis-var-' + name);
    }

    function applyAnimationLevel(level) {
        var w = getWrapper();
        if (!w) return;
        ['none', 'playful', 'full'].forEach(function(n) {
            w.classList.remove('wh-vis-anim-' + n);
        });
        w.classList.add('wh-vis-anim-' + level);
    }

    function applySceneIntensity(level) {
        var w = getWrapper();
        if (!w) return;
        ['off', 'subtle', 'full'].forEach(function(n) {
            w.classList.remove('wh-vis-scene-' + n);
        });
        w.classList.add('wh-vis-scene-' + level);
    }

    function applyShowIcons(show) {
        var w = getWrapper();
        if (!w) return;
        w.classList.toggle('wh-vis-icons-off', !show);
    }

    function applyShowFieldMap(show) {
        var w = getWrapper();
        if (!w) return;
        w.classList.toggle('wh-vis-fieldmap-off', !show);
    }

    function applyThemeOverride(mode) {
        var w = getWrapper();
        if (!w) return;
        ['auto', 'warm', 'cool', 'mono'].forEach(function(n) {
            w.classList.remove('wh-vis-theme-' + n);
        });
        w.classList.add('wh-vis-theme-' + mode);
    }

    // ---------- Apply chapter theme ----------
    function applyChapterTheme(chapterId, screen) {
        state.chapterId = chapterId;
        state.chapterIndex = chapterIndexFromId(chapterId);
        var theme = getThemeForChapter(chapterId);
        var w = getWrapper();
        if (!w) return;
        w.setAttribute('data-wh-chapter', chapterId || '');
        w.style.setProperty('--wh-vis-accent', theme.accent);
        w.style.setProperty('--wh-vis-accent-2', theme.accent2);
        w.style.setProperty('--wh-vis-tint', theme.tint);
        w.setAttribute('data-wh-scene', theme.scene);
        if (screen) {
            screen.setAttribute('data-wh-chapter', chapterId || '');
            screen.setAttribute('data-wh-scene', theme.scene);
        }
        // Field map needs a re-render with new "current" pin.
        renderFieldMap();
    }

    // ---------- Decorations: scene background ----------
    function ensureSceneLayer(screen) {
        if (!screen) return null;
        var existing = screen.querySelector(':scope > .wh-vis-scene');
        if (existing) return existing;
        var layer = document.createElement('div');
        layer.className = 'wh-vis-scene';
        layer.setAttribute('aria-hidden', 'true');
        for (var i = 0; i < 8; i++) {
            var dot = document.createElement('span');
            dot.className = 'wh-vis-scene-motif wh-vis-scene-motif-' + i;
            layer.appendChild(dot);
        }
        screen.insertBefore(layer, screen.firstChild);
        return layer;
    }

    // ---------- Decorations: word icons ----------
    var SVG_NS = 'http://www.w3.org/2000/svg';

    function buildIconNode(icon, sizeClass) {
        var span = document.createElement('span');
        span.className = 'wh-vis-icon wh-vis-icon-' + icon.tone + (sizeClass ? ' ' + sizeClass : '');
        span.setAttribute('aria-hidden', 'true');
        // Parse the SVG markup as proper SVG so child elements land in the
        // SVG namespace regardless of how the host browser handles inline
        // <svg> via innerHTML on an HTML <span>. Some browsers / sanitisers
        // would otherwise leave the shapes in the HTML namespace, which
        // makes them invisible. Fall back to innerHTML if DOMParser is
        // unavailable.
        var appended = false;
        if (typeof DOMParser !== 'undefined') {
            try {
                var doc = new DOMParser().parseFromString(icon.svg, 'image/svg+xml');
                var root = doc && doc.documentElement;
                if (root && root.namespaceURI === SVG_NS && !doc.querySelector('parsererror')) {
                    span.appendChild(document.importNode(root, true));
                    appended = true;
                }
            } catch (e) { /* fall through */ }
        }
        if (!appended) span.innerHTML = icon.svg;
        // Belt-and-braces: explicitly set fill="none" on every shape that
        // lacks an own fill, so the hand-drawn outlines render even on
        // browsers that don't cascade the parent <svg fill="none"> down.
        var shapes = span.querySelectorAll('path, line, rect, polygon, polyline');
        for (var s = 0; s < shapes.length; s++) {
            if (!shapes[s].hasAttribute('fill')) shapes[s].setAttribute('fill', 'none');
        }
        return span;
    }

    function decorateMatchCard(card) {
        if (card.querySelector(':scope > .wh-vis-icon')) return;
        var word = card.getAttribute('data-word');
        if (!word) return;
        var icon = getWordIcon(word);
        card.insertBefore(buildIconNode(icon, ''), card.firstChild);
        card.classList.add('wh-vis-decorated');
    }

    function decoratePreteachItem(item) {
        if (item.querySelector(':scope > .wh-vis-icon')) return;
        var wordEl = item.querySelector('.wh-preteach-word');
        var word = wordEl ? wordEl.textContent : '';
        if (!word) return;
        var icon = getWordIcon(word);
        item.insertBefore(buildIconNode(icon, 'wh-vis-icon-large'), item.firstChild);
        item.classList.add('wh-vis-decorated');
    }

    function decorateClozeChip(chip) {
        if (chip.querySelector(':scope > .wh-vis-icon')) return;
        var word = chip.getAttribute('data-word');
        if (!word) return;
        var icon = getWordIcon(word);
        chip.insertBefore(buildIconNode(icon, 'wh-vis-icon-mini'), chip.firstChild);
        chip.classList.add('wh-vis-decorated');
    }

    function decorateLedgerRow(row) {
        if (row.querySelector(':scope > .wh-vis-icon')) return;
        var word = row.getAttribute('data-target-word');
        if (!word) return;
        var icon = getWordIcon(word);
        var span = buildIconNode(icon, 'wh-vis-icon-mini');
        // Insert AFTER the No.0X span so number stays leftmost.
        var num = row.querySelector('.wh-dossier-ledger-num');
        if (num && num.nextSibling) {
            row.insertBefore(span, num.nextSibling);
        } else {
            row.insertBefore(span, row.firstChild);
        }
        row.classList.add('wh-vis-decorated');
    }

    /* ============================================================
       Field map indicator
       ------------------------------------------------------------
       A small horizontal "expedition route" that lives on the .wh-game
       wrapper, just inside .wh-shell. Shows 5 pins (4 sites + final),
       with the active pin pulsing and completed pins filled.
       ============================================================ */

    function chapterIndexFromId(chapterId) {
        if (!chapterId) return 0;
        var order = getFieldOrder();
        var idx = order.indexOf(chapterId);
        return idx === -1 ? 0 : idx;
    }

    function getFieldOrder() {
        // Prefer engine order; fall back to DEFAULT_FIELD_ORDER.
        try {
            var eng = window.engine;
            if (eng && Array.isArray(eng.chapters) && eng.chapters.length) {
                var ids = eng.chapters.map(function(ch) { return ch && ch.id; }).filter(Boolean);
                if (ids.length) return ids;
            }
        } catch (e) {}
        return DEFAULT_FIELD_ORDER.slice();
    }

    // Hand-drawn route SVG. We sketch a wavy dashed path between pins so
    // the expedition feels like a fieldwork sketch, not a process bar.
    function buildFieldMapSvg(pins) {
        // pins is [{x, y, status, label, theme}]
        if (!pins.length) return '';
        // Build path as a series of quadratic curves between pin centers.
        var d = 'M ' + pins[0].x + ' ' + pins[0].y;
        for (var i = 1; i < pins.length; i++) {
            var prev = pins[i - 1];
            var cur = pins[i];
            // Mid-point with a small vertical wobble to look hand-drawn.
            var mx = (prev.x + cur.x) / 2;
            var my = (prev.y + cur.y) / 2 + (i % 2 === 0 ? -3 : 3);
            d += ' Q ' + mx + ' ' + my + ' ' + cur.x + ' ' + cur.y;
        }
        return '<path d="' + d + '" class="wh-vis-fm-route" />';
    }

    function fieldMapPinSvg(status) {
        // status: 'done' | 'current' | 'todo'
        if (status === 'done') {
            return '<g><circle r="7" class="wh-vis-fm-pin-bg wh-vis-fm-pin-done"/>' +
                '<path d="M-3 0 L-1 2 L3 -2" class="wh-vis-fm-pin-check"/></g>';
        }
        if (status === 'current') {
            return '<g><circle r="9" class="wh-vis-fm-pin-pulse"/>' +
                '<circle r="7" class="wh-vis-fm-pin-bg wh-vis-fm-pin-current"/>' +
                '<circle r="2.4" class="wh-vis-fm-pin-dot"/></g>';
        }
        return '<g><circle r="6" class="wh-vis-fm-pin-bg wh-vis-fm-pin-todo"/></g>';
    }

    function ensureFieldMapHost() {
        if (!state.showFieldMap) {
            var existing = document.getElementById('whVisFieldMap');
            if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
            return null;
        }
        var host = document.getElementById('whVisFieldMap');
        if (host) return host;
        // Mount inside the game shell so it scrolls naturally and matches
        // page width. If shell isn't ready, defer.
        var anchor = document.querySelector('.wh-shell') || document.querySelector('.wh-game');
        if (!anchor) return null;
        host = document.createElement('div');
        host.id = 'whVisFieldMap';
        host.className = 'wh-vis-fieldmap';
        host.setAttribute('aria-label', 'Expedition route');
        anchor.insertBefore(host, anchor.firstChild);
        return host;
    }

    function renderFieldMap() {
        var host = ensureFieldMapHost();
        if (!host) return;
        var order = getFieldOrder();
        var current = state.chapterIndex;
        var n = order.length;
        if (!n) return;

        // Layout: 5 pins evenly across viewBox 0..200, y=20.
        var W = 200, H = 36;
        var padX = 14;
        var pins = [];
        for (var i = 0; i < n; i++) {
            var theme = getThemeForChapter(order[i]);
            var status = i < current ? 'done' : (i === current ? 'current' : 'todo');
            var x = n === 1 ? W / 2 : padX + (W - padX * 2) * (i / (n - 1));
            pins.push({
                x: x, y: H / 2,
                status: status,
                label: theme.short || theme.label || ('Site ' + (i + 1)),
                accent: theme.accent
            });
        }

        var route = buildFieldMapSvg(pins);
        var pinNodes = '';
        for (var p = 0; p < pins.length; p++) {
            var pin = pins[p];
            pinNodes += '<g transform="translate(' + pin.x + ',' + pin.y + ')" class="wh-vis-fm-pin wh-vis-fm-pin-' + pin.status + '" data-idx="' + p + '" style="--pin-accent:' + pin.accent + '">' +
                fieldMapPinSvg(pin.status) +
                '</g>';
        }
        var labelNodes = '';
        for (var l = 0; l < pins.length; l++) {
            var lp = pins[l];
            labelNodes += '<text x="' + lp.x + '" y="' + (H - 1) + '" class="wh-vis-fm-label wh-vis-fm-label-' + lp.status + '">' + escapeXml(lp.label) + '</text>';
        }

        host.innerHTML = '' +
            '<svg viewBox="0 0 ' + W + ' ' + H + '" class="wh-vis-fm-svg" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
                route + pinNodes + labelNodes +
            '</svg>';
    }

    function escapeXml(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    /**
     * Called by ui.js refreshTargetList (when wired). We don't NEED the
     * progress info to render the field map — chapter index alone is
     * enough for now — but we keep the hook in case future polish wants
     * a per-pin partial-fill ring.
     */
    function onProgress(info) {
        if (info && typeof info.chapterIndex === 'number') {
            state.chapterIndex = info.chapterIndex;
        }
        // Cache for any future per-pin progress visualisation.
        if (info && info.chapterIndex != null) {
            state.progress[info.chapterIndex] = {
                found: info.found || 0,
                total: info.total || 0
            };
        }
        renderFieldMap();
    }

    // ---------- Decoration sweep ----------
    function decorateScreen(screen) {
        if (!screen) screen = document.getElementById('whContent');
        if (!screen) return;
        ensureSceneLayer(screen);
        var wordCards = screen.querySelectorAll('.wh-match-card-word');
        for (var i = 0; i < wordCards.length; i++) decorateMatchCard(wordCards[i]);
        var preteachItems = screen.querySelectorAll('.wh-preteach-item');
        for (var j = 0; j < preteachItems.length; j++) decoratePreteachItem(preteachItems[j]);
        var chips = screen.querySelectorAll('.wh-cloze-chip');
        for (var k = 0; k < chips.length; k++) decorateClozeChip(chips[k]);
        var rows = screen.querySelectorAll('.wh-target-list-item, .wh-dossier-ledger-row');
        for (var m = 0; m < rows.length; m++) decorateLedgerRow(rows[m]);
        // Field map lives outside the screen, but a screen swap is a good
        // moment to re-render it (chapter may have changed).
        renderFieldMap();
    }

    // ---------- Token-tap correct burst ----------
    function tokenBurst(span) {
        if (state.animations === 'none') return;
        if (!span) return;
        var burst = document.createElement('span');
        burst.className = 'wh-vis-burst';
        burst.setAttribute('aria-hidden', 'true');
        for (var i = 0; i < 6; i++) {
            var d = document.createElement('span');
            d.className = 'wh-vis-burst-dot wh-vis-burst-dot-' + i;
            burst.appendChild(d);
        }
        span.appendChild(burst);
        setTimeout(function() {
            if (burst.parentNode) burst.parentNode.removeChild(burst);
        }, 900);
    }

    // ---------- Mutation observer (catches re-renders) ----------
    function startObserver() {
        var content = document.getElementById('whContent');
        if (!content) return;
        if (state.observer) state.observer.disconnect();
        var obs = new MutationObserver(function(muts) {
            for (var i = 0; i < muts.length; i++) {
                var m = muts[i];
                if (m.type === 'childList' && (m.addedNodes.length || m.removedNodes.length)) {
                    var screen = document.getElementById('whContent');
                    if (screen) {
                        decorateScreen(screen);
                        var w = getWrapper();
                        if (w && state.chapterId) {
                            var subscreen = screen.querySelector('.wh-screen');
                            if (subscreen) {
                                subscreen.setAttribute('data-wh-chapter', state.chapterId);
                                var theme = getThemeForChapter(state.chapterId);
                                subscreen.setAttribute('data-wh-scene', theme.scene);
                            }
                        }
                    }
                    break;
                }
            }
        });
        obs.observe(content, { childList: true, subtree: false });
        state.observer = obs;
    }

    // ---------- Init ----------
    function init() {
        applyVariation(state.variation);
        applyAnimationLevel(state.animations);
        applySceneIntensity(state.sceneIntensity);
        applyShowIcons(state.showIcons);
        applyShowFieldMap(state.showFieldMap);
        applyThemeOverride(state.themeOverride);
        var content = document.getElementById('whContent');
        if (content) {
            decorateScreen(content);
            startObserver();
            renderFieldMap();
        } else {
            setTimeout(init, 80);
        }
    }

    function autoInit() {
        if (getWrapper()) {
            init();
        } else {
            setTimeout(autoInit, 80);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', autoInit);
    } else {
        autoInit();
    }

    window.WordHuntVisuals = {
        init: init,
        applyChapterTheme: applyChapterTheme,
        decorateScreen: decorateScreen,
        getWordIcon: getWordIcon,
        tokenBurst: tokenBurst,
        getThemeForChapter: getThemeForChapter,
        onProgress: onProgress,
        renderFieldMap: renderFieldMap
    };
})();
