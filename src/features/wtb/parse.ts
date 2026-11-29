// WTB 글자 → 칸. OCR 낱말(자리·정확도)과 붙여넣은 글을 같은 규칙으로 읽음.
// 확인자 이름(INFO CHKD BY)은 읽지 않고 저장하지 않음
import { DEC_KEYS, WTB_KEYS, type Box, type WtbHead, type WtbKey, type WtbParsed, type WtbValues } from './types';

export interface Word {
  text: string;
  conf: number; // 0~100
  box?: Box;
}

/** OCR이 숫자 자리에서 자주 바꾸는 글자 */
const digits = (s: string) => s.replace(/[OQD]/gi, '0').replace(/[Il|]/g, '1').replace(/[,\s]/g, '');
const D = '[0-9OQoIl|]'; // 'D'는 뺌 — SOW 값이 비면 옆 칸 이름 DOI를 숫자로 읽음
const N = `(${D}[${D.slice(1, -1)},]*)`;
const DEC = `(${D}{1,3}\\.${D})`;

type Rule = { re: RegExp; keys: WtbKey[] };
const RULES: Rule[] = [
  { re: new RegExp(`\\bCREW\\s*${N}\\s*/\\s*${N}`), keys: ['cock', 'cab'] },
  { re: new RegExp(`\\bPAX\\s*F\\s*${N}\\s*C\\s*${N}\\s*[Y¥V]+\\s*${N}\\s*INF\\s*${N}`), keys: ['F', 'C', 'Y', 'INF'] },
  { re: new RegExp(`\\bTTL\\s+${N}\\s*POB`), keys: ['ttl'] },
  { re: new RegExp(`\\bPOB\\s+${N}`), keys: ['pob'] },
  { re: new RegExp(`\\bCGO\\s+${N}`), keys: ['cgo'] },
  { re: new RegExp(`\\bBW\\s+${N}`), keys: ['bw'] },
  { re: new RegExp(`\\bBI\\s+${DEC}`), keys: ['bi'] },
  { re: new RegExp(`\\bSOW\\s+[^0-9A-Z]?${N}`), keys: ['sow'] },
  { re: new RegExp(`\\bDOI\\s+${DEC}`), keys: ['doi'] },
  { re: new RegExp(`\\bZFW\\s+${N}`), keys: ['zfw'] },
  { re: new RegExp(`\\bTOW\\s+${N}`), keys: ['tow'] },
  { re: new RegExp(`\\bL[AD]W\\s+${N}`), keys: ['law'] },
  { re: new RegExp(`\\bTOF\\s+${N}`), keys: ['tof'] },
  { re: new RegExp(`\\bTIF\\s+${N}`), keys: ['tif'] },
  { re: new RegExp(`\\bMACZFW\\s+${DEC}`), keys: ['zcg'] },
  { re: new RegExp(`\\bMACTOW\\s+${DEC}`), keys: ['tcg'] },
  { re: new RegExp(`\\bWING\\s+FUEL\\s+[|]?\\s*${N}`), keys: ['wing'] },
  { re: new RegExp(`\\bTAIL\\s+FUEL\\s+[|]?\\s*${N}`), keys: ['tail'] },
  { re: new RegExp(`\\bTTL\\s+FUEL\\s+${N}`), keys: ['fuel'] },
  { re: new RegExp(`\\bTAXI\\s+FUEL\\s+${N}`), keys: ['taxi'] },
  { re: new RegExp(`\\bPAYLOAD\\s+${N}`), keys: ['pld'] },
];
/** 이 칸은 5~7자리가 아니면 글자가 빠진 것으로 봄 */
const SIX: ReadonlySet<WtbKey> = new Set(['bw', 'sow', 'zfw', 'tow', 'law']);
const CONF_MIN = 60;
/** 검산식에 없는 칸은 틀려도 잡을 방법이 없어 더 엄격하게 (임시값) */
const CONF_MIN_UNCHECKED = 85;
const UNCHECKED: ReadonlySet<WtbKey> = new Set(['cgo', 'bw', 'bi', 'doi', 'zcg', 'tcg']);

