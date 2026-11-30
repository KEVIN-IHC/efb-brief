// 기상차트 (D-116, 시안 15 A+B): 레이어 목록 + 넓은 지도 + 시간 막대
import { useEffect, useMemo, useState } from 'react';
import { loadLand, type LandGeo } from '../../lib/land';
import { formatAgo, formatDayZ } from '../../lib/time';
import { useSync } from '../../sync/syncManager';
import { useActiveFlight } from '../flight/activeFlight';
import { useWxPick } from '../vertical/useWxPick';
import { relLabel } from '../vertical/wxTime';
import { freshness } from './freshness';
import { areaLabels, areas, jetLines, loadGrid, refreshGrid, useGrid, type Cell } from './grid';
import { nearLon, unwrapLons } from './route';
import { useWx } from './store';

const W = 1000;
type Layer = 'jet' | 'iso' | 'turb' | 'sig' | 'sfc';
const KEY = 'efb.wxchart';
const DEF: Record<Layer, boolean> = { jet: true, iso: true, turb: true, sig: true, sfc: true };

export function WxChart() {
  const { flight } = useActiveFlight();
  const { o, posAt, now } = useWxPick();
  const online = useSync((s) => s.online);
  const g = useGrid();
  const sigmets = useWx((s) => s.sigmets);
  const metars = useWx((s) => s.metars);
  const [land, setLand] = useState<LandGeo | null>(null);
  const [k, setK] = useState<number | null>(null);
  const [wide, setWide] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [play, setPlay] = useState(false);
  const [on, setOn] = useState<Record<Layer, boolean>>(() => {
    try {
      return { ...DEF, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as object) };
    } catch {
      return DEF;
    }
  });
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
  // 저장된 격자를 읽고, 없거나 3시간 지났으면 받기 (카드를 볼 때만)
  useEffect(() => {
    setK(null);
    setPlay(false);
    void loadGrid(flight.flightId).then(() => {
      const s = useGrid.getState().snap;
      if (!s || Date.now() - Date.parse(s.fetchedAt) > 3 * 3_600_000) void refreshGrid();
    });
  }, [flight.flightId, online]);

  const data = g.flightId === flight.flightId ? (g.snap?.data ?? null) : null;
  const times = useMemo(() => (data?.times ?? []).map((t) => Date.parse(t)), [data]);
  const nearest = times.length ? times.reduce((b, t, i) => (Math.abs(t - now) < Math.abs(times[b] - now) ? i : b), 0) : 0;
  const idx = Math.min(k ?? nearest, Math.max(0, times.length - 1));
  const ms = times[idx] ?? now;
  useEffect(() => {
    if (!play || times.length < 2) return;
    const id = setInterval(() => setK((x) => ((x ?? nearest) + 1) % times.length), 1200);
    return () => clearInterval(id);
  }, [play, times, nearest]);

  const v = useMemo(() => {
    if (!o?.route.length) return null;
    const pts = unwrapLons(o.route.map((w) => ({ lat: w.lat, lon: w.lon, name: w.name, fir: w.fir })));
    const la = pts.map((p) => p.lat);
    const lo = pts.map((p) => p.lon);
    const [s, n, w, e] = [Math.max(-80, Math.min(...la) - 11), Math.min(80, Math.max(...la) + 11), Math.min(...lo) - 9, Math.max(...lo) + 9];
    // 비율은 지도 가운데 위도 기준, 높이 340~640
    const kx = Math.cos((((s + n) / 2) * Math.PI) / 180);
    let sc = W / ((e - w) * kx);
    let H = (n - s) * sc;
    if (H > 640) {
      sc = 640 / (n - s);
      H = 640;
    }
    H = Math.max(340, Math.round(H));
    const ox = (W - (e - w) * kx * sc) / 2;
    const oy = (H - (n - s) * sc) / 2;
    const P = (lat: number, lon: number): [number, number] => [+(ox + (lon - w) * kx * sc).toFixed(1), +(oy + (n - lat) * sc).toFixed(1)];
    const mid = (w + e) / 2;
    return { pts, H, P, mid, w, e, s, n };
  }, [o]);

  const landD = useMemo(() => {
    if (!land || !v) return '';
    const out: string[] = [];
    for (const f of land.features) {
      const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
      for (const [ring] of polys) {
        if (!ring?.length) continue;
        const lo = ring.map((c) => c[0]);
        const la = ring.map((c) => c[1]);
        if (Math.max(...la) < v.s - 6 || Math.min(...la) > v.n + 6) continue;
        for (const d of [-360, 0, 360]) if (Math.max(...lo) + d > v.w - 20 && Math.min(...lo) + d < v.e + 20) out.push(`M${ring.map((c) => v.P(c[1], c[0] + d).join(',')).join('L')}Z`);
      }
    }
    return out.join('');
  }, [land, v]);

  const calc = useMemo(() => {
    const f: Cell[] | undefined = data?.frames[idx];
    if (!data || !f) return null;
    return { jets: jetLines(data.def, f), iso: [80, 120, 160].map((t) => areas(data.def, f, (c) => c[0], t)), turb: areas(data.def, f, (c) => c[3], 1.5), sev: areas(data.def, f, (c) => c[3], 2.5), labels: areaLabels(data.def, f, 3).slice(0, 6) };
  }, [data, idx]);

  if (!o || !v) return null;
  const { P, H } = v;
  const pd = (polys: [number, number][][]) => polys.map((p) => `M${p.map(([a, b]) => P(a, b).join(',')).join('L')}Z`).join('');
  const ed = (es: [[number, number], [number, number]][]) => es.map(([a, b]) => `M${P(a[0], a[1]).join(',')}L${P(b[0], b[1]).join(',')}`).join('');
  const sigs = (sigmets?.data ?? []).filter((s) => Date.parse(s.validFrom) - 1_800_000 <= ms && ms <= Date.parse(s.validTo));
  const pos = posAt(ms);
  const m = Object.values(metars).filter((x) => x.data.lat != null && x.data.lon != null);
  const age = (t?: string) => (t ? formatAgo(t, now) : '없음');
  const gAge = g.flightId === flight.flightId ? g.snap?.fetchedAt : undefined;
  const oldMetar = m.map((x) => x.data.obsTime).sort()[0];
  const LAYERS: { id: Layer; t: string; s: string; f: string }[] = [
    { id: 'jet', t: '제트', s: `모델 계산 · ${age(gAge)}`, f: freshness('winds', gAge, now) },
    { id: 'iso', t: '등풍속 80·120·160', s: `모델 · ${age(gAge)}`, f: freshness('winds', gAge, now) },
    { id: 'turb', t: '난류 지수', s: `옅음 중 · 진함 강 · ${age(gAge)}`, f: freshness('winds', gAge, now) },
    { id: 'sig', t: 'SIGMET', s: `공식 AWC · ${age(sigmets?.fetchedAt)}`, f: freshness('sigmet', sigmets?.fetchedAt, now) },
    { id: 'sfc', t: '공항 METAR', s: `공식 AWC · ${age(oldMetar)}`, f: freshness('metar', oldMetar, now) },
  ];
  // 이름표가 겹치지 않게 (제트 먼저)
  const boxes: [number, number, number, number][] = [];
  const free = (x: number, y: number, w: number, h: number) => {
    if (x < 2 || y < 2 || x + w > W - 2 || y + h > H - 2 || boxes.some(([a, b, c, d]) => x < a + c && x + w > a && y < b + d && y + h > b)) return false;
    boxes.push([x, y, w, h]);
    return true;
  };
  const jetLabels: JSX.Element[] = [];
  if (on.jet)
    calc?.jets.forEach((line, i) => {
      const top = line.reduce((b, p, n) => (p.spd > line[b].spd ? n : b), 0);
      for (const n of [top, ...line.map((_, x) => x).filter((x) => x % 14 === 4)]) {
        const p = line[n];
        const [x, y] = P(p.lat, p.lon);
        if (!free(x - 37, y - 17, 74, 34)) continue;
        jetLabels.push(
          <g key={`${i}-${n}`}>
            <rect x={x - 35} y={y - 15} width={70} height={30} rx={4} className="wc-jl" />
            <text x={x} y={y - 2} textAnchor="middle" className="wc-jt">
              {Math.round(p.spd / 5) * 5} KT
            </text>
            <text x={x} y={y + 11} textAnchor="middle" className="wc-jt">
              FL{Math.round(p.fl / 10) * 10}
            </text>
          </g>,
        );
      }
    });
  const arrow = (line: { lat: number; lon: number }[]) => {
    const [a, b] = [P(line[line.length - 3].lat, line[line.length - 3].lon), P(line[line.length - 1].lat, line[line.length - 1].lon)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [dx, dy] = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    return `M${b[0] + dx * 16},${b[1] + dy * 16}L${b[0] - dy * 9},${b[1] + dx * 9}L${b[0] + dy * 9},${b[1] - dx * 9}Z`;
  };
  return (
    <section className={`card flush wc ${wide ? 'wide' : ''}`}>
      <div className="card-title pad">
        <h3>기상차트</h3>
        <span className="wc-btns">
          <button className="btn small" onClick={() => setWide(!wide)}>
            {wide ? '목록 보기' : '넓게'}
          </button>
          <button className="btn small" onClick={() => setZoom(zoom >= 3 ? 1 : zoom + 1)} aria-label="확대">
            {zoom}×
          </button>
          <button className="btn small" disabled={!online || g.busy} onClick={() => void refreshGrid()}>
            {g.busy ? '받는 중…' : online ? '갱신' : '오프라인'}
          </button>
        </span>
      </div>
      <div className="wc-body">
        <div className="wc-layers" role="group" aria-label="레이어">
          {LAYERS.map((l) => (
            <button key={l.id} type="button" aria-pressed={on[l.id]} className={on[l.id] ? 'on' : ''} onClick={() => toggle(l.id)}>
              <i className={`wc-sw wc-sw-${l.id}`} />
              <span>
                <b>{l.t}</b>
                <small className={`fresh-${l.f}`}>{l.s}</small>
              </span>
            </button>
          ))}
        </div>
        <div className="wc-main">
          <div className="wc-scroll">
            <svg viewBox={`0 0 ${W} ${H}`} className="wc-svg" style={{ width: `${zoom * 100}%` }} role="img" aria-label="기상차트">
              <rect width={W} height={H} className="pv-sea" />
              <path d={landD} className="pv-land" />
              {on.iso && calc?.iso.map((a, i) => <path key={i} d={pd(a.polys)} className="wc-iso" />)}
              {on.turb && calc && (
                <>
                  <path d={pd(calc.turb.polys)} className="wc-turb" />
                  <path d={pd(calc.sev.polys)} className="wc-turb sev" />
                  <path d={ed(calc.sev.edges)} className="wc-turbl" />
                </>
              )}
              {on.sig &&
                sigs.flatMap((s) =>
                  s.polys.map((poly, j) => {
                    const u = unwrapLons(poly.map(([lat, lon]) => ({ lat, lon })));
                    const off = nearLon(u[0].lon, v.mid) - u[0].lon;
                    const q = u.map((p) => P(p.lat, p.lon + off));
                    return (
                      <g key={`${s.id}${j}`}>
                        <polygon points={q.map((p) => p.join(',')).join(' ')} className="pv-sig">
                          <title>{s.raw}</title>
                        </polygon>
                      </g>
                    );
                  }),
                )}
              {on.jet &&
                calc?.jets.map((l, i) => (
                  <g key={i}>
                    <polyline points={l.map((p) => P(p.lat, p.lon).join(',')).join(' ')} className="wc-jetb" />
                    <polyline points={l.map((p) => P(p.lat, p.lon).join(',')).join(' ')} className="wc-jet" />
                    <path d={arrow(l)} className="wc-jeta" />
                  </g>
                ))}
              <polyline points={v.pts.map((p) => P(p.lat, p.lon).join(',')).join(' ')} className="wc-route" />
              {jetLabels}
              {on.turb &&
                calc?.labels.map((l, i) => {
                  const [x, y] = P(l.lat, l.lon);
                  return free(x - 36, y - 17, 72, 34) ? (
                    <text key={i} x={x} y={y - 3} textAnchor="middle" className="wc-tl">
                      강
                      <tspan x={x} dy="14">
                        {Math.round(l.lo / 10) * 10}–{Math.round(l.hi / 10) * 10}
                      </tspan>
                    </text>
                  ) : null;
                })}
              {on.sfc &&
                m.map(({ data: d }) => {
                  const [x, y] = P(d.lat!, nearLon(d.lon!, v.mid));
                  const spd = d.wspd ?? 0;
                  const ten = Math.floor(Math.round(spd / 5) / 2);
                  const five = Math.round(spd / 5) % 2;
                  const r = typeof d.wdir === 'number' ? d.wdir : null;
                  return (
                    <g key={d.icao}>
                      {r != null && spd >= 3 && (
                        <g transform={`translate(${x} ${y}) rotate(${r})`} className="wc-barb">
                          <path d={`M0,0V-30${Array.from({ length: ten }, (_, n) => `M0,${-30 + n * 6}l10,-4`).join('')}${five ? `M0,${-30 + ten * 6}l6,-2.5` : ''}`} />
                        </g>
                      )}
                      <circle cx={x} cy={y} r={6} className={`wc-ap cat-${(d.fltCat ?? 'none').toLowerCase()}`}>
                        <title>{d.raw}</title>
                      </circle>
                      {free(x - 18, y + 7, 36, 15) && (
                        <text x={x} y={y + 19} textAnchor="middle" className="pv-name" style={{ fontSize: 11 }}>
                          {d.icao}
                        </text>
                      )}
                    </g>
                  );
                })}
              {pos && <circle cx={P(pos.lat, nearLon(pos.lon, v.mid))[0]} cy={P(pos.lat, nearLon(pos.lon, v.mid))[1]} r={9} className="wc-pos" />}
              {!data && (
                <text x={W / 2} y={H - 16} textAnchor="middle" className="pv-name" style={{ fontSize: 15 }}>
                  {g.busy ? '모델 자료 받는 중…' : `제트·난류 자료 없음${g.error ? ` (${g.error})` : ''}`}
                </text>
              )}
            </svg>
          </div>
          {times.length > 0 && (
            <div className="wc-time">
              <button className={`btn small ${play ? 'primary' : ''}`} onClick={() => setPlay(!play)} aria-label={play ? '멈춤' : '재생'}>
                {play ? '❚❚' : '▶'}
              </button>
              <input type="range" min={0} max={times.length - 1} value={idx} aria-label="기상차트 시각" onChange={(e) => (setPlay(false), setK(Number(e.target.value)))} />
              <span className="mono">
                <b>{formatDayZ(new Date(ms).toISOString())}</b> {relLabel(ms, now)}
              </span>
            </div>
          )}
          <p className="wc-note">
            {data?.basis === 'now' && '비행이 예보 범위 밖 — 지금 예보. '}
            {g.error && data ? <span className="c-bad">갱신 실패({g.error}) — 이전 자료. </span> : null}
            제트·난류 = Open-Meteo 모델로 앱이 계산(임시 기준), 공식 SIGWX 아님
          </p>
        </div>
      </div>
    </section>
  );
}
