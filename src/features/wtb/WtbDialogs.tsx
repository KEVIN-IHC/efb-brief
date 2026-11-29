// WTB 창: 찍기·붙여넣기 → 확인(사진 ↔ 값 ↔ OFP, 검산) · REV 비교
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { kbClose, kbProps, useAppKeyboard } from '../../app/AppKeyboard';
import { fmtSigned } from '../../lib/format';
import type { OfpData } from '../ofp/types';
import { flightIdFor } from '../flight/activeFlight';
import { headMismatch, parseWtb, showValue, suspects, textToLines, toValue, wtbChecks, type Check } from './parse';
import { addWtb, voidWtb } from './store';
import { DEC_KEYS, WTB_KEYS, WTB_LABEL, type WtbKey, type WtbParsed, type WtbRecord, type WtbValues } from './types';
import { WtbPhoto } from './WtbPhoto';

export const revName = (n: number | null) => `REV${n === null ? '--' : String(n).padStart(2, '0')}`;
const fnum = (n: number) => n.toLocaleString('en-US');

export function ofpPlan(o: OfpData): Partial<Record<WtbKey, number>> {
  const ex = (l: string) => o.weights.extraLimits?.find((x) => x.label === l)?.value;
  const cargo = /CARGO\D*(\d+)/i.exec(o.cargo ?? '');
  return { zfw: o.weights.zfw.planned, tow: o.weights.tow.planned, law: o.weights.lw.planned, tof: o.fuel.block - o.fuel.taxi, tif: o.fuel.trip, fuel: o.fuel.block, taxi: o.fuel.taxi, pld: o.weights.payload, sow: ex('SOW'), cgo: cargo ? Number(cargo[1]) : undefined };
}

export function Notice({ text, label = 'NOTICE' }: { text: string; label?: string }) {
  return (
    <div className="wtb-notice">
      <b>{label}</b>
      {text || '—'}
    </div>
  );
}

