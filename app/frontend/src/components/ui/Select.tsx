import { SelectHTMLAttributes } from 'react';

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`border rounded-lg px-3 py-1.5 text-sm ${className}`} {...rest}>
      {children}
    </select>
  );
}
