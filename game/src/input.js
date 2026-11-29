// Tumble Yard — input.js
// Mouse + keyboard: pick up and drag bodies with a spring (so heavy parts
// feel heavy), spawn parts from the toolbar, drop a bomb, and the keyboard
// shortcuts for swing / reset / pause. Pointer math is in canvas pixels.

import { Body } from './physics.js';
import { makeBall, makeBeam, makeBox, seededRandom } from './scenes.js';

const rand = seededRandom(20261129);

/**
 * Mouse controller. The game hands it callbacks (onSpawn, onBomb,
 * onGrab) and it reports the pointer position for the ghost preview.
 * Dragging applies a spring force toward the pointer instead of
 * teleporting the body, which is what makes dragging feel physical.
 */
export class MouseControl {
  constructor(canvas, world, hooks) {
    this.canvas = canvas;
    this.world = world;
    this.hooks = hooks;
    this.x = 0;
    this.y = 0;
    this.down = false;
    this.dragged = null;
    this.dragOffset = { x: 0, y: 0 };
    this.spawnedThisClick = false;

    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', () => this.onUp());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  toCanvas(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * this.canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * this.canvas.height,
    };
  }

  onDown(e) {
    const p = this.toCanvas(e);
    this.x = p.x;
    this.y = p.y;
    this.down = true;
    this.spawnedThisClick = false;
    const tool = this.hooks.currentTool();
    if (tool === 'grab') {
      const body = this.world.pickAt(p.x, p.y);
      if (body) {
        body.wake();
        this.dragged = body;
        this.dragOffset = { x: body.x - p.x, y: body.y - p.y };
      }
    } else if (tool === 'bomb') {
      this.hooks.onBomb(p.x, p.y);
      this.spawnedThisClick = true;
    } else if (tool === 'erase') {
      const body = this.world.pickAt(p.x, p.y);
      if (body) this.world.removeBody(body);
    } else {
      this.spawn(p.x, p.y, tool);
      this.spawnedThisClick = true;
    }
  }

  onMove(e) {
    const p = this.toCanvas(e);
    this.x = p.x;
    this.y = p.y;
    // Hold-and-drag with a spawn tool paints a trail of parts.
    if (this.down && !this.spawnedThisClick) return;
    if (this.down && this.hooks.currentTool() !== 'grab' && this.hooks.currentTool() !== 'bomb' && this.hooks.currentTool() !== 'erase') {
      const tool = this.hooks.currentTool();
      const last = this.hooks.lastSpawn();
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 70) {
        this.spawn(p.x, p.y, tool);
      }
    }
  }

  onUp() {
    this.down = false;
    this.dragged = null;
  }

  spawn(x, y, tool) {
    const groundY = this.world.groundY;
    const gy = Math.min(y, groundY - 30);
    let body = null;
    if (tool === 'box') body = makeBox(this.world, x, gy, 90, 52, rand);
    else if (tool === 'beam') body = makeBeam(this.world, x, gy, 160, 0, rand);
    else if (tool === 'ball') body = makeBall(this.world, x, gy, 24);
    else if (tool === 'wheel') body = makeBall(this.world, x, gy, 26, 'steel');
    if (body) this.hooks.onSpawn(body, x, gy);
  }

  /** Spring the dragged body toward the pointer; call once per frame. */
  update(dt) {
    if (!this.dragged) return;
    const target = { x: this.x + this.dragOffset.x, y: this.y + this.dragOffset.y };
    const dx = target.x - this.dragged.x;
    const dy = target.y - this.dragged.y;
    const k = 0.09;
    const damping = 0.82;
    this.dragged.vx = this.dragged.vx * damping + dx * k * 60 * dt * 10;
    this.dragged.vy = this.dragged.vy * damping + dy * k * 60 * dt * 10;
    this.dragged.angVel *= 0.9;
  }
}

/**
 * Keyboard shortcuts. Space swings the wrecking ball, B drops a bomb at
 * the pointer, 1-4 pick tools, R rebuilds the scene, P pauses.
 */
export function bindKeyboard(hooks) {
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const key = e.key.toLowerCase();
    if (key === ' ') {
      e.preventDefault();
      hooks.onSwing();
    } else if (key === 'b') {
      hooks.onBombAtPointer();
    } else if (key === 'r') {
      hooks.onReset();
    } else if (key === 'p') {
      hooks.onPause();
    } else if (key === '1') hooks.onTool('box');
    else if (key === '2') hooks.onTool('beam');
    else if (key === '3') hooks.onTool('ball');
    else if (key === '4') hooks.onTool('grab');
    else if (key === 'c') hooks.onClear();
  });
}

/** A bomb: radial impulse + dust, no new body left behind. */
export function explode(world, x, y, particles, randFn) {
  const radius = 260;
  const power = 900;
  world.wakeAll();
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist > radius) continue;
    const falloff = 1 - dist / radius;
    const dir = { x: dx / dist, y: dy / dist - 0.35 };
    const impulse = power * falloff;
    b.vx += dir.x * impulse * b.invMass * 12;
    b.vy += dir.y * impulse * b.invMass * 12;
    b.angVel += (randFn() - 0.5) * 14 * falloff;
  }
  // Ring flash + dust for the blast.
  for (let i = 0; i < 26; i++) {
    const a = randFn() * Math.PI * 2;
    const speed = 120 + randFn() * 320;
    particles.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 0.5 + randFn() * 0.4,
      maxLife: 0.9,
      size: 3 + randFn() * 5,
      color: i % 3 === 0 ? '#ff9d2e' : '#cbb28a',
      update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.vy += 500 * dt;
        this.life -= dt;
      },
      get alive() {
        return this.life > 0;
      },
    });
  }
  return { x, y, radius, t: 0 };
}
