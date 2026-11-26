import seed from './data/seed.json';
import './styles.css';

// ============================================================
// NEXUS CONFIGURATION
// ============================================================

const KEY = 'nexus-studio-v1';

const TIMER_PRESETS = [
  { value: 10, label: '10 Minutes' },
  { value: 15, label: '15 Minutes' },
  { value: 30, label: '30 Minutes' },
  { value: 45, label: '45 Minutes' },
  { value: 60, label: '1 Hour' },
  { value: 90, label: '1 Hour 30 Minutes' }
];

const MIN_TIMER_MINUTES = 1;
const MAX_TIMER_MINUTES = 240;

const fresh = () => ({
  schemaVersion: 1,
  subjects: seed.subjects,
  questions: seed.questions,
  attempts: {},
  flags: [],
  theme: 'dark',
  timerMinutes: 30
});

// ============================================================
// LOAD LEARNER DATA
// Shared subjects and questions always come from seed.json.
// Browser storage contains learner progress and preferences only.
// ============================================================

let data;
let restoredTimer = null;

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');

  data = {
    ...fresh(),
    attempts: saved.attempts || {},
    flags: saved.flags || [],
    theme: saved.theme === 'light' ? 'light' : 'dark',
    timerMinutes: Number(saved.timerMinutes) || 30
  };

  restoredTimer = saved.timer || null;

} catch (error) {
  console.warn('Could not restore learner data:', error);
  data = fresh();
}

// ============================================================
// APPLICATION STATE
// ============================================================

let state = {
  page: 'dashboard',

  subjectId: 'python',

  questionIndex: 0,

  selected: null,
  checked: false,

  filters: {
    topic: 'all',
    difficulty: 'all',
    status: 'all',
    search: ''
  },

  shuffle: false,
  shuffleOrder: [],

  focus: false,

  timerSettingsOpen: false,
  timerInterval: null,

  resetDialog: null,

  timer: {
    durationSeconds: 1800,
    remainingSeconds: 1800,
    running: false,
    endAt: null
  }
};

// Restore previously configured timer.

if (
  restoredTimer &&
  Number.isFinite(Number(restoredTimer.durationSeconds))
) {
  const duration = Math.max(
    MIN_TIMER_MINUTES * 60,
    Math.min(
      MAX_TIMER_MINUTES * 60,
      Number(restoredTimer.durationSeconds)
    )
  );

  const savedEndAt = Number(restoredTimer.endAt) || null;

  const expired = Boolean(
    restoredTimer.running &&
    savedEndAt &&
    savedEndAt <= Date.now()
  );

  const restoredRemaining = Number(
    restoredTimer.remainingSeconds
  );

  state.timer = {
    durationSeconds: duration,

    remainingSeconds: expired
      ? 0
      : Math.max(
          0,
          Math.min(
            duration,
            Number.isFinite(restoredRemaining)
              ? restoredRemaining
              : duration
          )
        ),

    running: Boolean(
      restoredTimer.running &&
      savedEndAt &&
      savedEndAt > Date.now()
    ),

    endAt: expired ? null : savedEndAt
  };

} else {

  state.timer.durationSeconds = Math.max(
    MIN_TIMER_MINUTES * 60,
    Math.min(
      MAX_TIMER_MINUTES * 60,
      (Number(data.timerMinutes) || 30) * 60
    )
  );

  state.timer.remainingSeconds =
    state.timer.durationSeconds;
}

// ============================================================
// COMMON HELPERS
// ============================================================

const $ = (selector) => document.querySelector(selector);

const esc = (value = '') =>
  String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);

function save() {
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify({
        schemaVersion: 2,
        attempts: data.attempts,
        flags: data.flags,
        theme: data.theme,
        timerMinutes: data.timerMinutes,
        timer: state.timer
      })
    );
  } catch (error) {
    console.error('Could not save learner progress:', error);
  }
}

function subject() {
  return (
    data.subjects.find(s => s.id === state.subjectId) ||
    data.subjects[0]
  );
}

function qs() {
  return data.questions.filter(
    q => q.subjectId === state.subjectId
  );
}

function qsFor(subjectId) {
  return data.questions.filter(
    q => q.subjectId === subjectId
  );
}

function status(q) {
  if (data.flags.includes(q.id) && !data.attempts[q.id]) {
    return 'unanswered';
  }

  if (!data.attempts[q.id]) {
    return 'unanswered';
  }

  return data.attempts[q.id].correct
    ? 'correct'
    : 'incorrect';
}

// ============================================================
// TIMER DURATION DROPDOWN
// ============================================================

function durationFieldMarkup(
  selectId,
  customId,
  currentMinutes
) {
  const numericMinutes = Number(currentMinutes);

  const isPreset = TIMER_PRESETS.some(
    option => option.value === numericMinutes
  );

  const selectedValue = isPreset
    ? String(numericMinutes)
    : 'custom';

  const options = TIMER_PRESETS.map(option => `
    <option
      value="${option.value}"
      ${selectedValue === String(option.value) ? 'selected' : ''}
    >
      ${option.label}
    </option>
  `).join('');

  const customValue = isPreset
    ? 30
    : Math.max(
        MIN_TIMER_MINUTES,
        Math.min(MAX_TIMER_MINUTES, numericMinutes || 30)
      );

  return `
    <div class="timer-duration-group">

      <label class="timer-input-label">

        Select duration

        <select id="${selectId}">
          ${options}

          <option
            value="custom"
            ${selectedValue === 'custom' ? 'selected' : ''}
          >
            Custom Duration
          </option>

        </select>

      </label>

      <label
        class="timer-input-label custom-duration-field"
        id="${customId}Wrap"
        ${isPreset ? 'hidden' : ''}
      >

        Custom time (minutes)

        <input
          type="number"
          id="${customId}"
          min="${MIN_TIMER_MINUTES}"
          max="${MAX_TIMER_MINUTES}"
          step="1"
          value="${customValue}"
          placeholder="Enter minutes"
        />

        <span class="timer-field-help">
          Enter between 1 and 240 minutes.
        </span>

      </label>

    </div>
  `;
}

function getSelectedDuration(selectId, customId) {
  const selected = document.getElementById(selectId)?.value;

  if (!selected) {
    return null;
  }

  const minutes = selected === 'custom'
    ? Number(document.getElementById(customId)?.value)
    : Number(selected);

  if (
    !Number.isInteger(minutes) ||
    minutes < MIN_TIMER_MINUTES ||
    minutes > MAX_TIMER_MINUTES
  ) {
    return null;
  }

  return minutes;
}

