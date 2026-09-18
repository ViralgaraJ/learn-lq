import { cn } from '@/lib/utils';

type AvatarSize = 'sm' | 'md' | 'lg';
type AvatarTone = 'cyan' | 'violet' | 'teal' | 'amber';

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  name?: string;
  size?: AvatarSize;
  tone?: AvatarTone;
}

const SIZES: Record<AvatarSize, string> = {
  sm: 'w-9 h-9 text-xs rounded-cin',
  md: 'w-11 h-11 text-sm rounded-cin',
  lg: 'w-12 h-12 text-base rounded-cin-lg',
};

const TONES: Record<AvatarTone, string> = {
  cyan:   'from-cyan/55 to-violet/45',
  violet: 'from-violet/55 to-cyan/45',
  teal:   'from-teal/55 to-cyan/45',
  amber:  'from-amber/55 to-rose/45',
};

function initials(name?: string): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/**
 * Gradient initials avatar — maps to reference `.uav / .avb / .iav`.
 */
export function Avatar({ name, size = 'md', tone = 'cyan', className, ...props }: AvatarProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-center flex-shrink-0 font-bold text-white',
        'bg-gradient-to-br border border-border2 shadow-glow',
        SIZES[size],
        TONES[tone],
        className,
      )}
      {...props}
    >
      {initials(name)}
    </div>
  );
}
