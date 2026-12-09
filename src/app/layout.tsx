import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Groupe Z", template: "%s · Groupe Z" },
  description: "Web-app interne du groupe Z",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning : des extensions de navigateur (Scribe, gestionnaires de mots de
    // passe) ajoutent des attributs à <html> avant React ; l'écart ne concerne que cet élément.
    <html lang="fr-CH" className="h-full font-sans antialiased" suppressHydrationWarning>
      <body className="flex min-h-full flex-col">
        <a
          href="#contenu"
          className="focus:bg-action focus:text-action-foreground sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:px-3 focus:py-2"
        >
          Aller au contenu
        </a>
        {children}
      </body>
    </html>
  );
}
