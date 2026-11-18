import test from 'node:test';
import assert from 'node:assert/strict';
import { gazeRay, gazeMiss, pickGaze, deskPoint, deskPointNear, deskOnto, zoomFactor, dragMove, DRAG, lookingDown, addNote, dropNote, notesOf, MAX_NOTES, lineKey, emptyLine, textPlace, MAX_LINE } from './gazeType.js';

// A head 1.5 m up at the desk's front edge, looking along -z and a little down.
const lookAt = (eye, point) => { const d = point.map((v, i) => v - eye[i]), n = Math.hypot(...d); return {origin: eye, dir: d.map(v => v / n)}; };
const eye = [0, 1.5, 0];
const house = {id: 'house', centre: [0, .85, -.7], half: [.1, .1, .12]};
const cup   = {id: 'cup',   centre: [.6, .82, -.72], half: [.08, .06, .08]};
const lamp  = {id: 'lamp',  centre: [-.5, .95, -.85], half: [.15, .19, .15]};
const all = [house, cup, lamp];

test('the gaze ray leaves the head along minus its third axis', () => {
   const head = [1,0,0,0, 0,1,0,0, 0,0,1,0, 2,1.6,3,1];              // not turned: back = +z
   assert.deepEqual(gazeRay(head), {origin: [2, 1.6, 3], dir: [-0, -0, -1]});
});

test('looking straight at a thing picks it; looking at the wall picks nothing', () => {
   for (const t of all) assert.equal(pickGaze(lookAt(eye, t.centre), all), t.id);
   assert.equal(pickGaze(lookAt(eye, [0, 2.5, -1.7]), all), null);
});

test('a gaze that just misses the box still picks it: a head is not a laser', () => {
   const beside = [house.centre[0] + house.half[0] + .04, house.centre[1], house.centre[2]];   // 4 cm past its side
   assert.ok(gazeMiss(lookAt(eye, beside), house) > 0, 'the ray does miss');
   assert.equal(pickGaze(lookAt(eye, beside), all), 'house');
});

test('between two things, the one I was already looking at keeps the focus', () => {
   const a = {id: 'a', centre: [-.15, .85, -.7], half: [.05, .05, .05]}, b = {id: 'b', centre: [.15, .85, -.7], half: [.05, .05, .05]};
   const middle = lookAt(eye, [.01, .85, -.7]);                       // a hair toward b
   assert.equal(pickGaze(middle, [a, b], null), 'b');
   assert.equal(pickGaze(middle, [a, b], 'a'), 'a', 'no flicker on the border');
   assert.equal(pickGaze(lookAt(eye, b.centre), [a, b], 'a'), 'b', 'but a clear look moves it');
});

const type = (line, keys, focus) => { for (const key of keys) line = lineKey(line, {type: 'keydown', key}, focus).line; return line; };

test('the first letter locks the line onto what I look at; looking away does not move it', () => {
   let line = type(emptyLine(), ['r', 'e'], 'house');
   line = type(line, ['d'], 'cup');                                    // glanced at the cup mid-word
   assert.deepEqual([line.target, line.text], ['house', 'red']);
});

test('no focus, no typing', () => {
   const r = lineKey(emptyLine(), {type: 'keydown', key: 'a'}, null);
   assert.equal(r.did, 'nofocus');
   assert.equal(r.line.text, '');
});

test('Enter hands over the finished text and frees the line; Escape throws it away', () => {
   const r = lineKey(type(emptyLine(), [...'my home '], 'house'), {type: 'keydown', key: 'Enter'}, 'cup');
   assert.deepEqual([r.did, r.target, r.text, r.line.text], ['commit', 'house', 'my home', '']);
   assert.equal(lineKey(type(emptyLine(), ['x'], 'house'), {type: 'keydown', key: 'Escape'}, 'house').line.target, null);
   assert.deepEqual(lineKey(emptyLine(), {type: 'keydown', key: 'Enter'}, 'cup').did, 'erase', 'Enter on an empty line erases the note in focus');
});

test('Backspace to nothing unlocks the line; Shift and arrows type nothing; the line has a length limit', () => {
   let line = type(emptyLine(), ['a', 'Backspace'], 'house');
   assert.deepEqual([line.target, line.text], [null, '']);
   assert.equal(type(emptyLine(), ['Shift', 'ArrowLeft', 'A'], 'house').text, 'A');
   assert.equal(type(emptyLine(), Array(MAX_LINE + 5).fill('x'), 'house').text.length, MAX_LINE);
});

test('leaving keyboard mode with Space+K leaves no " k" behind, but a typed k stays', () => {
   let line = type(emptyLine(), [...'kick'], 'house');
   assert.equal(line.text, 'kick');
   line = type(line, [' ', 'k'], 'house');                             // Space still down when K arrives
   assert.equal(line.text, 'kick');
   line = lineKey(line, {type: 'keyup', key: ' '}, 'house').line;
   line = type(line, [' '], 'house');
   line = lineKey(line, {type: 'keyup', key: ' '}, 'house').line;      // an ordinary space, released
   assert.equal(type(line, ['k'], 'house').text, 'kick k');
});

