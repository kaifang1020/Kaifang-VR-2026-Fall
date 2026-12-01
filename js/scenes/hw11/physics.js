/*
 * THINGS IN THE ROOM, AND HOW THEY FALL — Assignment 11, step 2. Pure functions, no scene
 * graph, so they can be tested (physics.test.mjs).
 *
 * Everything is in ROOM coordinates (roomFit.js): the middle of the floor is the origin, x
 * along the width, z along the length, y up. Because the room is fitted to the real one, the
 * floor and walls things bounce off here are the real floor and walls.
 *
 *    makeWorld   books on the shelf above the desk, a cup and a paint ball on the desk, two balls
 *    step        gravity, bouncing off floor, walls, ceiling, the desk top and the shelf;
 *                a cup that lands too hard breaks into shards, a paint ball that hits anything
 *                hard enough splats into drops of paint stuck to it
 *    pack/unpack the whole state as numbers, for the timeline (timeline.js)
 *
 * The set of bodies never changes: the shards and drops exist from the start, inactive, and
 * the cup or ball turns inactive when it breaks. That keeps every snapshot the same length, so
 * a snapshot can be put back exactly, shards and all. A piece knows what it is a piece OF
 * (b.of: the index of the cup or the paint ball).
 */

export const GRAVITY = 9.8;
export const BREAK_SPEED = 1.6;               // m/s: a cup landing faster than this breaks
export const SHARDS = 24;
export const SPLAT_SPEED = 1.5;               // m/s: a paint ball hitting anything faster than this splats
export const DROPS = 20;
export const PAINT = [.95, .3, .65];
// A paint ball thrown hard flies straight, like a bullet, so it reaches the wall it was thrown
// at instead of dropping onto the desk. (It only depends on the speed, so a snapshot is enough
// to know what it does next.)
export const STRAIGHT_SPEED = 2;              // m/s across the floor: faster than this, no gravity
export const flying = b => b.kind === 'paint' && Math.hypot(b.v[0], b.v[2]) > STRAIGHT_SPEED;
// A throw toward `to`, straight and fast.
export const throwAt = (from, to, speed = 4.5) => {
   const d = [0, 1, 2].map(k => to[k] - from[k]), n = Math.hypot(...d);
   return d.map(v => v / n * speed);
};

// The real furniture of the study room (estimates, in inches): a desk across the whole front
// wall, 29" high and 30" deep, and a shelf above it, its top 60" up and 12" deep. They are not
// drawn solid (the real ones are seen through the headset); here they are only surfaces that
// virtual things can land on, so a virtual cup stands on the real desk.
const IN = .0254;
export const DESK = {top: 29 * IN, depth: 30 * IN};
export const SHELF = {top: 60 * IN, depth: 12 * IN};

const BOOK_COLORS = [[.75, .25, .2], [.2, .4, .7], [.85, .7, .25], [.3, .55, .35], [.55, .35, .6], [.9, .9, .85]];

// ---- The furniture, placed relative to the room's size ----
// Desk and shelf run wall to wall along the front wall; the clock hangs above the shelf.
// `pile` is the spot on the open floor in front of the desk where the broken cup lies.
export function layoutOf({width: W, length: L, height: H}) {
   const front = -L / 2, CLOCK = .16;
   const desk = {x: 0, z: front + DESK.depth / 2, width: W, depth: DESK.depth, top: DESK.top};
   const shelf = {x: 0, z: front + SHELF.depth / 2, width: W, depth: SHELF.depth, top: SHELF.top};
   const clock = {x: 0, y: Math.min(H - CLOCK - .1, shelf.top + CLOCK + .3), z: front + .01, radius: CLOCK};
   const pile = [Math.max(-W / 2 + .4, -.15), Math.min(L / 2 - .4, front + DESK.depth + .5)];
   // What things can land on, as rectangles: middle, half width and depth, height.
   const surfaces = [desk, shelf].map(s => ({x: s.x, z: s.z, hw: s.width / 2, hd: s.depth / 2, y: s.top}));
   return {desk, shelf, clock, pile, surfaces, room: {W, L, H}};
}

