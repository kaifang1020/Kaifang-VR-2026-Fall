import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, step, unpack, cupOf, paintOf, readBody, launch, PAINT } from './physics.js';
import { openingFrames, recordFall, planCatch, applyCatch, stepCatch, piecesOf, settled, pileCentre, aimed, aimOf, pointsAt, DROP_HEIGHT } from './catchFall.js';

const ROOM = {width: 1.448, length: 2.362, height: 2.921};
const opening = openingFrames(ROOM);
const base = makeWorld(ROOM), CUP = cupOf(base), PAINTBALL = paintOf(base);

// A room the way the scene starts: both falls already happened, everything lies still.
const start = () => { const w = makeWorld(ROOM); unpack(w, opening.frames[opening.frames.length - 1]); return w; };
const near = (a, b, eps = 1e-4) => a.every((v, k) => Math.abs(v - b[k]) < eps);
const catchAll = (w, whole, hand, stop) => {
   const plan = planCatch(opening.falls[whole], whole, piecesOf(w, whole), hand, stop);
   let steps = 0;
   while (!stepCatch(plan)) { applyCatch(w, plan, hand); steps++; }
   applyCatch(w, plan, hand);
   return steps;
};

// ---- How the room starts ----
test('the room starts after two falls: the cup broken on the floor, the paint splatted on the front wall', () => {
   const w = start();
   assert.ok(settled(w, CUP) && settled(w, PAINTBALL));
   const cup0 = readBody(opening.frames[0], CUP);
   assert.ok(cup0.active && Math.abs(cup0.p[1] - DROP_HEIGHT) < 1e-5);
   const drops = w.bodies.filter(b => b.of === PAINTBALL);
   assert.ok(drops.every(d => d.active && Math.abs(d.p[2] + ROOM.length / 2) < .01), 'every drop is on the front wall');
   const mid = pileCentre(w, PAINTBALL), {desk, shelf} = w.layout;
   assert.ok(mid[1] > desk.top && mid[1] < shelf.top, 'between the desk and the shelf');
   assert.ok(drops.every(d => d.color === PAINT));
});

test('a paint ball hitting a wall splats: the drops spread across the wall and stay on it', () => {
   const w = makeWorld(ROOM), p = paintOf(w);
   const frames = recordFall(w, p, [0, 1.2, 0], [0, 0, -4]);
   const drops = w.bodies.filter(b => b.of === p);
   assert.equal(w.bodies[p].active, 0);
   assert.ok(drops.every(d => Math.abs(d.p[2] + ROOM.length / 2) < .01));
   const spread = Math.max(...drops.map(d => Math.hypot(d.p[0], d.p[1] - drops[0].p[1])));
   assert.ok(spread > .05 && spread < .4, `spread ${spread.toFixed(2)} m`);
   assert.ok(frames.length < 2 * 60, 'it settles quickly');
});

test('a slow paint ball does not splat; dropped from a hand it splats on the floor', () => {
   const w = makeWorld(ROOM), p = paintOf(w);
   recordFall(w, p, [0, .1, 0], [0, 0, 0], 1 / 60, 1);
   assert.equal(w.bodies[p].active, 1, 'set down gently');
   const v = makeWorld(ROOM), q = paintOf(v);
   recordFall(v, q, [0, 1.1, 0], [0, 0, 0]);
   assert.equal(v.bodies[q].active, 0);
   assert.ok(v.bodies.filter(b => b.of === q).every(d => Math.abs(d.p[1]) < .01), 'on the floor');
});

test('aimed: a throw that arrives where it was aimed', () => {
   const w = makeWorld(ROOM), b = w.bodies.findIndex(b => b.kind === 'ball');
   w.bodies[b].p = [0, 1.4, .5];
   launch(w, b, aimed([0, 1.4, .5], [.2, 1.6, -.3], .4));
   for (let k = 0; k < 24; k++) step(w, 1 / 60);
   assert.ok(near(w.bodies[b].p, [.2, 1.6, -.3], .05));          // a step of 1/60 s is a little off
});

// ---- Catching ----
test('the catch starts exactly where the pieces lie: nothing jumps when the trigger is pulled', () => {
   for (const whole of [CUP, PAINTBALL]) {
      const w = start(), ids = piecesOf(w, whole), before = ids.map(i => [...w.bodies[i].p]), hand = [.2, 1.2, .3];
      const plan = planCatch(opening.falls[whole], whole, ids, hand, whole === CUP ? 'height' : 'start');
      applyCatch(w, plan, hand);
      ids.forEach((i, n) => { if (w.bodies[i].active) assert.ok(near(w.bodies[i].p, before[n], 1e-3)); });
   }
});

