/* ============================================
   Vocabulary Quest — UI Module
   ============================================ */
var VQGameInit = (function() {

var engine, audio, gameArea, wrapper;
var currentItem = null;
var challengeStartTime = 0;
var timerInterval = null;
var elapsedInterval = null;
var gameStartTime = 0;
var audioUnlocked = false;
var isMuted = false;

// --- Zone metadata with map positions (% from top-left) ---
var ZONE_META = {
    community_centre:   { icon: '\u{1F3E0}', face: '\u{1F469}\u{200D}\u{1F9B0}', x: 28, y: 25 },
    research_lab:       { icon: '\u{1F52C}', face: '\u{1F468}\u{200D}\u{1F52C}', x: 75, y: 18 },
    town_square:        { icon: '\u{1F3DB}\uFE0F', face: '\u{1F467}', x: 50, y: 52 },
    university_library: { icon: '\u{1F4DA}', face: '\u{1F468}\u{200D}\u{1F3EB}', x: 30, y: 78 }
};

// Tree positions for decoration
var TREES = [
    {x:8,y:55,e:'\u{1F333}'},{x:90,y:40,e:'\u{1F332}'},{x:60,y:85,e:'\u{1F333}'},
    {x:12,y:12,e:'\u{1F332}'},{x:88,y:75,e:'\u{1F333}'},{x:42,y:10,e:'\u{1F332}'},
    {x:85,y:55,e:'\u{1F333}'},{x:15,y:90,e:'\u{1F332}'},{x:65,y:30,e:'\u{1F333}'}
];

var CORRECT_MSGS = ['Nice one!', 'Brilliant!', 'Well done!', 'Spot on!'];
var WRONG_MSGS = ['Almost!', 'Good try!', 'Not quite!', "Let's learn this one!"];

function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function el(tag, cls, html) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
}

function unlockAudio() {
    if (!audioUnlocked) { VQAudio.unlock(); audioUnlocked = true; }
}

function clearTimer() {
    if (timerInterval) { clearInterval(timerInterval); timerInterval = null; }
}

// --- Elapsed timer ---
function formatElapsed(ms) {
    var sec = Math.floor(ms / 1000);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function startElapsedTimer() {
    if (elapsedInterval) clearInterval(elapsedInterval);
    elapsedInterval = setInterval(function() {
        var el = document.getElementById('vqElapsed');
        if (el) el.textContent = formatElapsed(Date.now() - gameStartTime);
    }, 1000);
}

// --- Header ---
function renderHeader() {
    var h = el('div', 'vq-header');
    h.innerHTML =
        '<div class="vq-header-score">\u2B50 <span id="vqScore">0</span></div>' +
        '<div class="vq-elapsed"><span class="vq-elapsed-icon">\u23F1</span> <span id="vqElapsed">00:00</span></div>' +
        '<div class="vq-header-progress"><span id="vqProgress">0/' + engine.totalWords + ' learned</span></div>' +
        '<div class="vq-header-streak" id="vqStreak"><span class="fire">\u{1F525}</span><span id="vqStreakNum">0</span></div>' +
        '<button class="vq-sound-toggle" id="vqSoundBtn">\u{1F50A}</button>';
    return h;
}

function updateHeader() {
    var s = engine.getStats();
    var scoreEl = document.getElementById('vqScore');
    var progEl = document.getElementById('vqProgress');
    var streakEl = document.getElementById('vqStreak');
    var streakNum = document.getElementById('vqStreakNum');
    var elapsedEl = document.getElementById('vqElapsed');
    if (scoreEl) scoreEl.textContent = s.score;
    if (progEl) progEl.textContent = s.learnedCount + '/' + engine.totalWords + ' learned';
    if (elapsedEl) elapsedEl.textContent = formatElapsed(Date.now() - gameStartTime);
    if (streakEl) {
        if (s.streak >= 2) {
            streakEl.classList.add('visible');
            if (streakNum) streakNum.textContent = s.streak;
        } else {
            streakEl.classList.remove('visible');
        }
    }
}

function setupSoundToggle() {
    var btn = document.getElementById('vqSoundBtn');
    if (!btn) return;
    btn.textContent = isMuted ? '\u{1F507}' : '\u{1F50A}';
    btn.addEventListener('click', function() {
        isMuted = !isMuted;
        VQAudio.setMuted(isMuted);
        btn.textContent = isMuted ? '\u{1F507}' : '\u{1F50A}';
    });
}

// --- Screen rendering ---
function showScreen(buildFn) {
    wrapper.innerHTML = '';
    wrapper.appendChild(renderHeader());
    var screen = el('div', 'vq-screen');
    buildFn(screen);
    wrapper.appendChild(screen);
    setupSoundToggle();
    updateHeader();
}

// ========================
// TOWN MAP — Realistic
// ========================
function showMap() {
    clearTimer();
    showScreen(function(screen) {
        var stats = engine.getStats();

        // Collect pin data
        var pins = [];
        engine.zones.forEach(function(zone) {
            var meta = ZONE_META[zone.id] || { icon: '?', x: 50, y: 50 };
            var prog = engine.getZoneProgress(zone.id);
            var visited = engine.isZoneVisited(zone.id);
            var complete = engine.isZoneComplete(zone.id);
            var dots = '';
            for (var i = 0; i < prog.total; i++) {
                dots += '<span class="vq-pin-dot' + (i < prog.learned ? ' learned' : '') + '"></span>';
            }
            pins.push({
                zone: zone, meta: meta, prog: prog, visited: visited,
                complete: complete, dots: dots
            });
        });

        // Build road lines between zones (as % coordinates)
        var roadPairs = [[0,2],[1,2],[2,3],[0,3]];
        var roadLines = '';
        for (var r = 0; r < roadPairs.length; r++) {
            var pa = pins[roadPairs[r][0]], pb = pins[roadPairs[r][1]];
            if (pa && pb) {
                roadLines += '<line x1="'+pa.meta.x+'" y1="'+pa.meta.y+
                    '" x2="'+pb.meta.x+'" y2="'+pb.meta.y+'"/>';
            }
        }

        // Build tree decorations
        var treesHtml = '';
        for (var t = 0; t < TREES.length; t++) {
            treesHtml += '<div class="vq-map-tree" style="left:'+TREES[t].x+'%;top:'+TREES[t].y+'%">'+TREES[t].e+'</div>';
        }

        // Build pin HTML
        var pinsHtml = '';
        for (var p = 0; p < pins.length; p++) {
            var d = pins[p];
            var cls = 'vq-map-pin';
            if (!d.visited) cls += ' unvisited';
            if (d.complete) cls += ' completed';
            var statusBadge = d.complete
                ? '<div class="vq-pin-status-badge">\u{1F512} Complete</div>'
                : '';
            pinsHtml += '<div class="'+cls+'" data-zone-idx="'+p+'" style="left:'+d.meta.x+'%;top:'+d.meta.y+'%">' +
                '<div class="vq-map-pin-marker" style="background:'+d.zone.color+';color:'+d.zone.color+'">' +
                    '<span class="pin-icon">'+d.meta.icon+'</span>' +
                '</div>' +
                '<div class="vq-map-pin-label">' +
                    '<div class="vq-pin-name">'+d.zone.name.replace('The ','')+'</div>' +
                    '<div class="vq-map-pin-guide">'+d.zone.guide+'</div>' +
                    '<div class="vq-pin-dots">'+d.dots+'</div>' +
                    statusBadge +
                '</div>' +
            '</div>';
        }

        // Assemble entire map as ONE string
        var mapHtml =
            '<h1 class="vq-map-title">Welcome to Hopeville!</h1>' +
            '<p class="vq-map-subtitle">Tap a location to begin your journey</p>' +
            '<div class="vq-map-container">' +
                '<div class="vq-map-town-label">HOPEVILLE</div>' +
                '<svg class="vq-map-roads" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">' +
                    roadLines +
                '</svg>' +
                treesHtml +
                '<div class="vq-map-compass-box">N<br><span style="font-size:7px">&#x25BC;</span></div>' +
                pinsHtml +
            '</div>' +
            '<div class="vq-map-stats">' +
                '<div class="vq-map-stat"><div class="vq-map-stat-value">'+stats.score+'</div><div class="vq-map-stat-label">Impact Points</div></div>' +
                '<div class="vq-map-stat"><div class="vq-map-stat-value">'+stats.learnedCount+'/'+stats.totalWords+'</div><div class="vq-map-stat-label">Words Learned</div></div>' +
                '<div class="vq-map-stat"><div class="vq-map-stat-value">'+stats.accuracy+'%</div><div class="vq-map-stat-label">Accuracy</div></div>' +
            '</div>';

        screen.innerHTML = mapHtml;

        // Attach click handlers to pins
        var pinEls = screen.querySelectorAll('.vq-map-pin');
        for (var i = 0; i < pinEls.length; i++) {
            (function(idx) {
                pinEls[idx].addEventListener('click', function() {
                    if (pins[idx].complete) return;
                    unlockAudio();
                    VQAudio.tap();
                    showZoneEntry(pins[idx].zone);
                });
            })(i);
        }
    });
}

// ========================
// ZONE ENTRY
// ========================
function showZoneEntry(zone) {
    var meta = ZONE_META[zone.id] || { icon: '\u{2753}', face: '\u{1F600}' };
    VQAudio.zoneEntry();

    showScreen(function(screen) {
        var back = el('button', 'vq-back-btn', '\u2190 Back to Map');
        back.addEventListener('click', function() { VQAudio.tap(); showMap(); });
        screen.appendChild(back);

        var entry = el('div', 'vq-zone-entry');
        entry.innerHTML =
            '<h2 class="vq-zone-entry-title" style="color:' + zone.color + '">' + zone.name + '</h2>' +
            '<div class="vq-guide-avatar" style="background:' + zone.color + '">' + meta.face + '</div>' +
            '<div class="vq-guide-speech"><div class="vq-guide-name">' + zone.guide + ' says:</div>' + zone.greeting + '</div>';

        var btn = el('button', 'vq-btn vq-btn-primary', "Let's go! \u2192");
        btn.addEventListener('click', function() {
            VQAudio.tap();
            engine.enterZone(zone.id);
            showNextChallenge(zone);
        });
        entry.appendChild(btn);
        screen.appendChild(entry);
    });
}

// ========================
// CHALLENGE ROUTER
// ========================
function showNextChallenge(zone) {
    clearTimer();
    var next = engine.getNextItem();

    if (!next) {
        // Zone session done
        if (engine.isGameComplete()) {
            showEndScreen();
        } else {
            showZoneComplete(zone);
        }
        return;
    }

    currentItem = next;
    challengeStartTime = Date.now();
    var type = engine.selectChallengeType(next.state, next.isCrossZoneReview);

    switch (type) {
        case 1: showType1(next, zone, type); break;
        case 2: showType2(next, zone, type); break;
        case 3: showType3(next, zone, type); break;
        case 4: showType4(next, zone, type); break;
        case 5: showType5(next, zone, type); break;
        default: showType1(next, zone, type);
    }
}

// Shared: build option list, handle answer
function buildOptions(options, correctIdx, onAnswer) {
    var container = el('div', 'vq-options');
    var answered = false;
    options.forEach(function(text, idx) {
        var opt = el('button', 'vq-option', text);
        opt.addEventListener('click', function() {
            if (answered) return;
            answered = true;
            unlockAudio();
            VQAudio.tap();
            var isCorrect = (idx === correctIdx);
            opt.classList.add(isCorrect ? 'correct' : 'wrong');
            if (!isCorrect) {
                container.children[correctIdx].classList.add('reveal');
            }
            onAnswer(isCorrect, text);
        });
        container.appendChild(opt);
    });
    return container;
}

function addSkipBtn(screen, zone, key) {
    var btn = el('button', 'vq-skip-btn', "I'll come back to this one");
    btn.addEventListener('click', function() {
        VQAudio.tap();
        engine.skipItem(key);
        showNextChallenge(zone);
    });
    screen.appendChild(btn);
}

// ========================
// TYPE 1: Definition Match (word → pick definition)
// ========================
function showType1(item, zone, type) {
    showScreen(function(screen) {
        var z = item.state.zone;
        screen.appendChild(el('div', 'vq-challenge-zone-bar', '')).style.background = z.color;
        screen.appendChild(el('div', 'vq-challenge-label', item.isCrossZoneReview ? 'Review' : z.name));
        screen.appendChild(el('p', 'vq-challenge-prompt', 'What does this mean?'));
        screen.appendChild(el('div', 'vq-challenge-word', item.state.item.word));

        var correct = item.state.item.definition;
        var distractors = engine.getDistractors(item.state.item, z, 3);
        var options = distractors.slice();
        var correctIdx = Math.floor(Math.random() * 4);
        options.splice(correctIdx, 0, correct);

        screen.appendChild(buildOptions(options, correctIdx, function(isCorrect, answer) {
            handleAnswer(item, zone, type, isCorrect, answer, screen);
        }));
        addSkipBtn(screen, zone, item.key);
    });
}

// ========================
// TYPE 2: Reverse Match (definition → pick word)
// ========================
function showType2(item, zone, type) {
    showScreen(function(screen) {
        var z = item.state.zone;
        screen.appendChild(el('div', 'vq-challenge-zone-bar', '')).style.background = z.color;
        screen.appendChild(el('div', 'vq-challenge-label', item.isCrossZoneReview ? 'Review' : z.name));
        screen.appendChild(el('p', 'vq-challenge-prompt', 'Which word matches this definition?'));

        var defCard = el('div', 'vq-challenge-word definition-style', item.state.item.definition);
        screen.appendChild(defCard);

        var correct = item.state.item.word;
        var distractors = engine.getWordDistractors(item.state.item, z, 3);
        var options = distractors.slice();
        var correctIdx = Math.floor(Math.random() * 4);
        options.splice(correctIdx, 0, correct);

        screen.appendChild(buildOptions(options, correctIdx, function(isCorrect, answer) {
            handleAnswer(item, zone, type, isCorrect, answer, screen);
        }));
        addSkipBtn(screen, zone, item.key);
    });
}

// ========================
// TYPE 3: Fill the Gap (sentence with blank → pick word)
// ========================
function showType3(item, zone, type) {
    // Pre-check: can we create a valid blank?
    var sentence = item.state.item.example;
    var word = item.state.item.word;
    var regex = new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    var gapped = sentence.replace(regex, '______');
    if (gapped === sentence) {
        gapped = sentence.replace(word, '______');
    }
    if (gapped === sentence) {
        // Word not found in example — fall back to Type 1
        showType1(item, zone, 1);
        return;
    }

    showScreen(function(screen) {
        var z = item.state.zone;
        screen.appendChild(el('div', 'vq-challenge-zone-bar', '')).style.background = z.color;
        screen.appendChild(el('div', 'vq-challenge-label', item.isCrossZoneReview ? 'Review' : z.name));
        screen.appendChild(el('p', 'vq-challenge-prompt', 'Fill in the blank:'));
        screen.appendChild(el('div', 'vq-challenge-word definition-style', gapped));

        var correct = word;
        var distractors = engine.getWordDistractors(item.state.item, z, 3);
        var options = distractors.slice();
        var correctIdx = Math.floor(Math.random() * 4);
        options.splice(correctIdx, 0, correct);

        screen.appendChild(buildOptions(options, correctIdx, function(isCorrect, answer) {
            handleAnswer(item, zone, type, isCorrect, answer, screen);
        }));
        addSkipBtn(screen, zone, item.key);
    });
}

// ========================
// TYPE 4: Phrase Builder (tap words in order, with timer)
// ========================
function checkPhraseCorrect(selected, words, flexAfter) {
    if (typeof flexAfter !== 'number') {
        return selected.join(' ') === words.join(' ');
    }
    // Fixed prefix must match exactly
    for (var i = 0; i < flexAfter; i++) {
        if (selected[i] !== words[i]) return false;
    }
    // Flexible tail: same words in any order
    var expectedTail = words.slice(flexAfter).slice().sort().join('|');
    var actualTail = selected.slice(flexAfter).slice().sort().join('|');
    return expectedTail === actualTail;
}

function showType4(item, zone, type) {
    showScreen(function(screen) {
        var z = item.state.zone;
        screen.appendChild(el('div', 'vq-challenge-zone-bar', '')).style.background = z.color;
        screen.appendChild(el('div', 'vq-challenge-label', z.name));

        var flexAfter = item.state.item.flexible_after;
        var promptText = 'Build the phrase! Tap words in the correct order:';
        if (typeof flexAfter === 'number') {
            promptText = 'Build the phrase! The first word must be correct, the rest can be in any order:';
        }
        screen.appendChild(el('p', 'vq-challenge-prompt', promptText));

        var phrase = item.state.item.word;
        var words = phrase.split(/\s*\/\s*|\s+/);
        var answered = false;
        var selectedWords = [];

        // Timer
        var timerSec = engine.settings.phrase_builder_timer_seconds || 15;
        var remaining = timerSec;
        var timerContainer = el('div', 'vq-timer-container');
        timerContainer.innerHTML = '<div class="vq-timer-bar"><div class="vq-timer-fill" id="vqTimerFill" style="width:100%"></div></div>';
        screen.appendChild(timerContainer);

        // Slots — mark flexible slots visually
        var slotsDiv = el('div', 'vq-phrase-target');
        words.forEach(function(_, idx) {
            var slot = el('span', 'vq-phrase-slot', '\u00A0');
            if (typeof flexAfter === 'number' && idx >= flexAfter) {
                slot.classList.add('flexible');
            }
            slotsDiv.appendChild(slot);
        });
        screen.appendChild(slotsDiv);

        // Shuffled word chips
        var shuffled = words.slice();
        VQEngine.shuffle(shuffled);
        var wordsDiv = el('div', 'vq-phrase-words');
        shuffled.forEach(function(w) {
            var chip = el('button', 'vq-phrase-word', w);
            chip.dataset.word = w;
            chip.addEventListener('click', function() {
                if (answered || chip.classList.contains('used')) return;
                unlockAudio();
                VQAudio.tap();
                chip.classList.add('used');
                var slotIdx = selectedWords.length;
                selectedWords.push(w);
                var slot = slotsDiv.children[slotIdx];
                slot.textContent = w;
                slot.classList.add('filled');

                // Mark wrong only for fixed-prefix positions
                var isFlexible = (typeof flexAfter === 'number' && slotIdx >= flexAfter);
                if (!isFlexible && w !== words[slotIdx]) {
                    slot.classList.add('wrong-slot');
                }

                // Check if complete
                if (selectedWords.length === words.length) {
                    answered = true;
                    clearTimer();
                    var isCorrect = checkPhraseCorrect(selectedWords, words, flexAfter);
                    handleAnswer(item, zone, type, isCorrect, selectedWords.join(' '), screen);
                }
            });
            wordsDiv.appendChild(chip);
        });
        screen.appendChild(wordsDiv);
        addSkipBtn(screen, zone, item.key);

        // Timer logic
        var startTime = Date.now();
        var lastTickedSecond = timerSec + 1;
        timerInterval = setInterval(function() {
            if (answered) { clearTimer(); return; }
            var elapsed = (Date.now() - startTime) / 1000;
            remaining = Math.max(0, timerSec - elapsed);
            var pct = (remaining / timerSec) * 100;
            var fill = document.getElementById('vqTimerFill');
            if (fill) {
                fill.style.width = pct + '%';
                fill.className = 'vq-timer-fill';
                if (remaining <= 3) fill.classList.add('danger');
                else if (remaining <= 5) fill.classList.add('warning');
            }
            var currentSecond = Math.ceil(remaining);
            if (remaining <= 5 && remaining > 0 && currentSecond < lastTickedSecond) {
                lastTickedSecond = currentSecond;
                VQAudio.tick();
            }
            if (remaining <= 0) {
                answered = true;
                clearTimer();
                handleAnswer(item, zone, type, false, selectedWords.join(' ') || '(time up)', screen);
            }
        }, 100);
    });
}

// ========================
// TYPE 5: Quick Recall (binary choice, with timer)
// ========================
function showType5(item, zone, type) {
    showScreen(function(screen) {
        var z = item.state.zone;
        screen.appendChild(el('div', 'vq-challenge-zone-bar', '')).style.background = z.color;
        screen.appendChild(el('div', 'vq-challenge-label', 'Quick Recall'));
        screen.appendChild(el('p', 'vq-challenge-prompt', 'Which definition is correct?'));
        screen.appendChild(el('div', 'vq-challenge-word', item.state.item.word));

        // Timer
        var timerSec = engine.settings.quick_recall_timer_seconds || 8;
        var remaining = timerSec;
        var timerContainer = el('div', 'vq-timer-container');
        timerContainer.innerHTML = '<div class="vq-timer-bar"><div class="vq-timer-fill" id="vqTimerFill" style="width:100%"></div></div>';
        screen.appendChild(timerContainer);

        var correct = item.state.item.definition;
        var distractors = engine.getDistractors(item.state.item, z, 1);
        var options = [correct, distractors[0]];
        var correctIdx = Math.floor(Math.random() * 2);
        if (correctIdx === 1) { options = [distractors[0], correct]; }

        var answered = false;
        var optDiv = el('div', 'vq-quick-recall-options');
        options.forEach(function(text, idx) {
            var opt = el('button', 'vq-quick-option', text);
            opt.addEventListener('click', function() {
                if (answered) return;
                answered = true;
                clearTimer();
                unlockAudio();
                VQAudio.tap();
                var isCorrect = (idx === correctIdx);
                opt.classList.add(isCorrect ? 'correct' : 'wrong');
                if (!isCorrect) {
                    optDiv.children[correctIdx].classList.add('correct');
                }
                handleAnswer(item, zone, type, isCorrect, text, screen);
            });
            optDiv.appendChild(opt);
        });
        screen.appendChild(optDiv);
        addSkipBtn(screen, zone, item.key);

        // Timer logic
        var startTime = Date.now();
        var lastTickedSecond = timerSec + 1;
        timerInterval = setInterval(function() {
            if (answered) { clearTimer(); return; }
            var elapsed = (Date.now() - startTime) / 1000;
            remaining = Math.max(0, timerSec - elapsed);
            var pct = (remaining / timerSec) * 100;
            var fill = document.getElementById('vqTimerFill');
            if (fill) {
                fill.style.width = pct + '%';
                fill.className = 'vq-timer-fill';
                if (remaining <= 3) fill.classList.add('danger');
                else if (remaining <= 5) fill.classList.add('warning');
            }
            var currentSecond = Math.ceil(remaining);
            if (remaining <= 5 && remaining > 0 && currentSecond < lastTickedSecond) {
                lastTickedSecond = currentSecond;
                VQAudio.tick();
            }
            if (remaining <= 0) {
                answered = true;
                clearTimer();
                optDiv.children[correctIdx].classList.add('correct');
                handleAnswer(item, zone, type, false, '(time up)', screen);
            }
        }, 100);
    });
}

// ========================
// HANDLE ANSWER + FEEDBACK
// ========================
function handleAnswer(item, zone, type, isCorrect, answerGiven, screen) {
    var timeTaken = Date.now() - challengeStartTime;
    var result = engine.recordAnswer(item.key, isCorrect, type);

    if (isCorrect) {
        VQAudio.correct();
        if (result.streakMilestone > 0) {
            setTimeout(function() { VQAudio.streak(); }, 300);
        }
    } else {
        VQAudio.wrong();
    }

    updateHeader();

    // Points popup
    if (isCorrect && result.pointsEarned > 0) {
        showPointsPopup('+' + result.pointsEarned);
        if (result.bonusEarned > 0) {
            setTimeout(function() {
                showBonusPopup('\u{1F525} ' + result.streakMilestone + ' streak! +' + result.bonusEarned);
            }, 400);
        }
    }

    // Submit to server
    submitAnswer(
        engine.questionIndex - 1,
        answerGiven,
        isCorrect,
        timeTaken,
        isCorrect ? (result.pointsEarned + result.bonusEarned) : 0
    );

    // Feedback
    showFeedback(screen, item, isCorrect, result, zone, type);
}

// ========================
// PEDAGOGICAL FEEDBACK GENERATOR
// ========================
function generateFeedback(item, isCorrect, result, type) {
    var w = item.state.item.word;
    var def = item.state.item.definition;
    var ex = item.state.item.example;
    var enc = item.state.encounters; // already incremented by recordAnswer
    var cc = item.state.correctCount;

    if (isCorrect) return generateCorrectFeedback(w, def, ex, enc, cc, type, result);
    return generateWrongFeedback(w, def, ex, enc, type);
}

function generateCorrectFeedback(w, def, ex, enc, cc, type, result) {
    var heading = pick(CORRECT_MSGS);
    var explanation = '';
    var tip = '';

    // Context-sensitive explanation varies by encounter + challenge type
    if (enc <= 1) {
        // First encounter — teach the meaning
        var pool = [
            '<b>' + w + '</b> means <i>' + def + '</i>. You\'ll see this word again soon to strengthen your memory.',
            'You correctly identified that <b>' + w + '</b> means <i>' + def + '</i>. This word will reappear later at a spaced interval.',
            'Right! <b>' + w + '</b> \u2014 <i>' + def + '</i>. We\'ll revisit this to help it stick in your long-term memory.'
        ];
        explanation = pick(pool);
        tip = 'Tip: Try to picture a real situation where you would use "<b>' + w + '</b>".';
    } else if (enc === 2) {
        // Second encounter — reinforce and connect
        var pool2 = [
            'You remembered <b>' + w + '</b>! Spacing out your practice like this strengthens recall.',
            'Great recall! Seeing <b>' + w + '</b> again after a gap helps move it into long-term memory.',
            'Your memory of <b>' + w + '</b> is getting stronger. Each spaced review builds a deeper connection.'
        ];
        explanation = pick(pool2);
        if (type === 2) tip = 'Tip: You matched the definition to the word \u2014 that\'s active recall, the most effective way to learn.';
        else if (type === 3) tip = 'Tip: Using a word in a sentence context helps you understand not just meaning, but usage.';
        else tip = 'Tip: You\'re building both recognition and recall \u2014 two key skills for vocabulary mastery.';
    } else {
        // Third+ encounter — celebrate mastery
        if (result.justLearned) {
            explanation = '<b>' + w + '</b> is now part of your active vocabulary! You\'ve recalled it correctly across multiple spaced intervals.';
            tip = 'Challenge yourself: try using "<b>' + w + '</b>" in a sentence of your own today.';
        } else {
            var pool3 = [
                'Strong recall of <b>' + w + '</b>! Repeated retrieval across different contexts cements vocabulary.',
                'You\'re demonstrating solid knowledge of <b>' + w + '</b>. Each successful recall makes forgetting less likely.',
                '<b>' + w + '</b> is becoming automatic for you. That\'s the goal \u2014 effortless recognition.'
            ];
            explanation = pick(pool3);
            tip = 'Tip: Words that you recall quickly and confidently are well-learned \u2014 keep it up!';
        }
    }

    // Vary the example presentation by encounter
    var exampleHtml = '';
    if (enc <= 1) {
        exampleHtml = '<div class="vq-feedback-example">See it in context: "<i>' + ex + '</i>"</div>';
    } else if (enc === 2) {
        exampleHtml = '<div class="vq-feedback-example">Remember this usage: "<i>' + ex + '</i>"</div>';
    }
    // Third+ encounter: skip example (they know it)

    return {
        heading: heading,
        explanation: explanation,
        example: exampleHtml,
        tip: tip
    };
}

function generateWrongFeedback(w, def, ex, enc, type) {
    var heading = pick(WRONG_MSGS);
    var explanation = '';
    var clarification = '';
    var tip = '';

    // Type-specific pedagogical explanation
    if (type === 1) {
        // Definition match — explain why the correct definition fits
        var pool = [
            'The correct meaning of <b>' + w + '</b> is <i>' + def + '</i>. The other options may seem related, but they describe different concepts.',
            '<b>' + w + '</b> specifically means <i>' + def + '</i>. Focus on the key idea: <b>' + extractKeyPhrase(def) + '</b>.',
            'Remember: <b>' + w + '</b> = <i>' + def + '</i>. Try to connect this meaning to a personal experience.'
        ];
        explanation = pick(pool);
    } else if (type === 2) {
        // Reverse match — help connect definition to word
        var pool2 = [
            'When you read "<i>' + def + '</i>", the matching word is <b>' + w + '</b>. Try picturing the word when you see this definition.',
            'The definition "<i>' + def + '</i>" belongs to <b>' + w + '</b>. Create a mental image linking the two.',
            '<b>' + w + '</b> is the word that means <i>' + def + '</i>. Saying the word aloud can help strengthen the connection.'
        ];
        explanation = pick(pool2);
    } else if (type === 3) {
        // Fill the gap — explain contextual fit
        var pool3 = [
            'In this sentence, <b>' + w + '</b> is the right choice because it means <i>' + def + '</i>, which fits the context.',
            'The gap needs <b>' + w + '</b> \u2014 it\'s the only option meaning <i>' + def + '</i>. Read the full sentence to see how it fits.',
            'Context clue: the sentence is about <i>' + extractKeyPhrase(def) + '</i>, which points to <b>' + w + '</b>.'
        ];
        explanation = pick(pool3);
    } else if (type === 4) {
        // Phrase builder
        explanation = 'The correct phrase is "<b>' + w + '</b>", meaning <i>' + def + '</i>. Phrases have a fixed word order \u2014 try saying it aloud to memorise the rhythm.';
    } else if (type === 5) {
        // Quick recall
        var pool5 = [
            'Quick reminder: <b>' + w + '</b> = <i>' + def + '</i>. Speed comes with repeated exposure \u2014 you\'ll get faster.',
            '<b>' + w + '</b> means <i>' + def + '</i>. Don\'t worry about speed yet; accuracy builds the foundation.'
        ];
        explanation = pick(pool5);
    }

    // Add the contextual example
    clarification = '<div class="vq-feedback-example">Study this example: "<i>' + ex + '</i>"</div>';

    // Encounter-aware encouragement tip
    if (enc <= 1) {
        tip = 'This word will come back sooner so you get another chance. Getting it wrong actually helps you learn!';
    } else if (enc === 2) {
        tip = 'You\'ve seen this before \u2014 the fact that you\'re being tested again means your brain is actively processing it.';
    } else {
        tip = 'Each attempt strengthens the memory trace, even when you get it wrong. You\'re making progress.';
    }

    return {
        heading: heading,
        explanation: explanation,
        example: clarification,
        tip: tip,
        showWord: true
    };
}

function extractKeyPhrase(definition) {
    // Pull out a short key phrase from the definition for emphasis
    var words = definition.split(' ');
    if (words.length <= 4) return definition;
    // Take first meaningful chunk (up to 4 words)
    return words.slice(0, 4).join(' ') + '...';
}

function showFeedback(screen, item, isCorrect, result, zone, type) {
    var fb = el('div', 'vq-feedback ' + (isCorrect ? 'correct-feedback' : 'wrong-feedback'));
    var data = generateFeedback(item, isCorrect, result, type);

    var html = '<div class="vq-feedback-message">' + data.heading + '</div>';

    if (data.showWord) {
        html += '<div class="vq-feedback-correct-answer">' + item.state.item.word + '</div>';
    }

    html += '<div class="vq-feedback-explanation">' + data.explanation + '</div>';
    html += data.example;

    if (data.tip) {
        html += '<div class="vq-feedback-tip">' + data.tip + '</div>';
    }

    if (result.justLearned) {
        html += '<span class="vq-learned-badge">\u2713 Word Learned!</span>';
    }

    fb.innerHTML = html;

    var nextBtn = el('button', 'vq-next-btn', 'Continue');
    var advanced = false;
    function advance() {
        if (advanced) return;
        advanced = true;
        showNextChallenge(zone);
    }
    nextBtn.addEventListener('click', function() { VQAudio.tap(); advance(); });
    fb.appendChild(nextBtn);

    screen.appendChild(fb);

    // Auto-advance for wrong answers after 3.5s
    if (!isCorrect) {
        setTimeout(advance, 3500);
    }
}

// ========================
// POINTS POPUP
// ========================
function showPointsPopup(text) {
    var popup = el('div', 'vq-points-popup', text);
    document.body.appendChild(popup);
    setTimeout(function() { if (popup.parentNode) popup.parentNode.removeChild(popup); }, 900);
}

function showBonusPopup(text) {
    var popup = el('div', 'vq-bonus-popup', text);
    document.body.appendChild(popup);
    setTimeout(function() { if (popup.parentNode) popup.parentNode.removeChild(popup); }, 1100);
}

// ========================
// CONFETTI
// ========================
function showConfetti() {
    var container = el('div', 'vq-confetti-container');
    var colors = ['#E8725A', '#4A90D9', '#5BAB6E', '#7B5EA7', '#F5C542', '#FF9800', '#4CAF50'];
    for (var i = 0; i < 40; i++) {
        var piece = el('div', 'vq-confetti');
        piece.style.left = Math.random() * 100 + '%';
        piece.style.background = colors[i % colors.length];
        piece.style.animationDuration = (1 + Math.random() * 2) + 's';
        piece.style.animationDelay = (Math.random() * 0.5) + 's';
        piece.style.width = (6 + Math.random() * 6) + 'px';
        piece.style.height = (6 + Math.random() * 6) + 'px';
        container.appendChild(piece);
    }
    document.body.appendChild(container);
    setTimeout(function() { if (container.parentNode) container.parentNode.removeChild(container); }, 3500);
}

// ========================
// ZONE COMPLETE
// ========================
function showZoneComplete(zone) {
    clearTimer();
    showConfetti();
    VQAudio.zoneComplete();

    showScreen(function(screen) {
        var prog = engine.getZoneProgress(zone.id);
        var stats = engine.getStats();
        var complete = el('div', 'vq-zone-complete');

        complete.innerHTML =
            '<h2 class="vq-zone-complete-title" style="color:' + zone.color + '">' + zone.name + '</h2>' +
            '<p class="vq-zone-complete-subtitle">' +
                (engine.isZoneComplete(zone.id) ? 'All words learned! Amazing work!' : 'Great progress! Come back to learn more.') +
            '</p>' +
            '<div class="vq-zone-stats">' +
                '<div class="vq-zone-stat"><div class="vq-zone-stat-value" style="color:' + zone.color + '">' + prog.learned + '/' + prog.total + '</div><div class="vq-zone-stat-label">Words Learned</div></div>' +
                '<div class="vq-zone-stat"><div class="vq-zone-stat-value" style="color:' + zone.color + '">' + stats.accuracy + '%</div><div class="vq-zone-stat-label">Accuracy</div></div>' +
                '<div class="vq-zone-stat"><div class="vq-zone-stat-value" style="color:' + zone.color + '">' + stats.score + '</div><div class="vq-zone-stat-label">Total Points</div></div>' +
                '<div class="vq-zone-stat"><div class="vq-zone-stat-value" style="color:' + zone.color + '">' + stats.bestStreak + '</div><div class="vq-zone-stat-label">Best Streak</div></div>' +
            '</div>';

        if (engine.isGameComplete()) {
            var endBtn = el('button', 'vq-btn vq-btn-primary', 'See Your Impact Report \u2192');
            endBtn.addEventListener('click', function() { VQAudio.tap(); showEndScreen(); });
            complete.appendChild(endBtn);
        } else {
            var mapBtn = el('button', 'vq-btn vq-btn-primary', '\u2190 Back to Map');
            mapBtn.addEventListener('click', function() { VQAudio.tap(); showMap(); });
            complete.appendChild(mapBtn);
        }

        screen.appendChild(complete);
    });
}

// ========================
// END GAME SCREEN
// ========================
function showEndScreen() {
    clearTimer();
    if (elapsedInterval) { clearInterval(elapsedInterval); elapsedInterval = null; }
    showConfetti();
    VQAudio.gameComplete();

    var stats = engine.getStats();
    var report = engine.getImpactReport();

    showScreen(function(screen) {
        var end = el('div', 'vq-end-screen');

        var starsHtml = '';
        for (var i = 0; i < 5; i++) {
            starsHtml += i < report.rank.stars ? '\u2B50' : '\u2606';
        }

        end.innerHTML =
            '<h2 class="vq-end-title">Journey Complete!</h2>' +
            '<p class="vq-end-subtitle">You helped rebuild Hopeville</p>' +
            '<div class="vq-end-rank">' + report.rank.title + '</div>' +
            '<div class="vq-end-stars">' + starsHtml + '</div>' +
            '<div class="vq-impact-report">' +
                '<div class="vq-impact-title">\u{1F3D8}\uFE0F Hopeville Impact Report</div>' +
                '<div class="vq-impact-items">' +
                    '<div><div class="vq-impact-item-icon">\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}\u{200D}\u{1F466}</div><div class="vq-impact-item-value">' + report.families + '</div><div class="vq-impact-item-label">Families Helped</div></div>' +
                    '<div><div class="vq-impact-item-icon">\u{1F4DA}</div><div class="vq-impact-item-value">' + report.books + '</div><div class="vq-impact-item-label">Books Donated</div></div>' +
                    '<div><div class="vq-impact-item-icon">\u23F0</div><div class="vq-impact-item-value">' + report.hours + '</div><div class="vq-impact-item-label">Volunteer Hours</div></div>' +
                    '<div><div class="vq-impact-item-icon">\u{1F3D7}\uFE0F</div><div class="vq-impact-item-value">' + report.buildings + '</div><div class="vq-impact-item-label">Buildings Restored</div></div>' +
                '</div>' +
            '</div>' +
            '<div class="vq-end-stats">' +
                '<div class="vq-end-stat"><div class="vq-end-stat-value" style="color:#F5C542">' + stats.score + '</div><div class="vq-end-stat-label">Points</div></div>' +
                '<div class="vq-end-stat"><div class="vq-end-stat-value" style="color:#4CAF50">' + stats.accuracy + '%</div><div class="vq-end-stat-label">Accuracy</div></div>' +
                '<div class="vq-end-stat"><div class="vq-end-stat-value" style="color:#E8725A">' + stats.bestStreak + '</div><div class="vq-end-stat-label">Best Streak</div></div>' +
                '<div class="vq-end-stat"><div class="vq-end-stat-value" style="color:#7B5EA7">' + stats.learnedCount + '/' + stats.totalWords + '</div><div class="vq-end-stat-label">Learned</div></div>' +
            '</div>';

        var finBtn = el('button', 'vq-btn vq-btn-primary', 'Finish \u2192');
        finBtn.addEventListener('click', function() {
            VQAudio.tap();
            window.location.href = '../../index.html';
        });
        end.appendChild(finBtn);

        screen.appendChild(end);
    });
}

// Return the init function from the IIFE
return function vqInit(config, area) {
    try {
        gameArea = area;
        document.body.classList.add('vq-active');
        document.body.style.background = '#FFF8F0';

        wrapper = el('div', 'vq-game');
        gameArea.innerHTML = '';
        gameArea.appendChild(wrapper);

        engine = VQEngine.create(config);
        audio = VQAudio;
        gameStartTime = Date.now();
        startElapsedTimer();

        showMap();
    } catch (err) {
        console.error('[VocabularyQuest] Init error:', err);
        area.innerHTML = '<div style="padding:2rem;text-align:center;color:red">' +
            '<h3>Game failed to load</h3><p>' + err.message + '</p></div>';
    }
};

})();

// MODULE REGISTRATION (global scope — GameModules defined in game.js)
if (typeof GameModules !== 'undefined') {
    GameModules['vocabulary_quest'] = { init: VQGameInit };
}

// Self-start: game.js IIFE already ran, so we trigger init ourselves.
if (typeof GAME_TYPE !== 'undefined' && GAME_TYPE === 'vocabulary_quest') {
    var _ga = document.getElementById('gameArea');
    if (_ga && typeof VQGameInit === 'function') {
        VQGameInit(GAME_CONFIG, _ga);
    }
}
