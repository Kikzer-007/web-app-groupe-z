import { requireUser } from "@/lib/auth/session";

export default async function Accueil() {
  const utilisateur = await requireUser();
  return (
    <section aria-labelledby="titre">
      <h1 id="titre" className="text-2xl font-semibold">
        Bonjour {utilisateur.prenom}
      </h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Bienvenue dans la web-app du groupe Z. Les volets métier arriveront dans les prochaines
        phases ; utilisez le menu pour accéder à vos entités.
      </p>
    </section>
  );
}
