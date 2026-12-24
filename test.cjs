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

async function boundaryChecks() {
  const B = require('./boundary.js');
  const boundaries = [{t: 0}, {t: 4}, {t: 8}];
  A.equal(B.formatTime(59.98), '01:00.0');
  A.ok(B.checkTime(.2, 12, boundaries));
  A.ok(B.checkTime(12, 12, boundaries));
  A.ok(B.checkTime(4.1, 12, boundaries));
  A.equal(B.checkTime(4.1, 12, boundaries, boundaries[1]), '');
  A.ok(B.checkTime(9, 12, boundaries, boundaries[1]));
  A.equal(B.checkTime(4.25, 12, boundaries), '');

  // Move a synthetic row under the camera. Its gap at pixel 420 reaches
  // the center at 3.9 s. Recover it from both sides with the real motion code.
  const read = async t => {
    const off = Math.round(t * 80);
    return V.pyramid(p.subarray(off * w * 4, (off + h) * w * 4), w, h);
  };
  for (const start of [3, 4.8]) {
    const t = await B.locate({start, position:(420 - 80 * start) / h,
      axis:'v', length:8, read, motion:V.shift});
    A.ok(Math.abs(t - 3.9) < .05, 'vertical gap at ' + t);
  }
  const horizontal = {
    read: async t => [{w:400, h:250, t}], axis:'h', start:3, length:9, position:.25
  };
  for (const sign of [-1, 1]) {
    const motion = (a,b) => ({dx:sign * 100 * (b[0].t - a[0].t), dy:0});
    const t = await B.locate({...horizontal, motion});
    A.ok(Math.abs(t - (3 + sign)) < .02);
    A.equal(await B.locate({...horizontal, motion, start:sign > 0 ? 8.6 : .4}), null);
  }
  for (const shift of [{dx:0}, {dx:14,bad:true}, {dx:NaN}]) {
    A.equal(await B.locate({...horizontal, motion:()=>shift}), null);
  }
  const rows = [3.5, 4.1, 5.9].map((center, i)=>({id:i+1, center, confirmed:center}));
  const before = JSON.stringify(rows);
  A.deepEqual(V.summarize(rows, boundaries, 12).counts, [1,2,0]);
  boundaries[1].t = 4.5;
  A.deepEqual(V.summarize(rows, boundaries, 12).counts, [2,1,0]);
  A.equal(JSON.stringify(rows), before);
  console.log('Gap alignment, motion fallback, boundary edits and unchanged IDs passed.');
}
boundaryChecks().catch(error => { console.error(error); process.exitCode = 1; });
