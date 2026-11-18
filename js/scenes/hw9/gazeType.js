/*
 * LOOK AND TYPE — the logic of Assignment 9, step 1. Pure functions, no scene graph, so they
 * can be tested (gazeType.test.mjs).
 *
 *   1. gazeRay    where is my head, and which way does it point?
 *   2. pickGaze   which thing on the desk is that ray aimed at?
 *   3. lineKey    what does one key of the real keyboard do to the line of text?
 */

// ---- 1. The gaze: a ray from the head, straight ahead ----
// A head matrix holds the head's three axes and its position, column by column:
//    [ right.x  right.y  right.z  0 |  up.x  up.y  up.z  0 |  back.x  back.y  back.z  0 |  x  y  z  1 ]
//      0        1        2             4     5     6            8       9       10          12 13 14
// The third axis points out of the BACK of the head, so "straight ahead" is minus that axis.
export function gazeRay(head) {
   const dir = [-head[8], -head[9], -head[10]], n = Math.hypot(...dir) || 1;
   return {origin: [head[12], head[13], head[14]], dir: dir.map(v => v / n)};
}

// ---- 2. Which thing am I looking at? ----
// A head is not a laser pointer: nobody holds it exactly on the middle of a small house. So
// instead of asking "does the ray HIT the box", ask "how far off, as an ANGLE, is each thing
// from the middle of my view" and take the nearest one, if it is near enough.
//
//    miss = (angle between my gaze and the direction to the thing's centre)
//         - (the angle the thing itself covers, seen from here)
//
// A big or close thing covers a wide angle, so it is easy to look at; miss <= 0 means the
// gaze is right on it. The thing I am already looking at gets a head start (`sticky`), so that
// the focus does not flicker between two neighbours when my head wobbles on the border.
export const GAZE = {cone: .10, sticky: .06};          // radians: about 6 and 3.5 degrees

export function gazeMiss(ray, target) {
   const to = target.centre.map((v, i) => v - ray.origin[i]), d = Math.hypot(...to);
   if (d < 1e-6) return -Math.PI;
   const cos = (to[0] * ray.dir[0] + to[1] * ray.dir[1] + to[2] * ray.dir[2]) / d;
   const off = Math.acos(Math.max(-1, Math.min(1, cos)));
   return off - Math.atan2(Math.max(...target.half), d);
}
// targets: [{id, centre: [x,y,z], half: [x,y,z]}]. Returns an id, or null (looking at nothing).
export function pickGaze(ray, targets, current = null, {cone = GAZE.cone, sticky = GAZE.sticky} = {}) {
   let best = null;
   for (const target of targets) {
      const miss = gazeMiss(ray, target) - (target.id === current ? sticky : 0);
      if (miss < cone && (!best || miss < best.miss)) best = {id: target.id, miss};
   }
   return best ? best.id : null;
}

// Looking at none of the things, but down at the desk itself: the point of the desk top the gaze
// meets. That is "an empty place", where typing builds something new. table = {at, width, depth, height}.
export function deskPoint(ray, table, margin = .05) {
   if (ray.dir[1] >= -1e-6) return null;                                  // not looking down
   const t = (table.height - ray.origin[1]) / ray.dir[1];                 // how far along the ray the desk top is
   const x = ray.origin[0] + t * ray.dir[0], z = ray.origin[2] + t * ray.dir[2];
   return Math.abs(x - table.at[0]) < table.width / 2 - margin && Math.abs(z - table.at[2]) < table.depth / 2 - margin
      ? [x, table.height, z] : null;
}

// The same, for a gaze that misses the desk: the point of the desk top NEAREST to where the gaze
// meets the desk's height (so looking just past the right edge means "at the right edge").
// null when the gaze does not come down to that height at all (level, or upward).
export function deskPointNear(ray, table, margin = .05) {
   if (ray.dir[1] >= -.05) return null;
   const t = (table.height - ray.origin[1]) / ray.dir[1];
   const clamp = (v, mid, half) => Math.max(mid - half, Math.min(mid + half, v));
   return [clamp(ray.origin[0] + t * ray.dir[0], table.at[0], table.width / 2 - margin), table.height,
           clamp(ray.origin[2] + t * ray.dir[2], table.at[2], table.depth / 2 - margin)];
}

// Looking at none of the things and not at the desk: was that a look DOWN, at the keyboard in
// front of me? Then the last focus stays (people look at their hands to type). Any other way
// (up, at the wall, across the room) means "nothing", and the focus is let go.
// steep: how far below level the gaze must point, as -dir.y (0.42 is about 25 degrees).
export const lookingDown = (ray, steep = .42) => ray.dir[1] < -steep;

