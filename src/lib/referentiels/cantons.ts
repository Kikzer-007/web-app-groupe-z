/**
 * Les 26 cantons suisses (abréviations officielles), miroir de la table
 * `canton` (migration `referentiels`). Stables : liste en code, la base garde
 * la clé étrangère. Le test d'intégration `referentiels` vérifie l'accord.
 */
export const CANTONS = {
  AG: "Argovie",
  AI: "Appenzell Rhodes-Intérieures",
  AR: "Appenzell Rhodes-Extérieures",
  BE: "Berne",
  BL: "Bâle-Campagne",
  BS: "Bâle-Ville",
  FR: "Fribourg",
  GE: "Genève",
  GL: "Glaris",
  GR: "Grisons",
  JU: "Jura",
  LU: "Lucerne",
  NE: "Neuchâtel",
  NW: "Nidwald",
  OW: "Obwald",
  SG: "Saint-Gall",
  SH: "Schaffhouse",
  SO: "Soleure",
  SZ: "Schwytz",
  TG: "Thurgovie",
  TI: "Tessin",
  UR: "Uri",
  VD: "Vaud",
  VS: "Valais",
  ZG: "Zoug",
  ZH: "Zurich",
} as const;

export type CodeCanton = keyof typeof CANTONS;
export const CODES_CANTONS = Object.keys(CANTONS) as [CodeCanton, ...CodeCanton[]];

/** Cantons triés par libellé, pour les listes de choix. */
export const CANTONS_PAR_LIBELLE = CODES_CANTONS.map((code) => ({
  code,
  libelle: CANTONS[code],
})).sort((a, b) => a.libelle.localeCompare(b.libelle, "fr"));
