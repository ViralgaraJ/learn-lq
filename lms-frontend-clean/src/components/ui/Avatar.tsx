'use client';

import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';

type AvatarSize = 'sm' | 'md' | 'lg';
type AvatarTone = 'cyan' | 'violet' | 'teal' | 'amber';

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  name?: string;
  /** Photo URL (a backend path like `/profile-photos/…` or an absolute URL). Falls back to initials. */
  src?: string | null;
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

/** Backend paths are served through the same-origin BFF proxy. */
export function photoUrl(src?: string | null): string | null {
  if (!src) return null;
  return src.startsWith('/') && !src.startsWith('/api/') ? `/api/backend${src}` : src;
}

/**
 * Profile photo, or gradient initials when there is none (or it fails to load)
 * — maps to reference `.uav / .avb / .iav`.
 */
export function Avatar({ name, src, size = 'md', tone = 'cyan', className, ...props }: AvatarProps) {
  const url = photoUrl(src);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);

  return (
    <div
      className={cn(
        'relative flex items-center justify-center flex-shrink-0 overflow-hidden font-bold text-white',
        'bg-gradient-to-br border border-border2 shadow-glow',
        SIZES[size],
        TONES[tone],
        className,
      )}
      {...props}
    >
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={name ?? ''} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        initials(name)
      )}
    </div>
  );
}
