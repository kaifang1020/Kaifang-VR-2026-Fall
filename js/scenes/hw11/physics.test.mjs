import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWorld, step, launch, pack, unpack, cupOf, booksOf, seeded, layoutOf, placeIn, activeIn, BREAK_SPEED, SHARDS, DESK } from './physics.js';
import { createTimeline } from './timeline.js';

const ROOM = {width: 1.448, length: 2.362, height: 2.921};               // the study room, 4'9" x 7'9" x 9'7"
const PUSH = [0, 0, 3];                                                     // off the front edge of the desk
const run = (world, seconds, dt = 1 / 60) => { const ev = []; for (let t = 0; t < seconds; t += dt) ev.push(...step(world, dt)); return ev; };
const shards = w => w.bodies.filter(b => b.kind === 'shard');

test('a fresh room: everything at rest, the shards not there yet', () => {
   const w = makeWorld(ROOM);
   assert.equal(booksOf(w).length, 6);
   assert.equal(shards(w).length, SHARDS);
   assert.ok(shards(w).every(s => !s.active));
   const before = pack(w);
   run(w, 2);
   assert.deepEqual(Array.from(pack(w)).slice(2), Array.from(before).slice(2));   // nothing moved by itself
});

test('the desk and the shelf run wall to wall along the front wall, the clock above them', () => {
   const {desk, shelf, clock, pile} = layoutOf(ROOM), W = ROOM.width / 2, front = -ROOM.length / 2;
   assert.equal(desk.width, ROOM.width);
   assert.ok(Math.abs(desk.z - desk.depth / 2 - front) < 1e-9 && Math.abs(shelf.z - shelf.depth / 2 - front) < 1e-9);
   assert.ok(Math.abs(desk.top - 29 * .0254) < 1e-9, 'a 29 inch desk');
   assert.ok(clock.y - clock.radius > shelf.top && clock.y + clock.radius < ROOM.height);
   assert.ok(pile[1] > desk.z + desk.depth / 2 && Math.abs(pile[0]) < W, 'the pile is on the open floor');
});

test('everything starts where it should: books on the shelf, cup on the desk, balls in the room', () => {
   const w = makeWorld(ROOM), {desk, shelf} = w.layout;
   for (const i of booksOf(w)) { const b = w.bodies[i]; assert.ok(Math.abs(b.p[1] - b.size[1] - shelf.top) < 1e-9 && Math.abs(b.p[0]) < ROOM.width / 2); }
   const cup = w.bodies[cupOf(w)];
   assert.ok(Math.abs(cup.p[1] - cup.rad - desk.top) < 1e-9);
   for (const b of w.bodies.filter(b => b.kind === 'ball')) assert.ok(Math.abs(b.p[0]) + b.rad <= ROOM.width / 2 && Math.abs(b.p[2]) + b.rad <= ROOM.length / 2);
});

test('a ball thrown at the wall bounces back off it and comes to rest inside the room', () => {
   const w = makeWorld(ROOM), i = w.bodies.findIndex(b => b.kind === 'ball');
   launch(w, i, [6, 2, 0]);
   let hit = false;
   for (let k = 0; k < 600; k++) { step(w, 1 / 60); if (w.bodies[i].v[0] < 0) hit = true; }
   const b = w.bodies[i];
   assert.ok(hit, 'it turned around at the wall');
   assert.ok(Math.abs(b.p[0]) + b.rad <= ROOM.width / 2 + 1e-6);
   assert.ok(Math.abs(b.p[1] - b.rad) < 1e-6, 'on the floor');
   assert.equal(b.asleep, 1);
});

test('a cup pushed off the desk falls and breaks into shards', () => {
   const w = makeWorld(ROOM), c = cupOf(w);
   launch(w, c, PUSH);
   const events = run(w, 3);
   assert.deepEqual(events, ['break']);
   assert.equal(w.bodies[c].active, 0);
   assert.ok(shards(w).every(s => s.active));
   assert.ok(shards(w).every(s => s.p[1] >= 0 && Math.abs(s.p[0]) <= ROOM.width / 2), 'the shards stay in the room');
});