function bindDurationSelector(selectId, customId) {
  const select = document.getElementById(selectId);

  const customWrapper = document.getElementById(
    `${customId}Wrap`
  );

  const customInput = document.getElementById(customId);

  if (!select || !customWrapper) {
    return;
  }

  select.addEventListener('change', () => {
    const isCustom = select.value === 'custom';

    customWrapper.hidden = !isCustom;

    if (isCustom) {
      customInput?.focus();
      customInput?.select();
    }
  });
}

// ============================================================
// QUESTION FILTERING
// ============================================================

function filtered() {
  let list = qs().filter(q => {

    const statusMatch =
      state.filters.status === 'all' ||
      (
        state.filters.status === 'flagged'
          ? data.flags.includes(q.id)
          : status(q) === state.filters.status
      );

    const searchText = `
      ${q.question}
      ${q.code || ''}
      ${(q.options || []).join(' ')}
      ${q.topic}
      ${q.id}
    `.toLowerCase();

    const searchMatch =
      !state.filters.search ||
      searchText.includes(state.filters.search.toLowerCase());

    return (
      (state.filters.topic === 'all' ||
        q.topic === state.filters.topic) &&

      (state.filters.difficulty === 'all' ||
        q.difficulty === state.filters.difficulty) &&

      statusMatch &&
      searchMatch
    );
  });

  if (state.shuffle) {
    const present = new Set(list.map(q => q.id));

    const stable = state.shuffleOrder.filter(
      id => present.has(id)
    );

    const known = new Set(stable);

    list
      .filter(q => !known.has(q.id))
      .forEach(q => stable.push(q.id));

    state.shuffleOrder = stable;

    const position = new Map(
      stable.map((id, index) => [id, index])
    );

    list.sort(
      (a, b) => position.get(a.id) - position.get(b.id)
    );
  }

  return list;
}

function shuffleIds(items) {
  const ids = items.map(q => q.id);

  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [ids[i], ids[j]] = [ids[j], ids[i]];
  }

  state.shuffleOrder = ids;
}

// ============================================================
// QUESTION STATE
// ============================================================

function loadQuestionState(q) {
  const attempt = q
    ? data.attempts[q.id]
    : null;

  state.selected =
    attempt && Number.isInteger(attempt.selected)
      ? attempt.selected
      : null;

  state.checked = Boolean(attempt);
}

// ============================================================
// DASHBOARD STATISTICS
// ============================================================

function stat() {
  const attempts = data.questions.filter(
    q => data.attempts[q.id]
  );

  const correct = attempts.filter(
    q => data.attempts[q.id].correct
  ).length;

  return {
    total: data.questions.length,
    attempted: attempts.length,
    correct,
    accuracy: attempts.length
      ? Math.round(correct / attempts.length * 100)
      : 0
  };
}

// ============================================================
// ICONS
// ============================================================

function icon(name) {
  const paths = {
    grid: '▦',
    dashboard: '▦',
    layers: '◫',
    practice: '⌁',
    mock: '▤',
    bookmark: '◇',
    analytics: '▥',
    settings: '⚙',
    search: '⌕',
    bell: '♧',
    sun: '☼',
    moon: '◐',
    plus: '+',
    clock: '◷',
    shuffle: '⤨',
    flag: '⚑',
    chevron: '›',
    play: '▶',
    pause: 'Ⅱ',
    focus: '⛶',
    home: '⌂'
  };

  return paths[name] || '•';
}

// ============================================================
// TIMER UTILITIES
// ============================================================

function timerRemaining() {
  if (state.timer.running && state.timer.endAt) {
    return Math.max(
      0,
      Math.ceil(
        (state.timer.endAt - Date.now()) / 1000
      )
    );
  }

  return Math.max(
    0,
    state.timer.remainingSeconds || 0
  );
}

function fmt(seconds) {
  const total = Math.max(0, Math.floor(seconds));

  const hours = Math.floor(total / 3600);

  const minutes = Math.floor(
    (total % 3600) / 60
  );

  const remainingSeconds = total % 60;

  const twoDigits = value =>
    String(value).padStart(2, '0');

  if (hours > 0) {
    return `${twoDigits(hours)}:${twoDigits(minutes)}:${twoDigits(remainingSeconds)}`;
  }

  return `${twoDigits(minutes)}:${twoDigits(remainingSeconds)}`;
}

function startTimer() {
  clearInterval(state.timerInterval);

  state.timerInterval = setInterval(() => {

    const remaining = timerRemaining();

    const display = $('#timerDisplay');

    if (display) {
      display.textContent = fmt(remaining);
    }

    if (remaining <= 0) {

      state.timer.remainingSeconds = 0;
      state.timer.running = false;
      state.timer.endAt = null;

      clearInterval(state.timerInterval);

      save();

      const button = $('#timerToggle');

      if (button) {
        button.innerHTML = `
          ◷
          <span id="timerDisplay">00:00</span>
          Start timer
        `;
      }

      alert('Your practice timer has finished.');

    }

  }, 250);
}

function toggleTimer() {

  if (state.timer.running) {

    state.timer.remainingSeconds = timerRemaining();

    state.timer.running = false;
    state.timer.endAt = null;

    clearInterval(state.timerInterval);

  } else {

    if (timerRemaining() <= 0) {
      state.timer.remainingSeconds =
        state.timer.durationSeconds;
    }

    state.timer.endAt =
      Date.now() + state.timer.remainingSeconds * 1000;

    state.timer.running = true;

    startTimer();
  }

  save();
  render();
}

function resetTimer() {

  clearInterval(state.timerInterval);

  state.timer.running = false;
  state.timer.endAt = null;

  state.timer.remainingSeconds =
    state.timer.durationSeconds;

  save();
  render();
}

// ============================================================
// MAIN RENDER
// ============================================================

