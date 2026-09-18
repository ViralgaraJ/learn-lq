import { cn } from '@/lib/utils';

type CardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Left gradient accent bar (cyan→violet→teal). */
  accent?: boolean;
  /** Cyan border glow. */
  glow?: boolean;
  /** Hover lift + glow (for clickable cards). */
  interactive?: boolean;
  /** Animated shimmer sweep. */
  shimmer?: boolean;
  padding?: CardPadding;
}

const PADDING: Record<CardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

/**
 * Glassmorphic panel — the base surface for the cinematic system.
 * Maps to the reference `.pc / .pbc / .sc / .ic` panels.
 */
export function Card({
  accent = false,
  glow = false,
  interactive = false,
  shimmer = false,
  padding = 'md',
  className,
  children,
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        'relative rounded-cin-lg bg-panel border border-border backdrop-blur-lg',
        'transition-all duration-200',
        glow && 'border-border2 shadow-glow',
        interactive && 'cursor-pointer hover:border-border2 hover:shadow-glow',
        (accent || shimmer) && 'overflow-hidden',
        shimmer && 'shimmer-container',
        PADDING[padding],
        className,
      )}
      {...props}
    >
      {accent && (
        <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-gradient-to-b from-cyan via-violet to-teal shadow-glow rounded-l-cin-lg" />
      )}
      {children}
    </div>
  );
}
