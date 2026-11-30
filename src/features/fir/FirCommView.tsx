// FIR 통신표 보기 (D-115): 항목 표(왼쪽 이름 · 오른쪽 값) + 메모 줄 목록 + Jeppesen 원문(접기). Briefing·Inflight·FIR 창 공용
import { airacAge, airacOf } from '../../lib/airac';
import { FIR_COMM_FIELDS, type FirComm } from './commTable';

export interface NoteParts {
  memo: { k?: string; t: string }[];
  orig: { title: string; rows: { k?: string; t: string[] }[] }[];
}

/** "이름: 내용" 나누기 — 이름이 짧을 때만 (문장 속 쌍점은 그대로) */
const kv = (line: string) => {
  const m = /^([^:'"“]{1,26}):\s+(.+)$/.exec(line);
  return m ? { k: m[1], t: m[2] } : { t: line };
};
/** 영어 원문을 문장마다 한 줄 (약어 뒤 마침표 "approx." 등은 다음이 소문자라 안 끊김) */
const sentences = (s: string) => s.split(/(?<=[a-z)\]”"]\.)\s+(?=[A-Z])/).map((x) => x.trim()).filter(Boolean);

/** 메모 글 → 메모 줄 + Jeppesen 원문. 원문 글자는 바꾸지 않고 줄만 나눔 */
export function parseNote(note: string | undefined): NoteParts {
  const [head, ...rest] = (note ?? '').split(/^Jeppesen 원문:\s*$/m);
  const memo = head.split('\n').map((x) => x.trim()).filter(Boolean).map(kv);
  const orig: NoteParts['orig'] = [];
  for (const line of rest.join('\n').split('\n').map((x) => x.trim()).filter(Boolean)) {
    const m = /^\[([^\]]+)\]\s*(.*)$/.exec(line);
    if (m) orig.push({ title: m[1], rows: m[2] ? [{ t: [m[2]] }] : [] });
    else {
      if (!orig.length) orig.push({ title: '', rows: [] });
      const { k, t } = kv(line) as { k?: string; t: string };
      orig[orig.length - 1].rows.push({ k, t: sentences(t) });
    }
  }
  return { memo, orig };
}

/** "RJJJ (후쿠오카 ACC) — 진입 45~15분 전" → 굵은 값 + 다음 줄 설명 */
function Value({ v }: { v: string }) {
  const i = v.indexOf(' — ');
  return (
    <>
      <b>{i < 0 ? v : v.slice(0, i)}</b>
      {i >= 0 && <span>{v.slice(i + 3)}</span>}
    </>
  );
}

export function FirCommView({ c, now }: { c: FirComm; now: number }) {
  const n = parseNote(c.note);
  const age = airacAge(c.updatedAt, now) ?? 0;
  return (
    <div className="fcv">
      <table className="fcv-t">
        <tbody>
          {FIR_COMM_FIELDS.filter((f) => c[f.key] && f.key !== 'source' && f.key !== 'note').map((f) => (
            <tr key={f.key}>
              <th scope="row">{f.label}</th>
              <td>
                <Value v={c[f.key]!} />
              </td>
            </tr>
          ))}
          {n.memo.map((m, i) => (
            <tr key={`m${i}`} className={i ? 'fcv-m' : 'fcv-m first'}>
              <th scope="row">{m.k ?? (i === 0 || n.memo[i - 1].k ? '메모' : '')}</th>
              <td>{m.t}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {n.orig.length > 0 && (
        <details className="fcv-o">
          <summary>Jeppesen 원문</summary>
          {n.orig.map((s, i) => (
            <section key={i}>
              {s.title && <h5>{s.title}</h5>}
              {s.rows.map((r, j) => (
                <div key={j} className="fcv-or">
                  {r.k && <b>{r.k}</b>}
                  <ul>
                    {r.t.map((t, k) => (
                      <li key={k}>{t}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </details>
      )}
      <div className="fcv-src">
        {c.source ? `출처: ${c.source}` : '출처 없음'}
        {c.updatedAt ? ` · 입력 ${c.updatedAt.slice(0, 10)} (AIRAC ${airacOf(c.updatedAt).id})` : ''}
      </div>
      {age > 0 && <div className="small c-caution">입력 후 AIRAC {age}주기 지남 (현재 {airacOf(now).id}) — 최신 AIP로 다시 확인</div>}
    </div>
  );
}
