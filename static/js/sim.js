// ============================================================
// AeroSim — Simulator page behaviour
//
// Flow:
//   1. Fetch parameter config from Flask (/api/sim/config) and build
//      sliders dynamically — no ranges are hardcoded here.
//   2. On every slider/number change, POST the full parameter set to
//      /api/sim/simulate. Flask (Python) does ALL the physics and
//      returns outputs, graph datasets, an explanation, and a result
//      summary — this file only renders what it's given.
//   3. Drive the canvas airflow animation continuously with
//      requestAnimationFrame, reading whatever the current parameter
//      state is at each frame.
// ============================================================

const state = {
  params: {},          // current parameter values, keyed by id
  previousParams: {},  // values before the most recent change, for diffing
  parameterMeta: {},   // metadata from the backend (min/max/step/unit/label)
  charts: {},          // Chart.js instances, keyed by graph id
  latestOutputs: null, // most recent /api/sim/simulate outputs, used by canvas
};

let simulateDebounceTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
  initMobileNav();
  initFooterMeta();
  await loadConfig();
  buildStandardControls();
  initWeatherControl();
  loadFormulaPreset();
  syncControlsFromState();
  initWindDirectionControl();
  paintAllSliders();
  initResetButton();
  initLayerChips();
  initSliderPaint();
  initEquationButtons();
  initEquationModalClose();
  initAssumptionsModal();
  initConfidenceBadge();
  initConfidenceModalClose();
  initSensitivityModalClose();
  initSaveSetupButton();
  initCompareButton();
  initCompareModalClose();
  renderSavedSetupsList();
  initCharts();
  await runSimulation(null);
  startAirflowAnimation();
});

function loadFormulaPreset() {

    const url = new URLSearchParams(window.location.search);

    const preset = url.get("preset");

    if (!preset) return;

    const PRESETS = {

    downforce: {
        front_wing_angle: 35,
        rear_wing_angle: 30,
        vehicle_speed: 280,
        ride_height: 18
    },

    drag: {
        front_wing_angle: 5,
        rear_wing_angle: 5,
        vehicle_speed: 340,
        ride_height: 40
    },

    lift: {
        front_wing_angle: 0,
        rear_wing_angle: 0,
        vehicle_speed: 180,
        ride_height: 55
    },

    airflow: {
        vehicle_speed: 250,
        airflow_area: 1.5
    },

    "ground-effect": {
        vehicle_speed: 300,
        ride_height: 15
    },

    slipstream_distance: {
        vehicle_speed: 320,
        following_distance: 5
    },

    following_distance: {
        vehicle_speed: 250,
        following_distance: 3
    },

    floor_tunnel_width: {
        vehicle_speed: 280,
        ride_height: 20,
        floor_width: 1.2
    },

    aero_balance: {
        front_wing_angle: 25,
        rear_wing_angle: 30
    },

    center_of_gravity_height: {
        cg_height: 0.25
    },

    weight_transfer: {
        mass: 798,
        acceleration: 12,
        cg_height: 0.3,
        wheelbase: 3.6
    },

    stability_margin: {
        aero_balance: 0.15
    },

    acceleration: {
        vehicle_speed: 0,
        throttle: 100
    },

    braking_energy: {
        vehicle_speed: 320,
        mass: 798
    },

    force: {
        mass: 798,
        acceleration: 10
    },

    tyre_contact_pressure: {
        tyre_load: 4000,
        contact_area: 0.02
    },

    wing_angle: {
        front_wing_angle: 20,
        rear_wing_angle: 25
    },

    vector_resolution: {
        wing_angle: 15,
        aerodynamic_force: 5000
    },

    track_coordinates: {
        track_length: 5000
    },

    air_density_demo: {
        temperature: 40,
        humidity: 80
    },

    cornering_grip_demo: {
        weather: 'wet'
    }

};

    const selectedPreset = PRESETS[preset];

    if (!selectedPreset) {
        console.warn(`[AeroSim] Unknown simulator preset: ${preset}`);
        return;
    }

    Object.entries(selectedPreset).forEach(([key, value]) => {

    state.params[key] = value;

});

    console.log(`[AeroSim] Loaded preset: ${preset}`);

}
/* ----------------------------------------------------------
   Mobile nav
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
   Load parameter config from Flask, seed state with defaults
---------------------------------------------------------- */
async function loadConfig() {
  const res = await fetch('/api/sim/config');
  const data = await res.json();
  state.parameterMeta = data.parameters;

  Object.entries(state.parameterMeta).forEach(([id, meta]) => {
    state.params[id] = meta.default;
  });
  state.params.weather = 'dry';
  state.previousParams = { ...state.params };
}

/* ----------------------------------------------------------
   Weather — a plain dropdown, not part of the auto-generated
   numeric slider system (it's categorical: dry/wet, not a
   min/max/step range).
---------------------------------------------------------- */
function initWeatherControl() {
  const select = document.getElementById('weatherSelect');
  if (!select) return;
  select.value = state.params.weather;
  select.addEventListener('change', () => {
    handleParamChange('weather', select.value);
  });
}

