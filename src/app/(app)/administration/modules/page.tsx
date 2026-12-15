import type { Metadata } from "next";
import { FilAdministration, lireRetours, Retours } from "@/components/administration/retours";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { niveauModule } from "@/lib/administration/acces";
import { exiger } from "@/lib/authz";
import { CODES_MODULES, MODULES, type CodeModule } from "@/lib/authz/catalogue";
import { droitsDeFiche, SELECTION_DROITS } from "@/lib/authz/chargement";
import { basculerModule } from "./actions";

export const metadata: Metadata = { title: "Modules" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Modules (FMS lot 0, étape 0.5, écran 4) : super-administrateur. */
export default async function PageModules({ searchParams }: Props) {
  const { db } = await exiger("role.gerer", "/administration/modules");
  const { message, erreur } = lireRetours(await searchParams);
  const [modules, fiches] = await Promise.all([
    db.module.findMany({ select: { code: true, actif: true } }),
    db.utilisateur.findMany({ where: { actif: true }, select: SELECTION_DROITS }),
  ]);
  const actifs = new Map(modules.map((m) => [m.code, m.actif]));
  // Droits calculés comme si tous les modules étaient actifs : qui serait touché.
  const droits = fiches.map((f) => droitsDeFiche(f));
  const concernes = (module: CodeModule) =>
    droits.filter((d) => niveauModule(d.permissions, module) !== "aucun").length;

  return (
    <section aria-labelledby="titre" className="space-y-6">
      <FilAdministration pages={[{ libelle: "Modules" }]} />
      <div>
        <h1 id="titre" className="text-2xl font-semibold">
          Modules
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Un module désactivé est retiré à tous, super-administrateur compris, dès leur requête
          suivante : menu masqué, pages et API refusées, données refusées en base. Les droits
          attribués sont conservés et reviennent à la réactivation.
        </p>
      </div>
      <Retours message={message} erreur={erreur} />
      <Table aria-label="Modules">
        <TableHeader>
          <TableRow>
            <TableHead>Module</TableHead>
            <TableHead className="text-right">Collaborateurs concernés</TableHead>
            <TableHead>État</TableHead>
            <TableHead>Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {CODES_MODULES.map((code) => {
            const actif = actifs.get(code) ?? true;
            const n = concernes(code);
            return (
              <TableRow key={code}>
                <TableCell>
                  <span className="font-medium">{MODULES[code].libelle}</span>
                  <span className="text-muted-foreground block text-xs">
                    {MODULES[code].description}
                  </span>
                </TableCell>
                <TableCell className="text-right">{n}</TableCell>
                <TableCell>
                  {MODULES[code].systeme ? (
                    <Badge variant="outline">Système</Badge>
                  ) : actif ? (
                    <Badge variant="secondary">Actif</Badge>
                  ) : (
                    <Badge variant="destructive">Désactivé</Badge>
                  )}
                </TableCell>
                <TableCell>
                  {MODULES[code].systeme ? (
                    <span className="text-muted-foreground text-xs">Toujours actif</span>
                  ) : (
                    <form action={basculerModule} className="flex flex-wrap items-center gap-3">
                      <input type="hidden" name="module" value={code} />
                      <input type="hidden" name="actif" value={actif ? "non" : "oui"} />
                      <div className="flex items-center gap-2">
                        <Checkbox id={`confirmer-${code}`} name="confirmation" required />
                        <Label htmlFor={`confirmer-${code}`} className="text-xs font-normal">
                          {actif
                            ? `Retirer à ${n} collaborateur${n > 1 ? "s" : ""}`
                            : `Rendre à ${n} collaborateur${n > 1 ? "s" : ""}`}
                        </Label>
                      </div>
                      <Button type="submit" size="sm" variant={actif ? "outline" : "default"}>
                        {actif ? "Désactiver" : "Activer"}
                        <span className="sr-only"> {MODULES[code].libelle}</span>
                      </Button>
                    </form>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
