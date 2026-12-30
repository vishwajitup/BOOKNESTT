import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { ToastProvider } from '@/components/ToastProvider';
import OpeningPreloader from '@/components/OpeningPreloader';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#0f2744',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'BookNest — Digital Public Library & Book Exchange System',
  description:
    'BookNest is a web-based platform enabling community members, students, professors, and schools to manage book donations, borrowing, returns, and book exchange activities.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'BookNest',
  },
  icons: {
    icon: '/booknest-logo.png',
    apple: '/booknest-logo.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={plusJakarta.className}>
        <OpeningPreloader />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
