import { SelectHTMLAttributes } from 'react';

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`border border-input rounded-lg px-3 py-1.5 text-sm bg-background text-foreground ${className}`} {...rest}>
      {children}
    </select>
  );
}