test('text stands above the thing and faces the reader', () => {
   const p = textPlace(house, [0, 1.5, 0]);
   assert.ok(p.at[1] > house.centre[1] + house.half[1]);
   assert.ok(Math.abs(p.yaw) < 1e-9, 'reader straight in front (+z): no turn');
   assert.ok(Math.abs(textPlace(house, [1, 1.5, -.7]).yaw - Math.PI / 2) < 1e-9, 'reader on the right (+x): a quarter turn');
});

test('looking down at the desk gives the point of its top; past its edge or upward gives nothing', () => {
   const table = {at: [0, 0, -.7], width: 1.5, depth: .6, height: .76};
   const p = deskPoint(lookAt(eye, [.3, .76, -.6]), table);
   assert.ok(Math.hypot(p[0] - .3, p[1] - .76, p[2] + .6) < 1e-9);
   assert.equal(deskPoint(lookAt(eye, [1.2, .76, -.6]), table), null, 'beyond the right edge');
   assert.equal(deskPoint(lookAt(eye, [0, 2, -1.7]), table), null, 'looking up');
});

test('touching the real desk puts the virtual desk\'s front edge under the controller', () => {
   const table = {at: [0, 0, -.7], width: 1.5, depth: .6, height: .76}, touch = [.1, .72, -.45];
   const giantAt = deskOnto(touch, table);
   const front = [0, .76, -.4];                                          // table coordinates
   const inRoom = front.map((v, i) => v - giantAt[i]);                    // how the giant's view draws it
   inRoom.forEach((v, i) => assert.ok(Math.abs(v - touch[i]) < 1e-9));
});

test('a look down at the keyboard keeps the focus; a look at the wall lets it go', () => {
   assert.equal(lookingDown(lookAt(eye, [0, .75, -.2])), true, 'the keyboard, just in front of me');
   assert.equal(lookingDown(lookAt(eye, [0, 1.5, -2])), false, 'straight ahead');
   assert.equal(lookingDown(lookAt(eye, [1.5, 1.2, -1])), false, 'across the room');
});

test('notes pile up, oldest first; the newest is the first to go', () => {
   let notes = addNote(undefined, 'home');
   notes = addNote(notes, 'built in 1920');
   assert.deepEqual(notes, ['home', 'built in 1920']);
   assert.deepEqual(notesOf('an old single note'), ['an old single note']);
   assert.deepEqual(dropNote(notes), ['home']);
   assert.equal(dropNote(['home']), null);
   let many = null;
   for (let i = 0; i < MAX_NOTES + 3; i++) many = addNote(many, 'n' + i);
   assert.deepEqual([many.length, many[0], many.at(-1)], [MAX_NOTES, 'n3', 'n' + (MAX_NOTES + 2)]);
});

test('a gaze past the edge of the desk means the nearest place on it; a level gaze means none', () => {
   const table = {at: [0, 0, -.7], width: 1.5, depth: .6, height: .76};
   const p = deskPointNear(lookAt(eye, [1.2, .76, -.6]), table);
   assert.deepEqual(p.map(v => +v.toFixed(3)), [.7, .76, -.6]);
   assert.equal(deskPointNear(lookAt(eye, [0, 1.5, -2]), table), null);
});

test('Enter and Shift+Enter both finish the line; Shift marks it as a label only', () => {
   const line = type(emptyLine(), [...'old mill'], 'thing1');
   assert.equal(lineKey(line, {type: 'keydown', key: 'Enter'}, 'thing1').label, false);
   const r = lineKey(line, {type: 'keydown', key: 'Enter', shiftKey: true}, 'thing1');
   assert.deepEqual([r.did, r.label, r.text], ['commit', true, 'old mill']);
});

test('looking closely: a small thing grows a lot, a big one a little, none beyond the limit', () => {
   assert.equal(zoomFactor({half: [.01, .01, .01]}), 4);
   assert.ok(Math.abs(zoomFactor({half: [.1, .05, .05]}) - 2) < 1e-9);
   assert.equal(zoomFactor({half: [.3, .2, .2]}), 1.3);
});

test('dragging on the trackpad moves a thing along the desk: right is right, down the pad is toward me', () => {
   const at = [0, .76, -.7];
   const moved = dragMove(at, 100, -50);
   assert.deepEqual(moved.map(v => +v.toFixed(4)), [100 * DRAG, .76, +(-.7 - 50 * DRAG).toFixed(4)]);
   assert.equal(moved[1], .76, 'it stays on the desk top');
   const close = dragMove(at, 100, 0, {zoom: 4});
   assert.ok(Math.abs(close[0] - 25 * DRAG) < 1e-12, 'enlarged four times: a quarter of the way, the same on screen');
});
