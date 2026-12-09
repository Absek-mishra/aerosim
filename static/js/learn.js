// ============================================================
// AeroSim — Learn page behaviour
//
// Same category-gated flow as Formula & Concepts: Intro ->
// Category picker -> Browse (with Difficulty filter + Category
// switcher live inside Browse). Data comes from the Flask API
// (/api/learn/topics), which reads data/learn_data.json.
// ============================================================

const CATEGORY_ORDER = [
  "Basics of Aerodynamics",
  "Formula One Components",
  "Vehicle Performance",
  "Engineering Principles",
];

let ALL_TOPICS = [];

const state = {
  screen: 'intro',        // 'intro' | 'categories' | 'browse'
  currentCategory: null,
  difficulty: 'All',
};

document.addEventListener('DOMContentLoaded', async () => {
  initMobileNav();
  initFooterMeta();
  initModalClose();
  initScreenNav();
  initDifficultyFilter();
  initCategorySwitcher();
  await loadTopics();
  await loadProgress();
});

/* ----------------------------------------------------------
   Shared shell
---------------------------------------------------------- */
function initMobileNav() {
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('mainNav');
  if (!toggle || !nav) return;
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });
}

function initFooterMeta() {
  const VERSION = '1.3.0';
  const yearEl = document.getElementById('footerYear');
  const versionEl = document.getElementById('footerVersion');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  if (versionEl) versionEl.textContent = VERSION;
}

/* ----------------------------------------------------------
   Load topics, then show the intro screen
---------------------------------------------------------- */
async function loadTopics() {
  const loadingEl = document.getElementById('contentLoading');
  try {
    const res = await fetch('/api/learn/topics');
    ALL_TOPICS = await res.json();
  } catch (err) {
    console.error('[AeroSim] Failed to load topics:', err);
    if (loadingEl) loadingEl.textContent = 'Could not load learning content. Is the Flask server running?';
    return;
  }
  if (loadingEl) loadingEl.hidden = true;

  buildCategoryGrid();
  showScreen('intro');
}

/* ----------------------------------------------------------
   Screen switching
---------------------------------------------------------- */
function showScreen(name) {
  state.screen = name;
  document.querySelectorAll('.screen').forEach(el => {
    el.hidden = el.dataset.screen !== name;
  });
}

function initScreenNav() {
  const seeBtn = document.getElementById('seeTopicsBtn');
  if (seeBtn) seeBtn.addEventListener('click', () => showScreen('categories'));

  const backBtn = document.getElementById('backToIntroBtn');
  if (backBtn) backBtn.addEventListener('click', () => showScreen('intro'));

  const allCatLink = document.getElementById('allCategoriesLink');
  if (allCatLink) {
    allCatLink.addEventListener('click', (e) => {
      e.preventDefault();
      showScreen('intro');
    });
  }
}

/* ----------------------------------------------------------
   Screen 2 — category picker
---------------------------------------------------------- */
function buildCategoryGrid() {
  const grid = document.getElementById('categoryGrid');
  if (!grid) return;

  const counts = countByCategory(ALL_TOPICS);

  grid.innerHTML = '';
  CATEGORY_ORDER.forEach(category => {
    if (!counts[category]) return;
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'category-tile';
    tile.innerHTML = `
      <span class="category-tile-name">${escapeHtml(category)}</span>
      <span class="category-tile-count">${counts[category]} ${counts[category] === 1 ? 'topic' : 'topics'}</span>
    `;
    tile.addEventListener('click', () => goToCategory(category));
    grid.appendChild(tile);
  });
}

function countByCategory(items) {
  const counts = {};
  items.forEach(i => { counts[i.category] = (counts[i.category] || 0) + 1; });
  return counts;
}

/* ----------------------------------------------------------
   Screen 3 — browsing a category
---------------------------------------------------------- */
function goToCategory(category) {
  state.currentCategory = category;
  state.difficulty = 'All';
  updateDifficultyLabel();
  buildCategorySwitcherDropdown();

  const currentCatLabel = document.getElementById('currentCategoryLabel');
  const browseTitle = document.getElementById('browseCategoryTitle');
  if (currentCatLabel) currentCatLabel.textContent = category;
  if (browseTitle) browseTitle.textContent = category;

  showScreen('browse');
  renderBrowseCards();
}

function renderBrowseCards() {
  const grid = document.getElementById('cardGrid');
  const emptyEl = document.getElementById('contentEmpty');
  const countEl = document.getElementById('browseCategoryCount');
  if (!grid) return;

  const items = ALL_TOPICS.filter(t =>
    t.category === state.currentCategory &&
    (state.difficulty === 'All' || t.difficulty === state.difficulty)
  );

  if (countEl) countEl.textContent = `${items.length} ${items.length === 1 ? 'entry' : 'entries'}`;

  grid.innerHTML = '';
  if (items.length === 0) {
    if (emptyEl) emptyEl.hidden = false;
  } else {
    if (emptyEl) emptyEl.hidden = true;
    items.forEach(topic => grid.appendChild(buildCard(topic)));
  }
}

