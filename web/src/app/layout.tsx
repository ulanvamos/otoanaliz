import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OtoAnaliz — İkinci El Araç Karşılaştırma",
  description:
    "Yerel tarayıcı otomasyonu destekli ikinci el araç ilan takip ve karşılaştırma çalışma alanı.",
};

const COLOR_SCHEME_INIT_SCRIPT =
  'try{var v=localStorage.getItem("color-scheme");if(v==="light"||v==="dark"){document.querySelector(\'meta[name="color-scheme"]\').content=v;}}catch(e){}';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr">
      <head>
        <meta name="color-scheme" content="light dark" suppressHydrationWarning />
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_INIT_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
