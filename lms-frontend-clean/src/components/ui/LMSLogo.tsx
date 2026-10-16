import Image from 'next/image';

import logo from '@/assets/logo-badge.jpg';
import { cn } from '@/lib/utils';

type Size = 'sm' | 'md' | 'lg';

interface LMSLogoProps {
  size?: Size;
  /** Show the "Learn · Grow · Lead" tagline below the wordmark. */
  showTagline?: boolean;
  className?: string;
}

const SIZE: Record<Size, { mark: string; word: string; tagline: string }> = {
  sm: { mark: 'h-9 w-9', word: 'text-[13px]', tagline: 'text-[8.5px]' },
  md: { mark: 'h-11 w-11', word: 'text-[15px]', tagline: 'text-[9.5px]' },
  lg: { mark: 'h-14 w-14', word: 'text-lg', tagline: 'text-[10.5px]' },
};

/**
 * Spaize Trans logo: the client's badge (src/assets/logo.jpeg, margins trimmed so the ring is centred)
 * beside the wordmark, with "Trans" in the brand gold as in the badge.
 */
export function LMSLogo({ size = 'md', showTagline, className }: LMSLogoProps) {
  const s = SIZE[size];
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        className={cn(
          'relative flex-shrink-0 overflow-hidden rounded-full bg-white ring-1 ring-gold/45',
          'shadow-[0_0_18px_rgba(224,165,59,0.22)]',
          s.mark,
        )}
      >
        <Image src={logo} alt="" fill unoptimized className="object-cover" priority />
      </div>
      <div className="min-w-0 leading-tight">
        <span className={cn('block whitespace-nowrap font-display font-extrabold uppercase tracking-[0.09em]', s.word)}>
          <span className="text-text">Spaize</span>{' '}
          <span className="bg-gradient-to-r from-gold-light via-gold to-gold-dark bg-clip-text text-transparent">Trans</span>
        </span>
        {showTagline && (
          <span className={cn('mt-1 block whitespace-nowrap font-semibold uppercase tracking-[0.16em] text-text3', s.tagline)}>
            Learn <span className="text-gold/80">·</span> Grow <span className="text-gold/80">·</span> Lead
          </span>
        )}
      </div>
    </div>
  );
}
