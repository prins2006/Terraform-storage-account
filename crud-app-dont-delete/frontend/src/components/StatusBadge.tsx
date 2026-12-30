import type { AnimeStatus } from '../types';
import { statusLabel } from '../types';

export function StatusBadge({ status }: { status: AnimeStatus }) {
  return (
    <span className={`status-badge status-${status}`}>
      <span className="dot" aria-hidden="true" />
      {statusLabel(status)}
    </span>
  );
}
