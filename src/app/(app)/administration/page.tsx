import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { exiger } from "@/lib/authz";

export const metadata: Metadata = { title: "Administration" };

export default async function PageAdministration() {
  const { db } = await exiger("utilisateur.gerer", "/administration");
  const [total, enAttente] = await Promise.all([
    db.utilisateur.count(),
    db.utilisateur.count({ where: { OR: [{ actif: false }, { roleId: null }] } }),
  ]);
  return (
    <section aria-labelledby="titre">
      <h1 id="titre" className="text-2xl font-semibold">
        Administration
      </h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Collaborateurs, rôles et permissions individuelles. Les durées de conservation et le journal
        arrivent dans les étapes suivantes de la phase 1.
      </p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2" aria-label="Modules d'administration">
        <li>
          <Link
            href="/administration/utilisateurs"
            className="focus-visible:ring-ring block rounded-xl focus-visible:ring-2 focus-visible:outline-none"
          >
            <Card className="hover:bg-muted/50 h-full transition-colors">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="size-4" aria-hidden="true" />
                  Collaborateurs
                </CardTitle>
                <CardDescription>
                  {total} compte{total > 1 ? "s" : ""}, {enAttente} en attente d&apos;activation ou
                  sans rôle. Rôle, activation et permissions individuelles.
                </CardDescription>
              </CardHeader>
            </Card>
          </Link>
        </li>
      </ul>
    </section>
  );
}
