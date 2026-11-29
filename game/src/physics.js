// Tumble Yard — physics.js
// Hand-written 2D rigid-body physics: gravity, circle/box collision with
// impulse + friction, and distance joints (wheels, wrecking-ball chains).
// No external engine, no network, plain ES modules.

export const GRAVITY = 1500; // px / s^2, tuned so blocks feel weighty

/** Small 2D vector helpers kept as plain {x, y} objects. */
export function vec(x = 0, y = 0) {
  return { x, y };
}

export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(a, s) {
  return { x: a.x * s, y: a.y * s };
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

export function cross(a, b) {
  return a.x * b.y - a.y * b.x;
}

export function length(a) {
  return Math.hypot(a.x, a.y);
}

export function normalize(a) {
  const l = length(a) || 1;
  return { x: a.x / l, y: a.y / l };
}

/** Rotate a vector by an angle (radians). */
export function rotate(a, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}

let nextBodyId = 1;

/**
 * A rigid body: a circle or an oriented box. `opts` sets size, density,
 * restitution (bounciness), friction, material colour and label.
 * Static bodies (the ground, ramps) have mass 0 and never move.
 */
export class Body {
  constructor(shape, x, y, opts = {}) {
    this.id = nextBodyId++;
    this.shape = shape; // 'circle' | 'box'
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = opts.angle || 0;
    this.angVel = 0;
    this.w = opts.w || 0;
    this.h = opts.h || 0;
    this.r = opts.r || 0;
    this.restitution = opts.restitution ?? 0.15;
    this.friction = opts.friction ?? 0.55;
    this.color = opts.color || '#c98f4e';
    this.label = opts.label || '';
    this.material = opts.material || 'wood';
    this.broken = false;
    // Sleep: a body that has sat still for a while freezes, so tall stacks
    // stay put instead of slowly rocking themselves apart. A hard knock,
    // a grab, a bomb or a removed support wakes it back up.
    this.sleeping = false;
    this.sleepTime = 0;
    if (opts.static) {
      this.mass = 0;
      this.invMass = 0;
      this.inertia = 0;
      this.invInertia = 0;
    } else {
      const density = opts.density ?? 1;
      const area =
        shape === 'circle' ? Math.PI * this.r * this.r : this.w * this.h;
      this.mass = Math.max(0.001, (area / 1000) * density);
      this.invMass = 1 / this.mass;
      const inertia =
        shape === 'circle'
          ? 0.5 * this.mass * this.r * this.r
          : (this.mass * (this.w * this.w + this.h * this.h)) / 12;
      this.inertia = inertia;
      this.invInertia = 1 / inertia;
    }
  }

  get pos() {
    return { x: this.x, y: this.y };
  }

  get isStatic() {
    return this.invMass === 0;
  }

  /** World-space corners of a box body, clockwise from top-left. */
  corners() {
    const hw = this.w / 2;
    const hh = this.h / 2;
    const local = [
      { x: -hw, y: -hh },
      { x: hw, y: -hh },
      { x: hw, y: hh },
      { x: -hw, y: hh },
    ];
    return local.map((p) => add(rotate(p, this.angle), this.pos));
  }

  /** Wake this body (and clear its still-timer). */
  wake() {
    this.sleeping = false;
    this.sleepTime = 0;
  }

  /** Velocity of a world point on this body (linear + angular). */
  pointVelocity(p) {
    const r = sub(p, this.pos);
    const tangent = { x: -r.y, y: r.x };
    return add({ x: this.vx, y: this.vy }, scale(tangent, this.angVel));
  }

  /** Apply an impulse at a world point, changing linear + angular velocity. */
  applyImpulse(impulse, point) {
    if (this.isStatic) return;
    this.vx += impulse.x * this.invMass;
    this.vy += impulse.y * this.invMass;
    const r = sub(point, this.pos);
    this.angVel += cross(r, impulse) * this.invInertia;
  }
}

/**
 * A distance joint: keeps two anchor points (one on each body, in local
 * space) at a fixed rest length. Wheels and crane chains are built from it.
 */
export class Joint {
  constructor(a, b, localA, localB, restLength) {
    this.a = a;
    this.b = b;
    this.localA = localA;
    this.localB = localB;
    this.restLength = restLength;
  }

  worldA() {
    return add(rotate(this.localA, this.a.angle), this.a.pos);
  }

  worldB() {
    return add(rotate(this.localB, this.b.angle), this.b.pos);
  }

  /** One Gauss-Seidel pass: pull the anchors toward the rest length. */
  solve() {
    // A swinging chain wakes its sleeping links.
    if (this.a.sleeping && Math.hypot(this.b.vx, this.b.vy) > 20) this.a.wake();
    if (this.b.sleeping && Math.hypot(this.a.vx, this.a.vy) > 20) this.b.wake();
    const pa = this.worldA();
    const pb = this.worldB();
    const delta = sub(pb, pa);
    const dist = length(delta) || 0.0001;
    // A chain pulls but never pushes: when the anchors are closer than
    // the rest length the chain is slack and the joint does nothing.
    // (Pushing a slack chain back out feeds energy in every pass until
    // the ball's speed explodes.)
    if (dist <= this.restLength) return;
    // The correction is the full stretch in pixels along the chain
    // direction (not the stretch as a fraction of the length: that made
    // the joint hundreds of times too weak and the ball just dropped).
    const stretch = dist - this.restLength;
    const n = { x: delta.x / dist, y: delta.y / dist };
    const wSum = this.a.invMass + this.b.invMass;
    if (wSum === 0) return;
    const correction = scale(n, stretch);
    if (!this.a.isStatic) {
      this.a.x += correction.x * (this.a.invMass / wSum);
      this.a.y += correction.y * (this.a.invMass / wSum);
    }
    if (!this.b.isStatic) {
      this.b.x -= correction.x * (this.b.invMass / wSum);
      this.b.y -= correction.y * (this.b.invMass / wSum);
    }
    // Velocity projection: a taut chain must not let the anchors drift
    // apart, so strip the separating part of the relative velocity along
    // the chain. Position correction alone leaves the radial speed
    // untouched, gravity feeds it every step, and the ball's speed
    // explodes while its position barely moves.
    const separating = (this.b.vx - this.a.vx) * n.x + (this.b.vy - this.a.vy) * n.y;
    if (separating > 0 && wSum > 0) {
      const impulse = separating / wSum;
      if (!this.a.isStatic) {
        this.a.vx += n.x * impulse * this.a.invMass;
        this.a.vy += n.y * impulse * this.a.invMass;
      }
      if (!this.b.isStatic) {
        this.b.vx -= n.x * impulse * this.b.invMass;
        this.b.vy -= n.y * impulse * this.b.invMass;
      }
    }
  }
}

/** One contact between two bodies: normal, penetration and contact point. */
function makeContact(a, b, normal, penetration, point) {
  return { a, b, normal, penetration, point };
}

/** Circle vs circle. */
function collideCircleCircle(a, b) {
  const delta = sub(b.pos, a.pos);
  const dist = length(delta);
  const minDist = a.r + b.r;
  if (dist >= minDist || dist === 0) return null;
  return makeContact(a, b, scale(delta, 1 / dist), minDist - dist, {
    x: a.x + delta.x * (a.r / minDist),
    y: a.y + delta.y * (a.r / minDist),
  });
}

/** Circle vs box: closest point on the box to the circle centre. */
function collideCircleBox(circle, box) {
  const local = rotate(sub(circle.pos, box.pos), -box.angle);
  const hw = box.w / 2;
  const hh = box.h / 2;
  const clamped = {
    x: Math.max(-hw, Math.min(hw, local.x)),
    y: Math.max(-hh, Math.min(hh, local.y)),
  };
  const closest = add(rotate(clamped, box.angle), box.pos);
  const delta = sub(circle.pos, closest);
  const dist = length(delta);
  if (dist >= circle.r) return null;
  let normal;
  let penetration;
  if (dist > 0.0001) {
    normal = scale(delta, 1 / dist);
    penetration = circle.r - dist;
  } else {
    // Centre inside the box: push out along the smallest axis.
    const dx = hw - Math.abs(local.x);
    const dy = hh - Math.abs(local.y);
    const axis =
      dx < dy
        ? { x: Math.sign(local.x) || 1, y: 0 }
        : { x: 0, y: Math.sign(local.y) || 1 };
    normal = rotate(axis, box.angle);
    penetration = circle.r + (dx < dy ? dx : dy);
  }
  // Normal must point from the box toward the circle.
  if (dot(normal, sub(circle.pos, box.pos)) < 0) normal = scale(normal, -1);
  return makeContact(box, circle, normal, penetration, closest);
}

/** Project a box's corners onto an axis. */
function projectBox(box, axis) {
  let min = Infinity;
  let max = -Infinity;
  for (const c of box.corners()) {
    const p = dot(c, axis);
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return { min, max };
}

/** Box vs box with the separating-axis test on both boxes' face axes. */
function collideBoxBox(a, b) {
  const axes = [
    rotate({ x: 1, y: 0 }, a.angle),
    rotate({ x: 0, y: 1 }, a.angle),
    rotate({ x: 1, y: 0 }, b.angle),
    rotate({ x: 0, y: 1 }, b.angle),
  ];
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const axis of axes) {
    const pa = projectBox(a, axis);
    const pb = projectBox(b, axis);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return [];
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = axis;
    }
  }
  let normal = bestAxis;
  if (dot(normal, sub(b.pos, a.pos)) < 0) normal = scale(normal, -1);
  // Contact points: the corners of each box that lie inside the other one
  // — the real overlap patch. A stack needs TWO contacts, at the patch's
  // ends, or a beam seesaws on a single centre point and the tower falls
  // over by itself. Take the two patch corners farthest apart along the
  // tangent; a single corner gives a single contact.
  const pointsInside = [];
  for (const inner of [a, b]) {
    const outer = inner === a ? b : a;
    for (const c of inner.corners()) {
      const local = rotate(sub(c, outer.pos), -outer.angle);
      if (Math.abs(local.x) <= outer.w / 2 + 0.5 && Math.abs(local.y) <= outer.h / 2 + 0.5) {
        pointsInside.push(c);
      }
    }
  }
  if (pointsInside.length === 0) {
    let closestA = a.corners()[0];
    let closestB = b.corners()[0];
    let best = Infinity;
    for (const ca of a.corners()) {
      for (const cb of b.corners()) {
        const d = length(sub(ca, cb));
        if (d < best) {
          best = d;
          closestA = ca;
          closestB = cb;
        }
      }
    }
    return [makeContact(a, b, normal, bestOverlap, scale(add(closestA, closestB), 0.5))];
  }
  const tangent = { x: -normal.y, y: normal.x };
  const sorted = [...pointsInside].sort((p, q) => dot(p, tangent) - dot(q, tangent));
  const ends = [sorted[0]];
  if (sorted.length > 1 && length(sub(sorted[sorted.length - 1], sorted[0])) > 4) {
    ends.push(sorted[sorted.length - 1]);
  }
  // Each contact in the manifold carries an equal share of the positional
  // correction: without the split, two contacts push the full penetration
  // each and pump energy into the stack until it falls over.
  return ends.map((point) => {
    const c = makeContact(a, b, normal, bestOverlap, point);
    c.share = 1 / ends.length;
    return c;
  });
}

