import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Hourglass } from 'lucide-react';

import { LMSLogo } from '@/components/ui/LMSLogo';
import { Button, Card } from '@/components/ui';

export const metadata: Metadata = { title: 'Awaiting Approval' };

export default function PendingApprovalPage() {
  return (
    <main className="relative z-10 flex min-h-screen items-center justify-center p-6 text-text">
      <div className="w-full max-w-md space-y-8 text-center animate-panel-in">
        <div className="flex justify-center">
          <LMSLogo size="lg" showTagline />
        </div>

        <Card glow padding="lg" className="space-y-5">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-cin border border-amber/30 bg-amber/10 text-amber">
            <Hourglass size={30} />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-2xl font-extrabold text-text">Waiting for approval</h1>
            <p className="text-sm font-medium leading-relaxed text-text2">
              Your access request hasn&apos;t been approved yet. Once your HR team or administrator approves it,
              you&apos;ll get an email with a link to set your password.
            </p>
          </div>
          <Link href="/auth/login">
            <Button variant="secondary" className="w-full">
              <ArrowLeft size={15} /> Back to sign in
            </Button>
          </Link>
        </Card>
      </div>
    </main>
  );
}
