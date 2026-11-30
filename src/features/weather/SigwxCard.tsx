// 공식 SIGWX 차트 보기 (D-119): 구역·유효 시각 고르기, 손가락 확대·이동, 오프라인 저장
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { formatAgo, formatDayZ } from '../../lib/time';
import { useNow } from '../../lib/useNow';
import { useSync } from '../../sync/syncManager';
import { useActiveFlight } from '../flight/activeFlight';
import { relLabel } from '../vertical/wxTime';
import { AREA_KEY, bestTime, dropSigwx, isSaved, loadSigwx, readArea, replaceSigwx, SIGWX_AREAS, sigwxTimes, sigwxUrl } from './sigwx';

const ONE = { k: 1, x: 0, y: 0 };

export function SigwxCard() {
  const { flight, ofp } = useActiveFlight();
  const route = useMemo(() => ofp?.parsed?.route ?? [], [ofp]);
  const now = useNow(60_000);
  const online = useSync((s) => s.online);
  const key = `${flight.dep}-${flight.arr}`;
  const [area, setAreaState] = useState('m');
  useEffect(() => setAreaState(readArea(route, key)), [route, key]);
  const setArea = (a: string) => {
    setAreaState(a);
    try {
      localStorage.setItem(AREA_KEY, JSON.stringify({ ...(JSON.parse(localStorage.getItem(AREA_KEY) ?? '{}') as object), [key]: a }));
    } catch {
      /* 저장 못 해도 동작 */
    }
  };
  const hour = Math.floor(now / 3_600_000);
  const times = useMemo(() => sigwxTimes(hour * 3_600_000), [hour]);
  const mid = (Date.parse(flight.std) + Date.parse(flight.sta)) / 2;
  const [pick, setPick] = useState<number | null>(null);
  useEffect(() => setPick(null), [flight.flightId]);
  const cur = times.find((t) => t.valid === pick) ?? times[bestTime(times, mid, now)];
  const url = sigwxUrl(area, cur.valid);
  const [busy, setBusy] = useState(false);
  const [n, setN] = useState(0);
  // 어느 그림의 결과인지 같이 둠 — 저장된 그림은 효과(effect)보다 먼저 열려서, 따로 '받는 중'으로 되돌리면 멈춘 것처럼 보였음
  const imgKey = `${url}#${n}`;
  const [res, setRes] = useState<{ key: string; s: 'ok' | 'bad' }>({ key: '', s: 'bad' });
  const state = busy || res.key !== imgKey ? 'load' : res.s;
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const check = async () => {
    const r = await Promise.all(times.map(async (t) => [sigwxUrl(area, t.valid), await isSaved(sigwxUrl(area, t.valid))] as const));
    setSaved(Object.fromEntries(r));
  };
  // 보는 구역의 다른 시각도 미리 받음(오프라인용). 순서대로 — 한 장 약 1MB
  useEffect(() => {
    let alive = true;
    void (async () => {
      await check();
      if (!online) return;
      for (const t of times) {
        if (!alive) return;
        if (!(await isSaved(sigwxUrl(area, t.valid)))) await loadSigwx(sigwxUrl(area, t.valid));
      }
      if (alive) await check();
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area, times, online]);
  const again = async () => {
    setBusy(true);
    if (await replaceSigwx(url)) setN((x) => x + 1);
    setBusy(false);
    void check();
  };

  /* ---------- 확대·이동 ---------- */
  const box = useRef<HTMLDivElement>(null);
  const [v, setV] = useState(ONE);
  const vr = useRef(ONE);
  const [tall, setTall] = useState(false);
  const fingers = useRef(new Map<number, [number, number]>());
  const put = (t: typeof ONE) => {
    const b = box.current;
    const k = Math.max(1, Math.min(8, t.k));
    const lim = (p: number, size: number) => Math.max(size * (1 - k), Math.min(0, p));
    vr.current = b ? { k, x: lim(t.x, b.clientWidth), y: lim(t.y, b.clientHeight) } : ONE;
    setV(vr.current);
  };
  const zoom = (f: number, px: number, py: number) => {
    const t = vr.current;
    const k = Math.max(1, Math.min(8, t.k * f));
    put({ k, x: px - ((px - t.x) * k) / t.k, y: py - ((py - t.y) * k) / t.k });
  };
  const mid2 = (f: number) => box.current && zoom(f, box.current.clientWidth / 2, box.current.clientHeight / 2);
  useEffect(() => put(ONE), [area, tall]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const at = (e: RPE<HTMLDivElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const move = (e: RPE<HTMLDivElement>) => {
    const prev = fingers.current.get(e.pointerId);
    if (!prev) return;
    const p = at(e);
    const t = vr.current;
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      put({ ...t, x: t.x + (p[0] - prev[0]) / 2, y: t.y + (p[1] - prev[1]) / 2 });
      zoom(Math.hypot(p[0] - other[0], p[1] - other[1]) / (Math.hypot(prev[0] - other[0], prev[1] - other[1]) || 1), (p[0] + other[0]) / 2, (p[1] + other[1]) / 2);
    } else put({ ...t, x: t.x + p[0] - prev[0], y: t.y + p[1] - prev[1] });
    fingers.current.set(e.pointerId, p);
  };
  const up = (e: RPE<HTMLDivElement>) => void fingers.current.delete(e.pointerId);

  return (
    <section className="fw sw">
      <div className="fw-h">
        <h3>
          공식 SIGWX <span className="small muted">WAFC Washington · FL250–600</span>
        </h3>
        <span className="wc-btns">
          <button className="btn small" onClick={() => setTall(!tall)}>
            {tall ? '보통 크기' : '크게'}
          </button>
          <button className="btn small" disabled={!online || busy} onClick={() => void again()}>
            {online ? '다시 받기' : '오프라인'}
          </button>
        </span>
      </div>
      <div className="sw-ctl">
        <select className="input" aria-label="차트 구역" value={area} onChange={(e) => setArea(e.target.value)}>
          {SIGWX_AREAS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
        <div className="sw-times" role="radiogroup" aria-label="유효 시각">
          {times.map((t) => (
            <button key={t.valid} type="button" role="radio" aria-checked={t === cur} className={t === cur ? 'on' : ''} onClick={() => setPick(t.valid)}>
              <b className="mono">{formatDayZ(new Date(t.valid).toISOString())}</b>
              <small>
                {relLabel(t.valid, now)}
                {saved[sigwxUrl(area, t.valid)] ? ' · 저장됨' : ''}
              </small>
            </button>
          ))}
        </div>
      </div>
      <div
        ref={box}
        className={`fw-map sw-map ${tall ? 'tall' : ''}`}
        onPointerDown={(e) => {
          if ((e.target as Element).closest('button')) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* 무시 */
          }
          fingers.current.set(e.pointerId, at(e));
        }}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        <img
          key={imgKey}
          src={url}
          alt={`공식 SIGWX ${area.toUpperCase()} 유효 ${formatDayZ(new Date(cur.valid).toISOString())}`}
          draggable={false}
          style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})`, visibility: state === 'ok' ? 'visible' : 'hidden' }}
          onLoad={() => (setRes({ key: imgKey, s: 'ok' }), void check())}
          onError={() => (setRes({ key: imgKey, s: 'bad' }), void dropSigwx(url))}
        />
        {state !== 'ok' && <p className="sw-msg">{state === 'load' ? '차트 받는 중…' : online ? '차트를 받지 못함 — 다시 받기' : '이 시각 차트는 저장되지 않음'}</p>}
        <div className="fw-zoom">
          <button type="button" aria-label="확대" onClick={() => mid2(1.6)}>
            +
          </button>
          <button type="button" aria-label="축소" onClick={() => mid2(1 / 1.6)}>
            −
          </button>
          <button type="button" aria-label="전체 보기" onClick={() => put(ONE)}>
            전체
          </button>
        </div>
      </div>
      <p className="wc-note">
        발표 기준 <span className="mono">{formatDayZ(new Date(cur.issued).toISOString())}</span> ({formatAgo(new Date(cur.issued).toISOString(), now)}) · 유효 시각은 <b>차트 안 VALID</b>로 확인
      </p>
    </section>
  );
}