/** Dispatch to the right narrow-phase test for a pair of bodies. Returns
 *  the contact manifold: one point for circles, up to two for boxes. */
export function collide(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') {
    const c = collideCircleCircle(a, b);
    return c ? [c] : [];
  }
  if (a.shape === 'circle' && b.shape === 'box') {
    const c = collideCircleBox(a, b);
    return c ? [c] : [];
  }
  if (a.shape === 'box' && b.shape === 'circle') {
    // collideCircleBox already returns the contact with the box first and
    // the circle second, normal pointing box -> circle: exactly this
    // pair's order, so no flip is needed.
    const c = collideCircleBox(b, a);
    return c ? [c] : [];
  }
  return collideBoxBox(a, b);
}

/** Resolve one contact with an impulse (bounce + friction) and de-penetration. */
function resolveContact(c) {
  const { a, b, normal, point } = c;
  // A knock from a moving body wakes a sleeping one back up.
  if (a.sleeping && Math.hypot(b.vx, b.vy) > 20) a.wake();
  if (b.sleeping && Math.hypot(a.vx, a.vy) > 20) b.wake();
  if (a.sleeping && b.sleeping) return;
  const ra = sub(point, a.pos);
  const rb = sub(point, b.pos);
  const rv = sub(b.pointVelocity(point), a.pointVelocity(point));
  const velAlongNormal = dot(rv, normal);
  const e = Math.min(a.restitution, b.restitution);
  const rnA = cross(ra, normal);
  const rnB = cross(rb, normal);
  const massSum =
    a.invMass +
    b.invMass +
    rnA * rnA * a.invInertia +
    rnB * rnB * b.invInertia;
  if (massSum === 0) return;
  // Resting contacts (slow approach) do not bounce, so towers stay still.
  const restitution = velAlongNormal < -60 ? e : 0;
  let j = -(1 + restitution) * velAlongNormal;
  j /= massSum;
  const impulse = scale(normal, j);
  a.applyImpulse(scale(impulse, -1), point);
  b.applyImpulse(impulse, point);
  // Friction along the tangent.
  const tangent = normalize({ x: -normal.y, y: normal.x });
  const rvAfter = sub(b.pointVelocity(point), a.pointVelocity(point));
  const velAlongTangent = dot(rvAfter, tangent);
  const rtA = cross(ra, tangent);
  const rtB = cross(rb, tangent);
  const massTangent =
    a.invMass +
    b.invMass +
    rtA * rtA * a.invInertia +
    rtB * rtB * b.invInertia;
  if (massTangent > 0) {
    const mu = Math.sqrt(a.friction * b.friction);
    let jt = -velAlongTangent / massTangent;
    jt = Math.max(-Math.abs(j) * mu, Math.min(Math.abs(j) * mu, jt));
    const frictionImpulse = scale(tangent, jt);
    a.applyImpulse(scale(frictionImpulse, -1), point);
    b.applyImpulse(frictionImpulse, point);
  }
  // Positional correction: push the bodies apart so they do not sink.
  // A contact's share of the manifold splits the push, so two contacts
  // together move the body once, not twice.
  const percent = 0.6;
  const slop = 0.5;
  const correctionMag =
    (Math.max(c.penetration - slop, 0) / (a.invMass + b.invMass)) * percent * (c.share ?? 1);
  if (a.invMass + b.invMass > 0) {
    const correction = scale(normal, correctionMag);
    if (!a.isStatic) {
      a.x -= correction.x * a.invMass;
      a.y -= correction.y * a.invMass;
    }
    if (!b.isStatic) {
      b.x += correction.x * b.invMass;
      b.y += correction.y * b.invMass;
    }
  }
}