const union = (bs: Box[]): Box => {
  const x = Math.min(...bs.map((b) => b[0]));
  const y = Math.min(...bs.map((b) => b[1]));
  return [x, y, Math.max(...bs.map((b) => b[0] + b[2])) - x, Math.max(...bs.map((b) => b[1] + b[3])) - y];
};

export function emptyValues(): WtbValues {
  return Object.fromEntries(WTB_KEYS.map((k) => [k, null])) as WtbValues;
}

export function parseWtb(lines: Word[][]): WtbParsed {
  const v = emptyValues();
  const unsure = new Set<WtbKey>();
  const boxes: WtbParsed['boxes'] = {};
  const texts = lines.map((l) => l.map((w) => w.text).join(' '));

  lines.forEach((line, li) => {
    const text = texts[li].toUpperCase();
    // 줄 글자 위치 → 낱말
    let at = 0;
    const spans = line.map((w) => {
      const s = at;
      at += w.text.length + 1;
      return { w, s, e: at - 1 };
    });
    for (const r of RULES) {
      const m = r.re.exec(text);
      if (!m) continue;
      const hit = spans.filter((s) => s.s < m.index + m[0].length && s.e > m.index).map((s) => s.w);
      const bs = hit.flatMap((w) => (w.box ? [w.box] : []));
      const conf = Math.min(...hit.map((w) => w.conf));
      r.keys.forEach((k, i) => {
        if (v[k] !== null) return;
        const n = Number(digits(m[i + 1]));
        if (!Number.isFinite(n)) return;
        v[k] = n;
        if (bs.length) boxes[k] = union(bs);
        if (conf < (UNCHECKED.has(k) ? CONF_MIN_UNCHECKED : CONF_MIN) || (SIX.has(k) && (n < 100_000 || n > 9_999_999))) unsure.add(k);
      });
    }
  });
  for (const k of WTB_KEYS) if (v[k] === null) unsure.add(k);
  return { head: parseHead(texts), v, notice: parseNotice(texts), unsure: [...unsure], boxes };
}

function parseHead(texts: string[]): WtbHead {
  const h: WtbHead = { rev: null, time: '', flightNo: '', date: '', reg: '', unit: '' };
  for (const t of texts.map((x) => x.toUpperCase())) {
    const m = /REV\s*([0-9OQDIL|]{1,3})\b\s+(\S+)\s+(\d{1,2}[A-Z]{3})\S*\s+(?:[^0-9A-Z]+\s+)?(\d{4})/.exec(t);
    if (m && h.rev === null) {
      const rev = Number(digits(m[1].replace(/L/g, '1')));
      h.rev = Number.isInteger(rev) ? rev : null;
      // 편명 앞 OZ가 07·02로 읽힘 → 뒤 4자리
      const no = /(\d{3,4})[A-Z]?$/.exec(m[2].replace(/O/g, '0'));
      h.flightNo = no ? String(Number(no[1])) : '';
      h.date = m[3].padStart(5, '0');
      h.time = m[4];
    }
    const reg = /\b(HL\d{4})\b/.exec(t);
    if (reg && !h.reg) h.reg = reg[1];
    const unit = /WEIGHT IN (LB|KG)/.exec(t);
    if (unit) h.unit = unit[1] === 'LB' ? 'lbs' : 'kg';
  }
  return h;
}

