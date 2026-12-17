/* =====================================================================
   ASO PREP — Mobile Quiz & Revision Engine (Acode + GitHub Pages Ready)
   Storage: localStorage (chapter-isolated progress, presets & backup)
   Data Source: window.CHAPTER_DATA (loaded from data.js)
   ===================================================================== */

(function () {
  "use strict";

  const STORAGE_KEY = "aso_prep_state_v1";
  const LETTERS = ["A", "B", "C", "D"];
  const REVIEW_DAYS = [1, 3, 7, 14, 30];
  const DIFF_LABELS = { E: "Easy", M: "Medium", H: "Hard" };

  /* -------------------- DOM & Formatting Helpers -------------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const p = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
  }

  function fmtDate(ts) {
    try {
      return new Date(ts).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
      });
    } catch {
      return "";
    }
  }

  function fmtMarks(n) {
    const val = Number(n || 0);
    return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/0$/, "");
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 2500);
  }

  function openModal(title, bodyHtml, buttons) {
    $("#modal-title").textContent = title;
    $("#modal-body").innerHTML = bodyHtml;
    const footer = $("#modal-footer");
    footer.innerHTML = "";
    const list = buttons && buttons.length ? buttons : [{ label: "Close", cls: "btn-navy" }];
    list.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn " + (b.cls || "btn-outline");
      btn.textContent = b.label;
      btn.addEventListener("click", () => {
        if (b.onClick) {
          const keepOpen = b.onClick();
          if (keepOpen === true) return;
        }
        closeModal();
      });
      footer.appendChild(btn);
    });
    $("#modal-overlay").classList.remove("hidden");
  }

  function closeModal() {
    $("#modal-overlay").classList.add("hidden");
  }

  /* -------------------- Chapter Data & Index -------------------- */
  const DATA = window.CHAPTER_DATA;
  const HAS_DATA = !!(DATA && Array.isArray(DATA.questions) && DATA.questions.length > 0);
  const QUESTIONS = HAS_DATA ? DATA.questions : [];
  const Q_MAP = {};
  const TOPIC_MAP = {};
  const SOURCES_SET = new Set();

  if (HAS_DATA) {
    QUESTIONS.forEach((q) => {
      if (!q || !q.id) return;
      Q_MAP[q.id] = q;
      const t = q.top || "General";
      if (!TOPIC_MAP[t]) TOPIC_MAP[t] = [];
      TOPIC_MAP[t].push(q);
      if (q.src) SOURCES_SET.add(q.src);
    });
  }

  const TOPICS = Object.keys(TOPIC_MAP);
  const SOURCES = Array.from(SOURCES_SET);
  const CH_ID = HAS_DATA ? String(DATA.chapter_id || "DEFAULT") : "NO-DATA";
  const CH_TITLE = HAS_DATA ? String(DATA.chapter_title || "Active Chapter") : "No Chapter Loaded";
  const CH_SUBJECT = HAS_DATA ? String(DATA.subject || "General") : "";
  const DEFAULT_POS = HAS_DATA && Number(DATA.default_marks) > 0 ? Number(DATA.default_marks) : 1;
  const DEFAULT_NEG = HAS_DATA && Number(DATA.default_negative) >= 0 ? Number(DATA.default_negative) : 0.25;

  /* -------------------- Persistent State -------------------- */
  const DEFAULT_STATE = () => ({
    version: 1,
    settings: {
      theme: "light",
      skipWelcome: false,
      posMarks: DEFAULT_POS,
      negMarks: DEFAULT_NEG
    },
    chapters: {}
  });

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return DEFAULT_STATE();
      const parsed = JSON.parse(raw);
      return Object.assign(DEFAULT_STATE(), parsed, {
        settings: Object.assign(DEFAULT_STATE().settings, parsed.settings || {}),
        chapters: parsed.chapters && typeof parsed.chapters === "object" ? parsed.chapters : {}
      });
    } catch {
      return DEFAULT_STATE();
    }
  }

  let state = loadState();

  function ensureChapter(chId = CH_ID) {
    if (!state.chapters[chId]) {
      state.chapters[chId] = {
        attempted: {},
        mistakes: {},
        bookmarks: [],
        history: [],
        presets: [],
        inProgress: null
      };
    }
    const c = state.chapters[chId];
    c.attempted = c.attempted || {};
    c.mistakes = c.mistakes || {};
    c.bookmarks = Array.isArray(c.bookmarks) ? c.bookmarks : [];
    c.history = Array.isArray(c.history) ? c.history : [];
    c.presets = Array.isArray(c.presets) ? c.presets : [];
    return c;
  }

  function ch() {
    return ensureChapter(CH_ID);
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      toast("Storage full — export backup & clear old history.");
    }
  }

  /* -------------------- Theme & UI View State -------------------- */
  let activeTab = "home";
  let browseTopic = null;
  let browseSearch = "";
  let browseDiff = "ALL";
  let topicSearch = "";
  let topicSrcFilter = "ALL";
  let reviseTab = "mistakes";
  let mistakeFilter = "all";
  let reviseTopic = "ALL";
  let reviseSearch = "";
  let quizSetup = {
    title: "Custom Practice",
    topics: [], // empty = all
    src: "ALL",
    diff: "ALL",
    count: 25,
    order: "random",
    mode: "exam", // exam | immediate
    timed: true,
    minutes: 20,
    negEnabled: true,
    posMarks: state.settings.posMarks,
    negMarks: state.settings.negMarks,
    shuffleQ: true,
    shuffleOpts: true
  };

  let activeQuiz = null;
  let timerHandle = null;
  let lastResult = null;
  let resultFilter = "all";

  function applyTheme() {
    const t = state.settings.theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    $("#icon-moon").classList.toggle("hidden", t === "dark");
    $("#icon-sun").classList.toggle("hidden", t !== "dark");
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t === "dark" ? "#0A1322" : "#101C32");
  }

  /* -------------------- Bookmarks & Stats -------------------- */
  function isBookmarked(id) {
    return ch().bookmarks.includes(id);
  }

  function toggleBookmark(id) {
    const c = ch();
    const idx = c.bookmarks.indexOf(id);
    if (idx === -1) {
      c.bookmarks.push(id);
      toast("Bookmarked");
    } else {
      c.bookmarks.splice(idx, 1);
      toast("Removed bookmark");
    }
    saveState();
    return idx === -1;
  }

  function getOverallStats() {
    const c = ch();
    let uniqueAttempted = 0;
    let totalTries = 0;
    let totalCorrect = 0;
    let totalWrong = 0;

    QUESTIONS.forEach((q) => {
      const a = c.attempted[q.id];
      if (a && a.tries > 0) {
        uniqueAttempted++;
        totalTries += a.tries;
        totalCorrect += a.correct || 0;
        totalWrong += a.wrong || 0;
      }
    });

    const acc = totalTries ? (totalCorrect / totalTries) * 100 : 0;
    const mistakeIds = Object.keys(c.mistakes).filter((id) => Q_MAP[id]);
    const pendingMistakes = mistakeIds.filter((id) => !c.mistakes[id].revised).length;
    const repeatedMistakes = mistakeIds.filter(
      (id) => !c.mistakes[id].revised && (c.mistakes[id].wrongCount || 0) >= 2
    ).length;

    return {
      total: QUESTIONS.length,
      uniqueAttempted,
      totalTries,
      totalCorrect,
      totalWrong,
      acc,
      tests: c.history.length,
      bookmarks: c.bookmarks.filter((id) => Q_MAP[id]).length,
      pendingMistakes,
      repeatedMistakes
    };
  }

  function getTopicStats(topicName) {
    const list = TOPIC_MAP[topicName] || [];
    const c = ch();
    let attempted = 0;
    let tries = 0;
    let correct = 0;
    list.forEach((q) => {
      const a = c.attempted[q.id];
      if (a && a.tries > 0) {
        attempted++;
        tries += a.tries;
        correct += a.correct || 0;
      }
    });
    return {
      total: list.length,
      attempted,
      tries,
      correct,
      acc: tries ? (correct / tries) * 100 : 0
    };
  }

  /* -------------------- Mistake Recording (Spaced Review) -------------------- */
  function recordAnswer(id, isCorrect, spentSec) {
    const c = ch();
    const now = Date.now();
    const prev = c.attempted[id] || { tries: 0, correct: 0, wrong: 0, lastResult: "", lastTime: 0, totalSec: 0 };
    prev.tries += 1;
    if (isCorrect) prev.correct += 1;
    else prev.wrong += 1;
    prev.lastResult = isCorrect ? "correct" : "wrong";
    prev.lastTime = now;
    prev.totalSec = (prev.totalSec || 0) + Math.max(0, Math.round(spentSec || 0));
    c.attempted[id] = prev;

    const existingM = c.mistakes[id];
    if (!isCorrect) {
      c.mistakes[id] = {
        wrongCount: (existingM ? existingM.wrongCount : 0) + 1,
        revised: false,
        stage: 0,
        lastWrongAt: now,
        nextReviewAt: now + REVIEW_DAYS[0] * 86400000
      };
    } else if (existingM && !existingM.revised) {
      const nextStage = Math.min((existingM.stage || 0) + 1, REVIEW_DAYS.length - 1);
      existingM.revised = true;
      existingM.stage = nextStage;
      existingM.lastRevisedAt = now;
      existingM.nextReviewAt = now + REVIEW_DAYS[nextStage] * 86400000;
    }
  }

  /* -------------------- Missing / Broken data.js Screen -------------------- */
  function renderMissingData() {
    $("#header-chapter-chip").textContent = "data.js error";
    $("#main-content").innerHTML = `
      <div class="card">
        <span class="badge badge-red">Data Not Loaded</span>
        <h2 style="margin:10px 0 6px;font-size:1.1rem;">Could not read <code>data.js</code></h2>
        <p class="muted small">
          Make sure <code>data.js</code> sits in the exact same folder as <code>index.html</code>
          and defines <code>window.CHAPTER_DATA</code> with a valid <code>questions</code> array.
        </p>
        <div class="explain-box">
          <strong>Common Acode fix:</strong> When pasting Batches 1–10 together, check that there is a
          <strong>comma (<code>,</code>)</strong> between every closing <code>}</code> and the next <code>{</code>
          (for example after <code>050</code>, <code>100</code>, <code>150</code>, …, <code>450</code>), and
          that the file ends with <code>] };</code>.
        </div>
        <button type="button" class="btn btn-gold btn-block mt-3" id="btn-reload-app">Reload Page</button>
      </div>
    `;
    const btn = $("#btn-reload-app");
    if (btn) btn.addEventListener("click", () => location.reload());
  }

  /* -------------------- Welcome Screen -------------------- */
  function populateWelcome() {
    $("#welcome-chapter-info").textContent = HAS_DATA
      ? `${CH_SUBJECT} — ${CH_TITLE}`
      : "No chapter data.js found yet";
    $("#welcome-q-count").textContent = QUESTIONS.length;
    $("#welcome-topic-count").textContent = TOPICS.length;
    $("#welcome-target-count").textContent = HAS_DATA ? (DATA.target_count || QUESTIONS.length) : 500;
    $("#chk-skip-welcome").checked = !!state.settings.skipWelcome;
  }

  function showWelcome() {
    populateWelcome();
    $("#welcome-screen").classList.remove("hidden");
  }

  function hideWelcome() {
    state.settings.skipWelcome = $("#chk-skip-welcome").checked;
    saveState();
    $("#welcome-screen").classList.add("hidden");
  }

  /* -------------------- Navigation Controller -------------------- */
  function setTab(tab) {
    if (activeQuiz) {
      pauseAndSaveQuiz();
    }
    activeTab = tab;
    browseTopic = null;
    lastResult = null;
    document.body.classList.remove("in-quiz");
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    render();
    window.scrollTo(0, 0);
  }

  function render() {
    if (!HAS_DATA) {
      renderMissingData();
      return;
    }
    $("#header-chapter-chip").textContent = `${CH_TITLE} (${QUESTIONS.length})`;

    if (activeQuiz) {
      document.body.classList.add("in-quiz");
      renderActiveQuiz();
      return;
    }
    document.body.classList.remove("in-quiz");

    if (lastResult) {
      renderResult();
      return;
    }

    if (activeTab === "home") renderHome();
    else if (activeTab === "topics") {
      if (browseTopic) renderTopicBrowse(browseTopic);
      else renderTopics();
    } else if (activeTab === "quiz") renderQuizBuilder();
    else if (activeTab === "revise") renderRevise();
    else if (activeTab === "more") renderMore();
  }

  /* -------------------- VIEW 1: HOME (DASHBOARD) -------------------- */
  function renderHome() {
    const s = getOverallStats();
    const c = ch();
    const pctDone = s.total ? Math.round((s.uniqueAttempted / s.total) * 100) : 0;
    const todayStr = new Date().toLocaleDateString("en-IN", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric"
    });

    // Weakest topics with >= 1 attempt
    const weakTopics = TOPICS
      .map((t) => Object.assign({ name: t }, getTopicStats(t)))
      .filter((t) => t.tries > 0)
      .sort((a, b) => a.acc - b.acc)
      .slice(0, 3);

    const resumeHtml = c.inProgress
      ? `
        <div class="resume-banner">
          <div>
            <strong>Interrupted Test Saved</strong>
            <span>${esc(c.inProgress.title)} • Q ${c.inProgress.curIdx + 1}/${c.inProgress.items.length}${c.inProgress.timed ? " • " + fmtTime(c.inProgress.remainingSec) + " left" : ""}</span>
          </div>
          <div class="btn-row" style="flex:0 0 auto;">
            <button type="button" class="btn btn-gold btn-sm" id="btn-resume-quiz">Resume</button>
            <button type="button" class="btn btn-outline btn-sm" id="btn-discard-quiz">✕</button>
          </div>
        </div>
      `
      : "";

    const recentHtml = c.history.length
      ? c.history.slice(0, 4).map((h) => `
          <div class="list-item" style="padding:11px 12px;">
            <div class="list-item-head">
              <div>
                <p class="list-item-title">${esc(h.title)}</p>
                <span class="xs muted">${fmtDate(h.at)} • ${h.correct}C / ${h.incorrect}W / ${h.skipped}S • ${fmtTime(h.totalSec)}</span>
              </div>
              <div style="text-align:right;">
                <strong class="num" style="color:var(--gold-text);font-size:0.95rem;">${fmtMarks(h.marks)}/${fmtMarks(h.maxMarks)}</strong>
                <div class="xs muted num">${Math.round(h.acc)}% acc</div>
              </div>
            </div>
          </div>
        `).join("")
      : `<div class="card empty-state"><strong>No tests completed yet</strong><span>Start a quick 25-question drill to begin tracking progress.</span></div>`;

    const weakHtml = weakTopics.length
      ? weakTopics.map((t) => {
          const cls = t.acc >= 75 ? "" : t.acc >= 50 ? "warn" : "red";
          return `
            <div class="bar-row">
              <div class="bar-label">
                <span>${esc(t.name)}</span>
                <span class="num muted">${Math.round(t.acc)}% (${t.correct}/${t.tries})</span>
              </div>
              <div class="progress-track"><div class="progress-fill ${cls}" style="width:${Math.max(4, Math.round(t.acc))}%"></div></div>
            </div>
          `;
        }).join("")
      : `<p class="small muted" style="margin:0;">Attempt questions to uncover your weakest topics automatically.</p>`;

    $("#main-content").innerHTML = `
      <div class="hero-card">
        <div class="hero-card-top">
          <div>
            <p class="hero-label">${esc(CH_SUBJECT)} • ${esc(CH_ID)}</p>
            <h1 class="hero-title">${esc(CH_TITLE)}</h1>
            <p class="hero-date">${esc(todayStr)}</p>
          </div>
          <span class="badge badge-navy num">${s.total} Qs</span>
        </div>
        <div class="progress-track mt-2">
          <div class="progress-fill gold" style="width:${pctDone}%"></div>
        </div>
        <div class="progress-meta">
          <span class="num">${s.uniqueAttempted} of ${s.total} unique questions attempted</span>
          <span class="num">${pctDone}%</span>
        </div>
      </div>

      ${resumeHtml}

      <div class="section-head"><h2>Quick Start</h2></div>
      <div class="action-grid">
        <button type="button" class="quick-btn primary" data-preset="opsc100">
          <strong>OPSC Paper I (100 Q)</strong>
          <span>90 min • +1 / −0.25 Exam Mode</span>
        </button>
        <button type="button" class="quick-btn" data-preset="daily25">
          <strong>Daily Drill (25 Q)</strong>
          <span>20 min mixed random set</span>
        </button>
        <button type="button" class="quick-btn" data-preset="hard30">
          <strong>Hard Challenge (30 Q)</strong>
          <span>Tricky &amp; analytical items</span>
        </button>
        <button type="button" class="quick-btn" data-preset="mistakes">
          <strong>Revise Mistakes (${s.pendingMistakes})</strong>
          <span>${s.repeatedMistakes ? s.repeatedMistakes + " repeated priority" : "Immediate review mode"}</span>
        </button>
      </div>

      <div class="section-head"><h2>Preparation Snapshot</h2></div>
      <div class="stat-grid">
        <div class="stat-tile"><strong class="num">${s.uniqueAttempted}</strong><span>Attempted</span></div>
        <div class="stat-tile green"><strong class="num">${s.totalTries ? Math.round(s.acc) + "%" : "—"}</strong><span>Accuracy (${s.totalTries})</span></div>
        <div class="stat-tile gold"><strong class="num">${s.tests}</strong><span>Tests Done</span></div>
        <div class="stat-tile"><strong class="num">${s.totalCorrect}</strong><span>Total Right</span></div>
        <div class="stat-tile red"><strong class="num">${s.pendingMistakes}</strong><span>Mistakes</span></div>
        <div class="stat-tile"><strong class="num">${s.bookmarks}</strong><span>Bookmarks</span></div>
      </div>

      <div class="section-head">
        <h2>Improvement Centre</h2>
        <button type="button" class="link-btn" data-goto="more">Full Analytics</button>
      </div>
      <div class="card">${weakHtml}</div>

      <div class="section-head">
        <h2>Recent Activity</h2>
        <button type="button" class="link-btn" data-goto="quiz">Custom Quiz</button>
      </div>
      ${recentHtml}
    `;

    // Wire Home events
    const rBtn = $("#btn-resume-quiz");
    if (rBtn) rBtn.addEventListener("click", resumeSavedQuiz);
    const dBtn = $("#btn-discard-quiz");
    if (dBtn) {
      dBtn.addEventListener("click", () => {
        openModal("Discard Saved Test?", "<p>Your current unfinished attempt will be removed.</p>", [
          { label: "Cancel", cls: "btn-outline" },
          {
            label: "Discard",
            cls: "btn-red",
            onClick: () => {
              ch().inProgress = null;
              saveState();
              renderHome();
            }
          }
        ]);
      });
    }
    $$("[data-preset]").forEach((btn) =>
      btn.addEventListener("click", () => launchPreset(btn.dataset.preset))
    );
    $$("[data-goto]").forEach((btn) =>
      btn.addEventListener("click", () => setTab(btn.dataset.goto))
    );
  }

  function launchPreset(key) {
    if (key === "opsc100") {
      startQuiz({
        title: "OPSC Paper I Mock (100 Q)",
        topics: [],
        src: "ALL",
        diff: "ALL",
        count: Math.min(100, QUESTIONS.length),
        order: "random",
        mode: "exam",
        timed: true,
        minutes: 90,
        negEnabled: true,
        posMarks: 1,
        negMarks: 0.25,
        shuffleQ: true,
        shuffleOpts: true
      });
    } else if (key === "daily25") {
      startQuiz({
        title: "Daily Practice (25 Q)",
        topics: [],
        src: "ALL",
        diff: "ALL",
        count: Math.min(25, QUESTIONS.length),
        order: "random",
        mode: "exam",
        timed: true,
        minutes: 20,
        negEnabled: true,
        posMarks: state.settings.posMarks,
        negMarks: state.settings.negMarks,
        shuffleQ: true,
        shuffleOpts: true
      });
    } else if (key === "hard30") {
      startQuiz({
        title: "Hard Challenge",
        topics: [],
        src: "ALL",
        diff: "H",
        count: 30,
        order: "random",
        mode: "immediate",
        timed: false,
        minutes: 30,
        negEnabled: false,
        posMarks: 1,
        negMarks: 0,
        shuffleQ: true,
        shuffleOpts: true
      });
    } else if (key === "mistakes") {
      const ids = Object.keys(ch().mistakes).filter((id) => Q_MAP[id] && !ch().mistakes[id].revised);
      if (!ids.length) {
        toast("No pending mistakes right now!");
        return;
      }
      startQuiz({
        title: "Mistake Revision",
        pool: "customIds",
        customIds: ids,
        order: "random",
        mode: "immediate",
        timed: false,
        negEnabled: false,
        posMarks: 1,
        negMarks: 0,
        shuffleQ: true,
        shuffleOpts: true
      });
    }
  }

  /* -------------------- VIEW 2: TOPICS -------------------- */
  function renderTopics() {
    const srcChips = ["ALL", ...SOURCES]
      .map((s) => `<button type="button" class="chip ${topicSrcFilter === s ? "active" : ""}" data-src-chip="${esc(s)}">${s === "ALL" ? "All Sources" : esc(s)}</button>`)
      .join("");

    $("#main-content").innerHTML = `
      <div class="field">
        <input id="topic-search-input" class="input" type="search" placeholder="Search topic name…" value="${esc(topicSearch)}">
      </div>
      <div class="chip-row mb-2">${srcChips}</div>
      <div id="topic-list-area"></div>
    `;

    const drawList = () => {
      const q = topicSearch.trim().toLowerCase();
      const filtered = TOPICS.filter((t) => {
        if (q && !t.toLowerCase().includes(q)) return false;
        if (topicSrcFilter !== "ALL") {
          return TOPIC_MAP[t].some((item) => item.src === topicSrcFilter);
        }
        return true;
      });

      const area = $("#topic-list-area");
      if (!filtered.length) {
        area.innerHTML = `<div class="card empty-state"><strong>No matching topics</strong><span>Try clearing the search or source filter.</span></div>`;
        return;
      }

      area.innerHTML = filtered.map((t) => {
        const st = getTopicStats(t);
        const pctCov = st.total ? Math.round((st.attempted / st.total) * 100) : 0;
        const barCls = st.tries === 0 ? "gold" : st.acc >= 75 ? "" : st.acc >= 50 ? "warn" : "red";
        return `
          <div class="list-item">
            <div class="list-item-head">
              <div>
                <p class="list-item-title">${esc(t)}</p>
                <span class="xs muted num">${st.total} Qs • ${st.attempted} tried${st.tries ? " • " + Math.round(st.acc) + "% acc (" + st.correct + "/" + st.tries + ")" : ""}</span>
              </div>
              <span class="badge ${st.acc >= 75 && st.tries ? "badge-green" : "badge-gold"} num">${pctCov}%</span>
            </div>
            <div class="progress-track mt-1" style="height:6px;">
              <div class="progress-fill ${barCls}" style="width:${pctCov}%"></div>
            </div>
            <div class="btn-row mt-2">
              <button type="button" class="btn btn-outline btn-sm" data-browse-topic="${esc(t)}">Read Q&amp;A</button>
              <button type="button" class="btn btn-navy btn-sm" data-quiz-topic="${esc(t)}">Practice Topic</button>
            </div>
          </div>
        `;
      }).join("");

      $$("[data-browse-topic]", area).forEach((b) =>
        b.addEventListener("click", () => {
          browseTopic = b.dataset.browseTopic;
          browseSearch = "";
          browseDiff = "ALL";
          render();
          window.scrollTo(0, 0);
        })
      );
      $$("[data-quiz-topic]", area).forEach((b) =>
        b.addEventListener("click", () => {
          const tName = b.dataset.quizTopic;
          const cnt = TOPIC_MAP[tName].length;
          startQuiz({
            title: tName,
            topics: [tName],
            src: topicSrcFilter,
            diff: "ALL",
            count: cnt,
            order: "random",
            mode: "immediate",
            timed: false,
            negEnabled: false,
            posMarks: state.settings.posMarks,
            negMarks: state.settings.negMarks,
            shuffleQ: true,
            shuffleOpts: true
          });
        })
      );
    };

    drawList();
    $("#topic-search-input").addEventListener("input", (e) => {
      topicSearch = e.target.value;
      drawList();
    });
    $$("[data-src-chip]").forEach((cBtn) =>
      cBtn.addEventListener("click", () => {
        topicSrcFilter = cBtn.dataset.srcChip;
        $$("[data-src-chip]").forEach((x) => x.classList.toggle("active", x === cBtn));
        drawList();
      })
    );
  }

  function renderTopicBrowse(topicName) {
    const items = TOPIC_MAP[topicName] || [];
    $("#main-content").innerHTML = `
      <div class="btn-row mb-2" style="align-items:center;">
        <button type="button" class="btn btn-outline btn-sm" id="btn-back-topics" style="flex:0 0 auto;">← Topics</button>
        <button type="button" class="btn btn-gold btn-sm" id="btn-start-topic-quiz">Quiz This Topic (${items.length})</button>
      </div>
      <h2 style="margin:4px 2px 10px;font-size:1.05rem;">${esc(topicName)}</h2>
      <div class="field">
        <input id="browse-search-input" class="input" type="search" placeholder="Search question text or ID…" value="${esc(browseSearch)}">
      </div>
      <div class="chip-row mb-2">
        ${["ALL", "E", "M", "H"].map((d) => `<button type="button" class="chip ${browseDiff === d ? "active" : ""}" data-bdiff="${d}">${d === "ALL" ? "All Levels" : DIFF_LABELS[d]}</button>`).join("")}
      </div>
      <div id="browse-list-area"></div>
    `;

    const drawItems = () => {
      const term = browseSearch.trim().toLowerCase();
      const filtered = items.filter((q) => {
        if (browseDiff !== "ALL" && q.diff !== browseDiff) return false;
        if (term) {
          const hay = (q.id + " " + q.q + " " + q.o.join(" ") + " " + q.e).toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      });
      const area = $("#browse-list-area");
      if (!filtered.length) {
        area.innerHTML = `<div class="card empty-state"><strong>No questions match</strong><span>Adjust search or difficulty filter.</span></div>`;
        return;
      }
      area.innerHTML = filtered.map((q) => {
        const bm = isBookmarked(q.id);
        return `
          <div class="q-browse-card">
            <div class="q-meta">
              <div class="q-tags">
                <span class="badge badge-navy num">${esc(q.id)}</span>
                <span class="badge badge-gold">${esc(DIFF_LABELS[q.diff] || q.diff)}</span>
                <span class="badge">${esc(q.src || "PRACTICE")}</span>
              </div>
              <button type="button" class="bm-btn ${bm ? "saved" : ""}" data-bm="${esc(q.id)}">${bm ? "★ Saved" : "☆ Save"}</button>
            </div>
            <p class="q-text">${esc(q.q)}</p>
            <div class="hidden" data-ans-box="${esc(q.id)}">
              ${q.o.map((opt, idx) => `<div class="opt-static ${idx === q.a ? "is-correct" : ""}"><strong>${LETTERS[idx]}.</strong><span>${esc(opt)}</span></div>`).join("")}
              <div class="explain-box"><strong>Explanation:</strong> ${esc(q.e)}</div>
            </div>
            <button type="button" class="btn btn-soft btn-sm btn-block mt-1" data-reveal="${esc(q.id)}">Show Answer &amp; Explanation</button>
          </div>
        `;
      }).join("");

      $$("[data-reveal]", area).forEach((btn) => {
        btn.addEventListener("click", () => {
          const box = $(`[data-ans-box="${CSS.escape(btn.dataset.reveal)}"]`, area);
          if (!box) return;
          const hidden = box.classList.toggle("hidden");
          btn.textContent = hidden ? "Show Answer & Explanation" : "Hide Answer";
        });
      });
      $$("[data-bm]", area).forEach((btn) => {
        btn.addEventListener("click", () => {
          const saved = toggleBookmark(btn.dataset.bm);
          btn.classList.toggle("saved", saved);
          btn.textContent = saved ? "★ Saved" : "☆ Save";
        });
      });
    };

    drawItems();
    $("#btn-back-topics").addEventListener("click", () => {
      browseTopic = null;
      render();
    });
    $("#btn-start-topic-quiz").addEventListener("click", () => {
      startQuiz({
        title: topicName,
        topics: [topicName],
        src: "ALL",
        diff: browseDiff,
        count: items.length,
        order: "random",
        mode: "immediate",
        timed: false,
        negEnabled: false,
        posMarks: state.settings.posMarks,
        negMarks: state.settings.negMarks,
        shuffleQ: true,
        shuffleOpts: true
      });
    });
    $("#browse-search-input").addEventListener("input", (e) => {
      browseSearch = e.target.value;
      drawItems();
    });
    $$("[data-bdiff]").forEach((btn) =>
      btn.addEventListener("click", () => {
        browseDiff = btn.dataset.bdiff;
        $$("[data-bdiff]").forEach((x) => x.classList.toggle("active", x === btn));
        drawItems();
      })
    );
  }

  /* -------------------- VIEW 3: CUSTOM QUIZ BUILDER -------------------- */
  function getEligibleQuestions(cfg) {
    return QUESTIONS.filter((q) => {
      if (cfg.topics && cfg.topics.length && !cfg.topics.includes(q.top)) return false;
      if (cfg.src && cfg.src !== "ALL" && q.src !== cfg.src) return false;
      if (cfg.diff && cfg.diff !== "ALL" && q.diff !== cfg.diff) return false;
      return true;
    });
  }

  function renderQuizBuilder() {
    const eligible = getEligibleQuestions(quizSetup).length;
    const savedPresets = ch().presets;

    const savedHtml = savedPresets.length
      ? `
        <div class="section-head"><h2>Saved Presets</h2></div>
        <div class="preset-strip mb-2">
          ${savedPresets.map((p, i) => `
            <div class="preset-card">
              <strong>${esc(p.title)}</strong>
              <span>${p.count} Qs • ${p.timed ? p.minutes + "m" : "Untimed"} • ${p.mode === "exam" ? "Exam" : "Learn"}</span>
              <div class="btn-row mt-2">
                <button type="button" class="btn btn-gold btn-sm" data-run-sp="${i}">Run</button>
                <button type="button" class="btn btn-outline btn-sm" data-del-sp="${i}" style="flex:0 0 auto;">✕</button>
              </div>
            </div>
          `).join("")}
        </div>
      `
      : "";

    const topicChips = TOPICS.map((t) => {
      const sel = quizSetup.topics.includes(t);
      return `<button type="button" class="chip ${sel ? "active" : ""}" data-qtopic="${esc(t)}">${esc(t)} (${TOPIC_MAP[t].length})</button>`;
    }).join("");

    $("#main-content").innerHTML = `
      <div class="section-head" style="margin-top:2px;"><h2>Quick Presets</h2></div>
      <div class="preset-strip mb-2">
        <button type="button" class="preset-card" data-preset="opsc100"><strong>OPSC Paper I</strong><span>100 Q • 90m • −0.25</span></button>
        <button type="button" class="preset-card" data-preset="daily25"><strong>Daily Drill</strong><span>25 Q • 20m • Mixed</span></button>
        <button type="button" class="preset-card" data-preset="hard30"><strong>Hard Set</strong><span>30 Q • Immediate</span></button>
        <button type="button" class="preset-card" data-preset="mistakes"><strong>Mistake Test</strong><span>Unrevised wrongs</span></button>
      </div>

      ${savedHtml}

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <h2 style="margin:0;font-size:1rem;">Custom Quiz Builder</h2>
          <span class="badge ${eligible > 0 ? "badge-green" : "badge-red"} num" id="qb-eligible">${eligible} available</span>
        </div>

        <div class="field">
          <div class="field-label"><span>Topics</span><button type="button" class="link-btn" id="btn-clear-topics" style="padding:0;font-size:0.74rem;">${quizSetup.topics.length ? "Reset to All" : "All selected"}</button></div>
          <div class="chip-wrap">${topicChips}</div>
        </div>

        <div class="field-row">
          <div class="field">
            <label class="field-label" for="qb-src">Source</label>
            <select id="qb-src" class="select">
              <option value="ALL">All Sources</option>
              ${SOURCES.map((s) => `<option value="${esc(s)}" ${quizSetup.src === s ? "selected" : ""}>${esc(s)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="qb-diff">Difficulty</label>
            <select id="qb-diff" class="select">
              <option value="ALL" ${quizSetup.diff === "ALL" ? "selected" : ""}>Mixed</option>
              <option value="E" ${quizSetup.diff === "E" ? "selected" : ""}>Easy</option>
              <option value="M" ${quizSetup.diff === "M" ? "selected" : ""}>Medium</option>
              <option value="H" ${quizSetup.diff === "H" ? "selected" : ""}>Hard</option>
            </select>
          </div>
        </div>

        <div class="field">
          <div class="field-label"><span>Question Count</span><span class="num" id="qb-count-lbl">${quizSetup.count} Qs</span></div>
          <input id="qb-count" class="input num" type="number" min="1" max="${QUESTIONS.length}" value="${quizSetup.count}">
          <div class="chip-row mt-1">
            ${[10, 25, 50, 100, 200, QUESTIONS.length].filter((v, i, a) => v <= QUESTIONS.length && a.indexOf(v) === i).map((v) =>
              `<button type="button" class="chip" data-qcnt="${v}">${v === QUESTIONS.length ? "All (" + v + ")" : v}</button>`
            ).join("")}
          </div>
        </div>

        <div class="field-row">
          <div class="field">
            <label class="field-label" for="qb-order">Selection</label>
            <select id="qb-order" class="select">
              <option value="random" ${quizSetup.order === "random" ? "selected" : ""}>Random</option>
              <option value="sequential" ${quizSetup.order === "sequential" ? "selected" : ""}>Sequential</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="qb-mode">Answer Reveal</label>
            <select id="qb-mode" class="select">
              <option value="exam" ${quizSetup.mode === "exam" ? "selected" : ""}>After Submit</option>
              <option value="immediate" ${quizSetup.mode === "immediate" ? "selected" : ""}>Immediate</option>
            </select>
          </div>
        </div>

        <div class="toggle-row">
          <div class="toggle-info"><strong>Countdown Timer</strong><span>Auto-submit when time hits 00:00</span></div>
          <label class="switch"><input type="checkbox" id="qb-timed" ${quizSetup.timed ? "checked" : ""}><span></span></label>
        </div>
        <div id="qb-min-wrap" class="field mt-1 ${quizSetup.timed ? "" : "hidden"}">
          <label class="field-label" for="qb-minutes">Minutes</label>
          <input id="qb-minutes" class="input num" type="number" min="1" max="300" value="${quizSetup.minutes}">
        </div>

        <div class="toggle-row">
          <div class="toggle-info"><strong>Negative Marking</strong><span>Deduct −${quizSetup.negMarks} per wrong answer</span></div>
          <label class="switch"><input type="checkbox" id="qb-neg" ${quizSetup.negEnabled ? "checked" : ""}><span></span></label>
        </div>
        <div id="qb-marks-wrap" class="field-row mt-1 ${quizSetup.negEnabled ? "" : "hidden"}">
          <div class="field">
            <label class="field-label" for="qb-pos">+ Marks</label>
            <input id="qb-pos" class="input num" type="number" step="0.25" min="0.25" value="${quizSetup.posMarks}">
          </div>
          <div class="field">
            <label class="field-label" for="qb-negval">− Deduct</label>
            <input id="qb-negval" class="input num" type="number" step="0.05" min="0" value="${quizSetup.negMarks}">
          </div>
        </div>

        <div class="toggle-row">
          <div class="toggle-info"><strong>Shuffle Options (A–D)</strong><span>Prevents memorising option letters</span></div>
          <label class="switch"><input type="checkbox" id="qb-shufopts" ${quizSetup.shuffleOpts ? "checked" : ""}><span></span></label>
        </div>

        <div class="btn-row mt-3">
          <button type="button" class="btn btn-outline" id="btn-save-preset">Save Preset</button>
          <button type="button" class="btn btn-gold" id="btn-start-custom" ${eligible === 0 ? "disabled" : ""}>Start Test</button>
        </div>
      </div>
    `;

    const refreshEligible = () => {
      const cnt = getEligibleQuestions(quizSetup).length;
      const badge = $("#qb-eligible");
      badge.textContent = `${cnt} available`;
      badge.className = `badge num ${cnt > 0 ? "badge-green" : "badge-red"}`;
      $("#btn-start-custom").disabled = cnt === 0;
    };

    $$("[data-preset]").forEach((b) => b.addEventListener("click", () => launchPreset(b.dataset.preset)));
    $$("[data-run-sp]").forEach((b) => b.addEventListener("click", () => startQuiz(Object.assign({}, savedPresets[Number(b.dataset.runSp)]))));
    $$("[data-del-sp]").forEach((b) =>
      b.addEventListener("click", () => {
        ch().presets.splice(Number(b.dataset.delSp), 1);
        saveState();
        toast("Preset deleted");
        renderQuizBuilder();
      })
    );

    $$("[data-qtopic]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const t = chip.dataset.qtopic;
        const i = quizSetup.topics.indexOf(t);
        if (i === -1) quizSetup.topics.push(t);
        else quizSetup.topics.splice(i, 1);
        chip.classList.toggle("active", i === -1);
        $("#btn-clear-topics").textContent = quizSetup.topics.length ? "Reset to All" : "All selected";
        refreshEligible();
      });
    });

    $("#btn-clear-topics").addEventListener("click", () => {
      quizSetup.topics = [];
      $$("[data-qtopic]").forEach((c) => c.classList.remove("active"));
      $("#btn-clear-topics").textContent = "All selected";
      refreshEligible();
    });

    $("#qb-src").addEventListener("change", (e) => { quizSetup.src = e.target.value; refreshEligible(); });
    $("#qb-diff").addEventListener("change", (e) => { quizSetup.diff = e.target.value; refreshEligible(); });
    $("#qb-count").addEventListener("input", (e) => {
      quizSetup.count = Math.max(1, parseInt(e.target.value, 10) || 1);
      $("#qb-count-lbl").textContent = `${quizSetup.count} Qs`;
    });
    $$("[data-qcnt]").forEach((b) =>
      b.addEventListener("click", () => {
        quizSetup.count = Number(b.dataset.qcnt);
        $("#qb-count").value = quizSetup.count;
        $("#qb-count-lbl").textContent = `${quizSetup.count} Qs`;
      })
    );
    $("#qb-order").addEventListener("change", (e) => {
      quizSetup.order = e.target.value;
      quizSetup.shuffleQ = e.target.value === "random";
    });
    $("#qb-mode").addEventListener("change", (e) => { quizSetup.mode = e.target.value; });
    $("#qb-timed").addEventListener("change", (e) => {
      quizSetup.timed = e.target.checked;
      $("#qb-min-wrap").classList.toggle("hidden", !quizSetup.timed);
    });
    $("#qb-minutes").addEventListener("input", (e) => {
      quizSetup.minutes = Math.max(1, parseInt(e.target.value, 10) || 10);
    });
    $("#qb-neg").addEventListener("change", (e) => {
      quizSetup.negEnabled = e.target.checked;
      $("#qb-marks-wrap").classList.toggle("hidden", !quizSetup.negEnabled);
    });
    $("#qb-pos").addEventListener("input", (e) => {
      quizSetup.posMarks = Math.max(0.25, parseFloat(e.target.value) || 1);
    });
    $("#qb-negval").addEventListener("input", (e) => {
      quizSetup.negMarks = Math.max(0, parseFloat(e.target.value) || 0);
    });
    $("#qb-shufopts").addEventListener("change", (e) => { quizSetup.shuffleOpts = e.target.checked; });

    $("#btn-save-preset").addEventListener("click", () => {
      openModal("Save Quiz Preset", `
        <div class="field">
          <label class="field-label" for="preset-name-inp">Preset Name</label>
          <input id="preset-name-inp" class="input" maxlength="40" placeholder="e.g., Writs &amp; FR Sprint">
        </div>
      `, [
        { label: "Cancel", cls: "btn-outline" },
        {
          label: "Save",
          cls: "btn-gold",
          onClick: () => {
            const name = ($("#preset-name-inp").value || "").trim();
            if (!name) {
              toast("Enter a preset name");
              return true;
            }
            ch().presets.push(JSON.parse(JSON.stringify(Object.assign({}, quizSetup, { title: name }))));
            saveState();
            toast("Preset saved");
            renderQuizBuilder();
          }
        }
      ]);
    });

    $("#btn-start-custom").addEventListener("click", () => {
      const title = quizSetup.topics.length === 1
        ? quizSetup.topics[0]
        : quizSetup.topics.length > 1
          ? `Custom (${quizSetup.topics.length} Topics)`
          : "Custom Practice";
      startQuiz(Object.assign({}, quizSetup, { title }));
    });
  }

  /* -------------------- SHARED QUIZ ENGINE -------------------- */
  function startQuiz(cfg) {
    let pool = [];
    if (cfg.pool === "customIds" && Array.isArray(cfg.customIds)) {
      pool = cfg.customIds.map((id) => Q_MAP[id]).filter(Boolean);
    } else {
      pool = getEligibleQuestions(cfg);
    }

    if (!pool.length) {
      toast("No questions match those filters.");
      return;
    }

    const reqCount = cfg.count || pool.length;
    if (cfg.order !== "sequential") pool = shuffle(pool);
    const chosen = pool.slice(0, Math.min(reqCount, pool.length));

    if (reqCount > pool.length && cfg.pool !== "customIds") {
      toast(`Only ${pool.length} matching questions available — capped cleanly.`);
    }

    const totalSec = cfg.timed ? Math.max(60, (cfg.minutes || 20) * 60) : 0;

    activeQuiz = {
      title: cfg.title || "Practice Quiz",
      mode: cfg.mode === "immediate" ? "immediate" : "exam",
      timed: !!cfg.timed,
      remainingSec: totalSec,
      elapsedSec: 0,
      posMarks: Number(cfg.posMarks) > 0 ? Number(cfg.posMarks) : 1,
      negMarks: cfg.negEnabled ? Math.max(0, Number(cfg.negMarks || 0)) : 0,
      shuffleOpts: !!cfg.shuffleOpts,
      items: chosen.map((q) => ({
        id: q.id,
        optOrder: cfg.shuffleOpts ? shuffle([0, 1, 2, 3]) : [0, 1, 2, 3]
      })),
      responses: {}, // idx -> origOptIndex (0..3)
      visited: { 0: true },
      marked: {},
      checked: {}, // immediate mode lock
      qTime: {}, // idx -> seconds
      curIdx: 0,
      startedAt: Date.now()
    };

    lastResult = null;
    persistActiveQuiz();
    startTimer();
    render();
    window.scrollTo(0, 0);
  }

  function resumeSavedQuiz() {
    const saved = ch().inProgress;
    if (!saved || !Array.isArray(saved.items) || !saved.items.length) {
      ch().inProgress = null;
      saveState();
      renderHome();
      return;
    }
    // Filter out any IDs missing after a chapter swap
    const valid = saved.items.every((it) => !!Q_MAP[it.id]);
    if (!valid) {
      ch().inProgress = null;
      saveState();
      toast("Saved test belongs to a different chapter file.");
      renderHome();
      return;
    }
    activeQuiz = saved;
    lastResult = null;
    startTimer();
    render();
    window.scrollTo(0, 0);
  }

  function persistActiveQuiz() {
    if (!activeQuiz) return;
    ch().inProgress = activeQuiz;
    saveState();
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function startTimer() {
    stopTimer();
    let tickCount = 0;
    timerHandle = setInterval(() => {
      if (!activeQuiz) {
        stopTimer();
        return;
      }
      activeQuiz.elapsedSec += 1;
      activeQuiz.qTime[activeQuiz.curIdx] = (activeQuiz.qTime[activeQuiz.curIdx] || 0) + 1;

      if (activeQuiz.timed) {
        activeQuiz.remainingSec = Math.max(0, activeQuiz.remainingSec - 1);
        const pill = $("#quiz-timer");
        if (pill) {
          pill.textContent = fmtTime(activeQuiz.remainingSec);
          pill.classList.toggle("warn", activeQuiz.remainingSec <= 300 && activeQuiz.remainingSec > 60);
          pill.classList.toggle("danger", activeQuiz.remainingSec <= 60);
        }
        if (activeQuiz.remainingSec <= 0) {
          stopTimer();
          toast("Time is up! Submitting test…");
          finalizeQuiz();
          return;
        }
      } else {
        const pill = $("#quiz-timer");
        if (pill) pill.textContent = fmtTime(activeQuiz.elapsedSec);
      }

      tickCount++;
      if (tickCount % 10 === 0) persistActiveQuiz();
    }, 1000);
  }

  function pauseAndSaveQuiz() {
    stopTimer();
    persistActiveQuiz();
    activeQuiz = null;
    toast("Test saved — resume anytime from Home.");
  }

  function renderActiveQuiz() {
    const qz = activeQuiz;
    const item = qz.items[qz.curIdx];
    const q = Q_MAP[item.id];
    const total = qz.items.length;
    const sel = qz.responses[qz.curIdx];
    const isChecked = qz.mode === "immediate" && !!qz.checked[qz.curIdx];
    const isMarked = !!qz.marked[qz.curIdx];
    const bm = isBookmarked(q.id);
    const timerVal = qz.timed ? fmtTime(qz.remainingSec) : fmtTime(qz.elapsedSec);
    const timerCls = qz.timed
      ? (qz.remainingSec <= 60 ? "danger" : qz.remainingSec <= 300 ? "warn" : "")
      : "";
    const pct = Math.round(((qz.curIdx + 1) / total) * 100);

    const optionsHtml = item.optOrder.map((origIdx, pos) => {
      let cls = "";
      if (isChecked) {
        if (origIdx === q.a) cls = "correct";
        else if (origIdx === sel && origIdx !== q.a) cls = "wrong";
      } else if (sel === origIdx) {
        cls = "selected";
      }
      return `
        <button type="button" class="option-btn ${cls}" data-orig-idx="${origIdx}" ${isChecked ? "disabled" : ""}>
          <span class="opt-key">${LETTERS[pos]}</span>
          <span class="opt-val">${esc(q.o[origIdx])}</span>
        </button>
      `;
    }).join("");

    const explainHtml = isChecked
      ? `
        <div class="explain-box mt-2">
          <strong style="color:${sel === q.a ? "var(--green)" : "var(--red)"};">
            ${sel === q.a ? "Correct!" : "Incorrect — Right answer: " + esc(q.o[q.a])}
          </strong>
          <div class="mt-1">${esc(q.e)}</div>
        </div>
      `
      : "";

    $("#main-content").innerHTML = `
      <header class="quiz-header">
        <div class="quiz-header-row">
          <button type="button" id="btn-quiz-exit" class="icon-btn" aria-label="Pause and exit" title="Save &amp; Exit" style="width:34px;height:34px;">←</button>
          <div class="quiz-title-wrap" style="flex:1;">
            <p class="quiz-title">${esc(qz.title)}</p>
            <div class="quiz-subtitle num">Q ${qz.curIdx + 1}/${total} • +${qz.posMarks}${qz.negMarks ? " / −" + qz.negMarks : " / No neg"}</div>
          </div>
          <span id="quiz-timer" class="timer-pill num ${timerCls}">${timerVal}</span>
          <button type="button" id="btn-open-palette" class="icon-btn" aria-label="Open question palette" title="Palette" style="width:34px;height:34px;">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/>
              <rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>
            </svg>
          </button>
        </div>
        <div class="quiz-progress-bar"><div class="quiz-progress-fill" style="width:${pct}%"></div></div>
      </header>

      <div class="quiz-body">
        <div class="quiz-q-card">
          <div class="q-meta">
            <div class="q-tags">
              <span class="quiz-q-num num">Question ${qz.curIdx + 1}</span>
              <span class="badge badge-gold">${esc(DIFF_LABELS[q.diff] || q.diff)}</span>
              <span class="badge">${esc(q.src || "PRACTICE")}</span>
            </div>
            <button type="button" id="btn-quiz-bm" class="bm-btn ${bm ? "saved" : ""}">${bm ? "★ Saved" : "☆ Save"}</button>
          </div>
          <div class="xs muted mb-1">${esc(q.top)} • ${esc(q.id)}</div>
          <p class="quiz-q-text">${esc(q.q)}</p>
          <div>${optionsHtml}</div>
          ${explainHtml}
          <div class="quiz-util-row">
            <button type="button" class="btn btn-outline" id="btn-quiz-clear" ${isChecked ? "disabled" : ""}>Clear</button>
            <button type="button" class="btn ${isMarked ? "btn-navy" : "btn-outline"}" id="btn-quiz-mark">${isMarked ? "Marked ★" : "Mark Review"}</button>
            <button type="button" class="btn btn-soft" id="btn-quiz-submit-top">Submit</button>
          </div>
        </div>
      </div>

      <div class="quiz-dock">
        <button type="button" class="btn btn-outline" id="btn-quiz-prev" ${qz.curIdx === 0 ? "disabled" : ""}>Prev</button>
        <button type="button" class="btn btn-soft" id="btn-quiz-palette-dock">Grid (${Object.keys(qz.responses).length})</button>
        <button type="button" class="btn btn-gold" id="btn-quiz-next">${qz.curIdx === total - 1 ? "Finish" : "Next →"}</button>
      </div>
    `;

    // Wire Quiz Controls
    $("#btn-quiz-exit").addEventListener("click", () => {
      pauseAndSaveQuiz();
      render();
      window.scrollTo(0, 0);
    });
    $("#btn-open-palette").addEventListener("click", openPalette);
    $("#btn-quiz-palette-dock").addEventListener("click", openPalette);
    $("#btn-quiz-bm").addEventListener("click", () => {
      const saved = toggleBookmark(q.id);
      const b = $("#btn-quiz-bm");
      b.classList.toggle("saved", saved);
      b.textContent = saved ? "★ Saved" : "☆ Save";
    });
    $("#btn-quiz-clear").addEventListener("click", () => {
      delete qz.responses[qz.curIdx];
      persistActiveQuiz();
      renderActiveQuiz();
    });
    $("#btn-quiz-mark").addEventListener("click", () => {
      if (qz.marked[qz.curIdx]) delete qz.marked[qz.curIdx];
      else qz.marked[qz.curIdx] = true;
      persistActiveQuiz();
      renderActiveQuiz();
    });
    $("#btn-quiz-submit-top").addEventListener("click", confirmSubmitQuiz);
    $("#btn-quiz-prev").addEventListener("click", () => goToQuestion(qz.curIdx - 1));
    $("#btn-quiz-next").addEventListener("click", () => {
      if (qz.curIdx === total - 1) confirmSubmitQuiz();
      else goToQuestion(qz.curIdx + 1);
    });

    $$(".option-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (isChecked) return;
        const origIdx = Number(btn.dataset.origIdx);
        qz.responses[qz.curIdx] = origIdx;
        if (qz.mode === "immediate") {
          qz.checked[qz.curIdx] = true;
        }
        persistActiveQuiz();
        renderActiveQuiz();
      });
    });
  }

  function goToQuestion(idx) {
    if (!activeQuiz) return;
    const total = activeQuiz.items.length;
    if (idx < 0 || idx >= total) return;
    activeQuiz.curIdx = idx;
    activeQuiz.visited[idx] = true;
    persistActiveQuiz();
    renderActiveQuiz();
    window.scrollTo(0, 0);
  }

  function openPalette() {
    if (!activeQuiz) return;
    const qz = activeQuiz;
    const ansCount = Object.keys(qz.responses).length;
    const mkCount = Object.keys(qz.marked).length;
    $("#palette-summary").textContent = `${ansCount} answered · ${mkCount} marked · ${qz.items.length - ansCount} left`;

    const grid = $("#palette-grid");
    grid.innerHTML = qz.items.map((_, i) => {
      const hasAns = qz.responses[i] !== undefined;
      const isMk = !!qz.marked[i];
      const isVis = !!qz.visited[i];
      let cls = "";
      if (hasAns && isMk) cls = "am";
      else if (isMk) cls = "mk";
      else if (hasAns) cls = "ans";
      else if (isVis) cls = "vu";
      if (i === qz.curIdx) cls += " cur";
      return `<button type="button" class="p-cell ${cls}" data-jump="${i}">${i + 1}</button>`;
    }).join("");

    $$("[data-jump]", grid).forEach((b) => {
      b.addEventListener("click", () => {
        $("#palette-backdrop").classList.add("hidden");
        goToQuestion(Number(b.dataset.jump));
      });
    });

    $("#palette-backdrop").classList.remove("hidden");
  }

  function confirmSubmitQuiz() {
    if (!activeQuiz) return;
    const total = activeQuiz.items.length;
    const answered = Object.keys(activeQuiz.responses).length;
    const marked = Object.keys(activeQuiz.marked).length;
    const skipped = total - answered;

    openModal("Submit Test?", `
      <div class="stat-grid" style="margin-bottom:8px;">
        <div class="stat-tile green"><strong class="num">${answered}</strong><span>Answered</span></div>
        <div class="stat-tile"><strong class="num">${skipped}</strong><span>Skipped</span></div>
        <div class="stat-tile gold"><strong class="num">${marked}</strong><span>Marked</span></div>
      </div>
      <p class="small muted" style="margin:0;">Once submitted, scores and mistakes are logged permanently to this chapter's progress.</p>
    `, [
      { label: "Keep Going", cls: "btn-outline" },
      { label: "Submit Now", cls: "btn-gold", onClick: () => finalizeQuiz() }
    ]);
  }

  function finalizeQuiz() {
    const qz = activeQuiz;
    if (!qz) return;
    stopTimer();

    let correct = 0;
    let incorrect = 0;
    let skipped = 0;
    const topicPerf = {};
    const details = [];

    qz.items.forEach((it, idx) => {
      const q = Q_MAP[it.id];
      const sel = qz.responses[idx];
      const top = q.top || "General";
      if (!topicPerf[top]) topicPerf[top] = { total: 0, correct: 0, incorrect: 0, skipped: 0 };
      topicPerf[top].total++;

      let status = "skipped";
      if (sel === undefined) {
        skipped++;
        topicPerf[top].skipped++;
      } else if (sel === q.a) {
        correct++;
        topicPerf[top].correct++;
        status = "correct";
        recordAnswer(q.id, true, qz.qTime[idx] || 0);
      } else {
        incorrect++;
        topicPerf[top].incorrect++;
        status = "incorrect";
        recordAnswer(q.id, false, qz.qTime[idx] || 0);
      }

      details.push({
        id: q.id,
        sel: sel === undefined ? null : sel,
        status,
        marked: !!qz.marked[idx],
        sec: qz.qTime[idx] || 0
      });
    });

    const attempted = correct + incorrect;
    const marks = +(correct * qz.posMarks - incorrect * qz.negMarks).toFixed(2);
    const maxMarks = +(qz.items.length * qz.posMarks).toFixed(2);
    const acc = attempted ? (correct / attempted) * 100 : 0;
    const pctScore = maxMarks > 0 ? (Math.max(0, marks) / maxMarks) * 100 : 0;

    const summary = {
      id: "TST-" + Date.now(),
      title: qz.title,
      at: Date.now(),
      total: qz.items.length,
      correct,
      incorrect,
      skipped,
      marks,
      maxMarks,
      posMarks: qz.posMarks,
      negMarks: qz.negMarks,
      acc,
      pctScore,
      totalSec: qz.elapsedSec,
      avgSec: qz.items.length ? Math.round(qz.elapsedSec / qz.items.length) : 0
    };

    const c = ch();
    c.inProgress = null;
    c.history.unshift(summary);
    if (c.history.length > 50) c.history = c.history.slice(0, 50);
    saveState();

    lastResult = { summary, topicPerf, details };
    resultFilter = "all";
    activeQuiz = null;
    render();
    window.scrollTo(0, 0);
  }

  /* -------------------- VIEW: RESULT ANALYSIS -------------------- */
  function renderResult() {
    const r = lastResult;
    const s = r.summary;
    const pctRaw = s.maxMarks > 0 ? (s.marks / s.maxMarks) * 100 : 0;
    const qPass = (t) => (pctRaw >= t ? "pass" : "fail");

    const topicRows = Object.keys(r.topicPerf).map((t) => {
      const tp = r.topicPerf[t];
      const att = tp.correct + tp.incorrect;
      const ac = att ? Math.round((tp.correct / att) * 100) : 0;
      const cls = att === 0 ? "gold" : ac >= 75 ? "" : ac >= 50 ? "warn" : "red";
      return `
        <div class="bar-row">
          <div class="bar-label">
            <span>${esc(t)}</span>
            <span class="num muted">${tp.correct}/${tp.total} (${att ? ac + "% acc" : "skipped"})</span>
          </div>
          <div class="progress-track"><div class="progress-fill ${cls}" style="width:${tp.total ? Math.round((tp.correct / tp.total) * 100) : 0}%"></div></div>
        </div>
      `;
    }).join("");

    const filteredDetails = r.details.filter((d) => {
      if (resultFilter === "all") return true;
      if (resultFilter === "marked") return d.marked;
      return d.status === resultFilter;
    });

    const wrongIds = r.details.filter((d) => d.status === "incorrect").map((d) => d.id);
    const allIds = r.details.map((d) => d.id);

    $("#main-content").innerHTML = `
      <div class="score-hero">
        <p class="hero-label">${esc(s.title)} • Completed</p>
        <div class="score-big num">${fmtMarks(s.marks)} / ${fmtMarks(s.maxMarks)}</div>
        <div class="score-sub num">+${fmtMarks(s.correct * s.posMarks)} gained &nbsp;·&nbsp; −${fmtMarks(s.incorrect * s.negMarks)} penalty &nbsp;·&nbsp; ${Math.round(s.acc)}% accuracy</div>
        <div class="qual-row">
          <span class="qual-pill ${qPass(35)}">UR/SEBC 35%</span>
          <span class="qual-pill ${qPass(30)}">SC/ST 30%</span>
          <span class="qual-pill ${qPass(28)}">PwD 28%</span>
        </div>
      </div>

      <div class="stat-grid">
        <div class="stat-tile green"><strong class="num">${s.correct}</strong><span>Correct</span></div>
        <div class="stat-tile red"><strong class="num">${s.incorrect}</strong><span>Wrong</span></div>
        <div class="stat-tile"><strong class="num">${s.skipped}</strong><span>Skipped</span></div>
        <div class="stat-tile gold"><strong class="num">${fmtTime(s.totalSec)}</strong><span>Time Taken</span></div>
        <div class="stat-tile"><strong class="num">${s.avgSec}s</strong><span>Avg / Q</span></div>
        <div class="stat-tile"><strong class="num">${Math.round(pctRaw)}%</strong><span>Net Score</span></div>
      </div>

      <div class="btn-row mb-2">
        <button type="button" class="btn btn-outline btn-sm" id="btn-res-home">Home</button>
        <button type="button" class="btn btn-soft btn-sm" id="btn-res-retake">Retake All</button>
        ${wrongIds.length ? `<button type="button" class="btn btn-gold btn-sm" id="btn-res-retry-wrong">Retry Wrong (${wrongIds.length})</button>` : ""}
      </div>

      <div class="card">
        <h2 style="margin:0 0 10px;font-size:0.95rem;">Topic Breakdown</h2>
        ${topicRows}
      </div>

      <div class="section-head"><h2>Question Review</h2></div>
      <div class="chip-row mb-2">
        ${[
          ["all", `All (${r.details.length})`],
          ["incorrect", `Wrong (${s.incorrect})`],
          ["correct", `Right (${s.correct})`],
          ["skipped", `Skipped (${s.skipped})`],
          ["marked", `Marked (${r.details.filter((d) => d.marked).length})`]
        ].map(([k, lbl]) => `<button type="button" class="chip ${resultFilter === k ? "active" : ""}" data-rfilt="${k}">${lbl}</button>`).join("")}
      </div>

      <div>
        ${filteredDetails.length ? filteredDetails.map((d) => {
          const q = Q_MAP[d.id];
          const bm = isBookmarked(q.id);
          const badgeCls = d.status === "correct" ? "badge-green" : d.status === "incorrect" ? "badge-red" : "";
          return `
            <div class="q-browse-card">
              <div class="q-meta">
                <div class="q-tags">
                  <span class="badge ${badgeCls}">${esc(d.status)}</span>
                  <span class="badge badge-navy num">${esc(q.id)}</span>
                  <span class="xs muted num">${d.sec}s</span>
                </div>
                <button type="button" class="bm-btn ${bm ? "saved" : ""}" data-rbm="${esc(q.id)}">${bm ? "★ Saved" : "☆ Save"}</button>
              </div>
              <p class="q-text">${esc(q.q)}</p>
              ${q.o.map((opt, idx) => {
                let oc = "";
                if (idx === q.a) oc = "is-correct";
                else if (idx === d.sel && d.sel !== q.a) oc = "is-wrong";
                return `<div class="opt-static ${oc}"><strong>${LETTERS[idx]}.</strong><span>${esc(opt)}</span></div>`;
              }).join("")}
              <div class="explain-box"><strong>Explanation:</strong> ${esc(q.e)}</div>
            </div>
          `;
        }).join("") : `<div class="card empty-state"><strong>No questions in this filter</strong></div>`}
      </div>
    `;

    $("#btn-res-home").addEventListener("click", () => setTab("home"));
    $("#btn-res-retake").addEventListener("click", () => {
      startQuiz({
        title: s.title + " (Retake)",
        pool: "customIds",
        customIds: allIds,
        order: "sequential",
        mode: "exam",
        timed: false,
        negEnabled: s.negMarks > 0,
        posMarks: s.posMarks,
        negMarks: s.negMarks,
        shuffleOpts: true
      });
    });
    const rw = $("#btn-res-retry-wrong");
    if (rw) {
      rw.addEventListener("click", () => {
        startQuiz({
          title: "Retry Wrong Answers",
          pool: "customIds",
          customIds: wrongIds,
          order: "random",
          mode: "immediate",
          timed: false,
          negEnabled: false,
          posMarks: 1,
          negMarks: 0,
          shuffleOpts: true
        });
      });
    }
    $$("[data-rfilt]").forEach((b) =>
      b.addEventListener("click", () => {
        resultFilter = b.dataset.rfilt;
        renderResult();
      })
    );
    $$("[data-rbm]").forEach((b) =>
      b.addEventListener("click", () => {
        const saved = toggleBookmark(b.dataset.rbm);
        b.classList.toggle("saved", saved);
        b.textContent = saved ? "★ Saved" : "☆ Save";
      })
    );
  }

  /* -------------------- VIEW 4: REVISE (MISTAKES + BOOKMARKS) -------------------- */
  function renderRevise() {
    const c = ch();
    const now = Date.now();
    const allM = Object.keys(c.mistakes).filter((id) => Q_MAP[id]);
    const bmIds = c.bookmarks.filter((id) => Q_MAP[id]);

    const mCounts = {
      all: allM.length,
      new: allM.filter((id) => !c.mistakes[id].revised && c.mistakes[id].wrongCount === 1).length,
      repeated: allM.filter((id) => !c.mistakes[id].revised && c.mistakes[id].wrongCount >= 2).length,
      due: allM.filter((id) => !c.mistakes[id].revised && now >= (c.mistakes[id].nextReviewAt || 0)).length,
      revised: allM.filter((id) => !!c.mistakes[id].revised).length
    };

    const topicOptions = `<option value="ALL">All Topics</option>` +
      TOPICS.map((t) => `<option value="${esc(t)}" ${reviseTopic === t ? "selected" : ""}>${esc(t)}</option>`).join("");

    $("#main-content").innerHTML = `
      <div class="seg">
        <button type="button" class="${reviseTab === "mistakes" ? "active" : ""}" data-rtab="mistakes">Mistakes (${allM.length})</button>
        <button type="button" class="${reviseTab === "bookmarks" ? "active" : ""}" data-rtab="bookmarks">Bookmarks (${bmIds.length})</button>
      </div>

      ${reviseTab === "mistakes" ? `
        <div class="chip-row mb-2">
          <button type="button" class="chip ${mistakeFilter === "all" ? "active" : ""}" data-mf="all">All (${mCounts.all})</button>
          <button type="button" class="chip ${mistakeFilter === "repeated" ? "active" : ""}" data-mf="repeated">Repeated (${mCounts.repeated})</button>
          <button type="button" class="chip ${mistakeFilter === "new" ? "active" : ""}" data-mf="new">New (${mCounts.new})</button>
          <button type="button" class="chip ${mistakeFilter === "due" ? "active" : ""}" data-mf="due">Due (${mCounts.due})</button>
          <button type="button" class="chip ${mistakeFilter === "revised" ? "active" : ""}" data-mf="revised">Revised (${mCounts.revised})</button>
        </div>
      ` : ""}

      <div class="field-row mb-2">
        <select id="rev-topic-sel" class="select">${topicOptions}</select>
        <input id="rev-search-inp" class="input" type="search" placeholder="Search…" value="${esc(reviseSearch)}">
      </div>

      <button type="button" class="btn btn-gold btn-block mb-2" id="btn-rev-practice">Practice Filtered Set</button>
      <div id="rev-list-area"></div>
    `;

    let currentFilteredIds = [];

    const drawReviseList = () => {
      const term = reviseSearch.trim().toLowerCase();
      let poolIds = reviseTab === "mistakes" ? allM : bmIds;

      if (reviseTab === "mistakes") {
        poolIds = poolIds.filter((id) => {
          const m = c.mistakes[id];
          if (mistakeFilter === "new") return !m.revised && m.wrongCount === 1;
          if (mistakeFilter === "repeated") return !m.revised && m.wrongCount >= 2;
          if (mistakeFilter === "due") return !m.revised && Date.now() >= (m.nextReviewAt || 0);
          if (mistakeFilter === "revised") return !!m.revised;
          return true;
        });
      }

      poolIds = poolIds.filter((id) => {
        const q = Q_MAP[id];
        if (reviseTopic !== "ALL" && q.top !== reviseTopic) return false;
        if (term) {
          const hay = (q.id + " " + q.q + " " + q.top).toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      });

      currentFilteredIds = poolIds;
      const pBtn = $("#btn-rev-practice");
      pBtn.disabled = !poolIds.length;
      pBtn.textContent = `Practice Filtered Set (${poolIds.length})`;

      const area = $("#rev-list-area");
      if (!poolIds.length) {
        area.innerHTML = `<div class="card empty-state"><strong>Nothing here yet</strong><span>${reviseTab === "mistakes" ? "Wrong answers from any test are collected here automatically." : "Tap ☆ Save on any question to build your bookmark collection."}</span></div>`;
        return;
      }

      area.innerHTML = poolIds.map((id) => {
        const q = Q_MAP[id];
        const m = c.mistakes[id];
        const statusBadge = reviseTab === "mistakes" && m
          ? (m.revised
              ? `<span class="badge badge-green">Revised</span>`
              : m.wrongCount >= 2
                ? `<span class="badge badge-red">Wrong ×${m.wrongCount}</span>`
                : `<span class="badge badge-warn">Wrong ×1</span>`)
          : `<span class="badge badge-gold">Saved</span>`;

        return `
          <div class="q-browse-card">
            <div class="q-meta">
              <div class="q-tags">
                ${statusBadge}
                <span class="badge badge-navy num">${esc(q.id)}</span>
                <span class="xs muted">${esc(q.top)}</span>
              </div>
              <button type="button" class="link-btn" data-rev-act="${esc(id)}" style="font-size:0.74rem;padding:2px 4px;">
                ${reviseTab === "mistakes" ? (m && m.revised ? "Remove" : "Mark Revised") : "Remove"}
              </button>
            </div>
            <p class="q-text">${esc(q.q)}</p>
            <div class="hidden" data-rev-ans="${esc(id)}">
              ${q.o.map((opt, idx) => `<div class="opt-static ${idx === q.a ? "is-correct" : ""}"><strong>${LETTERS[idx]}.</strong><span>${esc(opt)}</span></div>`).join("")}
              <div class="explain-box"><strong>Explanation:</strong> ${esc(q.e)}</div>
            </div>
            <button type="button" class="btn btn-soft btn-sm btn-block mt-1" data-rev-peek="${esc(id)}">Reveal Answer</button>
          </div>
        `;
      }).join("");

      $$("[data-rev-peek]", area).forEach((b) =>
        b.addEventListener("click", () => {
          const box = $(`[data-rev-ans="${CSS.escape(b.dataset.revPeek)}"]`, area);
          const hid = box.classList.toggle("hidden");
          b.textContent = hid ? "Reveal Answer" : "Hide Answer";
        })
      );

      $$("[data-rev-act]", area).forEach((b) =>
        b.addEventListener("click", () => {
          const id = b.dataset.revAct;
          if (reviseTab === "bookmarks") {
            c.bookmarks = c.bookmarks.filter((x) => x !== id);
            toast("Removed from bookmarks");
          } else {
            const m = c.mistakes[id];
            if (m && !m.revised) {
              m.revised = true;
              m.lastRevisedAt = Date.now();
              m.nextReviewAt = Date.now() + REVIEW_DAYS[1] * 86400000;
              toast("Marked revised");
            } else {
              delete c.mistakes[id];
              toast("Removed from Mistake Notebook");
            }
          }
          saveState();
          renderRevise();
        })
      );
    };

    drawReviseList();

    $$("[data-rtab]").forEach((b) =>
      b.addEventListener("click", () => {
        reviseTab = b.dataset.rtab;
        renderRevise();
      })
    );
    $$("[data-mf]").forEach((b) =>
      b.addEventListener("click", () => {
        mistakeFilter = b.dataset.mf;
        $$("[data-mf]").forEach((x) => x.classList.toggle("active", x === b));
        drawReviseList();
      })
    );
    $("#rev-topic-sel").addEventListener("change", (e) => { reviseTopic = e.target.value; drawReviseList(); });
    $("#rev-search-inp").addEventListener("input", (e) => { reviseSearch = e.target.value; drawReviseList(); });
    $("#btn-rev-practice").addEventListener("click", () => {
      if (!currentFilteredIds.length) return;
      startQuiz({
        title: reviseTab === "mistakes" ? "Mistake Revision" : "Bookmark Revision",
        pool: "customIds",
        customIds: currentFilteredIds,
        order: "random",
        mode: "immediate",
        timed: false,
        negEnabled: false,
        posMarks: 1,
        negMarks: 0,
        shuffleOpts: true
      });
    });
  }

  /* -------------------- VIEW 5: MORE (ANALYTICS, HISTORY, BACKUP) -------------------- */
  function renderMore() {
    const s = getOverallStats();
    const c = ch();

    // Difficulty breakdown
    const diffStats = ["E", "M", "H"].map((d) => {
      const list = QUESTIONS.filter((q) => q.diff === d);
      let tries = 0, cor = 0;
      list.forEach((q) => {
        const a = c.attempted[q.id];
        if (a) { tries += a.tries; cor += a.correct; }
      });
      return { d, label: DIFF_LABELS[d], total: list.length, tries, cor, acc: tries ? Math.round((cor / tries) * 100) : 0 };
    });

    // Recent tests trend bars (oldest -> newest)
    const trend = c.history.slice(0, 8).reverse();
    const trendHtml = trend.length
      ? `
        <div class="spark-bars">
          ${trend.map((h) => {
            const pct = Math.max(4, Math.min(100, Math.round(h.pctScore || 0)));
            return `
              <div class="spark-col" title="${esc(h.title)}: ${pct}%">
                <span class="spark-val num">${pct}%</span>
                <div class="spark-bar" style="height:${Math.round(pct * 0.62)}px;"></div>
              </div>
            `;
          }).join("")}
        </div>
        <p class="xs muted mt-1" style="margin-bottom:0;">Net score % across your last ${trend.length} completed test(s)</p>
      `
      : `<p class="small muted" style="margin:0;">Complete tests to display your score trend chart.</p>`;

    const historyHtml = c.history.length
      ? c.history.slice(0, 12).map((h, idx) => `
          <div class="list-item" style="padding:10px 12px;">
            <div class="list-item-head">
              <div>
                <p class="list-item-title">${esc(h.title)}</p>
                <span class="xs muted num">${fmtDate(h.at)} • ${h.correct}C / ${h.incorrect}W / ${h.skipped}S • Avg ${h.avgSec}s/Q</span>
              </div>
              <div style="text-align:right;">
                <strong class="num" style="color:var(--gold-text);">${fmtMarks(h.marks)}/${fmtMarks(h.maxMarks)}</strong>
                <div><button type="button" class="link-btn" data-del-hist="${idx}" style="font-size:0.7rem;color:var(--red);padding:0;">Delete</button></div>
              </div>
            </div>
          </div>
        `).join("")
      : `<p class="small muted" style="margin:0;">No exam history saved for ${esc(CH_ID)} yet.</p>`;

    const allChIds = Object.keys(state.chapters);

    $("#main-content").innerHTML = `
      <div class="section-head" style="margin-top:2px;"><h2>Score Trend</h2></div>
      <div class="card">${trendHtml}</div>

      <div class="section-head"><h2>Difficulty Accuracy</h2></div>
      <div class="card">
        ${diffStats.map((ds) => `
          <div class="bar-row">
            <div class="bar-label">
              <span>${ds.label} (${ds.total} Qs)</span>
              <span class="num muted">${ds.tries ? ds.acc + "% (" + ds.cor + "/" + ds.tries + ")" : "Not tried"}</span>
            </div>
            <div class="progress-track"><div class="progress-fill ${ds.acc >= 75 ? "" : ds.acc >= 50 ? "warn" : "red"}" style="width:${ds.acc}%"></div></div>
          </div>
        `).join("")}
      </div>

      <div class="section-head"><h2>Topic Analytics</h2></div>
      <div class="card" style="padding:10px 12px;">
        <table class="qa-table">
          <thead><tr><th>Topic</th><th>Tried</th><th>Acc</th></tr></thead>
          <tbody>
            ${TOPICS.map((t) => {
              const st = getTopicStats(t);
              return `<tr><td>${esc(t)}</td><td class="num">${st.attempted}/${st.total}</td><td class="num">${st.tries ? Math.round(st.acc) + "%" : "—"}</td></tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>

      <div class="section-head"><h2>Exam History (${c.history.length})</h2></div>
      ${historyHtml}

      <div class="section-head"><h2>Data, QA &amp; Backup</h2></div>
      <div class="card">
        <p class="xs muted" style="margin:0 0 10px;">
          Active bank: <strong>${esc(CH_ID)}</strong> (${s.total} Qs) · Saved chapters in browser: <strong>${allChIds.length}</strong>.
          Replacing <code>data.js</code> with a new chapter keeps old chapter stats safely stored here.
        </p>
        <div class="btn-row mb-2">
          <button type="button" class="btn btn-navy btn-sm" id="btn-run-qa">Verify data.js QA</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-export-backup">Export Backup</button>
        </div>
        <div class="btn-row mb-2">
          <label class="btn btn-soft btn-sm" style="margin:0;cursor:pointer;">
            Import Backup
            <input type="file" id="inp-import-backup" accept=".json,application/json" hidden>
          </label>
          <button type="button" class="btn btn-outline btn-sm" id="btn-reset-ch" style="color:var(--red);">Reset Chapter</button>
        </div>
      </div>

      <div class="section-head"><h2>Settings &amp; Swap Guide</h2></div>
      <div class="card">
        <div class="toggle-row">
          <div class="toggle-info"><strong>Dark Academic Mode</strong><span>Midnight Navy surface with Antique Gold accent</span></div>
          <label class="switch"><input type="checkbox" id="set-dark" ${state.settings.theme === "dark" ? "checked" : ""}><span></span></label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info"><strong>Skip Welcome Screen</strong><span>Open straight to Dashboard on launch</span></div>
          <label class="switch"><input type="checkbox" id="set-skip" ${state.settings.skipWelcome ? "checked" : ""}><span></span></label>
        </div>
        <div class="explain-box mt-2">
          <strong>Switching chapters in Acode:</strong> Rename your current <code>data.js</code> (e.g., <code>ch01-polity.js</code>) to keep a copy, drop the new chapter in as <code>data.js</code>, and push via Acode's GitHub plugin.
        </div>
      </div>
    `;

    $$("[data-del-hist]").forEach((b) =>
      b.addEventListener("click", () => {
        c.history.splice(Number(b.dataset.delHist), 1);
        saveState();
        toast("History entry deleted");
        renderMore();
      })
    );
    $("#btn-run-qa").addEventListener("click", openQAModal);
    $("#btn-export-backup").addEventListener("click", exportBackup);
    $("#inp-import-backup").addEventListener("change", handleImportBackup);
    $("#btn-reset-ch").addEventListener("click", () => {
      openModal(`Reset ${CH_ID}?`, `<p>This clears all attempts, mistakes, bookmarks, presets, and history for <strong>${esc(CH_TITLE)}</strong>. Other chapters stay untouched.</p>`, [
        { label: "Cancel", cls: "btn-outline" },
        {
          label: "Reset Chapter",
          cls: "btn-red",
          onClick: () => {
            delete state.chapters[CH_ID];
            ensureChapter(CH_ID);
            saveState();
            toast("Chapter progress reset");
            renderMore();
          }
        }
      ]);
    });
    $("#set-dark").addEventListener("change", (e) => {
      state.settings.theme = e.target.checked ? "dark" : "light";
      saveState();
      applyTheme();
    });
    $("#set-skip").addEventListener("change", (e) => {
      state.settings.skipWelcome = e.target.checked;
      saveState();
    });
  }

  /* -------------------- QA Health Check & Backup -------------------- */
  function openQAModal() {
    const seenIds = new Set();
    const dupIds = [];
    const seenText = new Set();
    const dupText = [];
    const badItems = [];
    const diffCount = { E: 0, M: 0, H: 0, Other: 0 };
    const srcCount = {};

    QUESTIONS.forEach((q, idx) => {
      const issues = [];
      if (!q.id) issues.push("missing id");
      else if (seenIds.has(q.id)) dupIds.push(q.id);
      else seenIds.add(q.id);

      const norm = String(q.q || "").trim().toLowerCase().replace(/\s+/g, " ");
      if (!norm) issues.push("empty question");
      else if (seenText.has(norm)) dupText.push(q.id || "row " + (idx + 1));
      else seenText.add(norm);

      if (!Array.isArray(q.o) || q.o.length !== 4 || q.o.some((x) => !String(x || "").trim())) {
        issues.push("invalid options");
      }
      if (![0, 1, 2, 3].includes(q.a)) issues.push("invalid answer index");
      if (!String(q.e || "").trim()) issues.push("missing explanation");

      if (issues.length) badItems.push(`${q.id || "idx " + idx}: ${issues.join(", ")}`);
      if (diffCount[q.diff] !== undefined) diffCount[q.diff]++;
      else diffCount.Other++;
      srcCount[q.src || "UNSET"] = (srcCount[q.src || "UNSET"] || 0) + 1;
    });

    const ok = dupIds.length === 0 && badItems.length === 0;
    const html = `
      <p style="margin:0 0 8px;">
        <span class="badge ${ok ? "badge-green" : "badge-red"}">${ok ? "HEALTHY" : "ISSUES FOUND"}</span>
        <strong class="num" style="margin-left:6px;">${QUESTIONS.length} / ${DATA.target_count || QUESTIONS.length} Qs</strong>
      </p>
      <table class="qa-table">
        <tr><td>Duplicate IDs</td><td class="num">${dupIds.length}</td></tr>
        <tr><td>Duplicate question text</td><td class="num">${dupText.length}</td></tr>
        <tr><td>Malformed items</td><td class="num">${badItems.length}</td></tr>
        <tr><td>Easy / Medium / Hard</td><td class="num">${diffCount.E} / ${diffCount.M} / ${diffCount.H}</td></tr>
        <tr><td>Sources</td><td class="num">${Object.keys(srcCount).map((k) => `${esc(k)}: ${srcCount[k]}`).join(", ")}</td></tr>
      </table>
      ${badItems.length ? `<div class="explain-box mt-2"><strong>Fix these:</strong><br>${badItems.slice(0, 8).map(esc).join("<br>")}</div>` : ""}
      ${dupText.length ? `<p class="xs muted mt-2">Possible repeated wording IDs: ${dupText.slice(0, 8).map(esc).join(", ")}</p>` : ""}
    `;
    openModal("data.js QA Report", html, [{ label: "Done", cls: "btn-navy" }]);
  }

  function exportBackup() {
    const json = JSON.stringify(state, null, 2);
    const fname = `aso-prep-backup-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("Backup downloaded");
    } catch {
      openModal("Copy Backup JSON", `<textarea class="textarea" rows="10" readonly>${esc(json)}</textarea>`, [{ label: "Close", cls: "btn-navy" }]);
    }
  }

  function handleImportBackup(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        if (!parsed || typeof parsed !== "object" || !parsed.chapters) {
          toast("Invalid backup file format");
          return;
        }
        const chCount = Object.keys(parsed.chapters).length;
        openModal("Restore Backup?", `<p>Found <strong>${chCount}</strong> chapter record(s). Merge missing chapters or replace your current saved progress?</p>`, [
          { label: "Cancel", cls: "btn-outline" },
          {
            label: "Merge",
            cls: "btn-soft",
            onClick: () => {
              Object.keys(parsed.chapters).forEach((k) => {
                if (!state.chapters[k]) state.chapters[k] = parsed.chapters[k];
              });
              saveState();
              toast("Merged missing chapters");
              renderMore();
            }
          },
          {
            label: "Replace All",
            cls: "btn-gold",
            onClick: () => {
              state = Object.assign(DEFAULT_STATE(), parsed);
              ensureChapter(CH_ID);
              saveState();
              applyTheme();
              toast("Backup restored");
              renderMore();
            }
          }
        ]);
      } catch {
        toast("Could not parse JSON backup");
      }
    };
    reader.readAsText(file);
  }

  /* -------------------- Bootstrap & Global Listeners -------------------- */
  function init() {
    applyTheme();
    ensureChapter(CH_ID);

    // Theme & Welcome controls
    $("#btn-theme-toggle").addEventListener("click", () => {
      state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
      saveState();
      applyTheme();
      if (activeTab === "more" && !activeQuiz && !lastResult) renderMore();
    });
    $("#btn-open-welcome").addEventListener("click", showWelcome);
    $("#btn-enter-portal").addEventListener("click", hideWelcome);

    // Bottom Navigation
    $$(".nav-item").forEach((btn) =>
      btn.addEventListener("click", () => setTab(btn.dataset.tab))
    );

    // Palette sheet close & submit
    $("#btn-close-palette").addEventListener("click", () => $("#palette-backdrop").classList.add("hidden"));
    $("#palette-backdrop").addEventListener("click", (e) => {
      if (e.target.id === "palette-backdrop") $("#palette-backdrop").classList.add("hidden");
    });
    $("#btn-palette-submit").addEventListener("click", () => {
      $("#palette-backdrop").classList.add("hidden");
      confirmSubmitQuiz();
    });

    // Modal close
    $("#btn-modal-close").addEventListener("click", closeModal);
    $("#modal-overlay").addEventListener("click", (e) => {
      if (e.target.id === "modal-overlay") closeModal();
    });

    // Persist running quiz when switching apps or locking phone
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && activeQuiz) persistActiveQuiz();
    });
    window.addEventListener("beforeunload", () => {
      if (activeQuiz) persistActiveQuiz();
    });

    // Render app + optionally show Welcome portal
    render();
    if (!state.settings.skipWelcome && HAS_DATA) {
      showWelcome();
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
