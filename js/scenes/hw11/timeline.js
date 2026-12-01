/*
 * THE ROOM'S TIMELINE — a room that remembers every moment, so it can run backward.
 *
 * Each moment is a snapshot: the whole state of the room packed into one Float32Array (see
 * physics.js: pack). The timeline keeps the last `max` of them, oldest first.
 *
 *    record      add the newest moment (the oldest falls off when full)
 *    rewind      move the playhead back (or forward) through what was recorded
 *    since       the moments from a given time up to the playhead
 *    resume      cut away everything after the playhead: from here, time runs forward again
 *
 * The playhead is an index into the snapshots, and can sit between two of them (a fraction),
 * so that rewinding at half speed shows every moment twice instead of skipping.
 */
export function createTimeline(max) {
   let frames = [], head = -1;                     // head: the moment being shown; -1 = nothing yet

   return {
      get length() { return frames.length; },
      get head() { return head; },
      get atEnd() { return head >= frames.length - 1; },

      record(snapshot) {
         frames.push(snapshot);
         if (frames.length > max) frames.shift();
         head = frames.length - 1;
      },

      // Move the playhead by `steps` moments (negative = back in time), never past either end.
      // Returns the snapshot now shown.
      rewind(steps) {
         if (!frames.length) return null;
         head = Math.max(0, Math.min(frames.length - 1, head + steps));
         return frames[Math.round(head)];
      },

      // The snapshot at the playhead.
      now() { return frames.length ? frames[Math.round(head)] : null; },

      // The moments just before the playhead, newest first: where things were a moment ago.
      behind(count, every = 1) {
         const out = [], at = Math.round(head);
         for (let i = 1; i <= count; i++) {
            const k = at - i * every;
            if (k < 0) break;
            out.push(frames[k]);
         }
         return out;
      },

      // The moments from room time t (snapshot[0], see physics.js: pack) up to the playhead:
      // for example a whole fall, from the moment the cup was let go.
      since(t) {
         const at = Math.round(head), out = [];
         for (let k = 0; k <= at; k++) if (frames[k][0] >= t - 1e-3) out.push(frames[k]);
         return out;
      },

      // Time runs forward again from the playhead: the moments after it never happened.
      resume() {
         if (!frames.length) return null;
         const at = Math.round(head);
         frames = frames.slice(0, at + 1);
         head = at;
         return frames[at];
      },
   };
}
