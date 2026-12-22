import type { EntiteCode } from "@/generated/prisma/enums";
import { decider, type Acteur } from "@/lib/authz/decider";
import { permissionEntite } from "@/lib/authz/permissions";
import { ENTITES_UI, ORDRE_ENTITES } from "@/lib/auth/libelles";

/** Élément de menu sérialisable (passé d'un composant serveur au client). */
export type ElementMenu = {
  href: string;
  libelle: string;
  description?: string;
  /** Code d'entité pour la couleur d'accent, sinon menu général. */
  entite?: EntiteCode;
  icone:
    | "accueil"
    | "clients"
    | "taches"
    | "temps"
    | "courtage"
    | "fiduciaire"
    | "informatique"
    | "administration"
    | "journal"
    | "regles"
    | "pipeline"
    | "prospects"
    | "offres"
    | "indicateurs_commerciaux"
    | "crm"
    | "echeances"
    | "validation"
    | "rubriques"
    | "referentiels"
    | "jours_feries"
    | "capacite"
    | "cockpit"
    | "processus"
    | "avancement"
    | "collaborateurs"
    | "mandats"
    | "finances"
    | "listes_controle"
    | "qualite"
    | "demandes"
    | "categories_demande"
    | "acces";
};

export type SectionMenu = { titre?: string; elements: ElementMenu[] };

/**
 * Menu latéral calculé côté serveur à partir des permissions de l'acteur.
 * Fonction pure : testée unitairement. Le menu n'est qu'un confort ; chaque
 * page revérifie la permission (src/lib/authz).
 */