// A thing's notes: a few short lines, oldest first. A new one is added below the others.
export const MAX_NOTES = 4;
export const notesOf = value => Array.isArray(value) ? value.filter(v => typeof v === 'string') : typeof value === 'string' ? [value] : [];
export const addNote = (value, text) => [...notesOf(value), text].slice(-MAX_NOTES);
export const dropNote = value => { const rest = notesOf(value).slice(0, -1); return rest.length ? rest : null; };

// ---- 3. The line of text ----
// A line is {target, text}: what is being typed, and onto which thing. It LOCKS onto the thing
// I look at when its first letter is typed, and stays there until Enter or Escape, so that
// glancing away in the middle of a word does not send the rest of it somewhere else.
//
// lineKey takes the line, one key event and the current focus, and returns the new line plus
// what happened:  'typed' | 'commit' (Enter: text is finished; label: true with Shift) | 'erase' | 'cancel' | 'nofocus' | null
//
// One trap: keyboard mode is left with Space+K, and both of those arrive here as ordinary
// keys before the mode changes. So the line remembers its text from before a Space went down,
// and when K follows while Space is still held, it goes back to that text.
export const MAX_LINE = 32;
export const emptyLine = () => ({target: null, text: '', spaceHeld: false, beforeSpace: null});

export function lineKey(line, {type, key, repeat = false, shiftKey = false}, focus) {
   if (type === 'keyup') return {line: key === ' ' ? {...line, spaceHeld: false} : line, did: null};
   if (key === 'k' && line.spaceHeld && line.beforeSpace)                        // the Space+K chord: undo its space
      return {line: {...line.beforeSpace, spaceHeld: true, beforeSpace: null}, did: 'typed'};
   // Enter does what the thing allows (the AI builds or changes it); Shift+Enter only writes a label on it.
   if (key === 'Enter') return line.text.trim() ? {line: emptyLine(), did: 'commit', target: line.target, text: line.text.trim(), label: !!shiftKey}
                                                : {line: emptyLine(), did: focus ? 'erase' : null, target: focus};
   if (key === 'Escape') return {line: emptyLine(), did: 'cancel'};
   if (key === 'Backspace') {
      const text = line.text.slice(0, -1);
      return {line: {...line, text, target: text ? line.target : null}, did: 'typed'};
   }
   if (key.length !== 1) return {line, did: null};                               // Shift, arrows, F5...
   const target = line.text ? line.target : focus;                               // the first letter locks onto the focus
   if (!target) return {line, did: 'nofocus'};
   if (line.text.length >= MAX_LINE) return {line, did: null};
   const next = {...line, target, text: line.text + key};
   if (key === ' ' && !repeat) { next.spaceHeld = true; next.beforeSpace = {target: line.target, text: line.text}; }
   return {line: next, did: 'typed'};
}

// ---- Where a line of text goes: above the thing, turned to face whoever reads it ----
// Text is drawn along +x and read from +z, so it has to be turned about y until +z points at the eye.
export function textPlace(target, eye, gap = .03) {
   const at = [target.centre[0], target.centre[1] + target.half[1] + gap, target.centre[2]];
   return {at, yaw: Math.atan2(eye[0] - at[0], eye[2] - at[2])};
}

// ---- Standing the virtual desk on the real one ----
// The giant's view draws the world moved back by `giantAt` (hw8): room = table - giantAt.
// I put a controller down on my real desk, at room point `touch`, and want the middle of the
// virtual desk's FRONT EDGE to be exactly there, top surface and all. So:
//    front - giantAt = touch      →      giantAt = front - touch
export function deskOnto(touch, table) {
   const front = [table.at[0], table.height, table.at[2] + table.depth / 2];
   return front.map((v, i) => v - touch[i]);
}

// ---- Looking closely at one thing (double click) ----
// The thing grows until its longest side is about `fill` metres, but never more than `most` times.
export const zoomFactor = (target, fill = .4, most = 4) =>
   Math.max(1.3, Math.min(most, fill / (2 * Math.max(...target.half))));

// ---- Dragging a thing with the trackpad (click and hold, then move) ----
// The trackpad is flat like the desk, so its two directions become the desk's two: right is
// right (+x), and toward me on the trackpad (down the screen, +y in pixels) is toward me on the
// desk (+z). `metres` is how far one pixel moves a thing; `zoom` the close-up enlargement, so
// that the thing follows the finger by the same amount on screen however big it is drawn.
export const DRAG = .0008;
export const dragMove = (from, dx, dy, {metres = DRAG, zoom = 1} = {}) =>
   [from[0] + dx * metres / zoom, from[1], from[2] + dy * metres / zoom];
