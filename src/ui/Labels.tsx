import { useMemo, useRef } from 'react';
import { metres, useEngine, useFrame } from './lib';

const LEVELS = [30, 21, 40, 52, 66, 84]; // leader lengths in px, in order of preference
interface Slot { el: HTMLDivElement | null; w: number; level: number; left: boolean; shown: boolean; freeSince: number }

/** Names pinned to the terrain. Higher peaks win; the rest step up a level or wait until there is room. */
export function Labels() {
  const engine = useEngine();
  const pois = useMemo(() => {
    const rank = (k: string) => k === 'peak' ? 0 : k === 'lake' ? 1 : k === 'glacier' ? 2 : 3;
    return engine.pois.filter(p => p.kind !== 'viewpoint').sort((a, b) => rank(a.kind) - rank(b.kind) || b.y - a.y);
  }, [engine.pois]);
  const slots = useRef<Slot[]>([]), out = useRef({ x: 0, y: 0, visible: false });
  const zones = useRef<DOMRect[]>([]), zoneAt = useRef(-1e9);
  const rects = useRef(new Float32Array(6 * 64));
  if (slots.current.length !== pois.length) slots.current = pois.map(() => ({ el: null, w: 0, level: 0, left: false, shown: false, freeSince: -1 }));

  useFrame((_, now) => {
    if (now - zoneAt.current > 400) { // panels open rarely; measuring them each frame would force layout
      zoneAt.current = now;
      zones.current = [...document.querySelectorAll('.ui [data-zone]')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0);
      for (const s of slots.current) if (s.el) s.w = (s.el.lastElementChild as HTMLElement).offsetWidth;
    }
    const W = innerWidth, H = innerHeight, max = W < 700 ? 5 : 10, R = rects.current, o = out.current;
    let n = 0;
    pois.forEach((p, i) => {
      const s = slots.current[i]; if (!s.el) return;
      engine.projectPoi(p.id, o);
      let level = -1, left = false;
      if (o.visible && n < max && o.x > 8 && o.x < W - 8 && o.y > 0 && o.y < H) {
        // The current place first, so labels hold still; then every level to the right of the leader, then to the left.
        const K = LEVELS.length;
        for (let k = -1; k < K * 2 && level < 0; k++) {
          const l = k < 0 ? s.level : k % K, side = k < 0 ? s.left : k >= K;
          const x0 = side ? o.x - s.w - 10 : o.x - 8, x1 = side ? o.x + 8 : o.x + s.w + 10, y0 = o.y - LEVELS[l] - 4, y1 = y0 + 21;
          let hit = y0 < 4 || x0 < 4 || x1 > W - 4;
          for (let j = 0; j < n && !hit; j++) {
            const q = j * 6, lx = R[q + 4]; // text against text, then each name against the other's leader
            hit = (x0 < R[q + 2] && x1 > R[q] && y0 < R[q + 3] && y1 > R[q + 1])
              || (lx > x0 && lx < x1 && y1 > R[q + 1] && y0 < R[q + 5]) || (o.x > R[q] && o.x < R[q + 2] && o.y > R[q + 1] && y0 < R[q + 3]);
          }
          for (const z of zones.current) { if (hit) break; hit = x0 < z.right && x1 > z.left && y0 < z.bottom && o.y > z.top; }
          if (!hit) { level = l; left = side; const q = n * 6; R[q] = x0; R[q + 1] = y0; R[q + 2] = x1; R[q + 3] = y1; R[q + 4] = o.x; R[q + 5] = o.y; }
        }
      }
      if (level < 0) { s.freeSince = -1; if (s.shown) { s.shown = false; s.el.removeAttribute('data-on'); } if (o.visible) s.el.style.transform = `translate3d(${o.x}px,${o.y}px,0)`; return; }
      n++;
      if (s.freeSince < 0) s.freeSince = now;
      if (!s.shown && now - s.freeSince > 220) { s.shown = true; s.el.setAttribute('data-on', ''); }
      if (left !== s.left) { s.left = left; s.el.toggleAttribute('data-left', left); }
      if (level !== s.level) { s.level = level; s.el.style.setProperty('--h', `${LEVELS[level]}px`); }
      s.el.style.transform = `translate3d(${o.x}px,${o.y}px,0)`;
    });
  });
  return <div className="labels" aria-hidden="true">{pois.map((p, i) => (
    <div key={p.id} ref={e => { if (slots.current[i]) slots.current[i].el = e; }}><i /><span>{p.name} <em>{metres(p.y)}</em></span></div>))}</div>;
}