/**
 * The world: bodies, joints, gravity, ground and walls, and the step loop.
 * step() runs two substeps with four solver iterations each, which keeps
 * stacked boxes stable without an expensive broadphase at this scale.
 */
export class World {
  constructor(width, height, groundY) {
    this.width = width;
    this.height = height;
    this.groundY = groundY;
    this.bodies = [];
    this.joints = [];
    this.time = 0;
    this.paused = false;
    this.gravityScale = 1;
    // Static ground + side walls so nothing ever leaves the yard.
    this.ground = new Body('box', width / 2, groundY + 40, {
      w: width + 400,
      h: 80,
      static: true,
      friction: 0.9,
      color: '#7a5230',
      material: 'ground',
    });
    this.bodies.push(this.ground);
    this.leftWall = new Body('box', -30, height / 2, {
      w: 60,
      h: height * 2,
      static: true,
      color: '#00000000',
      material: 'wall',
    });
    this.bodies.push(this.leftWall);
    this.rightWall = new Body('box', width + 30, height / 2, {
      w: 60,
      h: height * 2,
      static: true,
      color: '#00000000',
      material: 'wall',
    });
    this.bodies.push(this.rightWall);
  }

  addBody(body) {
    this.bodies.push(body);
    return body;
  }

  addJoint(joint) {
    this.joints.push(joint);
    return joint;
  }

