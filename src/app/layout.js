import localFont from "next/font/local";
import "./globals.css";

const geist = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--geist-font",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--geist-mono-font",
  display: "swap",
});

export const metadata = {
  title: "MyCart India · PC Peripheral Price Comparison",
  description: "Compare keyboards, mice, audio gear, and PC peripheral prices across Indian stores.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${geist.variable} ${geistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(()=>{try{const m=localStorage.getItem('mycart-theme')||'system';const d=m==='dark'||(m==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.style.colorScheme=d?'dark':'light'}catch{}})()` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
