'use client';

import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Card } from './Card';
import { IconButton } from './IconButton';

export interface ModalProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose: () => void;
  /** Width and other overrides for the panel (default max-w-[460px]). */
  className?: string;
  children: React.ReactNode;
}

/**
 * Centred dialog for short forms. Closes on Esc, the close button or a backdrop click,
 * locks page scrolling while open, names itself by its title for screen readers and
 * puts the cursor in the first field.
 */
export function Modal({ title, subtitle, onClose, className, children }: ModalProps) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.querySelector<HTMLElement>('input:not([type=hidden]), select, textarea')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 p-6 backdrop-blur-sm"
      onClick={onClose}
    >
      <div ref={panel} className={cn('w-full max-w-[460px]', className)} onClick={(e) => e.stopPropagation()}>
        <Card glow padding="none" className="w-full animate-panel-in">
          <div className="flex items-center justify-between border-b border-border px-6 py-5">
            <div>
              <h3 id={titleId} className="font-display text-lg font-extrabold text-text">{title}</h3>
              {subtitle && <p className="mt-0.5 text-[12.5px] font-medium text-text2">{subtitle}</p>}
            </div>
            <IconButton aria-label="Close" onClick={onClose}><X size={16} /></IconButton>
          </div>
          {children}
        </Card>
      </div>
    </div>
  );
}
