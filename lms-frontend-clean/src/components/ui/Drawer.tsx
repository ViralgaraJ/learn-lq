'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Optional element shown before the title (e.g. an avatar). */
  leading?: React.ReactNode;
  children: React.ReactNode;
  /** Sticky action bar pinned to the bottom of the panel. */
  footer?: React.ReactNode;
  className?: string;
}

/**
 * Right-hand slide-over panel. Rendered in a portal so page stacking contexts
 * (blurred header etc.) can never trap it; Esc and backdrop click close it.
 */
export function Drawer({ open, onClose, title, subtitle, leading, children, footer, className }: DrawerProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true">
          <motion.div
            className="absolute inset-0 bg-void/70 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          />
          <motion.aside
            className={cn(
              'absolute right-0 top-0 flex h-full w-full max-w-[480px] flex-col',
              'border-l border-border2 bg-[#0A1020] shadow-[-24px_0_60px_rgba(0,0,0,0.5)]',
              className,
            )}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.24, ease: 'easeOut' }}
          >
            <header className="flex items-start gap-3.5 border-b border-border px-6 py-5">
              {leading}
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-lg font-extrabold text-text">{title}</h2>
                {subtitle && <div className="mt-0.5 text-[12.5px] font-medium text-text2">{subtitle}</div>}
              </div>
              <button
                type="button"
                aria-label="Close panel"
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-cin border border-border text-text2 transition-colors hover:border-border2 hover:bg-cyan-dim hover:text-cyan"
              >
                <X size={16} />
              </button>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

            {footer && <footer className="border-t border-border bg-cyan/[0.03] px-6 py-4">{footer}</footer>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
