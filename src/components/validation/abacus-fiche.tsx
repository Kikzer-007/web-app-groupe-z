import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formaterDate } from "@/lib/format";
import {
  LIBELLES_STATUT_ELEMENT,
  LIBELLES_TYPE_ELEMENT,
  messageEchec,
  resumeElement,
} from "@/lib/validation/regles";
import type { chargerElementsClient } from "@/lib/validation/service";

type Elements = Awaited<ReturnType<typeof chargerElementsClient>>;

/**
 * Onglet Aperçu, carte « Abacus » : proposer l'adresse ou le débiteur du
 * client à la file de validation, et voir les éléments de ce client.
 */
export function AbacusFiche({
  clientId,
  elements,
  action,
}: {
  clientId: string;
  elements: Elements;
  action: (formData: FormData) => Promise<void>;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Abacus</CardTitle>
        <CardDescription>
          Écritures proposées pour ce client dans la{" "}
          <Link href="/validation" className="underline">
            file de validation
          </Link>
          . Rien n&apos;est écrit dans Abacus sans validation d&apos;un fiduciaire.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {elements.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucune écriture proposée.</p>
        ) : (
          <ul className="divide-border divide-y" aria-label="Écritures Abacus du client">
            {elements.map((e) => {
              const echec = e.statut === "a_traiter" ? messageEchec(e.ordre?.reponse) : null;
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <Link
                    href={`/validation?statut=${e.statut}&element=${e.id}`}
                    className="underline"
                  >
                    {LIBELLES_TYPE_ELEMENT[e.type]}
                  </Link>
                  <Badge variant={e.statut === "a_traiter" ? "secondary" : "outline"}>
                    {LIBELLES_STATUT_ELEMENT[e.statut]}
                  </Badge>
                  <span className="text-muted-foreground text-xs">
                    {formaterDate(e.createdAt)} ·{" "}
                    {resumeElement(e.type, e.donneesCorrigees ?? e.donnees)}
                  </span>
                  {echec && e.ordre?.statut === "echec" ? (
                    <span className="text-danger text-xs">Échec Abacus : {echec}</span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex flex-wrap gap-3">
          <form action={action}>
            <input type="hidden" name="clientId" value={clientId} />
            <input type="hidden" name="type" value="adresse_abacus" />
            <Button type="submit" variant="outline" size="sm">
              Créer l&apos;adresse dans Abacus
            </Button>
          </form>
          <form action={action}>
            <input type="hidden" name="clientId" value={clientId} />
            <input type="hidden" name="type" value="debiteur_abacus" />
            <Button type="submit" variant="outline" size="sm">
              Créer le débiteur dans Abacus
            </Button>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}