export function construireMenu(acteur: Acteur): SectionMenu[] {
  const general: ElementMenu[] = [{ href: "/", libelle: "Accueil", icone: "accueil" }];
  if (decider(acteur, "client.lire").ok) {
    general.push({ href: "/clients", libelle: "Clients", icone: "clients" });
  }
  if (decider(acteur, "mandat.consulter").ok) {
    general.push({ href: "/mandats", libelle: "Mandats", icone: "mandats" });
    // FMS lot 2, étape 2.4 : avancement des processus.
    general.push({ href: "/processus", libelle: "Avancement", icone: "avancement" });
  }
  if (decider(acteur, "tache.gerer").ok) {
    general.push({ href: "/taches", libelle: "Mes tâches", icone: "taches" });
  }
  if (decider(acteur, "demande.saisir").ok) {
    // FMS lot 5, étape 5.2 : demandes clients, pour tout le groupe (L5-4).
    general.push({ href: "/demandes", libelle: "Demandes", icone: "demandes" });
  }
  if (decider(acteur, "temps.saisir").ok) {
    // FMS lot 2, étape 2.5 : saisie du temps.
    general.push({ href: "/temps", libelle: "Ma semaine", icone: "temps" });
  }
  if (decider(acteur, "opportunite.gerer").ok) {
    general.push({ href: "/pipeline", libelle: "Pipeline", icone: "pipeline" });
  }
  if (decider(acteur, "prospect.gerer").ok) {
    // FMS lot 5, étape 5.3 : prospects, séparés des clients.
    general.push({ href: "/prospects", libelle: "Prospects", icone: "prospects" });
  }
  if (decider(acteur, "offre.gerer").ok) {
    // Étape 5.4 : offres chiffrées.
    general.push({ href: "/offres", libelle: "Offres", icone: "offres" });
  }
  if (decider(acteur, "crm.consulter").ok) {
    // Étape 5.5 : indicateurs commerciaux (direction).
    general.push({
      href: "/indicateurs-commerciaux",
      libelle: "Indicateurs commerciaux",
      icone: "indicateurs_commerciaux",
    });
  }
  if (decider(acteur, "echeance.gerer").ok) {
    general.push({ href: "/echeances", libelle: "Échéances", icone: "echeances" });
  }
  if (decider(acteur, "validation.traiter").ok) {
    general.push({ href: "/validation", libelle: "Validation", icone: "validation" });
  }
  const groupe: ElementMenu[] = [];
  if (decider(acteur, "collaborateur.consulter").ok) {
    groupe.push({ href: "/collaborateurs", libelle: "Collaborateurs", icone: "collaborateurs" });
  }
  if (decider(acteur, "capacite.consulter").ok) {
    // FMS lot 4, étape 4.1 : grille de capacité (le responsable d'équipe y arrive par l'annuaire).
    groupe.push({ href: "/collaborateurs/capacite", libelle: "Capacité", icone: "capacite" });
  }
  // L'accueil seul en tête, puis le travail courant et le groupe (même ordre qu'avant).
  const [accueil, ...travail] = general;
  const sections: SectionMenu[] = [{ elements: [accueil!] }];
  if (travail.length > 0) sections.push({ titre: "Mon travail", elements: travail });
  if (groupe.length > 0) sections.push({ titre: "Le groupe", elements: groupe });

  const volets: ElementMenu[] = ORDRE_ENTITES.filter(
    (code) => decider(acteur, permissionEntite(code)).ok,
  ).map((code) => ({
    href: `/${code}`,
    libelle: ENTITES_UI[code].libelle,
    description: ENTITES_UI[code].description,
    entite: code,
    icone: code,
  }));
  if (volets.length > 0) {
    sections.push({ titre: "Entités", elements: volets });
  }

  const gestion: ElementMenu[] = [];
  if (decider(acteur, "cockpit.consulter").ok) {
    // FMS lot 4, étape 4.2 : la direction arrive sur l'accueil, le Cockpit est au menu (L4-8).
    gestion.push({ href: "/cockpit", libelle: "Cockpit", icone: "cockpit" });
  }
  if (decider(acteur, "qualite.consulter").ok) {
    // FMS lot 5, étape 5.1 : contrôles et anomalies (direction).
    gestion.push({ href: "/qualite", libelle: "Qualité", icone: "qualite" });
  }
  if (decider(acteur, "audit.lire_tout").ok) {
    gestion.push({ href: "/journal", libelle: "Journal d'audit", icone: "journal" });
  }
  if (decider(acteur, "utilisateur.gerer").ok) {
    gestion.push({ href: "/administration", libelle: "Administration", icone: "administration" });
  } else if (decider(acteur, "regle.lire").ok) {
    // Sans l'administration complète (direction, back-office), un accès direct aux règles.
    gestion.push({
      href: "/administration/regles",
      libelle: "Règles d'automatisation",
      icone: "regles",
    });
  }
  if (!decider(acteur, "utilisateur.gerer").ok && decider(acteur, "rubrique.gerer").ok) {
    // La direction tient la liste des pièces du dossier permanent sans l'administration complète.
    gestion.push({
      href: "/administration/rubriques",
      libelle: "Pièces du dossier permanent",
      icone: "rubriques",
    });
  }
  if (!decider(acteur, "utilisateur.gerer").ok && decider(acteur, "referentiel.gerer").ok) {
    // La direction tient les référentiels (équipes, prestations) sans l'administration complète.
    gestion.push({
      href: "/administration/referentiels",
      libelle: "Référentiels",
      icone: "referentiels",
    });
  }
  if (!decider(acteur, "utilisateur.gerer").ok && decider(acteur, "jour_ferie.gerer").ok) {
    // FMS lot 4, étape 4.0 : la direction tient les jours fériés sans l'administration complète.
    gestion.push({
      href: "/administration/jours-feries",
      libelle: "Jours fériés",
      icone: "jours_feries",
    });
  }
  if (decider(acteur, "processus.gerer").ok) {
    // FMS lot 2, étape 2.3 : modèles de processus (direction).
    gestion.push({
      href: "/administration/processus",
      libelle: "Modèles de processus",
      icone: "processus",
    });
  }
  if (decider(acteur, "qualite.parametrer").ok) {
    // FMS lot 5, étape 5.0 : listes de contrôle (direction).
    gestion.push({
      href: "/administration/listes-controle",
      libelle: "Listes de contrôle",
      icone: "listes_controle",
    });
  }
  if (decider(acteur, "demande.parametrer").ok) {
    // Étape 5.2 : catégories de demandes et leurs délais (direction).
    gestion.push({
      href: "/administration/categories-demande",
      libelle: "Catégories de demandes",
      icone: "categories_demande",
    });
  }
  if (decider(acteur, "crm.parametrer").ok) {
    // Étape 5.4 : étapes du pipeline, origines et motifs de perte (direction).
    gestion.push({
      href: "/administration/crm",
      libelle: "Paramètres commerciaux",
      icone: "crm",
    });
  }
  if (
    decider(acteur, "rentabilite.consulter").ok ||
    decider(acteur, "budget.gerer").ok ||
    decider(acteur, "honoraire.saisir").ok
  ) {
    // FMS lot 3 : budgets (direction, étape 3.0), honoraires (direction et
    // back-office, étape 3.1).
    gestion.push({ href: "/finances", libelle: "Finances internes", icone: "finances" });
  }
  if (decider(acteur, "acces.interne").ok) {
    gestion.push({ href: "/acces", libelle: "Accès du groupe", icone: "acces" });
  }
  if (gestion.length > 0) {
    sections.push({ titre: "Gestion", elements: gestion });
  }
  return sections;
}
