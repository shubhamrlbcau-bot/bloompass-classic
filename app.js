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
let tracker, historyRows = [], marks = [], screenFrame, now = 0, didEnd = false, markOrder = 0, renameTarget, requestChange, prevTimestamp;
let gen = 0, ticket = 0, noticeTimer, recording = null, awaiting = false, streaming = false;
let active = false;
let loading = false;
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
    'export',
    'mark',
    'toggle',
    'replay',
    'seek',
    'speed',
    'boxes',
    'expand'
  ]){
    $(key).disabled = loading;
  }
  if (loading) {
    $('count').textContent = $('visible').textContent = $('current').textContent = '–';
    $('plots').replaceChildren();
    $('plotChip').textContent = 'Opening…';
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
  stop();
  ++gen;
  awaiting = loading = false;
  vid.onloadeddata = vid.onerror = null;
  vid.removeAttribute('src');
  vid.load();
  if (videoURL) URL.revokeObjectURL(videoURL);
  videoURL = '';
  tracker = null;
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
  play();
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
  canvas.width = input.width = w;
  canvas.height = input.height = h;
  tracker = new V.Tracker(w, h, config.axis, demo ? 2 : 3, demo ? 0 : .16);
  historyRows = [];
  screenFrame = null;
  now = 0;
  didEnd = false;
  $('duration').textContent = clock(lengthSec);
  $('seek').max = lengthSec;
  $('seek').value = 0;
  $('modelName').textContent = 'Yellow flower filter';
  $('clipName').textContent = fileLabel;
  $('fileActions').hidden = demo;
  $('speed').disabled = false;
  $('clip').disabled = demo || !window.MediaRecorder || !input.captureStream;
  $('clip').title = $('clip').disabled ? 'Clip saving requires a compatible browser such as Chrome.' : 'Save the next 15 seconds, without overlays or audio';
  $('status').className = '';
  $('status').textContent = demo ? 'Sample with 37 flowers in 3 plots' : w + ' × ' + h + ' analysis';
  screenFrame = {
    draw: [],
    t: 0
  };
  makeList();
  busy();
  syncControls();
}

