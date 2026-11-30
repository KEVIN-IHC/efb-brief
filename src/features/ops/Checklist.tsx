// Ops 탭 "정상 절차" (D-078): 개인 체크리스트(편집 가능) · HAA 칸. FCOM SOP 원문 칸은 D-079에서 뺌
// 체크·입력은 비행마다 기기 안에만 저장. 회사 절차를 대신하지 않음
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatZ } from '../../lib/time';
import { CHECKLIST_KEY, checksKey, DEFAULT_CHECKLIST, haaKey, isOldChecklist, nextCheck, progress, type CheckGroup, type CheckState, type HaaEntry } from '../checks/checks';
import { uuid } from '../../lib/uuid';
import { putKey, useDraft, useKey } from './store';
import { DocSection } from '../ofp/doc/ui';

/** 정상 절차 (D-117, 시안 19 D+E): 위 = 비행 흐름선(단계 진행률), 아래 = 모든 단계 글자, 고른 단계만 크게 */
export function Checklist({ flightId }: { flightId: string }) {
  const saved = useKey<CheckGroup[] | null>(CHECKLIST_KEY, null);
  const old = !!saved && isOldChecklist(saved);
  const groups = saved && !old ? saved : DEFAULT_CHECKLIST;
  const st = useKey<CheckState>(checksKey(flightId), {});
  // 연달아 눌러도 앞 체크가 빠지지 않게
  const cur = useRef<CheckState>(st);
  useEffect(() => {
    cur.current = st;
  }, [st]);
  const [edit, setEdit] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => setPick(null), [flightId]);
  const p = progress(groups, st);
  const next = nextCheck(groups, st);
  const open = groups.find((g) => g.id === pick) ?? groups[next?.g ?? groups.length - 1];
  const toggle = (g: CheckGroup, id: string) => {
    const n = { ...cur.current };
    if (n[id]) delete n[id];
    else n[id] = new Date().toISOString();
    cur.current = n;
    void putKey(checksKey(flightId), n);
    // 그 단계를 다 하면 다음 할 단계로, 아니면 그 단계에 머무름
    setPick(g.items.every((x) => n[x.id]) ? null : g.id);
  };
  const saveGroups = (g: CheckGroup[]) => void putKey(CHECKLIST_KEY, g);
  const letter = (s: string) => s.trim().charAt(0).toUpperCase();
  const doneN = (g: CheckGroup) => g.items.filter((x) => st[x.id]).length;

  return (
    <>
      <DocSection title="정상 절차" meta={<span className={`mono ${p.done === p.total && p.total ? 'c-ok' : ''}`}>{p.done}/{p.total}</span>} className="span-all np">
        <PhaseLine groups={groups} st={st} open={open?.id} onPick={setPick} />
        <div className="np-list">
          {groups.map((g, gi) => {
            const d = doneN(g);
            const full = g.items.length > 0 && d === g.items.length;
            const big = g.id === open?.id;
            return (
              <section key={g.id} className={`np-g ${big ? 'big' : ''} ${full ? 'full' : ''}`}>
                <button type="button" className="np-h" aria-expanded={big} onClick={() => setPick(g.id)}>
                  {g.phase && <small>{g.phase}</small>}
                  <b>{g.title}</b>
                </button>
                <div className="np-ts" style={{ '--n': g.items.length || 1 } as CSSProperties}>
                  {g.items.map((it) => {
                    const at = st[it.id];
                    return (
                      <button key={it.id} type="button" role="checkbox" aria-checked={!!at} aria-label={it.label} className={`np-t ${at ? 'on' : next?.id === it.id ? 'next' : ''}`} onClick={() => toggle(g, it.id)}>
                        <strong>{letter(it.label)}</strong>
                        <span>{it.label}</span>
                        {big && <i className="mono">{at ? formatZ(at) : ''}</i>}
                      </button>
                    );
                  })}
                </div>
                {edit && (
                  <div className="np-edit">
                    {g.items.map((it) => (
                      <button key={it.id} className="btn small" aria-label={`${it.label} 빼기`} onClick={() => saveGroups(groups.map((x, i) => (i === gi ? { ...x, items: x.items.filter((y) => y.id !== it.id) } : x)))}>
                        {it.label} ✕
                      </button>
                    ))}
                    <AddItem onAdd={(label) => saveGroups(groups.map((x, i) => (i === gi ? { ...x, items: [...x.items, { id: uuid(), label }] } : x)))} />
                  </div>
                )}
              </section>
            );
          })}
        </div>
        <div className="chk-bar np-bar">
          <button className="btn small" disabled={!p.done} onClick={() => confirm('이 비행의 체크를 모두 지울까요?') && ((cur.current = {}), setPick(null), void putKey(checksKey(flightId), {}))}>
            체크 지우기
          </button>
          <button className={`btn small ${edit ? 'primary' : ''}`} onClick={() => setEdit((x) => !x)}>
            {edit ? '편집 끝' : '목록 편집'}
          </button>
          {(edit || (!!saved && !old && !saved.some((g) => g.phase))) && (
            <button className="btn small" onClick={() => confirm('새 기본 목록(SECRET · CLIFT · PUSH · CRUISE · LAND)으로 바꿀까요? 직접 추가한 항목은 없어집니다.') && saveGroups(DEFAULT_CHECKLIST)}>
              기본 목록으로
            </button>
          )}
        </div>
        <p className="np-note">개인 확인용 · 승인된 체크리스트·ECAM을 대신하지 않음</p>
      </DocSection>
      <HaaSection flightId={flightId} />
    </>
  );
}

