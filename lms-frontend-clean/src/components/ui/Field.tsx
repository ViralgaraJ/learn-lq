import { cn } from '@/lib/utils';

export interface FieldProps {
  label?: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Form field wrapper: label + control + hint/error.
 */
export function Field({ label, hint, error, htmlFor, className, children }: FieldProps) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="block text-[12px] font-bold uppercase tracking-wider text-text2">
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-[11.5px] font-semibold text-rose">{error}</p>
      ) : hint ? (
        <p className="text-[11.5px] font-medium text-text3">{hint}</p>
      ) : null}
    </div>
  );
}
