// BloomPass Classic • video controls and on-device analysis.
// Start with loadFile(), scanFixed(), analyze() and draw().
'use strict';
const $ = (id)=>document.getElementById(id), V = Vision, vid = $('filmSource'), canvas = $('view'), ctx = canvas.getContext('2d');
const input = document.createElement('canvas'), cc = input.getContext('2d', {
  willReadFrequently: true
});
// The size limits are thousandths of the analysis width, not pixels.
const defaults = {
  sensitivity: 50,
  min: 5,
  max: 32,
  axis: 'v',
  band: 100,
  line: false,
  fixed: true
};
const pad = (n)=>String(n).padStart(2, '0'), clock = (t)=>[
    ...t >= 3600 ? [
      Math.floor(t / 3600)
    ] : [],
    pad(Math.floor(t / 60) % 60),
    pad(Math.floor(t) % 60)
  ].join(':');
const icon = (id, name)=>$(id).querySelector('use').setAttribute('href', '#' + name);
let config = {
  ...defaults
}, field, demo = true, videoURL = '', lengthSec = 0, fileLabel = '', playing = false, shown = true, speed = 1;
let tracker, historyRows = [], marks = [], screenFrame, now = 0, didEnd = false, renameTarget, requestChange, prevTimestamp;
let gen = 0, ticket = 0, noticeTimer, recording = null, awaiting = false, streaming = false;
let active = false;
let loading = false;
// Selected edges in percent. Reset for every newly opened video.
let edges = [0,100];
// All processing uses local files. This link is displayed only on a GitHub project site.
if (location.hostname.endsWith('.github.io')) {
  const owner = location.hostname.split('.')[0];
  const project = location.pathname.split('/')[1];
  if (/^[a-z0-9_.-]+$/i.test(project) && project !== 'index.html') {
    $('repo').href = 'https://github.com/' + owner + '/' + project;
    $('repo').hidden = false;
  }
}

function syncControls() {
  for (const key of [
    'settings',
    'rowArea',
    'lighting',
    'trackBtn',
    'showZones',
    'export',
    'mark',
    'toggle',
    'replay',
    'seek',
    'speed',
    'boxes',
    'expand'
  ]){
    $(key).disabled = loading || (key==='export' && !marks.length);
  }
  if (loading) {
    $('count').textContent = $('visible').textContent = $('current').textContent = '–';
    $('plots').replaceChildren();
    $('adjustmentSummary').hidden=true;
    $('plotChip').textContent = 'Opening…';$('plotChip').classList.remove('on');
    $('list').hidden=true;
    $('ticks').replaceChildren();
    $('plotCount').textContent='0 plots';
    $('plotStateLabel').textContent='Opening video…';
    $('markLabel').textContent='Start Plot 1';
    $('mark').classList.remove('ending');
    $('tip').textContent='';
    $('plotState').className='waiting';
    $('fileActions').hidden = $('undo').disabled = true;
  }
}

function workspace(open) {
  active = open;
  $('welcome').hidden = open;
  $('work').hidden = !open;
  $('message').hidden = true;
  window.scrollTo(0, 0);
  if (open) $('workspaceTitle').focus({
    preventScroll: true
  });
  else $('choose').focus({
    preventScroll: true
  });
}
// Release both the video file handle and tracked observations between flights.
function release() {
  if($('player').classList.contains('expanded'))stopExpanded();
  stop();
  ++gen;
  awaiting = loading = false;
  vid.onloadeddata = vid.onerror = null;
  vid.removeAttribute('src');
  vid.load();
  if (videoURL) URL.revokeObjectURL(videoURL);
  videoURL = '';
  resetReview();
  resetMembership();
  tracker = null;
  edges = [0,100];
  setLight(0,0);
  historyRows = [];
  field = screenFrame = null;
  marks = [];
  demo = false;
  playing = false;
  didEnd = false;
  shown = true;
  icon('boxes', 'eye');
  $('boxes').setAttribute('aria-pressed', 'true');
  $('clipName').textContent = '';
  $('rowName').value = '';
  input.width = canvas.width = 1;
  busy();
}
$('choose').onclick = ()=>$('file').click();
$('try').onclick = ()=>{
  initDemo();
};
$('home').onclick = ()=>{
  if (active) change(()=>{
    release();
    workspace(false);
  });
};

function notice(text, ms = 4400) {
  clearTimeout(noticeTimer);
  $('message').textContent = text;
  $('message').hidden = false;
  noticeTimer = setTimeout(()=>$('message').hidden = true, ms);
}

function busy(s = '') {
  $('loading').hidden = !s;
  $('loading').textContent = s;
}

function progress() {
  return didEnd ? lengthSec : historyRows.at(-1)?.t || 0;
}

function resetTrack(w, h) {
  resetReview();
  resetMembership();
  clearLightFrame();
  canvas.width = input.width = w;
  canvas.height = input.height = h;
  const TrackClass=useOriginal ? V.ClassicTracker : V.Tracker;
  tracker = new TrackClass(w,h,config.axis,demo?2:3,demo?0:.16,zonePct);
  updateTrackingBar();
  historyRows = [];
  screenFrame = null;
  now = 0;
  didEnd = false;
  $('duration').textContent = clock(lengthSec);
  $('seek').max = lengthSec;
  $('seek').value = 0;
  updateAreaLabel();
  $('clipName').textContent = fileLabel;
  $('fileActions').hidden = demo;
  $('speed').disabled = false;
  $('clip').disabled = demo || !window.MediaRecorder || !input.captureStream;
  $('clip').title = $('clip').disabled ? 'Clip saving requires a compatible browser such as Chrome.' : 'Save the next 15 seconds, without overlays or audio';
  $('status').className = '';
  $('status').textContent = demo ? '37 reference flowers in the full frame' : w + ' × ' + h + ' analysis';
  screenFrame = {
    draw: [],
    t: 0
  };
  makeList();
  busy();
  syncControls();
}

function region() {
  return V.rowArea(input.width, input.height, config.axis, ...edges);
}
// 1. Segment yellow regions. 2. Match them to flower IDs from past frames.
function analyze(t, data) {
  const area = region();
  const found = V.flowersInRow(frameForDetection(data), input.width, input.height, area, config);
  const f = tracker.step(data,found,t);
  captureReviews(f,data);
  if (config.band < 100) f.draw = f.draw.filter(([,x,y])=>V.inside(area,x,y));
  historyRows.push(f);
  if (f.bad || found.length >= 490) {
    $('status').className = 'warn';
    $('status').textContent = found.length >= 490 ? 'Many candidates. Narrow the row or lower sensitivity.' : 'Uncertain camera motion. Check IDs.';
  }
  return f;
}

function nearest(t) {
  let lo = 0, hi = historyRows.length - 1;
  while(lo < hi){
    let mid = Math.ceil((lo + hi) * .5);
    if (historyRows[mid].t <= t + .0001) lo = mid;
    else hi = mid - 1;
  }
  return historyRows[lo] || {
    draw: [],
    t: 0
  };
}

// Internal track keys cover the raw footage so a late or edited mark can
// recover a sighting. Public flower IDs exist only for eligible detections.
let plotVersion=0,plotRows=[],eligible=new Map(),nextFlower=1,membershipDirty=true;
function resetMembership(){
  plotRows=[];eligible.clear();nextFlower=1;membershipDirty=true;
}
function lowerBoundAt(points,t){
  let lo=0,hi=points.length;
  while(lo<hi){
    const k=(lo+hi)>>>1;
    if(points[k][0]<t-1e-7)lo=k+1;else hi=k;
  }
  return lo;
}
function syncMembership(){
  if(!membershipDirty)return;
  membershipDirty=false;
  eligible.clear();plotRows=[];
  if(!marks.length)return;
  for(const raw of tracker.rows){
    if(raw.cacheVersion===plotVersion && raw.cachedN===raw.sightings?.length && raw.cachedCenter===raw.center){
      const old=raw.view;
      if(old){plotRows.push(old);eligible.set(old.id,old);}
      continue;
    }
    raw.cacheVersion=plotVersion;raw.cachedN=raw.sightings?.length;raw.cachedCenter=raw.center;raw.view=null;
    const i=V.plotFor(raw.center,marks);
    if(i<0||!raw.snap||!raw.sightings?.length)continue;
    const m=marks[i],pts=raw.sightings;
    // A flower can appear before the start and remain visible beyond the end.
    // Use a single owner and only its sightings inside that plot.
    const start=lowerBoundAt(pts,m.t);
    const after=m.end==null || m.includesFinalFrame ? pts.length : lowerBoundAt(pts,m.end);
    if(start>=after||V.plotFor(raw.photoTime,marks)!==i)continue;
    const [confirmed,confirmedX,confirmedY]=pts[start];
    if(!raw.publicId)raw.publicId=nextFlower++;
    const a={id:raw.publicId,raw,plotIndex:i,confirmed,confirmedX,confirmedY,
      first:V.plotFor(raw.first,marks)===i?raw.first:confirmed,
      last:pts[after-1][0],center:raw.center,snap:raw.snap,photoTime:raw.photoTime,
      get skip(){return this.raw.skip;},set skip(value){this.raw.skip=value;}};
    raw.view=a;plotRows.push(a);eligible.set(a.id,a);
  }
  plotRows.sort((a,b)=>a.id-b.id);
}
function plotDraw(frame,index,t){
  const result=[];
  if(index<0||V.plotFor(frame.t,marks)!==index)return result;
  for(const [rawId,x,y,w,h] of frame.draw){
    const a=eligible.get(tracker.rows[rawId-1]?.publicId);
    if(a&&a.plotIndex===index&&a.confirmed<=t+1e-7)
      result.push([a.id,x,y,w,h]);
  }
  return result;
}
function openPlot(){
  const m=marks.at(-1);
  return m&&m.end==null?m:null;
}
function nextName(){
  let n=marks.length+1;
  while(marks.some(m=>m.name==='Plot '+n))n++;
  return 'Plot '+n;
}
function boundaryPlan(existing=null,key=null){
  const target=existing||openPlot();
  const edge=key||(target?'end':'t');
  const name=target?target.name:nextName();
  const title=existing?'Adjust '+(edge==='t'?'start':'end')+' of '+name:
    (edge==='t'?'Start ':'End ')+name;
  return {target,edge,name,title};
}
function edgeTime(t){
  const n=Math.round(t*100);
  return pad(Math.floor(n/6000))+':'+pad(Math.floor(n/100)%60)+'.'+pad(n%100);
}

function initDemo() {
  release();
  workspace(true);
  demo = true;
  fileLabel = 'Simulated flight';
  speed = 1;
  $('speed').textContent = '1×';
  field ??= makeField();
  lengthSec = field.duration;
  marks = [];
  config = {
    ...defaults
  };
  $('rowName').value = 'Sample row';
  startSample();
}

function startSample() {
  resetTrack(field.w, field.h);
  // Two adjacent samples establish initial IDs before the first frame is shown.
  for (const t of [
    -.04,
    0
  ]){
    field.render(cc, Math.max(0, t));
    screenFrame = analyze(t, cc.getImageData(0, 0, input.width, input.height).data);
  }
  for (const a of tracker.rows){a.first=0;a.center=Math.max(0,a.center);}
  historyRows.shift();
  draw();
}

function demoAt(t) {
  // Fixed time steps keep the trajectory reproducible at any playback speed.
  const n = Math.round(progress() * 12);
  for(let i = n + 1; i <= Math.floor(12 * t + .0001); i++){
    field.render(cc, i / 12);
    analyze(i / 12, cc.getImageData(0, 0, input.width, input.height).data);
  }
  if (t >= lengthSec - .00001) didEnd = true;
  now = t;
  screenFrame = nearest(t);
  freshLight=false;
  field.render(cc, screenFrame.t);
  draw();
}

function loadFile(file) {
  if (!file) return;
  if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v|mkv)$/i.test(file.name)) {
    notice('Choose a video file such as an H.264 MP4.');
    return;
  }
  stop();
  const go = ()=>{
    release();
    workspace(true);
    loading = true;
    syncControls();
    $('clipName').textContent = file.name;
    const g = gen;
    fileLabel = file.name;
    speed = 1;
    $('speed').textContent = '1×';
    config = {
      ...defaults
    };
    field = null;
    videoURL = URL.createObjectURL(file);
    $('rowName').value = file.name.replace(/\.[^.]*$/, '').slice(0, 90);
    busy('Opening video…');
    vid.onloadeddata = ()=>{
      if (demo || gen !== g) return;
      if (!Number.isFinite(vid.duration) || vid.duration <= 0 || !vid.videoWidth) {
        failure();
        return;
      }
      lengthSec = vid.duration;
          marks = [];
      loading = false;
      startMovie();
    };
    vid.onerror = ()=>{
      if (gen === g && !demo) failure();
    };
    vid.playbackRate = 1;
    vid.src = videoURL;
    vid.load();
  };
  change(go);
}

