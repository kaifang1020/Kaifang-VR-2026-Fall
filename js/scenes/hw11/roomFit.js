/*
 * FITTING A VIRTUAL ROOM TO THE REAL ONE — the logic of Assignment 11, step 1. Pure functions,
 * no scene graph, so they can be tested (roomFit.test.mjs).
 *
 *   1. The room       its size, from feet and inches, and where its walls and edges are.
 *   2. Its pose       where the room stands in the headset's world: a floor point and a turn.
 *   3. Fitting it     from corners touched with a controller, or nudged with the joysticks.
 *
 * Room coordinates: the middle of the floor is the origin, x runs along the WIDTH, z along the
 * LENGTH, y is up. So the floor goes from -width/2 to width/2 in x and -length/2 to length/2 in z.
 */

// ---- 1. The room ----
export const ft = (feet, inches = 0) => (feet * 12 + inches) * .0254;          // feet and inches -> metres

// Rough measurements of real rooms (width, length, height). ROOM is the one used until corners
// are touched in "myroom"; touching three corners measures the real width and length anyway.
export const ROOMS = {
   home:  {width: ft(10, 3), length: ft(14, 3), height: ft(7, 11)},
   small: {width: ft(4, 10), length: ft(7, 11), height: ft(7, 10)},
   carrel: {width: ft(4, 9), length: ft(7, 9), height: ft(9, 7)},       // the study room with the desk
};
export const ROOM = ROOMS.carrel;

// The four walls, each a rectangle standing on the floor. `yaw` turns a square that faces +z
// (the way a fresh square faces) so that it faces INTO the room; `half` is its half width and height.
export function wallsOf({width: W, length: L, height: H}) {
   return [
      {name: 'front', centre: [0, H / 2, -L / 2], yaw: 0,            half: [W / 2, H / 2]},
      {name: 'back',  centre: [0, H / 2,  L / 2], yaw: Math.PI,      half: [W / 2, H / 2]},
      {name: 'left',  centre: [-W / 2, H / 2, 0], yaw: Math.PI / 2,  half: [L / 2, H / 2]},
      {name: 'right', centre: [ W / 2, H / 2, 0], yaw: -Math.PI / 2, half: [L / 2, H / 2]},
   ];
}

// The twelve edges of the room box, as [from, to]: four on the floor, four on the ceiling, four
// upright in the corners. Bright edges are what you line up with the real corners.
export function edgesOf({width: W, length: L, height: H}) {
   const x = W / 2, z = L / 2;
   const corners = [[-x, -z], [x, -z], [x, z], [-x, z]];
   const edges = [];
   corners.forEach(([ax, az], i) => {
      const [bx, bz] = corners[(i + 1) % 4];
      edges.push([[ax, 0, az], [bx, 0, bz]], [[ax, H, az], [bx, H, bz]], [[ax, 0, az], [ax, H, az]]);
   });
   return edges;
}

// ---- 2. Where the room stands: pose = {at: [x, y, z] (middle of the floor), yaw} ----
// Turning by yaw about y is the same turn the scene graph's turnY makes:
//    x' =  cos(yaw) x + sin(yaw) z,     z' = -sin(yaw) x + cos(yaw) z
export const HOME = {at: [0, 0, 0], yaw: 0};

export function toWorld({at, yaw}, [x, y, z]) {
   const c = Math.cos(yaw), s = Math.sin(yaw);
   return [at[0] + c * x + s * z, at[1] + y, at[2] - s * x + c * z];
}

// The way back: a point in the world, in room coordinates (where my hand is, inside the room).
export function toRoom({at, yaw}, [x, y, z]) {
   const c = Math.cos(yaw), s = Math.sin(yaw), dx = x - at[0], dz = z - at[2];
   return [c * dx - s * dz, y - at[1], s * dx + c * dz];
}

// ---- 3a. Fitting it by touching corners ----
// Put the controller on a floor corner and press a button; then on the next corner along the
// same wall. Two corners give the wall's direction, so the room's turn; which side of that wall
// the room is on is the side I am standing on. Their distance is a real measurement, so it
// replaces the rough width (or length, whichever that wall is closer to).
// A third corner, next to the second, measures the other side; then the first and third are
// opposite corners, and the middle of the floor is exactly half way between them.
//
// lift: the tracked point of a controller is about 3 cm above whatever it lies on.
export const LIFT = .03;

