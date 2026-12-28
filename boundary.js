/* Translate a clicked gap into a video time. The flower tracker is never advanced.
   The input position runs from 0 at the top (or left) to 1 at the bottom (or right). */
(function(root) {
  'use strict';

  function formatTime(t) {
    const steps = Math.round(t * 10);
    const mm = String(Math.floor(steps / 600)).padStart(2, '0');
    const ss = String(Math.floor(steps / 10) % 60).padStart(2, '0');
    return mm + ':' + ss + '.' + steps % 10;
  }

  function checkTime(time, length, marks, plan) {
    if(!Number.isFinite(time)||time<0||time>length)return 'Choose a time within the video.';
    const first=plan.edge==='t',m=plan.target;
    const index=m?marks.indexOf(m):marks.length;
    if(index<0)return 'Reopen the boundary editor.';
    const previous=marks[index-1],next=marks[index+1];
    if(first){
      if(previous&&(previous.end==null||time<previous.end-1e-7))
        return 'Start at or after the end of '+previous.name+' ('+formatTime(previous.end)+').';
      if(time>=length-1e-7)return 'Move earlier to leave time for the plot.';
      if(m?.end!=null && time>=m.end-1e-7)return 'The start must be before the end of '+m.name+'.';
    }else{
      if(!m||time<=m.t+1e-7)return 'Move forward. The end must be later than the plot start.';
      if(next&&time>next.t+1e-7)return 'End at or before the start of '+next.name+' ('+formatTime(next.t)+').';
    }
    return '';
  }

  // Search either forward or backward. Measure each displacement independently
  // instead of assuming the drone travels at a constant speed.
  async function locate({start, position, axis, length, read, motion}) {
    if (Math.abs(position - .5) < .004) return start;
    let previous = await read(start);
    const vertical = axis === 'v';
    const extent = vertical ? previous[0].h : previous[0].w;
    let offset = (position - .5) * extent;
    let t = start;
    let direction = start + .15 <= length ? 1 : -1;
    let probing = true;
    let step = .15;
    let stalls = 0;
    for (let i = 0; i < 32; i++) {
      const next = Math.min(length, Math.max(0, t + direction * step));
      if (Math.abs(next - t) < .001 || Math.abs(next - start) > 10) break;
      const current = await read(next);
      const shift = motion(previous, current);
      const delta = vertical ? shift.dy : shift.dx;
      if (shift.bad || !Number.isFinite(delta) || Math.abs(delta) > extent * .2) {
        // A large step can be unreliable. Retry with a closer frame.
        if (step < .08) break;
        step /= 2;
        continue;
      }
      if (probing && Math.abs(delta) < 1) {
        if (step >= .6 || next === length || next === 0) break;
        step *= 2;
        continue;
      }
      if (probing && offset * delta > 0) {
        direction *= -1;
        probing = false;
        continue;
      }
      probing = false;
      if (offset * delta > 0) break;
      if (delta === 0) {
        if (++stalls > 2) break;
      } else {
        stalls = 0;
        if (Math.abs(delta) >= Math.abs(offset)) {
          // Interpolate within a pair of sampled frames.
          return t + (next - t) * Math.abs(offset / delta);
        }
        offset += delta;
        if (Math.abs(offset) <= 1) return next;
        const speed = Math.abs(delta / (next - t));
        step = Math.max(.045, Math.min(.55, extent * .085 / speed));
      }
      t = next;
      previous = current;
    }
    // Never save by extrapolating beyond the motion we actually observed.
    return null;
  }

  const api = {locate, checkTime, formatTime};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Boundary = api;
})(globalThis);
