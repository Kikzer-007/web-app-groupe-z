import "server-only";
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formaterDate, formaterMontant, nomCollaborateur } from "@/lib/format";
import { LIBELLES_UNITE } from "./regles";
import type { OffreImprimable } from "./service";

/**
 * PDF simple de l'offre (FMS lot 5, étape 5.4 ; L5-5) : en-tête du groupe et
 * de l'entité, destinataire, lignes, total, validité. Ni logo ni conditions
 * générales au lot 5. Polices intégrées (Helvetica) : aucune ressource externe.
 */
const styles = StyleSheet.create({
  page: { padding: 56, fontFamily: "Helvetica", fontSize: 10, lineHeight: 1.4, color: "#111" },
  entete: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#999",
    paddingBottom: 8,
    marginBottom: 24,
  },
  groupe: { fontFamily: "Helvetica-Bold", fontSize: 14 },
  discret: { color: "#555", fontSize: 9 },
  destinataire: { marginBottom: 24, marginLeft: "55%" },
  gras: { fontFamily: "Helvetica-Bold" },
  titre: { fontFamily: "Helvetica-Bold", fontSize: 15, marginBottom: 4 },
  bloc: { marginBottom: 16 },
  tableau: { borderTopWidth: 1, borderTopColor: "#111", marginTop: 8 },
  ligne: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#bbb",
    paddingVertical: 5,
  },
  colLibelle: { width: "52%", paddingRight: 6 },
  colQuantite: { width: "16%", textAlign: "right" },
  colPrix: { width: "16%", textAlign: "right" },
  colMontant: { width: "16%", textAlign: "right" },
  totaux: { flexDirection: "row", justifyContent: "flex-end", marginTop: 8 },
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

const nombre = (v: { toString(): string }) => Number(v.toString());
const quantite = (q: number) => (Number.isInteger(q) ? String(q) : q.toFixed(2));

export function DocumentOffre({ donnees }: { donnees: OffreImprimable }) {
  const { offre, entite, destinataire } = donnees;
  return (
    <Document
      title={`Offre ${offre.numero} – ${destinataire.nom}`}
      author="Groupe Z"
      subject={`Offre ${offre.numero}`}
      language="fr-CH"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.entete}>
          <View>
            <Text style={styles.groupe}>Groupe Z</Text>
            <Text style={styles.discret}>{entite}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.discret}>Offre {offre.numero}</Text>
            <Text style={styles.discret}>Du {formaterDate(offre.dateOffre)}</Text>
          </View>
        </View>

        <View style={styles.destinataire}>
          <Text style={styles.gras}>{destinataire.nom}</Text>
          {destinataire.lignes.map((l, i) => (
            <Text key={i}>{l}</Text>
          ))}
        </View>

        <View style={styles.bloc}>
          <Text style={styles.titre}>Offre {offre.numero}</Text>
          <Text>{offre.opportunite.titre}</Text>
        </View>

        {offre.introduction ? (
          <View style={styles.bloc}>
            {offre.introduction.split(/\r?\n\s*\r?\n/).map((p, i) => (
              <Text key={i} style={{ marginBottom: 6 }}>
                {p.replace(/\s*\r?\n\s*/g, " ")}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={styles.tableau}>
          <View style={[styles.ligne, styles.gras]}>
            <Text style={styles.colLibelle}>Prestation</Text>
            <Text style={styles.colQuantite}>Quantité</Text>
            <Text style={styles.colPrix}>Prix (CHF)</Text>
            <Text style={styles.colMontant}>Montant (CHF)</Text>
          </View>
          {offre.lignes.map((l) => (
            <View key={l.id} style={styles.ligne} wrap={false}>
              <View style={styles.colLibelle}>
                <Text>{l.libelle}</Text>
                {l.remarque ? <Text style={styles.discret}>{l.remarque}</Text> : null}
              </View>
              <Text style={styles.colQuantite}>
                {quantite(nombre(l.quantite))} {LIBELLES_UNITE[l.unite]}
              </Text>
              <Text style={styles.colPrix}>{formaterMontant(nombre(l.prixUnitaire))}</Text>
              <Text style={styles.colMontant}>{formaterMontant(nombre(l.montant))}</Text>
            </View>
          ))}
        </View>
        <View style={styles.totaux}>
          <Text style={styles.gras}>
            Total : {formaterMontant(nombre(offre.montantTotal), { devise: true })}
          </Text>
        </View>

        <View style={[styles.bloc, { marginTop: 24 }]}>
          <Text>Offre valable jusqu&apos;au {formaterDate(offre.valableJusqua)}.</Text>
          <Text>Votre interlocuteur : {nomCollaborateur(offre.responsable)}.</Text>
        </View>

        <View style={styles.pied} fixed>
          <Text>
            Groupe Z · {entite}
            {destinataire.reference ? ` · client ${destinataire.reference}` : ""}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function genererPdfOffre(donnees: OffreImprimable): Promise<Buffer> {
  return renderToBuffer(<DocumentOffre donnees={donnees} />);
}