function Dialog({ title, tools, onClose, children }: { title: string; tools?: ReactNode; onClose: () => void; children: ReactNode }) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    document.body.classList.add('wtb-lock');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('wtb-lock');
      kbClose();
    };
  }, []);
  return createPortal(
    <div className="man-pop-backdrop wtb-back">
      <div className="man-pop wtb-pop" role="dialog" aria-modal="true" aria-label={title}>
        <header className="wtb-h">
          <h3>{title}</h3>
          <div className="wtb-tools">
            {tools}
            <button type="button" className="btn" onClick={onClose}>
              닫기
            </button>
          </div>
        </header>
        <div className="wtb-b">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

const CHECK_TEXT = (c: Check) => (c.level === 'ok' ? '맞음' : c.level === 'blank' ? '빈 칸' : c.level === 'round' ? '1 차이' : `안 맞음 ${fmtSigned(c.diff!)}`);

/** 찍기(file) 또는 붙여넣기(file 없음) */
export function WtbEntry({ o, file, onRetake, onClose }: { o: OfpData; file: File | null; onRetake: () => void; onClose: () => void }) {
  const [read, setRead] = useState<{ photo?: Blob; parsed: WtbParsed } | null>(null);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  useEffect(() => {
    setRead(null);
    setErr('');
    if (!file) return;
    let live = true;
    import('./ocr')
      .then((m) => m.readPhoto(file))
      .then((r) => live && setRead(r))
      .catch((e: unknown) => live && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [file]);
  if (read) return <WtbConfirm key={file?.name ?? 'text'} o={o} read={read} onRetake={file ? onRetake : () => setRead(null)} onClose={onClose} />;
  return (
    <Dialog title="WTB" onClose={onClose}>
      {file ? (
        err ? (
          <>
            <p className="c-warn">사진을 읽지 못함 — {err}</p>
            <button type="button" className="btn" onClick={onRetake}>
              다시 찍기
            </button>
          </>
        ) : (
          <p className="muted">읽는 중…</p>
        )
      ) : (
        <>
          <textarea className="input wtb-paste mono" aria-label="WTB 글" placeholder="WTB 글 붙여넣기" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="button" className="btn primary" disabled={!text.trim()} onClick={() => setRead({ parsed: parseWtb(textToLines(text)) })}>
            읽기
          </button>
        </>
      )}
    </Dialog>
  );
}

function WtbConfirm({ o, read, onRetake, onClose }: { o: OfpData; read: { photo?: Blob; parsed: WtbParsed }; onRetake: () => void; onClose: () => void }) {
  const { photo, parsed } = read;
  const appKb = useAppKeyboard();
  const [raw, setRaw] = useState<Record<string, string>>(() => Object.fromEntries(WTB_KEYS.map((k) => [k, showValue(k, parsed.v[k])])));
  const [rev, setRev] = useState(parsed.head.rev === null ? '' : String(parsed.head.rev));
  const [notice, setNotice] = useState(parsed.notice);
  const [unsure, setUnsure] = useState(() => new Set(parsed.unsure));
  const [sel, setSel] = useState<WtbKey | null>(() => [...suspects(parsed.v), ...parsed.unsure].find((k) => parsed.boxes[k]) ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const v = Object.fromEntries(WTB_KEYS.map((k) => [k, toValue(k, raw[k])])) as WtbValues;
  const checks = wtbChecks(v);
  const doubt = suspects(v);
  const plan = ofpPlan(o);
  const diffs = headMismatch(parsed.head, { flightNo: o.header.flightNo, std: o.header.std, reg: o.header.reg, unit: o.unit });
  const revOk = /^\d{1,2}$/.test(rev.trim()) && Number(rev) > 0;
  const pick = (k: WtbKey) => setSel(k);
  const edit = (k: WtbKey) => (s: string) => {
    setRaw((p) => ({ ...p, [k]: s }));
    setUnsure((p) => new Set([...p].filter((x) => x !== k)));
  };
  const save = async () => {
    const bad = checks.filter((c) => c.level === 'bad' || c.level === 'blank').length;
    const ask = [...diffs, bad && `검산 확인 ${bad}개`, unsure.size && `주황 칸 ${unsure.size}개`].filter(Boolean);
    if (ask.length && !confirm(`${ask.join('\n')}\n\n저장할까요?`)) return;
    setBusy(true);
    try {
      await addWtb({ flightId: flightIdFor(o), rev: Number(rev), head: { ...parsed.head, rev: Number(rev) }, v, notice: notice.trim(), boxes: parsed.boxes, source: photo ? 'photo' : 'text', photo });
      onClose();
    } catch (e) {
      setErr(`저장 실패 — ${e instanceof Error ? e.message : String(e)}`);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={[parsed.head.flightNo && `OZ${parsed.head.flightNo}`, parsed.head.date, parsed.head.time && `${parsed.head.time}Z`].filter(Boolean).join(' · ') || 'WTB'}
      onClose={() => (confirm('저장하지 않고 닫을까요?') ? onClose() : undefined)}
      tools={
        <>
          <button type="button" className="btn" onClick={onRetake}>
            다시
          </button>
          <button type="button" className="btn primary" disabled={!revOk || busy} onClick={() => void save()}>
            확인 · 저장
          </button>
        </>
      }
    >
      <p className="small muted">줄을 누르면 사진 자리 표시, 숫자를 고치면 검산 진행</p>
      {err && <p className="c-bad">{err}</p>}
      {diffs.map((d) => (
        <p key={d} className="c-bad">
          ⚠ {d}
        </p>
      ))}
      <div className={`wtb-two ${photo ? '' : 'one'}`}>
        <div className="wtb-left">
          {photo && <WtbPhoto photo={photo} boxes={parsed.boxes} sel={sel} />}
          <ul className="wtb-checks">
            {checks.map((c) => (
              <li key={c.label}>
                <span>{c.label}</span>
                <b className={c.level === 'ok' ? 'c-ok' : c.level === 'bad' ? 'c-bad' : 'c-warn'}>{CHECK_TEXT(c)}</b>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <table className="dt wtb-edit">
            <thead>
              <tr>
                <th />
                <th className="r">WTB</th>
                <th className="r">OFP</th>
                <th className="r">차이</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>REV</td>
                <td>
                  <input className={`kb-in mono ${revOk ? '' : 'unsure'}`} aria-label="REV" value={rev} onChange={(e) => setRev(e.target.value)} {...kbProps(appKb, { label: 'REV', set: setRev, raw: () => rev }, 'numeric')} />
                </td>
                <td />
                <td />
              </tr>
              {WTB_KEYS.map((k) => (
                <tr key={k} className={sel === k ? 'on' : ''} onPointerDownCapture={() => pick(k)}>
                  <td>{WTB_LABEL[k]}</td>
                  <td>
                    <input
                      className={`kb-in mono ${unsure.has(k) || doubt.has(k) || v[k] === null ? 'unsure' : ''}`}
                      aria-label={WTB_LABEL[k]}
                      value={raw[k]}
                      onFocus={() => pick(k)}
                      onChange={(e) => edit(k)(e.target.value)}
                      {...kbProps(appKb, { label: WTB_LABEL[k], set: edit(k), raw: () => raw[k] })}
                    />
                  </td>
                  <td className="r mono muted">{plan[k] === undefined ? '' : fnum(plan[k]!)}</td>
                  <td className="r mono muted">{plan[k] === undefined || v[k] === null ? '' : fmtSigned(v[k]! - plan[k]!)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <label className="wtb-notice">
            <b>NOTICE</b>
            <textarea rows={2} value={notice} onChange={(e) => setNotice(e.target.value)} />
          </label>
        </div>
      </div>
    </Dialog>
  );
}

/** 왼쪽 = 최신(고정), 오른쪽 = 고른 앞 REV (처음 = 바로 앞) */
export function WtbCompare({ revs, onClose }: { revs: WtbRecord[]; onClose: () => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const [only, setOnly] = useState(false);
  const a = revs[0];
  const olds = revs.slice(1);
  const b = olds.find((r) => r.rev === pick) ?? olds[0];
  useEffect(() => {
    if (!a) onClose();
  }, [a, onClose]);
  if (!a) return null;
  const rows = WTB_KEYS.filter((k) => !only || !b || a.v[k] !== b.v[k]);
  const diff = (k: WtbKey) => {
    const x = a.v[k];
    const y = b?.v[k] ?? null;
    if (x === null || y === null || x === y) return '';
    return DEC_KEYS.has(k) ? `${x > y ? '+' : '−'}${Math.abs(x - y).toFixed(1)}` : fmtSigned(x - y);
  };
  const noticeChanged = !!b && a.notice !== b.notice;
  const both = b ? [a, b] : [a];
  const cancel = (r: WtbRecord) => confirm(`${revName(r.rev)} 취소할까요?`) && void voidWtb(r);
  return (
    <Dialog
      title={b ? 'REV 비교' : revName(a.rev)}
      onClose={onClose}
      tools={
        b && (
          <button type="button" className={`btn ${only ? 'primary' : ''}`} aria-pressed={only} onClick={() => setOnly(!only)}>
            바뀐 것만
          </button>
        )
      }
    >
      {b && (
        <div className="wtb-pick">
          <b className="mono c-accent">
            {revName(a.rev)} {a.head.time && `${a.head.time}Z`}
          </b>
          <div className="wtb-tools">
            {[...olds].reverse().map((r) => (
              <button key={r.id} type="button" className={`btn ${r === b ? 'primary' : ''}`} aria-pressed={r === b} onClick={() => setPick(r.rev)}>
                {revName(r.rev)}
              </button>
            ))}
          </div>
        </div>
      )}
      <table className="dt wtb-cmp">
        <thead>
          <tr>
            <th />
            <th className="r">{revName(a.rev)}</th>
            {b && <th className="r">{revName(b.rev)}</th>}
            {b && <th className="r">차이</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k} className={b && a.v[k] !== b.v[k] ? 'ch' : ''}>
              <td>{WTB_LABEL[k]}</td>
              <td className="r mono strong">{showValue(k, a.v[k]) || '—'}</td>
              {b && <td className="r mono">{showValue(k, b.v[k]) || '—'}</td>}
              {b && <td className="r mono">{diff(k)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <div className={`wtb-side ${b ? '' : 'one'}`}>
        {both.map((r) => (
          <div key={r.id}>
            {(r.notice || noticeChanged) && (!only || noticeChanged || !b) && <Notice text={r.notice} label={`${revName(r.rev)} NOTICE${noticeChanged ? ' · 바뀜' : ''}`} />}
            {r.photo && <WtbPhoto photo={r.photo} boxes={r.boxes} />}
            <button type="button" className="btn" onClick={() => cancel(r)}>
              {revName(r.rev)} 취소
            </button>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
