import Link from "next/link";
import { z } from "zod";

const schemaRetours = z.object({ message: z.string().optional(), erreur: z.string().optional() });

/** Messages de retour d'une Server Action (`?message=` ou `?erreur=`). */
export function lireRetours(parametres: Record<string, string | string[] | undefined>) {
  const lu = schemaRetours.safeParse(parametres);
  return lu.success ? lu.data : {};
}

export function Retours({ message, erreur }: { message?: string; erreur?: string }) {
  return (
    <>
      {message ? (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
        >
          {message}
        </p>
      ) : null}
      {erreur ? (
        <p
          role="alert"
          className="border-danger/40 bg-danger/10 text-danger rounded-lg border px-3 py-2 text-sm"
        >
          {erreur}
        </p>
      ) : null}
    </>
  );
}

/** Fil d'Ariane de l'administration. */
export function FilAdministration({
  pages,
}: {
  pages: readonly { libelle: string; href?: string }[];
}) {
  return (
    <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
      <Link href="/administration" className="hover:underline">
        Administration
      </Link>
      {pages.map((p) => (
        <span key={p.libelle}>
          <span aria-hidden="true"> / </span>
          {p.href ? (
            <Link href={p.href} className="hover:underline">
              {p.libelle}
            </Link>
          ) : (
            <span aria-current="page">{p.libelle}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
