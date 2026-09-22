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
 * Centered modal dialog. Rendered in a portal so page stacking contexts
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
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            className="absolute inset-0 bg-void/70 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
          />
          <motion.div
            className={cn(
              'relative flex max-h-[88vh] w-full max-w-[640px] flex-col overflow-hidden',
              'rounded-cin-xl border border-border2 bg-panel2 shadow-glow-vc backdrop-blur-2xl',
              className,
            )}
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'tween', duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Aurora accent, ties the panel back to the brand without adding noise. */}
            <span className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-cyan via-violet to-transparent" />

            <header className="flex items-start gap-3.5 border-b border-border bg-white/[0.02] px-6 py-5">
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
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
