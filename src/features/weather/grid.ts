// 기상차트 격자 (D-116): 항로 둘레를 격자로 나눠 Open-Meteo 기압면 바람·기온을 3시간 간격으로 받음
// 제트 = 격자점마다 가장 센 바람의 면, 난류 = 기압면 사이 시어(wxTime shearLayers, 임시 기준). 모두 앱 계산 참고값 — WAFS SIGWX 아님
import { create } from 'zustand';
import { getDB } from '../../db/schema';
import { isOnline } from '../../lib/time';
import { useActiveFlight } from '../flight/activeFlight';
import type { OfpWaypoint } from '../ofp/types';
import { flOfHpa } from '../vertical/profile';
import { shearLayers } from '../vertical/wxTime';
import { fetchJson, windsWindow } from './api';
import { unwrapLons } from './route';

export const GRID_HPA = [500, 400, 300, 250, 200, 150] as const;
const MAX = 120;
/** 제트로 그리는 최소 풍속 kt (SIGWX 관례와 같은 80 kt) */
export const JET_KT = 80;

export interface GridDef {
  lat0: number;
  lon0: number;
  dLat: number;
  dLon: number;
  ny: number;
  nx: number;
}
/** 격자점 값: [최대풍속 kt, 풍향, 그 FL, 난류 등급 0~3, 난류 아래 FL, 난류 위 FL] */
export type Cell = [number, number, number, number, number, number] | null;
export interface GridData {
  def: GridDef;
  times: string[];
  /** frames[시각][y*nx+x] */
  frames: Cell[][];
  basis: 'eto' | 'now';
}

/** 항로 둘레 격자 (위도 ±12° · 경도 ±10°). 120점을 넘지 않게 간격을 넓힘. 경도는 이어 붙인 값(180 넘을 수 있음) */
export function gridFor(route: { lat: number; lon: number }[]): GridDef {
  const r = unwrapLons(route);
  const la = r.map((p) => p.lat);
  const lo = r.map((p) => p.lon);
  const lat0 = Math.max(-80, Math.min(...la) - 12);
  const lat1 = Math.min(80, Math.max(...la) + 12);
  const lon0 = Math.min(...lo) - 10;
  const lon1 = Math.max(...lo) + 10;
  let s = 3;
  const n = (w: number, st: number) => Math.max(2, Math.ceil(w / st) + 1);
  while (n(lat1 - lat0, s) * n(lon1 - lon0, s * 2) > MAX) s += 0.25;
  const ny = n(lat1 - lat0, s);
  const nx = n(lon1 - lon0, s * 2);
  return { lat0, lon0, dLat: (lat1 - lat0) / (ny - 1), dLon: (lon1 - lon0) / (nx - 1), ny, nx };
}

export function cellOf(levels: { hpa: number; spd: number | null; dir: number | null; temp: number | null }[]): Cell {
  let best: (typeof levels)[number] | null = null;
  for (const l of levels) if (l.spd != null && l.dir != null && (!best || l.spd > best.spd!)) best = l;
  if (!best) return null;
  // FL230쯤(400 hPa) 위 층만 — 고고도 차트이고, 아래층 시어까지 세면 온 지도가 칠해짐
  const sh = shearLayers(levels, flOfHpa).filter((s) => s.hpaLow <= 400);
  const lv = sh.reduce((m, s) => Math.max(m, s.level), 0);
  const hit = sh.filter((s) => s.level >= 2);
  const lo = hit.length ? flOfHpa(Math.max(...hit.map((s) => s.hpaLow))) : 0;
  const hi = hit.length ? flOfHpa(Math.min(...hit.map((s) => s.hpaHigh))) : 0;
  return [Math.round(best.spd!), Math.round(best.dir!), flOfHpa(best.hpa), lv, lo, hi];
}

const DAY = 86_400_000;
const wrap = (l: number) => ((((l + 180) % 360) + 360) % 360) - 180;

export async function fetchGrid(route: OfpWaypoint[], now = Date.now()): Promise<GridData> {
  const def = gridFor(route);
  const pts = Array.from({ length: def.ny * def.nx }, (_, k) => ({ lat: def.lat0 + Math.floor(k / def.nx) * def.dLat, lon: wrap(def.lon0 + (k % def.nx) * def.dLon) }));
  const etos = route.map((w) => Date.parse(w.eto)).filter(Number.isFinite);
  const [a, b] = [Math.min(...etos), Math.max(...etos)];
  const basis: GridData['basis'] = !etos.length || b < now - DAY || a > now + 14 * DAY ? 'now' : 'eto';
  const win = windsWindow(basis, a, b, now);
  const hour = (ms: number) => new Date(Math.floor(ms / (3 * 3_600_000)) * 3 * 3_600_000).toISOString().slice(0, 13) + ':00';
  const q = new URLSearchParams({
    latitude: pts.map((p) => p.lat.toFixed(2)).join(','),
    longitude: pts.map((p) => p.lon.toFixed(2)).join(','),
    hourly: GRID_HPA.flatMap((h) => [`wind_speed_${h}hPa`, `wind_direction_${h}hPa`, `temperature_${h}hPa`]).join(','),
    wind_speed_unit: 'kn',
    timezone: 'GMT',
    start_hour: hour(win.start),
    end_hour: hour(win.end + 3 * 3_600_000),
    temporal_resolution: 'hourly_3',
  });
  type Loc = { hourly: Record<string, (number | null)[]> & { time: string[] } };
  const res = await fetchJson<Loc | Loc[]>(`https://api.open-meteo.com/v1/forecast?${q}`, 40_000);
  const locs = Array.isArray(res) ? res : [res];
  if (locs.length !== pts.length || !locs[0]?.hourly?.time?.length) throw new Error('격자 응답 부족');
  const times = locs[0].hourly.time.map((t) => `${t}Z`);
  const frames = times.map((_, k) => locs.map((l) => cellOf(GRID_HPA.map((hpa) => ({ hpa, spd: l.hourly[`wind_speed_${hpa}hPa`]?.[k] ?? null, dir: l.hourly[`wind_direction_${hpa}hPa`]?.[k] ?? null, temp: l.hourly[`temperature_${hpa}hPa`]?.[k] ?? null })))));
  return { def, times, frames, basis };
}

