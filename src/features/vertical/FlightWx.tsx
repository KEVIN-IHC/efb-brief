// 기상차트 + 버티컬 (D-118): 큰 지도(손가락 확대·이동) 하나와 단면. 단면의 가로 위치 = 지도의 가로 위치, 커서도 하나
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { bearingDeg } from '../../lib/geo';
import { loadLand, type LandGeo } from '../../lib/land';
import { formatAgo, formatDayZ, formatZ } from '../../lib/time';
import { useSync } from '../../sync/syncManager';
import { useActiveFlight } from '../flight/activeFlight';
import { turbulenceZones } from '../ofp/turbulence';
import { interpolateAtFl } from '../weather/decode';
import { useWxExtra } from '../weather/extra';
import { freshness } from '../weather/freshness';
import { areaLabels, areas, jetLines, loadGrid, refreshGrid, useGrid, type Cell } from '../weather/grid';
import { nearLon, unwrapLons } from '../weather/route';
import { useWx } from '../weather/store';
import { cursorAt, useCursor } from './cursor';
import { colorClass, LEGEND, PARAMS, sampleAt, UNIT, valueOf, type Param, type Sample } from './PlanView';
import { clampView, MAP_W as W, nmOfX, routeMap, xOfNm, zoomAt, type ViewT } from './routeMap';
import { useWxPick } from './useWxPick';
import { VerticalView } from './VerticalView';
import { edrFromRaw, relLabel } from './wxTime';

type Layer = 'jet' | 'iso' | 'turb' | 'sig' | 'sfc' | 'sr' | 'pirep' | 'wpt';
const KEY = 'efb.flightwx';
const DEF: Record<Layer, boolean> = { jet: true, iso: false, turb: true, sig: true, sfc: true, sr: true, pirep: true, wpt: true };
const ONE: ViewT = { k: 1, tx: 0, ty: 0 };

