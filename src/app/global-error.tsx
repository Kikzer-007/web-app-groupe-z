"use client";

/** Erreur dans la mise en page racine : page autonome, sans dépendance au reste. */
export default function ErreurGlobale({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fr-CH">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          padding: "2rem",
          maxWidth: "40rem",
          margin: "0 auto",
        }}
      >
        <h1>Une erreur est survenue</h1>
        <p>L&apos;application n&apos;a pas pu afficher cette page.</p>
        {error.digest ? (
          <p style={{ fontFamily: "monospace", fontSize: "0.8rem" }}>Référence : {error.digest}</p>
        ) : null}
        <button type="button" onClick={reset} style={{ padding: "0.5rem 1rem", cursor: "pointer" }}>
          Réessayer
        </button>
      </body>
    </html>
  );
}
