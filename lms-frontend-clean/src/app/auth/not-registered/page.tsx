import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Mail, ShieldX } from 'lucide-react';

import { LMSLogo } from '@/components/ui/LMSLogo';
import { Button, Card } from '@/components/ui';

export const metadata: Metadata = { title: 'Account Not Registered' };

export default function NotRegisteredPage() {
  return (
    <main className="relative z-10 flex min-h-screen items-center justify-center p-6 text-text">
      <div className="w-full max-w-md space-y-8 text-center animate-panel-in">
        <div className="flex justify-center">
          <LMSLogo size="lg" showTagline />
        </div>

        <Card glow padding="lg" className="space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-cin border border-rose/30 bg-rose/10 text-rose">
            <ShieldX size={30} />
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-2xl font-extrabold text-text">Account not found</h1>
            <p className="text-sm font-medium leading-relaxed text-text2">
              Your Google or Microsoft account is not registered in this system. Please contact
              your HR administrator to get access.
            </p>
          </div>

          <div className="rounded-cin border border-border bg-cyan-dimmer p-4 text-left">
            <div className="flex gap-3">
              <Mail size={16} className="mt-0.5 flex-shrink-0 text-cyan" />
              <div>
                <p className="text-xs font-extrabold text-text">Need access?</p>
                <p className="mt-1 text-xs font-medium leading-relaxed text-text2">
                  Contact your administrator or HR team and provide your work email address.
                  They will register you and you can then sign in.
                </p>
              </div>
            </div>
          </div>

          <Link href="/auth/login" className="block">
            <Button variant="secondary" className="w-full">
              <ArrowLeft size={14} />
              Back to Sign In
            </Button>
          </Link>
        </Card>

        <p className="text-[11px] font-semibold text-text3">
          Powered by <span className="font-extrabold text-text2">ViralgaraJ (Pvt) Ltd</span>
        </p>
      </div>
    </main>
  );
}
