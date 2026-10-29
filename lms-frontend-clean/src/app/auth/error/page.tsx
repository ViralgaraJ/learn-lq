import type { Metadata } from 'next';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft } from 'lucide-react';

import { LMSLogo } from '@/components/ui/LMSLogo';
import { Button, Card } from '@/components/ui';

export const metadata: Metadata = { title: 'Auth Error' };

const MESSAGES: Record<string, string> = {
  OAuthSignin: 'Could not start the OAuth sign-in flow.',
  OAuthCallback: 'There was an error processing the OAuth callback.',
  OAuthCreateAccount: 'Your account could not be created.',
  EmailCreateAccount: 'Your email account could not be created.',
  Callback: 'There was an error during the callback.',
  OAuthAccountNotLinked: 'This email is already associated with another provider.',
  AccessDenied: 'Access denied. Your account may not be registered.',
  Default: 'An unexpected authentication error occurred.',
};

export default async function AuthErrorPage(props: { searchParams: Promise<{ error?: string }> }) {
  const searchParams = await props.searchParams;
  const message = MESSAGES[searchParams.error ?? 'Default'] ?? MESSAGES.Default;

  return (
    <main className="relative z-10 flex min-h-screen items-center justify-center p-6 text-text">
      <div className="w-full max-w-md space-y-8 text-center animate-panel-in">
        <div className="flex justify-center">
          <LMSLogo size="lg" showTagline />
        </div>

        <Card glow padding="lg" className="space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-cin border border-rose/30 bg-rose/10 text-rose">
            <AlertTriangle size={28} />
          </div>
          <div>
            <h1 className="font-display text-xl font-extrabold text-text">Authentication Error</h1>
            <p className="mt-2 text-sm font-medium text-text2">{message}</p>
          </div>
          <Link href="/auth/login" className="block">
            <Button variant="secondary" className="w-full">
              <ArrowLeft size={14} />
              Try Again
            </Button>
          </Link>
        </Card>
      </div>
    </main>
  );
}
