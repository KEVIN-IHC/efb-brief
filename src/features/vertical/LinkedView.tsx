// 플랜 + 버티컬 (D-116, 시안 8C): 북쪽 위 지도와 단면이 한 커서를 같이 씀. 어느 쪽을 끌어도 같이 움직임
import { useEffect } from 'react';
import { bearingDeg } from '../../lib/geo';
import { formatZ } from '../../lib/time';
import { interpolateAtFl } from '../weather/decode';
import { cursorAt, useCursor } from './cursor';
import { PlanView } from './PlanView';
import { useWxPick } from './useWxPick';
import { VerticalView } from './VerticalView';

export function LinkedView() {
  const { o, winds, proj, dev, now, pick } = useWxPick();
  const d = useCursor((s) => s.d);
  const total = o?.route.at(-1)?.cumDist ?? 0;
  const id = o ? `${o.header.flightNo}${o.header.date}` : '';
  // 처음엔 지금 위치, 비행 시간 밖이면 가운데
  useEffect(() => {
    if (!o) return;
    const ts = o.route.map((w) => Date.parse(w.eto) + dev * 60_000);
    const i = ts.findIndex((t) => t > now);
    const x = proj && i > 0 ? o.route[i - 1].cumDist + ((now - ts[i - 1]) / (ts[i] - ts[i - 1] || 1)) * (o.route[i].cumDist - o.route[i - 1].cumDist) : total / 2;
    useCursor.setState({ d: x });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!o) return null;
  const c = cursorAt(o, d ?? total / 2, dev);
  // 커서에서 가장 가까운 예보 지점 값
  const near = winds?.data.points.reduce<{ p: (typeof winds.data.points)[number]; dd: number } | null>((m, p) => {
    const w = o.route.find((x) => x.seq === p.seq);
    const dd = w && c ? Math.abs(w.cumDist - c.d) : Infinity;
    return !m || dd < m.dd ? { p, dd } : m;
  }, null);
  const at = near && near.dd < 400 ? pick(near.p) : null;
  const v = at && c ? interpolateAtFl(c.fl, at.levels) : null;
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
  return (
    <div className="lv">
      <PlanView linked title="플랜 + 버티컬" />
      <div className="lv-ro">
        {cells.map(([k, t]) => (
          <div key={k}>
            <span className="cell-k">{k}</span>
            <b className="mono">{t}</b>
          </div>
        ))}
      </div>
      <VerticalView linked />
    </div>
  );
}
