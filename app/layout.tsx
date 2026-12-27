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

const INTRO_BOOTSTRAP_SCRIPT = `(function(){try{var d=document.documentElement;var p=window.location.pathname;var s=window.location.search||'';var rm=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;var h=window.location.hostname;var devReplay=(h==='localhost'||h==='127.0.0.1')&&s.indexOf('intro=replay')!==-1;var blockedAuth=s.indexOf('code=')!==-1||s.indexOf('error=')!==-1||s.indexOf('auth=')!==-1;var seen=false;try{if(devReplay){window.sessionStorage.removeItem('twiggy_intro_seen_v1');}seen=window.sessionStorage.getItem('twiggy_intro_seen_v1')==='1';}catch(e){}if(p==='/'&&!blockedAuth&&!rm&&!seen){d.dataset.tgIntro='active';try{window.sessionStorage.setItem('twiggy_intro_seen_v1','1');}catch(e){}var clearIfStuck=function(){if(d.dataset.tgIntro==='active'){delete d.dataset.tgIntro;}};window.addEventListener('error',function(ev){if(ev&&ev.target&&ev.target.tagName==='SCRIPT'){setTimeout(clearIfStuck,600);}},true);setTimeout(clearIfStuck,12000);}else{try{window.sessionStorage.setItem('twiggy_intro_seen_v1','1');}catch(e){}}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${manrope.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: INTRO_BOOTSTRAP_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-[#C44517]/15 selection:text-[#20251F]">
        {children}
        <TwiggyCareMount />
      </body>
    </html>
  );
}
