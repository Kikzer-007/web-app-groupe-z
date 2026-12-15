/**
 * Formats suisses romands : dates JJ.MM.AAAA, montants CHF 1'250.00.
 * Fonctions pures, testées dans tests/unit/format.test.ts.
 */

const deuxChiffres = (n: number): string => String(n).padStart(2, "0");

/** Formate une date en JJ.MM.AAAA (fuseau Europe/Zurich). */
export function formaterDate(date: Date): string {
  const parties = new Intl.DateTimeFormat("fr-CH", {
    timeZone: "Europe/Zurich",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);
  const lire = (type: string) => parties.find((p) => p.type === type)?.value ?? "";
  return `${lire("day")}.${lire("month")}.${lire("year")}`;
}

/** Formate une date et une heure en JJ.MM.AAAA HH:MM. */
export function formaterDateHeure(date: Date): string {
  const parties = new Intl.DateTimeFormat("fr-CH", {
    timeZone: "Europe/Zurich",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const lire = (type: string) => parties.find((p) => p.type === type)?.value ?? "";
  return `${formaterDate(date)} ${deuxChiffres(Number(lire("hour")))}:${lire("minute")}`;
}

/**
 * Formate un montant en francs : 1'250.00, -3'000.50. Deux décimales,
 * apostrophe comme séparateur de milliers, point décimal.
 */
export function formaterMontant(montant: number, options: { devise?: boolean } = {}): string {
  if (!Number.isFinite(montant)) {
    throw new RangeError("Montant non fini");
  }
  const negatif = montant < 0;
  const centimes = Math.round(Math.abs(montant) * 100);
  const entier = Math.floor(centimes / 100);
  const decimales = String(centimes % 100).padStart(2, "0");
  const milliers = String(entier).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  const texte = `${negatif ? "-" : ""}${milliers}.${decimales}`;
  return options.devise ? `CHF ${texte}` : texte;
}

/**
 * Nom d'un collaborateur, ou une mention neutre quand Row Level Security ne le
 * laisse pas voir (collaborateur d'une autre entité) : Prisma renvoie alors
 * `null` pour la relation, même déclarée obligatoire.
 */
export function nomCollaborateur(
  personne: { prenom: string; nom: string } | null | undefined,
): string {
  return personne ? `${personne.prenom} ${personne.nom}` : "Collaborateur d'une autre entité";
}

/** Deux initiales pour un avatar : « Wehrle et Soutter » → « WS », « Grace Romy » → « GR ». */
export function initiales(nom: string): string {
  const mots = nom.split(/\s+/).filter((m) => m.length > 2 || /^[A-ZÀ-Ý]/.test(m));
  return ((mots[0]?.[0] ?? "") + (mots[1]?.[0] ?? "")).toUpperCase() || "?";
}
