(function () {
  const INTENSITY = 0.5;
  const SPEED = 3.2;
  const SPACING = 2.6;
  const DASH = 1.1;
  const HORIZON = 0.44;

  const canvas = document.getElementById('trackCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let W = 0, H = 0, horizonY = 0, K = 0, halfBase = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    horizonY = H * HORIZON;
    K = H - horizonY;
    halfBase = W * 0.78;
  }

  const yAt = z => horizonY + K / z;
  const halfAt = z => halfBase / z;

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, horizonY);
    g.addColorStop(0, '#0a0c0e');
    g.addColorStop(0.6, '#101519');
    g.addColorStop(1, '#1b232b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, horizonY + 1);
  }

  function drawGround() {
    const g = ctx.createLinearGradient(0, horizonY, 0, H);
    g.addColorStop(0, '#12161a');
    g.addColorStop(1, '#080a0c');
    ctx.fillStyle = g;
    ctx.fillRect(0, horizonY, W, H - horizonY);
  }

  function drawRoad() {
    const cx = W / 2;
    const zN = 1, zF = 55;
    ctx.beginPath();
    ctx.moveTo(cx - halfAt(zF), yAt(zF));
    ctx.lineTo(cx + halfAt(zF), yAt(zF));
    ctx.lineTo(cx + halfAt(zN), yAt(zN));
    ctx.lineTo(cx - halfAt(zN), yAt(zN));
    ctx.closePath();
    const g = ctx.createLinearGradient(0, yAt(zF), 0, H);
    g.addColorStop(0, '#14181c');
    g.addColorStop(0.45, '#1a1f24');
    g.addColorStop(1, '#232930');
    ctx.fillStyle = g;
    ctx.fill();
  }

  function drawEdges() {
    const cx = W / 2;
    [-1, 1].forEach(side => {
      ctx.beginPath();
      for (let z = 55; z >= 1; z -= 0.5) {
        const x = cx + side * halfAt(z);
        z === 55 ? ctx.moveTo(x, yAt(z)) : ctx.lineTo(x, yAt(z));
      }
      ctx.strokeStyle = 'rgba(201,206,212,' + (0.34 * INTENSITY) + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
    });
  }

  function drawDashes(o) {
    const cx = W / 2;
    ctx.fillStyle = 'rgba(226,230,236,' + (0.5 * INTENSITY) + ')';
    for (let i = 0; i < 40; i++) {
      const zA = 1 + i * SPACING - o;
      const zB = zA + DASH;
      if (zB < 1.05) continue;
      if (zA > 55) break;
      const a = Math.max(zA, 1.05);
      const wA = Math.max(halfAt(a) * 0.018, 0.6);
      const wB = Math.max(halfAt(zB) * 0.018, 0.4);
      ctx.beginPath();
      ctx.moveTo(cx - wA, yAt(a));
      ctx.lineTo(cx + wA, yAt(a));
      ctx.lineTo(cx + wB, yAt(zB));
      ctx.lineTo(cx - wB, yAt(zB));
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawKerbs(o) {
    const cx = W / 2;
    for (let i = 0; i < 40; i++) {
      const zA = 1 + i * 1.6 - (o % 1.6);
      const zB = zA + 0.8;
      if (zB < 1.05 || zA > 30) continue;
      const a = Math.max(zA, 1.05);
      ctx.fillStyle = (i % 2 === 0)
        ? 'rgba(225,6,0,' + (0.55 * INTENSITY) + ')'
        : 'rgba(214,219,226,' + (0.4 * INTENSITY) + ')';
      [-1, 1].forEach(side => {
        const oA = halfAt(a), oB = halfAt(zB);
        const kA = oA * 0.07, kB = oB * 0.07;
        ctx.beginPath();
        ctx.moveTo(cx + side * oA, yAt(a));
        ctx.lineTo(cx + side * (oA + kA), yAt(a));
        ctx.lineTo(cx + side * (oB + kB), yAt(zB));
        ctx.lineTo(cx + side * oB, yAt(zB));
        ctx.closePath();
        ctx.fill();
      });
    }
  }

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let last = performance.now(), off = 0;

  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!reduced) off = (off + dt * SPEED) % SPACING;

    ctx.clearRect(0, 0, W, H);
    drawSky();
    drawGround();
    drawRoad();
    drawKerbs(off);
    drawEdges();
    drawDashes(off);

    requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener('resize', resize);
  requestAnimationFrame(frame);
})();