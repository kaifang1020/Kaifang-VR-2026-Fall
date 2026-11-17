/*
 * Draws ONE thing as a stack of its versions (see edits.js: versions, stackPlace): the
 * chosen version in the thing's place, the older ones stepping away behind it as ghosts.
 * Built like hw8/thingView.js, with one node per version so that a whole version can be
 * moved and faded together.
 */
import { INCH } from '../hw6/miniatureModel.js';
import { versions, stackPlace } from './edits.js';

const FORM = {box: 'cube', cylinder: 'tubeY', cone: 'coneY', pyramid: 'pyramidY', sphere: 'sphere'};

export function createStackView(parent) {
   let shown = null;                                  // {key, root, layers: [{node, parts: [node]}]}
   const clear = () => { if (shown) parent.remove(shown.root); shown = null; };
   return {
      clear,
      // key: changes when the thing or its versions change (its id + made), so the nodes are rebuilt.
      // k: which version is in front (may be between two). from: the first version to draw
      // (1 = leave the present one to hw8's own picture, 0 = draw all of them).
      // size = {deep, tall}: the thing's own depth and height (table metres), for the spacing.
      draw(entry, key, k, from = 0, size = undefined) {
         if (shown?.key !== key) {
            clear();
            const root = parent.add();
            shown = {key, root, layers: versions(entry).map(version => {
               const node = root.add();
               return {node, parts: version.spec.parts.map(p => {
                  const part = node.add(FORM[p.shape]).move(p.at[0], p.at[1] + p.size[1] / 2, p.at[2]).scale(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2);
                  return p.glow ? part.color(p.color.map(c => .35 + 1.3 * c)) : part.color(p.color).dull();
               })};
            })};
         }
         shown.root.identity().move(entry.at).scale(INCH);                 // 1 ft in the thing = 1 in on the table
         shown.layers.forEach((layer, i) => {
            if (i < from) { layer.node.identity().scale(0); return; }
            const {offset, scale, opacity} = stackPlace(i - k, size);
            if (!scale) { layer.node.identity().scale(0); return; }
            layer.node.identity().move(offset.map(v => v / INCH)).scale(scale);   // the offset is in table metres; the root is in feet
            for (const part of layer.parts) part.opacity(opacity);
         });
      },
   };
}
