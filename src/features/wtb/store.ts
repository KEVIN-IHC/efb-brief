// WTB 저장 (IndexedDB wtb, 기기 안에만). 추가만 — 같은 REV을 다시 넣으면 나중 것이 유효, 앞 것도 남음
import { useEffect, useState } from 'react';
import { getDB } from '../../db/schema';
import { uuid } from '../../lib/uuid';
import type { WtbRecord } from './types';

const events = new EventTarget();

export async function addWtb(r: Omit<WtbRecord, 'id' | 'savedAt'>): Promise<void> {
  await (await getDB()).add('wtb', { ...r, id: uuid(), savedAt: new Date().toISOString() });
  events.dispatchEvent(new Event('change'));
}

/** 취소: 원래 기록은 두고 취소 기록을 추가 */
export async function voidWtb(r: WtbRecord): Promise<void> {
  const { photo: _photo, ...rest } = r;
  await addWtb({ ...rest, voidOf: r.id });
}

export const listWtb = async (flightId: string): Promise<WtbRecord[]> => (await getDB()).getAllFromIndex('wtb', 'byFlight', flightId);

/** 유효한 판만, REV 높은 순. REV마다 나중에 저장한 것 하나 */
export function activeRevs(all: WtbRecord[]): WtbRecord[] {
  const dead = new Set(all.flatMap((r) => (r.voidOf ? [r.voidOf] : [])));
  const by = new Map<number, WtbRecord>();
  for (const r of [...all].sort((a, b) => a.savedAt.localeCompare(b.savedAt))) if (!r.voidOf && !dead.has(r.id)) by.set(r.rev, r);
  return [...by.values()].sort((a, b) => b.rev - a.rev);
}

export function useWtb(flightId: string): WtbRecord[] {
  const [all, setAll] = useState<{ id: string; recs: WtbRecord[] }>({ id: flightId, recs: [] });
  useEffect(() => {
    let live = true;
    const load = () => void listWtb(flightId).then((recs) => live && setAll({ id: flightId, recs: activeRevs(recs) }));
    load();
    events.addEventListener('change', load);
    return () => {
      live = false;
      events.removeEventListener('change', load);
    };
  }, [flightId]);
  return all.id === flightId ? all.recs : [];
}
