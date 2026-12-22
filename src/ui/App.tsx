import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { CameraMode, EngineApi } from './engineApi';
import { Ctx, FrameLoop, Store, clamp, releaseFocus, setText, useEngine, useFrame } from './lib';
import { Compass, Elevation, Performance, Title } from './Instruments';
import { DataPanel, EnvironmentPanel, PlacesPanel } from './Panels';
import { Labels } from './Labels';
import { Loading } from './Loading';
import { Timeline } from './Timeline';
import './ui.css';

const MODES: [CameraMode, string][] = [['orbit', 'Orbit'], ['fly', 'Free flight'], ['summit', 'Summit'], ['cinematic', 'Cinematic']];
/** Shown in free flight. Keep in step with the camera controller. */
const FLY_KEYS: [string, string][] = [['W A S D', 'move'], ['Q E', 'down, up'], ['Shift', 'faster'], ['Drag', 'look'], ['Scroll', 'speed']];
const IDLE_MS = 3500;
type PanelId = 'places' | 'environment' | 'data';
const PANELS: [PanelId, string][] = [['places', 'Places'], ['environment', 'Environment'], ['data', 'Data']];

function Stepper({ name, items, current, pick }: { name: string; items: { id: string; name: string }[]; current: string | null; pick(id: string): void }) {
  if (!items.length) return null;
  const i = items.findIndex(s => s.id === current);
  const step = (d: number) => pick(items[i < 0 ? (d > 0 ? 0 : items.length - 1) : (i + d + items.length) % items.length].id);
  return (
    <div className="stepper" role="group" aria-label={name}>
      <button aria-label={`Previous ${name}`} onClick={e => { releaseFocus(e); step(-1); }}><svg viewBox="0 0 10 16"><path d="M8 2 2 8l6 6" /></svg></button>
      <span aria-live="polite">{items[i]?.name ?? `Choose a ${name}`}</span>
      <button aria-label={`Next ${name}`} onClick={e => { releaseFocus(e); step(1); }}><svg viewBox="0 0 10 16"><path d="m2 2 6 6-6 6" /></svg></button>
    </div>);
}

const SMIN = Math.log(2), SMAX = Math.log(2500);
function FlyLine() {
  const engine = useEngine();
  const input = useRef<HTMLInputElement>(null), out = useRef<HTMLOutputElement>(null), wrap = useRef<HTMLLabelElement>(null);
  useFrame(() => {
    const v = engine.camera.speed, l = clamp((Math.log(v) - SMIN) / (SMAX - SMIN), 0, 1);
    if (!input.current!.matches(':active')) input.current!.value = String(l);
    wrap.current!.style.setProperty('--p', l.toFixed(4)); setText(out.current, `${Math.round(v)} m/s`);
    input.current!.setAttribute('aria-valuetext', `${Math.round(v)} metres per second`);
  });
  return <>
    <p className="keys">{FLY_KEYS.map(([k, a]) => <span key={k}><kbd>{k}</kbd> {a}</span>)}</p>
    <label className="speed" ref={wrap}>Speed <span className="line"><input ref={input} type="range" min="0" max="1" step=".005" defaultValue=".5"
      onInput={e => engine.camera.setSpeed(Math.round(Math.exp(SMIN + +e.currentTarget.value * (SMAX - SMIN))))}
      onKeyDown={e => e.key.startsWith('Arrow') && e.stopPropagation()} onPointerUp={e => e.currentTarget.blur()} /></span><output ref={out} /></label></>;
}

function CameraBar() {
  const engine = useEngine(); const { camera } = engine;
  const [at, setAt] = useState<{ poi: string | null; shot: string | null }>({ poi: null, shot: null });
  useFrame(t => { if (t.poi !== at.poi || t.shot !== at.shot) setAt({ poi: t.poi, shot: t.shot }); });
  return (
    <div className="camera" data-zone>
      <div className="modes" role="group" aria-label="Camera">
        {MODES.map(([id, name]) => <button key={id} aria-pressed={camera.mode === id} onClick={e => { releaseFocus(e); camera.setMode(id); }}>{name}</button>)}
      </div>
      <div className="context">
        {camera.mode === 'fly' && <FlyLine />}
        {camera.mode === 'summit' && <Stepper name="viewpoint" items={engine.pois.filter(p => p.kind === 'viewpoint' || p.kind === 'peak')} current={at.poi} pick={id => camera.focusPoi(id)} />}
        {camera.mode === 'cinematic' && <Stepper name="shot" items={camera.shots} current={at.shot} pick={id => camera.setShot(id)} />}
      </div>
    </div>);
}