function render() {

  const s = subject();
  const st = stat();
  const list = filtered();

  state.questionIndex = Math.min(
    state.questionIndex,
    Math.max(0, list.length - 1)
  );

  const q = list[state.questionIndex];

  $('#app').innerHTML = `
    <div class="shell ${state.focus ? 'is-focus' : ''}">

      <aside class="sidebar">

        <div class="brand">

          <div class="brand-mark">N</div>

          <div>
            <b>NEXUS</b>
            <small>LEARNING STUDIO</small>
          </div>

          <button
            class="icon-btn mobile-close"
            id="closeNav"
          >
            ×
          </button>

        </div>

        <div class="nav-label">WORKSPACE</div>

        ${[
          ['dashboard', 'Dashboard'],
          ['subjects', 'My Subjects'],
          ['practice', 'Practice'],
          ['mock', 'Timed Practice'],
          ['bookmark', 'Bookmarks'],
          ['analytics', 'Analytics']
        ].map(([i, name]) => `
          <button
            class="nav-item ${state.page === i ? 'active' : ''}"
            data-page="${i}"
          >
            <span>${icon(i)}</span>
            ${name}
          </button>
        `).join('')}

        <div class="sidebar-bottom">

          <div class="nav-label">PREFERENCES</div>

          <button class="nav-item" id="themeSide">
            <span>${icon('sun')}</span>
            Appearance
            <small>${data.theme}</small>
          </button>

          <div class="profile-mini">

            <div class="avatar">HG</div>

            <div>
              <b>My workspace</b>
              <small>Local profile</small>
            </div>

          </div>

        </div>

      </aside>

      <main class="main">

        <header class="topbar">

          <button class="icon-btn menu-btn" id="menuBtn">
            ☰
          </button>

          <div class="crumb">
            Workspace
            <span>/</span>
            ${
              state.page === 'practice'
                ? esc(s.name) + ' practice'
                : state.page[0].toUpperCase() +
                  state.page.slice(1)
            }
          </div>

          <div class="top-actions">

            <label class="global-search">
              ⌕

              <input
                id="globalSearch"
                placeholder="Find a question..."
                value="${esc(state.filters.search)}"
              />
            </label>

            <button
              class="icon-btn"
              title="Toggle theme"
              id="themeBtn"
            >
              ${data.theme === 'dark' ? '☼' : '◐'}
            </button>

            <div class="avatar">HG</div>

          </div>

        </header>

        <div class="content">

          ${
            state.page === 'practice'
              ? practiceView(s, list, q)

              : state.page === 'subjects'
                ? subjectsView()

                : state.page === 'analytics'
                  ? analyticsView()

                  : state.page === 'mock'
                    ? mockView()

                    : state.page === 'bookmark'
                      ? bookmarksView()

                      : dashboardView(st)
          }

        </div>

        ${
          state.timerSettingsOpen &&
          state.page === 'practice'
            ? timerSettingsView()
            : ''
        }
        ${
          state.resetDialog
           ? resetConfirmationView() 
           : ''
        }

      </main>

    </div>
  `;

  bind(list, q);
}

// ============================================================
// ACTIVITY HEATMAP
// ============================================================

function activityHeatmap() {

  const counts = new Map();

  const dateKey = date =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

  Object.values(data.attempts).forEach(attempt => {

    if (!attempt.at) return;

    const day = dateKey(new Date(attempt.at));

    counts.set(
      day,
      (counts.get(day) || 0) + 1
    );

  });

  const windowDays = Array.from(
    { length: 84 },
    (_, index) => {

      const date = new Date();

      date.setHours(12, 0, 0, 0);

      date.setDate(
        date.getDate() - (83 - index)
      );

      return dateKey(date);
    }
  );

  const max = Math.max(
    1,
    ...windowDays.map(day => counts.get(day) || 0)
  );

  return windowDays.map(key => {

    const count = counts.get(key) || 0;

    const level = count
      ? Math.max(1, Math.ceil(count / max * 4))
      : 0;

    return `
      <i
        class="heat-cell level-${level}"
        title="${key}: ${count} attempt${count === 1 ? '' : 's'}"
      ></i>
    `;

  }).join('');
}

// ============================================================
// DASHBOARD
// ============================================================

function dashboardView(st) {

  return `
    <div class="page-heading">

      <div>
        <div class="eyebrow">YOUR LEARNING WORKSPACE</div>
        <h1>Good to see you.</h1>
        <p>Choose a subject and pick up where you left off.</p>
      </div>

      <button class="btn primary" id="startPractice">
        ＋ Start practicing
      </button>

    </div>

    <div class="stats-grid">

      ${
        [
          ['Questions attempted', st.attempted, 'Across all subjects'],
          ['Accuracy', st.accuracy + '%', 'Based on checked answers'],
          ['Available questions', data.questions.length, 'Across ' + data.subjects.length + ' subjects'],
          ['Subjects', data.subjects.length, 'Your learning library']
        ].map(([title, value, subtitle]) => `
          <div class="stat-card">
            <span>${title}</span>
            <strong>${value}</strong>
            <small>${subtitle}</small>
          </div>
        `).join('')
      }

    </div>

    <div class="dashboard-grid">

      <section class="main-column">

        <div class="section-head">
          <div>
            <h2>My subjects</h2>
            <p>Browse the subjects available in this learning studio.</p>
          </div>
        </div>

        <div class="subject-list">

          ${
            data.subjects.map(s => {

              const total = data.questions.filter(
                q => q.subjectId === s.id
              ).length;

              const attempted = data.questions.filter(
                q => q.subjectId === s.id && data.attempts[q.id]
              ).length;

              const percentage = total
                ? Math.round(attempted / total * 100)
                : 0;

              return `
                <article class="subject-card">

                  <div
                    class="subject-icon"
                    style="--accent:${s.accent}"
                  >
                    ${esc(s.icon || s.name.slice(0, 2).toUpperCase())}
                  </div>

                  <div class="subject-info">

                    <div class="subject-title">
                      ${esc(s.name)}
                    </div>

                    <p>
                      ${esc(s.description || 'Custom learning subject')}
                    </p>

                    <div class="progress-meta">
                      <span>${attempted} of ${total} attempted</span>
                      <span>${percentage}%</span>
                    </div>

                    <div class="progress">
                      <i
                        style="width:${percentage}%;--accent:${s.accent}"
                      ></i>
                    </div>

                  </div>

                  <div class="subject-actions">

                <button
                  class="btn primary"
                  data-open-subject="${s.id}"
                >
                  Open subject →
                </button>

                <button
                  class="btn danger-outline"
                  data-reset-subject="${s.id}"
                >
                  Reset progress
                </button>

              </div>

                </article>
              `;

            }).join('')
          }

        </div>

        <div class="section-head recent-head">
          <div>
            <h2>Continue learning</h2>
            <p>Jump back into a subject.</p>
          </div>
        </div>

        <div class="continue-grid">

          ${
            data.subjects.slice(0, 3).map(s => `
              <button
                class="continue-card"
                data-open-subject="${s.id}"
              >
                <span
                  class="dot"
                  style="--accent:${s.accent}"
                ></span>

                <b>${esc(s.name)}</b>

                <small>
                  ${data.questions.filter(q => q.subjectId === s.id).length}
                  questions available
                </small>

                <span class="continue-arrow">↗</span>
              </button>
            `).join('')
          }

        </div>

      </section>

      <aside class="right-rail">

        <section class="rail-card notifications">

          <div class="rail-title">
            Notifications
            <span class="muted-pill">0 new</span>
          </div>

          <div class="empty-state">
            <div class="empty-icon">♧</div>
            <b>You're all caught up</b>
            <p>New learning updates will appear here.</p>
          </div>

        </section>

        <section class="rail-card">

          <div class="rail-title">Learning activity</div>

          <p class="rail-sub">
            Your question attempts across subjects
          </p>

          <div class="heatmap">
            ${activityHeatmap()}
          </div>

          <div class="heat-legend">
            <span>Less</span>
            <i></i><i></i><i></i><i></i>
            <span>More</span>
          </div>

          <p class="rail-foot">
            Activity is recorded as you practise.
          </p>

        </section>

              <section class="rail-card quick-actions">

        <div class="rail-title">
          Quick actions
        </div>

        <button id="exportQ">
          ⇩ Export my progress
        </button>

        <div class="danger-zone">

          <div class="danger-zone-heading">
            Danger zone
          </div>

          <p>
            This action clears your learning progress
            across every subject.
          </p>

          <button
            id="resetAllProgress"
            class="danger-action"
          >
            Reset entire dashboard
          </button>

        </div>

        <p class="rail-foot">
          Your subjects and question banks are maintained
          by the platform owner.
        </p>

      </section>

      </aside>

    </div>
  `;
}

