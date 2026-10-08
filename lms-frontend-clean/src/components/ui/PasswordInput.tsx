'use client';

import { forwardRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

import { Input, type InputProps } from './Input';

/** Password field with an eye button that shows / hides what was typed. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type' | 'trailing'>>(
  function PasswordInput(props, ref) {
    const [visible, setVisible] = useState(false);
    return (
      <Input
        ref={ref}
        {...props}
        type={visible ? 'text' : 'password'}
        trailing={
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            title={visible ? 'Hide password' : 'Show password'}
            className="-mr-1 flex-shrink-0 rounded p-1 text-text3 transition-colors hover:text-cyan focus-visible:outline-none focus-visible:text-cyan"
          >
            {visible ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>
        }
      />
    );
  },
);
