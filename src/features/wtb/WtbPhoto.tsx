import { useEffect, useState } from 'react';
import type { Box, WtbKey } from './types';

/** 사진에서 글자가 있는 부분만 보여 주고, 고른 칸의 자리를 표시 */
export function WtbPhoto({ photo, boxes, sel }: { photo: Blob; boxes: Partial<Record<WtbKey, Box>>; sel?: WtbKey | null }) {
  const [url, setUrl] = useState('');
  const [ratio, setRatio] = useState(4 / 3); // 높이 / 너비
  useEffect(() => {
    const u = URL.createObjectURL(photo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  const bs = Object.values(boxes);
  // 위쪽 여백은 REV 줄, 아래쪽은 NOTICE 줄이 보이도록 넉넉히
  const x0 = bs.length ? Math.max(0, Math.min(...bs.map((b) => b[0])) - 0.03) : 0;
  const x1 = bs.length ? Math.min(1, Math.max(...bs.map((b) => b[0] + b[2])) + 0.03) : 1;
  const y0 = bs.length ? Math.max(0, Math.min(...bs.map((b) => b[1])) - 0.05) : 0;
  const y1 = bs.length ? Math.min(1, Math.max(...bs.map((b) => b[1] + b[3])) + 0.06) : 1;
  const w = x1 - x0;
  const h = y1 - y0;
  const b = sel ? boxes[sel] : undefined;
  return (
    <div className="wtb-photo" style={{ aspectRatio: `${w} / ${h * ratio}` }}>
      {url && <img src={url} alt="WTB 사진" onLoad={(e) => setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)} style={{ width: `${100 / w}%`, left: `${(-x0 / w) * 100}%`, top: `${(-y0 / h) * 100}%` }} />}
      {b && <i style={{ left: `${((b[0] - x0) / w) * 100 - 0.5}%`, top: `${((b[1] - y0) / h) * 100 - 0.5}%`, width: `${(b[2] / w) * 100 + 1}%`, height: `${(b[3] / h) * 100 + 1}%` }} />}
    </div>
  );
}
