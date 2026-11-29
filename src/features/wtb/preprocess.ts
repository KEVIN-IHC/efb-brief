// WTB 사진 → OCR용 흑백 (그림자·조명 차이 보정). 순수 함수 — 화면·시험에서 같이 씀

/** RGBA → 밝기 */
export function toGray(rgba: ArrayLike<number>, w: number, h: number): Uint8Array {
  const g = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
  return g;
}

/** 주변 평균 밝기로 나눠 그림자를 없앰. 결과 0(글자)~255(종이) */
export function flatten(g: Uint8Array, w: number, h: number, radius = Math.round(w / 60)): Uint8Array {
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g[y * w + x];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(w, x + radius + 1);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
      // 종이(평균의 95% 이상) → 흰색, 평균의 55% 이하 → 검정
      out[y * w + x] = Math.max(0, Math.min(255, ((g[y * w + x] / (mean || 1) - 0.55) / 0.4) * 255));
    }
  }
  return out;
}
