import "server-only";
import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { ENTITES_UI } from "@/lib/auth/libelles";
import {
  LIBELLES_CATEGORIE_DOCUMENT,
  LIBELLES_SENSIBILITE,
  LIBELLES_STATUT_CLIENT,
  LIBELLES_STATUT_CLIENT_ENTITE,
  LIBELLES_STATUT_CONSENTEMENT,
  LIBELLES_SYSTEME_EXTERNE,
  LIBELLES_TYPE_LIEN,
} from "@/lib/clients/referentiels";
import { formaterDate, formaterDateHeure, nomCollaborateur } from "@/lib/format";
import { LIBELLES_STATUT_TACHE, LIBELLES_TYPE_ACTIVITE } from "@/lib/taches/regles";
import type { DossierClient } from "./service";

/**
 * Export nLPD lisible : toutes les données du client, section par section,
 * dans l'ordre du dossier. Polices intégrées, aucune ressource externe.
 */
const styles = StyleSheet.create({
  page: { padding: 48, fontFamily: "Helvetica", fontSize: 9.5, lineHeight: 1.4, color: "#111" },
  entete: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#999",
    paddingBottom: 8,
    marginBottom: 16,
  },
  groupe: { fontFamily: "Helvetica-Bold", fontSize: 14 },
  discret: { color: "#555", fontSize: 8.5 },
  titre: { fontFamily: "Helvetica-Bold", fontSize: 14, marginBottom: 10 },
  section: { fontFamily: "Helvetica-Bold", fontSize: 11, marginTop: 12, marginBottom: 4 },
  ligne: { marginBottom: 2 },
  libelle: { fontFamily: "Helvetica-Bold" },
  vide: { color: "#666", fontStyle: "italic" },
  pied: {
    position: "absolute",
    bottom: 28,
    left: 48,
    right: 48,
    fontSize: 8,
    color: "#666",
    flexDirection: "row",
    justifyContent: "space-between",
  },
});

function Champ({ libelle, valeur }: { libelle: string; valeur: string | null | undefined }) {
  if (valeur === null || valeur === undefined || valeur === "") {
    return null;
  }
  return (
    <Text style={styles.ligne}>
      <Text style={styles.libelle}>{libelle} : </Text>
      {valeur}
    </Text>
  );
}

function Section({ titre, lignes }: { titre: string; lignes: string[] }) {
  return (
    <View>
      <Text style={styles.section}>
        {titre} ({lignes.length})
      </Text>
      {lignes.length === 0 ? (
        <Text style={styles.vide}>Aucune donnée.</Text>
      ) : (
        lignes.map((l, i) => (
          <Text key={i} style={styles.ligne}>
            • {l}
          </Text>
        ))
      )}
    </View>
  );
}

export type ParametresExport = { exporteLe: Date; exportePar: string; motif: string };

