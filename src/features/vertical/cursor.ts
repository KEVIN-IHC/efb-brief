// 플랜+버티컬 연동 커서 (D-116): 항로 누적 거리(NM) 하나를 두 그림이 같이 씀
import { create } from 'zustand';
import type { PointerEvent as RPE } from 'react';
import type { OfpData } from '../ofp/types';
import { revisedEto } from '../inflight/deviation';
import { plannedProfile } from './profile';

export const useCursor = create<{ d: number | null }>(() => ({ d: null }));

export interface CursorAt {
  d: number;
  from: string;
  to: string;
  /** 구간 시작 지점 번호와 구간 안 비율 */
  i: number;
  f: number;
  eto: number;
  fl: number;
  msa: number | null;
}

/** 누적 거리 d의 구간·시각(편차 반영)·계획 고도·MSA */
export function cursorAt(o: OfpData, d: number, devMin = 0): CursorAt | null {
  const r = o.route;
  if (r.length < 2) return null;
  const x = Math.max(0, Math.min(r[r.length - 1].cumDist, d));
  let i = r.findIndex((w, k) => k > 0 && w.cumDist >= x) - 1;
  if (i < 0) i = r.length - 2;
  const [a, b] = [r[i], r[i + 1]];
  const f = Math.max(0, Math.min(1, (x - a.cumDist) / (b.cumDist - a.cumDist || 1)));
  const [ta, tb] = [a, b].map((w) => Date.parse(revisedEto(w, devMin)));
  const p = plannedProfile(o);
  let k = p.findIndex((q, n) => n > 0 && q.x >= x);
  if (k < 1) k = p.length - 1;
  const fl = p[k - 1].fl + (p[k].fl - p[k - 1].fl) * Math.max(0, Math.min(1, (x - p[k - 1].x) / (p[k].x - p[k - 1].x || 1)));
  return { d: x, from: a.name, to: b.name, i, f, eto: ta + (tb - ta) * f, fl: Math.round(fl), msa: a.msa || b.msa || null };
}

/** SVG 안 좌표(viewBox 기준)로 바꿔 끌기 처리. 손을 떼면 끝 */
export function dragProps(onMove: (x: number, y: number) => void) {
  const at = (e: RPE<SVGSVGElement>) => {
    // 그림이 칸 안에서 줄어 있어도(여백) 맞는 좌표
    const m = e.currentTarget.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    onMove(p.x, p.y);
  };
  return {
    onPointerDown: (e: RPE<SVGSVGElement>) => {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* 일부 브라우저: 끌기 대신 누르기만 */
      }
      at(e);
    },
    onPointerMove: (e: RPE<SVGSVGElement>) => e.buttons > 0 && at(e),
    onClick: (e: { stopPropagation: () => void }) => e.stopPropagation(),
  };
}