function failure() {
  release();
  workspace(false);
  notice('This browser could not open the video. Try an MP4 with H.264 video.', 8500);
}

function change(fn) {
  stop();
  if (active && !demo && tracker && (progress() > .05 || marks.length > 0)) {
    requestChange = fn;
    $('replace').showModal();
  } else fn();
}
$('yes').onclick = ()=>{
  const proceed = requestChange;
  requestChange = null;
  $('replace').close();
  proceed();
};
$('replace').addEventListener('close', ()=>{
  requestChange = null;
});

function startMovie() {
  stop();
  const factor = Math.min(1, 1600 / Math.max(vid.videoWidth, vid.videoHeight));
  resetTrack(Math.round(vid.videoWidth * factor), Math.round(vid.videoHeight * factor));
  if (vid.seeking || vid.currentTime > .001) {
    vid.currentTime = 0;
    return;
  }
  raw();
  draw();
}

function raw() {
  freshLight=false;
  if (vid.readyState >= 2) cc.drawImage(vid, 0, 0, input.width, input.height);
}

function nativeAt(t) {
  if (vid.seeking || vid.readyState < 2 || demo) return;
  raw();
  now = Math.min(lengthSec, t);
  if (!didEnd && (!historyRows.length || now >= progress() + .079)) {
    screenFrame = analyze(now, cc.getImageData(0, 0, input.width, input.height).data);
  } else {
    screenFrame = nearest(now);
    // If the video is between analyzed frames, move the boxes by the last
    // observed translation so the overlay follows a moving canopy.
    if (historyRows.length >= 2 && screenFrame === historyRows.at(-1)) {
      const k = V.clip((now - screenFrame.t) / (screenFrame.t - historyRows.at(-2).t || .1), 0, 1);
      screenFrame = {
        ...screenFrame,
        draw: screenFrame.draw.map(([id, x, y, w, h])=>[
            id,
            x + k * screenFrame.dx,
            y + k * screenFrame.dy,
            w,
            h
          ])
      };
    } else if (historyRows.length > 1 && screenFrame.t < now) {
      const next = nearest(now + .079);
      if (next.t > screenFrame.t) {
        const k = V.clip((now - screenFrame.t) / (next.t - screenFrame.t), 0, 1);
        screenFrame = {
          ...screenFrame,
          draw: screenFrame.draw.map(([id, x, y, w, h])=>[
              id,
              x + k * next.dx,
              y + k * next.dy,
              w,
              h
            ])
        };
      }
    }
  }
  if (config.band < 100) {
    const area=region();
    screenFrame = {...screenFrame, draw:screenFrame.draw.filter(([,x,y])=>V.inside(area,x,y))};
  }
  if (now >= lengthSec - .002) didEnd = true;
  draw();
}

function cycle(ts) {
  if (!playing || !tracker) return;
  if (demo) {
    const t = Math.min(lengthSec, now + Math.min(.21, (ts - prevTimestamp) / 1000) * speed);
    prevTimestamp = ts;
    demoAt(t);
    if (t >= lengthSec) {
      stop();
      return;
    }
  } else {
    if (!vid.paused || vid.ended) nativeAt(vid.currentTime);
  }
  ticket = requestAnimationFrame(cycle);
}

function stop() {
  playing = false;
  cancelAnimationFrame(ticket);
  vid.pause();
  icon('toggle', 'play');
  $('toggle').setAttribute('aria-label', 'Play');
  if (recording) finishClip();
}

async function play() {
  if (playing || !tracker || !demo && !vid.videoWidth) return;
  if (now >= lengthSec - .005) {
    seekTo(0);
  }
  reviewFollow=true;
  playing = true;
  prevTimestamp = performance.now();
  icon('toggle', 'pause');
  $('toggle').setAttribute('aria-label', 'Pause');
  if (!demo) {
    if (config.fixed) {
      scanFixed();
      return;
    }
    vid.playbackRate = speed;
    try {
      await vid.play();
    } catch (e) {
      if (e.name !== 'AbortError') {
        stop();
        notice('Playback failed. Try H.264 MP4.');
      }
      return;
    }
  }
  cancelAnimationFrame(ticket);
  ticket = requestAnimationFrame(cycle);
}

function toggle() {
  if (playing) stop();
  else play();
}
vid.addEventListener('ended', ()=>{
  if (!tracker || demo || config.fixed) return;
  nativeAt(lengthSec);
  didEnd = true;
  stop();
  draw();
});
vid.addEventListener('seeked', ()=>{
  if (!tracker || demo || vid.readyState < 2 || awaiting) return;
  raw();
  if (!config.fixed) now = vid.currentTime;
  screenFrame = nearest(now);
  draw();
});

function seekTo(t) {
  stop();
  if (!historyRows.length) {
    $('seek').value = 0;
    return;
  }
  const value = V.clip(t, 0, progress());
  if (t > progress() + .05) notice('Play to scan new footage. You can revisit any scanned section.', 2800);
  if (demo) demoAt(value);
  else {
    now = value;
    screenFrame = nearest(now);
    vid.currentTime = config.fixed ? Math.min(lengthSec, screenFrame.t + .001) : value;
    draw();
  }
}

function draw() {
  if (!tracker || !screenFrame) return;
  syncMembership();
  const active=V.plotFor(now,marks);
  const W = canvas.width, H = canvas.height, area = region();
  showFrame(ctx);
  const scale = Math.max(1, W / Math.max(355, canvas.clientWidth || 800), H / Math.max(220, canvas.clientHeight || 450));
  if (config.band < 100) paintRowMask(ctx,area,W,H,scale);
  drawTrackingHints(ctx,screenFrame,area,scale);
  if (config.line || marks.some(m=>Math.abs(m.t-now)<.08 || (m.end!=null && Math.abs(m.end-now)<.08))) {
    ctx.save();
    ctx.setLineDash([
      9 * scale,
      6 * scale
    ]);
    ctx.strokeStyle = 'white';
    ctx.lineWidth = scale * 1.6;
    ctx.beginPath();
    if (config.axis === 'v') {
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
    } else {
      ctx.moveTo(W / 2, 0);
      ctx.lineTo(W / 2, H);
    }
    ctx.stroke();
    ctx.restore();
  }
  let inView = 0;
  const f = {draw: plotDraw(screenFrame,active,now)}, labels = [], compact = f.draw.length > 8;
  const rects = f.draw.map(([n, x, y, w, h])=>{
    const u = Math.max(w + 6 * scale, 15 * scale), v = Math.max(h + 6 * scale, 15 * scale);
    return [
      x - u / 2,
      y - v / 2,
      u,
      v
    ];
  });
  const overlap = (x, y, w, h, box)=>Math.max(0, Math.min(x + w, box[0] + box[2]) - Math.max(x, box[0])) * Math.max(0, Math.min(y + h, box[1] + box[3]) - Math.max(y, box[1]));
  for (const [id, x, y, w, h] of f.draw){
    const a = byId(id);
    inView+=V.flowersFor(a);
    if (!shown || a.skip && playing) continue;
    const wid = Math.max(w + 6 * scale, 15 * scale), hei = Math.max(h + 6 * scale, 15 * scale), l = x - wid / 2, top = y - hei / 2;
    const col = a.skip ? '#ffd5ce' : '#ffe348';
    ctx.lineWidth = scale * (compact ? 1.35 : 1.8);
    ctx.strokeStyle = col;
    ctx.shadowBlur = 2 * scale;
    ctx.shadowColor = '#00150699';
    ctx.strokeRect(l, top, wid, hei);
    ctx.font = 'bold ' + Math.round((compact ? 11.5 : 13) * scale) + 'px Arial';
    const label = a.skip ? '× ' + id : String(id)+(V.extraOn(a)?' +'+V.extraOn(a):''), bw = Math.max(scale * (compact ? 15 : 20), ctx.measureText(label).width + (compact ? 5 : 9) * scale), bh = (compact ? 14 : 18) * scale;
    let X, Y, cost = Infinity;
    const options = [
      [
        l,
        top - bh
      ],
      [
        l + wid - bw,
        top - bh
      ],
      [
        l,
        top + hei
      ],
      [
        l + wid,
        top
      ],
      [
        l - bw,
        top
      ],
      [
        l + wid - bw,
        top + hei
      ],
      [
        l + wid,
        top + hei - bh
      ],
      [
        l - bw,
        top + hei - bh
      ]
    ];
    if (compact) options.push([
      l + wid,
      top - bh
    ], [
      l - bw,
      top - bh
    ], [
      l + wid,
      top + hei
    ], [
      l - bw,
      top + hei
    ]);
    for (const [u, v] of options){
      if (u < 0 || v < 0 || u + bw > W || v + bh > H) continue;
      let penalty = 0;
      for (const b of labels)penalty += 3 * overlap(u, v, bw, bh, b);
      for (const b of rects)penalty += overlap(u, v, bw, bh, b);
      if (penalty < cost) {
        X = u;
        Y = v;
        cost = penalty;
      }
      if (cost < 1) break;
    }
    if (X === undefined) {
      X = V.clip(l, 0, W - bw);
      Y = V.clip(top - bh, 0, H - bh);
    }
    labels.push([
      X,
      Y,
      bw,
      bh
    ]);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(X, Y, bw, bh, 2 * scale);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#122117';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(label, X + bw / 2, Y + bh * .53);
    if (a.skip) {
      ctx.beginPath();
      ctx.moveTo(l, top);
      ctx.lineTo(l + wid, top + hei);
      ctx.stroke();
    }
  }
  const s = V.summarize(plotRows,marks,now);
  updateReview(s.rows,s.ignored);
  $('count').textContent = s.sum;
  const adjustment=$('adjustmentSummary');
  adjustment.hidden=!s.extra&&!s.ignored;
  if(!adjustment.hidden)adjustment.textContent=[s.rows.length+' detected',s.ignored?'− '+s.ignored+' excluded':'',s.extra?'+ '+s.extra+' added':''].filter(Boolean).join('  ');
  $('count').parentElement.classList.toggle('long', s.sum >= 1000);
  $('visible').textContent = inView;
  $('current').textContent = active<0?'—':s.counts[active];
  // A saved end at the last frame keeps that frame's flowers, but counting is over.
  displayPlotState(now===lengthSec && marks[active]?.includesFinalFrame ? -1 : active);
  $('time').textContent = clock(now);
  $('seek').value = now;
  $('played').style.width = now / lengthSec * 100 + '%';
  $('scanned').style.width = progress() / lengthSec * 100 + '%';
  marks.forEach((m, i)=>{
    const tr = m.tr;
    if (!tr) return;
    tr.classList.toggle('active', active === i);
    tr.lastChild.textContent = m.t > now + .00001 && s.counts[i] === 0 ? '—' : s.counts[i];
    tr.lastChild.title=s.detected[i]+' detected IDs, '+s.omitted[i]+' excluded, '+s.additions[i]+' extra flowers included';
  });
  if (didEnd && now < lengthSec - .005) {
    $('status').textContent = 'Reviewing scanned video';
  }
  if (didEnd && now >= lengthSec - .005) {
    $('status').textContent = demo ? 'Sample complete · 37 reference flowers' : tracker.fails ? 'Pass complete · Review motion warnings' : 'Pass complete · Review before export';
  }
}

