import type { Metadata } from "next";
import Link from "next/link";
import {
  CalendarOff,
  ArrowRightLeft,
  Blocks,
  ClipboardCheck,
  Grid3x3,
  KeyRound,
  ListTree,
  CalendarClock,
  FolderCheck,
  ShieldCheck,
  Settings,
  Users,
  Workflow,
  Bug,
  Inbox,
  ListChecks,
} from "lucide-react";
import type { ReactNode } from "react";
import { EnTeteModule, PastilleModule, couleursModule } from "@/components/ui/module";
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
  const peutGererFeries = utilisateur.permissions.includes("jour_ferie.gerer");
  const peutGererListes = utilisateur.permissions.includes("qualite.parametrer");
  const peutGererReferentiels = utilisateur.permissions.includes("referentiel.gerer");
  const [total, enAttente] = await Promise.all([
    db.utilisateur.count(),
    db.utilisateur.count({
      where: { OR: [{ actif: false }, { roles: { none: { role: { actif: true } } } }] },
    }),
  ]);
  const groupes: { titre: string; tuiles: Tuile[] }[] = [
    {
      titre: "Collaborateurs et accès",
      tuiles: [
        {
          href: "/administration/utilisateurs",
          icone: <Users />,
          titre: "Collaborateurs",
          texte: `${total} compte${total > 1 ? "s" : ""}, ${enAttente} en attente d'activation ou sans rôle. Rôle, activation et permissions individuelles.`,
          alerte: enAttente > 0,
        },
        {
          href: "/administration/acces",
          icone: <Grid3x3 />,
          titre: "Matrice des accès",
          texte: "Qui a accès à quel module, à quel niveau et avec quelles exceptions.",
        },
        {
          href: "/administration/revue",
          icone: <ClipboardCheck />,
          titre: "Revue des accès",
          texte: "Export « qui a accès à quoi » et comptes sans connexion depuis 90 jours.",
        },
        ...(peutGererRoles
          ? [
              {
                href: "/administration/roles",
                icone: <KeyRound />,
                titre: "Rôles",
                texte: "Créer, dupliquer et ajuster les rôles : permissions, entités, périmètres.",
              },
              {
                href: "/administration/modules",
                icone: <Blocks />,
                titre: "Modules",
                texte: "Activer ou désactiver un module pour toute l'organisation.",
              },
            ]
          : []),
      ],
    },
    {
      titre: "Paramètres métier",
      tuiles: [
        ...(peutGererReferentiels
          ? [
              {
                href: "/administration/referentiels",
                icone: <ListTree />,
                titre: "Référentiels",
                texte: "Équipes, prestations et niveaux de compétence.",
              },
            ]
          : []),
        ...(peutGererFeries
          ? [
              {
                href: "/administration/jours-feries",
                icone: <CalendarOff />,
                titre: "Jours fériés",
                texte:
                  "Jours fériés fédéraux et vaudois, déduits de la capacité des collaborateurs.",
              },
            ]
          : []),
        ...(peutGererListes
          ? [
              {
                href: "/administration/listes-controle",
                icone: <ListChecks />,
                titre: "Listes de contrôle",
                texte: "Points vérifiés avant de terminer une tâche « contrôle requis ».",
              },
              {
                href: "/administration/causes-anomalie",
                icone: <Bug />,
                titre: "Causes d'anomalie",
                texte: "Référentiel des anomalies relevées par les contrôles.",
              },
            ]
          : []),
        ...(utilisateur.permissions.includes("demande.parametrer")
          ? [
              {
                href: "/administration/categories-demande",
                icone: <Inbox />,
                titre: "Catégories de demandes",
                texte: "Catégories des demandes clients et délais de réponse, par entité.",
              },
            ]
          : []),
        ...(peutLireRegles
          ? [
              {
                href: "/administration/regles",
                icone: <Workflow />,
                titre: "Règles d'automatisation",
                texte:
                  "Événements d'une entité qui créent tâches, alertes et opportunités chez une autre : activation, seuils, déclenchements.",
              },
            ]
          : []),
        ...(peutGererRubriques
          ? [
              {
                href: "/administration/rubriques",
                icone: <FolderCheck />,
                titre: "Pièces du dossier permanent",
                texte:
                  "Liste des pièces que la fiduciaire suit pour chaque client : ordre, catégorie, rubriques retirées.",
              },
            ]
          : []),
        ...(peutLireOrdres
          ? [
              {
                href: "/validation/ordres",
                icone: <ArrowRightLeft />,
                titre: "Ordres externes",
                texte:
                  "Écritures validées à destination d'Abacus ou de Zammad : en attente, prises en charge, confirmées, en échec.",
              },
            ]
          : []),
      ],
    },
    {
      titre: "Protection des données",
      tuiles: [
        ...(peutExporter
          ? [
              {
                href: "/administration/nlpd",
                icone: <ShieldCheck />,
                titre: "nLPD",
                texte:
                  "Export des données d'un client (droit d'accès) et effacement avec aperçu de ce qui est effacé ou conservé.",
              },
            ]
          : []),
        ...(peutEffacer
          ? [
              {
                href: "/administration/conservation",
                icone: <CalendarClock />,
                titre: "Durées de conservation",
                texte: "Durée, base légale et point de départ par catégorie de document.",
              },
            ]
          : []),
      ],
    },
  ];

  return (
    <section
      aria-labelledby="titre"
      className="mx-auto max-w-6xl space-y-8"
      style={couleursModule("gestion")}
    >
      <EnTeteModule
        module="gestion"
        icone={<Settings />}
        titre="Administration"
        description="Collaborateurs, rôles et accès ; paramètres métier ; protection des données. Choisissez ce que vous voulez régler."
      />
      <ul className="space-y-8" aria-label="Modules d'administration">
        {groupes
          .filter((g) => g.tuiles.length > 0)
          .map((g) => (
            <li key={g.titre} className="space-y-3">
              <h2 className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
                {g.titre}
              </h2>
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label={g.titre}>
                {g.tuiles.map((t) => (
                  <li key={t.href}>
                    <Link
                      href={t.href}
                      className="group flex h-full gap-4 rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/5 transition hover:shadow-md hover:ring-(--m) focus-visible:ring-2 focus-visible:ring-(--ring) focus-visible:outline-none"
                    >
                      <PastilleModule module="gestion">{t.icone}</PastilleModule>
                      <span className="min-w-0 space-y-1">
                        <span className="font-heading flex items-center gap-2 font-semibold">
                          {t.titre}
                          {t.alerte ? (
                            <span
                              aria-hidden="true"
                              className="size-2 rounded-full bg-(--module-taches)"
                            />
                          ) : null}
                        </span>
                        <span className="text-muted-foreground block text-sm">{t.texte}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
      </ul>
    </section>
  );
}

type Tuile = { href: string; icone: ReactNode; titre: string; texte: string; alerte?: boolean };
