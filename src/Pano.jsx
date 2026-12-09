/* 360° viewer: one floor's equirectangular photo, full screen. Drag to look round, scroll or pinch to zoom.
   Mounted while open: it opens itself as a modal, and the dialog closing (button or Escape) calls onClose. */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { pad } from './data.js';

const IMG = '360/1.jpg';   // ponytail: every floor shows this one photo; give each level its own file when the shots exist
const FLOORS = Array.from({ length: 12 }, (_, i) => 12 - i);
const coarse = matchMedia('(pointer: coarse)').matches;
const tex = {};   // loaded once, kept between visits

export default function Pano({ floor, onFloor, onClose }) {
  const dlg = useRef(), stage = useRef(), levels = useRef(), view = useRef();
  const [status, setStatus] = useState('Loading…');

  useEffect(() => {
    const renderer = new THREE.WebGLRenderer({ antialias: true }), el = renderer.domElement;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    stage.current.append(el);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(75, 1, .1, 10);
    const ctl = new OrbitControls(camera, el);
    Object.assign(ctl, { enableZoom: false, enablePan: false, enableDamping: true, rotateSpeed: -.35 });
    // zoom = a narrower lens, since the photo is infinitely far away. Upright screens get a wider one, so the room still fits across.
    const upright = () => camera.aspect < 1;
    const zoom = fov => { camera.fov = THREE.MathUtils.clamp(fov, 30, upright() ? 110 : 90); camera.updateProjectionMatrix(); };
    el.addEventListener('wheel', e => { e.preventDefault(); zoom(camera.fov + e.deltaY * .04); }, { passive: false });
    // pinch: fingers apart zooms in. With two fingers down, OrbitControls only turns with their midpoint.
    const fingers = new Map(); let span = 0;
    el.addEventListener('pointerdown', e => fingers.set(e.pointerId, e));
    el.addEventListener('pointermove', e => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, e);
      if (fingers.size !== 2) return;
      const [a, b] = fingers.values(), d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (span) zoom(camera.fov * span / d);
      span = d;
    });
    for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, e => { fingers.delete(e.pointerId); span = 0; });
    // turning the phone re-limits the lens
    const resize = () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; zoom(camera.fov); };
    addEventListener('resize', resize);
    view.current = { scene, face: () => { camera.position.set(-.01, 0, 0); zoom(upright() ? 95 : 75); } };   // face the middle of the photo

    dlg.current.showModal(); resize();
    renderer.setAnimationLoop(() => { ctl.update(); renderer.render(scene, camera); });
    return () => { removeEventListener('resize', resize); renderer.setAnimationLoop(null); ctl.dispose(); renderer.dispose(); renderer.forceContextLoss(); el.remove(); };
  }, []);

  useEffect(() => {
    let live = true;
    levels.current.children[12 - floor].scrollIntoView({ block: 'nearest', inline: 'center' });   // on phones the floors are a strip that scrolls sideways
    setStatus('Loading…');
    tex[IMG] ??= new THREE.TextureLoader().loadAsync(IMG).then(t => Object.assign(t, { mapping: THREE.EquirectangularReflectionMapping, colorSpace: THREE.SRGBColorSpace }));
    tex[IMG].then(
      t => { if (!live) return; view.current.scene.background = t; view.current.face(); setStatus(''); },
      () => { delete tex[IMG]; if (live) setStatus('This view could not load'); });
    return () => { live = false; };
  }, [floor]);

  return (
    <dialog className="pano" ref={dlg} aria-label="Floors in 360°" onClose={onClose}>
      <div className="pano-stage" ref={stage} />
      <header className="bar">
        <p className="mark">ELEMENTUM<small>Level {floor} · 360° view</small></p>
        <nav><button className="btn solid" type="button" onClick={() => dlg.current.close()}>Close</button></nav>
      </header>
      <nav className="pano-levels" aria-label="Floors" ref={levels}>
        {FLOORS.map(n => <button key={n} type="button" aria-current={n === floor} onClick={() => onFloor(n)}>Level {pad(n)}</button>)}
      </nav>
      <p className="pano-pick" role="status" hidden={!status}>{status}</p>
      <p className="pano-hint" aria-hidden="true">Drag to look around · {coarse ? 'Pinch' : 'Scroll'} to zoom</p>
    </dialog>
  );
}
