// WEIGHTS 카드 안의 WTB: 머리줄 버튼 · 값 칸 · NOTICE
import { useCallback, useRef, useState } from 'react';
import type { OfpData } from '../ofp/types';
import { Cell } from '../ofp/doc/ui';
import { showValue } from './parse';
import type { WtbKey, WtbRecord } from './types';
import { revName, WtbCompare, WtbEntry } from './WtbDialogs';

/** 📷 · 📋 버튼과 창 */
export function WtbButtons({ o }: { o: OfpData }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<{ file: File | null } | null>(null);
  return (
    <span className="wtb-btns">
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) setOpen({ file: f });
        }}
      />
      <button type="button" className="btn" onClick={() => input.current?.click()}>
        📷 WTB
      </button>
      <button type="button" className="btn" aria-label="WTB 글 붙여넣기" onClick={() => setOpen({ file: null })}>
        📋
      </button>
      {open && <WtbEntry o={o} file={open.file} onRetake={() => (open.file ? input.current?.click() : setOpen({ file: null }))} onClose={() => setOpen(null)} />}
    </span>
  );
}

/** 네 칸 격자: 인원 · 승객 · ZFW/CG · TOW/CG */
export function WtbCells({ r }: { r: WtbRecord }) {
  const s = (k: WtbKey) => showValue(k, r.v[k]) || '—';
  return (
    <div className="cells wtb-cells">
      <Cell k="COCKPIT" v={s('cock')} />
      <Cell k="CABIN" v={s('cab')} />
      <Cell k="POB" v={s('pob')} />
      <Cell k="CGO" v={s('cgo')} />
      <Cell k="PAX" v={s('ttl')} />
      <Cell k="CLASS" wide v={`F${s('F')} C${s('C')} Y${s('Y')} INF${s('INF')}`} />
      <Cell k="ZFW" tone="accent" v={s('zfw')} />
      <Cell k="ZFWCG" tone="accent" v={`${s('zcg')}%`} />
      <Cell k="TOW" tone="accent" v={s('tow')} />
      <Cell k="TOCG" tone="accent" v={`${s('tcg')}%`} />
    </div>
  );
}

export function WtbFoot({ revs }: { revs: WtbRecord[] }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const r = revs[0];
  return (
    <div className="wtb-foot">
      <span className="mono small muted">
        {revName(r.rev)} {r.head.time && `${r.head.time}Z`}
      </span>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        {revs.length > 1 ? 'REV 비교' : '보기'}
      </button>
      {open && <WtbCompare revs={revs} onClose={close} />}
    </div>
  );
}