let lastState='';
function displayPlotState(i) {
  const m=marks[i],last=marks.at(-1);
  const phase=m?'active':!marks.length||now<marks[0].t?'waiting':
    (last.end!=null&&now>=last.end-1e-7?'after':'gap');
  const stateKey=phase+'|'+i+'|'+(didEnd&&now>=lengthSec-.005);
  if(stateKey===lastState)return;
  lastState=stateKey;
  const caption=m?m.name+' · Counting':(phase==='gap'?'Gap · Off':'Counting off');
  $('plotChip').textContent=caption;
  $('plotChip').title=caption;
  $('plotChip').classList.toggle('on',!!m);
  $('plotState').className=phase;
  $('plotStateLabel').textContent=m?'Counting '+m.name:
    phase==='waiting'?'Waiting for '+(marks[0]?.name||'Plot 1'):
    phase==='gap'?'Between plots · Counting off':
    'After '+last.name+' · Counting off';
  const atEnd=didEnd&&now>=lengthSec-.005;
  $('tip').textContent= !marks.length?
    'Select Start Plot 1 under the video at the first plot edge. Earlier footage is ignored.':
    atEnd&&openPlot()?'Save the final end before exporting your counts.':
    atEnd?'Click either time to edit a boundary, or a plot name to rename it.':
    m&&m.end==null?'Select End Plot at the far edge. Click a saved time to adjust it.':
    phase==='after'?'Leave the gap unmarked. Start the next plot at its first edge.':
    'Click a time to edit a boundary, or a plot name to rename it.';
}
function revealPlot(m){
  if(!m?.tr)return;
  const list=$('list');
  const top=m.tr.getBoundingClientRect().top-list.getBoundingClientRect().top;
  if(top<32 || top+m.tr.offsetHeight>list.clientHeight)list.scrollTop+=top-34;
}
function makeList() {
  plotVersion++;membershipDirty=true;lastState='';reviewFingerprint='';
  $('plots').replaceChildren();$('ticks').replaceChildren();
  $('list').hidden=marks.length===0;
  $('plotCount').textContent=marks.length+(marks.length===1?' plot':' plots');
  const plan=boundaryPlan();
  $('markLabel').textContent=plan.title;
  $('mark').setAttribute('aria-label',plan.title);
  $('mark').title=plan.title+' (B)';
  $('mark').classList.toggle('ending',plan.edge==='end');
  $('undo').disabled=!marks.length;
  $('undo').title=marks.length?'Undo '+(openPlot()?'start':'end')+' of '+marks.at(-1).name:'Undo last boundary';
  $('export').disabled=!marks.length;
  for(const m of marks){
    m.includesFinalFrame=m.end===lengthSec;
    const tr=document.createElement('tr');
    m.tr=tr;
    const name=document.createElement('button');
    name.className='name';name.textContent=m.name;name.title='Rename '+m.name;
    name.onclick=()=>{
      stop();renameTarget=m;
      $('plotName').setCustomValidity('');
      $('plotName').value=m.name;$('rename').showModal();$('plotName').select();
    };
    tr.insertCell().append(name);
    for(const key of ['t','end']){
      const td=tr.insertCell();
      if(m[key]==null){td.textContent='Open';td.className='openEnd';continue;}
      const edit=document.createElement('button'),time=edgeTime(m[key]);
      edit.className='editBoundary';
      edit.textContent=time;
      edit.title=boundaryPlan(m,key).title+' at '+time;
      edit.setAttribute('aria-label',edit.title);
      edit.onclick=()=>openBoundary(m,key);
      td.append(edit);
      const tick=document.createElement('b');
      tick.className=key==='end'?'endTick':'startTick';
      tick.style.left=m[key]/lengthSec*100+'%';
      $('ticks').append(tick);
    }
    tr.insertCell();$('plots').append(tr);
  }
}

// A separate decoder lets the user examine footage ahead of the count without
// changing the tracker, playback position or the IDs stored for earlier frames.
const boundaryDialog = $('boundaryEditor');
const preview = $('boundaryPreview');
const previewContext = preview.getContext('2d');
let editor = null;

function openBoundary(existing=null, edge=null) {
  if (!tracker || !screenFrame || loading || boundaryDialog.open || editor) return;
  stop();
  const edit=boundaryPlan(existing,edge);
  const origin=existing?existing[edit.edge]:now>=lengthSec-.0001?lengthSec:Math.floor((now+1e-8)*100)/100;
  const frame = $('boundaryFrame');
  const across = config.axis === 'h';
  frame.classList.toggle('across', across);
  const scale = demo ? 1 : Math.min(1, 1250 / Math.max(input.width, input.height));
  preview.width = Math.round(input.width * scale);
  preview.height = Math.round(input.height * scale);
  frame.style.width = 'min(100%, ' + (50 * preview.width / preview.height) + 'vh)';
  preview.style.width = '100%';
  const source = document.createElement('canvas');
  source.width = preview.width;
  source.height = preview.height;
  const small = document.createElement('canvas');
  const factor = Math.min(1, 480 / Math.max(source.width, source.height));
  small.width = Math.round(source.width * factor);
  small.height = Math.round(source.height * factor);
  const state = editor = {
    edit, origin, time: origin, across, searching: false, ready: false,
    source, src: source.getContext('2d'), small, sample: small.getContext('2d', {willReadFrequently:true}),
    token: 0, video: null, abort: null
  };
  $('boundaryTitle').textContent = edit.title;
  $('boundaryIntro').textContent='Click where '+edit.name+(edit.edge==='t'?' begins':' ends')+' in the preview. Check that the yellow line crosses that edge before saving.';
  $('commitBoundary').textContent=edit.edge==='t'?'Save start':'Save end';
  $('boundarySeek').min = Math.max(0, origin - 5);
  $('boundarySeek').max = Math.min(lengthSec, origin + 5);
  $('locating').hidden = true;
  $('pickedLine').hidden = true;
  $('boundaryFeedback').className = '';
  $('boundaryFeedback').textContent = 'Preparing preview…';
  if (!demo) {
    const v = state.video = document.createElement('video');
    v.muted = v.playsInline = true;
    v.preload = 'auto';
    v.src = videoURL;
  }
  previewContext.drawImage(input, 0, 0, preview.width, preview.height);
  boundaryDialog.showModal();
  boundaryDialog.scrollTop = 0;
  showBoundary(origin);
}
function closeBoundary() {
  if (!editor) return;
  const state = editor;
  editor = null;
  state.abort?.();
  if (state.video) {
    state.video.removeAttribute('src');
    state.video.load();
  }
}
boundaryDialog.addEventListener('close', () => {
  if (!boundaryDialog.open) closeBoundary();
});

// Cancel superseded seeks so rapid slider movements cannot display older frames.
function waitOnVideo(state, event, start) {
  const v = state.video;
  return new Promise((resolve, reject) => {
    const finish = (ok) => {
      clearTimeout(timer);
      v.removeEventListener(event, success);
      v.removeEventListener('error', fail);
      state.abort = null;
      if (ok) resolve();
      else reject(new Error('Preview unavailable'));
    };
    const success = () => finish(true);
    const fail = () => finish(false);
    const timer = setTimeout(fail, 8500);
    v.addEventListener(event, success);
    v.addEventListener('error', fail);
    state.abort = fail;
    if (start) start();
  });
}

async function boundaryFrameAt(state, time, token) {
  const stillCurrent = () => (state === editor || state === areaDraft || state === lightDraft || state === photoDraft) && state.token === token;
  if (!stillCurrent()) throw new Error('Cancelled');
  if (demo) {
    field.render(state.src, time);
  } else {
    const v = state.video;
    if (v.readyState < 1) await waitOnVideo(state, 'loadedmetadata');
    if (!stillCurrent()) throw new Error('Cancelled');
    const t = Math.min(time, Math.max(0, lengthSec - .001));
    if (v.seeking || Math.abs(v.currentTime - t) > .0001) {
      await waitOnVideo(state, 'seeked', () => { v.currentTime = t; });
    } else if (v.readyState < 2) {
      await waitOnVideo(state, 'loadeddata');
    }
    if (!stillCurrent()) throw new Error('Cancelled');
    state.src.drawImage(v, 0, 0, state.source.width, state.source.height);
  }
  return state.source;
}

function boundaryControls(state) {
  const t = state.time;
  const slider = $('boundarySeek');
  if (t < +slider.min || t > +slider.max) {
    slider.min = Math.max(0, t - 5);
    slider.max = Math.min(lengthSec, t + 5);
  }
  slider.value = t;
  slider.disabled = state.searching;
  $('rangeFrom').textContent = Boundary.formatTime(+slider.min);
  $('rangeTo').textContent = Boundary.formatTime(+slider.max);
  $('boundaryStamp').textContent = edgeTime(t);
  $('earlier').disabled = state.searching || t <= 0;
  $('later').disabled = state.searching || t >= lengthSec;
  $('commitBoundary').disabled = !state.ready || state.searching || !!Boundary.checkTime(t, lengthSec, marks, state.edit);
}

function boundaryHint(message, warning = false) {
  $('boundaryFeedback').textContent = message;
  $('boundaryFeedback').className = warning ? 'warn' : '';
}

async function showBoundary(time, message, warning = false) {
  const state = editor;
  if (!state) return;
  const token = ++state.token;
  state.abort?.();
  state.searching = false;
  state.ready = false;
  state.time = V.clip(time, 0, lengthSec);
  $('pickedLine').hidden = $('locating').hidden = true;
  boundaryControls(state);
  try {
    const image = await boundaryFrameAt(state, state.time, token);
    if (state !== editor || token !== state.token) return;
    previewContext.drawImage(image, 0, 0);
    if(config.band<100) paintRowMask(previewContext,V.rowArea(preview.width,preview.height,config.axis,...edges),preview.width,preview.height,1.5);
    state.ready = true;
    const error = Boundary.checkTime(state.time, lengthSec, marks, state.edit);
    boundaryHint(error || message || 'Use the slider or arrow keys to move the plot edge under the line.', !!error || warning);
    boundaryControls(state);
  } catch {
    if (state === editor && token === state.token) {
      boundaryHint('Could not read this frame. Move the slider to another time or try again.', true);
    }
  }
}

async function centerGap(event) {
  const state = editor;
  if (!state || state.searching || !state.ready) return;
  const rect = preview.getBoundingClientRect();
  const position = state.across ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height;
  const token = ++state.token;
  const picked = $('pickedLine');
  picked.style.top = state.across ? '' : (position * 100) + '%';
  picked.style.left = state.across ? (position * 100) + '%' : '';
  picked.hidden = $('locating').hidden = false;
  state.searching = true;
  boundaryHint('Following the selected edge across nearby frames…');
  boundaryControls(state);
  let result = null;
  try {
    result = await Boundary.locate({
      start:state.time, position, axis:config.axis, length:lengthSec, motion:V.shift,
      read: async t => {
        const image = await boundaryFrameAt(state, t, token);
        const {width, height} = state.small;
        state.sample.drawImage(image, 0, 0, width, height);
        return V.pyramid(state.sample.getImageData(0, 0, width, height).data, width, height);
      }
    });
  } catch {
    // If the source cannot be sampled, manual scrubbing still works.
  }
  if (state !== editor || token !== state.token) return;
  if (result === null) {
    showBoundary(state.time, 'Could not follow the edge. Move it to the yellow line with the slider or 0.1 s buttons.', true);
  } else {
    showBoundary(Math.round(result * 100) / 100, 'Check the yellow line. Fine-tune if needed, then save.');
  }
}

function saveBoundary() {
  const state = editor;
  if (!state || state.searching || !state.ready) return;
  const time = state.time;
  const error = Boundary.checkTime(time, lengthSec, marks, state.edit);
  if (error) return boundaryHint(error, true);
  const e=state.edit;
  const target=e.target || {name:e.name,t:time,end:null};
  target[e.edge]=time;
  if(!e.target)marks.push(target);
  closeBoundary();
  boundaryDialog.close();
  makeList();
  draw();
  revealPlot(target);
  notice(target.name+(e.edge==='t'?' starts at ':' ends at ')+edgeTime(time)+'. Press Play to continue.',2700);
}

$('mark').onclick = () => openBoundary();
$('boundaryFrame').onclick = centerGap;
$('earlier').onclick = () => showBoundary(editor.time - .1);
$('later').onclick = () => showBoundary(editor.time + .1);
$('boundarySeek').oninput = e => showBoundary(Number(e.target.value));
$('returnTime').onclick = () => showBoundary(editor.origin);
$('commitBoundary').onclick = saveBoundary;
boundaryDialog.addEventListener('keydown', e => {
  if (!editor || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    if (!editor.searching) showBoundary(editor.time + (e.key === 'ArrowLeft' ? -.1 : .1));
  }
});
$('undo').onclick=()=>{
  if(!marks.length||loading||editor)return;
  stop();
  const last=marks.at(-1),removeStart=last.end==null;
  if(removeStart)marks.pop();else last.end=null;
  makeList();draw();revealPlot(marks.at(-1));
  notice('Removed the '+(removeStart?'start':'end')+' of '+last.name+'.',2300);
};
$('renameForm').onsubmit = (e)=>{
  e.preventDefault();
  const name = $('plotName').value.trim();
  if (!name || marks.some((m)=>m !== renameTarget && m.name === name)) {
    $('plotName').setCustomValidity('Use a different name for each plot.');
    $('plotName').reportValidity();
    return;
  }
  renameTarget.name = name;
  $('rename').close();
  makeList();
  draw();
};
$('plotName').oninput = ()=>$('plotName').setCustomValidity('');