/* ----------------------------------------------------------
   Build sliders for every parameter except wind_direction
   (which uses the circular compass control instead).
---------------------------------------------------------- */
// Flask's jsonify sorts keys alphabetically, so the order the sliders
// arrive in is not the order they should appear in. Pin it here.
const CONTROL_ORDER = [
  'front_wing_angle', 'rear_wing_angle', 'ride_height',
  'vehicle_speed', 'wind_speed',
  'temperature', 'humidity',
];
const ATMOSPHERE_PARAMS = new Set(['temperature', 'humidity']);
const CONTROL_SECTIONS = {
  front_wing_angle: 'Aero setup',
  vehicle_speed: 'Running conditions',
};

function buildStandardControls() {
  const mainContainer = document.getElementById('standardControls');
  const atmosphereContainer = document.getElementById('atmosphereControls');
  const template = document.getElementById('sliderTemplate');
  if (!mainContainer || !template) return;

  // known parameters first, in the pinned order; anything new the backend adds goes last
  const ids = [
    ...CONTROL_ORDER.filter((id) => state.parameterMeta[id]),
    ...Object.keys(state.parameterMeta).filter((id) => id !== 'wind_direction' && !CONTROL_ORDER.includes(id)),
  ];

  ids.forEach((id) => {
    const meta = state.parameterMeta[id];
    const container = (ATMOSPHERE_PARAMS.has(id) && atmosphereContainer) ? atmosphereContainer : mainContainer;

    if (CONTROL_SECTIONS[id]) {
      const heading = document.createElement('div');
      heading.className = 'control-section';
      heading.textContent = CONTROL_SECTIONS[id];
      container.appendChild(heading);
    }

    const node = template.content.cloneNode(true);
    const group = node.querySelector('.control-group');
    const label = node.querySelector('label');
    const numberInput = node.querySelector('.control-number-input');
    const unitEl = node.querySelector('.control-unit');
    const slider = node.querySelector('.slider');

    group.dataset.param = id;
    label.textContent = meta.label;
    label.setAttribute('for', `slider-${id}`);
    unitEl.textContent = meta.unit;

    slider.id = `slider-${id}`;
    slider.min = meta.min;
    slider.max = meta.max;
    slider.step = meta.step;
    slider.value = meta.default;

    numberInput.min = meta.min;
    numberInput.max = meta.max;
    numberInput.step = meta.step;
    numberInput.value = meta.default;

    const onChange = (value) => {
      const clamped = Math.min(meta.max, Math.max(meta.min, value));
      slider.value = clamped;
      numberInput.value = clamped;
      handleParamChange(id, clamped);
    };

    slider.addEventListener('input', () => onChange(parseFloat(slider.value)));
    numberInput.addEventListener('change', () => onChange(parseFloat(numberInput.value) || meta.default));

    container.appendChild(node);
  });
}


/* ----------------------------------------------------------
   Slider fill: the part of the track behind the thumb is coloured,
   so every slider reads as a gauge at a glance.
---------------------------------------------------------- */
function paintSlider(slider) {
  if (!slider) return;
  const min = parseFloat(slider.min);
  const max = parseFloat(slider.max);
  const pct = max > min ? ((parseFloat(slider.value) - min) / (max - min)) * 100 : 0;
  slider.style.setProperty('--pct', `${Math.min(100, Math.max(0, pct))}%`);
}

function paintAllSliders() {
  document.querySelectorAll('.slider').forEach(paintSlider);
}

function initSliderPaint() {
  document.addEventListener('input', (e) => {
    if (e.target.matches && e.target.matches('.slider')) paintSlider(e.target);
  });
  paintAllSliders();
}

function syncControlsFromState() {

  Object.entries(state.params).forEach(([id, value]) => {

    if (id === "wind_direction") return;

    const slider = document.getElementById(`slider-${id}`);

    if (!slider) return;

    slider.value = value;

    const group = slider.closest(".control-group");

    if (!group) return;

    const numberInput = group.querySelector(".control-number-input");

    if (numberInput) {
      numberInput.value = value;
    }

  });

  const windSlider = document.getElementById("windDirectionSlider");

  if (windSlider) {
    windSlider.value = state.params.wind_direction;
    windSlider.dispatchEvent(new Event("input"));
  }

  const weatherSelect = document.getElementById("weatherSelect");
  if (weatherSelect && state.params.weather) {
    weatherSelect.value = state.params.weather;
  }

  paintAllSliders();
}

