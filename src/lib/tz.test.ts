import { expect, it } from 'vitest';
import { CITY_KO } from '../features/joint/cities';
import { airportUtcMin, localText } from './tz';

it('서머타임까지 (LAX 11월 −8, 10월 −7 · SYD 10월 +11)', () => {
  expect(airportUtcMin('KLAX', '2026-11-20T13:20:00Z')).toBe(-480);
  expect(airportUtcMin('KLAX', '2026-10-09T13:41:00Z')).toBe(-420);
  expect(airportUtcMin('YSSY', '2026-10-23T00:00:00Z')).toBe(660);
  expect(airportUtcMin('XXXX', '2026-10-23T00:00:00Z')).toBeUndefined();
});
it('글', () => {
  expect(localText('2026-11-20T03:30:00Z', 540)).toBe('1230L · UTC+9');
  expect(localText('2026-11-20T15:40:00Z', 540)).toBe('21일 0040L · UTC+9');
  expect(localText('2026-11-20T03:30:00Z', -480)).toBe('19일 1930L · UTC−8');
  expect(localText('2026-11-20T03:30:00Z', 330)).toBe('0900L · UTC+5:30');
  expect(localText('2026-11-20T03:30:00Z', undefined)).toBeUndefined();
});
it('앱이 아는 공항은 모두 시간대가 있음', () => {
  expect(Object.keys(CITY_KO).filter((a) => airportUtcMin(a, '2026-11-20T00:00:00Z') === undefined)).toEqual([]);
});
