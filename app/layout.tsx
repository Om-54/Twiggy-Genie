import type { Metadata } from 'next';
import { JetBrains_Mono, Manrope, Plus_Jakarta_Sans } from 'next/font/google';
import { TwiggyCareMount } from '@/components/support/TwiggyCareMount';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Twiggy Genie — Safety-First Conversational Food Ordering',
  description:
    'Discover Indian kitchens and order with live dietary & allergen Safety Passports, Smart Rescue trade-offs, and AI chat across six cities.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${manrope.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-[#C44517]/15 selection:text-[#20251F]">
        {children}
        <TwiggyCareMount />
      </body>
    </html>
  );
}
