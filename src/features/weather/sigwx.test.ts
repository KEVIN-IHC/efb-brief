import { describe, expect, it } from 'vitest';
import { bestTime, sigwxArea, sigwxTimes, sigwxUrl } from './sigwx';

const t = (s: string) => Date.parse(s);
const iso = (n: number) => new Date(n).toISOString().slice(0, 13);

describe('공식 SIGWX 차트 (D-119)', () => {
  it('유효 시각: 올라온 것까지만 (발표 기준 + 7시간)', () => {
    expect(sigwxTimes(t('2026-11-30T12:52:00Z')).map((x) => iso(x.valid))).toEqual(['2026-11-30T12', '2026-11-30T18', '2026-12-01T00']);
    expect(sigwxTimes(t('2026-11-30T13:05:00Z')).map((x) => iso(x.valid)).at(-1)).toBe('2026-12-01T06');
    expect(iso(sigwxTimes(t('2026-11-30T12:52:00Z'))[0].issued)).toBe('2026-11-29T12');
    for (let h = 0; h < 48; h++) expect(sigwxTimes(t('2026-11-30T00:10:00Z') + h * 3_600_000).length).toBeGreaterThanOrEqual(2);
  });
  it('주소: 파일 시 = 유효 시, 날짜마다 다른 주소', () => {
    expect(sigwxUrl('m', t('2026-12-01T00:00:00Z'))).toBe('https://aviationweather.gov/data/products/swh/00_sigwx_hi_m.gif?valid=2026-12-01T00');
  });
  it('구역: 인천–LA M, 인천–시드니 F', () => {
    expect(sigwxArea([{ lat: 37, lon: 126 }, { lat: 50, lon: 180 }, { lat: 34, lon: -118 }])).toBe('m');
    expect(sigwxArea([{ lat: -34, lon: 151 }, { lat: 37, lon: 126 }])).toBe('f');
    expect(sigwxArea([{ lat: 37, lon: 126 }, { lat: 60, lon: 60 }, { lat: 50, lon: 8 }])).toBe('g');
  });
  it('처음 고르는 시각: 비행 가운데 → 범위 밖이면 지금', () => {
    const now = t('2026-11-30T12:52:00Z');
    const l = sigwxTimes(now);
    expect(bestTime(l, t('2026-11-30T19:00:00Z'), now)).toBe(1);
    expect(bestTime(l, t('2026-12-01T06:00:00Z'), now)).toBe(2);
    expect(bestTime(l, t('2026-11-27T08:00:00Z'), now)).toBe(0);
  });
});