/** 비행 흐름선: 지상 → 순항 → 강하. 단계가 5개가 아니면(직접 만든 목록) 곧은 선 */
function PhaseLine({ groups, st, open, onPick }: { groups: CheckGroup[]; st: CheckState; open?: string; onPick: (id: string) => void }) {
  const n = groups.length;
  const std = n === 5 && groups.every((g) => g.phase);
  // 점의 가로 자리(%)는 글자 단추와 같음, 세로는 비행 모양
  const X = (i: number) => ((i + 0.5) / n) * 1000;
  const Y = (i: number) => (std ? [104, 104, 104, 36, 66][i] : 70);
  const line = std ? `M0,104H${X(2) + 10}L${X(3) - 80},36H${X(3) + 50}L1000,104` : 'M0,70H1000';
  return (
    <div className="np-line" style={{ '--n': n } as CSSProperties}>
      <svg viewBox="0 0 1000 140" preserveAspectRatio="none" aria-hidden>
        <path d={line} />
      </svg>
      {groups.map((g, i) => {
        const d = g.items.filter((x) => st[x.id]).length;
        const f = g.items.length ? d / g.items.length : 0;
        const r = 24;
        const c = 2 * Math.PI * r;
        return (
          <button key={g.id} type="button" className={`np-node ${g.id === open ? 'on' : ''} ${f === 1 ? 'full' : ''}`} style={{ left: `${X(i) / 10}%`, top: `${(Y(i) / 140) * 100}%` }} aria-label={`${g.title} ${d}/${g.items.length}`} onClick={() => onPick(g.id)}>
            <svg viewBox="0 0 60 60" width="56" height="56" aria-hidden>
              <circle cx="30" cy="30" r={r} className="bg" />
              <circle cx="30" cy="30" r={r} className="fg" strokeDasharray={`${c * f} ${c}`} transform="rotate(-90 30 30)" />
            </svg>
            <b className="mono">{f === 1 ? '✓' : `${d}/${g.items.length}`}</b>
          </button>
        );
      })}
    </div>
  );
}

function AddItem({ onAdd }: { onAdd: (label: string) => void }) {
  const [t, setT] = useState('');
  return (
    <form
      className="chk-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (t.trim()) onAdd(t.trim());
        setT('');
      }}
    >
      <input className="input" placeholder="항목 추가" value={t} onChange={(e) => setT(e.target.value)} />
      <button className="btn small" type="submit" disabled={!t.trim()}>
        추가
      </button>
    </form>
  );
}

function HaaSection({ flightId }: { flightId: string }) {
  const [h, set] = useDraft<HaaEntry>(haaKey(flightId), {});
  const f = (k: keyof HaaEntry, label: string, unit: string) => (
    <label className="fms-f">
      <span className="small muted">
        {label} ({unit})
      </span>
      <input className="input mono" inputMode="numeric" placeholder={unit} value={h[k] ?? ''} onChange={(e) => set({ [k]: e.target.value })} />
    </label>
  );
  return (
    <DocSection title="HAA" className="span-all">
      <div className="fms-grid">
        {f('hdg', 'HDG', '°')}
        {f('alt', 'ALT', 'ft')}
        {f('spd', 'AIR SPEED', 'kt')}
        {f('fuel', 'REQUIRED FUEL', 'lbs')}
      </div>
    </DocSection>
  );
}
