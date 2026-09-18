import { Construction, type LucideIcon } from 'lucide-react';

import { Card } from './Card';

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  detail?: string;
  action?: React.ReactNode;
}

/**
 * Centered empty / placeholder panel for stub routes and no-data states.
 */
export function EmptyState({ icon: Icon = Construction, title, detail, action }: EmptyStateProps) {
  return (
    <Card padding="lg" className="flex flex-col items-center text-center gap-4 py-12">
      <div className="w-16 h-16 rounded-cin bg-gradient-to-br from-violet/35 to-cyan/25 border border-border2 flex items-center justify-center text-cyan shadow-glow">
        <Icon size={26} />
      </div>
      <div className="space-y-1.5">
        <p className="font-display text-lg font-extrabold text-text">{title}</p>
        {detail && <p className="text-[13px] font-medium text-text2 max-w-md">{detail}</p>}
      </div>
      {action}
    </Card>
  );
}
