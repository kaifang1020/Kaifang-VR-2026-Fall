/*
 * Where the fitted room is kept between visits: this browser's localStorage. The fit is made in
 * the "myroom" scene (room.js) and read by every scene that stands things in the real room.
 */
import { ROOM, HOME } from './roomFit.js';

const SAVE = 'hw11.room';

export const loadRoom = () => {
   try {
      const v = JSON.parse(localStorage.getItem(SAVE));
      if (v?.pose?.at?.length === 3 && Number.isFinite(v.pose.yaw) && Number.isFinite(v.room?.width)) return v;
   } catch (e) {}
   return {pose: HOME, room: ROOM};
};
export const saveRoom = fit => { try { localStorage.setItem(SAVE, JSON.stringify(fit)); } catch (e) {} };