test('half way through, the shards are in the air, flying back together', () => {
   const w = start(), hand = [0, 1.2, 0], plan = planCatch(opening.falls[CUP], CUP, piecesOf(w, CUP), hand, 'height');
   let highest = 0;
   while (!stepCatch(plan)) {
      applyCatch(w, plan, hand);
      const shards = w.bodies.filter(b => b.of === CUP && b.active);
      if (shards.length) highest = Math.max(highest, shards.reduce((s, b) => s + b.p[1], 0) / shards.length);
   }
   assert.ok(highest > .12, `the shards rose to ${highest.toFixed(2)} m on average`);
});

test('the paint gathers off the wall into a ball, and the ball flies into my hand', () => {
   const w = start(), hand = [.1, 1.3, .4];
   const plan = planCatch(opening.falls[PAINTBALL], PAINTBALL, piecesOf(w, PAINTBALL), hand);
   let gathered = false, flew = false;
   while (!stepCatch(plan)) {
      applyCatch(w, plan, hand);
      const ball = w.bodies[PAINTBALL];
      if (ball.active && !gathered) { gathered = true; assert.ok(w.bodies.every(b => b.of !== PAINTBALL || !b.active), 'no drops left on the wall'); }
      if (ball.active && ball.p[2] > -ROOM.length / 2 + .3) flew = true;
   }
   assert.ok(gathered && flew);
   const thrownFrom = readBody(opening.falls[PAINTBALL][0], PAINTBALL);
   assert.ok(thrownFrom.active && !thrownFrom.asleep && thrownFrom.p[1] > 1.2, 'the fall starts in the hand that threw it');
});

test('at the end the whole thing is exactly in my hand, and its pieces are gone', () => {
   for (const [whole, stop] of [[CUP, 'height'], [PAINTBALL, 'start']]) {
      const w = start(), hand = [.2, 1.1, .2];
      const steps = catchAll(w, whole, hand, stop);
      assert.equal(w.bodies[whole].active, 1);
      assert.ok(near(w.bodies[whole].p, hand, 1e-6));
      assert.ok(w.bodies.every(b => b.of !== whole || !b.active));
      assert.ok(steps > 15 && steps < 4 * 60, `takes ${(steps / 60).toFixed(2)} s`);
   }
});

test('catching one thing leaves the other alone', () => {
   const w = start(), drops = w.bodies.filter(b => b.of === PAINTBALL).map(b => [...b.p]);
   catchAll(w, CUP, [0, 1.1, 0], 'height');
   w.bodies.filter(b => b.of === PAINTBALL).forEach((b, n) => assert.ok(near(b.p, drops[n], 1e-6)));
   assert.ok(settled(w, PAINTBALL));
});

test('a hand held higher stops the falling cup earlier', () => {
   const ids = piecesOf(base, CUP), f = opening.falls[CUP];
   const low = planCatch(f, CUP, ids, [0, .8, 0], 'height'), high = planCatch(f, CUP, ids, [0, 1.6, 0], 'height');
   assert.ok(high.from < low.from);
   assert.ok(Math.abs(readBody(f[high.from], CUP).p[1] - 1.6) < .1);
});

test('the other things in the room keep going forward during a catch', () => {
   const w = start(), ball = w.bodies.findIndex(b => b.kind === 'ball'), hand = [0, 1.2, 0];
   w.bodies[ball].p[1] = 1.5; w.bodies[ball].asleep = 0;
   const plan = planCatch(opening.falls[CUP], CUP, piecesOf(w, CUP), hand, 'height');
   for (let k = 0; k < 20; k++) { stepCatch(plan); applyCatch(w, plan, hand); step(w, 1 / 60); }
   assert.ok(w.bodies[ball].p[1] < 1.5, 'the ball fell');
});

// ---- Pointing ----
test('a controller held level points ahead and 45 degrees down; pointing at something is checked by angle', () => {
   const level = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1];
   const d = aimOf(level);
   assert.ok(near(d, [0, -Math.SQRT1_2, -Math.SQRT1_2], 1e-9));
   assert.ok(pointsAt([0, 1, 0], d, [0, 0, -1]));
   assert.ok(!pointsAt([0, 1, 0], d, [0, 1, -1]), 'straight ahead is 45 degrees off');
});

test('a paint ball thrown from the middle of the room flies straight over the desk to the wall', () => {
   const w = makeWorld(ROOM), p = paintOf(w);
   recordFall(w, p, [.1, 1.3, .2], [0, 0, -2.5]);                     // a gentle throw; with gravity it would land on the desk
   const drops = w.bodies.filter(b => b.of === p);
   assert.ok(drops.every(d => Math.abs(d.p[2] + ROOM.length / 2) < .01), 'on the front wall');
   assert.ok(Math.abs(drops[0].p[1] - 1.3) < .02, 'at the height it was thrown');
});
