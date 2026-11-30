// 저장된 OFP 고르기 (D-115): 맨 위 줄 [OFP 열기] 옆 버튼 → 기기에 있는 비행 목록 → 누르면 현재 비행으로
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatZ } from '../../lib/time';
import { setActiveFlight, useActiveFlight } from '../flight/activeFlight';
import { useUploadedOfps } from './useOfp';

const ListIcon = (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </svg>
);

export function OfpPickButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn btn-icon top-btn" onClick={() => setOpen(true)} aria-label="저장된 OFP 고르기">
        {ListIcon}
        <span className="top-label">저장된 OFP</span>
      </button>
      {/* 상단 줄의 흐림 효과가 창을 가두지 않게 body에 그림 */}
      {open && createPortal(<PickSheet onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function PickSheet({ onClose }: { onClose: () => void }) {
  const list = useUploadedOfps();
  const active = useActiveFlight((s) => s.flight.flightId);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  // 최근 비행이 위로
  const rows = list.filter((r) => r.parsed).sort((a, b) => b.parsed!.header.std.localeCompare(a.parsed!.header.std));
  const pick = async (id: string) => {
    await setActiveFlight(id);
    onClose();
    location.hash = 'ofp';
  };
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="저장된 OFP" onClick={onClose}>
      <div className="modal entry op-pick" onClick={(e) => e.stopPropagation()}>
        <div className="op-h">
          <b>저장된 OFP</b>
          <button className="btn small" onClick={onClose}>
            닫기
          </button>
        </div>
        {rows.length === 0 && <p className="muted small">저장된 OFP가 없습니다.</p>}
        <ul>
          {rows.map((r) => {
            const h = r.parsed!.header;
            return (
              <li key={r.flightId}>
                <button type="button" className={r.flightId === active ? 'on' : ''} onClick={() => void pick(r.flightId)}>
                  <b className="mono">{h.flightNo}</b>
                  <span className="mono">
                    {h.dep} → {h.arr}
                  </span>
                  <span className="mono op-d">
                    {h.date} {formatZ(h.std)}
                  </span>
                  <span className="op-on">{r.flightId === active ? '✓' : ''}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