  removeBody(body) {
    this.bodies = this.bodies.filter((b) => b !== body);
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
    // A removed support must not leave the stack above it asleep in air.
    for (const b of this.bodies) b.wake();
  }

  clearDynamic() {
    this.bodies = this.bodies.filter((b) => b.isStatic);
    this.joints = [];
    for (const b of this.bodies) b.wake();
  }

  /** Wake every dynamic body (bomb, swing, big shake). */
  wakeAll() {
    for (const b of this.bodies) b.wake();
  }

  step(dt) {
    if (this.paused) return;
    const substeps = 2;
    const h = dt / substeps;
    for (let s = 0; s < substeps; s++) {
      for (const b of this.bodies) {
        if (b.isStatic || b.sleeping) continue;
        b.vy += GRAVITY * this.gravityScale * h;
        // Gentle air drag so flying parts settle instead of sliding forever.
        b.vx *= 1 - 0.02 * h * 10;
        b.angVel *= 1 - 0.05 * h * 10;
        b.x += b.vx * h;
        b.y += b.vy * h;
        b.angle += b.angVel * h;
        // Fall asleep once nearly still; a sleeping body skips gravity and
        // integration entirely until something wakes it. The thresholds are
        // deliberately loose: a stack that is almost still should freeze
        // before its tiny rocking can grow into a lean, and a real knock
        // (tens of px/s) is far above them, so it always wakes back up.
        if (Math.hypot(b.vx, b.vy) < 25 && Math.abs(b.angVel) < 0.3) {
          b.sleepTime += h;
          if (b.sleepTime > 0.25) {
            b.sleeping = true;
            b.vx = 0;
            b.vy = 0;
            b.angVel = 0;
          }
        } else {
          b.sleepTime = 0;
        }
      }
      // Twenty solver passes: a tall stack needs the ground's support to
      // reach the top level, one contact level per pass, or the upper
      // floors sink together and lean until they topple.
      for (let i = 0; i < 20; i++) {
        for (const j of this.joints) j.solve();
        for (let a = 0; a < this.bodies.length; a++) {
          for (let b = a + 1; b < this.bodies.length; b++) {
            for (const c of collide(this.bodies[a], this.bodies[b])) {
              resolveContact(c);
            }
          }
        }
      }
    }
    this.time += dt;
  }

  /** Body whose shape contains a point (topmost first). */
  pickAt(x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if (b.isStatic || b.material === 'wall') continue;
      if (b.shape === 'circle') {
        if (Math.hypot(x - b.x, y - b.y) <= b.r) return b;
      } else {
        const local = rotate({ x: x - b.x, y: y - b.y }, -b.angle);
        if (Math.abs(local.x) <= b.w / 2 && Math.abs(local.y) <= b.h / 2) return b;
      }
    }
    return null;
  }
}
