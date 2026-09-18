import { forwardRef } from 'react';

import { cn } from '@/lib/utils';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Show a notification dot in the top-right. */
  dot?: boolean;
  'aria-label': string;
}

/**
 * Square glass icon button — maps to reference `.ib`.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { dot = false, className, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        'relative w-10 h-10 flex items-center justify-center rounded-cin flex-shrink-0',
        'bg-cyan-dimmer border border-border text-text2',
        'transition-all duration-200',
        'hover:bg-cyan-dim hover:border-border2 hover:text-cyan hover:shadow-glow',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan/40',
        className,
      )}
      {...props}
    >
      {children}
      {dot && (
        <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-rose border-2 border-void shadow-[0_0_6px_rgba(255,71,120,0.55)]" />
      )}
    </button>
  );
});