function App() {
  const engine = useEngine();
  const [panel, setPanel] = useState<PanelId | null>(null), [perf, setPerf] = useState(false);
  const [hidden, setHidden] = useState(false), [hint, setHint] = useState(false), [idle, setIdle] = useState(false), [loaded, setLoaded] = useState(false), [full, setFull] = useState(false);
  const toggles = useRef<Partial<Record<PanelId, HTMLButtonElement | null>>>({});
  const ready = engine.loading.ready, cinematic = engine.camera.mode === 'cinematic';
  const fullscreen = useCallback(() => {
    (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {});
  }, []);
  const live = useRef({ panel, hidden, ready, cinematic }); live.current = { panel, hidden, ready, cinematic };

  useEffect(() => {
    let hintT = 0, idleT = 0, lastX = -1, lastY = -1;
    const showHint = () => { setHint(true); clearTimeout(hintT); hintT = window.setTimeout(() => setHint(false), 2600); };
    const wake = () => {
      setIdle(false); clearTimeout(idleT);
      if (live.current.cinematic && live.current.ready && !live.current.panel) idleT = window.setTimeout(() => setIdle(live.current.cinematic && !live.current.panel), IDLE_MS);
    };
    const move = (e: PointerEvent) => {
      if (e.clientX === lastX && e.clientY === lastY && e.type === 'pointermove') return; // Chrome repeats moves when content changes under a still cursor
      lastX = e.clientX; lastY = e.clientY; wake(); if (live.current.hidden) showHint();
    };
    const key = (e: KeyboardEvent) => {
      wake();
      if (e.ctrlKey || e.metaKey || e.altKey || !live.current.ready) return;
      if (e.key === 'Escape') {
        const { panel: open, hidden: gone } = live.current;
        if (gone) showHint();
        else if (open) { if (document.activeElement?.closest('.panel')) toggles.current[open]?.focus(); setPanel(null); }
        return;
      }
      if (e.repeat) return;
      if (e.code === 'Backquote') setPerf(v => !v);
      else if (e.key === 'h' || e.key === 'H') { setHidden(v => !v); setHint(false); if (!live.current.hidden) showHint(); }
      else if (e.key === 'f' || e.key === 'F') fullscreen();
      else if (/^[1-4]$/.test(e.key)) engine.camera.setMode(MODES[+e.key - 1][0]);
    };
    const fs = () => setFull(!!document.fullscreenElement);
    wakeRef.current = wake; hintRef.current = showHint;
    addEventListener('pointermove', move); addEventListener('pointerdown', move); addEventListener('wheel', wake, { passive: true }); addEventListener('keydown', key); document.addEventListener('fullscreenchange', fs);
    return () => { clearTimeout(hintT); clearTimeout(idleT); removeEventListener('pointermove', move); removeEventListener('pointerdown', move); removeEventListener('wheel', wake); removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', fs); };
  }, [engine]);
  const wakeRef = useRef(() => {}), hintRef = useRef(() => {});
  useEffect(() => wakeRef.current(), [cinematic, ready, panel]);
  useEffect(() => { document.documentElement.classList.toggle('ui-idle', idle); }, [idle]);

  const off = hidden || !ready;
  return (
    <div className="ui" data-off={off || undefined} data-idle={idle || undefined} data-panel={panel ?? undefined}>
      <div className="scrim" />
      {ready && <Labels />}
      {!loaded && <Loading onGone={() => setLoaded(true)} />}
      <div className="title-wrap" data-loading={!ready || undefined}><Title /></div>
      {ready && <div className="chrome" inert={hidden}>
        <Compass /><Elevation />
        <div className="tools" data-zone>
          {PANELS.map(([id, name]) => <button key={id} ref={e => { toggles.current[id] = e; }} aria-expanded={panel === id} aria-controls="panel" onClick={e => { releaseFocus(e); setPanel(p => p === id ? null : id); }}>{name}</button>)}
          <button className="tool-view" onClick={e => { releaseFocus(e); fullscreen(); }} aria-keyshortcuts="F">{full ? 'Exit full screen' : 'Full screen'}</button>
          <button aria-keyshortcuts="H" onClick={e => { releaseFocus(e); setHidden(true); hintRef.current(); }}>Hide</button>
        </div>
        {panel === 'places' && <PlacesPanel onPick={() => { if (innerWidth < 700) setPanel(null); }} />}
        {panel === 'environment' && <EnvironmentPanel />}
        {panel === 'data' && <DataPanel />}
        {perf && <Performance />}
        <footer className="deck"><CameraBar /><Timeline /></footer>
      </div>}
      <button className="hint" data-on={hidden && hint || undefined} tabIndex={hidden ? 0 : -1} aria-hidden={!hidden} onClick={() => setHidden(false)}>Press H or click here to show the interface</button>
    </div>);
}

export function mountUI(root: HTMLElement, engine: EngineApi): void {
  const loop = new FrameLoop(engine), store = new Store(engine);
  createRoot(root).render(<Ctx value={{ engine, loop, store }}><App /></Ctx>);
}

/** Call instead of mountUI when WebGL2 is missing or the context cannot be created. */
export function mountUnsupported(root: HTMLElement, name = 'Monte Fitz Roy'): void {
  createRoot(root).render(
    <main className="unsupported"><h1>{name}</h1>
      <p>This view needs WebGL 2, and the browser did not provide it.</p>
      <p>Open the page in a current version of Chrome, Edge, Firefox or Safari. If you already have one, turn on hardware acceleration in its settings and restart it.</p></main>);
}
/** no trial context: some drivers block a page that has just thrown one away */
export const hasWebGL2 = () => typeof WebGL2RenderingContext !== 'undefined';
