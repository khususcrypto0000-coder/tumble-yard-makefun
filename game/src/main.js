// Tumble Yard — main.js
// Bootstrap + game loop: picks the scene from ?shot=, builds the yard,
// runs the physics, scores the tower (how much is still standing), and
// wires the toolbar. Scenes pre-run a fixed number of steps so every
// screenshot catches the same moment.

import { Body, World } from './physics.js';
import {
  buildRamp,
  buildStarterPile,
  buildTower,
  buildVehicle,
  buildWrecker,
  makeBall,
  seededRandom,
} from './scenes.js';
import {
  Particle,
  drawBackground,
  drawBody,
  drawGhost,
  drawParticles,
  drawWrecker,
  dustBurst,
} from './render.js';
import { MouseControl, bindKeyboard, explode } from './input.js';

const WIDTH = 1280;
const HEIGHT = 800;
const GROUND_Y = 720;
// The crane's anchor: high on the left, with a long chain, so the ball's
// swing arc passes above the tower's base corner and smashes square into
// the flat faces of the middle floors instead of wedging on a corner.
const CRANE_X = 350;
const CRANE_Y = 60;

const canvas = document.getElementById('yard');
const ctx = canvas.getContext('2d');
const hudParts = document.getElementById('hud-parts');
const hudScore = document.getElementById('hud-score');
const hudMsg = document.getElementById('hud-msg');
const toolbar = document.getElementById('toolbar');

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot') || 'tower';
const seed = Number(params.get('seed') || 7);
const rand = seededRandom(seed);

const world = new World(WIDTH, HEIGHT, GROUND_Y);
const particles = [];
let wrecker = null;
let towerInfo = null;
let vehicle = null;
let tool = 'box';
let lastSpawn = null;
let blast = null;
let swingCount = 0;
let bombsUsed = 0;
let bestCollapse = 0;
let mouse = null;

const SCENE_TITLES = {
  tower: 'Tower Yard — build it high, then knock it down',
  play: 'Collapse! — the wrecker just hit the tower',
  vehicle: 'Stunt Yard — the car takes the ramp',
  build: 'Build Yard — your parts, your rules',
};

/** Count how many tower parts are still near their starting spot. */
function towerStanding() {
  if (!towerInfo) return 100;
  let standing = 0;
  for (const b of towerInfo.parts) {
    if (
      Math.abs(b.angle) < 0.35 &&
      Math.abs(b.y - (b.homeY ?? b.y)) < 60 &&
      Math.abs(b.x - (b.homeX ?? b.x)) < 60
    ) {
      standing++;
    }
  }
  return Math.round((standing / towerInfo.parts.length) * 100);
}

function buildScene(name) {
  world.clearDynamic();
  particles.length = 0;
  wrecker = null;
  towerInfo = null;
  vehicle = null;
  blast = null;
  if (name === 'tower') {
    towerInfo = buildTower(world, 640, GROUND_Y, rand);
    wrecker = buildWrecker(world, CRANE_X, CRANE_Y);
  } else if (name === 'play') {
    // Tower + wrecker, then pre-run the swing so the shot shows the
    // collapse mid-flight: deterministic, same every load.
    towerInfo = buildTower(world, 640, GROUND_Y, rand);
    wrecker = buildWrecker(world, CRANE_X, CRANE_Y);
    wrecker.swing(1400);
    for (let i = 0; i < 95; i++) world.step(1 / 60);
    dustBurst(particles, 640, 520, 24, rand);
  } else if (name === 'vehicle') {
    buildRamp(world, 880, GROUND_Y);
    vehicle = buildVehicle(world, 330, GROUND_Y, rand);
    // Launch control: hold the car's speed until it leaves the ramp lip,
    // then let it fly. Rolling friction alone bleeds the speed away
    // before the car ever reaches the ramp, so the shot would show a
    // parked car; holding the launch speed puts it mid-jump past the lip.
    vehicle.chassis.vx = 520;
    vehicle.chassis.vy = -60;
    for (const w of vehicle.wheels) {
      w.vx = 520;
      w.angVel = 20;
    }
    for (let i = 0; i < 200; i++) {
      world.step(1 / 60);
      if (vehicle.chassis.x < 1010) {
        vehicle.chassis.vx = 520;
        for (const w of vehicle.wheels) {
          w.vx = 520;
          w.angVel = 20;
        }
      } else {
        break;
      }
    }
    for (let i = 0; i < 6; i++) world.step(1 / 60);
    // A crate and a ball for the car to land among.
    const crate = new Body('box', 1080, GROUND_Y - 26, {
      w: 78,
      h: 52,
      color: '#c98f4e',
      material: 'wood',
    });
    world.addBody(crate);
    const ball = makeBall(world, 1150, GROUND_Y - 24, 24);
    void ball;
  } else {
    // build: a small starter pile, empty space, and the toolbar front
    // and centre — the player starts placing from here.
    buildStarterPile(world, 640, GROUND_Y, rand);
    towerInfo = null;
  }
  document.getElementById('scene-title').textContent =
    SCENE_TITLES[name] || SCENE_TITLES.tower;
  updateHud();
}

