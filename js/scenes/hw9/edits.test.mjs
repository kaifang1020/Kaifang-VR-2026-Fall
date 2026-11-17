import {readFile} from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

const url = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const modelURL = url((await read('../hw6/miniatureModel.js')).replace('../../render/core/cg.js', url(await read('../../render/core/cg.js'))));
const thingsURL = url((await read('../hw8/things.js')).replace('../hw6/miniatureModel.js', modelURL));
const {validateThing} = await import(thingsURL);
const {editPrompt, changed, MAX_PAST, versions, restored, stackPlace, clampStep, ORIGINALS} = await import(url((await read('./edits.js')).replace('../hw8/things.js', thingsURL)));

const box = (y, color) => ({shape: 'box', at: [0, y, 0], size: [4, 3, 4], color, glow: false});
const hut = validateThing({name: 'hut', parts: [box(0, [.8, .7, .5]), {...box(3, [.6, .2, .2]), shape: 'pyramid'}]});

test('the prompt carries the thing as it is, and the request, with quotes taken out', () => {
   const p = editPrompt(hut, 'add a "red" door');
   assert.ok(p.includes(JSON.stringify(hut.parts[1].at)) && p.includes('"pyramid"'), 'the parts are in it');
   assert.ok(p.includes('add a  red  door'), 'the request, safely');
   assert.ok(p.includes('Change ONLY'));
});

test('a change puts the new version in front and keeps the old one behind it', () => {
   const first = {spec: hut, at: [0, .76, -.7], role: 'table', made: 1, said: 'a hut', past: []};
   const taller = validateThing({name: 'hut', parts: [...hut.parts, box(6, [.5, .5, .5])]});
   const second = changed(first, taller, 'add a chimney', 2);
   assert.equal(second.spec.parts.length, 3);
   assert.deepEqual(second.past, [{spec: hut, said: 'a hut'}]);
   assert.deepEqual([second.said, second.made, second.at], ['add a chimney', 2, first.at]);
   let e = second;
   for (let i = 0; i < 10; i++) e = changed(e, taller, 'again ' + i, 3 + i);
   assert.equal(e.past.length, MAX_PAST, 'only the last few versions are kept');
   assert.equal(e.past.at(-1).said, 'again 8');
});

const v = n => ({name: 'V' + n, parts: [box(n, [.5, .5, .5])], sections: ['BASE']});
const entry = {spec: v(3), said: 'three', at: [0, .76, -.7], role: 'table', made: 1, off: {1: [0, .1, 0]},
               past: [{spec: v(1), said: 'one'}, {spec: v(2), said: 'two'}]};

test('versions are listed newest first', () => {
   assert.deepEqual(versions(entry).map(x => x.said), ['three', 'two', 'one']);
});

test('bringing an old version back loses nothing and keeps the others in order', () => {
   const back = restored(entry, 2, 9);                                   // "one" comes to the front
   assert.deepEqual(versions(back).map(x => x.said), ['one', 'three', 'two']);
   assert.deepEqual([back.spec.name, back.made, back.off], ['V1', 9, {}]);
   assert.equal(restored(entry, 0), entry, 'step 0 is the present: nothing to do');
   assert.equal(restored(entry, 7), entry, 'no such version');
   assert.deepEqual([clampStep(-1, entry), clampStep(1, entry), clampStep(9, entry)], [0, 1, 2]);
});

test('the stack: the chosen version is solid in place; older ones step back and up, smaller and fainter', () => {
   const size = {deep: .2, tall: .3};
   assert.deepEqual(stackPlace(0, size), {offset: [0, 0, -0], scale: 1, opacity: 1});
   const one = stackPlace(1, size), two = stackPlace(2, size);
   assert.ok(-one.offset[2] > size.deep * .7, 'a step back is most of the thing\'s own depth: they do not stand inside one another');
   assert.ok(two.offset[2] < one.offset[2] && two.offset[1] > one.offset[1] && one.offset[1] > 0);
   assert.ok(one.scale < 1 && two.scale < one.scale && one.opacity >= .6 && two.opacity < one.opacity, 'smaller and fainter, but clearly visible');
   assert.ok(stackPlace(.5, size).opacity > one.opacity && stackPlace(.5, size).opacity < 1, 'sliding between two: no jump');
});

test('a version newer than the one I look at leaves the stage: nothing stands in front of it', () => {
   assert.equal(stackPlace(-1).scale, 0);
   assert.equal(stackPlace(-3).scale, 0);
   const leaving = stackPlace(-.5);
   assert.ok(leaving.scale > 0 && leaving.scale < 1, 'it shrinks away while the stack slides');
});

test('the stand-ins for the house, the lamp and the cup are valid things: nothing clipped, nothing left out', () => {
   for (const [name, raw] of Object.entries(ORIGINALS)) {
      const spec = validateThing(raw, 'table');
      assert.equal(spec.discarded, 0, name);
      assert.equal(spec.parts.length, raw.parts.length, name);
      spec.parts.forEach((p, i) => assert.deepEqual([p.at, p.size], [raw.parts[i].at, raw.parts[i].size], name + ' part ' + i + ' was moved or resized to fit the limits'));
   }
});
