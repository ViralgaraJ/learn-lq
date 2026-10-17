'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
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
 * puts the cursor in the first field. Rendered into <body>, so a parent with a transform or
 * backdrop blur (the sign-in card) can't shrink it to its own size.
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

  const dialog = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-void/70 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      {/* Never taller than the screen: the header stays put and the body scrolls (phones, long forms). */}
      <div ref={panel} className={cn('flex max-h-full w-full max-w-[460px] flex-col', className)} onClick={(e) => e.stopPropagation()}>
        <Card glow padding="none" className="flex max-h-full min-h-0 w-full flex-col animate-panel-in">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6 sm:py-5">
            <div className="min-w-0">
              <h3 id={titleId} className="font-display text-lg font-extrabold text-text">{title}</h3>
              {subtitle && <p className="mt-0.5 text-[12.5px] font-medium text-text2">{subtitle}</p>}
            </div>
            <IconButton aria-label="Close" onClick={onClose}><X size={16} /></IconButton>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        </Card>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}
