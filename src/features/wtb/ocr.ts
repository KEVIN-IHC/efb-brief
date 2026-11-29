// 사진 → 글자. 모두 기기 안(tesseract.js, public 아닌 앱 파일 ocr/ — 서비스 워커가 미리 저장). 사진·글자를 밖으로 보내지 않음
import { flatten, toGray } from './preprocess';
import { parseWtb, type Word } from './parse';
import type { WtbParsed } from './types';

const OCR_WIDTH = 1500;
const TIMEOUT_MS = 90_000;

export async function readPhoto(file: Blob): Promise<{ photo: Blob; parsed: WtbParsed }> {
  const { canvas, photo } = await normalize(file);
  const ctx = canvas.getContext('2d')!;
  const { width: w, height: h } = canvas;
  const img = ctx.getImageData(0, 0, w, h);
  const flat = flatten(toGray(img.data, w, h), w, h);
  for (let i = 0; i < flat.length; i++) img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = flat[i];
  ctx.putImageData(img, 0, 0);

  const { createWorker, PSM } = await import('tesseract.js');
  const base = new URL('ocr/', document.baseURI).href;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = createWorker('eng', 1, { workerPath: `${base}worker.min.js`, corePath: `${base}tesseract-core-simd-lstm.wasm.js`, langPath: base.replace(/\/$/, ''), workerBlobURL: false, cacheMethod: 'none' });
  const timeout = new Promise<never>((_, no) => (timer = setTimeout(() => no(new Error('시간 초과')), TIMEOUT_MS)));
  try {
    const run = async () => {
      const wk = await pending;
      await wk.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      return (await wk.recognize(canvas, {}, { text: false, blocks: true })).data;
    };
    const data = await Promise.race([run(), timeout]);
    const lines: Word[][] = (data.blocks ?? []).flatMap((b) =>
      b.paragraphs.flatMap((p) =>
        p.lines.map((l) => l.words.map((x): Word => ({ text: x.text, conf: x.confidence, box: [x.bbox.x0 / w, x.bbox.y0 / h, (x.bbox.x1 - x.bbox.x0) / w, (x.bbox.y1 - x.bbox.y0) / h] }))),
      ),
    );
    return { photo, parsed: parseWtb(lines) };
  } finally {
    clearTimeout(timer);
    void pending.then((wk) => wk.terminate()).catch(() => undefined);
  }
}

/** 방향을 바로잡고 너비를 맞춤. 저장용 사진 = 보정 전 그림(JPEG, 약 0.3~0.6MB) */
async function normalize(file: Blob): Promise<{ canvas: HTMLCanvasElement; photo: Blob }> {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const canvas = document.createElement('canvas');
    canvas.width = OCR_WIDTH;
    canvas.height = Math.round((im.naturalHeight / im.naturalWidth) * OCR_WIDTH);
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(im, 0, 0, canvas.width, canvas.height);
    const photo = await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('사진 변환 실패'))), 'image/jpeg', 0.7));
    return { canvas, photo };
  } finally {
    URL.revokeObjectURL(url);
  }
}
