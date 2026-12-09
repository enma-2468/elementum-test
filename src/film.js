/* The site is one long film played in chapters. This drives the <video>: cross-fade cuts, play a range and stop
   exactly on its last frame, and a run id so a newer request cancels whatever was still playing. */
import { HUB, INTRO } from './data.js';

const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function film(v, snap, setAt) {
  const sx = snap.getContext('2d');
  let run = 0, stopAt = null;

  const seek = t => new Promise(r => { const to = setTimeout(r, 4000); v.addEventListener('seeked', () => { clearTimeout(to); r(); }, { once: true }); v.currentTime = t; });
  // cross-fade: freeze the current frame on the canvas, jump, then fade the canvas away
  async function cut(t, ms = 600) {
    if (v.readyState >= 2) { snap.width = v.videoWidth; snap.height = v.videoHeight; sx.drawImage(v, 0, 0); snap.style.transition = 'none'; snap.style.opacity = 1; }
    v.pause(); await seek(t);
    snap.getBoundingClientRect(); snap.style.transition = `opacity ${ms}ms`; snap.style.opacity = 0;
  }
  // play until `end`, then land exactly on that frame. Checked every animation frame, plus on
  // timeupdate because hidden tabs get no animation frames and would otherwise run past the end.
  const playTo = (end, rate, id) => new Promise(r => {
    let raf = 0, done = false;
    const finish = ok => {
      if (done) return; done = true; cancelAnimationFrame(raf); v.removeEventListener('timeupdate', check);
      if (ok) { v.pause(); v.currentTime = end; stopAt = null; }
      r(ok);
    };
    const check = () => {
      if (id !== run) return finish(false);
      if (v.currentTime >= end - .04 || v.ended) return finish(true);
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; check(); });
    };
    stopAt = end; v.playbackRate = rate;
    v.addEventListener('timeupdate', check);
    v.play().catch(() => {}); check();
  });

  return {
    skip() { if (stopAt != null) cut(stopAt, 350); },
    async chapter(c) {
      const id = ++run; setAt('play');
      if (RM) await cut(c.clip[1]);
      else { await cut(c.clip[0]); if (id !== run || !await playTo(c.clip[1], c.rate, id)) return; }
      if (id === run) setAt('chapter');
    },
    // one moment of "a day at Elementum": play from its start to the next one's
    async moment(c, i) {
      const id = ++run, d = c.day, end = d[i + 1] ? d[i + 1][0] - .1 : c.clip[1];
      if (RM) return cut(end);
      await cut(d[i][0], 300); if (id === run) playTo(end, 1, id);
    },
    // back to the hub frame; the first time, pull back from the offices to the tower
    async hub(intro) {
      const id = ++run;
      if (intro && !RM) { setAt('intro'); await seek(INTRO); if (!await playTo(HUB, 1, id)) return; }
      else { setAt('play'); await cut(HUB); }
      if (id === run) setAt('hub');
    },
  };
}
