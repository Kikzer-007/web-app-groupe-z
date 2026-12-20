import { redirect } from "next/navigation";

/** Finances internes (FMS lot 3) : les budgets d'abord ; la rentabilité arrive à l'étape 3.3. */
export default function PageFinances() {
  redirect("/finances/budgets");
}
