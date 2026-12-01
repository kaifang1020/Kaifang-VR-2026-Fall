/*
 * ASSIGNMENT 11 — A ROOM THAT REMEMBERS, AND RUNS BACKWARD.
 *
 * A real room only has "now": once a cup is broken, the moment before is gone. Here the room
 * keeps a timeline (timeline.js) of everything in it, so time can be inverted.
 *
 * Two ways, from Tenet:
 *   1. Inverted objects in a forward world (catchFall.js). When I come in, the effects are
 *      already there: a cup lies broken on the floor, paint is splattered on the wall. Their
 *      causes have not happened yet. I hold my hand over the shards, or point at the paint, and
 *      pull the trigger: the shards fly together and the cup rises into my hand; the paint
 *      gathers off the wall into a ball and flies back into my hand, and the wall is clean.
 *      The clock and everything else keep going forward meanwhile. Let go, or throw, and it
 *      breaks or splats again, and can be caught again.
 *   2. The whole room inverted: hold the left trigger, and everything runs backward, walls blue.
 *
 * The virtual things stand on the REAL desk and shelf of the study room (physics.js: DESK,
 * SHELF), fitted in the "myroom" scene (roomStore.js); those are drawn only faintly.
 *
 *    Right trigger      point at the paint, or hold the hand over the shards: catch it.
 *                       Near a thing: grab it; let go to throw. (The grip works too.)
 *                       The ball on the controller turns blue when something can be caught,
 *                       orange when something is close enough to grab.
 *    Left trigger       hold: the whole room runs backward. Let go: forward again from there
 *    Left stick         while inverting: push left to rewind faster, right to slow down
 *    A or X             with that controller lying on the desk: the desk is 29" up, so this
 *                       fixes the height of the whole room (when things float or sink)
 *
 *    Desktop keys (no headset):  C catch the cup / let it drop,  V catch the paint / throw it,
 *                                P push the cup off the desk,  T throw a book,  B throw a ball,
 *                                R hold to invert the room (Shift: three times as fast)
 */
import * as cg from '../../render/core/cg.js';
import { joyStickState, buttonState } from '../../render/core/controllerInput.js';
import { wallsOf, edgesOf, toRoom, facingOf, liftTo, LIFT } from './roomFit.js';
import { loadRoom, saveRoom } from './roomStore.js';
import { makeWorld, step, launch, pack, unpack, cupOf, paintOf, booksOf, placeIn, activeIn, readBody, throwAt } from './physics.js';
import { openingFrames, planCatch, applyCatch, stepCatch, piecesOf, settled, pileCentre, aimOf, pointsAt, CATCH_REACH } from './catchFall.js';
import { createTimeline } from './timeline.js';

const DT = 1 / 60;                                  // one step of the room's time
const KEEP = 45 / DT;                               // the timeline remembers the last 45 seconds
const REACH = .25;                                  // how close a controller must be to grab a thing
const TRAIL = 8, TRAIL_EVERY = 4;                   // dots behind a moving thing, and how many steps apart
const FORWARD_TINT = [1, .45, .3], INVERTED_TINT = [.3, .55, 1];
const FAINT = [.85, .85, .8];                       // the real desk and shelf, drawn faintly over the real ones

const validMatrix = m => !!m && m.length === 16 && Array.from(m).every(Number.isFinite);

export const deinit = () => window.hw11InvertStop?.();

