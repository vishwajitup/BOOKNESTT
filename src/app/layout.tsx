import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'BookNest — Digital Public Library & Book Exchange System',
  description:
    'Community public library catalog, donor management, book circulation, and peer-to-peer book exchange platform.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