/* ----------------------------------------------------------
   Difficulty filter
---------------------------------------------------------- */
function initDifficultyFilter() {
  const btn = document.getElementById('difficultyBtn');
  const dropdown = document.getElementById('difficultyDropdown');
  const switcherDropdown = document.getElementById('categorySwitcherDropdown');
  if (!btn || !dropdown) return;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    dropdown.hidden = !dropdown.hidden;
    if (switcherDropdown) switcherDropdown.hidden = true;
  });

  dropdown.querySelectorAll('[data-difficulty]').forEach(optBtn => {
    optBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.difficulty = optBtn.dataset.difficulty;
      updateDifficultyLabel();
      dropdown.hidden = true;
      renderBrowseCards();
    });
  });

  document.addEventListener('click', () => { dropdown.hidden = true; });
}

function updateDifficultyLabel() {
  const label = document.getElementById('currentDifficultyLabel');
  if (label) label.textContent = state.difficulty;
}

/* ----------------------------------------------------------
   Category switcher
---------------------------------------------------------- */
function initCategorySwitcher() {
  const btn = document.getElementById('categorySwitcherBtn');
  const dropdown = document.getElementById('categorySwitcherDropdown');
  const difficultyDropdown = document.getElementById('difficultyDropdown');
  if (!btn || !dropdown) return;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    dropdown.hidden = !dropdown.hidden;
    if (difficultyDropdown) difficultyDropdown.hidden = true;
  });

  document.addEventListener('click', () => { dropdown.hidden = true; });
}

function buildCategorySwitcherDropdown() {
  const dropdown = document.getElementById('categorySwitcherDropdown');
  if (!dropdown) return;

  const counts = countByCategory(ALL_TOPICS);

  dropdown.innerHTML = '';
  CATEGORY_ORDER.forEach(category => {
    if (!counts[category]) return;
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'switcher-option' + (category === state.currentCategory ? ' active' : '');
    opt.textContent = `${category} (${counts[category]})`;
    opt.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdown.hidden = true;
      goToCategory(category);
    });
    dropdown.appendChild(opt);
  });
}

/* ----------------------------------------------------------
   Build a single topic card
---------------------------------------------------------- */
function buildCard(topic) {
  const card = document.createElement('article');
  card.className = 'topic-card';

  const difficultyClass = topic.difficulty.toLowerCase();

  card.innerHTML = `
    <div class="card-icon-row">
      <span class="card-icon">${iconSvg(topic.icon)}</span>
      <span class="difficulty-badge">
        <span class="difficulty-dot ${difficultyClass}"></span>
        ${escapeHtml(topic.difficulty)}
      </span>
    </div>
    <span class="card-category">${escapeHtml(topic.category)}</span>
    <span class="card-name">${escapeHtml(topic.name)}</span>
    <p class="card-intro">${escapeHtml(topic.intro)}</p>
    <div class="card-footer">
      <button class="btn btn-learn-more" data-id="${topic.id}">Learn More</button>
    </div>
  `;

  card.querySelector('.btn-learn-more').addEventListener('click', (e) => {
    e.stopPropagation();
    openLearnMoreModal(topic.id);
  });

  card.addEventListener('click', () => openLearnMoreModal(topic.id));
  card.setAttribute('tabindex', '0');
  card.setAttribute('role', 'button');
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openLearnMoreModal(topic.id);
    }
  });

  return card;
}

/* ----------------------------------------------------------
   Learn More modal
---------------------------------------------------------- */
async function openLearnMoreModal(id) {
  const topic = ALL_TOPICS.find(t => t.id === id);
  if (!topic) return;

  document.getElementById('modalCategory').textContent = topic.category;
  document.getElementById('modalTitle').textContent = topic.name;

  const difficultyClass = topic.difficulty.toLowerCase();
  document.getElementById('modalDifficulty').innerHTML =
    `<span class="difficulty-dot ${difficultyClass}"></span> ${escapeHtml(topic.difficulty)}`;

  const lm = topic.learn_more || {};
  const sections = [
    ['Complete Explanation', lm.full_explanation],
    ['Real Formula One Application', lm.f1_application],
    ['Why It Is Important', lm.why_important],
    ['Advantages', lm.advantages],
    ['Disadvantages', lm.disadvantages],
    ['Interesting Facts', lm.interesting_facts],
  ];

  const body = document.getElementById('modalBody');
  body.innerHTML = sections
    .filter(([, text]) => !!text)
    .map(([title, text]) => `
      <div class="modal-section">
        <div class="modal-section-title">${title}</div>
        <p>${escapeHtml(text)}</p>
      </div>
    `).join('');

  const actions = document.getElementById('modalActions');
  actions.innerHTML = '';

  if (topic.related_formula_id) {
    const relatedBtn = document.createElement('button');
    relatedBtn.className = 'btn btn-secondary';
    relatedBtn.textContent = 'View Related Formula';
    relatedBtn.addEventListener('click', () => {
      window.location.href = `/formulas?topic=${encodeURIComponent(topic.related_formula_id)}`;
    });
    actions.appendChild(relatedBtn);
  }

  if (topic.simulator_param) {
    const simBtn = document.createElement('button');
    simBtn.className = 'btn btn-learn-more';
    simBtn.textContent = 'Try in Simulator';
    simBtn.addEventListener('click', () => {
      window.location.href = `/simulator?highlight=${encodeURIComponent(topic.simulator_param)}`;
    });
    actions.appendChild(simBtn);
  }

  document.getElementById('modalOverlay').hidden = false;
  document.body.style.overflow = 'hidden';

  markTopicViewed(id);
}

