import type { Metadata, Viewport } from 'next';
import { SessionProvider } from '@/components/providers/SessionProvider';
import { Toaster } from '@/components/ui/Toaster';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Spaize Trans – LMS for Executive Excellence',
    template: '%s | Spaize Trans',
  },
  description: 'Learn · Grow · Lead. Executive training, progress tracking and compliance for your organisation.',
  // Tab and home-screen icons come from app/icon.png and app/apple-icon.png (the logo mark).
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      {/* Only clip sideways: auth pages (register, etc.) grow taller than the
          viewport and must scroll. The dashboard scrolls inside AppShell. */}
      <body className="overflow-x-hidden">
        {/* Cinematic Aurora background effects */}
        <div className="scene" />
        <div className="bg-grid" />
        <div className="aurora-band ab1" />
        <div className="aurora-band ab2" />
        <div className="aurora-band ab3" />
        <div className="stars" />

        <SessionProvider>
          <div className="relative z-10">
            {children}
          </div>
          <Toaster />
        </SessionProvider>
      </body>
    </html>
  );
}
