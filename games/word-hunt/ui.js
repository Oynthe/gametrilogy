/* ============================================
   Word Hunt — Game-3 UI (Stage 2)
   Onboarding flow:
     init -> Briefing-from-HQ -> Ready, Team X? -> Stage-2 placeholder
   Persistent frame (team strip + journalist + Briefing button) is rendered on
   every screen. The Briefing button opens a replay overlay that pauses any
   active chapter timer (chapter timers arrive in Stage 3 — pause hook is in
   place but a no-op until then).
   Prefix: wh-
   ============================================ */

var WHGameInit = (function() {

    /* ---------- Module-level state ---------- */
    var engine = null;
    var gameArea = null;
    var wrapper = null;
    var contentArea = null;
    var team = null;        // { team_id, name, members:[{id,nickname}], ... }
    var teamPollTimer = null;
    var briefingOverlayOpen = false;
    var pauseListeners = [];   // Stage 3+ chapter timer registers a pause/resume callback here
    var teamFetched = false;
    var audioUnlocked = false;

    /* ---------- DOM helpers ---------- */

    function el(tag, cls, html) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (html !== undefined) e.innerHTML = html;
        return e;
    }

    function escapeHtml(s) {
        if (s === undefined || s === null) return '';
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function escapeRegex(s) {
        return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    // Defensive normaliser for target/word comparisons — multi-word targets
    // like "brain food" can pick up stray non-breaking spaces, double spaces,
    // or case-mismatched copies as the value round-trips through HTML
    // attributes, JSON, and SSE state. Lowercase + trim + collapse-whitespace
    // makes equality checks robust to all of those.
    function normalizeWord(s) {
        return String(s == null ? '' : s)
            .replace(/ /g, ' ')
            .trim()
            .toLowerCase()
            .replace(/\s+/g, ' ');
    }

    function displayTeamName(name) {
        var raw = String(name || '').trim();
        if (!raw) return '';
        return /^team\b/i.test(raw) ? raw : 'Team ' + raw;
    }

    /* ---------- Resume-on-refresh / close-and-reopen checkpoints ----------
     * We persist the screen the team is on plus a snapshot of the local
     * engine state (score, foundCount, jokers, missed list, currentChapterIndex)
     * so a tab refresh or browser close won't drop the team back to the
     * Briefing-from-HQ screen. For paired play the server is still the
     * authoritative source of team-shared state — the SSE team_state event
     * after reconnect will overwrite our local missed list and the platform
     * score. The checkpoint here is the screen position itself, which the
     * server doesn't know about. */
    var CHECKPOINT_TTL_MS = 12 * 60 * 60 * 1000;   // 12 hours
    var CHECKPOINT_VERSION = 1;

    function checkpointKey() {
        var sid = (typeof SESSION_ID !== 'undefined') ? SESSION_ID : 'nosid';
        var pid = (typeof playerId !== 'undefined' && playerId) ? playerId : 'nopid';
        return 'wh_progress_' + sid + '_' + pid;
    }

    function _localStorageGet(key) {
        try { return window.localStorage ? window.localStorage.getItem(key) : null; }
        catch (e) { return null; }
    }
    function _localStorageSet(key, value) {
        try { if (window.localStorage) window.localStorage.setItem(key, value); }
        catch (e) { /* private mode / quota — silently degrade */ }
    }
    function _localStorageRemove(key) {
        try { if (window.localStorage) window.localStorage.removeItem(key); }
        catch (e) {}
    }

    function saveCheckpoint(payload) {
        if (!payload) return;
        try {
            payload.version = CHECKPOINT_VERSION;
            payload.savedAt = Date.now();
            payload.sessionId = (typeof SESSION_ID !== 'undefined') ? SESSION_ID : null;
            payload.playerId = (typeof playerId !== 'undefined') ? playerId : null;
            _localStorageSet(checkpointKey(), JSON.stringify(payload));
        } catch (e) {}
    }

    function captureEngineSnapshot() {
        if (!engine) return null;
        try {
            return {
                score: engine.getScore(),
                foundCount: engine.getFoundCount(),
                currentChapterIndex: engine.currentChapterIndex,
                missed: engine.getMissed(),
                jokers: engine.getJokers ? engine.getJokers() : null
            };
        } catch (e) { return null; }
    }

    function checkpoint(screenKind, opts) {
        var payload = {
            screen: screenKind,
            chapterIndex: (opts && typeof opts.chapterIndex === 'number') ? opts.chapterIndex : -1,
            passageIndex: (opts && typeof opts.passageIndex === 'number') ? opts.passageIndex : -1,
            tailIndex: (opts && typeof opts.tailIndex === 'number') ? opts.tailIndex : -1,
            remediationIndex: (opts && typeof opts.remediationIndex === 'number') ? opts.remediationIndex : -1,
            reviewIndex: (opts && typeof opts.reviewIndex === 'number') ? opts.reviewIndex : -1,
            engine: captureEngineSnapshot()
        };
        saveCheckpoint(payload);
    }

    function loadCheckpoint() {
        var raw = _localStorageGet(checkpointKey());
        if (!raw) return null;
        var parsed;
        try { parsed = JSON.parse(raw); } catch (e) { return null; }
        if (!parsed || parsed.version !== CHECKPOINT_VERSION) return null;
        if (typeof SESSION_ID !== 'undefined' && parsed.sessionId !== SESSION_ID) return null;
        if (!parsed.savedAt || (Date.now() - parsed.savedAt) > CHECKPOINT_TTL_MS) {
            _localStorageRemove(checkpointKey());
            return null;
        }
        return parsed;
    }

    function clearCheckpoint() {
        _localStorageRemove(checkpointKey());
    }

    function restoreEngineFromSnapshot(snap) {
        if (!engine || !snap) return;
        if (typeof snap.score === 'number') engine.score = snap.score;
        if (typeof snap.foundCount === 'number') engine.foundCount = snap.foundCount;
        if (typeof snap.currentChapterIndex === 'number') engine.currentChapterIndex = snap.currentChapterIndex;
        if (Array.isArray(snap.missed) && engine.setMissed) engine.setMissed(snap.missed);
        if (snap.jokers && typeof snap.jokers === 'object') {
            engine.jokers = {
                confer: parseInt(snap.jokers.confer, 10) || 0,
                reveal_one: parseInt(snap.jokers.reveal_one, 10) || 0
            };
        }
    }

    function unlockAudio() {
        if (!audioUnlocked && typeof WHAudio !== 'undefined' && WHAudio.unlock) {
            WHAudio.unlock();
            audioUnlocked = true;
        }
    }

    function playWhSound(name) {
        unlockAudio();
        if (typeof WHAudio !== 'undefined' && WHAudio[name]) WHAudio[name]();
    }

    /* ---------- Pause hook (Stage 3+ chapter timers register here) ---------- */

    function registerPauseListener(fn) { pauseListeners.push(fn); }
    function pauseAll() { for (var i = 0; i < pauseListeners.length; i++) pauseListeners[i]('pause'); }
    function resumeAll() { for (var i = 0; i < pauseListeners.length; i++) pauseListeners[i]('resume'); }

    /* ---------- Cooperative class total (session leaderboard, polled) ---------- */

    var coop = { correct: 0, max: 0 };
    var sessionPollTimer = null;
    var sessionPollLastStatus = '';

    /* Why polling, not SSE: every long-lived EventSource pins a PHP-FPM
     * worker for the full SSE_MAX_EXECUTION_TIME (30s). With 20 students in
     * a paired game we'd hold 40 workers (per-team SSE + per-session SSE)
     * and exhaust the FPM pool — so POSTs (state_patch carrying the stage
     * gate, /api/team.php?action=answer, joker requests) queue and time
     * out. That is what made the "Waiting for teammate" screen stick
     * forever once the class hit ~13 players. The lobby was already
     * migrated to polling for this exact reason; this brings the in-game
     * channels in line. */

    function pollSessionOnce() {
        if (typeof BASE_URL === 'undefined' || typeof SESSION_ID === 'undefined') return;
        fetch(BASE_URL + '/api/leaderboard.php?session_id=' + SESSION_ID)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!data) return;
                var sm = data.session && data.session.session_mode;
                // Solo modes don't render the coop ticker; mirror the SSE-side guard.
                if (sm && sm !== 'paired') return;
                var rows = data.leaderboard || [];
                var sumCorrect = 0;
                for (var i = 0; i < rows.length; i++) sumCorrect += (rows[i].correct_answers || 0);
                var summary = data.summary || {};
                var totalQ = summary.total_questions || (typeof TOTAL_QUESTIONS !== 'undefined' ? TOTAL_QUESTIONS : 0);
                var teamCount = summary.total_teams || summary.total_players || rows.length;
                coop.correct = sumCorrect;
                coop.max = teamCount * totalQ;
                refreshCoopTicker();

                // Admin-driven session end (same fan-out as the old game_end SSE).
                var status = data.session && data.session.status;
                if (status === 'finished' && sessionPollLastStatus !== 'finished') {
                    sessionPollLastStatus = 'finished';
                    handleAdminFinish();
                } else if (status) {
                    sessionPollLastStatus = status;
                }
            })
            .catch(function() {});
    }

    function openSessionSse() {
        if (sessionPollTimer) return;
        if (typeof BASE_URL === 'undefined' || typeof SESSION_ID === 'undefined') return;
        // Jitter the first poll so 20 clients don't fire simultaneously.
        var jitter = Math.floor(Math.random() * 1500);
        setTimeout(pollSessionOnce, jitter);
        sessionPollTimer = setInterval(pollSessionOnce, 5000);
    }

    function closeSessionSse() {
        if (sessionPollTimer) { clearInterval(sessionPollTimer); sessionPollTimer = null; }
    }

    function refreshCoopTicker() {
        var holder = document.getElementById('whCoopTicker');
        if (!holder) return;
        if (coop.max <= 0) { holder.style.visibility = 'hidden'; return; }
        holder.style.visibility = 'visible';
        holder.innerHTML = 'Together <strong>' + coop.correct + '</strong> / ' + coop.max;
    }

    /* ---------- Per-team channel (polled, was SSE) ---------- */

    var sseListeners = {};   // event name -> [fn, fn, ...]
    var teamPollTimerInner = null;
    var teamPollLastStateHash = '';
    var teamPollLastLockSig = 0;
    var teamPollLastJokerId = 0;
    var teamPollLastJokerStatus = '';
    var teamPollLastSessionStatus = '';

    function onSse(event, fn) {
        if (!sseListeners[event]) sseListeners[event] = [];
        sseListeners[event].push(fn);
    }
    function emitSse(event, payload) {
        var subs = sseListeners[event] || [];
        for (var i = 0; i < subs.length; i++) {
            try { subs[i](payload); } catch (e) { console.error('[WordHunt] handler error for ' + event + ':', e); }
        }
    }

    function pollTeamOnce() {
        if (!team || !team.team_id) return;
        if (typeof BASE_URL === 'undefined') return;
        var pid = (typeof playerId !== 'undefined' && playerId) ? parseInt(playerId, 10) : 0;
        var url = BASE_URL + '/api/team.php?action=state&team_id=' + team.team_id + (pid ? '&player_id=' + pid : '');
        fetch(url)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!data || !data.team) return;
                var t = data.team;
                var sessionStatus = t.session_status || '';

                // team_state — same fields the SSE event used to ship.
                var statePayload = {
                    team_id: t.team_id,
                    name: t.name,
                    members: t.members,
                    score: t.score,
                    current_question: t.current_question,
                    correct_answers: t.correct_answers,
                    wrong_answers: t.wrong_answers,
                    streak: t.streak,
                    best_streak: t.best_streak,
                    joker_uses_remaining: t.joker_uses_remaining,
                    missed_items: t.missed_items,
                    state: t.state,
                    finished: t.finished,
                    session_status: sessionStatus
                };
                // Match SSE-side hash inputs so we don't re-emit identical events.
                var hash = JSON.stringify([
                    t.score, t.current_question, t.joker_uses_remaining, t.streak,
                    t.finished, t.state, t.missed_items, sessionStatus
                ]);
                if (hash !== teamPollLastStateHash) {
                    teamPollLastStateHash = hash;
                    emitSse('team_state', statePayload);
                }

                // answer_locked — same dedup signature the SSE used.
                if (t.latest_lock && t.latest_lock.locked_by_player_id) {
                    var sig = (t.latest_lock.question_index | 0) * 1000000 + (t.latest_lock.locked_by_player_id | 0);
                    if (sig !== teamPollLastLockSig) {
                        teamPollLastLockSig = sig;
                        emitSse('answer_locked', {
                            question_index: t.latest_lock.question_index | 0,
                            locked_by_player_id: t.latest_lock.locked_by_player_id | 0,
                            locked_by_nickname: t.latest_lock.locked_by_nickname,
                            answer_given: t.latest_lock.answer_given,
                            is_correct: t.latest_lock.is_correct !== null && t.latest_lock.is_correct !== undefined ? (t.latest_lock.is_correct | 0) : null,
                            points_earned: t.latest_lock.points_earned | 0,
                            pulse_ms: 1000
                        });
                    }
                }

                // Joker handshake. team.php?action=state now returns
                // latest_joker (any status) so we can distinguish:
                //   pending and id changed     -> joker_request
                //   resolved for tracked id    -> joker_resolved
                //   resolved before we polled  -> joker_resolved (so the UI
                //                                 doesn't lock on a stale prompt)
                var lj = t.latest_joker || null;
                if (lj && lj.status === 'pending' && lj.id !== teamPollLastJokerId) {
                    teamPollLastJokerId = lj.id;
                    teamPollLastJokerStatus = 'pending';
                    emitSse('joker_request', {
                        joker_id: lj.id | 0,
                        joker_type: lj.joker_type,
                        question_index: lj.question_index | 0,
                        requested_by_player_id: lj.requested_by_player_id | 0,
                        requested_by_nickname: lj.requested_by_nickname,
                        requested_at: lj.requested_at,
                        expires_at: lj.expires_at,
                        confirm_seconds: lj.confirm_seconds || 3
                    });
                } else if (lj && teamPollLastJokerStatus === 'pending'
                           && lj.id === teamPollLastJokerId
                           && lj.status !== 'pending') {
                    teamPollLastJokerStatus = lj.status;
                    emitSse('joker_resolved', {
                        joker_id: lj.id | 0,
                        status: lj.status,
                        joker_type: lj.joker_type,
                        question_index: lj.question_index | 0,
                        confirmed_by_player_id: lj.confirmed_by_player_id !== null && lj.confirmed_by_player_id !== undefined ? (lj.confirmed_by_player_id | 0) : null,
                        resolved_at: lj.resolved_at
                    });
                } else if (lj && lj.id !== teamPollLastJokerId && lj.status !== 'pending') {
                    // A new joker came and went between two polls — surface
                    // its resolution so any local "waiting" status can clear.
                    teamPollLastJokerId = lj.id;
                    teamPollLastJokerStatus = lj.status;
                    emitSse('joker_resolved', {
                        joker_id: lj.id | 0,
                        status: lj.status,
                        joker_type: lj.joker_type,
                        question_index: lj.question_index | 0,
                        confirmed_by_player_id: lj.confirmed_by_player_id !== null && lj.confirmed_by_player_id !== undefined ? (lj.confirmed_by_player_id | 0) : null,
                        resolved_at: lj.resolved_at
                    });
                }

                if (sessionStatus === 'finished' && teamPollLastSessionStatus !== 'finished') {
                    teamPollLastSessionStatus = 'finished';
                    emitSse('game_end', { finished: true });
                } else if (sessionStatus) {
                    teamPollLastSessionStatus = sessionStatus;
                }
            })
            .catch(function() {});
    }

    function openTeamSse() {
        if (teamPollTimerInner) return;
        if (!team || !team.team_id) return;
        if (typeof BASE_URL === 'undefined') return;
        var jitter = Math.floor(Math.random() * 600);
        setTimeout(pollTeamOnce, jitter);
        // 1.2s matches the previous gate-poll fallback frequency. Server
        // load: 20 students = ~17 GET req/sec on api/team.php — well below
        // any FPM pool, since each request is a few SELECTs and returns
        // in tens of ms.
        teamPollTimerInner = setInterval(pollTeamOnce, 1200);
    }

    function closeTeamSse() {
        if (teamPollTimerInner) { clearInterval(teamPollTimerInner); teamPollTimerInner = null; }
    }

    /* ---------- Team fetch (api/team.php?action=mine) ---------- */

    function fetchTeam() {
        if (typeof BASE_URL === 'undefined' || typeof SESSION_ID === 'undefined') {
            return Promise.resolve(null);
        }
        var pid = (typeof playerId !== 'undefined' && playerId) ? parseInt(playerId, 10) : 0;
        if (!pid) return Promise.resolve(null);
        var url = BASE_URL + '/api/team.php?action=mine&player_id=' + pid + '&session_id=' + SESSION_ID;
        return fetch(url)
            .then(function(r) { return r.json(); })
            .then(function(data) { return data && data.team ? data.team : null; })
            .catch(function() { return null; });
    }

    /* Journalist SVG removed. setJournalist remains as a no-op so existing
       call sites don't need to change. */

    /* ---------- Persistent frame ---------- */

    function buildMemberAvatarsHtml() {
        if (!team || !team.members || !team.members.length) return '';
        var bits = [];
        for (var i = 0; i < team.members.length; i++) {
            var m = team.members[i];
            var initial = (m.nickname || '?').charAt(0).toUpperCase();
            var color = colorForPlayer(m.nickname);
            bits.push('<span class="wh-member-avatar" data-player-id="' + m.id + '" title="' + escapeHtml(m.nickname || '') + '" style="background:' + color + '">' + escapeHtml(initial) + '</span>');
        }
        return bits.join('');
    }

    function buildFrameHtml() {
        var teamName = (team && team.name) ? displayTeamName(team.name) : '';
        var membersHtml = buildMemberAvatarsHtml();
        var coopVisible = coop.max > 0;
        var coopHtml = coopVisible
            ? 'Together <strong>' + coop.correct + '</strong> / ' + coop.max
            : '';
        return '' +
            '<div class="wh-frame">' +
                '<div class="wh-frame-left">' +
                    (teamName ? '<span class="wh-team-badge">' + escapeHtml(teamName) + '</span>' : '<span class="wh-team-badge wh-team-badge-pending">Field Team</span>') +
                '</div>' +
                '<div class="wh-frame-right">' +
                    '<button type="button" class="wh-briefing-btn" id="whBriefingBtn" aria-label="Replay briefing">Briefing</button>' +
                '</div>' +
            '</div>' +
            (membersHtml || coopVisible
                ? '<div class="wh-frame-row2">' +
                    (membersHtml ? '<div class="wh-member-avatars" id="whMemberAvatars">' + membersHtml + '</div>' : '<div class="wh-member-avatars" id="whMemberAvatars"></div>') +
                    '<span class="wh-coop-ticker" id="whCoopTicker"' + (coopVisible ? '' : ' style="visibility:hidden"') + '>' + coopHtml + '</span>' +
                  '</div>'
                : '') +
            '<main class="wh-content" id="whContent"></main>';
    }

    function refreshFrameRow2() {
        // Re-render the row in place when team membership or coop count changes.
        var avatarsHolder = document.getElementById('whMemberAvatars');
        if (avatarsHolder) avatarsHolder.innerHTML = buildMemberAvatarsHtml();
        refreshCoopTicker();
    }

    function pulseCornerAvatar(playerIdToPulse) {
        if (!playerIdToPulse) return;
        var avatars = document.querySelectorAll('.wh-member-avatar');
        for (var i = 0; i < avatars.length; i++) {
            var av = avatars[i];
            if (av.getAttribute('data-player-id') === String(playerIdToPulse)) {
                // Re-trigger the bloom animation.
                av.classList.remove('wh-member-avatar-pulsing');
                // Force reflow so the animation restarts.
                /* eslint-disable no-unused-expressions */
                av.offsetWidth;
                /* eslint-enable no-unused-expressions */
                av.classList.add('wh-member-avatar-pulsing');
                return;
            }
        }
    }

    function setJournalist(_state) { /* removed: journalist sprite no longer rendered */ }

    function renderShell() {
        wrapper.innerHTML = buildFrameHtml();
        contentArea = document.getElementById('whContent');
        var btn = document.getElementById('whBriefingBtn');
        if (btn) {
            btn.addEventListener('click', function() {
                openBriefingOverlay();
            });
        }
    }

    function showScreen(buildFn) {
        if (!contentArea) renderShell();
        contentArea.innerHTML = '';
        var screen = el('div', 'wh-screen');
        // Attach the screen to the document BEFORE running buildFn so any
        // document.getElementById / document.querySelectorAll calls inside
        // the callback can find the elements that buildFn injects via
        // innerHTML. (Otherwise the lookups return null on detached subtrees
        // and the first .addEventListener call throws.)
        contentArea.appendChild(screen);
        buildFn(screen);
        // Decorate synchronously so word icons appear on first paint instead
        // of waiting for the visual layer's MutationObserver microtask, which
        // some real-browser timings drop on the first chapter render.
        if (window.WordHuntVisuals && window.WordHuntVisuals.decorateScreen) {
            try { window.WordHuntVisuals.decorateScreen(contentArea); } catch (e) {}
        }
    }

    /* ---------- Briefing-from-HQ ---------- */

    function buildBriefingPassageHtml(passage, target) {
        // Wrap each occurrence of `target` with a tappable span. Word boundary
        // matching only — no sub-word matches. Target may contain spaces (multi-word).
        var safe = escapeHtml(passage);
        var pattern = new RegExp('\\b(' + escapeRegex(target) + ')\\b', 'gi');
        var idx = 0;
        return safe.replace(pattern, function(match) {
            var n = idx++;
            return '<span class="wh-tap" data-tap-index="' + n + '">' + match + '</span>';
        });
    }

    function countOccurrences(passage, target) {
        var pattern = new RegExp('\\b' + escapeRegex(target) + '\\b', 'gi');
        var matches = passage.match(pattern);
        return matches ? matches.length : 0;
    }

    function showBriefingScreen() {
        var briefing = (engine && engine.getBriefing()) || {};
        var word = briefing.worked_example_word || 'expedition';
        var passage = briefing.worked_example_passage || '';
        var instruction = briefing.worked_example_instruction || ('Tap the word "' + word + '" every time you see it.');
        var totalOccurrences = countOccurrences(passage, word);

        setJournalist('look-down');

        showScreen(function(screen) {
            screen.classList.add('wh-screen-briefing');
            var html = '' +
                '<div class="wh-briefing-card">' +
                    '<div class="wh-briefing-header">' +
                        '<span class="wh-briefing-eyebrow">Briefing from HQ</span>' +
                        '<h1 class="wh-briefing-title">Field Notes from the Food Frontier</h1>' +
                        '<p class="wh-briefing-instruction">' + escapeHtml(instruction) + '</p>' +
                    '</div>' +
                    '<div class="wh-briefing-passage" id="whBriefingPassage">' +
                        buildBriefingPassageHtml(passage, word) +
                    '</div>' +
                    '<div class="wh-briefing-counter" id="whBriefingCounter">Found <strong>0</strong> of ' + totalOccurrences + '</div>' +
                    '<div class="wh-briefing-feedback" id="whBriefingFeedback" aria-live="polite"></div>' +
                    '<div class="wh-briefing-actions">' +
                        '<button type="button" class="wh-btn wh-btn-secondary" id="whBriefingSkip">Skip briefing</button>' +
                        '<button type="button" class="wh-btn wh-btn-primary" id="whBriefingContinue" disabled>Continue</button>' +
                    '</div>' +
                '</div>';
            screen.innerHTML = html;

            var found = 0;
            var counter = document.getElementById('whBriefingCounter');
            var feedback = document.getElementById('whBriefingFeedback');
            var continueBtn = document.getElementById('whBriefingContinue');
            var skipBtn = document.getElementById('whBriefingSkip');

            function briefingFeedbackFor(found, total) {
                var remaining = total - found;
                if (remaining === 0) return 'All found. That is the mechanic — taps are scored in the real expedition.';
                if (found === 1) return 'Nice spot.';
                if (remaining === 1) return 'One more — almost there.';
                if (found === 2) return 'Two found — keep going.';
                return 'Good — keep going.';
            }

            var taps = screen.querySelectorAll('.wh-tap');
            for (var i = 0; i < taps.length; i++) {
                taps[i].addEventListener('click', function(ev) {
                    var t = ev.currentTarget;
                    if (t.classList.contains('wh-tap-found')) return;
                    t.classList.add('wh-tap-found');
                    found += 1;
                    counter.innerHTML = 'Found <strong>' + found + '</strong> of ' + totalOccurrences;
                    feedback.textContent = briefingFeedbackFor(found, totalOccurrences);
                    if (found >= totalOccurrences) continueBtn.disabled = false;
                });
            }

            continueBtn.addEventListener('click', function() { showReadyScreen(); });
            skipBtn.addEventListener('click', function() { showReadyScreen(); });
        });
    }

    /* ---------- Persistent Briefing button overlay (replay) ---------- */

    function openBriefingOverlay() {
        if (briefingOverlayOpen) return;
        briefingOverlayOpen = true;
        pauseAll();

        var briefing = (engine && engine.getBriefing()) || {};
        var word = briefing.worked_example_word || 'expedition';
        var passage = briefing.worked_example_passage || '';
        var instruction = briefing.worked_example_instruction || ('Tap the word "' + word + '" every time you see it.');
        var totalOccurrences = countOccurrences(passage, word);

        var backdrop = el('div', 'wh-overlay-backdrop');
        var panel = el('div', 'wh-overlay-panel');
        panel.innerHTML = '' +
            '<div class="wh-overlay-header">' +
                '<span class="wh-briefing-eyebrow">Briefing replay</span>' +
                '<button type="button" class="wh-overlay-close" id="whOverlayClose" aria-label="Close briefing">✕</button>' +
            '</div>' +
            '<p class="wh-briefing-instruction">' + escapeHtml(instruction) + '</p>' +
            '<div class="wh-briefing-passage">' + buildBriefingPassageHtml(passage, word) + '</div>' +
            '<div class="wh-briefing-counter" id="whReplayCounter">Found <strong>0</strong> of ' + totalOccurrences + '</div>' +
            '<div class="wh-overlay-footer">' +
                '<span class="wh-overlay-note">No time penalty.</span>' +
                '<button type="button" class="wh-btn wh-btn-primary" id="whOverlayResume">Resume</button>' +
            '</div>';
        backdrop.appendChild(panel);
        document.body.appendChild(backdrop);

        var found = 0;
        var counter = panel.querySelector('#whReplayCounter');
        var taps = panel.querySelectorAll('.wh-tap');
        for (var i = 0; i < taps.length; i++) {
            taps[i].addEventListener('click', function(ev) {
                var t = ev.currentTarget;
                if (t.classList.contains('wh-tap-found')) return;
                t.classList.add('wh-tap-found');
                found += 1;
                counter.innerHTML = 'Found <strong>' + found + '</strong> of ' + totalOccurrences;
            });
        }

        function closeOverlay() {
            if (!briefingOverlayOpen) return;
            briefingOverlayOpen = false;
            if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
            resumeAll();
        }
        panel.querySelector('#whOverlayClose').addEventListener('click', closeOverlay);
        panel.querySelector('#whOverlayResume').addEventListener('click', closeOverlay);
        backdrop.addEventListener('click', function(ev) {
            if (ev.target === backdrop) closeOverlay();
        });
    }

    /* ---------- Ready, Team X? screen ---------- */

    function showReadyScreen() {
        setJournalist('idle');

        function render() {
            renderShell(); // re-render shell so the team badge picks up team.name
            showScreen(function(screen) {
                screen.classList.add('wh-screen-ready');
                var hasTeam = !!(team && team.name);
                var memberList = '';
                if (hasTeam && team.members && team.members.length) {
                    var bits = [];
                    for (var i = 0; i < team.members.length; i++) {
                        bits.push('<li>' + escapeHtml(team.members[i].nickname) + '</li>');
                    }
                    memberList = '<ul class="wh-ready-members">' + bits.join('') + '</ul>';
                }

                if (hasTeam) {
                    screen.innerHTML = '' +
                        '<div class="wh-ready-card">' +
                            '<span class="wh-briefing-eyebrow">Mission ready</span>' +
                            '<h1 class="wh-ready-title">Ready, ' + escapeHtml(displayTeamName(team.name)) + '?</h1>' +
                            memberList +
                            '<p class="wh-ready-note">Either teammate can tap to begin. Use the Briefing button anytime.</p>' +
                            '<button type="button" class="wh-btn wh-btn-primary wh-btn-large" id="whReadyBegin">Begin expedition</button>' +
                        '</div>';
                    screen.querySelector('#whReadyBegin').addEventListener('click', startGame);
                } else {
                    screen.innerHTML = '' +
                        '<div class="wh-ready-card">' +
                            '<span class="wh-briefing-eyebrow">Mission ready</span>' +
                            '<h1 class="wh-ready-title">Waiting for team allocation…</h1>' +
                            '<p class="wh-ready-note">Once the moderator starts the session, your team name will appear here.</p>' +
                        '</div>';
                    // Poll briefly for team allocation
                    if (teamPollTimer) clearInterval(teamPollTimer);
                    teamPollTimer = setInterval(function() {
                        fetchTeam().then(function(t) {
                            if (t) {
                                clearInterval(teamPollTimer);
                                teamPollTimer = null;
                                team = t;
                                showReadyScreen();
                            }
                        });
                    }, 2000);
                }
            });
        }

        if (!teamFetched) {
            teamFetched = true;
            fetchTeam().then(function(t) { team = t; render(); });
        } else {
            render();
        }
    }

    /* ---------- Chapter intro ---------- */

    function startGame() {
        if (teamPollTimer) { clearInterval(teamPollTimer); teamPollTimer = null; }
        openTeamSse();
        openSessionSse();
        // Gate the very first chapter intro so paired teams enter the game
        // together (the moderator may start one player a second before the other).
        stageGate(stageOrderForReady(), function() {
            showChapterIntro(0);
        });
    }

    function getChapterTeachingWords(chapterIndex) {
        var preteach = engine && engine.getPreteach ? engine.getPreteach(chapterIndex) : null;
        if (preteach && preteach.words && preteach.words.length) return preteach.words.slice();

        var ch = engine ? engine.getChapter(chapterIndex) : null;
        var words = [];
        var seen = {};
        var passages = ch ? (ch.passages || []) : [];
        for (var pi = 0; pi < passages.length; pi++) {
            var targets = passages[pi].targets || [];
            for (var ti = 0; ti < targets.length; ti++) {
                if (targets[ti].scored === false) continue;
                var w = targets[ti].word;
                if (!w || seen[w.toLowerCase()]) continue;
                seen[w.toLowerCase()] = 1;
                words.push(w);
            }
        }
        return words;
    }

    function buildPreteachListHtml(words) {
        var html = '<div class="wh-preteach-list">';
        for (var i = 0; i < words.length; i++) {
            var word = words[i];
            var def = engine.getDefinition ? engine.getDefinition(word) : '';
            var tr = glossFor(word);
            html += '' +
                '<div class="wh-preteach-item">' +
                    '<div class="wh-preteach-text">' +
                        '<div class="wh-preteach-word">' + escapeHtml(word) + '</div>' +
                        '<div class="wh-preteach-def">' + escapeHtml(def || 'Meaning to learn') + '</div>' +
                        '<div class="wh-preteach-tr" aria-hidden="true">' + escapeHtml(tr || '') + '</div>' +
                    '</div>' +
                    '<button type="button" class="wh-tr-bubble" aria-expanded="false"' + (tr ? '' : ' disabled') + '>TR</button>' +
                '</div>';
        }
        html += '</div>';
        return html;
    }

    function attachPreteachHandlers(screen) {
        var bubbles = screen.querySelectorAll('.wh-tr-bubble');
        for (var i = 0; i < bubbles.length; i++) {
            bubbles[i].addEventListener('click', function(ev) {
                var btn = ev.currentTarget;
                if (btn.disabled) return;
                var item = btn.closest ? btn.closest('.wh-preteach-item') : btn.parentNode;
                var tr = item ? item.querySelector('.wh-preteach-tr') : null;
                if (!tr) return;
                var opening = !tr.classList.contains('wh-preteach-tr-open');
                tr.classList.toggle('wh-preteach-tr-open', opening);
                tr.setAttribute('aria-hidden', opening ? 'false' : 'true');
                btn.classList.toggle('wh-tr-bubble-open', opening);
                btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
            });
        }
    }

    function showChapterIntro(chapterIndex) {
        var ch = engine ? engine.getChapter(chapterIndex) : null;
        if (!ch) { showGameDoneScreen(); return; }
        if (ch.is_final_briefing) { showFinalBriefingIntro(chapterIndex); return; }
        checkpoint('intro', { chapterIndex: chapterIndex });
        applyChapterVisuals(ch.id);
        var preteach = engine.getPreteach ? engine.getPreteach(chapterIndex) : null;
        var words = getChapterTeachingWords(chapterIndex);
        var heading = (preteach && preteach.heading) ? preteach.heading : 'Today\'s words - 4 to learn';

        setJournalist('idle');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-intro');
            screen.innerHTML = '' +
                '<div class="wh-intro-card">' +
                    '<span class="wh-briefing-eyebrow">Next stop</span>' +
                    '<h1 class="wh-intro-title">' + escapeHtml(ch.title || 'Untitled site') + '</h1>' +
                    (ch.intro ? '<p class="wh-intro-text">' + escapeHtml(ch.intro) + '</p>' : '') +
                    '<h2 class="wh-preteach-heading">' + escapeHtml(heading) + '</h2>' +
                    buildPreteachListHtml(words) +
                    '<button type="button" class="wh-btn wh-btn-primary wh-btn-large" id="whIntroBegin">Continue</button>' +
                '</div>';

            attachPreteachHandlers(screen);
            screen.querySelector('#whIntroBegin').addEventListener('click', function() {
                stageGate(stageOrderForIntro(chapterIndex), function() {
                    showMatchingStage1(chapterIndex);
                });
            });
        });
    }

    function shuffleCopy(items) {
        var out = (items || []).slice();
        for (var i = out.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var tmp = out[i];
            out[i] = out[j];
            out[j] = tmp;
        }
        return out;
    }

    function showMatchingStage1(chapterIndex) {
        var ch = engine.getChapter(chapterIndex);
        if (ch) applyChapterVisuals(ch.id);
        var matching = engine.getMatching ? engine.getMatching(chapterIndex) : null;
        var words = getChapterTeachingWords(chapterIndex);
        if (!ch || !matching || !words.length) { showSpinePassage(chapterIndex, 0); return; }
        checkpoint('match1', { chapterIndex: chapterIndex });

        var defs = shuffleCopy(words);
        var wordCards = '';
        var defCards = '';
        for (var i = 0; i < words.length; i++) {
            wordCards += '<button type="button" class="wh-match-card wh-match-card-word" data-match-role="word" data-word="' + escapeHtml(words[i]) + '">' +
                '<span class="wh-match-card-label">Word</span>' +
                '<span class="wh-match-card-main">' + escapeHtml(words[i]) + '</span>' +
            '</button>';
        }
        for (var d = 0; d < defs.length; d++) {
            defCards += '<button type="button" class="wh-match-card wh-match-card-definition" data-match-role="definition" data-word="' + escapeHtml(defs[d]) + '">' +
                '<span class="wh-match-card-label">Meaning</span>' +
                '<span class="wh-match-card-main">' + escapeHtml(engine.getDefinition(defs[d]) || 'Meaning to learn') + '</span>' +
            '</button>';
        }

        setJournalist('look-down');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-matching');
            screen.innerHTML = '' +
                '<div class="wh-intro-card">' +
                    '<span class="wh-briefing-eyebrow">' + escapeHtml(ch.title || '') + '</span>' +
                    '<h1 class="wh-intro-title">Meaning match</h1>' +
                    '<p class="wh-intro-text">' + escapeHtml(matching.stage1_prompt || 'Match each word to its meaning.') + '</p>' +
                    '<div class="wh-match-grid">' +
                        '<section class="wh-match-column wh-match-column-words" aria-label="Words">' +
                            '<div class="wh-match-column-header">Words</div>' +
                            wordCards +
                        '</section>' +
                        '<section class="wh-match-column wh-match-column-definitions" aria-label="Meanings">' +
                            '<div class="wh-match-column-header">Meanings</div>' +
                            defCards +
                        '</section>' +
                    '</div>' +
                    '<div class="wh-spine-feedback" id="whMatchFeedback" aria-live="polite"></div>' +
                    '<button type="button" class="wh-btn wh-btn-primary wh-btn-large" id="whMatchNext" disabled>Next</button>' +
                '</div>';

            attachMatchingStage1Handlers(screen, chapterIndex, words.length);
        });
    }

    function attachMatchingStage1Handlers(screen, chapterIndex, total) {
        var selectedCard = null;
        var matchedCount = 0;
        var wrongCount = 0;
        var nextBtn = screen.querySelector('#whMatchNext');
        var feedback = screen.querySelector('#whMatchFeedback');
        var cards = screen.querySelectorAll('.wh-match-card');

        function setFeedback(text, kind) {
            feedback.textContent = text || '';
            feedback.className = 'wh-spine-feedback' + (kind ? ' wh-spine-feedback-' + kind : '');
        }

        function correctMessage(matched, totalCount) {
            var remaining = totalCount - matched;
            if (matched === 1) return 'Nice — that is one match.';
            if (remaining === 1) return 'One pair to go.';
            if (matched === 2) return 'Two down. Keep going.';
            if (remaining === 0) return 'All matched! Press Next.';
            return 'Good match.';
        }

        function wrongMessage(wrongs) {
            if (wrongs <= 1) return 'Not this one. Try another meaning.';
            if (wrongs === 2) return 'Hmm — read the meaning carefully.';
            return 'Take another look. Match meaning to word.';
        }

        function clearSelection() {
            if (selectedCard) selectedCard.classList.remove('wh-match-card-selected');
            selectedCard = null;
        }

        function flashWrong(a, b) {
            if (a) a.classList.add('wh-match-card-wrong');
            if (b) b.classList.add('wh-match-card-wrong');
            playWhSound('wrong');
            wrongCount += 1;
            setFeedback(wrongMessage(wrongCount), 'wrong');
            setTimeout(function() {
                if (a) a.classList.remove('wh-match-card-wrong');
                if (b) b.classList.remove('wh-match-card-wrong');
            }, 420);
        }

        function onCardClick(ev) {
            var card = ev.currentTarget;
            if (card.classList.contains('wh-match-card-correct')) return;
            var role = card.getAttribute('data-match-role');
            if (!selectedCard) {
                clearSelection();
                selectedCard = card;
                card.classList.add('wh-match-card-selected');
                playWhSound('select');
                return;
            }

            var selectedRole = selectedCard.getAttribute('data-match-role');
            if (selectedRole === role) {
                clearSelection();
                selectedCard = card;
                card.classList.add('wh-match-card-selected');
                playWhSound('select');
                return;
            }

            var selectedWord = normalizeWord(selectedCard.getAttribute('data-word'));
            var defWord = normalizeWord(card.getAttribute('data-word'));
            if (selectedWord && selectedWord === defWord) {
                selectedCard.classList.remove('wh-match-card-selected');
                selectedCard.classList.add('wh-match-card-correct');
                card.classList.add('wh-match-card-correct');
                selectedCard.disabled = true;
                card.disabled = true;
                selectedCard = null;
                matchedCount += 1;
                setFeedback(correctMessage(matchedCount, total), 'correct');
                if (matchedCount >= total) {
                    nextBtn.disabled = false;
                    playWhSound('chapterEnd');
                } else {
                    playWhSound('correct');
                }
            } else {
                flashWrong(selectedCard, card);
                clearSelection();
            }
        }

        for (var i = 0; i < cards.length; i++) cards[i].addEventListener('click', onCardClick);
        nextBtn.addEventListener('click', function() {
            playWhSound('tap');
            if (matchedCount < total) return;
            stageGate(stageOrderForMatch1(chapterIndex), function() {
                showMatchingStage2(chapterIndex);
            });
        });
    }

    function renderClozeSentence(sentence, index, target) {
        var marker = '___';
        var pos = String(sentence || '').indexOf(marker);
        var blank = '<button type="button" class="wh-cloze-blank" data-cloze-index="' + index + '" data-target="' + escapeHtml(target) + '">____</button>';
        if (pos < 0) return escapeHtml(sentence || '') + ' ' + blank;
        return escapeHtml(sentence.slice(0, pos)) + blank + escapeHtml(sentence.slice(pos + marker.length));
    }

    function showMatchingStage2(chapterIndex) {
        var ch = engine.getChapter(chapterIndex);
        if (ch) applyChapterVisuals(ch.id);
        var matching = engine.getMatching ? engine.getMatching(chapterIndex) : null;
        var items = matching ? (matching.stage2_items || []) : [];
        if (!ch || !items.length) { showSpinePassage(chapterIndex, 0); return; }
        checkpoint('match2', { chapterIndex: chapterIndex });

        var itemHtml = '';
        var bankWords = [];
        for (var i = 0; i < items.length; i++) {
            bankWords.push(items[i].target);
            itemHtml += '' +
                '<div class="wh-cloze-sentence">' +
                    renderClozeSentence(items[i].sentence || '', i, items[i].target) +
                '</div>';
        }
        var shuffled = shuffleCopy(bankWords);
        var chips = '';
        for (var c = 0; c < shuffled.length; c++) {
            chips += '<button type="button" class="wh-cloze-chip" data-word="' + escapeHtml(shuffled[c]) + '">' + escapeHtml(shuffled[c]) + '</button>';
        }

        setJournalist('look-down');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-matching');
            screen.innerHTML = '' +
                '<div class="wh-intro-card">' +
                    '<span class="wh-briefing-eyebrow">' + escapeHtml(ch.title || '') + '</span>' +
                    '<h1 class="wh-intro-title">Sentence check</h1>' +
                    '<p class="wh-intro-text">' + escapeHtml(matching.stage2_prompt || 'Pick the right word for each sentence.') + '</p>' +
                    '<div class="wh-cloze-list">' + itemHtml + '</div>' +
                    '<div class="wh-cloze-bank">' + chips + '</div>' +
                    '<div class="wh-spine-feedback" id="whClozeFeedback" aria-live="polite"></div>' +
                    '<button type="button" class="wh-btn wh-btn-primary wh-btn-large" id="whClozeBegin" disabled>Begin chapter</button>' +
                '</div>';

            attachMatchingStage2Handlers(screen, chapterIndex, items.length);
        });
    }

    function attachMatchingStage2Handlers(screen, chapterIndex, total) {
        var selectedBlank = null;
        var filledCount = 0;
        var wrongCount = 0;
        var beginBtn = screen.querySelector('#whClozeBegin');
        var feedback = screen.querySelector('#whClozeFeedback');
        var blanks = screen.querySelectorAll('.wh-cloze-blank');
        var chips = screen.querySelectorAll('.wh-cloze-chip');

        function clearBlankSelection() {
            if (selectedBlank) selectedBlank.classList.remove('wh-match-card-selected');
            selectedBlank = null;
        }

        function selectFirstUnfilledBlank() {
            for (var i = 0; i < blanks.length; i++) {
                if (!blanks[i].disabled) {
                    selectedBlank = blanks[i];
                    blanks[i].classList.add('wh-match-card-selected');
                    return true;
                }
            }
            return false;
        }

        function setFeedback(text, kind) {
            feedback.textContent = text || '';
            feedback.className = 'wh-spine-feedback' + (kind ? ' wh-spine-feedback-' + kind : '');
        }

        function correctMessage(filled, totalCount) {
            var remaining = totalCount - filled;
            if (filled === 1) return 'Good fit. Three to go.';
            if (filled === 2 && totalCount > 2) return 'Two filled — keep going.';
            if (remaining === 1) return 'One more to fill.';
            if (remaining === 0) return 'All filled. Ready to begin.';
            return 'Nice — that fits.';
        }

        function wrongMessage(wrongs) {
            if (wrongs <= 1) return 'Not quite. Try another word.';
            if (wrongs === 2) return 'Hmm — read the sentence again.';
            return 'Take another look at the meaning.';
        }

        function findBlankForWord(word) {
            var key = normalizeWord(word);
            if (!key) return null;
            for (var i = 0; i < blanks.length; i++) {
                if (blanks[i].disabled) continue;
                if (normalizeWord(blanks[i].getAttribute('data-target')) === key) return blanks[i];
            }
            return null;
        }

        function shake(a, b) {
            if (a) a.classList.add('wh-match-card-wrong');
            if (b) b.classList.add('wh-match-card-wrong');
            playWhSound('wrong');
            wrongCount += 1;
            setFeedback(wrongMessage(wrongCount), 'wrong');
            setTimeout(function() {
                if (a) a.classList.remove('wh-match-card-wrong');
                if (b) b.classList.remove('wh-match-card-wrong');
            }, 420);
        }

        function fillBlank(blank, chip) {
            var word = chip.getAttribute('data-word');
            blank.textContent = word;
            blank.classList.remove('wh-match-card-selected');
            blank.classList.add('wh-match-card-correct');
            blank.disabled = true;
            chip.classList.add('wh-match-card-correct');
            chip.disabled = true;
            selectedBlank = null;
            filledCount += 1;
            if (filledCount >= total) {
                setFeedback(correctMessage(filledCount, total), 'correct');
                beginBtn.disabled = false;
                playWhSound('chapterEnd');
            } else {
                setFeedback(correctMessage(filledCount, total), 'correct');
                playWhSound('correct');
                selectFirstUnfilledBlank();
            }
        }

        for (var i = 0; i < blanks.length; i++) {
            blanks[i].addEventListener('click', function(ev) {
                var blank = ev.currentTarget;
                if (blank.disabled) return;
                clearBlankSelection();
                selectedBlank = blank;
                blank.classList.add('wh-match-card-selected');
                playWhSound('select');
            });
        }

        for (var c = 0; c < chips.length; c++) {
            chips[c].addEventListener('click', function(ev) {
                var chip = ev.currentTarget;
                if (chip.disabled) return;
                var word = normalizeWord(chip.getAttribute('data-word'));
                // If a blank is selected, try to fill it.
                if (selectedBlank) {
                    var target = normalizeWord(selectedBlank.getAttribute('data-target'));
                    if (target && target === word) {
                        fillBlank(selectedBlank, chip);
                    } else {
                        shake(selectedBlank, chip);
                        clearBlankSelection();
                        // Re-arm the next blank so the team can keep clicking
                        // chips in sequence without re-tapping a blank first.
                        selectFirstUnfilledBlank();
                    }
                    return;
                }
                // No blank selected: auto-fill the next unfilled blank that
                // matches this chip's word, so taps in sequence still work.
                var match = findBlankForWord(word);
                if (match) {
                    fillBlank(match, chip);
                } else {
                    chip.classList.add('wh-match-card-wrong');
                    playWhSound('wrong');
                    wrongCount += 1;
                    setFeedback(wrongMessage(wrongCount), 'wrong');
                    setTimeout(function() { chip.classList.remove('wh-match-card-wrong'); }, 420);
                }
            });
        }

        // Auto-select the first blank so the team can click chips in sequence
        // without first tapping a blank.
        selectFirstUnfilledBlank();

        beginBtn.addEventListener('click', function() {
            playWhSound('tap');
            if (filledCount < total) return;
            stageGate(stageOrderForMatch2(chapterIndex), function() {
                showSpinePassage(chapterIndex, 0);
            });
        });
    }

    /* ---------- Final Briefing intro ---------- */

    function showFinalBriefingIntro(chapterIndex) {
        var ch = engine.getChapter(chapterIndex);
        if (!ch) { showGameDoneScreen(); return; }
        applyChapterVisuals(ch.id || 'final_briefing');

        // Replenish before the team sees the joker bar.
        if (ch.joker_replenishment) engine.replenishJokers();
        checkpoint('fb_intro', { chapterIndex: chapterIndex });

        setJournalist('idle');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-intro');
            var passages = ch.passages || [];
            var spineCount = 0;
            for (var i = 0; i < passages.length; i++) spineCount += (passages[i].targets || []).length;
            var huntCount = (ch.final_hunt && ch.final_hunt.targets) ? ch.final_hunt.targets.length : 0;

            screen.innerHTML = '' +
                '<div class="wh-intro-card">' +
                    '<span class="wh-briefing-eyebrow">Final stage</span>' +
                    '<h1 class="wh-intro-title">' + escapeHtml(ch.title || 'Final Briefing') + '</h1>' +
                    (ch.intro ? '<p class="wh-intro-text">' + escapeHtml(ch.intro) + '</p>' : '') +
                    '<div class="wh-fb-replenish-banner">' +
                        '<span class="wh-fb-replenish-glyph" aria-hidden="true">✨</span>' +
                        ' Jokers refreshed: <strong>1 Confer</strong>, <strong>1 Reveal-One</strong>.' +
                    '</div>' +
                    '<dl class="wh-meta">' +
                        '<dt>Passages</dt><dd>' + passages.length + '</dd>' +
                        '<dt>HP returns</dt><dd>' + spineCount + '</dd>' +
                        (huntCount ? '<dt>Free hunt</dt><dd>' + huntCount + ' words across one passage</dd>' : '') +
                        '<dt>Time budget</dt><dd>~2:00</dd>' +
                    '</dl>' +
                    '<button type="button" class="wh-btn wh-btn-primary wh-btn-large" id="whFbBegin">Begin Final Briefing</button>' +
                '</div>';

            screen.querySelector('#whFbBegin').addEventListener('click', function() {
                stageGate(stageOrderForFinalIntro(), function() {
                    startChapterTimer(getFinalBriefingDurationSeconds());
                    showSpinePassage(chapterIndex, 0);
                });
            });
        });
    }

    function getFinalBriefingDurationSeconds() {
        var s = (engine && engine.getSettings()) || {};
        return s.final_briefing_duration_seconds || 120;
    }

    /* ---------- Chapter timer (Final Briefing only for now) ---------- */

    var chapterTimer = {
        deadline: 0,
        durationMs: 0,
        remainingMs: 0,
        interval: null,
        paused: false,
        active: false
    };

    function startChapterTimer(seconds) {
        stopChapterTimer();
        chapterTimer.durationMs = seconds * 1000;
        chapterTimer.remainingMs = seconds * 1000;
        chapterTimer.deadline = Date.now() + chapterTimer.durationMs;
        chapterTimer.paused = false;
        chapterTimer.active = true;
        chapterTimer.interval = setInterval(tickChapterTimer, 250);
    }

    function stopChapterTimer() {
        if (chapterTimer.interval) { clearInterval(chapterTimer.interval); chapterTimer.interval = null; }
        chapterTimer.active = false;
    }

    function tickChapterTimer() {
        if (!chapterTimer.active) return;
        if (chapterTimer.paused) return;
        chapterTimer.remainingMs = Math.max(0, chapterTimer.deadline - Date.now());
        renderChapterTimer();
    }

    function pauseChapterTimer() {
        if (!chapterTimer.active || chapterTimer.paused) return;
        chapterTimer.paused = true;
        chapterTimer.remainingMs = Math.max(0, chapterTimer.deadline - Date.now());
    }
    function resumeChapterTimer() {
        if (!chapterTimer.active || !chapterTimer.paused) return;
        chapterTimer.paused = false;
        chapterTimer.deadline = Date.now() + chapterTimer.remainingMs;
    }

    // Confer joker freezes the timer via this listener.
    registerPauseListener(function(action) {
        if (action === 'pause') pauseChapterTimer();
        else if (action === 'resume') resumeChapterTimer();
    });

    function formatMmSs(ms) {
        var s = Math.max(0, Math.ceil(ms / 1000));
        var m = Math.floor(s / 60);
        var sec = s % 60;
        return m + ':' + (sec < 10 ? '0' : '') + sec;
    }

    function renderChapterTimer() {
        var holder = document.getElementById('whChapterTimer');
        if (!holder) return;
        var label = formatMmSs(chapterTimer.remainingMs);
        var expired = chapterTimer.remainingMs <= 0;
        holder.textContent = label;
        holder.className = 'wh-chapter-timer' + (expired ? ' wh-chapter-timer-expired' : (chapterTimer.remainingMs <= 30000 ? ' wh-chapter-timer-warn' : ''));
    }

    function chapterTimerHtml() {
        if (!chapterTimer.active) return '';
        return '<span class="wh-chapter-timer" id="whChapterTimer">' + formatMmSs(chapterTimer.remainingMs) + '</span>';
    }

    /* ---------- Spine passage tokenizer ---------- */

    /**
     * Tokenize passage text into a flat list of segments.
     * Multi-word target phrases are grouped into a single tap segment so the
     * team taps "give up" or "ring a bell" as a single unit.
     * Returned items: { type:'fill', text } or { type:'tap', word, index }.
     */
    function tokenizePassage(text, targetWords) {
        var phrases = (targetWords || []).slice().sort(function(a, b) { return b.length - a.length; });
        var phraseAlt = phrases.map(escapeRegex).join('|');
        var pattern;
        if (phraseAlt) {
            // Phrase first, then word, then non-word filler.
            pattern = new RegExp('(' + phraseAlt + ')|(\\b[\\w\']+\\b)|([^\\w\']+)', 'gi');
        } else {
            pattern = new RegExp('(\\b[\\w\']+\\b)|([^\\w\']+)', 'g');
        }

        var segments = [];
        var match;
        var tapIdx = 0;
        while ((match = pattern.exec(text)) !== null) {
            if (phraseAlt) {
                if (match[1]) {
                    segments.push({ type: 'tap', word: match[1], index: tapIdx++ });
                } else if (match[2]) {
                    segments.push({ type: 'tap', word: match[2], index: tapIdx++ });
                } else {
                    segments.push({ type: 'fill', text: match[0] });
                }
            } else {
                if (match[1]) {
                    segments.push({ type: 'tap', word: match[1], index: tapIdx++ });
                } else {
                    segments.push({ type: 'fill', text: match[0] });
                }
            }
        }
        return segments;
    }

    function glossFor(word) {
        if (!engine || !word) return '';
        if (engine.getGloss) return engine.getGloss(word);
        return '';
    }

    function renderPassageHtml(segments) {
        var out = '';
        for (var i = 0; i < segments.length; i++) {
            var s = segments[i];
            if (s.type === 'fill') {
                out += escapeHtml(s.text);
            } else {
                out += '<span class="wh-token" data-tap-index="' + s.index +
                       '" data-tap-word="' + escapeHtml(s.word.toLowerCase()) + '">' +
                       escapeHtml(s.word) + '</span>';
            }
        }
        return out;
    }

    /* ---------- Spine passage screen ---------- */

    var currentPassageState = null;
    var currentFinalHuntState = null;

    function isTargetFoundInCurrentPassage(word) {
        if (!currentPassageState || !word) return false;
        var key = normalizeWord(word);
        var found = currentPassageState.foundEncounterIndices || {};
        for (var k in found) {
            if (found[k] && found[k].target && normalizeWord(found[k].target) === key) return true;
        }
        return false;
    }

    function renderTargetListHtml(targetWords) {
        var rows = '';
        var foundCount = 0;
        for (var i = 0; i < targetWords.length; i++) {
            var word = targetWords[i];
            var def = engine.getDefinition ? engine.getDefinition(word) : '';
            var found = isTargetFoundInCurrentPassage(word);
            if (found) foundCount += 1;
            var num = (i + 1 < 10 ? '0' : '') + (i + 1);
            rows += '' +
                '<div class="wh-dossier-ledger-row wh-target-list-item' + (found ? ' wh-dossier-ledger-row-found wh-target-list-found' : '') + '" data-target-word="' + escapeHtml(word.toLowerCase()) + '">' +
                    '<span class="wh-dossier-ledger-num" aria-hidden="true">No.' + num + '</span>' +
                    '<span class="wh-target-list-check" aria-hidden="true" hidden>' + (found ? '&#9745;' : '&#9744;') + '</span>' +
                    '<span class="wh-dossier-ledger-def wh-target-list-definition">' + escapeHtml(def || 'Meaning to find') + '</span>' +
                    '<span class="wh-dossier-ledger-stamp" aria-hidden="true">Filed</span>' +
                '</div>';
        }
        return '' +
            '<details class="wh-dossier-ledger wh-target-list" id="whTargetList" open aria-label="Target meanings">' +
                '<summary class="wh-dossier-ledger-summary">' +
                    '<span class="wh-dossier-ledger-heading">Evidence ledger</span>' +
                    '<span class="wh-dossier-ledger-counter"><strong>' + foundCount + '</strong> / ' + targetWords.length + ' filed</span>' +
                    '<span class="wh-dossier-ledger-toggle" aria-hidden="true"></span>' +
                '</summary>' +
                '<div class="wh-dossier-ledger-rows">' + rows + '</div>' +
            '</details>';
    }

    function refreshTargetList() {
        var list = document.getElementById('whTargetList');
        if (!list || !currentPassageState) return;
        var rows = list.querySelectorAll('.wh-target-list-item');
        var foundCount = 0;
        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            var word = row.getAttribute('data-target-word') || '';
            var found = isTargetFoundInCurrentPassage(word);
            row.classList.toggle('wh-target-list-found', found);
            row.classList.toggle('wh-dossier-ledger-row-found', found);
            var check = row.querySelector('.wh-target-list-check');
            if (check) check.innerHTML = found ? '&#9745;' : '&#9744;';
            if (found) foundCount += 1;
        }
        // Update the "X / Y filed" counter in the ledger header — the
        // prior implementation only refreshed row classes, so the headline
        // number stayed at 0 forever.
        var counter = list.querySelector('.wh-dossier-ledger-counter');
        if (counter) {
            counter.innerHTML = '<strong>' + foundCount + '</strong> / ' + rows.length + ' filed';
        }
        // Notify the field-map indicator (visual layer) so it can sync.
        if (window.WordHuntVisuals && typeof window.WordHuntVisuals.onProgress === 'function') {
            window.WordHuntVisuals.onProgress({
                chapterIndex: currentPassageState.chapterIndex,
                passageIndex: currentPassageState.passageIndex,
                found: foundCount,
                total: rows.length
            });
        }
    }

    function refreshSpineProgressUi() {
        if (!currentPassageState) return;
        var progress = document.getElementById('whSpineProgress');
        var continueBtn = document.getElementById('whSpineContinue');
        var feedback = document.getElementById('whSpineFeedback');
        var totalInPassage = currentPassageState.encounters.length;
        var found = 0;
        for (var k in currentPassageState.foundEncounterIndices) found++;
        if (progress) progress.innerHTML = 'Found <strong>' + found + '</strong> of ' + totalInPassage;
        refreshTargetList();
        if (engine.isPassageComplete(currentPassageState)) {
            if (continueBtn) continueBtn.disabled = false;
            setJournalist('nod');
            if (feedback) feedback.textContent = 'Passage complete. Continue when ready.';
            if (!currentPassageState._completionSoundPlayed) {
                currentPassageState._completionSoundPlayed = true;
                playWhSound('chapterEnd');
            }
        }
    }

    function showSpinePassage(chapterIndex, passageIndex) {
        var ch = engine.getChapter(chapterIndex);
        if (!ch) { showGameDoneScreen(); return; }
        applyChapterVisuals(ch.id);
        var passage = (ch.passages || [])[passageIndex];
        if (!passage) {
            // No more spine passages in this chapter — Site 1 spine ends here.
            showSiteSpineCompletePlaceholder(chapterIndex);
            return;
        }

        currentPassageState = engine.beginPassage(chapterIndex, passageIndex);
        if (!currentPassageState) {
            showGameDoneScreen();
            return;
        }
        currentPassageState._startedAt = Date.now();
        checkpoint(ch.is_final_briefing ? 'fb_spine' : 'spine', {
            chapterIndex: chapterIndex,
            passageIndex: passageIndex
        });

        // Distinct target words present in this passage (for the tokenizer).
        var targetWords = [];
        var seen = {};
        for (var i = 0; i < currentPassageState.encounters.length; i++) {
            var w = currentPassageState.encounters[i].target;
            if (!seen[w.toLowerCase()]) { seen[w.toLowerCase()] = 1; targetWords.push(w); }
        }
        var segments = tokenizePassage(passage.text, targetWords);
        var passageHtml = renderPassageHtml(segments);

        var totalInPassage = currentPassageState.encounters.length;

        setJournalist('look-down');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-spine');
            screen.innerHTML = '' +
                '<div class="wh-spine-card">' +
                    '<div class="wh-dossier-ribbon">' +
                        '<div class="wh-dossier-ribbon-left">' +
                            '<span class="wh-dossier-stamp" aria-hidden="true">Field Dossier</span>' +
                            '<span class="wh-dossier-ribbon-title">' + escapeHtml(ch.title || '') + '</span>' +
                        '</div>' +
                        '<div class="wh-dossier-ribbon-right">' +
                            chapterTimerHtml() +
                            '<div class="wh-dossier-progress wh-spine-progress" id="whSpineProgress">' +
                                'Found <strong>0</strong> of ' + totalInPassage +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="wh-dossier-chatter" id="whDossierChatter">' + escapeHtml((coop && coop.max > 0) ? ('COOP // Together ' + coop.correct + ' / ' + coop.max + ' targets filed') : 'COOP // Field channel open - standby for cohort updates') + '</div>' +
                    '<p class="wh-spine-instruction">Find the words for these meanings. Any order.</p>' +
                    renderTargetListHtml(targetWords) +
                    '<div class="wh-spine-passage" id="whSpinePassage">' + passageHtml + '</div>' +
                    '<div class="wh-spine-feedback" id="whSpineFeedback" aria-live="polite"></div>' +
                    '<div class="wh-spine-actions">' +
                        '<button type="button" class="wh-btn wh-btn-primary" id="whSpineContinue" disabled>Continue</button>' +
                    '</div>' +
                    renderJokerBarHtml() +
                '</div>';

            attachSpineTapHandlers(screen, chapterIndex, passageIndex);
            attachJokerBarHandlers();
        });
    }

    function attachSpineTapHandlers(screen, chapterIndex, passageIndex) {
        var tokens = screen.querySelectorAll('.wh-token');
        var feedback = screen.querySelector('#whSpineFeedback');
        var continueBtn = screen.querySelector('#whSpineContinue');

        function flashFeedback(text, kind) {
            feedback.textContent = text || '';
            feedback.className = 'wh-spine-feedback';
            if (kind) feedback.classList.add('wh-spine-feedback-' + kind);
        }

        function spineCorrectIntro(state) {
            if (!state) return 'Correct';
            var total = state.encounters.length;
            var found = 0;
            for (var k in state.foundEncounterIndices) found++;
            var remaining = total - found;
            if (remaining === 0) return 'All targets found!';
            if (found === 1) return 'Nice find.';
            if (remaining === 1) return 'One target left.';
            if (found === 2) return 'Two found — keep going.';
            return 'Good spot.';
        }

        function handleTap(ev) {
            var span = ev.currentTarget;
            if (span.classList.contains('wh-token-correct')) return;
            if (span.classList.contains('wh-token-locked')) return;
            var tokenIndex = parseInt(span.getAttribute('data-tap-index'), 10);
            var word = span.getAttribute('data-tap-word');
            var displayed = span.textContent;
            var result = engine.resolveTap(currentPassageState, tokenIndex, displayed || word);

            if (result.kind === 'correct') {
                span.classList.add('wh-token-correct');
                span.classList.add('wh-token-locked');
                visualBurst(span);
                var gloss = glossFor(result.encounter.target);
                var intro = spineCorrectIntro(currentPassageState);
                var msg = intro + ' +' + result.points;
                if (gloss) msg += '  ·  ' + gloss;
                flashFeedback(msg, 'correct');
                if (!engine.isPassageComplete(currentPassageState)) playWhSound('correct');
                refreshSpineProgressUi();
                onCorrectTapPlatform(result, span);
            } else if (result.kind === 'duplicate') {
                // No state change, no penalty.
                span.classList.add('wh-token-shake');
                setTimeout(function() { span.classList.remove('wh-token-shake'); }, 350);
            } else {
                // wrong
                span.classList.add('wh-token-wrong');
                playWhSound('wrong');
                var wrongMsg = result.wrongCount <= 1
                    ? 'Not this one. Try another word.'
                    : (result.wrongCount === 2
                        ? 'Hmm — read the meaning again.'
                        : 'Take another look at the meaning.');
                flashFeedback(wrongMsg, 'wrong');
                onWrongTap(result, screen, wrongMsg);
                // Lift the wrong styling after a short window so the team can keep tapping.
                setTimeout(function() {
                    span.classList.remove('wh-token-wrong');
                }, 1200);
            }
        }

        for (var i = 0; i < tokens.length; i++) {
            tokens[i].addEventListener('click', handleTap);
        }

        continueBtn.addEventListener('click', function() {
            if (!engine.isPassageComplete(currentPassageState)) return;
            stageGate(stageOrderForSpine(chapterIndex, passageIndex), function() {
                advancePassage(chapterIndex, passageIndex);
            });
        });
    }

    /* ---------- Wrong-tap follow-up: gloss + reveal ---------- */

    function findTokenSpan(screen, occurrenceTarget, occurrenceIndex) {
        // Locate the nth (occurrenceIndex-th) tap-token for the given target word
        // that has not yet been marked correct. Used for the reveal highlight.
        var tokens = screen.querySelectorAll('.wh-token');
        var match = normalizeWord(occurrenceTarget);
        var seen = -1;
        for (var i = 0; i < tokens.length; i++) {
            var t = tokens[i];
            var w = normalizeWord(t.getAttribute('data-tap-word'));
            if (w === match) {
                seen += 1;
                if (seen === occurrenceIndex && !t.classList.contains('wh-token-correct')) {
                    return t;
                }
            }
        }
        // Fall back to the first unfound token of that word
        for (var j = 0; j < tokens.length; j++) {
            var tt = tokens[j];
            var ww = normalizeWord(tt.getAttribute('data-tap-word'));
            if (ww === match && !tt.classList.contains('wh-token-correct')) return tt;
        }
        return null;
    }

    function showInlineGloss(screen, message) {
        var feedback = screen.querySelector('#whSpineFeedback') ||
            screen.querySelector('#whTailFeedback') ||
            screen.querySelector('#whRemFeedback') ||
            screen.querySelector('#whMatchFeedback') ||
            screen.querySelector('#whClozeFeedback');
        if (!feedback) return;
        feedback.innerHTML =
            '<span class="wh-gloss-text">' + escapeHtml(message) + '</span>';
        feedback.className = 'wh-spine-feedback wh-spine-feedback-wrong';

        // The 1.5s timer just reverts the styling, not the text.
        setTimeout(function() {
            feedback.classList.remove('wh-spine-feedback-wrong');
        }, (engine.getSettings().wrong_gloss_duration_ms || 1500));
    }

    function revealNextTarget(screen) {
        var revealEnc = engine.pickRevealTarget(currentPassageState);
        if (!revealEnc) return;
        var span = findTokenSpan(screen, revealEnc.target, revealEnc.occurrenceIndex);
        if (!span) return;

        currentPassageState.revealedEncounter = revealEnc;
        span.classList.add('wh-token-revealed');

        var feedback = screen.querySelector('#whSpineFeedback');
        if (feedback) {
            // Build a fuller-example sentence: the sentence in the passage that
            // contains this occurrence.
            var ch = engine.getChapter(currentPassageState.chapterIndex);
            var passage = (ch && ch.passages) ? ch.passages[currentPassageState.passageIndex] : null;
            var fullText = passage ? passage.text : '';
            var sentence = '';
            var sentMatches = fullText.match(/[^.!?]+[.!?]+/g) || [fullText];
            var key = revealEnc.target.toLowerCase();
            for (var i = 0; i < sentMatches.length; i++) {
                if (sentMatches[i].toLowerCase().indexOf(key) !== -1) { sentence = sentMatches[i].trim(); break; }
            }
            feedback.innerHTML =
                '<span class="wh-reveal-text">Try this one: <strong>' + escapeHtml(revealEnc.target) + '</strong>.</span>' +
                (sentence ? '<span class="wh-reveal-example">"' + escapeHtml(sentence) + '"</span>' : '');
            feedback.className = 'wh-spine-feedback wh-spine-feedback-reveal';
        }

        // Keep the highlight on screen until the team taps it (or the team
        // finishes the passage). The brief says revealed targets still score
        // at minimum tier — that already happens because wrongTaps is at 2+
        // when the next correct tap is consumed.
    }

    function onWrongTap(result, screen, customMessage) {
        showInlineGloss(screen, customMessage || 'Not this one. Try another word.');
        if (result && result.shouldReveal) {
            // Stagger the reveal slightly after the wrong-flash so it reads
            // as a separate hint, not a simultaneous flash.
            setTimeout(function() {
                revealNextTarget(screen);
            }, 250);
        }
    }

    /* ---------- Joker bar + handshake ---------- */

    var pendingJoker = null;       // { joker_id, joker_type, by_self:bool, expires_at }
    var jokerEffectActive = null;  // 'confer' | 'reveal_one' | null
    var confirmCountdownTimer = null;

    function renderJokerBarHtml() {
        var j = engine ? engine.getJokers() : { confer: 0, reveal_one: 0 };
        var disabledClass = jokerEffectActive ? ' disabled' : '';
        var conferTip = 'Confer: pause for a 10-second team huddle. No time penalty.';
        var revealTip = 'Reveal: highlight one target word for a moment.';
        return '' +
            '<div class="wh-joker-bar" id="whJokerBar">' +
                '<button type="button" class="wh-joker-btn' + (j.confer > 0 ? '' : ' wh-joker-out') + disabledClass + '"' +
                    ' data-joker-type="confer"' + (j.confer > 0 ? '' : ' disabled') +
                    ' title="' + escapeHtml(conferTip) + '"' +
                    ' aria-label="' + escapeHtml(conferTip) + '"' +
                    ' data-tooltip="' + escapeHtml(conferTip) + '">' +
                    '<span class="wh-joker-glyph" aria-hidden="true">✋</span>' +
                    '<span class="wh-joker-label">Confer</span>' +
                    '<span class="wh-joker-count">' + j.confer + '</span>' +
                '</button>' +
                '<button type="button" class="wh-joker-btn' + (j.reveal_one > 0 ? '' : ' wh-joker-out') + disabledClass + '"' +
                    ' data-joker-type="reveal_one"' + (j.reveal_one > 0 ? '' : ' disabled') +
                    ' title="' + escapeHtml(revealTip) + '"' +
                    ' aria-label="' + escapeHtml(revealTip) + '"' +
                    ' data-tooltip="' + escapeHtml(revealTip) + '">' +
                    '<span class="wh-joker-glyph" aria-hidden="true">⛬</span>' +
                    '<span class="wh-joker-label">Reveal</span>' +
                    '<span class="wh-joker-count">' + j.reveal_one + '</span>' +
                '</button>' +
                '<span class="wh-joker-status" id="whJokerStatus" aria-live="polite"></span>' +
            '</div>';
    }

    function refreshJokerBar() {
        var bar = document.getElementById('whJokerBar');
        if (!bar) return;
        var parent = bar.parentNode;
        var newBar = document.createElement('div');
        newBar.innerHTML = renderJokerBarHtml();
        parent.replaceChild(newBar.firstChild, bar);
        attachJokerBarHandlers();
    }

    function setJokerStatus(msg, kind) {
        var s = document.getElementById('whJokerStatus');
        if (!s) return;
        s.textContent = msg || '';
        s.className = 'wh-joker-status' + (kind ? ' wh-joker-status-' + kind : '');
    }

    function currentQuestionIndex() {
        // The platform's joker_request requires a question_index. Use the
        // first remaining encounter in the current passage/tail (or 0 if none).
        if (currentTailState && currentTailState.encounter) return currentTailState.encounter.question_index;
        if (currentPassageState) {
            for (var k in currentPassageState.remainingByTarget) {
                var q = currentPassageState.remainingByTarget[k];
                if (q && q.length) return q[0].question_index;
            }
            // Passage complete but still here — use the last encounter.
            var encs = currentPassageState.encounters || [];
            if (encs.length) return encs[encs.length - 1].question_index;
        }
        return 0;
    }

    function attachJokerBarHandlers() {
        var btns = document.querySelectorAll('.wh-joker-btn');
        for (var i = 0; i < btns.length; i++) {
            btns[i].addEventListener('click', onLocalJokerTap);
        }
    }

    function onLocalJokerTap(ev) {
        if (jokerEffectActive) return;
        if (pendingJoker) return;
        var btn = ev.currentTarget;
        if (btn.disabled) return;
        var jokerType = btn.getAttribute('data-joker-type');
        if (!jokerType) return;
        if (!engine.canUseJoker(jokerType)) return;

        var hasTeammates = team && team.members && team.members.length > 1 && team.team_id;
        if (!hasTeammates) {
            // Solo / no-platform path: apply effect immediately, decrement
            // local count. No handshake required (no teammate to confirm).
            engine.consumeJoker(jokerType);
            applyJokerEffect(jokerType, /*locally=*/true);
            refreshJokerBar();
            return;
        }

        pendingJoker = {
            joker_type: jokerType,
            by_self: true,
            joker_id: null,
            expires_at: null
        };
        setJokerStatus('Waiting for teammate to confirm …', 'pending');
        // Disable both buttons during handshake
        var allBtns = document.querySelectorAll('.wh-joker-btn');
        for (var i = 0; i < allBtns.length; i++) allBtns[i].disabled = true;

        postJokerRequest(jokerType, currentQuestionIndex()).then(function(resp) {
            if (!resp || !resp.success) {
                pendingJoker = null;
                setJokerStatus(resp && resp.error ? resp.error : 'Could not request joker.', 'error');
                refreshJokerBar();
                return;
            }
            pendingJoker.joker_id = resp.joker_id;
            pendingJoker.expires_at = resp.expires_at;
        });
    }

    function postJokerRequest(jokerType, questionIndex) {
        if (typeof BASE_URL === 'undefined' || !team || !team.team_id) {
            return Promise.resolve({ success: true, joker_id: 0, expires_at: null });
        }
        var pid = parseInt(playerId, 10) || 0;
        return fetch(BASE_URL + '/api/team.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'joker_request',
                player_id: pid,
                team_id: team.team_id,
                joker_type: jokerType,
                question_index: questionIndex
            })
        }).then(function(r) { return r.json(); }).catch(function() { return null; });
    }

    function postJokerConfirm(jokerId) {
        if (typeof BASE_URL === 'undefined' || !team || !team.team_id) return Promise.resolve(null);
        var pid = parseInt(playerId, 10) || 0;
        return fetch(BASE_URL + '/api/team.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'joker_confirm', player_id: pid, joker_id: jokerId })
        }).then(function(r) { return r.json(); }).catch(function() { return null; });
    }

    function postStatePatch(patch) {
        if (typeof BASE_URL === 'undefined' || !team || !team.team_id) return Promise.resolve(null);
        var pid = parseInt(playerId, 10) || 0;
        return fetch(BASE_URL + '/api/team.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'state_patch', player_id: pid, team_id: team.team_id, patch: patch })
        }).then(function(r) { return r.json(); }).catch(function() { return null; });
    }

    /* ---------- Multiplayer stage gate ----------
     * Each "Continue"-style transition advances the local stage and waits
     * until every teammate has reached the same stage before rendering the
     * next screen. While waiting, a "Waiting for teammate" overlay is shown.
     * Solo / unpaired sessions bypass the gate. */

    var teamStateJson = {};            // last seen shared state_json (mirrored from team_state SSE)
    var teamStageOrders = {};          // pid -> latest known stage order
    var localStageOrder = -1;          // furthest stage we have personally reached
    var pendingGate = null;            // { stageOrder, callback } while waiting
    var gatePollTimer = null;          // backup polling while waiting (in case SSE lags)
    var gateRepostTimer = null;        // re-publish own stage periodically while waiting

    function isPaired() {
        return !!(team && team.team_id && team.members && team.members.length > 1);
    }

    function buildStateJsonForPersist() {
        var pid = parseInt(playerId, 10) || 0;
        var stages = {};
        var prev = (teamStateJson && teamStateJson.wh_stages) || {};
        // Server's latest view first (preserves teammate slot we don't own).
        for (var k in prev) {
            var nk = parseInt(k, 10);
            if (nk) stages[nk] = parseInt(prev[k], 10) || 0;
        }
        // Merge our local cache with max — never publish a teammate slot
        // BELOW what we already know it has reached, even if the server
        // briefly disagrees. The server also max-merges; this keeps the
        // protocol monotonic from both sides.
        for (var k2 in teamStageOrders) {
            var nk2 = parseInt(k2, 10);
            if (!nk2) continue;
            var v2 = parseInt(teamStageOrders[k2], 10) || 0;
            var prevVal = stages[nk2];
            if (typeof prevVal !== 'number' || v2 > prevVal) stages[nk2] = v2;
        }
        var ownPrev = stages[pid];
        if (typeof ownPrev !== 'number' || localStageOrder > ownPrev) stages[pid] = localStageOrder;
        var newState = {};
        for (var f in teamStateJson) newState[f] = teamStateJson[f];
        newState.wh_stages = stages;
        return newState;
    }

    function persistMyStage() {
        if (!isPaired()) return;
        var pid = parseInt(playerId, 10) || 0;
        if (!pid) return;
        var newState = buildStateJsonForPersist();
        teamStateJson = newState;
        postStatePatch({ state_json: newState });
    }

    function teammatesAtOrPast(stageOrder) {
        if (!isPaired()) return true;
        if (!team || !team.members) return true;
        var pid = parseInt(playerId, 10) || 0;
        for (var i = 0; i < team.members.length; i++) {
            var mid = parseInt(team.members[i].id, 10) || 0;
            if (mid === pid) continue;
            var theirs = teamStageOrders[mid];
            if (theirs === undefined || theirs === null) theirs = -1;
            if (theirs < stageOrder) return false;
        }
        return true;
    }

    function showWaitingOverlay(message) {
        var existing = document.getElementById('whWaitingOverlay');
        if (existing) {
            var msgEl = existing.querySelector('.wh-waiting-message');
            if (msgEl) msgEl.textContent = message || 'Waiting for teammate';
            return;
        }
        var overlay = el('div', 'wh-waiting-backdrop');
        overlay.id = 'whWaitingOverlay';
        overlay.innerHTML = '' +
            '<div class="wh-waiting-panel" role="status" aria-live="polite">' +
                '<div class="wh-waiting-spinner" aria-hidden="true"></div>' +
                '<h2 class="wh-waiting-title wh-waiting-message">' + escapeHtml(message || 'Waiting for teammate') + '</h2>' +
                '<p class="wh-waiting-note">You will continue together once they catch up.</p>' +
            '</div>';
        document.body.appendChild(overlay);
    }

    function hideWaitingOverlay() {
        var overlay = document.getElementById('whWaitingOverlay');
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }

    // Direct-fetch fallback: while we're waiting at a gate, poll the team
    // state every ~1.2s in case the SSE event has been swallowed by a
    // proxy/connection cycle. This guarantees the overlay can clear even
    // if SSE delivery lags or drops the change event.
    function startGatePolling() {
        if (gatePollTimer) return;
        if (typeof BASE_URL === 'undefined' || !team || !team.team_id) return;
        var teamId = team.team_id;
        gatePollTimer = setInterval(function() {
            if (!pendingGate) { stopGatePolling(); return; }
            fetch(BASE_URL + '/api/team.php?action=state&team_id=' + teamId)
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    if (!data || !data.team) return;
                    var t = data.team;
                    if (t.members) team.members = t.members;
                    var s = t.state || null;
                    if (s && typeof s === 'object') {
                        teamStateJson = s;
                        if (s.wh_stages && typeof s.wh_stages === 'object') {
                            absorbStagesFromServer(s.wh_stages);
                        }
                    }
                    checkPendingGate();
                })
                .catch(function() {});
        }, 1200);
    }

    function stopGatePolling() {
        if (gatePollTimer) { clearInterval(gatePollTimer); gatePollTimer = null; }
    }

    // Re-publish our own stage periodically while waiting. Defends against
    // a scenario where our state_patch POST raced with a teammate's POST and
    // ended up overwritten — re-posting brings our slot back to the truth.
    function startGateReposting() {
        if (gateRepostTimer) return;
        gateRepostTimer = setInterval(function() {
            if (!pendingGate) { stopGateReposting(); return; }
            persistMyStage();
        }, 2000);
    }

    function stopGateReposting() {
        if (gateRepostTimer) { clearInterval(gateRepostTimer); gateRepostTimer = null; }
    }

    function absorbStagesFromServer(whStages) {
        var pid = parseInt(playerId, 10) || 0;
        for (var k in whStages) {
            var n = parseInt(k, 10);
            if (!n) continue;
            var raw = whStages[k];
            var v = (typeof raw === 'number') ? raw : (parseInt(raw, 10) || 0);
            if (n === pid) {
                if (v > localStageOrder) localStageOrder = v;
                // Don't let a stale server slot drag our local view backwards.
                if (localStageOrder > v) v = localStageOrder;
            } else {
                // Defensive: a server view that briefly regresses (e.g.
                // because the server-side merge hasn't run yet on an older
                // deployment, or a delayed event arrives after a newer one)
                // must never pull a teammate's known stage backwards or the
                // gate will get stuck waiting on someone who already moved on.
                var prev = teamStageOrders[n];
                if (typeof prev === 'number' && prev > v) v = prev;
            }
            teamStageOrders[n] = v;
        }
    }

    function stageGate(stageOrder, onProceed) {
        // Solo / unpaired path — no synchronization needed.
        if (!isPaired()) { onProceed(); return; }
        var pid = parseInt(playerId, 10) || 0;
        if (stageOrder > localStageOrder) localStageOrder = stageOrder;
        teamStageOrders[pid] = localStageOrder;
        persistMyStage();
        if (teammatesAtOrPast(stageOrder)) {
            hideWaitingOverlay();
            stopGatePolling();
            stopGateReposting();
            onProceed();
        } else {
            pendingGate = { stageOrder: stageOrder, callback: onProceed };
            showWaitingOverlay('Waiting for teammate');
            startGatePolling();
            startGateReposting();
        }
    }

    function checkPendingGate() {
        if (!pendingGate) return;
        if (teammatesAtOrPast(pendingGate.stageOrder)) {
            var cb = pendingGate.callback;
            pendingGate = null;
            hideWaitingOverlay();
            stopGatePolling();
            stopGateReposting();
            cb();
        }
    }

    // Stage order helpers — produce a globally-monotonic integer per logical
    // checkpoint. Per-chapter range = 100 ordinals; that comfortably covers
    // all spine + tail items in any chapter.
    function stageOrderForReady() { return 0; }
    function stageOrderForIntro(ci) { return ci * 100 + 5; }
    function stageOrderForMatch1(ci) { return ci * 100 + 10; }
    function stageOrderForMatch2(ci) { return ci * 100 + 20; }
    function stageOrderForSpine(ci, pi) { return ci * 100 + 30 + pi; }
    function stageOrderForTail(ci, ti) { return ci * 100 + 60 + ti; }
    function stageOrderForTransition(ci) { return ci * 100 + 90; }
    function stageOrderForFinalIntro() { return 9000; }
    function stageOrderForFinalHunt() { return 9200; }
    function stageOrderForGameDone() { return 9999; }

    function syncMissedItems() {
        if (!engine) return;
        postStatePatch({ missed_items_json: engine.getMissed() });
    }

    function postJokerDecline(jokerId) {
        if (typeof BASE_URL === 'undefined' || !team || !team.team_id) return Promise.resolve(null);
        var pid = parseInt(playerId, 10) || 0;
        return fetch(BASE_URL + '/api/team.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'joker_decline', player_id: pid, joker_id: jokerId })
        }).then(function(r) { return r.json(); }).catch(function() { return null; });
    }

    /* ---------- Confirmation overlay (shown to teammate of the requester) ---------- */

    function showJokerConfirmOverlay(req) {
        // req: { joker_id, joker_type, requested_by_nickname, expires_at, confirm_seconds }
        // Don't show ourselves the prompt; the requester sees a "waiting" status.
        var pid = parseInt(playerId, 10) || 0;
        if (req.requested_by_player_id === pid) return;

        // Tear down any existing overlay first.
        var existing = document.getElementById('whJokerConfirmOverlay');
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

        var seconds = req.confirm_seconds || 3;
        var deadline = Date.now() + seconds * 1000;
        var label = (req.joker_type === 'confer') ? 'Confer' : 'Reveal-One';

        var overlay = el('div', 'wh-joker-confirm-backdrop');
        overlay.id = 'whJokerConfirmOverlay';
        overlay.innerHTML = '' +
            '<div class="wh-joker-confirm-panel" role="dialog" aria-modal="true">' +
                '<span class="wh-briefing-eyebrow">Joker request</span>' +
                '<h2 class="wh-joker-confirm-title">' + escapeHtml(req.requested_by_nickname || 'A teammate') + ' wants to use ' + escapeHtml(label) + '</h2>' +
                '<div class="wh-joker-confirm-bar"><div class="wh-joker-confirm-bar-fill" id="whJokerConfirmFill"></div></div>' +
                '<div class="wh-joker-confirm-actions">' +
                    '<button type="button" class="wh-btn wh-btn-secondary" id="whJokerDecline">Decline</button>' +
                    '<button type="button" class="wh-btn wh-btn-primary" id="whJokerConfirm">Confirm</button>' +
                '</div>' +
                '<p class="wh-joker-confirm-note">Auto-declines in <span id="whJokerConfirmCountdown">' + seconds + '</span>s.</p>' +
            '</div>';
        document.body.appendChild(overlay);

        var fill = overlay.querySelector('#whJokerConfirmFill');
        var countdown = overlay.querySelector('#whJokerConfirmCountdown');

        if (confirmCountdownTimer) clearInterval(confirmCountdownTimer);
        confirmCountdownTimer = setInterval(function() {
            var msLeft = Math.max(0, deadline - Date.now());
            var pct = Math.max(0, Math.min(100, (msLeft / (seconds * 1000)) * 100));
            if (fill) fill.style.width = pct + '%';
            if (countdown) countdown.textContent = Math.ceil(msLeft / 1000);
            if (msLeft <= 0) {
                clearInterval(confirmCountdownTimer);
                confirmCountdownTimer = null;
                // Server expires it; we just close the overlay locally so the
                // confirm/decline buttons stop being interactable. The
                // joker_resolved SSE event will fire shortly with status=expired.
                closeJokerConfirmOverlay();
            }
        }, 100);

        overlay.querySelector('#whJokerConfirm').addEventListener('click', function() {
            closeJokerConfirmOverlay();
            postJokerConfirm(req.joker_id);
            // We do NOT apply the effect here — wait for joker_resolved SSE so
            // both sides apply on the same trigger.
        });
        overlay.querySelector('#whJokerDecline').addEventListener('click', function() {
            closeJokerConfirmOverlay();
            postJokerDecline(req.joker_id);
        });
    }

    function closeJokerConfirmOverlay() {
        if (confirmCountdownTimer) { clearInterval(confirmCountdownTimer); confirmCountdownTimer = null; }
        var overlay = document.getElementById('whJokerConfirmOverlay');
        if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    }

    /* ---------- SSE handlers: joker_request + joker_resolved + team_state ---------- */

    onSse('joker_request', function(req) {
        // Pulse the requester's corner avatar so the whole team sees who acted.
        if (req.requested_by_player_id) pulseCornerAvatar(req.requested_by_player_id);

        var pid = parseInt(playerId, 10) || 0;
        if (req.requested_by_player_id === pid) {
            // Echo of our own request — only update the waiting status with the
            // joker_id so subsequent decline cancellation maps to the right id.
            if (pendingJoker) pendingJoker.joker_id = req.joker_id;
            return;
        }
        showJokerConfirmOverlay(req);
    });

    onSse('joker_resolved', function(res) {
        // res: { joker_id, status: 'confirmed'|'declined'|'expired', joker_type, confirmed_by_player_id, ... }
        closeJokerConfirmOverlay();

        if (res.status === 'confirmed') {
            // Pulse the confirmer's corner avatar before applying effect.
            if (res.confirmed_by_player_id) pulseCornerAvatar(res.confirmed_by_player_id);
            // Authoritative: only confirmed jokers consume a use. Both sides
            // apply the effect when they see this event.
            engine.consumeJoker(res.joker_type);
            applyJokerEffect(res.joker_type, /*locally=*/false);
        } else {
            setJokerStatus(res.status === 'declined' ? 'Teammate declined the joker.' : 'Joker request expired.', 'released');
            setTimeout(function() { setJokerStatus(''); }, 1800);
        }

        pendingJoker = null;
        refreshJokerBar();
    });

    /* Cross-mirror: a teammate locked an answer first. Pulse their corner
     * avatar AND blink an avatar bloom on whichever token / option / hunt
     * span in the current screen now matches that question_index. Local
     * state was already updated optimistically by the actor; this fires for
     * the OTHER teammate so they don't have to repeat the find. */
    onSse('answer_locked', function(lock) {
        if (!lock) return;
        var pid = parseInt(playerId, 10) || 0;
        if (lock.locked_by_player_id) pulseCornerAvatar(lock.locked_by_player_id);

        // If we authored the lock, we already painted everything locally.
        if (lock.locked_by_player_id === pid) return;
        if (!engine) return;
        var screen = document.getElementById('whContent');
        if (!screen) return;
        var pts = lock.points_earned || 0;

        // SPINE passage
        if (currentPassageState) {
            var encs = currentPassageState.encounters || [];
            var matchEnc = null;
            for (var i = 0; i < encs.length; i++) {
                if (encs[i].question_index === lock.question_index) { matchEnc = encs[i]; break; }
            }
            if (matchEnc) {
                var span = findTokenSpan(screen, matchEnc.target, matchEnc.occurrenceIndex);
                if (!span || span.classList.contains('wh-token-correct')) return;
                span.classList.add('wh-token-correct');
                span.classList.add('wh-token-locked');
                if (lock.locked_by_nickname) pulseAvatarOnSpan(span, lock.locked_by_nickname);

                var queue = currentPassageState.remainingByTarget[matchEnc.target];
                if (queue && queue.length) {
                    for (var j = 0; j < queue.length; j++) {
                        if (queue[j].question_index === matchEnc.question_index) { queue.splice(j, 1); break; }
                    }
                }
                currentPassageState.foundEncounterIndices[matchEnc.question_index] = matchEnc;
                engine.foundCount += 1;
                engine.score += pts;
                refreshSpineProgressUi();
                return;
            }
        }

        // TAIL (variant c or d) — one encounter per item
        if (currentTailState && currentTailState.encounter && currentTailState.encounter.question_index === lock.question_index) {
            if (currentTailState.resolved) return;
            currentTailState.resolved = true;
            engine.foundCount += 1;
            engine.score += pts;

            var tailFeedback = screen.querySelector('#whTailFeedback');
            var tailContinue = screen.querySelector('#whTailContinue');
            var teammateMsg = 'Teammate found it. +' + pts;

            if (currentTailState.kind === 'c') {
                var keyC = normalizeWord(currentTailState.item.target);
                var tokensC = screen.querySelectorAll('.wh-token');
                for (var ti = 0; ti < tokensC.length; ti++) {
                    if (normalizeWord(tokensC[ti].getAttribute('data-tap-word')) === keyC && !tokensC[ti].classList.contains('wh-token-correct')) {
                        tokensC[ti].classList.add('wh-token-correct');
                        tokensC[ti].classList.add('wh-token-locked');
                        if (lock.locked_by_nickname) pulseAvatarOnSpan(tokensC[ti], lock.locked_by_nickname);
                        break;
                    }
                }
            } else if (currentTailState.kind === 'd') {
                var correctOpt = engine.findCorrectOption(currentTailState);
                var cards = screen.querySelectorAll('.wh-option-card');
                for (var ci = 0; ci < cards.length; ci++) {
                    var c = cards[ci];
                    if (correctOpt && c.getAttribute('data-option-id') === correctOpt.id) {
                        c.classList.add('wh-option-card-correct');
                        if (lock.locked_by_nickname) pulseAvatarOnSpan(c, lock.locked_by_nickname);
                    }
                    c.disabled = true;
                }
            }

            if (tailFeedback) {
                tailFeedback.textContent = teammateMsg;
                tailFeedback.className = 'wh-spine-feedback wh-spine-feedback-correct';
            }
            if (tailContinue) tailContinue.disabled = false;
            playWhSound('correct');
            return;
        }

        // FINAL HUNT — single combined-passage hunt
        if (currentFinalHuntState && !currentFinalHuntState.finished) {
            var fhEncs = currentFinalHuntState.encounters || [];
            var fhEnc = null;
            for (var fi = 0; fi < fhEncs.length; fi++) {
                if (fhEncs[fi].question_index === lock.question_index) { fhEnc = fhEncs[fi]; break; }
            }
            if (!fhEnc) return;
            var fhKey = normalizeWord(fhEnc.target);
            if (currentFinalHuntState.foundByTarget[fhKey]) return;
            var fhSpan = findFirstUnfoundTokenForWord(screen, fhEnc.target);
            if (fhSpan) {
                fhSpan.classList.add('wh-token-correct');
                fhSpan.classList.add('wh-token-locked');
                if (lock.locked_by_nickname) pulseAvatarOnSpan(fhSpan, lock.locked_by_nickname);
            }
            currentFinalHuntState.foundByTarget[fhKey] = fhEnc;
            engine.foundCount += 1;
            engine.score += pts;
            refreshFinalHuntUi();
        }
    });

    onSse('game_end', function() { handleAdminFinish(); });

    onSse('team_state', function(state) {
        // Keep the local team object in sync (member list, score, etc.).
        if (!state) return;
        team = team || {};
        team.team_id = state.team_id;
        team.name = state.name;
        team.members = state.members;
        team.score = state.score;

        // Adopt the team-level missed-items snapshot. The platform stores
        // missed_items_json; the SSE event surfaces it as `missed_items`.
        if (engine && Array.isArray(state.missed_items)) {
            engine.setMissed(state.missed_items);
        }

        // Mirror the shared state_json so subsequent state_patch posts can
        // merge other fields (missed-items + wh_stages + future slots).
        if (state.state && typeof state.state === 'object' && !Array.isArray(state.state)) {
            teamStateJson = state.state;
            if (state.state.wh_stages && typeof state.state.wh_stages === 'object') {
                absorbStagesFromServer(state.state.wh_stages);
            }
        }
        // Always re-evaluate the gate, even if wh_stages didn't change in
        // this event — the team membership could have just been populated.
        checkPendingGate();

        // Member list may have arrived after the frame was first rendered.
        refreshFrameRow2();
    });

    /* ---------- Joker effects ---------- */

    function applyJokerEffect(jokerType, locally) {
        if (jokerEffectActive) return;
        jokerEffectActive = jokerType;
        playWhSound('joker');
        if (jokerType === 'confer') applyConferEffect();
        else if (jokerType === 'reveal_one') applyRevealOneEffect();
        else jokerEffectActive = null;
        refreshJokerBar();
    }

    function applyConferEffect() {
        // 10-second team discussion window. pauseAll() is a no-op for Stage 6
        // (no chapter timer yet) but is in place for Stage 7's Final Briefing.
        pauseAll();
        var paired = engine.getPaired() || {};
        var seconds = paired.joker_confer_pause_seconds || 10;
        var deadline = Date.now() + seconds * 1000;

        var overlay = el('div', 'wh-confer-backdrop');
        overlay.id = 'whConferOverlay';
        overlay.innerHTML = '' +
            '<div class="wh-confer-panel">' +
                '<span class="wh-briefing-eyebrow">Confer</span>' +
                '<h2 class="wh-confer-title">10-second team discussion</h2>' +
                '<p class="wh-confer-note">Talk it out — no time penalty.</p>' +
                '<div class="wh-confer-bar"><div class="wh-confer-bar-fill" id="whConferFill"></div></div>' +
                '<div class="wh-confer-countdown" id="whConferCountdown">' + seconds + 's</div>' +
            '</div>';
        document.body.appendChild(overlay);

        var fill = overlay.querySelector('#whConferFill');
        var countdown = overlay.querySelector('#whConferCountdown');

        var tick = setInterval(function() {
            var msLeft = Math.max(0, deadline - Date.now());
            var pct = Math.max(0, Math.min(100, (msLeft / (seconds * 1000)) * 100));
            if (fill) fill.style.width = pct + '%';
            if (countdown) countdown.textContent = Math.ceil(msLeft / 1000) + 's';
            if (msLeft <= 0) {
                clearInterval(tick);
                if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
                resumeAll();
                jokerEffectActive = null;
                refreshJokerBar();
            }
        }, 100);
    }

    function applyRevealOneEffect() {
        // Highlight the next un-found target in the current passage/tail for
        // 1.5 seconds. Same mechanic as the second-wrong reveal but team-asked.
        var paired = engine.getPaired() || {};
        var ms = paired.joker_reveal_highlight_ms || 1500;

        var span = null;
        var screen = document.getElementById('whContent');
        var spineScreen = screen ? screen.querySelector('.wh-screen-spine') : null;
        var tailCScreen = screen ? screen.querySelector('.wh-screen-tail-c') : null;
        var huntScreen = screen ? screen.querySelector('.wh-screen-final-hunt') : null;

        if (currentPassageState && spineScreen) {
            var revealEnc = engine.pickRevealTarget(currentPassageState);
            if (revealEnc) span = findTokenSpan(spineScreen, revealEnc.target, revealEnc.occurrenceIndex);
        } else if (currentFinalHuntState && !currentFinalHuntState.finished && huntScreen) {
            var unfound = engine.getFinalHuntUnfound(currentFinalHuntState);
            if (unfound.length) span = findFirstUnfoundTokenForWord(huntScreen, unfound[0].target);
        } else if (currentTailState && currentTailState.kind === 'c' && tailCScreen) {
            var target = normalizeWord(currentTailState.item.target);
            var tokens = tailCScreen.querySelectorAll('.wh-token');
            for (var i = 0; i < tokens.length; i++) {
                if (normalizeWord(tokens[i].getAttribute('data-tap-word')) === target && !tokens[i].classList.contains('wh-token-correct')) {
                    span = tokens[i]; break;
                }
            }
        } else if (currentTailState && currentTailState.kind === 'd' && screen) {
            // Variant (d) — highlight the correct option card briefly.
            var correct = engine.findCorrectOption(currentTailState);
            if (correct) {
                var cards = screen.querySelectorAll('.wh-option-card');
                for (var j = 0; j < cards.length; j++) {
                    if (cards[j].getAttribute('data-option-id') === correct.id) { span = cards[j]; break; }
                }
            }
        }

        if (span) {
            span.classList.add('wh-token-revealed');
            // wh-option-card uses its own variant class — add both, harmless extras.
            span.classList.add('wh-option-card-revealed');
            setTimeout(function() {
                span.classList.remove('wh-token-revealed');
                span.classList.remove('wh-option-card-revealed');
                jokerEffectActive = null;
                refreshJokerBar();
            }, ms);
        } else {
            // No target to reveal (passage already complete) — release the lock.
            jokerEffectActive = null;
            refreshJokerBar();
        }
    }

    /* ---------- Avatar pulse ---------- */

    function colorForPlayer(nickname) {
        var palette = ['#5E8C45', '#A65A33', '#3F6BAA', '#7A4D8A', '#C8893E', '#4F7A8A'];
        var s = String(nickname || '?');
        var hash = 0;
        for (var i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
        return palette[hash % palette.length];
    }

    function pulseAvatarOnSpan(span, nickname) {
        if (!span) return;
        var initial = (nickname || '?').charAt(0).toUpperCase();
        var color = colorForPlayer(nickname);
        var badge = el('span', 'wh-avatar-pulse', escapeHtml(initial));
        badge.setAttribute('style', 'background:' + color);
        span.appendChild(badge);
        var ms = (engine && engine.getSettings && engine.getSettings().feedback_pulse_ms) || 1000;
        setTimeout(function() {
            if (badge.parentNode) badge.parentNode.removeChild(badge);
        }, ms);
    }

    /* ---------- Platform first-tap-locks ---------- */

    function postTeamAnswer(result, /* span */ _span, time_taken_ms) {
        if (!team || !team.team_id) return Promise.resolve(null);
        if (typeof BASE_URL === 'undefined' || typeof playerId === 'undefined') return Promise.resolve(null);
        var pid = parseInt(playerId, 10);
        if (!pid) return Promise.resolve(null);

        var encounter = result.encounter;
        var wrongsBefore = (typeof result.wrongsBefore === 'number')
            ? result.wrongsBefore
            : (typeof result.wrongCount === 'number' ? result.wrongCount : 0);
        var body = {
            action: 'answer',
            player_id: pid,
            team_id: team.team_id,
            question_index: encounter.question_index,
            answer_given: encounter.target,
            is_correct: 1,
            points_earned: result.points,
            time_taken_ms: time_taken_ms || 0,
            wrong_attempts_before: wrongsBefore
        };
        return fetch(BASE_URL + '/api/team.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        }).then(function(r) { return r.json(); }).catch(function() { return null; });
    }

    function onCorrectTapPlatform(result, span) {
        var nick = (typeof nickname !== 'undefined' && nickname) ? nickname : 'You';
        pulseAvatarOnSpan(span, nick);

        // Pulse the local actor's corner avatar so the team sees who acted.
        var pid = parseInt(playerId, 10) || 0;
        if (pid) pulseCornerAvatar(pid);

        // Fire-and-forget — UI is already optimistic. We log if the lock was
        // beaten by a teammate so it shows up in console for debugging Stage 8
        // SSE behavior, but don't unwind local score (Stage 8 reconciles).
        var startedAt = (currentPassageState && currentPassageState._startedAt) || 0;
        var timeTaken = startedAt ? (Date.now() - startedAt) : 0;
        postTeamAnswer(result, span, timeTaken).then(function(resp) {
            if (resp && resp.accepted === false && resp.lock && resp.lock.locked_by_nickname && resp.lock.locked_by_nickname !== nick) {
                console.log('[WordHunt] Q' + result.encounter.question_index + ' was locked first by ' + resp.lock.locked_by_nickname);
            }
        });

        // Sync the missed-items queue to the platform when this resolve
        // happened below first tier — engine.getMissed already absorbed it.
        if (result && result.wrongCount > 0) syncMissedItems();
    }

    /* ---------- Passage advance ---------- */

    function advancePassage(chapterIndex, passageIndex) {
        var ch = engine.getChapter(chapterIndex);
        var nextPassage = (ch && ch.passages) ? ch.passages[passageIndex + 1] : null;
        if (nextPassage) {
            showSpinePassage(chapterIndex, passageIndex + 1);
        } else {
            // Site spine complete. Variant tail = Stage 4. For Stage 3 we end here.
            showSiteSpineCompletePlaceholder(chapterIndex);
        }
    }

    /* ---------- Tail variant (c): meaning-cue + tap word in passage ---------- */

    var currentTailState = null;

    function showTailVariantC(chapterIndex, tailIndex) {
        currentTailState = engine.beginTailItem(chapterIndex, tailIndex);
        if (!currentTailState) {
            advanceFromTail(chapterIndex);
            return;
        }
        checkpoint('tail-c', { chapterIndex: chapterIndex, tailIndex: tailIndex });
        currentTailState._startedAt = Date.now();

        var item = currentTailState.item;
        var ch = engine.getChapter(chapterIndex);

        // Tokenize the passage with only THIS tail item's target as a phrase
        // hint, so multi-word targets in tails (e.g., "ring a bell") group
        // into a single tap zone.
        var segments = tokenizePassage(item.passage || '', [item.target]);
        var passageHtml = renderPassageHtml(segments);

        setJournalist('look-down');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-tail-c');
            screen.innerHTML = '' +
                '<div class="wh-tail-card">' +
                    '<div class="wh-tail-header">' +
                        '<span class="wh-briefing-eyebrow">' + escapeHtml(ch && ch.title ? ch.title : '') + ' — Variant tail</span>' +
                        '<span class="wh-tail-progress">Item ' + (tailIndex + 1) + ' of ' + (ch.tail.items.length) + '</span>' +
                    '</div>' +
                    '<p class="wh-tail-cue">' + renderInlineMarkdown(item.meaning_cue || '') + '</p>' +
                    '<div class="wh-spine-passage" id="whTailPassage">' + passageHtml + '</div>' +
                    '<div class="wh-spine-feedback" id="whTailFeedback" aria-live="polite"></div>' +
                    '<div class="wh-spine-actions">' +
                        '<button type="button" class="wh-btn wh-btn-primary" id="whTailContinue" disabled>Continue</button>' +
                    '</div>' +
                    renderJokerBarHtml() +
                '</div>';

            attachTailVariantCHandlers(screen, chapterIndex, tailIndex);
            attachJokerBarHandlers();
        });
    }

    /**
     * Convert the inline *italic* markers used in cues into <em>...</em>.
     * Keep it tight and predictable — we don't want a full markdown parser.
     */
    function renderInlineMarkdown(text) {
        var safe = escapeHtml(text);
        return safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    }

    function attachTailVariantCHandlers(screen, chapterIndex, tailIndex) {
        var tokens = screen.querySelectorAll('.wh-token');
        var feedback = screen.querySelector('#whTailFeedback');
        var continueBtn = screen.querySelector('#whTailContinue');

        function flash(text, kind) {
            feedback.textContent = text || '';
            feedback.className = 'wh-spine-feedback' + (kind ? ' wh-spine-feedback-' + kind : '');
        }

        function handleTap(ev) {
            var span = ev.currentTarget;
            if (currentTailState.resolved) return;
            if (span.classList.contains('wh-token-correct')) return;
            var word = span.getAttribute('data-tap-word');
            var displayed = span.textContent;
            var result = engine.resolveTailTapC(currentTailState, displayed || word);

            if (result.kind === 'correct') {
                span.classList.add('wh-token-correct');
                span.classList.add('wh-token-locked');
                visualBurst(span);
                var msg = result.wrongCount === 0
                    ? 'Spot on. +' + result.points
                    : (result.wrongCount === 1 ? 'Got it on the second try. +' + result.points : 'Found it. +' + result.points);
                flash(msg, 'correct');
                playWhSound('correct');
                continueBtn.disabled = false;
                onCorrectTapPlatform(result, span);
            } else if (result.kind === 'duplicate') {
                span.classList.add('wh-token-shake');
                setTimeout(function() { span.classList.remove('wh-token-shake'); }, 350);
            } else {
                span.classList.add('wh-token-wrong');
                playWhSound('wrong');
                var wrongMsg = result.wrongCount <= 1
                    ? 'Not this one. Try another word.'
                    : (result.wrongCount === 2 ? 'Hmm — read the meaning cue again.' : 'Take another look at the cue.');
                showInlineGloss(screen, wrongMsg);
                if (result.shouldReveal) {
                    setTimeout(function() { revealTailC(screen); }, 250);
                }
                setTimeout(function() { span.classList.remove('wh-token-wrong'); }, 1200);
            }
        }

        for (var i = 0; i < tokens.length; i++) {
            tokens[i].addEventListener('click', handleTap);
        }

        continueBtn.addEventListener('click', function() {
            if (!currentTailState.resolved) return;
            stageGate(stageOrderForTail(chapterIndex, tailIndex), function() {
                advanceTail(chapterIndex, tailIndex);
            });
        });
    }

    function revealTailC(screen) {
        if (!currentTailState) return;
        var target = currentTailState.item.target;
        var key = normalizeWord(target);
        var tokens = screen.querySelectorAll('.wh-token');
        for (var i = 0; i < tokens.length; i++) {
            var t = tokens[i];
            if (normalizeWord(t.getAttribute('data-tap-word')) === key && !t.classList.contains('wh-token-correct')) {
                t.classList.add('wh-token-revealed');
                break;
            }
        }
        var feedback = screen.querySelector('#whTailFeedback');
        if (feedback) {
            feedback.innerHTML =
                '<span class="wh-reveal-text">Try this one: <strong>' + escapeHtml(target) + '</strong>.</span>';
            feedback.className = 'wh-spine-feedback wh-spine-feedback-reveal';
        }
    }

    /* ---------- Tail dispatch ---------- */

    function showTail(chapterIndex, tailIndex) {
        var ch = engine.getChapter(chapterIndex);
        if (ch) applyChapterVisuals(ch.id);
        if (!ch || !ch.tail || !ch.tail.items || tailIndex >= ch.tail.items.length) {
            advanceFromTail(chapterIndex);
            return;
        }
        var variant = ch.tail.variant;
        if (variant === 'c') showTailVariantC(chapterIndex, tailIndex);
        else if (variant === 'd') showTailVariantD(chapterIndex, tailIndex);
        else advanceFromTail(chapterIndex);
    }

    function advanceTail(chapterIndex, tailIndex) {
        var ch = engine.getChapter(chapterIndex);
        var nextIndex = tailIndex + 1;
        if (ch && ch.tail && ch.tail.items && nextIndex < ch.tail.items.length) {
            showTail(chapterIndex, nextIndex);
        } else {
            advanceFromTail(chapterIndex);
        }
    }

    /* ---------- Site spine completion routes into tail (or remediation) ---------- */

    function showSiteSpineCompletePlaceholder(chapterIndex) {
        var ch = engine.getChapter(chapterIndex);
        // If this chapter has a tail, run it.
        if (ch && ch.tail && ch.tail.items && ch.tail.items.length) {
            showTail(chapterIndex, 0);
            return;
        }
        // Final Briefing: run the combined-passage hunt if configured.
        if (ch && ch.is_final_briefing) {
            if (ch.final_hunt && ch.final_hunt.targets && ch.final_hunt.targets.length) {
                showFinalHunt(chapterIndex);
                return;
            }
            stopChapterTimer();
            showGameDoneScreen();
            return;
        }
        advanceFromTail(chapterIndex);
    }

    /* ---------- Variant (d) stub (Batch C3) + chapter-advance stub (Batch C5) ---------- */

    /* ---------- Tail variant (d): pick the passage where the word is used correctly ---------- */

    function showTailVariantD(chapterIndex, tailIndex) {
        currentTailState = engine.beginTailItem(chapterIndex, tailIndex);
        if (!currentTailState) {
            advanceFromTail(chapterIndex);
            return;
        }
        checkpoint('tail-d', { chapterIndex: chapterIndex, tailIndex: tailIndex });
        currentTailState._startedAt = Date.now();

        var item = currentTailState.item;
        var ch = engine.getChapter(chapterIndex);
        var options = item.options || [];

        var optionsHtml = '';
        for (var i = 0; i < options.length; i++) {
            var op = options[i];
            optionsHtml += '' +
                '<button type="button" class="wh-option-card" data-option-id="' + escapeHtml(op.id) + '">' +
                    '<span class="wh-option-label">Option ' + escapeHtml(op.id) + '</span>' +
                    '<span class="wh-option-text">' + escapeHtml(op.text) + '</span>' +
                '</button>';
        }

        setJournalist('look-down');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-tail-d');
            screen.innerHTML = '' +
                '<div class="wh-tail-card">' +
                    '<div class="wh-tail-header">' +
                        '<span class="wh-briefing-eyebrow">' + escapeHtml(ch && ch.title ? ch.title : '') + ' — Variant tail</span>' +
                        '<span class="wh-tail-progress">Item ' + (tailIndex + 1) + ' of ' + (ch.tail.items.length) + '</span>' +
                    '</div>' +
                    '<h2 class="wh-tail-target">' + escapeHtml(item.target) + '</h2>' +
                    '<p class="wh-tail-cue">' + renderInlineMarkdown(item.prompt || '') + '</p>' +
                    '<div class="wh-option-grid">' + optionsHtml + '</div>' +
                    '<div class="wh-spine-feedback" id="whTailFeedback" aria-live="polite"></div>' +
                    '<div class="wh-spine-actions">' +
                        '<button type="button" class="wh-btn wh-btn-primary" id="whTailContinue" disabled>Continue</button>' +
                    '</div>' +
                    renderJokerBarHtml() +
                '</div>';

            attachTailVariantDHandlers(screen, chapterIndex, tailIndex);
            attachJokerBarHandlers();
        });
    }

    function attachTailVariantDHandlers(screen, chapterIndex, tailIndex) {
        var cards = screen.querySelectorAll('.wh-option-card');
        var feedback = screen.querySelector('#whTailFeedback');
        var continueBtn = screen.querySelector('#whTailContinue');

        function flash(text, kind) {
            feedback.textContent = text || '';
            feedback.className = 'wh-spine-feedback' + (kind ? ' wh-spine-feedback-' + kind : '');
        }

        function handlePick(ev) {
            var card = ev.currentTarget;
            if (currentTailState.resolved) return;
            if (card.classList.contains('wh-option-card-wrong')) return;
            var id = card.getAttribute('data-option-id');
            var result = engine.resolveTailPickD(currentTailState, id);

            if (result.kind === 'correct') {
                card.classList.add('wh-option-card-correct');
                // Disable the other cards
                for (var i = 0; i < cards.length; i++) cards[i].disabled = true;
                var msg = result.wrongCount === 0
                    ? 'Right passage. +' + result.points
                    : 'Got it. +' + result.points;
                flash(msg, 'correct');
                playWhSound('correct');
                continueBtn.disabled = false;
                onCorrectTapPlatform(result, card);
            } else if (result.kind === 'duplicate') {
                // ignore
            } else {
                card.classList.add('wh-option-card-wrong');
                playWhSound('wrong');
                var wrongMsg = result.wrongCount <= 1
                    ? 'That use does not fit. Read the other passage carefully.'
                    : 'Take another look — focus on context.';
                showInlineGloss(screen, wrongMsg);
                if (result.shouldReveal) {
                    setTimeout(function() { revealTailD(screen); }, 250);
                }
            }
        }

        for (var i = 0; i < cards.length; i++) {
            cards[i].addEventListener('click', handlePick);
        }

        continueBtn.addEventListener('click', function() {
            if (!currentTailState.resolved) return;
            stageGate(stageOrderForTail(chapterIndex, tailIndex), function() {
                advanceTail(chapterIndex, tailIndex);
            });
        });
    }

    function revealTailD(screen) {
        if (!currentTailState) return;
        var correct = engine.findCorrectOption(currentTailState);
        if (!correct) return;
        var cards = screen.querySelectorAll('.wh-option-card');
        for (var i = 0; i < cards.length; i++) {
            if (cards[i].getAttribute('data-option-id') === correct.id) {
                cards[i].classList.add('wh-option-card-revealed');
                break;
            }
        }
        var feedback = screen.querySelector('#whTailFeedback');
        if (feedback) {
            feedback.innerHTML =
                '<span class="wh-reveal-text">The correct usage is in option <strong>' + escapeHtml(correct.id) + '</strong>. Tap it to continue.</span>';
            feedback.className = 'wh-spine-feedback wh-spine-feedback-reveal';
        }
    }

    function advanceFromTail(chapterIndex) {
        showInterChapterTransition(chapterIndex);
    }

    /* ---------- Inter-chapter transition ---------- */

    function showInterChapterTransition(chapterIndex) {
        var ch = engine.getChapter(chapterIndex);
        var nextCh = engine.getChapter(chapterIndex + 1);

        if (!nextCh) {
            showGameDoneScreen();
            return;
        }
        checkpoint('transition', { chapterIndex: chapterIndex });

        setJournalist('look-down');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-transition');
            var nextLabel = nextCh.is_final_briefing ? 'Final Briefing' : 'Now heading to';
            screen.innerHTML = '' +
                '<div class="wh-transition-card">' +
                    '<span class="wh-briefing-eyebrow">Site complete</span>' +
                    '<h1 class="wh-transition-title">' + escapeHtml(ch ? (ch.title || 'Site') : 'Site') + '</h1>' +
                    '<p class="wh-transition-summary">Score so far: <strong>' + engine.getScore() + '</strong> · Found <strong>' + engine.getFoundCount() + '</strong> of ' + engine.getTotalCount() + '</p>' +
                    '<div class="wh-transition-arrow" aria-hidden="true">&#x2192;</div>' +
                    '<p class="wh-transition-next">' + escapeHtml(nextLabel) + '</p>' +
                    '<h2 class="wh-transition-next-title">' + escapeHtml(nextCh.title || 'the next chapter') + '</h2>' +
                    '<button type="button" class="wh-btn wh-btn-primary wh-btn-large" id="whTransitionGo">Continue</button>' +
                '</div>';

            screen.querySelector('#whTransitionGo').addEventListener('click', function() {
                stageGate(stageOrderForTransition(chapterIndex), function() {
                    showChapterIntro(chapterIndex + 1);
                });
            });
        });
    }

    /* ---------- Final hunt (Final Briefing wrap-up) ----------
     * One combined passage containing every scored target word from the
     * game. No definitions are shown; players hunt freely and finish when
     * they choose. Each distinct target scores once (first-tap-locks via
     * the platform). On finish, any remaining target tokens are revealed
     * before the team is led to the results screen.
     */

    function findFirstUnfoundTokenForWord(screen, word) {
        if (!screen || !word) return null;
        var key = normalizeWord(word);
        var tokens = screen.querySelectorAll('.wh-token');
        for (var i = 0; i < tokens.length; i++) {
            var t = tokens[i];
            if (normalizeWord(t.getAttribute('data-tap-word')) === key && !t.classList.contains('wh-token-correct')) {
                return t;
            }
        }
        return null;
    }

    function refreshFinalHuntUi() {
        if (!currentFinalHuntState) return;
        var found = engine.getFinalHuntFoundCount(currentFinalHuntState);
        var total = currentFinalHuntState.encounters.length;
        var counter = document.getElementById('whHuntCounter');
        if (counter) counter.innerHTML = 'Found <strong>' + found + '</strong> of ' + total;
        var finishBtn = document.getElementById('whHuntFinish');
        if (finishBtn) finishBtn.disabled = (found === 0);
    }

    function showFinalHunt(chapterIndex) {
        currentFinalHuntState = engine.beginFinalHunt(chapterIndex);
        if (!currentFinalHuntState) {
            stopChapterTimer();
            showGameDoneScreen();
            return;
        }
        checkpoint('final_hunt', { chapterIndex: chapterIndex });

        var ch = engine.getChapter(chapterIndex);
        var fh = ch.final_hunt || {};
        // Distinct phrase hints so multi-word targets group into one tap unit.
        var seen = {}, phrases = [];
        for (var i = 0; i < currentFinalHuntState.encounters.length; i++) {
            var w = currentFinalHuntState.encounters[i].target;
            var k = w.toLowerCase();
            if (!seen[k]) { seen[k] = 1; phrases.push(w); }
        }
        var segments = tokenizePassage(fh.passage || '', phrases);
        var passageHtml = renderPassageHtml(segments);
        var instruction = fh.instruction ||
            'Final hunt. No clues this time - tap every vocabulary word you can find. Finish whenever you like, but more finds mean more points.';

        setJournalist('look-down');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-final-hunt');
            screen.innerHTML = '' +
                '<div class="wh-spine-card">' +
                    '<div class="wh-spine-header">' +
                        '<span class="wh-briefing-eyebrow">Final Briefing - Free Hunt</span>' +
                        chapterTimerHtml() +
                        '<div class="wh-spine-progress" id="whHuntCounter">Found <strong>0</strong> of ' + currentFinalHuntState.encounters.length + '</div>' +
                    '</div>' +
                    '<p class="wh-spine-instruction">' + escapeHtml(instruction) + '</p>' +
                    '<div class="wh-spine-passage" id="whHuntPassage">' + passageHtml + '</div>' +
                    '<div class="wh-spine-feedback" id="whHuntFeedback" aria-live="polite"></div>' +
                    '<div class="wh-spine-actions">' +
                        '<button type="button" class="wh-btn wh-btn-primary" id="whHuntFinish" disabled>Finish hunt</button>' +
                    '</div>' +
                    renderJokerBarHtml() +
                '</div>';

            attachFinalHuntHandlers(screen, chapterIndex);
            attachJokerBarHandlers();
        });
    }

    function attachFinalHuntHandlers(screen, chapterIndex) {
        var feedback = screen.querySelector('#whHuntFeedback');
        var finishBtn = screen.querySelector('#whHuntFinish');

        function flash(text, kind) {
            feedback.textContent = text || '';
            feedback.className = 'wh-spine-feedback' + (kind ? ' wh-spine-feedback-' + kind : '');
        }

        function handleTap(ev) {
            var span = ev.currentTarget;
            if (!currentFinalHuntState || currentFinalHuntState.finished) return;
            if (span.classList.contains('wh-token-correct')) return;
            var word = span.getAttribute('data-tap-word');
            var displayed = span.textContent;
            var result = engine.resolveFinalHuntTap(currentFinalHuntState, displayed || word);

            if (result.kind === 'correct') {
                span.classList.add('wh-token-correct');
                span.classList.add('wh-token-locked');
                visualBurst(span);
                playWhSound('correct');
                var found = engine.getFinalHuntFoundCount(currentFinalHuntState);
                var total = currentFinalHuntState.encounters.length;
                flash('Nice find. +' + result.points + (found < total ? ' - keep hunting for more.' : ' - all targets found!'), 'correct');
                refreshFinalHuntUi();
                onCorrectTapPlatform(result, span);
            } else if (result.kind === 'duplicate') {
                span.classList.add('wh-token-shake');
                setTimeout(function() { span.classList.remove('wh-token-shake'); }, 350);
            } else {
                span.classList.add('wh-token-wrong');
                playWhSound('wrong');
                flash('Not a target word.', 'wrong');
                setTimeout(function() { span.classList.remove('wh-token-wrong'); }, 1000);
            }
        }

        var tokens = screen.querySelectorAll('.wh-token');
        for (var i = 0; i < tokens.length; i++) tokens[i].addEventListener('click', handleTap);

        finishBtn.addEventListener('click', function() {
            if (!currentFinalHuntState || currentFinalHuntState.finished) return;
            if (engine.getFinalHuntFoundCount(currentFinalHuntState) === 0) return;
            confirmFinishFinalHunt(screen, chapterIndex);
        });
    }

    function confirmFinishFinalHunt(screen, chapterIndex) {
        var ch = engine.getChapter(chapterIndex);
        var fh = (ch && ch.final_hunt) || {};
        var unfound = engine.getFinalHuntUnfound(currentFinalHuntState);
        var warning = fh.finish_warning ||
            'Are you sure you want to finish? Any words you have not tapped will not score.';
        var detail = unfound.length === 0
            ? 'You have found every target. Bonus.'
            : (unfound.length + ' word' + (unfound.length === 1 ? '' : 's') + ' still hidden.');

        var overlay = el('div', 'wh-confer-backdrop');
        overlay.id = 'whHuntConfirmOverlay';
        overlay.innerHTML = '' +
            '<div class="wh-confer-panel">' +
                '<span class="wh-briefing-eyebrow">Finish hunt?</span>' +
                '<h2 class="wh-confer-title">' + escapeHtml(warning) + '</h2>' +
                '<p class="wh-confer-note">' + escapeHtml(detail) + '</p>' +
                '<div class="wh-spine-actions">' +
                    '<button type="button" class="wh-btn" id="whHuntCancel">Keep hunting</button>' +
                    '<button type="button" class="wh-btn wh-btn-primary" id="whHuntConfirm">Finish</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(overlay);

        function close() {
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        }
        overlay.querySelector('#whHuntCancel').addEventListener('click', close);
        overlay.querySelector('#whHuntConfirm').addEventListener('click', function() {
            close();
            finalizeFinalHunt(screen, chapterIndex);
        });
    }

    function finalizeFinalHunt(screen, chapterIndex) {
        if (!currentFinalHuntState || currentFinalHuntState.finished) return;
        currentFinalHuntState.finished = true;

        // Reveal every still-hidden target token. Use the same gold-highlight
        // class as the in-passage reveals so the visual is familiar.
        var unfound = engine.getFinalHuntUnfound(currentFinalHuntState);
        var seenTokens = {};
        var revealedAny = false;
        for (var i = 0; i < unfound.length; i++) {
            var enc = unfound[i];
            var key = normalizeWord(enc.target);
            if (seenTokens[key]) continue;
            seenTokens[key] = 1;
            var tokens = screen.querySelectorAll('.wh-token');
            for (var t = 0; t < tokens.length; t++) {
                if (normalizeWord(tokens[t].getAttribute('data-tap-word')) === key && !tokens[t].classList.contains('wh-token-correct')) {
                    tokens[t].classList.add('wh-token-revealed');
                    tokens[t].classList.add('wh-token-locked');
                    revealedAny = true;
                }
            }
        }

        // Disable further taps and the Finish button.
        var allTokens = screen.querySelectorAll('.wh-token');
        for (var k = 0; k < allTokens.length; k++) {
            var node = allTokens[k];
            node.style.pointerEvents = 'none';
        }
        var finishBtn = screen.querySelector('#whHuntFinish');
        if (finishBtn) finishBtn.disabled = true;

        var feedback = screen.querySelector('#whHuntFeedback');
        if (feedback) {
            var foundN = engine.getFinalHuntFoundCount(currentFinalHuntState);
            var totalN = currentFinalHuntState.encounters.length;
            feedback.innerHTML = revealedAny
                ? '<span class="wh-reveal-text">Hunt closed. ' + foundN + ' of ' + totalN + ' found - the rest are highlighted above.</span>'
                : '<span class="wh-reveal-text">Hunt closed. All ' + totalN + ' targets found.</span>';
            feedback.className = 'wh-spine-feedback wh-spine-feedback-reveal';
        }
        playWhSound('chapterEnd');

        // Pause briefly so the team can see the highlighted unfound words
        // before we transition to the results screen.
        var pauseMs = revealedAny ? 4000 : 1500;
        setTimeout(function() {
            stageGate(stageOrderForFinalHunt(), function() {
                stopChapterTimer();
                showGameDoneScreen();
            });
        }, pauseMs);
    }

    /* ---------- End-of-game: cleanup, result screen, Review Mode, survey ---------- */

    function tearDownModuleIntervals() {
        // Pitfall #21 — every setInterval must have a cleanup path. Every
        // module-owned timer / SSE source / pending overlay is unwound here.
        stopChapterTimer();
        if (teamPollTimer) { clearInterval(teamPollTimer); teamPollTimer = null; }
        if (confirmCountdownTimer) { clearInterval(confirmCountdownTimer); confirmCountdownTimer = null; }
        closeJokerConfirmOverlay();
        closeTeamSse();
        closeSessionSse();
        // Any active joker effect overlays (Confer) clean themselves up via
        // their own interval which fires in tickChapterTimer's window; their
        // setInterval refs are local to applyConferEffect. Removing the
        // overlay element here is sufficient — the closure's tick will see
        // remainingMs <= 0 the next time it runs.
        var conferOverlay = document.getElementById('whConferOverlay');
        if (conferOverlay && conferOverlay.parentNode) conferOverlay.parentNode.removeChild(conferOverlay);
        hideWaitingOverlay();
        pendingGate = null;
        stopGatePolling();
        stopGateReposting();
    }

    var lastResults = null;

    function showGameDoneScreen() {
        stopChapterTimer();
        setJournalist('idle');
        // Game is over — wipe any saved checkpoint so a follow-up session
        // doesn't accidentally resume into the result screen.
        clearCheckpoint();

        var totalQ = engine.getTotalCount();
        var foundQ = engine.getFoundCount();
        var pct = totalQ > 0 ? Math.round((foundQ / totalQ) * 100) : 0;
        var mastered = engine.getMasteredTargets();
        var tricky = engine.getTrickyTargets();
        lastResults = { mastered: mastered, tricky: tricky, score: engine.getScore() };

        showScreen(function(screen) {
            screen.classList.add('wh-screen-result');
            var teamName = team && team.name ? displayTeamName(team.name) : 'Field Team';
            screen.innerHTML = '' +
                '<div class="wh-result-card">' +
                    '<span class="wh-briefing-eyebrow">Expedition complete</span>' +
                    '<h1 class="wh-result-title">Report filed by ' + escapeHtml(teamName) + '</h1>' +
                    '<dl class="wh-result-headline">' +
                        '<div class="wh-result-stat"><dt>Final score</dt><dd>' + engine.getScore() + '</dd></div>' +
                        '<div class="wh-result-stat"><dt>Encounters</dt><dd>' + foundQ + ' / ' + totalQ + '</dd></div>' +
                        '<div class="wh-result-stat"><dt>Accuracy</dt><dd>' + pct + '%</dd></div>' +
                    '</dl>' +
                    '<section class="wh-result-section">' +
                        '<h2 class="wh-result-section-title">Mastered <span class="wh-result-count">' + mastered.length + '</span></h2>' +
                        (mastered.length
                            ? '<ul class="wh-result-list wh-result-list-mastered">' +
                                mastered.map(function(w) { return '<li>' + escapeHtml(w) + '</li>'; }).join('') +
                              '</ul>'
                            : '<p class="wh-result-empty">No items mastered cleanly. Worth a re-run.</p>') +
                    '</section>' +
                    (tricky.length
                        ? '<section class="wh-result-section">' +
                            '<h2 class="wh-result-section-title">Still tricky <span class="wh-result-count">' + tricky.length + '</span></h2>' +
                            '<ul class="wh-result-list wh-result-list-tricky">' +
                                tricky.map(function(w) { return '<li>' + escapeHtml(w) + '</li>'; }).join('') +
                            '</ul>' +
                          '</section>'
                        : '<section class="wh-result-section"><p class="wh-result-empty">No tricky items — clean run.</p></section>') +
                    '<div class="wh-result-actions">' +
                        '<button type="button" class="wh-btn wh-btn-secondary" id="whResultReview">Review Mode</button>' +
                        '<button type="button" class="wh-btn wh-btn-primary" id="whResultFinish">Finish &amp; survey</button>' +
                    '</div>' +
                    '<p class="wh-result-note">Review Mode replays the passages with all targets highlighted. No scoring.</p>' +
                '</div>';

            screen.querySelector('#whResultReview').addEventListener('click', function() { showReviewMode(0); });
            screen.querySelector('#whResultFinish').addEventListener('click', function(ev) { finishAndRedirect(ev.currentTarget); });
        });
    }

    /* ---------- Review Mode ---------- */

    function showReviewMode(index) {
        stopChapterTimer();
        var passages = engine.getAllPassagesForReview();
        if (!passages.length) { showGameDoneScreen(); return; }
        index = Math.max(0, Math.min(index, passages.length - 1));
        var entry = passages[index];

        // Tokenize with all entry targets so multi-word phrases group.
        var segments = tokenizePassage(entry.text || '', entry.targets || []);
        var html = renderReviewPassageHtml(segments, entry.targets || []);

        setJournalist('look-down');
        showScreen(function(screen) {
            screen.classList.add('wh-screen-review');
            screen.innerHTML = '' +
                '<div class="wh-review-card">' +
                    '<div class="wh-review-header">' +
                        '<span class="wh-briefing-eyebrow">Review Mode · No scoring</span>' +
                        '<span class="wh-review-progress">' + (index + 1) + ' / ' + passages.length + '</span>' +
                    '</div>' +
                    '<h2 class="wh-review-chapter">' + escapeHtml(entry.chapterTitle || '') + '</h2>' +
                    (entry.cue ? '<p class="wh-review-cue">' + renderInlineMarkdown(entry.cue) + '</p>' : '') +
                    '<div class="wh-spine-passage wh-review-passage">' + html + '</div>' +
                    '<div class="wh-review-nav">' +
                        '<button type="button" class="wh-btn wh-btn-secondary" id="whReviewPrev"' + (index === 0 ? ' disabled' : '') + '>Previous</button>' +
                        (index === passages.length - 1
                            ? '<button type="button" class="wh-btn wh-btn-primary" id="whReviewDone">Done</button>'
                            : '<button type="button" class="wh-btn wh-btn-primary" id="whReviewNext">Next</button>') +
                    '</div>' +
                '</div>';

            var prev = screen.querySelector('#whReviewPrev');
            if (prev) prev.addEventListener('click', function() { showReviewMode(index - 1); });
            var next = screen.querySelector('#whReviewNext');
            if (next) next.addEventListener('click', function() { showReviewMode(index + 1); });
            var done = screen.querySelector('#whReviewDone');
            if (done) done.addEventListener('click', function() { showGameDoneScreen(); });
        });
    }

    function renderReviewPassageHtml(segments, targets) {
        var targetsLower = {};
        for (var i = 0; i < targets.length; i++) targetsLower[String(targets[i]).toLowerCase()] = 1;
        var out = '';
        for (var s = 0; s < segments.length; s++) {
            var seg = segments[s];
            if (seg.type === 'fill') {
                out += escapeHtml(seg.text);
                continue;
            }
            var lower = seg.word.toLowerCase();
            var isTarget = !!targetsLower[lower];
            var gloss = glossFor(seg.word);
            if (isTarget) {
                out += '<span class="wh-token wh-token-correct wh-token-locked' + (gloss ? ' wh-token-glossed' : '') + '"' +
                       (gloss ? ' title="' + escapeHtml(gloss) + '"' : '') + '>' +
                       escapeHtml(seg.word) + '</span>';
            } else {
                out += escapeHtml(seg.word);
            }
        }
        return out;
    }

    /* ---------- Finish + survey redirect ---------- */

    var redirectingToSurvey = false;

    function finishAndRedirect(btn) {
        if (redirectingToSurvey) return;
        redirectingToSurvey = true;
        tearDownModuleIntervals();
        clearCheckpoint();
        window.location.href = '../../index.html';
    }

    /**
     * Forced-end handler. Fired when the moderator ends the session from the
     * admin panel — both the team SSE and the session SSE relay this. Routes
     * every connected client (paired teams AND solo players) to the same
     * survey/results destination as the natural Finish button. Idempotent
     * via the redirectingToSurvey guard inside finishAndRedirect.
     */
    function handleAdminFinish() {
        if (redirectingToSurvey) return;
        finishAndRedirect(null);
    }

    /* ---------- Init ---------- */

    var RESUMABLE_SCREENS = {
        'intro': 1, 'match1': 1, 'match2': 1,
        'spine': 1, 'fb_spine': 1,
        'tail-c': 1, 'tail-d': 1,
        'transition': 1, 'fb_intro': 1, 'final_hunt': 1
    };

    function resumeFromCheckpoint(saved) {
        if (!saved || !saved.screen) return false;
        if (!RESUMABLE_SCREENS[saved.screen]) return false;
        // Engine state first so the resumed screen renders with the correct
        // score / jokers / missed list.
        restoreEngineFromSnapshot(saved.engine || null);

        function go() {
            // Open SSE before showing the resumed screen so paired teams
            // see teammate locks / state immediately.
            openTeamSse();
            openSessionSse();
            var ci = (typeof saved.chapterIndex === 'number') ? saved.chapterIndex : -1;
            switch (saved.screen) {
                case 'intro':       showChapterIntro(ci); break;
                case 'match1':      showMatchingStage1(ci); break;
                case 'match2':      showMatchingStage2(ci); break;
                case 'spine':
                case 'fb_spine':    showSpinePassage(ci, saved.passageIndex >= 0 ? saved.passageIndex : 0); break;
                case 'tail-c':
                case 'tail-d':      showTail(ci, saved.tailIndex >= 0 ? saved.tailIndex : 0); break;
                case 'transition':  showInterChapterTransition(ci); break;
                case 'fb_intro':    showFinalBriefingIntro(ci); break;
                case 'final_hunt':  showFinalHunt(ci); break;
            }
        }

        // The team object (members, name) drives the team frame and the
        // paired-mode stage gate. Fetch it before showing the resumed
        // screen so the persistent frame and gate machinery have the data
        // they need; on failure we still show the screen — the team_state
        // SSE will fill the gaps.
        teamFetched = true;
        fetchTeam().then(function(t) {
            team = t || team;
            renderShell();
            go();
        }, function() {
            renderShell();
            go();
        });
        return true;
    }

    // Latest chapter we tried to theme. Visuals may not be loaded yet on
    // first call; we re-apply once it appears.
    var __whPendingChapterId = null;
    var __whPendingWaiting = false;
    function applyChapterVisuals(chapterId) {
        __whPendingChapterId = chapterId || '';
        if (window.WordHuntVisuals && window.WordHuntVisuals.applyChapterTheme) {
            try {
                var screen = contentArea ? contentArea.querySelector('.wh-screen') : null;
                window.WordHuntVisuals.applyChapterTheme(__whPendingChapterId, screen);
            } catch (e) { /* ignore */ }
            return;
        }
        // Visuals not loaded yet — poll briefly. Safe to call multiple times.
        if (!__whPendingWaiting) {
            __whPendingWaiting = true;
            var tries = 0;
            var iv = setInterval(function() {
                tries++;
                if (window.WordHuntVisuals && window.WordHuntVisuals.applyChapterTheme) {
                    clearInterval(iv);
                    __whPendingWaiting = false;
                    try {
                        var screen = contentArea ? contentArea.querySelector('.wh-screen') : null;
                        window.WordHuntVisuals.applyChapterTheme(__whPendingChapterId, screen);
                    } catch (e) {}
                } else if (tries > 40) {
                    clearInterval(iv);
                    __whPendingWaiting = false;
                }
            }, 80);
        }
    }

    function visualBurst(span) {
        if (window.WordHuntVisuals && window.WordHuntVisuals.tokenBurst) {
            try { window.WordHuntVisuals.tokenBurst(span); } catch (e) {}
        }
    }

    return function(config, area) {
        try {
            gameArea = area;
            document.body.classList.add('wh-active');
            wrapper = el('div', 'wh-game');
            gameArea.innerHTML = '';
            gameArea.appendChild(wrapper);
            wrapper.addEventListener('pointerdown', unlockAudio);
            engine = WordHuntEngine.create(config);
            renderShell();

            var saved = loadCheckpoint();
            if (saved && resumeFromCheckpoint(saved)) return;
            showBriefingScreen();
        } catch (err) {
            console.error('[WordHunt] Init error:', err);
            area.innerHTML = '<div style="padding:2rem;text-align:center;color:#b00">' +
                '<h3>Word Hunt failed to load</h3><p>' + (err && err.message ? err.message : err) + '</p></div>';
        }
    };
})();

// MODULE REGISTRATION (global scope)
if (typeof GameModules !== 'undefined') {
    GameModules['word_hunt'] = { init: WHGameInit };
}

// Self-start: game.js IIFE already ran, so we trigger init ourselves
if (typeof GAME_TYPE !== 'undefined' && GAME_TYPE === 'word_hunt') {
    var _wh_ga = document.getElementById('gameArea');
    if (_wh_ga && typeof WHGameInit === 'function') {
        WHGameInit(GAME_CONFIG, _wh_ga);
    }
}
