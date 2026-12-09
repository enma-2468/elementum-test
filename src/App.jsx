import { useEffect, useRef, useState } from 'react';
import { CH, SLABS, pad } from './data.js';
import { film } from './film.js';
import Pano from './Pano.jsx';

const touch = matchMedia('(hover: none)').matches;
const LABS = CH.find(c => c.n === 'Labs');
// one polygon per floor, between its ceiling slab and its floor slab, level 12 first
const BANDS = SLABS.slice(1).map((floor, i) => ({ n: 12 - i, points: [...SLABS[i], ...[...floor].reverse()].join(' ') }));
// keeps the last truthy value, so things fading out keep their content
const useLast = x => { const r = useRef(x); if (x) r.current = x; return r.current; };

export default function App() {
  const video = useRef(), snap = useRef(), enq = useRef(), f = useRef();
  const [at, setAt] = useState('loading');   // loading → intro → hub ⇄ play → chapter
  const [cur, setCur] = useState(null), [moment, setMoment] = useState(-1);
  const [hover, setHover] = useState(0), [floor, setFloor] = useState(0);   // floor: the level open in 360°, 0 = closed
  const [muted, setMuted] = useState(true), [m3d, setM3d] = useState('3D · 360°');
  const shown = useLast(cur), tagN = useLast(hover) || 12, playing = /play|intro/.test(at);

  const open = c => { setCur(c); setHover(0); f.current.chapter(c); };
  const hub = intro => { setCur(null); f.current.hub(intro); };
  // light a floor on the tower and in the panel; click opens it in 360°
  const floorProps = n => ({ onPointerEnter: () => setHover(n), onPointerLeave: () => setHover(0), onClick: () => setFloor(n) });

  // start: wait until the intro can play, then pull back from the offices to the tower
  useEffect(() => {
    const v = video.current; f.current = film(v, snap.current, setAt);
    if (v.readyState >= 1) hub(true); else v.addEventListener('loadedmetadata', () => hub(true), { once: true });
  }, []);
  useEffect(() => {
    const esc = e => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;   // an open dialog handles its own Escape
      if (playing) f.current.skip(); else if (cur) hub();
    };
    addEventListener('keydown', esc); return () => removeEventListener('keydown', esc);
  });

  // the 3D model is hidden for now; it loads only when asked for
  async function open3d() {
    if (playing) f.current.skip();
    setM3d('Loading 3D…');
    try { await (await import('./model.js')).open(() => open(LABS)); setM3d('3D · 360°'); }
    catch (err) { console.error(err); setM3d('3D unavailable'); }
  }

  return (
    <div className="app" data-at={at} data-ch={cur?.n}>
      <h1 className="sr">Elementum at one-north: explore the building</h1>

      <div className="frame" onClick={() => playing && f.current.skip()}>
        <video ref={video} src="elementum.mp4" muted={muted} playsInline preload="auto"
          onTimeUpdate={e => cur?.day && setMoment(cur.day.findLastIndex(d => e.target.currentTime >= d[0] - .05))} />
        <canvas ref={snap} />
        <div className="spots">
          {CH.filter(c => c.spot).map(c => (
            <button key={c.n} type="button" className={'spot' + (c.spot[0] > .6 ? ' l' : '')} aria-label={c.title}
              style={{ left: c.spot[0] * 100 + '%', top: c.spot[1] * 100 + '%' }} onClick={() => open(c)}><span>{c.n}</span></button>
          ))}
        </div>
        {/* Architecture ends on the tower: its floors light up and open in 360° */}
        <svg className={'bldg' + (cur?.floors ? ' on' : '')} viewBox="0 0 1920 1080" preserveAspectRatio="none" aria-hidden="true">
          {BANDS.map(b => <polygon key={b.n} points={b.points} className={hover === b.n ? 'on' : undefined} {...floorProps(b.n)} />)}
        </svg>
        {/* the floor's name, beside its left edge */}
        <p className={'ftag' + (hover ? ' on' : '')} aria-hidden="true"
          style={{ top: (SLABS[12 - tagN][0][1] + SLABS[13 - tagN][0][1]) / 2 / 10.8 + '%' }}>
          <b>Level {pad(tagN)}</b><span>Click for 360° view</span>
        </p>
      </div>
      <div className="shade" />
      <div className="ld" aria-hidden="true"><p>ELEMENTUM</p><i /></div>

      <header className="bar">
        <div className="brand">
          <p className="mark">ELEMENTUM<small>at one-north</small></p>
          <button className="btn" type="button" onClick={() => { if (playing) f.current.skip(); setFloor(12); }}>360°<span className="wide"> view</span></button>
        </div>
        <nav>
          <button className="btn snd" type="button" aria-pressed={!muted} onClick={() => setMuted(!muted)}>{muted ? 'Sound off' : 'Sound on'}</button>
          <button className="btn" type="button" hidden onClick={open3d}>{m3d}</button>
          <button className="btn solid" type="button" onClick={() => enq.current.showModal()}>Enquire</button>
        </nav>
      </header>

      <p className="hint" aria-hidden="true">{touch ? 'Tap a point to explore' : 'Hover the building to explore'}</p>
      <button className="btn skip" type="button" onClick={() => f.current.skip()}>Skip ›</button>
      <nav className="chapters" aria-label="Chapters">
        {CH.map(c => <button key={c.n} type="button" aria-current={c === cur} onClick={() => open(c)}>{c.n}</button>)}
      </nav>

      <aside className="panel" aria-live="polite">
        {shown && <>
          <small>{pad(CH.indexOf(shown) + 1)} · {shown.n}</small>
          <h2>{shown.title}</h2>
          <p>{shown.text}</p>
          <ul className={'p-l' + (shown.day ? ' day' : shown.floors ? ' floors' : '')}>
            {shown.day?.map((d, i) => <li key={i}><button type="button" className={moment === i ? 'on' : undefined} onClick={() => f.current.moment(shown, i)}><b>{d[1]}</b><span>{d[2]}</span></button></li>)}
            {shown.list?.map(x => <li key={x}>{x}</li>)}
            {shown.floors?.map(n => (
              <li key={n}><button type="button" className={hover === n ? 'on' : undefined} aria-label={`Level ${n}, 360° view`}
                {...floorProps(n)} onFocus={() => setHover(n)} onBlur={() => setHover(0)}>{pad(n)}</button></li>
            ))}
          </ul>
        </>}
        <div className="acts">
          <button className="btn" type="button" onClick={() => cur && open(cur)}>Replay</button>
          <button className="btn solid" type="button" onClick={() => hub()}>Back to building</button>
        </div>
      </aside>

      <dialog className="m3d" aria-label="3D model of Elementum">
        <div className="m3d-stage" />
        <header className="bar">
          <p className="mark">ELEMENTUM<small>3D model · drag to turn 360°</small></p>
          <nav><button className="btn m3d-mood" type="button">Daylight</button><button className="btn solid m3d-close" type="button">Close 3D</button></nav>
        </header>
        <nav className="m3d-levels" aria-label="Floors" />
        <div className="m3d-tag" role="status"><b>Level</b><span>Click to pull it out</span></div>
        <aside className="panel" aria-live="polite">
          <small className="m3d-k" />
          <h2 className="m3d-t" />
          <p className="m3d-x" />
          <p>Spanning 12 storeys, with over 280,000 sq ft of biomedical business park space.</p>
          <p className="fine">Illustrative layout, not an actual floor plan.</p>
          <div className="acts"><button className="btn solid m3d-labs" type="button">See the labs</button><button className="btn m3d-back" type="button">Back to building</button></div>
        </aside>
        <p className="m3d-hint" aria-hidden="true">Drag to turn · Scroll to zoom · Click a floor</p>
        <p className="m3d-note">Illustrative model, not to scale</p>
      </dialog>

      {floor > 0 && <Pano floor={floor} onFloor={setFloor} onClose={() => { setFloor(0); setHover(0); }} />}

      <dialog className="enq" ref={enq}>
        <form method="dialog">
          <small>For lease</small>
          <h2>Business Park · Labs · Offices · F&amp;B</h2>
          <p><a href="tel:+6562320880">+65 6232 0880</a><br /><a href="https://elementum-onenorth.com" target="_blank" rel="noopener">elementum-onenorth.com</a></p>
          <p className="by">Ho Bee Land</p>
          <button className="btn">Close</button>
        </form>
      </dialog>
    </div>
  );
}
