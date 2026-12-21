import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { UserSearch } from "lucide-react";
import { Propositions } from "@/components/affectation/propositions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { couleursModule, EnTeteModule } from "@/components/ui/module";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { proposerAffectation } from "@/lib/affectation/service";
import { exiger } from "@/lib/authz";
import { transactionPour } from "@/lib/db";
import { aujourdhuiUtc } from "@/lib/taches/regles";

export const metadata: Metadata = { title: "Qui est disponible ?" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const vide = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const schema = z.object({
  prestation: z.uuid(),
  equipe: z.preprocess(vide, z.uuid().optional()).catch(undefined),
});

/**
 * Aide à l'affectation depuis la matrice des compétences (FMS lot 4,
 * étape 4.3 ; L4-6) : les personnes compétentes sur une prestation, l'équipe
 * choisie d'abord, puis niveau et heures libres des 4 semaines à venir.
 */
export default async function PageAffectation({ searchParams }: Props) {
  const { db, utilisateur } = await exiger(
    "competence.consulter",
    "/collaborateurs/competences/affectation",
  );
  const lu = schema.safeParse(await searchParams);
  if (!lu.success) notFound();
  const { prestation: prestationId, equipe } = lu.data;
  const [prestation, equipes] = await Promise.all([
    db.prestation.findUnique({
      where: { id: prestationId },
      select: { id: true, libelle: true, entite: { select: { code: true } } },
    }),
    db.equipe.findMany({
      where: { actif: true },
      orderBy: [{ entite: { code: "asc" } }, { libelle: "asc" }],
      select: { id: true, libelle: true, entite: { select: { code: true } } },
    }),
  ]);
  if (!prestation) notFound();
  const candidats = await transactionPour(utilisateur.contexte, (tx) =>
    proposerAffectation(tx, {
      prestationIds: [prestation.id],
      equipeId: equipe ?? null,
      aujourdhui: aujourdhuiUtc(),
    }),
  );

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-3xl space-y-6"
      style={couleursModule("equipe")}
    >
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link
          href={`/collaborateurs/competences?entite=${prestation.entite.code}`}
          className="hover:underline"
        >
          Matrice des compétences
        </Link>
      </nav>
      <EnTeteModule
        module="equipe"
        icone={<UserSearch />}
        titre={`Qui est disponible pour ${prestation.libelle} ?`}
        description="Les personnes qui maîtrisent la prestation, avec leur niveau et leurs heures libres des 4 semaines à venir (capacité moins la charge prévue). Aucune affectation n'est faite ici."
      />
      <form method="get" className="flex flex-wrap items-end gap-3" aria-label="Équipe d'abord">
        <input type="hidden" name="prestation" value={prestation.id} />
        <div className="space-y-1.5">
          <Label htmlFor="filtre-equipe">Mettre en tête l&apos;équipe</Label>
          <NativeSelect id="filtre-equipe" name="equipe" defaultValue={equipe ?? ""}>
            <NativeSelectOption value="">Aucune</NativeSelectOption>
            {equipes.map((e) => (
              <NativeSelectOption key={e.id} value={e.id}>
                {e.libelle} ({ENTITES_UI[e.entite.code].libelle})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit">Classer</Button>
      </form>
      <Propositions id="propositions" titre="Personnes compétentes" candidats={candidats} />
    </section>
  );
}
