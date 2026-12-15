import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LIBELLES_A_COMPLETER, type InfoACompleter } from "@/lib/mandats/portefeuille";

/** Les informations suivies, dans l'ordre, avec le champ du formulaire où les saisir. */
const INFOS: readonly { code: InfoACompleter; question: string; champ: string }[] = [
  { code: "facturation", question: "Comment le mandat est-il facturé ?", champ: "modeFacturation" },
  {
    code: "tva",
    question: "Le client est-il assujetti, et selon quelle méthode ?",
    champ: "tvaAssujetti",
  },
  {
    code: "logiciels",
    question: "Le logiciel du client ou celui que nous utilisons.",
    champ: "logicielClient",
  },
  { code: "assurances", question: "Qui gère les assurances du client ?", champ: "assurances" },
];

/**
 * Complétude du mandat (refonte UX) : un anneau « 3/4 » et, pour chaque
 * information manquante, la question à se poser et un bouton vers le champ.
 */
export function CompletudeMandat({
  mandatId,
  manque,
  peutModifier,
}: {
  mandatId: string;
  manque: readonly InfoACompleter[];
  peutModifier: boolean;
}) {
  const faits = INFOS.length - manque.length;
  const part = Math.round((faits / INFOS.length) * 100);
  return (
    <Card aria-labelledby="titre-completude">
      <CardContent className="space-y-4">
        <div className="flex items-center gap-5">
          <span
            aria-hidden="true"
            className="grid size-20 shrink-0 place-items-center rounded-full"
            style={{
              background: `conic-gradient(${manque.length === 0 ? "var(--module-pipeline)" : "var(--module-taches)"} ${part}%, var(--muted) 0)`,
            }}
          >
            <span className="font-heading grid size-15 place-items-center rounded-full bg-white text-lg font-bold">
              {faits}/{INFOS.length}
            </span>
          </span>
          <div>
            <h2 id="titre-completude" className="text-lg">
              {manque.length === 0
                ? "Ce mandat est complet"
                : manque.length === 1
                  ? "Il manque une information"
                  : `Il manque ${manque.length} informations`}
            </h2>
            <p className="text-muted-foreground text-sm">
              {manque.length === 0
                ? "Facturation, TVA, logiciels et assurances sont renseignés."
                : `À compléter : ${manque.map((m) => LIBELLES_A_COMPLETER[m]).join(", ")}.`}
            </p>
          </div>
        </div>
        {manque.length === 0 ? null : (
          <ul className="space-y-2" aria-label="Informations du mandat">
            {INFOS.map((i) =>
              manque.includes(i.code) ? (
                <li
                  key={i.code}
                  className="flex flex-wrap items-center gap-3 rounded-xl bg-(--module-taches-teinte) px-4 py-3"
                >
                  <TriangleAlert aria-hidden="true" className="size-5 text-(--module-taches)" />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block font-medium first-letter:uppercase">
                      {LIBELLES_A_COMPLETER[i.code]}
                      <span className="sr-only"> : à compléter</span>
                    </span>
                    <span className="text-muted-foreground">{i.question}</span>
                  </span>
                  {peutModifier ? (
                    <Link
                      href={`/mandats/${mandatId}?onglet=apercu#${i.champ}`}
                      className={buttonVariants({
                        size: "sm",
                        className:
                          "bg-(--module-mandats) hover:bg-(--module-mandats) hover:opacity-90",
                      })}
                    >
                      Compléter<span className="sr-only"> : {LIBELLES_A_COMPLETER[i.code]}</span>
                    </Link>
                  ) : null}
                </li>
              ) : (
                <li
                  key={i.code}
                  className="text-muted-foreground flex items-center gap-3 px-4 py-1.5 text-sm"
                >
                  <CircleCheck aria-hidden="true" className="size-5 text-(--module-pipeline)" />
                  <span className="first-letter:uppercase">{LIBELLES_A_COMPLETER[i.code]}</span>
                  <span className="sr-only">: renseigné</span>
                </li>
              ),
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