// ---- A body: something that moves ----
// size: half extents for drawing; rad: radius for bumping into things; r: turn as angles about
// x, y, z; w: how fast it turns.
const body = (kind, p, size, rad, color, extra = {}) => ({
   kind, p: [...p], v: [0, 0, 0], r: [0, 0, 0], w: [0, 0, 0], size, rad, color,
   active: 1, asleep: 1, held: false, ...extra,
});

export function makeWorld(room) {
   const lay = layoutOf(room), {shelf, desk} = lay, {W, L} = lay.room, bodies = [];
   // Six books standing side by side on the left of the shelf.
   for (let i = 0; i < 6; i++) {
      const size = [.022 + .006 * (i % 3), .11 + .015 * (i % 2), .075];
      bodies.push(body('book', [-W / 2 + .15 + i * .1, shelf.top + size[1], shelf.z], size, .05, BOOK_COLORS[i]));
   }
   // The cup, on the left of the desk, and the shards it would break into.
   const cupAt = [-W / 2 + .3, desk.top + .05, desk.z], cup = bodies.length;
   bodies.push(body('cup', cupAt, [.04, .05, .04], .05, [.95, .95, .92]));
   for (let i = 0; i < SHARDS; i++)
      bodies.push(body('shard', cupAt, [.026, .008, .02], .015, [.95, .95, .92], {active: 0, of: cup}));
   // The paint ball, on the right of the desk, and the drops it would splat into: one big blob
   // in the middle, the rest smaller and smaller. A drop is a flat disc, thin along its own z.
   const paintAt = [W / 2 - .3, desk.top + .035, desk.z], paint = bodies.length;
   bodies.push(body('paint', paintAt, [.035, .035, .035], .035, PAINT));
   const rnd = seeded(7);
   for (let i = 0; i < DROPS; i++) {
      const r = i === 0 ? .07 : .012 + .03 * rnd() * rnd();
      bodies.push(body('drop', paintAt, [r, r * (.7 + .3 * rnd()), .002], .003, PAINT, {active: 0, of: paint}));
   }
   // Two balls on the floor, toward the back of the room.
   const inside = (v, half, r) => Math.max(-half + r + .05, Math.min(half - r - .05, v));
   bodies.push(body('ball', [inside(-.5, W / 2, .09), .09, inside(L / 2 - .3, L / 2, .09)], [.09, .09, .09], .09, [.9, .45, .2]));
   bodies.push(body('ball', [inside(.5, W / 2, .07), .07, inside(L / 2 - .6, L / 2, .07)], [.07, .07, .07], .07, [.3, .7, .9]));
   return {room: {...room}, layout: lay, bodies, t: 0, breaks: 0};
}

export const cupOf = world => world.bodies.findIndex(b => b.kind === 'cup');
export const paintOf = world => world.bodies.findIndex(b => b.kind === 'paint');
export const booksOf = world => world.bodies.map((b, i) => b.kind === 'book' ? i : -1).filter(i => i >= 0);

// ---- Random numbers that come out the same every time (so a break can be tested) ----
export function seeded(seed) {
   let a = seed >>> 0;
   return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
   };
}

// ---- Breaking the cup ----
function shatter(world, cup) {
   const c = world.bodies[cup], rnd = seeded(1000 + world.breaks++);
   c.active = 0;
   world.bodies.forEach(b => {
      if (b.of !== cup) return;
      const a = rnd() * 2 * Math.PI, out = .5 + rnd() * .8, up = 1 + rnd() * 1.2;
      b.p = [c.p[0] + (rnd() - .5) * .06, c.p[1] + .02, c.p[2] + (rnd() - .5) * .06];
      b.v = [Math.cos(a) * out + c.v[0] * .2, up, Math.sin(a) * out + c.v[2] * .2];
      b.r = [rnd() * 6, rnd() * 6, rnd() * 6];
      b.w = [(rnd() - .5) * 20, (rnd() - .5) * 20, (rnd() - .5) * 20];
      b.active = 1; b.asleep = 0;
   });
}