function updateHud() {
  const dynamic = world.bodies.filter((b) => !b.isStatic && b.material !== 'wall').length;
  hudParts.textContent = `Parts: ${dynamic}`;
  if (towerInfo) {
    const standing = towerStanding();
    const collapsed = 100 - standing;
    if (collapsed > bestCollapse) bestCollapse = collapsed;
    hudScore.textContent = `Tower standing: ${standing}% · Collapsed: ${collapsed}% (best ${bestCollapse}%)`;
  } else if (vehicle) {
    hudScore.textContent = `Car speed: ${Math.round(Math.abs(vehicle.chassis.vx))} px/s · Swings: ${swingCount} · Bombs: ${bombsUsed}`;
  } else {
    hudScore.textContent = `Swings: ${swingCount} · Bombs: ${bombsUsed} · Click the yard to place parts`;
  }
}

function setTool(next) {
  tool = next;
  for (const btn of toolbar.querySelectorAll('[data-tool]')) {
    btn.classList.toggle('active', btn.dataset.tool === next);
  }
  hudMsg.textContent =
    next === 'grab'
      ? 'Grab: drag any part around'
      : next === 'bomb'
        ? 'Bomb: click to blast parts apart'
        : next === 'erase'
          ? 'Erase: click a part to remove it'
          : `Placing: ${next} — click the yard (or drag to paint)`;
}

function wireToolbar() {
  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.dataset.tool) setTool(btn.dataset.tool);
    else if (btn.dataset.action === 'swing') swingWrecker();
    else if (btn.dataset.action === 'reset') buildScene(shot);
    else if (btn.dataset.action === 'clear') {
      world.clearDynamic();
      towerInfo = null;
      vehicle = null;
      wrecker = null;
      updateHud();
    } else if (btn.dataset.action === 'pause') {
      world.paused = !world.paused;
      btn.textContent = world.paused ? '▶ Resume' : '⏸ Pause';
    }
  });
}

function swingWrecker() {
  if (!wrecker) {
    wrecker = buildWrecker(world, CRANE_X, CRANE_Y);
  }
  wrecker.swing(1400 + Math.random() * 200);
  swingCount++;
  hudMsg.textContent = 'Wrecking ball away! Watch the tower fall.';
  updateHud();
}

function dropBomb(x, y) {
  blast = explode(world, x, y, particles, rand);
  bombsUsed++;
  hudMsg.textContent = 'Boom! Parts flying everywhere.';
  updateHud();
}

mouse = new MouseControl(canvas, world, {
  currentTool: () => tool,
  lastSpawn: () => lastSpawn,
  onSpawn: (body, x, y) => {
    lastSpawn = { x, y };
    dustBurst(particles, x, y, 5, rand);
    updateHud();
  },
  onBomb: (x, y) => dropBomb(x, y),
  onGrab: () => {},
});

bindKeyboard({
  onSwing: () => swingWrecker(),
  onBombAtPointer: () => dropBomb(mouse.x, mouse.y),
  onReset: () => buildScene(shot),
  onPause: () => {
    world.paused = !world.paused;
  },
  onTool: (t) => setTool(t),
  onClear: () => {
    world.clearDynamic();
    towerInfo = null;
    vehicle = null;
    wrecker = null;
    updateHud();
  },
});

/** Impact dust: when two fast bodies touch, puff a little cloud. */
function impactDust() {
  const bodies = world.bodies;
  for (let a = 0; a < bodies.length; a++) {
    for (let b = a + 1; b < bodies.length; b++) {
      const A = bodies[a];
      const B = bodies[b];
      if (A.isStatic && B.isStatic) continue;
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const dist = Math.hypot(dx, dy);
      const reach = (A.r || A.w / 2) + (B.r || B.w / 2) + 4;
      if (dist < reach) {
        const speed = Math.hypot(A.vx - B.vx, A.vy - B.vy);
        if (speed > 420 && Math.random() < 0.25) {
          dustBurst(particles, (A.x + B.x) / 2, (A.y + B.y) / 2, 3, rand);
        }
      }
    }
  }
}

let lastTime = performance.now();
let hudTimer = 0;

function frame(now) {
  const dt = Math.min(1 / 30, (now - lastTime) / 1000);
  lastTime = now;
  mouse.update(dt);
  world.step(dt);
  impactDust();
  for (let i = particles.length - 1; i >= 0; i--) {
    particles[i].update(dt);
    if (!particles[i].alive) particles.splice(i, 1);
  }
  if (blast) {
    blast.t += dt;
    if (blast.t > 0.35) blast = null;
  }
  // Draw everything.
  drawBackground(ctx, WIDTH, HEIGHT, GROUND_Y);
  drawWrecker(ctx, wrecker);
  for (const b of world.bodies) drawBody(ctx, b);
  drawParticles(ctx, particles);
  if (blast) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - blast.t / 0.35);
    ctx.strokeStyle = '#ff9d2e';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(blast.x, blast.y, blast.radius * (blast.t / 0.35), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  if (!world.paused) drawGhost(ctx, tool, mouse.x, mouse.y);
  hudTimer += dt;
  if (hudTimer > 0.25) {
    hudTimer = 0;
    updateHud();
  }
  requestAnimationFrame(frame);
}

buildScene(shot);
wireToolbar();
setTool(shot === 'build' ? 'beam' : 'grab');
if (shot === 'build') {
  // Park the ghost over the empty yard so the build shot shows it.
  mouse.x = 640;
  mouse.y = 480;
}
requestAnimationFrame(frame);
