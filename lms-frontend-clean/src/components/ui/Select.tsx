'use client';

import {
  Children,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { KeyboardEvent, ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

interface Opt {
  value: string;
  label: string;
  disabled: boolean;
}

function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return '';
}

/** Flatten <option> children (through fragments / mapped arrays) into a list. */
function collectOptions(children: ReactNode, out: Opt[] = []): Opt[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{
      value?: string | number;
      disabled?: boolean;
      children?: ReactNode;
    }>;
    if (el.type === 'option') {
      const label = textOf(el.props.children);
      out.push({
        value: el.props.value !== undefined ? String(el.props.value) : label,
        label,
        disabled: !!el.props.disabled,
      });
    } else if (el.props.children) {
      collectOptions(el.props.children, out);
    }
  });
  return out;
}

/**
 * Modern dropdown that is a drop-in replacement for a native <select>.
 *
 * A visually hidden native <select> stays in the DOM as the source of truth, so
 * react-hook-form's `register`, controlled `value`/`onChange`, `disabled` and
 * refs keep working unchanged. The visible UI is a custom listbox that writes
 * back to the native element and dispatches a real `change` event.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { invalid = false, className, children, disabled, onFocus, onBlur, ...props },
  ref,
) {
  const nativeRef = useRef<HTMLSelectElement>(null);
  useImperativeHandle(ref, () => nativeRef.current as HTMLSelectElement);

  const wrapRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const options = collectOptions(children);

  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [current, setCurrent] = useState('');
  const [active, setActive] = useState(0);
  // Screen-space position for the portaled listbox (see openList — the popup is
  // rendered into document.body so a sibling panel's own stacking context, e.g. a
  // `backdrop-blur` Card below the toolbar, can never paint over it). `anchor` is
  // a `top` distance when opening downward, or a `bottom` distance when opening up.
  const [pos, setPos] = useState({ anchor: 0, left: 0, width: 0 });

  // Mirror the native element's value (covers `value` prop, register defaults,
  // and programmatic resets that don't fire events).
  const syncFromNative = useCallback(() => {
    const v = nativeRef.current?.value ?? '';
    setCurrent((prev) => (prev === v ? prev : v));
  }, []);
  useLayoutEffect(syncFromNative);

  const selected = options.find((o) => o.value === current);
  const placeholderLabel = options[0]?.label ?? '';
  const display = selected?.label ?? placeholderLabel;

  const close = useCallback(() => setOpen(false), []);

  const openList = useCallback(() => {
    if (disabled) return;
    syncFromNative();
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const need = Math.min(options.length * 38 + 12, 264);
      const up = window.innerHeight - rect.bottom < need && rect.top > need;
      setOpenUp(up);
      setPos({
        anchor: up ? window.innerHeight - rect.top : rect.bottom,
        left: rect.left,
        width: rect.width,
      });
    }
    const idx = options.findIndex((o) => o.value === (nativeRef.current?.value ?? ''));
    setActive(idx >= 0 ? idx : 0);
    setOpen(true);
  }, [disabled, options, syncFromNative]);

  const choose = useCallback(
    (opt: Opt) => {
      if (opt.disabled) return;
      const el = nativeRef.current;
      if (el && el.value !== opt.value) {
        el.value = opt.value;
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      setCurrent(opt.value);
      close();
    },
    [close],
  );

  // Close on outside click, or on scrolling anything other than the (portaled) list
  // itself — the popup's position is computed once at open time, so a page scroll
  // would otherwise leave it floating over the wrong spot.
  useEffect(() => {
    if (!open) return;
    const inside = (target: Node) =>
      !!wrapRef.current?.contains(target) || !!listRef.current?.contains(target);
    const onDown = (e: MouseEvent) => {
      if (!inside(e.target as Node)) close();
    };
    const onScroll = (e: Event) => {
      if (!inside(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [open, close]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    const step = (dir: 1 | -1) => {
      let i = active;
      for (let n = 0; n < options.length; n++) {
        i = (i + dir + options.length) % options.length;
        if (!options[i].disabled) break;
      }
      setActive(i);
    };
    if (e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(options[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'Tab') close();
  };

  return (
    <div ref={wrapRef} className="relative">
      <select
        ref={nativeRef}
        tabIndex={-1}
        aria-hidden
        disabled={disabled}
        onFocus={onFocus}
        onBlur={onBlur}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        {...props}
      >
        {children}
      </select>

      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={props['aria-label']}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          if (!wrapRef.current?.contains(e.relatedTarget as Node)) close();
          onBlur?.(e as unknown as React.FocusEvent<HTMLSelectElement>);
        }}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-cin pl-3.5 pr-3 py-2.5 text-left',
          'bg-cyan-dimmer border text-sm font-medium text-text',
          'outline-none transition-all duration-200 cursor-pointer',
          'hover:bg-cyan-dim focus-visible:bg-cyan-dim focus-visible:shadow-glow',
          open && 'bg-cyan-dim shadow-glow',
          'disabled:cursor-not-allowed disabled:opacity-50',
          invalid ? 'border-rose/50 focus-visible:border-rose' : 'border-border focus-visible:border-border2',
          open && !invalid && 'border-border2',
          className,
        )}
      >
        <span className={cn('truncate', !selected && 'text-text3')}>{display}</span>
        <ChevronDown
          size={15}
          className={cn('shrink-0 text-text3 transition-transform duration-200', open && 'rotate-180 text-text2')}
        />
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.ul
                ref={listRef}
                id={listId}
                role="listbox"
                initial={{ opacity: 0, y: openUp ? 6 : -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: openUp ? 6 : -6, scale: 0.98 }}
                transition={{ duration: 0.14, ease: 'easeOut' }}
                style={{
                  position: 'fixed',
                  left: pos.left,
                  width: pos.width,
                  ...(openUp ? { bottom: pos.anchor } : { top: pos.anchor }),
                }}
                className={cn(
                  'z-[100] max-h-64 overflow-y-auto rounded-xl p-1.5',
                  'border border-border2 bg-[#0A1020]/95 backdrop-blur-xl',
                  'shadow-[0_12px_40px_rgba(0,0,0,0.55),0_0_0_1px_rgba(56,182,255,0.06)]',
                  openUp ? 'origin-bottom mb-1.5' : 'origin-top mt-1.5',
                )}
              >
                {options.map((opt, i) => {
                  const isSelected = opt.value === current;
                  return (
                    <li
                      key={`${opt.value}-${i}`}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={opt.disabled || undefined}
                      onMouseEnter={() => !opt.disabled && setActive(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(opt)}
                      className={cn(
                        'flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm cursor-pointer select-none',
                        'transition-colors duration-100',
                        i === active && !opt.disabled ? 'bg-cyan-dim text-text' : 'text-text2',
                        isSelected && 'text-cyan font-semibold',
                        opt.disabled && 'cursor-not-allowed opacity-40',
                      )}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check size={14} className="shrink-0 text-cyan" />}
                    </li>
                  );
                })}
              </motion.ul>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
});
