import test from 'node:test';
import assert from 'node:assert/strict';
import { ft, ROOMS, wallsOf, edgesOf, toWorld, toRoom, fromCorners, nudge, facingOf, liftTo, HOME, LIFT } from './roomFit.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
const nearV = (a, b, eps = 1e-6) => a.forEach((v, i) => near(v, b[i], eps));

test('feet and inches become metres', () => {
   near(ft(1), .3048);
   near(ft(10, 3), 3.1242);
   near(ROOMS.home.length, 4.3434);
   near(ROOMS.small.width, 1.4732);
   near(ROOMS.carrel.height, 2.9210);
});

test('four walls standing on the floor, at the edges of the room', () => {
   const room = {width: 4, length: 6, height: 2.5}, walls = wallsOf(room);
   assert.equal(walls.length, 4);
   for (const w of walls) near(w.centre[1], 1.25);
   nearV(walls.find(w => w.name === 'front').centre, [0, 1.25, -3]);
   nearV(walls.find(w => w.name === 'right').centre, [2, 1.25, 0]);
   near(walls.find(w => w.name === 'left').half[0], 3);              // a side wall is as long as the room
});

test('each wall faces into the room', () => {
   // A square faces +z; turned by yaw (see toWorld) its facing must point at the middle.
   for (const w of wallsOf({width: 4, length: 6, height: 2.5})) {
      const facing = toWorld({at: [0, 0, 0], yaw: w.yaw}, [0, 0, 1]);
      const toMiddle = [-w.centre[0], -w.centre[2]];
      assert.ok(facing[0] * toMiddle[0] + facing[2] * toMiddle[1] > 0, w.name);
   }
});

test('twelve edges, each as long as one side', () => {
   const edges = edgesOf({width: 4, length: 6, height: 2.5});
   assert.equal(edges.length, 12);
   const lengths = edges.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])).sort();
   assert.deepEqual(lengths.map(l => +l.toFixed(3)), [2.5, 2.5, 2.5, 2.5, 4, 4, 4, 4, 6, 6, 6, 6]);
});

test('toWorld turns the same way as turnY, then moves', () => {
   const quarter = {at: [1, 0, 2], yaw: Math.PI / 2};
   nearV(toWorld(quarter, [1, 0, 0]), [1, 0, 1]);                    // +x turns to -z
   nearV(toWorld(quarter, [0, 3, 1]), [2, 3, 2]);                    // +z turns to +x
});

// Put a known room somewhere in the world, touch its real corners, and the fit must find it again.
const room = {width: 3, length: 4.5, height: 2.4};
const placed = {at: [.7, 0, -1.2], yaw: .4};
const corner = (x, z) => { const p = toWorld(placed, [x, 0, z]); return [p[0], p[1] + LIFT, p[2]]; };
const eye = toWorld(placed, [0, 1.6, 0]);                             // standing in the middle

test('two corners along the width wall: the turn, the place, and a measured width', () => {
   const fit = fromCorners([corner(-1.5, -2.25), corner(1.5, -2.25)], eye, {...room, width: 2.8});
   near(fit.room.width, 3);                                          // measured, not the rough 2.8
   near(fit.room.length, 4.5);
   nearV(fit.pose.at, placed.at);
   for (const p of [[1.5, 2.25], [-1.5, 2.25]])                       // the far corners land right too
      nearV(toWorld(fit.pose, [p[0] * fit.room.width / 3, 0, p[1]]), toWorld(placed, [p[0], 0, p[1]]));
});

test('two corners along a long wall work as well', () => {
   const fit = fromCorners([corner(1.5, -2.25), corner(1.5, 2.25)], eye, room);
   near(fit.room.length, 4.5);
   nearV(fit.pose.at, placed.at);
   // The room is the same box whichever way round it was found, so compare its corners.
   const mine = [[-1.5, -2.25], [1.5, -2.25], [1.5, 2.25], [-1.5, 2.25]].map(([x, z]) => toWorld(fit.pose, [x, 0, z]));
   for (const [x, z] of [[-1.5, -2.25], [1.5, 2.25]])
      assert.ok(mine.some(m => Math.hypot(m[0] - toWorld(placed, [x, 0, z])[0], m[2] - toWorld(placed, [x, 0, z])[2]) < 1e-6));
});

