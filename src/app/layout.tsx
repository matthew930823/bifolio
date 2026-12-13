import type { Metadata } from 'next';
import { Inter, Newsreader, JetBrains_Mono, Noto_Sans_TC, Noto_Serif_TC } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const notoSansTC = Noto_Sans_TC({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-sans-tc',
  display: 'swap',
});

const newsreader = Newsreader({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
});

const notoSerifTC = Noto_Serif_TC({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-serif-tc',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Bifolio — 原排版雙語學術論文閱讀器',
  description:
    'Layout-preserving bilingual academic paper reader with synchronized side-by-side view, zero-config and BYOK AI translation, custom glossary, and Markdown note export.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="zh-Hant"
      data-theme="paper-light"
      className={`${inter.variable} ${notoSansTC.variable} ${newsreader.variable} ${notoSerifTC.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="antialiased selection:bg-[var(--accent-soft)] selection:text-[var(--text-primary)]">
        {children}
      </body>
    </html>
  );
}