/* ----------------------------------------------------------
   Wind direction — circular compass selector, kept in sync
   with a plain range slider underneath for accessibility /
   keyboard use.
---------------------------------------------------------- */
function initWindDirectionControl() {
  const dial = document.getElementById('compassDial');
  const needle = document.getElementById('compassNeedle');
  const handle = document.getElementById('compassHandle');
  const slider = document.getElementById('windDirectionSlider');
  const valueLabel = document.getElementById('windDirectionValue');
  if (!dial || !slider) return;

  const meta = state.parameterMeta.wind_direction;
  slider.min = meta.min;
  slider.max = meta.max;
  slider.step = meta.step;
  slider.value = meta.default;

  const center = { x: 60, y: 60 };
  const radius = 46;

  function setAngle(angleDeg, notify) {
    const clamped = ((angleDeg % 360) + 360) % 360;
    const rad = (clamped - 90) * (Math.PI / 180); // 0deg = "up" (north)
    const x = center.x + radius * Math.cos(rad);
    const y = center.y + radius * Math.sin(rad);

    needle.setAttribute('x2', x.toFixed(1));
    needle.setAttribute('y2', y.toFixed(1));
    handle.setAttribute('cx', x.toFixed(1));
    handle.setAttribute('cy', y.toFixed(1));

    slider.value = clamped;
    paintSlider(slider);
    valueLabel.textContent = Math.round(clamped);

    if (notify) handleParamChange('wind_direction', clamped);
  }

  setAngle(meta.default, false);

  let dragging = false;

  function angleFromEvent(evt) {
    const rect = dial.getBoundingClientRect();
    const point = 'touches' in evt ? evt.touches[0] : evt;
    const px = ((point.clientX - rect.left) / rect.width) * 120;
    const py = ((point.clientY - rect.top) / rect.height) * 120;
    const dx = px - center.x;
    const dy = py - center.y;
    let angle = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
    return ((angle % 360) + 360) % 360;
  }

  handle.addEventListener('mousedown', () => { dragging = true; });
  handle.addEventListener('touchstart', () => { dragging = true; }, { passive: true });

  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    setAngle(angleFromEvent(e), true);
  });
  window.addEventListener('touchmove', (e) => {
    if (!dragging) return;
    setAngle(angleFromEvent(e), true);
  }, { passive: true });

  window.addEventListener('mouseup', () => { dragging = false; });
  window.addEventListener('touchend', () => { dragging = false; });

  dial.addEventListener('click', (e) => setAngle(angleFromEvent(e), true));

  slider.addEventListener('input', () => setAngle(parseFloat(slider.value), true));
}

/* ----------------------------------------------------------
   Reset button
---------------------------------------------------------- */
function initResetButton() {
  const btn = document.getElementById('resetBtn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    const res = await fetch('/api/sim/reset');
    const defaults = await res.json();

   state.previousParams = { ...state.params };

Object.keys(state.params).forEach(key => {
    delete state.params[key];
});

Object.assign(state.params, defaults);

    // Sync every slider + number input to its default.
    Object.entries(state.parameterMeta).forEach(([id, meta]) => {
      if (id === 'wind_direction') return;
      const slider = document.getElementById(`slider-${id}`);
      const group = slider ? slider.closest('.control-group') : null;
      const numberInput = group ? group.querySelector('.control-number-input') : null;
      if (slider) slider.value = defaults[id];
      if (numberInput) numberInput.value = defaults[id];
    });

    const windSlider = document.getElementById('windDirectionSlider');
    if (windSlider) {
      windSlider.value = defaults.wind_direction;
      windSlider.dispatchEvent(new Event('input'));
    }

    state.params.weather = 'dry';
    const weatherSelect = document.getElementById('weatherSelect');
    if (weatherSelect) weatherSelect.value = 'dry';

    paintAllSliders();
    beginChangeBurst();
    await runSimulation(null);
  });
}

/* ----------------------------------------------------------
   Change bursts. While a slider is being dragged, every tick used
   to be compared with the previous tick, so a drag from 5 km/h up to
   200 km/h showed absurd figures like "60388%". Now the percentage
   change is measured against the outputs from the moment the burst
   started (a burst ends after a short pause with no input).
---------------------------------------------------------- */
let burstBaseline = null;
let burstTimer = null;

function beginChangeBurst() {
  if (!burstBaseline && state.latestOutputs) burstBaseline = { ...state.latestOutputs };
  clearTimeout(burstTimer);
  burstTimer = setTimeout(() => { burstBaseline = null; }, 900);
}

/* ----------------------------------------------------------
   Handle any single parameter change: update state, then
   debounce the backend call so fast slider dragging doesn't
   flood the network.
---------------------------------------------------------- */
function handleParamChange(paramId, value) {
  beginChangeBurst();
  state.previousParams = { ...state.params };
  state.params[paramId] = value;

  clearTimeout(simulateDebounceTimer);
  simulateDebounceTimer = setTimeout(() => runSimulation(paramId), 60);
}

/* ----------------------------------------------------------
   Call the Flask simulate endpoint and render everything it
   returns: outputs, graphs, explanation, result summary.
---------------------------------------------------------- */
async function runSimulation(changedParam) {
  try {
    const res = await fetch('/api/sim/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        params: state.params,
        previous_params: state.previousParams,
        changed_param: changedParam,
      }),
    });
    const data = await res.json();

    state.latestOutputs = data.outputs;
    state.latestEquations = data.equations;
    state.latestConfidence = data.confidence;
    state.latestSensitivity = data.sensitivity;
    renderOutputs(data.outputs);
    renderConfidenceBadge(data.confidence);
    renderSensitivityButton(data.sensitivity);
    renderExplanation(data.explanation);
    renderSummary(data.result_summary);
    renderGraphs(data.graphs);
  } catch (err) {
    console.error('[AeroSim] Simulation request failed:', err);
  }
}