// ============================================================
// SUBJECTS
// ============================================================

function subjectsView() {

  return `
    <div class="page-heading">
      <div>
        <div class="eyebrow">YOUR LIBRARY</div>
        <h1>My Subjects</h1>
        <p>Browse the subjects published by the platform owner.</p>
      </div>
    </div>

    <div class="subject-list">

      ${
        data.subjects.map(s => `
          <article class="subject-card">

            <div
              class="subject-icon"
              style="--accent:${s.accent}"
            >
              ${esc(s.icon || 'SB')}
            </div>

            <div class="subject-info">

              <div class="subject-title">
                ${esc(s.name)}
              </div>

              <p>${esc(s.description || '')}</p>

              <div class="progress-meta">
                <span>
                  ${qsFor(s.id).length} questions
                </span>

                <span>
                  ${qsFor(s.id).filter(q => data.attempts[q.id]).length}
                  attempted
                </span>
              </div>

            </div>

            <div class="subject-actions">

          <button
            class="btn primary"
            data-open-subject="${s.id}"
          >
            Practice →
          </button>

          <button
            class="btn danger-outline"
            data-reset-subject="${s.id}"
          >
            Reset progress
          </button>

        </div>

          </article>
        `).join('')
      }

    </div>
  `;
}

// ============================================================
// PRACTICE WORKSPACE
// ============================================================

function practiceView(s, list, q) {

  const topics = [
    ...new Set(qs().map(q => q.topic))
  ].sort();

  return `

    <div class="page-heading practice-heading">

      <div>
        <div class="eyebrow">
          ${esc(s.name.toUpperCase())} / PRACTICE
        </div>

        <h1>${esc(s.name)} practice</h1>

        <p>
          Filter your questions, practise at your pace and review every answer.
        </p>
      </div>

      <div class="heading-tools">

        <button class="btn subtle" id="shuffleBtn">
          ${icon('shuffle')}
          Shuffle ${state.shuffle ? 'On' : 'Off'}
        </button>

        <button class="btn subtle" id="timerToggle">
          ◷

          <span id="timerDisplay">
            ${fmt(timerRemaining())}
          </span>

          ${state.timer.running ? 'Pause' : 'Start timer'}
        </button>

        <button
          class="btn subtle timer-settings-trigger"
          id="timerSettingsBtn"
          title="Timer settings"
        >
          ⚙
        </button>

        <button
          class="btn subtle timer-settings-trigger"
          id="timerResetBtn"
          title="Reset timer"
        >
          ↺
        </button>

        <button class="btn subtle" id="focusBtn">
          ${icon('focus')}
          ${state.focus ? 'Exit focus' : 'Focus mode'}
        </button>

      </div>

    </div>

    <div class="filter-bar">

      <label>
        Topic

        <select id="topicFilter">
          <option value="all">All topics</option>

          ${
            topics.map(topic => `
              <option
                value="${esc(topic)}"
                ${state.filters.topic === topic ? 'selected' : ''}
              >
                ${esc(topic)}
              </option>
            `).join('')
          }

        </select>
      </label>

      <label>
        Difficulty

        <select id="difficultyFilter">

          <option value="all">All difficulties</option>

          ${
            ['Basic', 'Medium', 'Hard', 'Expert'].map(level => `
              <option
                value="${level}"
                ${state.filters.difficulty === level ? 'selected' : ''}
              >
                ${level}
              </option>
            `).join('')
          }

        </select>
      </label>

      <label>
        Status

        <select id="statusFilter">

          <option value="all">All statuses</option>

          ${
            [
              ['unanswered', 'Unanswered'],
              ['correct', 'Correct'],
              ['incorrect', 'Incorrect'],
              ['flagged', 'Flagged']
            ].map(([value, label]) => `
              <option
                value="${value}"
                ${state.filters.status === value ? 'selected' : ''}
              >
                ${label}
              </option>
            `).join('')
          }

        </select>
      </label>

      <label class="filter-search">
        Find question

        <input
          id="questionSearch"
          placeholder="Search topic, text or ID..."
          value="${esc(state.filters.search)}"
        />
      </label>

      <button class="btn subtle reset-filters" id="resetFilters">
        Reset
      </button>

    </div>

    <div class="practice-layout">

      <aside class="question-rail">

        <div class="rail-head">
          <b>Question navigator</b>
          <span>${list.length} questions</span>
        </div>

        <div class="question-grid">

          ${
            list.map((item, index) => `
              <button
                class="q-number
                  ${index === state.questionIndex ? 'current' : ''}
                  ${status(item)}
                  ${data.flags.includes(item.id) ? 'flagged' : ''}"
                data-q-index="${index}"
                title="${esc(item.id)}"
              >
                ${index + 1}
              </button>
            `).join('')
          }

          ${
            list.length
              ? ''
              : '<p class="muted">No questions match these filters.</p>'
          }

        </div>

        <div class="navigator-legend">

          <span><i class="unanswered"></i>New</span>
          <span><i class="correct"></i>Correct</span>
          <span><i class="incorrect"></i>Incorrect</span>
          <span><i class="flag"></i>Flagged</span>

        </div>

      </aside>

      <section class="question-panel">

        ${
          q ? `

            <div class="question-top">

              <div>

                <span class="question-count">
                  QUESTION ${state.questionIndex + 1}
                  <span>/ ${list.length}</span>
                </span>

                <div class="question-tags">

                  <span class="tag">
                    ${esc(q.topic)}
                  </span>

                  <span class="tag difficulty-${String(q.difficulty).toLowerCase()}">
                    ${esc(q.difficulty)}
                  </span>

                  <span class="tag">
                    ${esc(q.type)}
                  </span>

                </div>

              </div>

              <button
                class="flag-btn ${data.flags.includes(q.id) ? 'on' : ''}"
                id="flagBtn"
              >
                ${icon('flag')}
                ${data.flags.includes(q.id) ? 'Flagged' : 'Flag for review'}
              </button>

            </div>

            <div class="question-body">

              <h2>
                ${esc(q.question).replace(/\n/g, '<br>')}
              </h2>

              ${
                q.code
                  ? `<pre><code>${esc(q.code)}</code></pre>`
                  : ''
              }

              <div class="answer-options">

                ${
                  (q.options || []).map((option, index) => `

                    <button
                      class="answer-option
                        ${state.selected === index ? 'selected' : ''}
                        ${state.checked && index === q.correctAnswer ? 'is-correct' : ''}
                        ${state.checked && state.selected === index && index !== q.correctAnswer ? 'is-wrong' : ''}"
                      data-option="${index}"
                      ${state.checked ? 'disabled' : ''}
                    >

                      <span class="option-letter">
                        ${'ABCD'[index] || index + 1}
                      </span>

                      <span>${esc(option)}</span>

                      ${
                        state.checked && index === q.correctAnswer
                          ? '<b class="option-result">✓</b>'
                          : ''
                      }

                    </button>

                  `).join('')
                }

              </div>

              ${
                state.checked
                  ? `

                    <div class="explanation ${
                      state.selected === q.correctAnswer
                        ? 'good'
                        : 'bad'
                    }">

                      <b>
                        ${
                          state.selected === q.correctAnswer
                            ? 'Correct answer'
                            : 'Not quite — review this concept'
                        }
                      </b>

                      <p>${esc(q.explanation || '')}</p>

                    </div>

                  `
                  : ''
              }

            </div>

            <div class="question-footer">

              <button
                class="btn subtle"
                id="prevQ"
                ${state.questionIndex === 0 ? 'disabled' : ''}
              >
                ← Previous
              </button>

              <div class="answer-actions">

                ${
                  state.checked
                    ? '<button class="btn subtle" id="retryQ">Try again</button>'
                    : `
                      <button
                        class="btn primary"
                        id="checkAnswer"
                        ${state.selected === null ? 'disabled' : ''}
                      >
                        Check answer
                      </button>
                    `
                }

              </div>

              <button class="btn subtle" id="nextQ">
                Next →
              </button>

            </div>

          ` : `

            <div class="empty-state">

              <div class="empty-icon">⌕</div>

              <b>No questions found</b>

              <p>
                Try changing your filters.
                New questions are published by the platform owner.
              </p>

            </div>

          `
        }

      </section>

    </div>
  `;
}

