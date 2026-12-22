import { useEffect, useMemo, useRef, useState } from 'react';
import { setText, useEngine, useFrame } from './lib';

/** The real skyline above Laguna de los Tres, from Saint-Exupéry to Guillaumet. */
const RIDGE = '324,468 342,473 366,467 378,454 384,457 396,451 405,436 411,435 429,420 447,424 456,415 462,420 477,444 483,449 507,455 522,463 534,464 537,447 543,435 549,417 555,408 561,385 566,374 573,367 582,366 591,379 597,404 603,417 618,416 624,425 636,435 645,434 660,446 681,432 693,406 699,401 705,404 708,411 717,442 723,460 729,448 735,472 741,484 744,453 750,433 756,400 762,362 768,341 774,335 786,299 792,298 798,290 807,296 813,327 819,350 828,333 843,351 849,342 855,349 861,345 870,357 873,367 885,377 894,383 900,377 906,363 912,371 927,364 942,363 945,334 951,311 963,294 972,286 990,271 996,262 1002,254 1008,252 1017,255 1023,261 1035,285 1041,305 1050,298 1056,296 1059,300 1074,352 1083,370 1089,387 1122,392 1128,384 1134,395 1149,394 1158,390 1167,384 1173,389 1185,369 1197,366 1206,361 1218,355 1227,358 1233,370 1239,388 1251,390 1266,375 1272,385 1275,377 1281,384 1284,377 1293,381 1299,378 1302,392 1308,372 1317,374 1347,393 1356,405 1365,414 1374,406 1377,413 1401,414 1422,424 1437,430 1455,428 1479,429 1494,432 1509,429 1530,437 1548,433 1560,430 1590,432';
const X0 = 324, X1 = 1590, parse = (s: string) => s.split(' ').map(p => p.split(',').map(Number));
const yAt = (PTS: number[][], x: number) => { let i = 1; while (i < PTS.length - 1 && PTS[i][0] < x) i++; const [a, b] = [PTS[i - 1], PTS[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };

export function Loading({ onGone }: { onGone(): void }) {
  const engine = useEngine(); const line = engine.mountain.skyline ?? RIDGE, pts = useMemo(() => parse(line), [line]); const ready = engine.loading.ready;
  const clip = useRef<SVGRectElement>(null), tip = useRef<HTMLSpanElement>(null), bar = useRef<HTMLDivElement>(null), label = useRef<HTMLParagraphElement>(null);
  const p = useRef(0); const [out, setOut] = useState(false);
  useFrame(() => {
    const goal = engine.loading.ready ? 1 : engine.loading.progress;
    p.current += (goal - p.current) * (engine.loading.ready ? .16 : .08); if (goal - p.current < .002) p.current = goal;
    const v = p.current, x = X0 + (X1 - X0) * v;
    clip.current!.setAttribute('width', String(x - X0));
    tip.current!.style.left = `${v * 100}%`; tip.current!.style.top = `${(yAt(pts, x) - 240) / 250 * 100}%`;
    tip.current!.style.setProperty('--shift', v > .9 ? '-100%' : '0%');
    setText(tip.current, `${Math.round(v * 100)}`); bar.current!.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    setText(label.current, engine.loading.label);
    if (ready && v === 1 && !out) setOut(true);
  });
  useEffect(() => { if (!out) return; const t = setTimeout(onGone, 1500); return () => clearTimeout(t); }, [out]);
  return (
    <div className="loading" data-out={out || undefined}>
      <div className="ridge" ref={bar} role="progressbar" aria-label="Loading terrain" aria-valuemin={0} aria-valuemax={100}>
        <svg viewBox={`${X0} 240 ${X1 - X0} 250`} aria-hidden="true"><clipPath id="ridge-clip"><rect ref={clip} x={X0} y="0" width="0" height="600" /></clipPath>
          <polyline points={line} clipPath="url(#ridge-clip)" /></svg>
        <span ref={tip} aria-hidden="true" />
      </div>
      <p ref={label} aria-live="polite" />
    </div>);
}
