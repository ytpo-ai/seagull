import { TextareaHTMLAttributes } from 'react';

export function Textarea({ className = '', ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full border border-input rounded-lg px-3 py-2 text-sm bg-background text-foreground focus:ring-2 focus:ring-primary focus:border-primary ${className}`}
      {...rest}
    />
  );
}