/** //NOTICE-… // (여러 줄·여러 개 가능) */
function parseNotice(texts: string[]): string {
  const out: string[] = [];
  let cur: string | null = null;
  for (const raw of texts) {
    let t = raw.trim();
    const m = /NOTICE\s*[-–—:]?\s*(.*)$/i.exec(t);
    if (m) {
      if (cur) out.push(cur);
      cur = '';
      t = m[1];
    } else if (cur === null) continue;
    if (/^(ACARS|COMPANY COM)\b/i.test(t) || /INFO CHKD/i.test(t)) break;
    const end = /\/\/?\s*$/.test(t);
    cur = `${cur} ${t.replace(/\/+\s*$/, '')}`.replace(/\s+/g, ' ').trim();
    if (end) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out.filter(Boolean).join('\n');
}

export const textToLines = (s: string): Word[][] =>
  s.split(/\r?\n/).map((l) => l.trim().split(/\s+/).filter(Boolean).map((text) => ({ text, conf: 100 }))).filter((l) => l.length);

/* ---------------- 검산 ---------------- */

export interface Check {
  label: string;
  /** 왼쪽 − 오른쪽. 빈 칸이 있으면 null */
  diff: number | null;
  level: 'ok' | 'round' | 'bad' | 'blank';
}

const CHECKS: { label: string; plus: WtbKey[]; minus: WtbKey[]; tol: number }[] = [
  { label: 'SOW + PAYLOAD = ZFW', plus: ['sow', 'pld'], minus: ['zfw'], tol: 1 },
  { label: 'ZFW + TOF = TOW', plus: ['zfw', 'tof'], minus: ['tow'], tol: 1 },
  { label: 'TOW − TIF = LDW', plus: ['tow'], minus: ['tif', 'law'], tol: 1 },
  { label: 'WING + TAIL = TTL FUEL', plus: ['wing', 'tail'], minus: ['fuel'], tol: 1 },
  { label: 'TTL FUEL − TAXI = TOF', plus: ['fuel'], minus: ['taxi', 'tof'], tol: 1 },
  { label: 'F + C + Y + INF = TTL', plus: ['F', 'C', 'Y', 'INF'], minus: ['ttl'], tol: 0 },
  { label: 'TTL + CREW = POB', plus: ['ttl', 'cock', 'cab'], minus: ['pob'], tol: 0 },
];

/** 중량·연료는 1 단위까지 반올림 차이로 봄 (실제 전문에서 SOW+PLD−ZFW = 1 확인) */
export function wtbChecks(v: WtbValues): Check[] {
  return CHECKS.map((c) => {
    const all = [...c.plus, ...c.minus].map((k) => v[k]);
    if (all.some((x) => x === null)) return { label: c.label, diff: null, level: 'blank' };
    const diff = c.plus.reduce((s, k) => s + v[k]!, 0) - c.minus.reduce((s, k) => s + v[k]!, 0);
    return { label: c.label, diff, level: diff === 0 ? 'ok' : Math.abs(diff) <= c.tol ? 'round' : 'bad' };
  });
}

/** 안 맞는 검산에 들어 있고, 맞는 검산으로 확인되지 않은 칸 */
export function suspects(v: WtbValues): Set<WtbKey> {
  const cs = wtbChecks(v);
  const keys = (i: number) => [...CHECKS[i].plus, ...CHECKS[i].minus];
  const good = new Set(cs.flatMap((c, i) => (c.level === 'ok' || c.level === 'round' ? keys(i) : [])));
  return new Set(cs.flatMap((c, i) => (c.level === 'bad' ? keys(i).filter((k) => !good.has(k)) : [])));
}

/** 입력 글자 → 값. 빈 칸·숫자 아님 = null */
export function toValue(k: WtbKey, s: string): number | null {
  const t = s.replace(/[,\s]/g, '');
  if (!(DEC_KEYS.has(k) ? /^\d{1,3}(\.\d)?$/ : /^\d{1,7}$/).test(t)) return null;
  return Number(t);
}
export const showValue = (k: WtbKey, n: number | null): string => (n === null ? '' : DEC_KEYS.has(k) ? n.toFixed(1) : n.toLocaleString('en-US'));

/** 현재 OFP와 다른 점 */
export function headMismatch(h: WtbHead, o: { flightNo: string; std: string; reg: string; unit: string }): string[] {
  const out: string[] = [];
  const no = String(Number(o.flightNo.replace(/\D/g, '')));
  const d = new Date(o.std);
  const date = `${String(d.getUTCDate()).padStart(2, '0')}${['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getUTCMonth()]}`;
  const cmp = (name: string, a: string, b: string) => a && b && a !== b && out.push(`${name} ${a} ≠ OFP ${b}`);
  cmp('편명', h.flightNo, no);
  cmp('날짜', h.date, date);
  cmp('기번', h.reg, o.reg);
  cmp('단위', h.unit, o.unit);
  return out;
}
