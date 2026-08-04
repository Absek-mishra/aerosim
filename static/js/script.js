// ============================================================
// AeroSim — Formula & Concepts page behaviour
//
// Flow: Intro (screen 1) -> Category picker (screen 2) ->
// Browse a category (screen 3), with a Difficulty filter and
// a Category switcher both live inside the Browse screen.
//
// Deep links: /formulas?topic=<id> (sent by the Learn page's
// "View Related Formula" button) skip straight to Browse, on
// the correct category, with that one card highlighted.
// ============================================================

const CATEGORY_ORDER = [
  "Aerodynamics",
  "Fluid Mechanics",
  "Vehicle Dynamics",
  "Physics",
  "Mathematics"
];

let ALL_FORMULAS = [];

const state = {
  screen: 'intro',        // 'intro' | 'categories' | 'browse'
  currentCategory: null,
  difficulty: 'All',
  pendingHighlightId: null,
};

document.addEventListener('DOMContentLoaded', () => {
  initMobileNav();
  initFooterMeta();
  initModalClose();
  initScreenNav();
  initDifficultyFilter();
  initCategorySwitcher();
  loadFormulas();
});

/* ----------------------------------------------------------
   Shared shell
---------------------------------------------------------- */
function initMobileNav() {
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('mainNav');
  if (!toggle || !nav) return;
  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(isOpen));
  });
}

function initFooterMeta() {
  const VERSION = '1.1.0';
  const yearEl = document.getElementById('footerYear');
  const versionEl = document.getElementById('footerVersion');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  if (versionEl) versionEl.textContent = VERSION;
}

/* ----------------------------------------------------------
   Load data, then decide the starting screen (intro, unless
   a deep link points straight into a specific formula).
---------------------------------------------------------- */
async function loadFormulas() {
  const loadingEl = document.getElementById('contentLoading');
  try {
    const res = await fetch('/api/formulas');
    if (!res.ok) throw new Error(`API returned ${res.status}`);
    ALL_FORMULAS = await res.json();
  } catch (err) {
    console.error('[AeroSim] Failed to load formulas:', err);
    if (loadingEl) {
      loadingEl.textContent = 'Could not load the formula library. Is the Flask server running?';
    }
    return;
  }
  if (loadingEl) loadingEl.hidden = true;

  buildCategoryGrid();

  const params = new URLSearchParams(window.location.search);
  const topicId = params.get('topic');
  if (topicId) {
    const match = ALL_FORMULAS.find(f => f.id === topicId);
    if (match) {
      state.pendingHighlightId = topicId;
      goToCategory(match.category);
      return;
    }
  }

  showScreen('intro');
}

/* ----------------------------------------------------------
   Screen switching — exactly one of the three .screen
   sections is visible at a time.
---------------------------------------------------------- */
function showScreen(name) {
  state.screen = name;
  document.querySelectorAll('.screen').forEach(el => {
    el.hidden = el.dataset.screen !== name;
  });
}