export function DocumentExport({
  dossier,
  parametres,
}: {
  dossier: DossierClient;
  parametres: ParametresExport;
}) {
  const entite = (code: keyof typeof ENTITES_UI | undefined | null) =>
    code ? ENTITES_UI[code].libelle : "Groupe";
  return (
    <Document title={`Export nLPD ${dossier.numeroGroupe}`} author="Groupe Z" language="fr-CH">
      <Page size="A4" style={styles.page}>
        <View style={styles.entete}>
          <View>
            <Text style={styles.groupe}>Groupe Z</Text>
            <Text style={styles.discret}>Export des données personnelles (nLPD)</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.discret}>Client {dossier.numeroGroupe}</Text>
            <Text style={styles.discret}>Exporté le {formaterDateHeure(parametres.exporteLe)}</Text>
          </View>
        </View>
        <Text style={styles.titre}>{dossier.nom}</Text>
        <Champ libelle="Numéro groupe" valeur={dossier.numeroGroupe} />
        <Champ libelle="Statut" valeur={LIBELLES_STATUT_CLIENT[dossier.statut]} />
        <Champ libelle="Type" valeur={dossier.type === "societe" ? "Société" : "Personne"} />
        <Champ libelle="Prénom" valeur={dossier.prenom} />
        <Champ libelle="Nom" valeur={dossier.nomFamille} />
        <Champ
          libelle="Date de naissance"
          valeur={dossier.dateNaissance ? formaterDate(dossier.dateNaissance) : null}
        />
        <Champ libelle="Raison sociale" valeur={dossier.raisonSociale} />
        <Champ libelle="IDE" valeur={dossier.ide} />
        <Champ libelle="E-mail" valeur={dossier.email} />
        <Champ libelle="Téléphone" valeur={dossier.telephone} />
        <Champ
          libelle="Adresse"
          valeur={[
            [dossier.adresseRue, dossier.adresseNumero].filter(Boolean).join(" "),
            dossier.adresseComplement,
            [dossier.npa, dossier.localite].filter(Boolean).join(" "),
            dossier.pays,
          ]
            .filter(Boolean)
            .join(", ")}
        />
        <Champ libelle="Langue" valeur={dossier.langue} />
        <Champ libelle="Remarques" valeur={dossier.remarques} />
        <Champ libelle="Fiche créée le" valeur={formaterDateHeure(dossier.createdAt)} />
        <Champ libelle="Motif de l'export" valeur={parametres.motif} />
        <Champ libelle="Exporté par" valeur={parametres.exportePar} />

        <Section
          titre="Entités"
          lignes={dossier.entites.map(
            (e) =>
              `${e.entite.nom} : ${LIBELLES_STATUT_CLIENT_ENTITE[e.statut]}${e.services.length ? `, services ${e.services.join(", ")}` : ""}${e.depuis ? `, depuis le ${formaterDate(e.depuis)}` : ""}${e.jusqua ? `, jusqu'au ${formaterDate(e.jusqua)}` : ""}`,
          )}
        />
        <Section
          titre="Conseillers"
          lignes={dossier.affectations.map(
            (a) =>
              `${entite(a.entite.code)} : ${a.utilisateur.prenom} ${a.utilisateur.nom} (${a.role})`,
          )}
        />
        <Section
          titre="Identifiants externes"
          lignes={dossier.identifiantsExternes.map(
            (i) =>
              `${LIBELLES_SYSTEME_EXTERNE[i.systeme]} : ${i.identifiant}${i.entite ? ` (${entite(i.entite.code)})` : ""}`,
          )}
        />
        <Section
          titre="Liens entre clients"
          lignes={[
            ...dossier.liensSource.map(
              (l) => `${LIBELLES_TYPE_LIEN[l.type]} → ${l.cible.numeroGroupe} ${l.cible.nom}`,
            ),
            ...dossier.liensCible.map(
              (l) => `${l.source.numeroGroupe} ${l.source.nom} → ${LIBELLES_TYPE_LIEN[l.type]}`,
            ),
          ]}
        />
        <Section
          titre="Consentements"
          lignes={dossier.consentements.map(
            (c) =>
              `${c.texte.titre} v${c.texte.version} : ${LIBELLES_STATUT_CONSENTEMENT[c.statut]}${c.signeLe ? `, signé le ${formaterDate(c.signeLe)}` : ""}${c.refuseLe ? `, refusé le ${formaterDate(c.refuseLe)}` : ""}${c.revoqueLe ? `, révoqué le ${formaterDate(c.revoqueLe)} (${c.motifRevocation ?? ""})` : ""}`,
          )}
        />
        <Section
          titre="Activités"
          lignes={dossier.activites.map(
            (a) =>
              `${formaterDateHeure(a.date)} · ${LIBELLES_TYPE_ACTIVITE[a.type]} · ${entite(a.entite?.code)} · ${a.titre}${a.contenu ? ` — ${a.contenu}` : ""} (${nomCollaborateur(a.auteur)})`,
          )}
        />
        <Section
          titre="Tâches"
          lignes={dossier.taches.map(
            (t) =>
              `${t.titre} · ${LIBELLES_STATUT_TACHE[t.statut]}${t.echeance ? ` · échéance ${formaterDate(t.echeance)}` : ""} · ${entite(t.entite?.code)} · responsable ${nomCollaborateur(t.responsable)}${t.description ? ` — ${t.description}` : ""}`,
          )}
        />
        <Section
          titre="Documents"
          lignes={dossier.documents.map(
            (d) =>
              `${d.nom} · ${LIBELLES_CATEGORIE_DOCUMENT[d.categorie]} · ${LIBELLES_SENSIBILITE[d.sensibilite]} · ${entite(d.entite?.code)} · déposé le ${formaterDateHeure(d.createdAt)} par ${nomCollaborateur(d.deposePar)}${d.supprimeLe ? ` · supprimé le ${formaterDate(d.supprimeLe)}` : ""} · SHA-256 ${d.sha256.slice(0, 16)}…`,
          )}
        />
        <Section
          titre="Journal d'audit"
          lignes={dossier.journal.map(
            (j) =>
              `${formaterDateHeure(j.horodatage)} · ${j.action} · ${j.ressource}${j.utilisateur ? ` · ${j.utilisateur.prenom} ${j.utilisateur.nom}` : j.acteurLibelle ? ` · ${j.acteurLibelle}` : ""}`,
          )}
        />
        <View style={styles.pied} fixed>
          <Text>Export nLPD · {dossier.numeroGroupe}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function genererPdfExport(
  dossier: DossierClient,
  parametres: ParametresExport,
): Promise<Buffer> {
  return renderToBuffer(<DocumentExport dossier={dossier} parametres={parametres} />);
}