test('the room goes on MY side of the wall I touched', () => {
   const outside = toWorld(placed, [0, 1.6, -5]);                     // standing beyond the front wall
   const fit = fromCorners([corner(-1.5, -2.25), corner(1.5, -2.25)], outside, room);
   nearV(fit.pose.at, toWorld(placed, [0, 0, -4.5]));
});

test('a third corner measures the other side and centres the room exactly', () => {
   const fit = fromCorners([corner(-1.5, -2.25), corner(1.5, -2.25), corner(1.5, 2.25)], eye, {width: 3.3, length: 4, height: 2.4});
   near(fit.room.width, 3);
   near(fit.room.length, 4.5);
   nearV(fit.pose.at, placed.at);
});

test('the floor is where the controller lay, not where it is tracked', () => {
   const lifted = (x, z) => { const p = corner(x, z); return [p[0], p[1] + .1, p[2]]; };
   near(fromCorners([lifted(-1.5, -2.25), lifted(1.5, -2.25)], eye, room).pose.at[1], .1);
});

test('one corner, or the same corner twice, is not enough', () => {
   assert.equal(fromCorners([corner(-1.5, -2.25)], eye, room), null);
   assert.equal(fromCorners([corner(-1.5, -2.25), corner(-1.4, -2.25)], eye, room), null);
});

test('joysticks: a small wobble does nothing', () => {
   assert.equal(nudge(HOME, room, {left: {x: .1, y: -.1}, right: {x: 0, y: .15}}, [0, -1], 1), null);
});

test('joysticks: left slides the way I face, right turns and raises the ceiling', () => {
   const up = nudge(HOME, room, {left: {x: 0, y: -1}, right: {x: 0, y: 0}}, [0, -1], 1);
   nearV(up.pose.at, [0, 0, -.25]);                                  // pushed up: away from me
   const right = nudge(HOME, room, {left: {x: 1, y: 0}, right: {x: 0, y: 0}}, [0, -1], 1);
   nearV(right.pose.at, [.25, 0, 0]);
   const turned = nudge(HOME, room, {left: {x: 0, y: 0}, right: {x: 1, y: -1}}, [0, -1], 1);
   assert.ok(turned.pose.yaw < 0);
   near(turned.room.height, 2.6);
});

test('the head faces minus its third axis, flattened onto the floor', () => {
   const ahead = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.6, 0, 1];    // looking straight down -z
   nearV(facingOf(ahead), [0, -1]);
   const tilted = [1, 0, 0, 0, 0, .8, .6, 0, 0, -.6, .8, 0, 0, 1.6, 0, 1];
   nearV(facingOf(tilted), [0, -1]);                                  // looking down still faces -z
});

test('toRoom undoes toWorld', () => {
   const pose = {at: [1.2, .1, -3], yaw: 2.2};
   for (const p of [[0, 0, 0], [1, 2, 3], [-.4, 1.1, 2]]) nearV(toRoom(pose, toWorld(pose, p)), p);
});

test('a controller lying on a 29" desk sets the floor so the desk is 29" up', () => {
   const pose = {at: [.5, .08, -1], yaw: .3};                          // the floor came out 8 cm too high
   const onDesk = [.2, .737 + LIFT, -1.4];                              // the real desk top, tracked
   const fixed = liftTo(pose, onDesk, .737);
   near(fixed.at[1], 0);
   near(toRoom(fixed, onDesk)[1] - LIFT, .737);
   assert.deepEqual([fixed.at[0], fixed.at[2], fixed.yaw], [.5, -1, .3]);   // nothing else moves
});