function correct(e) {
  if (!tracker) return;
  if (!playing && shown) {
    const r = canvas.getBoundingClientRect(), k = Math.min(r.width / canvas.width, r.height / canvas.height);
    const x = (e.clientX - r.left - (r.width - canvas.width * k) / 2) / k, y = (e.clientY - r.top - (r.height - canvas.height * k) / 2) / k;
    let best = null, dist = Infinity;
    for (const [id, u, v, w, h] of plotDraw(screenFrame,V.plotFor(now,marks),now)){
      const d = Math.hypot(x - u, y - v);
      if (d < dist && Math.abs(u - x) < Math.max(13 / k, w / 2 + 5 / k) && Math.abs(v - y) < Math.max(13 / k, h / 2 + 5 / k)) {
        best = id;
        dist = d;
      }
    }
    if (best) {
      const a = byId(best);
      setExcluded(a,!a.skip);
      notice((a.skip ? 'Excluded' : 'Restored') + ' flower ID ' + best + ' across this video.', 2400);
      return;
    }
  }
  toggle();
}
$('screen').onclick = correct;
$('toggle').onclick = toggle;
$('replay').onclick = ()=>seekTo(0);
$('boxes').onclick = ()=>{
  shown = !shown;
  icon('boxes', shown ? 'eye' : 'hide');
  $('boxes').setAttribute('aria-pressed', String(shown));
  draw();
};
$('seek').oninput = (e)=>seekTo(+e.target.value);
// Keep plot controls reachable even in a browser that restricts native fullscreen.
function syncExpanded(){
  const player=$('player'),expanded=!!document.fullscreenElement||player.classList.contains('expanded');
  document.body.classList.toggle('widePlayback',player.classList.contains('expanded'));
  const parent=expanded?player:document.querySelector('main');
  if($('message').parentNode!==parent)parent.append($('message'));
  $('expand').title=expanded?'Exit full screen':'Full screen';
  $('expand').setAttribute('aria-label',$('expand').title);
  $('expand').setAttribute('aria-pressed',String(expanded));
  requestAnimationFrame(draw);
}
function stopExpanded(){
  $('player').classList.remove('expanded');
  syncExpanded();
}
$('expand').onclick=async()=>{
  const player=$('player');
  if(player.classList.contains('expanded')){stopExpanded();return;}
  if(document.fullscreenElement){
    try {await document.exitFullscreen();} catch {notice('Press Escape to exit full screen.');}
    return;
  }
  if(document.fullscreenEnabled && player.requestFullscreen){
    try {await player.requestFullscreen();return;}catch{}
  }
  player.classList.add('expanded');syncExpanded();
};
document.addEventListener('fullscreenchange',syncExpanded);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('player').classList.contains('expanded')&&!document.querySelector('dialog[open]')){
    e.preventDefault();stopExpanded();
  }
});
$('speed').onclick = ()=>{
  const rates = [
    .25,
    .5,
    1,
    1.5,
    2
  ];
  speed = rates[(rates.indexOf(speed) + 1) % rates.length];
  $('speed').textContent = speed + '×';
  vid.playbackRate = speed;
};
$('browse').onclick = $('drop').onclick = ()=>$('file').click();
$('file').onchange = (e)=>{
  loadFile(e.target.files[0]);
  e.target.value = '';
};
$('example').onclick = ()=>change(initDemo);
document.addEventListener('dragover', (e)=>{
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault();
    $('drag').hidden = false;
  }
});
document.addEventListener('dragleave', (e)=>{
  if (!e.relatedTarget) $('drag').hidden = true;
});
document.addEventListener('drop', (e)=>{
  e.preventDefault();
  $('drag').hidden = true;
  if (document.querySelector('dialog[open]')) return;
  if (e.dataTransfer.files.length !== 1) return notice('Please open one video at a time.');
  loadFile(e.dataTransfer.files[0]);
});
document.addEventListener('keydown', (e)=>{
  if (!active || !tracker || editor || document.querySelector('dialog[open]') || e.altKey || e.ctrlKey || e.metaKey || e.target.matches('input[type=text],select,textarea')) return;
  if (e.code === 'Space' && !(e.target.matches('button') && e.target.matches(':focus-visible'))) {
    e.preventDefault();
    if (!e.repeat) toggle();
  }
  if (e.code === 'KeyB' && !e.repeat) openBoundary();
  if (e.code === 'KeyT' && !e.repeat && !loading) openTracking();
  if (e.code === 'KeyG' && !e.repeat && !loading && plotRows.length) openGallery();
  if (e.code === 'KeyL' && !e.repeat && !loading) openLighting();
  if (e.code === 'KeyR' && !e.repeat && !loading) openRowArea();
});
document.addEventListener('visibilitychange', ()=>{
  if (document.hidden && playing) {
    stop();
    notice('Paused while the tab was hidden to avoid skipping flowers.');
  }
});
window.addEventListener('resize', ()=>{
  if (tracker) draw();
});
document.querySelectorAll('button.close').forEach((b)=>b.onclick = ()=>b.closest('dialog').close());
$('how').onclick = ()=>{
  stop();
  $('guideBox').showModal();
};

let recenterBand = false;
$('band').addEventListener('input',()=>{recenterBand=true;});
function fillSetting(s) {
  recenterBand = false;
  for (const [key, value] of Object.entries(s)){
    if (typeof value === 'boolean') $(key).checked = value;
    else $(key).value = value;
  }
  sliders();
}

function sliders() {
  $('senseVal').textContent = $('sensitivity').value + '%';
  $('minVal').textContent = (+$('min').value / 10).toFixed(1) + '% of width';
  $('maxVal').textContent = (+$('max').value / 10).toFixed(1) + '% of width';
  $('bandVal').textContent = $('band').value + '%';
  $('bandHint').textContent = recenterBand ? 'This slider centers the row. Choose Row area to move each edge separately.' : 'Use Row area to move each edge separately. Changing this slider centers the row.';
}
$('form').oninput = sliders;
$('settings').onclick = ()=>{
  if (!tracker) return;
  stop();
  fillSetting(config);
  $('options').showModal();
};
$('reset').onclick = ()=>fillSetting(defaults);
$('form').onsubmit = (e)=>{
  e.preventDefault();
  const next = {};
  for (const [k, v] of Object.entries(defaults))next[k] = typeof v === 'number' ? Number($(k).value) : typeof v === 'boolean' ? $(k).checked : $(k).value.trim();
  $('options').close();
  const priorEdge=edges[0];
  if (next.band !== config.band || recenterBand) {
    const inset = (100 - next.band) / 2;
    edges = [inset,100-inset];
  }
  const restart = (recenterBand && priorEdge !== edges[0]) || Object.keys(next).some((k)=>k !== 'line' && next[k] !== config[k]);
  config = next;
  if (!restart) {
    draw();
    return;
  }
  ++gen;
  awaiting = false;
  stop();
  if (demo) startSample();
  else startMovie();
};

function download(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url), 45000);
}

function stem() {
  return $('rowName').value.trim().replace(/[^\w. -]/g, '_').slice(0, 85) || 'Row';
}
$('export').onclick = ()=>{
  stop();
  if (!tracker) return;
  syncMembership();
  const s=V.summarize(plotRows,marks,now);
  const available=marks.filter(m=>m.t<=now+1e-7);
  if(!available.length)return notice('Move to a marked plot before exporting.');
  const last=available.at(-1),open=last.end==null;
  const incomplete=open||now+1e-7<last.end||available.length<marks.length;
  $('exportNote').textContent=(demo?'Simulated flight. ':'')+s.sum+' flowers ('+s.rows.length+' detected IDs, '+s.ignored+' excluded, '+s.extra+' added) through '+edgeTime(now)+'. Only marked plots are included.';
  $('exportWarning').hidden=!incomplete;
  $('exportWarning').textContent=open?last.name+' has no end yet. Save its end for a complete count.':
    'The playhead is before the last saved boundary. Play through it for all marked plots.';
  $('download').textContent=incomplete?'Download partial CSV':'Download CSV';
  $('saveBox').showModal();
};
$('download').onclick = ()=>{
  const row = $('rowName').value.trim() || 'Row', mode = $('mode').value, s = V.summarize(plotRows,marks,now);
  const data = [
    [
      'record',
      'row',
      'source',
      'detector',
      'through_s',
      'complete',
      'plot',
      'plot_start_s',
      'plot_count',
      'flower_id',
      'first_s',
      'nearest_center_s',
      'last_s',
      'status',
      'motion_warnings',
      'row_total'
    ]
  ];
  const common = [
    row,
    fileLabel,
    'yellow-filter',
    now.toFixed(3),
    now >= lengthSec - .005 && !openPlot() ? 'yes' : 'no'
  ];
  if (mode === 'frames') {
    data.length = 0;
    data.push([
      'row',
      'video',
      'time_s',
      'id',
      'x_center',
      'y_center',
      'width',
      'height',
      'analysis_w',
      'analysis_h',
      'excluded',
      'plot',
      'running_total'
    ]);
    let cursor = 0, total = 0;
    const chronological=[...s.rows].sort((a,b)=>a.confirmed-b.confirmed);
    for (const f of historyRows){
      if (f.t > now + .0001) break;
      const owner=V.plotFor(f.t,marks);
      if(owner<0)continue;
      while(cursor<chronological.length && chronological[cursor].confirmed<=f.t+1e-7){
        total+=V.flowersFor(chronological[cursor++]);
      }
      for (const [id,x,y,w,h] of plotDraw(f,owner,f.t)){
        const a=byId(id);
        data.push([
          row,
          fileLabel,
          f.t.toFixed(3),
          id,
          x,
          y,
          w,
          h,
          input.width,
          input.height,
          a.skip,
          marks[V.plotFor(a.center, marks)].name,
          total
        ]);
      }
    }
  }
  if (mode === 'summary' || mode === 'both') marks.forEach((m, i)=>{
    if (m.t <= now+1e-7) data.push([
      'plot',
      ...common,
      m.name,
      m.t.toFixed(3),
      s.counts[i],
      '',
      '',
      '',
      '',
      '',
      tracker.fails,
      s.sum
    ]);
  });
  if (mode === 'both' || mode === 'details') for (const a of s.rows){
    const m = marks[V.plotFor(a.center, marks)];
    data.push([
      'flower',
      ...common,
      m.name,
      m.t.toFixed(3),
      '',
      a.id,
      a.first.toFixed(3),
      a.center.toFixed(3),
      Math.min(now, a.last).toFixed(3),
      a.skip ? 'excluded' : 'counted',
      '',
      ''
    ]);
  }
  if (mode !== 'frames') {
    data[0].push('sensitivity', 'min_per_mille', 'max_per_mille', 'row_axis', 'band_pct', 'sampling', 'analysis_w', 'analysis_h');
    const settings = [
      config.sensitivity,
      config.min,
      config.max,
      config.axis,
      config.band,
      demo ? 'sample-12fps' : config.fixed ? 'fixed-10fps' : 'live',
      input.width,
      input.height
    ];
    for(let i = 1; i < data.length; i++)data[i].push(...settings);
  }
  // Append coordinates to every export, retaining legacy columns in their original order.
  const bounds = region();
  data[0].push('roi_axis','roi_start_pct','roi_end_pct','roi_x0_px','roi_y0_px','roi_x1_px_exclusive','roi_y1_px_exclusive');
  const roiData=[config.axis,...edges.map(p=>+p.toFixed(2)),bounds.x,bounds.y,bounds.x+bounds.w,bounds.y+bounds.h];
  for(let i=1;i<data.length;i++)data[i].push(...roiData);
  // Preserve existing column order and distinguish first sighting from ID assignment.
  const frameRows=mode==='frames';
  const idIndex=frameRows?3:9;
  data[0].push('tracking_mode','count_zone_pct','id_assigned_s','id_x_px','id_y_px','brightness_pct','contrast_pct');
  if(frameRows)data[0].push('plot_start_s');
  data[0].push('plot_end_s','plot_status');
  const names=new Map(marks.map(m=>[m.name,m]));
  // Per-ID contributions are additive across frames and never mixed with summary rows.
  const credited=new Set(),indices=new Map(marks.map((m,i)=>[m,i]));
  if(!frameRows && (mode==='summary'||mode==='both'))
    data[0].push('plot_detected_ids','plot_excluded_ids','plot_extra_flowers','row_extra_flowers');
  if(mode!=='summary')data[0].push('flowers_per_id','extra_flowers','flowers_counted');
  for(let i=1;i<data.length;i++){
    const id=+data[i][idIndex], item=id?byId(id):null;
    const m=names.get(data[i][frameRows?11:6]);
    data[i].push(useOriginal?'original':'center',useOriginal?100:zonePct,
      item?item.confirmed.toFixed(3):'',item?.confirmedX??'',item?.confirmedY??'',liveLight.brightness,liveLight.contrast);
    if(frameRows)data[i].push(m.t.toFixed(3));
    data[i].push(m.end==null?'':m.end.toFixed(3),m.end==null?'open':now+1e-7<m.end?'partial':'closed');
    if(mode==='summary'||mode==='both'){
      const j=indices.get(m);
      if(item)data[i].push('','','','');
      else data[i].push(s.detected[j],s.omitted[j],s.additions[j],s.extra);
    }
    if(mode!=='summary'){
      if(!item){data[i].push('','','');continue;}
      const value=credited.has(id)?0:V.flowersFor(item);
      data[i].push(1+V.extraOn(item),Math.max(0,value-1),value);
      credited.add(id);
    }
  }
  const csv = data.map((r)=>r.map((v)=>{
      let a = String(v);
      if (!Number.isFinite(v) && /^[\s]*[=+@-]/.test(a)) a = "'" + a;
      return '"' + a.replaceAll('"', '""') + '"';
    }).join(',')).join('\r\n');
  download(new Blob([
    '\ufeff' + csv
  ], {
    type: 'text/csv;charset=utf-8'
  }), stem() + (mode === 'frames' ? '-boxes.csv' : '-flowers.csv'));
  $('saveBox').close();
};

