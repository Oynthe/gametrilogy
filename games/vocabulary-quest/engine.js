/* ============================================
   Vocabulary Quest — Spaced Repetition Engine
   Core game state, spacing queue, and word tracking.
   ============================================ */

var VQEngine = (function() {
    'use strict';

    function shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }

    class SpacedRepetitionEngine {
        constructor(config) {
            this.settings = config.settings || {};
            this.zones = config.zones || [];

            // Word states: key → { ... }
            this.words = new Map();

            // Queues
            this.freshQueue = [];       // keys not yet shown
            this.spacingQueue = [];     // { key, remaining } — waiting to reappear
            this.crossZoneQueue = [];   // keys for cross-zone review at zone start

            // Zone tracking
            this.visitedZones = new Set();
            this.currentZoneId = null;

            // Counters
            this.totalItemsShown = 0;
            this.questionIndex = 0;
            this.learnedCount = 0;
            this.totalWords = 0;

            // Player stats
            this.totalCorrect = 0;
            this.totalWrong = 0;
            this.totalSkipped = 0;
            this.streak = 0;
            this.bestStreak = 0;
            this.score = 0;

            // Count total words across all zones
            this.zones.forEach(z => { this.totalWords += z.items.length; });
        }

        /* ----- Zone Management ----- */

        enterZone(zoneId) {
            this.currentZoneId = zoneId;
            const zone = this.zones.find(z => z.id === zoneId);
            if (!zone) return;

            // Cross-zone reviews from previously visited zones
            if (this.visitedZones.size > 0) {
                this._addCrossZoneReviews(zoneId);
            }

            // Add fresh items if zone not yet visited
            if (!this.visitedZones.has(zoneId)) {
                zone.items.forEach((item, idx) => {
                    const key = zoneId + ':' + idx;
                    this.words.set(key, {
                        key: key,
                        zoneId: zoneId,
                        itemIndex: idx,
                        item: item,
                        zone: zone,
                        encounters: 0,
                        correctCount: 0,
                        learned: false,
                        challengeTypesUsed: [],
                        inSpacingQueue: false
                    });
                    this.freshQueue.push(key);
                });
                // Shuffle fresh items for variety
                shuffle(this.freshQueue);
            }

            this.visitedZones.add(zoneId);
        }

        _addCrossZoneReviews(currentZoneId) {
            const count = this.settings.cross_zone_review_count || 3;
            var candidates = [];
            this.words.forEach(function(state) {
                if (state.zoneId !== currentZoneId && !state.learned && state.encounters > 0) {
                    candidates.push(state.key);
                }
            });
            shuffle(candidates);

            // Remove from spacing queue if they're there
            var reviews = candidates.slice(0, count);
            for (var i = 0; i < reviews.length; i++) {
                var key = reviews[i];
                var sqIdx = this.spacingQueue.findIndex(function(sq) { return sq.key === key; });
                if (sqIdx !== -1) {
                    this.spacingQueue.splice(sqIdx, 1);
                    this.words.get(key).inSpacingQueue = false;
                }
            }
            this.crossZoneQueue = reviews;
        }

        /* ----- Item Retrieval ----- */

        getNextItem() {
            // 1. Cross-zone reviews first
            if (this.crossZoneQueue.length > 0) {
                var key = this.crossZoneQueue.shift();
                var state = this.words.get(key);
                if (state) return { key: key, state: state, isCrossZoneReview: true };
            }

            // 2. Check spacing queue for ready items (remaining <= 0)
            var readyIdx = -1;
            var lowestRemaining = Infinity;
            for (var i = 0; i < this.spacingQueue.length; i++) {
                if (this.spacingQueue[i].remaining <= 0 && this.spacingQueue[i].remaining < lowestRemaining) {
                    readyIdx = i;
                    lowestRemaining = this.spacingQueue[i].remaining;
                }
            }
            if (readyIdx !== -1) {
                var sq = this.spacingQueue.splice(readyIdx, 1)[0];
                var state = this.words.get(sq.key);
                state.inSpacingQueue = false;
                return { key: sq.key, state: state, isCrossZoneReview: false };
            }

            // 3. Fresh items from current zone
            while (this.freshQueue.length > 0) {
                var key = this.freshQueue.shift();
                var state = this.words.get(key);
                if (state && !state.learned) {
                    return { key: key, state: state, isCrossZoneReview: false };
                }
            }

            // 4. Force-serve spacing queue item with shortest remaining
            if (this.spacingQueue.length > 0) {
                this.spacingQueue.sort(function(a, b) { return a.remaining - b.remaining; });
                var sq = this.spacingQueue.shift();
                var state = this.words.get(sq.key);
                state.inSpacingQueue = false;
                return { key: sq.key, state: state, isCrossZoneReview: false };
            }

            return null; // Zone session done
        }

        hasItemsForZone(zoneId) {
            // Check if there are any unlearned words for this zone
            var hasUnlearned = false;
            this.words.forEach(function(state) {
                if (state.zoneId === zoneId && !state.learned) hasUnlearned = true;
            });
            if (!hasUnlearned) return false;

            // Check fresh queue
            for (var i = 0; i < this.freshQueue.length; i++) {
                var state = this.words.get(this.freshQueue[i]);
                if (state && state.zoneId === zoneId) return true;
            }

            // Check spacing queue
            for (var i = 0; i < this.spacingQueue.length; i++) {
                var state = this.words.get(this.spacingQueue[i].key);
                if (state && state.zoneId === zoneId) return true;
            }

            // Zone not visited yet
            if (!this.visitedZones.has(zoneId)) return true;

            return hasUnlearned; // Still has unlearned words, they'll come from spacing
        }

        /* ----- Answer Recording ----- */

        recordAnswer(key, isCorrect, challengeType) {
            var state = this.words.get(key);
            if (!state) return {};

            state.encounters++;
            if (state.challengeTypesUsed.indexOf(challengeType) === -1) {
                state.challengeTypesUsed.push(challengeType);
            }

            var pointsEarned = 0;
            var bonusEarned = 0;
            var streakMilestone = 0;

            if (isCorrect) {
                state.correctCount++;
                this.totalCorrect++;
                this.streak++;
                if (this.streak > this.bestStreak) this.bestStreak = this.streak;

                pointsEarned = this.settings.points_per_correct || 10;

                // Streak bonuses
                if (this.streak > 0 && this.streak % 10 === 0) {
                    bonusEarned = this.settings.bonus_per_streak_10 || 50;
                    streakMilestone = this.streak;
                } else if (this.streak > 0 && this.streak % 5 === 0) {
                    bonusEarned = this.settings.bonus_per_streak_5 || 20;
                    streakMilestone = this.streak;
                }

                this.score += pointsEarned + bonusEarned;
            } else {
                this.totalWrong++;
                this.streak = 0;
            }

            // Decrement all spacing counters (this item was "shown")
            for (var i = 0; i < this.spacingQueue.length; i++) {
                this.spacingQueue[i].remaining--;
            }
            this.totalItemsShown++;
            this.questionIndex++;

            // Check if learned
            var justLearned = false;
            if (!state.learned && state.correctCount >= (this.settings.recalls_to_learn || 3)) {
                state.learned = true;
                this.learnedCount++;
                justLearned = true;
            } else if (!state.learned) {
                // Add to spacing queue
                var interval = this._getSpacing(state, isCorrect);
                state.inSpacingQueue = true;
                this.spacingQueue.push({ key: key, remaining: interval });
            }

            return {
                pointsEarned: pointsEarned,
                bonusEarned: bonusEarned,
                streakMilestone: streakMilestone,
                justLearned: justLearned,
                streak: this.streak
            };
        }

        skipItem(key) {
            // Decrement spacing counters (item was shown even if skipped)
            for (var i = 0; i < this.spacingQueue.length; i++) {
                this.spacingQueue[i].remaining--;
            }
            this.totalItemsShown++;
            this.totalSkipped++;

            // Put back with short interval
            var state = this.words.get(key);
            if (state) {
                state.inSpacingQueue = true;
                this.spacingQueue.push({ key: key, remaining: 2 });
            }
        }

        /* ----- Spacing Logic ----- */

        _getSpacing(state, isCorrect) {
            var s = this.settings;
            var enc = state.encounters;

            if (enc <= 1) {
                return isCorrect ? (s.spacing_correct_first || 6) : (s.spacing_wrong_first || 3);
            }
            if (enc === 2) {
                return isCorrect ? (s.spacing_correct_second || 10) : (s.spacing_wrong_second || 4);
            }
            // Third+ encounter
            return isCorrect ? (s.spacing_correct_second || 10) : (s.spacing_wrong_third || 3);
        }

        /* ----- Challenge Type Selection ----- */

        selectChallengeType(state, isCrossZoneReview) {
            if (isCrossZoneReview) return 5; // Quick Recall

            var isPhrase = (state.zoneId === 'town_square');
            var used = state.challengeTypesUsed;
            // Items with "/" in the word can't produce a valid fill-the-gap blank
            var canFillGap = state.item.word.indexOf('/') === -1;

            // First encounter: Definition Match
            if (state.encounters === 0) return 1;

            // Second encounter: Reverse Match or Fill the Gap
            if (state.encounters === 1) {
                if (isPhrase && used.indexOf(4) === -1) return 4;
                if (used.indexOf(2) === -1) return 2;
                if (canFillGap && used.indexOf(3) === -1) return 3;
                return 2;
            }

            // Third+ encounter: use unused types, prefer harder ones
            if (isPhrase && used.indexOf(4) === -1) return 4;
            if (canFillGap && used.indexOf(3) === -1) return 3;
            if (used.indexOf(5) === -1) return 5;
            if (used.indexOf(2) === -1) return 2;

            // All used — random hard type
            var types = canFillGap ? [2, 3, 5] : [2, 5];
            return types[Math.floor(Math.random() * types.length)];
        }

        /* ----- Distractor Generation ----- */

        getDistractors(item, zone, count) {
            count = count || 3;

            // Use pre-defined distractors if available
            if (item.distractors && item.distractors.length >= count) {
                var d = item.distractors.slice();
                shuffle(d);
                return d.slice(0, count);
            }

            // Fallback: definitions from same zone
            var others = [];
            for (var i = 0; i < zone.items.length; i++) {
                if (zone.items[i].word !== item.word) {
                    others.push(zone.items[i].definition);
                }
            }
            shuffle(others);
            return others.slice(0, count);
        }

        getWordDistractors(item, zone, count) {
            count = count || 3;
            var others = [];
            for (var i = 0; i < zone.items.length; i++) {
                if (zone.items[i].word !== item.word) {
                    others.push(zone.items[i].word);
                }
            }
            shuffle(others);
            return others.slice(0, count);
        }

        /* ----- Progress & Stats ----- */

        getZoneProgress(zoneId) {
            var total = 0, learned = 0, encountered = 0;
            this.words.forEach(function(state) {
                if (state.zoneId === zoneId) {
                    total++;
                    if (state.learned) learned++;
                    if (state.encounters > 0) encountered++;
                }
            });
            return { total: total, learned: learned, encountered: encountered };
        }

        isZoneVisited(zoneId) {
            return this.visitedZones.has(zoneId);
        }

        isZoneComplete(zoneId) {
            if (!this.visitedZones.has(zoneId)) return false;
            var allLearned = true;
            var hasWords = false;
            this.words.forEach(function(state) {
                if (state.zoneId === zoneId) {
                    hasWords = true;
                    if (!state.learned) allLearned = false;
                }
            });
            return hasWords && allLearned;
        }

        isGameComplete() {
            return this.learnedCount >= this.totalWords;
        }

        getStats() {
            var total = this.totalCorrect + this.totalWrong;
            return {
                score: this.score,
                learnedCount: this.learnedCount,
                totalWords: this.totalWords,
                totalCorrect: this.totalCorrect,
                totalWrong: this.totalWrong,
                totalSkipped: this.totalSkipped,
                streak: this.streak,
                bestStreak: this.bestStreak,
                accuracy: total > 0 ? Math.round(this.totalCorrect / total * 100) : 0,
                questionsAnswered: this.totalCorrect + this.totalWrong
            };
        }

        /* ----- Impact Report Data ----- */

        getImpactReport() {
            var stats = this.getStats();
            var families = Math.floor(stats.learnedCount * 0.75);
            var books = stats.totalCorrect;
            var hours = Math.floor(stats.questionsAnswered * 0.3);
            var buildings = this.visitedZones.size;

            return {
                families: Math.max(1, families),
                books: Math.max(1, books),
                hours: Math.max(1, hours),
                buildings: buildings,
                rank: this._getRank(stats.score)
            };
        }

        _getRank(score) {
            if (score >= 400) return { title: 'Hopeville Hero', stars: 5 };
            if (score >= 300) return { title: 'Community Champion', stars: 4 };
            if (score >= 200) return { title: 'Town Helper', stars: 3 };
            if (score >= 100) return { title: 'Rising Volunteer', stars: 2 };
            return { title: 'New Arrival', stars: 1 };
        }
    }

    return { create: function(config) { return new SpacedRepetitionEngine(config); }, shuffle: shuffle };
})();
