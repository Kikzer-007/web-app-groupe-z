import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { TypeAbsence } from "@/generated/prisma/enums";
import { ENTITES_UI } from "@/lib/auth/libelles";
import { journaliserLecture } from "@/lib/audit";
import { exiger } from "@/lib/authz";
import {
  absenceDuJour,
  ajouterJours,
  contratEnVigueur,
  coutValable,
  jourIso,
  LIBELLES_STATUT,
  LIBELLES_TYPE_ABSENCE,
  libelleAbsencePublique,
  versJour,
} from "@/lib/collaborateurs/regles";
import { absencesPubliques, SELECTION_ANNUAIRE } from "@/lib/collaborateurs/service";
import { formaterDate, formaterMontant } from "@/lib/format";
import {
  ajouterAbsence,
  ajouterContrat,
  ajouterCoutHoraire,
  enregistrerFiche,
  evaluerCompetence,
} from "./actions";

export const metadata: Metadata = { title: "Fiche collaborateur" };

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const schemaParams = z.object({ id: z.uuid() });
const jour = (d: Date) => formaterDate(d);

function Champ({
  id,
  libelle,
  children,
}: {
  id: string;
  libelle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{libelle}</Label>
      {children}
    </div>
  );
}

/**
 * Fiche collaborateur (FMS lot 0, étape 0.7, écran 8) : identité, compétences,
 * absences ; données RH et coût horaire selon les droits.
 */
