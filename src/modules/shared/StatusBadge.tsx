import { STATUS_INFO } from '../core/publishing';
import type { PublishStatus } from '../core/schema';

/** Publishing status chip, used on project cards, Home and the Publishing Assistant. */
export function StatusBadge({ status }: { status: PublishStatus }) {
  return <span className={`af-badge af-status af-status--${status}`}>{STATUS_INFO[status].label}</span>;
}
