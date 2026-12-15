import type { ReactNode } from "react";

/** Carte centrée des pages de connexion et d'activation. */
export function CarteAuth({
  titre,
  children,
  large = false,
}: {
  titre: string;
  children: ReactNode;
  large?: boolean;
}) {
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-6">
      <section
        aria-labelledby="titre"
        className={`border-border bg-background w-full ${large ? "max-w-lg" : "max-w-sm"} rounded-xl border p-8 shadow-sm`}
      >
        <h1 id="titre" className="text-2xl font-semibold">
          {titre}
        </h1>
        {children}
      </section>
    </main>
  );
}

/** Message d'erreur ou d'information d'une page d'authentification. */
export function MessageAuth({ type, children }: { type: "erreur" | "info"; children: ReactNode }) {
  return type === "erreur" ? (
    <p
      role="alert"
      className="border-danger/40 bg-danger/10 text-danger mt-4 rounded-lg border px-3 py-2 text-sm"
    >
      {children}
    </p>
  ) : (
    <p
      role="status"
      className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
    >
      {children}
    </p>
  );
}
