/**
 * Archive ZIP minimale (méthode « stored », sans compression) : les fichiers
 * exportés sont déjà des PDF, des images ou du JSON court, et une dépendance
 * de plus n'est pas justifiée pour écrire un en-tête local, un répertoire
 * central et un CRC-32. Noms en UTF-8 (drapeau général bit 11). Lisible par
 * tout outil (unzip, Explorateur, Finder).
 */
export type EntreeZip = { nom: string; contenu: Uint8Array; modifieLe?: Date };

const TABLE_CRC = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(donnees: Uint8Array): number {
  let crc = 0xffffffff;
  for (const octet of donnees) {
    crc = (TABLE_CRC[(crc ^ octet) & 0xff] as number) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Date et heure au format MS-DOS (résolution 2 s, bornée à 1980–2107). */
function dateDos(date: Date): { heure: number; jour: number } {
  const annee = Math.min(Math.max(date.getUTCFullYear(), 1980), 2107);
  const jour = ((annee - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate();
  const heure =
    (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1);
  return { heure, jour };
}

export function creerZip(entrees: readonly EntreeZip[], maintenant: Date = new Date()): Uint8Array {
  const encodeur = new TextEncoder();
  const locaux: Uint8Array[] = [];
  const centraux: Uint8Array[] = [];
  let decalage = 0;
  const noms = new Set<string>();

  for (const entree of entrees) {
    if (noms.has(entree.nom)) {
      throw new Error(`ZIP : nom en double (${entree.nom})`);
    }
    noms.add(entree.nom);
    const nom = encodeur.encode(entree.nom);
    const crc = crc32(entree.contenu);
    const taille = entree.contenu.byteLength;
    const { heure, jour } = dateDos(entree.modifieLe ?? maintenant);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true); // version nécessaire : 2.0
    local.setUint16(6, 0x0800, true); // noms en UTF-8
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, heure, true);
    local.setUint16(12, jour, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, taille, true);
    local.setUint32(22, taille, true);
    local.setUint16(26, nom.byteLength, true);
    local.setUint16(28, 0, true);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 0x031e, true); // créé par : Unix, 3.0
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, heure, true);
    central.setUint16(14, jour, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, taille, true);
    central.setUint32(24, taille, true);
    central.setUint16(28, nom.byteLength, true);
    central.setUint16(30, 0, true); // extra
    central.setUint16(32, 0, true); // commentaire
    central.setUint16(34, 0, true); // disque
    central.setUint16(36, 0, true); // attributs internes
    central.setUint32(38, 0o100644 << 16, true); // attributs externes : -rw-r--r--
    central.setUint32(42, decalage, true);

    locaux.push(new Uint8Array(local.buffer), nom, entree.contenu);
    centraux.push(new Uint8Array(central.buffer), nom);
    decalage += 30 + nom.byteLength + taille;
  }

  const tailleCentral = centraux.reduce((s, b) => s + b.byteLength, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);
  fin.setUint16(4, 0, true);
  fin.setUint16(6, 0, true);
  fin.setUint16(8, entrees.length, true);
  fin.setUint16(10, entrees.length, true);
  fin.setUint32(12, tailleCentral, true);
  fin.setUint32(16, decalage, true);
  fin.setUint16(20, 0, true);

  const morceaux = [...locaux, ...centraux, new Uint8Array(fin.buffer)];
  const resultat = new Uint8Array(morceaux.reduce((s, b) => s + b.byteLength, 0));
  let position = 0;
  for (const m of morceaux) {
    resultat.set(m, position);
    position += m.byteLength;
  }
  return resultat;
}

/** Lecture d'une archive « stored » produite ci-dessus (tests et recette). */
export function lireZip(archive: Uint8Array): EntreeZip[] {
  const vue = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  let finCentral = archive.byteLength - 22;
  while (finCentral >= 0 && vue.getUint32(finCentral, true) !== 0x06054b50) {
    finCentral--;
  }
  if (finCentral < 0) {
    throw new Error("ZIP : fin de répertoire central introuvable");
  }
  const nombre = vue.getUint16(finCentral + 10, true);
  let position = vue.getUint32(finCentral + 16, true);
  const decodeur = new TextDecoder();
  const entrees: EntreeZip[] = [];
  for (let i = 0; i < nombre; i++) {
    if (vue.getUint32(position, true) !== 0x02014b50) {
      throw new Error("ZIP : entrée de répertoire central invalide");
    }
    const taille = vue.getUint32(position + 24, true);
    const longueurNom = vue.getUint16(position + 28, true);
    const extra = vue.getUint16(position + 30, true);
    const commentaire = vue.getUint16(position + 32, true);
    const decalageLocal = vue.getUint32(position + 42, true);
    const nom = decodeur.decode(archive.subarray(position + 46, position + 46 + longueurNom));
    const longueurNomLocal = vue.getUint16(decalageLocal + 26, true);
    const extraLocal = vue.getUint16(decalageLocal + 28, true);
    const debut = decalageLocal + 30 + longueurNomLocal + extraLocal;
    const contenu = archive.slice(debut, debut + taille);
    if (crc32(contenu) !== vue.getUint32(position + 16, true)) {
      throw new Error(`ZIP : CRC invalide pour ${nom}`);
    }
    entrees.push({ nom, contenu });
    position += 46 + longueurNom + extra + commentaire;
  }
  return entrees;
}
