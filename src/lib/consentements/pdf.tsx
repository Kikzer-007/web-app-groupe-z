import "server-only";
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formaterDate } from "@/lib/format";
import type { ConsentementImprimable } from "./service";

/**
 * PDF imprimable du consentement : en-tête du groupe, identité du client,
 * texte en vigueur, date, zones de signature. Polices intégrées (Helvetica) :
 * aucun téléchargement, aucune ressource externe.
 */
const styles = StyleSheet.create({
  page: { padding: 56, fontFamily: "Helvetica", fontSize: 10.5, lineHeight: 1.45, color: "#111" },
  entete: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#999",
    paddingBottom: 8,
    marginBottom: 20,
  },
  groupe: { fontFamily: "Helvetica-Bold", fontSize: 14 },
  discret: { color: "#555", fontSize: 9 },
  titre: { fontFamily: "Helvetica-Bold", fontSize: 15, marginBottom: 12 },
  bloc: { marginBottom: 14 },
  libelle: { fontFamily: "Helvetica-Bold" },
  soustitre: { fontFamily: "Helvetica-Bold", fontSize: 12, marginTop: 10, marginBottom: 4 },
  paragraphe: { marginBottom: 6, textAlign: "justify" },
  signatures: { flexDirection: "row", justifyContent: "space-between", marginTop: 36 },
  zone: { width: "45%" },
  ligne: { borderTopWidth: 1, borderTopColor: "#111", marginTop: 44, paddingTop: 4 },
  pied: {
    position: "absolute",
    bottom: 32,
    left: 56,
    right: 56,
    fontSize: 8,
    color: "#666",
    flexDirection: "row",
    justifyContent: "space-between",
  },
});

/** Markdown minimal du texte : titres `##` et paragraphes séparés par une ligne vide. */
export function decouperContenu(
  contenu: string,
): { type: "titre" | "paragraphe"; texte: string }[] {
  return contenu
    .split(/\r?\n\s*\r?\n/)
    .map((bloc) => bloc.trim())
    .filter(Boolean)
    .map((bloc) =>
      /^#{1,6}\s+/.test(bloc)
        ? { type: "titre" as const, texte: bloc.replace(/^#{1,6}\s+/, "") }
        : { type: "paragraphe" as const, texte: bloc.replace(/\s*\r?\n\s*/g, " ") },
    );
}

function adresse(c: ConsentementImprimable["client"]): string {
  return [
    [c.adresseRue, c.adresseNumero].filter(Boolean).join(" "),
    c.adresseComplement,
    [c.npa, c.localite].filter(Boolean).join(" "),
    c.pays !== "CH" ? c.pays : null,
  ]
    .filter(Boolean)
    .join(", ");
}

export function DocumentConsentement({
  consentement,
  imprimeLe,
}: {
  consentement: ConsentementImprimable;
  imprimeLe: Date;
}) {
  const { client, texte } = consentement;
  const blocs = decouperContenu(texte.contenu).filter(
    // Le titre de premier niveau est déjà rendu comme titre du document.
    (b, i) => !(i === 0 && b.type === "titre"),
  );
  return (
    <Document
      title={`${texte.titre} – ${client.nom}`}
      author="Groupe Z"
      subject={`Consentement ${texte.code} v${texte.version}`}
      language="fr-CH"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.entete}>
          <View>
            <Text style={styles.groupe}>Groupe Z</Text>
            <Text style={styles.discret}>Courtage · Fiduciaire · Informatique</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.discret}>Client {client.numeroGroupe}</Text>
            <Text style={styles.discret}>Imprimé le {formaterDate(imprimeLe)}</Text>
          </View>
        </View>

        <Text style={styles.titre}>{texte.titre}</Text>

        <View style={styles.bloc}>
          <Text>
            <Text style={styles.libelle}>
              {client.type === "societe" ? "Société : " : "Client : "}
            </Text>
            {client.nom}
          </Text>
          {client.type === "societe" && client.ide ? (
            <Text>
              <Text style={styles.libelle}>IDE : </Text>
              {client.ide}
            </Text>
          ) : null}
          {client.type === "personne" && client.dateNaissance ? (
            <Text>
              <Text style={styles.libelle}>Date de naissance : </Text>
              {formaterDate(client.dateNaissance)}
            </Text>
          ) : null}
          {adresse(client) ? (
            <Text>
              <Text style={styles.libelle}>Adresse : </Text>
              {adresse(client)}
            </Text>
          ) : null}
        </View>

        {blocs.map((b, i) =>
          b.type === "titre" ? (
            <Text key={i} style={styles.soustitre}>
              {b.texte}
            </Text>
          ) : (
            <Text key={i} style={styles.paragraphe}>
              {b.texte}
            </Text>
          ),
        )}

        <View style={styles.signatures}>
          <View style={styles.zone}>
            <Text style={styles.ligne}>Lieu et date</Text>
          </View>
          <View style={styles.zone}>
            <Text style={styles.ligne}>Signature du client</Text>
          </View>
        </View>

        <View style={styles.pied} fixed>
          <Text>
            Texte « {texte.code} » version {texte.version}, publié le {formaterDate(texte.publieLe)}
          </Text>
          <Text>Empreinte {consentement.empreinteTexte.slice(0, 16)}</Text>
        </View>
      </Page>
    </Document>
  );
}

export async function genererPdfConsentement(
  consentement: ConsentementImprimable,
  imprimeLe: Date = new Date(),
): Promise<Buffer> {
  return renderToBuffer(<DocumentConsentement consentement={consentement} imprimeLe={imprimeLe} />);
}
