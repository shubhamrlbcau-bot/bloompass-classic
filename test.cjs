const A = require('node:assert/strict'), V = require('./vision.js');

function field(w, h) {
  let a = new Uint8ClampedArray(w * h * 4), q = 89;
  for(let i = 0; i < a.length; i += 4){
    q = Math.imul(q, 1664525) + 1013904223 >>> 0;
    a[i] = 22;
    a[i + 1] = 65 + q % 94;
    a[i + 2] = 51;
    a[i + 3] = 255;
  }
  for(let y = 32; y < h; y += 60){
    let x = 95 + y * 7 % 140;
    for(let j = y - 5; j <= y + 5; j++) for (let i = x - 5; i <= x + 5; i++) if (Math.hypot(x - i, y - j) <= 5) a.set([
      255,
      210,
      40,
      255
    ], (j * w + i) * 4);
  }
  return a;
}
const w = 384, h = 216, H = 864, p = field(w, H), tracker = new V.Tracker(w, h, 'v');
for(let off = 0; off <= H - h; off += 8){
  const frame = p.subarray(off * w * 4, (off + h) * w * 4);
  const b = V.yellow(frame, w, h, V.roi(w, h, 'v', 1), {
    min: 4,
    max: 52,
    sensitivity: 50
  });
  const f = tracker.step(frame, off === 96 || off === 104 ? [] : b, off / 80);
  if (off > 0) {
    A.equal(f.dy, -8);
    A.equal(f.dx, 0);
  }
}
A.equal(tracker.rows.length, 14);
const marks = [
  {
    t: 0
  },
  {
    t: (420 - h / 2) / 80
  }
];
A.deepEqual(V.summarize(tracker.rows, marks, 100).counts, [
  7,
  7
]);
A.equal(V.summarize(tracker.rows, marks, .2).sum, 4);
tracker.rows[0].skip = true;
A.equal(V.summarize(tracker.rows, marks, 100).sum, 13);
console.log('14 distinct flowers, two missed frames, 7 + 7 by plot, exclusion and playback checks passed');
// Exercise the size and color tests used in real videos.
const full = V.roi(w, h, 'v', 1);
const cfg = {
  min: 5,
  max: 115,
  sensitivity: 50
};
const scene = new Uint8ClampedArray(w * h * 4);

function paint(x, y, r, rgb) {
  for(let j = 0; j < h; j++) for (let i = 0; i < w; i++){
    if (Math.hypot(i - x, j - y) <= r) scene.set([
      ...rgb,
      255
    ], (j * w + i) * 4);
  }
}
const gold = [
  255,
  222,
  51
], leaf = [
  28,
  94,
  39
], orange = [
  246,
  142,
  22
];
paint(0, 0, 500, leaf);
A.equal(V.yellow(scene, w, h, full, cfg).length, 0);
paint(180, 100, 16, gold);
paint(180, 100, 5, orange);
A.equal(V.yellow(scene, w, h, full, cfg).length, 1, 'orange-centered bloom');
paint(70, 100, 8, gold);
A.equal(V.yellow(scene, w, h, full, cfg).length, 2, 'second flower');
A.equal(V.yellow(scene, w, h, V.roi(w, h, 'v', .35), cfg).length, 1, 'row selection');
paint(70, 100, 20, orange);
paint(70, 100, 8, gold);
A.equal(V.yellow(scene, w, h, full, cfg).length, 1, 'yellow spot on orange marker');
A.equal(V.plotFor(3, [
  {
    t: 0
  },
  {
    t: 3
  }
]), 1);
const still = new V.Tracker(w, h, 'v');
const boxes = V.yellow(scene, w, h, full, cfg);
for(let j = 0; j < 15; j++){
  still.step(scene, boxes, j / 10);
  A.equal(still.rows.length, j < 2 ? 0 : 1, 'three sightings and no repeat counts');
}
console.log('Foliage, flower centers, flags, plot boundaries, row width and repeated observations passed.');