// ============================================================
// TIMER SETTINGS MODAL
// ============================================================

function timerSettingsView() {

  return `
    <div class="modal-backdrop" id="timerBackdrop">

      <section
        class="timer-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="timerModalTitle"
      >

        <div class="modal-heading">

          <div>
            <div class="eyebrow">PRACTICE SETTINGS</div>
            <h2 id="timerModalTitle">Set practice timer</h2>
          </div>

          <button
            class="icon-btn"
            id="closeTimerSettings"
            aria-label="Close"
          >
            ×
          </button>

        </div>

        <p>
          Choose your preferred practice duration.
          You can also enter a custom time.
        </p>

        ${durationFieldMarkup(
          'timerDurationSelect',
          'timerCustomMinutes',
          Math.round(state.timer.durationSeconds / 60)
        )}

        <div class="modal-actions">

          <button class="btn subtle" id="cancelTimerSettings">
            Cancel
          </button>

          <button class="btn primary" id="saveTimerSettings">
            Save timer
          </button>

        </div>

      </section>

    </div>
  `;
}

// ============================================================
// PROGRESS RESET SYSTEM
// ============================================================

function resetConfirmationView() {

  const isAll = state.resetDialog?.type === 'all';

  const selectedSubject = isAll
    ? null
    : data.subjects.find(
        s => s.id === state.resetDialog.subjectId
      );

  if (!isAll && !selectedSubject) {
    return '';
  }

  const targetQuestions = isAll
    ? data.questions
    : qsFor(selectedSubject.id);

  const attemptsCount = targetQuestions.filter(
    q => Boolean(data.attempts[q.id])
  ).length;

  const flagsCount = targetQuestions.filter(
    q => data.flags.includes(q.id)
  ).length;

  const title = isAll
    ? 'Reset entire dashboard?'
    : `Reset ${esc(selectedSubject.name)} progress?`;

  const description = isAll
    ? 'You are about to permanently clear your learning progress across ALL subjects.'
    : `You are about to permanently clear all your saved learning progress for ${esc(selectedSubject.name)}.`;

  return `

    <div
      class="modal-backdrop reset-backdrop"
      id="resetBackdrop"
    >

      <section
        class="reset-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="resetModalTitle"
      >

        <div class="reset-modal-heading">

          <div class="reset-danger-icon">
            !
          </div>

          <div class="reset-heading-text">

            <div class="eyebrow danger-eyebrow">
              DANGER ZONE
            </div>

            <h2 id="resetModalTitle">
              ${title}
            </h2>

          </div>

          <button
            class="icon-btn"
            id="cancelProgressReset"
            aria-label="Close"
          >
            ×
          </button>

        </div>

        <p class="reset-description">
          ${description}
        </p>

        <div class="reset-impact">

          <div class="reset-impact-card">

            <strong>${attemptsCount}</strong>

            <span>Attempts to clear</span>

          </div>

          <div class="reset-impact-card">

            <strong>${flagsCount}</strong>

            <span>Bookmarks to clear</span>

          </div>

        </div>

        <div class="reset-warning">

          <strong>Warning: This action cannot be undone.</strong>

          <p>
            Your answer history, accuracy statistics,
            flagged questions and activity records
            associated with ${isAll
              ? 'all subjects'
              : esc(selectedSubject.name)
            } will be permanently cleared.
          </p>

          <p>
            Your subjects, question banks, theme
            and timer preferences will remain unchanged.
          </p>

        </div>

        <label class="reset-confirm-label">

          To confirm, type

          <code>RESET PROGRESS</code>

          <input
            type="text"
            id="resetConfirmInput"
            placeholder="Type RESET PROGRESS"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
          />

        </label>

        <div class="reset-confirm-help">
          The reset button will unlock only when
          the confirmation phrase matches exactly.
        </div>

        <div class="reset-modal-actions">

          <button
            class="btn subtle"
            id="cancelProgressResetBottom"
          >
            Cancel
          </button>

          <button
            class="btn danger-solid"
            id="confirmProgressReset"
            disabled
          >
            Reset progress permanently
          </button>

        </div>

      </section>

    </div>

  `;
}


// ============================================================
// OPEN RESET DIALOG
// ============================================================

function openResetDialog(subjectId = null) {

  state.resetDialog = subjectId
    ? {
        type: 'subject',
        subjectId
      }
    : {
        type: 'all'
      };

  render();

  $('#resetConfirmInput')?.focus();

}


// ============================================================
// CLOSE RESET DIALOG
// ============================================================

function closeResetDialog() {

  state.resetDialog = null;

  render();

}