export function FlightWx() {
  const { flight } = useActiveFlight();
  const { o, winds, proj, dev, now, pick } = useWxPick();
  const online = useSync((s) => s.online);
  const g = useGrid();
  const sigmets = useWx((s) => s.sigmets);
  const metars = useWx((s) => s.metars);
  const pireps = useWxExtra((s) => s.pirep);
  const curD = useCursor((s) => s.d);
  const [land, setLand] = useState<LandGeo | null>(null);
  const [idx0, setIdx] = useState<number | null>(null);
  const [tall, setTall] = useState(false);
  const [play, setPlay] = useState(false);
  const [param, setParam] = useState<Param>('wind');
  const [on, setOn] = useState(DEF);
  const [size, setSize] = useState({ w: 1000, h: 560 });
  const box = useRef<HTMLDivElement>(null);
  const [view, setViewState] = useState<ViewT>(ONE);
  const vt = useRef<ViewT>(ONE);
  const raf = useRef(0);
  const setView = (t: ViewT) => {
    vt.current = t;
    if (!raf.current)
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        setViewState(vt.current);
      });
  };
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    },
    [],
  );
  useEffect(() => {
    try {
      setOn({ ...DEF, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as object) });
    } catch {
      /* 기본값 */
    }
  }, []);
  const toggle = (l: Layer) => {
    const n = { ...on, [l]: !on[l] };
    setOn(n);
    try {
      localStorage.setItem(KEY, JSON.stringify(n));
    } catch {
      /* 저장 못 해도 동작 */
    }
  };
  useEffect(() => void loadLand().then(setLand, () => undefined), []);
  const has = !!o?.route.length;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.clientWidth && setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    // 휠 확대는 페이지 스크롤을 막아야 해서 직접 등록 (passive 아님). ctrl = 트랙패드 두 손가락 벌리기
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const s = W / r.width;
      setView(zoomAt(vt.current, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), (e.clientX - r.left) * s, (e.clientY - r.top) * s, (W * r.height) / r.width));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [has]);

  useEffect(() => {
    setIdx(null);
    setPlay(false);
    setView(ONE);
    void loadGrid(flight.flightId).then(() => {
      const s = useGrid.getState().snap;
      if (!s || Date.now() - Date.parse(s.fetchedAt) > 3 * 3_600_000) void refreshGrid();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight.flightId, online]);
  // 커서: 처음엔 지금 위치, 비행 시간 밖이면 가운데
  useEffect(() => {
    if (!o?.route.length) return;
    const ts = o.route.map((w) => Date.parse(w.eto) + dev * 60_000);
    const i = ts.findIndex((t) => t > now);
    useCursor.setState({ d: proj && i > 0 ? o.route[i - 1].cumDist + ((now - ts[i - 1]) / (ts[i] - ts[i - 1] || 1)) * (o.route[i].cumDist - o.route[i - 1].cumDist) : o.route[o.route.length - 1].cumDist / 2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flight.flightId, has]);

  const data = g.flightId === flight.flightId ? (g.snap?.data ?? null) : null;
  const times = useMemo(() => (data?.times ?? []).map((t) => Date.parse(t)), [data]);
  const nearest = times.length ? times.reduce((b, t, i) => (Math.abs(t - now) < Math.abs(times[b] - now) ? i : b), 0) : 0;
  const idx = Math.min(idx0 ?? nearest, Math.max(0, times.length - 1));
  const ms = times[idx] ?? now;
  useEffect(() => {
    if (!play || times.length < 2) return;
    const id = setInterval(() => setIdx((x) => ((x ?? nearest) + 1) % times.length), 1200);
    return () => clearInterval(id);
  }, [play, times, nearest]);

  const m = useMemo(() => (o?.route.length ? routeMap(o.route, size.h / size.w) : null), [o, size]);
  // 커서가 화면 밖이거나 크기가 바뀌어도 범위 안에
  useEffect(() => {
    if (m) setView(clampView(vt.current, m.H));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);

  const landD = useMemo(() => {
    if (!land || !m) return '';
    const out: string[] = [];
    const B = (c: number[], d: number) => m.base(c[1], c[0] + d).map((v) => v.toFixed(1)).join(',');
    for (const f of land.features) {
      const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
      for (const [ring] of polys) {
        if (!ring?.length) continue;
        const lo = ring.map((c) => c[0]);
        for (const d of [-360, 0, 360]) if (Math.max(...lo) + d > m.midLon - 170 && Math.min(...lo) + d < m.midLon + 170) out.push(`M${ring.map((c) => B(c, d)).join('L')}Z`);
      }
    }
    return out.join('');
  }, [land, m]);

  const calc = useMemo(() => {
    const f: Cell[] | undefined = data?.frames[idx];
    if (!data || !f || !m) return null;
    const pd = (polys: [number, number][][]) => polys.map((p) => `M${p.map(([a, b]) => m.base(a, b).map((v) => v.toFixed(1)).join(',')).join('L')}Z`).join('');
    const sev = areas(data.def, f, (c) => c[3], 2.5);
    const jets = jetLines(data.def, f);
    return {
      jets,
      jetD: jets.map((l) => `M${l.map((p) => m.base(p.lat, p.lon).map((v) => v.toFixed(1)).join(',')).join('L')}`),
      iso: [80, 120, 160].map((t) => pd(areas(data.def, f, (c) => c[0], t).polys)),
      turb: pd(areas(data.def, f, (c) => c[3], 1.5).polys),
      sev: pd(sev.polys),
      sevL: sev.edges.map(([a, b]) => `M${m.base(...a).join(',')}L${m.base(...b).join(',')}`).join(''),
      labels: areaLabels(data.def, f, 3).slice(0, 6),
    };
  }, [data, idx, m]);

  const samples = useMemo(() => (o && winds ? winds.data.points.map((p) => sampleAt(o, p, pick(p), 'plan')).filter((s): s is Sample => !!s) : []), [o, winds, pick]);

  /* ---------- 손가락: 한 손가락 = 이동(커서 위에서 시작하면 커서), 두 손가락 = 확대 ---------- */
  const fingers = useRef(new Map<number, [number, number]>());
  const mode = useRef<'pan' | 'cursor'>('pan');
  const moved = useRef(0);
  if (!o || !m) return null;
  const H = m.H;
  const S = (lat: number, lon: number): [number, number] => {
    const [x, y] = m.base(lat, lon);
    return [x * view.k + view.tx, y * view.k + view.ty];
  };
  const RP = (i: number) => S(m.pts[i].lat, m.pts[i].lon);
  const total = o.route[o.route.length - 1].cumDist;
  const c = cursorAt(o, curD ?? total / 2, dev);
  const cxy = c && (() => {
    const [a, b] = [RP(c.i), RP(c.i + 1)];
    return [a[0] + (b[0] - a[0]) * c.f, a[1] + (b[1] - a[1]) * c.f];
  })();
  const nearestOnRoute = (x: number, y: number) => {
    let best = { q: Infinity, d: 0 };
    for (let i = 0; i < m.pts.length - 1; i++) {
      const [a, b] = [RP(i), RP(i + 1)];
      const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
      const f = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l2));
      const q = (a[0] + (b[0] - a[0]) * f - x) ** 2 + (a[1] + (b[1] - a[1]) * f - y) ** 2;
      if (q < best.q) best = { q, d: o.route[i].cumDist + (o.route[i + 1].cumDist - o.route[i].cumDist) * f };
    }
    return best;
  };
  const px = W / size.w;
  const at = (e: RPE<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * W) / r.width];
  };
  const down = (e: RPE<SVGSVGElement>) => {
    const p = at(e);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 무시 */
    }
    if (!fingers.current.size) {
      moved.current = 0;
      mode.current = cxy && Math.hypot(p[0] - cxy[0], p[1] - cxy[1]) < 30 * px ? 'cursor' : 'pan';
    } else mode.current = 'pan';
    fingers.current.set(e.pointerId, p);
  };
  const move = (e: RPE<SVGSVGElement>) => {
    const prev = fingers.current.get(e.pointerId);
    if (!prev) return;
    const p = at(e);
    const all = [...fingers.current.entries()];
    moved.current += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    if (all.length === 2) {
      const other = all.find(([id]) => id !== e.pointerId)![1];
      const d0 = Math.hypot(prev[0] - other[0], prev[1] - other[1]) || 1;
      const d1 = Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
      const [mx, my] = [(p[0] + other[0]) / 2, (p[1] + other[1]) / 2];
      const t = { ...vt.current, tx: vt.current.tx + (p[0] - prev[0]) / 2, ty: vt.current.ty + (p[1] - prev[1]) / 2 };
      setView(zoomAt(t, d1 / d0, mx, my, H));
    } else if (all.length === 1) {
      if (mode.current === 'cursor') useCursor.setState({ d: nearestOnRoute(p[0], p[1]).d });
      else setView(clampView({ ...vt.current, tx: vt.current.tx + p[0] - prev[0], ty: vt.current.ty + p[1] - prev[1] }, H));
    }
    fingers.current.set(e.pointerId, p);
  };
  const up = (e: RPE<SVGSVGElement>) => {
    const p = fingers.current.get(e.pointerId);
    const last = fingers.current.size === 1;
    fingers.current.delete(e.pointerId);
    // 거의 안 움직인 누르기: 항로 가까이면 커서를 그곳으로
    if (p && last && e.type === 'pointerup' && moved.current < 8 * px) {
      const n = nearestOnRoute(p[0], p[1]);
      if (n.q < (36 * px) ** 2) useCursor.setState({ d: n.d });
    }
  };
  const zoomBtn = (f: number) => setView(zoomAt(vt.current, f, cxy && cxy[0] > 0 && cxy[0] < W ? cxy[0] : W / 2, cxy && cxy[1] > 0 && cxy[1] < H ? cxy[1] : H / 2, H));
  const link = m.linked
    ? { X: (nm: number) => xOfNm(m, nm) * view.k + view.tx, nm: (x: number) => nmOfX(m, (x - view.tx) / view.k) }
    : { X: (nm: number) => xOfNm(m, nm), nm: (x: number) => nmOfX(m, x) };

  /* ---------- 이름표 겹침 ---------- */
  const boxes: [number, number, number, number][] = [];
  const free = (x: number, y: number, w: number, h: number) => {
    if (x < 2 || y < 2 || x + w > W - 2 || y + h > H - 2 || boxes.some(([a, b, cc, d]) => x < a + cc && x + w > a && y < b + d && y + h > b)) return false;
    boxes.push([x, y, w, h]);
    return true;
  };
  boxes.push([0, 0, 60 * px, 150 * px]); // 확대 단추 자리
  const u = Math.max(1, px); // 좁은 화면에서도 글자가 너무 작아지지 않게
  const isFir = (w: { fir?: string }) => !!w.fir && !/^ADIZ/.test(w.fir);
  const wptLabels: JSX.Element[] = [];
  const rank = (i: number) => (i === 0 || i === o.route.length - 1 ? 0 : /^(TOC|TOD|ETP)/.test(o.route[i].name) ? 1 : isFir(o.route[i]) ? 2 : /^\d/.test(o.route[i].name) ? 4 : 3);
  if (on.wpt) {
    const fs = 11.5 * u;
    for (const i of o.route.map((_, n) => n).sort((a, b) => rank(a) - rank(b) || a - b)) {
      if (rank(i) > 2 && view.k < 1.6) continue;
      const w = o.route[i];
      const [x, y] = RP(i);
      if (x < 0 || x > W || y < 0 || y > H) continue;
      const name = isFir(w) ? `${w.fir!.slice(0, 4)} FIR` : w.name;
      const sub = `${formatZ(w.eto)}${view.k >= 2 && w.fl > 0 ? ` F${w.fl}` : ''}`;
      const bw = Math.max(name.length, sub.length) * fs * 0.64 + 4;
      for (const [dx, dy] of [[8, -2.3 * fs], [8, 6], [-bw - 8, -2.3 * fs], [-bw - 8, 6]]) {
        if (!free(x + dx, y + dy, bw, 2.2 * fs)) continue;
        wptLabels.push(
          <g key={w.seq}>
            <text x={x + dx} y={y + dy + fs} className={`pv-name ${rank(i) <= 2 ? 'key' : ''}`} style={{ fontSize: fs }}>
              {name}
            </text>
            <text x={x + dx} y={y + dy + fs * 2} className="pv-eto" style={{ fontSize: fs * 0.85 }}>
              {sub}
            </text>
          </g>,
        );
        break;
      }
    }
  }
  const jetLabels: JSX.Element[] = [];
  if (on.jet)
    calc?.jets.forEach((line, n) => {
      const top = line.reduce((b, p, i) => (p.spd > line[b].spd ? i : b), 0);
      for (const i of [top, ...line.map((_, x) => x).filter((x) => x % 12 === 4)]) {
        const [x, y] = S(line[i].lat, line[i].lon);
        if (!free(x - 36 * u, y - 16 * u, 72 * u, 32 * u)) continue;
        jetLabels.push(
          <g key={`${n}-${i}`} transform={`translate(${x} ${y}) scale(${u})`}>
            <rect x={-34} y={-15} width={68} height={30} rx={4} className="wc-jl" />
            <text y={-2} textAnchor="middle" className="wc-jt">
              {Math.round(line[i].spd / 5) * 5} KT
            </text>
            <text y={11} textAnchor="middle" className="wc-jt">
              FL{Math.round(line[i].fl / 10) * 10}
            </text>
          </g>,
        );
      }
    });
  const tform = `translate(${view.tx} ${view.ty}) scale(${view.k})`;
  const sigs = (sigmets?.data ?? []).filter((s) => Date.parse(s.validFrom) - 1_800_000 <= ms && ms <= Date.parse(s.validTo));
  const ap = Object.values(metars).filter((x) => x.data.lat != null && x.data.lon != null);
  const age = (t?: string | null) => (t ? formatAgo(t, now) : '없음');
  const gAge = g.flightId === flight.flightId ? g.snap?.fetchedAt : undefined;
  const oldMetar = ap.map((x) => x.data.obsTime).sort()[0];
  const LAYERS: { id: Layer; t: string; s: string; f: string }[] = [
    { id: 'jet', t: '제트', s: `계산 · ${age(gAge)}`, f: freshness('winds', gAge, now) },
    { id: 'iso', t: '등풍속', s: `계산 · ${age(gAge)}`, f: freshness('winds', gAge, now) },
    { id: 'turb', t: '난류 구역', s: `계산 · ${age(gAge)}`, f: freshness('winds', gAge, now) },
    { id: 'sig', t: 'SIGMET', s: `공식 · ${age(sigmets?.fetchedAt)}`, f: freshness('sigmet', sigmets?.fetchedAt, now) },
    { id: 'sfc', t: 'METAR', s: `공식 · ${age(oldMetar)}`, f: freshness('metar', oldMetar, now) },
    { id: 'pirep', t: 'PIREP', s: `공식 · ${age(pireps?.fetchedAt)}`, f: freshness('metar', pireps?.fetchedAt, now) },
    { id: 'sr', t: 'SR', s: 'OFP', f: 'ok' },
    { id: 'wpt', t: '지점', s: 'OFP', f: 'ok' },
  ];
  const near = c && winds?.data.points.reduce<{ p: (typeof winds.data.points)[number]; dd: number } | null>((b, p) => {
    const w = o.route.find((x) => x.seq === p.seq);
    const dd = w ? Math.abs(w.cumDist - c.d) : Infinity;
    return !b || dd < b.dd ? { p, dd } : b;
  }, null);
  const pa = near && near.dd < 400 ? pick(near.p) : null;
  const v = pa && c ? interpolateAtFl(c.fl, pa.levels) : null;
  const trk = c ? bearingDeg(o.route[c.i], o.route[c.i + 1]) : 0;
  const comp = v?.spd != null && v.dir != null ? -Math.round(v.spd * Math.cos(((v.dir - trk) * Math.PI) / 180)) : null;
  const cells: [string, string][] = c
    ? [
        ['구간', `${c.from} → ${c.to}`],
        ['시각', formatZ(new Date(c.eto).toISOString())],
        ['계획 FL', String(Math.round(c.fl / 10) * 10)],
        ['바람', v?.dir != null && v.spd != null ? `${String(Math.round(v.dir)).padStart(3, '0')}/${Math.round(v.spd)}` : '—'],
        ['앞/뒤', comp == null ? '—' : `${comp >= 0 ? '뒤' : '앞'} ${Math.abs(comp)}kt`],
        ['기온', v?.temp != null ? `${Math.round(v.temp)}°C` : '—'],
        ['남은 거리', `${Math.round(total - c.d)} NM`],
        ['MSA', c.msa ? `FL${c.msa}` : '—'],
      ]
    : [];
  const idxOf = new Map(o.route.map((w, i) => [w.seq, i]));
  const line = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, n) => RP(a + n).join(',')).join(' ');
  return (
    <div className="fw">
      <div className="fw-h">
        <h3>기상차트 + 단면</h3>
        <span className="wc-btns">
          <button className="btn small" onClick={() => setTall(!tall)}>
            {tall ? '보통 크기' : '크게'}
          </button>
          <button className="btn small" disabled={!online || g.busy} onClick={() => void refreshGrid()}>
            {g.busy ? '받는 중…' : online ? '갱신' : '오프라인'}
          </button>
        </span>
      </div>
      <div className="wc-layers" role="group" aria-label="레이어">
        {LAYERS.map((l) => (
          <button key={l.id} type="button" aria-pressed={on[l.id]} className={on[l.id] ? 'on' : ''} onClick={() => toggle(l.id)}>
            <span>
              <b>{l.t}</b>
              <small className={`fresh-${l.f}`}>{l.s}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="segmented" role="radiogroup" aria-label="항로 색">
        {PARAMS.map((p) => (
          <button key={p.id} role="radio" aria-checked={param === p.id} className={param === p.id ? 'on' : ''} onClick={() => setParam(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      <div ref={box} className={`fw-map ${tall ? 'tall' : ''}`}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="기상차트" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <g transform={tform} className="ns">
            <path d={landD} className="pv-land" />
            {on.iso && calc?.iso.map((d, i) => <path key={i} d={d} className="wc-iso" />)}
            {on.turb && calc && (
              <>
                <path d={calc.turb} className="wc-turb" />
                <path d={calc.sev} className="wc-turb sev" />
                <path d={calc.sevL} className="wc-turbl" />
              </>
            )}
            {on.jet && calc?.jetD.map((d, i) => <path key={`b${i}`} d={d} className="wc-jetb" />)}
            {on.jet && calc?.jetD.map((d, i) => <path key={i} d={d} className="wc-jet" />)}
          </g>
          {on.sig &&
            sigs.flatMap((s) =>
              s.polys.map((poly, j) => {
                const un = unwrapLons(poly.map(([lat, lon]) => ({ lat, lon })));
                if (!un.length) return null;
                const off = nearLon(un[0].lon, m.midLon) - un[0].lon;
                const q = un.map((p) => S(p.lat, p.lon + off));
                const cx = q.reduce((a, p) => a + p[0], 0) / q.length;
                const cy = q.reduce((a, p) => a + p[1], 0) / q.length;
                const t = `${s.hazard}${s.top ? ` ${s.base ? Math.round(s.base / 100) : 'SFC'}–${Math.round(s.top / 100)}` : ''}`;
                return (
                  <g key={`${s.id}${j}`}>
                    <polygon points={q.map((p) => p.join(',')).join(' ')} className="pv-sig">
                      <title>{s.raw}</title>
                    </polygon>
                    {free(cx - t.length * 3.6 * u, cy - 8 * u, t.length * 7.2 * u, 16 * u) && (
                      <text x={cx} y={cy + 4 * u} textAnchor="middle" className="fw-sigt" style={{ fontSize: 11.5 * u }}>
                        {t}
                      </text>
                    )}
                  </g>
                );
              }),
            )}
          {on.jet &&
            calc?.jets.map((l, i) => {
              const [a, b] = [S(l[l.length - 3].lat, l[l.length - 3].lon), S(l[l.length - 1].lat, l[l.length - 1].lon)];
              const r = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
              return <path key={i} d="M16,0L-2,-9L-2,9Z" transform={`translate(${b[0]} ${b[1]}) rotate(${r}) scale(${u})`} className="wc-jeta" />;
            })}
          {on.sr &&
            turbulenceZones(o.route).map((z, i) => {
              const [a, b] = [idxOf.get(z.from.seq) ?? 0, idxOf.get(z.to.seq) ?? 0];
              return <polyline key={i} points={line(a, Math.max(b, a + 1 < o.route.length ? a + 1 : a))} className={`pv-zone pv-zone-${z.level}`} style={{ strokeWidth: 20 * u }} />;
            })}
          <polyline points={line(0, m.pts.length - 1)} className="wc-route" style={{ strokeWidth: 9 * u, stroke: 'var(--panel)' }} />
          <polyline points={line(0, m.pts.length - 1)} className="wc-route" style={{ strokeWidth: 3 * u, stroke: 'var(--text-faint)' }} />
          {samples.slice(0, -1).map((s, n) => {
            const [a, b] = [idxOf.get(s.seq)!, idxOf.get(samples[n + 1].seq)!];
            const val = valueOf(s, param);
            return (
              <polyline key={s.seq} points={line(a, b)} className={`fw-seg pv-seg ${colorClass(val, param)}`} style={{ strokeWidth: 6 * u, fill: 'none' }}>
                <title>{`${s.name} FL${s.fl} · ${val ?? '—'}${UNIT[param]}`}</title>
              </polyline>
            );
          })}
          {o.route.map((w, i) => {
            const [x, y] = RP(i);
            return <circle key={w.seq} cx={x} cy={y} r={(rank(i) <= 2 ? 4.5 : 2.6) * u} className={`pv-dot ${rank(i) <= 2 ? 'key' : ''}`} style={{ strokeWidth: 1.6 * u }} />;
          })}
          {wptLabels}
          {jetLabels}
          {on.turb &&
            calc?.labels.map((l, i) => {
              const [x, y] = S(l.lat, l.lon);
              return free(x - 34 * u, y - 16 * u, 68 * u, 32 * u) ? (
                <text key={i} x={x} y={y - 3 * u} textAnchor="middle" className="wc-tl" style={{ fontSize: 12.5 * u }}>
                  강
                  <tspan x={x} dy={14 * u}>
                    {Math.round(l.lo / 10) * 10}–{Math.round(l.hi / 10) * 10}
                  </tspan>
                </text>
              ) : null;
            })}
          {on.pirep &&
            (pireps?.data ?? []).map((p) => {
              const edr = edrFromRaw(p.raw);
              if (!p.turb && edr == null) return null;
              const [x, y] = S(p.lat, nearLon(p.lon, m.midLon));
              if (x < 0 || x > W || y < 0 || y > H) return null;
              const sev = edr != null ? (edr >= 0.4 ? 3 : edr >= 0.2 ? 2 : 1) : /SEV|EXTRM/i.test(p.turb ?? '') ? 3 : /MOD/i.test(p.turb ?? '') ? 2 : 1;
              const k = 6 * u;
              return (
                <path key={p.id} d={`M${x},${y - k}L${x + k},${y + k * 0.7}L${x - k},${y + k * 0.7}Z`} className={`vv-pirep vv-turb-${sev}`}>
                  <title>{`FL${p.fl ?? '?'} ${formatZ(p.obsTime)} ${p.raw}`}</title>
                </path>
              );
            })}
          {on.sfc &&
            ap.map(({ data: d }) => {
              const [x, y] = S(d.lat!, nearLon(d.lon!, m.midLon));
              const spd = d.wspd ?? 0;
              const ten = Math.floor(Math.round(spd / 5) / 2);
              const r = typeof d.wdir === 'number' ? d.wdir : null;
              return (
                <g key={d.icao}>
                  <g transform={`translate(${x} ${y}) scale(${u})`}>
                    {r != null && spd >= 3 && (
                      <g transform={`rotate(${r})`} className="wc-barb">
                        <path d={`M0,0V-30${Array.from({ length: ten }, (_, n) => `M0,${-30 + n * 6}l10,-4`).join('')}${Math.round(spd / 5) % 2 ? `M0,${-30 + ten * 6}l6,-2.5` : ''}`} />
                      </g>
                    )}
                    <circle r={6} className={`wc-ap cat-${(d.fltCat ?? 'none').toLowerCase()}`}>
                      <title>{d.raw}</title>
                    </circle>
                  </g>
                  {free(x - 18 * u, y + 8 * u, 36 * u, 14 * u) && (
                    <text x={x} y={y + 19 * u} textAnchor="middle" className="pv-name" style={{ fontSize: 11 * u }}>
                      {d.icao}
                    </text>
                  )}
                </g>
              );
            })}
          {cxy && (
            <g className="lv-cur">
              {m.linked && <line x1={cxy[0]} x2={cxy[0]} y1={cxy[1]} y2={H} strokeDasharray="4 4" />}
              <circle cx={cxy[0]} cy={cxy[1]} r={10 * u} />
            </g>
          )}
          {!data && (
            <text x={W / 2} y={H - 16} textAnchor="middle" className="pv-name" style={{ fontSize: 14 * u }}>
              {g.busy ? '자료 받는 중…' : `제트·난류 자료 없음${g.error ? ` (${g.error})` : ''}`}
            </text>
          )}
        </svg>
        <div className="fw-zoom">
          <button type="button" aria-label="확대" onClick={() => zoomBtn(1.6)}>
            +
          </button>
          <button type="button" aria-label="축소" onClick={() => zoomBtn(1 / 1.6)}>
            −
          </button>
          <button type="button" aria-label="전체 보기" onClick={() => setView(ONE)}>
            전체
          </button>
        </div>
      </div>
      {times.length > 0 && (
        <div className="wc-time">
          <button className={`btn small ${play ? 'primary' : ''}`} onClick={() => setPlay(!play)} aria-label={play ? '멈춤' : '재생'}>
            {play ? '❚❚' : '▶'}
          </button>
          <input type="range" min={0} max={times.length - 1} value={idx} aria-label="기상차트 시각" onChange={(e) => (setPlay(false), setIdx(Number(e.target.value)))} />
          <span className="mono">
            <b>{formatDayZ(new Date(ms).toISOString())}</b> {relLabel(ms, now)}
          </span>
        </div>
      )}
      <div className="lv-ro">
        {cells.map(([k, t]) => (
          <div key={k}>
            <span className="cell-k">{k}</span>
            <b className="mono">{t}</b>
          </div>
        ))}
      </div>
      <VerticalView link={link} />
      <p className="wc-note">
        <span className="pv-key">
          {LEGEND[param].map(([cls, l]) => (
            <span key={l}>
              <i className={`vv-k ${cls}`} />
              {l}
            </span>
          ))}
        </span>{' '}
        {data?.basis === 'now' ? '지난 비행 — 지금 예보로 표시 · ' : ''}
        {g.error && data ? <span className="c-bad">갱신 실패({g.error}) — 이전 자료 · </span> : null}
        공식 = SIGMET·METAR·PIREP · 계산(참고) = 제트·난류·등풍속
      </p>
    </div>
  );
}
