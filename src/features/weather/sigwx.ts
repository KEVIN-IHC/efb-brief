// 공식 WAFS SIGWX 차트 (D-119): WAFC Washington 발표, FL250–600, T+24. AWC가 그림(GIF)으로 공개 — 6시간마다
// 파일 이름의 시(HH) = 유효 시각. 같은 주소가 날마다 덮어써지므로 주소 뒤에 유효 시각을 붙여 저장(서비스 워커 'sigwx' 캐시)
// 다른 사이트 그림이라 앱이 내용·헤더를 읽을 수 없음 → 유효 시각의 최종 기준은 차트 안 VALID
const H = 3_600_000;
export const SIGWX_CACHE = 'sigwx';

export const SIGWX_AREAS: { id: string; label: string }[] = [
  { id: 'm', label: '북태평양 M' },
  { id: 'f', label: '태평양 F' },
  { id: 'i', label: '북태평양·북극 I' },
  { id: 'g', label: '유라시아·북극 G' },
  { id: 'd', label: '유럽·아시아 D' },
  { id: 'e', label: '인도양 E' },
  { id: 'c', label: '유럽·아프리카 C' },
  { id: 'h', label: '북대서양 H' },
  { id: 'b', label: '대서양 B' },
  { id: 'a', label: '미주 A' },
  { id: 'j', label: '남태평양·남극 J' },
  { id: 'k', label: '남인도양·남극 K' },
];

/** 항로에 맞는 구역 (대략 — 화면에서 바꿀 수 있음) */
export function sigwxArea(route: { lat: number; lon: number }[]): string {
  if (!route.length) return 'm';
  const la = route.map((p) => p.lat);
  const lo = route.map((p) => (p.lon + 360) % 360);
  const lat0 = Math.min(...la);
  const in_ = (a: number, b: number) => lo.every((x) => x >= a && x <= b);
  if (in_(100, 255)) return lat0 >= -5 ? 'm' : 'f';
  if (in_(100, 300)) return 'i'; // 미 동부까지
  if (in_(60, 180)) return lat0 < 5 ? 'e' : 'd';
  if (lo.every((x) => x <= 150 || x >= 340)) return lat0 >= 25 ? 'g' : 'd';
  return 'h';
}

export interface SigwxTime {
  valid: number;
  /** 발표 기준 시각 = 유효 − 24시간 */
  issued: number;
}
/** 지금 볼 수 있는 유효 시각들: 지난 3시간 ~ 이미 올라온 것까지. 보통 발표 기준 5.6시간 뒤 올라오므로 7시간 뒤부터 */
export function sigwxTimes(now: number): SigwxTime[] {
  const out: SigwxTime[] = [];
  for (let v = Math.ceil((now - 3 * H) / (6 * H)) * 6 * H; v - 24 * H + 7 * H <= now; v += 6 * H) out.push({ valid: v, issued: v - 24 * H });
  return out;
}
export function sigwxUrl(area: string, valid: number): string {
  const iso = new Date(valid).toISOString();
  return `https://aviationweather.gov/data/products/swh/${iso.slice(11, 13)}_sigwx_hi_${area}.gif?valid=${iso.slice(0, 13)}`;
}
/** 비행 가운데 시각에 가장 가까운 유효 시각의 번호. 비행이 자료 밖이면 지금 */
export function bestTime(times: SigwxTime[], mid: number, now: number): number {
  const last = times[times.length - 1];
  const t = last && mid >= times[0].valid - 3 * H && mid <= last.valid + 3 * H ? mid : mid > (last?.valid ?? 0) && mid - (last?.valid ?? 0) < 24 * H ? last.valid : now;
  return times.reduce((b, x, i) => (Math.abs(x.valid - t) < Math.abs(times[b].valid - t) ? i : b), 0);
}

/** 그림 한 장을 받아 서비스 워커 캐시에 남김 (이미 있으면 그대로). 실패하면 잘못 저장된 것을 지움 */
export function loadSigwx(url: string): Promise<boolean> {
  return new Promise((res) => {
    const im = new Image();
    const t = setTimeout(() => ((im.src = ''), res(false)), 30_000);
    im.onload = () => (clearTimeout(t), res(true));
    im.onerror = () => {
      clearTimeout(t);
      void dropSigwx(url).then(() => res(false));
    };
    im.src = url;
  });
}
export async function dropSigwx(url: string): Promise<void> {
  try {
    await (await caches.open(SIGWX_CACHE)).delete(url);
  } catch {
    /* 캐시를 못 쓰는 환경 */
  }
}
export async function isSaved(url: string): Promise<boolean> {
  try {
    return !!(await (await caches.open(SIGWX_CACHE)).match(url));
  } catch {
    return false;
  }
}
export const AREA_KEY = 'efb.sigwx.area';
export function readArea(route: { lat: number; lon: number }[], key: string): string {
  try {
    const v = (JSON.parse(localStorage.getItem(AREA_KEY) ?? '{}') as Record<string, string>)[key];
    if (SIGWX_AREAS.some((a) => a.id === v)) return v;
  } catch {
    /* 기본 */
  }
  return sigwxArea(route);
}
/** 오프라인 저장(비행 준비): 이 구역의 모든 유효 시각 */
export async function prefetchSigwx(route: { lat: number; lon: number }[], key: string): Promise<boolean> {
  const area = readArea(route, key);
  const r = await Promise.all(sigwxTimes(Date.now()).map((t) => loadSigwx(sigwxUrl(area, t.valid))));
  return r.every(Boolean);
}

/** 다시 받기: 새것을 받은 뒤에만 저장본을 바꿈 (실패하면 예전 저장본 유지). 주소에 &r= 을 붙여 서비스 워커·브라우저 캐시를 건너뜀 */
export async function replaceSigwx(url: string): Promise<boolean> {
  const fresh = `${url}&r=${Date.now()}`;
  if (!(await loadSigwx(fresh))) return false; // 그림으로 열리는지 먼저 확인 (내용은 읽을 수 없음)
  try {
    const r = await fetch(fresh, { mode: 'no-cors', cache: 'force-cache' });
    await (await caches.open(SIGWX_CACHE)).put(url, r);
    return true;
  } catch {
    return false;
  }
}
