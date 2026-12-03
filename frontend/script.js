// ================================================================
// STUDYHUB – COMPLETE SCRIPT (ALL FEATURES + ALL 15 LANGUAGES)
// ================================================================

const STORAGE_KEY = 'studyHubData';

// ================================================================
// STUDYHUB AI — shared bridge to the provider configured by a
// developer in Admin > AI. The server resolves the validated key
// (app_settings over OPENAI_* env); only its status reaches clients.
// Every feature keeps its offline engine and falls back to it when
// no provider is configured or a provider call fails.
// ================================================================
const StudyHubAI = (function () {
    'use strict';
    var statusCache = null;          // { configured, model, source, hasKey }
    var statusFetchedAt = 0;

    function fetchJson(url, opts) {
        opts = opts || {};
        var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, opts.timeoutMs || 30000) : null;
        var p = fetch(url, {
            method: opts.method || 'GET',
            headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
            body: opts.body ? JSON.stringify(opts.body) : undefined,
            credentials: 'same-origin',
            signal: ctrl ? ctrl.signal : undefined
        }).then(function (r) {
            return r.text().then(function (t) {
                var data = null;
                try { data = t ? JSON.parse(t) : null; } catch (e) { data = null; }
                if (!r.ok) {
                    var msg = (data && (data.error || data.message)) || ('HTTP ' + r.status);
                    throw new Error(typeof msg === 'string' ? msg : 'HTTP ' + r.status);
                }
                return data;
            });
        });
        if (timer) p = p.finally(function () { clearTimeout(timer); });
        return p;
    }

    /** Provider status with a 60s cache; never throws (offline-safe). */
    function status(force) {
        if (!force && statusCache && Date.now() - statusFetchedAt < 60000) return Promise.resolve(statusCache);
        return fetchJson('/api/ai/config').then(function (d) {
            statusCache = (d && d.provider) || { configured: false };
            statusFetchedAt = Date.now();
            return statusCache;
        }).catch(function () {
            statusCache = { configured: false };
            statusFetchedAt = Date.now();
            return statusCache;
        });
    }

    /**
     * One-shot chat completion. Returns { text } or throws with a
     * human-readable message. jsonMode asks the provider for JSON output
     * (best effort; providers without response_format just get the prompt).
     */
    function chat(messages, opts) {
        opts = opts || {};
        return status().then(function (st) {
            if (!st.configured) throw new Error('no provider');
            var body = {
                messages: messages,
                temperature: typeof opts.temperature === 'number' ? opts.temperature : 0.4,
                max_tokens: opts.maxTokens || 600
            };
            if (opts.model) body.model = opts.model;
            if (opts.task) body.task = opts.task;
            if (opts.jsonMode) body.response_format = { type: 'json_object' };
            return fetchJson('/api/ai/chat/completions', { method: 'POST', body: body, timeoutMs: opts.timeoutMs || 45000 })
                .then(function (d) {
                    var text = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
                    if (!text) throw new Error('empty provider response');
                    return { text: text };
                });
        });
    }

    /** Parse a JSON object out of a model reply (tolerates fences/prose). */
    function parseJsonReply(text) {
        if (!text) return null;
        var m = text.match(/\{[\s\S]*\}/);
        if (!m) return null;
        try { return JSON.parse(m[0]); } catch (e) { return null; }
    }

    return { status: status, chat: chat, parseJsonReply: parseJsonReply };
})();

function getDefaultData() {
    return {
        files: [],
        habits: [],
        notices: [],
        notes: [],
        history: [],
        searches: [],
        lastReset: null,
        assignments: [],
        goals: [],
        flashcards: { decks: [] },
        readingList: [],
        sessions: [],
        pomodoroLogs: [],
        planner: {},
        journal: {},
        subjects: ['General', 'Math', 'Science', 'Language'],
        // ===== NEW FEATURE STORAGE =====
        priorityMatrix: {
            'urgent-important': [],
            'not-urgent-important': [],
            'urgent-not-important': [],
            'not-urgent-not-important': []
        },
        deepWorkLogs: [],
        blockerOn: false,
        trash: [],
        fileAnnotations: {},
        lists: [],
        plannerUndoStack: []
    };
}
function loadData() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const data = JSON.parse(raw);
            const def = getDefaultData();
            for (let key in def) {
                if (!(key in data)) data[key] = def[key];
            }
            return data;
        }
    } catch (e) { /* ignore */ }
    return getDefaultData();
}

function saveData(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function resetDailyIfNeeded(data) {
    const today = new Date().toISOString().slice(0, 10);
    if (data.lastReset !== today) {
        data.lastReset = today;
        saveData(data);
    }
}

function addActivity(data, type, description) {
    const now = new Date();
    data.history.push({
        type: type,
        description: description,
        date: now.toISOString().slice(0, 10),
        timestamp: now.getTime()
    });
    if (data.history.length > 500) data.history.splice(0, data.history.length - 500);
    saveData(data);
    return data;
}

// ================================================================
// AUTO-HIGHLIGHT THE CORRECT NAV LINK (regardless of HTML)
// ================================================================
function setActiveNavLink() {
    var path = window.location.pathname.split('/').pop() || 'index.html';
    if (path === '') path = 'index.html';

    var links = document.querySelectorAll('.nav-links a');
    if (!links.length) return;

    links.forEach(function(link) {
        link.classList.remove('active');
        var href = link.getAttribute('href');
        // Match exact file name; support both "notes.html" and "./notes.html"
        if (href === path || href === './' + path) {
            link.classList.add('active');
        }
    });
}

// ================================================================
// BURGER MENU
// ================================================================
function initBurger() {
    const btn = document.getElementById('burgerBtn');
    const links = document.querySelector('.nav-links');
    if (btn && links) {
        btn.addEventListener('click', function(e) {
            e.stopPropagation();
            links.classList.toggle('open');
        });
        links.querySelectorAll('a').forEach(function(link) {
            link.addEventListener('click', function() {
                links.classList.remove('open');
            });
        });
        document.addEventListener('click', function(e) {
            if (!e.target.closest('.nav-container')) {
                links.classList.remove('open');
            }
        });
    }
}

// ================================================================
// CLOCK
// ================================================================
let clockMode = 'digital';
let clockInterval = null;
let analogRafId = null;

function initClock() {
    const digital = document.getElementById('digitalClock');
    const analog = document.getElementById('analogClock');
    const toggle = document.getElementById('clockToggleBtn');
    const dateEl = document.getElementById('clockDate');

    if (!digital || !analog || !toggle) return;

    // --- DPI-aware canvas setup (runs once) ---
    const canvas = document.getElementById('analogCanvas');
    let ctx = null;
    let logicalSize = 120;
    if (canvas) {
        logicalSize = parseInt(canvas.getAttribute('width'), 10) || 120;
        const dpr = Math.min(window.devicePixelRatio || 1, 3); // cap at 3 for perf
        canvas.width = logicalSize * dpr;
        canvas.height = logicalSize * dpr;
        canvas.style.width = logicalSize + 'px';
        canvas.style.height = logicalSize + 'px';
        ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    digital.classList.add('active');
    analog.classList.remove('active');
    toggle.innerHTML = '<i class="ph ph-alarm" aria-hidden="true"></i> Switch to Analog';

    // ---------- ANALOG DRAW ----------
    function drawAnalog(now) {
        if (!ctx) return;
        const w = logicalSize;
        const hc = logicalSize;
        const cx = w / 2;
        const cy = hc / 2;
        const radius = w / 2 - 6;

        ctx.clearRect(0, 0, w, hc);

        // -- Face background (radial gradient) --
        const faceGrad = ctx.createRadialGradient(cx, cy - radius * 0.3, radius * 0.1, cx, cy, radius);
        faceGrad.addColorStop(0, 'rgba(15, 35, 55, 0.95)');
        faceGrad.addColorStop(0.7, 'rgba(6, 18, 30, 0.95)');
        faceGrad.addColorStop(1, 'rgba(2, 8, 14, 0.98)');
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = faceGrad;
        ctx.fill();

        // -- Outer bezel ring --
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, radius - 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // -- Inner rim glow --
        const glowGrad = ctx.createRadialGradient(cx, cy, radius * 0.75, cx, cy, radius);
        glowGrad.addColorStop(0, 'rgba(94, 234, 212, 0)');
        glowGrad.addColorStop(1, 'rgba(94, 234, 212, 0.15)');
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = glowGrad;
        ctx.fill();

        // -- 60 minute ticks (thin, muted) --
        for (let i = 0; i < 60; i++) {
            if (i % 5 === 0) continue;
            const angle = (i * 6 - 90) * Math.PI / 180;
            const outer = radius - 4;
            const inner = radius - 8;
            ctx.beginPath();
            ctx.moveTo(cx + outer * Math.cos(angle), cy + outer * Math.sin(angle));
            ctx.lineTo(cx + inner * Math.cos(angle), cy + inner * Math.sin(angle));
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
            ctx.lineWidth = 1;
            ctx.lineCap = 'round';
            ctx.stroke();
        }

        // -- 12 hour markers (bold, gradient) --
        for (let i = 0; i < 12; i++) {
            const angle = (i * 30 - 90) * Math.PI / 180;
            const outer = radius - 4;
            const inner = radius - 12;
            const x1 = cx + outer * Math.cos(angle);
            const y1 = cy + outer * Math.sin(angle);
            const x2 = cx + inner * Math.cos(angle);
            const y2 = cy + inner * Math.sin(angle);
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            const grad = ctx.createLinearGradient(x1, y1, x2, y2);
            grad.addColorStop(0, '#5eead4');
            grad.addColorStop(1, '#7dd3fc');
            ctx.strokeStyle = grad;
            ctx.lineWidth = 2.5;
            ctx.lineCap = 'round';
            ctx.stroke();
        }

        // -- Hour numerals (12 / 3 / 6 / 9) --
        ctx.font = 'bold ' + Math.round(radius * 0.22) + 'px Inter, sans-serif';
        ctx.fillStyle = 'rgba(238, 244, 251, 0.85)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        [12, 3, 6, 9].forEach(function (num) {
            const angle = (num * 30 - 90) * Math.PI / 180;
            const r = radius - 22;
            ctx.fillText(String(num), cx + r * Math.cos(angle), cy + r * Math.sin(angle));
        });

        // -- Compute angles (second hand uses ms for smooth sweep) --
        const sec = now.getSeconds();
        const ms  = now.getMilliseconds();
        const min = now.getMinutes() + sec / 60;
        const hr  = (now.getHours() % 12) + min / 60;

        const secAngle  = ((sec + ms / 1000) * 6 - 90) * Math.PI / 180;
        const minAngle  = (min * 6 - 90) * Math.PI / 180;
        const hourAngle = (hr * 30 - 90) * Math.PI / 180;

        // -- Hand drawing helper --
        function drawHand(angle, length, tailLength, color, width, glowColor) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(cx - tailLength * Math.cos(angle), cy - tailLength * Math.sin(angle));
            ctx.lineTo(cx + length * Math.cos(angle), cy + length * Math.sin(angle));
            ctx.lineCap = 'round';
            ctx.strokeStyle = color;
            ctx.lineWidth = width;
            if (glowColor) {
                ctx.shadowColor = glowColor;
                ctx.shadowBlur = 8;
            }
            ctx.stroke();
            ctx.restore();
        }

        // Hour hand — pink→purple gradient, thick
        const hourGrad = ctx.createLinearGradient(
            cx, cy,
            cx + radius * 0.5 * Math.cos(hourAngle),
            cy + radius * 0.5 * Math.sin(hourAngle)
        );
        hourGrad.addColorStop(0, '#f472b6');
        hourGrad.addColorStop(1, '#c084fc');
        drawHand(hourAngle, radius * 0.5, radius * 0.12, hourGrad, Math.max(3, radius * 0.07), 'rgba(244, 114, 182, 0.6)');

        // Minute hand — mint
        drawHand(minAngle, radius * 0.72, radius * 0.14, '#6ee7b7', Math.max(2, radius * 0.05), 'rgba(110, 231, 183, 0.5)');

        // Second hand — cyan, thin, extra glow
        drawHand(secAngle, radius * 0.85, radius * 0.2, '#5eead4', Math.max(1, radius * 0.018), 'rgba(94, 234, 212, 0.9)');

        // -- Center cap (three layers) --
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.07, 0, Math.PI * 2);
        ctx.fillStyle = '#c084fc';
        ctx.shadowColor = 'rgba(192, 132, 252, 0.8)';
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.035, 0, Math.PI * 2);
        ctx.fillStyle = '#0a1824';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.02, 0, Math.PI * 2);
        ctx.fillStyle = '#5eead4';
        ctx.fill();
    }

        // ---------- HIGH-LEVEL TICK ----------
    function updateClock() {
        const now = new Date();

        let h = now.getHours() % 12;
        if (h === 0) h = 12;                                  // 0 → 12 (midnight/noon)
        const ampm = now.getHours() < 12 ? 'AM' : 'PM';
        const m = String(now.getMinutes()).padStart(2, '0');
        const s = String(now.getSeconds()).padStart(2, '0');
        digital.textContent = h + ':' + m + ':' + s + ' ' + ampm;

        // Only redraw analog when it's visible — avoids wasted work in digital mode
        if (analog.classList.contains('active')) drawAnalog(now);

        if (dateEl) {
            dateEl.textContent = now.toLocaleDateString('en-US', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric'
            });
        }
    }

    // ---------- SMOOTH SECOND HAND LOOP ----------
    function analogLoop() {
        if (!analog.classList.contains('active')) {
            analogRafId = null;
            return;
        }
        drawAnalog(new Date());
        analogRafId = requestAnimationFrame(analogLoop);
    }

    function startAnalogLoop() {
        if (analogRafId === null) {
            analogRafId = requestAnimationFrame(analogLoop);
        }
    }

    function stopAnalogLoop() {
        if (analogRafId !== null) {
            cancelAnimationFrame(analogRafId);
            analogRafId = null;
        }
    }

    // First paint
    updateClock();
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = setInterval(updateClock, 1000);

    // ---------- TOGGLE ----------
    toggle.addEventListener('click', function () {
        if (clockMode === 'digital') {
            clockMode = 'analog';
            digital.classList.remove('active');
            analog.classList.add('active');
            this.innerHTML = '<i class="ph ph-clock" aria-hidden="true"></i> Switch to Digital';
            startAnalogLoop();
        } else {
            clockMode = 'digital';
            digital.classList.add('active');
            analog.classList.remove('active');
            this.innerHTML = '<i class="ph ph-alarm" aria-hidden="true"></i> Switch to Analog';
            stopAnalogLoop();
            updateClock();
        }
    });
}
// ================================================================
// 30-MINUTE SOFT MELODY REMINDER
// ================================================================
function playSoftMelody() {
    try {
        const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const notes = [523.25, 587.33, 659.25, 783.99, 880.00, 783.99, 659.25, 587.33];
        const durations = [0.3, 0.3, 0.3, 0.4, 0.4, 0.3, 0.3, 0.5];
        let time = audioCtx.currentTime + 0.1;

        notes.forEach((freq, index) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0, time);
            gain.gain.linearRampToValueAtTime(0.15, time + 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, time + durations[index] - 0.1);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(time);
            osc.stop(time + durations[index]);
            time += durations[index] + 0.1;
        });
    } catch (e) {
        // Silent fail if audio context is blocked
    }
}

function initMelodyTimer() {
    const key = 'studyHubStartTime';
    const interval = 30 * 60 * 1000; // 30 minutes
    let startTime = localStorage.getItem(key);
    const now = Date.now();

    if (!startTime) {
        startTime = now;
        localStorage.setItem(key, startTime);
    }

    const elapsed = now - parseInt(startTime, 10);

    if (elapsed >= interval) {
        playSoftMelody();
        localStorage.setItem(key, now);
    } else {
        const remaining = interval - elapsed;
        setTimeout(() => {
            playSoftMelody();
            localStorage.setItem(key, Date.now());
        }, remaining);
    }
}



/* ================================================================
   Translation engine removed — replaced by live Google Translate
   (eduhub-translate.js, navbar). This shim keeps every internal
   getTranslation() call site working with English strings.
   ================================================================ */
var __EH_EN = {
  no_notes:'No notes yet.', no_habits:'No habits yet. Add one above!',
  no_notices:'No notices pinned yet.', no_assignments:'No pending assignments.',
  no_history:'No history recorded yet.', no_files:'No files uploaded yet.',
  no_items:'No items.', notices_count:'notices', entries:'entries', entry:'entry',
  complete:'Complete', done:'Done', add:'Add', delete_all:'Delete All',
  show_keyboard:'Show Keyboard', hide_keyboard:'Hide Keyboard',
  focus_off:'Focus Off', focus_on:'Focus On',
  today:'Today', days:'days', notes:'Notes', habits:'Habits', notice:'Notice',
  files:'Files', assignments:'Assignments', planner:'Planner',
  flashcards:'Flashcards', reading:'Reading', today_word:'today',
  reset_confirm:'Reset? This cannot be undone.',
  quiz_next:'Next', quiz_results:'Results', quiz_score:'Score', quiz_review:'Review',
  quiz_source:'From your note', quiz_fill_blank:'Fill in the blank',
  quiz_cards_saved:'Wrong answers saved to your flashcards.', quiz_retry_missed:'Retry missed',
  ai_summary_empty:'Paste some text above to see a summary.',
  ai_summary_log:'Generated an AI summary',
  ai_empty_query:"Type what you're working on first.",
  ai_fallback:'Could you be more specific? Try mentioning a subject, task, or keyword.',
  ai_offline_note:'Offline summary (connect a provider key in Admin > AI for full AI summaries).',
  ai_error_note:'AI request failed: offline summary shown instead.',
  ai_quiz_empty:'Add at least 3 notes to generate a quiz.',
  ai_quiz_offline:'Offline quiz from your notes.',
  ai_fc_none:'No notes available. Add some notes first!',
  act_ai_recommend:'Asked AI for a recommendation: "{q}"',
  generate_quiz_btn:'Generate Quiz from Notes', clear_quiz_btn:'Clear Quiz',
  auto_flashcards_btn:'Auto-Generate from Notes',
  blocker_on:'Blocker On', blocker_off:'Blocker Off',
  trash_label:'Trash', switch_analog:'Switch to Analog', switch_digital:'Switch to Digital',
  ai_planner_title:'StudyHub AI Planner',
    ai_planner_desc:'Describe what you want — full daily routines now include wake-up, shower, meals, prayers (optional), sports, rest, wind-down and sleep around your study blocks. Try "make a full daily routine with prayers and gym" or "intense exam week, sleep at 11".',
  ai_planner_placeholder:'Type your request here...',
  generate_plan_btn:'Generate Plan',
  chip_auto:'Auto routine', chip_easy:'Easy', chip_exam:'Exam week', chip_weekend:'Weekend',
  chip_math_physics:'Math + Physics', chip_surprise:'Surprise', chip_3h:'3h today',
  reset_planner_btn:'Reset Planner'
};
function getTranslation(key) { return (__EH_EN && __EH_EN[key]) || key; }
function applyTranslations() { /* removed — live Google Translate handles page translation */ }
function initTranslations() { /* removed — see above */ }


// ================================================================
// DELETE HISTORY (bulk)
// ================================================================
function deleteAllHistory() {
    if (!confirm('Delete ALL history entries? This cannot be undone.')) return;
    var data = loadData();
    data.history = [];
    saveData(data);
    renderDashboard();
}

// ================================================================
// REMINDERS / NOTIFICATIONS
// ================================================================
function checkReminders(data) {
    if (!("Notification" in window) || Notification.permission === "denied") return;
    if (Notification.permission === "default") Notification.requestPermission();

    var today = new Date().toISOString().slice(0, 10);
    var tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

    data.assignments.filter(function(a) {
        return !a.completed && a.due === tomorrow;
    }).forEach(function(a) {
        if (a._notified) return;
        a._notified = true;
        saveData(data);
        new Notification('Assignment Due Tomorrow', {
            body: a.title + ' (' + a.subject + ')'
        });
    });

    data.flashcards.decks.forEach(function(deck) {
        deck.cards.filter(function(c) {
            return c.dueDate && c.dueDate <= today && !c._notified;
        }).forEach(function(c) {
            c._notified = true;
            saveData(data);
            new Notification('📝 Flashcard Review Due', {
                body: 'Deck: ' + deck.name + ' - "' + c.front + '"'
            });
        });
    });
}

// ================================================================
// DASHBOARD RENDER
// ================================================================
function renderDashboard() {
    const data = loadData();
    resetDailyIfNeeded(data);
   const today = new Date().toISOString().slice(0, 10);
var todayEl = document.getElementById('todayDate');
if (todayEl) todayEl.textContent = today;

    const todaySearches = data.searches.filter(function(s) { return s.date.startsWith(today); }).length;
    const todayFiles = data.files.filter(function(f) { return f.date && f.date.startsWith(today); }).length;
    const todayTasks = data.history.filter(function(h) { return h.date === today && h.type === 'habit_complete'; }).length;

  // ---- LONGEST streak — persisted across sessions ----
let longestStreak = data.longestStreak || 0;
if (data.habits.length > 0) {
    var allDates = new Set();
    data.habits.forEach(function(h) {
        (h.completedDates || []).forEach(function(d) { allDates.add(d); });
    });
    var sorted = Array.from(allDates).sort();
    if (sorted.length > 0) {
        var run = 1;
        if (run > longestStreak) longestStreak = run;
        for (var i = 1; i < sorted.length; i++) {
            var diff = (new Date(sorted[i]) - new Date(sorted[i - 1])) / 86400000;
            if (diff === 1) {
                run++;
                if (run > longestStreak) longestStreak = run;
            } else {
                run = 1;
            }
        }
    }
}
if (longestStreak > (data.longestStreak || 0)) {
    data.longestStreak = longestStreak;
    saveData(data);
}

// ---- CURRENT streak — count back from today ----
let currentStreak = 0;
if (data.habits.length > 0) {
    var todayStr = new Date().toISOString().slice(0, 10);
    var dateSet = new Set();
    data.habits.forEach(function(h) {
        (h.completedDates || []).forEach(function(d) { dateSet.add(d); });
    });
    var cur = new Date();
    if (!dateSet.has(todayStr)) cur.setDate(cur.getDate() - 1);
    while (dateSet.has(cur.toISOString().slice(0, 10))) {
        currentStreak++;
        cur.setDate(cur.getDate() - 1);
    }
}

document.getElementById('statSearches').textContent = todaySearches;
document.getElementById('statFiles').textContent = data.files.length;
document.getElementById('statTasks').textContent = todayTasks;
document.getElementById('statStreak').textContent = longestStreak;  // stat card shows longest

    // All History (rendered inside the history overlay)
    var allHist = data.history;
    var hc = document.getElementById('historyActivity');
    if (allHist.length === 0) {
        hc.innerHTML = '<p class="empty-state">' + getTranslation('no_history') + '</p>';
    } else {
        hc.innerHTML = allHist.slice().reverse().map(function(h) {
            return '<div class="activity-item"><span>' + escapeUserHtml(h.description) + '</span><span class="time">' + h.date + ' <button class="delete-item-btn" data-timestamp="' + h.timestamp + '">✕</button></span></div>';
        }).join('');
    }
    document.getElementById('historyCount').textContent = allHist.length + ' ' + getTranslation(allHist.length === 1 ? 'entry' : 'entries');

    // Upcoming Assignments
    var assignEl = document.getElementById('upcomingAssignments');
    if (assignEl) {
        var upcoming = data.assignments.filter(function(a) { return !a.completed; }).sort(function(a, b) {
            return new Date(a.due) - new Date(b.due);
        }).slice(0, 5);
        if (upcoming.length === 0) {
            assignEl.innerHTML = '<p class="empty-state">' + getTranslation('no_assignments') + '</p>';
        } else {
            assignEl.innerHTML = upcoming.map(function(a) {
                return '<div class="assignment-item priority-' + a.priority + '"><span>' + escapeUserHtml(a.title) + ' <span class="tags">' + (a.tags ? '#' + a.tags.map(escapeUserHtml).join(' #') : '') + '</span></span><span>' + a.due + '</span></div>';
            }).join('');
        }
    }

    // Journal
    var journalEl = document.getElementById('journalText');
    if (journalEl) {
        journalEl.value = data.journal[today] || '';
        var pastEl = document.getElementById('journalPast');
        if (pastEl) {
            var entries = Object.entries(data.journal).filter(function(entry) {
                return entry[0] !== today;
            }).sort().reverse().slice(0, 5);
            pastEl.innerHTML = entries.map(function(entry) {
                return '<div><span class="hl-cyan">' + entry[0] + ':</span> ' + entry[1].substring(0, 60) + (entry[1].length > 60 ? '...' : '') + '</div>';
            }).join('');
        }
    }

    // Pomodoro count
    var pomoCount = document.getElementById('pomoCount');
    if (pomoCount) {
        pomoCount.textContent = data.pomodoroLogs.filter(function(l) { return l.date === today; }).length;
    }

    // Attach delete listeners for history items
    document.querySelectorAll('#historyActivity .delete-item-btn').forEach(function(btn) {
        btn.addEventListener('click', function() {
            var ts = parseInt(this.dataset.timestamp);
            if (confirm('Delete this history entry?')) {
                var data = loadData();
                data.history = data.history.filter(function(h) { return h.timestamp !== ts; });
                saveData(data);
                renderDashboard();
            }
        });
    });

    checkReminders(data);
}

// ================================================================
// POMODORO
// ================================================================
function initPomodoro() {
    var display = document.getElementById('pomoDisplay');
    if (!display) return;

    var startBtn = document.getElementById('pomoStart');
    var stopBtn = document.getElementById('pomoStop');
    var resetBtn = document.getElementById('pomoReset');
    var taskSelect = document.getElementById('pomoTaskSelect');
    var durationInput = document.getElementById('pomoDuration');

    var pomoSeconds = 1500;
    var pomoRunning = false;
    var pomoTimer = null;
    var pomoTask = '';

    function updateDisplay() {
        var m = Math.floor(pomoSeconds / 60);
        var s = pomoSeconds % 60;
        display.textContent = String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }

    if (durationInput) {
        durationInput.addEventListener('change', function() {
            if (!pomoRunning) {
                var mins = parseInt(this.value) || 25;
                if (mins < 1) mins = 1;
                if (mins > 120) mins = 120;
                pomoSeconds = mins * 60;
                updateDisplay();
            }
        });
    }

    function resetTimer() {
        clearInterval(pomoTimer);
        pomoRunning = false;
        var mins = durationInput ? parseInt(durationInput.value) || 25 : 25;
        pomoSeconds = mins * 60;
        updateDisplay();
    }

    if (startBtn) {
        startBtn.addEventListener('click', function() {
            if (pomoRunning) return;
            pomoTask = taskSelect ? taskSelect.value : 'Study';
            pomoRunning = true;
            pomoTimer = setInterval(function() {
                pomoSeconds--;
                updateDisplay();
                if (pomoSeconds <= 0) {
                    clearInterval(pomoTimer);
                    pomoRunning = false;
                    var data = loadData();
                    data.pomodoroLogs.push({
                        date: new Date().toISOString().slice(0, 10),
                        task: pomoTask,
                        duration: durationInput ? parseInt(durationInput.value) || 25 : 25
                    });
                    addActivity(data, 'pomodoro', 'Completed Pomodoro: ' + pomoTask);
                    saveData(data);
                    renderDashboard();
                    new Notification('⏱️ Timer Complete!', {
                        body: 'Great focus on ' + pomoTask + '!'
                    });
                    resetTimer();
                }
            }, 1000);
        });
    }

    if (stopBtn) {
        stopBtn.addEventListener('click', function() {
            clearInterval(pomoTimer);
            pomoRunning = false;
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', resetTimer);
    }

    if (taskSelect) {
        var data = loadData();
        var options = '<option value="Study">Study</option>';
        data.habits.forEach(function(h) {
            options += '<option value="' + h.text + '">' + h.text + '</option>';
        });
        taskSelect.innerHTML = options;
    }

    resetTimer();
}



// ================================================================
// HABITS  (event-delegation — delete + complete work on every render)
// ================================================================
function setupHabits() {
    var input          = document.getElementById('habitInput');
    var addBtn         = document.getElementById('addHabitBtn');
    var list           = document.getElementById('habitList');
    var delBtn         = document.getElementById('deleteAllHabitsBtn');
    var streakDisplay  = document.getElementById('streakDisplay');

    if (!list) return;

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, function(c) {
            return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
        });
    }

    // ---------- RENDER ----------
    function renderHabits() {
        var data = loadData();

        if (data.habits.length === 0) {
            list.innerHTML = '<p class="empty-state">' + getTranslation('no_habits') + '</p>';
            updateStreak();
            return;
        }

        var today = new Date().toISOString().slice(0, 10);

        list.innerHTML = data.habits.map(function(h) {
            var done = h.completedDates && h.completedDates.includes(today);
            return '<div class="habit-item">' +
                       '<span class="habit-text">' + escapeHtml(h.text) + (done ? ' ✅' : '') + '</span>' +
                       '<div class="habit-actions">' +
                           '<button class="complete-btn ' + (done ? 'done' : '') + '" ' +
                                   'data-id="' + h.id + '" ' +
                                   'data-action="complete-habit" ' +
                                   'type="button">' +
                               (done ? getTranslation('done') : getTranslation('complete')) +
                           '</button>' +
                           '<button class="delete-item-btn" ' +
                                   'data-id="' + h.id + '" ' +
                                   'data-action="delete-habit" ' +
                                   'type="button" ' +
                                   'title="Delete habit">✕</button>' +
                       '</div>' +
                   '</div>';
        }).join('');

        updateStreak();
    }

 // ---------- STREAK (daily current + persisted longest) ----------
function updateStreak() {
    var data = loadData();

    // ---- Collect all unique completed dates across every habit ----
    var allDates = new Set();
    data.habits.forEach(function(h) {
        (h.completedDates || []).forEach(function(d) { allDates.add(d); });
    });

    // ---- CURRENT streak — count backwards from today ----
    // If today has no completion yet, start from yesterday (grace period
    // so you don't see 0 every morning before you've done anything).
    var today = new Date();
    var todayStr = today.toISOString().slice(0, 10);

    var cursor = new Date(today);
    if (!allDates.has(todayStr)) {
        cursor.setDate(cursor.getDate() - 1);
    }

    var currentStreak = 0;
    while (allDates.has(cursor.toISOString().slice(0, 10))) {
        currentStreak++;
        cursor.setDate(cursor.getDate() - 1);
    }

    // ---- LONGEST streak — scan the sorted date list ----
    var sorted = Array.from(allDates).sort();
    var longestStreak = 0;
    if (sorted.length > 0) {
        var run = 1;
        longestStreak = 1;
        for (var i = 1; i < sorted.length; i++) {
            var diff = (new Date(sorted[i]) - new Date(sorted[i - 1])) / 86400000;
            if (diff === 1) {
                run++;
                if (run > longestStreak) longestStreak = run;
            } else {
                run = 1;
            }
        }
    }

    // ---- Persist the longest streak so browser cache clearing can't lose it ----
    if (!data.longestStreak) data.longestStreak = 0;
    if (longestStreak > data.longestStreak) {
        data.longestStreak = longestStreak;
        saveData(data);
    }
    // If we have more recent history than what's persisted, use the larger one
    var recordedLongest = Math.max(longestStreak, data.longestStreak || 0);

    // ---- Update every streak display on the page ----
    // #streakDisplay is used on habits.html
    if (streakDisplay) streakDisplay.textContent = currentStreak;

    // Optional secondary slots if your HTML has them (safe no-ops otherwise)
    var longestEl = document.getElementById('longestStreakDisplay');
    if (longestEl) longestEl.textContent = recordedLongest;

    var currentEl = document.getElementById('currentStreakDisplay');
    if (currentEl) currentEl.textContent = currentStreak;

    // Dashboard stat (index.html): show the longest record
    var dashEl = document.getElementById('statStreak');
    if (dashEl) dashEl.textContent = recordedLongest;
}

    // ---------- ONE delegated listener on the container ----------
    if (!list.dataset.habitsHooked) {
        list.dataset.habitsHooked = '1';

        list.addEventListener('click', function(e) {
            var btn = e.target.closest('button[data-action]');
            if (!btn) return;

            var action = btn.dataset.action;
            var id     = btn.dataset.id;
            if (!id) return;

            e.preventDefault();
            e.stopPropagation();

            // ---------- COMPLETE ----------
            if (action === 'complete-habit') {
                var data = loadData();
                var habit = data.habits.find(function(h) { return h.id === id; });
                if (!habit) return;

                var today = new Date().toISOString().slice(0, 10);
                if (!habit.completedDates) habit.completedDates = [];

                if (!habit.completedDates.includes(today)) {
                    habit.completedDates.push(today);
                    if (typeof addActivity === 'function') {
                        addActivity(data, 'habit_complete', 'Completed habit: "' + habit.text + '"');
                    }
                    saveData(data);
                    renderHabits();
                    if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                        renderDashboard();
                    }
                }
                return;
            }

            // ---------- DELETE ----------
            if (action === 'delete-habit') {
                if (!confirm('Delete this habit? It will go to Trash for 24 hours.')) return;

                var d2 = loadData();
                var item = d2.habits.find(function(h) { return h.id === id; });
                if (!item) return;

                if (typeof pushToTrash === 'function') pushToTrash(d2, 'habit', item);
                d2.habits = d2.habits.filter(function(h) { return h.id !== id; });

                if (typeof addActivity === 'function') {
                    addActivity(d2, 'delete', 'Moved habit to trash');
                }
                saveData(d2);

                renderHabits();
                if (typeof updateTrashCount === 'function') updateTrashCount();
                if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                    renderDashboard();
                }
                return;
            }
        });
    }

    // ---------- ADD ----------
    if (addBtn && !addBtn.dataset.habitsHooked) {
        addBtn.dataset.habitsHooked = '1';
        addBtn.addEventListener('click', function() {
            var text = input.value.trim();
            if (!text) return;
            var data = loadData();
            data.habits.push({
                id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
                text: text,
                completedDates: []
            });
            if (typeof addActivity === 'function') {
                addActivity(data, 'habit_add', 'Created habit: "' + text + '"');
            }
            saveData(data);
            input.value = '';
            renderHabits();
            if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                renderDashboard();
            }
        });
    }

    if (input && !input.dataset.habitsHooked) {
        input.dataset.habitsHooked = '1';
        input.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                addBtn.click();
            }
        });
    }

    // ---------- DELETE ALL ----------
    if (delBtn && !delBtn.dataset.habitsHooked) {
        delBtn.dataset.habitsHooked = '1';
        delBtn.addEventListener('click', function() {
            if (!confirm('Move all habits to Trash? They will be recoverable for 24 hours.')) return;
            var data = loadData();
            data.habits.forEach(function(h) {
                if (typeof pushToTrash === 'function') pushToTrash(data, 'habit', h);
            });
            data.habits = [];
            if (typeof addActivity === 'function') {
                addActivity(data, 'delete', 'Moved all habits to trash');
            }
            saveData(data);
            renderHabits();
            if (typeof updateTrashCount === 'function') updateTrashCount();
            if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                renderDashboard();
            }
        });
    }

    renderHabits();
}

// ================================================================
// NOTICE — pinned announcements  (idempotent, safe to call twice)
// ================================================================
function setupNotice() {
    var input   = document.getElementById('noticeInput');
    var addBtn  = document.getElementById('addNoticeBtn');
    var list    = document.getElementById('noticeList');
    var delBtn  = document.getElementById('deleteAllNoticesBtn');
    var countEl = document.getElementById('noticeCount');

    if (!list) return;

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, function(c) {
            return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
        });
    }

    // ---------- RENDER ----------
    function renderNotices() {
        var data = loadData();

        if (data.notices.length === 0) {
            list.innerHTML = '<p class="empty-state">' + getTranslation('no_notices') + '</p>';
        } else {
            list.innerHTML = data.notices.map(function(n) {
                var dateStr = new Date(n.date).toLocaleDateString();
                return '<div class="notice-item">' +
                           '<span>' + escapeHtml(n.text) + '</span>' +
                           '<span class="time">' + dateStr +
                               ' <button class="delete-item-btn" type="button" ' +
                                       'data-id="' + n.id + '" data-action="delete-notice" ' +
                                       'title="Delete notice">✕</button>' +
                           '</span>' +
                       '</div>';
            }).join('');
        }

        if (countEl) countEl.textContent = data.notices.length + ' ' + getTranslation('notices_count');
    }

    // ---------- PIN ----------
    function pinNotice() {
        if (!input) return;
        var text = input.value.trim();
        if (!text) {
            input.style.borderColor = '#fca5a5';
            input.style.boxShadow = '0 0 0 3px rgba(252, 165, 165, 0.18)';
            input.focus();
            setTimeout(function () {
                input.style.borderColor = '';
                input.style.boxShadow = '';
            }, 1200);
            return;
        }
        var data = loadData();
        data.notices.push({
            id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
            text: text,
            date: new Date().toISOString()
        });
        if (typeof addActivity === 'function') {
            addActivity(data, 'notice_add', 'Added notice: "' + text + '"');
        }
        saveData(data);
        input.value = '';
        renderNotices();
        if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
            renderDashboard();
        }
    }

    // Expose globally so an inline onclick attribute also works
    window.__pinNotice = pinNotice;

    // ---------- ONE delegated listener on the list (delete) ----------
    if (!list.dataset.noticeHooked) {
        list.dataset.noticeHooked = '1';

        list.addEventListener('click', function(e) {
            var btn = e.target.closest('.delete-item-btn[data-action="delete-notice"]');
            if (!btn) return;

            e.preventDefault();
            e.stopPropagation();

            var id = btn.dataset.id;
            if (!id) return;
            if (!confirm('Delete this notice? It will go to Trash for 24 hours.')) return;

            var data = loadData();
            var item = data.notices.find(function(n) { return n.id === id; });
            if (!item) return;

            if (typeof pushToTrash === 'function') pushToTrash(data, 'notice', item);
            data.notices = data.notices.filter(function(n) { return n.id !== id; });

            if (typeof addActivity === 'function') addActivity(data, 'delete', 'Moved notice to trash');
            saveData(data);

            renderNotices();
            if (typeof updateTrashCount === 'function') updateTrashCount();
            if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                renderDashboard();
            }
        });
    }

    // ---------- PIN BUTTON ----------
    if (addBtn && !addBtn.dataset.noticePinHooked) {
        addBtn.dataset.noticePinHooked = '1';
        addBtn.addEventListener('click', function(e) {
            e.preventDefault();
            pinNotice();
        });
    }

    // ---------- ENTER KEY ----------
    if (input && !input.dataset.noticeInputHooked) {
        input.dataset.noticeInputHooked = '1';
        input.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                pinNotice();
            }
        });
    }

    // ---------- DELETE ALL ----------
    if (delBtn && !delBtn.dataset.noticeDelAllHooked) {
        delBtn.dataset.noticeDelAllHooked = '1';
        delBtn.addEventListener('click', function() {
            if (!confirm('Move all notices to Trash? They will be recoverable for 24 hours.')) return;
            var data = loadData();
            data.notices.forEach(function(n) {
                if (typeof pushToTrash === 'function') pushToTrash(data, 'notice', n);
            });
            data.notices = [];
            if (typeof addActivity === 'function') addActivity(data, 'delete', 'Moved all notices to trash');
            saveData(data);
            renderNotices();
            if (typeof updateTrashCount === 'function') updateTrashCount();
            if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                renderDashboard();
            }
        });
    }

    renderNotices();
}


// ================================================================
// NOTES  (event-delegation — delete works reliably on every render)
// ================================================================
function setupNotes() {
    var input  = document.getElementById('noteInput');
    var addBtn = document.getElementById('addNoteBtn');
    var list   = document.getElementById('noteList');
    var delBtn = document.getElementById('deleteAllNotesBtn');

    if (!list) return;

    // ---- Render ----
    function renderNotes() {
        var data = loadData();
        if (data.notes.length === 0) {
            list.innerHTML = '<p class="empty-state">' + getTranslation('no_notes') + '</p>';
            return;
        }
        list.innerHTML = data.notes.map(function(n) {
            var dateStr = new Date(n.date).toLocaleDateString();
            return '<div class="note-item">' +
                       '<span class="note-text">' + escapeNoteHtml(n.text) + '</span>' +
                       '<span class="time">' + dateStr +
                           ' <button class="delete-item-btn" data-id="' + n.id + '" ' +
                           'data-action="delete-note" type="button" title="Delete note">✕</button>' +
                       '</span>' +
                   '</div>';
        }).join('');
    }

    // Small HTML escape so user text can't break the DOM
    function escapeNoteHtml(s) {
        return String(s).replace(/[&<>"']/g, function(c) {
            return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
        });
    }

    // ---- ONE delegated listener on the container (survives re-renders) ----
    if (!list.dataset.notesHooked) {
        list.dataset.notesHooked = '1';

        list.addEventListener('click', function(e) {
            var btn = e.target.closest('.delete-item-btn[data-action="delete-note"]');
            if (!btn) return;

            e.preventDefault();
            e.stopPropagation();

            var id = btn.dataset.id;
            if (!id) return;

            if (!confirm('Delete this note? It will go to Trash for 24 hours.')) return;

            var data = loadData();
            var item = data.notes.find(function(n) { return n.id === id; });
            if (!item) return;

            // Soft-delete → Trash
            if (typeof pushToTrash === 'function') pushToTrash(data, 'note', item);
            data.notes = data.notes.filter(function(n) { return n.id !== id; });

            if (typeof addActivity === 'function') {
                addActivity(data, 'delete', 'Moved note to trash');
            }
            saveData(data);

            renderNotes();
            if (typeof updateTrashCount === 'function') updateTrashCount();
            if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                renderDashboard();
            }
        });
    }

    // ---- Add note ----
    if (addBtn && !addBtn.dataset.notesHooked) {
        addBtn.dataset.notesHooked = '1';
        addBtn.addEventListener('click', function() {
            var text = input.value.trim();
            var hasFiles = pendingFiles && pendingFiles.length > 0;
            if (!text && !hasFiles) return;
            var data = loadData();

            // Add inline text as a note
            if (text) {
                data.notes.push({
                    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
                    text: text,
                    date: new Date().toISOString()
                });
            }

            // Add each extracted file as a separate note
            if (hasFiles) {
                pendingFiles.forEach(function(f) {
                    data.notes.push({
                        id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
                        text: f.text,
                        date: new Date().toISOString(),
                        source: f.name
                    });
                });
                var logText = 'Imported ' + pendingFiles.length + ' file(s) as notes';
                if (typeof addActivity === 'function') addActivity(data, 'note_add', logText);
                pendingFiles = [];
                if (chipsContainer) chipsContainer.innerHTML = '';
            } else {
                if (typeof addActivity === 'function') addActivity(data, 'note_add', 'Added note: "' + text + '"');
            }

            saveData(data);
            if (input) input.value = '';
            renderNotes();
            if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                renderDashboard();
            }
        });
    }

    if (input && !input.dataset.notesHooked) {
        input.dataset.notesHooked = '1';
        input.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                addBtn.click();
            }
        });
    }

    // ---- Delete all notes ----
    if (delBtn && !delBtn.dataset.notesHooked) {
        delBtn.dataset.notesHooked = '1';
        delBtn.addEventListener('click', function() {
            if (!confirm('Move all notes to Trash? They will be recoverable for 24 hours.')) return;
            var data = loadData();
            data.notes.forEach(function(n) {
                if (typeof pushToTrash === 'function') pushToTrash(data, 'note', n);
            });
            data.notes = [];
            if (typeof addActivity === 'function') addActivity(data, 'delete', 'Moved all notes to trash');
            saveData(data);
            renderNotes();
            if (typeof updateTrashCount === 'function') updateTrashCount();
            if (document.getElementById('statTasks') && typeof renderDashboard === 'function') {
                renderDashboard();
            }
        });
    }

    // ---- File upload zone ----
    var uploadZone = document.getElementById('noteUploadArea');
    var fileInput = document.getElementById('noteFileInput');
    var browseBtn = document.getElementById('noteFileBrowse');
    var chipsContainer = document.getElementById('noteFileChips');
    var pendingFiles = []; // { name, text, size }

    if (uploadZone && fileInput) {
        // Click to browse
        if (browseBtn) browseBtn.addEventListener('click', function(e) {
            e.preventDefault();
            fileInput.click();
        });
        uploadZone.addEventListener('click', function(e) {
            if (e.target === browseBtn || browseBtn && browseBtn.contains(e.target)) return;
            fileInput.click();
        });

        // Drag and drop
        uploadZone.addEventListener('dragover', function(e) {
            e.preventDefault();
            uploadZone.classList.add('drag-over');
        });
        uploadZone.addEventListener('dragleave', function() {
            uploadZone.classList.remove('drag-over');
        });
        uploadZone.addEventListener('drop', function(e) {
            e.preventDefault();
            uploadZone.classList.remove('drag-over');
            handleFiles(e.dataTransfer.files);
        });

        // File input change
        fileInput.addEventListener('change', function() {
            handleFiles(fileInput.files);
            fileInput.value = '';
        });
    }

    function handleFiles(fileList) {
        if (!fileList || !fileList.length) return;
        Array.from(fileList).forEach(function(file) {
            var ext = file.name.split('.').pop().toLowerCase();
            if (!['txt', 'md', 'pdf'].includes(ext)) {
                alert('Unsupported file type: .' + ext + '. Only TXT, MD, PDF are supported.');
                return;
            }
            // Show chip with extracting state
            var chipId = 'chip-' + Date.now().toString(36) + Math.random().toString(36).substr(2, 4);
            addFileChip(chipId, file.name, file.size, true);

            if (ext === 'pdf') {
                extractPdfText(file, function(text) {
                    onFileExtracted(chipId, file.name, file.size, text);
                });
            } else {
                extractPlainText(file, function(text) {
                    onFileExtracted(chipId, file.name, file.size, text);
                });
            }
        });
    }

    function addFileChip(chipId, name, size, extracting) {
        if (!chipsContainer) return;
        var chip = document.createElement('div');
        chip.className = 'file-chip';
        chip.id = chipId;
        var sizeStr = size < 1024 ? size + ' B' : size < 1048576 ? (size / 1024).toFixed(1) + ' KB' : (size / 1048576).toFixed(1) + ' MB';
        chip.innerHTML = '<i class="ph ph-file-text" aria-hidden="true"></i>' +
            '<span class="file-chip-name">' + escapeHtml(name) + '</span>' +
            '<span class="file-chip-size">' + sizeStr + '</span>' +
            (extracting ? '<span class="extracting">extracting...</span>' : '') +
            '<button class="file-chip-remove" data-chip="' + chipId + '" title="Remove">&times;</button>';
        chipsContainer.appendChild(chip);

        chip.querySelector('.file-chip-remove').addEventListener('click', function() {
            pendingFiles = pendingFiles.filter(function(f) { return f.chipId !== chipId; });
            chip.remove();
        });
    }

    function onFileExtracted(chipId, name, size, text) {
        if (!text || !text.trim()) {
            var chip = document.getElementById(chipId);
            if (chip) {
                var extractingEl = chip.querySelector('.extracting');
                if (extractingEl) extractingEl.textContent = 'no text found';
            }
            return;
        }
        pendingFiles.push({ chipId: chipId, name: name, size: size, text: text.trim() });
        var chip = document.getElementById(chipId);
        if (chip) {
            var extractingEl = chip.querySelector('.extracting');
            if (extractingEl) extractingEl.remove();
        }
    }

    function extractPlainText(file, callback) {
        var reader = new FileReader();
        reader.onload = function(e) { callback(e.target.result || ''); };
        reader.onerror = function() { callback(''); };
        reader.readAsText(file);
    }

    function extractPdfText(file, callback) {
        // Use pdf.js if available, otherwise fall back to reading as text
        if (typeof pdfjsLib !== 'undefined') {
            var reader = new FileReader();
            reader.onload = function(e) {
                var typedarray = new Uint8Array(e.target.result);
                pdfjsLib.getDocument(typedarray).promise.then(function(pdf) {
                    var texts = [];
                    var pending = pdf.numPages;
                    for (var i = 1; i <= pdf.numPages; i++) {
                        pdf.getPage(i).then(function(page) {
                            page.getTextContent().then(function(content) {
                                texts.push(content.items.map(function(item) { return item.str; }).join(' '));
                                pending--;
                                if (pending === 0) callback(texts.join('\n\n'));
                            });
                        });
                    }
                }).catch(function() { callback(''); });
            };
            reader.readAsArrayBuffer(file);
        } else {
            // Fallback: read as text (won't work for binary PDFs but won't crash)
            extractPlainText(file, callback);
        }
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, function(c) {
            return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
        });
    }

    renderNotes();
}

// ================================================================
// SEARCH
// ================================================================
function setupSearch() {
    var input = document.getElementById('searchInput');
    var btn = document.getElementById('searchBtn');
    var suggestionsList = document.getElementById('suggestionsList');
    var keyboardToggle = document.getElementById('keyboardToggle');
    var keyboardContainer = document.getElementById('keyboardContainer');

    if (!input || !btn) return;

    function updateSuggestions(query) {
        var data = loadData();
        var matches = data.searches
            .map(function(s) { return s.query; })
            .filter(function(q, i, self) { return self.indexOf(q) === i; })
            .filter(function(q) { return q.toLowerCase().includes(query.toLowerCase()); })
            .slice(0, 8);

        if (query.length === 0 || matches.length === 0) {
            suggestionsList.classList.remove('active');
            return;
        }

        suggestionsList.innerHTML = matches.map(function(q) {
            return '<div class="suggestion-item" data-query="' + q + '">' + q + '</div>';
        }).join('');
        suggestionsList.classList.add('active');

        suggestionsList.querySelectorAll('.suggestion-item').forEach(function(el) {
            el.addEventListener('click', function() {
                var val = this.dataset.query;
                input.value = val;
                suggestionsList.classList.remove('active');
                performSearch(val);
            });
        });
    }

    input.addEventListener('input', function() {
        updateSuggestions(this.value);
    });

    input.addEventListener('blur', function() {
        setTimeout(function() { suggestionsList.classList.remove('active'); }, 200);
    });

    function performSearch(query) {
        if (!query) return;
        var data = loadData();
        data.searches.push({ query: query, date: new Date().toISOString() });
        addActivity(data, 'search', 'Searched: "' + query + '"');
        saveData(data);
        window.open('https://www.google.com/search?q=' + encodeURIComponent(query), '_blank');
        input.value = '';
        suggestionsList.classList.remove('active');
        if (document.getElementById('statSearches')) renderDashboard();
    }

    btn.addEventListener('click', function() {
        performSearch(input.value.trim());
    });

    input.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            performSearch(input.value.trim());
        }
    });

        if (keyboardToggle && keyboardContainer) {
        keyboardToggle.addEventListener('click', function() {
            keyboardContainer.classList.toggle('active');
            this.textContent = keyboardContainer.classList.contains('active') ? getTranslation('hide_keyboard') : getTranslation('show_keyboard');
        });

        // ============ KEYBOARD LAYOUTS ============
        var LETTER_ROWS = [
            ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Backspace'],
            ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
            ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
            ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '?'],
            ['Space']
        ];

        var SYMBOL_ROWS = [
            ['!', '@', '#', '$', '%', '^', '&', '*', '(', ')', 'Backspace'],
            ['-', '_', '=', '+', '[', ']', '{', '}', '\\', '|'],
            [';', ':', "'", '"', '<', '>', '/', '~', '`'],
            ['€', '£', '¥', '©', '®', '™', '°', '·', '•', '…'],
            ['Space']
        ];

        var layoutMode = 'letters';   // 'letters' | 'symbols'

        function renderKeyboard() {
            keyboardContainer.innerHTML = '';
            var rows = (layoutMode === 'letters') ? LETTER_ROWS : SYMBOL_ROWS;

            rows.forEach(function(rowKeys) {
                var rowDiv = document.createElement('div');
                rowDiv.className = 'keyboard-row';
                rowKeys.forEach(function(key) {
                    var btn = document.createElement('button');
                    btn.className = 'key-btn';
                    if (key === 'Backspace' || key === 'Space') btn.classList.add('special');
                    if (key === 'Space') btn.classList.add('space');
                    btn.textContent = key === 'Space' ? '␣' : key;
                    btn.dataset.key = key;
                    rowDiv.appendChild(btn);
                });
                keyboardContainer.appendChild(rowDiv);
            });

            // Bottom row: layout toggle (like Android's "?123 / ABC" key)
            var toggleRow = document.createElement('div');
            toggleRow.className = 'keyboard-row';

            var layoutBtn = document.createElement('button');
            layoutBtn.className = 'key-btn special keyboard-layout-toggle';
            layoutBtn.type = 'button';
            layoutBtn.dataset.action = 'toggle-layout';
            layoutBtn.textContent = (layoutMode === 'letters') ? '?123' : 'ABC';
            layoutBtn.title = (layoutMode === 'letters') ? 'Switch to symbols' : 'Switch to letters';
            layoutBtn.style.cssText = 'background:rgba(192,132,252,0.15);border-color:rgba(192,132,252,0.45);color:#c084fc;font-weight:700;min-width:4rem;';

            toggleRow.appendChild(layoutBtn);
            keyboardContainer.appendChild(toggleRow);
        }

        renderKeyboard();

        keyboardContainer.addEventListener('click', function(e) {
            var target = e.target.closest('.key-btn');
            if (!target) return;

            // Layout toggle handled first
            if (target.dataset.action === 'toggle-layout') {
                layoutMode = (layoutMode === 'letters') ? 'symbols' : 'letters';
                renderKeyboard();
                return;
            }

            // Normal key press
            var key = target.dataset.key;
            var inp = document.getElementById('searchInput');
            if (!inp) return;

            if (key === 'Backspace') {
                inp.value = inp.value.slice(0, -1);
            } else if (key === 'Space') {
                inp.value += ' ';
            } else {
                inp.value += key;
            }
            inp.dispatchEvent(new Event('input'));
            inp.focus();
        });
    }
}


// ================================================================
// ASSIGNMENTS v2 — professional assignment tracker
//   • Add / edit / complete / delete (delete → Trash, restorable)
//   • "Delete forever" option (permanent, with confirm)
//   • Filters: All · Pending · Done · overdue highlighting
//   • Days-left badges · counts · clear-completed → Trash
//   • Dashboard "upcoming" list stays in sync
// ================================================================
function setupAssignments() {
    var form = document.getElementById('assignmentForm');
    if (!form) return;

    if (!document.getElementById('asV2Styles')) {
        var stl = document.createElement('style');
        stl.id = 'asV2Styles';
        stl.textContent =
            '.as-toolbar{display:flex;gap:.45rem;flex-wrap:wrap;align-items:center;margin-bottom:.9rem}' +
            '.as-filter{background:var(--surface-2,rgba(148,163,184,.06));border:1px solid var(--line,#2a3648);color:var(--muted,#8d9aa9);border-radius:999px;padding:.32rem .85rem;font:600 12px var(--font,sans-serif);cursor:pointer;transition:all .15s}' +
            '.as-filter b{color:var(--ink,#edf2f7)}' +
            '.as-filter:hover{border-color:var(--accent,#3fd2b0);color:var(--accent,#3fd2b0)}' +
            '.as-filter.on{background:var(--accent-soft,rgba(63,210,176,.12));border-color:var(--accent,#3fd2b0);color:var(--accent,#3fd2b0)}' +
            '.as-mini{margin-left:auto;background:transparent;border:1px dashed var(--line,#2a3648);color:var(--muted,#8d9aa9);border-radius:8px;padding:.3rem .7rem;font:600 11.5px var(--font,sans-serif);cursor:pointer}' +
            '.as-mini:hover{border-color:var(--warn,#f0b46a);color:var(--warn,#f0b46a)}' +
            '.as-overdue-pill{background:rgba(252,165,165,.12);border:1px solid rgba(252,165,165,.4);color:#fca5a5;border-radius:999px;padding:.3rem .8rem;font:700 12px var(--font,sans-serif)}' +
            '.assignment-item{display:flex;align-items:center;justify-content:space-between;gap:.7rem;flex-wrap:wrap;padding:.7rem .8rem;border-radius:12px;border:1px solid var(--line,rgba(148,163,184,.15));background:var(--surface-2,rgba(148,163,184,.04));margin-bottom:.55rem}' +
            '.as-main{display:flex;align-items:center;gap:.55rem;min-width:0;flex-wrap:wrap}' +
            '.as-check{display:flex;align-items:center;cursor:pointer}' +
            '.as-check input{accent-color:var(--accent,#3fd2b0);width:16px;height:16px;cursor:pointer}' +
            '.as-title{font:600 14px var(--font,sans-serif);color:var(--ink,#edf2f7)}' +
            '.as-completed .as-title{opacity:.55;text-decoration:line-through}' +
            '.as-editing{border-color:var(--accent,#3fd2b0)!important;box-shadow:0 0 0 2px var(--accent-soft,rgba(63,210,176,.15))}' +
            '.as-due{font:700 11px var(--font,sans-serif);border-radius:999px;padding:.14rem .55rem;border:1px solid var(--line,rgba(148,163,184,.25));color:var(--muted,#8d9aa9);white-space:nowrap}' +
            '.as-due.as-overdue{background:rgba(252,165,165,.12);border-color:rgba(252,165,165,.45);color:#fca5a5}' +
            '.as-due.as-today{background:rgba(240,180,106,.12);border-color:rgba(240,180,106,.45);color:var(--warn,#f0b46a)}' +
            '.as-due.as-soon{background:rgba(240,180,106,.08);border-color:rgba(240,180,106,.3);color:var(--warn,#f0b46a)}' +
            '.as-due.as-done{background:rgba(99,230,190,.1);border-color:rgba(99,230,190,.35);color:#6ee7b7}' +
            '.as-actions{display:flex;gap:.4rem;align-items:center;flex-wrap:wrap}' +
            '.as-forever{background:transparent;border:1px solid transparent;color:var(--faint,#7a8a9e);border-radius:8px;padding:.35rem .5rem;font:600 11px var(--font,sans-serif);cursor:pointer;transition:all .15s}' +
            '.as-forever:hover{color:var(--danger,#f0938c);border-color:rgba(240,147,140,.35)}';
        document.head.appendChild(stl);
    }
    var list = document.getElementById('assignmentList');
    var editingId = null, filter = 'all';

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
    function todayStr() { return new Date().toISOString().slice(0, 10); }
    function daysUntil(due) {
        var d = new Date(due + 'T23:59:59'), now = new Date();
        return Math.ceil((d - now) / 86400000);
    }
    function dueBadge(a) {
        var n = daysUntil(a.due);
        if (a.completed) return '<span class="as-due as-done">Done</span>';
        if (n < 0) return '<span class="as-due as-overdue">Overdue ' + Math.abs(n) + 'd</span>';
        if (n === 0) return '<span class="as-due as-today">Due today</span>';
        if (n === 1) return '<span class="as-due as-soon">Due tomorrow</span>';
        if (n <= 3) return '<span class="as-due as-soon">' + n + ' days left</span>';
        return '<span class="as-due">' + a.due + '</span>';
    }

    function renderAssignments() {
        var data = loadData();
        data.assignments = data.assignments || [];
        if (editingId && !data.assignments.some(function (a) { return a.id === editingId; })) editingId = null;

        var all = data.assignments.slice().sort(function (a, b) {
            if (a.completed !== b.completed) return a.completed ? 1 : -1;
            return new Date(a.due) - new Date(b.due);
        });
        var shown = all.filter(function (a) {
            if (filter === 'pending') return !a.completed;
            if (filter === 'done') return a.completed;
            return true;
        });

        var pending = all.filter(function (a) { return !a.completed; }).length;
        var overdue = all.filter(function (a) { return !a.completed && daysUntil(a.due) < 0; }).length;

        /* toolbar */
        var toolbar = '<div class="as-toolbar">' +
            '<button class="as-filter' + (filter === 'all' ? ' on' : '') + '" data-filter="all">All <b>' + all.length + '</b></button>' +
            '<button class="as-filter' + (filter === 'pending' ? ' on' : '') + '" data-filter="pending">Pending <b>' + pending + '</b></button>' +
            '<button class="as-filter' + (filter === 'done' ? ' on' : '') + '" data-filter="done">Done <b>' + (all.length - pending) + '</b></button>' +
            (overdue ? '<span class="as-overdue-pill">⚠ ' + overdue + ' overdue</span>' : '') +
            (pending ? '<button id="asClearDone" class="as-mini">Clear completed → Trash</button>' : '') +
            '</div>';

        if (!shown.length) {
            list.innerHTML = toolbar + '<p class="empty-state">' + (filter === 'all' ? getTranslation('no_assignments') : 'Nothing here — switch the filter.') + '</p>';
        } else {
            list.innerHTML = toolbar + shown.map(function (a) {
                var tags = (a.tags && a.tags.length) ? '<span class="tags">#' + esc(a.subject) + a.tags.map(function (t) { return ' #' + esc(t); }).join('') + '</span>'
                    : '<span class="tags">#' + esc(a.subject) + '</span>';
                return '<div class="assignment-item priority-' + esc(a.priority) + (a.completed ? ' as-completed' : '') + (editingId === a.id ? ' as-editing' : '') + '">' +
                    '<div class="as-main">' +
                        '<label class="as-check"><input type="checkbox" data-toggle="' + a.id + '"' + (a.completed ? ' checked' : '') + '></label>' +
                        '<span class="as-title">' + esc(a.title) + (a.completed ? ' <i class="ph ph-check-circle" aria-hidden="true"></i>' : '') + '</span>' +
                        tags + dueBadge(a) +
                    '</div>' +
                    '<div class="as-actions">' +
                        '<button class="btn-primary-sm" data-edit="' + a.id + '">✎ Edit</button>' +
                        '<button class="btn-danger-sm" data-del="' + a.id + '">🗑 Trash</button>' +
                        '<button class="as-forever" data-purge="' + a.id + '" title="Delete permanently">⌫ Forever</button>' +
                    '</div>' +
                '</div>';
            }).join('');
        }

        /* delegated events (survive every re-render) */
        if (!list.dataset.asHooked) {
            list.dataset.asHooked = '1';
            list.addEventListener('click', function (e) {
                var t = e.target;
                var f = t.closest('[data-filter]');
                if (f) { filter = f.dataset.filter; renderAssignments(); return; }
                var cd = t.closest('#asClearDone');
                if (cd) {
                    var d1 = loadData();
                    var done = d1.assignments.filter(function (a) { return a.completed; });
                    if (!done.length) return;
                    if (!confirm('Move ' + done.length + ' completed assignment(s) to the Trash?')) return;
                    done.forEach(function (a) { if (typeof pushToTrash === 'function') pushToTrash(d1, 'assignment', a, a.title); });
                    d1.assignments = d1.assignments.filter(function (a) { return !a.completed; });
                    if (typeof addActivity === 'function') addActivity(d1, 'assignment', 'Moved ' + done.length + ' completed assignment(s) to Trash');
                    saveData(d1); updateTrashCount(); renderAssignments();
                    if (typeof renderDashboard === 'function' && document.getElementById('upcomingAssignments')) renderDashboard();
                    if (typeof window.__ehToast === 'function') window.__ehToast(done.length + ' assignment(s) moved to Trash');
                    return;
                }
                var ed = t.closest('[data-edit]');
                if (ed) {
                    var d2 = loadData();
                    var a2 = d2.assignments.find(function (x) { return x.id === ed.dataset.edit; });
                    if (!a2) return;
                    editingId = (editingId === a2.id) ? null : a2.id;
                    if (editingId) {
                        document.getElementById('assignTitle').value = a2.title;
                        document.getElementById('assignSubject').value = a2.subject;
                        document.getElementById('assignDue').value = a2.due;
                        document.getElementById('assignPriority').value = a2.priority || 'medium';
                        document.getElementById('assignTags').value = (a2.tags || []).join(', ');
                        var sub = form.querySelector('button[type=submit]');
                        if (sub) sub.textContent = '💾 Update';
                        if (document.getElementById('assignTitle').scrollIntoView) document.getElementById('assignTitle').scrollIntoView({ behavior: 'smooth', block: 'center' });
                    } else {
                        form.reset();
                        var sub2 = form.querySelector('button[type=submit]');
                        if (sub2) sub2.textContent = '➕ Add';
                    }
                    renderAssignments();
                    return;
                }
                var del = t.closest('[data-del]');
                if (del) {
                    var d3 = loadData();
                    var a3 = d3.assignments.find(function (x) { return x.id === del.dataset.del; });
                    if (!a3) return;
                    if (!confirm('Move "' + a3.title + '" to the Trash?')) return;
                    if (typeof pushToTrash === 'function') pushToTrash(d3, 'assignment', a3, a3.title);
                    d3.assignments = d3.assignments.filter(function (x) { return x.id !== a3.id; });
                    if (typeof addActivity === 'function') addActivity(d3, 'delete', 'Moved assignment "' + a3.title + '" to Trash');
                    saveData(d3); updateTrashCount(); renderAssignments();
                    if (typeof renderDashboard === 'function' && document.getElementById('upcomingAssignments')) renderDashboard();
                    if (typeof window.__ehToast === 'function') window.__ehToast('Assignment moved to Trash');
                    return;
                }
                var pur = t.closest('[data-purge]');
                if (pur) {
                    var d4 = loadData();
                    var a4 = d4.assignments.find(function (x) { return x.id === pur.dataset.purge; });
                    if (!a4) return;
                    if (!confirm('Permanently delete "' + a4.title + '"?\nThis cannot be undone.')) return;
                    window.__TRASH_BYPASS__ = true;
                    try {
                        d4.assignments = d4.assignments.filter(function (x) { return x.id !== a4.id; });
                        if (typeof addActivity === 'function') addActivity(d4, 'delete', 'Permanently deleted assignment "' + a4.title + '"');
                        saveData(d4);
                    } finally { window.__TRASH_BYPASS__ = false; }
                    renderAssignments();
                    if (typeof renderDashboard === 'function' && document.getElementById('upcomingAssignments')) renderDashboard();
                    return;
                }
            });
            list.addEventListener('change', function (e) {
                var tg = e.target.closest('[data-toggle]');
                if (!tg) return;
                var d5 = loadData();
                var a5 = d5.assignments.find(function (x) { return x.id === tg.dataset.toggle; });
                if (!a5) return;
                a5.completed = tg.checked;
                if (typeof addActivity === 'function') addActivity(d5, 'assignment', (a5.completed ? 'Completed' : 'Reopened') + ' assignment "' + a5.title + '"');
                saveData(d5); renderAssignments();
                if (typeof renderDashboard === 'function' && document.getElementById('upcomingAssignments')) renderDashboard();
            });
        }

        if (!form.dataset.asFormHooked) {
            form.dataset.asFormHooked = '1';
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                var title = document.getElementById('assignTitle').value.trim();
                var subject = document.getElementById('assignSubject').value;
                var due = document.getElementById('assignDue').value;
                var priority = document.getElementById('assignPriority').value;
                var tags = document.getElementById('assignTags').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
                if (!title || !due) return;
                var data = loadData();
                if (editingId) {
                    var a = data.assignments.find(function (x) { return x.id === editingId; });
                    if (a) { a.title = title; a.subject = subject; a.due = due; a.priority = priority; a.tags = tags; }
                    editingId = null;
                    var sub = form.querySelector('button[type=submit]');
                    if (sub) sub.textContent = '➕ Add';
                    if (typeof addActivity === 'function') addActivity(data, 'assignment_add', 'Updated assignment: "' + title + '"');
                } else {
                    data.assignments.push({
                        id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
                        title: title, subject: subject, due: due, priority: priority, tags: tags,
                        completed: false, createdAt: new Date().toISOString()
                    });
                    if (typeof addActivity === 'function') addActivity(data, 'assignment_add', 'Added assignment: "' + title + '"');
                }
                saveData(data);
                renderAssignments();
                form.reset();
                if (typeof renderDashboard === 'function' && document.getElementById('upcomingAssignments')) renderDashboard();
            });
        }
    }

    /* populate subject select from the user's subjects (keep selection) */
    function fillSubjects() {
        var sel = document.getElementById('assignSubject');
        if (!sel) return;
        var subs = loadData().subjects || ['General'];
        var cur = sel.value;
        sel.innerHTML = subs.map(function (s) {
            return '<option value="' + String(s).replace(/"/g, '&quot;') + '">' + String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) + '</option>';
        }).join('');
        if (cur && subs.indexOf(cur) !== -1) sel.value = cur;
    }
    fillSubjects();

    window.renderAssignments = renderAssignments;
    renderAssignments();
}


// ================================================================
// PLANNER + AI PLANNER v6 — one unified block (replaces the old
// "PLANNER" section, the old "AI PLANNER v4.5" IIFE and the old
// "RESET PLANNER" IIFE all at once)
//   • Weekly grid 5:00–23:00 · click to edit · right-click to clear
//   • Clearing a cell / resetting / replacing → items go to TRASH
//   • Realistic, HUMAN offline schedule engine (not a robotic grid):
//       – life layer (wake → shower → breakfast → … → sleep) that
//         respects wake/sleep, prayers & sports settings
//       – humanized days: weekend lie-ins + brunch, Friday Jumu'ah,
//         walks / chai / family / hobby / friends blocks, nap or rest,
//         flavored wind-downs — seeded per day, so no two days look
//         copy-pasted, while the same inputs rebuild the same plan
//       – NO study before wake or after wind-down
//       – hardest subjects early (circadian deep-work logic)
//       – 2-hour blocks for hard subjects, 1h for light ones
//       – ☕ real breaks (walk / chai / music) after 2 consecutive hours
//       – daily subject rotation, no accidental cramming
//   • 🔥 Intense / ⚖️ Balanced / 🌿 Relaxed are NOTICEABLY different:
//       hours per day, block length, activity flavor, break style,
//       how much "life" surrounds the study, and the summary text
//   • Natural-language parsing: modes (easy/balanced/intense/exam),
//     scopes (today/tomorrow/weekend/weekdays/specific day),
//     "3 hours today", per-subject time bias ("math in the morning"),
//     "surprise me", wake/sleep times, prayers/sports on/off
//   • TEST-PREVIEW gate → Apply (merge) / Replace (old plan → Trash)
//   • Provider-AI path with strict JSON contract, offline fallback
// ================================================================
function setupPlanner() {
    var grid = document.getElementById('plannerGrid');
    if (!grid) return;

    /* ---------------- constants ---------------- */
    var ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    var ALL_HOURS = (function () { var a = []; for (var h = 5; h <= 23; h++) a.push(h + ':00'); return a; })();
    var DAY_NAMES = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun',
        monday: 'Mon', tuesday: 'Tue', wednesday: 'Wed', thursday: 'Thu', friday: 'Fri', saturday: 'Sat', sunday: 'Sun' };

    var LIFE = {
        wake:    { i: '⏰', c: '#7dd3fc' }, shower: { i: '🚿', c: '#7fb3d9' },
        breakfast:{ i: '🍳', c: '#f0b46a' }, lunch:  { i: '🍽️', c: '#f0b46a' },
        rest:    { i: '😌', c: '#a78bfa' }, prayer: { i: '🕌', c: '#5fd6a4' },
        sports:  { i: '🏃', c: '#f472b6' }, dinner: { i: '🍽️', c: '#f0b46a' },
        wind:    { i: '🛏️', c: '#8d9aa9' }, sleep:  { i: '😴', c: '#5a6b7d' },
        break_:  { i: '☕', c: '#94a3b8' },
        /* human-life extras — walks, chai, people, hobbies (all recognized as life blocks) */
        walk:    { i: '🚶', c: '#86efac' }, chai:    { i: '🫖', c: '#fdba74' },
        family:  { i: '👪', c: '#fda4af' }, free:    { i: '📱', c: '#a5b4fc' },
        friends: { i: '🤝', c: '#67e8f9' }, hobby:   { i: '🎨', c: '#fbbf24' },
        stretch: { i: '🧘', c: '#c4b5fd' }, outdoors:{ i: '🌳', c: '#6ee7b7' },
        brunch:  { i: '🥞', c: '#f0b46a' }
    };
    var LIFE_EMOJIS = ['⏰', '🚿', '🍳', '🍽️', '😌', '🕌', '🏃', '🛏️', '😴', '☕',
        '🚶', '🫖', '👪', '📱', '🤝', '🎨', '🧘', '🌳', '🥞'];
    function isLife(v) { v = String(v || ''); for (var i = 0; i < LIFE_EMOJIS.length; i++) if (v.indexOf(LIFE_EMOJIS[i]) === 0) return true; return false; }
    function lifeLabel(k, extra) { return LIFE[k].i + ' ' + k.replace('_', ' ').charAt(0).toUpperCase() + k.replace('_', ' ').slice(1) + (extra ? ' · ' + extra : ''); }

    /* human flavor — small seeded pools, so two days never look copy-pasted */
    var FLAVOR = {
        wake: ['⏰ Wake', '⏰ Wake · stretch first', '⏰ Wake'],
        shower: ['🚿 Shower', '🚿 Shower & get ready', '🚿 Freshen up'],
        breakfast: ['🍳 Breakfast', '🍳 Breakfast · eggs', '🍳 Breakfast · paratha', '🍳 Breakfast · oats'],
        sports: ['🏃 Sports · gym', '🏃 Sports · run', '🏃 Sports · football', '🏃 Sports · training'],
        restWd: ['😌 Rest · recharge', '😌 Rest'],
        nap: ['😌 Nap', '😌 Nap · 30 min', '😌 Power nap'],
        wind: ['🛏️ Wind-down · no screens', '🛏️ Wind-down · journal', '🛏️ Wind-down · stretch', '🛏️ Wind-down'],
        morningCalm: ['🧘 Morning stretch', '🚶 Morning walk'],
        eveOut: ['🚶 Evening walk', '🫖 Chai & snack'],
        eveFree: ['👪 Family time', '📱 Free time', '🎧 Unwind · music', '🫖 Chai & snack'],
        weekend: ['🤝 Friends', '🌳 Outdoors', '🎨 Hobby time']
    };
    /* deterministic per-day randomness — same inputs rebuild the same humane routine */
    function rngFor(salt) {
        var s = 0, str = String(salt || 'x');
        for (var i = 0; i < str.length; i++) s = (s * 31 + str.charCodeAt(i)) % 2147483647;
        if (s === 0) s = 1;
        return function () { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
    }
    function pick(rng, arr) { return arr[Math.floor(rng() * arr.length) % arr.length]; }
    /* weekend lie-ins: Sat wakes 1-2h later than weekdays, Sun is lazier than Sat */
    function wakeFor(req, eff, day, variant) {
        if (req.wake) return req.wake;
        var isWeekendDay = (day === 'Sat' || day === 'Sun');
        if (!isWeekendDay) return eff.wake;
        var lie = (day === 'Sun' ? 2 : 1) + (rngFor(day + '|lie|' + ((variant && variant.name) || ''))() < 0.5 ? 1 : 0);
        return Math.min(9, eff.wake + lie);
    }

    var SUBJECT_MAP = { math: 'Math', maths: 'Math', mathematics: 'Math', algebra: 'Math', calculus: 'Math', geometry: 'Math', trig: 'Math', trigonometry: 'Math',
        statistics: 'Stats', stats: 'Stats', probability: 'Stats', physics: 'Physics', phy: 'Physics', chemistry: 'Chemistry', chem: 'Chemistry',
        biology: 'Biology', bio: 'Biology', science: 'Science', sci: 'Science', coding: 'Coding', code: 'Coding', programming: 'Coding',
        cs: 'Computer Science', 'computer science': 'Computer Science', dsa: 'Data Structures', algorithms: 'Algorithms', algo: 'Algorithms',
        'machine learning': 'ML', ml: 'ML', ai: 'AI', 'artificial intelligence': 'AI', 'web dev': 'Web Dev', web: 'Web Dev',
        python: 'Python', java: 'Java', cpp: 'C++', 'c++': 'C++', english: 'English', eng: 'English', bangla: 'Bangla', bengali: 'Bangla',
        spanish: 'Spanish', french: 'French', german: 'German', arabic: 'Arabic', hindi: 'Hindi', chinese: 'Chinese', japanese: 'Japanese',
        history: 'History', geography: 'Geography', economics: 'Economics', econ: 'Economics', literature: 'Literature',
        philosophy: 'Philosophy', psychology: 'Psychology', accounting: 'Accounting', finance: 'Finance', marketing: 'Marketing',
        revision: 'Revision', revise: 'Revision', review: 'Revision', homework: 'Homework', hw: 'Homework', practice: 'Practice',
        problems: 'Practice', project: 'Project', writing: 'Writing', essay: 'Writing', exam: 'Exam' };
    var DIFFICULTY = { Math: 3, Physics: 3, Chemistry: 3, 'Computer Science': 3, Algorithms: 3, 'Data Structures': 3, ML: 3, 'C++': 3, Java: 3, Coding: 3,
        Stats: 2, Biology: 2, Python: 2, 'Web Dev': 2, English: 2, Spanish: 2, French: 2, German: 3, Arabic: 3, Hindi: 2, Chinese: 3, Japanese: 3,
        History: 2, Geography: 2, Economics: 3, Literature: 2, Philosophy: 3, Psychology: 2, Accounting: 2, Finance: 3, Marketing: 1,
        Exam: 3, Practice: 2, Homework: 2, Project: 2, Writing: 2, Revision: 1, Science: 2, Reading: 1 };
    var ACTIVITIES = {
        hard: ['concepts', 'practice problems', 'past papers', 'deep work'],
        medium: ['reading', 'exercises', 'notes review'],
        light: ['revision', 'flashcards', 'summary notes']
    };
    var SUBJ_COLORS = ['#5eead4', '#7dd3fc', '#c4b5fd', '#f472b6', '#fdba74', '#6ee7b7', '#f9a8d4', '#a78bfa', '#22d3ee', '#fbbf24'];

    function escH(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function hourNum(h) { return parseInt(h, 10); }

    /* ---------------- request parser ---------------- */
    function userSubjects() {
        var d = loadData();
        return (d.subjects || []).filter(function (s) { return s && s !== 'General'; });
    }
    function parseRequest(text) {
        var t = ' ' + String(text).toLowerCase().replace(/\s+/g, ' ') + ' ';
        var req = { mode: 'balanced', scope: 'all', bias: 'all', hours: 0, subjects: [], subjectBias: {},
            wake: null, sleep: null, prayers: null, sports: null, surprise: false, raw: text };

        if (/surprise|random|anything|you (choose|decide)/.test(t)) { req.surprise = true; }
        if (/\b(easy|light|chill|relaxed|casual|minimal|gentle|lazy|recharge|recover(y)?|leisure|low[- ]?effort)\b/.test(t)) req.mode = 'easy';
        else if (/\b(intense|intensive|heavy|hard|exam|sprint|crunch|maximum|max|jam|packed|marathon|grind(ing)?|lock(ed)?\s?in|all[- ]?nighter)\b/.test(t)) req.mode = 'intense';

        if (/\bweekend\b/.test(t) || (/\bsat(urday)?\b/.test(t) && /\bsun(day)?\b/.test(t))) req.scope = 'weekend';
        else if (/\b(weekdays|work\s?week|school\s?week)\b/.test(t) || /\bmon(day)?\s*(?:-|to|through|till|until)\s*fri(day)?\b/.test(t)) req.scope = 'weekday';
        else if (/\b(today|tonight)\b/.test(t)) req.scope = 'today';
        else if (/\btomorrow\b/.test(t)) req.scope = 'tomorrow';
        var dm = t.match(/\b(?:on|for|this)\s+(mon|tue|wed|thu|fri|sat|sun)(day)?\b/);
        if (dm) { req.scope = 'specific-day'; req.specificDay = DAY_NAMES[dm[1]]; }
        else if (req.scope === 'all') {   /* a bare day name ("chill sunday") plans just that day */
            var bd = t.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/);
            if (bd) { req.scope = 'specific-day'; req.specificDay = DAY_NAMES[bd[1]]; }
        }

        /* per-subject time bias: "math in the morning, physics in the evening" */
        var biasRe = /([a-z+#]+(?:\s[a-z+#]+)?)\s+(?:in\s+the\s+)?(morning|evening|night|afternoon)/g;
        var bm, foundAny = false;
        while ((bm = biasRe.exec(t)) !== null) {
            var word = bm[1].trim().split(' ').pop();
            var subj = SUBJECT_MAP[word];
            if (subj) {
                req.subjectBias[subj] = bm[2] === 'night' ? 'evening' : bm[2];
                foundAny = true;
            }
        }
        if (foundAny) {
            Object.keys(req.subjectBias).forEach(function (s) {
                if (req.subjects.indexOf(s) === -1) req.subjects.push(s);
            });
            if (req.subjectBias.Math === 'morning') req.bias = 'morning';
            if (Object.keys(req.subjectBias).some(function (s) { return req.subjectBias[s] === 'evening'; })) req.bias = 'evening';
        } else if (/\b(?:in the |at |during )?morning\b|\bearly\b/.test(t) && !/evening|night/.test(t)) req.bias = 'morning';
        else if (/\b(?:in the |at |during )?evening\b|\bnight\b|\btonight\b/.test(t)) req.bias = 'evening';

        var mh = t.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/);
        var mm = t.match(/(\d+)\s*(?:minutes?|mins?|m)\b/);
        if (mh) req.hours = parseFloat(mh[1]); else if (mm) req.hours = parseFloat(mm[1]) / 60;

        Object.keys(SUBJECT_MAP).forEach(function (k) {
            var re = new RegExp('(?:^|[\\s|,])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:$|[\\s|,])');
            if (re.test(t) && req.subjects.indexOf(SUBJECT_MAP[k]) === -1) req.subjects.push(SUBJECT_MAP[k]);
        });
        var fm = t.match(/(?:focus on|concentrate on|mainly|mostly|priority on)\s+([a-z ]+)/);
        if (fm) { Object.keys(SUBJECT_MAP).forEach(function (k) { if (fm[1].indexOf(k) !== -1 && !req.focus) req.focus = SUBJECT_MAP[k]; }); }

        var w = t.match(/\bwake(?:\s*up)?(?:\s*at)?\s+(\d{1,2})/);
        if (w) req.wake = Math.max(4, Math.min(10, +w[1]));
        var s = t.match(/\bsleep(?:\s*at)?\s+(\d{1,2})/);
        if (s) { var n = +s[1]; if (n >= 7 && n <= 11) n += 12; req.sleep = Math.min(23, Math.max(20, n)); }

        if (/no (prayer|prayers|namaz|salah)|without (prayer|prayers|namaz)/.test(t)) req.prayers = false;
        else if (/pray|prayers|namaz|salah|salat|fajr|dhuhr|asr|maghrib|isha/.test(t)) req.prayers = true;
        if (/no (gym|sports|exercise|workout)|without (gym|sports|exercise)/.test(t)) req.sports = false;
        else if (/gym|workout|exercis|\bsports?\b|\btraining\b|running|football|cricket/.test(t)) req.sports = true;
        return req;
    }

    /* ---------------- days + life layer ---------------- */
    function pickDays(req) {
        var wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        if (req.scope === 'weekend') return ['Sat', 'Sun'];
        if (req.scope === 'weekday') return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
        if (req.scope === 'today') return [wd[new Date().getDay()]];
        if (req.scope === 'tomorrow') return [wd[(new Date().getDay() + 1) % 7]];
        if (req.scope === 'specific-day') return [req.specificDay];
        return ALL_DAYS.slice();
    }
    function put(obj, day, hour, label) {
        var k = day + '_' + (typeof hour === 'number' ? hour + ':00' : hour);   /* ALWAYS "H:00" format */
        if (!obj[k]) obj[k] = label;
    }
    function firstFree(obj, day, start, end) {
        var s = Math.max(5, start), e = (end === undefined) ? 23 : Math.min(end, 23);
        for (var h = s; h <= e; h++) if (!obj[day + '_' + h + ':00']) return h;
        return -1;
    }
    function buildLife(req, eff, days, variant) {
        variant = variant || variantPreset('balanced');
        var cells = {};                                  /* NOTE: renamed — never shadow lifeLabel() */
        var inten = variant.intensity === 'intense';
        var relax = variant.intensity === 'relaxed';
        days.forEach(function (day) {
            var isWeekendDay = (day === 'Sat' || day === 'Sun');
            var wake = wakeFor(req, eff, day, variant);
            var sleepH = req.sleep || eff.sleep;
            var prayers = req.prayers !== null ? req.prayers : eff.prayers;
            var sports = req.sports !== null ? req.sports : eff.sports;
            var rng = rngFor([day, variant.name, eff.wake, eff.sleep, prayers ? 1 : 0, sports ? 1 : 0, req.surprise ? 's' + Math.floor(Math.random() * 9999) : ''].join('|'));

            put(cells, day, wake, prayers ? '⏰ Wake · Fajr' : (isWeekendDay ? '⏰ Wake · slow morning' : pick(rng, FLAVOR.wake)));
            var sh = firstFree(cells, day, wake + 1);
            if (sh > -1) put(cells, day, sh, pick(rng, FLAVOR.shower));
            /* breakfast — a late weekend wake naturally becomes brunch */
            var br = firstFree(cells, day, sh + 1, 12);
            var brunch = false;
            if (br > -1) {
                brunch = isWeekendDay && br >= 11;
                put(cells, day, br, brunch ? '🥞 Brunch' : pick(rng, FLAVOR.breakfast));
            }
            var lu = firstFree(cells, day, 12);
            if (lu > -1 && !brunch) put(cells, day, lu, prayers ? LIFE.lunch.i + ' Lunch · Dhuhr' : LIFE.lunch.i + ' Lunch');
            else if (lu > -1 && brunch && prayers) put(cells, day, lu, '🕌 Dhuhr');
            /* Friday: Jumu'ah takes the midday slot · intense weekdays skip the nap (grind ≠ hibernate) */
            if (prayers && day === 'Fri') {
                var jm = firstFree(cells, day, 13, 14);
                if (jm > -1) put(cells, day, jm, "🕌 Jumu'ah · khutbah");
            } else if (eff.rest && (!inten || isWeekendDay)) {
                var rs = firstFree(cells, day, 13, 15);
                if (rs > -1) put(cells, day, rs, inten ? '😌 Power nap' : (isWeekendDay || relax) ? pick(rng, FLAVOR.nap) : pick(rng, FLAVOR.restWd));
            }
            if (prayers) {
                var as = firstFree(cells, day, 15, 17); if (as > -1) put(cells, day, as, LIFE.prayer.i + ' Asr');
                var mg = firstFree(cells, day, 18, 19); if (mg > -1) put(cells, day, mg, LIFE.prayer.i + ' Maghrib');
            }
            if (sports) {
                var sp = firstFree(cells, day, 16, 19);
                if (sp > -1) put(cells, day, sp, pick(rng, FLAVOR.sports));
            }
            var dn = firstFree(cells, day, 19, 21);
            if (dn > -1) put(cells, day, dn, prayers ? LIFE.dinner.i + ' Dinner · Isha' : LIFE.dinner.i + ' Dinner');

            /* human touches — how much "life" surrounds study depends on the mode:
               intense keeps the day lean, balanced adds one breather, relaxed lets the day breathe */
            var budget = inten ? (isWeekendDay ? 1 : 0) : (relax ? (isWeekendDay ? 3 : 2) : (isWeekendDay ? 2 : 1));
            var wanted = [];
            if (relax && br > -1 && br < 11) wanted.push([br + 1, 11, FLAVOR.morningCalm]);
            if (isWeekendDay && !inten) wanted.push([15, 19, FLAVOR.weekend]);
            if (!inten) wanted.push([17, 18, FLAVOR.eveOut]);
            wanted.push([dn > -1 ? dn + 1 : 20, sleepH - 2, FLAVOR.eveFree]);
            for (var wi = 0; wi < wanted.length && budget > 0; wi++) {
                var fr = firstFree(cells, day, wanted[wi][0], wanted[wi][1]);
                if (fr > -1) { put(cells, day, fr, pick(rng, wanted[wi][2])); budget--; }
            }

            var wn = firstFree(cells, day, Math.max(dn + 1, sleepH - 1), sleepH - 1);
            if (wn > -1) put(cells, day, wn, pick(rng, FLAVOR.wind));
            if (sleepH <= 23) put(cells, day, sleepH, lifeLabel('sleep'));
        });
        return cells;
    }

    /* ---------------- study layer ---------------- */
    function shuffle(a, seed) {
        var x = a.slice(), s = seed || 1;
        for (var i = x.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280;
            var j = Math.floor((s / 233280) * (i + 1)); var t = x[i]; x[i] = x[j]; x[j] = t; }
        return x;
    }
    function diffOf(s) { return DIFFICULTY[s] || 2; }
    function activityFor(s, k, variant) {
        var acts = (variant && variant.acts) || ACTIVITIES;
        var d = diffOf(s), list;
        if (s === 'Revision' || d === 1) list = acts.light;
        else if (d >= 3) list = acts.hard;
        else list = acts.medium;
        if (variant && variant.intensity === 'intense' && d >= 3 && k % 3 === 0) list = ['past papers', 'mock exam', 'timed practice'];
        return list[k % list.length];
    }
    function buildPlan(req, eff, variant) {
        variant = variant || variantPreset('balanced');
        var days = pickDays(req);
        var life = buildLife(req, eff, days, variant);
        var seed = variant.seedMult * 7919 + req.raw.length + (req.surprise ? Math.floor(Math.random() * 9999) : 0);

        /* subject pool */
        var pool = req.subjects.slice();
        if (req.focus && pool.indexOf(req.focus) === -1) pool.unshift(req.focus);
        if (!pool.length) {
            var mine = userSubjects();
            if (mine.length >= 2) pool = mine.slice(0, 6);
            else if (variant.intensity === 'intense' || req.mode === 'intense') pool = ['Math', 'Physics', 'Revision', 'Practice', 'Reading'];
            else if (variant.intensity === 'relaxed' || req.mode === 'easy') pool = ['Reading', 'Revision', 'Homework'];
            else pool = ['Math', 'Science', 'English', 'Reading', 'Revision', 'Practice'];
        }
        /* daily rotation: hardest first in the pool = hardest first in the day */
        var ordered = pool.slice().sort(function (a, b) { return diffOf(b) - diffOf(a); });

        var baseTarget;   /* study hours per day — humans vary it ±1h per day */
        if (req.hours > 0) baseTarget = Math.max(1, Math.round(req.hours));
        else baseTarget = variant.target;
        if ((req.scope === 'today' || req.scope === 'tomorrow' || req.scope === 'specific-day') && req.hours > 0) baseTarget = Math.max(1, Math.round(req.hours));

        var plan = {}, dayOf = {}, perSubject = {}, perDayMeta = {};
        days.forEach(function (day, di) {
            var isWeekendDay = (day === 'Sat' || day === 'Sun');
            var wakeH = wakeFor(req, eff, day, variant);
            var sleepH = req.sleep || eff.sleep;
            var windowStart = wakeH + 1, windowEnd = sleepH - 2;   /* realistic study window */

            /* humans aren't machines: ±1h around the mode's target (skipped when hours are explicit) */
            var target = baseTarget;
            if (req.hours <= 0) {
                var jr = rngFor(day + '|target|' + variant.name)();
                var tFloor = variant.intensity === 'relaxed' ? 2 : 1;
                var tCeil = variant.intensity === 'intense' ? variant.target + 1 : variant.target;
                if (jr < 0.3 && target - 1 >= tFloor) target--;
                else if (jr > 0.75 && target + 1 <= tCeil) target++;
            }

            var free = ALL_HOURS.filter(function (h) {
                var hn = hourNum(h);
                return !life[day + '_' + h] && hn >= windowStart && hn <= windowEnd;
            });
            var morningFree = free.filter(function (h) { return hourNum(h) < 15; });
            var eveningFree = free.filter(function (h) { return hourNum(h) >= 15; });

            /* decide which subjects study today (rotation) */
            var todaySubjects = [];
            var take = Math.min(ordered.length, Math.max(2, target - 1));
            for (var i = 0; i < take; i++) todaySubjects.push(ordered[(i + di) % ordered.length]);
            /* biased subject first when the request names a bias */
            todaySubjects.sort(function (a, b) {
                var ba = req.subjectBias[a] === 'morning' ? -1 : req.subjectBias[a] === 'evening' ? 1 : 0;
                var bb = req.subjectBias[b] === 'morning' ? -1 : req.subjectBias[b] === 'evening' ? 1 : 0;
                return ba - bb;
            });

            var slots = {};          /* hour -> subject */
            var si = 0, k = 0;
            function place(subject, hourList) {
                for (var j = 0; j < hourList.length; j++) {
                    if (si >= target) return;
                    var h = hourList[j];
                    if (slots[h]) continue;
                    slots[h] = subject;
                    si++;
                    /* hard subjects earn a long block — 2h deep in intense/balanced, single hour in relaxed */
                    if (diffOf(subject) >= 3 && variant.blockHard >= 2 && si < target) {
                        var h2 = hourList[j + 1];
                        if (h2 && !slots[h2] && hourNum(h2) === hourNum(h) + 1) { slots[h2] = subject; si++; j++; }
                    }
                }
            }

            /* 1) per-subject bias placement (e.g. Math → morning, Physics → evening) */
            Object.keys(req.subjectBias).forEach(function (subj) {
                if (todaySubjects.indexOf(subj) === -1) return;
                place(subj, req.subjectBias[subj] === 'evening' ? eveningFree : morningFree);
            });
            /* 2) hardest subjects into the earliest morning hours */
            var hardFirst = todaySubjects.slice().sort(function (a, b) { return diffOf(b) - diffOf(a); });
            hardFirst.forEach(function (subj) { if (!Object.keys(slots).some(function (h) { return slots[h] === subj; })) place(subj, morningFree); });
            /* 3) remaining hours chronologically, light subjects in the evening */
            var restSubjects = todaySubjects.filter(function (s) { return !Object.keys(slots).some(function (h) { return slots[h] === s; }); });
            place(restSubjects.shift(), eveningFree);
            var chronological = free.slice().sort(function (a, b) { return hourNum(a) - hourNum(b); });
            var rs;
            while ((rs = restSubjects.shift()) !== undefined) place(rs, chronological);
            /* 4) fill any free hours chronologically */
            chronological.forEach(function (h) {
                if (si >= target) return;
                if (slots[h]) return;
                slots[h] = todaySubjects[k % todaySubjects.length];
                k++; si++;
            });

            /* 5) realism pass: never more than 2 consecutive study hours —
                  the 3rd becomes a real human break (walk / chai / music) and FREES the budget */
            function breakLabel(hn) { return pick(rngFor(day + '|brk|' + hn + '|' + variant.name), variant.breakFlavor); }
            ALL_HOURS.forEach(function (h) {
                if (!slots[h] || isLife(slots[h])) return;
                var hn = hourNum(h);
                var p1 = slots[(hn - 1) + ':00'], p2 = slots[(hn - 2) + ':00'];
                if (p1 && !isLife(p1) && p2 && !isLife(p2)) { slots[h] = breakLabel(hn); si = Math.max(0, si - 1); }
            });

            /* 6) final top-up with the freed budget — never recreating 3-in-a-row */
            chronological.forEach(function (h) {
                if (si >= target) return;
                if (slots[h]) return;
                var hn = hourNum(h);
                var p1 = slots[(hn - 1) + ':00'], p2 = slots[(hn - 2) + ':00'];
                if (p1 && !isLife(p1) && p2 && !isLife(p2)) return;   /* would be a 3rd consecutive */
                slots[h] = todaySubjects[k % todaySubjects.length];
                k++; si++;
            });

            /* commit cells */
            var daySubjects = [];
            ALL_HOURS.forEach(function (h) {
                var lk = day + '_' + h, v = null;
                if (life[lk]) v = life[lk];
                else if (slots[h]) {
                    var subj = slots[h];
                    if (isLife(subj)) v = subj;
                    else {
                        v = subj + ' · ' + activityFor(subj, k++, variant);
                        if (v.length > 42) v = subj;
                        perSubject[subj] = (perSubject[subj] || 0) + 1;
                        daySubjects.push(h);
                    }
                }
                if (v) plan[lk] = v;
            });
            dayOf[day] = { hours: daySubjects, subjects: daySubjects.map(function (h) { return slots[h]; }) };
            perDayMeta[day] = daySubjects.length;
        });
        return { plan: plan, days: days, dayOf: dayOf, pool: ordered, perSubject: perSubject,
            variant: variant, sessionMin: 60, perDay: perDayMeta };
    }

    /* ---------------- analytics ---------------- */
    function analyze(result) {
        var studySessions = Object.keys(result.dayOf).reduce(function (a, d) { return a + result.dayOf[d].hours.length; }, 0);
        var lifeCount = Object.keys(result.plan).filter(function (k) { return isLife(result.plan[k]); }).length;
        var warnings = [];
        if (studySessions === 0) warnings.push('⚠️ No study hours fit — widen the window (earlier wake / later sleep).');
        if (studySessions > 0 && studySessions < 3) warnings.push('ℹ️ Light plan — good for recovery days.');
        if (lifeCount === 0) warnings.push('⚠️ No life blocks placed — check wake/sleep settings.');
        /* mode-aware coaching — each style talks like a human, not a spreadsheet */
        var inten = (result.variant || {}).intensity;
        var dayKeys = Object.keys(result.dayOf);
        var avg = dayKeys.length ? studySessions / dayKeys.length : 0;
        if (inten === 'intense' && avg > 0 && avg < 6) warnings.push('🔥 Intense wanted ~' + ((result.variant || {}).target || 7) + 'h/day but the window is tight — earlier wake, later sleep or fewer life blocks gives it room.');
        if (inten === 'balanced' && avg > 0 && avg < 3) warnings.push('ℹ️ Lighter than a balanced week — fine for maintenance; add a focus day if exams are near.');
        if (inten === 'relaxed') warnings.push('🌿 Recovery is part of the plan — consistency beats cramming.');
        return { studySessions: studySessions, studyHours: (studySessions * (result.sessionMin || 60) / 60).toFixed(1),
            lifeCount: lifeCount, perSubject: result.perSubject, warnings: warnings };
    }
    function colorFor(v, pool) {
        var idx = pool.indexOf(v);
        if (idx < 0) idx = v.charCodeAt(0) % SUBJ_COLORS.length;
        return SUBJ_COLORS[idx % SUBJ_COLORS.length];
    }

    /* ---------------- render: preview ---------------- */
    var lastResult = null, lastRequest = null, lastThree = [];
    function renderAnalytics(an) {
        var h = '<div class="planner-analytics">';
        h += '<div class="pa-stat"><span class="pa-label">Study</span><span class="pa-val">' + an.studySessions + '</span></div>';
        h += '<div class="pa-stat"><span class="pa-label">Hours</span><span class="pa-val">' + an.studyHours + 'h</span></div>';
        h += '<div class="pa-stat"><span class="pa-label">Subjects</span><span class="pa-val">' + Object.keys(an.perSubject).length + '</span></div>';
        h += '<div class="pa-stat"><span class="pa-label">Life blocks</span><span class="pa-val">' + an.lifeCount + '</span></div>';
        h += '</div>';
        if (an.warnings.length) {
            h += '<div class="planner-warnings">';
            an.warnings.forEach(function (w) { h += '<div class="pw-item">' + w + '</div>'; });
            h += '</div>';
        }
        return h;
    }
    function renderPreview(result) {
        var days = result.days, used = {};
        Object.keys(result.plan).forEach(function (k) { used[k.split('_')[1]] = true; });
        var showHours = ALL_HOURS.filter(function (h) { return used[h]; });
        if (!showHours.length) showHours = ALL_HOURS.slice();
        var from = ALL_HOURS.indexOf(showHours[0]), to = ALL_HOURS.indexOf(showHours[showHours.length - 1]);
        showHours = ALL_HOURS.slice(Math.max(0, from - 1), Math.min(ALL_HOURS.length, to + 2));

        var html = '<div class="planner-ai-preview" style="grid-template-columns:60px repeat(' + days.length + ', minmax(80px,1fr));">';
        html += '<div class="ai-label"></div>';
        days.forEach(function (d) { html += '<div class="ai-label">' + d + '</div>'; });
        showHours.forEach(function (h) {
            html += '<div class="ai-label">' + h + '</div>';
            days.forEach(function (d) {
                var v = result.plan[d + '_' + h] || '';
                var life = isLife(v);
                var style = '';
                if (v) {
                    if (life) {
                        var e = v.split(' ')[0], meta = null;
                        Object.keys(LIFE).forEach(function (k) { if (LIFE[k].i === e && !meta) meta = LIFE[k]; });
                        var c = meta ? meta.c : '#7fb3d9';
                        style = 'background:' + c + '22;border-color:' + c + '66;color:' + c + ';';
                    } else {
                        var c2 = colorFor(v.split(' · ')[0], result.pool);
                        style = 'background:' + c2 + '20;border-color:' + c2 + '60;color:' + c2 + ';';
                    }
                }
                html += '<div class="ai-cell' + (v ? '' : ' empty') + (life ? ' ai-life' : '') + '" style="' + style + '">' + escH(v) + '</div>';
            });
        });
        html += '</div>';
        return html;
    }
    function renderTimeline(result) {
        var h = '<div style="margin-top:.9rem;">';
        h += '<div style="font:700 10.5px var(--font,sans-serif);text-transform:uppercase;letter-spacing:.14em;color:var(--accent,#3fd2b0);margin-bottom:.5rem;">📋 Routine timeline (per selected day)</div>';
        result.days.slice(0, 7).forEach(function (day) {
            var rows = ALL_HOURS.filter(function (h2) { return result.plan[day + '_' + h2]; });
            if (!rows.length) return;
            h += '<div style="margin-bottom:.55rem;"><b style="font:700 12px var(--font,sans-serif);color:var(--ink,#edf2f7)">' + day + '</b>' +
                '<div style="font:500 12px/1.7 var(--font,sans-serif);color:var(--muted,#8d9aa9);margin-top:.15rem">' +
                rows.map(function (h2) { return '<span style="white-space:nowrap;display:inline-block;margin-right:.6rem"><b style="color:var(--ink-2,#cfd9e3)">' + h2 + '</b> ' + escH(result.plan[day + '_' + h2]) + '</span>'; }).join('') +
                '</div></div>';
        });
        h += '</div>';
        return h;
    }
    function renderLegend(result) {
        var h = '<div class="planner-legend">';
        Object.keys(result.perSubject).forEach(function (s) {
            var c = colorFor(s, result.pool);
            h += '<span class="legend-pill" style="background:' + c + '20;border-color:' + c + '60;color:' + c + '">' + escH(s) + ' × ' + result.perSubject[s] + '</span>';
        });
        h += '</div>';
        h += '<div class="planner-legend" style="margin-top:.4rem;">';
        h += '<span class="legend-pill" style="background:rgba(125,211,252,.12);border-color:rgba(125,211,252,.4);color:#7dd3fc">⏰ Life blocks auto-placed</span>';
        h += '</div>';
        return h;
    }
    function renderDescription(req, eff, result) {
        var v = result.variant || {};
        var intenName = v.intensity || (req.mode === 'intense' ? 'intense' : req.mode === 'easy' ? 'relaxed' : 'balanced');
        var modeLabel = { easy: 'Easy / light', balanced: '⚖️ Balanced', intense: '🔥 Intense', relaxed: '🌿 Relaxed' }[intenName] || '⚖️ Balanced';
        var scopeLabel = { all: 'Full week', weekend: 'Weekend only', weekday: 'Weekdays only', today: 'Today only', tomorrow: 'Tomorrow only', 'specific-day': (req.specificDay || 'One day') }[req.scope];
        var wakeShow = req.wake || eff.wake, sleepShow = req.sleep || eff.sleep;
        var h = '<div class="planner-ai-summary"><strong>🧠 Here\'s your routine:</strong> ';
        h += '<span class="tag">' + modeLabel + '</span> · <span class="tag">' + scopeLabel + '</span>';
        h += ' · <span class="tag">Study ' + result.sessionMin + 'min blocks</span>';
        h += ' · <span class="tag">Wake ' + wakeShow + ':00</span> · <span class="tag">Sleep ' + sleepShow + ':00</span>';
        h += (req.prayers !== false && eff.prayers) ? ' · <span class="tag">🕌 Prayers ×5</span>' : '';
        h += (req.sports !== false && eff.sports) ? ' · <span class="tag">🏃 Sports</span>' : '';
        h += ' · <span class="tag">😌 Rest</span>';
        h += '<br><strong>📚 Subjects:</strong> ' + (result.pool.slice(0, 8).join(', ') || '—') + '.';
        if (req.focus) h += ' <em>Focus on ' + escH(req.focus) + '.</em>';
        if (v.tagline) h += '<br><strong>' + escH(v.tagline) + '</strong>';
        h += '</div>';
        return h;
    }
    function renderOutput(req, eff, result, an) {
        var output = document.getElementById('plannerAiOutput');
        var html = '<div style="border:1px solid rgba(240,180,106,.35);background:rgba(240,180,106,.07);color:var(--warn,#f0b46a);border-radius:10px;padding:.6rem .9rem;margin-bottom:.8rem;font:600 12.5px var(--font,sans-serif);">🧪 TEST PREVIEW — nothing applied yet. Review the routine, then <b>Apply to Planner</b> (merge) or <b>Replace Planner</b> (current plan → Trash).</div>';
        html += renderDescription(req, eff, result) + renderAnalytics(an) + renderPreview(result) + renderLegend(result) + renderTimeline(result);
        html += '<div class="planner-variants"><div class="pv-label">Try another style:</div>' +
            '<button class="pv-btn" data-variant="balanced" title="' + escH(variantPreset('balanced').tagline) + '">⚖️ Balanced</button>' +
            '<button class="pv-btn" data-variant="intense" title="' + escH(variantPreset('intense').tagline) + '">🔥 Intense</button>' +
            '<button class="pv-btn" data-variant="relaxed" title="' + escH(variantPreset('relaxed').tagline) + '">🌿 Relaxed</button></div>';
        html += '<div class="planner-ai-actions">' +
            '<button id="aiApplyBtn" class="btn-primary">✅ Apply to Planner</button>' +
            '<button id="aiReplaceBtn" class="btn-primary" style="background:rgba(252,165,165,.15);color:#fca5a5;border-color:rgba(252,165,165,.3);">🔁 Replace Planner</button>' +
            '<button id="aiUndoBtn" class="btn-danger"' + (lastThree.length > 1 ? '' : ' disabled style="opacity:.4;cursor:not-allowed;"') + '>↩ Undo</button></div>';
        output.innerHTML = html;
        document.getElementById('aiApplyBtn').addEventListener('click', function () { applyPlan(false); });
        document.getElementById('aiReplaceBtn').addEventListener('click', function () { applyPlan(true); });
        var undo = document.getElementById('aiUndoBtn');
        if (undo && lastThree.length > 1) undo.addEventListener('click', undoLast);
        output.querySelectorAll('.pv-btn').forEach(function (b) {
            b.addEventListener('click', function () {
                var freshReq = parseRequest(lastRequest);
                var eff2 = readEff();
                var nr = buildPlan(freshReq, eff2, variantPreset(this.dataset.variant));
                lastResult = nr; lastThree.push(nr); if (lastThree.length > 3) lastThree.shift();
                renderOutput(freshReq, eff2, nr, analyze(nr));
            });
        });
        if (output.scrollIntoView) try { output.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
    }
    function variantPreset(name) {
        if (name === 'intense') return {
            name: 'Intense', intensity: 'intense', seedMult: 3, target: 7, blockHard: 2,
            acts: {
                hard: ['past papers', 'mock exam', 'timed practice', 'problem sets', 'active recall'],
                medium: ['exercises', 'drills', 'notes review', 'worked examples'],
                light: ['rapid revision', 'formula sheet', 'flashcards']
            },
            breakFlavor: ['☕ Break · walk', '☕ Break · water + stretch', '☕ Break · quick snack'],
            tagline: '🔥 Exam-sprint — long 2-hour deep blocks, timed practice, short active breaks. Fuel, water and sleep still matter.'
        };
        if (name === 'relaxed') return {
            name: 'Relaxed', intensity: 'relaxed', seedMult: 5, target: 3, blockHard: 1,
            acts: {
                hard: ['gentle practice', 'reading', 'notes review'],
                medium: ['reading', 'light exercises', 'notes review'],
                light: ['flashcards', 'summary notes', 'light revision', 'casual reading']
            },
            breakFlavor: ['☕ Break · chai', '☕ Break · music', '☕ Break · fresh air', '☕ Break · snack'],
            tagline: '🌿 Recharge mode — short light sessions, long breaks, naps, people and hobbies around study.'
        };
        return {
            name: 'Balanced', intensity: 'balanced', seedMult: 1, target: 5, blockHard: 2,
            acts: {
                hard: ['concepts', 'practice problems', 'past papers', 'deep work'],
                medium: ['reading', 'exercises', 'notes review'],
                light: ['revision', 'flashcards', 'summary notes']
            },
            breakFlavor: ['☕ Break', '☕ Break · chai', '☕ Break · walk'],
            tagline: '⚖️ Steady rhythm — focused blocks, real breaks, time for people, hobbies and rest.'
        };
    }
    function undoLast() {
        if (lastThree.length <= 1) return;
        lastThree.pop();
        var prev = lastThree[lastThree.length - 1]; if (!prev) return;
        var req = parseRequest(lastRequest);
        var eff = readEff();
        lastResult = prev; renderOutput(req, eff, prev, analyze(prev));
    }
    function applyPlan(replace) {
        if (!lastResult) return;
        var data = loadData();
        if (!data.planner) data.planner = {};
        if (!data.plannerUndoStack) data.plannerUndoStack = [];
        if (replace && Object.keys(data.planner).length) {
            /* old plan is not destroyed — it goes to the Trash, restorable */
            if (typeof pushToTrash === 'function') pushToTrash(data, 'planner-full', { cells: JSON.parse(JSON.stringify(data.planner)) }, 'Full planner (' + Object.keys(data.planner).length + ' cells)');
        }
        data.plannerUndoStack.push(JSON.parse(JSON.stringify(data.planner)));
        if (data.plannerUndoStack.length > 5) data.plannerUndoStack.shift();
        if (replace) data.planner = {};
        Object.keys(lastResult.plan).forEach(function (k) { data.planner[k] = lastResult.plan[k]; });
        saveData(data);
        if (typeof addActivity === 'function') {
            addActivity(data, 'planner_ai', replace ? 'Replaced planner with AI routine (old plan in Trash)' : 'Merged AI routine into planner');
            saveData(data);
        }
        renderPlanner();
        updateTrashCount();
        if (typeof window.__ehToast === 'function') window.__ehToast(replace ? 'Planner replaced — previous plan is in Trash' : 'Routine merged into planner');
    }

    /* ---------------- provider AI path ---------------- */
    function sanitizeAiPlan(raw) {
        try {
            var src = raw && raw.plan ? raw.plan : null;
            if (!src || typeof src !== 'object') return null;
            var plan = {}, used = {}, cells = 0, hourSet = {};
            ALL_HOURS.forEach(function (h) { hourSet[h] = 1; });
            Object.keys(src).forEach(function (k) {
                var m = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)_(\d{1,2}:00)$/.exec(String(k));
                if (!m || !hourSet[m[2]]) return;
                var v = String(src[k] || '').trim().slice(0, 40);
                if (!v) return;
                plan[m[1] + '_' + m[2]] = v; cells++;
                if (!isLife(v)) used[v.split(' · ')[0]] = 1;
            });
            if (cells < 3) return null;
            var dayOf = {}, days = [];
            ALL_DAYS.forEach(function (day) {
                var hours = [];
                ALL_HOURS.forEach(function (h) { if (plan[day + '_' + h]) hours.push(h); });
                if (hours.length) { days.push(day); dayOf[day] = { hours: hours, subjects: hours.map(function (h) { return plan[day + '_' + h]; }).filter(function (v) { return !isLife(v); }) }; }
            });
            if (!days.length) return null;
            var pool = Object.keys(used);
            return { plan: plan, days: days, dayOf: dayOf, pool: pool.length ? pool : ['Study'],
                perSubject: (function () { var p = {}; Object.keys(plan).forEach(function (k) { var v = plan[k]; if (!isLife(v)) { var s = v.split(' · ')[0]; p[s] = (p[s] || 0) + 1; } }); return p; })(),
                variant: { name: 'AI', intensity: 'balanced', seedMult: 1 }, sessionMin: 50 };
        } catch (e) { return null; }
    }

    /* ---------------- settings + generate ---------------- */
    function readEff() {
        var g = function (id) { var e = document.getElementById(id); return e ? e.value : null; };
        var c = function (id) { var e = document.getElementById(id); return e ? e.checked : true; };
        return {
            wake: Math.max(4, Math.min(10, parseInt(g('plnWake'), 10) || 6)),
            sleep: Math.max(20, Math.min(23, parseInt(g('plnSleep'), 10) || 23)),
            prayers: c('plnPrayers'),
            sports: c('plnSports'),
            rest: c('plnRest')
        };
    }
    function generate() {
        var inputEl = document.getElementById('plannerAiInput');
        var btn = document.getElementById('plannerAiBtn');
        var output = document.getElementById('plannerAiOutput');
        if (!inputEl || !output) return;
        var text = inputEl.value.trim();
        var eff = readEff();
        if (!text) {
            output.innerHTML = '<div class="planner-ai-summary"><i class="ph ph-note-pencil"></i> Type what you want to plan — or click an example below the box. Try "intense exam week", "balanced week with gym and prayers" or "relaxed weekend, late mornings".</div>';
            return;
        }
        lastRequest = text;
        function local() {
            var req = parseRequest(text);
            var result = buildPlan(req, eff, variantPreset(req.mode === 'intense' ? 'intense' : req.mode === 'easy' ? 'relaxed' : 'balanced'));
            lastResult = result; lastThree = [result];
            renderOutput(req, eff, result, analyze(result));
        }
        if (typeof StudyHubAI === 'undefined') { local(); return; }
        StudyHubAI.status().then(function (st) {
            if (!st.configured) { local(); return undefined; }
            if (btn) btn.disabled = true;
            return StudyHubAI.chat([
                { role: 'system', content: 'You build full-day student ROUTINES that mix study with daily life, placed logically and chronologically. Reply with ONLY a JSON object {"plan": {"Mon_6:00": "⏰ Wake up · Fajr", ...}}. ' +
                    'Rules: day keys Mon Tue Wed Thu Fri Sat Sun; hour keys whole hours "5:00" to "23:00"; one activity per slot; never overlap. ' +
                    'INCLUDE life blocks with these emoji labels: ⏰ wake, 🚿 shower, 🍳 breakfast, 🍽️ lunch, 😌 rest/nap, 🕌 prayers (Fajr with wake, Dhuhr with lunch, Asr 15-17, Maghrib 18-19, Isha with dinner), 🏃 sports, 🛏️ wind-down, 😴 sleep — ' +
                    'but include prayers ONLY if the user mentions praying, and sports ONLY if mentioned or requested. ' +
                    'NEVER schedule study before the wake hour or after the wind-down hour. Chronology: wake → shower → breakfast → study → lunch → study/rest → Asr → study → sports → Maghrib → dinner+Isha → light study → wind-down → sleep. ' +
                    'Place the hardest subjects in morning slots. Make it feel human: vary meal/wind-down wording a little day to day and add 1-2 natural life blocks (🚶 walk, 👪 family time, 🫖 chai, 🎨 hobby, 🤝 friends) where they fit. Study blocks use short subject names (1-3 words). No markdown, no prose.' },
                { role: 'user', content: text.slice(0, 600) }
            ], { jsonMode: true, maxTokens: 1600, temperature: 0.4, timeoutMs: 30000
            }).then(function (res) {
                if (btn) btn.disabled = false;
                var result = sanitizeAiPlan(StudyHubAI.parseJsonReply(res.text));
                if (!result) { local(); return undefined; }
                var req = parseRequest(text);
                lastResult = result; lastThree = [result];
                renderOutput(req, eff, result, analyze(result));
            }).catch(function () { if (btn) btn.disabled = false; local(); });
        }).catch(function () { local(); });
    }

    /* ---------------- weekly grid ---------------- */
    function renderPlanner() {
        var data = loadData();
        if (!data.planner) data.planner = {};
        /* build with DOM APIs only — using `grid.innerHTML +=` inside the loop
           would re-parse the grid and strip listeners from every earlier cell */
        grid.innerHTML = '';
        var corner = document.createElement('div');
        corner.className = 'time-label';
        grid.appendChild(corner);
        ALL_DAYS.forEach(function (d) {
            var lbl = document.createElement('div');
            lbl.className = 'time-label';
            lbl.style.fontWeight = '700';
            lbl.textContent = d;
            grid.appendChild(lbl);
        });
        ALL_HOURS.forEach(function (h) {
            var lbl = document.createElement('div');
            lbl.className = 'time-label';
            lbl.textContent = h;
            grid.appendChild(lbl);
            ALL_DAYS.forEach(function (d) {
                var key = d + '_' + h;
                var val = data.planner[key] || '';
                var cell = document.createElement('div');
                cell.className = 'planner-cell' + (val ? ' filled' : '') + (val && isLife(val) ? ' life' : '');
                cell.textContent = val;
                cell.title = val ? 'Click to edit · right-click to clear' : 'Click to plan ' + d + ' ' + h;
                cell.addEventListener('click', function () {
                    var newVal = prompt('Plan for ' + d + ' ' + h + ':', val || '');
                    if (newVal === null) return;
                    var dd = loadData();
                    if (newVal.trim() === '') {
                        if (dd.planner[key]) {   /* cleared cells go to Trash, restorable */
                            if (typeof pushToTrash === 'function') pushToTrash(dd, 'planner', { day: d, hour: h, text: dd.planner[key] }, d + ' ' + h + ' — ' + dd.planner[key]);
                            delete dd.planner[key];
                            if (typeof addActivity === 'function') { addActivity(dd, 'planner', 'Cleared ' + d + ' ' + h + ' (in Trash)'); saveData(dd); }
                            updateTrashCount();
                        }
                    } else {
                        dd.planner[key] = newVal.trim();
                    }
                    saveData(dd);
                    renderPlanner();
                });
                cell.addEventListener('contextmenu', function (e) {
                    if (!val) return;
                    e.preventDefault();
                    var dd = loadData();
                    if (dd.planner[key]) {
                        if (typeof pushToTrash === 'function') pushToTrash(dd, 'planner', { day: d, hour: h, text: dd.planner[key] }, d + ' ' + h + ' — ' + dd.planner[key]);
                        delete dd.planner[key];
                        if (typeof addActivity === 'function') { addActivity(dd, 'planner', 'Cleared ' + d + ' ' + h + ' (in Trash)'); saveData(dd); }
                        updateTrashCount();
                        renderPlanner();
                        if (typeof window.__ehToast === 'function') window.__ehToast('Moved to Trash — restore it from the Trash button');
                    }
                });
                grid.appendChild(cell);
            });
        });
    }
    window.renderPlannerGrid = renderPlanner;

    /* ---------------- CSS + settings row ---------------- */
    if (!document.getElementById('plannerV5Styles')) {
        var st = document.createElement('style');
        st.id = 'plannerV5Styles';
        st.textContent =
            '.pln-settings{display:flex;gap:.9rem;flex-wrap:wrap;align-items:center;background:var(--surface-2,rgba(148,163,184,.05));border:1px solid var(--line,rgba(148,163,184,.14));border-radius:12px;padding:.65rem .9rem;margin-bottom:.8rem;font-size:.8rem;color:var(--muted,#8d9aa9)}' +
            '.pln-settings b{font:700 .68rem var(--font,sans-serif);text-transform:uppercase;letter-spacing:.1em;color:var(--faint,#7a8a9e);margin-right:.1rem}' +
            '.pln-settings select{background:var(--panel-2,#0B0F1A);border:1px solid var(--line,#2a3648);color:var(--ink,#edf2f7);border-radius:8px;padding:.3rem .5rem;font:500 12.5px var(--font,inherit);cursor:pointer}' +
            '.pln-settings label{display:inline-flex;align-items:center;gap:.35rem;cursor:pointer;user-select:none}' +
            '.pln-settings input[type=checkbox]{accent-color:var(--accent,#3fd2b0);width:14px;height:14px;cursor:pointer}' +
            '.planner-cell.life{background:rgba(127,179,217,.12) !important;border-color:rgba(127,179,217,.4) !important;color:var(--ink-2,#cfd9e3) !important;font-size:.72rem !important;font-weight:600}' +
            '.ai-cell.ai-life{font-size:.72rem !important;font-weight:600}' +
            '.fbt-toast{position:fixed;bottom:24px;left:50%;transform:translate(-50%,12px);background:var(--surface-raised,#101623);border:1px solid var(--line,#2a3648);color:var(--ink,#edf2f7);padding:.7rem 1.2rem;border-radius:10px;font:600 13px var(--font,sans-serif);opacity:0;transition:all .25s;z-index:10050;pointer-events:none}' +
            '.fbt-toast.show{opacity:1;transform:translate(-50%,0)}' +
            '.planner-analytics{display:flex;gap:.6rem;flex-wrap:wrap;margin:.8rem 0}' +
            '.pa-stat{background:var(--surface-2,rgba(148,163,184,.06));border:1px solid var(--line,rgba(148,163,184,.15));border-radius:10px;padding:.45rem .8rem;min-width:80px}' +
            '.pa-label{display:block;font:700 9.5px var(--font,sans-serif);text-transform:uppercase;letter-spacing:.12em;color:var(--faint,#7a8a9e)}' +
            '.pa-val{font:700 16px var(--font,sans-serif);color:var(--ink,#edf2f7)}' +
            '.planner-warnings{margin:.4rem 0 .8rem}' +
            '.pw-item{font:600 12.5px var(--font,sans-serif);color:var(--warn,#f0b46a);padding:.25rem 0}' +
            '.planner-ai-preview{display:grid;gap:4px;margin:.6rem 0}' +
            '.ai-label{font:700 11px var(--font,sans-serif);color:var(--faint,#7a8a9e);display:flex;align-items:center;justify-content:center;text-align:center}' +
            '.ai-cell{border:1px solid var(--line,rgba(148,163,184,.16));border-radius:8px;min-height:40px;padding:.25rem;font:600 11.5px/1.25 var(--font,sans-serif);color:var(--ink,#edf2f7);display:flex;align-items:center;text-align:center;word-break:break-word}' +
            '.ai-cell.empty{opacity:.35;border-style:dashed}' +
            '.planner-legend{display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.6rem}' +
            '.legend-pill{border:1px solid;border-radius:999px;padding:.18rem .65rem;font:600 11.5px var(--font,sans-serif)}' +
            '.planner-variants{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin-top:.9rem}' +
            '.pv-label{font:700 11px var(--font,sans-serif);text-transform:uppercase;letter-spacing:.1em;color:var(--faint,#7a8a9e)}' +
            '.pv-btn{background:var(--surface-2,rgba(148,163,184,.06));border:1px solid var(--line,#2a3648);color:var(--ink-2,#cfd9e3);border-radius:999px;padding:.35rem .85rem;font:600 12px var(--font,sans-serif);cursor:pointer}' +
            '.pv-btn:hover{border-color:var(--accent,#3fd2b0);color:var(--accent,#3fd2b0)}' +
            '.planner-ai-actions{display:flex;gap:.6rem;flex-wrap:wrap;margin-top:.9rem}' +
            '.planner-ai-summary{font:500 13.5px/1.65 var(--font,sans-serif);color:var(--ink-2,#cfd9e3);margin-bottom:.5rem}' +
            '.planner-ai-summary .tag{display:inline-block;background:var(--accent-soft,rgba(63,210,176,.12));border:1px solid rgba(63,210,176,.3);color:var(--accent,#3fd2b0);border-radius:999px;padding:.1rem .55rem;font:600 11.5px var(--font,sans-serif);margin:.1rem 0}' +
            '.planner-mode-chips{display:flex;gap:.45rem;flex-wrap:wrap;align-items:center;margin:.55rem 0 .2rem}' +
            '.pmc-label{font:700 10.5px var(--font,sans-serif);text-transform:uppercase;letter-spacing:.12em;color:var(--faint,#7a8a9e);margin-right:.2rem}' +
            '.planner-mode-chips .planner-chip{background:var(--surface-2,rgba(148,163,184,.06));border:1px solid var(--line,#2a3648);color:var(--ink-2,#cfd9e3);border-radius:999px;padding:.32rem .8rem;font:600 12px var(--font,sans-serif);cursor:pointer}' +
            '.planner-mode-chips .planner-chip:hover{border-color:var(--accent,#3fd2b0);color:var(--accent,#3fd2b0)}';
        document.head.appendChild(st);
    }
    (function injectSettings() {
        var inputEl = document.getElementById('plannerAiInput');
        var inputRow = inputEl ? inputEl.parentNode : null;
        if (inputRow && !document.getElementById('plnWake')) {
            var set = document.createElement('div');
            set.className = 'pln-settings';
            set.innerHTML = '<b>Daily life</b>' +
                '<span>Wake <select id="plnWake">' + [5, 6, 7, 8, 9, 10].map(function (h) { return '<option value="' + h + '"' + (h === 6 ? ' selected' : '') + '>' + h + ':00</option>'; }).join('') + '</select></span>' +
                '<span>Sleep <select id="plnSleep">' + [20, 21, 22, 23].map(function (h) { return '<option value="' + h + '"' + (h === 23 ? ' selected' : '') + '>' + (h === 23 ? '23:00' : h + ':00') + '</option>'; }).join('') + '</select></span>' +
                '<label><input type="checkbox" id="plnPrayers" checked> 🕌 Prayers ×5</label>' +
                '<label><input type="checkbox" id="plnSports" checked> 🏃 Sports</label>' +
                '<label><input type="checkbox" id="plnRest" checked> 😌 Rest</label>';
            inputRow.parentNode.insertBefore(set, inputRow);
        }
    })();

    /* the injected "Examples" chip row was removed on request —
       the app's own preset chips (below the command box) remain.
       also strip any stray copy left behind by an older cached version */
    (function removeExampleChips() {
        var stray = document.getElementById('plannerModeChips');
        if (stray && stray.parentNode) stray.parentNode.removeChild(stray);
    })();

    /* ---------------- wire buttons (once) ---------------- */
    (function wireOnce() {
        var inputEl = document.getElementById('plannerAiInput');
        var btn = document.getElementById('plannerAiBtn');
        var resetBtn = document.getElementById('resetPlannerBtn');
        if (inputEl && !inputEl.dataset.plannerV5) {
            inputEl.dataset.plannerV5 = '1';
            inputEl.addEventListener('keydown', function (e) {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); generate(); }
            });
        }
        if (btn && !btn.dataset.plannerV5) {
            btn.dataset.plannerV5 = '1';
            btn.addEventListener('click', generate);
        }
        document.querySelectorAll('.planner-chip').forEach(function (chip) {
            if (chip.dataset.plannerV5) return;
            chip.dataset.plannerV5 = '1';
            chip.addEventListener('click', function () {
                var inp = document.getElementById('plannerAiInput');
                if (inp) inp.value = this.dataset.prompt || this.getAttribute('data-prompt') || '';
                generate();
            });
        });
        if (resetBtn && !resetBtn.dataset.plannerV5) {
            resetBtn.dataset.plannerV5 = '1';
            resetBtn.addEventListener('click', function () {
                var data = loadData();
                var keys = Object.keys(data.planner || {});
                if (!keys.length) { alert('The planner is already empty.'); return; }
                if (!confirm('Reset the whole planner?\nYour current plan (' + keys.length + ' filled cells) will move to the Trash — you can restore it any time.')) return;
                if (typeof pushToTrash === 'function') {
                    pushToTrash(data, 'planner-full', { cells: JSON.parse(JSON.stringify(data.planner)) }, 'Full planner (' + keys.length + ' cells)');
                }
                data.planner = {};
                if (typeof addActivity === 'function') { addActivity(data, 'planner_reset', 'Reset the planner (previous plan in Trash)'); saveData(data); }
                renderPlanner();
                updateTrashCount();
                if (typeof window.__ehToast === 'function') window.__ehToast('Planner reset — old plan is in Trash');
            });
        }
    })();

    renderPlanner()
}

// ================================================================
// FLASHCARDS v2 — professional spaced-repetition flashcards
//   • Decks: create / rename / delete (→ Trash) / search / stats
//   • Cards: add / edit / delete per card (card delete → Trash)
//   • Review: due-first queue (or all cards), flip card, progress bar,
//     keyboard (Space = flip · 1 Hard · 2 Good · 3 Easy)
//   • SM-2-style scheduling with ease factor (adapts to you)
//   • Session summary: reviewed, ratings, next-due info
//   • AUTO-GENERATE v2: real Q/A extraction from notes
//       – definitions ("X is Y" → What is X?)
//       – "term: meaning" lines → Q/A
//       – cloze deletion from key sentences
//       – provider-AI path when configured, offline engine otherwise
// ================================================================
function setupFlashcards() {
    var list = document.getElementById('flashcardList');
    if (!list) return;

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
    function todayStr() { return new Date().toISOString().slice(0, 10); }
    function uid() { return Date.now().toString(36) + Math.random().toString(36).substr(2, 5); }
    function deckById(data, id) { return data.flashcards.decks.find(function (d) { return d.id === id; }); }
    function cardStats(deck) {
        var due = deck.cards.filter(function (c) { return (c.dueDate || todayStr()) <= todayStr(); }).length;
        var mastered = deck.cards.filter(function (c) { return (c.level || 0) >= 4; }).length;
        return { total: deck.cards.length, due: due, mastered: mastered };
    }
    function nextDue(deck) {
        var future = deck.cards.map(function (c) { return c.dueDate || todayStr(); }).sort();
        return future.length ? future[future.length - 1] : null;
    }

    /* ---------------- injected styles ---------------- */
    if (!document.getElementById('fcV2Styles')) {
        var st = document.createElement('style');
        st.id = 'fcV2Styles';
        st.textContent =
            '.fc-toolbar{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin-bottom:.8rem}' +
            '.fc-search{flex:1;min-width:160px;max-width:280px;background:var(--surface-2,rgba(148,163,184,.06));border:1px solid var(--line,#2a3648);border-radius:999px;padding:.45rem .95rem;color:var(--ink,#edf2f7);font:500 13px var(--font,sans-serif);outline:none}' +
            '.fc-deck{background:var(--surface-2,rgba(148,163,184,.05));border:1px solid var(--line,rgba(148,163,184,.16));border-radius:14px;padding:1rem;margin-bottom:.8rem;transition:border-color .15s}' +
            '.fc-deck:hover{border-color:rgba(63,210,176,.4)}' +
            '.fc-deck-head{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap}' +
            '.fc-deck-name{font:700 16px var(--font,sans-serif);color:var(--ink,#edf2f7);margin:0}' +
            '.fc-deck-stats{display:flex;gap:.45rem;flex-wrap:wrap;margin:.5rem 0 .7rem}' +
            '.fc-pill{border-radius:999px;padding:.14rem .6rem;font:600 11.5px var(--font,sans-serif);border:1px solid}' +
            '.fc-pill.due{background:rgba(240,180,106,.12);border-color:rgba(240,180,106,.4);color:var(--warn,#f0b46a)}' +
            '.fc-pill.total{background:rgba(125,211,252,.1);border-color:rgba(125,211,252,.35);color:#7dd3fc}' +
            '.fc-pill.mastered{background:rgba(99,230,190,.1);border-color:rgba(99,230,190,.35);color:#6ee7b7}' +
            '.fc-deck-actions{display:flex;gap:.45rem;flex-wrap:wrap}' +
            '.fc-cards{margin-top:.8rem;border-top:1px dashed var(--line,rgba(148,163,184,.2));padding-top:.7rem}' +
            '.fc-card-row{display:flex;align-items:center;gap:.55rem;padding:.42rem 0;border-bottom:1px solid var(--line,rgba(148,163,184,.09));font:500 13px var(--font,sans-serif);color:var(--ink-2,#cfd9e3)}' +
            '.fc-card-row:last-child{border-bottom:none}' +
            '.fc-front{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;color:var(--ink,#edf2f7)}' +
            '.fc-back{flex:1.4;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted,#8d9aa9)}' +
            '.fc-lvl{font:700 10.5px var(--mono,monospace);color:var(--faint,#7a8a9e);white-space:nowrap}' +
            '.fc-addrow{display:flex;gap:.45rem;flex-wrap:wrap;margin-top:.7rem}' +
            '.fc-addrow input{flex:1;min-width:140px;background:var(--surface-2,rgba(148,163,184,.06));border:1px solid var(--line,#2a3648);border-radius:9px;padding:.5rem .7rem;color:var(--ink,#edf2f7);font:500 13px var(--font,inherit);outline:none}' +
            '.fc-addrow input:focus{border-color:var(--accent,#3fd2b0)}' +
            '.fc-review-head{display:flex;align-items:center;justify-content:space-between;gap:.6rem;margin-bottom:.7rem}' +
            '.fc-progress{height:7px;background:rgba(148,163,184,.14);border-radius:999px;overflow:hidden;flex:1;margin:0 .8rem}' +
            '.fc-progress i{display:block;height:100%;background:var(--accent,#3fd2b0);border-radius:999px;transition:width .3s}' +
            '.fc-card{background:var(--surface-raised,rgba(13,22,37,.7));border:1px solid var(--line,rgba(148,163,184,.22));border-radius:16px;padding:2rem 1.4rem;min-height:180px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;cursor:pointer;transition:border-color .15s, transform .12s;user-select:none}' +
            '.fc-card:active{transform:scale(.99)}' +
            '.fc-face{font:650 18px/1.55 var(--font,inherit);color:var(--ink,#edf2f7);max-width:640px;word-break:break-word}' +
            '.fc-face.back{color:var(--accent,#3fd2b0)}' +
            '.fc-hint{font:600 10.5px var(--font,sans-serif);text-transform:uppercase;letter-spacing:.12em;color:var(--faint,#7a8a9e);margin-top:.9rem}' +
            '.fc-diff{display:flex;gap:.5rem;justify-content:center;margin-top:1rem;flex-wrap:wrap}' +
            '.fc-diff button{border-radius:10px;padding:.55rem 1.1rem;font:700 13px var(--font,sans-serif);cursor:pointer;border:1px solid;transition:all .15s}' +
            '.fc-diff .d1{background:rgba(252,165,165,.1);border-color:rgba(252,165,165,.4);color:#fca5a5}' +
            '.fc-diff .d2{background:rgba(240,180,106,.1);border-color:rgba(240,180,106,.4);color:var(--warn,#f0b46a)}' +
            '.fc-diff .d3{background:rgba(99,230,190,.1);border-color:rgba(99,230,190,.4);color:#6ee7b7}' +
            '.fc-diff button:hover{filter:brightness(1.25)}' +
            '.fc-diff button:disabled{opacity:.35;cursor:not-allowed}' +
            '.fc-summary{text-align:center;padding:1.4rem 0}' +
            '.fc-summary h3{font:700 20px var(--font,sans-serif);color:var(--ink,#edf2f7);margin:0 0 .6rem}' +
            '.fc-sum-stats{display:flex;gap:.6rem;justify-content:center;flex-wrap:wrap;margin:.8rem 0}' +
            '.fc-empty-review{padding:1.6rem;text-align:center;color:var(--muted,#8d9aa9);font-size:14px}';
        document.head.appendChild(st);
    }

    /* ---------------- state ---------------- */
    var browseDeckId = null, deckQuery = '';

    /* ---------------- deck list ---------------- */
    function renderFlashcards() {
        var data = loadData();
        if (!data.flashcards || !data.flashcards.decks) data.flashcards = { decks: [] };

        var addBtn = document.getElementById('addDeckBtn');
        var autoBtn = document.getElementById('autoGenFlashcardsBtn');
        if (addBtn && !addBtn.dataset.fcHooked) {
            addBtn.dataset.fcHooked = '1';
            addBtn.addEventListener('click', function () {
                var name = prompt('Deck name:', 'New deck');
                if (!name || !name.trim()) return;
                var d = loadData();
                d.flashcards.decks.push({ id: uid(), name: name.trim().slice(0, 40), cards: [], createdAt: new Date().toISOString() });
                if (typeof addActivity === 'function') addActivity(d, 'flashcard', 'Created deck "' + name.trim() + '"');
                saveData(d);
                renderFlashcards();
            });
        }
        if (autoBtn && !autoBtn.dataset.fcHooked) {
            autoBtn.dataset.fcHooked = '1';
            autoBtn.addEventListener('click', function () { if (typeof autoGenerateFlashcards === 'function') autoGenerateFlashcards(); });
        }

        var decks = data.flashcards.decks.filter(function (d) {
            return !deckQuery || d.name.toLowerCase().indexOf(deckQuery) !== -1;
        });

        var toolbar = '<div class="fc-toolbar">' +
            '<input id="fcSearch" class="fc-search" placeholder="🔍 Search decks…" value="' + esc(deckQuery) + '">' +
            '</div>';

        var emptyEl = document.getElementById('flashcardEmpty');
        if (!data.flashcards.decks.length) {
            list.innerHTML = '<p class="empty-state">No decks yet — create one or auto-generate from your notes.</p>';
            if (emptyEl) emptyEl.style.display = '';
            return;
        }
        if (emptyEl) emptyEl.style.display = 'none';

        if (!decks.length) {
            list.innerHTML = toolbar + '<p class="empty-state">No deck matches “' + esc(deckQuery) + '”.</p>';
            hookToolbar();
            return;
        }

        list.innerHTML = toolbar + decks.map(function (deck) {
            var s = cardStats(deck);
            return '<div class="fc-deck" data-deckcard="' + deck.id + '">' +
                '<div class="fc-deck-head">' +
                    '<h3 class="fc-deck-name">' + esc(deck.name) + '</h3>' +
                    '<div class="fc-deck-actions">' +
                        '<button class="btn-primary-sm" data-review="' + deck.id + '"' + (s.total ? '' : ' disabled style="opacity:.4;cursor:not-allowed"') + '>▶ Review' + (s.due ? ' (' + s.due + ')' : '') + '</button>' +
                        '<button class="btn-primary-sm" data-reviewall="' + deck.id + '"' + (s.total ? '' : ' disabled style="opacity:.4;cursor:not-allowed"') + '>All ' + s.total + '</button>' +
                        '<button class="btn-primary-sm" data-browse="' + deck.id + '">' + (browseDeckId === deck.id ? '▲ Cards' : '▼ Cards') + '</button>' +
                        '<button class="btn-primary-sm" data-rename="' + deck.id + '">✎</button>' +
                        '<button class="btn-danger-sm" data-deckdel="' + deck.id + '">🗑</button>' +
                    '</div>' +
                '</div>' +
                '<div class="fc-deck-stats">' +
                    '<span class="fc-pill total">' + s.total + ' cards</span>' +
                    '<span class="fc-pill due">' + s.due + ' due today</span>' +
                    '<span class="fc-pill mastered">' + s.mastered + ' mastered</span>' +
                '</div>' +
                (browseDeckId === deck.id ? renderCards(deck) : '') +
            '</div>';
        }).join('');
        hookToolbar();
    }

    function renderCards(deck) {
        if (!deck.cards.length) {
            return '<div class="fc-cards"><p class="empty-state">No cards in this deck yet — add the first one below.</p>' + addRow(deck.id) + '</div>';
        }
        var rows = deck.cards.map(function (c) {
            return '<div class="fc-card-row">' +
                '<span class="fc-front" title="' + esc(c.front) + '">' + esc(c.front) + '</span>' +
                '<span class="fc-back" title="' + esc(c.back) + '">' + esc(c.back) + '</span>' +
                '<span class="fc-lvl">L' + (c.level || 0) + ' · ' + esc(c.dueDate || '?') + '</span>' +
                '<button class="btn-primary-sm" data-cardedit="' + c.id + '">✎</button>' +
                '<button class="btn-danger-sm" data-carddel="' + c.id + '">🗑</button>' +
            '</div>';
        }).join('');
        return '<div class="fc-cards">' + rows + addRow(deck.id) + '</div>';
    }
    function addRow(deckId) {
        return '<div class="fc-addrow">' +
            '<input type="text" id="fcFront_' + deckId + '" placeholder="Front (question / term)">' +
            '<input type="text" id="fcBack_' + deckId + '" placeholder="Back (answer)">' +
            '<button class="btn-primary-sm" data-addcard="' + deckId + '">➕ Add card</button>' +
        '</div>';
    }

    function hookToolbar() {
        var search = document.getElementById('fcSearch');
        if (search && !search.dataset.fcHooked) {
            search.dataset.fcHooked = '1';
            search.addEventListener('input', function () { deckQuery = this.value.trim().toLowerCase(); renderFlashcardsKeepSearch(); });
        }
        if (!list.dataset.fcHooked) {
            list.dataset.fcHooked = '1';
            list.addEventListener('click', function (e) {
                var t = e.target;
                var rv = t.closest('[data-review]');
                if (rv) { startReview(rv.dataset.review, false); return; }
                var ra = t.closest('[data-reviewall]');
                if (ra) { startReview(ra.dataset.reviewall, true); return; }
                var br = t.closest('[data-browse]');
                if (br) { browseDeckId = (browseDeckId === br.dataset.browse) ? null : br.dataset.browse; renderFlashcards(); return; }
                var rn = t.closest('[data-rename]');
                if (rn) {
                    var d1 = loadData();
                    var k1 = deckById(d1, rn.dataset.rename);
                    if (!k1) return;
                    var nn = prompt('Rename deck:', k1.name);
                    if (nn && nn.trim()) { k1.name = nn.trim().slice(0, 40); saveData(d1); renderFlashcards(); }
                    return;
                }
                var dd = t.closest('[data-deckdel]');
                if (dd) {
                    var d2 = loadData();
                    var k2 = deckById(d2, dd.dataset.deckdel);
                    if (!k2) return;
                    if (!confirm('Move deck "' + k2.name + '" (' + k2.cards.length + ' cards) to the Trash?')) return;
                    if (typeof pushToTrash === 'function') pushToTrash(d2, 'flashcards', JSON.parse(JSON.stringify(k2)), 'Deck: ' + k2.name);
                    d2.flashcards.decks = d2.flashcards.decks.filter(function (x) { return x.id !== k2.id; });
                    if (browseDeckId === k2.id) browseDeckId = null;
                    if (typeof addActivity === 'function') addActivity(d2, 'delete', 'Moved deck "' + k2.name + '" to Trash');
                    saveData(d2); updateTrashCount(); renderFlashcards();
                    if (typeof window.__ehToast === 'function') window.__ehToast('Deck moved to Trash');
                    return;
                }
                var ce = t.closest('[data-cardedit]');
                if (ce) {
                    var d3 = loadData();
                    var found3 = null;
                    d3.flashcards.decks.forEach(function (dk) { var c = dk.cards.find(function (x) { return x.id === ce.dataset.cardedit; }); if (c) found3 = { deck: dk, card: c }; });
                    if (!found3) return;
                    var nf = prompt('Edit FRONT:', found3.card.front);
                    if (nf === null) return;
                    var nb = prompt('Edit BACK:', found3.card.back);
                    if (nb === null) return;
                    if (nf.trim()) found3.card.front = nf.trim();
                    if (nb.trim()) found3.card.back = nb.trim();
                    saveData(d3); renderFlashcards();
                    return;
                }
                var cd = t.closest('[data-carddel]');
                if (cd) {
                    var d4 = loadData();
                    var found4 = null;
                    d4.flashcards.decks.forEach(function (dk) { var c = dk.cards.find(function (x) { return x.id === cd.dataset.carddel; }); if (c) found4 = { deck: dk, card: c }; });
                    if (!found4) return;
                    if (!confirm('Move card "' + found4.card.front.slice(0, 40) + '" to the Trash?')) return;
                    if (typeof pushToTrash === 'function') pushToTrash(d4, 'flashcard-card', { deckId: found4.deck.id, deckName: found4.deck.name, card: JSON.parse(JSON.stringify(found4.card)) }, found4.card.front.slice(0, 40));
                    found4.deck.cards = found4.deck.cards.filter(function (x) { return x.id !== found4.card.id; });
                    if (typeof addActivity === 'function') addActivity(d4, 'delete', 'Moved flashcard to Trash (deck "' + found4.deck.name + '")');
                    saveData(d4); updateTrashCount(); renderFlashcards();
                    if (typeof window.__ehToast === 'function') window.__ehToast('Card moved to Trash');
                    return;
                }
                var ac = t.closest('[data-addcard]');
                if (ac) {
                    var deckId = ac.dataset.addcard;
                    var front = document.getElementById('fcFront_' + deckId);
                    var back = document.getElementById('fcBack_' + deckId);
                    if (!front || !back) return;
                    if (!front.value.trim() || !back.value.trim()) { front.value.trim() ? back.focus() : front.focus(); return; }
                    var d5 = loadData();
                    var k5 = deckById(d5, deckId);
                    if (!k5) return;
                    k5.cards.push({ id: uid(), front: front.value.trim().slice(0, 300), back: back.value.trim().slice(0, 1000), dueDate: todayStr(), level: 0, ease: 2.5, reps: 0 });
                    saveData(d5);
                    renderFlashcards();
                    var again = document.getElementById('fcFront_' + deckId);
                    if (again) again.focus();
                    return;
                }
            });
        }
    }
    function renderFlashcardsKeepSearch() {
        var box = document.getElementById('fcSearch');
        var pos = box ? box.selectionStart : null;
        renderFlashcards();
        var nb = document.getElementById('fcSearch');
        if (nb && pos !== null) { nb.focus(); try { nb.setSelectionRange(pos, pos); } catch (e) {} }
    }

    /* ---------------- review mode ---------------- */
    var reviewState = null;

    function scheduleCard(card, diff) {
        /* SM-2-style: adapt ease, grow intervals, recover after lapses */
        if (card.ease === undefined) card.ease = 2.5;
        if (card.reps === undefined) card.reps = 0;
        var level = card.level || 0;
        var baseDays = [1, 2, 4, 8, 16, 32, 64][Math.min(6, level)];
        var days;
        if (diff === 1) {                     /* Hard */
            card.ease = Math.max(1.3, card.ease - 0.15);
            level = Math.max(0, level - 1);
            days = Math.max(1, Math.round(baseDays * 0.6 * (card.ease / 2.5)));
        } else if (diff === 2) {              /* Good */
            level = Math.min(6, level + 1);
            days = Math.max(1, Math.round([1, 2, 4, 8, 16, 32, 64][Math.min(6, level)] * (card.ease / 2.5)));
        } else {                              /* Easy */
            card.ease = Math.min(3.2, card.ease + 0.12);
            level = Math.min(6, level + 1);
            days = Math.max(2, Math.round([1, 2, 4, 8, 16, 32, 64][Math.min(6, level)] * 1.35 * (card.ease / 2.5)));
        }
        card.level = level;
        card.reps++;
        var d = new Date();
        d.setDate(d.getDate() + days);
        card.dueDate = d.toISOString().slice(0, 10);
        card.lastReviewed = todayStr();
    }

    function startReview(deckId, allCards) {
        var data = loadData();
        var deck = deckById(data, deckId);
        if (!deck || !deck.cards.length) return;
        var today = todayStr();
        var queue = allCards
            ? deck.cards.slice()
            : deck.cards.filter(function (c) { return (c.dueDate || today) <= today; });
        if (!allCards) queue = queue.concat();       /* keep order: oldest due first */
        queue.sort(function (a, b) { return (a.dueDate || today) < (b.dueDate || today) ? -1 : 1; });
        if (!queue.length) {
            var rv0 = document.getElementById('flashcardReview');
            if (rv0) {
                rv0.classList.remove('hidden');
                rv0.style.display = 'block';
                rv0.innerHTML = '<div class="fc-empty-review">🎉 Nothing due in <b>' + esc(deck.name) + '</b> right now.<br><br><button class="btn-primary" id="fcReviewAllNow">Review all ' + deck.cards.length + ' cards anyway</button> <button class="btn-danger" id="fcBackDecks0">Back to decks</button></div>';
                document.getElementById('fcReviewAllNow').addEventListener('click', function () { startReview(deckId, true); });
                document.getElementById('fcBackDecks0').addEventListener('click', endReview);
            } else {
                alert('No cards due for review!');
            }
            return;
        }
        reviewState = { deckId: deckId, deckName: deck.name, queue: queue, i: 0, flipped: false, ratings: { 1: 0, 2: 0, 3: 0 } };
        var rv = document.getElementById('flashcardReview');
        if (!rv) return;
        rv.classList.remove('hidden');
        rv.style.display = 'block';
        renderReviewCard();
        if (!document.body.dataset.fcKeyHooked) {
            document.body.dataset.fcKeyHooked = '1';
            document.addEventListener('keydown', function (e) {
                if (!reviewState) return;
                if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flipCard(); }
                else if (e.key === '1' || e.key === '2' || e.key === '3') {
                    if (reviewState.flipped) rateCard(parseInt(e.key, 10));
                }
            });
        }
    }
    function renderReviewCard() {
        var rv = document.getElementById('flashcardReview');
        var st = reviewState;
        if (!rv || !st) return;
        if (st.i >= st.queue.length) { renderReviewSummary(); return; }
        var card = st.queue[st.i];
        rv.innerHTML =
            '<div class="fc-review-head">' +
                '<b style="font:700 14px var(--font,sans-serif);color:var(--ink,#edf2f7)">' + esc(st.deckName) + '</b>' +
                '<div class="fc-progress"><i style="width:' + Math.round(st.i / st.queue.length * 100) + '%"></i></div>' +
                '<span style="font:700 12px var(--mono,monospace);color:var(--faint,#7a8a9e)">' + (st.i + 1) + ' / ' + st.queue.length + '</span>' +
                '<button class="btn-danger-sm" id="fcEndReview">✕ End</button>' +
            '</div>' +
            '<div class="fc-card" id="fcFlip">' +
                '<div class="fc-face" id="reviewFront">' + esc(card.front) + '</div>' +
                (st.flipped ? '<div class="fc-face back" id="reviewBack" style="margin-top:1rem;padding-top:1rem;border-top:1px dashed rgba(148,163,184,.25)">' + esc(card.back) + '</div>' : '') +
                '<div class="fc-hint">' + (st.flipped ? 'How well did you remember?' : 'Click or press Space to flip') + '</div>' +
            '</div>' +
            '<div class="fc-diff">' +
                '<button class="d1" data-diff="1"' + (st.flipped ? '' : ' disabled') + '>1 · Hard</button>' +
                '<button class="d2" data-diff="2"' + (st.flipped ? '' : ' disabled') + '>2 · Good</button>' +
                '<button class="d3" data-diff="3"' + (st.flipped ? '' : ' disabled') + '>3 · Easy</button>' +
            '</div>';
        document.getElementById('fcEndReview').addEventListener('click', endReview);
        document.getElementById('fcFlip').addEventListener('click', function (e) {
            if (e.target.closest('button')) return;
            flipCard();
        });
        rv.querySelectorAll('.fc-diff button').forEach(function (b) {
            b.addEventListener('click', function () { rateCard(parseInt(this.dataset.diff, 10)); });
        });
    }
    function flipCard() {
        if (!reviewState) return;
        reviewState.flipped = !reviewState.flipped;
        renderReviewCard();
    }
    function rateCard(diff) {
        var st = reviewState;
        if (!st || !st.flipped) return;
        var card = st.queue[st.i];
        var data = loadData();
        var deck = deckById(data, st.deckId);
        if (deck) {
            var live = deck.cards.find(function (c) { return c.id === card.id; });
            if (live) scheduleCard(live, diff);
            saveData(data);
        }
        st.ratings[diff]++;
        st.i++;
        st.flipped = false;
        renderReviewCard();
    }
    function renderReviewSummary() {
        var rv = document.getElementById('flashcardReview');
        var st = reviewState;
        if (!rv || !st) return;
        var total = st.queue.length;
        var goodish = st.ratings[2] + st.ratings[3];
        var acc = total ? Math.round(goodish / total * 100) : 0;
        rv.innerHTML =
            '<div class="fc-summary">' +
                '<h3>🎉 Review complete!</h3>' +
                '<p style="color:var(--muted,#8d9aa9);font-size:14px;">Deck: <b style="color:var(--ink,#edf2f7)">' + esc(st.deckName) + '</b></p>' +
                '<div class="fc-sum-stats">' +
                    '<span class="fc-pill total">' + total + ' reviewed</span>' +
                    '<span class="fc-pill due">' + st.ratings[1] + ' hard</span>' +
                    '<span class="fc-pill total">' + st.ratings[2] + ' good</span>' +
                    '<span class="fc-pill mastered">' + st.ratings[3] + ' easy</span>' +
                    '<span class="fc-pill mastered">' + acc + '% recall</span>' +
                '</div>' +
                '<p style="color:var(--faint,#7a8a9e);font-size:12.5px;">Cards are scheduled with spaced repetition — come back tomorrow for the hard ones.</p>' +
                '<button class="btn-primary" id="fcBackDecks" style="margin-top:.6rem;">Back to decks</button>' +
            '</div>';
        document.getElementById('fcBackDecks').addEventListener('click', endReview);
        reviewState = null;
    }
    function endReview() {
        reviewState = null;
        var rv = document.getElementById('flashcardReview');
        if (rv) { rv.classList.add('hidden'); rv.style.display = 'none'; rv.innerHTML = ''; }
        renderFlashcards();
    }
    window.renderFlashcards = renderFlashcards;
    renderFlashcards();
}


// ================================================================
// READING LIST v2 — professional reading tracker
//   • Add / edit / mark read · favorites ★ · search · filters
//   • Progress bar (X of Y read) · open-link safe
//   • Delete → Trash (restorable) · "Forever" permanent delete
//   • Clear-all → Trash · empty state always in sync
// ================================================================
function setupReading() {
    var form = document.getElementById('readingForm');
    if (!form) return;

    if (!document.getElementById('rdV2Styles')) {
        var stl = document.createElement('style');
        stl.id = 'rdV2Styles';
        stl.textContent =
            '.rd-progress{display:flex;align-items:center;gap:.7rem;margin-bottom:.7rem}' +
            '.rd-progress-bar{flex:1;max-width:340px;height:8px;background:rgba(148,163,184,.14);border-radius:999px;overflow:hidden}' +
            '.rd-progress-bar i{display:block;height:100%;background:var(--accent,#3fd2b0);border-radius:999px;transition:width .35s}' +
            '.rd-progress-label{font:700 12px var(--font,sans-serif);color:var(--muted,#8d9aa9);white-space:nowrap}' +
            '.rd-toolbar{display:flex;gap:.45rem;flex-wrap:wrap;align-items:center;margin-bottom:.9rem}' +
            '.rd-search{max-width:250px;border-radius:999px;padding:.42rem .95rem;font:500 13px var(--font,inherit)}' +
            '.rd-item{align-items:center}' +
            '.rd-read .rd-title{opacity:.6;text-decoration:line-through}' +
            '.rd-fav{background:transparent;border:none;font-size:17px;cursor:pointer;color:var(--faint,#7a8a9e);padding:0 .1rem;line-height:1}' +
            '.rd-fav.on{color:#fbbf24}' +
            '.rd-title{font:600 14px var(--font,sans-serif);color:var(--ink,#edf2f7)}';
        document.head.appendChild(stl);
    }
    var list = document.getElementById('readingList');
    var editingId = null, filter = 'all', q = '';

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

    function renderReading() {
        var data = loadData();
        data.readingList = data.readingList || [];
        if (editingId && !data.readingList.some(function (r) { return r.id === editingId; })) editingId = null;

        var all = data.readingList;
        var read = all.filter(function (r) { return r.read; }).length;
        var shown = all.filter(function (r) {
            if (filter === 'unread' && r.read) return false;
            if (filter === 'read' && !r.read) return false;
            if (filter === 'fav' && !r.fav) return false;
            if (q) {
                var hay = ((r.title || '') + ' ' + (r.subject || '') + ' ' + (r.tags || []).join(' ')).toLowerCase();
                if (hay.indexOf(q) === -1) return false;
            }
            return true;
        }).sort(function (a, b) { return (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (a.read ? 1 : 0) - (b.read ? 1 : 0); });

        var pct = all.length ? Math.round(read / all.length * 100) : 0;
        var toolbar =
            '<div class="rd-progress"><div class="rd-progress-bar"><i style="width:' + pct + '%"></i></div>' +
            '<span class="rd-progress-label">' + read + ' / ' + all.length + ' read · ' + pct + '%</span></div>' +
            '<div class="rd-toolbar">' +
                '<input id="rdSearch" class="input-dark rd-search" placeholder="🔍 Search title, subject, tag…" value="' + esc(q) + '">' +
                '<button class="as-filter' + (filter === 'all' ? ' on' : '') + '" data-filter="all">All <b>' + all.length + '</b></button>' +
                '<button class="as-filter' + (filter === 'unread' ? ' on' : '') + '" data-filter="unread">Unread <b>' + (all.length - read) + '</b></button>' +
                '<button class="as-filter' + (filter === 'read' ? ' on' : '') + '" data-filter="read">Read <b>' + read + '</b></button>' +
                '<button class="as-filter' + (filter === 'fav' ? ' on' : '') + '" data-filter="fav">★ <b>' + all.filter(function (r) { return r.fav; }).length + '</b></button>' +
                (all.length ? '<button id="rdClearAll" class="as-mini">Clear all → Trash</button>' : '') +
            '</div>';

        var emptyEl = document.getElementById('readingEmpty');
        if (!all.length) {
            list.innerHTML = toolbar + '<p class="empty-state">' + getTranslation('no_items') + '</p>';
            if (emptyEl) emptyEl.style.display = '';
        } else if (!shown.length) {
            list.innerHTML = toolbar + '<p class="empty-state">Nothing matches this filter.</p>';
            if (emptyEl) emptyEl.style.display = 'none';
        } else {
            list.innerHTML = toolbar + shown.map(function (r) {
                var tags = '<span class="tags">#' + esc(r.subject) + (r.tags || []).map(function (t) { return ' #' + esc(t); }).join('') + '</span>';
                return '<div class="assignment-item rd-item' + (r.read ? ' rd-read' : '') + (editingId === r.id ? ' as-editing' : '') + '">' +
                    '<div class="as-main">' +
                        '<button class="rd-fav' + (r.fav ? ' on' : '') + '" data-fav="' + r.id + '" title="Favorite">' + (r.fav ? '★' : '☆') + '</button>' +
                        '<span class="rd-title">' + esc(r.title) + (r.read ? ' <i class="ph ph-check-circle" aria-hidden="true"></i>' : ' <i class="ph ph-book-open" aria-hidden="true"></i>') + '</span>' +
                        tags +
                    '</div>' +
                    '<div class="as-actions">' +
                        '<a class="btn-primary-sm" href="' + esc(r.url) + '" target="_blank" rel="noopener" style="text-decoration:none;color:#c084fc;">🔗 Open</a>' +
                        '<button class="btn-primary-sm" data-toggle="' + r.id + '">' + (r.read ? 'Unread' : getTranslation('read')) + '</button>' +
                        '<button class="btn-primary-sm" data-edit="' + r.id + '">✎ Edit</button>' +
                        '<button class="btn-danger-sm" data-del="' + r.id + '">🗑 Trash</button>' +
                        '<button class="as-forever" data-purge="' + r.id + '" title="Delete permanently">⌫ Forever</button>' +
                    '</div>' +
                '</div>';
            }).join('');
            if (emptyEl) emptyEl.style.display = 'none';
        }

        if (!list.dataset.rdHooked) {
            list.dataset.rdHooked = '1';
            list.addEventListener('click', function (e) {
                var t = e.target;
                var f = t.closest('[data-filter]');
                if (f) { filter = f.dataset.filter; renderReading(); return; }
                var ca = t.closest('#rdClearAll');
                if (ca) {
                    var dc = loadData();
                    if (!dc.readingList.length) return;
                    if (!confirm('Move all ' + dc.readingList.length + ' reading item(s) to the Trash?')) return;
                    dc.readingList.forEach(function (r) { if (typeof pushToTrash === 'function') pushToTrash(dc, 'reading', r, r.title); });
                    dc.readingList = [];
                    if (typeof addActivity === 'function') addActivity(dc, 'delete', 'Moved all reading items to Trash');
                    saveData(dc); updateTrashCount(); renderReading();
                    if (typeof window.__ehToast === 'function') window.__ehToast('Reading list moved to Trash');
                    return;
                }
                var fv = t.closest('[data-fav]');
                if (fv) {
                    var df = loadData();
                    var rf = df.readingList.find(function (x) { return x.id === fv.dataset.fav; });
                    if (!rf) return;
                    rf.fav = !rf.fav;
                    saveData(df); renderReading(); return;
                }
                var tg = t.closest('[data-toggle]');
                if (tg) {
                    var dt = loadData();
                    var rt = dt.readingList.find(function (x) { return x.id === tg.dataset.toggle; });
                    if (!rt) return;
                    rt.read = !rt.read;
                    if (typeof addActivity === 'function') addActivity(dt, 'reading', (rt.read ? 'Finished reading' : 'Reopened') + ' "' + rt.title + '"');
                    saveData(dt); renderReading(); return;
                }
                var ed = t.closest('[data-edit]');
                if (ed) {
                    var d2 = loadData();
                    var r2 = d2.readingList.find(function (x) { return x.id === ed.dataset.edit; });
                    if (!r2) return;
                    editingId = (editingId === r2.id) ? null : r2.id;
                    if (editingId) {
                        document.getElementById('readTitle').value = r2.title;
                        document.getElementById('readUrl').value = r2.url;
                        document.getElementById('readSubject').value = r2.subject;
                        document.getElementById('readTags').value = (r2.tags || []).join(', ');
                        var sub = form.querySelector('button[type=submit]');
                        if (sub) sub.textContent = '💾 Update';
                    } else {
                        form.reset();
                        var sub2 = form.querySelector('button[type=submit]');
                        if (sub2) sub2.textContent = '➕ Add';
                    }
                    renderReading();
                    return;
                }
                var del = t.closest('[data-del]');
                if (del) {
                    var d3 = loadData();
                    var r3 = d3.readingList.find(function (x) { return x.id === del.dataset.del; });
                    if (!r3) return;
                    if (!confirm('Move "' + r3.title + '" to the Trash?')) return;
                    if (typeof pushToTrash === 'function') pushToTrash(d3, 'reading', r3, r3.title);
                    d3.readingList = d3.readingList.filter(function (x) { return x.id !== r3.id; });
                    if (typeof addActivity === 'function') addActivity(d3, 'delete', 'Moved reading item "' + r3.title + '" to Trash');
                    saveData(d3); updateTrashCount(); renderReading();
                    if (typeof window.__ehToast === 'function') window.__ehToast('Reading item moved to Trash');
                    return;
                }
                var pur = t.closest('[data-purge]');
                if (pur) {
                    var d4 = loadData();
                    var r4 = d4.readingList.find(function (x) { return x.id === pur.dataset.purge; });
                    if (!r4) return;
                    if (!confirm('Permanently delete "' + r4.title + '"?\nThis cannot be undone.')) return;
                    window.__TRASH_BYPASS__ = true;
                    try {
                        d4.readingList = d4.readingList.filter(function (x) { return x.id !== r4.id; });
                        if (typeof addActivity === 'function') addActivity(d4, 'delete', 'Permanently deleted reading item "' + r4.title + '"');
                        saveData(d4);
                    } finally { window.__TRASH_BYPASS__ = false; }
                    renderReading();
                    return;
                }
            });
            list.addEventListener('input', function (e) {
                if (e.target.id === 'rdSearch') { q = e.target.value.trim().toLowerCase(); renderReadingKeepSearch(); }
            });
        }

        function renderReadingKeepSearch() {
            /* re-render but restore focus + caret in the search box */
            var pos = null;
            var box = document.getElementById('rdSearch');
            if (box) pos = box.selectionStart;
            renderReading();
            var nb = document.getElementById('rdSearch');
            if (nb && pos !== null) { nb.focus(); try { nb.setSelectionRange(pos, pos); } catch (e) {} }
        }

        if (!form.dataset.rdFormHooked) {
            form.dataset.rdFormHooked = '1';
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                var title = document.getElementById('readTitle').value.trim();
                var url = document.getElementById('readUrl').value.trim();
                var subject = document.getElementById('readSubject').value;
                var tags = document.getElementById('readTags').value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
                if (!title || !url) return;
                if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
                var data = loadData();
                if (editingId) {
                    var r = data.readingList.find(function (x) { return x.id === editingId; });
                    if (r) { r.title = title; r.url = url; r.subject = subject; r.tags = tags; }
                    editingId = null;
                    var sub = form.querySelector('button[type=submit]');
                    if (sub) sub.textContent = '➕ Add';
                    if (typeof addActivity === 'function') addActivity(data, 'reading', 'Updated reading item "' + title + '"');
                } else {
                    data.readingList.push({
                        id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
                        title: title, url: url, subject: subject, tags: tags,
                        read: false, fav: false, addedAt: new Date().toISOString()
                    });
                    if (typeof addActivity === 'function') addActivity(data, 'reading', 'Added reading item "' + title + '"');
                }
                saveData(data);
                renderReading();
                form.reset();
            });
        }
    }

    /* populate subject select from the user's subjects (keep selection) */
    function fillSubjects() {
        var sel = document.getElementById('readSubject');
        if (!sel) return;
        var subs = loadData().subjects || ['General'];
        var cur = sel.value;
        sel.innerHTML = subs.map(function (s) {
            return '<option value="' + String(s).replace(/"/g, '&quot;') + '">' + String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) + '</option>';
        }).join('');
        if (cur && subs.indexOf(cur) !== -1) sel.value = cur;
    }
    fillSubjects();

    window.renderReading = renderReading;
    renderReading();
}
// ================================================================
// FOCUS MODE
// ================================================================
function setupFocusMode() {
    var btn = document.getElementById('focusToggle');
    if (!btn) return;

    btn.addEventListener('click', function() {
        document.body.classList.toggle('focus-mode');
        this.classList.toggle('active');
        this.innerHTML = '<i class="ph ' + (document.body.classList.contains('focus-mode') ? 'ph-lock' : 'ph-lock-open') + '" aria-hidden="true"></i> ' + getTranslation(document.body.classList.contains('focus-mode') ? 'focus_on' : 'focus_off');
    });
}

// ================================================================
// AI RECOMMENDATION
// ================================================================
function setupAIRecommendation() {
    var btn = document.getElementById('aiRecommendBtn');
    if (!btn) return;
    var input = document.getElementById('aiQueryInput');
    var result = document.getElementById('aiRecommendResult');

    // Weighted knowledge base — every entry maps keywords → tool + reason
    var KNOWLEDGE = [
        { keywords: ['calculus','integral','derivative','limit','algebra','equation','matrix','geometry','trigonometry','logarithm','theorem','solve for','quadratic','polynomial','probability'], tool: 'DeepSeek', why: 'advanced step-by-step math solver' },
        { keywords: ['physics','kinematics','force','energy','quantum','thermodynamics','relativity','momentum','newton'], tool: 'Wolfram Alpha', why: 'computational STEM engine' },
        { keywords: ['chemistry','chemical','reaction','molecule','periodic','organic','stoichiometry'], tool: 'Wolfram Alpha', why: 'computational STEM engine' },
        { keywords: ['code','coding','programming','python','javascript','java','c++','c#','rust','golang','function','debug','algorithm','software','script','api','backend','frontend','react','node'], tool: 'Cursor', why: 'AI code editor with full-project context' },
        { keywords: ['essay','write','writing','paragraph','email','letter','story','blog','article','rewrite','paraphrase','grammar','proofread','draft'], tool: 'ChatGPT or Claude', why: 'strong writing assistants' },
        { keywords: ['research','paper','study','source','cite','citation','evidence','literature','academic'], tool: 'Perplexity', why: 'AI search with real citations' },
        { keywords: ['data','analysis','excel','spreadsheet','statistics','dataset','chart','graph','visualize','trend'], tool: 'Claude', why: 'strong at reasoning over data' },
        { keywords: ['design','poster','logo','banner','graphic','illustration','art','image','draw'], tool: 'Midjourney or Canva', why: 'AI design tools' },
        { keywords: ['presentation','slides','pitch','deck','powerpoint','slide'], tool: 'Gamma or Canva', why: 'AI presentation generators' },
        { keywords: ['language','translate','translation','vocabulary','conversation','learn spanish','learn french','learn german','learn japanese'], tool: 'Duolingo', why: 'AI language learning' },
        { keywords: ['note','notes','summarize','summary','organize','schedule','plan my'], tool: 'Notion AI', why: 'AI productivity & note-taking' },
        { keywords: ['video','tutorial','lecture','youtube','watch'], tool: 'YouTube', why: 'free educational videos' }
    ];

    btn.addEventListener('click', function () {
        var q = input.value.trim().toLowerCase();
        if (!q) { result.textContent = getTranslation('ai_empty_query'); return; }

        function localAnswer() {
            // Score each entry — longer matched keyword = higher weight
            var best = null, bestScore = 0;
            KNOWLEDGE.forEach(function (entry) {
                var score = 0;
                entry.keywords.forEach(function (kw) {
                    if (q.indexOf(kw) !== -1) score += kw.length;
                });
                if (score > bestScore) { bestScore = score; best = entry; }
            });
            if (best && bestScore > 0) {
                return 'For that, I recommend ' + best.tool + ': ' + best.why + '.';
            }
            return getTranslation('ai_fallback');
        }

        function log() {
            try {
                var data = loadData();
                addActivity(data, 'ai_recommend', t('act_ai_recommend', { q: q }));
                saveData(data);
            } catch (e) {}
        }

        btn.disabled = true;
        StudyHubAI.status().then(function (st) {
            if (!st.configured) {
                result.textContent = localAnswer();
                btn.disabled = false;
                log();
                return undefined;
            }
            return StudyHubAI.chat([
                { role: 'system', content: 'You are a study-tools advisor for students. Given a short description of what they are working on, recommend the best AI tool or study approach for them. Reply with 1 or 2 short plain-text sentences, no markdown.' },
                { role: 'user', content: q }
            ], { maxTokens: 120, temperature: 0.5 }).then(function (res) {
                result.textContent = String(res.text || '').trim().replace(/\s+/g, ' ').slice(0, 400);
                btn.disabled = false;
                log();
            }).catch(function () {
                result.textContent = localAnswer();
                btn.disabled = false;
                log();
            });
        }).catch(function () {
            result.textContent = localAnswer();
            btn.disabled = false;
            log();
        });
    });
}


// ================================================================
// FILE UPLOAD (missing function — required by files.html)
// ================================================================
function setupFileUpload() {
    var uploadArea = document.getElementById('uploadArea');
    if (!uploadArea) return;
    var fileInput = document.getElementById('fileInput');
    if (!fileInput) return;

    uploadArea.addEventListener('click', function () { fileInput.click(); });

    uploadArea.addEventListener('dragover', function (e) {
        e.preventDefault();
        uploadArea.style.borderColor = '#c084fc';
    });
    uploadArea.addEventListener('dragleave', function () {
        uploadArea.style.borderColor = 'rgba(192,132,252,0.2)';
    });
    uploadArea.addEventListener('drop', function (e) {
        e.preventDefault();
        uploadArea.style.borderColor = 'rgba(192,132,252,0.2)';
        handleFiles(e.dataTransfer.files);
    });
    fileInput.addEventListener('change', function () {
        handleFiles(fileInput.files);
        fileInput.value = '';
    });

    async function handleFiles(files) {
        var data = loadData();
        for (var i = 0; i < files.length; i++) {
            var file = files[i];
            try {
                var reader = new FileReader();
                var result = await new Promise(function (resolve, reject) {
                    reader.onload = function (e) { resolve(e.target.result); };
                    reader.onerror = reject;
                    reader.readAsDataURL(file);
                });
                data.files.push({
                    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
                    name: file.name,
                    size: file.size,
                    data: result,
                    date: new Date().toISOString()
                });
                addActivity(data, 'file', 'Uploaded "' + file.name + '"');
                saveData(data);
            } catch (e) {
                console.error(e);
            }
        }
        if (typeof renderFileList === 'function') renderFileList();
        if (document.getElementById('statFiles') && typeof renderDashboard === 'function') renderDashboard();
    }

    var delBtn = document.getElementById('deleteAllFilesBtn');
    if (delBtn) {
        delBtn.addEventListener('click', function () {
            if (confirm('Move all files to Trash? They will be recoverable for 24 hours.')) {
                var data = loadData();
                data.files.forEach(function (f) { pushToTrash(data, 'file', f); });
                data.files = [];
                addActivity(data, 'delete', 'Moved all files to trash');
                saveData(data);
                renderFileList();
                updateTrashCount();
                if (document.getElementById('statFiles') && typeof renderDashboard === 'function') renderDashboard();
            }
        });
    }
}

// ================================================================
// HELPER t() — used by AI Recommend
// ================================================================
function t(key, params) {
    var s = getTranslation(key);
    if (params) {
        for (var k in params) {
            s = s.split('{' + k + '}').join(params[k]);
        }
    }
    return s;
}


// ================================================================
// NAV DATE & SCROLL GRADIENT
// ================================================================
function updateNavDate() {
    var el = document.getElementById('navDate');
    if (el) {
        el.textContent = new Date().toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric'
        });
    }
}

function updateScrollGradient() {
    // If the user has chosen a background via the picker, don't override it.
    var savedBg = null;
    try { savedBg = localStorage.getItem('studyHubBackground'); } catch (e) {}
    if (savedBg) return;

    document.body.style.background =
        'radial-gradient(ellipse at top left, #0a1a3a, #050a18)';
}

// ================================================================
// INIT
// ================================================================
document.addEventListener('DOMContentLoaded', function() {
    initBurger();
    setActiveNavLink();
    updateNavDate();
    initClock();
    updateScrollGradient();
    window.addEventListener('scroll', updateScrollGradient);
    window.addEventListener('resize', updateScrollGradient);

    // ===== TRANSLATIONS =====
    initTranslations();

    // ===== 30-MINUTE MELODY TIMER =====
    initMelodyTimer();


    if (document.getElementById('trashBtn')) setupTrash();

    if ("Notification" in window && Notification.permission === "default") {
        Notification.requestPermission();
    }

    var path = window.location.pathname.split('/').pop() || 'index.html';

    if (path === 'index.html' || path === '') {
        renderDashboard();
        initPomodoro();
        setupSearch();

        // History opens as an overlay, mirroring the calendar: trigger from the
        // sidebar card, dismiss via the close button, the backdrop or Escape.
        var historyModal = document.getElementById('historyModal');
        var historyOpen = document.getElementById('historyOpenBtn');
        var historyClose = document.getElementById('historyCloseBtn');
        if (historyModal && historyOpen) {
            historyOpen.addEventListener('click', function() { historyModal.style.display = 'flex'; });
        }
        if (historyModal && historyClose) {
            historyClose.addEventListener('click', function() { historyModal.style.display = 'none'; });
        }
        if (historyModal) {
            historyModal.addEventListener('click', function(e) {
                if (e.target === historyModal) historyModal.style.display = 'none';
            });
            document.addEventListener('keydown', function(e) {
                if (e.key === 'Escape' && historyModal.style.display === 'flex') historyModal.style.display = 'none';
            });
        }

        var dAll = document.getElementById('deleteAllBtn');
        if (dAll) dAll.addEventListener('click', deleteAllHistory);

        var journal = document.getElementById('journalText');
        if (journal) {
            journal.addEventListener('input', function() {
                var data = loadData();
                var today = new Date().toISOString().slice(0, 10);
                data.journal[today] = this.value;
                saveData(data);
            });
        }

      

    } else if (path === 'files.html') {
        setupFileUpload();
        renderFileList();

    } else if (path === 'habits.html') {
        setupHabits();

    } else if (path === 'notice.html') {
        setupNotice();

    } else if (path === 'notes.html') {
        setupNotes();

    } else if (path === 'ai-tools.html') {
        setupAIRecommendation();
        setupSummarizer();

    } else if (path === 'assignments.html') {
        setupAssignments();

    } else if (path === 'planner.html') {
        setupPlanner();

    } else if (path === 'flashcards.html') {
        setupFlashcards();

    } else if (path === 'reading.html') {
        setupReading();
    }

    var data = loadData();
    resetDailyIfNeeded(data);
    if (path === 'index.html' || path === '') renderDashboard();
});

// ================================================================
// ================================================================
// STUDYHUB – NEW FEATURES BLOCK
// Calendar, Calculator, Priority Matrix, Deep Work, Focus Sound,
// Quiz Generator, Flashcard Auto-Gen, Blocker, Trash, Ctrl+K,
// File Annotations, Break Reminder.
// ================================================================
// ================================================================

// ================================================================
// CALENDAR WIDGET (2000–2050)
// ================================================================
var calView = { month: new Date().getMonth(), year: new Date().getFullYear() };
var CAL_MIN_YEAR = 2000;
var CAL_MAX_YEAR = 2050;

function initCalendar() {
    var dayNames = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    var monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];

    function updateCompact() {
        var d = new Date();
        var cd = document.getElementById('calCompactDay');
        var cdt = document.getElementById('calCompactDate');
        var cm = document.getElementById('calCompactMonth');
        if (cd) cd.textContent = dayNames[d.getDay()];
        if (cdt) cdt.textContent = d.getDate();
        if (cm) cm.textContent = monthNames[d.getMonth()].slice(0,3) + ' ' + d.getFullYear();
    }

    function renderCalendar() {
        var grid = document.getElementById('calendarGrid');
        if (!grid) return;
        grid.innerHTML = '';
        var title = document.getElementById('calModalTitle');
        if (title) title.textContent = monthNames[calView.month] + ' ' + calView.year;

        ['S','M','T','W','T','F','S'].forEach(function(d) {
            var h = document.createElement('div');
            h.className = 'cal-header';
            h.textContent = d;
            grid.appendChild(h);
        });

        var firstDay = new Date(calView.year, calView.month, 1).getDay();
        var daysInMonth = new Date(calView.year, calView.month + 1, 0).getDate();
        var today = new Date();

        for (var i = 0; i < firstDay; i++) {
            var e = document.createElement('div');
            e.className = 'cal-cell empty';
            grid.appendChild(e);
        }
        for (var d = 1; d <= daysInMonth; d++) {
            var c = document.createElement('div');
            c.className = 'cal-cell';
            c.textContent = d;
            if (d === today.getDate() && calView.month === today.getMonth() && calView.year === today.getFullYear()) {
                c.classList.add('today');
            }
            grid.appendChild(c);
        }
    }

    updateCompact();
    setInterval(updateCompact, 60000);

    var expandBtn = document.getElementById('calendarExpandBtn');
    var modal = document.getElementById('calendarModal');
    var closeBtn = document.getElementById('calendarCloseBtn');

    if (expandBtn && modal) {
        expandBtn.addEventListener('click', function() {
            var now = new Date();
            calView.month = now.getMonth();
            calView.year = now.getFullYear();
            renderCalendar();
            modal.style.display = 'flex';
        });
    }
    if (closeBtn && modal) {
        closeBtn.addEventListener('click', function() { modal.style.display = 'none'; });
        modal.addEventListener('click', function(e) { if (e.target === modal) modal.style.display = 'none'; });
    }
    var prevM = document.getElementById('calPrevMonth');
    var nextM = document.getElementById('calNextMonth');
    var prevY = document.getElementById('calPrevYear');
    var nextY = document.getElementById('calNextYear');
    if (prevM) prevM.addEventListener('click', function() {
        calView.month--;
        if (calView.month < 0) { calView.month = 11; calView.year--; if (calView.year < CAL_MIN_YEAR) { calView.year = CAL_MIN_YEAR; calView.month = 0; } }
        renderCalendar();
    });
    if (nextM) nextM.addEventListener('click', function() {
        calView.month++;
        if (calView.month > 11) { calView.month = 0; calView.year++; if (calView.year > CAL_MAX_YEAR) { calView.year = CAL_MAX_YEAR; calView.month = 11; } }
        renderCalendar();
    });
    if (prevY) prevY.addEventListener('click', function() { if (calView.year > CAL_MIN_YEAR) { calView.year--; renderCalendar(); } });
    if (nextY) nextY.addEventListener('click', function() { if (calView.year < CAL_MAX_YEAR) { calView.year++; renderCalendar(); } });
}

// ================================================================
// CALCULATOR
// ================================================================
function initCalculator() {
    var display = document.getElementById('calcDisplay');
    if (!display) return;
    var buttons = document.querySelectorAll('.calc-btn');
    var expr = '';

    buttons.forEach(function(btn) {
        btn.addEventListener('click', function() {
            var key = this.dataset.key;
            if (key === 'C') { expr = ''; display.textContent = '0'; }
            else if (key === '←') { expr = expr.slice(0, -1); display.textContent = expr || '0'; }
            else if (key === '=') {
                try {
                    var safe = expr.replace(/[^0-9+\-*/.%()]/g, '');
                    if (!safe) { display.textContent = '0'; return; }
                    var result = Function('"use strict";return (' + safe + ')')();
                    if (typeof result === 'number' && isFinite(result)) {
                        result = Math.round(result * 100000000) / 100000000;
                        display.textContent = result;
                        expr = String(result);
                    } else { display.textContent = 'Err'; expr = ''; }
                } catch (e) { display.textContent = 'Err'; expr = ''; }
            }
            else {
                expr += key;
                display.textContent = expr;
            }
        });
    });
}

// ================================================================
// PRIORITY MATRIX (Eisenhower)
// ================================================================
// Canonical escaper for every user-text innerHTML sink (activity feed,
// priority matrix, assignments, reading list). Top-level so every module
// reaches it regardless of which page sections initialized.
function escapeUserHtml(s) {
    return String(s).replace(/[&<>"']/g, function(c) {
        return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c];
    });
}

function setupPriorityMatrix() {
    var input = document.getElementById('priorityInput');
    var quadrant = document.getElementById('priorityQuadrant');
    var addBtn = document.getElementById('addPriorityBtn');
    if (!addBtn) return;

    function render() {
        var data = loadData();
        var matrix = data.priorityMatrix || {};
        ['urgent-important','not-urgent-important','urgent-not-important','not-urgent-not-important'].forEach(function(q) {
            var container = document.getElementById('pq-' + q);
            if (!container) return;
            var list = matrix[q] || [];
            if (list.length === 0) {
                container.innerHTML = '<span style="color:#64748b; font-size:0.75rem;">Empty</span>';
            } else {
                container.innerHTML = list.map(function(t) {
                    return '<div class="priority-task"><span>' + escapeUserHtml(t.text) + '</span><button class="delete-item-btn" data-q="' + q + '" data-id="' + t.id + '">✕</button></div>';
                }).join('');
            }
        });
        document.querySelectorAll('.priority-task .delete-item-btn').forEach(function(btn) {
            btn.addEventListener('click', function() {
                var q = this.dataset.q;
                var id = this.dataset.id;
                var data = loadData();
                data.priorityMatrix[q] = data.priorityMatrix[q].filter(function(t) { return t.id !== id; });
                saveData(data);
                render();
            });
        });
    }

    addBtn.addEventListener('click', function() {
        var text = input.value.trim();
        if (!text) return;
        var q = quadrant.value;
        var data = loadData();
        if (!data.priorityMatrix) data.priorityMatrix = {};
        if (!data.priorityMatrix[q]) data.priorityMatrix[q] = [];
        data.priorityMatrix[q].push({
            id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
            text: text
        });
        addActivity(data, 'priority', 'Added priority task: "' + text + '"');
        saveData(data);
        input.value = '';
        render();
    });
    input.addEventListener('keypress', function(e) { if (e.key === 'Enter') addBtn.click(); });
    render();
}

// ================================================================
// DEEP WORK TIMER
// ================================================================
var dwSeconds = 0, dwRunning = false, dwTimer = null;

function initDeepWork() {
    var display = document.getElementById('deepworkDisplay');
    if (!display) return;
    var start = document.getElementById('dwStart');
    var stop = document.getElementById('dwStop');
    var reset = document.getElementById('dwReset');

    function update() {
        var h = Math.floor(dwSeconds / 3600);
        var m = Math.floor((dwSeconds % 3600) / 60);
        var s = dwSeconds % 60;
        display.textContent = String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');
    }
    function updateStats() {
        var data = loadData();
        var today = new Date().toISOString().slice(0,10);
        var todayMin = (data.deepWorkLogs || []).filter(function(l) { return l.date === today; }).reduce(function(a,b) { return a + b.minutes; }, 0);
        var totalMin = (data.deepWorkLogs || []).reduce(function(a,b) { return a + b.minutes; }, 0);
        var el1 = document.getElementById('dwToday');
        var el2 = document.getElementById('dwTotal');
        if (el1) el1.textContent = todayMin;
        if (el2) el2.textContent = totalMin;
    }

    if (start) start.addEventListener('click', function() {
        if (dwRunning) return;
        dwRunning = true;
        dwTimer = setInterval(function() { dwSeconds++; update(); }, 1000);
    });
    if (stop) stop.addEventListener('click', function() {
        if (!dwRunning) return;
        clearInterval(dwTimer);
        dwRunning = false;
        var mins = Math.floor(dwSeconds / 60);
        if (mins > 0) {
            var data = loadData();
            data.deepWorkLogs.push({
                date: new Date().toISOString().slice(0,10),
                minutes: mins
            });
            addActivity(data, 'deepwork', 'Completed deep work: ' + mins + ' min');
            saveData(data);
            updateStats();
        }
        dwSeconds = 0;
        update();
    });
    if (reset) reset.addEventListener('click', function() {
        clearInterval(dwTimer);
        dwRunning = false;
        dwSeconds = 0;
        update();
    });
    update();
    updateStats();
}

// ================================================================
// FOCUS SOUND (for Pomodoro)
// ================================================================
var focusAudioCtx = null;
var focusNoiseNode = null;
var focusGainNode = null;

function startFocusSound(type) {
    stopFocusSound();
    if (type === 'none' || !type) return;
    try {
        focusAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
        var bufferSize = 2 * focusAudioCtx.sampleRate;
        var noiseBuffer = focusAudioCtx.createBuffer(1, bufferSize, focusAudioCtx.sampleRate);
        var output = noiseBuffer.getChannelData(0);
        var b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
        for (var i = 0; i < bufferSize; i++) {
            var white = Math.random() * 2 - 1;
            if (type === 'rain' || type === 'lofi') {
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                b3 = 0.86650 * b3 + white * 0.3104856;
                b4 = 0.55000 * b4 + white * 0.5329522;
                b5 = -0.7616 * b5 - white * 0.0168980;
                output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
                b6 = white * 0.115926;
            } else {
                output[i] = white * 0.25;
            }
        }
        focusNoiseNode = focusAudioCtx.createBufferSource();
        focusNoiseNode.buffer = noiseBuffer;
        focusNoiseNode.loop = true;
        focusGainNode = focusAudioCtx.createGain();
        focusGainNode.gain.value = type === 'lofi' ? 0.08 : 0.12;
        focusNoiseNode.connect(focusGainNode);
        focusGainNode.connect(focusAudioCtx.destination);
        focusNoiseNode.start();
    } catch (e) { /* silent */ }
}

function stopFocusSound() {
    try {
        if (focusNoiseNode) { focusNoiseNode.stop(); focusNoiseNode.disconnect(); focusNoiseNode = null; }
        if (focusGainNode) { focusGainNode.disconnect(); focusGainNode = null; }
        if (focusAudioCtx) { focusAudioCtx.close(); focusAudioCtx = null; }
    } catch (e) { /* silent */ }
}

function attachFocusSoundToPomodoro() {
    var pomoStartEl = document.getElementById('pomoStart');
    var pomoStopEl = document.getElementById('pomoStop');
    var pomoResetEl = document.getElementById('pomoReset');
    var pomoSoundEl = document.getElementById('pomoSound');
    if (!pomoStartEl || !pomoSoundEl) return;
    pomoStartEl.addEventListener('click', function() {
        var s = pomoSoundEl.value;
        if (s && s !== 'none') startFocusSound(s);
    });
    if (pomoStopEl) pomoStopEl.addEventListener('click', stopFocusSound);
    if (pomoResetEl) pomoResetEl.addEventListener('click', stopFocusSound);
}

// ================================================================
// QUIZ GENERATOR
// ================================================================
var quizState = null;

/* Function words carry no topic meaning: never blanked, never a distractor. */
var QUIZ_STOPWORDS = ['about', 'above', 'after', 'again', 'against', 'almost', 'along', 'also', 'although',
    'always', 'among', 'another', 'any', 'anyone', 'anything', 'around', 'back', 'because', 'become', 'been',
    'before', 'behind', 'being', 'below', 'beside', 'better', 'between', 'beyond', 'both', 'cannot', 'could',
    'did', 'does', 'doing', 'done', 'down', 'during', 'each', 'either', 'else', 'enough', 'even', 'ever',
    'every', 'everything', 'except', 'few', 'first', 'found', 'from', 'further', 'gave', 'give', 'goes',
    'going', 'gone', 'good', 'got', 'had', 'has', 'have', 'having', 'here', 'hers', 'himself', 'however',
    'into', 'itself', 'just', 'keep', 'kept', 'know', 'known', 'last', 'later', 'least', 'less', 'like',
    'little', 'long', 'made', 'make', 'many', 'might', 'mine', 'more', 'most', 'much', 'must', 'near', 'need',
    'never', 'next', 'none', 'nothing', 'often', 'once', 'only', 'other', 'others', 'ought', 'over', 'own',
    'perhaps', 'quite', 'rather', 'really', 'same', 'said', 'several', 'shall', 'should', 'since', 'some',
    'someone', 'something', 'sometimes', 'still', 'such', 'take', 'taken', 'than', 'that', 'their', 'them',
    'themselves', 'then', 'there', 'therefore', 'these', 'they', 'thing', 'things', 'this', 'those', 'though',
    'through', 'thus', 'time', 'together', 'too', 'toward', 'under', 'until', 'upon', 'used', 'using', 'very',
    'want', 'well', 'were', 'what', 'when', 'where', 'whether', 'which', 'while', 'whom', 'whose', 'will',
    'with', 'within', 'without', 'would', 'your', 'yours'];

function quizIsStopword(word) {
    return QUIZ_STOPWORDS.indexOf(String(word).toLowerCase()) !== -1;
}

function quizId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

function quizEsc(s) {
    return escapeUserHtml(String(s == null ? '' : s));
}

function quizContainer() {
    return document.getElementById('quizContainer');
}

/* Sentences long enough to hide a term in, short enough to read as a question. */
function quizSentences(text) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    var out = [], buf = '';
    for (var i = 0; i < s.length; i++) {
        buf += s[i];
        if (s[i] === '.' || s[i] === '!' || s[i] === '?') {
            var t = buf.trim();
            if (t.length >= 30 && t.length <= 220) out.push(t);
            buf = '';
        }
    }
    var tail = buf.trim();
    if (tail.length >= 30 && tail.length <= 220) out.push(tail);
    return out;
}

/* Meaningful words in a sentence, longest first: the longest reads as the key term. */
function quizTerms(text) {
    var seen = {}, terms = [];
    String(text == null ? '' : text).split(/[^A-Za-z0-9'\u00c0-\u024f]+/).forEach(function (w) {
        var t = w.replace(/^'+|'+$/g, '');
        if (t.length < 5 || quizIsStopword(t) || /^\d+$/.test(t)) return;
        var key = t.toLowerCase();
        if (seen[key]) return;
        seen[key] = true;
        terms.push(t);
    });
    return terms.sort(function (a, b) { return b.length - a.length; });
}

function quizEscapeRe(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Distractors of comparable length to the answer. Nothing is padded with filler
 * when the pool is thin - an obvious length giveaway, or a bogus "none of the
 * above (2)" option, makes a question worth nothing - so a note that cannot
 * produce honest options is skipped instead.
 */
function quizDistractors(pool, correctKey, correctLength, howMany) {
    var tolerance = Math.max(2, Math.round(correctLength * 0.6));
    var seen = {}, ranked = [];
    pool.forEach(function (term) {
        var key = String(term).toLowerCase();
        if (key === correctKey || seen[key]) return;
        if (Math.abs(term.length - correctLength) > tolerance) return;
        seen[key] = true;
        ranked.push(term);
    });
    ranked.sort(function (a, b) {
        return Math.abs(a.length - correctLength) - Math.abs(b.length - correctLength);
    });
    return ranked.slice(0, howMany * 3).sort(function () { return Math.random() - 0.5; }).slice(0, howMany);
}

/* Every usable term in the notebook, the pool distractors come from. */
function quizTermPool(notes) {
    var seen = {}, pool = [];
    notes.forEach(function (note) {
        quizTerms(note.text).forEach(function (t) {
            var key = t.toLowerCase();
            if (seen[key]) return;
            seen[key] = true;
            pool.push(t);
        });
    });
    return pool;
}

/* How often a term appears in a sentence (word boundaries, case-insensitive). */
function quizOccurrences(sentence, term) {
    var found = String(sentence).match(new RegExp('\\b' + quizEscapeRe(term) + '\\b', 'gi'));
    return found ? found.length : 0;
}

/* One cloze question from a note, or null when it has nothing usable. */
function quizClozeQuestion(note, pool) {
    var candidates = [];
    quizSentences(note.text).forEach(function (sentence) {
        var terms = quizTerms(sentence);
        if (!terms.length) return;
        // A term used twice in the sentence leaks its own answer the moment the
        // first one is blanked, so a single-occurrence term is always preferred.
        var once = terms.filter(function (t) { return quizOccurrences(sentence, t) === 1; });
        var term = (once.length ? once : terms)[0];
        candidates.push({
            sentence: sentence,
            term: term,
            // Prefer a meaty term inside a sentence of comfortable length.
            score: term.length + (sentence.length >= 60 && sentence.length <= 160 ? 4 : 0) + (once.length ? 6 : 0)
        });
    });
    if (!candidates.length) return null;
    candidates.sort(function (a, b) { return b.score - a.score; });
    var best = candidates[0];

    // Blank every occurrence, so nothing of the answer survives in the prompt.
    var blanked = best.sentence.replace(new RegExp('\\b' + quizEscapeRe(best.term) + '\\b', 'gi'), '_____');
    if (blanked === best.sentence) return null;   // the term was not found verbatim

    var distractors = quizDistractors(pool, best.term.toLowerCase(), best.term.length, 3);
    if (distractors.length < 2) return null;      // no honest question without real options

    return {
        kind: 'cloze',
        question: blanked,
        correct: best.term,
        options: [best.term].concat(distractors).sort(function () { return Math.random() - 0.5; }),
        why: best.sentence,
        sourceId: note.id,
        sourceText: String(note.text).slice(0, 120),
        promptKey: 'quiz_fill_blank'
    };
}

function quizBuildCloze(notes, count, pool) {
    var used = {}, questions = [];
    notes.forEach(function (note) {
        if (questions.length >= count) return;
        var q = quizClozeQuestion(note, pool);
        if (!q) return;
        var key = q.question.toLowerCase();
        if (used[key]) return;
        used[key] = true;
        questions.push(q);
    });
    return questions;
}

/**
 * Order notes by what is worth asking next: never-asked first, then the weakest
 * accuracy, then the one left alone longest. Plain random sampling re-asked the
 * same notes while others were never touched.
 */
function quizPickNotes(notes, count) {
    var rows = notes.map(function (note) {
        var s = note.quizStats || {};
        var asked = Number(s.asked) || 0;
        return {
            note: note,
            asked: asked,
            accuracy: asked ? (Number(s.correct) || 0) / asked : -1,
            lastAskedAt: Number(s.lastAskedAt) || 0
        };
    });
    rows.sort(function (a, b) {
        if ((a.asked === 0) !== (b.asked === 0)) return a.asked === 0 ? -1 : 1;
        if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
        if (a.lastAskedAt !== b.lastAskedAt) return a.lastAskedAt - b.lastAskedAt;
        return Math.random() - 0.5;
    });
    return rows.slice(0, count).map(function (r) { return r.note; });
}

function quizBatches(notes, budget) {
    var batches = [], current = [], size = 0;
    notes.forEach(function (note) {
        var text = String(note.text).slice(0, 400);
        if (current.length && size + text.length > budget) {
            batches.push(current);
            current = [];
            size = 0;
        }
        current.push({ id: note.id, text: text });
        size += text.length;
    });
    if (current.length) batches.push(current);
    return batches;
}

/* Is the answer actually in the note a question claims to come from? */
function quizSourceMatches(noteText, answer) {
    var text = String(noteText || '').toLowerCase();
    var ans = String(answer || '').toLowerCase().trim();
    if (!text || !ans) return false;
    if (text.indexOf(ans) !== -1) return true;
    // Paraphrased answers: fall back to the answer's most distinctive word.
    var words = ans.split(/[^a-z0-9\u00c0-\u024f]+/).filter(function (w) { return w.length >= 5; });
    if (!words.length) return false;
    words.sort(function (a, b) { return b.length - a.length; });
    return text.indexOf(words[0]) !== -1;
}

/**
 * Keep only well-formed questions, and reject the classic giveaway where the
 * correct answer is by far the longest option - a model that pads the right
 * answer produces a question that can be answered without knowing anything.
 */
function quizCleanAi(raw, batch, remaining) {
    if (!Array.isArray(raw)) return [];
    var byIndex = {};
    batch.forEach(function (n, i) { byIndex[i + 1] = n; });
    var seen = {}, out = [];
    raw.slice(0, remaining).forEach(function (q) {
        if (!q || typeof q.question !== 'string' || typeof q.correct !== 'string') return;
        if (!Array.isArray(q.wrong)) return;
        var correct = q.correct.trim();
        if (!correct) return;

        var wrongs = [];
        q.wrong.slice(0, 6).forEach(function (w) {
            if (typeof w !== 'string') return;
            var t = w.trim();
            if (!t || t.toLowerCase() === correct.toLowerCase()) return;
            if (wrongs.indexOf(t) === -1) wrongs.push(t);
        });
        if (wrongs.length < 2) return;

        // Reject a length giveaway, but only when the gap is large in both
        // relative and absolute terms: "Newtons second law" against "Ohms law"
        // is a good question, not a giveaway, so the rule must not fire on a
        // handful of characters.
        var lens = wrongs.map(function (w) { return w.length; });
        var shortest = Math.min.apply(null, lens);
        var longest = Math.max.apply(null, lens);
        if (correct.length >= 8 && shortest >= 3) {
            if (correct.length > Math.max(longest * 2.5, longest + 40)) return;
            if (shortest > Math.max(correct.length * 2.5, correct.length + 40)) return;
        }

        var text = q.question.trim();
        var qKey = text.toLowerCase();
        if (!text || seen[qKey]) return;
        seen[qKey] = true;

        // A model can cite the wrong note. A wrong "from your note" claim - and
        // the quiz stats it would pollute - is worse than none, so the question
        // keeps its place but loses the attribution when the answer is not in
        // the note it pointed at.
        var src = byIndex[q.sourceIndex] || null;
        if (src && !quizSourceMatches(src.text, correct)) src = null;
        out.push({
            kind: 'ai',
            question: text,
            correct: correct,
            options: [correct].concat(wrongs.slice(0, 3)).sort(function () { return Math.random() - 0.5; }),
            why: typeof q.why === 'string' && q.why.trim() ? q.why.trim().slice(0, 300) : '',
            sourceId: src ? src.id : null,
            sourceText: src ? String(src.text).slice(0, 120) : '',
            promptKey: null
        });
    });
    return out;
}

function quizAiBatch(batch, remaining) {
    var corpus = batch.map(function (n, i) { return (i + 1) + '. ' + n.text; }).join('\n');
    return StudyHubAI.chat([
        {
            role: 'system',
            content: 'You write multiple-choice quiz questions from study notes. Reply with ONLY a JSON object: ' +
                '{"questions":[{"question": string, "correct": string, "wrong": [three plausible but clearly wrong answers], "sourceIndex": number, "why": string}]}. ' +
                '"sourceIndex" is the number of the note the question came from. "why" is one short sentence explaining the correct answer. ' +
                'Every option must be similar in length and style to the correct answer so the answer is not obvious from its shape. ' +
                'Write at most ' + remaining + ' questions. No markdown, no prose.'
        },
        { role: 'user', content: corpus }
    ], { jsonMode: true, maxTokens: 1200, temperature: 0.5, timeoutMs: 40000, task: 'quiz' }).then(function (res) {
        var j = StudyHubAI.parseJsonReply(res.text);
        return quizCleanAi(j && j.questions, batch, remaining);
    }).catch(function () { return []; });
}

/**
 * Questions written by the configured provider.
 *
 * Notes are batched by size instead of truncating one corpus at 8000
 * characters: that truncation (and the fixed 20-note slice) silently quizzed
 * only the oldest notes in a large notebook. Batches are requested until the
 * requested count is met or the notes run out.
 */
function quizAiQuestions(notes, count) {
    if (typeof StudyHubAI === 'undefined') return Promise.resolve([]);
    return StudyHubAI.status().then(function (st) {
        if (!st || !st.configured) return [];
        var batches = quizBatches(notes, 6000);
        var collected = [];
        function next(i) {
            if (i >= batches.length || collected.length >= count) return Promise.resolve();
            var remaining = count - collected.length;
            return quizAiBatch(batches[i], remaining).then(function (qs) {
                collected = collected.concat(qs);
                return next(i + 1);
            });
        }
        return next(0).then(function () { return collected; });
    }).catch(function () { return []; });
}

function quizNoteById(data, id) {
    var found = null;
    (data.notes || []).forEach(function (n) { if (n.id === id) found = n; });
    return found;
}

/* Remember how this note went, so later quizzes prefer the weak material. */
function quizRecordAnswer(data, noteId, wasCorrect) {
    var note = quizNoteById(data, noteId);
    if (!note) return;
    var s = note.quizStats || { asked: 0, correct: 0, lastAskedAt: 0 };
    s.asked = (Number(s.asked) || 0) + 1;
    if (wasCorrect) s.correct = (Number(s.correct) || 0) + 1;
    s.lastAskedAt = Date.now();
    note.quizStats = s;
}

/* Missed answers become cards, due today, for the flashcards page to surface. */
function quizSaveMissed(data, missed) {
    if (!missed.length) return 0;
    if (!data.flashcards) data.flashcards = { decks: [] };
    if (!Array.isArray(data.flashcards.decks)) data.flashcards.decks = [];

    var deck = data.flashcards.decks.find(function (d) { return d.name === 'Auto from Quiz'; });
    if (!deck) {
        deck = { id: quizId(), name: 'Auto from Quiz', cards: [] };
        data.flashcards.decks.push(deck);
    }
    if (!Array.isArray(deck.cards)) deck.cards = [];

    var today = new Date().toISOString().slice(0, 10);
    missed.forEach(function (q) {
        deck.cards.push({
            id: quizId(),
            front: String(q.question || '').slice(0, 200),
            back: String(q.correct || '').slice(0, 1000),
            dueDate: today,
            level: 0
        });
    });
    return missed.length;
}

function quizRender() {
    var container = quizContainer();
    if (!container || !quizState) return;
    if (quizState.index >= quizState.questions.length) { quizRenderResults(container); return; }

    var total = quizState.questions.length;
    var i = quizState.index;
    var q = quizState.questions[i];
    var answered = quizState.answers[i] || null;

    var html = '<div class="quiz-progress">' +
        '<div class="quiz-progress-row"><span>' + (i + 1) + ' / ' + total + '</span>' +
        (quizState.engineKey ? '<span class="quiz-engine">' + quizEsc(getTranslation(quizState.engineKey)) + '</span>' : '') +
        '</div><div class="quiz-progress-bar"><span style="width:' + Math.round((i / total) * 100) + '%"></span></div>' +
        '</div>';

    html += '<div class="quiz-question"><h4>' +
        (q.promptKey ? '<span class="quiz-prompt">' + quizEsc(getTranslation(q.promptKey)) + '</span> ' : '') +
        quizEsc(q.question) + '</h4><div class="quiz-options">';
    q.options.forEach(function (opt, idx) {
        var cls = 'quiz-option';
        if (answered) {
            if (opt === q.correct) cls += ' correct';
            else if (opt === answered.chosen) cls += ' wrong';
        }
        html += '<button type="button" class="' + cls + '" data-idx="' + idx + '"' + (answered ? ' disabled' : '') + '>' + quizEsc(opt) + '</button>';
    });
    html += '</div>';

    if (answered) {
        html += '<div class="quiz-feedback ' + (answered.correct ? 'is-correct' : 'is-wrong') + '">' +
            '<p class="quiz-verdict">' + quizEsc(answered.correct ? q.correct : answered.chosen + ' \u2192 ' + q.correct) + '</p>' +
            (q.why ? '<p class="quiz-why">' + quizEsc(q.why) + '</p>' : '') +
            (q.sourceText ? '<p class="quiz-source">' + quizEsc(getTranslation('quiz_source')) + ': ' + quizEsc(q.sourceText) + '</p>' : '') +
            '</div>' +
            '<div class="del-history-buttons"><button type="button" id="quizNextBtn" class="btn-primary-sm">' +
            quizEsc(getTranslation(i + 1 === total ? 'quiz_results' : 'quiz_next')) +
            ' <i class="ph ph-arrow-right" aria-hidden="true"></i></button></div>';
    }
    html += '</div>';

    container.innerHTML = html;

    container.querySelectorAll('.quiz-option').forEach(function (btn) {
        btn.addEventListener('click', function () { quizAnswer(parseInt(this.dataset.idx, 10)); });
    });
    var nextBtn = document.getElementById('quizNextBtn');
    if (nextBtn) nextBtn.addEventListener('click', quizAdvance);
}

function quizAnswer(optionIndex) {
    if (!quizState || quizState.answers[quizState.index]) return;
    var q = quizState.questions[quizState.index];
    var chosen = q.options[optionIndex];
    if (chosen == null) return;
    quizState.answers[quizState.index] = { chosen: chosen, correct: chosen === q.correct };
    quizRender();
}

function quizAdvance() {
    if (!quizState) return;
    quizState.index++;
    if (quizState.index >= quizState.questions.length) quizFinish();
    quizRender();
}

/* Score once per attempt: stats, flashcards and the activity entry. */
function quizFinish() {
    if (!quizState || quizState.persisted) return;
    quizState.persisted = true;

    var data = loadData();
    var correct = 0, missed = [];
    quizState.questions.forEach(function (q, i) {
        var a = quizState.answers[i];
        var ok = !!(a && a.correct);
        if (ok) correct++; else missed.push(q);
        if (q.sourceId) quizRecordAnswer(data, q.sourceId, ok);
    });

    quizState.score = { correct: correct, total: quizState.questions.length };
    quizState.missed = missed;
    quizState.cardsAdded = quizSaveMissed(data, missed);

    // addActivity() persists the document, so the stats and cards land with it.
    addActivity(data, 'quiz', 'Scored ' + correct + '/' + quizState.questions.length + ' on a quiz');
}

function quizRenderResults(container) {
    var s = quizState.score || { correct: 0, total: quizState.questions.length };
    var pct = s.total ? Math.round((s.correct / s.total) * 100) : 0;
    var missed = quizState.missed || [];

    var html = '<div class="quiz-question quiz-results"><h4>' + quizEsc(getTranslation('quiz_results')) + '</h4>' +
        '<div class="quiz-score"><span class="quiz-score-value">' + s.correct + '/' + s.total + '</span>' +
        '<span class="quiz-score-label">' + quizEsc(getTranslation('quiz_score')) + ' \u00b7 ' + pct + '%</span></div>';

    if (quizState.cardsAdded) {
        html += '<p class="quiz-hint">' + quizEsc(getTranslation('quiz_cards_saved')) + '</p>';
    }

    if (missed.length) {
        html += '<div class="quiz-review"><h5>' + quizEsc(getTranslation('quiz_review')) + ' \u00b7 ' + missed.length + '</h5>';
        missed.forEach(function (q) {
            html += '<div class="quiz-review-item"><p class="quiz-review-q">' + quizEsc(q.question) + '</p>' +
                '<p class="quiz-review-a">' + quizEsc(q.correct) + '</p>' +
                (q.why && q.why !== q.correct ? '<p class="quiz-why">' + quizEsc(q.why) + '</p>' : '') +
                '</div>';
        });
        html += '</div>';
        html += '<div class="del-history-buttons"><button type="button" id="quizRetryMissed" class="btn-primary-sm">' +
            '<i class="ph ph-arrow-counter-clockwise" aria-hidden="true"></i> ' + quizEsc(getTranslation('quiz_retry_missed')) +
            '</button></div>';
    }
    html += '</div>';

    container.innerHTML = html;

    var retry = document.getElementById('quizRetryMissed');
    if (retry) retry.addEventListener('click', quizRetryMissed);
}

function quizRetryMissed() {
    if (!quizState || !quizState.missed || !quizState.missed.length) return;
    quizState = { questions: quizState.missed.slice(), index: 0, answers: [], engineKey: null, persisted: false };
    quizRender();
}

function generateQuizFromNotes() {
    var container = quizContainer();
    if (!container) return;

    var data = loadData();
    var notes = (data.notes || []).filter(function (n) {
        return n && String(n.text == null ? '' : n.text).trim().length >= 30;
    });
    if (!notes.length) {
        quizState = null;
        container.innerHTML = '<p class="empty-state">' + quizEsc(getTranslation('ai_quiz_empty')) + '</p>';
        return;
    }

    var countSel = document.getElementById('quizCountSelect');
    var count = countSel ? parseInt(countSel.value, 10) : 10;
    if (!count || count < 1) count = 10;

    var picked = quizPickNotes(notes, count);
    var cloze = quizBuildCloze(picked, count, quizTermPool(notes));

    function start(questions, engineKey) {
        var seen = {}, unique = [];
        questions.forEach(function (q) {
            var key = String(q.question).toLowerCase();
            if (seen[key]) return;
            seen[key] = true;
            unique.push(q);
        });
        if (!unique.length) {
            quizState = null;
            container.innerHTML = '<p class="empty-state">' + quizEsc(getTranslation('ai_quiz_empty')) + '</p>';
            return;
        }
        quizState = { questions: unique.slice(0, count), index: 0, answers: [], engineKey: engineKey, persisted: false };
        quizRender();
    }

    quizAiQuestions(picked, count).then(function (aiQuestions) {
        if (aiQuestions && aiQuestions.length) {
            // Provider questions first, topped up with cloze so the requested
            // count is met instead of falling back wholesale. The badge is for
            // the heuristic path only - saying "connect a provider key" while a
            // key is answering would be a lie, and each cloze question carries
            // its own "fill in the blank" label anyway.
            start(aiQuestions.concat(cloze), null);
            return;
        }
        start(cloze, 'ai_quiz_offline');
    }).catch(function () { start(cloze, 'ai_quiz_offline'); });
}

// ================================================================
// FLASHCARD AUTO-GENERATE FROM NOTES (v2 — real Q/A extraction)
// ================================================================
function autoGenerateFlashcards() {
    var data = loadData();
    var notes = data.notes || [];
    if (notes.length === 0) {
        alert(getTranslation('ai_fc_none'));
        return;
    }

    function makeCard(front, back) {
        return {
            id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
            front: String(front || '').trim().slice(0, 200) || 'Note',
            back: String(back || '').trim().slice(0, 1000),
            dueDate: new Date().toISOString().slice(0, 10),
            level: 0, ease: 2.5, reps: 0
        };
    }

    function commit(cards, deckName, logText) {
        var data2 = loadData();
        var deck = data2.flashcards.decks.find(function (d) { return d.name === deckName; });
        if (!deck) {
            deck = { id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5), name: deckName, cards: [] };
            data2.flashcards.decks.push(deck);
        }
        deck.cards = deck.cards.concat(cards);
        addActivity(data2, 'flashcard_auto', logText);
        saveData(data2);
        if (typeof setupFlashcards === 'function') setupFlashcards();
        updateTrashCount();
        alert('Added ' + cards.length + ' flashcards to the "' + deckName + '" deck!');
    }

    /* ---------- offline Q/A extraction engine ---------- */
    var FC_STOP = {};
    ('a an the is are was were be been being of to in on for with and or but if then than that this these those it its as at by from we they he she you i our their your not no can could should would may might must do does did have has had will shall about into over under between within without during each every some any most more much many few both all one two'.split(' ')).forEach(function (w) { FC_STOP[w] = 1; });
    function fcWords(s) { return (String(s).toLowerCase().match(/[a-z][a-z'\-]*/g) || []); }

    function sentencesOf(text) {
        var x = String(text).replace(/\r/g, '').replace(/\b(Mr|Mrs|Dr|vs|etc|e\.g|i\.e)\./gi, '$1\u0001');
        return x.split(/(?<=[.!?])\s+|\n+/).map(function (s) { return s.replace(/\u0001/g, '.').trim(); }).filter(function (s) { return s.length > 15; });
    }
    function capFirst(s) { s = s.trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
    function cleanDef(def) {
        var d = String(def).trim().replace(/[.,;:\s]+$/, '');
        if (!d) return d;
        d = d.charAt(0).toUpperCase() + d.slice(1);
        return d.length > 400 ? d.slice(0, 400) + '…' : d;
    }
    function extractCards(texts, cap) {
        var cards = [], seen = {}, allText = texts.join('\n');

        function push(front, back) {
            front = String(front).trim(); back = String(back).trim();
            if (!front || !back) return;
            var key = front.toLowerCase();
            if (seen[key] || cards.length >= cap) return;
            /* skip useless fronts */
            if (front.split(/\s+/).length > 14) return;
            seen[key] = 1;
            cards.push(makeCard(front, back));
        }

        texts.forEach(function (text) {
            /* line pattern "Term: definition" */
            String(text).split(/\n+/).forEach(function (line) {
                var m = line.match(/^\s*([^:\-–—]{2,60}?)\s*[:\-–—]\s+(.{10,})$/);
                if (m && !FC_STOP[m[1].trim().toLowerCase()]) push('What is ' + m[1].trim() + '?', cleanDef(m[2]));
            });
            /* sentence patterns */
            sentencesOf(text).forEach(function (s) {
                var m;
                if ((m = s.match(/^(.{2,60}?)\s+(is|are)\s+(?:the|a|an)?\s*(.{15,})$/i)) && !FC_STOP[m[1].trim().toLowerCase()]) {
                    var verb = m[2].toLowerCase() === 'are' ? 'are' : 'is';
                    push('What ' + verb + ' ' + m[1].trim() + '?', cleanDef(m[3]));
                } else if ((m = s.match(/^(.{2,60}?)\s+(?:refers to|means|is defined as|is known as)\s+(.{10,})$/i))) {
                    push('What does "' + m[1].trim() + '" mean?', cleanDef(m[2]));
                }
            });
        });

        /* cloze cards from information-dense sentences */
        if (cards.length < cap) {
            var freq = {};
            fcWords(allText).forEach(function (w) { if (!FC_STOP[w] && w.length > 3) freq[w] = (freq[w] || 0) + 1; });
            var cand = Object.keys(freq).sort(function (a, b) { return freq[b] - freq[a]; }).slice(0, 40);
            var sents = sentencesOf(allText);
            for (var i = 0; i < sents.length && cards.length < cap; i++) {
                var s = sents[i], low = s.toLowerCase();
                var best = null;
                for (var j = 0; j < cand.length; j++) {
                    if (low.indexOf(cand[j]) !== -1 && s.length < 220) { best = cand[j]; break; }
                }
                if (!best) continue;
                var re = new RegExp('\\b' + best.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
                var blank = s.replace(re, '_____');
                if (blank !== s) push('Fill in the blank: ' + capFirst(blank), capFirst(best));
            }
        }
        return cards;
    }

    function localCards() {
        var texts = notes.map(function (n) { return String(n.text || ''); }).filter(Boolean);
        var cards = extractCards(texts, 20);
        if (cards.length === 0) {
            /* absolute fallback: term cards */
            cards = notes.map(function (n) {
                var words = String(n.text).split(/\s+/);
                var front = words.slice(0, Math.min(5, words.length)).join(' ');
                return makeCard(front + (words.length > 5 ? '…' : ''), n.text);
            }).slice(0, 20);
        }
        commit(cards, 'Auto from Notes', 'Auto-generated ' + cards.length + ' flashcards from notes');
    }

    if (typeof StudyHubAI === 'undefined') { localCards(); return; }
    StudyHubAI.status().then(function (st) {
        if (!st.configured) { localCards(); return undefined; }
        var corpus = notes.slice(0, 20).map(function (n, i) { return (i + 1) + '. ' + String(n.text).slice(0, 300); }).join('\n');
        return StudyHubAI.chat([
            { role: 'system', content: 'You create flashcards from study notes. Reply with ONLY a JSON object: {"cards": [{"front": a short question or term, "back": the answer}]}. One card per distinct idea, at most 20 cards. No markdown, no prose.' },
            { role: 'user', content: corpus.slice(0, 8000) }
        ], { jsonMode: true, maxTokens: 1400, temperature: 0.4, timeoutMs: 40000, task: 'flashcards' }).then(function (res) {
            var j = StudyHubAI.parseJsonReply(res.text);
            var raw = j && Array.isArray(j.cards) ? j.cards : [];
            var cards = raw.filter(function (c) {
                return c && typeof c.front === 'string' && typeof c.back === 'string' && c.front.trim() && c.back.trim();
            }).slice(0, 20).map(function (c) { return makeCard(c.front, c.back); });
            if (cards.length < 2) { localCards(); return undefined; }
            commit(cards, 'Auto from Notes', 'AI-generated ' + cards.length + ' flashcards from notes');
        }).catch(function () { localCards(); });
    }).catch(function () { localCards(); });
}

// ================================================================
// FLASHCARDS FROM UPLOADED FILES (uses file-sourced notes)
// ================================================================
function generateFlashcardsFromFiles() {
    var data = loadData();
    var fileNotes = (data.notes || []).filter(function (n) { return n.source; });
    if (fileNotes.length === 0) {
        alert('No file-based notes found. Upload files on the Notes page first.');
        return;
    }

    function makeCard(front, back) {
        return {
            id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
            front: String(front || '').trim().slice(0, 200) || 'Note',
            back: String(back || '').trim().slice(0, 1000),
            dueDate: new Date().toISOString().slice(0, 10),
            level: 0, ease: 2.5, reps: 0
        };
    }
    function commit(cards, logText) {
        var data2 = loadData();
        var deck = data2.flashcards.decks.find(function (d) { return d.name === 'Auto from Files'; });
        if (!deck) {
            deck = { id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5), name: 'Auto from Files', cards: [] };
            data2.flashcards.decks.push(deck);
        }
        deck.cards = deck.cards.concat(cards);
        addActivity(data2, 'flashcard_auto', logText);
        saveData(data2);
        if (typeof setupFlashcards === 'function') setupFlashcards();
        updateTrashCount();
        alert('Added ' + cards.length + ' flashcards to the "Auto from Files" deck!');
    }
    function localCards() {
        var cards = [];
        var texts = fileNotes.map(function (n) { return String(n.text || '').slice(0, 4000); });
        try {
            /* reuse the notes extraction engine on file text */
            var tmp = [];
            texts.forEach(function (t) {
                String(t).split(/\n+/).forEach(function (line) {
                    var m = line.match(/^\s*([^:\-–—]{2,60}?)\s*[:\-–—]\s+(.{10,})$/);
                    if (m) tmp.push({ front: 'What is ' + m[1].trim() + '?', back: m[2].trim().replace(/[.,;:\s]+$/, '') });
                });
            });
            tmp.slice(0, 25).forEach(function (c) { cards.push(makeCard(c.front, c.back)); });
        } catch (e) {}
        if (cards.length < 2) {
            cards = fileNotes.map(function (n) {
                var words = String(n.text).split(/\s+/);
                var front = words.slice(0, Math.min(8, words.length)).join(' ');
                return makeCard(front + (words.length > 8 ? '…' : ''), n.text.slice(0, 1000));
            }).slice(0, 25);
        }
        commit(cards, 'Auto-generated ' + cards.length + ' flashcards from files');
    }
    if (typeof StudyHubAI === 'undefined') { localCards(); return; }
    StudyHubAI.status().then(function (st) {
        if (!st.configured) { localCards(); return undefined; }
        var corpus = fileNotes.slice(0, 10).map(function (n, i) {
            return (i + 1) + '. [Source: ' + (n.source || 'note') + '] ' + String(n.text).slice(0, 3000);
        }).join('\n');
        return StudyHubAI.chat([
            { role: 'system', content: 'You create flashcards from study material extracted from files. Reply with ONLY a JSON object: {"cards": [{"front": a short question or term, "back": the answer}]}. One card per distinct idea, at most 25 cards. Focus on key concepts, definitions, and important facts. No markdown, no prose.' },
            { role: 'user', content: corpus.slice(0, 12000) }
        ], { jsonMode: true, maxTokens: 2000, temperature: 0.4, timeoutMs: 50000, task: 'flashcards' }).then(function (res) {
            var j = StudyHubAI.parseJsonReply(res.text);
            var raw = j && Array.isArray(j.cards) ? j.cards : [];
            var cards = raw.filter(function (c) {
                return c && typeof c.front === 'string' && typeof c.back === 'string' && c.front.trim() && c.back.trim();
            }).slice(0, 25).map(function (c) { return makeCard(c.front, c.back); });
            if (cards.length < 2) { localCards(); return undefined; }
            commit(cards, 'AI-generated ' + cards.length + ' flashcards from files');
        }).catch(function () { localCards(); });
    }).catch(function () { localCards(); });
}

// ================================================================
// TRASH v3 — unified, single-writer, NOTHING gets lost anymore
//   (replaces the old "TRASH / UNDO" section AND "TRASH CORE v2.1")
//   • FIXED: old 24h purge wiped every auto-captured item on page
//     reload (NaN retention bug) — retention is now 30 DAYS and only
//     applies to entries that actually carry a valid timestamp
//   • Every delete in the whole app lands here:
//       notes · notices · habits · files · assignments · goals ·
//       reading list · flashcard DECKS · single flashcards ·
//       planner CELLS · full planner resets · lists
//   • Both capture styles supported forever:
//       {id,type,data,deletedAt} (old)  +  {id,type,name,item,ts} (new)
//   • Restore anything to its original place · per-item Delete forever ·
//     Restore all · Empty trash · search · age labels · live badge
// ================================================================
var TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;   /* 30 days */
var TRASH_MAX_ITEMS = 200;

(function () {
    'use strict';
    if (window.__TRASH_V3__) return;
    window.__TRASH_V3__ = true;

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
    function innerItem(e) { return e && typeof e === 'object' ? (e.item != null ? e.item : (e.data != null ? e.data : e)) : e; }
    function entryTime(e) { var t = e && (e.deletedAt || e.ts); return (typeof t === 'number' && isFinite(t)) ? t : 0; }

    function labelOf(it) {
        if (it == null) return '';
        if (typeof it !== 'object') return String(it).slice(0, 60);
        var prefer = ['name', 'title', 'text', 'label', 'fileName', 'task', 'content', 'front', 'question', 'body', 'desc', 'description', 'subject', 'url'];
        for (var i = 0; i < prefer.length; i++) { var v = it[prefer[i]];
            if (typeof v === 'string' && v.trim() && v.indexOf('data:') !== 0) return v.slice(0, 60); }
        for (var k in it) { var s = it[k];
            if (typeof s === 'string' && s.trim() && s.length < 300 && s.indexOf('data:') !== 0 && s.indexOf('<') !== 0) return s.slice(0, 60); }
        try { var js = JSON.stringify(it); return js && js.length > 2 ? 'Item' : '?'; } catch (e) { return '?'; }
    }
    function keyOf(it) {
        if (!it || typeof it !== 'object') return 'p:' + String(it);
        if (it.id != null && it.id !== '') return 'id:' + it.id;
        var prefer = ['name', 'title', 'text', 'label', 'front'];
        for (var i = 0; i < prefer.length; i++) { if (it[prefer[i]] != null && it[prefer[i]] !== '') return prefer[i] + ':' + it[prefer[i]]; }
        try { return 'j:' + JSON.stringify(it); } catch (e) { return 'u:' + Math.random(); }
    }
    function guessType(o) {
        if (!o || typeof o !== 'object') return null;
        var ks = Object.keys(o).join(' ');
        if (/createdAt|updatedAt|items/i.test(ks) && /name/i.test(ks)) return 'lists';
        if (/front|deck|card|ease/i.test(ks)) return 'flashcards';
        if (/streak|done/i.test(ks)) return 'habits';
        if (/size|dataUrl/i.test(ks)) return 'files';
        if (/due|priority/i.test(ks)) return 'assignments';
        if (/(^| )url|author/i.test(ks)) return 'readingList';
        if (/pinned/i.test(ks)) return 'notices';
        if (/text|body|content/i.test(ks)) return 'notes';
        return null;
    }

    function purgeExpired(d) {
        if (!d.trash || !d.trash.length) return 0;
        var before = d.trash.length;
        d.trash = d.trash.filter(function (e) {
            var t = entryTime(e);
            if (!t) return true;                                   /* no valid time → keep */
            return Date.now() - t < TRASH_RETENTION_MS;            /* valid time → 30-day rule */
        });
        return before - d.trash.length;
    }
    function trashCount() {
        try { return (loadData().trash || []).length; } catch (e) { return 0; }
    }
    window.__ehToast = function (msg) {
        if (!document.getElementById('fbt-toast-style')) {
            var st = document.createElement('style');
            st.id = 'fbt-toast-style';
            st.textContent = '.fbt-toast{position:fixed;bottom:24px;left:50%;transform:translate(-50%,12px);background:var(--surface-raised,#101623);border:1px solid var(--line,#2a3648);color:var(--ink,#edf2f7);padding:.7rem 1.2rem;border-radius:10px;font:600 13px var(--font,sans-serif);opacity:0;transition:all .25s;z-index:10050;pointer-events:none;box-shadow:0 10px 30px rgba(0,0,0,.35)}.fbt-toast.show{opacity:1;transform:translate(-50%,0)}';
            document.head.appendChild(st);
        }
        var t = document.createElement('div');
        t.className = 'fbt-toast';
        t.textContent = msg;
        document.body.appendChild(t);
        requestAnimationFrame(function () { t.classList.add('show'); });
        setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 400); }, 2400);
    };

    /* ---------------- CAPTURE (single writer) ---------------- */
    var WATCH = ['notes', 'notices', 'habits', 'files', 'assignments', 'goals', 'readingList', 'lists'];
    function decksOf(d) { return (d.flashcards && d.flashcards.decks) ? d.flashcards.decks : []; }
    function snap(d) {
        var s = {};
        WATCH.forEach(function (k) { s[k] = (d[k] || []).slice(); });
        s._decks = decksOf(d).slice();
        s._planner = {};
        Object.keys(d.planner || {}).forEach(function (k) { s._planner[k] = d.planner[k]; });
        s._tk = (d.trash || []).map(function (e) { return keyOf(innerItem(e)); });
        return s;
    }
    function diffArr(oldA, newA) {
        var removed = [], map = {};
        (oldA || []).forEach(function (it) { var k = keyOf(it); if (!map[k]) map[k] = { c: 1, it: it }; else map[k].c++; });
        (newA || []).forEach(function (it) { var k = keyOf(it); if (map[k] && map[k].c > 0) map[k].c--; });
        Object.keys(map).forEach(function (k) { if (map[k].c > 0) removed.push(map[k].it); });
        return removed;
    }
    var prev = null;
    try { prev = snap(loadData()); } catch (e) { prev = {}; }

    var __origSave = saveData;
    function wrappedSave(d) {
        if (window.__TRASH_BYPASS__) {                 /* permanent delete → skip capture */
            try { prev = snap(d); } catch (e) {}
            return __origSave(d);
        }
        var cap = [];
        try {
            if (!prev) prev = snap(loadData());
            if (d && typeof d === 'object') {
                WATCH.forEach(function (k) {
                    var removed = diffArr(prev[k] || [], d[k] || []);
                    removed.forEach(function (it) { if (it && typeof it === 'object') cap.push({ type: k, name: labelOf(it), item: it, ts: Date.now() }); });
                });
                var rd = diffArr(prev._decks || [], decksOf(d));
                rd.forEach(function (it) { if (it && typeof it === 'object') cap.push({ type: 'flashcards', name: 'Deck: ' + labelOf(it), item: it, ts: Date.now() }); });

                /* planner cells: cleared keys go to trash; big wipes → one snapshot */
                var removedKeys = [];
                Object.keys(prev._planner || {}).forEach(function (k) { if (!(k in (d.planner || {}))) removedKeys.push(k); });
                if (removedKeys.length) {
                    if (removedKeys.length >= 4) {
                        var cells = {};
                        removedKeys.forEach(function (k) { cells[k] = prev._planner[k]; });
                        cap.push({ type: 'planner-full', name: 'Planner (' + removedKeys.length + ' cells)', item: { cells: cells }, ts: Date.now() });
                    } else {
                        removedKeys.forEach(function (k) {
                            var parts = k.split('_');
                            cap.push({ type: 'planner', name: parts[0] + ' ' + parts[1] + ' — ' + labelOf(prev._planner[k]), item: { day: parts[0], hour: parts[1], text: prev._planner[k] }, ts: Date.now() });
                        });
                    }
                }

                if (cap.length) {
                    /* dedupe: skip anything explicitly pushed to trash during THIS save */
                    if (d.trash && d.trash.length) {
                        var prevSet = {};
                        (prev._tk || []).forEach(function (k) { prevSet[k] = 1; });
                        var fresh = {};
                        d.trash.forEach(function (e) { var k = keyOf(innerItem(e)); if (!prevSet[k]) fresh[k] = 1; });
                        cap = cap.filter(function (c) { return !fresh[keyOf(c.item)]; });
                    }
                    if (cap.length) {
                        d.trash = (d.trash && d.trash.push) ? d.trash : [];
                        cap.forEach(function (c) {
                            d.trash.push({ id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
                                type: c.type, name: c.name, item: c.item, deletedAt: c.ts, ts: c.ts });
                        });
                        while (d.trash.length > TRASH_MAX_ITEMS) d.trash.shift();
                        try {
                            var size = JSON.stringify(d).length;
                            while (size > 4300000 && d.trash.length) { d.trash.shift(); size = JSON.stringify(d).length; }
                        } catch (e) {}
                        if (typeof window.__ehToast === 'function') window.__ehToast(cap.length + ' item' + (cap.length > 1 ? 's' : '') + ' moved to Trash');
                    }
                }
            }
        } catch (e) {}
        try { prev = snap(d); } catch (e) {}
        var r2 = __origSave(d);
        updateTrashCount();
        return r2;
    }
    if (!saveData.__trashWrapped) { saveData = wrappedSave; saveData.__trashWrapped = true; }

    /* ---------------- RESTORE ---------------- */
    var RESTORE = {
        notes: 'notes', note: 'notes', notices: 'notices', notice: 'notices',
        habits: 'habits', habit: 'habits', files: 'files', file: 'files',
        assignments: 'assignments', assignment: 'assignments',
        goals: 'goals', goal: 'goals',
        readinglist: 'readingList', reading: 'readingList',
        lists: 'lists', list: 'lists',
        flashcards: 'flashcards.decks', deck: 'flashcards.decks'
    };
    function arrFor(d, type) {
        var c = d;
        String(RESTORE[(type || '').toLowerCase()] || '').split('.').forEach(function (k) { c = c ? c[k] : null; });
        return (c && c.push) ? c : null;
    }
    function restoreEntry(d, entry) {
        var back = innerItem(entry), type = (entry.type || guessType(back) || '').toLowerCase();
        if (type === 'planner' && back && back.day && back.hour) {
            if (!d.planner) d.planner = {};
            d.planner[back.day + '_' + back.hour] = back.text;
            return true;
        }
        if (type === 'planner-full' && back && back.cells) {
            if (!d.planner) d.planner = {};
            Object.keys(back.cells).forEach(function (k) { if (!d.planner[k]) d.planner[k] = back.cells[k]; });
            return true;
        }
        if (type === 'flashcard-card' && back && back.card) {
            var deck = (d.flashcards && d.flashcards.decks || []).find(function (x) { return x.id === back.deckId || x.name === back.deckName; });
            if (!deck) {
                deck = { id: back.deckId || Date.now().toString(36), name: back.deckName || 'Restored deck', cards: [] };
                if (!d.flashcards) d.flashcards = { decks: [] };
                d.flashcards.decks.push(deck);
            }
            if (!deck.cards.find(function (c) { return c.id === back.card.id; })) deck.cards.push(back.card);
            return true;
        }
        var arr = arrFor(d, type);
        if (arr) {
            var it = innerItem(entry);
            if (!arr.some(function (x) { return x && it && x.id != null && x.id === it.id; })) arr.push(it);
            return true;
        }
        return false;
    }

    /* ---------------- public API (same names as before) ---------------- */
    window.pushToTrash = function (data, itemType, itemData, name) {
        if (!data.trash) data.trash = [];
        purgeExpired(data);
        var ik = keyOf(itemData);
        var dup = data.trash.some(function (e) { return e.type === itemType && keyOf(innerItem(e)) === ik; });
        if (dup) return;
        var now = Date.now();
        data.trash.push({
            id: now.toString(36) + Math.random().toString(36).substr(2, 5),
            type: itemType,
            name: name || labelOf(itemData),
            data: itemData, item: itemData,          /* both keys → old + new readers work */
            deletedAt: now, ts: now
        });
        while (data.trash.length > TRASH_MAX_ITEMS) data.trash.shift();
    };

    window.updateTrashCount = function () {
        var btn = document.getElementById('trashBtn');
        if (!btn) return;
        var n = trashCount();
        btn.innerHTML = '<i class="ph ph-trash" aria-hidden="true"></i> Trash (' + n + ')';
    };

    window.setupTrash = function () {
        var btn = document.getElementById('trashBtn');
        if (!btn || btn.dataset.trashHooked) return;
        btn.dataset.trashHooked = '1';
        updateTrashCount();
        btn.addEventListener('click', function (e) { e.preventDefault(); openTrashModal(); });
    };

    window.refreshCurrentPage = function () {
        var path = window.location.pathname.split('/').pop() || 'index.html';
        if (path === 'index.html' || path === '') { if (typeof renderDashboard === 'function') renderDashboard(); }
        else if (path === 'files.html') { if (typeof renderFileList === 'function') renderFileList(); }
        else if (path === 'notes.html') { if (typeof setupNotes === 'function') setupNotes(); }
        else if (path === 'notice.html') { if (typeof setupNotice === 'function') setupNotice(); }
        else if (path === 'habits.html') { if (typeof setupHabits === 'function') setupHabits(); }
        else if (path === 'assignments.html') { if (typeof window.renderAssignments === 'function') window.renderAssignments(); else if (typeof setupAssignments === 'function') setupAssignments(); }
        else if (path === 'planner.html') { if (typeof window.renderPlannerGrid === 'function') window.renderPlannerGrid(); else if (typeof setupPlanner === 'function') setupPlanner(); }
        else if (path === 'flashcards.html') { if (typeof window.renderFlashcards === 'function') window.renderFlashcards(); else if (typeof setupFlashcards === 'function') setupFlashcards(); }
        else if (path === 'reading.html') { if (typeof window.renderReading === 'function') window.renderReading(); else if (typeof setupReading === 'function') setupReading(); }
    };

    function refreshLists(types) {
        var hit = 0;
        (types || []).forEach(function (t) {
            var map = { notes: 'setupNotes', notices: 'setupNotice', habits: 'setupHabits', files: 'renderFileList',
                assignments: 'renderAssignments', readingList: 'renderReading', flashcards: 'renderFlashcards',
                'flashcard-card': 'renderFlashcards', planner: 'renderPlannerGrid', 'planner-full': 'renderPlannerGrid', lists: 'renderListMaker' };
            var fn = map[t];
            if (fn && typeof window[fn] === 'function') { try { window[fn](); hit++; } catch (e) {} }
        });
        try { if (typeof refreshCurrentPage === 'function') { refreshCurrentPage(); hit++; } } catch (e) {}
        if (!hit && typeof renderDashboard === 'function') { try { renderDashboard(); hit++; } catch (e) {} }
    }

    /* ---------------- MODAL ---------------- */
    var CSS = '#tc-modal{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:18px;font-family:var(--font,system-ui,sans-serif)}' +
        '#tc-modal[hidden]{display:none!important}' +
        '.tc-scrim{position:absolute;inset:0;background:rgba(2,5,10,.6);opacity:0;transition:opacity .22s}' +
        '.tc-panel{position:relative;width:min(600px,100%);max-height:min(80vh,760px);display:flex;flex-direction:column;background:var(--surface-raised,rgba(13,22,37,.96));border:1px solid var(--line,rgba(148,163,184,.2));border-radius:16px;box-shadow:0 30px 80px rgba(0,0,0,.5);opacity:0;transform:translateY(12px) scale(.98);transition:opacity .24s cubic-bezier(.16,1,.3,1),transform .24s cubic-bezier(.16,1,.3,1);overflow:hidden}' +
        '#tc-modal.tc-in .tc-scrim{opacity:1}#tc-modal.tc-in .tc-panel{opacity:1;transform:none}' +
        '.tc-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 20px 14px;border-bottom:1px solid var(--line,rgba(148,163,184,.15))}' +
        '.tc-eyebrow{font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent,#3fd2b0);font-weight:700;margin-bottom:4px}' +
        '.tc-title{font-family:var(--display,var(--font,sans-serif));font-weight:700;font-size:20px;color:var(--ink,#edf2f7)}' +
        '.tc-x{width:32px;height:32px;border-radius:50%;border:1px solid var(--line,#2a3648);background:transparent;color:var(--ink,#edf2f7);cursor:pointer;font-size:14px}' +
        '.tc-body{padding:16px 20px 22px;overflow-y:auto}' +
        '.tc-toolbar{display:flex;gap:10px;align-items:center;margin-bottom:12px;flex-wrap:wrap}' +
        '.tc-search{flex:1;min-width:170px;display:flex;align-items:center;gap:8px;background:rgba(0,0,0,.3);border:1px solid var(--line,#2a3648);border-radius:999px;padding:0 14px;color:var(--muted,#8d9aa9)}' +
        '.tc-search input{flex:1;background:none;border:none;outline:none;color:var(--ink,#edf2f7);height:40px;font:inherit;font-size:14px;min-width:0}' +
        '.tc-count{font-size:12px;font-weight:700;color:var(--muted,#8d9aa9);white-space:nowrap}' +
        '.tc-actions{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap}' +
        '.tc-btn{border:1px solid var(--line,#2a3648);background:transparent;color:var(--ink,#edf2f7);border-radius:8px;padding:6px 12px;font:600 12.5px var(--font,sans-serif);cursor:pointer;transition:border-color .15s,color .15s,background .15s}' +
        '.tc-btn:hover{border-color:var(--accent,#3fd2b0);color:var(--accent,#3fd2b0)}' +
        '.tc-btn.danger:hover{border-color:var(--danger,#f0938c);color:var(--danger,#f0938c);background:var(--danger-soft,rgba(240,147,140,.12))}' +
        '.tc-row{display:flex;align-items:center;gap:11px;padding:10px 2px;border-top:1px solid var(--line,rgba(148,163,184,.12))}' +
        '.tc-row:first-child{border-top:none}.tc-ic{font-size:17px;flex:none;width:26px;text-align:center}' +
        '.tc-main{min-width:0;flex:1}.tc-main b{display:block;font-size:13.5px;color:var(--ink,#edf2f7);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tc-main i{font-style:normal;font-size:11px;color:var(--muted,#8d9aa9)}' +
        '.tc-acts{display:flex;gap:6px;flex:none}' +
        '.tc-empty{border:1px dashed rgba(63,210,176,.3);border-radius:12px;padding:28px 18px;text-align:center;color:var(--muted,#8d9aa9);font-size:13.5px;line-height:1.6}';

    var armed = -1, armedEmpty = false, q = '', armedT = null, armedEmptyT = null;
    var ICONS = { notes: '📝', note: '📝', notices: '📌', notice: '📌', habits: '🔁', habit: '🔁',
        files: '📎', file: '📎', assignments: '📚', assignment: '📚', goals: '🎯', goal: '🎯',
        readinglist: '🔖', reading: '🔖', lists: '🗒', list: '🗒', flashcards: '🃏', deck: '🃏',
        'flashcard-card': '🃏', planner: '📅', 'planner-full': '📅' };
    function when(ts) {
        if (!ts) return '—';
        try {
            var d = new Date(ts);
            return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' · ' +
                d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
        } catch (e) { return '—'; }
    }
    function inject() {
        if (document.getElementById('tc-modal')) return;
        var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        document.body.insertAdjacentHTML('beforeend',
            '<div id="tc-modal" hidden><div class="tc-scrim" data-tc-close></div>' +
            '<div class="tc-panel" role="dialog" aria-modal="true" aria-label="Trash">' +
            '<div class="tc-head"><div><div class="tc-eyebrow">Recycle bin · 30-day keep</div><div class="tc-title">Trash</div></div>' +
            '<button class="tc-x" data-tc-close aria-label="Close">✕</button></div>' +
            '<div class="tc-body"><div class="tc-toolbar">' +
            '<div class="tc-search">🔍<input id="tc-q" placeholder="Search trash…"></div>' +
            '<span class="tc-count" id="tc-count"></span></div>' +
            '<div class="tc-actions"><button class="tc-btn" id="tc-restoreall">♻ Restore all</button>' +
            '<button class="tc-btn danger" id="tc-emptyall">Empty trash</button></div>' +
            '<div class="tc-list" id="tc-list"></div></div></div></div>');
        document.getElementById('tc-q').addEventListener('input', function (e) { q = e.target.value; render(); });
    }
    function render() {
        var listEl = document.getElementById('tc-list'); if (!listEl) return;
        var d = loadData(); purgeExpired(d); saveData(d);
        var tr = d.trash || [];
        document.getElementById('tc-count').textContent = tr.length + (tr.length === 1 ? ' item' : ' items');
        var ea = document.getElementById('tc-emptyall');
        ea.textContent = armedEmpty ? 'Really empty all?' : 'Empty trash';
        ea.style.color = armedEmpty ? 'var(--danger,#f0938c)' : '';
        var f = tr.map(function (w, i) { return { w: w, i: i }; }).filter(function (x) {
            var t = (x.w.type || guessType(innerItem(x.w)) || '');
            return !q || ((x.w.name || labelOf(innerItem(x.w))) + ' ' + t).toLowerCase().indexOf(q.toLowerCase()) > -1;
        });
        listEl.innerHTML = tr.length === 0
            ? '<div class="tc-empty">Trash is empty.<br>Deleted notes, files, decks, plans, assignments and more will appear here for 30 days.</div>'
            : (f.length ? f.map(function (x) {
                var back = innerItem(x.w), type = (x.w.type || guessType(back) || 'item').toLowerCase();
                return '<div class="tc-row"><span class="tc-ic">' + (ICONS[type] || '🗑') + '</span>' +
                    '<span class="tc-main"><b>' + esc(x.w.name || labelOf(back) || 'Untitled item') + '</b><i>' + esc(type) + ' · deleted ' + when(entryTime(x.w)) + '</i></span>' +
                    (armed === x.i
                        ? '<span class="tc-acts"><button class="tc-btn danger" data-tc-confirm="' + x.i + '">Sure?</button><button class="tc-btn" data-tc-cancel="1">Keep</button></span>'
                        : '<span class="tc-acts"><button class="tc-btn" data-tc-restore="' + x.i + '">Restore</button><button class="tc-btn danger" data-tc-arm="' + x.i + '">Delete forever</button></span>') + '</div>';
            }).join('') : '<div class="tc-empty">Nothing matches “' + esc(q) + '”.</div>');
    }
    function restoreAt(i) {
        var d = loadData(); if (!d || !d.trash || !d.trash[i]) return;
        var entry = d.trash[i];
        var type = (entry.type || '').toLowerCase();
        if (restoreEntry(d, entry)) {
            d.trash.splice(i, 1);
            if (typeof addActivity === 'function') { addActivity(d, 'restore', 'Restored from Trash: ' + (entry.name || entry.type)); saveData(d); }
            else saveData(d);
            if (typeof window.__ehToast === 'function') window.__ehToast('Restored');
            render(); updateTrashCount(); refreshLists([type]);
        } else {
            if (typeof window.__ehToast === 'function') window.__ehToast('Unknown item type — use TrashCore.diag() in the console');
        }
    }
    function deleteAt(i) {
        var d = loadData(); if (!d || !d.trash || !d.trash[i]) return;
        d.trash.splice(i, 1); saveData(d);
        if (typeof window.__ehToast === 'function') window.__ehToast('Deleted forever');
        render(); updateTrashCount();
    }
    function restoreAll() {
        var d = loadData(), n = (d.trash || []).length;
        if (!n) { if (window.__ehToast) window.__ehToast('Trash is empty'); return; }
        var ok = 0, types = {};
        for (var i = d.trash.length - 1; i >= 0; i--) {
            var type = (d.trash[i].type || '').toLowerCase();
            if (restoreEntry(d, d.trash[i])) { d.trash.splice(i, 1); ok++; types[type] = 1; }
        }
        saveData(d);
        if (typeof window.__ehToast === 'function') window.__ehToast(ok + ' of ' + n + ' restored' + (ok < n ? ' (' + (n - ok) + ' unknown left)' : ''));
        render(); updateTrashCount(); refreshLists(Object.keys(types));
    }
    function emptyAll() {
        var d = loadData(), n = (d.trash || []).length;
        if (!n) { if (window.__ehToast) window.__ehToast('Trash is already empty'); return; }
        d.trash = []; saveData(d);
        if (typeof window.__ehToast === 'function') window.__ehToast(n + ' item(s) deleted forever');
        render(); updateTrashCount();
    }
    window.openTrashModal = function () {
        inject(); armed = -1; armedEmpty = false; q = '';
        var qi = document.getElementById('tc-q'); if (qi) qi.value = '';
        var m = document.getElementById('tc-modal'); m.hidden = false; render();
        requestAnimationFrame(function () { requestAnimationFrame(function () { m.classList.add('tc-in'); }); });
    };
    document.addEventListener('click', function (e) {
        var b = e.target; if (!b.closest) return;
        var a = b.closest('[data-tc-restore],[data-tc-arm],[data-tc-confirm],[data-tc-cancel],#tc-restoreall,#tc-emptyall,[data-tc-close]');
        if (!a) return;
        if (a.hasAttribute('data-tc-close')) { close(); return; }
        if (a.id === 'tc-restoreall') { restoreAll(); return; }
        if (a.id === 'tc-emptyall') {
            if (!armedEmpty) { armedEmpty = true; render(); clearTimeout(armedEmptyT);
                armedEmptyT = setTimeout(function () { armedEmpty = false; render(); }, 3000); }
            else { armedEmpty = false; emptyAll(); } return; }
        if (a.dataset.tcRestore != null) { armed = -1; restoreAt(+a.dataset.tcRestore); return; }
        if (a.dataset.tcArm != null) { armed = +a.dataset.tcArm; armedEmpty = false; render(); clearTimeout(armedT);
            armedT = setTimeout(function () { armed = -1; render(); }, 3000); return; }
        if (a.dataset.tcConfirm != null) { armed = -1; deleteAt(+a.dataset.tcConfirm); return; }
        if (a.dataset.tcCancel != null) { armed = -1; render(); return; }
    });
    function close() {
        var m = document.getElementById('tc-modal'); if (!m || m.hidden) return;
        m.classList.remove('tc-in'); setTimeout(function () { m.hidden = true; }, 220);
    }
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', updateTrashCount);
    else updateTrashCount();
    setTimeout(updateTrashCount, 800);

    window.TrashCore = {
        open: window.openTrashModal, close: close, count: trashCount, restoreAll: restoreAll, empty: emptyAll,
        diag: function () {
            console.log('— TRASH v3 —');
            console.log('saveData wrapped:', !!saveData.__trashWrapped);
            try {
                console.table((loadData().trash || []).map(function (t, i) {
                    var it = innerItem(t);
                    return { i: i, type: t.type || guessType(it) || '?', label: t.name || labelOf(it),
                        when: when(entryTime(t)), keys: Object.keys(t).join(',') };
                }));
            } catch (e) { console.log(e); }
        }
    };
})();
// ================================================================
// FILE ANNOTATION (overrides renderFileList to add note inputs + trash)
// ================================================================
function renderFileList() {
    var container = document.getElementById('fileList');
    if (!container) return;
    var data = loadData();
    if (!data.fileAnnotations) data.fileAnnotations = {};

    if (data.files.length === 0) {
        container.innerHTML = '<p class="empty-state">' + getTranslation('no_files') + '</p>';
        return;
    }

    container.innerHTML = data.files.map(function (f) {
        var note = data.fileAnnotations[f.id] || '';
        return '<div class="file-item" style="flex-direction:column; align-items:stretch; gap:0.4rem;">' +
            '<div class="file-item-row">' +
                '<a href="#" class="file-name" data-fileid="' + f.id + '">📄 ' + f.name + '</a>' +
                '<span class="file-size">' + (f.size / 1024).toFixed(1) + ' KB</span>' +
                '<button class="btn-primary-sm" data-action="download" data-fileid="' + f.id + '">⬇ Download</button>' +
                '<button class="delete-item-btn" data-id="' + f.id + '">✕</button>' +
            '</div>' +
            '<input type="text" class="file-note-input" placeholder="📝 Add note about this file..." data-fileid="' + f.id + '" value="' + note.replace(/"/g, '&quot;') + '" />' +
        '</div>';
    }).join('');

    // Open link (Blob URL — reliable for every file type)
    container.querySelectorAll('.file-name').forEach(function (a) {
        a.addEventListener('click', function (e) {
            e.preventDefault();
            openFile(this.dataset.fileid, 'open');
        });
    });

    // Download button (Blob URL + download attribute)
    container.querySelectorAll('[data-action="download"]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            openFile(this.dataset.fileid, 'download');
        });
    });

    // Delete single file (soft delete → Trash)
    container.querySelectorAll('.delete-item-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var id = this.dataset.id;
            if (confirm('Delete this file? It will be moved to Trash for 24 hours.')) {
                var d = loadData();
                var item = d.files.find(function (x) { return x.id === id; });
                if (item) pushToTrash(d, 'file', item);
                d.files = d.files.filter(function (x) { return x.id !== id; });
                addActivity(d, 'delete', 'Moved file to trash');
                saveData(d);
                renderFileList();
                updateTrashCount();
                if (document.getElementById('statFiles') && typeof renderDashboard === 'function') renderDashboard();
            }
        });
    });

    // Per-file annotation
    container.querySelectorAll('.file-note-input').forEach(function (inp) {
        inp.addEventListener('change', function () {
            var fileId = this.dataset.fileid;
            var d = loadData();
            if (!d.fileAnnotations) d.fileAnnotations = {};
            d.fileAnnotations[fileId] = this.value;
            saveData(d);
        });
        inp.addEventListener('keypress', function (e) {
            if (e.key === 'Enter') this.blur();
        });
    });
}

// Convert base64 data URL → Blob → blob: URL, then open or download
function openFile(fileId, mode) {
    var data = loadData();
    var file = data.files.find(function (f) { return f.id === fileId; });
    if (!file) return;

    try {
        // Parse base64 data URL: "data:<mime>;base64,<payload>"
        var parts = file.data.split(',');
        var mimeMatch = parts[0].match(/data:(.*?);base64/);
        var mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
        var b64 = parts[1];
        var binary = atob(b64);
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        var blob = new Blob([bytes], { type: mime });
        var blobUrl = URL.createObjectURL(blob);

        if (mode === 'download') {
            var a = document.createElement('a');
            a.href = blobUrl;
            a.download = file.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 5000);
        } else {
            window.open(blobUrl, '_blank');
            setTimeout(function () { URL.revokeObjectURL(blobUrl); }, 30000);
        }
    } catch (e) {
        alert('Could not open file: ' + e.message);
    }
}

// ================================================================
// COMMAND PALETTE v4 — improved & expanded (builds on v3)
// Ctrl+K to open · Esc to close · ↑↓ navigate · Enter run · Tab autocomplete
//
// WHAT'S NEW IN v4 (nothing from v3 was removed):
//   • Ctrl+K now works automatically — no initCommandPalette() call needed
//   • "Press Ctrl + K for details" hint pill (bottom-right, click = open)
//   • Study Tools group: Timer (5/10/25/45/60 min + custom), Stopwatch,
//     Translator (auto-detect + 17 languages), Quick Tasks (saved list),
//     Study Vault, Mark Analyzer
//   • Instant calculator inside the palette: type =25*4+10 → Enter copies
//   • Search the Web, Copy Page Link, Palette Help & Shortcuts
//   • Timers survive page navigation (state kept in localStorage)
//   • DISSOLVED (v4.1): the palette no longer runs its own timers.
//     "Start Timer" (5/10/25/45/60 + custom) now drives the DASHBOARD
//     TASK TIMER — it sets your minutes and presses Start for you.
//     The "Stopwatch" now IS the Deep Work timer (counts up there).
//     From any other page the palette opens the Dashboard and starts
//     the right timer automatically. Two timers total — the page
//     widgets — and the palette is their universal remote.
//   • No-op-proof v2: unavailable actions now SAY SO via a toast instead
//     of silently doing nothing
//   • No-overlap guarantee: floating corner buttons (Study Vault, Mark
//     Analyzer, back-to-top FABs…) are nudged a bit upward so they never
//     sit under the "Press Ctrl + K" pill — and if anything still
//     collides, the pill itself lifts above the stack automatically
//
// WIRING (index.html):
//   <script src="command-palette.js"></script>   ← same as before
//   The hint pill is injected automatically on every page.
//   To disable the pill on a page:
//     <script src="command-palette.js" data-cp-hint="off"></script>
//   or set window.studyHubCpHint = false before this file loads.
//
//   Optional pill control (set any time, e.g. in your own script):
//     window.studyHubCpPillOffset = 120;   // pin the pill's bottom offset (px)
//     window.studyHubCpNoLift = true;      // never move YOUR buttons — pill dodges instead
// ================================================================
(function () {
    'use strict';

    // ---------- Helpers (bulletproof) ----------
    function clickIfPresent(id) {
        var el = document.getElementById(id);
        if (el) {
            el.click();
            return true;
        }
        return false;
    }

    function clickFirstPresent(ids) {
        for (var i = 0; i < ids.length; i++) {
            if (clickIfPresent(ids[i])) return true;
        }
        return false;
    }

    function goThenFocus(url, inputId, delay) {
        // If we're already on the target page, just focus — no reload
        var current = window.location.pathname.split('/').pop() || 'index.html';
        var target = url;
        if (current === target) {
            var inp = document.getElementById(inputId);
            if (inp) {
                inp.focus();
                if (inp.select) inp.select();
                inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            return;
        }
        // Different page: stash the focus request, navigate, let boot() pick it up
        try {
            sessionStorage.setItem('studyHubFocusAfterNav', inputId);
        } catch (e) {}
        location.href = url;
    }

    function scrollToSelector(sel) {
        var el = document.querySelector(sel);
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            // Flash it so the user sees what was highlighted
            el.style.transition = 'box-shadow 0.3s ease';
            el.style.boxShadow = '0 0 0 3px rgba(94,234,212,0.55), 0 0 40px rgba(94,234,212,0.35)';
            setTimeout(function () {
                el.style.boxShadow = '';
            }, 1500);
            return true;
        }
        return false;
    }

    function openBlockerSettingsSafe() {
        if (window.studyHubBlocker && typeof window.studyHubBlocker.settings === 'function') {
            window.studyHubBlocker.settings();
        } else {
            // Fallback: dispatch Shift+Click behavior on the blocker button if it exists
            var btn = document.getElementById('blockerToggle');
            if (btn) {
                // Simulate the shift-click path
                var ev = new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true });
                btn.dispatchEvent(ev);
            } else {
                cpToast('Blocker is not available on this page');
            }
        }
    }

    function openTrashSafe() {
        if (typeof window.openTrashModal === 'function') {
            window.openTrashModal();
            return;
        }
        // Fallback: click the trash button
        var btn = document.getElementById('trashBtn');
        if (btn) btn.click();
        else cpToast('Trash is not available on this page');
    }

    function openCalendarSafe() {
        var btn = document.getElementById('calendarExpandBtn');
        if (btn) {
            btn.click();
            return;
        }
        // Fallback: some pages render the modal directly
        var modal = document.getElementById('calendarModal');
        if (modal) {
            modal.style.display = 'flex';
            // Trigger a re-render if the calendar init exists
            if (typeof window.initCalendar === 'function') {
                try { window.initCalendar(); } catch (e) {}
            }
        } else {
            cpToast('Calendar is not available on this page');
        }
    }

    // ---------- Toast (self-contained, no dependencies) ----------
    function cpToast(msg) {
        if (typeof window.showToast === 'function') { window.showToast(msg); return; }
        if (!document.body) return;
        var wrap = document.getElementById('cpToastWrap');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'cpToastWrap';
            wrap.className = 'cpw-toastwrap';
            document.body.appendChild(wrap);
        }
        var t = document.createElement('div');
        t.className = 'cpw-toast';
        t.textContent = msg;
        wrap.appendChild(t);
        while (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
        setTimeout(function () {
            t.style.opacity = '0';
            t.style.transform = 'translateY(-6px)';
            setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 220);
        }, 2600);
    }

    // ---------- Clipboard (with legacy fallback) ----------
    function legacyCopy(text) {
        try {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
        } catch (e) {}
    }

    function copyText(text, okMsg) {
        var done = function () { cpToast(okMsg || ('Copied: ' + text)); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, function () { legacyCopy(text); done(); });
        } else {
            legacyCopy(text);
            done();
        }
    }

    // ---------- Sound (timer done chime) ----------
    var cpAudioCtx = null;
    function ensureAudio() {
        try {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (AC && !cpAudioCtx) cpAudioCtx = new AC();
        } catch (e) {}
    }
    function beep(times) {
        try {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            if (!cpAudioCtx) cpAudioCtx = new AC();
            if (cpAudioCtx.state === 'suspended') cpAudioCtx.resume();
            var n = Math.max(1, times || 1);
            for (var i = 0; i < n; i++) {
                (function (idx) {
                    var o = cpAudioCtx.createOscillator();
                    var g = cpAudioCtx.createGain();
                    o.type = 'sine';
                    o.frequency.value = 880;
                    o.connect(g);
                    g.connect(cpAudioCtx.destination);
                    var t0 = cpAudioCtx.currentTime + idx * 0.35;
                    g.gain.setValueAtTime(0.0001, t0);
                    g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.03);
                    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
                    o.start(t0);
                    o.stop(t0 + 0.3);
                })(i);
            }
        } catch (e) {}
    }

    // ---------- Tool targets (edit these to wire your own widgets) ----------
    // Each tool tries, in order: scroll to selector → click a button id →
    // scroll to any selector → navigate to the page.
    var TOOL_TARGETS = {
        calc:  { name: 'Calculator',    ids: ['calculatorBtn', 'calcBtn', 'openCalculator'],     selectors: ['.calculator-widget', '.calculator-card', '#calculatorWidget'],        page: 'calculator.html' },
        vault: { name: 'Study Vault',   ids: ['studyVaultBtn', 'vaultBtn', 'vaultToggle'],       selectors: ['.study-vault', '.vault-widget', '#studyVault'],                       page: 'files.html' },
        marks: { name: 'Mark Analyzer', ids: ['marksAnalyzerBtn', 'marksBtn', 'analyzerBtn'],    selectors: ['.marks-analyzer', '.marks-widget', '#marksAnalyzer', '.grade-analyzer'], page: 'index.html' }
    };

    function openToolTarget(key) {
        var t = TOOL_TARGETS[key];
        if (!t) return false;
        if (clickFirstPresent(t.ids)) return true;
        for (var i = 0; i < t.selectors.length; i++) {
            if (scrollToSelector(t.selectors[i])) return true;
        }
        if (key === 'vault' && window.studyHubVault && typeof window.studyHubVault.open === 'function') {
            window.studyHubVault.open();
            return true;
        }
        var current = window.location.pathname.split('/').pop() || 'index.html';
        if (current === t.page) {
            cpToast(t.name + ': widget not found on this page — see TOOL_TARGETS in command-palette.js');
            return true;
        }
        location.href = t.page;
        return true;
    }

    // ---------- Command registry ----------
    // Groups: 'recent', 'go', 'do', 'make', 'study', 'tool', 'theme', 'calc'
    var CP_COMMANDS = [
        // ---- Navigation ----
        { id: 'go.dash',    group: 'go', icon: '<i class="ph ph-rocket-launch" aria-hidden="true"></i>', label: 'Dashboard',         hint: 'home · overview · stats',    keywords: ['home','main','start','overview'], action: function () { location.href = 'index.html'; } },
        { id: 'go.notes',   group: 'go', icon: '<i class="ph ph-pen-nib" aria-hidden="true"></i>', label: 'Notes',             hint: 'jot · writing · ideas',      keywords: ['note','jot','write'],             action: function () { location.href = 'notes.html'; } },
        { id: 'go.habits',  group: 'go', icon: '<i class="ph ph-fire" aria-hidden="true"></i>', label: 'Habits',            hint: 'streak · routine · daily',   keywords: ['habit','streak','routine'],       action: function () { location.href = 'habits.html'; } },
        { id: 'go.ai',      group: 'go', icon: '<i class="ph ph-robot" aria-hidden="true"></i>', label: 'AI Tools',          hint: 'summarize · gpt · tools',    keywords: ['ai','gpt','tools','assistant'],   action: function () { location.href = 'ai-tools.html'; } },
        { id: 'go.files',   group: 'go', icon: '<i class="ph ph-folder-open" aria-hidden="true"></i>', label: 'Files',             hint: 'upload · storage · docs',    keywords: ['file','upload','storage'],        action: function () { location.href = 'files.html'; } },
        { id: 'go.assign',  group: 'go', icon: '<i class="ph ph-clipboard-text" aria-hidden="true"></i>', label: 'Assignments',       hint: 'homework · deadline · due',  keywords: ['assignment','homework','task'],   action: function () { location.href = 'assignments.html'; } },
        { id: 'go.planner', group: 'go', icon: '<i class="ph ph-calendar-blank" aria-hidden="true"></i>', label: 'Planner',           hint: 'schedule · timetable',       keywords: ['planner','schedule','calendar'],  action: function () { location.href = 'planner.html'; } },
        { id: 'go.flash',   group: 'go', icon: '<i class="ph ph-cards" aria-hidden="true"></i>', label: 'Flashcards',        hint: 'cards · decks · review',     keywords: ['flash','card','deck','review'],   action: function () { location.href = 'flashcards.html'; } },
        { id: 'go.read',    group: 'go', icon: '<i class="ph ph-book-open" aria-hidden="true"></i>', label: 'Reading',           hint: 'articles · links · read',    keywords: ['read','article','bookmark'],      action: function () { location.href = 'reading.html'; } },
        { id: 'go.notice',  group: 'go', icon: '<i class="ph ph-megaphone" aria-hidden="true"></i>', label: 'Notice',            hint: 'pinboard · bulletin',        keywords: ['notice','announce','bulletin'],   action: function () { location.href = 'notice.html'; } },

        // ---- Actions ----
        { id: 'do.pomoStart', group: 'do', icon: '<i class="ph ph-play" aria-hidden="true"></i>',  label: 'Start Pomodoro',    hint: 'timer · focus 25',      keywords: ['pomo','timer','focus','start'],  action: function () { if (!clickIfPresent('pomoStart')) cpToast('Pomodoro controls are not on this page'); } },
        { id: 'do.pomoStop',  group: 'do', icon: '<i class="ph ph-stop" aria-hidden="true"></i>',  label: 'Stop Pomodoro',     hint: 'pause timer',           keywords: ['stop','pause','pomo'],           action: function () { if (!clickIfPresent('pomoStop')) cpToast('Pomodoro controls are not on this page'); } },
        { id: 'do.pomoReset', group: 'do', icon: '<i class="ph ph-arrow-clockwise" aria-hidden="true"></i>',  label: 'Reset Pomodoro',    hint: 'clear timer',           keywords: ['reset','clear','pomo'],          action: function () { if (!clickIfPresent('pomoReset')) cpToast('Pomodoro controls are not on this page'); } },
        { id: 'do.dwStart',   group: 'do', icon: '<i class="ph ph-timer" aria-hidden="true"></i>',  label: 'Start Deep Work',   hint: 'flow · long focus',     keywords: ['deepwork','deep','flow','start'],action: function () { if (!clickIfPresent('dwStart')) cpToast('Deep Work controls are not on this page'); } },
        { id: 'do.dwStop',    group: 'do', icon: '<i class="ph ph-pause" aria-hidden="true"></i>',  label: 'Stop Deep Work',    hint: 'end deep session',      keywords: ['deepwork','stop','end'],         action: function () { if (!clickIfPresent('dwStop')) cpToast('Deep Work controls are not on this page'); } },
        { id: 'do.dwReset',   group: 'do', icon: '<i class="ph ph-arrow-clockwise" aria-hidden="true"></i>',  label: 'Reset Deep Work',   hint: 'clear deep timer',      keywords: ['deepwork','reset'],              action: function () { if (!clickIfPresent('dwReset')) cpToast('Deep Work controls are not on this page'); } },
        { id: 'do.focusOn',   group: 'do', icon: '<i class="ph ph-lock-open" aria-hidden="true"></i>', label: 'Toggle Focus Mode', hint: 'do not disturb · zen',  keywords: ['focus','zen','distraction'],     action: function () { if (!clickIfPresent('focusToggle')) cpToast('Focus mode toggle is not on this page'); } },
        { id: 'do.blocker',   group: 'do', icon: '<i class="ph ph-shield-check" aria-hidden="true"></i>', label: 'Blocker Settings',  hint: 'block · distractions',  keywords: ['block','shield','distraction'],  action: openBlockerSettingsSafe },
        { id: 'do.blockerLog',group: 'do', icon: '<i class="ph ph-scroll" aria-hidden="true"></i>', label: 'Blocker Log',       hint: 'blocked attempts',      keywords: ['block','log','history'],         action: function () {
            if (window.studyHubBlocker && typeof window.studyHubBlocker.log === 'function') {
                window.studyHubBlocker.log();
            } else {
                cpToast('Blocker log is not available on this page');
            }
        } },

        // ---- Create ----
        { id: 'make.note',   group: 'make', icon: '<i class="ph ph-note-pencil" aria-hidden="true"></i>', label: 'New Note',   hint: 'create · jot',    keywords: ['new','add','note','create'],  action: function () { goThenFocus('notes.html', 'noteInput'); } },
        { id: 'make.habit',  group: 'make', icon: '<i class="ph ph-plus" aria-hidden="true"></i>', label: 'New Habit',  hint: 'create · add',    keywords: ['new','add','habit','create'], action: function () { goThenFocus('habits.html', 'habitInput'); } },
        { id: 'make.notice', group: 'make', icon: '<i class="ph ph-push-pin" aria-hidden="true"></i>', label: 'New Notice', hint: 'pin · announce',  keywords: ['new','add','notice','pin'],   action: function () { goThenFocus('notice.html', 'noticeInput'); } },

        // ---- Study tools (v4) ----
        { id: 'study.timer5',      group: 'study', icon: '<i class="ph ph-timer" aria-hidden="true"></i>',       label: 'Task Timer · 5 min',     hint: 'sets 5 min & starts it',  keywords: ['timer','countdown','5','minutes','break'],           action: function () { startTaskTimer(5); } },
        { id: 'study.timer10',     group: 'study', icon: '<i class="ph ph-timer" aria-hidden="true"></i>',       label: 'Task Timer · 10 min',    hint: 'sets 10 min & starts it', keywords: ['timer','countdown','10','minutes','sprint'],         action: function () { startTaskTimer(10); } },
        { id: 'study.timer25',     group: 'study', icon: '<i class="ph ph-timer" aria-hidden="true"></i>',       label: 'Task Timer · 25 min',    hint: 'pomodoro focus block',    keywords: ['timer','pomodoro','focus','25','minutes'],          action: function () { startTaskTimer(25); } },
        { id: 'study.timer45',     group: 'study', icon: '<i class="ph ph-timer" aria-hidden="true"></i>',       label: 'Task Timer · 45 min',    hint: 'long focus block',        keywords: ['timer','countdown','45','minutes','session'],        action: function () { startTaskTimer(45); } },
        { id: 'study.timer60',     group: 'study', icon: '<i class="ph ph-timer" aria-hidden="true"></i>',       label: 'Task Timer · 60 min',    hint: '1 hour focus block',      keywords: ['timer','countdown','60','hour','deep'],             action: function () { startTaskTimer(60); } },
        { id: 'study.timerCustom', group: 'study', icon: '<i class="ph ph-timer" aria-hidden="true"></i>',       label: 'Task Timer · Custom…',   hint: 'pick 1–120 min',          keywords: ['timer','custom','minutes','countdown'],                 action: function () { openTimerModal(); } },
        { id: 'study.stopwatch',   group: 'study', icon: '<i class="ph ph-stopwatch" aria-hidden="true"></i>',   label: 'Stopwatch (Deep Work)',  hint: 'counts up in Deep Work timer', keywords: ['stopwatch','count','up','track','time'],             action: function () { toggleStopwatch(); } },
        { id: 'study.translate',   group: 'study', icon: '<i class="ph ph-translate" aria-hidden="true"></i>',   label: 'Translate Text…',        hint: 'runs the page text translator', keywords: ['translate','translator','language','bangla','english'], action: function (q) { openTextTranslator(q); } },
        { id: 'study.tasks',       group: 'study', icon: '<i class="ph ph-list-checks" aria-hidden="true"></i>', label: 'Open Priority Matrix',   hint: 'dashboard · eisenhower',   keywords: ['task','tasks','todo','list','checklist','priority','matrix'], action: function () { openPriorityMatrix(); } },
        { id: 'study.addTask',     group: 'study', icon: '<i class="ph ph-plus-circle" aria-hidden="true"></i>', label: 'Add Priority Task',      hint: 'type text first, then run', keywords: ['task','add','new','todo','priority'],                  action: function (q) { openPriorityMatrix(String(q || '')); } },
        { id: 'study.vault',       group: 'study', icon: '<i class="ph ph-vault" aria-hidden="true"></i>',       label: 'Open Study Vault',       hint: 'materials · storage',      keywords: ['vault','storage','materials','files','resources'],      action: function () { openToolTarget('vault'); } },
        { id: 'study.marks',       group: 'study', icon: '<i class="ph ph-chart-bar" aria-hidden="true"></i>',   label: 'Mark Analyzer',          hint: 'grades · results',         keywords: ['mark','marks','grade','grades','gpa','analyzer','result','score'], action: function () { openToolTarget('marks'); } },

        // ---- Tools ----
        { id: 'tool.trash',    group: 'tool', icon: '<i class="ph ph-trash" aria-hidden="true"></i>', label: 'Open Trash',        hint: 'restore · deleted',    keywords: ['trash','deleted','restore'],     action: openTrashSafe },
        { id: 'tool.calendar', group: 'tool', icon: '<i class="ph ph-calendar-blank" aria-hidden="true"></i>', label: 'Open Calendar',     hint: 'month · view',         keywords: ['calendar','month','date'],       action: openCalendarSafe },
        { id: 'tool.calc',     group: 'tool', icon: '<i class="ph ph-calculator" aria-hidden="true"></i>', label: 'Jump to Calculator',hint: 'math · numbers',       keywords: ['calc','calculator','math'],      action: function () { openToolTarget('calc'); } },
        { id: 'tool.search',   group: 'tool', icon: '<i class="ph ph-magnifying-glass" aria-hidden="true"></i>', label: 'Focus Quick Search',hint: 'search bar',           keywords: ['search','find','query'],         action: function () {
            var ids = ['searchInput', 'quickSearch', 'globalSearch', 'pageSearch', 'searchBar'];
            for (var i = 0; i < ids.length; i++) {
                var el = document.getElementById(ids[i]);
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    el.focus();
                    if (el.select) el.select();
                    return;
                }
            }
            var alt = document.querySelector('.search-bar input, #searchBar input, input[type="search"]');
            if (alt) {
                alt.scrollIntoView({ behavior: 'smooth', block: 'center' });
                alt.focus();
                if (alt.select) alt.select();
                return;
            }
            cpToast('No search bar found on this page');
        } },
        { id: 'tool.webSearch', group: 'tool', icon: '<i class="ph ph-globe" aria-hidden="true"></i>', label: 'Search the Web', hint: 'google your query',    keywords: ['google','web','internet','online','search'], action: function (q) {
            var s = String(q || '').replace(/^\s*[>@#=]\s*/, '').trim();
            if (!s) { cpToast('Type what to search first, then run this command'); return; }
            window.open('https://www.google.com/search?q=' + encodeURIComponent(s), '_blank');
        } },
        { id: 'tool.copyUrl',  group: 'tool', icon: '<i class="ph ph-link" aria-hidden="true"></i>', label: 'Copy Page Link', hint: 'share this page',      keywords: ['copy','url','link','share','address'], action: function () { copyText(window.location.href, 'Page link copied'); } },
        { id: 'tool.help',     group: 'tool', icon: '<i class="ph ph-question" aria-hidden="true"></i>', label: 'Palette Help & Shortcuts', hint: 'keys · tips · prefixes', keywords: ['help','shortcut','keys','how','guide','tips'], action: function () { openHelpModal(); } },

        // ---- Appearance ----
        { id: 'theme.picker',  group: 'theme', icon: '<i class="ph ph-palette" aria-hidden="true"></i>', label: 'Customize Theme', hint: 'colors · wallpaper', keywords: ['theme','color','background','wallpaper'], action: function () {
            var b = document.querySelector('.theme-picker-fab');
            if (b) b.click();
            else cpToast('Theme picker is not available on this page');
        } }
    ];

    // ---------- Group meta ----------
    var GROUP_ORDER = ['recent', 'go', 'do', 'make', 'study', 'tool', 'theme'];
    var GROUP_META = {
        recent: { label: 'Recently Used', icon: '<i class="ph ph-clock" aria-hidden="true"></i>' },
        go:     { label: 'Go To',         icon: '<i class="ph ph-compass" aria-hidden="true"></i>' },
        do:     { label: 'Actions',       icon: '<i class="ph ph-lightning" aria-hidden="true"></i>' },
        make:   { label: 'Create',        icon: '<i class="ph ph-sparkle" aria-hidden="true"></i>' },
        study:  { label: 'Study Tools',   icon: '<i class="ph ph-graduation-cap" aria-hidden="true"></i>' },
        tool:   { label: 'Tools',         icon: '<i class="ph ph-toolbox" aria-hidden="true"></i>' },
        theme:  { label: 'Appearance',    icon: '<i class="ph ph-palette" aria-hidden="true"></i>' },
        calc:   { label: 'Calculator',    icon: '<i class="ph ph-calculator" aria-hidden="true"></i>' }
    };

    // ---------- Recent uses ----------
    var RECENT_KEY = 'studyHubCmdRecent';
    function loadRecent() {
        try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); }
        catch (e) { return []; }
    }
    function pushRecent(id) {
        var list = loadRecent().filter(function (x) { return x !== id; });
        list.unshift(id);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 4))); } catch (e) {}
    }

    // ---------- Fuzzy match ----------
    function fuzzyMatch(query, text) {
        if (!query) return { score: 0, hits: [] };
        var q = query.toLowerCase();
        var t = text.toLowerCase();
        var qi = 0, score = 0, hits = [], lastMatch = -1;
        for (var ti = 0; ti < t.length && qi < q.length; ti++) {
            if (t[ti] === q[qi]) {
                if (lastMatch === ti - 1) score += 4;
                if (ti === 0) score += 6;
                score += 2;
                hits.push(ti);
                lastMatch = ti;
                qi++;
            }
        }
        if (qi < q.length) return { score: -1, hits: [] };
        score += Math.max(0, 12 - text.length / 4);
        return { score: score, hits: hits };
    }

    // ---------- Inline calculator (=math inside the palette) ----------
    function looksLikeMath(query) {
        var q = String(query || '').trim();
        if (!q) return false;
        if (q.charAt(0) === '=') return true;
        return /^[0-9+\-*/().%\^\s]+$/.test(q) && /\d/.test(q) && /[+\-*/%^]/.test(q);
    }

    function evalMath(query) {
        var expr = String(query || '').replace(/^\s*=\s*/, '').trim();
        // "1,000" → "1000"
        expr = expr.replace(/(\d),(?=\d)/g, '$1');
        if (!expr || !/\d/.test(expr)) return null;
        // Strict whitelist: digits and arithmetic operators only → safe to evaluate
        if (!/^[0-9+\-*/().%\^\s]+$/.test(expr)) return null;
        var js = expr
            .replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')   // 50% → (50/100)
            .replace(/\^/g, '**');                       // 2^10 → 2**10
        try {
            var val = Function('"use strict"; return (' + js + ')')();
            if (typeof val !== 'number' || !isFinite(val)) return null;
            var rounded = Math.round(val * 1e10) / 1e10;
            return { expr: expr, result: String(rounded) };
        } catch (e) { return null; }
    }

    // ---------- State ----------
    var cpActive = false;
    var cpSelectedIdx = 0;
    var cpFiltered = [];
    var cpInput = null;
    var cpResultsEl = null;
    var cpPreviewEl = null;

    // ---------- Public init ----------
    function initCommandPalette() {
        if (initCommandPalette.__wired) return;   // never register keys twice
        initCommandPalette.__wired = true;
        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (cpActive) closeCommandPalette();
                else openCommandPalette();
                return;
            }
            if (!cpActive) return;

            if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
            else if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1); }
            else if (e.key === 'Home') { e.preventDefault(); cpSelectedIdx = 0; renderCpResults(); }
            else if (e.key === 'End') { e.preventDefault(); cpSelectedIdx = Math.max(0, cpFiltered.length - 1); renderCpResults(); }
            else if (e.key === 'Enter') { e.preventDefault(); runSelected(); }
            else if (e.key === 'Tab') {
                e.preventDefault();
                if (cpFiltered[cpSelectedIdx]) {
                    cpInput.value = cpFiltered[cpSelectedIdx].cmd.label;
                    onInput();
                }
            }
        });
    }

    // ---------- Open / Close ----------
    function openCommandPalette(initialQuery) {
        if (cpActive) return;
        cpActive = true;

        var pal = document.createElement('div');
        pal.className = 'command-palette';
        pal.id = 'commandPalette';
        pal.innerHTML = [
            '<div class="cp-content" role="dialog" aria-label="Command palette">',
                '<div class="cp-input-wrap">',
                    '<span class="cp-prompt" aria-hidden="true">›</span>',
                    '<input type="text" id="cpInput" placeholder="Type a command, =math, or search…" autocomplete="off" spellcheck="false" />',
                    '<span class="cp-kbd-hint"><kbd>Esc</kbd></span>',
                '</div>',
                '<div class="cp-body">',
                    '<div class="cp-results" id="cpResults" role="listbox"></div>',
                    '<div class="cp-preview" id="cpPreview"></div>',
                '</div>',
                '<div class="cp-footer">',
                    '<span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>',
                    '<span><kbd>↵</kbd> run</span>',
                    '<span><kbd>Tab</kbd> autocomplete</span>',
                    '<span><kbd>=</kbd> math</span>',
                    '<span class="cp-footer-spacer"></span>',
                    '<span id="cpCounter"></span>',
                '</div>',
            '</div>'
        ].join('');
        document.body.appendChild(pal);

        cpInput     = document.getElementById('cpInput');
        cpResultsEl = document.getElementById('cpResults');
        cpPreviewEl = document.getElementById('cpPreview');

        cpInput.addEventListener('input', onInput);
        pal.addEventListener('click', function (e) { if (e.target === pal) closeCommandPalette(); });

        if (initialQuery) cpInput.value = initialQuery;

        onInput();
        requestAnimationFrame(function () { cpInput.focus(); });
    }

    function closeCommandPalette() {
        if (!cpActive) return;
        cpActive = false;
        var pal = document.getElementById('commandPalette');
        if (pal) pal.remove();
        cpInput = cpResultsEl = cpPreviewEl = null;
    }

    // ---------- Filter ----------
    function onInput() {
        var raw = cpInput.value.trim();
        var query = raw.replace(/^[>#@]\s*/, '').trim();

        var allowedGroups = null;
        if (raw.indexOf('>') === 0) allowedGroups = ['do', 'make'];
        else if (raw.indexOf('@') === 0) allowedGroups = ['go'];
        else if (raw.indexOf('#') === 0) allowedGroups = ['tool', 'theme', 'study'];

        var recent = loadRecent();
        var pool = CP_COMMANDS.filter(function (c) {
            return !allowedGroups || allowedGroups.indexOf(c.group) !== -1;
        });

        var scored = pool.map(function (cmd) {
            var haystack = [cmd.label, cmd.hint || '', (cmd.keywords || []).join(' ')].join(' ');
            var m = fuzzyMatch(query, haystack);
            var score = m.score;
            if (!query && recent.indexOf(cmd.id) !== -1) score += 500 - recent.indexOf(cmd.id) * 10;
            score += (GROUP_ORDER.length - GROUP_ORDER.indexOf(cmd.group)) * 0.5;
            return { cmd: cmd, score: score, hits: m.hits };
        }).filter(function (x) { return x.score >= 0; });

        scored.sort(function (a, b) { return b.score - a.score; });

        // Inline calculator: "=25*4+10" or a bare arithmetic query like "45*2+6"
        if (query && allowedGroups === null && looksLikeMath(query)) {
            var mres = evalMath(query);
            if (mres) {
                var r = mres.result;
                scored.unshift({
                    cmd: {
                        id: 'calc.inline', group: 'calc',
                        icon: '<i class="ph ph-calculator" aria-hidden="true"></i>',
                        label: mres.expr + '  =  ' + r,
                        hint: 'Press Enter to copy the result',
                        keywords: [],
                        action: function () { copyText(r); }
                    },
                    score: 100000, hits: []
                });
            } else if (query.charAt(0) === '=') {
                scored.unshift({
                    cmd: {
                        id: 'calc.invalid', group: 'calc',
                        icon: '<i class="ph ph-calculator" aria-hidden="true"></i>',
                        label: 'Invalid expression',
                        hint: 'Use numbers with  + − * / ( ) % ^  — e.g. =25*4+10',
                        keywords: [],
                        action: function () { cpToast('Use numbers with  + − * / ( ) % ^'); }
                    },
                    score: 99999, hits: []
                });
            }
        }

        cpFiltered = [];
        if (!query) {
            recent.slice(0, 4).forEach(function (id) {
                var found = scored.find(function (x) { return x.cmd.id === id; });
                if (found) cpFiltered.push({ cmd: found.cmd, score: found.score, hits: [], group: 'recent' });
            });
            scored.forEach(function (x) {
                if (!cpFiltered.some(function (y) { return y.cmd.id === x.cmd.id; })) {
                    cpFiltered.push({ cmd: x.cmd, score: x.score, hits: x.hits, group: x.cmd.group });
                }
            });
        } else {
            cpFiltered = scored.map(function (x) {
                return { cmd: x.cmd, score: x.score, hits: x.hits, group: x.cmd.group };
            });
        }

        cpSelectedIdx = 0;
        renderCpResults();
    }

    // ---------- Selection ----------
    function moveSelection(delta) {
        if (!cpFiltered.length) return;
        cpSelectedIdx = (cpSelectedIdx + delta + cpFiltered.length) % cpFiltered.length;
        renderCpResults();
        var sel = cpResultsEl && cpResultsEl.querySelector('.cp-item.selected');
        if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
    }

    function runSelected() {
        var item = cpFiltered[cpSelectedIdx];
        if (!item) return;
        runCommand(item.cmd);
    }

    function runCommand(cmd) {
        var q = cpInput ? cpInput.value : '';   // let actions read the typed query
        pushRecent(cmd.id);
        closeCommandPalette();
        setTimeout(function () {
            try { cmd.action(q); }
            catch (e) {
                console.error('[cmd]', cmd.id, e);
                // Last-resort fallback: warn the user
                if (typeof window.showToast === 'function') {
                    window.showToast('Command failed: ' + cmd.label, 'err');
                } else {
                    cpToast('Command failed: ' + cmd.label);
                }
            }
        }, 30);
    }

    // ---------- Render ----------
    function renderCpResults() {
        if (!cpResultsEl) return;

        var counter = document.getElementById('cpCounter');
        if (counter) counter.textContent = cpFiltered.length + ' result' + (cpFiltered.length === 1 ? '' : 's');

        if (!cpFiltered.length) {
            cpResultsEl.innerHTML =
                '<div class="cp-empty">' +
                    '<div class="cp-empty-icon">🔍</div>' +
                    '<div class="cp-empty-title">No commands match</div>' +
                    '<div class="cp-empty-hint">Try a different word, or press <kbd>Esc</kbd> to close.</div>' +
                    '<div class="cp-empty-hint">Tip: type <b>=25*4+10</b> to calculate, or try "timer", "translate", "tasks".</div>' +
                '</div>';
            if (cpPreviewEl) cpPreviewEl.innerHTML = '';
            return;
        }

        var groups = [];
        var current = null;
        cpFiltered.forEach(function (item, idx) {
            if (!current || current.key !== item.group) {
                current = { key: item.group, items: [] };
                groups.push(current);
            }
            current.items.push({ item: item, idx: idx });
        });

        var html = groups.map(function (g) {
            var meta = GROUP_META[g.key] || { label: g.key, icon: '•' };
            var rows = g.items.map(function (entry) {
                var i = entry.idx;
                var item = entry.item;
                var selected = i === cpSelectedIdx;
                var labelHtml = highlightLabel(item.cmd.label, item.hits);
                return [
                    '<div class="cp-item', selected ? ' selected' : '', '"',
                        ' data-idx="', i, '"',
                        ' role="option"',
                        ' aria-selected="', selected ? 'true' : 'false', '">',
                        '<span class="cp-icon" aria-hidden="true">', item.cmd.icon || '•', '</span>',
                        '<span class="cp-label">', labelHtml, '</span>',
                        '<span class="cp-hint">', item.cmd.hint || '', '</span>',
                        '<span class="cp-enter" aria-hidden="true">↵</span>',
                    '</div>'
                ].join('');
            }).join('');
            return [
                '<div class="cp-group">',
                    '<div class="cp-group-title">',
                        '<span class="cp-group-icon">', meta.icon, '</span>',
                        '<span>', meta.label, '</span>',
                    '</div>',
                    rows,
                '</div>'
            ].join('');
        }).join('');

        cpResultsEl.innerHTML = html;

        cpResultsEl.querySelectorAll('.cp-item').forEach(function (el) {
            el.addEventListener('mousemove', function () {
                var idx = parseInt(el.dataset.idx, 10);
                if (idx !== cpSelectedIdx) {
                    cpSelectedIdx = idx;
                    renderCpResults();
                }
            });
            el.addEventListener('click', function () {
                var idx = parseInt(el.dataset.idx, 10);
                cpSelectedIdx = idx;
                runSelected();
            });
        });

        renderPreview();
    }

    function highlightLabel(label, hits) {
        if (!hits || !hits.length) return escapeHtml(label);
        var set = new Set(hits);
        var out = '';
        for (var i = 0; i < label.length; i++) {
            var ch = label[i];
            out += set.has(i) ? '<mark>' + escapeHtml(ch) + '</mark>' : escapeHtml(ch);
        }
        return out;
    }

    function renderPreview() {
        if (!cpPreviewEl) return;
        var item = cpFiltered[cpSelectedIdx];
        if (!item) { cpPreviewEl.innerHTML = ''; return; }

        var c = item.cmd;
        var meta = GROUP_META[c.group] || { label: c.group, icon: '•' };
        cpPreviewEl.innerHTML = [
            '<div class="cp-preview-icon">', c.icon || '•', '</div>',
            '<div class="cp-preview-body">',
                '<div class="cp-preview-label">', escapeHtml(c.label), '</div>',
                c.hint ? '<div class="cp-preview-hint">' + escapeHtml(c.hint) + '</div>' : '',
                '<div class="cp-preview-group">',
                    '<span class="cp-preview-group-icon">', meta.icon, '</span>',
                    '<span>', meta.label, '</span>',
                '</div>',
                '<div class="cp-preview-id">#', escapeHtml(c.id), '</div>',
            '</div>'
        ].join('');
    }

    function escapeHtml(s) {
        return String(s).replace(/[&<>"']/g, function (ch) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
        });
    }

    // ================================================================
    // v4 TOOLKIT — styles, hint pill, timer, stopwatch, translator,
    // quick tasks, help modal (all self-contained, prefix: cpw-)
    // ================================================================

    // ---------- Inject styles once ----------
    function injectToolStyles() {
        if (document.getElementById('cpwStyles')) return;
        var st = document.createElement('style');
        st.id = 'cpwStyles';
        st.textContent = [
            '.cpw-pill{position:fixed;right:18px;bottom:18px;z-index:9000;display:inline-flex;align-items:center;gap:5px;',
            'background:rgba(9,14,24,.85);border:1px solid rgba(148,163,184,.4);border-radius:999px;padding:8px 14px;',
            'color:#dbe4ee;font:600 12.5px/1 var(--font,system-ui,sans-serif);cursor:pointer;backdrop-filter:blur(8px);',
            'box-shadow:0 6px 20px rgba(0,0,0,.35);transition:border-color .15s,color .15s,transform .15s}',
            '.cpw-pill:hover{border-color:#5eead4;color:#5eead4;transform:translateY(-1px)}',
            '.cpw-pill kbd,.cpw-card kbd,.cpw-help-keys kbd{background:#1e293b;border:1px solid #334155;border-bottom-width:2px;',
            'border-radius:6px;padding:2px 6px;font:700 11px/1 ui-monospace,Consolas,monospace;color:#e2e8f0}',
            '.cpw-stack{position:fixed;top:14px;right:14px;z-index:9100;display:flex;flex-direction:column;gap:8px;align-items:flex-end}',
            '.cpw-timer{display:inline-flex;align-items:center;gap:8px;background:rgba(9,14,24,.9);border:1px solid rgba(148,163,184,.4);',
            'border-radius:12px;padding:8px 10px;color:#dbe4ee;font:600 13px/1 var(--font,system-ui,sans-serif);',
            'backdrop-filter:blur(8px);box-shadow:0 6px 20px rgba(0,0,0,.35)}',
            '.cpw-timer .cpw-ic{font-size:14px}',
            '.cpw-timer .cpw-time{font:700 15px/1 ui-monospace,Consolas,monospace;color:#5eead4;min-width:52px;text-align:center}',
            '.cpw-timer.cpw-done{border-color:#f87171}',
            '.cpw-timer.cpw-done .cpw-time{color:#f87171;animation:cpwFlash 1s step-end infinite}',
            '.cpw-btn{background:transparent;border:1px solid rgba(148,163,184,.4);color:#cbd5e1;border-radius:7px;',
            'min-width:24px;height:24px;padding:0 4px;cursor:pointer;font:600 12px/1 system-ui,sans-serif}',
            '.cpw-btn:hover{border-color:#5eead4;color:#5eead4}',
            '@keyframes cpwFlash{50%{opacity:.25}}',
            '.cpw-overlay{position:fixed;inset:0;z-index:9500;background:rgba(2,6,16,.62);display:flex;align-items:center;',
            'justify-content:center;backdrop-filter:blur(3px);animation:cpwIn .16s ease}',
            '.cpw-card{width:min(560px,92vw);max-height:82vh;overflow:auto;background:#0e1524;border:1px solid #2a3648;',
            'border-radius:14px;padding:18px;color:#e2e8f0;box-shadow:0 24px 70px rgba(0,0,0,.55);',
            'font:400 14px/1.5 var(--font,system-ui,sans-serif)}',
            '.cpw-card-sm{width:min(340px,92vw)}',
            '.cpw-card-title{display:flex;align-items:center;justify-content:space-between;',
            'font:700 15px/1 var(--font,system-ui,sans-serif);margin-bottom:14px}',
            '.cpw-card input[type="number"],.cpw-card input[type="text"],.cpw-card textarea,.cpw-card select{width:100%;',
            'background:#131c2e;border:1px solid #2a3648;border-radius:9px;color:#e2e8f0;padding:9px 11px;',
            'font:500 14px/1.4 var(--font,system-ui,sans-serif);outline:none;box-sizing:border-box}',
            '.cpw-card input:focus,.cpw-card textarea:focus,.cpw-card select:focus{border-color:#5eead4}',
            '.cpw-card textarea{resize:vertical;min-height:70px}',
            '.cpw-langs{display:flex;gap:8px;align-items:center;margin-bottom:10px}',
            '.cpw-langs select{flex:1}',
            '.cpw-actions{display:flex;gap:8px;margin-top:12px;align-items:center}',
            '.cpw-primary{flex:1;background:#14b8a6;border:1px solid #14b8a6;color:#04201c;border-radius:9px;padding:9px 14px;',
            'font:700 13.5px/1 var(--font,system-ui,sans-serif);cursor:pointer}',
            '.cpw-primary:hover{filter:brightness(1.08)}',
            '.cpw-primary:disabled{opacity:.55;cursor:default}',
            '.cpw-ghost{background:transparent;border:1px solid #2a3648;color:#cbd5e1;border-radius:9px;padding:9px 14px;',
            'font:600 13.5px/1 var(--font,system-ui,sans-serif);cursor:pointer}',
            '.cpw-ghost:hover{border-color:#5eead4;color:#5eead4}',
            '.cpw-ghost:disabled{opacity:.45;cursor:default}',
            '.cpw-result{margin-top:12px;background:#131c2e;border:1px dashed #2a3648;border-radius:9px;padding:11px 12px;',
            'color:#a7f3d0;min-height:44px;white-space:pre-wrap;word-break:break-word}',
            '.cpw-task{display:flex;align-items:center;gap:9px;padding:7px 4px;border-bottom:1px solid #1c2637}',
            '.cpw-task:last-child{border-bottom:0}',
            '.cpw-check{flex:0 0 20px;width:20px;height:20px;border-radius:6px;border:1px solid #3b4a60;',
            'background:transparent;color:#5eead4;cursor:pointer;font:700 12px/1 system-ui}',
            '.cpw-task.done .cpw-task-text{color:#64748b;text-decoration:line-through}',
            '.cpw-task-text{flex:1;color:#dbe4ee;font:500 13.5px/1.4 var(--font,system-ui,sans-serif);word-break:break-word}',
            '.cpw-del{background:transparent;border:0;color:#64748b;cursor:pointer;font:600 13px/1 system-ui;padding:2px 4px}',
            '.cpw-del:hover{color:#f87171}',
            '.cpw-taskadd{display:flex;gap:8px;margin:10px 0 6px}',
            '.cpw-count{font:600 11.5px/1 var(--font,system-ui,sans-serif);color:#8ea0b5}',
            '.cpw-help-row{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid #1c2637;',
            'font:500 13.5px/1.5 var(--font,system-ui,sans-serif)}',
            '.cpw-help-row:last-child{border-bottom:0}',
            '.cpw-help-row span:first-child{color:#c7d2df}',
            '.cpw-tip{font:500 13px/1.5 var(--font,system-ui,sans-serif);color:#9fb0c3;padding:4px 0}',
            '.cpw-toastwrap{position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:9900;display:flex;',
            'flex-direction:column;gap:8px;align-items:center;pointer-events:none}',
            '.cpw-toast{background:#0e1524;border:1px solid #334155;color:#e2e8f0;padding:9px 16px;border-radius:10px;',
            'box-shadow:0 10px 30px rgba(0,0,0,.4);font:600 13px/1.3 var(--font,system-ui,sans-serif);max-width:88vw;',
            'transition:opacity .2s,transform .2s;animation:cpwIn .16s ease}',
            '@keyframes cpwIn{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:translateY(0)}}',
            '@media(max-width:520px){.cpw-pill{right:10px;bottom:10px;padding:7px 11px;font-size:11.5px}',
            '.cpw-stack{top:10px;right:10px}.cpw-card{padding:14px}}'
        ].join('\n');
        document.head.appendChild(st);
    }

    // ---------- Overlay helpers (modals) ----------
    function closeOverlay(ov) {
        if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
        if (ov && ov.__escHandler) document.removeEventListener('keydown', ov.__escHandler);
    }
    function escCloses(ov) {
        ov.__escHandler = function (e) {
            if (e.key === 'Escape') { e.preventDefault(); closeOverlay(ov); }
        };
        document.addEventListener('keydown', ov.__escHandler);
    }
    function openOverlay(id, innerHtml) {
        var existing = document.getElementById(id);
        if (existing) return existing;
        var ov = document.createElement('div');
        ov.id = id;
        ov.className = 'cpw-overlay';
        ov.innerHTML = innerHtml;
        document.body.appendChild(ov);
        ov.addEventListener('click', function (e) {
            if (e.target === ov) { closeOverlay(ov); return; }
            var c = e.target.closest ? e.target.closest('[data-cpw-close]') : null;
            if (c) closeOverlay(ov);
        });
        escCloses(ov);
        return ov;
    }

    // ---------- "Press Ctrl + K for details" hint pill ----------
    // Placement engine: your app's floating buttons (Study Vault, Mark
    // Analyzer, etc.) also live in the bottom-right corner. To avoid any
    // overlap, those buttons are nudged a bit upward; if something still
    // collides, the pill lifts itself above the stack instead.
    var CORNER_ZONE = 150;                        // px around the bottom-right corner
    var CORNER_MIN = 30, CORNER_MAX = 92;         // plausible floating-button sizes
    var pillPlacementWired = false;

    function pillManualOffset() {
        if (typeof window.studyHubCpPillOffset === 'number') return window.studyHubCpPillOffset;
        var sc = document.querySelector('script[data-cp-pill-bottom]');
        if (sc) {
            var v = parseFloat(sc.getAttribute('data-cp-pill-bottom'));
            if (v > 0) return v;
        }
        return null;
    }

    function cornerCandidates() {
        var vw = window.innerWidth || document.documentElement.clientWidth || 1280;
        var vh = window.innerHeight || document.documentElement.clientHeight || 800;
        var out = [];
        var sel = 'button, a, [class*="fab"], [class*="float"], [class*="btn"], [class*="button"], ' +
                  '[class*="icon"], [class*="action"], [class*="dock"], [class*="quick"], [class*="tool"], ' +
                  '[class*="vault"], [class*="analyzer"], [id*="fab"], [id*="vault"], [id*="analyzer"], [id*="mark"]';
        var all = document.querySelectorAll(sel);
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (!el || !el.getBoundingClientRect) continue;
            if (el.id === 'cpHintPill') continue;
            if (el.closest && (el.closest('#cpwStack') || el.closest('.command-palette') || el.closest('.cpw-overlay'))) continue;
            var r = el.getBoundingClientRect();
            if (!r || r.width < CORNER_MIN || r.height < CORNER_MIN || r.width > CORNER_MAX || r.height > CORNER_MAX) continue;
            if (r.right < vw - CORNER_ZONE || r.bottom < vh - CORNER_ZONE) continue;
            var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
            if (!cs || cs.visibility === 'hidden' || cs.display === 'none') continue;
            if (cs.position !== 'fixed' && cs.position !== 'absolute' && cs.position !== 'sticky') continue;
            out.push({ el: el, rect: r, cs: cs });
        }
        return out;
    }

    function rectsOverlap(a, b) {
        return !(a.bottom <= b.top - 6 || a.top >= b.bottom + 6 || a.right <= b.left + 6 || a.left >= b.right - 6);
    }

    function liftCornerButtons(pillRect) {
        if (window.studyHubCpNoLift === true) return;
        var cands = cornerCandidates();
        for (var i = 0; i < cands.length; i++) {
            var c = cands[i];
            var r = c.el.getBoundingClientRect();        // fresh measure
            if (!rectsOverlap(r, pillRect)) continue;
            var shift = r.bottom - (pillRect.top - 8);  // > 0 → push up by this much
            if (shift <= 0) continue;
            var cs = c.cs;
            if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
            if (cs.bottom !== 'auto' && !isNaN(parseFloat(cs.bottom))) {
                c.el.style.bottom = (parseFloat(cs.bottom) + shift) + 'px';
            } else if (cs.top !== 'auto' && !isNaN(parseFloat(cs.top))) {
                c.el.style.top = (parseFloat(cs.top) - shift) + 'px';
            }
        }
    }

    function applyPillPlacement() {
        var pill = document.getElementById('cpHintPill');
        if (!pill || !pill.getBoundingClientRect) return;
        var manual = pillManualOffset();
        if (manual !== null) { pill.style.bottom = manual + 'px'; return; }
        var pr = pill.getBoundingClientRect();
        liftCornerButtons(pr);                          // 1st choice: move YOUR buttons up
        var cands = cornerCandidates();
        var still = false, minTop = Infinity;
        for (var i = 0; i < cands.length; i++) {
            var r = cands[i].el.getBoundingClientRect();
            if (rectsOverlap(r, pr)) {
                still = true;
                if (r.top < minTop) minTop = r.top;
            }
        }
        if (still) {                                    // fallback: lift the pill instead
            var vh = window.innerHeight || document.documentElement.clientHeight || 800;
            pill.style.bottom = Math.min(240, Math.max(18, vh - minTop + 10)) + 'px';
        }
    }

    function schedulePillPlacement() {
        [600, 1600, 3000].forEach(function (d) { setTimeout(applyPillPlacement, d); });
        if (pillPlacementWired) return;
        pillPlacementWired = true;
        var t = null;
        window.addEventListener('resize', function () {
            if (t) clearTimeout(t);
            t = setTimeout(applyPillPlacement, 150);
        });
    }

    function injectHintPill() {
        if (!document.body) return;
        if (document.getElementById('cpHintPill')) {    // snippet-placed pill — still manage placement
            applyPillPlacement();
            schedulePillPlacement();
            return;
        }
        if (window.studyHubCpHint === false) return;
        var sc = document.querySelector('script[data-cp-hint]');
        if (sc && (sc.getAttribute('data-cp-hint') || '').toLowerCase() === 'off') return;
        var b = document.createElement('button');
        b.type = 'button';
        b.id = 'cpHintPill';
        b.className = 'cpw-pill';
        b.title = 'Open the command palette (Ctrl + K)';
        b.setAttribute('aria-label', 'Press Control K for details — opens the command palette');
        b.innerHTML = '<span>Press</span><kbd>Ctrl</kbd><span>+</span><kbd>K</kbd><span>for details</span>';
        b.addEventListener('click', function () { openCommandPalette(); });
        document.body.appendChild(b);
        applyPillPlacement();
        schedulePillPlacement();
    }

    // ==================================================================
    // DISSOLVED TIMER SYSTEM (v4.1)
    // The palette no longer runs its own countdown or stopwatch.
    //   • "Start Timer" (5/10/25/45/60 + custom) → the DASHBOARD TASK
    //     TIMER (Pomodoro widget): the palette sets your minutes, then
    //     presses Start for you (stop → reset → start).
    //   • "Stopwatch" → the DEEP WORK timer: it counts up there.
    //   • From any other page the palette opens index.html first and a
    //     deferred action below starts the right timer automatically.
    // Result: exactly two timers in the whole app — the page widgets —
    // and the palette is their universal remote.
    // ==================================================================
    var PENDING_ACTION_KEY = 'studyHubTimerAction';
    var DASH_PAGE = 'index.html';

    // Optional override for custom builds: a timer registered through the
    // bridge still wins over the Task Timer widget.
    //   window.studyHubTimerBridge.register({ name:'Task timer', start: fn });
    var pageTimerHandler = null;
    window.studyHubTimerBridge = {
        register: function (h) {
            if (!h || typeof h.start !== 'function') return;
            pageTimerHandler = {
                name: h.name || 'Page timer',
                start: h.start,
                stop: (typeof h.stop === 'function') ? h.stop : null,
                pause: (typeof h.pause === 'function') ? h.pause : null,
                resume: (typeof h.resume === 'function') ? h.resume : null
            };
        },
        unregister: function () { pageTimerHandler = null; }
    };

    function hasTaskTimer() {
        return !!(document.getElementById('pomoStart') &&
                  document.getElementById('pomoDuration') &&
                  document.getElementById('pomoDisplay'));
    }

    function hasDeepWork() {
        return !!(document.getElementById('dwStart') &&
                  document.getElementById('deepworkDisplay'));
    }

    function queuePendingAction(data) {
        try {
            sessionStorage.setItem(PENDING_ACTION_KEY, JSON.stringify(data));
        } catch (e) {}
    }

    function currentPage() {
        return window.location.pathname.split('/').pop() || DASH_PAGE;
    }

    // Press Start on the Task Timer with a given duration (widget is wired).
    // Uses only your own code paths: #pomoDuration value + your resetTimer()
    // (which reads the duration input) + your start button.
    function driveTaskTimer(minutes) {
        var dur = document.getElementById('pomoDuration');
        var stopB = document.getElementById('pomoStop');
        var resetB = document.getElementById('pomoReset');
        var startB = document.getElementById('pomoStart');
        if (!dur || !resetB || !startB) return false;
        var mins = Math.max(1, Math.min(120, Math.round(minutes)));
        dur.value = String(mins);
        if (stopB) stopB.click();      // ensure it is not running first
        resetB.click();                // loads the new duration into the display
        startB.click();                // starts countdown + pomodoro logging
        return true;
    }

    // Press Start on the Deep Work timer (widget is wired). Safe when it is
    // already running — your dwStart handler ignores a second start.
    function driveDeepWork() {
        var startB = document.getElementById('dwStart');
        if (!startB) return false;
        startB.click();
        return true;
    }

    function startTaskTimer(minutes) {
        minutes = parseFloat(minutes);
        if (!(minutes > 0)) { cpToast('Enter a valid number of minutes'); return; }
        if (minutes > 120) { minutes = 120; cpToast('Task Timer caps at 120 min'); }
        if (pageTimerHandler) {
            try {
                pageTimerHandler.start(minutes);
                cpToast('▶ ' + pageTimerHandler.name + ' started · ' + Math.round(minutes) + ' min');
                return;
            } catch (e) { /* fall through to the real widget */ }
        }
        if (hasTaskTimer()) {
            driveTaskTimer(minutes);
            cpToast('▶ Task Timer started · ' + Math.round(minutes) + ' min');
            return;
        }
        // Not on the Dashboard (or widget missing): go there, then the
        // deferred action in boot() presses Start once the widget is wired.
        queuePendingAction({ kind: 'task', minutes: Math.round(minutes) });
        if (currentPage() === DASH_PAGE) { cpToast('Task Timer widget not found on this page'); return; }
        cpToast('Opening the Dashboard — Task Timer will start (' + Math.round(minutes) + ' min)');
        location.href = DASH_PAGE;
    }

    function startDeepWork() {
        if (hasDeepWork()) {
            var disp = document.getElementById('deepworkDisplay');
            var wasIdle = disp && disp.textContent === '00:00:00';
            driveDeepWork();
            cpToast(wasIdle ? '▶ Deep Work timer started — stopwatch mode (counts up)'
                            : 'Deep Work timer is already counting');
            return;
        }
        queuePendingAction({ kind: 'deep' });
        if (currentPage() === DASH_PAGE) { cpToast('Deep Work widget not found on this page'); return; }
        cpToast('Opening the Dashboard — Deep Work timer will start');
        location.href = DASH_PAGE;
    }

    // The "Stopwatch" command IS the Deep Work timer now (it counts up there).
    function toggleStopwatch() { startDeepWork(); }

    // Stop the Task Timer (and cancel any queued auto-start).
    function stopTaskTimer() {
        try { sessionStorage.removeItem(PENDING_ACTION_KEY); } catch (e) {}
        if (clickIfPresent('pomoStop')) { cpToast('Task Timer stopped'); return; }
        cpToast('Task Timer is not on this page');
    }

    // Called from boot(): finishes a request made on another page — start a
    // timer, add a priority task, or open the text translator. Retries until
    // the widget is wired (verified by a visible effect), then confirms.
    function runPendingAction() {
        var raw = null;
        try { raw = sessionStorage.getItem(PENDING_ACTION_KEY); } catch (e) {}
        if (!raw) return;
        var act = null;
        try { act = JSON.parse(raw); } catch (e1) {}
        try { sessionStorage.removeItem(PENDING_ACTION_KEY); } catch (e2) {}
        if (!act || !act.kind) return;

        var tries = 0;
        function retry() {
            if (tries >= 25) {
                cpToast(act.kind === 'translate'
                    ? 'Text translator widget not found — open it on the Dashboard'
                    : 'Could not auto-run it — use the Dashboard widget');
                return;
            }
            setTimeout(attempt, 350);
        }
        function attempt() {
            tries++;
            if (act.kind === 'task' || act.kind === 'deep') {
                var disp = document.getElementById(act.kind === 'task' ? 'pomoDisplay' : 'deepworkDisplay');
                if (!disp) { retry(); return; }
                var before = disp.textContent;
                var ok = (act.kind === 'task') ? driveTaskTimer(act.minutes || 25) : driveDeepWork();
                if (!ok) { retry(); return; }
                setTimeout(function () {
                    if (disp.textContent !== before) {        // display is ticking → really started
                        ensureAudio();
                        beep(1);
                        cpToast(act.kind === 'task'
                            ? '▶ Task Timer started · ' + (act.minutes || 25) + ' min'
                            : '▶ Deep Work timer started — stopwatch mode');
                    } else {
                        retry();
                    }
                }, 1100);
            } else if (act.kind === 'priority') {
                if (act.text && String(act.text).trim()) {
                    // your own add handler clears the input when it runs —
                    // that is the wiring check; retry until it succeeds
                    if (drivePriorityMatrix(act.text, true) === false) { retry(); return; }
                    ensureAudio();
                    beep(1);
                    cpToast('▶ Added to Priority Matrix from the palette');
                } else {
                    if (drivePriorityMatrix('', false) === false) { retry(); return; }
                }
            } else if (act.kind === 'translate') {
                if (!driveTextTranslator(act.text || '', 0)) { retry(); return; }
            }
        }
        setTimeout(attempt, 450);
    }

    function openTimerModal() {
        if (document.getElementById('cpwTimerModal')) return;
        var ov = openOverlay('cpwTimerModal',
            '<div class="cpw-card cpw-card-sm" role="dialog" aria-label="Task Timer duration">' +
                '<div class="cpw-card-title"><span>⏰ Task Timer — custom duration</span><button type="button" class="cpw-btn" data-cpw-close title="Close">✕</button></div>' +
                '<div class="cpw-result" style="margin-bottom:10px">Runs on the Dashboard Task Timer — the palette sets the minutes and presses Start for you (1–120 min).</div>' +
                '<label style="display:block;font:600 11px/1 var(--font,system-ui,sans-serif);text-transform:uppercase;letter-spacing:.08em;color:#8ea0b5;margin:0 0 6px">Minutes</label>' +
                '<input type="number" id="cpwTimerMin" min="1" max="120" step="1" value="25">' +
                '<div class="cpw-actions">' +
                    '<button type="button" class="cpw-primary" id="cpwTimerGo">Start Task Timer</button>' +
                    '<button type="button" class="cpw-ghost" data-cpw-close>Cancel</button>' +
                '</div>' +
            '</div>');
        var inp = ov.querySelector('#cpwTimerMin');
        var go = ov.querySelector('#cpwTimerGo');
        go.addEventListener('click', function () {
            var v = parseFloat(inp.value);
            closeOverlay(ov);
            startTaskTimer(v);
        });
        inp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); go.click(); }
        });
        setTimeout(function () { inp.focus(); inp.select(); }, 60);
    }

    // ==================================================================
    // DISSOLVED: "Translate Text" + "Quick Tasks" (v4.2)
    // The palette no longer runs its own translator modal or its own
    // saved task list. It now drives the REAL Dashboard widgets:
    //   • Translate Text → the text translator widget on index.html
    //     (injected by eduhub-texttranslate.js). Its markup is never
    //     assumed — the widget is DETECTED at runtime by looking for an
    //     input/textarea inside any element whose id/class mentions
    //     "translat".
    //   • Quick Tasks → the Priority Matrix (Eisenhower) on index.html:
    //     tasks are typed into #priorityInput and added through your own
    //     #addPriorityBtn handler (same storage, same history entries).
    //     Old saved Quick Tasks (studyHubQuickTasks) are migrated into
    //     the matrix automatically on the next Dashboard visit.
    // ==================================================================

    // ---------- Translate Text → the page's text translator ----------
    function findTextTranslator() {
        var all = document.querySelectorAll('input, textarea, button, div, section, aside, form, article, fieldset');
        var scored = [];
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            var cls = (el.className && typeof el.className === 'string') ? el.className : '';
            var sig = ((el.id || '') + ' ' + cls).toLowerCase();
            if (sig.indexOf('translat') === -1) continue;
            var isText = sig.indexOf('texttranslat') !== -1 || sig.indexOf('text-translat') !== -1;
            scored.push({ el: el, score: isText ? 0 : 1 });
        }
        if (!scored.length) return null;
        scored.sort(function (a, b) { return a.score - b.score; });

        var input = null, container = null, toggle = null, j, k;
        for (j = 0; j < scored.length && !input; j++) {
            var el2 = scored[j].el;
            var tag = (el2.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'textarea') {
                var ty = (el2.getAttribute && el2.getAttribute('type') || '').toLowerCase();
                if (tag === 'textarea' || ty === '' || ty === 'text' || ty === 'search') {
                    input = el2;
                    container = el2.parentElement;
                }
            } else if (el2.querySelector) {
                var inner = el2.querySelector('textarea, input[type="text"], input[type="search"], input:not([type])');
                if (inner) { input = inner; container = el2; }
            }
        }
        if (!input) {
            // No input anywhere — the widget may be folded; remember a toggle button.
            for (k = 0; k < scored.length && !toggle; k++) {
                if ((scored[k].el.tagName || '').toLowerCase() === 'button') toggle = scored[k].el;
            }
            return { input: null, toggle: toggle };
        }

        // Find the widget's trigger button: search near the input first,
        // then the whole page. Never clicked blindly — must look relevant.
        var trigger = null;
        var scopes = [];
        if (container) scopes.push(container);
        if (container && container.parentElement) scopes.push(container.parentElement);
        scopes.push(document);
        for (var s = 0; s < scopes.length && !trigger; s++) {
            var btns = scopes[s].querySelectorAll('button');
            for (var m = 0; m < btns.length; m++) {
                var bcls = (btns[m].className && typeof btns[m].className === 'string') ? btns[m].className : '';
                var lbl = ((btns[m].textContent || '') + ' ' + (btns[m].id || '') + ' ' + bcls).toLowerCase();
                if (/translat|convert|submit/.test(lbl) || /^\s*(go|send)\s*$/i.test(btns[m].textContent || '')) {
                    trigger = btns[m];
                    break;
                }
            }
        }
        return { input: input, container: container, trigger: trigger, toggle: null };
    }

    // Types into the detected widget and presses its button. Returns true
    // when the widget was found and handled (or honestly reported missing).
    function driveTextTranslator(q, tries) {
        tries = tries || 0;
        if (tries > 8) { cpToast('Text translator widget not found on this page'); return true; }
        var w = findTextTranslator();
        if (w && w.input) {
            var target = w.container || w.input;
            if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (q) {
                try { w.input.value = q; } catch (e0) {}
                try { w.input.dispatchEvent(new Event('input', { bubbles: true })); } catch (e1) {}
                if (w.trigger) {
                    w.trigger.click();
                    cpToast('▶ Sent to the text translator');
                } else {
                    try { w.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); } catch (e2) {}
                    cpToast('▶ Text placed in the translator — press its Translate button if it did not run');
                }
            } else {
                cpToast('Text translator opened — type or paste below');
            }
            setTimeout(function () {
                try { w.input.focus(); if (w.input.select) w.input.select(); } catch (e3) {}
            }, 180);
            return true;
        }
        if (w && w.toggle) {            // folded widget — unfold it, then retry
            try { w.toggle.click(); } catch (e4) {}
            setTimeout(function () { driveTextTranslator(q, tries + 1); }, 450);
            return true;
        }
        return false;                   // nothing that looks like a translator here
    }

    function openTextTranslator(query) {
        var q = String(query || '').replace(/^\s*[>@#=]+\s*/, '').trim();
        if (driveTextTranslator(q, 0)) return;
        // Not on this page → the widget lives on the Dashboard.
        queuePendingAction({ kind: 'translate', text: q });
        if (currentPage() === DASH_PAGE) { cpToast('Text translator widget not found on this page'); return; }
        cpToast('Opening the Dashboard — text translator will open' + (q ? ' with your text' : ''));
        location.href = DASH_PAGE;
    }

    // ---------- Quick Tasks → the Priority Matrix (Eisenhower) ----------
    function hasPriorityMatrix() {
        return !!(document.getElementById('priorityInput') && document.getElementById('addPriorityBtn'));
    }

    // Adds through YOUR OWN widget: #priorityInput + #addPriorityBtn (same
    // quadrant select, same storage writes, same history entry). Returns
    // 'added' | 'focused' | false (false = widget present but not wired yet).
    function drivePriorityMatrix(prefill, quiet) {
        var inp = document.getElementById('priorityInput');
        var btn = document.getElementById('addPriorityBtn');
        var quad = document.getElementById('priorityQuadrant');
        if (!inp || !btn) return false;
        var sec = document.querySelector('.priority-matrix-section');
        if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var text = String(prefill || '').replace(/^\s*[>@#=]+\s*/, '').trim();
        if (text) {
            inp.value = text;
            btn.click();
            if (inp.value !== '') return false;   // click not handled → widget not wired yet
            if (!quiet) {
                var qLabel = 'task';
                try {
                    if (quad && quad.selectedOptions && quad.selectedOptions[0]) qLabel = quad.selectedOptions[0].text;
                    else if (quad && quad.value) qLabel = quad.value;
                } catch (e5) {}
                cpToast('▶ Added to Priority Matrix · ' + String(qLabel).trim());
            }
            return 'added';
        }
        if (!quiet) cpToast('Priority Matrix is ready — type a task & press Add');
        setTimeout(function () { try { inp.focus(); } catch (e6) {} }, 180);
        return 'focused';
    }

    function openPriorityMatrix(prefill) {
        if (hasPriorityMatrix()) {
            drivePriorityMatrix(prefill, false);
            return;
        }
        queuePendingAction({ kind: 'priority', text: String(prefill || '') });
        if (currentPage() === DASH_PAGE) { cpToast('Priority Matrix widget not found on this page'); return; }
        cpToast('Opening the Dashboard — Priority Matrix will open' + (String(prefill || '').trim() ? ' with your task' : ''));
        location.href = DASH_PAGE;
    }

    // One-time migration: saved Quick Tasks (studyHubQuickTasks) are added
    // into the Priority Matrix through the real widget, then the old key is
    // retired. Runs on the Dashboard; retries briefly if the widget is not
    // wired yet. Nothing is invented — the matrix's own add path is used.
    var migrateTries = 0;
    function migrateQuickTasks() {
        var raw = null;
        try { raw = localStorage.getItem('studyHubQuickTasks'); } catch (e) {}
        if (!raw) return;
        var tasks = null;
        try { tasks = JSON.parse(raw); } catch (e1) {}
        if (!tasks || !tasks.length) {
            try { localStorage.removeItem('studyHubQuickTasks'); } catch (e2) {}
            return;
        }
        var addable = tasks.filter(function (t) { return t && t.t && String(t.t).trim(); });
        if (!addable.length) {
            try { localStorage.removeItem('studyHubQuickTasks'); } catch (e3) {}
            return;
        }
        if (!hasPriorityMatrix()) return;          // migrate on a later Dashboard visit
        migrateTries++;
        var notAdded = [];
        var done = 0;
        for (var i = 0; i < addable.length; i++) {
            if (drivePriorityMatrix(addable[i].t, true) === 'added') done++;
            else notAdded.push(addable[i]);
        }
        if (notAdded.length && migrateTries < 6) {  // widget not wired yet — retry shortly
            setTimeout(migrateQuickTasks, 900);
            return;
        }
        var keep = notAdded;   // blank/junk entries are dropped, not preserved
        try {
            if (keep.length) localStorage.setItem('studyHubQuickTasks', JSON.stringify(keep));
            else localStorage.removeItem('studyHubQuickTasks');
        } catch (e4) {}
        if (done > 0) {
            ensureAudio();
            beep(1);
            cpToast('Migrated ' + done + ' saved Quick Task' + (done === 1 ? '' : 's') +
                    ' into the Priority Matrix — check the Urgent & Important box');
        }
    }
    // ---------- Help modal ----------
    function openHelpModal() {
        if (document.getElementById('cpwHelpModal')) return;
        var rows = [
            ['Open / close the palette', '<kbd>Ctrl</kbd> + <kbd>K</kbd>'],
            ['Close the palette', '<kbd>Esc</kbd>'],
            ['Move selection', '<kbd>↑</kbd> <kbd>↓</kbd>'],
            ['Run the selected command', '<kbd>↵</kbd> Enter'],
            ['Autocomplete the selected command', '<kbd>Tab</kbd>'],
            ['Jump to first / last result', '<kbd>Home</kbd> / <kbd>End</kbd>'],
            ['Show only actions &amp; create', 'type <kbd>&gt;</kbd> first'],
            ['Show only pages', 'type <kbd>@</kbd> first'],
            ['Show only tools', 'type <kbd>#</kbd> first'],
            ['Instant calculator', 'type <kbd>=</kbd> then math — e.g. =25*4+10']
        ];
        var tips = [
            'Start Timer commands run the Dashboard Task Timer — the palette sets your minutes and presses Start. From any other page it opens the Dashboard and starts it there.',
            'The Stopwatch IS the Deep Work timer now: it counts up on the Dashboard. Pause it there or run "Stop Deep Work" — stopping logs your minutes.',
            'The bottom-right pill also opens the palette — one click.',
            'Recently used commands float to the top automatically.',
            'Translate and tasks run the Dashboard widgets now: the text translator and the Priority Matrix. Old saved Quick Tasks are migrated into the matrix automatically.',
            'Type part of a name — fuzzy search finds it ("pomo" → Start Pomodoro).'
        ];
        openOverlay('cpwHelpModal',
            '<div class="cpw-card" role="dialog" aria-label="Command palette help">' +
                '<div class="cpw-card-title"><span>❓ Command Palette — Help</span><button type="button" class="cpw-btn" data-cpw-close title="Close">✕</button></div>' +
                rows.map(function (r) {
                    return '<div class="cpw-help-row"><span>' + r[0] + '</span><span class="cpw-help-keys">' + r[1] + '</span></div>';
                }).join('') +
                '<div style="margin-top:14px;font:600 11px/1 var(--font,system-ui,sans-serif);text-transform:uppercase;letter-spacing:.08em;color:#8ea0b5">Tips</div>' +
                tips.map(function (t) { return '<div class="cpw-tip">💡 ' + t + '</div>'; }).join('') +
            '</div>');
    }

    // ---------- Boot: styles + keys + pill + deferred timer + deferred focus ----------
    function boot() {
        injectToolStyles();
        initCommandPalette();   // guarded inside — safe even if called twice
        injectHintPill();       // "Press Ctrl + K for details" (adopts a snippet-placed pill)
        try { localStorage.removeItem('studyHubCpTimer'); } catch (e) {}   // old floating-pill state (dissolved)
        runPendingAction();      // finish a request made on another page (timer / task / translate)
        migrateQuickTasks();     // dissolve old saved Quick Tasks into the Priority Matrix
        try {
            var wantFocus = sessionStorage.getItem('studyHubFocusAfterNav');
            if (wantFocus) {
                sessionStorage.removeItem('studyHubFocusAfterNav');
                setTimeout(function () {
                    var inp = document.getElementById(wantFocus);
                    if (inp) {
                        inp.focus();
                        if (inp.select) inp.select();
                        inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }, 500);
            }
        } catch (e) {}
    }

    // ---------- Expose ----------
    window.initCommandPalette = initCommandPalette;
    window.openCommandPalette = openCommandPalette;
    window.closeCommandPalette = closeCommandPalette;
    window.studyHubPaletteTools = {
        startTimer: startTaskTimer,
        stopTimer: stopTaskTimer,
        startDeepWork: startDeepWork,
        openTranslator: openTextTranslator,      // dissolved → runs the page text translator
        openQuickTasks: openPriorityMatrix,      // dissolved → runs the Priority Matrix
        openTextTranslator: openTextTranslator,
        openPriorityMatrix: openPriorityMatrix,
        openHelp: openHelpModal
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
// ================================================================
// BREAK REMINDER — every 50 minutes, repeats forever
// ================================================================
function initBreakReminder() {
    var breakKey = 'studyHubLastBreakReminder';
    var INTERVAL  = 50 * 60 * 1000;  // 50 minutes of active study
    var STALE     = 10 * 60 * 1000;  // away > 10 min = the break already happened
    var HEARTBEAT = 30 * 1000;       // keeps the session timestamp fresh while visible
    var breakTick = null, heartTick = null, hiddenAt = 0;

    function getLast() { try { return parseInt(localStorage.getItem(breakKey) || '0', 10) || 0; } catch (e) { return 0; } }
    function setLast(t) { try { localStorage.setItem(breakKey, String(t)); } catch (e) {} }

    function fireReminder() {
        try { notifyBreak(); } catch (e) {}
        setLast(Date.now());
        if (typeof window.showToast === 'function') {
            try { window.showToast('☕ Time for a break! You have been studying for 50 minutes.', 'ok'); } catch (e) {}
        }
    }

    /* Arm ONE shot for `remaining`, then settle into a repeating 50-min cycle. */
    function arm(remaining) {
        if (breakTick) { clearTimeout(breakTick); clearInterval(breakTick); breakTick = null; }
        breakTick = setTimeout(function () {
            fireReminder();
            breakTick = setInterval(fireReminder, INTERVAL);
        }, Math.max(5000, remaining));
    }

    /* Session continuity:
       gap < 10 min  → same study session (refresh / quick alt-tab) → resume remaining time
       gap ≥ 10 min  → the user was genuinely away → FRESH clock, never fire on open */
    function start() {
        var gap = Date.now() - getLast();
        arm(gap > 0 && gap < STALE ? INTERVAL - gap : INTERVAL);
        if (!heartTick) {
            heartTick = setInterval(function () { if (!document.hidden) setLast(Date.now()); }, HEARTBEAT);
        }
    }
    function pause() {
        if (breakTick) { clearTimeout(breakTick); clearInterval(breakTick); breakTick = null; }
    }

    /* Boot: opened after a shutdown / long absence → new session, NO reminder on open. */
    var last = getLast();
    if (last && (Date.now() - last) >= STALE) setLast(Date.now());
    start();

    /* Hidden = paused. Returning after a long idle counts as the break itself. */
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            hiddenAt = Date.now();
            pause();
        } else {
            if (hiddenAt && (Date.now() - hiddenAt) > STALE) setLast(Date.now());
            start();
            hiddenAt = 0;
        }
    });

    /* Same public API as before — nothing else in your code breaks. */
    window.studyHubBreakReminder = {
        reset: function () { setLast(Date.now()); start(); },
        fire: fireReminder,
        stop: function () { pause(); if (heartTick) { clearInterval(heartTick); heartTick = null; } }
    };
}

// ================================================================
// INIT NEW FEATURES (secondary DOMContentLoaded listener)
// ================================================================
document.addEventListener('DOMContentLoaded', function() {
    initCalendar();
    initCalculator();
    setupPriorityMatrix();
    initDeepWork();
    
    setupTrash();
    initCommandPalette();
    initBreakReminder();
    attachFocusSoundToPomodoro();

    // Quiz Generator
    var genQuizBtn = document.getElementById('generateQuizBtn');
    if (genQuizBtn) genQuizBtn.addEventListener('click', generateQuizFromNotes);
    var clearQuizBtn = document.getElementById('clearQuizBtn');
    if (clearQuizBtn) clearQuizBtn.addEventListener('click', function() {
        quizState = null;   // no half-finished attempt left in memory
        var c = document.getElementById('quizContainer');
        if (c) c.innerHTML = '';
    });

    // The quiz is built from JS, so the app's own [data-i18n] pass cannot
    // translate it: an attempt in progress redraws itself on a language change.
    // The delay matches refreshNewElements(): let applyTranslations() run first.
    var quizLangSel = document.getElementById('langSelector');
    if (quizLangSel) quizLangSel.addEventListener('change', function() {
        setTimeout(function () { if (quizState) quizRender(); }, 30);
    });

    // Auto Flashcards
    var autoFcBtn = document.getElementById('autoGenFlashcardsBtn');
    if (autoFcBtn) autoFcBtn.addEventListener('click', autoGenerateFlashcards);

    // ---- Flashcards from files button ----
    var genFilesBtn = document.getElementById('genFlashcardsFromFilesBtn');
    if (genFilesBtn && !genFilesBtn.dataset.hooked) {
        genFilesBtn.dataset.hooked = '1';
        genFilesBtn.addEventListener('click', function() {
            generateFlashcardsFromFiles();
        });
    }

 

    updateTrashCount();
});



// ================================================================
// APPLY TRANSLATIONS TO NEW UI ELEMENTS
// ================================================================
(function () {
    function ready(fn) {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
        else fn();
    }

    function getNewTranslation(key) {
        try { return getTranslation(key); } catch (e) { return key; }
    }

    function refreshNewElements() {
        // Blocker button
        var blocker = document.getElementById('blockerToggle');
        if (blocker) {
            var on = blocker.classList.contains('active');
            blocker.innerHTML = '<i class="ph ph-shield-check" aria-hidden="true"></i> ' + getNewTranslation(on ? 'blocker_on' : 'blocker_off');
        }
        // Trash button
        var trash = document.getElementById('trashBtn');
        if (trash) {
            var m = trash.textContent.match(/\((\d+)\)/);
            var n = m ? m[1] : '0';
            trash.innerHTML = '<i class="ph ph-trash" aria-hidden="true"></i> ' + getNewTranslation('trash_label') + ' (' + n + ')';
        }
        // Clock toggle
        var clockBtn = document.getElementById('clockToggleBtn');
        if (clockBtn) {
            var isAnalog = document.getElementById('analogClock') && document.getElementById('analogClock').classList.contains('active');
            var label = isAnalog ? getNewTranslation('switch_digital') : getNewTranslation('switch_analog');
            clockBtn.innerHTML = '<i class="ph ' + (isAnalog ? 'ph-clock' : 'ph-alarm') + '" aria-hidden="true"></i> ' + label;
        }
        // AI planner title + description + placeholder
        var aiTitle = document.querySelector('.planner-ai-section h2 span[data-i18n]');
        if (!aiTitle) {
            var h2s = document.querySelectorAll('.planner-ai-section h2');
            if (h2s.length) {
                h2s[0].innerHTML = '<span class="hl-purple"><i class="ph ph-brain" aria-hidden="true"></i></span> <span class="neon-text">' + getNewTranslation('ai_planner_title') + '</span>';
            }
        }
        var aiDesc = document.querySelector('.planner-ai-section p');
        if (aiDesc) aiDesc.textContent = getNewTranslation('ai_planner_desc');
        var aiInput = document.getElementById('plannerAiInput');
        if (aiInput) aiInput.placeholder = getNewTranslation('ai_planner_placeholder');
        var aiBtn = document.getElementById('plannerAiBtn');
        if (aiBtn) aiBtn.innerHTML = '<i class="ph ph-sparkle" aria-hidden="true"></i>' + getNewTranslation('generate_plan_btn');
        // Chips
        var chipKeys = ['chip_auto','chip_easy','chip_exam','chip_weekend','chip_math_physics','chip_surprise','chip_3h'];
        var chipEmojis = ['🎲','☕','🔥','🏖️','📚','🎁','⏱'];
        var chips = document.querySelectorAll('.planner-chip');
        chips.forEach(function (c, i) {
            if (i < chipKeys.length) {
                c.textContent = chipEmojis[i] + ' ' + getNewTranslation(chipKeys[i]);
            }
        });
        // Reset planner button
        var resetBtn = document.getElementById('resetPlannerBtn');
        if (resetBtn) resetBtn.innerHTML = '<i class="ph ph-arrow-clockwise" aria-hidden="true"></i>' + getNewTranslation('reset_planner_btn');
        // Quiz button texts (notes page)
        var genQuiz = document.getElementById('generateQuizBtn');
        if (genQuiz) genQuiz.innerHTML = '<i class="ph ph-lightning" aria-hidden="true"></i>' + getNewTranslation('generate_quiz_btn');
        var clearQuiz = document.getElementById('clearQuizBtn');
        if (clearQuiz) clearQuiz.textContent = getNewTranslation('clear_quiz_btn');
        // Flashcards auto-gen
        var autoFc = document.getElementById('autoGenFlashcardsBtn');
        if (autoFc) autoFc.innerHTML = '<i class="ph ph-lightning" aria-hidden="true"></i>' + getNewTranslation('auto_flashcards_btn');
    }

    ready(function () {
        refreshNewElements();
        // Re-apply translations whenever the language selector changes
        var sel = document.getElementById('langSelector');
        if (sel) {
            sel.addEventListener('change', function () {
                // small delay so applyTranslations() runs first
                setTimeout(refreshNewElements, 30);
            });
        }
    });

    // Expose for other scripts
    window.refreshNewElements = refreshNewElements;
})();




// ================================================================
// THEME & WALLPAPER PICKER  (v2 — richer themes + 20 photos)
//  • Button + modal only on index.html (dashboard)
//  • Color theme tints the default body glow + accent colors
//  • 30 backgrounds: 10 gradients + 20 photos
//  • Choice persists in localStorage
// ================================================================
(function () {
    'use strict';

    const COLOR_KEY = 'studyHubColorTheme';
    const BG_KEY    = 'studyHubBackground';

    // ---------- 10 COLOR THEMES (each also has a body-glow tint) ----------
    const COLOR_THEMES = {
        aurora:   { name: 'Aurora',   accent: '#5eead4', accent2: '#7dd3fc', brand: '#c4b5fd', brandHot: '#c084fc' },
        sunset:   { name: 'Sunset',   accent: '#fdba74', accent2: '#fb923c', brand: '#f472b6', brandHot: '#e11d48' },
        ocean:    { name: 'Ocean',    accent: '#38bdf8', accent2: '#22d3ee', brand: '#818cf8', brandHot: '#6366f1' },
        forest:   { name: 'Forest',   accent: '#6ee7b7', accent2: '#34d399', brand: '#10b981', brandHot: '#059669' },
        rose:     { name: 'Rose',     accent: '#f9a8d4', accent2: '#fda4af', brand: '#fb7185', brandHot: '#e11d48' },
        mono:     { name: 'Mono',     accent: '#cbd5e1', accent2: '#94a3b8', brand: '#e2e8f0', brandHot: '#f1f5f9' },
        midnight: { name: 'Midnight', accent: '#a78bfa', accent2: '#8b5cf6', brand: '#c4b5fd', brandHot: '#7c3aed' },
        cyber:    { name: 'Cyber',    accent: '#22d3ee', accent2: '#f472b6', brand: '#f0abfc', brandHot: '#e879f9' },
        amber:    { name: 'Amber',    accent: '#fbbf24', accent2: '#f59e0b', brand: '#fb923c', brandHot: '#ea580c' },
        lavender: { name: 'Lavender', accent: '#c4b5fd', accent2: '#ddd6fe', brand: '#a78bfa', brandHot: '#8b5cf6' }
    };

   const BACKGROUNDS = [
    // --- Default ---
    { id: 'bg-default',  name: 'Default',     type: 'default',  css: '' },

    // --- 10 GRADIENTS (darkened so UI stays readable) ---
    { id: 'bg-deepsea',  name: 'Deep Sea',    type: 'gradient', css: 'linear-gradient(135deg, #041418 0%, #0f766e 50%, #041418 100%)' },
    { id: 'bg-twilight', name: 'Twilight',    type: 'gradient', css: 'linear-gradient(135deg, #0f0a1e 0%, #4c1d95 50%, #0f0a1e 100%)' },
    { id: 'bg-ember',    name: 'Ember',       type: 'gradient', css: 'linear-gradient(135deg, #1a0707 0%, #b91c1c 50%, #1a0707 100%)' },
    { id: 'bg-forest-g', name: 'Forest',      type: 'gradient', css: 'linear-gradient(135deg, #051410 0%, #065f46 50%, #051410 100%)' },
    { id: 'bg-sunset-g', name: 'Sunset',      type: 'gradient', css: 'linear-gradient(135deg, #1a0a1a 0%, #9a3412 50%, #1a0a1a 100%)' },
    { id: 'bg-cyber-g',  name: 'Cyber',       type: 'gradient', css: 'linear-gradient(135deg, #0a0014 0%, #7c3aed 40%, #06b6d4 100%)' },
    { id: 'bg-arctic',   name: 'Arctic',      type: 'gradient', css: 'linear-gradient(135deg, #071825 0%, #0284c7 50%, #071825 100%)' },
    { id: 'bg-gold',     name: 'Orange',      type: 'gradient', css: 'linear-gradient(135deg, #1a1000 0%, #b45309 50%, #1a1000 100%)' },
    { id: 'bg-plum',     name: 'Plum',        type: 'gradient', css: 'linear-gradient(135deg, #130513 0%, #86198f 50%, #130513 100%)' },
    { id: 'bg-crimson',  name: 'Crimson',     type: 'gradient', css: 'linear-gradient(135deg, #1a0510 0%, #831843 50%, #1a0510 100%)' },

    // ============================================================
    // NATURAL PHOTOS — mountains, water, forests, sky, deserts
    // All Unsplash CDN — free, stable, high quality
    // ============================================================

    // ---------- MOUNTAINS ----------
    { id: 'bg-mountain-lake', name: 'Mountain Lake',    type: 'photo', url: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-snow-peaks',    name: 'Snow Peaks',       type: 'photo', url: 'https://images.unsplash.com/photo-1483728642387-6c3bdd6c93e5?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-alpine-meadow', name: 'Alpine Meadow',    type: 'photo', url: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-blue-mountains',name: 'Blue Mountains',   type: 'photo', url: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-lake-louise',   name: 'Lake Louise',      type: 'photo', url: 'https://images.unsplash.com/photo-1503614472-8c93d56e92ce?w=1920&q=80&auto=format&fit=crop' },

    // ---------- WATER / OCEAN ----------
    { id: 'bg-ocean-waves',   name: 'Ocean Waves',      type: 'photo', url: 'https://images.unsplash.com/photo-1505142468610-359e7d316be0?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-tropical',      name: 'Tropical Island',  type: 'photo', url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-waterfall',     name: 'Waterfall',        type: 'photo', url: 'https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-maldives',      name: 'Turquoise Water',  type: 'photo', url: 'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-misty-lake',    name: 'Misty Lake',       type: 'photo', url: 'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?w=1920&q=80&auto=format&fit=crop' },

    // ---------- FORESTS ----------
    { id: 'bg-forest-path',   name: 'Forest Path',      type: 'photo', url: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-autumn-forest', name: 'Autumn Forest',    type: 'photo', url: 'https://images.unsplash.com/photo-1476820865390-c52aeebb9891?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-mist-forest',   name: 'Misty Forest',     type: 'photo', url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-pine-forest',   name: 'Pine Forest',      type: 'photo', url: 'https://images.unsplash.com/photo-1511497584788-876760111969?w=1920&q=80&auto=format&fit=crop' },

    // ---------- SKY / NIGHT ----------
    { id: 'bg-milky-way',     name: 'Milky Way',        type: 'photo', url: 'https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-northern',      name: 'Northern Lights',  type: 'photo', url: 'https://images.unsplash.com/photo-1483347756197-71ef80e95f73?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-starry-night',  name: 'Starry Night',     type: 'photo', url: 'https://images.unsplash.com/photo-1502134249126-9f3755a50d78?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-sunset-sky',    name: 'Sunset Sky',       type: 'photo', url: 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-pink-clouds',   name: 'Pink Clouds',      type: 'photo', url: 'https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-golden-hour',   name: 'Golden Hour',      type: 'photo', url: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=1920&q=80&auto=format&fit=crop' },

    // ---------- DESERTS & CANYONS ----------
    { id: 'bg-desert-dunes',  name: 'Desert Dunes',     type: 'photo', url: 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-red-canyon',    name: 'Red Canyon',       type: 'photo', url: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=1920&q=80&auto=format&fit=crop' },

    // ---------- COUNTRYSIDE / FIELDS ----------
    { id: 'bg-lavender',      name: 'Lavender Fields',  type: 'photo', url: 'https://images.unsplash.com/photo-1499002238440-d264edd596ec?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-green-hills',   name: 'Green Hills',      type: 'photo', url: 'https://images.unsplash.com/photo-1472396961693-142e6e269027?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-meadow-field',  name: 'Meadow Field',     type: 'photo', url: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=1920&q=80&auto=format&fit=crop' },

    // ---------- UNIQUE / ATMOSPHERIC ----------
    { id: 'bg-aurora',        name: 'Aurora Ice',       type: 'photo', url: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-iceland',       name: 'Iceland Canyon',   type: 'photo', url: 'https://images.unsplash.com/photo-1504893524553-b855bce32c67?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-yosemite',      name: 'Yosemite Valley',  type: 'photo', url: 'https://images.unsplash.com/photo-1426604966848-d7adac402bff?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-fjord',         name: 'Norwegian Fjord',  type: 'photo', url: 'https://images.unsplash.com/photo-1601439678777-b2b3c56fa627?w=1920&q=80&auto=format&fit=crop' },

    // ---------- NEW BATCH — 10 more curated naturals ----------
    { id: 'bg-cherry',        name: 'Cherry Blossom',   type: 'photo', url: 'https://images.unsplash.com/photo-1522383225653-ed111181a951?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-firefly',       name: 'Firefly Forest',   type: 'photo', url: 'https://images.unsplash.com/photo-1518495973542-4542c06a5843?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-snow-forest',   name: 'Snowy Forest',     type: 'photo', url: 'https://images.unsplash.com/photo-1483664852095-d6cc6870702d?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-coastal-cliffs',name: 'Coastal Cliffs',   type: 'photo', url: 'https://images.unsplash.com/photo-1500375592092-40eb2168fd21?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-waterfall-glen',name: 'Waterfall Glen',   type: 'photo', url: 'https://images.unsplash.com/photo-1467890947394-8171244e5410?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-canyon-river',  name: 'Canyon River',     type: 'photo', url: 'https://images.unsplash.com/photo-1439853949127-fa647821eba0?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-red-sunset',    name: 'Red Sunset',       type: 'photo', url: 'https://images.unsplash.com/photo-1500534623283-312aade485b7?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-thunderstorm',  name: 'Thunderstorm',     type: 'photo', url: 'https://images.unsplash.com/photo-1429552077091-836152271555?w=1920&q=80&auto=format&fit=crop' },
    { id: 'bg-rainbow-hills', name: 'Rainbow Hills',    type: 'photo', url: 'https://images.unsplash.com/photo-1519681393784-d120267933ba?w=1920&q=80&auto=format&fit=crop' },

];
    // ---------- Storage helpers ----------
    function getColor() { try { return localStorage.getItem(COLOR_KEY) || 'aurora'; } catch (e) { return 'aurora'; } }
    function getBg()    { try { return localStorage.getItem(BG_KEY) || 'bg-default'; } catch (e) { return 'bg-default'; } }
    function setColor(id) { try { localStorage.setItem(COLOR_KEY, id); } catch (e) {} }
    function setBg(id)    { try { localStorage.setItem(BG_KEY, id); } catch (e) {} }

    // Hex → rgba
    function hexToRgba(hex, a) {
        hex = hex.replace('#', '');
        if (hex.length === 3) hex = hex.split('').map(function (c) { return c + c; }).join('');
        var r = parseInt(hex.substr(0, 2), 16);
        var g = parseInt(hex.substr(2, 2), 16);
        var b = parseInt(hex.substr(4, 2), 16);
        return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
    }

    // Build the "Default" body background so it uses the current color theme's glow
    function buildThemedBody(t) {
        return [
            'radial-gradient(1200px 600px at 8% -10%, ' + hexToRgba(t.accent, 0.16) + ', transparent 50%)',
            'radial-gradient(900px 500px at 100% 0%, ' + hexToRgba(t.brand, 0.18) + ', transparent 48%)',
            'linear-gradient(180deg, #07131d 0%, #050a14 55%, #071018 100%)'
        ].join(', ');
    }

    // Build a photo body background (with dark overlay + theme tint)
    function buildPhotoBody(url, t) {
        return [
            'linear-gradient(' + hexToRgba(t.accent, 0.06) + ', ' + hexToRgba(t.brand, 0.10) + ')',
            'linear-gradient(rgba(3,10,20,0.72), rgba(3,10,20,0.85))',
            'url("' + url + '") center/cover no-repeat fixed'
        ].join(', ');
    }

    // ---------- Apply color theme (every page) ----------
    function applyColorTheme(id) {
        const t = COLOR_THEMES[id] || COLOR_THEMES.aurora;
        document.body.style.setProperty('--accent', t.accent);
        document.body.style.setProperty('--accent-2', t.accent2);
        document.body.style.setProperty('--brand', t.brand);
        document.body.style.setProperty('--brand-hot', t.brandHot);
        document.body.dataset.colorTheme = id;
    }

    // ---------- Apply background (every page) ----------
    function applyBackground(id) {
        const bg  = BACKGROUNDS.find(function (b) { return b.id === id; }) || BACKGROUNDS[0];
        const t   = COLOR_THEMES[getColor()] || COLOR_THEMES.aurora;

        if (bg.type === 'default') {
            // Use the color theme's glow — this is the "theme applies to the web" part
            document.body.style.background = buildThemedBody(t);
        } else if (bg.type === 'gradient') {
            document.body.style.background = bg.css;
        } else if (bg.type === 'photo') {
            document.body.style.background = buildPhotoBody(bg.url, t);
        }
    }

    // ---------- Boot: apply saved theme on EVERY page ----------
    function boot() {
        applyColorTheme(getColor());
        applyBackground(getBg());
    }

    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot);

    // ---------- Only build the picker UI on index.html ----------
    function isDashboard() {
        var p = window.location.pathname.split('/').pop() || 'index.html';
        return p === 'index.html' || p === '' || p === '/' || /index\.html?$/i.test(p);
    }
    if (!isDashboard()) return;

    // Build FAB
    var fab = document.createElement('button');
    fab.className = 'theme-picker-fab';
    fab.type = 'button';
    fab.title = 'Customize theme & background';
    fab.innerHTML = '<i class="ph ph-palette" aria-hidden="true"></i>';
    document.body.appendChild(fab);

    // Build overlay + panel
    var overlay = document.createElement('div');
    overlay.className = 'theme-picker-overlay';
    overlay.innerHTML = `
        <div class="theme-picker-panel" role="dialog" aria-label="Theme and background picker">
            <div class="theme-picker-header">
                <h2><i class="ph ph-palette" aria-hidden="true"></i> Customize</h2>
                <button class="theme-picker-close" type="button" aria-label="Close">✕</button>
            </div>
            <div class="theme-picker-tabs">
                <button class="theme-picker-tab active" data-tab="colors" type="button"><i class="ph ph-palette" aria-hidden="true"></i> Color Theme</button>
                <button class="theme-picker-tab" data-tab="backgrounds" type="button"><i class="ph ph-image" aria-hidden="true"></i> Background</button>
            </div>
            <div class="theme-picker-body">
                <div class="theme-picker-section active" data-section="colors">
                    <h3>Choose a color theme</h3>
                    <div class="theme-swatch-grid" id="themeSwatchGrid"></div>
                </div>
                <div class="theme-picker-section" data-section="backgrounds">
                    <h3>Gradients</h3>
                    <div class="theme-bg-grid" id="themeBgGradients"></div>
                    <h3 style="margin-top:1.2rem;">Photos</h3>
                    <div class="theme-bg-grid" id="themeBgPhotos"></div>
                </div>
            </div>
            <div class="theme-picker-actions">
                <button class="reset-btn" type="button" id="themePickerReset">↺ Reset to default</button>
                <button type="button" id="themePickerDone">✓ Done</button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);

    // Color swatches
    var swatchGrid = overlay.querySelector('#themeSwatchGrid');
    Object.keys(COLOR_THEMES).forEach(function (key) {
        var t = COLOR_THEMES[key];
        var s = document.createElement('button');
        s.type = 'button';
        s.className = 'theme-swatch';
        s.dataset.theme = key;
        s.innerHTML =
            '<span class="swatch-check">✓</span>' +
            '<div class="swatch-dots">' +
                '<span class="swatch-dot" style="background:' + t.accent + '"></span>' +
                '<span class="swatch-dot" style="background:' + t.brand + '"></span>' +
                '<span class="swatch-dot" style="background:' + t.accent2 + '"></span>' +
            '</div>' +
            '<div class="swatch-name">' + t.name + '</div>';
        s.addEventListener('click', function () {
            setColor(key);
            applyColorTheme(key);
            // Re-apply the background so the themed glow updates instantly
            applyBackground(getBg());
            refreshSwatches();
        });
        swatchGrid.appendChild(s);
    });

    // Background thumbnails
    var bgGradientsEl = overlay.querySelector('#themeBgGradients');
    var bgPhotosEl    = overlay.querySelector('#themeBgPhotos');

    BACKGROUNDS.forEach(function (bg) {
        if (bg.type === 'default') return; // skip default from thumbnails, reset button handles it

        var thumb = document.createElement('button');
        thumb.type = 'button';
        thumb.className = 'theme-bg-thumb';
        thumb.dataset.bg = bg.id;

        if (bg.type === 'gradient') {
            thumb.style.background = bg.css;
        } else if (bg.type === 'photo') {
            thumb.style.background = 'url("' + bg.url + '") center/cover no-repeat';
        }

        thumb.innerHTML =
            '<span class="bg-check">✓</span>' +
            '<span class="bg-label">' + bg.name + '</span>';

        thumb.addEventListener('click', function () {
            setBg(bg.id);
            applyBackground(bg.id);
            refreshBgThumbs();
        });

        if (bg.type === 'photo') bgPhotosEl.appendChild(thumb);
        else bgGradientsEl.appendChild(thumb);
    });

    function refreshSwatches() {
        var current = getColor();
        swatchGrid.querySelectorAll('.theme-swatch').forEach(function (s) {
            s.classList.toggle('active', s.dataset.theme === current);
        });
    }
    function refreshBgThumbs() {
        var current = getBg();
        overlay.querySelectorAll('.theme-bg-thumb').forEach(function (t) {
            t.classList.toggle('active', t.dataset.bg === current);
        });
    }
    refreshSwatches();
    refreshBgThumbs();

    // Tabs
    overlay.querySelectorAll('.theme-picker-tab').forEach(function (tab) {
        tab.addEventListener('click', function () {
            overlay.querySelectorAll('.theme-picker-tab').forEach(function (t) { t.classList.remove('active'); });
            overlay.querySelectorAll('.theme-picker-section').forEach(function (s) { s.classList.remove('active'); });
            tab.classList.add('active');
            overlay.querySelector('.theme-picker-section[data-section="' + tab.dataset.tab + '"]').classList.add('active');
        });
    });

    // Open / close
    function openPicker()  { overlay.classList.add('open'); }
    function closePicker() { overlay.classList.remove('open'); }
    fab.addEventListener('click', openPicker);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closePicker(); });
    overlay.querySelector('.theme-picker-close').addEventListener('click', closePicker);
    overlay.querySelector('#themePickerDone').addEventListener('click', closePicker);
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && overlay.classList.contains('open')) closePicker();
    });

    // Reset
    overlay.querySelector('#themePickerReset').addEventListener('click', function () {
        if (!confirm('Reset theme and background to default?')) return;
        setColor('aurora');
        setBg('bg-default');
        applyColorTheme('aurora');
        applyBackground('bg-default');
        refreshSwatches();
        refreshBgThumbs();
    });

    // Public API
    window.setStudyHubColorTheme = function (id) { setColor(id); applyColorTheme(id); applyBackground(getBg()); refreshSwatches(); };
    window.setStudyHubBackground = function (id) { setBg(id); applyBackground(id); refreshBgThumbs(); };
})();
// ================================================================
// SEARCH SHORTCUTS — user-defined quick-launch tiles  (v4 · edit)
//  • Add / Edit / Delete shortcuts with auto-fetched favicons
//  • Blocks social media + shorteners + redirect wrappers
//  • Deep-scans the FULL URL (path & query)
//  • Purges any previously-saved shortcut that now matches the blocklist
//  • Persists in localStorage
// ================================================================
(function () {
    'use strict';

    var SHORTCUTS_KEY = 'studyHubShortcuts';
    var editingId = null;   // when set, submitShortcut updates in place

    // ---- Hostname blocklist ----
    var SOCIAL_HOSTS = [
        'facebook.com', 'fb.com', 'fb.me', 'fb.watch', 'messenger.com', 'm.me', 'fbsbx.com',
        'instagram.com', 'instagr.am', 'igtv.com',
        'twitter.com', 'x.com', 't.co',
        'tiktok.com', 'douyin.com', 'vt.tiktok.com',
        'snapchat.com', 'snap.com',
        'reddit.com', 'redd.it', 'redditmedia.com',
        'pinterest.com', 'pin.it', 'pinimg.com',
        'tumblr.com',
        'linkedin.com', 'lnkd.in',
        'whatsapp.com', 'wa.me', 'whatsapp.net',
        'telegram.org', 'telegram.me', 'telegram.dog', 'telegram.im',
        'telegram.link', 'telegram.ws', 'telegram.group', 'telegram.black',
        'telegram.blue', 'telegram.pink', 'telegram.red', 'telegramchat.com',
        't.me', 'tlgrm.eu', 'tlgrm.ru', 'teleg.run', 'tx.me', 'telesco.pe', 'tg.dev',
        'telegramdesktop.com', 'telegramlite.org',
        'discord.com', 'discord.gg', 'discordapp.com', 'discordapp.net',
        'wechat.com', 'weixin.qq.com', 'wx.qq.com', 'qq.com',
        'vk.com', 'vkontakte.ru', 'vk.me', 'ok.ru', 'odnoklassniki.ru',
        'weibo.com', 'weibo.cn', 'douban.com', 'zhihu.com', 'xiaohongshu.com',
        'threads.net', 'threads.com', 'mastodon.social', 'mastodon.online',
        'bsky.app', 'blueskyweb.xyz', 'truthsocial.com', 'truth.social',
        'parler.com', 'gab.com', 'clubhouse.com', 'clubhouse.io',
        'line.me', 'kakao.com', 'kaokao.com', 'bereal.com', 'be-real.app',
        'yik-yak.com', 'yikyak.com', '4chan.org', '8chan.co', '8kun.top',
        'imgur.com', '9gag.com', '9gag.tv', 'ifunny.co',
        'flickr.com', 'flic.kr', 'meetup.com', 'nextdoor.com',
        'netflix.com', 'hulu.com', 'disneyplus.com', 'disney.com',
        'primevideo.com', 'hbomax.com', 'max.com', 'peacocktv.com',
        'twitch.tv', 'kick.com', 'rumble.com', 'dailymotion.com',
        'vimeo.com', 'spotify.com', 'soundcloud.com', 'deezer.com'
    ];

    var SHORTENER_HOSTS = [
        'bit.ly', 'bitly.com', 'tinyurl.com', 'tiny.cc', 'cutt.ly', 'cutt.us',
        'shorturl.at', 'rebrand.ly', 'rebrandly.com', 'is.gd', 'v.gd',
        'ow.ly', 'buff.ly', 'bl.ink', 'shorte.st', 'adf.ly', 'bc.vc',
        'rb.gy', 'rb.link', 'urlz.fr', 'urlshort.com', 'tiny.pl',
        't.ly', 'soo.gd', 's2r.co', 'clck.ru', 'clc.kz', 'goo.gl',
        'surl.li', 'snip.ly', 'x.co', 'mcaf.ee', 'trib.al', 'po.st',
        'hyperurl.co', 'short.gy', 'shrtco.de', '1link.club', '2.gp',
        '3.ly', '4.ly', '6.ly', '7.ly', '9.ly', '0.gp', 'yep.it',
        'xlink.link', 'shrinkme.io', 'shrinkearn.com', 'linkvertise.com',
        'linkvertise.net', 'linkshrink.net', 'ouo.io', 'ouo.press',
        'fc.lc', 'exe.io', 'exee.io', 'gplinks.co', 'gplinks.in',
        'mdiskshortner.com', 'mdisk.me', 'urlcash.net', 'urlcash.org',
        'upfiles.pro', 'upfiles.com', 'za.gl', 'zagl.xyz', 'gurl.lv',
        'sh.st', 'ceesty.com', 'corneey.com', 'festyy.com', 'gestyy.com',
        'destyy.com', 'swarvel.com', 'swarvel.net', 'tii.ai', 'tii.la',
        'tolink.co', 'tolink.pw', 'tolink.me', 'clk.sh', 'clk.asia',
        'clk.ink', 'cuty.io', 'cuty.me', 'cutpaid.com', 'cutwin.com',
        'kutt.it', 'polr.me', 'polr.xyz', 'vurl.io', 'vurl.me',
        'shr.be', 'shr.link', 'shrt.li', 'short.am', 'zzb.bz',
        'tr.im', 'tweez.me', 'tinurl.com', 'tinylink.co', 'zpr.io'
    ];

    var SOCIAL_KEYWORDS = [
        'telegram', 'facebook', 'instagram', 'twitter', 'tiktok', 'snapchat',
        'reddit', 'pinterest', 'discord', 'whatsapp', 'tumblr', 'linkedin',
        'wechat', 'weixin', 'vkontakte', 'mastodon', 'bluesky', 'threads.net',
        'clubhouse', 'truthsocial', 'netflix', 'twitch.tv', 'spotify',
        'soundcloud', 'dailymotion', 'shorte.st', 'linkvertise', 'shrinkme',
        'gplinks', 'mdiskshort', 'mdisk.me'
    ];

    var SHORTENER_KEYWORDS = [
        'bit.ly', 'bitly.com', 'tinyurl', 'cutt.ly', 'cutt.us',
        'shorturl.at', 'rebrand.ly', 'rebrandly', 'shorte.st', 'adf.ly',
        'shrinkme', 'shrinkearn', 'linkvertise', 'linkshrink', 'urlcash',
        'gplinks', 'mdiskshort', 'ouo.io', 'gestyy', 'corneey', 'destyy',
        'hyperurl', 'shrtco.de', 'shorturl', 'shrinkforcloud'
    ];

    function matchHost(host, list) {
        var h = String(host || '').toLowerCase().replace(/^www\./, '');
        for (var i = 0; i < list.length; i++) {
            var d = list[i].toLowerCase();
            if (h === d || h.slice(-(d.length + 1)) === '.' + d) return d;
        }
        return null;
    }
    function isSocialHost(host)    { return matchHost(host, SOCIAL_HOSTS); }
    function isShortenerHost(host) { return matchHost(host, SHORTENER_HOSTS); }

    function deepScan(fullUrl) {
        var lower = String(fullUrl || '').toLowerCase();
        for (var i = 0; i < SOCIAL_KEYWORDS.length; i++) {
            if (lower.indexOf(SOCIAL_KEYWORDS[i]) !== -1) return { kind: 'social', domain: SOCIAL_KEYWORDS[i] };
        }
        for (var j = 0; j < SHORTENER_KEYWORDS.length; j++) {
            if (lower.indexOf(SHORTENER_KEYWORDS[j]) !== -1) return { kind: 'shortener', domain: SHORTENER_KEYWORDS[j] };
        }
        return null;
    }
    function checkUrl(fullUrl, hostname) {
        var s = isSocialHost(hostname);    if (s) return { kind: 'social', domain: s };
        var h = isShortenerHost(hostname); if (h) return { kind: 'shortener', domain: h };
        var d = deepScan(fullUrl);         if (d) return d;
        return null;
    }

    // ---- Storage ----
    function loadShortcuts() {
        try {
            var raw = localStorage.getItem(SHORTCUTS_KEY);
            if (!raw) return [];
            var arr = JSON.parse(raw);
            return Array.isArray(arr) ? arr : [];
        } catch (e) { return []; }
    }
    function saveShortcuts(list) {
        try { localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(list)); } catch (e) {}
    }

    function purgeBlockedShortcuts() {
        var list = loadShortcuts();
        if (!list.length) return 0;
        var kept = [], removed = 0, lastBlocked = null;
        for (var i = 0; i < list.length; i++) {
            var sc = list[i];
            var host = '';
            try { host = new URL(sc.url).hostname.replace(/^www\./, ''); } catch (e) {}
            var verdict = checkUrl(sc.url, host);
            if (verdict) { removed++; lastBlocked = { item: sc, verdict: verdict }; }
            else kept.push(sc);
        }
        if (removed > 0) {
            saveShortcuts(kept);
            if (lastBlocked) {
                setTimeout(function () {
                    showToast('removed', lastBlocked.verdict.domain, removed, lastBlocked.item.name);
                }, 500);
            }
        }
        return removed;
    }

    // ---- URL parsing ----
    function normalizeUrl(input) {
        var u = String(input || '').trim();
        if (!u) return null;
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        try {
            var parsed = new URL(u);
            if (!parsed.hostname.includes('.')) return null;
            return parsed;
        } catch (e) { return null; }
    }
    function prettyName(host, given) {
        if (given && given.trim()) return given.trim();
        var h = String(host || '').replace(/^www\./, '');
        var first = h.split('.')[0];
        return first.charAt(0).toUpperCase() + first.slice(1);
    }
    function faviconFor(host) {
        return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=64';
    }

    // ---- Toast ----
    function showToast(kind, domain, extraCount, extraName) {
        var old = document.getElementById('shortcutBlockToast');
        if (old) old.remove();
        var icon, heading, body;
        if (kind === 'shortener') {
            icon = '⛓️'; heading = 'Shortened links aren\'t allowed.';
            body = 'Please enter the site&rsquo;s real address. A shortener could be hiding anything.';
        } else if (kind === 'redirect') {
            icon = '🔁'; heading = 'Redirect links aren\'t allowed.';
            body = 'Please enter the site&rsquo;s real address directly, not through a redirect service.';
        } else if (kind === 'removed') {
            icon = '<i class="ph ph-broom" aria-hidden="true"></i>'; heading = 'Removed a blocked shortcut.';
            body = '"' + (extraName || domain) + '" matched our blocked list (' + domain + ').';
            if (extraCount > 1) body += ' ' + extraCount + ' shortcuts were removed.';
        } else {
            icon = '<i class="ph ph-shield-warning" aria-hidden="true"></i>'; heading = 'Social media is banned here.';
            body = '"' + domain + '" can\'t be added. StudyHub is a distraction-free space for students.';
        }
        var t = document.createElement('div');
        t.className = 'shortcut-block-toast';
        t.id = 'shortcutBlockToast';
        t.innerHTML =
            '<span style="font-size:1.2rem;">' + icon + '</span>' +
            '<span><strong>' + heading + '</strong><br>' + body + '</span>' +
            '<button class="toast-close" aria-label="Close"><i class="ph ph-x" aria-hidden="true"></i></button>';
        document.body.appendChild(t);
        requestAnimationFrame(function () { t.classList.add('show'); });
        t.querySelector('.toast-close').addEventListener('click', function () {
            t.classList.remove('show');
            setTimeout(function () { t.remove(); }, 320);
        });
        setTimeout(function () {
            if (!document.body.contains(t)) return;
            t.classList.remove('show');
            setTimeout(function () { t.remove(); }, 320);
        }, 5200);
    }

    // ---- Render ----
    function renderShortcuts() {
        var grid  = document.getElementById('shortcutsGrid');
        var empty = document.getElementById('shortcutsEmpty');
        if (!grid) return;

        var list = loadShortcuts();
        grid.innerHTML = '';

        list.forEach(function (sc) {
            var tile = document.createElement('a');
            tile.className = 'shortcut-tile';
            tile.href = sc.url;
            tile.target = '_blank';
            tile.rel = 'noopener noreferrer';
            tile.title = sc.url;

            // Logo
            var logo = document.createElement('div');
            logo.className = 'sc-logo';
            var img = document.createElement('img');
            img.alt = '';
            img.loading = 'lazy';
            img.src = faviconFor(sc.host);
            img.onerror = function () {
                logo.innerHTML = '<span class="sc-fallback">' + (sc.name || '?').charAt(0) + '</span>';
            };
            logo.appendChild(img);

            // Name
            var name = document.createElement('div');
            name.className = 'sc-name';
            name.textContent = sc.name;

            // Edit button (top-left)
            var editBtn = document.createElement('button');
            editBtn.className = 'sc-edit';
            editBtn.type = 'button';
            editBtn.title = 'Edit shortcut';
            editBtn.innerHTML = '<i class="ph ph-pencil-simple" aria-hidden="true"></i>';
            editBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                openEditModal(sc);
            });

            // Delete button (top-right)
            var delBtn = document.createElement('button');
            delBtn.className = 'sc-delete';
            delBtn.type = 'button';
            delBtn.title = 'Remove shortcut';
            delBtn.innerHTML = '<i class="ph ph-x" aria-hidden="true"></i>';
            delBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                if (!confirm('Remove "' + sc.name + '" shortcut?')) return;
                var fresh = loadShortcuts().filter(function (x) { return x.id !== sc.id; });
                saveShortcuts(fresh);
                renderShortcuts();
            });

            tile.appendChild(editBtn);
            tile.appendChild(delBtn);
            tile.appendChild(logo);
            tile.appendChild(name);
            grid.appendChild(tile);
        });

        var addTile = document.createElement('button');
        addTile.type = 'button';
        addTile.className = 'shortcut-add-tile';
        addTile.innerHTML = '<span class="add-plus">+</span><span class="add-label">Add</span>';
        addTile.addEventListener('click', openAddModal);
        grid.appendChild(addTile);

        if (empty) empty.style.display = list.length === 0 ? 'block' : 'none';
    }

    // ---- Modal ----
    var modal = null;
    function buildModal() {
        if (modal) return modal;
        modal = document.createElement('div');
        modal.className = 'shortcut-modal';
        modal.id = 'shortcutModal';
        modal.innerHTML = `
            <div class="shortcut-modal-panel" role="dialog" aria-label="Shortcut editor">
                <h3 id="scModalTitle">🔗 Add a shortcut</h3>
                <div class="field">
                    <label for="scUrlInput">Website URL</label>
                    <input type="text" id="scUrlInput" placeholder="e.g. khanacademy.org" autocomplete="off" />
                    <div class="hint">Paste the site&rsquo;s real address. No shorteners, no redirects.</div>
                </div>
                <div class="field">
                    <label for="scNameInput">Display name <span style="opacity:.6;text-transform:none;letter-spacing:0;">(optional)</span></label>
                    <input type="text" id="scNameInput" placeholder="e.g. Khan Academy" autocomplete="off" />
                </div>
                <div class="btn-row">
                    <button type="button" class="btn-cancel" id="scCancelBtn">Cancel</button>
                    <button type="button" class="btn-save" id="scSaveBtn">Save shortcut</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        modal.addEventListener('click', function (e) { if (e.target === modal) closeAddModal(); });
        modal.querySelector('#scCancelBtn').addEventListener('click', closeAddModal);
        modal.querySelector('#scSaveBtn').addEventListener('click', submitShortcut);
        modal.querySelector('#scUrlInput').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); submitShortcut(); }
        });
        modal.querySelector('#scNameInput').addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); submitShortcut(); }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && modal.classList.contains('open')) closeAddModal();
        });
        return modal;
    }

    function openAddModal() {
        editingId = null;
        var m = buildModal();
        m.querySelector('#scModalTitle').innerHTML = '<i class="ph ph-link" aria-hidden="true"></i>Add a shortcut';
        m.querySelector('#scSaveBtn').textContent = 'Save shortcut';
        m.querySelector('#scUrlInput').value = '';
        m.querySelector('#scNameInput').value = '';
        m.querySelector('#scUrlInput').style.borderColor = '';
        m.classList.add('open');
        setTimeout(function () { m.querySelector('#scUrlInput').focus(); }, 60);
    }

    function openEditModal(sc) {
        editingId = sc.id;
        var m = buildModal();
        m.querySelector('#scModalTitle').innerHTML = '<i class="ph ph-pencil-simple" aria-hidden="true"></i>Edit shortcut';
        m.querySelector('#scSaveBtn').textContent = 'Save changes';
        m.querySelector('#scUrlInput').value = sc.url;
        m.querySelector('#scNameInput').value = sc.name;
        m.querySelector('#scUrlInput').style.borderColor = '';
        m.classList.add('open');
        setTimeout(function () {
            var inp = m.querySelector('#scUrlInput');
            inp.focus();
            inp.select();
        }, 60);
    }

    function closeAddModal() {
        if (modal) modal.classList.remove('open');
        editingId = null;
    }

    function submitShortcut() {
        var m = buildModal();
        var urlInp  = m.querySelector('#scUrlInput');
        var nameInp = m.querySelector('#scNameInput');

        var parsed = normalizeUrl(urlInp.value);
        if (!parsed) {
            urlInp.focus();
            urlInp.style.borderColor = '#fca5a5';
            setTimeout(function () { urlInp.style.borderColor = ''; }, 1400);
            return;
        }

        var host = parsed.hostname.replace(/^www\./, '');
        var verdict = checkUrl(parsed.href, host);
        if (verdict) {
            showToast(verdict.kind, verdict.domain);
            closeAddModal();
            return;
        }

        var list = loadShortcuts();

        // Duplicate check — ignore the entry we're currently editing
        var dupe = list.some(function (s) {
            return s.host === host && s.id !== editingId;
        });
        if (dupe) {
            urlInp.style.borderColor = '#fbbf24';
            setTimeout(function () { urlInp.style.borderColor = ''; }, 1400);
            return;
        }

        var newName = prettyName(host, nameInp.value);

        if (editingId) {
            // ---- EDIT: update in place ----
            for (var i = 0; i < list.length; i++) {
                if (list[i].id === editingId) {
                    list[i].name = newName;
                    list[i].url  = parsed.href;
                    list[i].host = host;
                    break;
                }
            }
        } else {
            // ---- ADD: new entry ----
            list.push({
                id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
                name: newName,
                url: parsed.href,
                host: host
            });
        }

        saveShortcuts(list);
        renderShortcuts();
        closeAddModal();
    }

    // ---- Boot ----
    function boot() {
        if (!document.getElementById('shortcutsGrid')) return;
        purgeBlockedShortcuts();
        renderShortcuts();
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    // Public API
    window.addStudyHubShortcut = function (url, name) {
        var parsed = normalizeUrl(url);
        if (!parsed) return false;
        var host = parsed.hostname.replace(/^www\./, '');
        var verdict = checkUrl(parsed.href, host);
        if (verdict) { showToast(verdict.kind, verdict.domain); return false; }
        var list = loadShortcuts();
        list.push({
            id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
            name: prettyName(host, name),
            url: parsed.href,
            host: host
        });
        saveShortcuts(list);
        renderShortcuts();
        return true;
    };
})();
// ================================================================
// FOCUS MODE + DISTRACTION BLOCKER — FULL POWER EDITION (v2)
// ================================================================
(function () {
    'use strict';

    const STORAGE = 'studyHubData';
    const FOCUS_GOAL_DEFAULT = 60;

    function readD() { try { return JSON.parse(localStorage.getItem(STORAGE) || '{}'); } catch (e) { return {}; } }
    function writeD(d) { try { localStorage.setItem(STORAGE, JSON.stringify(d)); } catch (e) {} }
    function today() { return new Date().toISOString().slice(0,10); }
    function yest() { const d = new Date(); d.setDate(d.getDate()-1); return d.toISOString().slice(0,10); }

    // ---------- Categories ----------
    const CATS = {
        social:   { label: '📱 Social Media',       domains: ['facebook.com','fb.com','fb.me','messenger.com','instagram.com','instagr.am','twitter.com','x.com','t.co','tiktok.com','douyin.com','snapchat.com','reddit.com','redd.it','pinterest.com','pin.it','tumblr.com','linkedin.com','lnkd.in','whatsapp.com','wa.me','telegram.org','telegram.me','t.me','telegram.dog','teleg.run','discord.com','discord.gg','wechat.com','vk.com','vkontakte.ru','weibo.com','threads.net','threads.com','mastodon.social','bsky.app','clubhouse.com','bereal.com','4chan.org','imgur.com','9gag.com','quora.com','flickr.com','meetup.com','nextdoor.com'] },
        video:    { label: '🎬 Video & Streaming',  domains: ['netflix.com','hulu.com','disneyplus.com','primevideo.com','hbomax.com','max.com','peacocktv.com','twitch.tv','kick.com','rumble.com','dailymotion.com','vimeo.com','spotify.com','soundcloud.com','deezer.com','tidal.com'] },
        gaming:   { label: '🎮 Gaming',             domains: ['steamcommunity.com','steampowered.com','epicgames.com','roblox.com','minecraft.net','playstation.com','xbox.com','ign.com','gamespot.com','polygon.com'] },
        shopping: { label: '🛒 Shopping',           domains: ['amazon.com','ebay.com','aliexpress.com','alibaba.com','etsy.com','walmart.com','target.com','bestbuy.com','shein.com','temu.com','wish.com','daraz.com','flipkart.com'] }
    };

    // Categories that can NEVER be turned off
    const LOCKED_CATS = { social: true, video: true, gaming: true };

    function buildBlockedSet() {
        const d = readD();
        const enabled = d.blockerCategories || { social: true, video: true, gaming: true, shopping: false };
        const set = {};
        Object.keys(CATS).forEach(function (k) {
            // Locked categories are ALWAYS on, regardless of stored value
            if (LOCKED_CATS[k] || enabled[k]) {
                CATS[k].domains.forEach(function (dom) { set[dom] = k; });
            }
        });
        (d.blockerCustomBlocked || []).forEach(function (dom) {
            set[String(dom).toLowerCase().replace(/^www\./, '')] = 'custom';
        });
        (d.blockerCustomAllowed || []).forEach(function (dom) {
            delete set[String(dom).toLowerCase().replace(/^www\./, '')];
        });
        return set;
    }

    function matchBlocked(host) {
        host = String(host || '').toLowerCase().replace(/^www\./, '');
        const d = readD();
        const wl = d.blockerWhitelist || {};
        if (wl[host] && wl[host] > Date.now()) return null;
        const set = buildBlockedSet();
        if (set[host]) return { domain: host, cat: set[host] };
        const parts = host.split('.');
        for (let i = 1; i < parts.length - 1; i++) {
            const sub = parts.slice(i).join('.');
            if (set[sub]) return { domain: sub, cat: set[sub] };
        }
        return null;
    }

       // Blocker is permanently on. The optional console override lets you
    // disable it for the current session only (resets on reload).
    function isBlockerOn() {
        if (window.__blockerEmergencyOff) return false;
        return true;
    }

    function logBlocked(domain, cat, source) {
        const d = readD();
        if (!d.blockerLog) d.blockerLog = [];
        d.blockerLog.push({ ts: Date.now(), domain: domain, cat: cat || 'other', src: source || 'click' });
        if (d.blockerLog.length > 200) d.blockerLog.splice(0, d.blockerLog.length - 200);
        if (!d.blockerStats) d.blockerStats = { today: 0, total: 0, lastReset: '' };
        if (d.blockerStats.lastReset !== today()) { d.blockerStats.today = 0; d.blockerStats.lastReset = today(); }
        d.blockerStats.today++;
        d.blockerStats.total++;
        writeD(d);
        updateBannerCount();
    }

    function updateBannerCount() {
        const banner = document.getElementById('blockerBanner');
        if (!banner) return;
        const d = readD();
        const s = d.blockerStats || { today: 0, total: 0 };
        const t = (s.lastReset === today()) ? s.today : 0;
        const el = banner.querySelector('.blocker-count');
        if (el) el.textContent = t;
    }

    // ---------- Intercepts ----------
    function interceptClick(e) {
        if (!isBlockerOn()) return;
        const a = e.target.closest && e.target.closest('a');
        if (!a) return;
        let host = '';
        try { host = new URL(a.href).hostname; } catch (err) { return; }
        const m = matchBlocked(host);
        if (!m) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        logBlocked(m.domain, m.cat, 'click');
        showBlockPopup(m.domain, m.cat);
    }

    function interceptOpen() {
        if (window.__fbOpenHooked) return;
        window.__fbOpenHooked = true;
        const orig = window.open;
        window.open = function (url) {
            if (isBlockerOn() && url) {
                let host = '';
                try { host = new URL(url, location.href).hostname; } catch (err) {}
                const m = matchBlocked(host);
                if (m) {
                    logBlocked(m.domain, m.cat, 'window.open');
                    showBlockPopup(m.domain, m.cat);
                    return null;
                }
            }
            return orig.apply(window, arguments);
        };
    }

    function interceptSubmit() {
        if (window.__fbSubmitHooked) return;
        window.__fbSubmitHooked = true;
        document.addEventListener('submit', function (e) {
            if (!isBlockerOn()) return;
            const form = e.target;
            if (!form || !form.action) return;
            let host = '';
            try { host = new URL(form.action).hostname; } catch (err) { return; }
            const m = matchBlocked(host);
            if (!m) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            logBlocked(m.domain, m.cat, 'form');
            showBlockPopup(m.domain, m.cat);
        }, true);
    }

    // ---------- Popups ----------
    function showBlockPopup(domain, cat) {
        const old = document.getElementById('blockerModal');
        if (old) old.remove();
        const label = (CATS[cat] && CATS[cat].label) || '🚫 Blocked';
        const modal = document.createElement('div');
        modal.className = 'blocker-modal';
        modal.id = 'blockerModal';
        modal.innerHTML =
            '<div class="blocker-modal-panel">' +
                '<div class="blocker-modal-icon"><i class="ph ph-shield-warning" aria-hidden="true"></i></div>' +
                '<h3>Blocked!</h3>' +
                '<p class="blocker-domain">' + domain + '</p>' +
                '<p class="blocker-cat">' + label + '</p>' +
                '<p class="blocker-msg">This site is on your distraction list. Stay focused. You can do this.</p>' +
                '<div class="blocker-actions">' +
                    '<button class="btn-allow-once" data-domain="' + domain + '">Allow 5 min</button>' +
                    '<button class="btn-close-blocker">Got it</button>' +
                '</div>' +
            '</div>';
        document.body.appendChild(modal);
        requestAnimationFrame(function () { modal.classList.add('open'); });
        modal.querySelector('.btn-close-blocker').addEventListener('click', function () {
            modal.classList.remove('open');
            setTimeout(function () { modal.remove(); }, 220);
        });
        modal.addEventListener('click', function (e) {
            if (e.target === modal) { modal.classList.remove('open'); setTimeout(function () { modal.remove(); }, 220); }
        });
        modal.querySelector('.btn-allow-once').addEventListener('click', function () {
            const d = readD();
            if (!d.blockerWhitelist) d.blockerWhitelist = {};
            d.blockerWhitelist[domain] = Date.now() + 5 * 60 * 1000;
            writeD(d);
            modal.classList.remove('open');
            setTimeout(function () { modal.remove(); }, 220);
            showToast('Allowed ' + domain + ' for 5 minutes', 'ok');
        });
    }

    function showToast(msg, type) {
        const old = document.getElementById('fbtToast');
        if (old) old.remove();
        const t = document.createElement('div');
        t.className = 'fbt-toast' + (type ? ' ' + type : '');
        t.id = 'fbtToast';
        t.textContent = msg;
        document.body.appendChild(t);
        requestAnimationFrame(function () { t.classList.add('show'); });
        setTimeout(function () { t.classList.remove('show'); setTimeout(function () { t.remove(); }, 300); }, 2600);
    }

       function paintBlocker() {
        // Blocker is always on — no button to update.
        document.body.classList.add('blocker-active');

        let banner = document.getElementById('blockerBanner');
        if (!banner) {
            banner = document.createElement('div');
            banner.className = 'blocker-banner';
            banner.id = 'blockerBanner';
            const main = document.querySelector('main.container') || document.body;
            main.insertBefore(banner, main.firstChild);
        }

        // (Re)build the banner's inner content if it doesn't already have our buttons.
        // This handles the static banner that already exists inside index.html.
        if (!banner.querySelector('.blocker-banner-btn')) {
            banner.innerHTML =
                '<i class="ph ph-shield-check" aria-hidden="true"></i> <strong>Blocker is on.</strong>' +
                '<span class="blocker-count-chip"><span class="blocker-count">0</span> blocked today</span>' +
                '<button class="blocker-banner-btn" data-act="settings"><i class="ph ph-gear" aria-hidden="true"></i>Settings</button>' +
                '<button class="blocker-banner-btn" data-act="log"><i class="ph ph-scroll" aria-hidden="true"></i>Log</button>';
            banner.addEventListener('click', function (e) {
                const b = e.target.closest('.blocker-banner-btn');
                if (!b) return;
                const act = b.dataset.act;
                if (act === 'settings') openBlockerSettings();
                else if (act === 'log') openBlockerLog();
            });
        }

        banner.style.display = 'flex';
        updateBannerCount();
    }

    function setupBlockerButton() {
        const btn = document.getElementById('blockerToggle');
        if (!btn || btn.dataset.fbtHooked) return;
        btn.dataset.fbtHooked = '1';
        btn.addEventListener('click', function (e) {
            if (e.shiftKey) { openBlockerSettings(); return; }
            const d = readD();
            d.blockerOn = !d.blockerOn;
            writeD(d);
            paintBlocker();
        });
        btn.addEventListener('contextmenu', function (e) { e.preventDefault(); openBlockerSettings(); });
    }

    function openBlockerSettings() {
    const ex = document.getElementById('blockerSettingsModal');
    if (ex) ex.remove();
    const d = readD();
    const enabled = d.blockerCategories || { social: true, video: true, gaming: true, shopping: false };
    const custom = d.blockerCustomBlocked || [];
    const allowed = d.blockerCustomAllowed || [];

    const modal = document.createElement('div');
    modal.className = 'blocker-settings-modal';
    modal.id = 'blockerSettingsModal';
    let html = '<div class="blocker-settings-panel">';
    html += '<div class="blocker-settings-head"><h2><i class="ph ph-shield-gear" aria-hidden="true"></i> Blocker Settings</h2><button class="bs-close" type="button"><i class="ph ph-x" aria-hidden="true"></i></button></div>';
    html += '<p class="bs-desc">Choose which site categories to block while studying. Shift-click the shield button (or right-click it) to reopen this panel.</p>';
    html += '<div class="bs-section"><h3>Categories <span style="font-weight:400;opacity:.55;text-transform:none;letter-spacing:0;font-size:.7rem;">· 🔒 locked ones can\'t be removed</span></h3><div class="bs-cats">';
    Object.keys(CATS).forEach(function (k) {
        var locked = !!LOCKED_CATS[k];
        html += '<label class="bs-cat' + (locked ? ' bs-cat-locked' : '') + '"' +
                (locked ? ' title="This category is locked on and cannot be removed"' : '') + '>' +
                '<input type="checkbox" data-cat="' + k + '" ' +
                    (locked || enabled[k] ? 'checked' : '') + ' ' +
                    (locked ? 'disabled' : '') + '>' +
                '<span>' + CATS[k].label + '</span>' +
                (locked ? '<span class="bs-lock-badge">🔒 Locked</span>' : '') +
                '<span class="bs-cat-count">' + CATS[k].domains.length + '</span></label>';
    });
    html += '</div></div>';
    html += '<div class="bs-section"><h3>Custom blocklist</h3>';
    html += '<div class="bs-add-row"><input type="text" id="bsAddInput" placeholder="e.g. example.com"><button class="bs-add-btn" type="button">+ Add</button></div>';
    html += '<div class="bs-custom-list" id="bsCustomList">';
    if (!custom.length) html += '<div class="bs-empty">No custom domains yet.</div>';
    else custom.forEach(function (dom) {
        html += '<div class="bs-custom-item"><span>' + dom + '</span><button data-remove="' + dom + '" type="button">✕</button></div>';
    });
    html += '</div></div>';
    if (allowed.length) {
        html += '<div class="bs-section"><h3>Always allowed</h3><div class="bs-custom-list">';
        allowed.forEach(function (dom) {
            html += '<div class="bs-custom-item bs-allowed"><span>' + dom + '</span><button data-unallow="' + dom + '" type="button">✕</button></div>';
        });
        html += '</div></div>';
    }
    html += '<div class="bs-section bs-stats">';
    html += '<div class="bs-stat"><b>' + ((d.blockerStats && d.blockerStats.total) || 0) + '</b><span>total blocked</span></div>';
    html += '<div class="bs-stat"><b>' + ((d.blockerLog && d.blockerLog.length) || 0) + '</b><span>recent events</span></div>';
    html += '</div></div>';

    modal.innerHTML = html;
    document.body.appendChild(modal);
    requestAnimationFrame(function () { modal.classList.add('open'); });

    // ---- Close behaviour ----
    function close() {
        modal.classList.remove('open');
        setTimeout(function () { modal.remove(); }, 220);
        paintBlocker();
    }

    // ✕ button
    var closeBtn = modal.querySelector('.bs-close');
    if (closeBtn) {
        closeBtn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            close();
        });
    }

    // Click backdrop to close
    modal.addEventListener('click', function (e) {
        if (e.target === modal) close();
    });

    // ESC to close
    var escHandler = function (e) {
        if (e.key === 'Escape') {
            close();
            document.removeEventListener('keydown', escHandler);
        }
    };
    document.addEventListener('keydown', escHandler);

    // ---- Category checkboxes ----
    modal.querySelectorAll('input[data-cat]').forEach(function (cb) {
        cb.addEventListener('change', function () {
            const dd = readD();
            if (!dd.blockerCategories) dd.blockerCategories = { social: true, video: true, gaming: true, shopping: false };
            dd.blockerCategories[cb.dataset.cat] = cb.checked;
            writeD(dd);
        });
    });

    // ---- Custom blocklist ----
    const addInp = modal.querySelector('#bsAddInput');
    function addCustom() {
        const raw = modal.querySelector('#bsAddInput').value.trim().toLowerCase();
        const val = raw.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
        if (!val || val.indexOf('.') === -1) {
            addInp.style.borderColor = '#fca5a5';
            setTimeout(function () { addInp.style.borderColor = ''; }, 1200);
            return;
        }
        const dd = readD();
        if (!dd.blockerCustomBlocked) dd.blockerCustomBlocked = [];
        if (dd.blockerCustomBlocked.indexOf(val) === -1) dd.blockerCustomBlocked.push(val);
        if (dd.blockerCustomAllowed) dd.blockerCustomAllowed = dd.blockerCustomAllowed.filter(function (x) { return x !== val; });
        writeD(dd);
        close();
        setTimeout(openBlockerSettings, 250);
    }
    modal.querySelector('.bs-add-btn').addEventListener('click', addCustom);
    addInp.addEventListener('keydown', function (e) { if (e.key === 'Enter') addCustom(); });

    modal.querySelectorAll('[data-remove]').forEach(function (b) {
        b.addEventListener('click', function () {
            const dd = readD();
            dd.blockerCustomBlocked = (dd.blockerCustomBlocked || []).filter(function (x) { return x !== b.dataset.remove; });
            writeD(dd);
            b.parentElement.remove();
        });
    });

    modal.querySelectorAll('[data-unallow]').forEach(function (b) {
        b.addEventListener('click', function () {
            const dd = readD();
            dd.blockerCustomAllowed = (dd.blockerCustomAllowed || []).filter(function (x) { return x !== b.dataset.unallow; });
            writeD(dd);
            b.parentElement.remove();
        });
    });
}

    function openBlockerLog() {
        const ex = document.getElementById('blockerLogModal');
        if (ex) ex.remove();
        const d = readD();
        const log = (d.blockerLog || []).slice().reverse();
        const modal = document.createElement('div');
        modal.className = 'blocker-settings-modal';
        modal.id = 'blockerLogModal';
        let html = '<div class="blocker-settings-panel">';
        html += '<div class="blocker-settings-head"><h2>📜 Blocked attempts</h2><button class="bs-close" type="button">✕</button></div>';
        html += '<p class="bs-desc">Every time you (or a link) tried to reach a blocked site.</p>';
        if (!log.length) {
            html += '<div class="bs-empty" style="padding:2rem 0;text-align:center;">🎉 No blocked attempts yet. Keep it up!</div>';
        } else {
            html += '<div class="blocker-log-list">';
            log.forEach(function (item) {
                const t = new Date(item.ts);
                const time = t.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
                html += '<div class="blocker-log-item"><span class="bl-dot"></span><div class="bl-info">' +
                        '<span class="bl-domain">' + item.domain + '</span>' +
                        '<span class="bl-meta">' + time + ' · ' + (item.src || 'click') + '</span></div></div>';
            });
            html += '</div>';
        }
        html += '</div>';
             modal.innerHTML = html;
        document.body.appendChild(modal);
        requestAnimationFrame(function () { modal.classList.add('open'); });

        function close() {
            modal.classList.remove('open');
            setTimeout(function () { modal.remove(); }, 220);
        }

        // ✅ Attach close handlers AFTER the modal is in the DOM
        var logCloseBtn = modal.querySelector('.bs-close');
        if (logCloseBtn) {
            logCloseBtn.addEventListener('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                close();
            });
        }
        modal.addEventListener('click', function (e) { if (e.target === modal) close(); });

        // Also allow ESC to close
        var logEscHandler = function (e) {
            if (e.key === 'Escape') {
                close();
                document.removeEventListener('keydown', logEscHandler);
            }
        };
        document.addEventListener('keydown', logEscHandler);
      }
    // ---------- FOCUS MODE ----------
    let focusTick = null;

    function getFocusSession() { return readD().focusSession || null; }
    function setFocusSession(s) { const d = readD(); d.focusSession = s; writeD(d); }
    function getFocusGoal() { return readD().focusGoalMin || FOCUS_GOAL_DEFAULT; }
    function isFocusOn() { return document.body.classList.contains('focus-mode'); }

    function startFocusSession() {
        const session = {
            startTs: Date.now(),
            distract: 0,
            goalMin: getFocusGoal(),
            blockerWasOn: isBlockerOn()
        };
        setFocusSession(session);
        const d = readD();
        if (!d.blockerOn) { d.blockerOn = true; writeD(d); paintBlocker(); }
    }

        function endFocusSession() {
        const s = getFocusSession();

        // No session → just clean up UI and bail
        if (!s) {
            document.body.classList.remove('focus-mode');
            paintFocusButton();
            return;
        }

        const durMin = Math.round((Date.now() - s.startTs) / 60000);

        // Very short session (< 1 min) → discard, no summary, but still repaint
        if (durMin < 1) {
            setFocusSession(null);
            document.body.classList.remove('focus-mode');
            if (s.blockerWasOn === false) {
                const d = readD();
                if (d.blockerOn) { d.blockerOn = false; writeD(d); paintBlocker(); }
            }
            paintFocusButton();   // ← FIX
            return;
        }

        let score = 100 - (s.distract * 5);
        if (durMin < s.goalMin * 0.5) score -= 15;
        if (durMin < 5) score -= 20;
        score = Math.max(0, Math.min(100, score));
        const goalMet = durMin >= s.goalMin;

        const d = readD();
        if (!d.focusLog) d.focusLog = [];
        d.focusLog.push({
            date: today(),
            startTs: s.startTs,
            endTs: Date.now(),
            minutes: durMin,
            distract: s.distract,
            score: score,
            goalMet: goalMet
        });
        if (d.focusLog.length > 500) d.focusLog.splice(0, d.focusLog.length - 500);
        d.focusSession = null;
        writeD(d);

        if (s.blockerWasOn === false) {
            const dd = readD();
            if (dd.blockerOn) { dd.blockerOn = false; writeD(dd); paintBlocker(); }
        }

        document.body.classList.remove('focus-mode');
        paintFocusButton();   // ← FIX
        showFocusSummary({ durMin: durMin, distract: s.distract, score: score, goalMet: goalMet, goalMin: s.goalMin });
    }

    function showFocusSummary(data) {
        const streak = computeFocusStreak();
        const todayMin = computeTodayFocusMin();
        const msg = data.goalMet
            ? '🏆 Goal crushed! You\'re on fire.'
            : data.durMin >= data.goalMin * 0.5
                ? '👍 Solid session. Keep going!'
                : '💪 Every minute counts. Try again!';

        const modal = document.createElement('div');
        modal.className = 'focus-summary-modal';
        modal.innerHTML =
            '<div class="focus-summary-panel">' +
                '<div class="fs-icon">' + (data.goalMet ? '🏆' : '🎯') + '</div>' +
                '<h2>Session Complete</h2>' +
                '<div class="fs-grid">' +
                    '<div class="fs-stat"><span class="fs-label">Duration</span><span class="fs-val">' + data.durMin + '<small>min</small></span></div>' +
                    '<div class="fs-stat"><span class="fs-label">Goal</span><span class="fs-val">' + data.goalMin + '<small>min</small></span></div>' +
                    '<div class="fs-stat"><span class="fs-label">Distractions</span><span class="fs-val">' + data.distract + '</span></div>' +
                    '<div class="fs-stat"><span class="fs-label">Score</span><span class="fs-val">' + data.score + '<small>/100</small></span></div>' +
                '</div>' +
                '<div class="fs-badge ' + (data.goalMet ? 'met' : '') + '">' + (data.goalMet ? '✅ Goal met' : '⚠️ Goal not met') + '</div>' +
                '<div class="fs-extra"><span>🔥 ' + streak + ' day streak</span><span>📅 ' + todayMin + ' min today</span></div>' +
                '<p class="fs-msg">' + msg + '</p>' +
                '<button class="fs-close" type="button">Close</button>' +
            '</div>';
        document.body.appendChild(modal);
        requestAnimationFrame(function () { modal.classList.add('open'); });
        function close() { modal.classList.remove('open'); setTimeout(function () { modal.remove(); }, 300); }
        modal.querySelector('.fs-close').addEventListener('click', close);
        modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    }

    function computeFocusStreak() {
        const log = readD().focusLog || [];
        if (!log.length) return 0;
        const dates = Array.from(new Set(log.map(function (l) { return l.date; }))).sort().reverse();
        if (!dates.length) return 0;
        let check = today();
        if (dates[0] !== check) {
            if (dates[0] !== yest()) return 0;
            check = yest();
        }
        let streak = 0;
        const set = new Set(dates);
        const cursor = new Date(check);
        while (set.has(cursor.toISOString().slice(0,10))) {
            streak++;
            cursor.setDate(cursor.getDate() - 1);
        }
        return streak;
    }

    function computeTodayFocusMin() {
        const log = readD().focusLog || [];
        const t = today();
        return log.filter(function (l) { return l.date === t; }).reduce(function (s, l) { return s + l.minutes; }, 0);
    }

    function ensureFocusBar() {
        let bar = document.getElementById('focusIndicatorBar');
        if (bar && bar.dataset.v2) return bar;
        if (bar) bar.remove();
        bar = document.createElement('div');
        bar.id = 'focusIndicatorBar';
        bar.className = 'focus-indicator-bar';
        bar.dataset.v2 = '1';
        bar.innerHTML =
            '<span>🔒</span>' +
            '<span>FOCUS MODE</span>' +
            '<span class="fb-timer" id="fbTimer">00:00</span>' +
            '<span class="fb-sep">·</span>' +
            '<span class="fb-stat">Goal <b id="fbGoal">60</b>m</span>' +
            '<span class="fb-sep">·</span>' +
            '<span class="fb-stat">👀 <b id="fbDist">0</b></span>' +
            '<span class="fb-sep">·</span>' +
            '<span class="fb-stat">⚡ <b id="fbScore">100</b></span>' +
            '<button class="fb-icon-btn" id="fbGoalBtn" title="Change goal">⚙</button>' +
            '<button class="fb-end" id="fbEndBtn" type="button">End</button>';
        document.body.insertBefore(bar, document.body.firstChild);
        bar.querySelector('#fbEndBtn').addEventListener('click', function () {
            if (confirm('End this focus session?')) endFocusSession();
        });
        bar.querySelector('#fbGoalBtn').addEventListener('click', function () {
            const cur = getFocusGoal();
            const n = parseInt(prompt('Daily focus goal (minutes):', cur), 10);
            if (!isNaN(n) && n > 0) {
                const d = readD();
                d.focusGoalMin = Math.max(5, Math.min(480, n));
                writeD(d);
                const s = getFocusSession();
                if (s) { s.goalMin = d.focusGoalMin; setFocusSession(s); }
                tickFocusBar();
            }
        });
        return bar;
    }

    function tickFocusBar() {
        const s = getFocusSession();
        if (!s || !isFocusOn()) return;
        const elapsed = Math.floor((Date.now() - s.startTs) / 1000);
        const m = String(Math.floor(elapsed / 60)).padStart(2, '0');
        const sec = String(elapsed % 60).padStart(2, '0');
        const t = document.getElementById('fbTimer');
        if (t) t.textContent = m + ':' + sec;
        const g = document.getElementById('fbGoal');
        if (g) g.textContent = s.goalMin;
        const dd = document.getElementById('fbDist');
        if (dd) dd.textContent = s.distract;
        let score = 100 - (s.distract * 5);
        if (elapsed / 60 < 5) score = Math.min(score, 70);
        const sc = document.getElementById('fbScore');
        if (sc) sc.textContent = Math.max(0, score);
    }

    function paintFocusButton() {
        const btn = document.getElementById('focusToggle');
        if (!btn) return;
        const on = isFocusOn();
        btn.innerHTML = '<i class="ph ' + (on ? 'ph-lock' : 'ph-lock-open') + '" aria-hidden="true"></i> ' + (on ? 'Focus On' : 'Focus Off');
        btn.classList.toggle('active', on);
    }

    function setupFocusButton() {
        const btn = document.getElementById('focusToggle');
        if (!btn || btn.dataset.fbtHooked) return;
        btn.dataset.fbtHooked = '1';
        btn.addEventListener('click', function () {
            if (isFocusOn()) {
                endFocusSession();
                paintFocusButton();
            } else {
                document.body.classList.add('focus-mode');
                ensureFocusBar();
                startFocusSession();
                paintFocusButton();
            }
        });
    }

    document.addEventListener('visibilitychange', function () {
        if (!isFocusOn()) return;
        const s = getFocusSession();
        if (!s) return;
        if (document.hidden) {
            window.__focusHiddenAt = Date.now();
        } else {
            if (window.__focusHiddenAt && (Date.now() - window.__focusHiddenAt) > 3000) {
                const s2 = getFocusSession();
                if (s2) {
                    s2.distract = (s2.distract || 0) + 1;
                    setFocusSession(s2);
                    const bar = document.getElementById('focusIndicatorBar');
                    if (bar) { bar.classList.add('warning'); setTimeout(function () { bar.classList.remove('warning'); }, 2500); }
                }
            }
            window.__focusHiddenAt = 0;
        }
    });

    // ---------- BOOT ----------
    function boot() {
        setupBlockerButton();
        paintBlocker();
        document.addEventListener('click', interceptClick, true);
        interceptOpen();
        interceptSubmit();
        setupFocusButton();
        paintFocusButton();
        if (focusTick) clearInterval(focusTick);
        focusTick = setInterval(tickFocusBar, 1000);
        setInterval(function () {
            const d = readD();
            if (d.blockerStats && d.blockerStats.lastReset !== today()) {
                d.blockerStats.today = 0;
                d.blockerStats.lastReset = today();
                writeD(d);
                updateBannerCount();
            }
        }, 60000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();

    // Public API
    window.studyHubFocus = {
        start: function () { if (!isFocusOn()) document.getElementById('focusToggle').click(); },
        end: function () { if (isFocusOn()) { endFocusSession(); paintFocusButton(); } },
        isOn: isFocusOn,
        setGoal: function (min) { const d = readD(); d.focusGoalMin = Math.max(5, Math.min(480, min)); writeD(d); },
        getStreak: computeFocusStreak,
        getTodayMinutes: computeTodayFocusMin,
        log: function () { return readD().focusLog || []; }
    };
       window.studyHubBlocker = {
        isOn: isBlockerOn,
        // Blocker cannot be toggled off — this is a no-op.
        toggle: function () { /* locked */ },
        settings: openBlockerSettings,
        log: openBlockerLog,
        allowOnce: function (domain, min) {
            const d = readD();
            if (!d.blockerWhitelist) d.blockerWhitelist = {};
            d.blockerWhitelist[domain] = Date.now() + (min || 5) * 60000;
            writeD(d);
        },
        // Emergency session-only disable. Resets on next page reload.
        // Use only if the blocker is breaking something you truly need.
        emergencyDisable: function () {
            if (!confirm('Disable the blocker for THIS SESSION only? Reload the page to restore it.')) return;
            window.__blockerEmergencyOff = true;
            paintBlocker();
            if (typeof showToast === 'function') showToast('Blocker disabled for this session.', 'ok');
        }
    };
})();

// ================================================================
// STREAK DAILY REFRESH
// Recomputes the streak automatically:
//   • Every time the tab regains focus
//   • At local midnight while the tab is open
//   • Every 5 minutes as a safety net
// ================================================================
(function () {
    'use strict';

    function refreshStreaks() {
        // Habits page uses updateStreak via setupHabits' closure — but we can
        // recompute here directly and update every known element.
        try {
            var data = loadData();

            // ---- Longest ----
            var allDates = new Set();
            (data.habits || []).forEach(function (h) {
                (h.completedDates || []).forEach(function (d) { allDates.add(d); });
            });
            var sorted = Array.from(allDates).sort();
            var longest = data.longestStreak || 0;
            if (sorted.length > 0) {
                var run = 1;
                if (run > longest) longest = run;
                for (var i = 1; i < sorted.length; i++) {
                    var diff = (new Date(sorted[i]) - new Date(sorted[i - 1])) / 86400000;
                    if (diff === 1) { run++; if (run > longest) longest = run; }
                    else run = 1;
                }
            }
            if (longest > (data.longestStreak || 0)) {
                data.longestStreak = longest;
                saveData(data);
            }

            // ---- Current ----
            var todayStr = new Date().toISOString().slice(0, 10);
            var cur = new Date();
            if (!allDates.has(todayStr)) cur.setDate(cur.getDate() - 1);
            var current = 0;
            while (allDates.has(cur.toISOString().slice(0, 10))) {
                current++;
                cur.setDate(cur.getDate() - 1);
            }

            // ---- Update DOM ----
            var el;

            el = document.getElementById('streakDisplay');
            if (el) el.textContent = current;

            el = document.getElementById('currentStreakDisplay');
            if (el) el.textContent = current;

            el = document.getElementById('longestStreakDisplay');
            if (el) el.textContent = longest;

            el = document.getElementById('statStreak');
            if (el) el.textContent = longest;

        } catch (e) { /* silent */ }
    }

    // 1) Run once on load
    refreshStreaks();

    // 2) Run when the tab becomes visible again
    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) refreshStreaks();
    });

    // 3) Run when the window regains focus
    window.addEventListener('focus', refreshStreaks);

    // 4) Every 5 minutes as a safety net
    setInterval(refreshStreaks, 5 * 60 * 1000);

    // 5) At local midnight — schedule a one-shot
    (function scheduleMidnight() {
        var now = new Date();
        var midnight = new Date(now);
        midnight.setHours(24, 0, 0, 0);
        var ms = midnight - now;
        setTimeout(function () {
            refreshStreaks();
            scheduleMidnight();  // reschedule for the next midnight
        }, ms);
    })();

    // Expose for manual triggering from the console
    window.studyHubRefreshStreaks = refreshStreaks;
})();

/* ── Scroll Reveal + Stagger Animations ── */
(function() {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) return;

  // Add reveal class to major content sections
  const revealTargets = document.querySelectorAll('.glass-card, .stat-card, .tool-card, .overview-strip, .dash-header, .page-header');
  revealTargets.forEach(el => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(20px)';
    el.style.transition = 'opacity 0.6s cubic-bezier(0.16, 1, 0.3, 1), transform 0.6s cubic-bezier(0.16, 1, 0.3, 1)';
  });

  // Stagger children in grids
  const staggerTargets = document.querySelectorAll('.stats-grid, .tools-grid, .overview-strip, .priority-grid');
  staggerTargets.forEach(grid => {
    const children = grid.children;
    Array.from(children).forEach((child, i) => {
      child.style.opacity = '0';
      child.style.transform = 'translateY(16px)';
      child.style.transition = `opacity 0.5s cubic-bezier(0.16, 1, 0.3, 1) ${i * 0.06}s, transform 0.5s cubic-bezier(0.16, 1, 0.3, 1) ${i * 0.06}s`;
    });
  });

  // IntersectionObserver for reveals
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'translateY(0)';
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -40px 0px' });

  revealTargets.forEach(el => observer.observe(el));

  // Stagger observer
  const staggerObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const children = entry.target.children;
        Array.from(children).forEach(child => {
          child.style.opacity = '1';
          child.style.transform = 'translateY(0)';
        });
        staggerObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });

  staggerTargets.forEach(el => staggerObserver.observe(el));
})();


/* ================================================================
   GMAIL QUICK ACCESS — navbar pill beside "Sign out"
   Opens the browser's signed-in Google account inbox in a new tab.
   Styled with .focus-toggle so it matches Trash / Focus Off and
   follows the theme automatically. Runs on every page.
   ================================================================ */
(function () {
  'use strict';
  if (window.__GMAIL_BTN__) return;
  window.__GMAIL_BTN__ = true;

  var tries = 0;
  function inject() {
    if (document.getElementById('gmailBtn')) return true;   /* already injected */
    var nav = document.querySelector('.nav-right') || document.querySelector('.nav-container');
    if (!nav) return false;

    var a = document.createElement('a');
    a.id = 'gmailBtn';
    a.className = 'focus-toggle';
    a.href = 'https://mail.google.com/';
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = 'Open your Gmail inbox';
    a.innerHTML = '<i class="ph ph-google-logo" aria-hidden="true"></i> Gmail';

    var after = null;
    var els = nav.querySelectorAll('button, a');
    for (var i = 0; i < els.length; i++) {
      var sig = ((els[i].id || '') + ' ' + (els[i].textContent || '')).toLowerCase();
      if (/sign\s*out|signout|logout/.test(sig)) { after = els[i]; break; }
    }
    if (after && after.parentNode === nav) nav.insertBefore(a, after.nextSibling);
    else nav.appendChild(a);
    return true;
  }
  (function boot() {
    if (inject() || ++tries > 10) return;
    setTimeout(boot, 300);
  })();
})();
