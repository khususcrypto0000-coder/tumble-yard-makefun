// Tumble Yard — scenes.js
// Scene builders: every named scene (?shot=tower|play|vehicle|build) is a
// deterministic arrangement of parts, so a screenshot always shows the
// same yard. Play and vehicle scenes pre-run the simulation a fixed number
// of steps, so the shot catches the collapse / jump mid-motion.

import { Body, Joint, vec } from './physics.js';

/** Deterministic pseudo-random numbers from a seed (mulberry32). */
export function seededRandom(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const WOOD = ['#c98f4e', '#b57e42', '#d9a35f', '#a96f38'];
const STEEL = ['#5b7a99', '#6b8cae', '#4a6a88'];
const RED = '#d64545';
const YELLOW = '#e8b93c';

/** One wooden crate block. */
export function makeBox(world, x, y, w, h, rand, opts = {}) {
  const color = opts.color || WOOD[Math.floor(rand() * WOOD.length)];
  return world.addBody(
    new Body('box', x, y, {
      w,
      h,
      angle: opts.angle || 0,
      color,
      material: 'wood',
      restitution: 0.05,
      friction: 0.7,
      density: opts.density ?? 1,
    }),
  );
}

/** One steel beam (long, thin, heavier). */
export function makeBeam(world, x, y, w, angle, rand) {
  const color = STEEL[Math.floor(rand() * STEEL.length)];
  return world.addBody(
    new Body('box', x, y, {
      w,
      h: 16,
      angle,
      color,
      material: 'steel',
      restitution: 0.05,
      friction: 0.5,
      density: 1.6,
    }),
  );
}

/** One ball: rubber (bouncy) or wrecking steel. */
export function makeBall(world, x, y, r, kind = 'rubber') {
  if (kind === 'steel') {
    return world.addBody(
      new Body('circle', x, y, {
        r,
        color: '#3c3f46',
        material: 'steel',
        restitution: 0.2,
        friction: 0.4,
        density: 3,
      }),
    );
  }
  return world.addBody(
    new Body('circle', x, y, {
      r,
      color: RED,
      material: 'rubber',
      restitution: 0.65,
      friction: 0.6,
      density: 0.9,
    }),
  );
}

/**
 * A tall tower of crates with steel beam floors and a flag on top:
 * the yard's signature structure, built to be knocked down.
 * Returns the list of tower bodies and the tower's base height, so the
 * HUD can score how much of it is still standing.
 */
export function buildTower(world, cx, groundY, rand) {
  const parts = [];
  const levels = 7;
  const boxW = 86;
  const boxH = 52;
  // cursor = the y of the surface the next row sits on; it moves up as
  // rows and beam floors are added, so nothing ever overlaps or floats.
  let cursor = groundY;
  for (let level = 0; level < levels; level++) {
    const count = level < 2 ? 3 : level < 5 ? 2 : 1;
    const totalW = count * boxW + (count - 1) * 6;
    const startX = cx - totalW / 2 + boxW / 2;
    const y = cursor - boxH / 2;
    for (let i = 0; i < count; i++) {
      // No random jitter: a box placed even 1 px low overlaps the one
      // below, and the solver spends its iterations fixing that instead
      // of holding the stack still.
      parts.push(makeBox(world, startX + i * (boxW + 6), y, boxW, boxH, rand));
    }
    cursor -= boxH;
    if (level === 1 || level === 4) {
      // A steel beam floor caps the level and ties the crates together.
      // It sits inset from the crates' faces: a beam that sticks out
      // catches the wrecking ball on its thin end and shields the tower.
      parts.push(makeBeam(world, cx, cursor - 8, totalW - 20, 0, rand));
      cursor -= 16;
    }
  }
  // A yellow cap block on the very top: a ball would roll off and knock
  // the tower down by itself, so the crown is a flat block instead.
  const top = makeBox(world, cx, cursor - 20, 44, 40, rand, { color: YELLOW });
  parts.push(top);
  // Two spare crates on the far right (clear of the wrecking ball's
  // swing path) and a ball at the foot of the tower.
  parts.push(makeBox(world, cx + 460, groundY - 26, 78, 52, rand));
  parts.push(makeBox(world, cx + 460, groundY - 78, 78, 52, rand));
  parts.push(makeBall(world, cx + 280, groundY - 24, 24));
  // Remember each part's home spot: the HUD scores a part as standing
  // only while it is still near where it was built, not merely upright
  // (a box that fell flat on the ground is upright too, but it is down,
  // and one shoved sideways along the ground is down as well).
  for (const p of parts) {
    p.homeX = p.x;
    p.homeY = p.y;
  }
  return { parts, baseY: groundY, topY: cursor };
}

/**
 * A wrecking ball on a crane chain: a static crane arm up high, one long
 * distance joint down to a heavy steel ball, and the chain drawn as a
 * line of rings between them. (A chain of light link bodies cannot hold
 * a heavy ball: every correction moves the light links, never the ball,
 * so the ball just drops. One joint from the static anchor to the ball
 * holds it on its swing arc properly.)
 */
export function buildWrecker(world, anchorX, anchorY, ballR = 34) {
  const anchor = world.addBody(
    new Body('box', anchorX, anchorY, {
      w: 10,
      h: 10,
      static: true,
      color: '#00000000',
      material: 'wall',
    }),
  );
  const chainLen = 460;
  const ball = makeBall(world, anchorX, anchorY + chainLen, ballR, 'steel');
  // A wrecking ball has to be heavy: a light one just bounces off a
  // well-stacked tower and the stack's friction swallows the hit.
  ball.mass *= 1.8;
  ball.invMass = 1 / ball.mass;
  ball.inertia *= 1.8;
  ball.invInertia = 1 / ball.inertia;
  world.addJoint(new Joint(anchor, ball, vec(0, 0), vec(0, -ballR + 6), chainLen));
  return {
    anchor,
    ball,
    chainLen,
    swing(power) {
      // Release the ball ON its swing circle (130 degrees up-left of the
      // anchor) with a tangential push, so the chain is taut from the
      // first instant: a slack release just drops the ball on the ground
      // and it rolls away instead of swinging.
      world.wakeAll();
      const releaseAngle = (130 * Math.PI) / 180;
      ball.x = anchorX + chainLen * Math.cos(releaseAngle);
      ball.y = anchorY + chainLen * Math.sin(releaseAngle);
      ball.vx = power * Math.sin(releaseAngle);
      ball.vy = power * -Math.cos(releaseAngle);
    },
  };
}

/**
 * A drivable car: a chassis box on two wheels, each wheel held by two
 * distance joints (a simple suspension that keeps the wheels under it
 * while the car bounces over ramps).
 */
export function buildVehicle(world, x, groundY, rand) {
  const chassis = world.addBody(
    new Body('box', x, groundY - 62, {
      w: 150,
      h: 40,
      color: '#2e86c1',
      material: 'steel',
      restitution: 0.1,
      friction: 0.5,
      density: 1.1,
    }),
  );
  const cabin = world.addBody(
    new Body('box', x - 8, groundY - 100, {
      w: 78,
      h: 36,
      color: '#5dade2',
      material: 'steel',
      restitution: 0.1,
      friction: 0.5,
      density: 0.9,
    }),
  );
  world.addJoint(new Joint(chassis, cabin, vec(-8, -20), vec(0, 18), 2));
  const wheelY = groundY - 26;
  const wheels = [];
  for (const dx of [-52, 52]) {
    const wheel = world.addBody(
      new Body('circle', x + dx, wheelY, {
        r: 26,
        color: '#22242a',
        material: 'rubber',
        restitution: 0.25,
        // Low rolling friction: a grippy tyre (1.0) turns the car's whole
        // speed into heat at the contact patch and the car stops in a
        // second. The tread still grips enough to roll.
        friction: 0.25,
        density: 1.2,
      }),
    );
    wheels.push(wheel);
    // Two joints per wheel: a stiff triangle that acts like suspension.
    // The rest lengths match the built distances exactly: a slack joint
    // lets the wheel lag behind and the chassis drops onto the ground.
    world.addJoint(new Joint(chassis, wheel, vec(dx, 14), vec(0, 0), 22));
    world.addJoint(new Joint(chassis, wheel, vec(dx * 0.4, 18), vec(0, 0), 36));
  }
  return { chassis, cabin, wheels };
}

/** A wooden ramp the car can launch off. */
export function buildRamp(world, x, groundY) {
  const ramp = world.addBody(
    new Body('box', x, groundY - 46, {
      w: 260,
      h: 20,
      angle: -0.42,
      static: true,
      color: '#8a6b46',
      material: 'wood',
      friction: 0.4,
    }),
  );
  const prop = world.addBody(
    new Body('box', x + 96, groundY - 40, {
      w: 22,
      h: 80,
      static: true,
      color: '#6e5236',
      material: 'wood',
      friction: 0.6,
    }),
  );
  return { ramp, prop };
}

/** A small starter pile for the empty build scene. */
export function buildStarterPile(world, cx, groundY, rand) {
  const parts = [];
  parts.push(makeBox(world, cx - 120, groundY - 26, 90, 52, rand));
  parts.push(makeBox(world, cx - 120, groundY - 78, 90, 52, rand));
  parts.push(makeBeam(world, cx - 40, groundY - 8, 150, 0, rand));
  parts.push(makeBall(world, cx + 90, groundY - 24, 24));
  parts.push(makeBall(world, cx + 150, groundY - 22, 22, 'steel'));
  return parts;
}
