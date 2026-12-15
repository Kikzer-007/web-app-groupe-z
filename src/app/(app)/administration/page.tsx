import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRightLeft,
  Blocks,
  ClipboardCheck,
  Grid3x3,
  KeyRound,
  ListTree,
  CalendarClock,
  FolderCheck,
  ShieldCheck,
  Users,
  Workflow,
} from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exiger } from "@/lib/authz";

export const metadata: Metadata = { title: "Administration" };

export default async function PageAdministration() {
  const { db, utilisateur } = await exiger("utilisateur.gerer", "/administration");
  const peutExporter = utilisateur.permissions.includes("nlpd.exporter");
  const peutEffacer = utilisateur.permissions.includes("nlpd.effacer");
  const peutLireRegles = utilisateur.permissions.includes("regle.lire");
  const peutLireOrdres = utilisateur.permissions.includes("sync.lire");
  const peutGererRubriques = utilisateur.permissions.includes("rubrique.gerer");
  const peutGererRoles = utilisateur.permissions.includes("role.gerer");
  const peutGererReferentiels = utilisateur.permissions.includes("referentiel.gerer");
  const [total, enAttente] = await Promise.all([
    db.utilisateur.count(),
    db.utilisateur.count({
      where: { OR: [{ actif: false }, { roles: { none: { role: { actif: true } } } }] },
    }),
  ]);
  return (
    <section aria-labelledby="titre">
      <h1 id="titre" className="text-2xl font-semibold">
        Administration
      </h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Collaborateurs, rôles et permissions individuelles ; nLPD (export et effacement), durées de
        conservation et règles d&apos;automatisation. La consultation du journal d&apos;audit arrive
        en phase 2.
      </p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2" aria-label="Modules d'administration">
        <li>
          <Link
            href="/administration/utilisateurs"
            className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
          >
            <Card className="hover:bg-muted/50 h-full transition-colors">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="size-4" aria-hidden="true" />
                  Collaborateurs
                </CardTitle>
                <CardDescription>
                  {total} compte{total > 1 ? "s" : ""}, {enAttente} en attente d&apos;activation ou
                  sans rôle. Rôle, activation et permissions individuelles.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </li>
        <li>
          <Link
            href="/administration/acces"
            className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
          >
            <Card className="hover:bg-muted/50 h-full transition-colors">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Grid3x3 className="size-4" aria-hidden="true" />
                  Matrice des accès
                </CardTitle>
                <CardDescription>
                  Qui a accès à quel module, à quel niveau et avec quelles exceptions.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </li>
        <li>
          <Link
            href="/administration/revue"
            className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
          >
            <Card className="hover:bg-muted/50 h-full transition-colors">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ClipboardCheck className="size-4" aria-hidden="true" />
                  Revue des accès
                </CardTitle>
                <CardDescription>
                  Export « qui a accès à quoi » et comptes sans connexion depuis 90 jours.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </li>
        {peutGererRoles ? (
          <li>
            <Link
              href="/administration/roles"
              className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
            >
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <KeyRound className="size-4" aria-hidden="true" />
                    Rôles
                  </CardTitle>
                  <CardDescription>
                    Créer, dupliquer et ajuster les rôles : permissions, entités, périmètres.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ) : null}
        {peutGererRoles ? (
          <li>
            <Link
              href="/administration/modules"
              className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
            >
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Blocks className="size-4" aria-hidden="true" />
                    Modules
                  </CardTitle>
                  <CardDescription>
                    Activer ou désactiver un module pour toute l&apos;organisation.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ) : null}
        {peutGererReferentiels ? (
          <li>
            <Link
              href="/administration/referentiels"
              className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
            >
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ListTree className="size-4" aria-hidden="true" />
                    Référentiels
                  </CardTitle>
                  <CardDescription>Équipes, prestations et niveaux de compétence.</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ) : null}
        {peutLireRegles ? (
          <li>
            <Link
              href="/administration/regles"
              className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
            >
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Workflow className="size-4" aria-hidden="true" />
                    Règles d&apos;automatisation
                  </CardTitle>
                  <CardDescription>
                    Événements d&apos;une entité qui créent tâches, alertes et opportunités chez une
                    autre : activation, seuils, déclenchements.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ) : null}
        {peutGererRubriques ? (
          <li>
            <Link
              href="/administration/rubriques"
              className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
            >
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <FolderCheck className="size-4" aria-hidden="true" />
                    Pièces du dossier permanent
                  </CardTitle>
                  <CardDescription>
                    Liste des pièces que la fiduciaire suit pour chaque client : ordre, catégorie,
                    rubriques retirées.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ) : null}
        {peutLireOrdres ? (
          <li>
            <Link
              href="/validation/ordres"
              className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
            >
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ArrowRightLeft className="size-4" aria-hidden="true" />
                    Ordres externes
                  </CardTitle>
                  <CardDescription>
                    Écritures validées à destination d&apos;Abacus ou de Zammad : en attente, prises
                    en charge, confirmées, en échec, avec la réponse du système maître.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ) : null}
        {peutExporter ? (
          <li>
            <Link
              href="/administration/nlpd"
              className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
            >
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="size-4" aria-hidden="true" />
                    nLPD
                  </CardTitle>
                  <CardDescription>
                    Export des données d&apos;un client (droit d&apos;accès) et effacement avec
                    aperçu de ce qui est effacé ou conservé.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ) : null}
        {peutEffacer ? (
          <li>
            <Link
              href="/administration/conservation"
              className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
            >
              <Card className="hover:bg-muted/50 h-full transition-colors">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <CalendarClock className="size-4" aria-hidden="true" />
                    Durées de conservation
                  </CardTitle>
                  <CardDescription>
                    Durée, base légale et point de départ par catégorie de document.
                  </CardDescription>
                </CardHeader>
              </Card>
            </Link>
          </li>
        ) : null}
      </ul>
    </section>
  );
}