/* ----------------------------------------------------------
   Output panel rendering, with a brief flash-of-color to make
   changes noticeable on every update.
---------------------------------------------------------- */
const OUTPUT_FIELDS = [
  { el: 'outDownforce', key: 'downforce_n', spark: 'sparkDownforce', color: '#ffcf3a' },
  { el: 'outDrag', key: 'drag_n', spark: 'sparkDrag', color: '#5ec8f5' },
  { el: 'outLift', key: 'lift_n', spark: 'sparkLift', color: '#b79bff' },
  { el: 'outTopSpeed', key: 'top_speed_kmh', spark: 'sparkTopSpeed', color: '#ff4d3d' },
  { el: 'outCornering', key: 'cornering_g', spark: 'sparkCornering', color: '#3ddc84' },
  { el: 'outEfficiency', key: 'efficiency', spark: 'sparkEfficiency', color: '#e8ecef' },
];

const outputHistory = {};
const countTokens = {};

function renderOutputs(outputs) {
  OUTPUT_FIELDS.forEach(({ el: elId, key, spark, color }) => {
    const value = outputs[key];
    const el = document.getElementById(elId);
    if (!el) return;

    const shown = parseFloat(el.dataset.rawValue || 'NaN');
    const baseline = burstBaseline ? burstBaseline[key] : NaN;
    const delta = computeOutputDelta(value, baseline === undefined ? NaN : baseline);

    el.dataset.rawValue = String(value);
    animateNumber(el, Number.isNaN(shown) ? value : shown, value);

    el.classList.remove('flash-up', 'flash-down');
    if (delta.show) {
      el.classList.add(delta.isUp ? 'flash-up' : 'flash-down');
      setTimeout(() => el.classList.remove('flash-up', 'flash-down'), 600);
    }

    if (!Number.isNaN(shown) && value !== shown) {
      const card = el.closest('.output-card');
      if (card) {
        card.classList.remove('changed');
        void card.offsetWidth;
        card.classList.add('changed');
      }
    }

    const deltaEl = document.getElementById(`${elId}Delta`);
    if (deltaEl) {
      if (delta.show) {
        deltaEl.textContent = delta.text;
        deltaEl.className = `output-delta ${delta.isUp ? 'up' : 'down'}`;
        deltaEl.hidden = false;
      } else if (!burstBaseline) {
        // keep the last visible change until the next adjustment; only hide on first render
      } else {
        deltaEl.hidden = true;
      }
    }

    // sparkline of the last values this session
    const history = outputHistory[key] || (outputHistory[key] = []);
    if (history.length === 0 || history[history.length - 1] !== value) history.push(value);
    if (history.length > 40) history.shift();
    drawSparkline(spark, history, color);
  });

  const relEl = document.getElementById('relativeAirflowValue');
  if (relEl) relEl.textContent = formatNumber(outputs.relative_airflow_kmh);

  const densityEl = document.getElementById('airDensityValue');
  if (densityEl) densityEl.textContent = outputs.air_density_kg_m3.toFixed(3);
}

function animateNumber(el, from, to) {
  const id = el.id;
  const token = (countTokens[id] = (countTokens[id] || 0) + 1);
  if (from === to || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = formatNumber(to);
    return;
  }
  const start = performance.now();
  const duration = 320;
  const decimals = Number.isInteger(to) ? 0 : 2;
  const step = (now) => {
    if (countTokens[id] !== token) return;
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const v = from + (to - from) * eased;
    el.textContent = t >= 1
      ? formatNumber(to)
      : Number(v).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: 2 });
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function drawSparkline(svgId, values, color) {
  const svg = document.getElementById(svgId);
  if (!svg) return;
  if (values.length < 2) { svg.innerHTML = ''; return; }
  const w = 120, h = 28, pad = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return [x, y];
  });
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  svg.innerHTML = `
    <path d="${line} L${w} ${h} L0 ${h} Z" fill="${color}" opacity="0.12"></path>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></path>
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.2" fill="${color}"></circle>`;
}

/* ----------------------------------------------------------
   Computes the ▲/▼ + % change shown next to each output value.
   Deliberately hides the delta (rather than showing something
   confusing) on: first render, an unchanged value, a zero
   previous value (percent is undefined), and changes so small
   they'd round to a misleading "▲ 0.0%".
---------------------------------------------------------- */
function computeOutputDelta(value, previous) {
  if (Number.isNaN(previous)) return { show: false };
  if (value === previous) return { show: false };
  if (previous === 0) return { show: false };

  const pct = ((value - previous) / Math.abs(previous)) * 100;
  if (Math.abs(pct) < 0.05) return { show: false };

  const isUp = value > previous;
  const magnitude = Math.abs(pct) >= 1000 ? '>999%' : `${Math.abs(pct).toFixed(1)}%`;
  return {
    show: true,
    isUp,
    text: `${isUp ? '▲' : '▼'} ${magnitude}`,
  };
}

