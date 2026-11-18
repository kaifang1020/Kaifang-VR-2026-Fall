/*
 * LOOK AND TYPE — Assignment 9, steps 1 and 2.
 * The Giant & Mini desk (hw8/giantMini.js), plus a real keyboard:
 *
 *   I wear the headset and keep my hands on the laptop's keyboard. What my HEAD points at
 *   lights up; what I type on the laptop appears above it; Enter does it:
 *
 *      looking at...                 Enter...
 *      an empty place, or anywhere   builds what I typed, there on the desk   ("a lighthouse")
 *        else that is not a thing
 *      a thing the AI built          changes it as I typed                    ("add a red door")
 *                                    Shift+Enter: only writes it on as a note
 *      the house, the lamp, the cup  the same: the first change replaces it by a thing made of parts
 *
 *   A mini standing on the desk reads the same words in the sky and sees the thing change.
 *
 *   Looking closely: a double click on the trackpad makes the thing in focus big and hides
 *   everything else, so I can work on it alone. Escape goes back (what I changed stays);
 *   Delete, pressed twice, removes the thing. Pinching the trackpad (or the left and right
 *   arrows) makes it bigger or smaller by hand. Beside it floats a sign: keeping my eyes on
 *   it for a few seconds takes me INTO the thing as a mini; another sign brings me back.
 *
 *   Dragging: click and hold on the trackpad, then move: the thing in focus slides along the
 *   desk, as the controller's trigger does (right is right, down the pad is toward me).
 *
 *   Step 3, the past: every version of a thing stays, stacked behind it as ghosts when I look
 *   at it. Two fingers on the trackpad (or the up and down arrows) slide the stack: an older
 *   version comes forward. Enter brings it back for good, Escape lets the stack fall back.
 *
 * Two browsers, one person:
 *   the HEADSET knows where I look  → it shares  deskGaze_<its id> = {target, at}
 *   the LAPTOP  knows what I type   → it shares  deskLine = {target, at, text, on, busy, scrub}
 *   notes and things are shared by everyone: deskNotes[target], giantMiniThings[id]
 * Every client draws the same picture from that shared state. The laptop is the one that asks the AI.
 *
 * On the laptop: hold SPACE and tap K to switch keyboard mode on and off (the engine's
 * interactMode 4). While it is on, keys are text, not hotkeys.
 * Without a headset the laptop's own camera is the gaze, and TAB steps through the things.
 */
import * as cg from '../../render/core/cg.js';
import { askAIJson } from '../../util/aiquery.js';
import { start, deinit as leave } from '../hw8/giantMini.js';
import { INCH, TABLE, miniatureMatrix, houseBounds, clampHouse } from '../hw6/miniatureModel.js';
import { thingPrompt, validateThing, thingBounds, clampToTable, giantSlot } from '../hw8/things.js';
import { propBounds } from '../hw8/desk.js';
import { gazeRay, gazeMiss, pickGaze, deskPoint, deskPointNear, deskOnto, lookingDown, zoomFactor, dragMove, notesOf, addNote, dropNote, lineKey, emptyLine, textPlace } from './gazeType.js';
import { buttonState } from '../../render/core/controllerInput.js';
import { editPrompt, changed, versions, restored, clampStep, ORIGINALS } from './edits.js';
import { createStackView } from './stackView.js';

export const deinit = () => leave();

const gazeKey = id => 'deskGaze_' + id;
const TEXT = .6;                              // letter size: one letter is 0.019 m × TEXT wide
const FOCUS = [.75, .9, 1], LOCKED = [1, .85, .25], BUSY = [.6, 1, .7];
const DESK = 'desk';                          // the target "an empty place on the desk"

