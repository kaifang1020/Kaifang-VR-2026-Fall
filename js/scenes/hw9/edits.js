/*
 * CHANGING A THING BY TYPING — Assignment 9, step 2. Pure functions (edits.test.mjs).
 *
 * A thing the AI built is a list of simple parts (hw8/things.js). To change it, the AI gets
 * that list back together with what I typed, and returns the whole list again, changed.
 * The old list is not thrown away: it goes onto the thing's `past`, oldest first, so that a
 * later step can show the earlier versions behind the thing and bring one back.
 *
 *    entry = {spec, at, role, made, said, past: [{spec, said}, ...]}
 *    said  = the words that produced this version ("a lighthouse", then "add a red door", ...)
 */
import { SHAPES, LIMITS, MAX_SECTIONS } from '../hw8/things.js';

export function editPrompt(spec, text, role = 'table') {
   const L = LIMITS[role] || LIMITS.table, h = L.wide / 2;
   const parts = spec.parts.map(({shape, at, size, color, glow, section}) => ({shape, at, size, color, glow, section}));
   const sections = (spec.sections?.length || 1) > 1 ? `
Its parts belong to sections that lift off (${spec.sections.map((s, i) => i + ' "' + s + '"').join(', ')}).
Keep "sections" and give every part, old or new, the right "section" number (at most ${MAX_SECTIONS} sections).` : '';
   return `Here is ${spec.name}, built from simple solid parts. Units are feet, y is up. "at" is [x, y, z]
with x,z the CENTRE of the part and y its BOTTOM; "size" is [width, height, depth]; "color" is [r, g, b] from 0 to 1.
${JSON.stringify({name: spec.name, sections: spec.sections, parts})}

Change it as this request says: "${String(text).replace(/["\\]/g, ' ').slice(0, 200)}"

Change ONLY what the request asks for. Every other part comes back exactly as it is, same
place, same size, same colour, so that the thing is still recognisably the same one.
New parts must rest on the ground or on other parts, never float, and be in true real-life
size (a door is 3 wide and 6.5 tall, a chimney is 1.5 wide). "glow" is true only for lights.${sections}
Shapes allowed: ${SHAPES.map(s => '"' + s + '"').join(', ')} (cone and pyramid point up).
Everything stays inside -${h} to ${h} in x and z and 0 to ${L.tall} in y. At most ${L.parts} parts.
Return the WHOLE thing as JSON only, no markdown and no code, exactly in this form:
{"name":"${spec.name}","sections":${JSON.stringify(spec.sections || ['BASE'])},"parts":[{"shape":"box","at":[0,0,0],"size":[4,3,4],"color":[0.8,0.7,0.5],"glow":false,"section":0}]}`;
}

// The entry after a change: the new spec in front, the one it replaces pushed onto the past.
// `made` is what makes every client rebuild the thing's picture (hw8/thingView.js).
export const MAX_PAST = 6;
export function changed(entry, spec, said, now = Date.now()) {
   const past = [...(entry.past || []), {spec: entry.spec, said: entry.said || ''}].slice(-MAX_PAST);
   const sameSections = (spec.sections?.length || 1) === (entry.spec.sections?.length || 1);
   return {...entry, spec, said, past, made: now, off: sameSections ? entry.off : {}};   // parts that were lifted off go back if the sections changed
}

// ---- The past, behind the thing (step 3) ----
// All versions of a thing, NEWEST FIRST: versions(entry)[0] is what stands on the desk now,
// [1] the one before it, and so on. k counts steps back into the past.
export const versions = entry => [{spec: entry.spec, said: entry.said || ''}, ...[...(entry.past || [])].reverse()];

// Bring version k to the front. Nothing is lost: the version that stood there joins the
// others, which keep their order.
export function restored(entry, k, now = Date.now()) {
   const all = versions(entry);
   if (!(k > 0 && k < all.length)) return entry;
   const rest = all.filter((_, i) => i !== k).reverse();                  // oldest first again, as `past` is kept
   return {...entry, spec: all[k].spec, said: all[k].said, past: rest, made: now, off: {}};
}

