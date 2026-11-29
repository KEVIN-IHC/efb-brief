// 난류(SR) 구간 블록 — NAV LOG SR 값으로 묶은 연속 구간
import { fmtHm } from '../../../lib/format';
import { formatZ } from '../../../lib/time';
import { SR_THRESHOLDS, turbulenceZones, type TurbZone } from '../turbulence';
import type { OfpData } from '../types';
import { DocSection } from './ui';

export function TurbulenceBlock({ o, onZone, className }: { o: OfpData; onZone?: (z: TurbZone) => void; className?: string }) {
  const zones = turbulenceZones(o.route);
  const high = zones.filter((z) => z.level === 'warning').length;
  const total = Math.max(1, o.route[o.route.length - 1]?.cumMin ?? 1);
  return (
    <DocSection className={className} title="Turbulence · SR" meta={zones.length ? `${zones.length} ZONES${high ? ` · ${high} HIGH` : ''} · 임시 기준` : 'NIL'}>
      {zones.length === 0 ? (
        <p className="muted small">SR {SR_THRESHOLDS.caution} 이상 구간 없음</p>
      ) : (
        <ul className="tz">
          {zones.map((z, i) => {
            const a = z.from.cumMin;
            const b = z.to.cumMin;
            return (
              <li key={i} className={`tz-${z.level}`}>
                <button className="tz-btn" onClick={onZone ? () => onZone(z) : undefined} disabled={!onZone} aria-label={onZone ? `${z.from.name}–${z.to.name} 지도에서 보기` : undefined}>
                  <span className="tz-sr">
                    <small>SR</small>
                    <b className="mono">{z.maxSr}</b>
                  </span>
                  <span className="tz-mid">
                    <b className="mono">
                      {z.from.name} → {z.to.name}
                    </b>
                    <span className="mono tz-t">
                      {formatZ(z.from.eto)}–{formatZ(z.to.eto)}
                    </span>
                    <span className="tz-bar" aria-hidden="true">
                      <i style={{ left: `${(a / total) * 100}%`, width: `${Math.max(1.5, ((b - a) / total) * 100)}%` }} />
                    </span>
                    <span className="mono tz-s">
                      T/O +{fmtHm(a)} ~ +{fmtHm(b)}
                    </span>
                  </span>
                  <span className="tz-r mono">
                    <b>{z.fls}</b>
                    <span>{fmtHm(Math.max(0, b - a))}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </DocSection>
  );
}
