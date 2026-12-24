/* BloomPass. All coordinates are in analysis pixels with centers at x,y. */
(function(root) {
  'use strict';
  const clip = (v, a, b)=>Math.max(a, Math.min(b, v));

  function roi(w, h, axis, band) {
    const x = axis === 'v' ? Math.round((1 - band) * w / 2) : 0, y = axis === 'h' ? Math.round((1 - band) * h / 2) : 0;
    return {
      x,
      y,
      w: w - 2 * x,
      h: h - 2 * y
    };
  }
  // Small, saturated yellow connected regions, with a green neighborhood check.
  // This deliberately simple baseline has no learned flower model.
  function yellow(data, w, h, area, settings) {
    const { x: x0, y: y0, w: rw, h: rh } = area, x1 = x0 + rw, y1 = y0 + rh;
    const strength = (settings.sensitivity - 50) * 0.01;
    const floor = 158 - strength * 118, ratio = .32 + strength * .37, blue = 74 - strength * 88;
    const n = w * h, hot = new Uint8Array(n);
    const min = Math.max(1.8, settings.min * w / 1000), max = settings.max * w / 1000;
    for(let y = y0; y < y1; y++) for (let x = x0, i = y * w + x0; x < x1; x++, i++){
      const p = i * 4, r = data[p], g = data[p + 1], b = data[p + 2];
      if (r >= floor && g > floor * .95 && g - r < ratio * (g - b) && r - g < .29 * (g - b) + 2 && Math.min(r, g) - b > blue) hot[i] = 1;
    }
    const stack = new Int32Array(n), out = [];
    for(let y = y0; y < y1; y++) for (let x = x0, index = y * w + x0; x < x1; x++, index++){
      if (!hot[index]) continue;
      let a = x, b = y, c = x, d = y, total = 0, sp = 0;
      stack[sp++] = index;
      hot[index] = 0;
      while(sp){
        const i = stack[--sp], v = i / w | 0, u = i - v * w;
        total++;
        if (a > u) a = u;
        if (b > v) b = v;
        if (c < u) c = u;
        if (d < v) d = v;
        for(let j = Math.max(0, v - 1); j <= Math.min(h - 1, v + 1); j++){
          const end = j * w + Math.min(w - 1, u + 1);
          for(let k = j * w + Math.max(0, u - 1); k <= end; k++) if (hot[k]) {
            hot[k] = 0;
            stack[sp++] = k;
          }
        }
      }
      const bw = c - a + 1, bh = d - b + 1, size = Math.max(bw, bh), cx = (a + c) / 2, cy = (b + d) / 2;
      if (size < min || size > max || total < Math.max(4, min * min * .23) || Math.min(bw, bh) < size * .24 || total < .13 * bw * bh) continue;
      let green = 0, orange = 0;
      for(let m = 0; m < 20; m++){
        const angle = m * 0.314159265, radius = size * (m % 2 ? 1 : 1.65) + 3;
        const u = Math.round(cx + radius * Math.cos(angle)), v = Math.round(cy + radius * Math.sin(angle));
        if (u < 0 || u >= w || v < 0 || v >= h) continue;
        const p = 4 * (v * w + u);
        if (data[p] - data[p + 1] > 33 && data[p + 1] - data[p + 2] > 35 && data[p] - data[p + 1] > (data[p + 1] - data[p + 2]) * .38) orange++;
        if (data[p + 1] > data[p] * 1.06 && data[p + 1] > data[p + 2] * 1.07) green++;
      }
      // Check for orange field markers OUTSIDE the candidate. Large flowers
      // may have orange anthers in the middle. Those are part of the bloom.
      if (green < 4) continue;
      for(let j = 0; j < 5; j++) for (let k = 0; k < 24; k++){
        const direction = k * .2618 + j * .12, D = Math.max(size * .62, w * .004) + j * w * .005;
        const v = Math.round(cy + D * Math.sin(direction)), u = Math.round(cx + D * Math.cos(direction));
        if (u < 0 || v < 0 || u >= w || v >= h) continue;
        const p = (u + v * w) * 4, rg = data[p] - data[p + 1], gb = data[p + 1] - data[p + 2];
        if (rg > 28 && gb > 14 && rg > gb * .38) orange++;
      }
      if (orange <= 3) out.push({
        x: cx,
        y: cy,
        w: bw,
        h: bh,
        quality: total
      });
    }
    // Suppress small disconnected flecks on the same corolla.
    const keep = [];
    for (const a of out.sort((a, b)=>b.quality - a.quality).slice(0, 500)){
      if (!keep.some((b)=>Math.hypot(a.x - b.x, a.y - b.y) < Math.max(w * .008, Math.max(b.w, b.h) * .74))) keep.push(a);
    }
    return keep;
  }

  function pyramid(data, w, h) {
    let gray = new Uint8Array(w * h);
    for(let i = 0, k = 0; i < gray.length; i++, k += 4)gray[i] = data[k] + 2 * data[k + 1] + data[k + 2] >> 2;
    const levels = [
      {
        w,
        h,
        gray
      }
    ];
    while(w > 104 && h > 60){
      const W = w >> 1, H = h >> 1, g = new Uint8Array(W * H);
      for(let y = 0, i = 0; y < H; y++) for (let x = 0, k = y * 2 * w; x < W; x++, i++, k += 2)g[i] = gray[k] + gray[k + 1] + gray[k + w] + gray[k + w + 1] >> 2;
      gray = g;
      w = W;
      h = H;
      levels.push({
        w,
        h,
        gray
      });
    }
    return levels;
  }
  // Coarse-to-fine translation of the whole canopy. Robust loss reduces the
  // influence of swaying leaves. Reject textureless or inconsistent matches.
  function shift(previous, current) {
    if (!previous || previous[0].w !== current[0].w || previous[0].h !== current[0].h) return {
      dx: 0,
      dy: 0,
      bad: false
    };
    let dx = 0, dy = 0, err = 0;
    for(let l = current.length - 1; l >= 0; l--){
      const { w, h, gray: g } = current[l], p = previous[l].gray, coarse = l === current.length - 1;
      const rx = coarse ? Math.min(19, Math.floor(w * .26)) : 2, ry = coarse ? Math.min(19, Math.floor(h * .26)) : 2;
      dx *= 2;
      dy *= 2;
      let best = Infinity, xx = dx, yy = dy;
      const sx = Math.max(1, Math.floor(w / 33)), sy = Math.max(1, Math.floor(h / 25));
      const left = Math.max(1, rx - dx), right = Math.min(w - 1, w - rx - dx), top = Math.max(1, ry - dy), bottom = Math.min(h - 1, h - ry - dy);
      for(let v = dy - ry; v <= dy + ry; v++) for (let u = dx - rx; u <= dx + rx; u++){
        let sum = 0, count = 0, inc = v * w + u;
        for(let y = top; y < bottom; y += sy) for (let x = left, k = y * w + left; x < right; x += sx, k += sx){
          sum += Math.min(52, Math.abs(p[k] - g[k + inc]));
          count++;
        }
        const cost = sum / Math.max(1, count) + .018 * (Math.abs(u - dx) + Math.abs(v - dy));
        if (cost < best) {
          best = cost;
          xx = u;
          yy = v;
        }
      }
      dx = xx;
      dy = yy;
      err = best;
    }
    return {
      dx,
      dy,
      bad: err > 25 || Math.abs(dx) > current[0].w * .265 || Math.abs(dy) > current[0].h * .265
    };
  }

  class Tracker {
    constructor(w, h, axis, minHits = 3, minSeconds = .16){
      this.minHits = minHits;
      this.minSeconds = minSeconds;
      this.w = w;
      this.h = h;
      this.axis = axis;
      this.live = [];
      this.rows = [];
      this.old = null;
      this.fails = 0;
    }
    step(data, boxes, t) {
      const level = pyramid(data, this.w, this.h), motion = shift(this.old, level);
      this.old = level;
      if (motion.bad) {
        this.fails++;
        motion.dx = 0;
        motion.dy = 0;
      }
      const { dx, dy } = motion, vert = this.axis === 'v', pad = this.w * .025;
      this.live = this.live.filter((a)=>t - a.last <= (a.item ? 1.7 : .38) && a.x > -pad && a.y > -pad && a.x < this.w + pad && a.y < this.h + pad);
      const pairs = [];
      for (const a of this.live){
        a.x += dx;
        a.y += dy;
        a.matched = false;
        for(let j = 0; j < boxes.length; j++){
          let b = boxes[j];
          const e = Math.hypot(b.x - a.x, b.y - a.y), size = Math.max(a.w, a.h, b.w, b.h);
          const gate = Math.max(this.w * .008, size * .8) + this.w * .005 * Math.min(1, t - a.last);
          if (e < gate) pairs.push({
            a,
            j,
            cost: e + Math.abs(b.w - a.w) * .14 + Math.abs(b.h - a.h) * .14
          });
        }
      }
      const used = new Set(), seen = [];
      for (const { a, j } of pairs.sort((a, b)=>a.cost - b.cost)){
        if (a.matched || used.has(j)) continue;
        const b = boxes[j];
        used.add(j);
        a.matched = true;
        a.x = .77 * b.x + .23 * a.x;
        a.y = .77 * b.y + .23 * a.y;
        a.w = Math.round(.57 * b.w + .43 * a.w);
        a.h = Math.round(.57 * b.h + .43 * a.h);
        a.last = t;
        a.hits++;
        const distance = Math.abs(vert ? a.y - this.h / 2 : a.x - this.w / 2);
        if (distance < a.nearest) {
          a.nearest = distance;
          a.center = t;
        }
        seen.push(a);
      }
      for(let j = 0; j < boxes.length; j++) if (!used.has(j)) {
        const b = boxes[j];
        const a = {
          x: b.x,
          y: b.y,
          w: b.w,
          h: b.h,
          first: t,
          last: t,
          center: t,
          hits: 1,
          nearest: Math.abs(vert ? b.y - this.h / 2 : b.x - this.w / 2),
          matched: true,
          item: null
        };
        this.live.push(a);
        seen.push(a);
      }
      // Require repeated sightings before counting. Number in first-appearance order.
      seen.sort((a, b)=>a.first - b.first || (vert ? a.y - b.y : a.x - b.x));
      const draw = [];
      for (const a of seen){
        if (a.hits < this.minHits || t - a.first + 1e-6 < this.minSeconds) continue;
        if (!a.item) {
          a.item = {
            id: this.rows.length + 1,
            first: a.first,
            confirmed: t,
            last: t,
            center: a.center,
            hits: a.hits,
            skip: false
          };
          this.rows.push(a.item);
        }
        Object.assign(a.item, {
          last: t,
          center: a.center,
          hits: a.hits
        });
        draw.push([
          a.item.id,
          Math.round(a.x),
          Math.round(a.y),
          a.w,
          a.h
        ]);
      }
      // Bridge a single brief miss while the camera keeps moving.
      if (!motion.bad) {
        for (const a of this.live) if (a.item && !a.matched && t - a.last <= .145 && a.x > 0 && a.x < this.w && a.y > 0 && a.y < this.h) {
          if (!draw.some((b)=>Math.hypot(b[1] - a.x, b[2] - a.y) < this.w * .008)) draw.push([
            a.item.id,
            Math.round(a.x),
            Math.round(a.y),
            a.w,
            a.h
          ]);
        }
      }
      return {
        t,
        draw,
        bad: motion.bad,
        dx,
        dy
      };
    }
  }

  function plotFor(t, marks) {
    let i = 0;
    while(i + 1 < marks.length && marks[i + 1].t <= t)i++;
    return i;
  }

  function summarize(rows, marks, t) {
    const counts = marks.map(()=>0);
    let sum = 0, ignored = 0;
    for (const a of rows){
      if (a.confirmed > t + .0001) break;
      if (a.skip) {
        ignored++;
        continue;
      }
      counts[plotFor(a.center, marks)]++;
      sum++;
    }
    return {
      counts,
      sum,
      ignored
    };
  }
  const API = {
    roi,
    yellow,
    pyramid,
    shift,
    Tracker,
    plotFor,
    summarize,
    clip
  };
  if (typeof module !== 'undefined') module.exports = API;
  else root.Vision = API;
})(globalThis);
