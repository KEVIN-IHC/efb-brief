// ATC 기록 (D-115): 종류를 누르면 그때 시각으로 줄이 생김 → 값·메모를 쓰고, 시각도 고칠 수 있음. 기기 안에만(비행마다)
import { useEffect, useRef, useState } from 'react';
import { kbProps, useAppKeyboard, useKbActive } from '../../app/AppKeyboard';
import { formatZ, hhmmToIso, padHhmm } from '../../lib/time';
import { uuid } from '../../lib/uuid';
import { DocSection } from '../ofp/doc/ui';
import { useDraft } from '../ops/store';

export interface AtcRec {
  id: string;
  at: string; // ISO
  kind: string;
  value?: string;
  note?: string;
}
interface AtcStore {
  recs?: AtcRec[];
}
export const atcKey = (flightId: string) => `atcLog:${flightId}`;

/** 종류 · 값 칸 안내 */
const KINDS: [string, string][] = [
  ['FREQ', '132.15 / 8951'],
  ['FL', 'FL360'],
  ['DIRECT', 'WPT'],
  ['OFFSET', 'R10 / L5 NM'],
  ['HDG', '050'],
  ['SPEED', 'M.85 / 290'],
  ['CTA', 'WPT / HHMM'],
  ['SQUAWK', '2000'],
  ['CPDLC', 'KZAK'],
  ['WX DEV', 'L20 NM'],
  ['MEMO', ''],
];
const phOf = (k: string) => KINDS.find((x) => x[0] === k)?.[1] ?? '';
const byTime = (a: AtcRec, b: AtcRec) => a.at.localeCompare(b.at);

export function AtcLog({ flightId }: { flightId: string }) {
  const [st, set] = useDraft<AtcStore>(atcKey(flightId), {});
  // 연달아 고쳐도 앞 값이 빠지지 않게 마지막 값 기준
  const cur = useRef<AtcRec[]>([]);
  cur.current = st.recs ?? [];
  const put = (recs: AtcRec[]) => {
    cur.current = recs;
    set({ recs });
  };
  const patch = (id: string, p: Partial<AtcRec>) => put(cur.current.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const rows = [...cur.current].sort(byTime).reverse();
  return (
    <DocSection title="ATC · Memo" meta={`${rows.length}`} className="span-all">
      <div className="atc-kinds">
        {KINDS.map(([k]) => (
          <button key={k} type="button" className="jb-chip" onClick={() => put([...cur.current, { id: uuid(), at: new Date().toISOString(), kind: k }])}>
            {k}
          </button>
        ))}
      </div>
      {rows.length > 0 && (
        <ul className="atc-list">
          {rows.map((r) => (
            <li key={r.id}>
              <TimeIn r={r} set={(at) => patch(r.id, { at })} />
              <b className="atc-k">{r.kind}</b>
              {r.kind !== 'MEMO' && <ValueIn v={r.value ?? ''} ph={phOf(r.kind)} label={r.kind} set={(value) => patch(r.id, { value })} />}
              <input className={`atc-note ${r.kind === 'MEMO' ? 'wide' : ''}`} placeholder="메모" aria-label={`${r.kind} 메모`} value={r.note ?? ''} onChange={(e) => patch(r.id, { note: e.target.value })} />
              <button type="button" className="btn small atc-x" aria-label={`${formatZ(r.at)} ${r.kind} 지우기`} onClick={() => confirm(`${formatZ(r.at)} ${r.kind} 기록을 지울까요?`) && put(cur.current.filter((x) => x.id !== r.id))}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </DocSection>
  );
}

/** 시각 칸: 쓰는 동안은 글자 그대로, 4자리(또는 3자리 → 앞에 0)가 되고 칸을 떠나면 반영 */
function TimeIn({ r, set }: { r: AtcRec; set: (iso: string) => void }) {
  const appKb = useAppKeyboard();
  const kbEl = useKbActive();
  const ref = useRef<HTMLInputElement>(null);
  const [buf, setBuf] = useState<string | null>(null);
  const bufRef = useRef<string | null>(null);
  const hhmm = formatZ(r.at).slice(0, 4);
  const write = (v: string) => {
    bufRef.current = v.replace(/\D/g, '').slice(0, 4);
    setBuf(bufRef.current);
  };
  const commit = () => {
    const b = bufRef.current;
    if (b === null) return;
    const iso = hhmmToIso(padHhmm(b), Date.parse(r.at));
    if (iso && iso.slice(0, 16) !== r.at.slice(0, 16)) set(iso);
    bufRef.current = null;
    setBuf(null);
  };
  const on = !!ref.current && kbEl === ref.current;
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !on) commit();
    was.current = on;
  });
  return (
    <input
      ref={ref}
      className="atc-t mono kb-in"
      aria-label={`${r.kind} 시각 Z`}
      value={buf ?? hhmm}
      onChange={(e) => write(e.target.value)}
      onBlur={commit}
      {...kbProps(appKb, { label: `${r.kind} 시각 Z`, set: write, raw: () => bufRef.current ?? hhmm, step: { kind: 'hm', clock: true } }, 'numeric')}
    />
  );
}

function ValueIn({ v, ph, label, set }: { v: string; ph: string; label: string; set: (v: string) => void }) {
  const appKb = useAppKeyboard();
  return <input className="atc-v mono kb-in" autoComplete="off" autoCapitalize="characters" placeholder={ph} aria-label={`${label} 값`} value={v} onChange={(e) => set(e.target.value)} {...kbProps(appKb, { label, set, raw: () => v }, 'text')} />;
}
