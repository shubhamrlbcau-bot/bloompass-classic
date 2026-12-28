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
const w = 384, h = 216, H = 864, p = field(w, H), tracker = new V.ClassicTracker(w, h, 'v');
const centered = new V.Tracker(w,h,'v',3,.16,55);
for(let off = 0; off <= H - h; off += 8){
  const frame = p.subarray(off * w * 4, (off + h) * w * 4);
  const b = V.yellow(frame, w, h, V.roi(w, h, 'v', 1), {
    min: 4,
    max: 52,
    sensitivity: 50
  });
  centered.step(frame, off === 96 || off === 104 ? [] : b, off / 80);
  const f = tracker.step(frame, off === 96 || off === 104 ? [] : b, off / 80);
  if (off > 0) {
    A.equal(f.dy, -8);
    A.equal(f.dx, 0);
  }
}
A.equal(tracker.rows.length, 14);
// The first spot starts at y=32 outside the center zone and travels up.
// All other spots are observed in the band.
A.equal(centered.rows.length, 13);
A.ok(centered.rows.every(a => V.inBand(centered.zone, a.confirmedX, a.confirmedY)));
const split=(420-h/2)/80;
const marks=[{t:0,end:split},{t:split,end:9}];
// A crossing track is first eligible at or after the start of its plot.
const views=tracker.rows.map(raw=>({
  ...raw,raw,confirmed:Math.max(raw.confirmed,marks[V.plotFor(raw.center,marks)].t)
}));
A.deepEqual(V.summarize(views, marks, 100).counts, [7,7]);
A.equal(V.summarize(views, marks, .2).sum, 4);
views[0].skip=true;
A.equal(V.summarize(views, marks, 100).sum, 13);
console.log('Original and center-zone tracking, motion, exclusions and replay passed.');

const plots=[{t:1,end:3},{t:4,end:6}];
const rows=[0,1,2,3,3.5,4,5,6].map((t,id)=>({id,center:t,confirmed:t,raw:{}}));
A.deepEqual(rows.map(r=>V.plotFor(r.center,plots)),[-1,0,0,-1,-1,1,1,-1]);
A.equal(V.summarize(rows,[],10).sum,0);
const cluster=rows[2];
A.equal(V.adjustCluster(cluster,-1),false);
A.ok(V.adjustCluster(cluster,1));
A.ok(V.adjustCluster(cluster,1));
A.equal(V.flowersFor(cluster),3);
const result=()=>V.summarize(rows,plots,10);
A.deepEqual(result().counts,[4,2]);
A.deepEqual(result().additions,[2,0]);
A.equal(result().sum,6);
cluster.skip=true;
A.equal(result().sum,3);
A.equal(result().ignored,1);
A.equal(result().extra,0);
A.equal(V.adjustCluster(cluster,1),false);
cluster.skip=false;
A.equal(result().sum,6);
A.ok(V.adjustCluster(cluster,-1));
A.equal(result().sum,5);
plots[0].end=2;
A.deepEqual(result().counts,[1,2]);
plots[0].end=3;
A.deepEqual(result().counts,[3,2]);
A.equal(V.plotFor(6,[{t:6,end:null}]),0);
// Three tracks can be closest to the center on the very last sampled frame.
const finalRows=[21,21.5,21.92].map((confirmed,id)=>({id,confirmed,center:22,raw:{}}));
const lastPlot={t:16,end:22,includesFinalFrame:true};
A.equal(V.summarize(finalRows,[lastPlot],22).sum,3);
A.equal(V.plotFor(22,[lastPlot]),0);
A.equal(V.plotFor(22.1,[lastPlot]),-1);
A.equal(V.plotFor(22,[{t:16,end:22}]),-1);
A.equal(V.plotFor(22,[{t:16,end:22},{t:22,end:24}]),1);
lastPlot.end=21.9;
lastPlot.includesFinalFrame=false;
A.equal(V.summarize(finalRows,[lastPlot],22).sum,0);
console.log('Plot gaps, cluster counts, exclusions, restoration and boundary edits passed.');

const L=require('./lighting.js');
const original=new Uint8ClampedArray([50,120,255,255]);
A.equal(L.mapPixels(original,L.curve(0,0)),original);
const output=new Uint8ClampedArray(4);
L.mapPixels(original,L.curve(-20,0),output);
A.deepEqual([...output],[0,69,204,255]);
A.deepEqual([...original],[50,120,255,255]);
console.log('Lighting leaves the original frame intact.');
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
A.equal(V.flowersInRow(scene,w,h,V.rowArea(w,h,'v',0,30),cfg).length,1);
A.equal(V.flowersInRow(scene,w,h,V.rowArea(w,h,'v',25,40),cfg).length,0);
A.equal(V.flowersInRow(scene,w,h,V.rowArea(w,h,'h',40,60),cfg).length,2);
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
  const boundaries = [{t:0,end:4,name:'Plot 1'}, {t:4,end:7,name:'Plot 2'}, {t:8,end:11,name:'Plot 3'}];
  const add={edge:'t',target:null}, start={edge:'t',target:boundaries[1]};
  const end={edge:'end',target:boundaries[1]};
  A.equal(B.formatTime(59.98), '01:00.0');
  A.equal(B.checkTime(0,12,[],add),'');
  A.ok(B.checkTime(12,12,[],add));
  A.ok(B.checkTime(3.9,12,boundaries,start));
  A.equal(B.checkTime(4,12,boundaries,start),'');
  A.equal(B.checkTime(4.1,12,boundaries,start),'');
  A.ok(B.checkTime(7,12,boundaries,start));
  A.ok(B.checkTime(4,12,boundaries,end));
  A.equal(B.checkTime(8,12,boundaries,end),'');
  A.ok(B.checkTime(8.1,12,boundaries,end));
  A.ok(B.checkTime(10,12,boundaries,add));
  A.equal(B.checkTime(11,12,boundaries,add),'');
  A.ok(B.checkTime(11.5,12,[{t:3,end:null,name:'Open'}],add));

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
  const rows = [3.5, 4.1, 5.9].map((center, i)=>({id:i+1, center, confirmed:center, raw:{}}));
  const before = JSON.stringify(rows);
  A.deepEqual(V.summarize(rows, boundaries, 12).counts, [1,2,0]);
  boundaries[1].t = 4.5;
  A.deepEqual(V.summarize(rows, boundaries, 12).counts, [1,1,0]);
  boundaries[0].end = 4.5;
  A.deepEqual(V.summarize(rows, boundaries, 12).counts, [2,1,0]);
  A.equal(JSON.stringify(rows), before);
  console.log('Gap alignment, motion fallback, boundary edits and unchanged IDs passed.');
}
boundaryChecks().catch(error => { console.error(error); process.exitCode = 1; });
