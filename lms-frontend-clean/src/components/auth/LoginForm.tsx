'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, Loader2, Mail, Lock } from 'lucide-react';

import { cn } from '@/lib/utils';

export function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
        callbackUrl: '/dashboard',
      });

      if (result?.error) {
        setError('Invalid email or password. Please try again.');
        setLoading(false);
        return;
      }

      if (result?.url) {
        router.push(result.url);
      }
    } catch {
      setError('An unexpected error occurred. Please try again.');
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <div className="flex gap-3 bg-rose/10 border border-rose/30 rounded-cin-lg p-4 text-sm text-rose animate-fade-slide">
          <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
          <p className="font-semibold">{error}</p>
        </div>
      )}

      {/* Email Field */}
      <div>
        <label className="block text-xs font-bold uppercase tracking-wider text-text3 mb-2">
          Email Address
        </label>
        <div className="relative flex items-center">
          <Mail size={16} className="absolute left-3 text-text3" />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="w-full bg-cyan-dimmer border border-border rounded-cin-lg pl-10 pr-4 py-2.5 text-text placeholder:text-text3 focus:outline-none focus:border-border2 focus:shadow-glow transition-all"
            disabled={loading}
          />
        </div>
      </div>

      {/* Password Field */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="block text-xs font-bold uppercase tracking-wider text-text3">
            Password
          </label>
          <Link href="/auth/forgot-password" className="text-xs font-bold text-cyan hover:underline">
            Forgot?
          </Link>
        </div>
        <div className="relative flex items-center">
          <Lock size={16} className="absolute left-3 text-text3" />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            className="w-full bg-cyan-dimmer border border-border rounded-cin-lg pl-10 pr-4 py-2.5 text-text placeholder:text-text3 focus:outline-none focus:border-border2 focus:shadow-glow transition-all"
            disabled={loading}
          />
        </div>
      </div>

      {/* Sign In Button */}
      <button
        type="submit"
        disabled={loading || !email || !password}
        className={cn(
          'w-full py-2.5 px-4 rounded-cin-lg font-bold text-sm transition-all duration-200',
          'bg-gradient-to-r from-cyan to-violet hover:shadow-glow',
          'text-white disabled:opacity-50 disabled:cursor-not-allowed',
          'flex items-center justify-center gap-2',
        )}
      >
        {loading ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            Signing in...
          </>
        ) : (
          'Sign In'
        )}
      </button>
    </form>
  );
}
