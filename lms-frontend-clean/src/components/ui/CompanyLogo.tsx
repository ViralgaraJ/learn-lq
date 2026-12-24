'use client';

import { useState } from 'react';

import { Avatar } from './Avatar';

/** A company's logo, or its initials when it has none (or the image fails to load). */
export function CompanyLogo({ name, url, size = 44 }: { name: string; url?: string | null; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (url && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        width={size}
        height={size}
        onError={() => setFailed(true)}
        className="shrink-0 rounded-cin-lg border border-border bg-white object-contain p-1"
        style={{ width: size, height: size }}
      />
    );
  }
  return <Avatar name={name} size={size > 40 ? 'lg' : size > 32 ? 'md' : 'sm'} tone="violet" />;
}
