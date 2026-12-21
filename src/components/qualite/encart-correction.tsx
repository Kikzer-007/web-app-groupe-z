import Link from "next/link";
import { Wrench } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formaterDate } from "@/lib/format";
import { ListeAnomalies, type AnomalieAffichee } from "./liste-anomalies";

/**
 * Tâche de correction (FMS lot 5, étape 5.1 ; L5-3) : d'où elle vient et les
 * anomalies à corriger. La terminer marque ses anomalies ouvertes « corrigées ».
 */
export function EncartCorrection({
  correction,
  chemin,
  traiter,
  action,
}: {
  correction: {
    createdAt: Date;
    tache: { id: string; titre: string } | null;
    anomalies: readonly AnomalieAffichee[];
  };
  chemin: string;
  traiter: { utilisateurId: string; tout: boolean };
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wrench aria-hidden="true" className="size-5" />
          <h2>Correction</h2>
        </CardTitle>
        <CardDescription>
          Contrôle « à corriger » du {formaterDate(correction.createdAt)}
          {correction.tache ? (
            <>
              {" "}
              sur{" "}
              <Link href={`/taches/${correction.tache.id}`} className="underline">
                {correction.tache.titre}
              </Link>
            </>
          ) : null}
          . Terminer cette tâche marque ses anomalies ouvertes « corrigées ».
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm">
        {correction.anomalies.length > 0 ? (
          <ListeAnomalies
            anomalies={correction.anomalies}
            peutTraiter={traiter.tout}
            chemin={chemin}
            action={action}
          />
        ) : (
          <p className="text-muted-foreground">
            Aucune anomalie : voir le commentaire du contrôle.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
