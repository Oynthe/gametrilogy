/* ============================================
   The Word Alchemist — Collocation Match Engine
   Chapter management, scoring, match validation,
   streak tracking, Chapter 5 variants.
   ============================================ */

var CMEngine = (function() {

    function shuffle(arr) {
        for (var i = arr.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var temp = arr[i];
            arr[i] = arr[j];
            arr[j] = temp;
        }
        return arr;
    }

    function Engine(config) {
        this.settings = config.settings || {};
        this.chapters = config.chapters || [];
        this.currentChapterIndex = -1;
        this.chapterState = null;
        this.questionIndex = 0;

        // Overall game stats
        this.score = 0;
        this.totalCorrectFirstTry = 0;
        this.totalCorrect = 0;
        this.totalWrong = 0;
        this.streak = 0;
        this.bestStreak = 0;
        this.chapterResults = [];
        this.allBrewedPotions = [];

        // REV-6 refinement: chapter indices (0-based) that the learner
        // skipped via "Skip to Master's Challenge". Empty = full-brew.
        this.skippedChapterIndices = [];

        // Count total pairs across all chapters
        this.totalPairs = 0;
        for (var i = 0; i < this.chapters.length; i++) {
            this.totalPairs += this.chapters[i].pairs.length;
        }
    }

    /* ----- Chapter Management ----- */

    Engine.prototype.getChapterCount = function() {
        return this.chapters.length;
    };

    Engine.prototype.startChapter = function(index) {
        this.currentChapterIndex = index;
        var chapter = this.chapters[index];

        this.chapterState = {
            chapter: chapter,
            remainingPairs: chapter.pairs.slice(),
            matchedPairs: [],
            wrongAttemptsPerBase: {},
            firstTryTracking: {},
            matchStartTimes: {},
            chapterStartTime: Date.now(),
            firstTryCount: 0,
            totalMatched: 0,
            chapterWrong: 0,
            chapterStreak: 0,
            // Joker state — one of each per chapter
            jokers: { reveal: 1, eliminate: 1, freeze: 1 },
            assistedBases: {},
            timeFrozenUntil: 0
        };

        // Initialise per-pair tracking
        for (var i = 0; i < chapter.pairs.length; i++) {
            var base = chapter.pairs[i].base;
            this.chapterState.wrongAttemptsPerBase[base] = 0;
            this.chapterState.firstTryTracking[base] = true;
        }

        // For Chapter 5 (index 4), set up variant mechanics
        if (index === 4) {
            this._setupChapter5();
        } else {
            // REV-2: Ch2/3/4 end with a finale variant. Prefer the config's
            // finale_variant when it's a valid type, otherwise fall back to
            // the design defaults (Ch2=reverse, Ch3=speed, Ch4=triple;
            // Ch1 has no finale). The fallback protects against stale DB
            // configs that pre-date the finale_variant field or have it
            // blanked out — the bonus round fires either way.
            var validFinaleTypes = { triple: 1, reverse: 1, speed: 1 };
            var defaultsByIndex = { 1: 'reverse', 2: 'speed', 3: 'triple' };
            var finale = chapter.finale_variant;
            if (!validFinaleTypes[finale]) {
                finale = defaultsByIndex[index] || null;
            }
            if (finale) {
                this._setupFinaleVariant(finale);
            }
        }

        return chapter;
    };

    /**
     * REV-2: Prepare a single variant round to be played as the finale of a
     * non-Chapter-5 chapter. Pulls the required pair(s) out of remainingPairs
     * so the standard-matching rounds only see the leftover pool; stores the
     * variant descriptor on chapterState.pendingFinale so the UI can detect
     * and launch it once remainingPairs is empty.
     */
    Engine.prototype._setupFinaleVariant = function(type) {
        if (!type || !this.chapterState) return;
        var chapter = this.chapterState.chapter;
        var pool = this.chapterState.remainingPairs.slice();
        shuffle(pool);

        var variant = null;
        if (type === 'triple') {
            if (pool.length < 3) return;
            var picked = pool.slice(0, 3);
            variant = { type: 'triple', data: picked };
            this.chapterState.remainingPairs = pool.slice(3);
        } else if (type === 'reverse') {
            if (pool.length < 1) return;
            variant = { type: 'reverse', data: pool[0] };
            this.chapterState.remainingPairs = pool.slice(1);
        } else if (type === 'speed') {
            if (pool.length < 1) return;
            var pick = pool[0];
            // Distractors pulled from this chapter's other partners only
            var others = [];
            for (var i = 0; i < chapter.pairs.length; i++) {
                if (chapter.pairs[i].partner !== pick.partner) {
                    others.push(chapter.pairs[i].partner);
                }
            }
            shuffle(others);
            pick._distractors = others.slice(0, 3);
            variant = { type: 'speed', data: pick };
            this.chapterState.remainingPairs = pool.slice(1);
        }

        if (variant) {
            this.chapterState.pendingFinale = variant;
            // variantWrongAttempts is shared with Ch5's variant paths
            this.chapterState.variantWrongAttempts = this.chapterState.variantWrongAttempts || {};
        }
    };

    /**
     * REV-6 refinement: record which chapters the learner skipped via the
     * "Skip to Master's Challenge" button. `fromChapterIndex` is the 0-based
     * index of the chapter whose completion screen issued the skip, so the
     * skipped set is every chapter between it and Ch5 exclusive.
     */
    Engine.prototype.markChaptersSkipped = function(fromChapterIndex) {
        var skipped = [];
        var lastBeforeMaster = this.chapters.length - 2; // Ch5 is last; Ch4 is last skippable
        for (var i = fromChapterIndex + 1; i <= lastBeforeMaster; i++) {
            skipped.push(i);
        }
        this.skippedChapterIndices = skipped;
    };

    Engine.prototype._setupChapter5 = function() {
        var ch5Pairs = this.chapterState.remainingPairs.slice();
        shuffle(ch5Pairs);

        // Triple Threat: 2 rounds of 3 pairs = uses all 6 ch5 pairs.
        // Unchanged: this is the Ch5 identity marker, skip or no skip.
        var tripleGroups = [ch5Pairs.slice(0, 3), ch5Pairs.slice(3, 6)];

        var skipped = this.skippedChapterIndices || [];
        var hasSkip = skipped.length > 0;

        // Reverse Brew + Speed Forge pool: all of Ch1–4 for full-brew,
        // restricted to skipped chapters only when a skip occurred.
        var poolChapterIndices = hasSkip ? skipped : [0, 1, 2, 3];
        var reviewPool = [];
        for (var a = 0; a < poolChapterIndices.length; a++) {
            var ci = poolChapterIndices[a];
            for (var j = 0; j < this.chapters[ci].pairs.length; j++) {
                reviewPool.push(this.chapters[ci].pairs[j]);
            }
        }
        shuffle(reviewPool);
        var reversePairs = reviewPool.slice(0, 2);
        var speedPairs = reviewPool.slice(2, 4);

        // Speed-forge distractor pool: every partner in the whole game.
        var allPartners = [];
        for (var i = 0; i < this.chapters.length; i++) {
            for (var j = 0; j < this.chapters[i].pairs.length; j++) {
                allPartners.push(this.chapters[i].pairs[j].partner);
            }
        }

        function buildDistractors(correctPartner) {
            var distractors = [];
            var pool = allPartners.slice();
            shuffle(pool);
            for (var k = 0; k < pool.length && distractors.length < 3; k++) {
                if (pool[k] !== correctPartner) {
                    distractors.push(pool[k]);
                }
            }
            return distractors;
        }

        for (var i = 0; i < speedPairs.length; i++) {
            speedPairs[i]._distractors = buildDistractors(speedPairs[i].partner);
        }

        // Base variant sequence (Ch5 native + the 4 pool slots).
        this.chapterState.variants = [
            { type: 'triple', data: tripleGroups[0] },
            { type: 'triple', data: tripleGroups[1] },
            { type: 'reverse', data: reversePairs[0] },
            { type: 'reverse', data: reversePairs[1] },
            { type: 'speed', data: speedPairs[0] },
            { type: 'speed', data: speedPairs[1] }
        ];

        // Catch-up rounds: every pair in every skipped chapter becomes one
        // extra variant round. Within each chapter: shuffle, split into
        // Reverse (ceil) and Speed (floor), interleave R,S,R,S,... Chapters
        // are covered earliest-first so exposure order mirrors curriculum.
        var catchupCount = 0;
        if (hasSkip) {
            for (var s = 0; s < skipped.length; s++) {
                var chIdx = skipped[s];
                var chPairs = this.chapters[chIdx].pairs.slice();
                shuffle(chPairs);
                var total = chPairs.length;
                // Odd split: extra pair goes to Reverse (gentler variant).
                var reverseCount = Math.ceil(total / 2);
                var reverseGroup = chPairs.slice(0, reverseCount);
                var speedGroup = chPairs.slice(reverseCount);

                for (var sp = 0; sp < speedGroup.length; sp++) {
                    speedGroup[sp]._distractors = buildDistractors(speedGroup[sp].partner);
                }

                var maxLen = Math.max(reverseGroup.length, speedGroup.length);
                for (var m = 0; m < maxLen; m++) {
                    if (m < reverseGroup.length) {
                        this.chapterState.variants.push({ type: 'reverse', data: reverseGroup[m] });
                        catchupCount++;
                    }
                    if (m < speedGroup.length) {
                        this.chapterState.variants.push({ type: 'speed', data: speedGroup[m] });
                        catchupCount++;
                    }
                }
            }
        }

        this.chapterState.variantIndex = 0;
        this.chapterState.isChapter5 = true;
        this.chapterState.catchupRoundCount = catchupCount;
        this.chapterState.skippedChapterIndices = skipped.slice();

        // Track wrong attempts for variants separately
        this.chapterState.variantWrongAttempts = {};
    };

    Engine.prototype.isChapter5 = function() {
        return this.chapterState && this.chapterState.isChapter5;
    };

    Engine.prototype.getCurrentVariant = function() {
        if (!this.chapterState || !this.chapterState.variants) return null;
        if (this.chapterState.variantIndex >= this.chapterState.variants.length) return null;
        return this.chapterState.variants[this.chapterState.variantIndex];
    };

    Engine.prototype.advanceVariant = function() {
        if (!this.chapterState || !this.chapterState.variants) return null;
        this.chapterState.variantIndex++;
        return this.getCurrentVariant();
    };

    /* ----- Shelf Items (for standard chapters 1-4) ----- */

    Engine.prototype.getShelfItems = function() {
        if (!this.chapterState) return { bases: [], partners: [] };

        var bases = [];
        var partners = [];
        for (var i = 0; i < this.chapterState.remainingPairs.length; i++) {
            var p = this.chapterState.remainingPairs[i];
            bases.push(p.base);
            partners.push(p.partner);
        }
        shuffle(bases);
        shuffle(partners);
        return { bases: bases, partners: partners };
    };

    /* ----- Match Validation ----- */

    Engine.prototype.attemptMatch = function(baseWord, partner) {
        if (!this.chapterState) return null;

        // Find the correct pair for this base
        var correctPair = null;
        var pairIndex = -1;
        for (var i = 0; i < this.chapterState.remainingPairs.length; i++) {
            if (this.chapterState.remainingPairs[i].base === baseWord) {
                correctPair = this.chapterState.remainingPairs[i];
                pairIndex = i;
                break;
            }
        }
        if (!correctPair) return null;

        var isCorrect = (correctPair.partner === partner);
        var result = {
            correct: isCorrect,
            pair: correctPair,
            pointsEarned: 0,
            timeBonus: 0,
            streakBonus: 0,
            streakCount: 0
        };

        if (isCorrect) {
            // Calculate points based on attempt number
            var wrongCount = this.chapterState.wrongAttemptsPerBase[baseWord] || 0;
            var wasAssisted = this.chapterState.assistedBases[baseWord] || false;
            var isFirstTry = (wrongCount === 0 && !wasAssisted);

            if (isFirstTry) {
                result.pointsEarned = this.settings.points_correct_first || 100;
                this.chapterState.firstTryCount++;
                this.totalCorrectFirstTry++;
            } else if (wrongCount === 1) {
                result.pointsEarned = this.settings.points_correct_second || 60;
            } else {
                result.pointsEarned = this.settings.points_correct_third || 30;
            }

            // Time bonus (frozen time doesn't count against player)
            var matchStart = this.chapterState.matchStartTimes[baseWord];
            if (matchStart) {
                var elapsed = this.isTimeFrozen() ? 0 : (Date.now() - matchStart) / 1000;
                var fastWindow = this.settings.time_bonus_fast_seconds || 5;
                var slowWindow = this.settings.time_bonus_window_seconds || 15;
                var maxBonus = this.settings.time_bonus_max || 50;
                if (elapsed <= fastWindow) {
                    result.timeBonus = maxBonus;
                } else if (elapsed < slowWindow) {
                    result.timeBonus = Math.round(maxBonus * (1 - (elapsed - fastWindow) / (slowWindow - fastWindow)));
                }
            }

            // Streak tracking (consecutive first-try)
            if (isFirstTry) {
                this.streak++;
                this.chapterState.chapterStreak++;
                if (this.streak > this.bestStreak) this.bestStreak = this.streak;

                // Check streak bonuses
                if (this.streak === 5) {
                    result.streakBonus = this.settings.streak_5_bonus || 150;
                    result.streakCount = 5;
                } else if (this.streak === 3) {
                    result.streakBonus = this.settings.streak_3_bonus || 50;
                    result.streakCount = 3;
                }
            } else {
                this.streak = 0;
                this.chapterState.chapterStreak = 0;
            }

            result.pointsEarned += result.timeBonus + result.streakBonus;
            this.score += result.pointsEarned;
            this.totalCorrect++;
            this.chapterState.totalMatched++;

            // Remove from remaining, add to matched
            this.chapterState.remainingPairs.splice(pairIndex, 1);
            this.chapterState.matchedPairs.push(correctPair);
            this.allBrewedPotions.push({
                pair: correctPair,
                chapterIndex: this.currentChapterIndex,
                chapterTitle: this.chapterState.chapter.title,
                potionColour: this.chapterState.chapter.potion_colour
            });

            this.questionIndex++;

        } else {
            // Wrong attempt
            this.chapterState.wrongAttemptsPerBase[baseWord] =
                (this.chapterState.wrongAttemptsPerBase[baseWord] || 0) + 1;
            this.chapterState.chapterWrong++;
            this.totalWrong++;
        }

        return result;
    };

    /** Record the start time for a base word selection (for time bonus) */
    Engine.prototype.markMatchStart = function(baseWord) {
        if (this.chapterState) {
            this.chapterState.matchStartTimes[baseWord] = Date.now();
        }
    };

    /* ----- Chapter 5 Variant Matching ----- */

    /** Triple Threat: check all 3 assignments at once */
    Engine.prototype.attemptTripleMatch = function(assignments) {
        // assignments: [{ base, partner }, ...]
        var allCorrect = true;
        var variant = this.getCurrentVariant();
        if (!variant || variant.type !== 'triple') return null;

        var pairs = variant.data;
        var results = [];

        for (var i = 0; i < assignments.length; i++) {
            var a = assignments[i];
            var correctPair = null;
            for (var j = 0; j < pairs.length; j++) {
                if (pairs[j].base === a.base) {
                    correctPair = pairs[j];
                    break;
                }
            }
            var correct = correctPair && correctPair.partner === a.partner;
            if (!correct) allCorrect = false;
            results.push({ base: a.base, correct: correct, pair: correctPair });
        }

        var variantKey = 'triple_' + this.chapterState.variantIndex;
        if (!this.chapterState.variantWrongAttempts[variantKey]) {
            this.chapterState.variantWrongAttempts[variantKey] = 0;
        }

        var totalPoints = 0;

        if (allCorrect) {
            var wrongCount = this.chapterState.variantWrongAttempts[variantKey];
            for (var i = 0; i < pairs.length; i++) {
                var pts = 0;
                if (wrongCount === 0) {
                    pts = this.settings.points_correct_first || 100;
                    this.chapterState.firstTryCount++;
                    this.totalCorrectFirstTry++;
                    this.streak++;
                    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
                } else if (wrongCount === 1) {
                    pts = this.settings.points_correct_second || 60;
                    this.streak = 0;
                } else {
                    pts = this.settings.points_correct_third || 30;
                    this.streak = 0;
                }
                totalPoints += pts;
                this.totalCorrect++;
                this.chapterState.totalMatched++;
                this.questionIndex++;

                this.allBrewedPotions.push({
                    pair: pairs[i],
                    chapterIndex: this.currentChapterIndex,
                    chapterTitle: this.chapterState.chapter.title,
                    potionColour: this.chapterState.chapter.potion_colour
                });
            }

            // Streak bonus check (=== not >= to fire once per threshold)
            var streakBonus = 0;
            if (this.streak === 5) {
                streakBonus = this.settings.streak_5_bonus || 150;
            } else if (this.streak === 3) {
                streakBonus = this.settings.streak_3_bonus || 50;
            }
            totalPoints += streakBonus;
            this.score += totalPoints;
        } else {
            this.chapterState.variantWrongAttempts[variantKey]++;
            this.chapterState.chapterWrong++;
            this.totalWrong++;
        }

        return { allCorrect: allCorrect, results: results, pointsEarned: totalPoints };
    };

    /** Reverse Brew: player selects base + partner from a sentence */
    Engine.prototype.attemptReverseBrew = function(base, partner) {
        var variant = this.getCurrentVariant();
        if (!variant || variant.type !== 'reverse') return null;

        var pair = variant.data;
        var correct = (pair.base === base && pair.partner === partner);

        var variantKey = 'reverse_' + this.chapterState.variantIndex;
        if (!this.chapterState.variantWrongAttempts[variantKey]) {
            this.chapterState.variantWrongAttempts[variantKey] = 0;
        }

        var pts = 0;
        if (correct) {
            var wrongCount = this.chapterState.variantWrongAttempts[variantKey];
            if (wrongCount === 0) {
                pts = this.settings.points_correct_first || 100;
                this.chapterState.firstTryCount++;
                this.totalCorrectFirstTry++;
                this.streak++;
                if (this.streak > this.bestStreak) this.bestStreak = this.streak;
            } else if (wrongCount === 1) {
                pts = this.settings.points_correct_second || 60;
                this.streak = 0;
            } else {
                pts = this.settings.points_correct_third || 30;
                this.streak = 0;
            }
            this.score += pts;
            this.totalCorrect++;
            this.chapterState.totalMatched++;
            this.questionIndex++;
            // Post-round brew summary + end-of-game Recipe Book include
            // variant pairs too (finale reverses as well as Ch5 reverses).
            this.allBrewedPotions.push({
                pair: pair,
                chapterIndex: this.currentChapterIndex,
                chapterTitle: this.chapterState.chapter.title,
                potionColour: this.chapterState.chapter.potion_colour
            });
        } else {
            this.chapterState.variantWrongAttempts[variantKey]++;
            this.chapterState.chapterWrong++;
            this.totalWrong++;
        }

        return { correct: correct, pair: pair, pointsEarned: pts };
    };

    /** Speed Forge: player selects partner from 4 options */
    Engine.prototype.attemptSpeedForge = function(selectedPartner) {
        var variant = this.getCurrentVariant();
        if (!variant || variant.type !== 'speed') return null;

        var pair = variant.data;
        var correct = (pair.partner === selectedPartner);

        var variantKey = 'speed_' + this.chapterState.variantIndex;
        if (!this.chapterState.variantWrongAttempts[variantKey]) {
            this.chapterState.variantWrongAttempts[variantKey] = 0;
        }

        var pts = 0;
        if (correct) {
            var wrongCount = this.chapterState.variantWrongAttempts[variantKey];
            if (wrongCount === 0) {
                pts = this.settings.points_correct_first || 100;
                this.chapterState.firstTryCount++;
                this.totalCorrectFirstTry++;
                this.streak++;
                if (this.streak > this.bestStreak) this.bestStreak = this.streak;
            } else if (wrongCount === 1) {
                pts = this.settings.points_correct_second || 60;
                this.streak = 0;
            } else {
                pts = this.settings.points_correct_third || 30;
                this.streak = 0;
            }
            this.score += pts;
            this.totalCorrect++;
            this.chapterState.totalMatched++;
            this.questionIndex++;
            // Post-round brew summary + end-of-game Recipe Book include
            // variant pairs too (finale speeds as well as Ch5 speeds).
            this.allBrewedPotions.push({
                pair: pair,
                chapterIndex: this.currentChapterIndex,
                chapterTitle: this.chapterState.chapter.title,
                potionColour: this.chapterState.chapter.potion_colour
            });
        } else {
            this.chapterState.variantWrongAttempts[variantKey]++;
            this.chapterState.chapterWrong++;
            this.totalWrong++;
        }

        return { correct: correct, pair: pair, pointsEarned: pts };
    };

    /** Speed Forge timeout — count as wrong, advance past this pair */
    Engine.prototype.speedForgeTimeout = function() {
        var variant = this.getCurrentVariant();
        if (!variant || variant.type !== 'speed') return;

        this.chapterState.chapterWrong++;
        this.totalWrong++;
        this.streak = 0;
        // totalCorrect is NOT incremented — timeout is a failure
        this.chapterState.totalMatched++; // advance past this pair for completion check
        this.questionIndex++;

        var pair = variant.data;
        return { correct: false, pair: pair, pointsEarned: 0, timedOut: true };
    };

    /* ----- Jokers ----- */

    Engine.prototype.getJokerState = function() {
        if (!this.chapterState) return { reveal: 0, eliminate: 0, freeze: 0 };
        return {
            reveal: this.chapterState.jokers.reveal,
            eliminate: this.chapterState.jokers.eliminate,
            freeze: this.chapterState.jokers.freeze
        };
    };

    /** Reveal joker: returns the correct partner for a base word */
    Engine.prototype.useRevealJoker = function(baseWord) {
        if (!this.chapterState || this.chapterState.jokers.reveal <= 0) return null;
        var partner = null;
        for (var i = 0; i < this.chapterState.remainingPairs.length; i++) {
            if (this.chapterState.remainingPairs[i].base === baseWord) {
                partner = this.chapterState.remainingPairs[i].partner;
                break;
            }
        }
        if (!partner) return null;
        this.chapterState.jokers.reveal--;
        this.chapterState.assistedBases[baseWord] = true;
        return partner;
    };

    /** Eliminate joker: returns 2 wrong partners to hide for a given base */
    Engine.prototype.useEliminateJoker = function(baseWord) {
        if (!this.chapterState || this.chapterState.jokers.eliminate <= 0) return null;
        var correctPartner = null;
        for (var i = 0; i < this.chapterState.remainingPairs.length; i++) {
            if (this.chapterState.remainingPairs[i].base === baseWord) {
                correctPartner = this.chapterState.remainingPairs[i].partner;
                break;
            }
        }
        if (!correctPartner) return null;
        // Gather wrong partners
        var wrongPartners = [];
        for (var i = 0; i < this.chapterState.remainingPairs.length; i++) {
            var p = this.chapterState.remainingPairs[i].partner;
            if (p !== correctPartner) wrongPartners.push(p);
        }
        shuffle(wrongPartners);
        var toRemove = wrongPartners.slice(0, Math.min(2, wrongPartners.length));
        this.chapterState.jokers.eliminate--;
        this.chapterState.assistedBases[baseWord] = true;
        return toRemove;
    };

    /** Freeze joker: freezes time bonus for 15 seconds / adds 5s in speed forge */
    Engine.prototype.useFreezeJoker = function() {
        if (!this.chapterState || this.chapterState.jokers.freeze <= 0) return false;
        this.chapterState.jokers.freeze--;
        this.chapterState.timeFrozenUntil = Date.now() + 15000;
        return true;
    };

    Engine.prototype.isTimeFrozen = function() {
        return this.chapterState && Date.now() < this.chapterState.timeFrozenUntil;
    };

    /* ----- Translations (REV-4) ----- */

    /**
     * Pure lookup: returns the Turkish gloss for the current chapter's base
     * word, or an empty string. Does not affect any scoring or timing state.
     */
    Engine.prototype.getTranslation = function(baseWord) {
        if (!this.chapterState) return '';
        var pool = this.chapterState.remainingPairs || [];
        for (var i = 0; i < pool.length; i++) {
            if (pool[i].base === baseWord) {
                return pool[i].translation_tr || '';
            }
        }
        var matched = this.chapterState.matchedPairs || [];
        for (var j = 0; j < matched.length; j++) {
            if (matched[j].base === baseWord) {
                return matched[j].translation_tr || '';
            }
        }
        return '';
    };

    /* ----- Hints ----- */

    Engine.prototype.getHintPartner = function(baseWord) {
        if (!this.chapterState) return null;
        var threshold = this.settings.hint_shimmer_after_wrong || 2;
        var wrongCount = this.chapterState.wrongAttemptsPerBase[baseWord] || 0;
        if (wrongCount < threshold) return null;

        // Find the correct partner
        for (var i = 0; i < this.chapterState.remainingPairs.length; i++) {
            if (this.chapterState.remainingPairs[i].base === baseWord) {
                return this.chapterState.remainingPairs[i].partner;
            }
        }
        return null;
    };

    /* ----- Chapter Completion ----- */

    Engine.prototype.isChapterComplete = function() {
        if (!this.chapterState) return false;
        if (this.chapterState.isChapter5) {
            return this.chapterState.variantIndex >= this.chapterState.variants.length;
        }
        return this.chapterState.remainingPairs.length === 0;
    };

    Engine.prototype.completeChapter = function() {
        if (!this.chapterState) return null;

        var chapter = this.chapterState.chapter;
        var totalPairs = chapter.pairs.length;

        // For chapter 5, count includes variant pairs
        var matched = this.chapterState.totalMatched;
        var countForAccuracy = this.chapterState.isChapter5
            ? this.chapterState.firstTryCount + this.chapterState.chapterWrong
            : totalPairs;

        // First-try accuracy for star rating
        var firstTryRate = countForAccuracy > 0
            ? this.chapterState.firstTryCount / Math.max(totalPairs, matched)
            : 0;

        var stars = 1;
        if (firstTryRate >= (this.settings.star_3_threshold || 0.80)) {
            stars = 3;
        } else if (firstTryRate >= (this.settings.star_2_threshold || 0.50)) {
            stars = 2;
        }

        // Chapter bonus
        var chapterBonus = 0;
        if (stars === 3) {
            chapterBonus = this.settings.chapter_bonus_3star || 200;
        } else if (stars === 2) {
            chapterBonus = this.settings.chapter_bonus_2star || 100;
        }

        // Perfect chapter bonus
        var isPerfect = (this.chapterState.chapterWrong === 0);
        if (isPerfect) {
            chapterBonus += this.settings.perfect_chapter_bonus || 500;
        }

        this.score += chapterBonus;

        var elapsed = Date.now() - this.chapterState.chapterStartTime;

        var result = {
            chapterIndex: this.currentChapterIndex,
            chapterTitle: chapter.title,
            stars: stars,
            firstTryRate: firstTryRate,
            firstTryCount: this.chapterState.firstTryCount,
            totalPairs: totalPairs,
            totalMatched: matched,
            wrongAttempts: this.chapterState.chapterWrong,
            chapterBonus: chapterBonus,
            isPerfect: isPerfect,
            timeElapsed: elapsed,
            potionColour: chapter.potion_colour
        };

        this.chapterResults.push(result);
        return result;
    };

    /* ----- Game Completion ----- */

    Engine.prototype.isLastChapter = function() {
        return this.currentChapterIndex >= this.chapters.length - 1;
    };

    Engine.prototype.getGameResults = function() {
        // Average star rating
        var totalStars = 0;
        for (var i = 0; i < this.chapterResults.length; i++) {
            totalStars += this.chapterResults[i].stars;
        }
        var avgStars = this.chapterResults.length > 0
            ? totalStars / this.chapterResults.length
            : 0;

        // Title
        var title = 'Novice Alchemist';
        if (avgStars >= 2.8) title = 'Master Alchemist';
        else if (avgStars >= 2.3) title = 'Skilled Alchemist';
        else if (avgStars >= 1.5) title = 'Apprentice Brewer';

        var totalAnswers = this.totalCorrect + this.totalWrong;
        var accuracy = totalAnswers > 0
            ? Math.round(this.totalCorrect / totalAnswers * 100)
            : 0;

        return {
            score: this.score,
            title: title,
            avgStars: avgStars,
            accuracy: accuracy,
            totalCorrect: this.totalCorrect,
            totalWrong: this.totalWrong,
            bestStreak: this.bestStreak,
            chapterResults: this.chapterResults,
            allPotions: this.allBrewedPotions
        };
    };

    /* ----- Progress for API ----- */

    Engine.prototype.getProgressData = function() {
        return {
            score: this.score,
            current_question: this.questionIndex,
            correct_answers: this.totalCorrect,
            wrong_answers: this.totalWrong,
            streak: this.streak,
            best_streak: this.bestStreak
        };
    };

    return {
        create: function(config) { return new Engine(config); },
        shuffle: shuffle
    };
})();
