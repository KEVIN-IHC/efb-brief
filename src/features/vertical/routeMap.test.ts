import { describe, expect, it } from 'vitest';
import { monotone, nmOfX, routeMap, xOfNm, zoomAt } from './routeMap';

const east = [
  { lat: 37, lon: 126, cumDist: 0 },
  { lat: 48, lon: 179, cumDist: 2500 },
  { lat: 45, lon: -150, cumDist: 3900 },
  { lat: 34, lon: -118, cumDist: 5500 },
];
const west = [...east].reverse().map((p) => ({ ...p, cumDist: 5500 - p.cumDist }));

describe('지도 ↔ 단면 같은 위치 (D-118)', () => {
  it('서→동은 왼쪽에서 오른쪽, 동→서는 오른쪽에서 왼쪽 — 지도 x와 같음', () => {
    for (const r of [east, west]) {
      const m = routeMap(r, 0.6);
      expect(m.linked).toBe(true);
      m.pts.forEach((p, i) => expect(m.xs[i]).toBeCloseTo(m.base(p.lat, p.lon)[0]));
      expect(nmOfX(m, xOfNm(m, 3000))).toBeCloseTo(3000);
    }
    const w = routeMap(west, 0.6);
    expect(w.xs[0]).toBeGreaterThan(w.xs[3]);
  });
  it('되돌아가는 지점이 있어도 한 방향', () => {
    for (const s of [1, -1]) {
      const r = monotone([0, 10, 8, 100, 95].map((x) => x * s), [0, 10, 15, 100, 110]);
      for (let i = 1; i < r.length; i++) expect((r[i] - r[i - 1]) * s).toBeGreaterThan(0);
    }
  });
  it('남북 비행은 거리로', () => {
    expect(routeMap([{ lat: -34, lon: 151, cumDist: 0 }, { lat: 37, lon: 126, cumDist: 4500 }], 0.6).linked).toBe(false);
  });
  it('확대: 누른 곳은 그 자리, 1~12배', () => {
    const t = zoomAt({ k: 1, tx: 0, ty: 0 }, 2, 500, 300, 600);
    expect((500 - t.tx) / t.k).toBeCloseTo(500);
    expect((300 - t.ty) / t.k).toBeCloseTo(300);
    expect(zoomAt(t, 100, 500, 300, 600).k).toBe(12);
    expect(zoomAt(t, 0.01, 500, 300, 600).k).toBe(1);
  });
});
