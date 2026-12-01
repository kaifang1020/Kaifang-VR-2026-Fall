/*
 * CATCHING INVERTED THINGS — like the bullet in Tenet that jumps up off the table into the hand.
 * Pure functions, no scene graph, so they can be tested (catchFall.test.mjs).
 *
 * Two things in the room can break: the cup (into shards) and the paint ball (into drops of
 * paint stuck to a wall). Each piece knows what it is a piece of (physics.js: b.of).
 *
 * A broken thing's fall is a list of moments (snapshots, see physics.js: pack), from the moment
 * it was let go to the moment the last piece lay still. Catching it plays only that thing and
 * its pieces back through the list, last moment first: the shards jump up and fly together, or
 * the paint gathers off the wall into a ball, and the whole thing comes back into the hand.
 * Everything else in the room keeps going forward. That contrast is what makes it look
 * inverted, rather than like a video played backward.
 *
 *    openingFrames  how the room starts: a cup dropped on the floor, a paint ball thrown at the wall
 *    planCatch      where in a fall to start and stop
 *    applyCatch     put the pieces where they were at the plan's current moment, bent toward
 *                   the hand so that the thing ends exactly in it
 *    stepCatch      one moment further back; true when the thing has reached the hand
 */
import { makeWorld, step, launch, pack, cupOf, paintOf, readBody, throwAt, GRAVITY } from './physics.js';

export const DROP_HEIGHT = 1.9;               // the room's first cup fell from about this high
export const CATCH_REACH = .45;               // a hand this close, across the floor, to the shards can catch the cup
export const AIM = .2;                        // radians: pointing this close to the paint is pointing at it

// The thing and all its pieces.
export const piecesOf = (world, whole) => [whole, ...world.bodies.map((b, i) => b.of === whole ? i : -1).filter(i => i >= 0)];

// It is broken, and every piece lies still: there is something to catch.
export const settled = (world, whole) => !world.bodies[whole].active
   && world.bodies.every(b => b.of !== whole || !b.active || b.asleep);

// The middle of the pieces.
export function pileCentre(world, whole) {
   const s = world.bodies.filter(b => b.of === whole && b.active);
   if (!s.length) return null;
   return [0, 1, 2].map(k => s.reduce((sum, b) => sum + b.p[k], 0) / s.length);
}

// The speed to throw something from `from` so that it is at `to` after `time` seconds.
export const aimed = (from, to, time) => [0, 1, 2].map(k => (to[k] - from[k]) / time + (k === 1 ? GRAVITY * time / 2 : 0));

// Let go of `whole` at p with speed v, and record every step until it lies broken and still.
export function recordFall(world, whole, p, v, dt = 1 / 60, most = 8) {
   world.bodies[whole].p = [...p];
   launch(world, whole, v);
   const frames = [pack(world)];
   for (let k = 0; k < most / dt && !settled(world, whole); k++) { step(world, dt); frames.push(pack(world)); }
   return frames;
}

// How the room starts. One after the other, in one world: the cup dropped over the open floor,
// then the paint ball thrown at the front wall, between the desk and the shelf.
export function openingFrames(room) {
   const world = makeWorld(room), cup = cupOf(world), paint = paintOf(world), {pile, desk, shelf, room: {L}} = world.layout;
   const cupFall = recordFall(world, cup, [pile[0], DROP_HEIGHT, pile[1]], [0, 0, 0]);
   const from = [.1, 1.35, pile[1]], to = [.15, (desk.top + shelf.top) / 2 + .05, -L / 2];
   const paintFall = recordFall(world, paint, from, throwAt(from, to));
   // The paint's first moment (in the hand) is at the same time as the cup's last: keep one.
   return {world, frames: [...cupFall, ...paintFall.slice(1)], falls: {[cup]: cupFall, [paint]: paintFall}};
}

// end:  the last moment anything still moved (the long still tail is skipped, so the pieces
//       jump as soon as the trigger is pulled).
// from: where the catch stops. 'start': the moment it was let go. 'height': the moment the
//       falling thing was at the height of the hand (the first cup fell from high above it).
export function planCatch(frames, whole, ids, hand, stop = 'start') {
   const last = frames.length - 1, rest = ids.map(i => readBody(frames[last], i).p);
   let end = last;
   while (end > 0 && ids.every((i, n) => {
      const p = readBody(frames[end - 1], i).p;
      return Math.hypot(p[0] - rest[n][0], p[1] - rest[n][1], p[2] - rest[n][2]) < 1e-3;
   })) end--;
   let from = 0;
   if (stop === 'height') {
      let best = Infinity;
      for (let k = 0; k <= end; k++) {
         const c = readBody(frames[k], whole);
         if (!c.active) break;                                  // it has hit something
         const d = Math.abs(c.p[1] - hand[1]);
         if (d < best) { best = d; from = k; }
      }
   }
   return {frames, whole, ids, from, end, k: end};
}

// How far along the catch is: 0 where the pieces lie, 1 in the hand, eased at both ends.
const progress = plan => {
   const s = plan.end > plan.from ? (plan.end - plan.k) / (plan.end - plan.from) : 1;
   return s * s * (3 - 2 * s);
};

export function applyCatch(world, plan, hand) {
   const snap = plan.frames[plan.k], at = readBody(plan.frames[plan.from], plan.whole).p;
   const bend = progress(plan), off = [0, 1, 2].map(k => (hand[k] - at[k]) * bend);
   for (const i of plan.ids) {
      const f = readBody(snap, i), b = world.bodies[i];
      b.p = f.p.map((v, k) => v + off[k]);
      b.v = f.v;                                                // if time is stopped here, it goes on from here
      b.r = f.r; b.w = [0, 0, 0];
      b.active = f.active; b.asleep = 0; b.held = true;
   }
}

export function stepCatch(plan, steps = 1) {
   plan.k = Math.max(plan.from, plan.k - steps);
   return plan.k <= plan.from;
}

// Where a controller points: the engine's beam leaves the controller tilted 45 degrees down
// (controllerInput.js: ControllerBeam), along minus the beam's z axis.
export function aimOf(m) {
   const s = Math.SQRT1_2, d = [0, 1, 2].map(k => -(s * m[4 + k] + s * m[8 + k])), n = Math.hypot(...d);
   return d.map(v => v / n);
}

// Is a controller at `hand`, pointing along `dir`, pointing at `target`?
export function pointsAt(hand, dir, target, angle = AIM) {
   const to = [0, 1, 2].map(k => target[k] - hand[k]), n = Math.hypot(...to);
   return n > 1e-6 && (to[0] * dir[0] + to[1] * dir[1] + to[2] * dir[2]) / n > Math.cos(angle);
}
