import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** Empty states usually stand in for a whole screen under its h1, so the title is an h2; use 1 when it is the whole page, 3 inside an h2 section. */
  headingLevel?: 1 | 2 | 3;
}

export function EmptyState({ icon, title, children, action, headingLevel = 2 }: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className="af-empty">
      {icon && (
        <div className="af-empty-icon" aria-hidden="true">
          {icon}
        </div>
      )}
      <Heading className="af-empty-title">{title}</Heading>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="af-spinner-wrap" role="status">
      <div className="af-spinner" aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
    </div>
  );
}
