import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { FormulaireOuverture } from "@/components/clients/formulaire-ouverture";
import { exiger } from "@/lib/authz";
import { verifierDoublonsAction } from "../../nouveau/actions";
import { modifierClientAction } from "../actions";

const schemaParams = z.object({ id: z.uuid() });

export const metadata: Metadata = { title: "Modifier le client" };

/** Modification de l'identité et des coordonnées : même formulaire que l'ouverture, pré-rempli. */
export default async function PageModifierClient({ params }: { params: Promise<{ id: string }> }) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const { db, utilisateur } = await exiger("client.ecrire", `/clients/${lu.data.id}/modifier`);
  const client = await db.client.findUnique({ where: { id: lu.data.id } });
  if (!client) {
    notFound();
  }
  if (client.statut === "efface") {
    redirect(`/clients/${client.id}`);
  }
  const texte = (v: string | null | undefined) => v ?? "";
  const valeurs: Record<string, string> = {
    type: client.type,
    prenom: texte(client.prenom),
    nomFamille: texte(client.nomFamille),
    dateNaissance: client.dateNaissance ? client.dateNaissance.toISOString().slice(0, 10) : "",
    sexe: texte(client.sexe),
    raisonSociale: texte(client.raisonSociale),
    ide: texte(client.ide),
    formeJuridique: texte(client.formeJuridique),
    email: texte(client.email),
    telephone: texte(client.telephone),
    adresseRue: texte(client.adresseRue),
    adresseNumero: texte(client.adresseNumero),
    adresseComplement: texte(client.adresseComplement),
    npa: texte(client.npa),
    localite: texte(client.localite),
    canton: texte(client.canton),
    pays: client.pays,
    langue: client.langue,
    remarques: texte(client.remarques),
  };
  return (
    <section aria-labelledby="titre" className="mx-auto max-w-5xl space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/clients" className="hover:underline">
          Clients
        </Link>
        <span aria-hidden="true"> / </span>
        <Link href={`/clients/${client.id}`} className="hover:underline">
          {client.numeroGroupe}
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">Modifier</span>
      </nav>
      <h1 id="titre" className="text-2xl font-semibold">
        Modifier {client.nom}
      </h1>
      <FormulaireOuverture
        action={modifierClientAction}
        verifierDoublons={verifierDoublonsAction}
        entitesUtilisateur={utilisateur.entites}
        texteConsentement={null}
        modification={{ clientId: client.id, valeurs }}
      />
    </section>
  );
}
