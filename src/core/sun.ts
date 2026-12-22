import type * as THREE from 'three';
const R = Math.PI / 180;
/** Solar position from latitude, day of year and local solar time. Angles in degrees, azimuth clockwise from north. */
export function solarPosition(lat: number, day: number, hour: number) {
  const g = 2 * Math.PI / 365 * (day - 1 + (hour - 12) / 24), dec = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g);
  const H = (hour - 12) * 15 * R, p = lat * R, s = Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(H), el = Math.asin(s);
  const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(p) - Math.cos(dec) * Math.sin(p) * Math.cos(H));
  return { elevation: el / R + (el > -.02 ? .0167 / Math.tan((el / R + 7.31 / (el / R + 4.4)) * R) : 0), azimuth: ((az / R) + 360) % 360 };
}
export function direction(az: number, el: number, out: THREE.Vector3) { const c = Math.cos(el * R); return out.set(Math.sin(az * R) * c, Math.sin(el * R), -Math.cos(az * R) * c); }
