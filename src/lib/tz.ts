// 공항 현지 시각 (오프라인, 서머타임 포함 — 기기의 시간대 자료 사용). 표에 없는 공항은 표시하지 않음
const ZONES: Record<string, string> = {
  'Asia/Seoul': 'RKSI RKSS RKPC RKPK RKTU RKTN RKJB',
  'Asia/Tokyo': 'RJAA RJTT RJBB RJGG RJFF RJCC RJSS ROAH RORS RJAW ROIG RJCH',
  'Asia/Taipei': 'RCTP', 'Asia/Hong_Kong': 'VHHH', 'Asia/Macau': 'VMMC',
  'Asia/Shanghai': 'ZBAA ZBAD ZSPD ZSSS ZGGG ZUUU ZYTX',
  'Asia/Singapore': 'WSSS', 'Asia/Bangkok': 'VTBS', 'Asia/Ho_Chi_Minh': 'VVTS VVNB VVDN', 'Asia/Manila': 'RPLL RPVM',
  'Asia/Makassar': 'WADD', 'Asia/Jakarta': 'WIII', 'Asia/Kuala_Lumpur': 'WMKK', 'Asia/Phnom_Penh': 'VDPP',
  'Asia/Kolkata': 'VIDP VABB', 'Asia/Dubai': 'OMDB', 'Asia/Qatar': 'OTHH', 'Europe/Istanbul': 'LTFM', 'Europe/Moscow': 'UUEE',
  'Asia/Tashkent': 'UTTT', 'Asia/Almaty': 'UAAA',
  'Europe/Berlin': 'EDDF EDDM', 'Europe/Paris': 'LFPG', 'Europe/London': 'EGLL', 'Europe/Rome': 'LIRF LIMC', 'Europe/Madrid': 'LEBL LEMD',
  'Europe/Vienna': 'LOWW', 'Europe/Prague': 'LKPR', 'Europe/Amsterdam': 'EHAM', 'Europe/Zurich': 'LSZH', 'Europe/Budapest': 'LHBP', 'Europe/Lisbon': 'LPPT',
  'America/Los_Angeles': 'KLAX KSFO KSEA KLAS KONT KSAN KPDX KSJC KOAK KRNO KBUR', 'America/New_York': 'KJFK KEWR KATL KIAD KBOS',
  'America/Chicago': 'KORD KDFW', 'America/Anchorage': 'PANC PACD PAFA PASY PAKN', 'America/Adak': 'PADK', 'America/Phoenix': 'KPHX', 'America/Edmonton': 'CYYC CYEG', 'Asia/Vladivostok': 'UHHH UHWW', 'Asia/Kamchatka': 'UHPP', 'Pacific/Fiji': 'NFFN', 'Pacific/Efate': 'NVVV', 'Pacific/Guadalcanal': 'AGGH', 'Pacific/Honolulu': 'PHNL', 'Pacific/Guam': 'PGUM PGSN',
  'Pacific/Midway': 'PMDY', 'Pacific/Kwajalein': 'PKWA', 'Pacific/Wake': 'PWAK', 'America/Vancouver': 'CYVR', 'America/Toronto': 'CYYZ',
  'Australia/Sydney': 'YSSY', 'Australia/Melbourne': 'YMML', 'Australia/Brisbane': 'YBBN YBCG YBCS', 'Australia/Perth': 'YPPH',
  'Pacific/Auckland': 'NZAA', 'Pacific/Port_Moresby': 'AYPY',
};
const ZONE_OF = new Map(Object.entries(ZONES).flatMap(([z, l]) => l.split(' ').map((a) => [a, z] as const)));

/** 그 시각의 UTC 차이(분) */
export function airportUtcMin(icao: string, iso: string): number | undefined {
  const tz = ZONE_OF.get(icao);
  const t = Date.parse(iso);
  if (!tz || Number.isNaN(t)) return undefined;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map((x) => [x.type, Number(x.value)]));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t) / 60_000);
  } catch {
    return undefined; // 기기에 시간대 자료 없음
  }
}

/** "1230L · UTC+9" — 날짜가 UTC와 다르면 "21일 0040L · UTC+9" */
export function localText(iso: string, min: number | undefined): string | undefined {
  const t = Date.parse(iso);
  if (min === undefined || Number.isNaN(t)) return undefined;
  const d = new Date(t + min * 60_000);
  const two = (n: number) => String(n).padStart(2, '0');
  const day = d.getUTCDate() !== new Date(t).getUTCDate() ? `${d.getUTCDate()}일 ` : '';
  const a = Math.abs(min);
  return `${day}${two(d.getUTCHours())}${two(d.getUTCMinutes())}L · UTC${min < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? `:${two(a % 60)}` : ''}`;
}
