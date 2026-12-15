import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";

/** Polices de la charte : Montserrat (titres), Fira Sans (texte). */
const policeTitre = localFont({
  src: [
    { path: "./polices/Montserrat-SemiBold.ttf", weight: "600" },
    { path: "./polices/Montserrat-Bold.ttf", weight: "700" },
  ],
  variable: "--police-titre",
  display: "swap",
});
const policeTexte = localFont({
  src: [
    { path: "./polices/FiraSans-Regular.ttf", weight: "400" },
    { path: "./polices/FiraSans-Medium.ttf", weight: "500" },
  ],
  variable: "--police-texte",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Groupe Z", template: "%s · Groupe Z" },
  description: "Web-app interne du groupe Z",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // suppressHydrationWarning : des extensions de navigateur (Scribe, gestionnaires de mots de
    // passe) ajoutent des attributs à <html> avant React ; l'écart ne concerne que cet élément.
    <html
      lang="fr-CH"
      className={`${policeTitre.variable} ${policeTexte.variable} h-full font-sans antialiased`}
      suppressHydrationWarning
    >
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
