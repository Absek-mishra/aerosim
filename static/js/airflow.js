// ============================================================
// AeroSim - Airflow stage renderer (vanilla canvas, no libraries)
//
// Everything drawn here is driven by the same numbers the physics
// engine returns:
//   - wing angles tilt the real wing elements
//   - ride height sets the floor-to-ground gap (exaggerated so it is visible)
//   - relative airflow speed sets how fast the air and wheels move
//   - downforce / drag set the size of the force arrows, the pressure
//     shading and how far the body squats on its suspension
//   - the air speeds up under the floor as the gap closes (flow is
//     squeezed into a smaller gap, so the same air has to move faster)
//
// It is an illustration of the model, not CFD. The page says so.
// ============================================================
(function () {
  'use strict';

  // ---- Logical drawing size (canvas is scaled to fit its container) ----
  const W = 1000;
  const H = 470;
  const GROUND = 402;      // y of the road surface
  const S = 1.2;           // car scale (pixels per car-unit)
  const X0 = 196;          // x of the nose tip
  const STEP = 5;          // horizontal resolution of the flow-field arrays
  const N = Math.ceil(W / STEP) + 1;

  // Display scales only. They set how big the arrows/shading get.
  const VISUAL_MAX_DOWNFORCE_N = 16000;
  const VISUAL_MAX_DRAG_N = 9000;

  const layers = { airflow: true, pressure: true, forces: true };

  // ---- Car profile in car units: u along the car from the nose tip, h above the floor ----
  const TOP = [
    [0, 20], [26, 26], [80, 33], [150, 40], [188, 46], [212, 58], [238, 72],
    [272, 70], [300, 80], [326, 96], [352, 100], [372, 96], [410, 80],
    [452, 62], [496, 50], [514, 46],
  ];
  const FLOOR_START = 40;
  const DIFFUSER_START = 420;
  const CAR_END = 514;
  const DIFFUSER_RISE = 34;
  const FRONT_WHEEL_U = 72;
  const REAR_WHEEL_U = 408;
  const FRONT_R = 33 * S;
  const REAR_R = 35 * S;

  let canvas, ctx, getData;
  let dpr = 1;
  let last = 0;
  let time = 0;
  let wheelAngle = 0;
  let loadSmooth = 0;
  let dragSmooth = 0;
  let gapSmooth = null;
  let frontSmooth = 18;
  let rearSmooth = 22;
  let particles = [];
  let lanes = [];
  let streaks = [];
  let reduceMotion = false;

  // Flow-field arrays, rebuilt each frame (cheap: ~200 entries)
  const topAbove = new Float32Array(N);
  const topBlur = new Float32Array(N);
  const cover = new Float32Array(N);
  const coverBlur = new Float32Array(N);
  const floorAbove = new Float32Array(N);
  const scratch = new Float32Array(N);

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mapRange = (v, a, b, c, d) => lerp(c, d, clamp((v - a) / (b - a), 0, 1));
  const smooth = (t) => t * t * (3 - 2 * t);
  const deg = (d) => (d * Math.PI) / 180;

  // ------------------------------------------------------------
  // Setup
  // ------------------------------------------------------------
  function init(canvasEl, dataGetter) {
    canvas = canvasEl;
    getData = dataGetter;
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    resize();
    window.addEventListener('resize', resize);
    buildLanes();
    buildStreaks();
    last = performance.now();
    requestAnimationFrame(loop);
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  }

  function setLayer(name, on) {
    if (name in layers) layers[name] = !!on;
  }

  function buildLanes() {
    lanes = [];
    particles = [];
    const overCount = 26;
    const underCount = 6;
    for (let k = 0; k < overCount; k++) {
      lanes.push({ over: true, rank: k, count: overCount, phase: Math.random() * 6.28, h0: 0 });
    }
    for (let j = 0; j < underCount; j++) {
      lanes.push({ over: false, rank: j, count: underCount, phase: Math.random() * 6.28, h0: 0 });
    }
    lanes.forEach((lane, idx) => {
      const perLane = lane.over ? 3 : 4;
      for (let p = 0; p < perLane; p++) {
        particles.push({
          lane,
          x: -60 + ((p + (idx % 3) * 0.33) / perLane) * (W + 120),
          jitter: 0.9 + Math.random() * 0.25,
        });
      }
    });
  }

  function buildStreaks() {
    streaks = [];
    for (let i = 0; i < 26; i++) {
      streaks.push({
        x: Math.random() * W,
        y: 20 + Math.random() * (GROUND - 60),
        len: 40 + Math.random() * 120,
        depth: 0.25 + Math.random() * 0.6,
      });
    }
  }

  // ------------------------------------------------------------
  // Car geometry helpers
  // ------------------------------------------------------------
  function topProfile(u) {
    if (u <= TOP[0][0]) return TOP[0][1];
    for (let i = 1; i < TOP.length; i++) {
      if (u <= TOP[i][0]) {
        const t = (u - TOP[i - 1][0]) / (TOP[i][0] - TOP[i - 1][0]);
        return lerp(TOP[i - 1][1], TOP[i][1], t);
      }
    }
    return TOP[TOP.length - 1][1];
  }

  function diffuserRise(u) {
    if (u <= DIFFUSER_START) return 0;
    return clamp((u - DIFFUSER_START) / (CAR_END - DIFFUSER_START), 0, 1) * DIFFUSER_RISE;
  }

  function boxBlur(arr, radius, passes) {
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < N; i++) {
        let sum = 0;
        let cnt = 0;
        for (let k = -radius; k <= radius; k++) {
          const j = i + k;
          if (j >= 0 && j < N) { sum += arr[j]; cnt++; }
        }
        scratch[i] = sum / cnt;
      }
      arr.set(scratch);
    }
  }

  // Heights (pixels above the road) of everything the air has to get around.
  function buildField(f) {
    const frontWingTop = (20 + 70 * Math.sin(deg(f.frontWingDeg * 0.8))) * S;
    const rearFlapDeg = 6 + f.rearAngle * 0.6 + f.rearAngle * 0.5;
    const rearWingTop = (98 + 30 * Math.sin(deg(rearFlapDeg))) * S;

    for (let i = 0; i < N; i++) {
      const x = i * STEP;
      const u = (x - X0) / S;
      let h = 0;
      let cv = 0;
      if (u >= -24 && u <= CAR_END + 16) {
        const bodyH = topProfile(clamp(u, 0, CAR_END));
        h = f.gap + bodyH * S;
        if (u < 62) h = Math.max(h, f.gap + frontWingTop - 4 * S);
        if (u > 474) h = Math.max(h, f.gap + rearWingTop);
        if (u >= -24) cv = u < FLOOR_START ? smooth(clamp((u + 24) / 64, 0, 1)) * 0.35 : 1;
        if (u > CAR_END) cv = 0.6;
      }
      // wheels
      const fx = X0 + FRONT_WHEEL_U * S;
      const rx = X0 + REAR_WHEEL_U * S;
      const dfx = x - fx;
      const drx = x - rx;
      if (Math.abs(dfx) < FRONT_R) h = Math.max(h, FRONT_R + Math.sqrt(FRONT_R * FRONT_R - dfx * dfx));
      if (Math.abs(drx) < REAR_R) h = Math.max(h, REAR_R + Math.sqrt(REAR_R * REAR_R - drx * drx));
      topAbove[i] = h;
      cover[i] = cv;
      floorAbove[i] = f.gap + diffuserRise(clamp(u, FLOOR_START, CAR_END)) * S;
    }
    topBlur.set(topAbove);
    boxBlur(topBlur, 7, 3);
    coverBlur.set(cover);
    boxBlur(coverBlur, 6, 2);
  }

  function field(arr, x) {
    const t = clamp(x / STEP, 0, N - 1.001);
    const i = Math.floor(t);
    return lerp(arr[i], arr[i + 1], t - i);
  }

  // Height above the road of a streamline at x, and its relative speed.
  const out = { h: 0, m: 1 };
  function sampleLane(lane, x, f) {
    const hb = field(topBlur, x);
    const cb = field(coverBlur, x);
    if (lane.over) {
      const hRef = f.noseTop + 2;
      const lift = Math.max(0, hb + 12 - hRef);
      const above = Math.max(0, lane.h0 - hRef);
      const disp = lift * Math.exp(-above / 175);
      out.h = lane.h0 + disp;
      out.m = 1 + 0.5 * clamp(disp / 70, 0, 1);
    } else {
      const fa = field(floorAbove, x);
      const target = ((lane.rank + 0.5) / lane.count) * fa * 0.94;
      out.h = lerp(lane.h0, target, cb);
      const ratio = f.noseBottom / Math.max(fa, 3);
      out.m = 1 + (ratio - 1) * cb * 0.55;
    }
    // Wake behind the car: slower and more turbulent, stronger with drag and rear wing
    const wakeStart = X0 + (CAR_END + 20) * S;
    if (x > wakeStart) {
      const decay = Math.exp(-(x - wakeStart) / 170);
      const amp = (1.5 + 6 * f.dragNorm + 3 * f.rearNorm) * decay;
      const near = lane.over ? clamp(1 - (lane.h0 - f.noseTop) / 220, 0.15, 1) : 1;
      out.h += Math.sin(x * 0.05 - time * 5 + lane.phase) * amp * near;
      out.m *= 1 - 0.32 * decay * near;
    }
    out.m = clamp(out.m, 0.4, 3.2);
    return out;
  }

  // ------------------------------------------------------------
  // Frame
  // ------------------------------------------------------------
  function loop(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    time += dt;
    draw(dt);
    requestAnimationFrame(loop);
  }

  function readFrame(dt) {
    const d = getData ? getData() : {};
    const p = d.params || {};
    const o = d.outputs || {};
    const ride = p.ride_height != null ? p.ride_height : 35;
    const front = p.front_wing_angle != null ? p.front_wing_angle : 18;
    const rear = p.rear_wing_angle != null ? p.rear_wing_angle : 22;
    const downforce = o.downforce_n || 0;
    const drag = o.drag_n || 0;
    const rel = o.relative_airflow_kmh != null ? o.relative_airflow_kmh : (p.vehicle_speed != null ? p.vehicle_speed : 200);

    const k = 1 - Math.exp(-dt * 7);
    const loadT = clamp(downforce / VISUAL_MAX_DOWNFORCE_N, 0, 1);
    const dragT = clamp(drag / VISUAL_MAX_DRAG_N, 0, 1);
    loadSmooth += (loadT - loadSmooth) * k;
    dragSmooth += (dragT - dragSmooth) * k;
    const gapT = mapRange(ride, 15, 75, 7, 30);
    gapSmooth = gapSmooth == null ? gapT : gapSmooth + (gapT - gapSmooth) * k;
    frontSmooth += (front - frontSmooth) * k;
    rearSmooth += (rear - rearSmooth) * k;

    const gap = Math.max(3, gapSmooth - loadSmooth * 3);
    const f = {
      gap,
      rideMm: ride,
      frontWingDeg: frontSmooth,
      rearAngle: rearSmooth,
      loadNorm: loadSmooth,
      dragNorm: dragSmooth,
      rearNorm: rearSmooth / 40,
      speedKmh: rel,
      speedNorm: Math.max(rel / 300, 0.03),
      downforce,
      drag,
      floorY: GROUND - gap,
      noseTop: gap + 20 * S,
      noseBottom: gap + 14 * S,
      ground: p.weather === 'wet' ? 'wet' : 'dry',
    };
    return f;
  }

  function assignLaneHeights(f) {
    const topLimit = GROUND - 26;
    lanes.forEach((lane) => {
      if (lane.over) {
        const t = lane.rank / (lane.count - 1);
        const start = f.noseTop + 6;
        lane.h0 = start + Math.pow(t, 2.1) * (topLimit - start);
      } else {
        const t = lane.rank / (lane.count - 1);
        lane.h0 = 5 + t * Math.max(2, f.noseBottom - 8);
      }
    });
  }

  function draw(dt) {
    const f = readFrame(dt);
    buildField(f);
    assignLaneHeights(f);

    const speedPx = reduceMotion ? 0 : (60 + f.speedNorm * 520) * dt;   // ground speed in px for this frame
    wheelAngle -= speedPx / ((FRONT_R + REAR_R) / 2);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    drawBackdrop(f, speedPx);
    if (layers.pressure) drawPressure(f);
    if (layers.airflow) drawAirflow(f, speedPx, dt);
    drawCar(f);
    drawRideHeightMarker(f);
    if (layers.forces) drawForces(f);
  }

  // ------------------------------------------------------------
  // Backdrop: sky, speed streaks, road with moving markings
  // ------------------------------------------------------------
  function drawBackdrop(f, speedPx) {
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0, '#07090c');
    sky.addColorStop(0.7, '#0f1318');
    sky.addColorStop(1, '#171c22');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, GROUND);

    // faint engineering grid
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = GROUND - 60; y > 0; y -= 60) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    for (let x = 0; x < W; x += 100) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, GROUND); }
    ctx.stroke();

    // parallax streaks give a sense of speed
    ctx.lineCap = 'round';
    streaks.forEach((s) => {
      s.x += speedPx * s.depth * 0.9;
      if (s.x - s.len > W) { s.x = -20; s.y = 20 + Math.random() * (GROUND - 60); }
      const a = 0.05 + 0.1 * s.depth * Math.min(1, f.speedNorm * 1.3);
      const g = ctx.createLinearGradient(s.x - s.len, 0, s.x, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, `rgba(255,255,255,${a.toFixed(3)})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 1 + s.depth;
      ctx.beginPath();
      ctx.moveTo(s.x - s.len, s.y);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    });

    // road
    const road = ctx.createLinearGradient(0, GROUND, 0, H);
    road.addColorStop(0, f.ground === 'wet' ? '#1b2530' : '#1a1d21');
    road.addColorStop(1, '#0a0b0d');
    ctx.fillStyle = road;
    ctx.fillRect(0, GROUND, W, H - GROUND);

    // kerb line + moving centre dashes (ground moves with the air in the car's frame)
    ctx.fillStyle = 'rgba(225,6,0,0.55)';
    ctx.fillRect(0, GROUND, W, 2);
    const dashOffset = (time * (60 + f.speedNorm * 520)) % 120;
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let x = -120 + (reduceMotion ? 0 : dashOffset); x < W; x += 120) {
      ctx.fillRect(x, GROUND + 38, 56, 3);
    }
    if (f.ground === 'wet') {
      const sheen = ctx.createLinearGradient(0, GROUND, 0, H);
      sheen.addColorStop(0, 'rgba(120,170,220,0.16)');
      sheen.addColorStop(1, 'rgba(120,170,220,0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, GROUND, W, H - GROUND);
    }
  }

  // ------------------------------------------------------------
  // Pressure shading. Intensity scales with computed downforce.
  // ------------------------------------------------------------
  function drawPressure(f) {
    const load = f.loadNorm;
    const groundShare = mapRange(f.rideMm, 15, 75, 1, 0.35);
    const fx0 = X0 + FLOOR_START * S;
    const fx1 = X0 + (CAR_END + 6) * S;

    // low pressure under the floor
    const a = 0.1 + 0.5 * load * groundShare;
    const g = ctx.createLinearGradient(0, f.floorY, 0, GROUND);
    g.addColorStop(0, `rgba(70,140,255,${a.toFixed(3)})`);
    g.addColorStop(1, `rgba(70,140,255,${(a * 0.25).toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(fx0, f.floorY);
    ctx.lineTo(X0 + DIFFUSER_START * S, f.floorY);
    ctx.lineTo(fx1, f.floorY - DIFFUSER_RISE * S);
    ctx.lineTo(fx1, GROUND);
    ctx.lineTo(fx0, GROUND);
    ctx.closePath();
    ctx.fill();

    // high pressure on top of the wings
    const hot = 0.1 + 0.45 * load;
    const blob = (cx, cy, r, alpha) => {
      const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      rg.addColorStop(0, `rgba(255,70,50,${alpha.toFixed(3)})`);
      rg.addColorStop(1, 'rgba(255,70,50,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    };
    blob(X0 + 20 * S, f.floorY - 34 * S, 62 + 22 * load, hot * 0.9);
    blob(X0 + 504 * S, f.floorY - 112 * S, 70 + 28 * load, hot);
    blob(X0 + 20 * S, f.floorY - 14 * S, 20 + 20 * f.dragNorm, 0.15 + 0.4 * f.dragNorm);
  }

  // ------------------------------------------------------------
  // Airflow particles
  // ------------------------------------------------------------
  function flowColor(m, alpha) {
    const t = clamp((m - 0.85) / 1.9, 0, 1);
    let r, g, b;
    if (t < 0.5) {
      const u = t / 0.5;
      r = lerp(80, 255, u); g = lerp(190, 232, u); b = lerp(255, 190, u);
    } else {
      const u = (t - 0.5) / 0.5;
      r = 255; g = lerp(232, 70, u); b = lerp(190, 48, u);
    }
    return `rgba(${r | 0},${g | 0},${b | 0},${alpha.toFixed(3)})`;
  }

  function drawAirflow(f, speedPx, dt) {
    const trailPts = 22;
    const spacing = 4 + f.speedNorm * 5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    particles.forEach((pt) => {
      // advance using the local speed multiplier
      const head = sampleLane(pt.lane, pt.x, f);
      pt.x += speedPx * 1.0 * head.m * pt.jitter;
      if (pt.x > W + 30) pt.x = -30 - Math.random() * 60;

      let px = null;
      let py = null;
      for (let k = 0; k < trailPts; k++) {
        const x = pt.x - k * spacing;
        if (x < -10 || x > W + 10) { px = null; continue; }
        const s = sampleLane(pt.lane, x, f);
        const y = GROUND - s.h;
        if (px !== null) {
          const fade = Math.pow(1 - k / trailPts, 1.4);
          ctx.strokeStyle = flowColor(s.m, 0.55 * fade);
          ctx.lineWidth = 0.7 + 1.7 * fade;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        px = x;
        py = y;
      }
    });
    ctx.restore();
  }

  // ------------------------------------------------------------
  // The car
  // ------------------------------------------------------------
  function P(f, u, h) {
    return [X0 + u * S, f.floorY - h * S];
  }

  function smoothLine(points) {
    // Catmull-Rom through points, as a canvas path (does not begin/close)
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      const c1x = p1[0] + (p2[0] - p0[0]) / 6;
      const c1y = p1[1] + (p2[1] - p0[1]) / 6;
      const c2x = p2[0] - (p3[0] - p1[0]) / 6;
      const c2y = p2[1] - (p3[1] - p1[1]) / 6;
      ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2[0], p2[1]);
    }
  }

  function drawWingElement(f, u, h, chord, angleDeg, thick, color) {
    // Leading edge at the left (front of the car), trailing edge raised for downforce
    const [x, y] = P(f, u, h);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-deg(angleDeg));
    ctx.fillStyle = color;
    ctx.beginPath();
    const L = chord * S;
    const T = thick * S;
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(L * 0.25, -T * 1.2, L, -T * 0.2);
    ctx.lineTo(L, T * 0.2);
    ctx.quadraticCurveTo(L * 0.3, T * 0.9, 0, T * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawWheel(f, u, R, spin) {
    const cx = X0 + u * S;
    const cy = GROUND - R;

    // contact patch, widens and darkens with load
    const pw = mapRange(f.loadNorm, 0, 1, 16, 34);
    const pa = mapRange(f.loadNorm, 0, 1, 0.2, 0.9);
    ctx.fillStyle = `rgba(225,6,0,${pa.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(cx, GROUND + 1, pw, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // tyre
    ctx.fillStyle = '#0b0c0e';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2a2f36';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.9, 0, Math.PI * 2);
    ctx.stroke();

    // rim
    const rimR = R * 0.62;
    const rg = ctx.createRadialGradient(cx - rimR * 0.3, cy - rimR * 0.3, 2, cx, cy, rimR);
    rg.addColorStop(0, '#9aa1a9');
    rg.addColorStop(1, '#3b4047');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, rimR, 0, Math.PI * 2);
    ctx.fill();

    // spokes fade into a blur at speed
    const spokeAlpha = 1 - mapRange(f.speedKmh, 120, 300, 0, 0.85);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(spin);
    ctx.strokeStyle = `rgba(14,16,19,${spokeAlpha.toFixed(2)})`;
    ctx.lineWidth = 4.5;
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.moveTo(rimR * 0.2, 0);
      ctx.lineTo(rimR * 0.95, 0);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = '#d7dbe0';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e10600';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rimR + 1, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawCar(f) {
    // soft shadow on the road
    const sh = ctx.createRadialGradient(X0 + 260 * S, GROUND + 6, 10, X0 + 260 * S, GROUND + 6, 340);
    sh.addColorStop(0, 'rgba(0,0,0,0.55)');
    sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(0, 0);
    ctx.fillStyle = sh;
    ctx.fillRect(X0 - 80, GROUND - 4, 740, 40);
    ctx.restore();

    // suspension arms (drawn first, body covers the inner ends)
    ctx.strokeStyle = '#59616b';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    [[FRONT_WHEEL_U, FRONT_R], [REAR_WHEEL_U, REAR_R]].forEach(([u, R]) => {
      const cx = X0 + u * S;
      const cy = GROUND - R;
      const [bx, by] = P(f, u, 18);
      const [bx2, by2] = P(f, u, 6);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(bx - 14, by);
      ctx.moveTo(cx, cy);
      ctx.lineTo(bx2 + 14, by2);
      ctx.stroke();
    });

    // ---- floor, plank and diffuser ----
    const fl0 = P(f, FLOOR_START, 0);
    const fl1 = P(f, DIFFUSER_START, 0);
    const fl2 = P(f, CAR_END, DIFFUSER_RISE);
    ctx.fillStyle = '#0d0f12';
    ctx.strokeStyle = '#2b3037';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fl0[0], fl0[1] - 2 * S);
    ctx.lineTo(fl0[0], fl0[1]);
    ctx.lineTo(fl1[0], fl1[1]);
    ctx.lineTo(fl2[0], fl2[1]);
    ctx.lineTo(fl2[0], fl2[1] - 10 * S);
    ctx.lineTo(fl1[0], fl1[1] - 3 * S);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // diffuser fins
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    for (let i = 1; i < 5; i++) {
      const u = DIFFUSER_START + (i / 5) * (CAR_END - DIFFUSER_START);
      const a = P(f, u, diffuserRise(u));
      const b = P(f, u, diffuserRise(u) + 6);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }

    // ---- body ----
    const top = TOP.map(([u, h]) => P(f, u, h));
    const body = ctx.createLinearGradient(0, f.floorY - 100 * S, 0, f.floorY);
    body.addColorStop(0, '#ff3a2c');
    body.addColorStop(0.55, '#d10a02');
    body.addColorStop(1, '#6e0602');
    ctx.fillStyle = body;
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    smoothLine(top);
    const rearTip = P(f, CAR_END, 34);
    ctx.lineTo(rearTip[0], rearTip[1]);
    const b1 = P(f, 440, 8);
    ctx.lineTo(b1[0], b1[1]);
    const b2 = P(f, 400, 1);
    ctx.lineTo(b2[0], b2[1]);
    const b3 = P(f, FLOOR_START, 1);
    ctx.lineTo(b3[0], b3[1]);
    const b4 = P(f, 14, 8);
    ctx.lineTo(b4[0], b4[1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // top highlight
    ctx.save();
    ctx.beginPath();
    smoothLine(top);
    const hl = ctx.createLinearGradient(X0, 0, X0 + 520 * S, 0);
    hl.addColorStop(0, 'rgba(255,255,255,0.0)');
    hl.addColorStop(0.5, 'rgba(255,255,255,0.55)');
    hl.addColorStop(1, 'rgba(255,255,255,0.05)');
    ctx.strokeStyle = hl;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // sidepod
    const pod = [[196, 6], [200, 28], [236, 50], [300, 56], [366, 46], [404, 26], [414, 8]].map(([u, h]) => P(f, u, h));
    const podGrad = ctx.createLinearGradient(0, pod[3][1], 0, f.floorY);
    podGrad.addColorStop(0, 'rgba(120,6,2,0.55)');
    podGrad.addColorStop(1, 'rgba(40,2,1,0.75)');
    ctx.fillStyle = podGrad;
    ctx.beginPath();
    smoothLine(pod);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // sidepod inlet
    const inlet = [[206, 22], [220, 44], [238, 46], [232, 24]].map(([u, h]) => P(f, u, h));
    ctx.fillStyle = '#070809';
    ctx.beginPath();
    ctx.moveTo(inlet[0][0], inlet[0][1]);
    inlet.slice(1).forEach((p) => ctx.lineTo(p[0], p[1]));
    ctx.closePath();
    ctx.fill();

    // white livery stripe along the nose and engine cover
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    const stripe = [[6, 18], [60, 27], [140, 35], [186, 40]].map(([u, h]) => P(f, u, h));
    smoothLine(stripe);
    ctx.stroke();
    ctx.beginPath();
    const stripe2 = [[336, 90], [360, 92], [410, 76], [460, 58]].map(([u, h]) => P(f, u, h));
    smoothLine(stripe2);
    ctx.stroke();

    // cockpit, helmet and halo
    const [hx, hy] = P(f, 262, 82);
    ctx.fillStyle = '#0a0b0d';
    ctx.beginPath();
    ctx.ellipse(hx, hy + 6, 30, 11, 0, Math.PI, 0);
    ctx.fill();
    const helmetR = 10.5 * S * 0.85;
    ctx.save();
    ctx.beginPath();
    ctx.arc(hx, hy - 2, helmetR, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#f2f4f6';
    ctx.fillRect(hx - helmetR, hy - 2 - helmetR, helmetR * 2, helmetR * 2);
    ctx.fillStyle = '#e10600';
    ctx.fillRect(hx - helmetR, hy + 3, helmetR * 2, 3);
    ctx.fillStyle = '#0d1014';
    ctx.beginPath();
    ctx.ellipse(hx - helmetR * 0.55, hy - 2.5, helmetR * 0.85, 3.4, -0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#1b1f24';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    const halo = [[232, 72], [244, 96], [272, 104], [300, 84]].map(([u, h]) => P(f, u, h));
    smoothLine(halo);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // engine airbox
    const air = [[322, 94], [340, 112], [362, 112], [368, 96]].map(([u, h]) => P(f, u, h));
    ctx.fillStyle = '#0d0f12';
    ctx.beginPath();
    ctx.moveTo(air[0][0], air[0][1]);
    ctx.quadraticCurveTo(air[1][0], air[1][1], air[2][0], air[2][1]);
    ctx.lineTo(air[3][0], air[3][1]);
    ctx.closePath();
    ctx.fill();

    drawFrontWing(f);
    drawRearWing(f);
    drawWheel(f, REAR_WHEEL_U, REAR_R, wheelAngle);
    drawWheel(f, FRONT_WHEEL_U, FRONT_R, wheelAngle);
  }

  function drawFrontWing(f) {
    const plate = [[-24, 3], [62, 3], [66, 10], [30, 25], [-24, 19]].map(([u, h]) => P(f, u, h));
    ctx.fillStyle = 'rgba(12,14,17,0.82)';
    ctx.strokeStyle = '#e10600';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(plate[0][0], plate[0][1]);
    plate.slice(1).forEach((p) => ctx.lineTo(p[0], p[1]));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const a = f.frontWingDeg * 0.8;
    drawWingElement(f, -20, 7, 72, a, 3.4, '#eceff2');
    drawWingElement(f, -6, 11, 56, a + 7 + f.frontWingDeg * 0.15, 2.8, '#c9cfd6');
    drawWingElement(f, 8, 15, 44, a + 15 + f.frontWingDeg * 0.3, 2.4, '#a9b0b8');
  }

  function drawRearWing(f) {
    // pylons holding the wing to the tail
    ctx.strokeStyle = '#14171b';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    [[498, 46, 498, 80], [512, 44, 512, 78]].forEach(([u1, h1, u2, h2]) => {
      const a = P(f, u1, h1);
      const b = P(f, u2, h2);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    });

    // endplate: see-through so the element angles stay readable
    const ep = [[474, 74], [528, 78], [536, 100], [532, 114], [482, 112], [472, 92]].map(([u, h]) => P(f, u, h));
    ctx.fillStyle = 'rgba(14,16,19,0.45)';
    ctx.strokeStyle = '#e10600';
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ep[0][0], ep[0][1]);
    ep.slice(1).forEach((p) => ctx.lineTo(p[0], p[1]));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const main = 6 + f.rearAngle * 0.6;
    drawWingElement(f, 480, 84, 50, main, 4.2, '#eceff2');
    drawWingElement(f, 490, 97, 42, main + f.rearAngle * 0.5, 3.4, '#c9cfd6');
  }

  // ------------------------------------------------------------
  // Ride height dimension marker (drawing exaggerated, number is real)
  // ------------------------------------------------------------
  function drawRideHeightMarker(f) {
    const x = X0 + 238 * S;
    const y0 = f.floorY;
    const y1 = GROUND;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y0 + 1);
    ctx.lineTo(x, y1 - 1);
    ctx.moveTo(x - 4, y0 + 1.5);
    ctx.lineTo(x + 4, y0 + 1.5);
    ctx.moveTo(x - 4, y1 - 1.5);
    ctx.lineTo(x + 4, y1 - 1.5);
    ctx.stroke();
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(f.rideMm)} mm`, x + 8, GROUND + 14);
  }

  // ------------------------------------------------------------
  // Force arrows. Length scales with the computed force.
  // ------------------------------------------------------------
  function arrow(x1, y1, x2, y2, color, width) {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - Math.cos(ang) * 8, y2 - Math.sin(ang) * 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - Math.cos(ang - 0.45) * 15, y2 - Math.sin(ang - 0.45) * 15);
    ctx.lineTo(x2 - Math.cos(ang + 0.45) * 15, y2 - Math.sin(ang + 0.45) * 15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function tag(text, x, y, color, align) {
    ctx.font = '700 12px "JetBrains Mono", monospace';
    const w = ctx.measureText(text).width + 16;
    const bx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    ctx.fillStyle = 'rgba(8,10,13,0.82)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(bx, y - 11, w, 22, 11); else ctx.rect(bx, y - 11, w, 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f5f6f7';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + 8, y + 0.5);
  }

  function fmt(n) {
    return Math.round(n).toLocaleString('en-US');
  }

  function drawForces(f) {
    // Downforce: from above the car, pointing down onto it
    const cx = X0 + 330 * S;
    const topY = f.floorY - 112 * S;
    const len = 26 + 78 * clamp(f.downforce / VISUAL_MAX_DOWNFORCE_N, 0, 1);
    const yEnd = topY - 6;
    arrow(cx, yEnd - len, cx, yEnd, '#ffcf3a', 3);
    tag(`DOWNFORCE  ${fmt(f.downforce)} N`, cx, yEnd - len - 16, '#ffcf3a', 'center');

    // Drag: behind the car, pointing rearward (with the flow)
    const sx = X0 + 556 * S;
    const sy = f.floorY - 34 * S;
    const dlen = 26 + 64 * clamp(f.drag / VISUAL_MAX_DRAG_N, 0, 1);
    arrow(sx, sy, sx + dlen, sy, '#5ec8f5', 3);
    tag(`DRAG  ${fmt(f.drag)} N`, W - 12, sy - 24, '#5ec8f5', 'right');
  }

  window.AeroViz = { init, setLayer };
})();