export default async function PageCollaborateur({ params, searchParams }: Props) {
  const lu = schemaParams.safeParse(await params);
  if (!lu.success) {
    notFound();
  }
  const {
    db,
    utilisateur: acteur,
    contexte,
  } = await exiger("collaborateur.consulter", `/collaborateurs/${lu.data.id}`);
  const fiche = await db.collaborateur.findUnique({
    where: { utilisateurId: lu.data.id },
    select: {
      ...SELECTION_ANNUAIRE,
      equipeId: true,
      superieurId: true,
      equipe: {
        select: {
          id: true,
          libelle: true,
          responsableId: true,
          entite: { select: { code: true } },
        },
      },
      contrats: { orderBy: { dateEntree: "desc" } },
      absences: { orderBy: { du: "desc" }, take: 50 },
      competences: { select: { prestationId: true, niveauId: true, evalueLe: true } },
    },
  });
  if (!fiche) {
    notFound();
  }
  const { message, erreur } = lireRetours(await searchParams);
  const a = (p: Parameters<typeof acteur.permissions.includes>[0]) =>
    acteur.permissions.includes(p);
  const soiMeme = fiche.utilisateur.id === acteur.id;
  const responsable = Boolean(fiche.equipe && fiche.equipe.responsableId === acteur.id && !soiMeme);
  const peutModifier = a("collaborateur.modifier");
  const voitRh = soiMeme || responsable || a("collaborateur.rh.consulter");
  const voitTypeAbsence = soiMeme || a("collaborateur.rh.consulter");
  const peutSaisirRh = a("collaborateur.rh.modifier");
  const voitCout = a("cout_horaire.consulter");
  const peutEvaluer = a("competence.modifier") || responsable;
  const aujourdhui = jourIso();
  const dans90 = ajouterJours(aujourdhui, 90);

  const [equipes, personnes, prestations, niveaux, publiques, couts] = await Promise.all([
    peutModifier
      ? db.equipe.findMany({
          where: { actif: true },
          orderBy: [{ entite: { code: "asc" } }, { libelle: "asc" }],
          select: { id: true, libelle: true, entite: { select: { code: true } } },
        })
      : [],
    peutModifier
      ? db.utilisateur.findMany({
          where: { actif: true, id: { not: fiche.utilisateur.id } },
          orderBy: [{ nom: "asc" }, { prenom: "asc" }],
          select: { id: true, prenom: true, nom: true },
        })
      : [],
    a("competence.consulter") || peutEvaluer
      ? db.prestation.findMany({
          where: { actif: true },
          orderBy: [{ entite: { code: "asc" } }, { ordre: "asc" }],
          select: { id: true, libelle: true, entite: { select: { code: true } } },
        })
      : [],
    db.niveauCompetence.findMany({ where: { actif: true }, orderBy: { rang: "asc" } }),
    voitTypeAbsence ? [] : absencesPubliques(db, aujourdhui, dans90),
    voitCout
      ? db.coutHoraire.findMany({
          where: { collaborateurId: fiche.id },
          orderBy: { valableDu: "desc" },
          select: {
            id: true,
            valeur: true,
            valableDu: true,
            valableAu: true,
            motif: true,
            saisiPar: { select: { prenom: true, nom: true } },
          },
        })
      : [],
  ]);
  if (voitCout) {
    // Plan § 4.3 : chaque lecture du coût horaire est journalisée.
    await journaliserLecture(contexte, {
      ressource: "cout_horaire",
      ressourceId: fiche.id,
      details: { collaborateur: fiche.utilisateur.id, lignes: couts.length },
    });
  }
  // Le type n'est porté que par les lignes complètes (intéressé, RH).
  const absencesVisibles: { du: Date; au: Date; taux: number; type?: TypeAbsence }[] =
    voitTypeAbsence ? fiche.absences : publiques.filter((p) => p.collaborateurId === fiche.id);
  const absenceAujourdhui = absenceDuJour(absencesVisibles, aujourdhui);
  const contrat = contratEnVigueur(fiche.contrats, aujourdhui);
  const cout = coutValable(couts, aujourdhui);
  const niveauDe = new Map(fiche.competences.map((c) => [c.prestationId, c.niveauId]));
  const libelleNiveau = new Map(niveaux.map((n) => [n.id, n.libelle]));
  const nom = `${fiche.utilisateur.prenom} ${fiche.utilisateur.nom}`;

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <nav aria-label="Fil d'Ariane" className="text-muted-foreground text-sm">
        <Link href="/collaborateurs" className="hover:underline">
          Collaborateurs
        </Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{nom}</span>
      </nav>
      <div>
        <h1 id="titre" className="text-3xl">
          {nom}
          {fiche.statut !== "actif" ? (
            <Badge variant="outline" className="ml-3 align-middle">
              {LIBELLES_STATUT[fiche.statut]}
            </Badge>
          ) : absenceAujourdhui ? (
            <Badge variant="secondary" className="ml-3 align-middle">
              {libelleAbsencePublique(absenceAujourdhui.taux)} aujourd&apos;hui
            </Badge>
          ) : null}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {[
            fiche.fonction,
            fiche.equipe
              ? `${fiche.equipe.libelle} (${ENTITES_UI[fiche.equipe.entite.code].libelle})`
              : null,
            fiche.superieur ? `supérieur : ${fiche.superieur.prenom} ${fiche.superieur.nom}` : null,
            fiche.utilisateur.email,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <Retours message={message} erreur={erreur} />

      {peutModifier ? (
        <Card id="fiche">
          <CardHeader>
            <CardTitle>Fiche</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={enregistrerFiche} className="grid items-end gap-4 sm:grid-cols-2">
              <input type="hidden" name="utilisateurId" value={fiche.utilisateur.id} />
              <Champ id="fonction" libelle="Fonction">
                <Input
                  id="fonction"
                  name="fonction"
                  defaultValue={fiche.fonction ?? ""}
                  maxLength={120}
                />
              </Champ>
              <Champ id="equipe" libelle="Équipe">
                <NativeSelect
                  id="equipe"
                  name="equipeId"
                  defaultValue={fiche.equipeId ?? ""}
                  className="w-full"
                >
                  <NativeSelectOption value="">Aucune</NativeSelectOption>
                  {equipes.map((e) => (
                    <NativeSelectOption key={e.id} value={e.id}>
                      {e.libelle} ({ENTITES_UI[e.entite.code].libelle})
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Champ>
              <Champ id="superieur" libelle="Supérieur">
                <NativeSelect
                  id="superieur"
                  name="superieurId"
                  defaultValue={fiche.superieurId ?? ""}
                  className="w-full"
                >
                  <NativeSelectOption value="">Aucun</NativeSelectOption>
                  {personnes.map((u) => (
                    <NativeSelectOption key={u.id} value={u.id}>
                      {u.nom} {u.prenom}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Champ>
              <Champ id="statut" libelle="Statut">
                <NativeSelect
                  id="statut"
                  name="statut"
                  defaultValue={fiche.statut}
                  className="w-full"
                >
                  {Object.entries(LIBELLES_STATUT).map(([code, libelle]) => (
                    <NativeSelectOption key={code} value={code}>
                      {libelle}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Champ>
              <div>
                <Button type="submit">Enregistrer la fiche</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {prestations.length > 0 ? (
        <Card id="competences">
          <CardHeader>
            <CardTitle>Compétences</CardTitle>
            <CardDescription>
              {peutEvaluer
                ? "Niveau par prestation ; « non évalué » retire l'évaluation."
                : "Niveau par prestation."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table aria-label="Compétences" className="[&_td]:whitespace-normal">
              <TableHeader>
                <TableRow>
                  <TableHead>Prestation</TableHead>
                  <TableHead>Niveau</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {prestations.map((p) => {
                  const niveauId = niveauDe.get(p.id);
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        {p.libelle}
                        <span className="text-muted-foreground block text-xs">
                          {ENTITES_UI[p.entite.code].libelle}
                        </span>
                      </TableCell>
                      <TableCell>
                        {peutEvaluer ? (
                          <form action={evaluerCompetence} className="flex items-center gap-2">
                            <input
                              type="hidden"
                              name="utilisateurId"
                              value={fiche.utilisateur.id}
                            />
                            <input type="hidden" name="prestationId" value={p.id} />
                            <NativeSelect
                              name="niveauId"
                              defaultValue={niveauId ?? ""}
                              aria-label={`Niveau : ${p.libelle}`}
                            >
                              <NativeSelectOption value="">Non évalué</NativeSelectOption>
                              {niveaux.map((n) => (
                                <NativeSelectOption key={n.id} value={n.id}>
                                  {n.libelle}
                                </NativeSelectOption>
                              ))}
                            </NativeSelect>
                            <Button type="submit" size="sm" variant="outline">
                              Enregistrer<span className="sr-only"> le niveau : {p.libelle}</span>
                            </Button>
                          </form>
                        ) : niveauId ? (
                          libelleNiveau.get(niveauId)
                        ) : (
                          <span className="text-muted-foreground">Non évalué</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <Card id="absences">
        <CardHeader>
          <CardTitle>Absences</CardTitle>
          <CardDescription>
            {voitTypeAbsence
              ? "Le motif n'est visible que par l'intéressé et les RH."
              : "Absences des 90 prochains jours ; le motif n'est pas affiché."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {absencesVisibles.length === 0 ? (
            <p className="text-muted-foreground text-sm">Aucune absence.</p>
          ) : (
            <ul aria-label="Absences" className="space-y-1 text-sm">
              {absencesVisibles.map((x, i) => (
                <li key={`${versJour(x.du)}-${i}`}>
                  {versJour(x.du) === versJour(x.au)
                    ? `Le ${jour(x.du)}`
                    : `Du ${jour(x.du)} au ${jour(x.au)}`}
                  {x.taux < 100 ? ` (${x.taux} %)` : ""}
                  {x.type ? ` · ${LIBELLES_TYPE_ABSENCE[x.type]}` : ""}
                </li>
              ))}
            </ul>
          )}
          {peutSaisirRh ? (
            <form action={ajouterAbsence} className="grid items-end gap-3 sm:grid-cols-5">
              <input type="hidden" name="utilisateurId" value={fiche.utilisateur.id} />
              <Champ id="absence-du" libelle="Du">
                <Input id="absence-du" name="du" type="date" required />
              </Champ>
              <Champ id="absence-au" libelle="Au">
                <Input id="absence-au" name="au" type="date" required />
              </Champ>
              <Champ id="absence-taux" libelle="Taux (%)">
                <Input
                  id="absence-taux"
                  name="taux"
                  type="number"
                  min={1}
                  max={100}
                  defaultValue={100}
                />
              </Champ>
              <Champ id="absence-type" libelle="Motif">
                <NativeSelect
                  id="absence-type"
                  name="type"
                  defaultValue="vacances"
                  className="w-full"
                >
                  {Object.entries(LIBELLES_TYPE_ABSENCE).map(([code, libelle]) => (
                    <NativeSelectOption key={code} value={code}>
                      {libelle}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Champ>
              <div>
                <Button type="submit">Ajouter l&apos;absence</Button>
              </div>
            </form>
          ) : null}
        </CardContent>
      </Card>

      {voitRh ? (
        <Card id="rh">
          <CardHeader>
            <CardTitle>Contrat</CardTitle>
            <CardDescription>
              Visible par l&apos;intéressé, son responsable d&apos;équipe et les RH.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {contrat ? (
              <p>
                Taux d&apos;activité : <strong>{contrat.tauxActivite} %</strong>
                {contrat.heuresHebdo ? ` · ${contrat.heuresHebdo.toString()} h par semaine` : ""} ·
                depuis le {jour(contrat.dateEntree)}
                {contrat.dateSortie ? `, jusqu'au ${jour(contrat.dateSortie)}` : ""}
              </p>
            ) : (
              <p className="text-muted-foreground text-sm">Aucun contrat en vigueur.</p>
            )}
            {fiche.contrats.length > 1 ? (
              <ul aria-label="Historique des contrats" className="text-muted-foreground text-sm">
                {fiche.contrats.map((c) => (
                  <li key={c.id}>
                    {jour(c.dateEntree)} – {c.dateSortie ? jour(c.dateSortie) : "…"} :{" "}
                    {c.tauxActivite} %
                  </li>
                ))}
              </ul>
            ) : null}
            {peutSaisirRh ? (
              <form action={ajouterContrat} className="grid items-end gap-3 sm:grid-cols-5">
                <input type="hidden" name="utilisateurId" value={fiche.utilisateur.id} />
                <Champ id="contrat-entree" libelle="Entrée">
                  <Input id="contrat-entree" name="dateEntree" type="date" required />
                </Champ>
                <Champ id="contrat-sortie" libelle="Sortie (facultative)">
                  <Input id="contrat-sortie" name="dateSortie" type="date" />
                </Champ>
                <Champ id="contrat-taux" libelle="Taux d'activité (%)">
                  <Input
                    id="contrat-taux"
                    name="tauxActivite"
                    type="number"
                    min={1}
                    max={100}
                    required
                  />
                </Champ>
                <Champ id="contrat-heures" libelle="Heures par semaine (au taux d'activité)">
                  <Input
                    id="contrat-heures"
                    name="heuresHebdo"
                    inputMode="decimal"
                    aria-describedby="contrat-heures-aide"
                  />
                  <p id="contrat-heures-aide" className="text-muted-foreground text-xs">
                    Sert au calcul de la capacité. Vide : 42 h × taux d&apos;activité.
                  </p>
                </Champ>
                <div>
                  <Button type="submit">Ajouter le contrat</Button>
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {voitCout ? (
        <Card id="cout">
          <CardHeader>
            <CardTitle>Coût horaire</CardTitle>
            <CardDescription>
              Réservé à la direction ; chaque consultation est enregistrée dans le journal.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p>
              Coût horaire en vigueur :{" "}
              <strong>
                {cout ? formaterMontant(Number(cout.valeur.toString()), { devise: true }) : "—"}
              </strong>
            </p>
            {couts.length > 0 ? (
              <ul
                aria-label="Historique des coûts horaires"
                className="text-muted-foreground text-sm"
              >
                {couts.map((c) => (
                  <li key={c.id}>
                    {formaterMontant(Number(c.valeur.toString()), { devise: true })} du{" "}
                    {jour(c.valableDu)}
                    {c.valableAu ? ` au ${jour(c.valableAu)}` : ""} · {c.motif}
                    {c.saisiPar ? ` (${c.saisiPar.prenom} ${c.saisiPar.nom})` : ""}
                  </li>
                ))}
              </ul>
            ) : null}
            {a("cout_horaire.modifier") ? (
              <form action={ajouterCoutHoraire} className="grid items-end gap-3 sm:grid-cols-5">
                <input type="hidden" name="utilisateurId" value={fiche.utilisateur.id} />
                <Champ id="cout-valeur" libelle="Coût (CHF)">
                  <Input id="cout-valeur" name="valeur" inputMode="decimal" required />
                </Champ>
                <Champ id="cout-du" libelle="Valable dès">
                  <Input id="cout-du" name="valableDu" type="date" required />
                </Champ>
                <Champ id="cout-au" libelle="Jusqu'au (facultatif)">
                  <Input id="cout-au" name="valableAu" type="date" />
                </Champ>
                <Champ id="cout-motif" libelle="Motif">
                  <Input id="cout-motif" name="motif" required minLength={3} maxLength={500} />
                </Champ>
                <div>
                  <Button type="submit">Ajouter le coût</Button>
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </section>
  );
}
