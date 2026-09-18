import { forwardRef } from 'react';
import { ChevronDown } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { invalid = false, className, children, ...props },
  ref,
) {
  return (
    <div className="relative">
      <select
        ref={ref}
        className={cn(
          'w-full appearance-none rounded-cin pl-3.5 pr-9 py-2.5',
          'bg-cyan-dimmer border text-sm font-medium text-text',
          'outline-none transition-all duration-200 cursor-pointer',
          'focus:bg-cyan-dim focus:shadow-glow',
          invalid ? 'border-rose/50 focus:border-rose' : 'border-border focus:border-border2',
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        size={15}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text3"
      />
    </div>
  );
});
