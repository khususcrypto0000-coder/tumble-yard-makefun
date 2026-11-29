// Tumble Yard — render.js
// Canvas drawing: sky, yard ground, every body with a material look
// (wood grain, steel bolts, tyre tread), chains, dust particles and the
// build ghost preview. All art is drawn in code — no image assets.

/** One dust/impact particle: position, velocity, life, size, colour. */
export class Particle {
  constructor(x, y, vx, vy, life, size, color) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.life = life;
    this.maxLife = life;
    this.size = size;
    this.color = color;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += 900 * dt;
    this.life -= dt;
  }

  get alive() {
    return this.life > 0;
  }
}

/** Burst of dust at a point, used when parts slam into each other. */
export function dustBurst(particles, x, y, count, rand) {
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const speed = 60 + rand() * 180;
    particles.push(
      new Particle(
        x,
        y,
        Math.cos(a) * speed,
        Math.sin(a) * speed - 60,
        0.4 + rand() * 0.5,
        2 + rand() * 4,
        rand() < 0.5 ? '#cbb28a' : '#a98f68',
      ),
    );
  }
}

/** Sky gradient + distant hills + sun, painted once per frame. */
export function drawBackground(ctx, width, height, groundY) {
  const sky = ctx.createLinearGradient(0, 0, 0, groundY);
  sky.addColorStop(0, '#7ec8e3');
  sky.addColorStop(0.7, '#bfe6f2');
  sky.addColorStop(1, '#e8f4d8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, groundY);
  // Sun.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(1120, 90, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffedb0';
  ctx.beginPath();
  ctx.arc(1120, 90, 30, 0, Math.PI * 2);
  ctx.fill();
  // Clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [cx, cy, s] of [
    [180, 110, 1],
    [520, 70, 0.7],
    [860, 150, 0.85],
  ]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 40 * s, cy + 8 * s, 44 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 42 * s, cy + 8 * s, 46 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#9ccb8a';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.quadraticCurveTo(220, groundY - 90, 480, groundY);
  ctx.quadraticCurveTo(760, groundY - 120, 1040, groundY);
  ctx.quadraticCurveTo(1180, groundY - 60, 1280, groundY);
  ctx.closePath();
  ctx.fill();
  // Ground: dirt with a grass strip on top.
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(0, groundY, width, height - groundY);
  ctx.fillStyle = '#6b4423';
  for (let x = 0; x < width; x += 46) {
    ctx.fillRect(x, groundY + 26, 22, 5);
    ctx.fillRect(x + 24, groundY + 52, 18, 5);
  }
  ctx.fillStyle = '#5da244';
  ctx.fillRect(0, groundY, width, 12);
  ctx.fillStyle = '#4c8a38';
  for (let x = 8; x < width; x += 34) {
    ctx.beginPath();
    ctx.moveTo(x, groundY + 12);
    ctx.lineTo(x + 4, groundY + 2);
    ctx.lineTo(x + 8, groundY + 12);
    ctx.closePath();
    ctx.fill();
  }
}