export const init = async model => {
   window.hw11InvertStop?.();                       // hot reload calls init again: stop the old one first

   let {pose, room} = loadRoom();
   const world = makeWorld(room), {desk, shelf, clock} = world.layout, {L} = world.layout.room;
   const cup = cupOf(world), paint = paintOf(world), WHOLES = [cup, paint];
   const NAME = {[cup]: 'CUP', [paint]: 'PAINT'};
   const pieces = {[cup]: piecesOf(world, cup), [paint]: piecesOf(world, paint)};
   const pieceOf = i => WHOLES.find(w => pieces[w].includes(i));          // which thing body i is part of, if any

   // The room starts AFTER the effects: the cup dropped and broke, the paint thrown and
   // splatted. Those falls are the start of the room's timeline (rewind all the way to see them).
   const timeline = createTimeline(KEEP);
   const opening = openingFrames(room);
   opening.frames.forEach(f => timeline.record(f));
   unpack(world, opening.frames[opening.frames.length - 1]);

   // For each thing: every time it was let go (room time), and the fall that followed, kept
   // once it lay still. Catching plays the latest fall backward.
   const history = {};
   for (const w of WHOLES) {
      const f = opening.falls[w];
      history[w] = {releases: [f[0][0]], falls: new Map([[f[0][0], {frames: f, capturedAt: f[f.length - 1][0]}]])};
   }
   const lastRelease = w => history[w].releases.filter(t => t <= world.t + 1e-3).pop();
   const fallNow = w => history[w].falls.get(lastRelease(w))?.frames;
   const letGo = w => history[w].releases.push(world.t);

   // ---- What is drawn. Everything in room coordinates goes under roomNode. ----
   const roomNode = model.add();
   const box = (at, half, color, form = 'cube') => roomNode.add(form).color(color).identity().move(at).scale(half);

   // The tint: four walls, floor and ceiling, exactly on the real ones. Blue while inverted.
   const tint = [...wallsOf(room).map(w => roomNode.add('square').identity().move(w.centre).turnY(w.yaw).scale(w.half[0], w.half[1], 1)),
                 roomNode.add('square').identity().move(0, .002, 0).turnX(-Math.PI / 2).scale(room.width / 2, room.length / 2, 1),
                 roomNode.add('square').identity().move(0, room.height - .002, 0).turnX(Math.PI / 2).scale(room.width / 2, room.length / 2, 1)];
   // The twelve edges, to check that the walls sit on the real corners.
   for (const [a, b] of edgesOf(room))
      box(cg.mix(a, b, .5), [0, 1, 2].map(k => Math.max(.006, Math.abs(b[k] - a[k]) / 2)), [.4, .95, 1]).opacity(.9);
   // The desk top and the shelf board, faint: the real ones are what I see.
   box([desk.x, desk.top - .015, desk.z], [desk.width / 2, .015, desk.depth / 2], FAINT).opacity(.18);
   box([shelf.x, shelf.top - .01, shelf.z], [shelf.width / 2, .01, shelf.depth / 2], FAINT).opacity(.18);

   // A clock on the front wall that shows the room's own time: it runs backward when time does.
   const clockAt = [clock.x, clock.y, clock.z];
   roomNode.add('disk12').color(.95, .95, .92).identity().move(clockAt).scale(clock.radius, clock.radius, .01);
   const slowHand = roomNode.add('cube').color(.15, .15, .15), fastHand = roomNode.add('cube').color(.85, .2, .15);

   // The things that move. A drop of paint is a flattened sphere: a disc on the wall.
   const FORM = {book: 'cube', cup: 'tubeY', shard: 'cube', ball: 'sphere', paint: 'sphere', drop: 'sphere'};
   const nodes = world.bodies.map(b => roomNode.add(FORM[b.kind]));
   const trailed = world.bodies.map((b, i) => b.kind === 'shard' || b.kind === 'drop' ? -1 : i).filter(i => i >= 0);
   const dots = trailed.map(() => Array.from({length: TRAIL}, () => roomNode.add('sphere')));
   const tip = roomNode.add('sphere');              // on the right controller

   // Text, as in room.js.
   const label = (id, size) => {
      let node, last, width = 0;
      return (str, at, yaw = 0) => {
         if (str !== last) { last = str; clay.defineTextMesh('hw11inv_' + id, str); width = str ? .019 * (str.length - 1) + .015 : 0; }
         if (!node) node = model.add('hw11inv_' + id).dull();
         node.identity().move(at).turnY(yaw).move(-width * size / 2, 0, 0).scale(size);
         return node;
      };
   };
   const showMode = label('mode', .9), showHelp = label('help', .45), showHelp2 = label('help2', .45), showReach = label('reach', .45);

   // ---- State ----
   let inverting = false, rewindSpeed = 1, inverted = 0;      // inverted: 0..1, eases the wall tint in and out
   let held = null;                                           // {i, path: recent hand positions}
   let catching = null;                                       // {plan, whole, by: 'right' | 'desk', to: where the hand is}
   let deskHeld = -1;                                         // with no headset: the thing the imaginary hand holds
   let notice = null;                                         // {text, until}: a short message after A/X
   const was = {left: [], right: []};

   const drop = (throwIt = true) => {
      if (!held) return;
      const b = world.bodies[held.i], path = held.path;
      if (throwIt && path.length > 1) {
         const [a, z] = [path[0], path[path.length - 1]], dt = Math.max(DT, z.t - a.t);
         let v = [0, 1, 2].map(k => (z.p[k] - a.p[k]) / dt);
         // Even a gentle throw of the paint ball sends it flying straight on (physics.js: flying).
         if (held.i === paint && Math.hypot(...v) > .8) v = throwAt([0, 0, 0], v, Math.max(4, Math.hypot(...v) * 1.5));
         launch(world, held.i, v, [3, 4, 2]);
      } else launch(world, held.i, [0, 0, 0]);
      if (WHOLES.includes(held.i) && !inverting) letGo(held.i);
      b.held = false;
      held = null;
   };

   const startInverting = speed => {
      if (catching) { pieces[catching.whole].forEach(i => { world.bodies[i].held = false; }); catching = null; }
      deskHeld = -1;
      inverting = true; rewindSpeed = speed; drop(false);
   };
   const stopInverting = () => {
      if (!inverting) return;
      inverting = false;
      unpack(world, timeline.resume());
      for (const w of WHOLES) {
         // What happened after this moment never happened.
         const h = history[w];
         h.releases = h.releases.filter(t => t <= world.t + 1e-3);
         for (const [t, f] of h.falls) if (f.capturedAt > world.t + 1e-3) h.falls.delete(t);
         // Nobody holds anything now. If it is whole, it is let go from here: whatever it does
         // next is a new fall, and that is the one to play back when it is caught.
         if (world.bodies[w].active) letGo(w);
      }
   };

   // What a hand at `hand`, pointing along `aim` (room coordinates), can catch, if anything:
   // the paint if it points at it (or is right by it), the cup if it is over the shards.
   const catchable = (hand, aim) => {
      if (inverting || catching || held || deskHeld >= 0 || !hand) return -1;
      const ready = w => settled(world, w) && fallNow(w);
      const p = ready(paint) && pileCentre(world, paint);
      if (p && ((aim && pointsAt(hand, aim, p)) || cg.distance(hand, p) < .3)) return paint;
      const c = ready(cup) && pileCentre(world, cup);
      if (c && hand[1] > .3 && Math.hypot(hand[0] - c[0], hand[2] - c[2]) < CATCH_REACH) return cup;
      return -1;
   };
   // Where the paint is (when it is splatted and still), to tell me where to point.
   const whereIs = w => {
      const c = settled(world, w) && pileCentre(world, w), {W, H} = world.layout.room, near = (a, b) => Math.abs(a - b) < .02;
      if (!c) return null;
      return near(c[2], -L / 2) ? 'FRONT WALL' : near(c[2], L / 2) ? 'BACK WALL' : near(Math.abs(c[0]), W / 2) ? (c[0] < 0 ? 'LEFT WALL' : 'RIGHT WALL')
           : near(c[1], 0) ? 'FLOOR' : near(c[1], desk.top) ? 'DESK' : near(c[1], shelf.top) ? 'SHELF' : near(c[1], H) ? 'CEILING' : 'SOMEWHERE';
   };
   const startCatch = (whole, hand, by) => {
      catching = {plan: planCatch(fallNow(whole), whole, pieces[whole], hand, whole === cup ? 'height' : 'start'), whole, by, to: hand};
      applyCatch(world, catching.plan, hand);
   };
   // With no headset, an imaginary hand: a metre over the shards, or in the middle of the room
   // for the paint (the desktop view looks at the front wall from there).
   const deskHand = w => {
      if (w === paint) return [.1, 1.3, .2];
      const m = pileCentre(world, cup) || [0, 0, 0];
      return [m[0], 1.1, m[2]];
   };
   // ...pointing straight at the paint.
   const deskAim = w => {
      const c = w === paint && pileCentre(world, paint);
      return c ? cg.normalize(cg.subtract(c, deskHand(w))) : null;
   };
   const deskKey = w => {
      if (deskHeld === w) {                                     // let go: the cup drops, the paint is thrown at the wall
         deskHeld = -1;
         const b = world.bodies[w];
         launch(world, w, w === paint ? throwAt(b.p, [.15 + (Math.random() - .5) * .4, (desk.top + shelf.top) / 2 + (Math.random() - .5) * .3, -L / 2]) : [0, 0, 0]);
         letGo(w);
      } else if (deskHeld < 0 && catchable(deskHand(w), deskAim(w)) === w) startCatch(w, deskHand(w), 'desk');
   };

   // Desktop keys (they work without keyboard mode; ignored while the engine edits text).
   let nextBook = 0;
   const keyDown = e => {
      if (window.interactMode === 3 || e.metaKey || e.ctrlKey) return;
      const k = e.key.toLowerCase();
      if (k === 'r') { if (!inverting) startInverting(e.shiftKey ? 3 : 1); return; }
      if (e.repeat || inverting) return;
      if (k === 'c') deskKey(cup);
      if (k === 'v') deskKey(paint);
      if (k === 'p' && world.bodies[cup].active && !world.bodies[cup].held) { launch(world, cup, [0, .4, 3]); letGo(cup); }
      if (k === 't') {
         const books = booksOf(world), i = books[nextBook++ % books.length];
         launch(world, i, [(nextBook % 2 ? -1 : 1) * .5, 1.5, 2.2], [4, 6, 3]);
      }
      if (k === 'b') {
         const balls = world.bodies.map((b, i) => b.kind === 'ball' ? i : -1).filter(i => i >= 0);
         launch(world, balls[nextBook++ % balls.length], [(Math.random() - .5) * 4, 3, (Math.random() - .5) * 4]);
      }
   };
   const keyUp = e => { if (e.key.toLowerCase() === 'r') stopInverting(); };
   addEventListener('keydown', keyDown);
   addEventListener('keyup', keyUp);
   // For looking inside from the browser console: hw11Invert.world.bodies, hw11Invert.invert(.25) ...
   window.hw11Invert = {world, timeline, history, invert: speed => startInverting(speed), forward: stopInverting,
                        state: () => ({catching: catching && NAME[catching.whole], deskHeld: NAME[deskHeld] || null, held: held?.i,
                                       releases: WHOLES.map(w => history[w].releases.length), falls: WHOLES.map(w => history[w].falls.size)})};
   window.hw11InvertStop = () => {
      removeEventListener('keydown', keyDown);
      removeEventListener('keyup', keyUp);
      window.hw11InvertStop = window.hw11Invert = null;
   };

   // My head and hands, in the scene's coordinates (as in room.js).
   const self = () => {
      const head = window.clientState?.head?.(window.clientID);
      if (!validMatrix(head)) return null;
      const inv = cg.mInverse(window.worldCoords || cg.mIdentity());
      const own = m => validMatrix(m) ? cg.mMultiply(inv, m) : null;
      return {head: own(head), left: own(clientState.hand(clientID, 'left')), right: own(clientState.hand(clientID, 'right'))};
   };

   // ---- Every frame ----
   let last = Date.now() / 1000, owed = 0;
   model.animate(() => {
      const now = Date.now() / 1000, dt = Math.min(.1, now - last);
      last = now;
      const me = self(), pressed = (h, b) => !!buttonState[h]?.[b]?.pressed;

      // Left trigger: the whole room inverts while held. The left stick sets how fast.
      if (me) {
         const trig = pressed('left', 0);
         if (trig && !was.left[0]) startInverting(1);
         if (!trig && was.left[0]) stopInverting();
         if (inverting && trig) rewindSpeed = Math.max(.25, Math.min(4, 1 - 3 * (joyStickState.left?.x || 0)));
         was.left[0] = trig;
      }

      // The right hand, and where it points, in room coordinates.
      const hand = me?.right ? toRoom(pose, me.right.slice(12, 15)) : null;
      const aim = hand ? (d => cg.subtract(toRoom(pose, cg.add(me.right.slice(12, 15), d)), hand))(aimOf(me.right)) : null;
      const rightDown = pressed('right', 0) || pressed('right', 1);
      const canCatch = catchable(hand, aim);
      let nearest = -1, nearestD = Infinity;
      if (hand) world.bodies.forEach((b, i) => { const d = b.active ? cg.distance(b.p, hand) : Infinity; if (d < nearestD) { nearestD = d; nearest = i; } });

      // Right trigger (or grip): catch what can be caught; otherwise grab what is near.
      if (hand && !inverting) {
         if (rightDown && !was.right[0] && !held && !catching) {
            if (canCatch >= 0) startCatch(canCatch, hand, 'right');
            else if (nearestD < REACH) { held = {i: nearest, path: []}; world.bodies[nearest].held = true; world.bodies[nearest].asleep = 0; }
         }
         if (held) {
            const b = world.bodies[held.i];
            b.p = [...hand]; b.v = [0, 0, 0];
            held.path = [...held.path, {p: hand, t: now}].filter(q => now - q.t < .1);
            if (!rightDown) drop();
         }
      }
      was.right[0] = rightDown;

      // A or X with the controller on the desk: move the whole room up or down to fit it.
      for (const h of ['right', 'left']) {
         const down = pressed(h, 4), m = me?.[h];
         if (down && !was[h][4] && m) {
            const at = m.slice(12, 15), off = toRoom(pose, at)[1] - LIFT - desk.top;
            if (Math.abs(off) < .35) {
               pose = liftTo(pose, at, desk.top);
               saveRoom({pose, room});
               notice = {text: `DESK HEIGHT FIXED: ROOM MOVED ${off > 0 ? 'UP' : 'DOWN'} ${Math.abs(off * 100).toFixed(1)} CM`, until: now + 3};
            } else notice = {text: 'PUT THE CONTROLLER FLAT ON THE DESK, THEN PRESS', until: now + 3};
         }
         was[h][4] = down;
      }

      // Time: forward steps of physics, recorded; or backward through what was recorded.
      owed += dt;
      while (owed >= DT) {
         owed -= DT;
         if (inverting) {
            const snap = timeline.rewind(-rewindSpeed);
            if (snap) unpack(world, snap);
            continue;
         }
         // The inverted thing: one moment further back in its own fall, while the room goes forward.
         if (catching) {
            const w = catching.whole;
            if (catching.by === 'right' && hand) catching.to = hand;
            const done = stepCatch(catching.plan);
            applyCatch(world, catching.plan, catching.to);
            if (done) {
               pieces[w].forEach(i => { world.bodies[i].held = false; });
               if (catching.by === 'right' && rightDown && hand) { held = {i: w, path: []}; world.bodies[w].held = true; }
               else if (catching.by === 'desk') { deskHeld = w; world.bodies[w].held = true; }
               else { launch(world, w, [0, 0, 0]); letGo(w); }
               catching = null;
            }
         }
         step(world, DT);
         timeline.record(pack(world));
         // Once a fall has come to rest, keep it, so that it can be caught.
         for (const w of WHOLES) {
            const t = lastRelease(w);
            if (t === undefined || history[w].falls.has(t) || !settled(world, w)) continue;
            const frames = timeline.since(t);
            if (frames.length > 1 && readBody(frames[0], w).active) history[w].falls.set(t, {frames, capturedAt: world.t});
         }
      }
      inverted += ((inverting ? 1 : 0) - inverted) * Math.min(1, dt * 6);

      // ---- Draw ----
      roomNode.identity().move(pose.at).turnY(pose.yaw);
      const tintColor = cg.mix(FORWARD_TINT, INVERTED_TINT, inverted);
      tint.forEach(n => n.color(tintColor).opacity(.06 + .16 * inverted));

      // Inverted things are blue: a thing and its pieces while they fly back. What a hand could
      // catch turns half blue, to say so.
      const hover = new Set(me ? [canCatch] : WHOLES.filter(w => catchable(deskHand(w), deskAim(w)) === w));
      world.bodies.forEach((b, i) => {
         const n = nodes[i];
         if (!b.active) { n.identity().scale(0); return; }
         const w = pieceOf(i), blue = w === undefined ? 0 : catching?.whole === w ? 1 : hover.has(w) ? .5 : 0;
         n.identity().move(b.p).turnY(b.r[1]).turnX(b.r[0]).turnZ(b.r[2]).scale(b.size).color(cg.mix(b.color, INVERTED_TINT, blue));
      });

      // Trails: where each thing was a moment ago. While inverted, that is where it is going next.
      const past = timeline.behind(TRAIL, TRAIL_EVERY);
      trailed.forEach((i, k) => {
         const moving = world.bodies[i].active && !world.bodies[i].asleep || inverting;
         const color = inverting || catching?.whole === i ? INVERTED_TINT : tintColor;
         dots[k].forEach((d, j) => {
            const snap = past[j];
            if (!moving || !snap || !activeIn(snap, i) || cg.distance(placeIn(snap, i), world.bodies[i].p) < .02) { d.identity().scale(0); return; }
            d.identity().move(placeIn(snap, i)).scale(.012 * (1 - j / TRAIL)).color(color).opacity(.7 * (1 - j / TRAIL));
         });
      });

      // The clock: the black hand goes round once a minute, the red one every five seconds.
      const turn = (n, a, len, w) => n.identity().move(clockAt).move(0, 0, .015).turnZ(-a).move(0, len / 2, 0).scale(w, len / 2, .004);
      turn(slowHand, world.t / 60 * 2 * Math.PI, .12, .006);
      turn(fastHand, world.t / 5 * 2 * Math.PI, .14, .003);

      // Where am I in time? Lines of text a metre ahead, below my eyes.
      const head = me?.head, eye = head ? head.slice(12, 15) : [0, 1.6, 0];
      const f = head ? facingOf(head) : [0, -1], yaw = Math.atan2(-f[0], -f[1]);
      const at = down => [eye[0] + f[0], eye[1] - down, eye[2] + f[1]];
      const mode = inverting ? '<<< ROOM INVERTED  ' : catching ? `FORWARD >>>   ${NAME[catching.whole]} <<< INVERTED  ` : 'FORWARD >>>  ';
      showMode(mode + world.t.toFixed(1) + ' S', at(.28), yaw).color(catching ? INVERTED_TINT : tintColor);
      showHelp(me ? 'RIGHT TRIGGER: POINT AT THE PAINT, OR HAND OVER THE SHARDS'
                  : 'C: CATCH / DROP CUP   V: CATCH / THROW PAINT   P: PUSH CUP', at(.34), yaw).color(.8, .85, .9);
      showHelp2(me ? 'HOLD LEFT TRIGGER: INVERT ROOM    A ON THE DESK: FIX HEIGHT'
                   : 'T: BOOK   B: BALL   HOLD R: INVERT ROOM', at(.38), yaw).color(.8, .85, .9);

      // The right hand: a ball on the controller, and what it can do from here.
      const canGrab = held || nearestD < REACH;
      if (hand) tip.identity().move(hand).scale(.02).color(canCatch >= 0 ? INVERTED_TINT : canGrab ? [1, .55, .15] : [1, 1, 1]).opacity(.8);
      else tip.identity().scale(0);
      if (hand) showReach(notice && now < notice.until ? notice.text
               : catching ? 'KEEP HOLDING THE TRIGGER'
               : held ? 'HOLDING ' + world.bodies[held.i].kind.toUpperCase() + (WHOLES.includes(held.i) ? '   THROW IT' : '')
               : canCatch >= 0 ? `PULL TRIGGER: CATCH THE ${NAME[canCatch]}`
               : (whereIs(paint) ? `PAINT: ON THE ${whereIs(paint)}   ` : '')
                 + `NEAREST: ${world.bodies[nearest]?.kind.toUpperCase() ?? '-'}  ${nearestD.toFixed(2)} M` + (canGrab ? '  PULL TRIGGER' : ''),
               at(.43), yaw).color(canCatch >= 0 || catching ? INVERTED_TINT : canGrab ? [1, .55, .15] : [.8, .85, .9]);
   });
};
