import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { clamp, clock, lightColour, releaseFocus, setText, solarDay, useEngine, useFrame } from './lib';

/** A day drawn as the sun's height above the horizon. Drag anywhere to move the light. */
export function Timeline() {
  const engine = useEngine();
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const sun = useRef<HTMLDivElement>(null), time = useRef<HTMLOutputElement>(null), root = useRef<HTMLDivElement>(null);
  const rise = useRef<HTMLSpanElement>(null), set = useRef<HTMLSpanElement>(null), stem = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1200, h: 104 });
  const { lat, dayOfYear } = engine.mountain;
  const day = useMemo(() => solarDay(lat, dayOfYear), [lat, dayOfYear]);
  const presets = useMemo(() => [...engine.presets].sort((a, b) => a.time - b.time), [engine.presets]);
  const active = engine.activePreset();

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(box.current!); return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const row = useRef<HTMLDivElement>(null); const [widths, setWidths] = useState<number[]>([]);
  useLayoutEffect(() => {
    const measure = () => setWidths([...row.current!.children].map(b => (b as HTMLElement).offsetWidth));
    measure(); document.fonts.ready.then(() => { if (row.current) measure(); });
  }, [presets, w]);
  const GAP = 18;
  const wide = widths.reduce((a, b) => a + b + GAP, -GAP) <= w;
  useEffect(() => {
    const b = row.current?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (b && !wide) row.current!.scrollTo({ left: b.offsetLeft - row.current!.offsetLeft - 40, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [active, wide]);
  // Each name sits under its own hour; neighbours that would touch are pushed apart.
  const left = useMemo(() => {
    const l = presets.map((p, i) => Math.max(0, p.time / 24 * w - (widths[i] ?? 0) / 2));
    for (let i = 1; i < l.length; i++) l[i] = Math.max(l[i], l[i - 1] + (widths[i - 1] ?? 0) + GAP);
    for (let i = l.length - 1, r = w; i >= 0; i--) { l[i] = Math.min(l[i], r - (widths[i] ?? 0)); r = l[i] - GAP; }
    return l;
  }, [presets, widths, w]);
  const top = 26, bottom = wide ? h - 30 : h - 4;
  const hi = day.elevation(12), lo = day.elevation(0);
  const y = (el: number) => bottom - (el - lo) / (hi - lo) * (bottom - top);
  const x = (t: number) => t / 24 * w;
  const y0 = y(0);
  const curve = useMemo(() => {
    let d = ''; for (let i = 0; i <= 192; i++) { const t = i / 8; d += `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(day.elevation(t)).toFixed(1)}`; }
    return d;
  }, [w, h, day]);

  useFrame(() => {
    const t = engine.env.timeOfDay, el = day.elevation(t), px = x(t), py = y(el);
    sun.current!.style.transform = `translate(${px}px,${py}px)`;
    const half = time.current!.offsetWidth / 2;
    time.current!.style.transform = `translate(${clamp(px, half, w - half) - half}px,${Math.min(py, y0) - 34}px)`;
    stem.current!.style.transform = `translate(${px}px,${Math.min(py, y0)}px) scaleY(${Math.abs(y0 - py)})`;
    root.current!.style.setProperty('--light', lightColour(el));
    root.current!.toggleAttribute('data-night', el < -4);
    setText(time.current, clock(t));
    const near = (a: number, side: number) => { const d = (px - x(a)) * side; return d > -24 && d < 130 && y0 - py < 34; };
    rise.current!.style.opacity = near(day.rise, -1) ? '0' : ''; set.current!.style.opacity = near(day.set, 1) ? '0' : '';
    const i = input.current!;
    if (!i.matches(':active')) i.value = String(t);
    const s = `${clock(t)}, sun ${Math.abs(Math.round(el))} degrees ${el < 0 ? 'below' : 'above'} the horizon`;
    if (i.getAttribute('aria-valuetext') !== s) i.setAttribute('aria-valuetext', s);
  });

  const go = (t: number) => engine.setEnv({ timeOfDay: clamp(t, 0, 23.999) }, false);

  return (
    <div className="day" ref={root} data-zone>
      <div className="day-track" ref={box}>
        <svg width={w} height={h} aria-hidden="true">
          <defs><clipPath id="day-up"><rect x="0" y="0" width={w} height={y0} /></clipPath>
            <clipPath id="day-down"><rect x="0" y={y0} width={w} height={h} /></clipPath></defs>
          <path className="day-horizon" d={`M0 ${y0}H${w}`} />
          <path className="day-hours" d={Array.from({ length: 25 }, (_, i) => `M${clamp(x(i), .5, w - .5)} ${y0}v${i % 6 ? 3 : 6}`).join('')} />
          <path className="day-night" d={curve} clipPath="url(#day-down)" />
          <path className="day-arc" d={curve} clipPath="url(#day-up)" />
          {!day.never && <path className="day-events" d={`M${x(day.rise)} ${y0 - 14}V${y0 + 6}M${x(day.set)} ${y0 - 14}V${y0 + 6}`} />}
          {wide && presets.map((p, i) => (
            <path key={p.id} className="day-leader" data-on={p.id === active || undefined}
              d={`M${x(p.time)} ${y0 + 6}V${y0 + 12}L${left[i] + (widths[i] ?? 0) / 2} ${h - 5}V${h}`} />))}
        </svg>
        <div className="day-stem" ref={stem} />
        <span className="day-event" ref={rise} style={{ right: w - x(day.rise) + 7, top: y0 - 19 }} hidden={day.never}>{wide && 'Sunrise '}{clock(day.rise)}</span>
        <span className="day-event" ref={set} style={{ left: x(day.set) + 7, top: y0 - 19 }} hidden={day.never}>{wide && 'Sunset '}{clock(day.set)}</span>
        <input ref={input} className="day-input" type="range" min="0" max="24" step={1 / 60} aria-label="Time of day" defaultValue={engine.env.timeOfDay}
          onInput={e => go(+e.currentTarget.value)} onPointerUp={e => e.currentTarget.blur()}
          onKeyDown={e => {
            const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 12, PageDown: -12 }[e.key];
            if (d) { e.preventDefault(); e.stopPropagation(); go(engine.env.timeOfDay + d * (e.shiftKey ? 12 : 1) / 12); }
          }} />
        <div className="day-sun" ref={sun} />
        <output className="day-time" ref={time} aria-hidden="true" />
      </div>
      <div className="presets" ref={row} data-wide={wide || undefined} role="group" aria-label="Light and weather presets">
        {presets.map((p, i) => (
          <button key={p.id} style={wide ? { left: left[i] } : undefined} aria-pressed={p.id === active} onClick={e => { releaseFocus(e); engine.applyPreset(p.id); }}>{p.name}</button>))}
      </div>
    </div>);
}
