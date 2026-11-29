// WTB(ACARS 중량·배분 전문, 로드시트). 용도 = 기록 + 검산. FMS 자동 입력 아님 (D-113)
export const WTB_KEYS = ['cock', 'cab', 'F', 'C', 'Y', 'INF', 'ttl', 'pob', 'cgo', 'bw', 'bi', 'sow', 'doi', 'pld', 'zfw', 'zcg', 'tow', 'tcg', 'law', 'tof', 'tif', 'wing', 'tail', 'fuel', 'taxi'] as const;
export type WtbKey = (typeof WTB_KEYS)[number];
export type WtbValues = Record<WtbKey, number | null>;
/** 사진 안 자리 [왼쪽, 위, 너비, 높이] (0~1) */
export type Box = [number, number, number, number];

export const WTB_LABEL: Record<WtbKey, string> = {
  cock: 'COCKPIT CREW', cab: 'CABIN CREW', F: 'PAX F', C: 'PAX C', Y: 'PAX Y', INF: 'INF', ttl: 'PAX TTL', pob: 'POB', cgo: 'CGO',
  bw: 'BW', bi: 'BI', sow: 'SOW', doi: 'DOI', pld: 'PAYLOAD', zfw: 'ZFW', zcg: 'ZFWCG', tow: 'TOW', tcg: 'TOCG', law: 'LDW',
  tof: 'TOF', tif: 'TIF', wing: 'WING FUEL', tail: 'TAIL FUEL', fuel: 'TTL FUEL', taxi: 'TAXI FUEL',
};
/** 소수 한 자리 칸 */
export const DEC_KEYS: ReadonlySet<WtbKey> = new Set(['bi', 'doi', 'zcg', 'tcg']);

export interface WtbHead {
  rev: number | null;
  time: string; // HHMM (UTC)
  flightNo: string; // 숫자만
  date: string; // DDMON
  reg: string;
  unit: 'lbs' | 'kg' | '';
}

export interface WtbParsed {
  head: WtbHead;
  v: WtbValues;
  notice: string;
  /** 확인이 필요한 칸 (못 읽음·흐림) */
  unsure: WtbKey[];
  boxes: Partial<Record<WtbKey, Box>>;
}

/** 저장 기록 — 고치지 않고 추가만. 취소도 기록 추가 (voidOf) */
export interface WtbRecord {
  id: string;
  flightId: string;
  savedAt: string;
  rev: number;
  head: WtbHead;
  v: WtbValues;
  notice: string;
  boxes: Partial<Record<WtbKey, Box>>;
  source: 'photo' | 'text';
  /** 기기 안에만. 동기화하지 않음 */
  photo?: Blob;
  voidOf?: string;
}