// ---- Splatting the paint ball ----
// It hit a surface whose normal is along axis k (0 x, 1 y, 2 z), lying at `plane` on that axis;
// `out` (+1 or -1) is the side of the surface the ball came from.
// The drops spread out ACROSS that surface from where it hit, and stick: they slide to a stop
// and never fall. A drop is turned so that its thin side faces out of the surface.
const FACING = [[0, Math.PI / 2, 0], [Math.PI / 2, 0, 0], [0, 0, 0]];      // see the drawing: turnY, turnX, turnZ
function splat(world, ball, k, plane, out) {
   const c = world.bodies[ball], rnd = seeded(2000 + world.breaks++);
   const [u, w] = [0, 1, 2].filter(a => a !== k);                                  // the two directions across the surface
   c.active = 0;
   world.bodies.forEach((b, n) => {
      if (b.of !== ball) return;
      const first = n === ball + 1, a = rnd() * 2 * Math.PI, speed = first ? 0 : .3 + rnd() * 1.5;
      b.p = [...c.p]; b.p[k] = plane + out * .003;
      b.v = [0, 0, 0]; b.v[u] = Math.cos(a) * speed; b.v[w] = Math.sin(a) * speed;
      b.r = [...FACING[k]]; b.r[2] = rnd() * 6;            // turnZ is applied first: a random turn within the surface
      b.w = [0, 0, 0];
      b.active = 1; b.asleep = 0;
   });
}
// A drop stuck to a surface: slides on it, slowing fast, and stays inside the room.
function slide(world, b, dt) {
   const {W, L, H} = world.layout.room, m = [W / 2, H, L / 2];
   for (let k = 0; k < 3; k++) b.p[k] += b.v[k] * dt;
   b.p = b.p.map((v, k) => k === 1 ? Math.max(0, Math.min(H, v)) : Math.max(-m[k], Math.min(m[k], v)));
   b.v = b.v.map(v => v * Math.max(0, 1 - 9 * dt));
   if (Math.hypot(...b.v) < .02) { b.v = [0, 0, 0]; b.asleep = 1; }
}

// Things lying still settle flat: each tilt eases toward the nearest quarter turn.
const flatten = (a, k) => { const q = Math.round(a / (Math.PI / 2)) * Math.PI / 2; return a + (q - a) * k; };