function finishClip() {
  if (!recording) return;
  const rec = recording;
  recording = null;
  clearInterval(rec.watch);
  if (rec.state !== 'inactive') rec.stop();
  $('clip').lastChild.textContent = 'Save 15-second clip';
  $('speed').disabled = false;
}
$('clip').onclick = async ()=>{
  if (recording) {
    stop();
    return;
  }
  if (!tracker || demo) return;
  stop();
  if (now >= lengthSec - .1) {
    notice('Rewind to where the clip should start.');
    return;
  }
  try {
    const fmt = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
      'video/mp4'
    ].find((m)=>MediaRecorder.isTypeSupported(m));
    if (!fmt) throw Error();
    const stream = input.captureStream(config.fixed ? 10 : 24), rec = new MediaRecorder(stream, {
      mimeType: fmt,
      videoBitsPerSecond: 4400000
    });
    const start = now, chunks = [], name = stem() + '-' + Math.floor(start) + 's.' + (fmt.startsWith('video/mp4') ? 'mp4' : 'webm');
    rec.ondataavailable = (e)=>{
      if (e.data.size) chunks.push(e.data);
    };
    rec.onstop = ()=>{
      stream.getTracks().forEach((t)=>t.stop());
      if (chunks.length) download(new Blob(chunks, {
        type: fmt
      }), name);
      else notice('No clip was recorded. Try a longer section.');
    };
    rec.start();
    recording = rec;
    speed = 1;
    $('speed').textContent = '1×';
    $('speed').disabled = true;
    $('clip').lastChild.textContent = 'Stop and save clip';
    rec.watch = setInterval(()=>{
      if (now - start >= 14.99) stop();
    }, 80);
    notice('Saving a silent preview at analysis resolution. Keep this tab visible.', 5000);
    play();
  } catch  {
    finishClip();
    notice('Clip recording is unavailable here. Try Chrome or Edge.');
  }
};
// Fixed sampling reads one frame per 100 ms of footage, independent of wall time.
// No frame or file is transmitted. Replaying a scanned section reuses its IDs.
function jump(t) {
  if (Math.abs(t - vid.currentTime) < .0001 && !vid.seeking) return Promise.resolve();
  return new Promise((ok, no)=>{
    const success = ()=>{
      clearTimeout(tmo);
      ok();
    };
    const tmo = setTimeout(()=>{
      vid.removeEventListener('seeked', success);
      no(Error('Could not seek in this video.'));
    }, 15000);
    vid.addEventListener('seeked', success, {
      once: true
    });
    vid.currentTime = t;
  });
}

async function scanFixed() {
  if (streaming) return;
  streaming = true;
  const id = gen;
  try {
    while(playing && !demo && id === gen){
      const wall = performance.now();
      const dt = .1;
      const reviewing = now < progress() - .0001;
      const t = reviewing ? Math.min(now + dt, progress()) : Math.min(lengthSec, historyRows.length * dt);
      const previousFrame = nearest(t);
      awaiting = true;
      const requested = (reviewing ? previousFrame.t : t) + .001;
      await jump(Math.min(requested, Math.max(0, lengthSec - .001)));
      if (id !== gen || demo || !playing) break;
      raw();
      screenFrame = reviewing ? previousFrame : analyze(t, cc.getImageData(0, 0, input.width, input.height).data);
      now = t;
      awaiting = false;
      if (t >= lengthSec - .001) {
        didEnd = true;
        now = lengthSec;
        stop();
      }
      draw();
      if (!playing) break;
      const remaining = 1000 * dt / speed - (performance.now() - wall);
      await new Promise((resolve)=>setTimeout(resolve, Math.max(0, remaining)));
    }
  } catch (error) {
    if (id === gen) {
      stop();
      notice(error.message + ' Try turning off fixed sampling in Settings.', 11000);
    }
  } finally{
    awaiting = false;
    streaming = false;
    if (id !== gen && playing && !demo && config.fixed) scanFixed();
  }
}
;
'use strict';
// Editing a row never advances the tracker. Draft coordinates are measured
// against the underlying image, with no browser chrome or letterboxing.
const areaBox = $('rowEditor'), strip = $('stripFrame'), still = $('rowPreview');
const stillCtx = still.getContext('2d');
const guides = [$('guideA'),$('guideB')], numbers = [$('edgeA'),$('edgeB')];
let areaDraft = null, guideDrag = null;
const tidy = n=>Math.round(n*100)/100;
const percent = n=>tidy(n)+'%';

function updateAreaLabel(){
  const narrow = config.band<100;
  $('rowArea').classList.toggle('limited',narrow);
  $('modelName').textContent = narrow
    ? 'Row area · '+percent(edges[0])+' – '+percent(edges[1])+(config.axis==='v'?' from left':' from top')
    : 'Yellow flower filter';
}
function paintRowMask(context,a,w,h,scale){
  context.save();
  context.fillStyle='rgba(5,24,19,.64)';
  const vert = a.w<w;
  if(vert){
    context.fillRect(0,0,a.x,h);
    context.fillRect(a.x+a.w,0,w-a.x-a.w,h);
  } else {
    context.fillRect(0,0,w,a.y);
    context.fillRect(0,a.y+a.h,w,h-a.y-a.h);
  }
  context.beginPath();
  for(const edge of vert?[a.x,a.x+a.w]:[a.y,a.y+a.h]){
    if(vert){context.moveTo(edge,0);context.lineTo(edge,h);}
    else {context.moveTo(0,edge);context.lineTo(w,edge);}
  }
  context.lineWidth=scale*2.9;context.strokeStyle='rgba(6,42,33,.76)';context.stroke();
  context.lineWidth=scale*1.45;context.strokeStyle='#acffea';context.stroke();
  context.restore();
}
function areaChanged(s){
  return s.axis!==config.axis || s.pair.some((v,i)=>Math.abs(v-edges[i])>.001);
}
function renderAreaFrame(){
  const s=areaDraft;
  if(!s || s.pending)return;
  stillCtx.drawImage(s.source,0,0);
  const w=still.width,h=still.height;
  const area=V.rowArea(w,h,s.axis,...s.pair);
  const found=V.flowersInRow(s.pixels,w,h,area,config);
  const k=Math.max(1,w/Math.max(300,still.clientWidth));
  for(const p of found){
    const bw=Math.max(p.w+5*k,11*k),bh=Math.max(p.h+5*k,11*k);
    const x=p.x-bw/2,y=p.y-bh/2;
    stillCtx.strokeStyle='#1a3026ce';stillCtx.lineWidth=3.2*k;stillCtx.strokeRect(x,y,bw,bh);
    stillCtx.strokeStyle='#ffea48';stillCtx.lineWidth=1.8*k;stillCtx.strokeRect(x,y,bw,bh);
  }
  $('rowCandidates').textContent=found.length+' possible flower'+(found.length===1?'':'s')+' in this frame';
}
function updateGuides(){
  const s=areaDraft;
  if(!s)return;
  const [lo,hi]=s.pair,v=s.axis==='v';
  strip.classList.toggle('horizontal',!v);
  strip.style.setProperty('--start',percent(lo));
  strip.style.setProperty('--end',percent(hi));
  const smallSpan=hi-lo<15;
  strip.classList.toggle('narrow',smallSpan);
  for(let i=0;i<2;i++){
    const g=guides[i], p=s.pair[i],label=(v?['Left','Right']:['Top','Bottom'])[i];
    const min=i?tidy(lo+5):0, max=i?100:tidy(hi-5);
    $('label'+(i?'B':'A')).textContent=label;
    numbers[i].value=p;numbers[i].min=min;numbers[i].max=max;
    g.setAttribute('aria-label',label+' edge');
    g.setAttribute('aria-orientation',v?'horizontal':'vertical');
    g.setAttribute('aria-valuemin',min);g.setAttribute('aria-valuemax',max);
    g.setAttribute('aria-valuenow',p);
    g.setAttribute('aria-valuetext',percent(p)+(v?' from left':' from top'));
    g.style.setProperty('--pos',percent(p));
    g.classList.toggle('rimLow',p<7);g.classList.toggle('rimHigh',p>93);
  }
  $('rowAxis').value=s.axis;
  $('rowWidth').textContent=percent(hi-lo)+' of frame '+(v?'width':'height');
  const reset=areaChanged(s)&&(progress()>.001 || tracker.rows.some(a=>a.skip));
  $('roiWarning').hidden=!reset;
  $('useRow').textContent=reset?'Apply & restart':'Apply area';
  $('wholeRow').setAttribute('aria-pressed',String(lo===0 && hi===100));
  $('centerRow').setAttribute('aria-pressed',String(lo===20 && hi===80));
  clearTimeout(s.paintTimer);
  if(!s.pending){
    stillCtx.drawImage(s.source,0,0);
    $('rowCandidates').textContent='Checking frame…';
    s.paintTimer=setTimeout(renderAreaFrame,70);
  }
}
function adjustGuide(i,n){
  if(!areaDraft||!Number.isFinite(n))return;
  const p=areaDraft.pair;
  p[i]=tidy(V.clip(Math.round(n*10)/10,i?p[0]+5:0,i?100:p[1]-5));
  updateGuides();
}
function preset(start,end){
  areaDraft.pair=[start,end];
  updateGuides();
}
function moveGuide(e){
  if(!areaDraft||!guideDrag||guideDrag.pointer!==e.pointerId)return;
  const box=strip.getBoundingClientRect();
  const delta=areaDraft.axis==='v'?(e.clientX-guideDrag.x)/box.width:(e.clientY-guideDrag.y)/box.height;
  adjustGuide(guideDrag.i,guideDrag.original+delta*100);
}
guides.forEach((g,i)=>{
  g.onpointerdown=e=>{
    if(!areaDraft||guideDrag||e.button!==0)return;
    e.preventDefault();g.focus({preventScroll:true});g.setPointerCapture(e.pointerId);
    guideDrag={pointer:e.pointerId,i,x:e.clientX,y:e.clientY,original:areaDraft.pair[i]};
    g.classList.add('moving');
  };
  g.onpointermove=moveGuide;
  g.onlostpointercapture=g.onpointercancel=g.onpointerup=e=>{
    if(guideDrag?.pointer===e.pointerId){
      if(e.type==='pointerup')moveGuide(e);
      guideDrag=null;g.classList.remove('moving');
    }
  };
  g.onkeydown=e=>{
    if(!areaDraft)return;
    const k=e.key, step=e.shiftKey?1:.1;
    const delta={ArrowLeft:-step,ArrowRight:step,ArrowUp:-step,ArrowDown:step,PageUp:-5,PageDown:5};
    if(!(k in delta)&&k!=='Home'&&k!=='End')return;
    e.preventDefault();
    adjustGuide(i,k==='Home'?0:k==='End'?100:areaDraft.pair[i]+delta[k]);
  };
  const commit=()=>{
    if(!areaDraft)return;
    const n=numbers[i].valueAsNumber;
    if(!Number.isFinite(n)){numbers[i].value=areaDraft.pair[i];return;}
    adjustGuide(i,n);
  };
  numbers[i].onchange=commit;
  numbers[i].onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();numbers[i].blur();}};
});
$('wholeRow').onclick=()=>preset(0,100);
$('centerRow').onclick=()=>preset(20,80);
$('rowAxis').onchange=e=>{areaDraft.axis=e.target.value;updateGuides();};

