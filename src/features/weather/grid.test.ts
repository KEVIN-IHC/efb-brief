import { describe, expect, it } from 'vitest';
import { areaLabels, areas, cellOf, gridFor, jetLines, sample, type Cell, type GridDef } from './grid';

const g: GridDef = { lat0: 20, lon0: 140, dLat: 5, dLon: 10, ny: 9, nx: 12 };
// 위도 40을 축으로 서풍 150 kt, 멀어질수록 약함
const westerly: Cell[] = Array.from({ length: g.ny * g.nx }, (_, k) => [Math.max(10, 150 - Math.abs(20 + Math.floor(k / g.nx) * 5 - 40) * 10), 270, 340, 0, 0, 0]);

describe('기상차트 격자 (D-116)', () => {
  it('격자: 120점 이하, 날짜변경선을 이어 붙임', () => {
    const d = gridFor([{ lat: 37, lon: 126 }, { lat: 48, lon: 179 }, { lat: 45, lon: -150 }, { lat: 34, lon: -118 }]);
    expect(d.nx * d.ny).toBeLessThanOrEqual(120);
    expect(d.lon0).toBe(116);
    expect(d.lon0 + d.dLon * (d.nx - 1)).toBeCloseTo(252);
  });
  it('보간: 서풍은 동쪽으로', () => {
    const s = sample(g, westerly, 40, 155)!;
    expect(s.u).toBeCloseTo(150);
    expect(s.v).toBeCloseTo(0);
    expect(sample(g, westerly, 10, 155)).toBeNull();
  });
  it('제트 축: 위도 40 근처 한 줄, 서 → 동', () => {
    const l = jetLines(g, westerly);
    expect(l).toHaveLength(1);
    expect(l[0].every((p) => Math.abs(p.lat - 40) < 1.5)).toBe(true);
    expect(l[0][l[0].length - 1].lon - l[0][0].lon).toBeGreaterThan(80);
    expect(jetLines(g, westerly.map(() => [60, 270, 340, 0, 0, 0] as Cell))).toEqual([]);
  });
  it('빈 값이 있어도 멈추지 않음', () => {
    expect(() => jetLines(g, westerly.map((c, i) => (i % 5 ? c : null)))).not.toThrow();
    // 아래층(500→400) 시어는 난류로 세지 않음
    expect(cellOf([{ hpa: 500, spd: 10, dir: 90, temp: -20 }, { hpa: 400, spd: 100, dir: 270, temp: -30 }])![3]).toBe(0);
    expect(cellOf([{ hpa: 250, spd: 10, dir: 90, temp: -50 }, { hpa: 200, spd: 100, dir: 270, temp: -50 }])![3]).toBe(3);
    expect(cellOf([{ hpa: 250, spd: null, dir: null, temp: null }])).toBeNull();
  });
  it('난류 구역: 등치선·이름표 하나', () => {
    const f = westerly.map((c, k) => (k === 5 * g.nx + 6 || k === 5 * g.nx + 7 ? ([90, 270, 340, 2, 300, 390] as Cell) : c));
    expect(areas(g, f, (c) => c[3], 1.5).polys.length).toBeGreaterThan(0);
    expect(areaLabels(g, f)).toMatchObject([{ lv: 2, lo: 300, hi: 390, n: 2 }]);
    expect(areas(g, westerly, (c) => c[3], 1.5).polys).toEqual([]);
  });
});