// ---- One step of time ----
// Returns the events of this step: 'break' when the cup broke, 'splat' when the paint ball did.
export function step(world, dt) {
   const {W, L, H} = world.layout.room, tops = world.layout.surfaces, events = [];

   world.bodies.forEach((b, i) => {
      if (!b.active || b.asleep || b.held) return;
      if (b.kind === 'drop') { slide(world, b, dt); return; }
      const bounce = b.kind === 'ball' ? .55 : b.kind === 'shard' ? .25 : .3;
      const before = b.p[1];
      if (!flying(b)) b.v[1] -= GRAVITY * dt;
      for (let k = 0; k < 3; k++) { b.p[k] += b.v[k] * dt; b.r[k] += b.w[k] * dt; }

      // Landing: on the floor, or on the desk or shelf if it was above it.
      let ground = 0;
      for (const s of tops)
         if (Math.abs(b.p[0] - s.x) < s.hw && Math.abs(b.p[2] - s.z) < s.hd && before - b.rad >= s.y - 1e-6) ground = Math.max(ground, s.y);
      let landed = false;
      if (b.p[1] - b.rad < ground) {
         const speed = -b.v[1];
         b.p[1] = ground + b.rad;
         if (b.kind === 'cup' && speed > BREAK_SPEED) { shatter(world, i); events.push('break'); return; }
         if (b.kind === 'paint' && speed > SPLAT_SPEED) { splat(world, i, 1, ground, 1); events.push('splat'); return; }
         b.v[1] = speed * bounce < .3 ? 0 : speed * bounce;
         landed = true;
      }
      // The walls and the ceiling.
      const walls = [[0, W / 2], [2, L / 2]];
      for (const [k, half] of walls)
         if (Math.abs(b.p[k]) + b.rad > half) {
            b.p[k] = Math.sign(b.p[k]) * (half - b.rad);
            if (b.kind === 'cup' && Math.abs(b.v[k]) > BREAK_SPEED) { shatter(world, i); events.push('break'); return; }
            if (b.kind === 'paint' && Math.abs(b.v[k]) > SPLAT_SPEED) { splat(world, i, k, Math.sign(b.p[k]) * half, -Math.sign(b.p[k])); events.push('splat'); return; }
            b.v[k] = -b.v[k] * bounce;
         }
      if (b.p[1] + b.rad > H) {
         if (b.kind === 'paint' && b.v[1] > SPLAT_SPEED) { splat(world, i, 1, H, -1); events.push('splat'); return; }
         b.p[1] = H - b.rad; b.v[1] = -Math.abs(b.v[1]) * bounce;
      }

      // On the ground: rub to a stop, lie flat, and fall asleep when still.
      if (landed || b.p[1] - b.rad <= ground + 1e-4) {
         const rub = Math.max(0, 1 - (b.kind === 'ball' ? 1.5 : 6) * dt);
         b.v[0] *= rub; b.v[2] *= rub;
         for (let k = 0; k < 3; k++) b.w[k] *= Math.max(0, 1 - 6 * dt);
         if (b.kind !== 'ball') { b.r[0] = flatten(b.r[0], .2); b.r[2] = flatten(b.r[2], .2); }
         if (Math.hypot(...b.v) < .05 && Math.hypot(...b.w) < .3) { b.v = [0, 0, 0]; b.w = [0, 0, 0]; b.asleep = 1; }
      }
   });
   world.t += dt;
   return events;
}

// ---- Pushing things ----
export function launch(world, i, v, spin = [0, 0, 0]) {
   const b = world.bodies[i];
   if (!b?.active) return;
   b.v = [...v]; b.w = [...spin]; b.asleep = 0; b.held = false;
}

// ---- The whole state as numbers, and back ----
const PER = 14;                               // p3 v3 r3 w3 active asleep
export function pack(world) {
   const out = new Float32Array(2 + PER * world.bodies.length);
   out[0] = world.t; out[1] = world.breaks;
   world.bodies.forEach((b, i) => {
      const o = 2 + PER * i;
      out.set([...b.p, ...b.v, ...b.r, ...b.w, b.active, b.asleep], o);
   });
   return out;
}
export function unpack(world, snap) {
   world.t = snap[0]; world.breaks = snap[1];
   world.bodies.forEach((b, i) => {
      const o = 2 + PER * i, s = k => Array.from(snap.subarray(o + k, o + k + 3));
      b.p = s(0); b.v = s(3); b.r = s(6); b.w = s(9);
      b.active = snap[o + 12]; b.asleep = snap[o + 13]; b.held = false;
   });
   return world;
}
// Everything about body i in a snapshot.
export function readBody(snap, i) {
   const o = 2 + PER * i, s = k => Array.from(snap.subarray(o + k, o + k + 3));
   return {p: s(0), v: s(3), r: s(6), w: s(9), active: snap[o + 12], asleep: snap[o + 13]};
}
// Just where body i was in a snapshot (for drawing trails).
export const placeIn = (snap, i) => Array.from(snap.subarray(2 + PER * i, 2 + PER * i + 3));
export const activeIn = (snap, i) => snap[2 + PER * i + 12] > .5;