// ============================================================
// APPLY PROGRESS RESET
// ============================================================

function applyProgressReset() {

  const confirmation = $('#resetConfirmInput')?.value;

  if (confirmation !== 'RESET PROGRESS') {
    return;
  }

  const dialog = state.resetDialog;

  if (!dialog) {
    return;
  }


  // ----------------------------------------------------------
  // RESET ONE SUBJECT
  // ----------------------------------------------------------

  if (dialog.type === 'subject') {

    const subjectId = dialog.subjectId;

    const questionIds = new Set(
      qsFor(subjectId).map(q => q.id)
    );

    // Delete attempts belonging only to this subject.

    questionIds.forEach(id => {
      delete data.attempts[id];
    });

    // Delete flags belonging only to this subject.

    data.flags = data.flags.filter(
      id => !questionIds.has(id)
    );

    // Refresh the current practice state if this
    // is the subject currently open.

    if (state.subjectId === subjectId) {

      state.questionIndex = 0;

      state.selected = null;
      state.checked = false;

      // Clear status filtering so fresh questions
      // are visible after resetting progress.

      state.filters.status = 'all';

      loadQuestionState(filtered()[0]);

    }

  }


  // ----------------------------------------------------------
  // RESET ENTIRE DASHBOARD
  // ----------------------------------------------------------

  else if (dialog.type === 'all') {

    // Remove every attempt.

    data.attempts = {};

    // Remove every bookmark and flag.

    data.flags = [];

    // Stop the currently running timer but preserve
    // the configured duration.

    clearInterval(state.timerInterval);

    state.timer.running = false;
    state.timer.endAt = null;

    state.timer.remainingSeconds =
      state.timer.durationSeconds;

    // Reset practice navigation and filters.

    state.questionIndex = 0;

    state.selected = null;
    state.checked = false;

    state.filters = {
      topic: 'all',
      difficulty: 'all',
      status: 'all',
      search: ''
    };

    state.shuffle = false;
    state.shuffleOrder = [];

  }


  // ----------------------------------------------------------
  // SAVE AND REFRESH
  // ----------------------------------------------------------

  state.resetDialog = null;

  save();

  render();

}

// ============================================================
// ANALYTICS
// ============================================================

function analyticsView() {

  const rows = data.subjects.map(s => {

    const all = qsFor(s.id);

    const done = all.filter(
      q => data.attempts[q.id]
    );

    const right = done.filter(
      q => data.attempts[q.id].correct
    ).length;

    const accuracy = done.length
      ? Math.round(right / done.length * 100)
      : 0;

    return `
      <div class="analytics-row">

        <b>${esc(s.name)}</b>

        <span>
          ${done.length}/${all.length} attempted
        </span>

        <strong>${accuracy}%</strong>

      </div>
    `;

  }).join('');

  return `
    <div class="page-heading">

      <div>
        <div class="eyebrow">YOUR PROGRESS</div>
        <h1>Analytics</h1>
        <p>Understand your practice progress by subject.</p>
      </div>

    </div>

    <section class="panel">
      <h2>Subject performance</h2>
      ${rows}
    </section>
  `;
}

// ============================================================
// TIMED PRACTICE PAGE
// ============================================================

function mockView() {

  return `
    <div class="page-heading">

      <div>
        <div class="eyebrow">ASSESSMENT</div>

        <h1>Timed Practice</h1>

        <p>
          Configure your practice session and start learning.
        </p>
      </div>

    </div>

    <section class="panel mock-panel">

      <div class="subject-icon">⏱</div>

      <h2>Timed Practice Session</h2>

      <p>
        Select a subject and configure your countdown.
      </p>

      <label>
        Subject

        <select id="mockSubject">

          ${data.subjects.map(s => `
            <option value="${s.id}">
              ${esc(s.name)}
            </option>
          `).join('')}

        </select>
      </label>

      ${durationFieldMarkup(
        'mockDurationSelect',
        'mockCustomMinutes',
        data.timerMinutes
      )}

      <button class="btn primary" id="startMock">
        Start timed practice →
      </button>

    </section>
  `;
}

// ============================================================
// BOOKMARKS
// ============================================================

function bookmarksView() {

  const marked = data.questions.filter(
    q => data.flags.includes(q.id)
  );

  return `
    <div class="page-heading">

      <div>
        <div class="eyebrow">SAVED FOR LATER</div>
        <h1>Bookmarks & review</h1>
        <p>Questions you flagged while practising.</p>
      </div>

    </div>

    ${
      marked.length
        ? `

          <div class="subject-list">

            ${
              marked.map(q => `

                <article class="subject-card">

                  <div class="subject-info">

                    <div class="subject-title">
                      ${esc(q.subjectId)} · ${esc(q.id)}
                    </div>

                    <p>${esc(q.question)}</p>

                    <small>
                      ${esc(q.topic)} · ${esc(q.difficulty)}
                    </small>

                  </div>

                  <button
                    class="btn subtle"
                    data-review="${q.id}"
                  >
                    Review
                  </button>

                </article>

              `).join('')
            }

          </div>

        `
        : `

          <section class="panel empty-state">

            <div class="empty-icon">◇</div>

            <b>No bookmarked questions yet</b>

            <p>
              Flag questions during practice to collect them here.
            </p>

          </section>

        `
    }
  `;
}

// ============================================================
// EVENT BINDINGS
// ============================================================