export const init = model => start(model, desk => {
   const world = desk.world;                  // everything here is drawn in TABLE coordinates, under hw8's world node

   // ---- What can be looked at: a box around each thing on the desk ----
   const targets = ({houseAt, things, props}) => {
      const list = [{id: 'house', name: 'HOUSE', ...houseBounds(houseAt)},
                    {id: 'lamp', name: 'LAMP', ...propBounds('lamp', props.lamp)},
                    {id: 'cup', name: 'CUP', ...propBounds('cup', props.cup)}]
         .filter(t => Math.abs(t.centre[0]) < 10);                      // not one that was replaced by a thing and sent away
      for (const [id, entry] of Object.entries(things))
         if (entry?.spec) list.push({id, name: entry.spec.name, ...thingBounds(entry.spec, entry.at)});
      return list;
   };
   const emptyPlace = at => ({id: DESK, name: 'DESK', centre: at, half: [.035, 0, .035]});

   // ---- Sharing ----
   const online = () => window.clientID !== undefined && window.server?.socket?.readyState === 1;
   const send = name => { if (online()) server.broadcastGlobal(name); };
   if (!window.deskNotes || typeof window.deskNotes !== 'object') window.deskNotes = {};
   const setNote = (id, text) => { window.deskNotes[id] = text; if (online()) server.broadcastGlobalElement('deskNotes', id); };
   // Whose gaze does the keyboard follow? The first client that SAYS it is in a headset (every
   // gaze carries xr: true or false); if there is none, my own.
   const inHeadset = id => String(id) === String(window.clientID) ? !!window.isXR?.() : !!window[gazeKey(id)]?.xr;
   // ...and never the client that holds the keyboard, even if that one also reports a headset.
   const gazer = () => {
      const keys = window.interactMode == 4 ? window.clientID : window.deskLine?.by;
      return (window.clients || []).find(id => inHeadset(id) && String(id) !== String(keys)) ?? keys ?? window.clientID;
   };

   let myGaze = {target: null, at: null}, sentGaze = {target: null, at: null}, manual = null;
   let line = emptyLine(), lineAt = null, busy = null, lastTargets = [];
   let zoomScale = 1;                                                   // my own pinch on top of the automatic size
   let zoom = null, confirmDelete = false;                             // zoom = the id of the thing I look at closely
   let scrub = null, wheel = 0;                                         // scrub = {target, k}: looking k versions back at a thing
   const focus = () => zoom ? {target: zoom, at: null} : (String(gazer()) === String(window.clientID) ? myGaze : window[gazeKey(gazer())]) || {target: null, at: null};
   const shareGaze = () => { sentGaze = myGaze; window[gazeKey(clientID)] = {...myGaze, xr: !!window.isXR?.()}; send(gazeKey(clientID)); };
   const typingOn = () => window.interactMode == 4;
   const myLine = () => ({target: line.target, at: lineAt, text: line.text, on: typingOn(), busy, scrub, zoom, zoomScale, confirmDelete, by: window.clientID});
   const shareLine = () => { window.deskLine = myLine(); send('deskLine'); };

   // ---- Enter: ask the AI (only this client, the one with the keyboard, asks) ----
   // busy = {target, at, text}: shown above the target by every client while the AI works,
   // and for three more seconds with what came of it.
   const report = (target, at, text) => {
      const mine = busy = {target, at, text, done: true};
      shareLine();
      setTimeout(() => { if (busy === mine) { busy = null; shareLine(); } }, 3000);
   };
   const ask = async (target, at, text) => {
      // The hand-built house, lamp or cup: the AI is given a stand-in made of parts (edits.js ORIGINALS).
      const first = ORIGINALS[target] && lastTargets.find(t => t.id === target);
      const original = first && {spec: validateThing(ORIGINALS[target], 'table'), role: 'table', made: Date.now(), said: ORIGINALS[target].said, past: [],
                                 at: [first.centre[0], TABLE.height, first.centre[2]]};
      const entry = original || desk.state().things[target];
      busy = {target, at, text: (entry ? 'CHANGING: ' : 'BUILDING: ') + text};
      shareLine();
      try {
         if (original) {                                                // replace it by a thing, already changed
            const spec = validateThing(await askAIJson(editPrompt(original.spec, text, 'table'), {timeout: 45000}), 'table');
            const id = target + '_' + Date.now().toString(36);
            desk.putThing(id, changed(original, spec, text));           // its past holds the stand-in: the way it looked
            desk.banish(target);                                        // only now, when the AI has answered
            if (window.deskNotes[target]) { setNote(id, window.deskNotes[target]); setNote(target, null); }   // its notes go with it
            if (zoom === target) zoom = id;
            report(id, null, 'DONE: ' + text);
         } else if (entry) {                                                   // a thing the AI built: the same thing, changed
            const spec = validateThing(await askAIJson(editPrompt(entry.spec, text, entry.role), {timeout: 45000}), entry.role);
            const now = desk.state().things[target];                    // it may have been moved while the AI was thinking
            if (!now) throw new Error('The thing is gone');
            desk.putThing(target, changed(now, spec, text));
            report(target, at, 'DONE: ' + text);
         } else {                                                       // an empty place: a new thing, where I looked
            const spec = validateThing(await askAIJson(thingPrompt(text, 'table'), {timeout: 30000}), 'table');
            const id = clientID + '_' + Date.now().toString(36);
            desk.putThing(id, {spec, at: clampToTable([at[0], TABLE.height, at[2]]), made: Date.now(), role: 'table', said: text, past: []});
            report(id, null, 'BUILT: ' + spec.name);
         }
      } catch (error) {
         console.error(error);
         report(target, at, 'THE AI COULD NOT DO THAT. TRY AGAIN');
      }
   };

   // ---- The past: sliding the stack of versions ----
   // step(+1) looks one version further back, step(-1) one nearer. The first step locks onto the
   // thing in focus; back at 0 (the present) the lock is gone.
   const step = by => {
      const target = scrub?.target ?? focus().target, entry = desk.state().things[target];
      if (!entry?.spec || versions(entry).length < 2) return;
      const k = clampStep((scrub?.k || 0) + by, entry);
      scrub = k ? {target, k} : null;
      shareLine();
   };
   const resize = by => { zoomScale = Math.max(.4, Math.min(4, zoomScale * by)); shareLine(); };
   const onWheel = event => {
      if (!typingOn()) return;
      event.preventDefault();
      if (event.ctrlKey) {                                              // a pinch arrives as a wheel event with ctrlKey set
         if (zoom) { resize(Math.exp(-event.deltaY * .01)); }
         return;
      }
      wheel += event.deltaY;                                            // a trackpad sends many small moves: add them up
      while (Math.abs(wheel) >= 60) { step(Math.sign(wheel)); wheel -= 60 * Math.sign(wheel); }
   };
   addEventListener('wheel', onWheel, {passive: false});

   // ---- Looking closely: a double click takes the thing in focus, a second one lets it go ----
   const onDouble = () => {
      if (!typingOn()) return;
      const target = focus().target;
      zoom = zoom ? null : lastTargets.some(t => t.id === target) ? target : null;
      zoomScale = 1;
      confirmDelete = false;
      shareLine();
   };
   addEventListener('dblclick', onDouble);

   // ---- Dragging with the trackpad. The engine calls these three only in keyboard mode, only for
   // the canvas (kbdEvents.js shows the same three). drag = {target, from, x, y}: what is held,
   // where it stood when the press began, and where the pointer was. ----
   let drag = null;
   const whereIs = target => {
      const s = desk.state();
      if (target === 'house') return s.houseAt;
      if (s.props[target]) return s.props[target];
      return s.things[target]?.at;
   };
   const moveTo = (target, at) => {
      const s = desk.state();
      if (target === 'house') desk.setHouse(clampHouse(at));
      else if (s.props[target]) desk.setProp(target, clampToTable(at));
      else if (s.things[target]) desk.putThing(target, {...s.things[target], at: clampToTable(at)});
   };
   const onDown = event => {
      const target = zoom || focus().target, from = target && target !== DESK && whereIs(target);
      drag = from ? {target, from: [...from], x: event.clientX, y: event.clientY} : null;
   };
   const onMove = event => {
      if (!drag) return;
      moveTo(drag.target, dragMove(drag.from, event.clientX - drag.x, event.clientY - drag.y, {zoom: zoomBy}));
   };
   const onUp = () => { drag = null; };

   // ---- The real keyboard. The engine calls these two only in keyboard mode, only on the laptop. ----
   const onKey = event => {
      if (event.target?.tagName === 'INPUT') return;
      if (event.type === 'keydown' && !line.text) {                     // not in the middle of a line: the keys of the stack
         if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { step(event.key === 'ArrowUp' ? 1 : -1); event.preventDefault(); return; }
         if (scrub && event.key === 'Enter') {                          // bring the version in front back for good
            const entry = desk.state().things[scrub.target];
            if (entry) { desk.putThing(scrub.target, restored(entry, scrub.k)); report(scrub.target, null, 'BROUGHT BACK: ' + versions(entry)[scrub.k].said); }
            scrub = null; shareLine();
            return;
         }
         if (scrub && (event.key === 'Escape' || event.key.length === 1)) { scrub = null; shareLine(); if (event.key === 'Escape') return; }   // typing means: the present
         if (zoom) {                                                    // looking closely at one thing
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { resize(event.key === 'ArrowRight' ? 1.15 : 1 / 1.15); event.preventDefault(); return; }
            const erase = event.key === 'Backspace' || event.key === 'Delete';   // a Mac's "delete" key is Backspace
            if (event.key === 'Escape') { if (confirmDelete) confirmDelete = false; else zoom = null; shareLine(); return; }
            if (erase) {
               event.preventDefault();
               if (event.repeat) return;                                // a key held down to wipe a line must not go on to delete the thing
               if (!confirmDelete) confirmDelete = true;                // asked once: say so, and wait for the second press
               else {
                  if (desk.state().things[zoom]) desk.putThing(zoom, null);
                  else desk.banish(zoom);                               // the hand-built house, lamp or cup
                  if (window.deskNotes[zoom]) setNote(zoom, null);
                  zoom = null; confirmDelete = false;
               }
               shareLine();
               return;
            }
            if (confirmDelete) { confirmDelete = false; shareLine(); }  // any other key: not deleting after all
         }
      }
      if (event.type === 'keydown' && event.key === 'Tab') {            // no headset: step through the things by hand
         const ids = [null, ...lastTargets.map(t => t.id)];
         manual = ids[(ids.indexOf(manual) + 1) % ids.length];
         event.preventDefault();
         return;
      }
      const look = focus(), was = line, wasAt = lineAt;
      const result = lineKey(line, event, look.target);
      line = result.line;
      if (line.target === DESK && !lineAt) lineAt = look.at;            // an empty place: remember WHERE, the gaze will move on
      if (line.target !== DESK) lineAt = null;
      if (result.did === 'commit') {
         // The AI builds on an empty place and changes a thing it built, unless Shift asked for a label only.
         const needsAI = result.target === DESK || !result.label;        // everything on the desk can be changed
         if (!needsAI) setNote(result.target, addNote(window.deskNotes[result.target], result.text));   // one more line on it
         else if (busy && !busy.done) { line = was; lineAt = wasAt; desk.say('THE AI IS STILL WORKING'); }   // keep the line: Enter again later
         else ask(result.target, wasAt, result.text);
      }
      if (result.did === 'erase' && window.deskNotes[result.target]) setNote(result.target, dropNote(window.deskNotes[result.target]));   // Enter on an empty line: the last note goes
      if (result.did === 'nofocus') desk.say('LOOK AT SOMETHING ON THE DESK FIRST');
      if (result.did) shareLine();
      if (event.key === ' ' || event.key === 'Backspace') event.preventDefault();      // no page scroll, no "back"
   };
   // C (when the keyboard is NOT in typing mode): a clean desk, for everyone. Every thing the AI
   // built and every note goes; the house, the lamp and the cup stand where they stood at first.
   const clean = event => {
      if (typingOn() || event.key.toLowerCase() !== 'c' || event.metaKey || event.ctrlKey || event.target?.tagName === 'INPUT') return;
      for (const id of Object.keys(desk.state().things)) desk.putThing(id, null);
      for (const id of Object.keys(window.deskNotes)) setNote(id, null);
      desk.restore();
      line = emptyLine(); lineAt = null; busy = null; scrub = null; zoom = null; zoomScale = 1; confirmDelete = false; manual = null;
      shareLine();
      desk.say('A CLEAN DESK');
   };
   addEventListener('keydown', clean);
   const before = {keydown: window.keydown, keyup: window.keyup, mousedown: window.mousedown, mousemove: window.mousemove, mouseup: window.mouseup};
   window.keydown = onKey;
   window.keyup = onKey;
   window.mousedown = onDown;
   window.mousemove = onMove;
   window.mouseup = onUp;

   // Once a second: repeat what I own, for a client that joined late, and notice the mode switching.
   let modeWas = false;
   const beat = setInterval(() => {
      if (window.clientID === undefined) return;
      shareGaze();
      if (typingOn() || modeWas || busy) shareLine();
      modeWas = typingOn();
      if (window.isMasterClient?.() && Object.keys(window.deskNotes).length) send('deskNotes');
   }, 1000);

   // ---- Drawing ----
   const ring = world.add('tubeY').dull().opacity(.5);                  // on the desk, round what is in focus
   const arrow = world.add('coneY').dull();                             // over it, pointing down: seen from any side, and by a mini
   const stack = createStackView(world);
   let hidden = new Set(), shownK = 0, stackKey = null, zoomShown = 0, zoomBy = 1;
   const axWas = {left: false, right: false};
   // A place 70 cm ahead of my head and above my line of sight: seen when wanted, not in the way.
   const signAhead = head => { const f = [-head[8], 0, -head[10]], n = Math.hypot(f[0], f[2]) || 1; return [head[12] + f[0] / n * .7, head[13] + .3, head[14] + f[2] / n * .7]; };
   let zoomFoot = [0, 0, 0], held = null;
   const texts = new Map();                                             // target id -> one line of text and its plate
   let made = 0;
   const textFor = id => {
      if (!texts.has(id)) texts.set(id, {mesh: 'desk9_' + made++, node: null, plate: world.add('cube').color(.05,.07,.1).dull().opacity(.7), last: null});
      return texts.get(id);
   };
   const write = (id, str, target, eye, color) => {
      const t = textFor(id);
      if (str !== t.last) { t.last = str; clay.defineTextMesh(t.mesh, str || ' '); }
      if (!t.node) t.node = world.add(t.mesh).dull();
      if (!str) { t.node.identity().scale(0); t.plate.identity().scale(0); return; }
      // Several lines: the text mesh puts each row 0.0375 below the one before, so the block is
      // lifted by its own height and the LAST line stays just above the thing.
      // (When the world is enlarged to look closely at a thing, letters are made that much smaller: they stay the same to the eye.)
      const size = TEXT / zoomBy;
      const rows = str.split('\n'), longest = Math.max(...rows.map(r => r.length)), tall = (rows.length - 1) * .0375 * size;
      const {at, yaw} = textPlace(target, eye, .045 / zoomBy), wide = (.019 * (longest - 1) + .015) * size;
      t.node.identity().move(at).turnY(yaw).move(-wide / 2, .012 * size + tall, 0).scale(size).color(color);
      t.plate.identity().move(at).turnY(yaw).move(0, tall / 2, -.003 / zoomBy).scale(wide / 2 + .012 / zoomBy, .024 * size + tall / 2, .0008);
   };

   // Under a line being typed: what Enter will do to this thing.
   const hint = id => id === DESK ? 'ENTER: AI BUILDS IT'
      : 'ENTER: AI CHANGES IT   SHIFT+ENTER: LABEL';

   // ---- A sign to look at: keeping the gaze on it for DWELL seconds presses it ----
   // In room coordinates (under the model, not the world): it must not grow with the world.
   const DWELL = 3;
   const sign = {plate: model.add('cube').dull(), bar: model.add('cube').dull(), text: null, said: null, dwell: 0, backAt: null};
   const showSign = (centre, label, head, dt) => {                      // returns true the moment it is pressed
      if (!centre) { sign.plate.identity().scale(0); sign.bar.identity().scale(0); sign.text?.identity().scale(0); sign.dwell = 0; return false; }
      if (label !== sign.said) { sign.said = label; clay.defineTextMesh('desk9_sign', label); }
      if (!sign.text) sign.text = model.add('desk9_sign').dull();
      const ray = gazeRay(head), on = gazeMiss(ray, {centre, half: [.09, .03, .01]}) < .03;
      sign.dwell = on ? sign.dwell + dt : Math.max(0, sign.dwell - 2 * dt);       // looking away lets it run down, not snap back
      const yaw = Math.atan2(head[12] - centre[0], head[14] - centre[2]), full = Math.min(1, sign.dwell / DWELL);
      const wide = (.019 * (label.length - 1) + .015) * .5;
      sign.plate.identity().move(centre).turnY(yaw).scale(wide / 2 + .015, .028, .004).color(on ? [.2, .35, .3] : [.1, .13, .18]);
      sign.bar.identity().move(centre).turnY(yaw).move(-(wide / 2 + .015) * (1 - full), -.022, .005).scale((wide / 2 + .015) * full, .004, .001).color(.4, 1, .6);
      sign.text.identity().move(centre).turnY(yaw).move(-wide / 2, .012, .006).scale(.5).color(.95, .97, 1);
      if (sign.dwell < DWELL) return false;
      sign.dwell = 0;
      return true;
   };

   const frame = dt => {
      const s = desk.state();
      if (!s.self?.head) return;
      lastTargets = targets(s);

      // A giant in a headset works at a REAL desk with a real keyboard on it: no floor and no wall,
      // so the room shows through. A mini keeps them: that is their landscape.
      const realDesk = s.mode === 'table' && window.isXR?.();
      desk.room.identity().scale(realDesk ? 0 : 1);
      // Standing the things on my real desk: lay a controller on it and press A (right) or X (left).
      // The virtual desk's front edge goes under the controller, at its height (see deskOnto).
      for (const hand of ['left', 'right']) {
         const down = [4, 5].some(b => buttonState[hand]?.[b]?.pressed);          // A or B, X or Y
         if (realDesk && down && !axWas[hand] && s.self[hand]) {
            const p = s.self[hand].slice(12, 15);
            desk.placeGiant(deskOnto([p[0], p[1] - .03, p[2]], TABLE));  // the tracked point is about 3 cm above what the controller lies on
         }
         axWas[hand] = down;
      }
      desk.table.identity().scale(realDesk ? 0 : 1);                    // never the wooden desk in the headset: it hides the real one

      // My gaze, in table coordinates. A giant's head is already there (moved by where the giant
      // walked to); a mini's head and the point one metre ahead of it go through M first.
      let ray = gazeRay(s.self.head);
      if (s.mode === 'inside') {
         const M = miniatureMatrix(s.origin, {faceMe: s.faceMe});
         const from = cg.mTransform(M, ray.origin), to = cg.mTransform(M, cg.add(ray.origin, ray.dir));
         ray = {origin: from, dir: cg.normalize(cg.subtract(to, from))};
      } else ray = {origin: cg.add(ray.origin, s.giantAt), dir: ray.dir};
      // A thing first; if none, the place on the desk top I look at.
      const thing = manual && lastTargets.some(t => t.id === manual) ? manual : pickGaze(ray, lastTargets, myGaze.target);
      const place = thing ? null : deskPoint(ray, TABLE);
      // Looking at nothing keeps the last focus. People look down at the keyboard to type: the
      // thing they chose a moment ago must still be the one the words go to.
      if (thing || place) myGaze = {target: thing || DESK, at: place && place.map(v => Math.round(v * 1e3) / 1e3)};
      else if (!lookingDown(ray)) {
         // Anywhere else (the wall, across the room, past the edge of the desk) also means "something
         // new": it will stand at the nearest place on the desk, or in a free place if I look up.
         const near = deskPointNear(ray, TABLE) || giantSlot(Object.values(s.things).filter(Boolean).length);
         myGaze = {target: DESK, at: near.map(v => Math.round(v * 1e3) / 1e3)};
      }
      else if (myGaze.target && myGaze.target !== DESK && !lastTargets.some(t => t.id === myGaze.target)) myGaze = {target: null, at: null};   // it was removed
      // Coming back from a close look, the thing shrinks away from under my gaze: I am suddenly
      // looking at the empty desk beside it. So the thing I was looking at closely KEEPS the focus
      // until my head has really turned somewhere else (more than about 7 degrees).
      const zoomNow = window.deskLine?.zoom || zoom;
      if (zoomNow) held = {target: zoomNow, dir: ray.dir};
      else if (held) {
         const turned = Math.acos(Math.max(-1, Math.min(1, cg.dot(ray.dir, held.dir))));
         if (turned > .12 || !lastTargets.some(t => t.id === held.target)) held = null;
      }
      if (held) myGaze = {target: held.target, at: null};
      const moved = myGaze.at && sentGaze.at ? cg.distance(myGaze.at, sentGaze.at) > .01 : myGaze.at !== sentGaze.at;
      if (myGaze.target !== sentGaze.target || moved) shareGaze();      // only when it changed: a new thing, or 1 cm along the desk

      // What everyone agrees on: the focus (from the headset) and the line (from the laptop).
      const shared = window.deskLine || {}, mine = String(shared.by) === String(window.clientID) || shared.by === undefined;
      const now = mine ? myLine() : shared, look = now.zoom ? {target: now.zoom, at: null} : focus();
      // Where on the desk the "empty place" is right now: locked by the line, else under the gaze.
      const placeAt = now.text && now.target === DESK ? now.at : look.target === DESK ? look.at : null;
      const spots = [...lastTargets, ...(placeAt ? [emptyPlace(placeAt)] : []),
                     ...(now.busy?.target === DESK && now.busy.at ? [{...emptyPlace(now.busy.at), id: 'building'}] : [])];
      const byId = Object.fromEntries(spots.map(t => [t.id, t]));
      const inFocus = byId[now.text ? now.target : look.target];

      // Looking closely (a giant only): the whole world grows about the foot of the one thing,
      // which therefore stays standing where it stood, and everything else is not drawn.
      const close = s.mode === 'table' && now.zoom && byId[now.zoom];
      if (zoom && !lastTargets.some(t => t.id === zoom)) { zoom = null; shareLine(); }       // it is gone
      zoomShown += ((close ? 1 : 0) - zoomShown) * Math.min(1, 8 * dt);
      if (close) zoomBy = 1 + (Math.max(1, Math.min(10, zoomFactor(close) * (now.zoomScale || 1))) - 1) * zoomShown;
      else zoomBy = 1 + (zoomBy - 1) * (zoomShown > .01 ? 1 - Math.min(1, 8 * dt) : 0);
      if (s.mode === 'table' && zoomBy > 1.001) {
         const foot = close ? [close.centre[0], Math.max(TABLE.height, close.centre[1] - close.half[1]), close.centre[2]] : zoomFoot;
         zoomFoot = foot;
         world.identity().move(cg.scale(s.giantAt, -1)).move(foot).scale(zoomBy).move(cg.scale(foot, -1));
      }
      for (const [id, node] of [['house', desk.house.root], ['lamp', desk.propNodes.lamp], ['cup', desk.propNodes.cup]])
         if (close && close.id !== id) node.identity().scale(0);        // hw8 places them again every frame, so this lasts one frame
      desk.othersRoot.identity().scale(close ? 0 : 1);

      // The sign (headset only: it is pressed with the eyes). Beside the enlarged thing it takes me
      // into it; when I am a mini it hangs in front of where I sat down and takes me back.
      const head = s.self.head;
      if (!window.isXR?.()) showSign(null);
      else if (s.mode === 'inside') {
         if (!sign.backAt) sign.backAt = signAhead(head);
         if (showSign(sign.backAt, 'LOOK HERE: BE THE GIANT', head, dt)) desk.toGiant();
      } else if (close) {
         const foot = zoomFoot, side = close.half[0] * zoomBy + .16;
         const centre = [foot[0] - s.giantAt[0] + side, foot[1] - s.giantAt[1] + .16, foot[2] - s.giantAt[2]];
         if (showSign(centre, 'LOOK HERE: STEP INSIDE', head, dt)) {
            sign.backAt = signAhead(head);
            desk.toMini([close.centre[0], TABLE.height, close.centre[2] + close.half[2] + 3 * INCH]);   // 3 ft in front of it
         }
      } else showSign(null);
      if (close) desk.table.identity().scale(0);

      // Two marks on what is in focus: a disc on the desk round it, and an arrowhead bobbing over it.
      // The disc lies ON the desk top (a box may reach below it) and is wider than a saucer or a floor.
      if (inFocus) {
         const r = Math.max(inFocus.half[0], inFocus.half[2]) * 1.5 + .025, color = now.text ? LOCKED : FOCUS;
         const top = inFocus.centre[1] + inFocus.half[1];
         ring.identity().move(inFocus.centre[0], Math.max(TABLE.height, inFocus.centre[1] - inFocus.half[1]) + .004, inFocus.centre[2])
             .scale(r, .001, r).color(color);
         arrow.identity().move(inFocus.centre[0], top + (.014 + .003 * Math.sin(Date.now() / 300)) / zoomBy, inFocus.centre[2])
              .turnX(Math.PI).scale(.008 / zoomBy, .011 / zoomBy, .008 / zoomBy).color(color);
      } else { ring.identity().scale(0); arrow.identity().scale(0); }

      // The stack of versions: of the thing being slid, else of the thing in focus. The present
      // version is hw8's own picture until the stack starts to slide; then all of it is drawn here.
      const stackId = now.scrub?.target ?? (inFocus && s.things[inFocus.id]?.past?.length ? inFocus.id : null);
      const stacked = stackId && s.things[stackId];
      hidden = new Set(close ? Object.keys(s.things).filter(id => id !== close.id) : []);
      if (stacked?.spec && versions(stacked).length > 1) {
         const key = stackId + ':' + stacked.made, k = now.scrub?.target === stackId ? clampStep(now.scrub.k, stacked) : 0;
         if (key !== stackKey) { stackKey = key; shownK = 0; }
         shownK += (k - shownK) * Math.min(1, 10 * dt);                  // the stack slides, it does not jump
         const sliding = k > 0 || shownK > .02;
         if (sliding) hidden.add(stackId);
         const box = thingBounds(stacked.spec, stacked.at);
         stack.draw(stacked, key, sliding ? shownK : 0, sliding ? 0 : 1, {deep: box.half[2] * 2, tall: box.half[1] * 2});
      } else { stack.clear(); stackKey = null; }
      const looking = now.scrub && s.things[now.scrub.target] ? versions(s.things[now.scrub.target]) : null;

      // Above each spot: its notes, and below them what the AI is doing there or the line being
      // typed (with a blinking caret).
      const tick = Math.floor(Date.now() / 450), caret = tick % 2 ? '_' : ' ';
      const seen = new Set();
      for (const t of spots) {
         if (close && t.id !== close.id) continue;                      // looking closely: only this thing has words
         const working = now.busy && (t.id === 'building' || (t.id !== DESK && now.busy.target === t.id));
         const typing = now.on && inFocus?.id === t.id;
         const notes = notesOf(window.deskNotes?.[t.id]);
         const busyHere = working && !(typing && now.text);            // a line I am typing here comes first
         const live = busyHere ? now.busy.text + (now.busy.done ? '' : '.'.repeat(1 + tick % 3))
                    : looking && now.scrub.target === t.id && !now.text
                         ? 'VERSION ' + (looking.length - now.scrub.k) + ' OF ' + looking.length + ': ' + (looking[now.scrub.k]?.said || '').slice(0, 24) + '\nENTER: BRING IT BACK   ESC: CANCEL'
                    : close && now.confirmDelete ? 'DELETE THIS FOR GOOD?\nDELETE AGAIN: YES   ESC: NO'
                    : typing ? '> ' + (now.text || '') + caret + (now.text ? '\n' + hint(t.id) : close ? '\nESC: BACK   DELETE: REMOVE   PINCH: SIZE   DRAG: MOVE' : '') : '';
         const str = [...notes, ...(live ? [live] : [])].join('\n');    // its notes, and under them what is happening now
         write(t.id, str, t, ray.origin, busyHere ? BUSY : typing ? LOCKED : [.95, .97, 1]);
         seen.add(t.id);
      }
      for (const [id, t] of texts) if (!seen.has(id) && t.last) write(id, '', null, ray.origin);    // its thing is gone
   };

   const cleanup = () => {
      clearInterval(beat);
      removeEventListener('wheel', onWheel);
      removeEventListener('dblclick', onDouble);
      removeEventListener('keydown', clean);
      if (window.keydown === onKey) window.keydown = before.keydown;   // only if they are still mine
      if (window.keyup === onKey) window.keyup = before.keyup;
      if (window.mousedown === onDown) window.mousedown = before.mousedown;
      if (window.mousemove === onMove) window.mousemove = before.mousemove;
      if (window.mouseup === onUp) window.mouseup = before.mouseup;
   };
   // Who is drawn as a person? Here a laptop is somebody's KEYBOARD, not a second player: only
   // players in a headset have a body. And a giant in a headset sees their real body through
   // the glasses, so the drawn one (a torso and two hands in the way) is left out.
   const shows = player => player.fromClientState;
   const tray = () => false;                                            // no button tray at the hip (hw8): see the sign
   const ownBody = () => !(desk.state().mode === 'table' && window.isXR?.());
   return {frame, typing: typingOn, cleanup, hidden: () => hidden, shows, ownBody, tray};
});
