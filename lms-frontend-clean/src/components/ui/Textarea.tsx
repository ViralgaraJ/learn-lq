import { forwardRef } from 'react';

import { cn } from '@/lib/utils';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { invalid = false, className, ...props },
  ref,
) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'w-full rounded-cin px-3.5 py-2.5 resize-y min-h-[88px]',
        'bg-cyan-dimmer border text-sm font-medium text-text placeholder:text-text3',
        'outline-none transition-all duration-200',
        'focus:bg-cyan-dim focus:shadow-glow',
        invalid ? 'border-rose/50 focus:border-rose' : 'border-border focus:border-border2',
        className,
      )}
      {...props}
    />
  );
});
