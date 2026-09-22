import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** Right-aligned actions (buttons, etc.). */
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Consistent page heading: title (with cyan glow) + subtitle + actions.
 */
export function PageHeader({ title, subtitle, actions, className }: PageHeaderProps) {
  return (
    <header className={cn('flex items-start justify-between gap-4 flex-wrap', className)}>
      <div className="min-w-0">
        <h1 className="font-display text-2xl sm:text-[28px] font-extrabold text-text tracking-tight glow-text-cyan">
          {title}
        </h1>
        {subtitle && <p className="text-sm font-medium text-text2 mt-1.5 max-w-2xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center justify-end gap-2.5">{actions}</div>}
    </header>
  );
}