function initScreenNav() {
  const seeBtn = document.getElementById('seeFormulasBtn');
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

  const counts = countByCategory(ALL_FORMULAS);

  grid.innerHTML = '';
  CATEGORY_ORDER.forEach(category => {
    if (!counts[category]) return;
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'category-tile';
    tile.innerHTML = `
      <span class="category-tile-name">${escapeHtml(category)}</span>
      <span class="category-tile-count">${counts[category]} ${counts[category] === 1 ? 'formula' : 'formulas'}</span>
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

  const items = ALL_FORMULAS.filter(f =>
    f.category === state.currentCategory &&
    (state.difficulty === 'All' || f.difficulty === state.difficulty)
  );

  if (countEl) countEl.textContent = `${items.length} ${items.length === 1 ? 'entry' : 'entries'}`;

  grid.innerHTML = '';
  if (items.length === 0) {
    if (emptyEl) emptyEl.hidden = false;
  } else {
    if (emptyEl) emptyEl.hidden = true;
    items.forEach(item => grid.appendChild(buildCard(item)));
  }

  renderNonSimulatorNote(items);
  applyPendingHighlight(grid);
}

function applyPendingHighlight(grid) {
  if (!state.pendingHighlightId) return;
  const btn = grid.querySelector(`[data-id="${state.pendingHighlightId}"]`);
  const card = btn ? btn.closest('.formula-card') : null;
  if (card) {
    card.classList.add('card-highlighted');
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => card.classList.remove('card-highlighted'), 2500);
  }
  state.pendingHighlightId = null;
}

/* ----------------------------------------------------------
   Difficulty filter — a single always-visible button; the
   three options stay collapsed until clicked.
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
   Category switcher — jump to a different category without
   leaving the Browse screen. Difficulty resets to "All" on
   every switch (handled inside goToCategory).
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

  const counts = countByCategory(ALL_FORMULAS);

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
   Footnote listing formulas without a simulator link, scoped
   to whichever category is currently on screen.
---------------------------------------------------------- */
function renderNonSimulatorNote(items) {
  const container = document.getElementById('nonSimulatorNote');
  if (!container) return;

  const notInSim = items.filter(f => !f.used_in_simulator).map(f => f.name);

  if (notInSim.length === 0) {
    container.hidden = true;
    return;
  }

  container.hidden = false;
  container.innerHTML = `
    <span class="note-icon">ℹ️</span>
    <p>
      <strong>${notInSim.join(', ')}</strong> ${notInSim.length === 1 ? 'is' : 'are'} not directly
      adjustable in the Simulator. These formulas support the calculations happening behind the
      scenes, rather than being controls you can move a slider for yourself.
    </p>
  `;
}

/* ----------------------------------------------------------
   Build a single formula/concept card.
---------------------------------------------------------- */
function buildCard(item) {
  const card = document.createElement('article');
  card.className = 'formula-card';

  const difficultyClass = item.difficulty.toLowerCase();
  const usedInSim = !!item.used_in_simulator;

  card.innerHTML = `
    <div class="card-top">
      <span class="card-name">${escapeHtml(item.name)}</span>
      <span class="difficulty-badge">
        <span class="difficulty-dot ${difficultyClass}"></span>
        ${escapeHtml(item.difficulty)}
      </span>
    </div>

    <span class="card-category">${escapeHtml(item.category)}</span>

    ${item.formula ? `<div class="card-formula">${escapeHtml(item.formula)}</div>` : ''}

    <p class="card-explanation">${escapeHtml(item.short_explanation)}</p>

    <div class="card-footer">
      <span class="simulator-indicator ${usedInSim ? 'yes' : 'no'}">
        <span class="dot"></span>
        Used in Simulator: ${usedInSim ? 'Yes' : 'No'}
      </span>
      <div class="card-actions">
        <button class="btn btn-learn-more" data-id="${item.id}">Learn More</button>
        ${usedInSim ? `
        <button class="btn btn-open-sim" data-id="${item.id}" data-param="${item.simulator_param || ''}">
          Open in Simulator
        </button>
        ` : ''}
      </div>
    </div>
  `;

  card.querySelector('.btn-learn-more').addEventListener('click', (e) => {
    e.stopPropagation();
    openLearnMoreModal(item.id);
  });

  const simBtn = card.querySelector('.btn-open-sim');
  if (simBtn) {
    simBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openInSimulator(item);
    });
  }

  card.addEventListener('click', () => openLearnMoreModal(item.id));
  card.setAttribute('tabindex', '0');
  card.setAttribute('role', 'button');
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openLearnMoreModal(item.id);
    }
  });

  return card;
}

/* ----------------------------------------------------------
   Learn More modal
---------------------------------------------------------- */
async function openLearnMoreModal(id) {
  const overlay = document.getElementById('modalOverlay');
  let item = ALL_FORMULAS.find(f => f.id === id);

  if (!item) {
    try {
      const res = await fetch(`/api/formulas/${id}`);
      if (res.ok) item = await res.json();
    } catch (err) {
      console.error('[AeroSim] Failed to fetch formula detail:', err);
    }
  }
  if (!item) return;

  document.getElementById('modalCategory').textContent = item.category;
  document.getElementById('modalTitle').textContent = item.name;

  const formulaEl = document.getElementById('modalFormula');
  if (item.formula) {
    formulaEl.textContent = item.formula;
    formulaEl.hidden = false;
  } else {
    formulaEl.hidden = true;
  }

  const lm = item.learn_more || {};

  const variablesHtml = item.variables.map(v => `
    <div class="variable-row">
      <span class="variable-symbol">${escapeHtml(v.symbol)}</span>
      <span class="variable-name">${escapeHtml(v.name)}</span>
      <span class="variable-unit">${escapeHtml(v.unit)}</span>
    </div>
  `).join('');

  const sections = [
    ['Purpose', item.purpose],
    ['Real F1 Application', item.f1_application],
    ['Detailed Explanation', lm.detailed_explanation],
    ['Why It Matters', lm.importance],
    ['How It Was Derived', lm.derivation],
    ['Where F1 Teams Use It', lm.team_usage],
    ['Advantages', lm.advantages],
    ['Limitations', lm.limitations],
    ['Real-Life Examples', lm.real_life_examples],
  ];

  const body = document.getElementById('modalBody');
  body.innerHTML = `
    <div class="modal-section">
      <div class="modal-section-title">Variables</div>
      <div class="modal-variables">${variablesHtml}</div>
    </div>
  ` + sections
    .filter(([, text]) => !!text)
    .map(([title, text]) => `
      <div class="modal-section">
        <div class="modal-section-title">${title}</div>
        <p>${escapeHtml(text)}</p>
      </div>
    `).join('');

  if (item.references && item.references.length) {
    body.innerHTML += `
      <div class="modal-section">
        <div class="modal-section-title">References</div>
        <div class="modal-references">
          ${item.references.map(r => `<span class="reference-chip">${escapeHtml(r)}</span>`).join('')}
        </div>
      </div>
    `;
  }

  overlay.hidden = false;
  document.body.style.overflow = 'hidden';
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
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) close();
  });
}

/* ----------------------------------------------------------
   Open in Simulator
---------------------------------------------------------- */
function openInSimulator(item) {
  if (!item.simulator_param) return;
  const destination = `/simulator?preset=${encodeURIComponent(item.simulator_param)}`;
  window.location.href = destination;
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