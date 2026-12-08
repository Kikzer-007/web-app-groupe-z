-- CreateTable
CREATE TABLE "permission_utilisateur" (
    "id" TEXT NOT NULL,
    "utilisateur_id" TEXT NOT NULL,
    "permission" TEXT NOT NULL,
    "motif" TEXT NOT NULL,
    "accordee_par_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permission_utilisateur_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "permission_utilisateur_utilisateur_id_permission_key" ON "permission_utilisateur"("utilisateur_id", "permission");

-- AddForeignKey
ALTER TABLE "permission_utilisateur" ADD CONSTRAINT "permission_utilisateur_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permission_utilisateur" ADD CONSTRAINT "permission_utilisateur_accordee_par_id_fkey" FOREIGN KEY ("accordee_par_id") REFERENCES "utilisateur"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Permissions individuelles : lecture par l'intéressé, l'administrateur, la
-- direction et les acteurs internes ; écriture par l'administrateur (et
-- interne). Le motif est obligatoire et non vide.
-- ---------------------------------------------------------------------------

ALTER TABLE "permission_utilisateur"
  ADD CONSTRAINT permission_utilisateur_motif_non_vide CHECK (length(btrim(motif)) >= 3);

ALTER TABLE "permission_utilisateur" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "permission_utilisateur" FORCE ROW LEVEL SECURITY;

CREATE POLICY permission_utilisateur_lecture ON "permission_utilisateur" FOR SELECT USING (
  app_contexte_present() AND (
    app_est_interne() OR app_est_administrateur() OR app_est_direction()
    OR utilisateur_id = app_utilisateur_id()
  )
);
CREATE POLICY permission_utilisateur_insertion ON "permission_utilisateur" FOR INSERT
  WITH CHECK (app_est_interne() OR app_est_administrateur());
CREATE POLICY permission_utilisateur_modification ON "permission_utilisateur" FOR UPDATE
  USING (app_est_interne() OR app_est_administrateur())
  WITH CHECK (app_est_interne() OR app_est_administrateur());
CREATE POLICY permission_utilisateur_suppression ON "permission_utilisateur" FOR DELETE
  USING (app_est_interne() OR app_est_administrateur());

CREATE TRIGGER audit_permission_utilisateur AFTER INSERT OR UPDATE OR DELETE ON "permission_utilisateur"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