/* ---------------- 저장 ---------------- */

interface GridState {
  flightId: string;
  snap: { fetchedAt: string; data: GridData } | null;
  busy: boolean;
  error?: string;
}
export const useGrid = create<GridState>(() => ({ flightId: '', snap: null, busy: false }));

export async function loadGrid(flightId: string): Promise<void> {
  const r = (await (await getDB()).get('wxSnapshots', ['grid', flightId])) as unknown as { fetchedAt: string; data: GridData } | undefined;
  if (useActiveFlight.getState().flight.flightId !== flightId) return;
  useGrid.setState({ flightId, snap: r ? { fetchedAt: r.fetchedAt, data: r.data } : null, error: undefined });
}

/** 실패하면 이전 자료 유지 */
export async function refreshGrid(): Promise<void> {
  const { flight, ofp } = useActiveFlight.getState();
  const route = ofp?.parsed?.route;
  if (!isOnline() || !route?.length || useGrid.getState().busy) return;
  useGrid.setState({ busy: true, error: undefined });
  try {
    const data = await fetchGrid(route);
    const fetchedAt = new Date().toISOString();
    await (await getDB()).put('wxSnapshots', { type: 'grid', station: flight.flightId, fetchedAt, data } as never);
    if (useActiveFlight.getState().flight.flightId === flight.flightId) useGrid.setState({ flightId: flight.flightId, snap: { fetchedAt, data } });
  } catch (e) {
    useGrid.setState({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    useGrid.setState({ busy: false });
  }
}

/* ---------------- 그리기 계산 (순수 함수) ---------------- */

/** 칸 안 이중선형 보간. 밖이거나 빈 칸이면 null. u·v = 바람이 불어 가는 쪽 */
export function sample(g: GridDef, f: Cell[], lat: number, lon: number) {
  const y = (lat - g.lat0) / g.dLat;
  const x = (lon - g.lon0) / g.dLon;
  if (y < 0 || x < 0 || y > g.ny - 1 || x > g.nx - 1) return null;
  const j = Math.min(g.ny - 2, Math.floor(y));
  const i = Math.min(g.nx - 2, Math.floor(x));
  const [fy, fx] = [y - j, x - i];
  let [u, v, fl] = [0, 0, 0];
  for (const [dj, di, w] of [
    [0, 0, (1 - fy) * (1 - fx)],
    [0, 1, (1 - fy) * fx],
    [1, 0, fy * (1 - fx)],
    [1, 1, fy * fx],
  ]) {
    const c = f[(j + dj) * g.nx + i + di];
    if (!c) return null;
    const r = (c[1] * Math.PI) / 180;
    u -= w * c[0] * Math.sin(r);
    v -= w * c[0] * Math.cos(r);
    fl += w * c[2];
  }
  return { u, v, spd: Math.hypot(u, v), fl };
}

export interface JetPoint {
  lat: number;
  lon: number;
  spd: number;
  fl: number;
}

/** 제트 축: 센 격자점에서 시작해 바람을 따라 앞뒤로, 한 걸음마다 옆으로 가장 센 곳에 맞춤. 80 kt 아래면 끝 */
export function jetLines(g: GridDef, f: Cell[]): JetPoint[][] {
  const seeds = f
    .map((c, k) => ({ c, lat: g.lat0 + Math.floor(k / g.nx) * g.dLat, lon: g.lon0 + (k % g.nx) * g.dLon }))
    .filter((s) => s.c && s.c[0] >= JET_KT + 10)
    .sort((a, b) => b.c![0] - a.c![0]);
  const used: JetPoint[] = [];
  const near = (p: { lat: number; lon: number }, d: number) => used.some((q) => Math.abs(q.lat - p.lat) < d && Math.abs((q.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180)) < d * 1.3);
  const out: JetPoint[][] = [];
  const walk = (lat: number, lon: number, sign: 1 | -1) => {
    const pts: JetPoint[] = [];
    for (let k = 0; k < 160; k++) {
      let s = sample(g, f, lat, lon);
      if (!s || s.spd < JET_KT) break;
      // 바람에 직각인 쪽으로 ±0.6° 안에서 더 센 곳
      const cos = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
      const [nx, ny] = [-s.v / s.spd, s.u / s.spd];
      for (const o of [-0.6, -0.3, 0.3, 0.6]) {
        const t = sample(g, f, lat + ny * o, lon + (nx * o) / cos);
        if (t && t.spd > s.spd) {
          lat += (ny * o) / 2;
          lon += (nx * o) / cos / 2;
          s = sample(g, f, lat, lon) ?? s;
          break;
        }
      }
      if (near({ lat, lon }, g.dLat * 0.7)) break;
      if (pts.slice(0, -6).some((q) => Math.abs(q.lat - lat) < 0.4 && Math.abs(q.lon - lon) < 0.4)) break; // 제자리 돌기
      pts.push({ lat, lon, spd: s.spd, fl: s.fl });
      lat += (sign * s.v) / s.spd;
      lon += (sign * s.u) / s.spd / cos;
    }
    return pts;
  };
  for (const s of seeds) {
    if (out.length >= 5) break;
    if (near(s, g.dLat * 1.4)) continue;
    const back = walk(s.lat, s.lon, -1).reverse();
    const line = [...back.slice(0, -1), ...walk(s.lat, s.lon, 1)];
    if (line.length < 8) continue; // 약 8° 미만은 그리지 않음
    out.push(line);
    used.push(...line);
  }
  return out;
}

/** 등급 ≥ thr 인 구역: 격자점 값을 곧게 이은 등치선(삼각형 나누기)의 칠 다각형들과 바깥 선 */
export function areas(g: GridDef, f: Cell[], val: (c: NonNullable<Cell>) => number, thr: number) {
  const polys: [number, number][][] = [];
  const edges: [[number, number], [number, number]][] = [];
  const P = (j: number, i: number) => {
    const c = f[j * g.nx + i];
    return { p: [g.lat0 + j * g.dLat, g.lon0 + i * g.dLon] as [number, number], v: c ? val(c) : 0 };
  };
  for (let j = 0; j < g.ny - 1; j++)
    for (let i = 0; i < g.nx - 1; i++) {
      const q = [P(j, i), P(j, i + 1), P(j + 1, i + 1), P(j + 1, i)];
      for (const tri of [
        [q[0], q[1], q[2]],
        [q[0], q[2], q[3]],
      ]) {
        const poly: [number, number][] = [];
        const cut: [number, number][] = [];
        tri.forEach((a, k) => {
          const b = tri[(k + 1) % 3];
          if (a.v >= thr) poly.push(a.p);
          if (a.v >= thr !== b.v >= thr) {
            const t = (thr - a.v) / (b.v - a.v);
            const m: [number, number] = [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t];
            poly.push(m);
            cut.push(m);
          }
        });
        if (poly.length > 2) polys.push(poly);
        if (cut.length === 2) edges.push([cut[0], cut[1]]);
      }
    }
  return { polys, edges };
}
/** 구역 묶음마다 이름표 하나: 이웃한 격자점끼리 모아 무게중심·FL 범위 */
export function areaLabels(g: GridDef, f: Cell[], lv: 2 | 3 = 2) {
  const seen = new Set<number>();
  const out: { lat: number; lon: number; lv: number; lo: number; hi: number; n: number }[] = [];
  f.forEach((c0, k0) => {
    if (!c0 || c0[3] < lv || seen.has(k0)) return;
    const st = [k0];
    seen.add(k0);
    const ks: number[] = [];
    while (st.length) {
      const k = st.pop()!;
      ks.push(k);
      const [j, i] = [Math.floor(k / g.nx), k % g.nx];
      for (const [dj, di] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [y, x] = [j + dj, i + di];
        const n = y * g.nx + x;
        if (y < 0 || x < 0 || y >= g.ny || x >= g.nx || seen.has(n) || (f[n]?.[3] ?? 0) < lv) continue;
        seen.add(n);
        st.push(n);
      }
    }
    const cs = ks.map((k) => f[k]!);
    // 이름표는 무게중심에서 가장 가까운 실제 격자점 (구역 밖에 찍히지 않게)
    const my = ks.reduce((s, k) => s + Math.floor(k / g.nx), 0) / ks.length;
    const mx = ks.reduce((s, k) => s + (k % g.nx), 0) / ks.length;
    const b = ks.reduce((m, k) => (Math.hypot(Math.floor(k / g.nx) - my, (k % g.nx) - mx) < Math.hypot(Math.floor(m / g.nx) - my, (m % g.nx) - mx) ? k : m));
    out.push({ lat: g.lat0 + Math.floor(b / g.nx) * g.dLat, lon: g.lon0 + (b % g.nx) * g.dLon, lv: Math.max(...cs.map((c) => c[3])), lo: Math.min(...cs.map((c) => c[4])), hi: Math.max(...cs.map((c) => c[5])), n: ks.length });
  });
  return out.sort((a, b) => b.n - a.n);
}