test('a cup set down slowly does not break', () => {
   const w = makeWorld(ROOM), c = cupOf(w);
   w.bodies[c].p[1] += .05;                   // lifted 5 cm and let go: lands at about 1 m/s
   launch(w, c, [0, 0, 0]);
   assert.ok(Math.sqrt(2 * 9.8 * .05) < BREAK_SPEED);
   assert.deepEqual(run(w, 1), []);
   assert.equal(w.bodies[c].active, 1);
});

test('the same break comes out the same every time', () => {
   const a = makeWorld(ROOM), b = makeWorld(ROOM);
   launch(a, cupOf(a), PUSH); launch(b, cupOf(b), PUSH);
   run(a, 1.5); run(b, 1.5);
   assert.deepEqual(Array.from(pack(a)), Array.from(pack(b)));
   const r = seeded(7), s = seeded(7);
   assert.equal(r(), s());
});

test('a book thrown off the shelf lands flat on the floor', () => {
   const w = makeWorld(ROOM), i = booksOf(w)[2];
   launch(w, i, [0, 1, 2.5], [3, 5, 2]);
   run(w, 5);
   const b = w.bodies[i];
   assert.equal(b.asleep, 1);
   assert.ok(Math.abs(b.p[1] - b.rad) < 1e-6);
   for (const k of [0, 2]) {
      const q = b.r[k] / (Math.PI / 2);
      assert.ok(Math.abs(q - Math.round(q)) < .05, 'lying flat');
   }
});

test('pack and unpack put the room back exactly', () => {
   const w = makeWorld(ROOM);
   launch(w, cupOf(w), PUSH);
   run(w, 1.2);
   const snap = pack(w), copy = makeWorld(ROOM);
   unpack(copy, snap);
   assert.deepEqual(Array.from(pack(copy)), Array.from(snap));
   assert.deepEqual(placeIn(snap, cupOf(w)).map(v => +v.toFixed(4)), w.bodies[cupOf(w)].p.map(v => +Math.fround(v).toFixed(4)));
   assert.equal(activeIn(snap, cupOf(w)), false);
});

// ---- The point of it all: the room runs backward ----
test('rewinding the timeline un-breaks the cup and puts it back on the desk', () => {
   const w = makeWorld(ROOM), c = cupOf(w), tl = createTimeline(1000);
   const start = Array.from(w.bodies[c].p);
   tl.record(pack(w));
   launch(w, c, PUSH);
   for (let k = 0; k < 180; k++) { step(w, 1 / 60); tl.record(pack(w)); }
   assert.equal(w.bodies[c].active, 0, 'broken');

   unpack(w, tl.rewind(-1000));                // all the way back
   assert.equal(w.bodies[c].active, 1, 'whole again');
   assert.ok(shards(w).every(s => !s.active));
   assert.deepEqual(w.bodies[c].p.map(v => +v.toFixed(5)), start.map(v => +Math.fround(v).toFixed(5)));
});

test('rewinding half way shows the cup in mid-air, falling the other way', () => {
   const w = makeWorld(ROOM), c = cupOf(w), tl = createTimeline(1000);
   tl.record(pack(w));
   launch(w, c, PUSH);
   let fallingAt = -1;
   for (let k = 0; k < 180; k++) {
      step(w, 1 / 60); tl.record(pack(w));
      if (fallingAt < 0 && w.bodies[c].active && w.bodies[c].p[1] < .5) fallingAt = tl.length - 1;
   }
   unpack(w, tl.rewind(fallingAt - tl.head));
   assert.equal(w.bodies[c].active, 1);
   assert.ok(w.bodies[c].p[1] > .05 && w.bodies[c].p[1] < DESK.top, 'between desk and floor');
});

test('after rewinding, time runs forward again from there, and the old future is gone', () => {
   const w = makeWorld(ROOM), c = cupOf(w), tl = createTimeline(1000);
   tl.record(pack(w));
   launch(w, c, PUSH);
   for (let k = 0; k < 180; k++) { step(w, 1 / 60); tl.record(pack(w)); }
   unpack(w, tl.rewind(-170));
   const kept = tl.head;
   unpack(w, tl.resume());
   assert.equal(tl.length, kept + 1);
   assert.ok(tl.atEnd);
   // The cup is still on its way down with the speed it had then, so it breaks again.
   assert.deepEqual(run(w, 3), ['break']);
});
