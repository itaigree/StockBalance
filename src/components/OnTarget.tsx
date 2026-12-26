import type { Category } from '../types';
import type { CategoryValuation } from '../engine';
import { targetStatus, type Gap } from '../lib/onTarget';

/** One line that says whether a category is on target: "Short of VOO (6.6) and QQQ (4.4)". */
export function OnTarget({ category, valuation }: { category: Category; valuation: CategoryValuation }) {
  const status = targetStatus(category, valuation);
  if (!status) return null;
  if (status.kind === 'empty') return <p className="on-target muted">Nothing bought yet</p>;
  if (status.kind === 'on') return <p className="on-target good-text">On target</p>;
  return status.kind === 'short' ? (
    <p className="on-target warn-text">
      Short of <Gaps gaps={status.gaps} />
    </p>
  ) : (
    <p className="on-target">
      Over on <Gaps gaps={status.gaps} />
    </p>
  );
}

const MAX = 3;

function Gaps({ gaps }: { gaps: Gap[] }) {
  const listed = gaps.length > MAX + 1 ? gaps.slice(0, MAX) : gaps;
  const rest = gaps.length - listed.length;
  return (
    <>
      {listed.map((g, i) => (
        <span key={g.name}>
          {i > 0 && (i === listed.length - 1 && rest === 0 ? ' and ' : ', ')}
          <span className={g.group ? undefined : 'ticker'}>{g.name}</span> ({g.points.toFixed(1)})
        </span>
      ))}
      {rest > 0 && ` and ${rest} more`}
    </>
  );
}
