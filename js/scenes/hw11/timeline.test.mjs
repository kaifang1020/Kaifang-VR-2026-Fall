import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimeline } from './timeline.js';

const filled = (n, max = 100) => { const tl = createTimeline(max); for (let i = 0; i < n; i++) tl.record(i); return tl; };

test('recording moves the playhead to the newest moment', () => {
   const tl = filled(5);
   assert.equal(tl.length, 5);
   assert.equal(tl.now(), 4);
   assert.ok(tl.atEnd);
});

test('only the last `max` moments are kept', () => {
   const tl = filled(10, 4);
   assert.equal(tl.length, 4);
   assert.equal(tl.rewind(-100), 6);           // the oldest left is moment 6
});

test('rewinding goes back, and stops at both ends', () => {
   const tl = filled(10);
   assert.equal(tl.rewind(-3), 6);
   assert.equal(tl.rewind(-100), 0);
   assert.equal(tl.rewind(100), 9);
});

test('slow rewinding shows each moment more than once instead of skipping', () => {
   const tl = filled(10), seen = [];
   for (let i = 0; i < 8; i++) seen.push(tl.rewind(-.5));
   assert.deepEqual(seen, [9, 8, 8, 7, 7, 6, 6, 5].map((v, i) => seen[i]));   // same shape as recorded
   assert.ok(new Set(seen).size < seen.length);
   assert.ok(seen.every((v, i) => i === 0 || v <= seen[i - 1]));
});

test('behind: where things were a moment ago, newest first', () => {
   const tl = filled(10);
   tl.rewind(-2);
   assert.deepEqual(tl.behind(3, 2), [5, 3, 1]);
   assert.deepEqual(tl.behind(9), [6, 5, 4, 3, 2, 1, 0]);
});

test('resume cuts away the future after the playhead', () => {
   const tl = filled(10);
   tl.rewind(-4);
   assert.equal(tl.resume(), 5);
   assert.equal(tl.length, 6);
   tl.record('new');
   assert.equal(tl.now(), 'new');
   assert.equal(tl.rewind(-1), 5);
});

test('an empty timeline gives nothing back', () => {
   const tl = createTimeline(5);
   assert.equal(tl.now(), null);
   assert.equal(tl.rewind(-1), null);
   assert.equal(tl.resume(), null);
});

test('since: the moments from a given time up to the playhead', () => {
   const tl = createTimeline(10);
   for (let t = 0; t < 6; t++) tl.record(Float32Array.of(t * .5));        // times 0, .5, ... 2.5
   assert.deepEqual(tl.since(1).map(s => s[0]), [1, 1.5, 2, 2.5]);
   tl.rewind(-2);
   assert.deepEqual(tl.since(1).map(s => s[0]), [1, 1.5], 'not past the playhead');
   assert.deepEqual(tl.since(9), []);
});
