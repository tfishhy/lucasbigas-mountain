import { useMemo, useRef, useState } from 'react';
import type { EnvironmentState, Poi, QualityName } from '../core/types';
import type { EngineApi } from './engineApi';
import { cardinal, clamp, metres, releaseFocus, setText, useEngine, useFrame } from './lib';

interface Row { key: keyof EnvironmentState; name: string; min: number; max: number; step: number; show: (v: number, e: EngineApi) => string }
const pct = (v: number) => `${Math.round(v * 100)} %`;
const signed = (v: number, d: number) => (v < -0.5 * 10 ** -d ? '\u2212' : v > 0.5 * 10 ** -d ? '+' : '') + Math.abs(v).toFixed(d);
const ROWS: Row[] = [
  { key: 'sunAzimuthOffset', name: 'Sun position', min: -180, max: 180, step: 1, show: (_, e) => { const a = e.sun().azimuth; return `${cardinal(a)} ${Math.round(a)}\u00b0`; } },
  { key: 'cloudCoverage', name: 'Cloud coverage', min: 0, max: 1, step: .01, show: pct },
  { key: 'cloudAltitude', name: 'Cloud altitude', min: 1000, max: 6000, step: 50, show: v => `${metres(v)} m` },
  { key: 'windSpeed', name: 'Wind speed', min: 0, max: 40, step: .5, show: v => `${v.toFixed(0)} m/s` },
  { key: 'fogDensity', name: 'Fog density', min: 0, max: 1, step: .01, show: pct },
  { key: 'snowCoverage', name: 'Snow coverage', min: 0, max: 1, step: .01, show: pct },
  { key: 'clarity', name: 'Atmospheric clarity', min: 0, max: 1, step: .01, show: pct },
  { key: 'fov', name: 'Field of view', min: 15, max: 90, step: 1, show: v => `${Math.round(v)}\u00b0` },
  { key: 'exposure', name: 'Exposure', min: -3, max: 3, step: .05, show: v => `${signed(v, 1)} EV` },
];

const keepArrows = (e: React.KeyboardEvent) => { if (/^(Arrow|Page|Home|End)/.test(e.key)) e.stopPropagation(); };

function EnvSlider({ row }: { row: Row }) {
  const engine = useEngine();
  const input = useRef<HTMLInputElement>(null), out = useRef<HTMLOutputElement>(null), wrap = useRef<HTMLDivElement>(null);
  const p = (v: number) => clamp((v - row.min) / (row.max - row.min), 0, 1);
  useFrame(() => {
    const v = engine.env[row.key], s = row.show(v, engine), i = input.current!;
    if (!i.matches(':active')) i.value = String(v);
    wrap.current!.style.setProperty('--p', p(v).toFixed(4)); wrap.current!.style.setProperty('--d', p(engine.defaults[row.key]).toFixed(4));
    if (out.current!.textContent !== s) { setText(out.current, s); i.setAttribute('aria-valuetext', s); }
  });
  const id = `env-${row.key}`;
  return (
    <div className="row" ref={wrap}>
      <label htmlFor={id}>{row.name}</label><output ref={out} aria-hidden="true" />
      <div className="line"><i /><input id={id} ref={input} type="range" min={row.min} max={row.max} step={row.step} defaultValue={engine.env[row.key]}
        onInput={e => engine.setEnv({ [row.key]: +e.currentTarget.value }, false)} onKeyDown={keepArrows}
        onDoubleClick={() => engine.setEnv({ [row.key]: engine.defaults[row.key] }, true)} onPointerUp={e => e.currentTarget.blur()} /></div>
    </div>);
}

export function EnvironmentPanel() {
  const engine = useEngine();
  const q: [QualityName | 'auto', string][] = [['auto', 'Auto'], ['low', 'Low'], ['balanced', 'Balanced'], ['high', 'High'], ['ultra', 'Ultra']];
  return (
    <section className="panel" id="panel" aria-label="Environment" data-zone>
      {ROWS.map(r => <EnvSlider key={r.key} row={r} />)}
      <fieldset className="quality">
        <legend>Rendering quality</legend>
        {q.map(([id, name]) => {
          const on = engine.autoQuality ? id === 'auto' : id === engine.quality;
          return <label key={id} data-current={engine.autoQuality && id === engine.quality || undefined}><input type="radio" name="quality" checked={on} onChange={() => engine.setQuality(id)} onKeyDown={keepArrows} /><span>{name}</span></label>;
        })}
      </fieldset>
      <p className="foot">Double-click a line to reset it.</p>
    </section>);
}

const GROUPS: [Poi['kind'], string][] = [['peak', 'Peaks'], ['lake', 'Lakes'], ['glacier', 'Glaciers'], ['valley', 'Valleys'], ['viewpoint', 'Viewpoints']];
export function PlacesPanel({ onPick }: { onPick(): void }) {
  const engine = useEngine(); const [at, setAt] = useState<string | null>(null);
  useFrame(t => { if (t.poi !== at) setAt(t.poi); });
  const groups = useMemo(() => GROUPS.map(([k, n]) => [n, engine.pois.filter(p => p.kind === k).sort((a, b) => b.y - a.y)] as const).filter(g => g[1].length), [engine.pois]);
  return (
    <nav className="panel" id="panel" aria-label="Places" data-zone>
      {groups.map(([name, list]) => (
        <section key={name}><h2>{name}</h2><ul>{list.map(p => (
          <li key={p.id}><button className="place" aria-current={p.id === at || undefined} onClick={e => { releaseFocus(e); engine.camera.focusPoi(p.id); onPick(); }}>
            <span>{p.name}</span><span>{metres(p.y)} m</span></button></li>))}</ul></section>))}
    </nav>);
}

const NOTE = {
  measured: 'The shape of the massif comes from satellite elevation models that hold one height about every 30 metres.',
  reconstructed: 'Anything finer is generated. Cracks, boulders, scree and trees follow the measured slope and altitude, but nobody surveyed them. Satellites see near-vertical walls poorly, so the towers are the least exact part.',
};
export function DataPanel() {
  const engine = useEngine(); const n = engine.dataNote ?? NOTE;
  return (
    <section className="panel" id="panel" aria-label="Data" data-zone>
      <h2>Measured</h2><p>{n.measured}</p>
      <h2>Reconstructed</h2><p>{n.reconstructed}</p>
      <label className="check"><input type="checkbox" checked={engine.provenanceView} onChange={e => engine.setProvenanceView(e.target.checked)} /><span>Tint the terrain by source</span></label>
      {engine.provenanceView && <ul className="legend"><li className="k0">Radar elevation, with generated fine detail</li><li className="k1">Radar unreliable or slightly corrected</li><li className="k2">Tower shape reconstructed from photographs</li></ul>}
      <h2>Sources</h2>
      <ul className="credits">{engine.credits.map(c => <li key={c.name}><a href={c.url} target="_blank" rel="noreferrer">{c.name}</a><span>{c.detail}</span></li>)}
        {!engine.mountain.skyline && <li><a href="https://commons.wikimedia.org/wiki/File:Los_Glaciares_-_Fitz_Roy_005.jpg" target="_blank" rel="noreferrer">Skyline on the loading screen</a><span>Traced from a photograph by Gedankenstuecke, CC BY-SA 4.0</span></li>}
        <li><a href="https://github.com/github/mona-sans" target="_blank" rel="noreferrer">Mona Sans</a><span>Typeface by GitHub, adapted under the SIL Open Font License 1.1</span></li></ul>
    </section>);
}