const flat = p => [p[0], p[2]];
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len2 = v => Math.hypot(v[0], v[1]);

export function fromCorners(touched, eye, room = ROOM) {
   if (touched.length < 2) return null;
   const [a, b] = touched.map(flat), ab = sub2(b, a), side = len2(ab);
   if (side < .3) return null;                                           // the same corner twice
   const d = [ab[0] / side, ab[1] / side];
   const floor = touched.reduce((sum, p) => sum + p[1], 0) / touched.length - LIFT;

   // Is this wall the width or the length? Whichever the measured distance is closer to.
   const alongWidth = Math.abs(side - room.width) <= Math.abs(side - room.length);
   const size = alongWidth ? {...room, width: side} : {...room, length: side};

   // Local x must point along the width. Along a width wall that is d itself; along a length
   // wall, local z is d, and x is d turned a quarter (see toWorld: z axis = (sin, cos), x = (cos, -sin)).
   const u = alongWidth ? d : [d[1], -d[0]];
   const yaw = Math.atan2(-u[1], u[0]);

   // Into the room: perpendicular to the wall, toward me.
   let n = [-d[1], d[0]];
   const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
   if (eye && (eye[0] - mid[0]) * n[0] + (eye[2] - mid[1]) * n[1] < 0) n = [-n[0], -n[1]];

   let centre;
   if (touched.length >= 3) {
      const c = flat(touched[2]), other = len2(sub2(c, b));
      if (alongWidth) size.length = other; else size.width = other;
      centre = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];                     // half way between opposite corners
   } else {
      const depth = alongWidth ? size.length : size.width;
      centre = [mid[0] + n[0] * depth / 2, mid[1] + n[1] * depth / 2];
   }
   return {pose: {at: [centre[0], floor, centre[1]], yaw}, room: size};
}

// ---- 3a'. Fixing the floor height from a surface of known height ----
// The floor found from the corners can be a few centimetres off (it depends on how the
// controller lay). A surface whose real height is known, like a 29" desk, fixes it: with the
// controller lying on it, the room is raised or lowered so that the surface is where it is.
export function liftTo(pose, tracked, height) {
   return {...pose, at: [pose.at[0], tracked[1] - LIFT - height, pose.at[2]]};
}

// ---- 3b. Fitting it by hand, with the joysticks (what the assignment suggests) ----
// Left stick slides the room on the floor, in the direction I am facing (push up = away from
// me); right stick left/right turns it, up/down raises or lowers the ceiling.
export const NUDGE = {dead: .2, speed: .25, turn: .35, grow: .2};          // m/s, rad/s, m/s

export function nudge(pose, room, {left, right}, facing, dt) {
   const dz = v => Math.abs(v) < NUDGE.dead ? 0 : v;
   const lx = dz(left.x), ly = dz(left.y), rx = dz(right.x), ry = dz(right.y);
   if (!lx && !ly && !rx && !ry) return null;
   // facing: the head's forward direction on the floor, [x, z], unit length.
   const fwd = facing, rgt = [-facing[1], facing[0]];
   const step = NUDGE.speed * dt, push = -ly;                                // a stick pushed up reads negative
   return {
      pose: {at: [pose.at[0] + (rgt[0] * lx + fwd[0] * push) * step, pose.at[1],
                  pose.at[2] + (rgt[1] * lx + fwd[1] * push) * step],
             yaw: pose.yaw - rx * NUDGE.turn * dt},
      room: {...room, height: Math.max(1.8, room.height - ry * NUDGE.grow * dt)},
   };
}

// The head's forward direction, flattened onto the floor. A head matrix's third column points
// out of the back of the head (see hw9/gazeType.js), so forward is minus that.
export function facingOf(head) {
   const f = [-head[8], -head[10]], n = Math.hypot(...f);
   return n < 1e-6 ? [0, -1] : [f[0] / n, f[1] / n];
}