function formatNumber(value) {
  // Weather is text, not a number, so show it as a word instead of "NaN".
  if (value === 'dry') return 'Dry';
  if (value === 'wet') return 'Wet';
  if (value === null || value === undefined || Number.isNaN(value)) return '–';
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/* ----------------------------------------------------------
   Engineering explanation panel
---------------------------------------------------------- */
function renderExplanation(explanation) {

  const text = document.getElementById("explanationText");
  const heading = document.getElementById("explanationHeading");

  if (!text || !heading) return;

  if (!explanation) {
    heading.textContent = "Adjust any parameter to begin";
    text.textContent = "Move a slider on the left and this panel will explain changes.";
    return;
  }

  const arrow = explanation.direction === "increase" ? "↑" : "↓";
  const verb = explanation.direction === "increase" ? "Increased" : "Decreased";

  heading.textContent = `${explanation.parameter} ${arrow} ${verb}`;
  text.textContent = explanation.text || "";
}
/* ----------------------------------------------------------
   Result summary checklist
---------------------------------------------------------- */
function renderSummary(summary) {
  const list = document.getElementById('summaryList');
  if (!list) return;

  if (!summary || summary.length === 0) {
    list.innerHTML = '<li class="summary-empty">No changes yet</li>';
    return;
  }

  list.innerHTML = summary.map(item => `
    <li class="${item.direction === 'increase' ? 'up' : 'down'}">
      <span class="summary-icon">${item.direction === 'increase' ? '↑' : '↓'}</span>
      <span>${escapeHtml(item.text)}</span>
    </li>
  `).join('');
}

/* ----------------------------------------------------------
   Save Setup + Compare -- entirely browser-based (localStorage),
   no account needed. Each saved setup freezes both the parameter
   values AND the outputs they produced at that moment, so a
   comparison later always reflects what was actually seen, even
   if the underlying physics constants ever change.
---------------------------------------------------------- */
const SAVED_SETUPS_KEY = 'aerosim_saved_setups';
let compareSelection = [];

const PARAM_LABELS = {
  front_wing_angle: 'Front Wing Angle',
  rear_wing_angle: 'Rear Wing Angle',
  ride_height: 'Ride Height',
  vehicle_speed: 'Vehicle Speed',
  wind_speed: 'Wind Speed',
  wind_direction: 'Wind Direction',
  temperature: 'Temperature',
  humidity: 'Humidity',
  weather: 'Weather',
};

const OUTPUT_LABELS = {
  downforce_n: ['Downforce', 'N'],
  drag_n: ['Drag', 'N'],
  lift_n: ['Lift', 'N'],
  top_speed_kmh: ['Est. Top Speed', 'km/h'],
  cornering_g: ['Cornering Performance', 'g'],
  efficiency: ['Aerodynamic Efficiency', 'L/D'],
  air_density_kg_m3: ['Air Density', 'kg/m\u00b3'],
  tire_grip_coefficient: ['Tyre Grip Coefficient', '\u2013'],
};

function loadSavedSetups() {
  try {
    const raw = localStorage.getItem(SAVED_SETUPS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('[AeroSim] Failed to read saved setups:', err);
    return [];
  }
}

function writeSavedSetups(setups) {
  try {
    localStorage.setItem(SAVED_SETUPS_KEY, JSON.stringify(setups));
  } catch (err) {
    console.error('[AeroSim] Failed to write saved setups:', err);
    alert('Could not save -- your browser storage may be full or disabled.');
  }
}

function initSaveSetupButton() {
  const btn = document.getElementById('saveSetupBtn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    if (!state.latestOutputs) return;
    const name = prompt('Name this setup:', `Setup ${new Date().toLocaleString()}`);
    if (!name) return;

    const setups = loadSavedSetups();
    setups.push({
      id: `setup_${Date.now()}`,
      name: name.trim().slice(0, 60) || 'Untitled setup',
      savedAt: new Date().toISOString(),
      params: { ...state.params },
      outputs: { ...state.latestOutputs },
    });
    writeSavedSetups(setups);
    renderSavedSetupsList();
  });
}

function loadSetupIntoControls(id) {
  const setup = loadSavedSetups().find(s => s.id === id);
  if (!setup) return;

  state.previousParams = { ...state.params };
  Object.keys(state.params).forEach(key => { delete state.params[key]; });
  Object.assign(state.params, setup.params);
  if (!state.params.weather) state.params.weather = 'dry'; // setups saved before Weather existed

  syncControlsFromState();
  beginChangeBurst();
  runSimulation(null);
}

function deleteSetup(id) {
  writeSavedSetups(loadSavedSetups().filter(s => s.id !== id));
  compareSelection = compareSelection.filter(sid => sid !== id);
  renderSavedSetupsList();
}

function renderSavedSetupsList() {
  const container = document.getElementById('savedSetupsList');
  const emptyEl = document.getElementById('savedSetupsEmpty');
  const compareBtn = document.getElementById('compareSetupsBtn');
  if (!container) return;

  const setups = loadSavedSetups();

  if (setups.length === 0) {
    container.innerHTML = '';
    if (emptyEl) emptyEl.hidden = false;
    if (compareBtn) compareBtn.hidden = true;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;

  container.innerHTML = setups.map(s => `
    <div class="setup-card">
      <label class="setup-card-select">
        <input type="checkbox" class="setup-compare-checkbox" data-id="${s.id}" ${compareSelection.includes(s.id) ? 'checked' : ''}>
      </label>
      <div class="setup-card-info">
        <span class="setup-card-name">${escapeHtml(s.name)}</span>
        <span class="setup-card-meta">${new Date(s.savedAt).toLocaleString()} · ${formatNumber(s.outputs.downforce_n)} N downforce · ${formatNumber(s.outputs.top_speed_kmh)} km/h top speed</span>
      </div>
      <div class="setup-card-actions">
        <button class="setup-load-btn" data-id="${s.id}" type="button">Load</button>
        <button class="setup-delete-btn" data-id="${s.id}" type="button">Delete</button>
      </div>
    </div>
  `).join('');

  container.querySelectorAll('.setup-load-btn').forEach(btn => {
    btn.addEventListener('click', () => loadSetupIntoControls(btn.dataset.id));
  });

  container.querySelectorAll('.setup-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (confirm('Delete this saved setup? This cannot be undone.')) {
        deleteSetup(btn.dataset.id);
      }
    });
  });

  container.querySelectorAll('.setup-compare-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.id;
      if (cb.checked) {
        if (compareSelection.length >= 2) {
          const removedId = compareSelection.shift();
          const oldCheckbox = container.querySelector(`.setup-compare-checkbox[data-id="${removedId}"]`);
          if (oldCheckbox) oldCheckbox.checked = false;
        }
        compareSelection.push(id);
      } else {
        compareSelection = compareSelection.filter(sid => sid !== id);
      }
      if (compareBtn) compareBtn.hidden = compareSelection.length !== 2;
    });
  });
}

