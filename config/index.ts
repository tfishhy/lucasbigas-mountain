import { fitzroy, type Mountain } from './fitzroy';
/** Fitz Roy plus every file that pipeline/mountain.py has written */
export const mountains: Mountain[] = [fitzroy, ...Object.values(import.meta.glob<Mountain>('./mountains/*.json', { eager: true, import: 'default' }))];
/** ?mountain=<id>, else VITE_MOUNTAIN from the build, else Fitz Roy */
export function pickMountain(search: string): Mountain {
  const want = new URLSearchParams(search).get('mountain') ?? import.meta.env.VITE_MOUNTAIN; return mountains.find((m) => m.id === want) ?? fitzroy;
}
