import { requireUser } from "@/lib/auth/session";

export default async function Accueil() {
  const utilisateur = await requireUser();
  return (
    <main id="contenu" className="flex flex-1 items-center justify-center p-8">
      <h1 className="text-2xl font-semibold">Bonjour {utilisateur.prenom}</h1>
    </main>
  );
}
