/** "2h 14m ago" 형식 경과 시간 (SPEC §2.2 신선도 표시) */
export function formatAgo(iso: string | null | undefined, now: number = Date.now()): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '—';
  const diff = Math.max(0, Math.floor((now - t) / 60000)); // 분
  if (diff < 1) return 'just now';
  const d = Math.floor(diff / 1440);
  const h = Math.floor((diff % 1440) / 60);
  const m = diff % 60;
  if (d > 0) return `${d}d ${h}h ago`;
  if (h > 0) return `${h}h ${m}m ago`;
  return `${m}m ago`;
}

/** "0312Z" (UTC HHMM) */
export function formatZ(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}Z`;
}

/** "05 0312Z" (UTC 일 + HHMM) */
export function formatDayZ(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getUTCDate()).padStart(2, '0')} ${formatZ(iso)}`;
}

/** 시각 칸: "400" → "0400" (3자리면 앞에 0). 그 밖은 그대로 */
export const padHhmm = (s: string) => (/^\d{3}$/.test(s.trim()) && Number(s.trim().slice(1)) < 60 ? `0${s.trim()}` : s);

/** HHMM(Z) → 기준 시각에 가장 가까운 날의 ISO. 잘못된 시각이면 undefined */
export function hhmmToIso(s: string, ref: number): string | undefined {
  const m = /^(\d{2})(\d{2})$/.exec(padHhmm(s).trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return undefined;
  const d = new Date(ref);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Number(m[1]), Number(m[2]));
  if (t - ref > 12 * 3_600_000) t -= 86_400_000;
  if (ref - t > 12 * 3_600_000) t += 86_400_000;
  return new Date(t).toISOString();
}

export function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}