async function scrubArea(){
  const s=areaDraft;if(!s)return;
  const token=++s.token;
  s.abort?.();clearTimeout(s.paintTimer);s.pending=true;
  $('rowBusy').hidden=false;
  $('rowCandidates').textContent='Loading preview…';
  const t=+$('rowSeek').value;
  $('rowStamp').textContent=Boundary.formatTime(t);
  try{
    if(!demo&&!s.video){
      const v=s.video=document.createElement('video');
      v.playsInline=v.muted=true;v.preload='auto';v.src=videoURL;
    }
    await boundaryFrameAt(s,t,token);
    if(s!==areaDraft||s.token!==token)return;
    s.time=t;
    s.pixels=lightForRow(s);
    s.pending=false;renderAreaFrame();
  }catch{
    if(s!==areaDraft||s.token!==token)return;
    $('rowSeek').value=s.time;
    $('rowStamp').textContent=Boundary.formatTime(s.time);
    s.pending=false;renderAreaFrame();
    $('rowCandidates').textContent='Could not seek. Showing the last preview.';
  }finally{
    if(s===areaDraft&&s.token===token)$('rowBusy').hidden=true;
  }
}
$('rowSeek').oninput=scrubArea;
function openRowArea(){
  if(!tracker||loading||areaDraft||!screenFrame||editor)return;
  stop();
  const w=input.width,h=input.height,source=document.createElement('canvas');
  still.width=source.width=w;still.height=source.height=h;
  const src=source.getContext('2d',{willReadFrequently:true});
  src.drawImage(input,0,0);
  // A centered preview on first use is a suggestion only, never a saved restriction.
  const proposed=!tracker.areaReviewed && config.band===100 && (demo||progress()===0);
  const s=areaDraft={source,src,axis:config.axis,pair:proposed?[20,80]:edges.slice(),
    token:0,time:demo||config.fixed?screenFrame.t:now,video:null,pending:false,
    pixels:lightForRow({src,source})};
  strip.style.width='min(100%, '+(50*w/h)+'vh)';
  $('rowSeek').max=lengthSec;$('rowSeek').value=s.time;
  $('rowStamp').textContent=Boundary.formatTime(s.time);
  $('rowDuration').textContent=Boundary.formatTime(lengthSec);
  $('rowBusy').hidden=true;
  updateGuides();
  areaBox.showModal();areaBox.scrollTop=0;
  clearTimeout(s.paintTimer);renderAreaFrame();
}
$('rowArea').onclick=openRowArea;
function closeArea(){
  if(!areaDraft)return;
  const s=areaDraft;
  areaDraft=null;guideDrag=null;
  guides.forEach(g=>g.classList.remove('moving'));
  clearTimeout(s.paintTimer);s.abort?.();
  if(s.video){s.video.removeAttribute('src');s.video.load();}
  still.width=still.height=1;
}
areaBox.addEventListener('close',()=>{if(!areaBox.open)closeArea();});
$('useRow').onclick=()=>{
  const s=areaDraft;
  if(!s)return;
  const changed=areaChanged(s);
  areaBox.close();closeArea();
  if(changed){
    stop();++gen;awaiting=false;
    edges=s.pair.slice();
    config={...config,axis:s.axis,band:tidy(edges[1]-edges[0])};
    if(demo)startSample();else startMovie();
    notice((config.band===100?'Full frame selected.':'Row area applied.')+' Press Play to count from the start.',3200);
  }
  tracker.areaReviewed=true;
};
;
'use strict';
// These controls affect only when a yellow detection becomes a counted ID.
// The ROI is always applied first. No permanent data is sent to the preview.
let zonePct=55, useOriginal=false, draftOriginal=false;
const trackOptions=$('trackOptions');
const zoneCanvas=$('zoneCanvas');
const guideVisible=$('showZones');
const paintZone=(c,w,h,a,zone,scale,preview=false)=>{
  const v=zone.vertical, lo=zone.low, hi=zone.high;
  c.save();
  c.beginPath();
  c.rect(a.x,a.y,a.w,a.h); c.clip();
  if(preview){
    c.fillStyle='rgba(3,23,18,.49)';
    if(v){c.fillRect(0,0,w,lo);c.fillRect(0,hi,w,h-hi);}
    else {c.fillRect(0,0,lo,h);c.fillRect(hi,0,w-hi,h);}
  }
  for(const pos of [lo,hi]){
    c.setLineDash([9*scale,6*scale]);
    c.beginPath();
    if(v){c.moveTo(a.x,pos);c.lineTo(a.x+a.w,pos);}
    else {c.moveTo(pos,a.y);c.lineTo(pos,a.y+a.h);}
    c.lineWidth=3.4*scale;c.strokeStyle='#09291fcc';c.stroke();
    c.lineWidth=1.65*scale;c.strokeStyle='#f2fff9';c.stroke();
    c.setLineDash([]);
    c.fillStyle='#f8fffb';
    const len=Math.min(12*scale,(v?a.w:a.h)/3);
    if(v){
      c.fillRect(a.x,pos-2*scale,len,4*scale);
      c.fillRect(a.x+a.w-len,pos-2*scale,len,4*scale);
    }else{
      c.fillRect(pos-2*scale,a.y,4*scale,len);
      c.fillRect(pos-2*scale,a.y+a.h-len,4*scale,len);
    }
  }
  c.restore();
};
function drawTrackingHints(c,f,area,scale){
  if(useOriginal)return;
  if(guideVisible.checked) paintZone(c,input.width,input.height,area,tracker.zone,scale);
  if(!shown||!f.pending?.length||V.plotFor(now,marks)<0)return;
  c.save();c.beginPath();c.rect(area.x,area.y,area.w,area.h);c.clip();
  c.setLineDash([4*scale,3*scale]);
  for(const [x,y,w,h] of f.pending){
    const bw=Math.max(12*scale,w+4*scale),bh=Math.max(12*scale,h+4*scale);
    c.lineWidth=3*scale;c.strokeStyle='#102b21bc';c.strokeRect(x-bw/2,y-bh/2,bw,bh);
    c.lineWidth=1.4*scale;c.strokeStyle='#ffffffed';c.strokeRect(x-bw/2,y-bh/2,bw,bh);
  }
  c.restore();
}
function updateTrackingBar(){
  $('trackText').textContent=useOriginal?'Original tracking':'Counting zone · '+zonePct+'%';
  $('guidesLabel').hidden=$('trackKey').hidden=useOriginal;
  $('legacyNote').hidden=!useOriginal;
  $('trackBtn').classList.toggle('on',!useOriginal);
}
function renderZone(){
  const w=input.width,h=input.height,c=zoneCanvas.getContext('2d');
  const a=region(),percent=+$('zoneWidth').value;
  const zone=V.countBand(w,h,config.axis,percent),v=zone.vertical;
  const scale=Math.max(.5,w/Math.max(230,zoneCanvas.clientWidth||540));
  showFrame(c);
  if(config.band<100)paintRowMask(c,a,w,h,scale);
  if(!draftOriginal)paintZone(c,w,h,a,zone,scale,true);
  $('legacyMethod').setAttribute('aria-pressed',String(draftOriginal));
  $('centerMethod').setAttribute('aria-pressed',String(!draftOriginal));
  $('zoneAdjust').hidden=draftOriginal;
  $('widthNow').textContent=percent+'%';
  const edge=(100-percent)/2;
  $('edgeFirst').textContent=(v?'Top ':'Left ')+edge+'%';
  $('midZone').textContent='Center '+percent+'%';
  $('edgeLast').textContent=(v?'Bottom ':'Right ')+edge+'%';
  $('trackHelp').textContent=draftOriginal?
    'The original tracker assigns an ID after repeated sightings anywhere in the selected row, including at the edges.':
    'A flower can receive a new ID only between the dashed lines. It keeps that ID as it moves past them.';
  $('edgeCaution').textContent=draftOriginal?
    'Use this mode to compare counts on the same video. A flower that reappears after a gap can receive another ID.':
    'Leave some extra footage at both ends of the row. Flowers that never reach the center zone are left out.';
  const different=useOriginal!==draftOriginal||(!draftOriginal&&zonePct!==percent);
  const reset=different&&(progress()>.001||tracker.rows.some(t=>t.skip));
  $('zoneRestart').hidden=!reset;
  $('zoneApply').textContent=reset?'Apply & restart':'Apply';
}
function openTracking(){
  if(!tracker||loading||!screenFrame||trackOptions.open||editor||areaDraft)return;
  stop();
  zoneCanvas.width=input.width;zoneCanvas.height=input.height;
  zoneCanvas.style.width='min(100%, '+(39*input.width/input.height)+'vh)';
  draftOriginal=useOriginal;
  $('zoneWidth').value=zonePct;
  trackOptions.showModal();trackOptions.scrollTop=0;renderZone();
}
$('trackBtn').onclick=openTracking;
$('zoneWidth').oninput=renderZone;
$('legacyMethod').onclick=()=>{draftOriginal=true;renderZone();};
$('centerMethod').onclick=()=>{draftOriginal=false;renderZone();};
$('zoneDefault').onclick=()=>{draftOriginal=false;$('zoneWidth').value=55;renderZone();};
guideVisible.onchange=()=>draw();
$('zoneApply').onclick=()=>{
  const percent=+$('zoneWidth').value;
  const restart=useOriginal!==draftOriginal||(!draftOriginal&&zonePct!==percent);
  trackOptions.close();
  if(!restart)return;
  stop();++gen;awaiting=false;
  useOriginal=draftOriginal;
  if(!useOriginal)zonePct=percent;
  if(demo)startSample();else startMovie();
  notice('Tracking updated. Press Play to count from the start.',2900);
};
trackOptions.addEventListener('close',()=>{
  if(!trackOptions.open)zoneCanvas.width=zoneCanvas.height=1;
});
;
'use strict';
// The live tracker always sees the original footage for motion and re-identification.
// Only the detector and corresponding display receive the transfer function.
const lightDialog=$('lightDialog'), beforeLight=$('lightBefore'), afterLight=$('lightAfter');
const beforeCtx=beforeLight.getContext('2d'),afterCtx=afterLight.getContext('2d');
const sunshine={brightness:-15,contrast:25};
let lightDraft=null, liveLight={brightness:0,contrast:0,table:null};
let filteredFrame=null, freshLight=false;
function signedLight(n){return (n>0?'+':'')+n+'%';}
function setLight(brightness,contrast){
  liveLight={brightness,contrast,table:Light.curve(brightness,contrast)};
  clearLightFrame();
  const active=!!liveLight.table;
  $('lighting').classList.toggle('lit',active);
  const detail='Brightness '+signedLight(brightness)+' · Contrast '+signedLight(contrast);
  $('lighting').title=active ? detail+' (L)' : 'Adjust brightness and contrast (L)';
  $('lightSummary').textContent=active?detail:'';
  $('lightSummary').hidden=!active;
}
function clearLightFrame(){
  filteredFrame=null;freshLight=false;
}
function frameForDetection(pixels){
  if(!liveLight.table)return pixels;
  if(!filteredFrame||filteredFrame.width!==input.width||filteredFrame.height!==input.height)
    filteredFrame=cc.createImageData(input.width,input.height);
  Light.mapPixels(pixels,liveLight.table,filteredFrame.data);
  freshLight=true;
  return filteredFrame.data;
}
function showFrame(c){
  if(!liveLight.table) {c.drawImage(input,0,0);return;}
  if(!freshLight)frameForDetection(cc.getImageData(0,0,input.width,input.height).data);
  c.putImageData(filteredFrame,0,0);
}
function lightForRow(s){
  const image=s.src.getImageData(0,0,s.source.width,s.source.height);
  if(!liveLight.table)return image.data;
  const lit=s.src.createImageData(image.width,image.height);
  Light.mapPixels(image.data,liveLight.table,lit.data);
  s.src.putImageData(lit,0,0);
  return lit.data;
}
function paintLight(c,image,boxes){
  const s=lightDraft, w=image.width,h=image.height;
  c.putImageData(image,0,0);
  const scale=Math.max(.45,w/Math.max(145,c.canvas.clientWidth)/(s.zoom?2.7:1));
  if(config.band<100)paintRowMask(c,s.area,w,h,scale);
  if(!$('lightBoxes').checked)return;
  for(const b of boxes){
    const bw=Math.max(b.w+scale*4,scale*10),bh=Math.max(b.h+scale*4,scale*10);
    for(const [color,width] of [['#102c21db',3.2],['#ffe04b',1.7]]){
      c.lineWidth=width*scale;c.strokeStyle=color;
      c.strokeRect(b.x-bw/2,b.y-bh/2,bw,bh);
    }
  }
}
function showLightPair(){
  const s=lightDraft;
  if(!s||s.pending||!s.before)return;
  paintLight(beforeCtx,s.before,s.found);
  paintLight(afterCtx,s.view,s.matches);
}
function countLabel(n){return n+' candidate'+(n===1?'':'s');}
function recalcLight(newFrame=false){
  const s=lightDraft;
  if(!s||s.pending)return;
  cancelAnimationFrame(s.paint);
  const w=s.source.width,h=s.source.height;
  if(newFrame){
    s.before=s.src.getImageData(0,0,w,h);
    s.found=V.flowersInRow(s.before.data,w,h,s.area,config);
    $('baseCount').textContent=countLabel(s.found.length);
  }
  const table=Light.curve(s.brightness,s.contrast);
  if(table){
    if(!s.after)s.after=s.src.createImageData(w,h);
    s.view=s.after;
    Light.mapPixels(s.before.data,table,s.view.data);
    s.matches=V.flowersInRow(s.view.data,w,h,s.area,config);
  }else{
    s.view=s.before;s.matches=s.found;
  }
  $('trialCount').textContent=countLabel(s.matches.length);
  showLightPair();
}
function updateLight(brightness,contrast,draw=true){
  const s=lightDraft;
  if(!s)return;
  s.brightness=brightness;s.contrast=contrast;
  $('brightness').value=brightness;$('contrast').value=contrast;
  $('brightAmount').textContent=signedLight(brightness);
  $('contrastAmount').textContent=signedLight(contrast);
  const sun=brightness===sunshine.brightness&&contrast===sunshine.contrast;
  $('sunPreset').setAttribute('aria-pressed',String(sun));
  s.changed=brightness!==liveLight.brightness||contrast!==liveLight.contrast;
  const restart=s.changed&&(progress()>.001||tracker.rows.some(a=>a.skip));
  $('lightChange').classList.toggle('warn',restart);
  $('lightChange').textContent=restart?
    'Restarts the count and clears manual corrections. Row area and plot markers stay in place.':
    'Applies to the entire video. Your original file stays unchanged.';
  $('applyLight').textContent=restart?'Apply & restart':'Apply lighting';
  if(draw&&!s.pending){
    cancelAnimationFrame(s.paint);
    s.paint=requestAnimationFrame(()=>{if(lightDraft===s)recalcLight();});
  }
}
function zoomLight(e){
  const s=lightDraft;if(!s||s.pending)return;
  const rect=e.currentTarget.getBoundingClientRect();
  const x=e.detail ? V.clip((e.clientX-rect.left)/rect.width,0,1) : .5;
  const y=e.detail ? V.clip((e.clientY-rect.top)/rect.height,0,1) : .5;
  s.zoom=!s.zoom;
  const z=2.7;
  for(const c of [beforeLight,afterLight]){
    const dx=V.clip(.5-z*x,1-z,0)*100,dy=V.clip(.5-z*y,1-z,0)*100;
    c.style.transform=s.zoom?'translate('+dx+'%,'+dy+'%) scale('+z+')':'';
    c.parentElement.setAttribute('aria-pressed',String(s.zoom));
  }
  $('lightZoomTip').textContent=s.zoom?'Click either view to zoom out. Counts cover the whole selected row.':'Click a flower to zoom both views.';
  showLightPair();
}
async function seekLight(){
  const s=lightDraft;if(!s)return;
  const token=++s.token;
  s.abort?.();cancelAnimationFrame(s.paint);
  s.pending=true;
  $('lightBusy').hidden=false;
  $('applyLight').disabled=true;
  const t=+$('lightSeek').value;
  $('lightStamp').textContent=Boundary.formatTime(t);
  try{
    if(!demo&&!s.video){
      const v=s.video=document.createElement('video');
      v.playsInline=v.muted=true;v.preload='auto';v.src=videoURL;
    }
    const sample=(!demo&&config.fixed)?t+.001:t;
    await boundaryFrameAt(s,sample,token);
    if(s!==lightDraft||s.token!==token)return;
    s.time=t;s.pending=false;
    $('lightNote').textContent=s.note;
    recalcLight(true);
  }catch{
    if(s!==lightDraft||s.token!==token)return;
    s.pending=false;
    $('lightSeek').value=s.time;
    $('lightStamp').textContent=Boundary.formatTime(s.time);
    $('lightNote').textContent='This frame could not be loaded. Showing the previous frame.';
    recalcLight();
  }finally{
    if(s===lightDraft&&s.token===token){
      $('lightBusy').hidden=true;$('applyLight').disabled=false;
    }
  }
}
function openLighting(){
  if(!active||!tracker||loading||lightDraft||!screenFrame||editor||areaDraft||document.querySelector('dialog[open]'))return;
  stop();
  const source=document.createElement('canvas');
  source.width=beforeLight.width=afterLight.width=input.width;
  source.height=beforeLight.height=afterLight.height=input.height;
  const src=source.getContext('2d',{willReadFrequently:true});
  src.drawImage(input,0,0);
  const s=lightDraft={source,src,token:0,time:demo||config.fixed?screenFrame.t:now,
    area:region(),zoom:false,pending:false,video:null,paint:0,
    note:'These are possible flowers in one frame. The video count requires repeated sightings.'};
  $('lightNote').textContent=s.note;
  $('lightSeek').max=lengthSec;$('lightSeek').value=s.time;
  $('lightStamp').textContent=Boundary.formatTime(s.time);
  $('lightEnd').textContent=Boundary.formatTime(lengthSec);
  $('lightBusy').hidden=true;$('applyLight').disabled=false;
  $('lightZoomTip').textContent='Click a flower to zoom both views.';
  for(const c of [beforeLight,afterLight]){
    c.style.transform='';
    c.parentElement.style.maxWidth=(41*input.width/input.height)+'vh';
    c.parentElement.setAttribute('aria-pressed','false');
  }
  updateLight(liveLight.brightness,liveLight.contrast,false);
  lightDialog.showModal();lightDialog.scrollTop=0;
  recalcLight(true);
}
function closeLighting(){
  const s=lightDraft;if(!s)return;
  lightDraft=null;cancelAnimationFrame(s.paint);s.abort?.();
  if(s.video){s.video.removeAttribute('src');s.video.load();}
  beforeLight.width=beforeLight.height=afterLight.width=afterLight.height=1;
}
$('lighting').onclick=openLighting;
$('sunPreset').onclick=()=>updateLight(sunshine.brightness,sunshine.contrast);
$('neutralLight').onclick=()=>updateLight(0,0);
$('brightness').oninput=$('contrast').oninput=()=>updateLight(+$('brightness').value,+$('contrast').value);
$('lightSeek').oninput=seekLight;
$('lightBoxes').onchange=showLightPair;
$('beforeStage').onclick=$('afterStage').onclick=zoomLight;
lightDialog.addEventListener('close',()=>{if(!lightDialog.open)closeLighting();});
$('applyLight').onclick=()=>{
  const s=lightDraft;if(!s||s.pending)return;
  lightDialog.close();closeLighting();
  if(!s.changed)return;
  stop();++gen;awaiting=false;
  const reviewed=tracker.areaReviewed;
  setLight(s.brightness,s.contrast);
  if(demo)startSample();else startMovie();
  tracker.areaReviewed=reviewed;
  notice('Lighting applied. Press Play to count from the start.',3000);
};

