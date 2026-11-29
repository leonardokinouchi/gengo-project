import "./globals.css";
import "./gengo-ui.css";
import Script from "next/script";
import Link from "next/link";

export const viewport = {
  themeColor: "#123c35",
  width: "device-width",
  initialScale: 1,
};

export const metadata = {
  title: {
    default: "Gengo — estúdio de idiomas",
    template: "%s · Gengo",
  },
  description: "Estude idiomas com leitura, vocabulário e revisão espaçada. Japonês e mandarim já estão disponíveis.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Gengo",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {children}
        <footer className="gengo-footer">
          <div className="gengo-footer-inner">
            <div>
              <Link className="gengo-logo" href="/">Gengo <span lang="ja">語</span></Link>
              <p>Desenvolvido por <strong>kinouchidev</strong></p>
            </div>
            <a className="gengo-footer-credit" href="https://zenryokukikai.com/" lang="en">
              Speech synthesis: ZEN-TTS (zenryokukikai.com)
            </a>
          </div>
        </footer>
        <Script
          id="sw-cleanup"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                window.addEventListener('load', () => {
                  navigator.serviceWorker.getRegistrations()
                    .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
                    .then(() => {
                      if ('caches' in window) {
                        return caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key))));
                      }
                    });
                });
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
