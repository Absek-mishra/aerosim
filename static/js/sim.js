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
  loadFormulaPreset();
  syncControlsFromState();
  initWindDirectionControl();
  initResetButton();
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
  const VERSION = '1.1.0';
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
  state.previousParams = { ...state.params };
}

/* ----------------------------------------------------------
   Build sliders for every parameter except wind_direction
   (which uses the circular compass control instead).
---------------------------------------------------------- */
function buildStandardControls() {
  const container = document.getElementById('standardControls');
  const template = document.getElementById('sliderTemplate');
  if (!container || !template) return;

  Object.entries(state.parameterMeta).forEach(([id, meta]) => {
    if (id === 'wind_direction') return; // handled by the compass control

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

    await runSimulation(null);
  });
}

/* ----------------------------------------------------------
   Handle any single parameter change: update state, then
   debounce the backend call so fast slider dragging doesn't
   flood the network.
---------------------------------------------------------- */
function handleParamChange(paramId, value) {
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
    renderOutputs(data.outputs);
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
function renderOutputs(outputs) {
  const map = {
    outDownforce: outputs.downforce_n,
    outDrag: outputs.drag_n,
    outLift: outputs.lift_n,
    outTopSpeed: outputs.top_speed_kmh,
    outCornering: outputs.cornering_g,
    outEfficiency: outputs.efficiency,
  };

  Object.entries(map).forEach(([elId, value]) => {
    const el = document.getElementById(elId);
    if (!el) return;
    const previous = parseFloat(el.dataset.rawValue || 'NaN');
    el.textContent = formatNumber(value);
    el.dataset.rawValue = String(value);

    el.classList.remove('flash-up', 'flash-down');
    if (!Number.isNaN(previous)) {
      if (value > previous) el.classList.add('flash-up');
      else if (value < previous) el.classList.add('flash-down');
      setTimeout(() => el.classList.remove('flash-up', 'flash-down'), 600);
    }
  });

  const relEl = document.getElementById('relativeAirflowValue');
  if (relEl) relEl.textContent = formatNumber(outputs.relative_airflow_kmh);
}

function formatNumber(value) {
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
   Graphs (Chart.js) — created once, updated in place on every
   simulate response so they animate smoothly rather than
   rebuilding from scratch each time. Colors now match the
   racing-red brand identity instead of the old blueprint-blue.
---------------------------------------------------------- */
function initCharts() {
  const commonOptions = (xLabel, yLabel) => ({
    responsive: true,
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
        datasets: [{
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
        }],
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
  updateChart(state.charts.downforceSpeed, graphs.downforce_vs_speed);
  updateChart(state.charts.dragSpeed, graphs.drag_vs_speed);
  updateChart(state.charts.wingDownforce, graphs.wing_angle_vs_downforce);
  updateChart(state.charts.wingDrag, graphs.wing_angle_vs_drag);
}

function updateChart(chart, points) {
  if (!chart || !points) return;
  chart.data.datasets[0].data = points;
  chart.update('none');
}

/* ----------------------------------------------------------
   Airflow visualization (canvas)
   A detailed F1 car side-profile with:
     - animated streamlines that deflect around the wings/floor
     - a tyre contact patch under each wheel that darkens as
       downforce increases (more load pressing the tyre down)
     - a suspension "strut" at each wheel that visibly compresses
       as downforce increases
   Colors now match the racing-red brand identity. Airflow
   streamlines are kept in a cool blue for physical clarity —
   distinguishing "the air" from "the red car" — the same way
   real aero visualizations use color to separate flow from
   the object, regardless of the car's actual paint scheme.
---------------------------------------------------------- */
let particles = [];
let canvasEl, ctx2d;

// Smoothed (eased) load value used to animate the suspension/contact
// patch gently rather than snapping instantly on every backend update.
let displayLoadNormalized = 0;

// Rough ceiling used only to normalize downforce into a 0-1 "load" value
// for the visualization — not a physical limit, just a display scale.
const VISUAL_MAX_DOWNFORCE_N = 16000;

function startAirflowAnimation() {
  canvasEl = document.getElementById('airflowCanvas');
  if (!canvasEl) return;
  ctx2d = canvasEl.getContext('2d');

  resizeCanvasForDPR();
  window.addEventListener('resize', resizeCanvasForDPR);

  seedParticles();
  requestAnimationFrame(animationLoop);
}

function resizeCanvasForDPR() {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvasEl.getBoundingClientRect();
  canvasEl.width = 760 * dpr;
  canvasEl.height = 420 * dpr;
  ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function seedParticles() {
  particles = [];
  const laneCount = 14;
  for (let i = 0; i < laneCount; i++) {
    particles.push(makeParticle(i, laneCount));
  }
}

function makeParticle(index, laneCount) {
  const laneY = 60 + (index / (laneCount - 1)) * 300;
  return {
    x: Math.random() * -760,
    baseY: laneY,
    y: laneY,
    speedFactor: 0.6 + Math.random() * 0.5,
    length: 26 + Math.random() * 18,
  };
}

function animationLoop() {
  drawFrame();
  requestAnimationFrame(animationLoop);
}

function drawFrame() {
  if (!ctx2d) return;
  const W = 760, H = 420;

  ctx2d.clearRect(0, 0, W, H);

  const p = state.params;
  const frontWing = p.front_wing_angle ?? 18;
  const rearWing = p.rear_wing_angle ?? 22;
  const rideHeight = p.ride_height ?? 35;
  const speedKmh = (state.latestOutputs && state.latestOutputs.relative_airflow_kmh) || 200;
  const downforceN = (state.latestOutputs && state.latestOutputs.downforce_n) || 0;

  const speedNorm = Math.min(Math.max(speedKmh / 300, 0.12), 1.4);
  const groundGapPx = mapRange(rideHeight, 15, 75, 6, 26);
  const carY = 210; // vertical center of the car on the canvas
  const carLeft = 220, carRight = 560;

  // Ease the displayed load toward the real target each frame, so the
  // suspension/contact patch animate smoothly instead of jumping.
  const targetLoadNormalized = Math.min(Math.max(downforceN / VISUAL_MAX_DOWNFORCE_N, 0), 1);
  displayLoadNormalized += (targetLoadNormalized - displayLoadNormalized) * 0.08;

  drawTrack(W, H, carY, groundGapPx);
  drawCar(carLeft, carRight, carY, groundGapPx, frontWing, rearWing, displayLoadNormalized);
  drawParticles(W, H, carLeft, carRight, carY, groundGapPx, frontWing, rearWing, speedNorm);
}

function mapRange(value, inMin, inMax, outMin, outMax) {
  const t = (value - inMin) / (inMax - inMin);
  return outMin + Math.min(Math.max(t, 0), 1) * (outMax - outMin);
}

function drawTrack(W, H, carY, groundGapPx) {
  const groundY = carY + 34 + groundGapPx;
  ctx2d.strokeStyle = '#262b31';
  ctx2d.lineWidth = 2;
  ctx2d.beginPath();
  ctx2d.moveTo(0, groundY);
  ctx2d.lineTo(W, groundY);
  ctx2d.stroke();

  ctx2d.strokeStyle = 'rgba(225, 6, 0, 0.12)';
  ctx2d.setLineDash([10, 10]);
  ctx2d.beginPath();
  ctx2d.moveTo(0, groundY + 1);
  ctx2d.lineTo(W, groundY + 1);
  ctx2d.stroke();
  ctx2d.setLineDash([]);
}

function drawCar(left, right, carY, groundGapPx, frontWingDeg, rearWingDeg, loadNormalized) {
  const groundY = carY + 34 + groundGapPx;
  const bodyTop = carY - 18;
  const bodyBottom = carY + 14;

  ctx2d.save();
  ctx2d.fillStyle = '#1b1f24';
  ctx2d.strokeStyle = '#e10600';
  ctx2d.lineWidth = 1.5;

  // Main body silhouette (side profile: nose, cockpit hump, sidepod line)
  ctx2d.beginPath();
  ctx2d.moveTo(left, bodyBottom);
  ctx2d.lineTo(left - 26, bodyBottom - 6);          // nose tip
  ctx2d.lineTo(left + 10, bodyTop + 4);
  ctx2d.quadraticCurveTo(left + 60, bodyTop - 22, left + 130, bodyTop - 24); // cockpit hump
  ctx2d.quadraticCurveTo(right - 90, bodyTop - 20, right - 40, bodyTop + 2);
  ctx2d.lineTo(right + 6, bodyBottom - 10);
  ctx2d.lineTo(right - 10, bodyBottom);
  ctx2d.closePath();
  ctx2d.fill();
  ctx2d.stroke();

  // Sidepod intake line (small detail, purely visual)
  ctx2d.beginPath();
  ctx2d.moveTo(left + 150, bodyTop - 8);
  ctx2d.lineTo(left + 175, bodyTop + 6);
  ctx2d.strokeStyle = 'rgba(225, 6, 0, 0.5)';
  ctx2d.lineWidth = 1;
  ctx2d.stroke();

  // Front wing — tilts visually with front wing angle
  const frontWingTilt = mapRange(frontWingDeg, 0, 40, 0, 14);
  ctx2d.save();
  ctx2d.strokeStyle = '#e10600';
  ctx2d.lineWidth = 3;
  ctx2d.beginPath();
  ctx2d.moveTo(left - 30, bodyBottom + 2);
  ctx2d.lineTo(left - 2, bodyBottom + 2 - frontWingTilt * 0.3);
  ctx2d.stroke();
  ctx2d.restore();

  // Rear wing — height/tilt visually reflects rear wing angle
  const rearWingHeight = mapRange(rearWingDeg, 0, 40, 14, 46);
  ctx2d.save();
  ctx2d.strokeStyle = '#e10600';
  ctx2d.lineWidth = 3;
  ctx2d.beginPath();
  ctx2d.moveTo(right + 4, bodyTop + 6);
  ctx2d.lineTo(right + 4, bodyTop + 6 - rearWingHeight);
  ctx2d.stroke();
  ctx2d.beginPath();
  ctx2d.moveTo(right - 8, bodyTop + 6 - rearWingHeight);
  ctx2d.lineTo(right + 16, bodyTop + 6 - rearWingHeight);
  ctx2d.stroke();
  ctx2d.restore();

  // Wheel + suspension strut + contact patch, one pair for front/rear.
  const wheelXs = [left + 6, right - 24];
  const baseStrutLength = 16;
  // Suspension visually compresses up to ~55% at maximum simulated load.
  const strutLength = baseStrutLength * (1 - loadNormalized * 0.55);
  const wheelCenterY = groundY - 4 - strutLength;

  wheelXs.forEach((wx) => {
    // Strut (suspension) line from the body down to the wheel center.
    ctx2d.strokeStyle = loadNormalized > 0.05 ? '#c9ced4' : '#4d545c';
    ctx2d.lineWidth = 2;
    ctx2d.beginPath();
    ctx2d.moveTo(wx, bodyBottom);
    ctx2d.lineTo(wx, wheelCenterY);
    ctx2d.stroke();

    // Wheel
    ctx2d.fillStyle = '#0a0c0e';
    ctx2d.strokeStyle = '#4d545c';
    ctx2d.lineWidth = 1.5;
    ctx2d.beginPath();
    ctx2d.arc(wx, wheelCenterY, 16, 0, Math.PI * 2);
    ctx2d.fill();
    ctx2d.stroke();

    // Contact patch: widens and darkens toward racing-red as load increases,
    // representing more of the tyre being pressed into the track surface.
    const patchWidth = mapRange(loadNormalized, 0, 1, 14, 30);
    const patchAlpha = mapRange(loadNormalized, 0, 1, 0.15, 0.9);
    ctx2d.fillStyle = `rgba(225, 6, 0, ${patchAlpha.toFixed(2)})`;
    ctx2d.beginPath();
    ctx2d.ellipse(wx, groundY - 1, patchWidth / 2, 3, 0, 0, Math.PI * 2);
    ctx2d.fill();
  });

  // Floor / ground-effect gap indicator
  ctx2d.strokeStyle = 'rgba(225, 6, 0, 0.4)';
  ctx2d.lineWidth = 1;
  ctx2d.setLineDash([3, 4]);
  ctx2d.beginPath();
  ctx2d.moveTo(left, bodyBottom);
  ctx2d.lineTo(right, bodyBottom);
  ctx2d.stroke();
  ctx2d.setLineDash([]);

  ctx2d.restore();
}

function drawParticles(W, H, carLeft, carRight, carY, groundGapPx, frontWingDeg, rearWingDeg, speedNorm) {
  const bodyTop = carY - 40;
  const bodyBottom = carY + 20 + groundGapPx;
  const wingInfluence = mapRange(frontWingDeg + rearWingDeg, 0, 80, 0.15, 0.9);

  ctx2d.lineCap = 'round';

  particles.forEach((particle) => {
    particle.x += (2.2 + speedNorm * 4.2) * particle.speedFactor;
    if (particle.x > W + 40) {
      Object.assign(particle, makeParticle(0, 1));
      particle.x = -40;
      particle.baseY = 60 + Math.random() * 300;
      particle.y = particle.baseY;
    }

    // Deflect particles that pass near the top of the car (over the
    // wings/body) upward-then-down, and slightly accelerate/compress
    // particles passing underneath (ground-effect floor).
    let y = particle.baseY;
    const overCar = particle.x > carLeft - 40 && particle.x < carRight + 60;

    if (overCar) {
      const isUpperLane = particle.baseY < carY;
      const isLowerLane = particle.baseY > bodyBottom - 10 && particle.baseY < bodyBottom + 30;

      if (isUpperLane) {
        const proximity = 1 - Math.min(Math.abs(particle.baseY - bodyTop) / 60, 1);
        y = particle.baseY - proximity * wingInfluence * 18;
      } else if (isLowerLane) {
        // Ground-effect: narrower gap -> tighter, faster-looking lane
        const squeeze = mapRange(groundGapPx, 6, 26, 10, 2);
        y = bodyBottom + (particle.baseY - bodyBottom) * (squeeze / 14);
      }
    }

    particle.y = y;

    // Airflow kept in a cool blue, deliberately distinct from the car's
    // racing-red, so "the air" and "the car" read as two different things.
    const alpha = overCar ? 0.85 : 0.35;
    const grad = ctx2d.createLinearGradient(particle.x - particle.length, particle.y, particle.x, particle.y);
    grad.addColorStop(0, 'rgba(94, 200, 245, 0)');
    grad.addColorStop(1, `rgba(94, 200, 245, ${alpha})`);

    ctx2d.strokeStyle = grad;
    ctx2d.lineWidth = 1.6;
    ctx2d.beginPath();
    ctx2d.moveTo(particle.x - particle.length, particle.y);
    ctx2d.lineTo(particle.x, particle.y);
    ctx2d.stroke();

    // Arrowhead
    ctx2d.fillStyle = `rgba(94, 200, 245, ${alpha})`;
    ctx2d.beginPath();
    ctx2d.moveTo(particle.x, particle.y);
    ctx2d.lineTo(particle.x - 6, particle.y - 3);
    ctx2d.lineTo(particle.x - 6, particle.y + 3);
    ctx2d.closePath();
    ctx2d.fill();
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