import type { ButtonHTMLAttributes, HTMLAttributes } from 'react';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={['af-card', className].filter(Boolean).join(' ')} {...rest} />;
}

/** A card that is a real button, so it works with keyboards and screen readers. */
export function CardButton({ className, type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={['af-card', className].filter(Boolean).join(' ')} {...rest} />;
}
