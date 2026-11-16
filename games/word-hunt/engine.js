/* ============================================
   Word Hunt — Game-3 Engine (Stage 3)
   Chapter state, target enumeration, attempt tracking, tiered scoring,
   and missed-items tracking for adaptive remediation (consumed by Stage 7).
   Prefix: WordHuntEngine
   ============================================ */

var WordHuntEngine = (function() {

    function Engine(config) {
        this.config = config || {};
        this.settings = (config && config.settings) || {};
        this.chapters = (config && config.chapters) || [];
        this.vocabulary = (config && config.vocabulary) || {};
        this.briefing = (config && config.briefing) || {};
        this.paired = (config && config.paired) || {};
        this.glossary = (config && config.glossary) || {};

        this.currentChapterIndex = -1;
        this.score = 0;
        this.missed = [];      // array of { target, chapterId, passageId, occurrenceIdx }
        this.foundCount = 0;
        this.totalCount = 0;

        // Joker pool — one Confer + one Reveal-One. Replenished to fresh
        // 1+1 on entry to the Final Briefing chapter (Stage 7 calls replenishJokers).
        this.jokers = { confer: 1, reveal_one: 1 };

        // Build a flat ordered list of every scored encounter in the game.
        // Each encounter gets a stable global question_index for platform locks.
        // Spine encounters: per-occurrence (a target appearing twice in a passage
        // generates two entries). Tail items: one entry per item.
        this.encounters = [];
        this._buildEncounterIndex();
        this.totalCount = this.encounters.length;
    }

    Engine.prototype._buildEncounterIndex = function() {
        var qIdx = 0;
        for (var ci = 0; ci < this.chapters.length; ci++) {
            var ch = this.chapters[ci];
            // Spine encounters
            var passages = ch.passages || [];
            for (var pi = 0; pi < passages.length; pi++) {
                var p = passages[pi];
                var perTargetSeen = {};
                var targets = p.targets || [];
                for (var ti = 0; ti < targets.length; ti++) {
                    var t = targets[ti];
                    if (t.scored === false) continue;
                    var w = t.word;
                    perTargetSeen[w] = (perTargetSeen[w] || 0) + 1;
                    var occ = perTargetSeen[w] - 1;
                    this.encounters.push({
                        question_index: qIdx++,
                        kind: 'spine',
                        chapterIndex: ci,
                        chapterId: ch.id,
                        passageIndex: pi,
                        passageId: p.id,
                        target: w,
                        occurrenceIndex: occ,
                        sense: t.sense || null
                    });
                }
            }
            // Tail encounters (one per item)
            var tail = ch.tail || null;
            if (tail && tail.items && tail.items.length) {
                for (var xi = 0; xi < tail.items.length; xi++) {
                    var it = tail.items[xi];
                    this.encounters.push({
                        question_index: qIdx++,
                        kind: 'tail',
                        variant: tail.variant,
                        chapterIndex: ci,
                        chapterId: ch.id,
                        tailIndex: xi,
                        tailId: it.id,
                        target: it.target
                    });
                }
            }
            // Final hunt encounters: one per distinct target word in the
            // combined-passage hunt that closes the Final Briefing chapter.
            var fh = ch.final_hunt || null;
            if (fh && fh.targets && fh.targets.length) {
                for (var fi = 0; fi < fh.targets.length; fi++) {
                    var w = fh.targets[fi];
                    this.encounters.push({
                        question_index: qIdx++,
                        kind: 'final_hunt',
                        chapterIndex: ci,
                        chapterId: ch.id,
                        huntIndex: fi,
                        target: w
                    });
                }
            }
        }
    };

    /* ---------- Config accessors ---------- */
    Engine.prototype.getBriefing = function() { return this.briefing || {}; };
    Engine.prototype.getJournalist = function() { return this.config.journalist || {}; };
    Engine.prototype.getPaired = function() { return this.paired || {}; };
    Engine.prototype.getSettings = function() { return this.settings || {}; };
    Engine.prototype.getChapterCount = function() { return this.chapters.length; };
    Engine.prototype.getChapter = function(i) { return this.chapters[i] || null; };
    Engine.prototype.getCurrentChapter = function() { return this.getChapter(this.currentChapterIndex); };
    Engine.prototype.getScore = function() { return this.score; };
    Engine.prototype.getFoundCount = function() { return this.foundCount; };
    Engine.prototype.getTotalCount = function() { return this.totalCount; };
    Engine.prototype.getMissed = function() { return this.missed.slice(); };
    Engine.prototype.getGlossary = function() { return this.glossary || {}; };

    Engine.prototype.getDefinition = function(word) {
        if (!word) return '';
        var key = String(word).toLowerCase();
        var glossary = this.glossary || {};
        if (glossary[word] && glossary[word].en) return String(glossary[word].en);
        for (var k in glossary) {
            if (k.toLowerCase() === key && glossary[k] && glossary[k].en) return String(glossary[k].en);
        }
        return '';
    };

    Engine.prototype.getGloss = function(word) {
        if (!word) return '';
        var key = String(word).toLowerCase();
        var glossary = this.glossary || {};
        if (glossary[word] && glossary[word].tr) return String(glossary[word].tr);
        for (var k in glossary) {
            if (k.toLowerCase() === key && glossary[k] && glossary[k].tr) return String(glossary[k].tr);
        }
        return '';
    };

    Engine.prototype.getPreteach = function(chapterIndex) {
        var ch = this.getChapter(chapterIndex);
        return (ch && ch.preteach) ? ch.preteach : null;
    };

    Engine.prototype.getMatching = function(chapterIndex) {
        var ch = this.getChapter(chapterIndex);
        return (ch && ch.matching) ? ch.matching : null;
    };

    Engine.prototype.getFinalHunt = function(chapterIndex) {
        var ch = this.getChapter(chapterIndex);
        return (ch && ch.final_hunt) ? ch.final_hunt : null;
    };

    Engine.prototype.advanceChapter = function() {
        this.currentChapterIndex += 1;
        return this.getCurrentChapter();
    };

    /* ---------- Spine passage state ---------- */

    /**
     * Begin a passage. Returns a passage state object the UI uses to drive
     * the spine screen. The same object is mutated by each tap.
     */
    Engine.prototype.beginPassage = function(chapterIndex, passageIndex) {
        var ch = this.chapters[chapterIndex];
        if (!ch) return null;
        var passage = (ch.passages || [])[passageIndex];
        if (!passage) return null;

        var encountersInPassage = [];
        for (var i = 0; i < this.encounters.length; i++) {
            var e = this.encounters[i];
            if (e.kind === 'spine' && e.chapterIndex === chapterIndex && e.passageIndex === passageIndex) {
                encountersInPassage.push(e);
            }
        }

        // Per-target occurrence counter: tells us, given a tapped word, which
        // global encounter that tap satisfies (in lexical-position order).
        var remainingByTarget = {};
        for (var j = 0; j < encountersInPassage.length; j++) {
            var e2 = encountersInPassage[j];
            if (!remainingByTarget[e2.target]) remainingByTarget[e2.target] = [];
            remainingByTarget[e2.target].push(e2);
        }

        return {
            chapterIndex: chapterIndex,
            chapterId: ch.id,
            passageIndex: passageIndex,
            passageId: passage.id,
            text: passage.text,
            encounters: encountersInPassage,    // ordered, fixed
            remainingByTarget: remainingByTarget,
            wrongTaps: 0,                        // passage-scoped (drives tier on next correct)
            wrongsSinceLastCorrect: 0,           // encounter-scoped (drives missed flag)
            foundEncounterIndices: {},           // tokenIndex -> encounter (for UI styling)
            revealedEncounter: null              // set after 2 wrong taps (Stage 3d)
        };
    };

    /**
     * Tier helper. Given the wrongTaps count BEFORE a correct tap, return the
     * points that correct tap should earn.
     */
    Engine.prototype.pointsForTier = function(wrongCount) {
        if (wrongCount <= 0) return this.settings.points_correct_first || 100;
        if (wrongCount === 1) return this.settings.points_correct_second || 60;
        return this.settings.points_correct_third || 30;
    };

    /**
     * Resolve a tap on a token. Token belongs to a position in the passage
     * text. Returns one of:
     *   { kind: 'correct', encounter, points, wrongCount }
     *   { kind: 'duplicate' }                        // already-found target tapped again
     *   { kind: 'wrong', wrongCount, shouldReveal }  // shouldReveal = (wrongCount >= 2 && there is an unfound encounter)
     */
    Engine.prototype.resolveTap = function(passageState, tokenIndex, tokenWord) {
        if (!passageState || !tokenWord) return { kind: 'wrong', wrongCount: passageState ? passageState.wrongTaps : 0, shouldReveal: false };

        // Already-found token? Treat as duplicate (no penalty, no points).
        if (passageState.foundEncounterIndices[tokenIndex]) {
            return { kind: 'duplicate' };
        }

        // Match against any remaining encounter for this exact word
        // (case-insensitive, whitespace-collapsed — multi-word targets like
        // "brain food" can pick up NBSPs / double spaces along the way).
        var key = String(tokenWord).toLowerCase().replace(/\s+/g, ' ').trim();
        var queue = null;
        for (var k in passageState.remainingByTarget) {
            var nk = String(k).toLowerCase().replace(/\s+/g, ' ').trim();
            if (nk === key && passageState.remainingByTarget[k].length > 0) {
                queue = passageState.remainingByTarget[k];
                break;
            }
        }

        if (queue && queue.length > 0) {
            // Correct: consume the first remaining encounter for this target.
            var encounter = queue.shift();
            var pts = this.pointsForTier(passageState.wrongTaps);
            // Capture encounter-scoped wrongs BEFORE the reset below — the
            // export pipeline records this on the team-lock row so that
            // research aggregates can give Word Hunt a real wrong_count
            // and split RT across correct vs wrong attempts.
            var wrongsBefore = passageState.wrongsSinceLastCorrect;
            this.score += pts;
            this.foundCount += 1;
            passageState.foundEncounterIndices[tokenIndex] = encounter;
            // Adaptive remediation: an encounter is queued only if the team
            // tapped wrong immediately before finding it. Items found cleanly
            // even after a passage-earlier wrong tap don't need remediation.
            if (passageState.wrongsSinceLastCorrect > 0) this._addMissed(encounter);
            passageState.wrongsSinceLastCorrect = 0;
            return { kind: 'correct', encounter: encounter, points: pts, wrongCount: passageState.wrongTaps, wrongsBefore: wrongsBefore };
        }

        // Wrong tap.
        passageState.wrongTaps += 1;
        passageState.wrongsSinceLastCorrect += 1;
        var unfoundExists = false;
        for (var kk in passageState.remainingByTarget) {
            if (passageState.remainingByTarget[kk].length > 0) { unfoundExists = true; break; }
        }
        return {
            kind: 'wrong',
            wrongCount: passageState.wrongTaps,
            shouldReveal: passageState.wrongTaps >= 2 && unfoundExists
        };
    };

    /**
     * Pick the next unfound encounter to reveal (Stage 3d highlight + fuller example).
     */
    Engine.prototype.pickRevealTarget = function(passageState) {
        if (!passageState) return null;
        for (var k in passageState.remainingByTarget) {
            var q = passageState.remainingByTarget[k];
            if (q.length > 0) return q[0];
        }
        return null;
    };

    /**
     * True when every spine encounter in the passage has been satisfied.
     */
    Engine.prototype.isPassageComplete = function(passageState) {
        if (!passageState) return false;
        for (var k in passageState.remainingByTarget) {
            if (passageState.remainingByTarget[k].length > 0) return false;
        }
        return true;
    };

    /**
     * Mark any remaining encounters in a passage as missed (for adaptive
     * remediation in Stage 7). Called when the passage force-advances.
     */
    Engine.prototype.recordPassageMissed = function(passageState) {
        if (!passageState) return [];
        var added = [];
        for (var k in passageState.remainingByTarget) {
            var q = passageState.remainingByTarget[k];
            for (var i = 0; i < q.length; i++) {
                this.missed.push(q[i]);
                added.push(q[i]);
            }
        }
        return added;
    };

    /* ---------- Final hunt (Final Briefing wrap-up) ----------
     * One combined passage that contains every scored target word from the
     * game. Players hunt freely with no definitions; each distinct target
     * scores once, on its first correct tap. They can finish at any time
     * after the first find — the Finish button surfaces a confirmation.
     */
    Engine.prototype.beginFinalHunt = function(chapterIndex) {
        var ch = this.getChapter(chapterIndex);
        if (!ch || !ch.final_hunt) return null;
        var encs = [];
        for (var i = 0; i < this.encounters.length; i++) {
            if (this.encounters[i].kind === 'final_hunt' && this.encounters[i].chapterIndex === chapterIndex) {
                encs.push(this.encounters[i]);
            }
        }
        if (!encs.length) return null;
        return {
            chapterIndex: chapterIndex,
            chapterId: ch.id,
            text: ch.final_hunt.passage || '',
            encounters: encs,                 // one per distinct target
            foundByTarget: {},                // target (lowercased) -> encounter
            finished: false
        };
    };

    Engine.prototype.resolveFinalHuntTap = function(state, tokenWord) {
        if (!state || state.finished) return { kind: 'duplicate' };
        var key = String(tokenWord || '').toLowerCase().replace(/\s+/g, ' ').trim();
        if (!key) return { kind: 'wrong' };
        if (state.foundByTarget[key]) return { kind: 'duplicate' };
        var matchEnc = null;
        for (var i = 0; i < state.encounters.length; i++) {
            var t = String(state.encounters[i].target || '').toLowerCase().replace(/\s+/g, ' ').trim();
            if (t === key) { matchEnc = state.encounters[i]; break; }
        }
        if (!matchEnc) return { kind: 'wrong' };
        state.foundByTarget[key] = matchEnc;
        var pts = this.settings.points_correct_first || 100;
        this.score += pts;
        this.foundCount += 1;
        return { kind: 'correct', encounter: matchEnc, points: pts, wrongCount: 0, wrongsBefore: 0 };
    };

    Engine.prototype.getFinalHuntFoundCount = function(state) {
        if (!state) return 0;
        var n = 0;
        for (var k in state.foundByTarget) if (state.foundByTarget[k]) n += 1;
        return n;
    };

    Engine.prototype.getFinalHuntUnfound = function(state) {
        if (!state) return [];
        var out = [];
        for (var i = 0; i < state.encounters.length; i++) {
            var enc = state.encounters[i];
            var key = String(enc.target).toLowerCase().replace(/\s+/g, ' ').trim();
            if (!state.foundByTarget[key]) out.push(enc);
        }
        return out;
    };

    /* ---------- Tail items (variants c and d) ---------- */

    /**
     * Begin a tail item. Returns a state object the UI mutates.
     * For variant 'c': { kind:'c', encounter, item, wrongTaps, resolved, revealed }
     * For variant 'd': { kind:'d', encounter, item, wrongPicks, resolved, revealedOptionId }
     */
    Engine.prototype.beginTailItem = function(chapterIndex, tailIndex) {
        var ch = this.chapters[chapterIndex];
        if (!ch || !ch.tail || !ch.tail.items) return null;
        var item = ch.tail.items[tailIndex];
        if (!item) return null;

        // Locate the encounter for this tail item (built in _buildEncounterIndex).
        var encounter = null;
        for (var i = 0; i < this.encounters.length; i++) {
            var e = this.encounters[i];
            if (e.kind === 'tail' && e.chapterIndex === chapterIndex && e.tailIndex === tailIndex) {
                encounter = e; break;
            }
        }
        if (!encounter) return null;

        return {
            kind: ch.tail.variant,                 // 'c' or 'd'
            chapterIndex: chapterIndex,
            chapterId: ch.id,
            tailIndex: tailIndex,
            tailId: item.id,
            item: item,
            encounter: encounter,
            wrongTaps: 0,
            resolved: false,
            revealedOptionId: null
        };
    };

    /**
     * Variant (c): resolve a tap on a tokenized word inside the passage.
     * Returns { kind:'correct', encounter, points } | { kind:'wrong', wrongCount, shouldReveal } | { kind:'duplicate' }.
     */
    Engine.prototype.resolveTailTapC = function(tailState, tokenWord) {
        if (!tailState || tailState.resolved) return { kind: 'duplicate' };
        if (!tokenWord) return { kind: 'wrong', wrongCount: tailState.wrongTaps, shouldReveal: false };

        var target = String(tailState.item.target || '').toLowerCase().replace(/\s+/g, ' ').trim();
        var typed = String(tokenWord).toLowerCase().replace(/\s+/g, ' ').trim();
        if (typed === target) {
            tailState.resolved = true;
            var pts = this.pointsForTier(tailState.wrongTaps);
            this.score += pts;
            this.foundCount += 1;
            if (tailState.wrongTaps > 0) this._addMissed(tailState.encounter);
            return { kind: 'correct', encounter: tailState.encounter, points: pts, wrongCount: tailState.wrongTaps, wrongsBefore: tailState.wrongTaps };
        }
        tailState.wrongTaps += 1;
        return {
            kind: 'wrong',
            wrongCount: tailState.wrongTaps,
            shouldReveal: tailState.wrongTaps >= 2
        };
    };

    /**
     * Variant (d): resolve a pick on one of the option passages.
     * Returns { kind:'correct', encounter, points } | { kind:'wrong', wrongCount, shouldReveal } | { kind:'duplicate' }.
     */
    Engine.prototype.resolveTailPickD = function(tailState, optionId) {
        if (!tailState || tailState.resolved) return { kind: 'duplicate' };
        var options = (tailState.item.options || []);
        var picked = null;
        for (var i = 0; i < options.length; i++) {
            if (options[i].id === optionId) { picked = options[i]; break; }
        }
        if (!picked) return { kind: 'wrong', wrongCount: tailState.wrongTaps, shouldReveal: false };

        if (picked.correct) {
            tailState.resolved = true;
            var pts = this.pointsForTier(tailState.wrongTaps);
            this.score += pts;
            this.foundCount += 1;
            if (tailState.wrongTaps > 0) this._addMissed(tailState.encounter);
            return { kind: 'correct', encounter: tailState.encounter, points: pts, wrongCount: tailState.wrongTaps, wrongsBefore: tailState.wrongTaps };
        }
        tailState.wrongTaps += 1;
        return {
            kind: 'wrong',
            wrongCount: tailState.wrongTaps,
            shouldReveal: tailState.wrongTaps >= 1   // Two-option pick — reveal after first wrong.
        };
    };

    /**
     * Mark a tail item as missed (forced-advance or skipped).
     */
    Engine.prototype.recordTailMissed = function(tailState) {
        if (!tailState || tailState.resolved) return null;
        this.missed.push(tailState.encounter);
        return tailState.encounter;
    };

    /**
     * Find the option in a variant-d item that has correct=true.
     */
    Engine.prototype.findCorrectOption = function(tailState) {
        if (!tailState || !tailState.item.options) return null;
        for (var i = 0; i < tailState.item.options.length; i++) {
            if (tailState.item.options[i].correct) return tailState.item.options[i];
        }
        return null;
    };

    /* ---------- Jokers ---------- */

    Engine.prototype.getJokers = function() {
        return { confer: this.jokers.confer || 0, reveal_one: this.jokers.reveal_one || 0 };
    };

    Engine.prototype.canUseJoker = function(type) {
        return (this.jokers[type] || 0) > 0;
    };

    Engine.prototype.consumeJoker = function(type) {
        if (!this.canUseJoker(type)) return false;
        this.jokers[type] -= 1;
        return true;
    };

    /**
     * Final Briefing replenishes the joker pool to one of each.
     */
    Engine.prototype.replenishJokers = function() {
        this.jokers = { confer: 1, reveal_one: 1 };
    };

    /* ---------- Missed-items tracking for adaptive remediation ---------- */

    Engine.prototype._addMissed = function(encounter) {
        if (!encounter) return;
        // Don't double-track the same global encounter.
        for (var i = 0; i < this.missed.length; i++) {
            if (this.missed[i].question_index === encounter.question_index) return;
        }
        this.missed.push(encounter);
    };

    /**
     * Replace the missed list (used when the SSE team_state event delivers
     * the team's authoritative missed_items_json). Filters to recognized
     * encounter shapes so the engine never holds garbage.
     */
    Engine.prototype.setMissed = function(items) {
        if (!items || !items.length) { this.missed = []; return; }
        var out = [];
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (it && typeof it.question_index === 'number') out.push(it);
        }
        this.missed = out;
    };

    /* ---------- End-of-game reporting (Stage 9) ---------- */

    /**
     * Returns the unique set of target words the team had to work for,
     * derived from this.missed. A word is "tricky" if any of its encounters
     * required a wrong-tap before resolution (or was queued for remediation).
     */
    Engine.prototype.getTrickyTargets = function() {
        var seen = {};
        var out = [];
        for (var i = 0; i < this.missed.length; i++) {
            var w = this.missed[i].target;
            if (!w || seen[w.toLowerCase()]) continue;
            seen[w.toLowerCase()] = 1;
            out.push(w);
        }
        return out;
    };

    /**
     * Returns the unique set of scored target words (HP + secondary) that
     * are NOT in the tricky list — the words the team got cleanly.
     */
    Engine.prototype.getMasteredTargets = function() {
        var tricky = {};
        var trickyList = this.getTrickyTargets();
        for (var i = 0; i < trickyList.length; i++) tricky[trickyList[i].toLowerCase()] = 1;
        var hp = (this.vocabulary.high_priority || []);
        var sec = (this.vocabulary.secondary || []);
        var pool = hp.concat(sec);
        var seen = {};
        var out = [];
        for (var j = 0; j < pool.length; j++) {
            var w = pool[j];
            if (!w) continue;
            var key = w.toLowerCase();
            if (tricky[key] || seen[key]) continue;
            seen[key] = 1;
            out.push(w);
        }
        return out;
    };

    Engine.prototype.getSurveyUrl = function() {
        return (this.config && this.config.survey_url) ? String(this.config.survey_url) : '';
    };

    /**
     * Linearised list of all spine + tail-c passages, used by Review Mode.
     * Tail (d) items don't fit the "passage with target highlighted" pattern
     * so they're surfaced as a one-line synthesised review card by the UI.
     */
    Engine.prototype.getAllPassagesForReview = function() {
        var out = [];
        for (var ci = 0; ci < this.chapters.length; ci++) {
            var ch = this.chapters[ci];
            var passages = ch.passages || [];
            for (var pi = 0; pi < passages.length; pi++) {
                var p = passages[pi];
                var targets = [];
                var seen = {};
                for (var ti = 0; ti < (p.targets || []).length; ti++) {
                    var w = p.targets[ti].word;
                    if (!seen[w.toLowerCase()]) { seen[w.toLowerCase()] = 1; targets.push(w); }
                }
                out.push({
                    chapterId: ch.id, chapterTitle: ch.title || '', kind: 'spine',
                    passageId: p.id, text: p.text || '', targets: targets
                });
            }
            var tail = ch.tail || null;
            if (tail && tail.items) {
                for (var xi = 0; xi < tail.items.length; xi++) {
                    var it = tail.items[xi];
                    if (tail.variant === 'c') {
                        out.push({
                            chapterId: ch.id, chapterTitle: ch.title || '', kind: 'tail-c',
                            passageId: it.id, text: it.passage || '', targets: [it.target],
                            cue: it.meaning_cue || ''
                        });
                    } else if (tail.variant === 'd') {
                        var correct = null;
                        for (var oi = 0; oi < (it.options || []).length; oi++) {
                            if (it.options[oi].correct) { correct = it.options[oi]; break; }
                        }
                        if (correct) {
                            out.push({
                                chapterId: ch.id, chapterTitle: ch.title || '', kind: 'tail-d',
                                passageId: it.id, text: correct.text || '', targets: [it.target],
                                cue: it.prompt || ''
                            });
                        }
                    }
                }
            }
        }
        return out;
    };

    return {
        create: function(config) { return new Engine(config); }
    };
})();
