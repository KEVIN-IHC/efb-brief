// 지도 ↔ 단면 같은 가로 위치 (D-118): 북쪽 위 지도(경도 = 가로)의 항로 x를 단면의 가로축으로 씀.
// 동→서 비행도 지도와 같은 쪽(도착이 왼쪽)으로 그려지고, 확대·이동도 같이 움직인다
import { unwrapLons } from '../weather/route';

export const MAP_W = 1000;
export interface ViewT {
  /** 확대 배율과 이동 (바탕 좌표 → 화면 좌표: x*k + tx) */
  k: number;
  tx: number;
  ty: number;
}
export interface RouteMap {
  H: number;
  base: (lat: number, lon: number) => [number, number];
  pts: { lat: number; lon: number }[];
  /** 항로 지점의 바탕 x (단면 가로축, 한 방향으로만 커지거나 작아짐) */
  xs: number[];
  ds: number[];
  /** 단면 가로축이 지도와 맞물림 (남북 비행이면 false = 거리로) */
  linked: boolean;
  midLon: number;
}

/** 한 방향 x로 다듬기: 되돌아가는 곳(SID·STAR)은 거리 비율의 10%만큼씩 나아가게 */
export function monotone(xs: number[], ds: number[]): number[] {
  const sign = xs[xs.length - 1] >= xs[0] ? 1 : -1;
  const slope = Math.abs(xs[xs.length - 1] - xs[0]) / (ds[ds.length - 1] - ds[0] || 1);
  const step = (i: number) => Math.max(1e-3, (ds[i] - ds[i - 1]) * slope * 0.1);
  // 앞에서부터 밀어 올린 값(lo)과 뒤에서부터 당겨 내린 값(hi)의 가운데 — 둘 다 한 방향이라 평균도 한 방향
  const lo = xs.map((x) => x * sign);
  const hi = [...lo];
  for (let i = 1; i < lo.length; i++) lo[i] = Math.max(lo[i], lo[i - 1] + step(i));
  for (let i = hi.length - 2; i >= 0; i--) hi[i] = Math.min(hi[i], hi[i + 1] - step(i + 1));
  return lo.map((v, i) => ((v + hi[i]) / 2) * sign);
}

/** aspect = 세로/가로. 항로 전체가 여백을 두고 들어가게 */
export function routeMap(route: { lat: number; lon: number; cumDist: number }[], aspect: number): RouteMap {
  const pts = unwrapLons(route.map((w) => ({ lat: w.lat, lon: w.lon })));
  const la = pts.map((p) => p.lat);
  const lo = pts.map((p) => p.lon);
  const [s, n, w, e] = [Math.min(...la), Math.max(...la), Math.min(...lo), Math.max(...lo)];
  const H = Math.round(MAP_W * aspect);
  const kx = Math.max(0.2, Math.cos((((s + n) / 2) * Math.PI) / 180));
  const sc = Math.min((MAP_W - 150) / Math.max(1, (e - w) * kx), (H - 130) / Math.max(1, n - s));
  const base = (lat: number, lon: number): [number, number] => [MAP_W / 2 + (lon - (w + e) / 2) * kx * sc, H / 2 - (lat - (s + n) / 2) * sc];
  const raw = pts.map((p) => base(p.lat, p.lon)[0]);
  const ds = route.map((p) => p.cumDist);
  const net = Math.abs(raw[raw.length - 1] - raw[0]);
  const linked = net >= 0.6 * Math.abs(base(s, w)[1] - base(n, w)[1]) && net > 200;
  const total = ds[ds.length - 1] || 1;
  const west = lo[lo.length - 1] < lo[0];
  const xs = linked ? monotone(raw, ds) : ds.map((d) => (west ? MAP_W - 70 - (d / total) * (MAP_W - 140) : 70 + (d / total) * (MAP_W - 140)));
  return { H, base, pts, xs, ds, linked, midLon: (w + e) / 2 };
}

const lerp = (a: number[], b: number[], v: number) => {
  // a는 한 방향
  const up = a[a.length - 1] >= a[0];
  let i = a.findIndex((x, n) => n > 0 && (up ? x >= v : x <= v));
  if (i < 1) i = a.length - 1;
  const f = Math.max(0, Math.min(1, (v - a[i - 1]) / (a[i] - a[i - 1] || 1)));
  return b[i - 1] + (b[i] - b[i - 1]) * f;
};
export const xOfNm = (m: RouteMap, nm: number) => lerp(m.ds, m.xs, nm);
export const nmOfX = (m: RouteMap, x: number) => lerp(m.xs, m.ds, x);

/** (px,py)를 그대로 두고 f배 확대. 1~12배, 지도 밖으로 너무 나가지 않게 */
export function zoomAt(t: ViewT, f: number, px: number, py: number, H: number): ViewT {
  const k = Math.max(1, Math.min(12, t.k * f));
  const r = k / t.k;
  return clampView({ k, tx: px - (px - t.tx) * r, ty: py - (py - t.ty) * r }, H);
}
export function clampView(t: ViewT, H: number): ViewT {
  const c = (v: number, size: number) => Math.max(size * (1 - t.k) - size * 0.4, Math.min(size * 0.4, v));
  return t.k <= 1.001 ? { k: 1, tx: Math.max(-MAP_W * 0.4, Math.min(MAP_W * 0.4, t.tx)), ty: Math.max(-H * 0.4, Math.min(H * 0.4, t.ty)) } : { k: t.k, tx: c(t.tx, MAP_W), ty: c(t.ty, H) };
}
