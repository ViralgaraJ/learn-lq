import { ReactNode } from 'react';

/**
 * Shared auth-screen panel (logo + heading + footer). Every auth page — sign in,
 * register, password reset, invites — renders through this so they stay identical.
 */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <main className="relative z-20 flex min-h-screen items-center justify-center px-4 py-6">
      <div className="w-full max-w-[440px] space-y-6 rounded-cin-xl bg-panel p-8 shadow-glow panel-glass animate-panel-in">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-cin border border-border2 bg-gradient-to-br from-cyan/35 to-violet/25 text-xl shadow-glow inset-glow">
            📚
          </div>
          <div className="font-display text-xl font-extrabold tracking-tight text-text glow-text-cyan">LearnIQ</div>
        </div>
        <div>
          <h1 className="mb-1.5 font-display text-3xl font-extrabold tracking-tight text-text">{title}</h1>
          <p className="text-sm font-medium text-text2">{subtitle}</p>
        </div>
        {children}
        <p className="text-center text-xs font-semibold text-text3">
          Powered by <span className="font-extrabold text-text2">ViralgaraJ (Pvt) Ltd.</span>
        </p>
      </div>
    </main>
  );
}
