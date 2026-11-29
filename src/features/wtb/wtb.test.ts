import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { _resetDBForTests, getDB } from '../../db/schema';
import { flatten } from './preprocess';
import { headMismatch, parseWtb, suspects, textToLines, toValue, wtbChecks } from './parse';
import { activeRevs, addWtb, listWtb, voidWtb } from './store';
import type { WtbRecord } from './types';

// 지어낸 값 (형식만 실제 전문과 같음). OCR이 실제로 냈던 오독 모양을 넣음
const TEXT = `ACARS BEGIN - 02JAN26 01:09:07
WT/BAL - ED STAT
REVO1 070999 02JAN 0108z ICN/LAX
ALL WEIGHT IN LBS (HL0000)
CREW 2/22 CGO 30000
PAX FO C70 ¥Y200 INFO2
TTL 272 POB 296
BW 630000 BI 101.5
SOW 650000 DOI 90.5
ZFW 730000 TOW 1030000 LAW 780000
TOF 300000 TIF 250000
MACZFW 32.3 MACTOW 36.4
WING FUEL 282000 TAIL FUEL | 20000
TTL FUEL 302000 TAXI FUEL 2000
ACTUAL PAYLOAD 80001
INFO CHKD BY HONG.GILDONG
//NOTICE-LIVE 1 DOG (AVIH) LDD IN BULK//
ACARS`;
const parse = (t = TEXT) => parseWtb(textToLines(t));

describe('WTB 읽기', () => {
  it('모든 칸', () => {
    const p = parse();
    expect(p.unsure).toEqual([]);
    expect(p.head).toEqual({ rev: 1, time: '0108', flightNo: '999', date: '02JAN', reg: 'HL0000', unit: 'lbs' });
    expect(p.v).toEqual({ cock: 2, cab: 22, F: 0, C: 70, Y: 200, INF: 2, ttl: 272, pob: 296, cgo: 30000, bw: 630000, bi: 101.5, sow: 650000, doi: 90.5, pld: 80001, zfw: 730000, zcg: 32.3, tow: 1030000, tcg: 36.4, law: 780000, tof: 300000, tif: 250000, wing: 282000, tail: 20000, fuel: 302000, taxi: 2000 });
    expect(p.notice).toBe('LIVE 1 DOG (AVIH) LDD IN BULK');
  });
  it('이름은 결과 어디에도 없음', () => expect(JSON.stringify(parse())).not.toContain('HONG'));
  it('NOTICE 없음·여러 줄', () => {
    expect(parse(TEXT.replace(/\/\/NOTICE.*\n/, '')).notice).toBe('');
    expect(parse(TEXT.replace('LDD IN BULK//', 'LDD\nIN BULK//\n//NOTICE-B//')).notice).toBe('LIVE 1 DOG (AVIH) LDD IN BULK\nB');
  });
  it('글자가 빠진 SOW = 확인 필요', () => {
    expect(parse(TEXT.replace('SOW 650000', 'SOW «50000')).unsure).toContain('sow');
    expect(parse(TEXT.replace('SOW 650000', 'SOW')).v.sow).toBeNull();
  });
  it('점 빠진 CG는 추측하지 않음', () => {
    const p = parse(TEXT.replace('MACZFW 32.3', 'MACZFW 323'));
    expect(p.v.zcg).toBeNull();
    expect(p.unsure).toContain('zcg');
  });
  it('정확도 낮은 낱말 = 확인 필요', () => {
    const l = textToLines('TOF 300000');
    l[0][1].conf = 30;
    expect(parseWtb(l).unsure).toContain('tof');
  });
  it('REV 줄을 못 읽으면 null', () => expect(parse(TEXT.replace('REVO1', 'XXXX')).head.rev).toBeNull());
});

describe('검산', () => {
  it('반올림 1은 따로, 2는 안 맞음', () => {
    const v = parse().v;
    expect(wtbChecks(v).map((c) => c.level)).toEqual(['round', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
    expect(wtbChecks({ ...v, pld: 80002 })[0].level).toBe('bad');
    expect(wtbChecks({ ...v, pob: 297 })[6].level).toBe('bad');
    expect(wtbChecks({ ...v, sow: null })[0].level).toBe('blank');
  });
  it('자신 있게 잘못 읽은 SOW', () => {
    const v = { ...parse().v, sow: 530000 };
    expect([...suspects(v)]).toEqual(['sow', 'pld']);
    expect(suspects(parse().v).size).toBe(0);
  });
  it('입력', () => {
    expect(toValue('zfw', '730,000')).toBe(730000);
    expect(toValue('zfw', '')).toBeNull();
    expect(toValue('zfw', '73O000')).toBeNull();
    expect(toValue('zcg', '32.3')).toBe(32.3);
  });
  it('OFP와 다른 비행', () => {
    const o = { flightNo: 'AAR999', std: '2026-01-02T03:40:00Z', reg: 'HL0000', unit: 'lbs' };
    expect(headMismatch(parse().head, o)).toEqual([]);
    expect(headMismatch(parse().head, { ...o, reg: 'HL1111', std: '2026-01-03T03:40:00Z' })).toHaveLength(2);
  });
});

describe('저장', () => {
  beforeEach(async () => {
    (await getDB()).close();
    _resetDBForTests();
    await new Promise((r) => (indexedDB.deleteDatabase('efb').onsuccess = r));
  });
  const base = (rev: number) => ({ ...parse(), flightId: 'F', rev, source: 'text' as const });
  it('높은 REV이 최종 — 나중에 옛 REV을 넣어도', async () => {
    for (const r of [1, 3, 2]) await addWtb(base(r));
    expect(activeRevs(await listWtb('F')).map((r) => r.rev)).toEqual([3, 2, 1]);
    expect(await listWtb('G')).toEqual([]);
  });
  it('취소해도 기록은 남음', async () => {
    await addWtb(base(1));
    await addWtb(base(40));
    await voidWtb(activeRevs(await listWtb('F'))[0]);
    expect(activeRevs(await listWtb('F')).map((r) => r.rev)).toEqual([1]);
    expect(await listWtb('F')).toHaveLength(3);
  });
  it('같은 REV은 나중 것', () => {
    const mk = (id: string, savedAt: string) => ({ ...base(1), id, savedAt }) as WtbRecord;
    expect(activeRevs([mk('b', '2026-01-02'), mk('a', '2026-01-01')]).map((r) => r.id)).toEqual(['b']);
  });
});

it('그림자 보정: 어두운 쪽 종이는 희게, 글자는 검게', () => {
  const g = new Uint8Array(40 * 40).map((_, i) => (i % 40 < 20 ? 90 : 220));
  g[20 * 40 + 5] = 30;
  const f = flatten(g, 40, 40, 3);
  expect(f[10 * 40 + 5]).toBe(255);
  expect(f[20 * 40 + 5]).toBeLessThan(40);
});