// Where version i stands, how big and how solid it is, while I am looking at version k (k may
// be between two versions while the stack slides). d = i - k:
//    d = 0   in the thing's own place, full size, solid
//    d > 0   older: each one a step further back and up, like the rows of a theatre, a little
//            smaller and a little fainter, but still clearly a thing of its own. The step is taken
//            from the thing's own size, so that the versions do not stand inside one another.
//    d < 0   newer than the one I look at: it has left the stage (it shrinks to nothing as it
//            goes). Nothing stands between me and the version I am looking at.
// size = {deep, tall}: the thing's depth and height in table metres. Offsets are in table metres.
export function stackPlace(d, {deep = .1, tall = .1} = {}) {
   if (d <= -1) return {offset: [0, 0, 0], scale: 0, opacity: 0};
   if (d < 0) return {offset: [0, 0, -.03 * d], scale: 1 + d, opacity: 1 + d};
   const back = deep * .75 + .03, up = tall * .4 + .01;
   return {offset: [0, up * d, -back * d], scale: .85 ** d, opacity: d < 1 ? 1 - .35 * d : .65 * .85 ** (d - 1)};
}
export const clampStep = (k, entry) => Math.max(0, Math.min(versions(entry).length - 1, k));

// ---- The house, the lamp and the cup can be changed too ----
// They were built by hand (hw6/house.js, hw8/desk.js), not from a list of parts, so the AI has
// nothing to change. The first time one of them is to be changed it is therefore REPLACED by a
// thing with this list of parts, which looks about the same, and from then on it is a thing
// like any other: it can be changed, it has a past, it can be deleted. (What it loses is what
// was programmed into the hand-built one: the door that swings, the stairs on the lamp's arms.)
// Units are feet, as for every thing: at = [x, bottom y, z], size = [width, height, depth].
const part = (shape, at, size, color, glow = false) => ({shape, at, size, color, glow});
const WALL = [.93,.86,.74], ROOF = [.62,.3,.25], DOOR = [.45,.28,.16], FRAME = [.35,.3,.28];
const SHELL = [.9,.9,.88], METAL = [.33,.35,.38], CHINA = [.96,.96,.93];
export const ORIGINALS = {
   house: {name: 'HOUSE', said: 'the house', parts: [               // 8 wide, 10 deep, walls 8 high, door toward +z, hollow
      part('box', [0, 0, 0], [8, .3, 10], [.7,.62,.5]),              // floor
      part('box', [0, 0, -4.85], [8, 8, .3], WALL),                  // back wall
      part('box', [-3.85, 0, 0], [.3, 8, 10], WALL), part('box', [3.85, 0, 0], [.3, 8, 10], WALL),     // side walls
      part('box', [-2.75, 0, 4.85], [2.5, 8, .3], WALL), part('box', [2.75, 0, 4.85], [2.5, 8, .3], WALL),   // front, either side of the door
      part('box', [0, 6.5, 4.85], [3, 1.5, .3], WALL),               // lintel
      part('box', [0, 0, 4.95], [3, 6.5, .2], DOOR),                 // door
      part('pyramid', [0, 8, 0], [9.2, 4, 11.2], ROOF),              // roof
      part('box', [-3.9, 3, -2.5], [.4, 2, 2], FRAME), part('box', [3.9, 3, -2.5], [.4, 2, 2], FRAME),  // windows
      part('sphere', [0, 6, -2.5], [1, 1, 1], [1,.95,.7], true)]},   // the lamp inside
   lamp: {name: 'DESK LAMP', said: 'the lamp', parts: [
      part('cylinder', [0, 0, 0], [7, .6, 7], SHELL),                // base
      part('cylinder', [0, .6, -3], [.5, 13, .5], METAL),            // upright arm
      part('box', [0, 13.3, 0], [.5, .5, 6.5], METAL),               // arm reaching forward
      part('cone', [0, 10.8, 3], [5, 2.6, 5], SHELL),                // shade
      part('sphere', [0, 9.6, 3], [1.6, 1.6, 1.6], [1,.9,.6], true)]},   // bulb
   cup: {name: 'TEA CUP', said: 'the cup', parts: [
      part('cylinder', [0, 0, 0], [9.6, .2, 9.6], [.9,.92,.95]),     // saucer
      part('cylinder', [0, .2, 0], [6, 4.3, 6], CHINA),              // cup
      part('cylinder', [0, 4.2, 0], [6.2, .3, 6.2], [.3,.5,.75]),    // blue rim
      part('cylinder', [0, 4.5, 0], [5.2, .1, 5.2], [.55,.32,.14]),  // tea
      part('box', [3.6, 1.2, 0], [1.2, 2.4, .6], CHINA)]},           // handle
};
