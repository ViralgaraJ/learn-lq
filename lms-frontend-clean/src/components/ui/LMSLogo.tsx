import { cn } from '@/lib/utils';

type Size = 'sm' | 'md' | 'lg';

interface LMSLogoProps {
  size?: Size;
  /** Show the "Nexus Platform" tagline below the wordmark. */
  showTagline?: boolean;
  className?: string;
}

const SIZE: Record<Size, { mark: string; emoji: string; word: string; tagline: string }> = {
  sm: { mark: 'w-8 h-8 rounded-cin text-base',  emoji: 'text-base', word: 'text-base', tagline: 'text-[9px]' },
  md: { mark: 'w-10 h-10 rounded-cin text-xl',  emoji: 'text-xl',   word: 'text-lg',  tagline: 'text-[10px]' },
  lg: { mark: 'w-12 h-12 rounded-cin-lg text-2xl', emoji: 'text-2xl', word: 'text-2xl', tagline: 'text-[11px]' },
};

/**
 * LearnIQ wordmark + gradient mark — cinematic aurora variant.
 */
export function LMSLogo({ size = 'md', showTagline, className }: LMSLogoProps) {
  const s = SIZE[size];
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        className={cn(
          'flex flex-shrink-0 items-center justify-center border border-border2',
          'bg-gradient-to-br from-cyan/35 to-violet/25 shadow-glow inset-glow',
          s.mark,
        )}
      >
        📚
      </div>
      <div className="leading-tight">
        <span className={cn('block font-display font-extrabold tracking-tight text-text glow-text-cyan', s.word)}>
          LearnIQ
        </span>
        {showTagline && (
          <span className={cn('mt-0.5 block font-semibold uppercase tracking-[0.1em] text-text3', s.tagline)}>
            Nexus Platform
          </span>
        )}
      </div>
    </div>
  );
}
