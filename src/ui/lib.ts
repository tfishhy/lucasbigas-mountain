import { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { EngineApi, Telemetry } from './engineApi';

export type FrameCb = (t: Telemetry, now: number) => void;

/** One requestAnimationFrame loop drives every value that changes each frame. */
export class FrameLoop {
  private cbs = new Set<FrameCb>(); private id = 0;
  constructor(private engine: EngineApi) { this.id = requestAnimationFrame(this.tick); }
  private tick = (now: number) => {
    this.id = requestAnimationFrame(this.tick);
    const t = this.engine.telemetry();
    for (const cb of this.cbs) cb(t, now);
  };
  add(cb: FrameCb) { this.cbs.add(cb); return () => { this.cbs.delete(cb); }; }
  stop() { cancelAnimationFrame(this.id); }
}

export class Store {
  version = 0; constructor(private engine: EngineApi) {}
  subscribe = (cb: () => void) => this.engine.subscribe(() => { this.version++; cb(); });
  get = () => this.version;
}

export const Ctx = createContext<{ engine: EngineApi; loop: FrameLoop; store: Store }>(null!);

/** Re-renders on discrete engine changes. */
export function useEngine() {
  const { engine, store } = useContext(Ctx);
  useSyncExternalStore(store.subscribe, store.get);
  return engine;
}
export function useFrame(cb: FrameCb) {
  const { loop } = useContext(Ctx); const ref = useRef(cb);
  useLayoutEffect(() => { ref.current = cb; });
  useLayoutEffect(() => loop.add((t, n) => ref.current(t, n)), [loop]);
}

/** Write text only when it changed: avoids needless layout. */
export function setText(el: Element | null, s: string) { if (el && el.textContent !== s) el.textContent = s; }

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const mod = (v: number, n: number) => ((v % n) + n) % n;
/** Thin space between thousands from 10 000 up, as on Swiss maps. */
export function metres(v: number) {
  const n = Math.round(v), s = String(Math.abs(n));
  return (n < 0 ? '\u2212' : '') + (s.length > 4 ? s.replace(/\B(?=(\d{3})+$)/g, '\u2009') : s);
}
export function clock(h: number) {
  const m = Math.floor(mod(h, 24) * 60 + 0.01);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function dms(v: number, pos: string, neg: string) {
  const s = Math.round(Math.abs(v) * 3600);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}\u00b0${p(Math.floor(s / 60) % 60)}\u2032${p(s % 60)}\u2033\u2009${v < 0 ? neg : pos}`;
}
const WIND = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const cardinal = (d: number) => WIND[Math.round(mod(d, 360) / 45) % 8];

const R = Math.PI / 180;
/** Solar geometry in local solar time (noon = 12). */
export function solarDay(lat: number, day: number) {
  const dec = 23.44 * R * Math.sin(2 * Math.PI * (day - 81) / 365), a = lat * R;
  const elevation = (h: number) =>
    Math.asin(Math.sin(a) * Math.sin(dec) + Math.cos(a) * Math.cos(dec) * Math.cos((h - 12) * 15 * R)) / R;
  // -0.833: refraction plus the sun's radius
  const c = (Math.sin(-0.833 * R) - Math.sin(a) * Math.sin(dec)) / (Math.cos(a) * Math.cos(dec));
  const half = Math.acos(clamp(c, -1, 1)) / R / 15;
  return { elevation, rise: 12 - half, set: 12 + half, never: Math.abs(c) >= 1 };
}

const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(' ')})`;
const NOON = [255, 240, 200], LOW = [255, 150, 74], MOON = [186, 206, 236];
/** The one colour in the interface: the light in the scene right now. */
export function lightColour(elev: number) {
  return elev > 0 ? mix(LOW, NOON, clamp(elev / 14, 0, 1)) : mix(LOW, MOON, clamp(-elev / 7, 0, 1));
}

/** Keep focus rings for the keyboard and leave Space free for flying after a click. */
export function releaseFocus(e: React.MouseEvent<HTMLElement>) { if (e.detail > 0) e.currentTarget.blur(); }
