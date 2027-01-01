import { UserPlus } from "lucide-react";
import { FenetreGuidee } from "@/components/ui/fenetre-guidee";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ChoixRoles, type RoleProposable } from "./choix-roles";

/**
 * Création d'un compte à l'avance (ADM-13) : fenêtre guidée en trois questions
 * (identité, rôle, activation) au lieu d'un formulaire toujours ouvert.
 */
export function NouveauCollaborateur({
  action,
  roles,
}: {
  action: (formData: FormData) => Promise<void>;
  roles: readonly RoleProposable[];
}) {
  return (
    <FenetreGuidee
      declencheur={{
        libelle: "Nouveau collaborateur",
        icone: <UserPlus aria-hidden="true" />,
        variante: "default",
      }}
      titre="Nouveau collaborateur"
      couleur="var(--module-gestion)"
      action={action}
      libelleValider="Créer le compte"
      libelleEnCours="Création…"
      etapes={[
        {
          titre: "Qui est-ce ?",
          explication:
            "Une adresse du groupe se connectera avec Microsoft ; toute autre adresse reçoit un compte local et une invitation par e-mail.",
          contenu: (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="nouveau-prenom">Prénom</Label>
                <Input
                  id="nouveau-prenom"
                  name="prenom"
                  required
                  maxLength={100}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="nouveau-nom">Nom</Label>
                <Input id="nouveau-nom" name="nom" required maxLength={100} autoComplete="off" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="nouveau-email">E-mail</Label>
                <Input
                  id="nouveau-email"
                  name="email"
                  type="email"
                  required
                  maxLength={200}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
            </div>
          ),
        },
        {
          titre: "Quel rôle ?",
          explication:
            "Le rôle fixe les entités et les permissions de base ; plusieurs rôles s'additionnent.",
          contenu: <ChoixRoles roles={roles} />,
        },
        {
          titre: "L'activer maintenant ?",
          explication:
            "Un compte actif peut se connecter tout de suite avec les droits de ses rôles.",
          contenu: (
            <fieldset className="space-y-3">
              <legend className="sr-only">Activation du compte</legend>
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  id="nouveau-actif-plus-tard"
                  name="actif"
                  value=""
                  defaultChecked
                  aria-describedby="nouveau-actif-plus-tard-desc"
                  className="accent-primary mt-0.5 size-4 shrink-0"
                />
                <div className="space-y-0.5">
                  <label htmlFor="nouveau-actif-plus-tard" className="text-sm font-medium">
                    Plus tard
                  </label>
                  <p id="nouveau-actif-plus-tard-desc" className="text-muted-foreground text-xs">
                    Le compte reste « à activer » dans la liste ; vous l&apos;activerez depuis sa
                    fiche.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  id="nouveau-actif"
                  name="actif"
                  value="on"
                  className="accent-primary mt-0.5 size-4 shrink-0"
                />
                <label htmlFor="nouveau-actif" className="text-sm font-medium">
                  Activer maintenant
                </label>
              </div>
            </fieldset>
          ),
        },
      ]}
    />
  );
}
