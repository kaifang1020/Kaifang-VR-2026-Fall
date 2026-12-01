/*
 * ASSIGNMENT 11, STEP 1 — a virtual copy of my real room, standing exactly on it.
 *
 * Four transparent walls and twelve bright edges, the size of my room (roomFit.js: ROOM).
 * Two ways to make them sit on the real walls:
 *
 *    A or X     with the controller lying on a floor corner: "this is a corner". Touch two
 *               corners along one wall and the room jumps into place; a third corner, next to
 *               the second, also measures the other side.
 *    B or Y     start the corners over.  Hold for 2 seconds: back to the rough measurements.
 *    Sticks     fine tuning, as the assignment suggests. Left: slide the room the way I face.
 *               Right: left/right turns it, up/down raises or lowers the ceiling.
 *
 * The fit is remembered in this browser (localStorage), so it is still there next time, unless
 * the headset has moved its origin (re-centering), when two corners put it back.
 */
import * as cg from '../../render/core/cg.js';
import { joyStickState, buttonState } from '../../render/core/controllerInput.js';
import { ROOM, HOME, LIFT, wallsOf, edgesOf, fromCorners, nudge, facingOf } from './roomFit.js';
import { loadRoom as load, saveRoom as save } from './roomStore.js';
const WALL = [.55, .8, 1], EDGE = [.4, .95, 1], TOUCHED = [1, .6, .2];
const HOLD_RESET = 2;                                        // seconds holding B/Y to forget the fit

const validMatrix = m => !!m && m.length === 16 && Array.from(m).every(Number.isFinite);

export const init = async model => {
   let {pose, room} = load();
   let touched = [];                                         // floor corners touched so far, in world coordinates
   const was = {left: [], right: []}, held = {left: 0, right: 0};

   // ---- What is drawn ----
   const roomNode = model.add();                             // everything in room coordinates goes in here
   const walls = wallsOf(room).map(() => roomNode.add('square').color(WALL).opacity(.12));
   const edges = edgesOf(room).map(() => roomNode.add('cube').color(EDGE).opacity(.9));
   const marks = [0, 1, 2].map(() => model.add('sphere').color(TOUCHED));
   const tips = {left: model.add('sphere').color(1, 1, 1).opacity(.7), right: model.add('sphere').color(1, 1, 1).opacity(.7)};

   const label = (id, size, color) => {                      // a line of text, as in hw8
      let node, last, width = 0;
      return (str, at, yaw = 0) => {
         if (str !== last) {
            last = str;
            clay.defineTextMesh('hw11_' + id, str);
            width = str ? .019 * (str.length - 1) + .015 : 0;
         }
         if (!node) node = model.add('hw11_' + id).color(color).dull();
         node.identity().move(at).turnY(yaw).move(-width * size / 2, 0, 0).scale(size);
      };
   };
   const showSize = label('size', .7, [1, 1, 1]);
   const showHelp = label('help', .5, [.75, .85, .9]);
   const showKeys = label('keys', .5, [.75, .85, .9]);

   const inches = m => { const i = Math.round(m / .0254); return `${Math.floor(i / 12)}'${i % 12}"`; };

   const drawRoom = () => {
      roomNode.identity().move(pose.at).turnY(pose.yaw);
      wallsOf(room).forEach((w, i) => walls[i].identity().move(w.centre).turnY(w.yaw).scale(w.half[0], w.half[1], 1));
      const t = .006;                                        // edges are 1.2 cm thick
      edgesOf(room).forEach(([a, b], i) => edges[i].identity().move(cg.mix(a, b, .5))
         .scale(Math.max(t, Math.abs(b[0] - a[0]) / 2), Math.max(t, Math.abs(b[1] - a[1]) / 2), Math.max(t, Math.abs(b[2] - a[2]) / 2)));
   };

   // Where my head and hands are, in the scene's own coordinates (as in hw8's selfPose).
   const self = () => {
      const head = window.clientState?.head?.(window.clientID);
      if (!validMatrix(head)) return null;
      const inv = cg.mInverse(window.worldCoords || cg.mIdentity());
      const own = m => validMatrix(m) ? cg.mMultiply(inv, m) : null;
      return {head: own(head), left: own(clientState.hand(clientID, 'left')), right: own(clientState.hand(clientID, 'right'))};
   };

   let last = Date.now() / 1000;
   model.animate(() => {
      const now = Date.now() / 1000, dt = Math.min(.1, now - last);
      last = now;
      const me = self();

      for (const hand of ['left', 'right']) {
         const m = me?.[hand], press = b => !!buttonState[hand]?.[b]?.pressed;
         tips[hand].identity().scale(0);
         if (!m) continue;
         const p = m.slice(12, 15);
         tips[hand].identity().move(p[0], p[1] - LIFT, p[2]).scale(.012);     // the point that counts: under the controller

         // A / X: one more corner. With two or more, the room is fitted.
         if (press(4) && !was[hand][4]) {
            touched = [...touched, p].slice(-3);
            const fit = fromCorners(touched, me.head.slice(12, 15), room);
            if (fit) { ({pose, room} = fit); save(fit); }
         }
         // B / Y: corners over; held long enough, the rough measurements again.
         if (press(5)) {
            if (!was[hand][5]) touched = [];
            held[hand] += dt;
            if (held[hand] > HOLD_RESET) { pose = HOME; room = ROOM; held[hand] = -1e9; save({pose, room}); }
         } else held[hand] = 0;
         was[hand][4] = press(4);
         was[hand][5] = press(5);
      }

      // The sticks, for fine tuning.
      if (me) {
         const fit = nudge(pose, room, joyStickState, facingOf(me.head), dt);
         if (fit) { ({pose, room} = fit); save(fit); }
      }

      drawRoom();
      marks.forEach((n, i) => touched[i] ? n.identity().move(touched[i]).scale(.025) : n.identity().scale(0));

      // Instructions, a metre in front of me, a little below my eyes, turned toward me.
      const head = me?.head, eye = head ? head.slice(12, 15) : [0, 1.6, 0];
      const f = head ? facingOf(head) : [0, -1], yaw = Math.atan2(-f[0], -f[1]);
      const at = (down) => [eye[0] + f[0], eye[1] - down, eye[2] + f[1]];
      showSize(`ROOM ${inches(room.width)} x ${inches(room.length)} x ${inches(room.height)}`, at(.30), yaw);
      showHelp(touched.length ? `CORNERS TOUCHED: ${touched.length}   A/X: NEXT CORNER` : 'PUT A CONTROLLER ON A FLOOR CORNER, PRESS A/X', at(.36), yaw);
      showKeys('B/Y: START OVER    STICKS: SLIDE, TURN, CEILING', at(.41), yaw);
   });
};
