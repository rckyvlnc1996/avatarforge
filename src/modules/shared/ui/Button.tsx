import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  block?: boolean;
  size?: 'md' | 'lg';
  /** Square icon-only button; pass an aria-label. */
  icon?: boolean;
}

export function buttonClass({ variant = 'primary', block, size = 'md', icon }: Pick<ButtonProps, 'variant' | 'block' | 'size' | 'icon'>) {
  return ['af-btn', `af-btn--${variant}`, block && 'af-btn--block', size === 'lg' && 'af-btn--lg', icon && 'af-icon-btn']
    .filter(Boolean)
    .join(' ');
}

export function Button({ variant, block, size, icon, className, type = 'button', ...rest }: ButtonProps) {
  const cls = [buttonClass({ variant, block, size, icon }), className].filter(Boolean).join(' ');
  return <button type={type} className={cls} {...rest} />;
}
