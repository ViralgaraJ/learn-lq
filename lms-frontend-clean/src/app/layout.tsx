import type { Metadata, Viewport } from 'next';
import { SessionProvider } from '@/components/providers/SessionProvider';
import { Toaster } from '@/components/ui/Toaster';
import '@/styles/globals.css';

export const metadata: Metadata = {
  title: {
    default: 'LearnIQ – Personal learning OS',
    template: '%s | LearnIQ',
  },
  description: 'Streamlined employee training, compliance tracking, and organizational learning.',
  icons: { icon: '/favicon.ico' },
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
