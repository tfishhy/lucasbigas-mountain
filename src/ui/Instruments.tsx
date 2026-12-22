import { useEffect, useRef, useState } from 'react';
import { cardinal, clamp, dms, metres, mod, setText, useEngine, useFrame } from './lib';

export function Title() {
  const engine = useEngine(); const m = engine.mountain;
  const pos = useRef<HTMLParagraphElement>(null), small = useRef<HTMLParagraphElement>(null);
  useFrame(t => {
    setText(pos.current, `${dms(t.lat, 'N', 'S')}  ${dms(t.lon, 'E', 'W')}`);
    setText(small.current, `${metres(t.altitude)} m   ${String(Math.round(mod(t.heading, 360)) % 360).padStart(3, '0')}\u00b0 ${cardinal(t.heading)}`);
  });
  return (
    <header className="title" data-zone>
      <h1>{m.name}{m.altName && <span>{m.altName}</span>}</h1>
      <p className="coords" ref={pos} aria-label="Camera coordinates" />
      <p className="coords compact" ref={small} />
    </header>);
}

const PX = 4;
export function Compass() {
  const engine = useEngine();
  const strip = useRef<HTMLDivElement>(null), num = useRef<HTMLDivElement>(null), sun = useRef<HTMLElement>(null);
  useFrame(t => {
    const hd = mod(t.heading, 360);
    strip.current!.style.transform = `translateX(${-(hd + 180) * PX}px)`;
    setText(num.current, `${String(Math.round(hd) % 360).padStart(3, '0')}\u00b0`);
    const s = engine.sun(), d = mod(s.azimuth - hd + 180, 360) - 180;
    sun.current!.style.transform = `translateX(${(hd + d + 180) * PX}px)`;
    sun.current!.style.opacity = s.elevation > -1 ? '1' : '0';
  });
  const marks = [];
  for (let d = -180; d <= 540; d += 15) {
    const a = mod(d, 360);
    marks.push(<span key={d} style={{ left: (d + 180) * PX }} data-main={a % 90 === 0 || undefined}>{a % 45 === 0 ? cardinal(a) : ''}</span>);
  }
  return (
    <div className="compass" aria-hidden="true">
      <div className="compass-window" data-zone><div className="compass-strip" ref={strip}>{marks}<i ref={sun} /></div></div>
      <div className="compass-num" ref={num} data-zone />
    </div>);
}

const TOP = 5000;
export function Elevation() {
  const { mountain } = useEngine();
  const box = useRef<HTMLDivElement>(null), cam = useRef<HTMLDivElement>(null), alt = useRef<HTMLElement>(null), agl = useRef<HTMLElement>(null), ground = useRef<HTMLDivElement>(null);
  const marks = useRef<(HTMLSpanElement | null)[]>([]);
  const [h, setH] = useState(400);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setH(e.contentRect.height)); ro.observe(box.current!); return () => ro.disconnect();
  }, []);
  const levels = [0, 1000, 2000, 3000, 4000, 5000, mountain.elevation].filter((v, i) => i === 6 || Math.abs(v - mountain.elevation) > 250);
  const y = (m: number) => h - clamp(m / TOP, 0, 1) * h;
  useFrame(t => {
    const cy = y(t.altitude);
    cam.current!.style.transform = `translateY(${cy}px)`;
    ground.current!.style.transform = `scaleY(${clamp((t.altitude - t.agl) / TOP, 0, 1)})`;
    setText(alt.current, `${metres(t.altitude)} m`); setText(agl.current, `${metres(Math.max(0, t.agl))} m above ground`);
    levels.forEach((v, i) => { const m = marks.current[i]; if (m) { const d = y(v) - cy; m.style.opacity = d > -15 && d < 32 ? '0' : ''; } });
  });
  let d = ''; for (let m = 0; m <= TOP; m += 250) d += `M0 ${y(m).toFixed(1)}h${m % 1000 ? 5 : 10}`;
  return (
    <div className="elev" ref={box} data-zone role="img" aria-label={`Camera altitude against the ${mountain.elevation} m summit`}>
      <svg width="40" height={h}><path d={`M.5 0V${h}${d}`} /><path className="elev-summit" d={`M0 ${y(mountain.elevation)}h22`} /></svg>
      <div className="elev-ground" ref={ground} />
      {levels.map((v, i) => (
        <span key={v} ref={e => { marks.current[i] = e; }} style={{ top: y(v) }} data-summit={v === mountain.elevation || undefined}>
          {metres(v)}{v === mountain.elevation && ' summit'}</span>))}
      <div className="elev-cam" ref={cam}><b ref={alt} /><small ref={agl} /></div>
    </div>);
}

export function Performance() {
  const canvas = useRef<HTMLCanvasElement>(null), body = useRef<HTMLDListElement>(null);
  const hist = useRef(new Float32Array(180).fill(NaN)), head = useRef(0), last = useRef(0);
  useFrame((t, now) => {
    const H = hist.current; H[head.current] = t.frameMs; head.current = (head.current + 1) % H.length;
    const c = canvas.current!, g = c.getContext('2d')!, dpr = devicePixelRatio, w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const Y = (ms: number) => h - 1 - Math.min(ms, 40) / 40 * (h - 2);
    g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(0, Math.round(Y(16.7)), w, 1);
    g.strokeStyle = '#fff'; g.lineWidth = 1; g.beginPath();
    for (let i = 0; i < H.length; i++) { const v = H[(head.current + i) % H.length]; g.lineTo(i / (H.length - 1) * w, Y(v)); }
    g.stroke();
    if (now - last.current < 250) return; last.current = now;
    const v = [t.fps.toFixed(0), `${t.frameMs.toFixed(1)} ms`, t.gpuMs == null ? 'n/a' : `${t.gpuMs.toFixed(1)} ms`,
      t.triangles >= 1e6 ? `${(t.triangles / 1e6).toFixed(2)} M` : metres(t.triangles), metres(t.drawCalls), metres(t.instances), String(t.textures), String(t.tiles),
      `${Math.round(t.renderScale * 100)} %`, `${metres(t.gpuMemMB)} MB`];
    body.current!.querySelectorAll('dd').forEach((e, i) => setText(e, v[i]));
  });
  return (
    <section className="perf" aria-label="Performance" data-zone>
      <canvas ref={canvas} aria-label="Frame time, last 180 frames; the line marks 16.7 ms" role="img" />
      <dl ref={body}>{['Frames per second', 'Frame time', 'GPU time', 'Triangles', 'Draw calls', 'Instances', 'Textures', 'Active tiles', 'Render scale', 'GPU memory']
        .map(n => <div key={n}><dt>{n}</dt><dd /></div>)}</dl>
    </section>);
}