function bind(list, q) {

  // ==========================================================
  // TIMER DURATION SELECTORS
  // ==========================================================

  bindDurationSelector(
    'timerDurationSelect',
    'timerCustomMinutes'
  );

  bindDurationSelector(
    'mockDurationSelect',
    'mockCustomMinutes'
  );


  // ==========================================================
  // NAVIGATION
  // ==========================================================

  document.querySelectorAll('[data-page]').forEach(button => {

    button.onclick = () => {

      state.page = button.dataset.page;
      state.focus = false;

      if (state.page === 'practice') {

        loadQuestionState(
          filtered()[state.questionIndex] || filtered()[0]
        );

      }

      render();

    };

  });


  // ==========================================================
  // OPEN SUBJECT
  // ==========================================================

  document.querySelectorAll('[data-open-subject]').forEach(button => {

    button.onclick = () => {

      state.subjectId = button.dataset.openSubject;
      state.page = 'practice';

      state.questionIndex = 0;

      state.filters = {
        topic: 'all',
        difficulty: 'all',
        status: 'all',
        search: ''
      };

      state.shuffle = false;
      state.shuffleOrder = [];

      loadQuestionState(filtered()[0]);

      render();

    };

  });


  // ==========================================================
  // THEME
  // ==========================================================

  $('#themeBtn')?.addEventListener(
    'click',
    toggleTheme
  );

  $('#themeSide')?.addEventListener(
    'click',
    toggleTheme
  );


  // ==========================================================
  // MOBILE NAVIGATION
  // ==========================================================

  $('#menuBtn')?.addEventListener('click', () => {

    $('.sidebar')?.classList.toggle('open');

  });

  $('#closeNav')?.addEventListener('click', () => {

    $('.sidebar')?.classList.remove('open');

  });


  // ==========================================================
  // DASHBOARD
  // ==========================================================

  $('#startPractice')?.addEventListener('click', () => {

    state.page = 'practice';
    state.questionIndex = 0;

    loadQuestionState(filtered()[0]);

    render();

  });


  // ==========================================================
  // EXPORT LEARNER PROGRESS
  // ==========================================================

  $('#exportQ')?.addEventListener(
    'click',
    exportProgress
  );


  // ==========================================================
  // RESET PROGRESS EVENT LISTENERS
  // ==========================================================

  // Individual subject reset buttons.

  document.querySelectorAll('[data-reset-subject]')
    .forEach(button => {

      button.addEventListener('click', () => {

        openResetDialog(
          button.dataset.resetSubject
        );

      });

    });


  // Entire dashboard reset button.

  $('#resetAllProgress')?.addEventListener(
    'click',
    () => openResetDialog()
  );


  // Close confirmation modal.

  $('#cancelProgressReset')?.addEventListener(
    'click',
    closeResetDialog
  );

  $('#cancelProgressResetBottom')?.addEventListener(
    'click',
    closeResetDialog
  );


  // Close when clicking outside the modal.

  $('#resetBackdrop')?.addEventListener('click', event => {

    if (event.target.id === 'resetBackdrop') {

      closeResetDialog();

    }

  });


  // Typed confirmation validation.

  $('#resetConfirmInput')?.addEventListener('input', event => {

    const confirmButton = $('#confirmProgressReset');

    if (!confirmButton) return;

    confirmButton.disabled =
      event.target.value !== 'RESET PROGRESS';

  });


  // Execute destructive operation.

  $('#confirmProgressReset')?.addEventListener(
    'click',
    applyProgressReset
  );


  // ==========================================================
  // SHUFFLE
  // ==========================================================

  $('#shuffleBtn')?.addEventListener('click', () => {

    state.shuffle = !state.shuffle;

    state.questionIndex = 0;

    if (state.shuffle) {

      shuffleIds(qs());

    } else {

      state.shuffleOrder = [];

    }

    loadQuestionState(filtered()[0]);

    render();

  });


  // ==========================================================
  // FOCUS MODE
  // ==========================================================

  $('#focusBtn')?.addEventListener('click', () => {

    state.focus = !state.focus;

    render();

  });


  // ==========================================================
  // TIMER START / PAUSE
  // ==========================================================

  $('#timerToggle')?.addEventListener(
    'click',
    toggleTimer
  );


  // ==========================================================
  // TIMER RESET
  // ==========================================================

  $('#timerResetBtn')?.addEventListener(
    'click',
    resetTimer
  );


  // ==========================================================
  // OPEN TIMER SETTINGS
  // ==========================================================

  $('#timerSettingsBtn')?.addEventListener('click', () => {

    state.timerSettingsOpen = true;

    render();

  });


  // ==========================================================
  // CLOSE TIMER SETTINGS
  // ==========================================================

  $('#closeTimerSettings')?.addEventListener('click', () => {

    state.timerSettingsOpen = false;

    render();

  });

  $('#cancelTimerSettings')?.addEventListener('click', () => {

    state.timerSettingsOpen = false;

    render();

  });


  // Close timer modal by clicking outside.

  $('#timerBackdrop')?.addEventListener('click', event => {

    if (event.target.id === 'timerBackdrop') {

      state.timerSettingsOpen = false;

      render();

    }

  });


  // ==========================================================
  // SAVE TIMER SETTINGS
  // ==========================================================

  $('#saveTimerSettings')?.addEventListener('click', () => {

    const minutes = getSelectedDuration(
      'timerDurationSelect',
      'timerCustomMinutes'
    );

    if (minutes === null) {

      alert(
        'Please select a valid duration between 1 and 240 minutes.'
      );

      return;

    }

    clearInterval(state.timerInterval);

    state.timer.running = false;
    state.timer.endAt = null;

    state.timer.durationSeconds = minutes * 60;
    state.timer.remainingSeconds = minutes * 60;

    data.timerMinutes = minutes;

    state.timerSettingsOpen = false;

    save();

    render();

  });


  // ==========================================================
  // TOPIC FILTER
  // ==========================================================

  $('#topicFilter')?.addEventListener('change', event => {

    state.filters.topic = event.target.value;

    state.questionIndex = 0;

    loadQuestionState(filtered()[0]);

    render();

  });


  // ==========================================================
  // DIFFICULTY FILTER
  // ==========================================================

  $('#difficultyFilter')?.addEventListener('change', event => {

    state.filters.difficulty = event.target.value;

    state.questionIndex = 0;

    loadQuestionState(filtered()[0]);

    render();

  });


  // ==========================================================
  // QUESTION STATUS FILTER
  // ==========================================================

  $('#statusFilter')?.addEventListener('change', event => {

    state.filters.status = event.target.value;

    state.questionIndex = 0;

    loadQuestionState(filtered()[0]);

    render();

  });


  // ==========================================================
  // QUESTION SEARCH
  // ==========================================================

  $('#questionSearch')?.addEventListener('input', event => {

    const value = event.target.value;

    const position = event.target.selectionStart;

    state.filters.search = value;

    state.questionIndex = 0;

    loadQuestionState(filtered()[0]);

    render();

    const next = $('#questionSearch');

    next?.focus();

    next?.setSelectionRange(
      position,
      position
    );

  });


  // Global search.

  $('#globalSearch')?.addEventListener('keydown', event => {

    if (event.key === 'Enter') {

      state.page = 'practice';

      state.filters.search = event.target.value;

      state.questionIndex = 0;

      loadQuestionState(filtered()[0]);

      render();

    }

  });


  // ==========================================================
  // RESET FILTERS
  // ==========================================================

  $('#resetFilters')?.addEventListener('click', () => {

    state.filters = {
      topic: 'all',
      difficulty: 'all',
      status: 'all',
      search: ''
    };

    state.questionIndex = 0;

    loadQuestionState(filtered()[0]);

    render();

  });


  // ==========================================================
  // QUESTION NAVIGATOR
  // ==========================================================

  document.querySelectorAll('[data-q-index]').forEach(button => {

    button.onclick = () => {

      state.questionIndex = Number(
        button.dataset.qIndex
      );

      loadQuestionState(
        list[state.questionIndex]
      );

      render();

    };

  });


  // ==========================================================
  // ANSWER SELECTION
  // ==========================================================

  document.querySelectorAll('[data-option]').forEach(button => {

    button.onclick = () => {

      state.selected = Number(
        button.dataset.option
      );

      render();

    };

  });


  // ==========================================================
  // CHECK ANSWER
  // ==========================================================

  $('#checkAnswer')?.addEventListener('click', () => {

    if (!q || state.selected === null) {

      return;

    }

    data.attempts[q.id] = {

      selected: state.selected,

      correct: state.selected === q.correctAnswer,

      at: new Date().toISOString()

    };

    const nextList = filtered();

    const sameQuestionIndex = nextList.findIndex(
      item => item.id === q.id
    );

    if (sameQuestionIndex >= 0) {

      state.questionIndex = sameQuestionIndex;

      state.selected = data.attempts[q.id].selected;

      state.checked = true;

    } else {

      state.questionIndex = Math.min(
        state.questionIndex,
        Math.max(0, nextList.length - 1)
      );

      loadQuestionState(
        nextList[state.questionIndex]
      );

    }

    save();

    render();

  });


  // ==========================================================
  // RETRY QUESTION
  // ==========================================================

  $('#retryQ')?.addEventListener('click', () => {

    if (q) {

      delete data.attempts[q.id];

    }

    state.selected = null;

    state.checked = false;

    save();

    render();

  });


  // ==========================================================
  // PREVIOUS QUESTION
  // ==========================================================

  $('#prevQ')?.addEventListener('click', () => {

    state.questionIndex = Math.max(
      0,
      state.questionIndex - 1
    );

    loadQuestionState(
      list[state.questionIndex]
    );

    render();

  });


  // ==========================================================
  // NEXT QUESTION
  // ==========================================================

  $('#nextQ')?.addEventListener('click', () => {

    state.questionIndex = Math.min(
      list.length - 1,
      state.questionIndex + 1
    );

    loadQuestionState(
      list[state.questionIndex]
    );

    render();

  });


  // ==========================================================
  // FLAG QUESTION
  // ==========================================================

  $('#flagBtn')?.addEventListener('click', () => {

    if (!q) return;

    if (data.flags.includes(q.id)) {

      data.flags = data.flags.filter(
        id => id !== q.id
      );

    } else {

      data.flags.push(q.id);

    }

    const nextList = filtered();

    state.questionIndex = Math.min(
      state.questionIndex,
      Math.max(0, nextList.length - 1)
    );

    loadQuestionState(
      nextList[state.questionIndex]
    );

    save();

    render();

  });


  // ==========================================================
  // START TIMED PRACTICE
  // ==========================================================

  $('#startMock')?.addEventListener('click', () => {

    const subjectId = $('#mockSubject')?.value;

    const minutes = getSelectedDuration(
      'mockDurationSelect',
      'mockCustomMinutes'
    );

    if (!subjectId) {

      alert('Please select a subject.');

      return;

    }

    if (minutes === null) {

      alert(
        'Please select a valid duration between 1 and 240 minutes.'
      );

      return;

    }

    clearInterval(state.timerInterval);

    state.subjectId = subjectId;

    state.timer.durationSeconds = minutes * 60;

    state.timer.remainingSeconds = minutes * 60;

    state.timer.endAt =
      Date.now() + minutes * 60 * 1000;

    state.timer.running = true;

    data.timerMinutes = minutes;

    state.page = 'practice';

    state.filters = {
      topic: 'all',
      difficulty: 'all',
      status: 'all',
      search: ''
    };

    state.questionIndex = 0;

    state.shuffle = false;
    state.shuffleOrder = [];

    state.focus = false;

    loadQuestionState(filtered()[0]);

    save();

    render();

    startTimer();

  });


  // ==========================================================
  // REVIEW BOOKMARKED QUESTIONS
  // ==========================================================

  document.querySelectorAll('[data-review]').forEach(button => {

    button.onclick = () => {

      const found = data.questions.find(
        question => question.id === button.dataset.review
      );

      if (found) {

        state.subjectId = found.subjectId;

        state.page = 'practice';

        state.filters = {
          topic: 'all',
          difficulty: 'all',
          status: 'all',
          search: found.id
        };

        state.questionIndex = 0;

        loadQuestionState(filtered()[0]);

        render();

      }

    };

  });

}