;
// The review library contains one small patch of original pixels for each ID.
// Decode the full source image only when a user inspects that ID.
const gallery=$('gallery'),inspection=$('inspectFlower'),perPage=12;
const scratchThumb=document.createElement('canvas'),thumbPen=scratchThumb.getContext('2d');
let reviewFollow=true,reviewId=0,sideRows=[],reviewFingerprint='',pageIndex=0;
let photoDraft=null,visibleRecords=[],detailSequence=[],pickedPhoto=0;
const flowerPlot=a=>marks[V.plotFor(a.center,marks)].name;
const reviewTime=a=>Boundary.formatTime(Math.max(0,a.photoTime));
const byId=id=>eligible.get(id);
const flowersNow=()=>plotRows;
function resetReview(){
  if(inspection.open)inspection.close();
  closePhoto();
  if(gallery.open)gallery.close();
  reviewId=pageIndex=0;sideRows=[];
  reviewFollow=true;reviewFingerprint='';visibleRecords=[];detailSequence=[];
  $('allPhotos').replaceChildren();$('miniFlowers').replaceChildren();
  $('sideImage').getContext('2d').clearRect(0,0,176,176);
  $('noFlowers').hidden=false;$('sideFlower').hidden=true;$('allFlowers').disabled=true;
  $('flowerNumber').value='';$('reviewStatus').value='all';
}
function captureReviews(f,data){
  if(f.draw.length)membershipDirty=true;
  const w=input.width,h=input.height;
  for(const [id,x,y,bw,bh] of f.draw){
    const a=tracker.rows[id-1];
    if(!a||f.t<0)continue;
    (a.sightings??=[]).push([f.t,x,y]);
    // A single, small, original-color patch follows the closest actual observation.
    if(a.snap && a.center!==f.t)continue;
    a.photoTime=f.t;
    const side=Math.min(96,Math.max(28,Math.round(Math.max(bw,bh)*3.45)));
    const sx=Math.round(x-side/2),sy=Math.round(y-side/2);
    const start=Math.max(sx,0),end=Math.min(w,sx+side);
    const tile=new ImageData(side,side);
    for(let row=Math.max(sy,0);row<Math.min(h,sy+side);row++){
      tile.data.set(data.subarray(4*(row*w+start),4*(row*w+end)),4*((row-sy)*side+start-sx));
    }
    a.snap={tile,x,y,bw,bh,side};
  }
}
function corners(c,x,y,w,h,stroke){
  const arm=.25*Math.min(w,h);
  c.save();c.lineCap='round';c.lineJoin='round';c.beginPath();
  for(const u of [-1,1])for(const v of [-1,1]){
    const px=x+u*w/2,py=y+v*h/2;
    c.moveTo(px-u*arm,py);c.lineTo(px,py);c.lineTo(px,py-v*arm);
  }
  c.lineWidth=stroke*2.4;c.strokeStyle='#0e281cc9';c.stroke();
  c.lineWidth=stroke;c.strokeStyle='#ffe553';c.stroke();c.restore();
}
function paintThumb(cv,a,outline=true){
  const c=cv.getContext('2d'),n=cv.width;
  c.fillStyle='#112b20';c.fillRect(0,0,n,n);
  if(!a?.snap)return;
  const {tile,side,bw,bh}=a.snap;
  if(scratchThumb.width!==side)scratchThumb.width=scratchThumb.height=side;
  thumbPen.putImageData(tile,0,0);
  c.drawImage(scratchThumb,0,0,n,n);
  if(outline)corners(c,n/2,n/2,Math.min(n*.88,n*(bw+3)/side),Math.min(n*.88,n*(bh+3)/side),n/80);
}
function reviewEl(tag,cl='',txt=''){
  const e=document.createElement(tag);if(cl)e.className=cl;if(txt)e.textContent=txt;return e;
}
// Keep the same buttons while changing the quantity so fast clicks, keyboard
// focus and the gallery scroll position stay on the selected detection.
function syncStepper(host,a){
  let group=host.firstElementChild;
  if(!group){
    group=reviewEl('div','qtyStepper');
    group.setAttribute('role','group');
    const down=reviewEl('button','qtyDown','−'),up=reviewEl('button','qtyUp','+');
    const value=reviewEl('span','qtyValue');
    value.setAttribute('aria-live','polite');value.setAttribute('aria-atomic','true');
    for(const [button,delta] of [[down,-1],[up,1]]){
      button.type='button';
      button.onclick=()=>changeQuantity(Number(group.dataset.flower),delta);
    }
    group.append(down,value,up);host.append(group);
  }
  const [down,value,up]=group.children;
  const n=V.flowersFor(a);
  group.dataset.flower=a.id;
  group.setAttribute('aria-label','Flowers in ID '+a.id);
  group.classList.toggle('hasExtra',n>1);
  group.classList.toggle('zero',a.skip);
  const label=n+(n===1?' flower':' flowers');
  if(value.textContent!==label)value.textContent=label;
  down.disabled=n<=1;
  up.disabled=a.skip;
  down.title=n===1?'Use Exclude to remove this ID':'Subtract one flower from ID '+a.id;
  down.setAttribute('aria-label','Subtract one flower from ID '+a.id);
  up.title='Add one flower to ID '+a.id;
  up.setAttribute('aria-label',up.title);
  group.title=a.skip?'Restore this ID to adjust its flower count':'Total flowers for this ID, including the original detection';
}
function showExtraBadge(button,a){
  const extra=V.extraOn(a);
  let badge=button.querySelector('.addedBadge');
  if(extra && !a.skip){
    if(!badge){badge=reviewEl('span','addedBadge');button.append(badge);}
    badge.textContent='+'+extra;
    badge.title=extra+' extra already included';
  }else badge?.remove();
}
function showReviewTotals(list,plot){
  let ignored=0,added=0;
  for(const a of list){if(a.skip)ignored++;else added+=V.extraOn(a);}
  const n=list.length-ignored+added;
  $('reviewTotal').textContent=(plot==='all'?'Entire row':'Selected plot')+' · '+n+
    (n===1?' flower':' flowers')+' · '+added+' added · '+ignored+' excluded';
}
function changeQuantity(id,delta){
  const a=byId(id);
  if(!a||a.skip)return;
  stop();
  if(!V.adjustCluster(a,delta))return;
  reviewFollow=false;
  if(sideRows.some(r=>r.id===id))reviewId=id;
  reviewFingerprint='';draw();
  if(gallery.open){
    const filter=$('reviewStatus').value,plot=$('reviewPlot').value;
    if(filter==='clusters'&&(V.flowersFor(a)===1||!visibleRecords.includes(a))){
      renderGallery();
    }else{
      const tile=$('allPhotos').querySelector('[data-id="'+id+'"]');
      if(tile){
        syncStepper(tile.querySelector('.tileQty'),a);
        showExtraBadge(tile.querySelector('.galleryPhoto'),a);
      }
      const all=flowersNow();
      showReviewTotals(plot==='all'?all:all.filter(r=>r.plotIndex===Number(plot)),plot);
    }
  }
  if(inspection.open)syncPhotoActions();
}