function initModalClose() {
  const overlay = document.getElementById('modalOverlay');
  const closeBtn = document.getElementById('modalClose');
  if (!overlay || !closeBtn) return;

  const close = () => {
    overlay.hidden = true;
    document.body.style.overflow = '';
  };

  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });
}

/* ----------------------------------------------------------
   Learning progress — tracked server-side per browser session,
   shown live in the Browse screen's toolbar.
---------------------------------------------------------- */
async function loadProgress() {
  try {
    const res = await fetch('/api/learn/progress');
    const data = await res.json();
    renderProgress(data);
  } catch (err) {
    console.error('[AeroSim] Failed to load progress:', err);
  }
}

async function markTopicViewed(topicId) {
  try {
    const res = await fetch('/api/learn/progress', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic_id: topicId }),
    });
    const data = await res.json();
    renderProgress(data);
  } catch (err) {
    console.error('[AeroSim] Failed to update progress:', err);
  }
}

function renderProgress(data) {
  const viewedEl = document.getElementById('progressViewed');
  const totalEl = document.getElementById('progressTotal');
  const fillEl = document.getElementById('progressBarFill');
  if (viewedEl) viewedEl.textContent = data.viewed;
  if (totalEl) totalEl.textContent = data.total;
  if (fillEl) fillEl.style.width = `${data.total ? (data.viewed / data.total) * 100 : 0}%`;
}

/* ----------------------------------------------------------
   Simple inline icon set
---------------------------------------------------------- */
function iconSvg(name) {
  const icons = {
    wind: '<path d="M3 8h11a3 3 0 1 0-3-3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/><path d="M3 13h15a3 3 0 1 1-3 3" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    gauge: '<circle cx="10" cy="10" r="7" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M10 10l4-3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    wing: '<path d="M2 13c4-6 12-6 16-1-4 3-12 3-16 1z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/>',
    drag: '<path d="M3 6h11M3 10h14M3 14h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    floor: '<rect x="2" y="12" width="16" height="4" rx="1" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M4 12V8h12v4" stroke="currentColor" stroke-width="1.6" fill="none"/>',
    sidepod: '<rect x="3" y="6" width="6" height="9" rx="1.5" stroke="currentColor" stroke-width="1.6" fill="none"/><rect x="11" y="6" width="6" height="9" rx="1.5" stroke="currentColor" stroke-width="1.6" fill="none"/>',
    drs: '<path d="M3 14l5-9 5 9M4.5 11h7" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    downforce: '<path d="M10 3v11M10 14l-4-4M10 14l4-4" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    speed: '<circle cx="10" cy="10" r="7" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M10 10l3-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
    corner: '<path d="M4 4v6a6 6 0 0 0 6 6h6" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    stability: '<path d="M10 2l7 3v5c0 5-3 8-7 9-4-1-7-4-7-9V5z" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linejoin="round"/>',
    bernoulli: '<path d="M2 8c4-3 5 3 9 0s5 3 9 0" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/>',
    physics: '<circle cx="10" cy="10" r="1.6" fill="currentColor"/><ellipse cx="10" cy="10" rx="8" ry="3.2" stroke="currentColor" stroke-width="1.4" fill="none"/><ellipse cx="10" cy="10" rx="8" ry="3.2" stroke="currentColor" stroke-width="1.4" fill="none" transform="rotate(60 10 10)"/><ellipse cx="10" cy="10" rx="8" ry="3.2" stroke="currentColor" stroke-width="1.4" fill="none" transform="rotate(120 10 10)"/>',
  };
  const path = icons[name] || icons.wind;
  return `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">${path}</svg>`;
}

/* ----------------------------------------------------------
   Utilities
---------------------------------------------------------- */
function escapeHtml(str) {
  if (str == null) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}