/** Wood grain: two wavy lines across a box, drawn in local space. */
function drawWoodGrain(ctx, w, h) {
  ctx.strokeStyle = 'rgba(90,55,20,0.35)';
  ctx.lineWidth = 2;
  for (const yy of [-h / 6, h / 6]) {
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, yy);
    ctx.bezierCurveTo(-w / 6, yy - 4, w / 6, yy + 4, w / 2 - 6, yy);
    ctx.stroke();
  }
  // Corner bolts.
  ctx.fillStyle = 'rgba(60,35,10,0.5)';
  for (const [bx, by] of [
    [-w / 2 + 8, -h / 2 + 8],
    [w / 2 - 8, -h / 2 + 8],
    [-w / 2 + 8, h / 2 - 8],
    [w / 2 - 8, h / 2 - 8],
  ]) {
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Steel look: rivets along the beam and a lighter top edge. */
function drawSteel(ctx, w, h) {
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(-w / 2, -h / 2, w, 4);
  ctx.fillStyle = 'rgba(20,30,45,0.55)';
  const n = Math.max(2, Math.floor(w / 46));
  for (let i = 0; i < n; i++) {
    const bx = -w / 2 + 16 + (i * (w - 32)) / Math.max(1, n - 1);
    ctx.beginPath();
    ctx.arc(bx, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** One body, with a soft shadow and its material texture. */
export function drawBody(ctx, body) {
  if (body.material === 'wall') return; // invisible bounds / anchors
  ctx.save();
  // Soft ellipse shadow on the ground.
  const groundY = 720;
  if (body.y + (body.shape === 'circle' ? body.r : body.h / 2) < groundY + 60) {
    const sy = groundY + 4;
    const sh = Math.max(
      0.12,
      0.35 - (groundY - body.y) / 1200,
    );
    ctx.fillStyle = `rgba(40,25,10,${sh.toFixed(2)})`;
    ctx.beginPath();
    const sw = body.shape === 'circle' ? body.r : body.w / 2;
    ctx.ellipse(body.x, sy, sw * 0.9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  if (body.shape === 'circle') {
    ctx.fillStyle = body.color;
    ctx.beginPath();
    ctx.arc(0, 0, body.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (body.material === 'rubber' && body.r > 20) {
      // Tyre tread: spokes + hub.
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * body.r * 0.45, Math.sin(a) * body.r * 0.45);
        ctx.lineTo(Math.cos(a) * body.r * 0.85, Math.sin(a) * body.r * 0.85);
        ctx.stroke();
      }
      ctx.fillStyle = '#d8dde3';
      ctx.beginPath();
      ctx.arc(0, 0, body.r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else if (body.material === 'steel') {
      // Wrecking ball: highlight + chain ring.
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.arc(-body.r * 0.35, -body.r * 0.4, body.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c8ccd4';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -body.r + 4, 7, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.arc(-body.r * 0.3, -body.r * 0.35, body.r * 0.32, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = body.color;
    const w = body.w;
    const h = body.h;
    if (body.material === 'ground') {
      ctx.fillRect(-w / 2, -h / 2, w, h);
    } else {
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (body.material === 'wood') drawWoodGrain(ctx, w, h);
      if (body.material === 'steel') drawSteel(ctx, w, h);
    }
  }
  ctx.restore();
}

/** Chain + anchor of a wrecker, drawn as a line of rings from the crane
 *  arm down to the ball. */
export function drawWrecker(ctx, wrecker) {
  if (!wrecker) return;
  const ax = wrecker.anchor.x;
  const ay = wrecker.anchor.y;
  const bx = wrecker.ball.x;
  const by = wrecker.ball.y - wrecker.ball.r + 8;
  ctx.strokeStyle = '#5f646e';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  // Chain rings along the line.
  ctx.fillStyle = '#8a8f98';
  ctx.strokeStyle = '#5f646e';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 7; i++) {
    const t = i / 8;
    const cx = ax + (bx - ax) * t;
    const cy = ay + (by - ay) * t;
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Crane arm the chain hangs from.
  ctx.strokeStyle = '#e8b93c';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(ax - 190, ay - 14);
  ctx.lineTo(ax + 30, ay);
  ctx.stroke();
  ctx.fillStyle = '#3c3f46';
  ctx.beginPath();
  ctx.arc(ax, ay, 9, 0, Math.PI * 2);
  ctx.fill();
}

/** Ghost preview of the part about to be placed, snapped to the grid. */
export function drawGhost(ctx, tool, x, y) {
  if (!tool || tool === 'grab' || tool === 'bomb') return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  if (tool === 'box') {
    ctx.strokeRect(x - 45, y - 26, 90, 52);
  } else if (tool === 'beam') {
    ctx.strokeRect(x - 80, y - 8, 160, 16);
  } else if (tool === 'ball') {
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.stroke();
  } else if (tool === 'wheel') {
    ctx.beginPath();
    ctx.arc(x, y, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Dust particles, fading out. */
export function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.8;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