function initCompareButton() {
  const btn = document.getElementById('compareSetupsBtn');
  if (btn) btn.addEventListener('click', openCompareModal);
}

function openCompareModal() {
  if (compareSelection.length !== 2) return;
  const setups = loadSavedSetups();
  const a = setups.find(s => s.id === compareSelection[0]);
  const b = setups.find(s => s.id === compareSelection[1]);
  if (!a || !b) return;

  document.getElementById('compareModalTitleA').textContent = a.name;
  document.getElementById('compareModalTitleB').textContent = b.name;
  document.getElementById('compareParamsHeaderA').textContent = a.name;
  document.getElementById('compareParamsHeaderB').textContent = b.name;
  document.getElementById('compareOutputsHeaderA').textContent = a.name;
  document.getElementById('compareOutputsHeaderB').textContent = b.name;

  document.getElementById('compareParamsBody').innerHTML = Object.entries(PARAM_LABELS).map(([key, label]) => `
    <tr>
      <td>${label}</td>
      <td>${formatNumber(a.params[key])}</td>
      <td>${formatNumber(b.params[key])}</td>
    </tr>
  `).join('');

  document.getElementById('compareOutputsBody').innerHTML = Object.entries(OUTPUT_LABELS).map(([key, [label, unit]]) => {
    const aVal = a.outputs[key];
    const bVal = b.outputs[key];
    const delta = computeOutputDelta(bVal, aVal);
    const deltaHtml = delta.show
      ? `<span class="output-delta ${delta.isUp ? 'up' : 'down'}" style="display:inline-flex;">${delta.text}</span>`
      : '<span class="compare-no-change">No change</span>';
    return `
      <tr>
        <td>${label}</td>
        <td>${formatNumber(aVal)} ${unit}</td>
        <td>${formatNumber(bVal)} ${unit}</td>
        <td>${deltaHtml}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('compareModalOverlay').hidden = false;
  document.body.style.overflow = 'hidden';
}

function initCompareModalClose() {
  const overlay = document.getElementById('compareModalOverlay');
  const closeBtn = document.getElementById('compareModalClose');
  if (!overlay || !closeBtn) return;
  const close = () => { overlay.hidden = true; document.body.style.overflow = ''; };
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });
}


/* ----------------------------------------------------------
   Equation transparency modal — shows the real formula plus
   the actual current live values behind whichever output the
   user clicks "Show formula" on.
---------------------------------------------------------- */
function initEquationButtons() {
  document.querySelectorAll('.output-equation-btn').forEach(btn => {
    btn.addEventListener('click', () => openEquationModal(btn.dataset.metric));
  });
}

function openEquationModal(metricKey) {
  if (!state.latestEquations || !state.latestEquations[metricKey]) return;
  const eq = state.latestEquations[metricKey];

  document.getElementById('equationModalTitle').textContent = eq.result_label;
  document.getElementById('equationModalFormula').textContent = eq.formula;

  const varsHtml = eq.variables.map(v => `
    <div class="equation-var-row">
      <span class="equation-var-symbol">${escapeHtml(v.symbol)}</span>
      <span class="equation-var-label">${escapeHtml(v.label)}</span>
      <span class="equation-var-value">${formatNumber(v.value)} ${escapeHtml(v.unit)}</span>
    </div>
  `).join('');

  document.getElementById('equationModalBody').innerHTML = `
    <div class="equation-variables">${varsHtml}</div>
    <div class="equation-result-row">
      <span class="equation-result-label">${escapeHtml(eq.result_label)}</span>
      <span class="equation-result-value">${formatNumber(eq.result_value)} ${escapeHtml(eq.result_unit)}</span>
    </div>
  `;

  document.getElementById('equationModalOverlay').hidden = false;
  document.body.style.overflow = 'hidden';
}

function renderSensitivityButton(sensitivity) {
  const btn = document.getElementById('sensitivityBtn');
  if (!btn) return;

  if (!sensitivity) {
    btn.hidden = true;
    return;
  }

  btn.hidden = false;
  btn.textContent = `📊 Sensitivity: ${sensitivity.parameter_label}`;
  btn.onclick = openSensitivityModal;
}

function openSensitivityModal() {
  const s = state.latestSensitivity;
  if (!s) return;

  document.getElementById('sensitivityModalTitle').textContent = s.parameter_label;
  document.getElementById('sensitivityModalIntro').textContent =
    `How each output responds to nudging ${s.parameter_label} away from its current value of ${formatNumber(s.current_value)}, with every other slider held exactly where it is.`;

  document.getElementById('sensitivityLowHeader').textContent = `At ${formatNumber(s.low_value)}`;
  document.getElementById('sensitivityHighHeader').textContent = `At ${formatNumber(s.high_value)}`;

  const body = document.getElementById('sensitivityTableBody');
  body.innerHTML = s.rows.map(row => {
    const lowClass = row.low_pct === null ? '' : (row.low_pct > 0 ? 'up' : row.low_pct < 0 ? 'down' : '');
    const highClass = row.high_pct === null ? '' : (row.high_pct > 0 ? 'up' : row.high_pct < 0 ? 'down' : '');
    const lowText = row.low_pct === null ? '–' : `${row.low_pct > 0 ? '+' : ''}${row.low_pct}%`;
    const highText = row.high_pct === null ? '–' : `${row.high_pct > 0 ? '+' : ''}${row.high_pct}%`;
    return `
      <tr>
        <td>${escapeHtml(row.label)}</td>
        <td class="${lowClass}">${lowText}</td>
        <td>${formatNumber(row.baseline_value)} ${escapeHtml(row.unit)}</td>
        <td class="${highClass}">${highText}</td>
      </tr>
    `;
  }).join('');

  document.getElementById('sensitivityModalOverlay').hidden = false;
  document.body.style.overflow = 'hidden';
}

function initSensitivityModalClose() {
  const overlay = document.getElementById('sensitivityModalOverlay');
  const closeBtn = document.getElementById('sensitivityModalClose');
  if (!overlay || !closeBtn) return;
  const close = () => { overlay.hidden = true; document.body.style.overflow = ''; };
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });
}


function renderConfidenceBadge(conf) {
  const dot = document.getElementById('confidenceDot');
  const label = document.getElementById('confidenceLabel');
  if (!dot || !label || !conf) return;

  label.textContent = `${conf.overall_confidence}% Confidence`;
  dot.className = 'confidence-dot';
  if (conf.overall_confidence >= 80) dot.classList.add('good');
  else if (conf.overall_confidence >= 40) dot.classList.add('warn');
  else dot.classList.add('bad');
}

function initConfidenceBadge() {
  const badge = document.getElementById('confidenceBadge');
  if (badge) badge.addEventListener('click', openConfidenceModal);
}

function openConfidenceModal() {
  if (!state.latestConfidence) return;
  const conf = state.latestConfidence;

  document.getElementById('confidenceModalTitle').textContent = `${conf.overall_confidence}% Confidence`;
  document.getElementById('confidenceModalIntro').textContent =
    conf.overall_confidence >= 80
      ? "This parameter combination is within the range where the model's simplifying assumptions hold up well."
      : "This parameter combination pushes past where some of the model's simplifying assumptions hold up -- treat these numbers as a rough trend, not a precise prediction.";

  document.getElementById('confidenceReasonsList').innerHTML =
    conf.reasons.map(r => `<li>${escapeHtml(r)}</li>`).join('');
  document.getElementById('confidenceUnaffectedNote').textContent = conf.unaffected_note;

  document.getElementById('confidenceModalOverlay').hidden = false;
  document.body.style.overflow = 'hidden';
}

function initConfidenceModalClose() {
  const overlay = document.getElementById('confidenceModalOverlay');
  const closeBtn = document.getElementById('confidenceModalClose');
  if (!overlay || !closeBtn) return;
  const close = () => { overlay.hidden = true; document.body.style.overflow = ''; };
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });
}


function initAssumptionsModal() {
  const btn = document.getElementById('assumptionsBtn');
  const overlay = document.getElementById('assumptionsModalOverlay');
  const closeBtn = document.getElementById('assumptionsModalClose');
  if (!btn || !overlay || !closeBtn) return;

  const open = () => { overlay.hidden = false; document.body.style.overflow = 'hidden'; };
  const close = () => { overlay.hidden = true; document.body.style.overflow = ''; };

  btn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });
}


function initEquationModalClose() {
  const overlay = document.getElementById('equationModalOverlay');
  const closeBtn = document.getElementById('equationModalClose');
  if (!overlay || !closeBtn) return;
  const close = () => { overlay.hidden = true; document.body.style.overflow = ''; };
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });
}


/* ----------------------------------------------------------
   Graphs (Chart.js) — created once, updated in place on every
   simulate response so they animate smoothly rather than
   rebuilding from scratch each time. Colors now match the
   racing-red brand identity instead of the old blueprint-blue.
---------------------------------------------------------- */
function initCharts() {
  const commonOptions = (xLabel, yLabel) => ({
    responsive: true,
    aspectRatio: 2.1,
    animation: { duration: 250 },
    interaction: { mode: 'nearest', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => `${xLabel}: ${items[0].parsed.x}`,
          label: (item) => `${yLabel}: ${formatNumber(item.parsed.y)}`,
        },
      },
    },
    scales: {
      x: {
        type: 'linear',
        title: { display: true, text: xLabel, color: '#7a828c', font: { size: 10 } },
        grid: { color: '#262b31' },
        ticks: { color: '#7a828c', font: { size: 10 } },
      },
      y: {
        title: { display: true, text: yLabel, color: '#7a828c', font: { size: 10 } },
        grid: { color: '#262b31' },
        ticks: { color: '#7a828c', font: { size: 10 } },
      },
    },
  });

  const makeChart = (canvasId, label, xLabel, yLabel, color) => {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return null;
    return new Chart(ctx, {
      type: 'line',
      data: {
        datasets: [
          {
            label,
            data: [],
            borderColor: color,
            backgroundColor: `${color}22`,
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: color,
            fill: true,
            tension: 0.25,
          },
          {
            label: 'Current setting',
            data: [],
            showLine: false,
            pointRadius: 6,
            pointHoverRadius: 7,
            pointBackgroundColor: '#f5f6f7',
            pointBorderColor: color,
            pointBorderWidth: 2,
          },
        ],
      },
      options: commonOptions(xLabel, yLabel),
    });
  };

  state.charts.downforceSpeed = makeChart('graphDownforceSpeed', 'Downforce', 'Speed (km/h)', 'Downforce (N)', '#e10600');
  state.charts.dragSpeed = makeChart('graphDragSpeed', 'Drag', 'Speed (km/h)', 'Drag (N)', '#ef4444');
  state.charts.wingDownforce = makeChart('graphWingDownforce', 'Downforce', 'Wing Angle (°)', 'Downforce (N)', '#e10600');
  state.charts.wingDrag = makeChart('graphWingDrag', 'Drag', 'Wing Angle (°)', 'Drag (N)', '#ef4444');
}

function renderGraphs(graphs) {
  if (!graphs) return;
  updateChart(state.charts.downforceSpeed, graphs.downforce_vs_speed, state.params.vehicle_speed);
  updateChart(state.charts.dragSpeed, graphs.drag_vs_speed, state.params.vehicle_speed);
  updateChart(state.charts.wingDownforce, graphs.wing_angle_vs_downforce, state.params.front_wing_angle);
  updateChart(state.charts.wingDrag, graphs.wing_angle_vs_drag, state.params.front_wing_angle);
}

/* ----------------------------------------------------------
   Finds the graph data point closest to a given x -- used to
   place the "current setting" marker exactly ON the curve
   (never floating off it), even when the real parameter value
   falls between two plotted steps (e.g. speed=205 when the
   graph only has points every 10).
---------------------------------------------------------- */
function findNearestPoint(points, targetX) {
  if (!points || points.length === 0) return null;
  return points.reduce((closest, p) =>
    Math.abs(p.x - targetX) < Math.abs(closest.x - targetX) ? p : closest
  );
}

function updateChart(chart, points, targetX) {
  if (!chart || !points) return;
  chart.data.datasets[0].data = points;

  if (targetX !== undefined && targetX !== null) {
    const marker = findNearestPoint(points, targetX);
    chart.data.datasets[1].data = marker ? [marker] : [];
  }

  chart.update('none');
}

/* ----------------------------------------------------------
   Airflow stage -- drawn by airflow.js (AeroViz). This file only
   hands it the live parameters and the latest outputs from Flask.
---------------------------------------------------------- */
function startAirflowAnimation() {
  const canvasEl = document.getElementById('airflowCanvas');
  if (!canvasEl || !window.AeroViz) return;
  window.AeroViz.init(canvasEl, () => ({
    params: state.params,
    outputs: state.latestOutputs,
  }));
}

function initLayerChips() {
  document.querySelectorAll('.layer-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const on = chip.getAttribute('aria-pressed') !== 'true';
      chip.setAttribute('aria-pressed', String(on));
      if (window.AeroViz) window.AeroViz.setLayer(chip.dataset.layer, on);
    });
  });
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