function photoButton(a,small=false){
  const btn=reviewEl('button',small?'miniPhoto':'galleryPhoto');
  btn.classList.toggle('skip',a.skip);
  btn.title=(small?'Select':'Inspect')+' flower '+a.id+(a.skip?' · Excluded':'');
  btn.setAttribute('aria-label',btn.title);btn.dataset.flower=a.id;
  const c=reviewEl('canvas');c.width=c.height=small?128:300;
  paintThumb(c,a,!small);btn.append(c,reviewEl('span','numberBadge',(a.skip?'× ':'')+a.id));
  showExtraBadge(btn,a);
  if(small){
    btn.setAttribute('aria-pressed',String(a.id===reviewId));
    btn.onclick=()=>pickSide(a.id);
  }else{
    btn.setAttribute('aria-haspopup','dialog');
    btn.onclick=()=>inspect(a.id,true);
  }
  return btn;
}
function styleDecision(btn,a,full=false){
  const action=a.skip?'Restore':'Exclude';
  btn.textContent=action+(full?' flower':'');
  btn.classList.toggle('restore',a.skip);
  btn.setAttribute('aria-label',action+' flower '+a.id);
  btn.title=action+' flower '+a.id+' across the entire video';
}
function updateReview(rows,ignored){
  const limit=rows.length;sideRows=rows;
  if(!limit){
    reviewFingerprint='';reviewId=0;
    $('sideFlower').hidden=true;$('noFlowers').hidden=false;
    $('allFlowers').disabled=!flowersNow().length;
    return;
  }
  let pos=reviewFollow?limit-1:rows.findIndex(a=>a.id===reviewId);
  if(pos<0)pos=limit-1;
  const a=rows[pos],plotName=flowerPlot(a);
  reviewId=a.id;
  const start=Math.max(0,Math.min(pos-1,limit-4));
  const stripRows=rows.slice(start,start+4);
  const key=[limit,reviewId,ignored,pos,a.skip,plotName,...stripRows.map(r=>r.id+'@'+r.photoTime+'+'+V.flowersFor(r))].join('|');
  if(key===reviewFingerprint)return;
  reviewFingerprint=key;
  $('allFlowers').disabled=false;
  $('sideFlower').hidden=false;$('noFlowers').hidden=true;
  $('sideId').textContent='Flower '+a.id;
  $('sidePlot').textContent=plotName;$('sidePlot').title=plotName;
  $('sideTime').textContent=reviewTime(a);
  $('sideIgnored').textContent=ignored+' excluded';
  $('openPhoto').setAttribute('aria-label','Inspect flower '+a.id);
  $('openPhoto').classList.toggle('skip',a.skip);
  $('prevFlower').disabled=pos===0;$('nextFlower').disabled=pos===limit-1;
  styleDecision($('sideAction'),a);
  syncStepper($('sideQty'),a);
  $('sideAdded').textContent=a.skip?'Excluded from totals':V.extraOn(a)?'Includes +'+V.extraOn(a)+' added':'Use + for a cluster';
  paintThumb($('sideImage'),a);
  const strip=$('miniFlowers'),focus=strip.contains(document.activeElement)?document.activeElement?.dataset?.flower:null;
  strip.replaceChildren();
  for(const r of stripRows)strip.append(photoButton(r,true));
  if(focus)Array.from(strip.children).find(el=>el.dataset.flower===focus)?.focus({preventScroll:true});
}
function pickSide(id){
  if(!byId(id)||!sideRows.some(a=>a.id===id))return;
  stop();reviewFollow=false;reviewId=id;draw();
}
function setExcluded(a,skip){
  if(!a||byId(a.id)!==a)return;
  stop();a.skip=skip;reviewFollow=false;
  if(sideRows.includes(a))reviewId=a.id;
  reviewFingerprint='';draw();
  if(gallery.open)renderGallery();
  if(inspection.open)syncPhotoActions();
}
$('prevFlower').onclick=()=>pickSide(sideRows[sideRows.findIndex(a=>a.id===reviewId)-1]?.id);
$('nextFlower').onclick=()=>pickSide(sideRows[sideRows.findIndex(a=>a.id===reviewId)+1]?.id);
$('sideAction').onclick=()=>{const a=byId(reviewId);if(a)setExcluded(a,!a.skip);};
$('openPhoto').onclick=()=>inspect(reviewId,false);
$('reviewPanel').addEventListener('pointerdown',e=>{
  if(e.target.closest('button')&&playing){if(!e.target.closest('#allFlowers'))reviewFollow=false;stop();}
});
function renderGallery(){
  const list=flowersNow(),plot=$('reviewPlot').value,filter=$('reviewStatus').value;
  const subset=plot==='all'?list:list.filter(a=>V.plotFor(a.center,marks)===Number(plot));
  visibleRecords=subset.filter(a=>filter==='all'||(filter==='clusters'?V.flowersFor(a)>1:(filter==='excluded')===a.skip));
  const count=visibleRecords.length,pages=Math.max(1,Math.ceil(count/perPage));
  pageIndex=V.clip(pageIndex,0,pages-1);
  showReviewTotals(subset,plot);
  $('throughTime').textContent='Scanned through '+Boundary.formatTime(progress());
  const grid=$('allPhotos'),focusId=grid.contains(document.activeElement)?document.activeElement.dataset.flower:null;
  grid.replaceChildren();
  for(const a of visibleRecords.slice(pageIndex*perPage,(pageIndex+1)*perPage)){
    const cell=reviewEl('div','galleryTile');
    cell.classList.toggle('skip',a.skip);
    const photo=photoButton(a),line=reviewEl('div','tileMeta');
    const title=reviewEl('span','',flowerPlot(a));title.title=title.textContent;
    line.append(title,reviewEl('span','',reviewTime(a)));
    const action=reviewEl('button','decision');
    styleDecision(action,a);action.dataset.flower=a.id;
    action.onclick=()=>setExcluded(a,!a.skip);
    const host=reviewEl('div','tileQty');
    cell.dataset.id=a.id;
    syncStepper(host,a);
    cell.append(photo,line,host,action);grid.append(cell);
  }
  $('noMatches').hidden=!!count;
  $('pageNumber').textContent=count?'Page '+(pageIndex+1)+' of '+pages:'0 results';
  $('priorPage').disabled=pageIndex===0;$('laterPage').disabled=pageIndex>=pages-1;
  if(focusId&&!inspection.open){
    const target=Array.from(grid.querySelectorAll('button.decision')).find(el=>el.dataset.flower===focusId);
    (target||$('reviewStatus')).focus({preventScroll:true});
  }
}
function openGallery(){
  if(!tracker||!plotRows.length||loading||document.querySelector('dialog[open]'))return;
  const auto=reviewFollow;
  stop();reviewFollow=false;
  $('reviewPlot').replaceChildren(new Option('All plots','all'));
  marks.forEach((m,i)=>$('reviewPlot').add(new Option(m.name,String(i))));
  $('reviewStatus').value='all';$('flowerNumber').value='';
  $('flowerNumber').removeAttribute('max');$('flowerNumber').setCustomValidity('');
  pageIndex=auto?0:Math.floor(Math.max(0,plotRows.findIndex(a=>a.id===reviewId))/perPage);
  renderGallery();gallery.showModal();gallery.scrollTop=0;
}
$('allFlowers').onclick=openGallery;
function switchPage(delta){
  pageIndex+=delta;renderGallery();gallery.scrollTop=0;$('allPhotos').scrollTop=0;
}
$('reviewPlot').onchange=$('reviewStatus').onchange=()=>{pageIndex=0;switchPage(0);};
$('priorPage').onclick=()=>switchPage(-1);
$('laterPage').onclick=()=>switchPage(1);
$('flowerNumber').oninput=()=>$('flowerNumber').setCustomValidity('');
$('findFlower').onsubmit=e=>{
  e.preventDefault();
  const id=$('flowerNumber').valueAsNumber;
  if(!Number.isInteger(id)||!byId(id)){
    $('flowerNumber').setCustomValidity('Choose a numbered flower inside a marked plot.');
    $('flowerNumber').reportValidity();return;
  }
  $('reviewPlot').value=$('reviewStatus').value='all';
  pageIndex=Math.floor(plotRows.findIndex(a=>a.id===id)/perPage);renderGallery();inspect(id,true);
};
gallery.addEventListener('close',()=>{
  if(!gallery.open){$('allPhotos').replaceChildren();visibleRecords=[];}
});
function syncPhotoActions(){
  const a=byId(pickedPhoto);if(!a)return;
  const i=detailSequence.indexOf(a.id);
  $('photoPrev').disabled=i<=0;$('photoNext').disabled=i>=detailSequence.length-1;
  $('photoTitle').textContent='Flower '+a.id;
  const n=V.flowersFor(a),extra=V.extraOn(a);
  $('photoState').textContent=a.skip?'Excluded':extra?'+'+extra+' added':'Counted';
  $('photoClusterTitle').textContent='Flowers in ID '+a.id;
  $('photoEquation').textContent=a.skip?'Excluded. Restore to count '+(1+extra)+' again.':
    extra?'1 detected + '+extra+' added = '+n+' flowers in '+flowerPlot(a)+'.':
    'Add only flowers that have no separate ID.';
  syncStepper($('photoQty'),a);
  $('photoState').classList.toggle('skip',a.skip);
  $('photoMeta').textContent=flowerPlot(a)+' · '+reviewTime(a)+' · Original frame';
  styleDecision($('photoAction'),a,true);
}
function inspect(id,fromGrid){
  if(!byId(id)||photoDraft)return;
  stop();reviewFollow=false;
  detailSequence=(fromGrid?visibleRecords:sideRows).map(a=>a.id);
  const source=document.createElement('canvas');
  source.width=input.width;source.height=input.height;
  photoDraft={source,src:source.getContext('2d'),video:null,token:0};
  inspection.showModal();inspection.scrollTop=0;
  loadPhoto(id);
}
async function loadPhoto(id){
  const a=byId(id),s=photoDraft;
  if(!a||!s||!a.snap)return;
  const token=++s.token;s.abort?.();
  pickedPhoto=id;
  if(sideRows.some(r=>r.id===id)){reviewId=id;draw();}
  syncPhotoActions();
  const detail=$('detailPhoto'),context=$('contextFrame'),loadingEl=$('photoLoading');
  const {bw,bh,x,y}=a.snap,w=s.source.width,h=s.source.height;
  context.width=w;context.height=h;
  const c=context.getContext('2d'),dc=detail.getContext('2d');
  paintThumb(detail,a);
  loadingEl.hidden=false;loadingEl.textContent='Opening frame…';
  try{
    if(!demo&&!s.video){
      const v=s.video=document.createElement('video');
      v.muted=v.playsInline=true;v.preload='auto';v.src=videoURL;
    }
    const time=Math.max(0,a.photoTime)+(demo||!config.fixed?0:.001);
    await boundaryFrameAt(s,time,token);
    if(s!==photoDraft||token!==s.token)return;
    c.drawImage(s.source,0,0);
    const k=Math.max(1,w/Math.max(context.clientWidth,260),h/Math.max(180,context.clientHeight));
    corners(c,x,y,Math.max(24*k,bw+12*k),Math.max(24*k,bh+12*k),2.4*k);
    c.strokeStyle='#ffe348';c.lineWidth=k*1.4;
    c.strokeRect(x-bw/2-k*1.8,y-bh/2-k*1.8,bw+k*3.6,bh+k*3.6);
    const side=Math.max(48,Math.max(bw,bh)*5.5,Math.min(w,h)*.063),n=detail.width;
    const source=demo?s.source:s.video,rx=demo?1:source.videoWidth/w,ry=demo?1:source.videoHeight/h;
    dc.fillStyle='#10271f';dc.fillRect(0,0,n,n);
    dc.imageSmoothingQuality='high';
    dc.drawImage(source,(x+.5-side/2)*rx,(y+.5-side/2)*ry,side*rx,side*ry,0,0,n,n);
    corners(dc,n/2,n/2,(bw+2)*n/side,(bh+2)*n/side,3.8);
    loadingEl.hidden=true;
  }catch{
    if(s!==photoDraft||token!==s.token)return;
    loadingEl.textContent='Frame unavailable. The saved thumbnail is still visible.';
  }
}
function closePhoto(){
  const s=photoDraft;if(!s)return;
  photoDraft=null;s.token++;s.abort?.();
  if(s.video){s.video.removeAttribute('src');s.video.load();}
  $('contextFrame').width=$('contextFrame').height=1;
  $('detailPhoto').getContext('2d').clearRect(0,0,540,540);
  detailSequence=[];pickedPhoto=0;
}
function stepPhoto(n){
  const next=detailSequence[detailSequence.indexOf(pickedPhoto)+n];
  if(next)loadPhoto(next);
}
$('photoPrev').onclick=()=>stepPhoto(-1);
$('photoNext').onclick=()=>stepPhoto(1);
$('photoAction').onclick=()=>{const a=byId(pickedPhoto);if(a)setExcluded(a,!a.skip);};
inspection.addEventListener('keydown',e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();stepPhoto(e.key==='ArrowLeft'?-1:1);}
});
inspection.addEventListener('close',()=>{
  if(inspection.open)return;
  const id=pickedPhoto;
  closePhoto();
  if(gallery.open){
    const pos=visibleRecords.findIndex(a=>a.id===id);
    if(pos>=0){
      pageIndex=Math.floor(pos/perPage);
      renderGallery();
      const target=Array.from($('allPhotos').querySelectorAll('.galleryPhoto')).find(el=>el.dataset.flower===String(id));
      target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest'});
    }else $('reviewStatus').focus({preventScroll:true});
  }
});
