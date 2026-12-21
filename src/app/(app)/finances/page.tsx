import { redirect } from "next/navigation";
import { requireUser } from "@/lib/authz";

/**
 * Finances internes (FMS lot 3) : les budgets pour la direction, les
 * honoraires pour le back-office ; la rentabilité d'abord pour qui la lit (étape 3.3).
 */
export default async function PageFinances() {
  const utilisateur = await requireUser();
  if (utilisateur.permissions.includes("rentabilite.consulter")) {
    redirect("/finances/rentabilite");
  }
  if (utilisateur.permissions.includes("budget.gerer")) {
    redirect("/finances/budgets");
  }
  if (utilisateur.permissions.includes("honoraire.saisir")) {
    redirect("/finances/honoraires");
  }
  redirect("/acces-refuse?permission=budget.gerer");
}