// ============================================================
// THEME
// ============================================================

function toggleTheme() {

  data.theme = data.theme === 'dark'
    ? 'light'
    : 'dark';

  document.documentElement.dataset.theme = data.theme;

  save();
  render();

}

// ============================================================
// EXPORT LEARNER PROGRESS
// Does not export shared questions or subjects.
// ============================================================

function exportProgress() {

  const backup = {
    schemaVersion: 1,
    attempts: data.attempts,
    flags: data.flags,
    theme: data.theme,
    timerMinutes: data.timerMinutes,
    timer: state.timer,
    exportedAt: new Date().toISOString()
  };

  const blob = new Blob(
    [JSON.stringify(backup, null, 2)],
    { type: 'application/json' }
  );

  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');

  link.href = url;
  link.download = 'nexus-progress-backup.json';

  link.click();

  URL.revokeObjectURL(url);

}

// ============================================================
// KEYBOARD SHORTCUTS
// ============================================================

document.addEventListener('keydown', event => {

  const target = event.target;

  const typing = target && (
    target.isContentEditable ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
  );

  if (typing || state.page !== 'practice') {
    return;
  }

  const list = filtered();
  const q = list[state.questionIndex];

  // 1–4: Select answer.

  if (
    event.key >= '1' &&
    event.key <= '4' &&
    !state.checked &&
    q
  ) {

    const optionIndex = Number(event.key) - 1;

    if (optionIndex < (q.options || []).length) {
      state.selected = optionIndex;
      render();
    }

  }

  // Right arrow: Next question.

  else if (event.key === 'ArrowRight' && list.length) {

    event.preventDefault();

    state.questionIndex = Math.min(
      list.length - 1,
      state.questionIndex + 1
    );

    loadQuestionState(list[state.questionIndex]);

    render();

  }

  // Left arrow: Previous question.

  else if (event.key === 'ArrowLeft' && list.length) {

    event.preventDefault();

    state.questionIndex = Math.max(
      0,
      state.questionIndex - 1
    );

    loadQuestionState(list[state.questionIndex]);

    render();

  }

  // F: Toggle focus mode.

  else if (event.key.toLowerCase() === 'f') {

    event.preventDefault();

    state.focus = !state.focus;

    render();

  }

});

// ============================================================
// APPLICATION INITIALISATION
// ============================================================

document.documentElement.dataset.theme = data.theme;

render();

// Resume an active countdown after refreshing the page.

if (state.timer.running) {

  if (timerRemaining() <= 0) {

    state.timer.running = false;
    state.timer.endAt = null;
    state.timer.remainingSeconds = 0;

    save();

  } else {

    startTimer();

  }

}