function region() {
  return V.roi(input.width, input.height, config.axis, config.band / 100);
}
// 1. Segment yellow regions. 2. Match them to flower IDs from past frames.
function analyze(t, data) {
  const found = V.yellow(data, input.width, input.height, region(), config);
  const f = tracker.step(data, found, t);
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

function plot(t, name = marks.length + 1) {
  return {
    t,
    name: 'Plot ' + pad(name),
    seq: markOrder++
  };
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
  markOrder = 0;
  marks = field.marks.map((t, i)=>plot(t, i + 1));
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
  for (const a of tracker.rows)a.first = 0;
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
      markOrder = 0;
      marks = [
        plot(0, 1)
      ];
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
  if (active && !demo && tracker && (progress() > .05 || marks.length > 1)) {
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
  if (vid.currentTime > .001) {
    vid.currentTime = 0;
    return;
  }
  raw();
  draw();
}

function raw() {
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
  const W = canvas.width, H = canvas.height, area = region();
  ctx.drawImage(input, 0, 0);
  const scale = Math.max(1, W / Math.max(355, canvas.clientWidth || 800), H / Math.max(220, canvas.clientHeight || 450));
  if (config.band < 100) {
    ctx.fillStyle = '#0b201988';
    if (config.axis === 'v') {
      ctx.fillRect(0, 0, area.x, H);
      ctx.fillRect(W - area.x, 0, area.x, H);
    } else {
      ctx.fillRect(0, 0, W, area.y);
      ctx.fillRect(0, H - area.y, W, area.y);
    }
    ctx.strokeStyle = '#ffffffe0';
    ctx.lineWidth = scale;
    ctx.strokeRect(area.x, area.y, area.w, area.h);
  }
  if (config.line || marks.some((m, i)=>i && Math.abs(m.t - now) < .08)) {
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
  const f = screenFrame, labels = [], compact = f.draw.length > 8;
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
    const a = tracker.rows[id - 1];
    if (!a.skip) inView++;
    if (!shown || a.skip && playing) continue;
    const wid = Math.max(w + 6 * scale, 15 * scale), hei = Math.max(h + 6 * scale, 15 * scale), l = x - wid / 2, top = y - hei / 2;
    const col = a.skip ? '#ffd5ce' : '#ffe348';
    ctx.lineWidth = scale * (compact ? 1.35 : 1.8);
    ctx.strokeStyle = col;
    ctx.shadowBlur = 2 * scale;
    ctx.shadowColor = '#00150699';
    ctx.strokeRect(l, top, wid, hei);
    ctx.font = 'bold ' + Math.round((compact ? 11.5 : 13) * scale) + 'px Arial';
    const label = a.skip ? '× ' + id : String(id), bw = Math.max(scale * (compact ? 15 : 20), ctx.measureText(label).width + (compact ? 5 : 9) * scale), bh = (compact ? 14 : 18) * scale;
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
  const active = V.plotFor(now, marks), s = V.summarize(tracker.rows, marks, now);
  $('count').textContent = s.sum;
  $('count').parentElement.classList.toggle('long', s.sum >= 1000);
  $('visible').textContent = inView;
  $('current').textContent = s.counts[active];
  $('plotChip').textContent = marks[active].name;
  $('time').textContent = clock(now);
  $('seek').value = now;
  $('played').style.width = now / lengthSec * 100 + '%';
  $('scanned').style.width = progress() / lengthSec * 100 + '%';
  marks.forEach((m, i)=>{
    const tr = m.tr;
    if (!tr) return;
    tr.classList.toggle('active', active === i);
    tr.lastChild.textContent = m.t > now + .00001 && s.counts[i] === 0 ? '—' : s.counts[i];
  });
  if (didEnd && now < lengthSec - .005) {
    $('status').textContent = 'Reviewing scanned video';
  }
  if (didEnd && now >= lengthSec - .005) {
    $('status').textContent = demo ? 'Sample complete · 37 illustrated flowers' : tracker.fails ? 'Pass complete · Review motion warnings' : 'Pass complete · Review before export';
  }
}

function makeList() {
  $('plots').replaceChildren();
  $('ticks').replaceChildren();
  $('plotCount').textContent = marks.length + (marks.length === 1 ? ' plot' : ' plots');
  marks.forEach((m, i)=>{
    const tr = document.createElement('tr');
    m.tr = tr;
    const td = tr.insertCell(), btn = document.createElement('button');
    btn.className = 'name';
    btn.textContent = m.name;
    btn.title = 'Rename ' + m.name;
    btn.onclick = ()=>{
      stop();
      renameTarget = m;
      $('plotName').value = m.name;
      $('rename').showModal();
      $('plotName').select();
    };
    td.append(btn);
    const timeCell = tr.insertCell();
    if (i === 0) {
      timeCell.textContent = Boundary.formatTime(0);
    } else {
      const edit = document.createElement('button');
      edit.className = 'editBoundary';
      edit.textContent = Boundary.formatTime(m.t);
      edit.title = 'Adjust start of ' + m.name;
      edit.setAttribute('aria-label', edit.title + ' at ' + edit.textContent);
      edit.onclick = () => openBoundary(m);
      timeCell.append(edit);
    }
    tr.insertCell();
    $('plots').append(tr);
    if (i) {
      const b = document.createElement('b');
      b.style.left = m.t / lengthSec * 100 + '%';
      $('ticks').append(b);
    }
  });
  $('undo').disabled = marks.length === 1;
  $('tip').textContent = demo ? 'Two boundaries are preset. Click a start time to adjust it.' : 'Press B when a gap is visible. Click the gap, check the yellow line and save. Click a start time to edit it.';
}

// A separate decoder lets the user examine footage ahead of the count without
// changing the tracker, playback position or the IDs stored for earlier frames.
const boundaryDialog = $('boundaryEditor');
const preview = $('boundaryPreview');
const previewContext = preview.getContext('2d');
let editor = null;

function openBoundary(edit = null) {
  if (!tracker || !screenFrame || loading || boundaryDialog.open || editor) return;
  stop();
  const origin = edit ? edit.t : (demo || config.fixed ? screenFrame.t : now);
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
  $('boundaryTitle').textContent = edit ? 'Adjust ' + edit.name + ' start' : 'Mark plot boundary';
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
  const stillCurrent = () => state === editor && state.token === token;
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
  $('boundaryStamp').textContent = Boundary.formatTime(t);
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
    state.ready = true;
    const error = Boundary.checkTime(state.time, lengthSec, marks, state.edit);
    boundaryHint(error || message || 'Use the slider or arrow keys to move the gap under the line.', !!error || warning);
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
  boundaryHint('Following the selected gap across nearby frames…');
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
    showBoundary(state.time, 'Could not follow the gap. Move it to the yellow line with the slider or 0.1 s buttons.', true);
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
  let target = state.edit;
  if (target) {
    target.t = time;
  } else {
    let index = marks.length + 1;
    while (marks.some(m => m.name === 'Plot ' + pad(index))) index++;
    target = plot(time, index);
    marks.push(target);
    marks.sort((a, b) => a.t - b.t);
  }
  closeBoundary();
  boundaryDialog.close();
  makeList();
  draw();
  $('list').scrollTop = target.tr.offsetTop - $('plots').offsetTop;
  notice(target.name + ' starts at ' + Boundary.formatTime(time) + '. Press Play to continue.', 3200);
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
$('undo').onclick = ()=>{
  const last = marks.reduce((a, b)=>a.seq > b.seq ? a : b);
  if (last.t === 0) return;
  marks.splice(marks.indexOf(last), 1);
  makeList();
  draw();
  notice('Removed the boundary at ' + Boundary.formatTime(last.t) + '.');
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
    for (const [id, u, v, w, h] of screenFrame.draw){
      const d = Math.hypot(x - u, y - v);
      if (d < dist && Math.abs(u - x) < Math.max(13 / k, w / 2 + 5 / k) && Math.abs(v - y) < Math.max(13 / k, h / 2 + 5 / k)) {
        best = id;
        dist = d;
      }
    }
    if (best) {
      const a = tracker.rows[best - 1];
      a.skip = !a.skip;
      draw();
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
$('expand').onclick = async ()=>{
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('player').requestFullscreen();
  } catch  {
    notice('Full screen is unavailable in this browser.');
  }
};
document.addEventListener('fullscreenchange', ()=>{
  if (document.fullscreenElement) $('player').append($('message'));
  else document.querySelector('main').append($('message'));
  requestAnimationFrame(draw);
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

function fillSetting(s) {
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
  const restart = Object.keys(next).some((k)=>k !== 'line' && next[k] !== config[k]);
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
  const s = V.summarize(tracker.rows, marks, now);
  $('exportNote').textContent = (demo ? 'Simulated flight. ' : '') + s.sum + ' counted, ' + s.ignored + ' excluded. ' + (now < lengthSec - .005 ? 'Partial results through ' + clock(now) + ' of ' + clock(lengthSec) + '.' : 'End of the video reached.');
  $('saveBox').showModal();
};
$('download').onclick = ()=>{
  const row = $('rowName').value.trim() || 'Row', mode = $('mode').value, s = V.summarize(tracker.rows, marks, now);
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
    now >= lengthSec - .005 ? 'yes' : 'no'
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
    for (const f of historyRows){
      if (f.t > now + .0001) break;
      while(cursor < tracker.rows.length && tracker.rows[cursor].confirmed <= f.t + .0001){
        if (!tracker.rows[cursor++].skip) total++;
      }
      for (const [id, x, y, w, h] of f.draw){
        const a = tracker.rows[id - 1];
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
    if (m.t <= now || s.counts[i]) data.push([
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
  if (mode === 'both' || mode === 'details') for (const a of tracker.rows){
    if (a.confirmed > now + .0001) break;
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
  const csv = data.map((r)=>r.map((v)=>{
      let a = String(v);
      if (/^[\s]*[=+@-]/.test(a)) a = "'" + a;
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
