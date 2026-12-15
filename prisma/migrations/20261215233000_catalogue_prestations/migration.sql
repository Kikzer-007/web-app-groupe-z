-- FMS lot 1 : catalogue des prestations (famille, description, périodicité)
-- et correspondance des anciens services texte (L1-5), saisie par la
-- fiduciaire et lue par la reprise des mandats. Mêmes droits que le
-- référentiel : lecture pour tous, écriture avec `referentiel.gerer`.

-- AlterTable
ALTER TABLE "prestation" ADD COLUMN     "description" TEXT,
ADD COLUMN     "famille" TEXT,
ADD COLUMN     "periodicite" "Periodicite";

-- CreateTable
CREATE TABLE "correspondance_service" (
    "id" TEXT NOT NULL,
    "entite_id" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "prestation_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "correspondance_service_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "correspondance_service_entite_id_service_prestation_id_key" ON "correspondance_service"("entite_id", "service", "prestation_id");

-- AddForeignKey
ALTER TABLE "correspondance_service" ADD CONSTRAINT "correspondance_service_entite_id_fkey" FOREIGN KEY ("entite_id") REFERENCES "entite"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "correspondance_service" ADD CONSTRAINT "correspondance_service_prestation_id_fkey" FOREIGN KEY ("prestation_id") REFERENCES "prestation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "prestation" ADD CONSTRAINT prestation_famille_longueur
  CHECK (famille IS NULL OR length(btrim(famille)) BETWEEN 1 AND 60);
ALTER TABLE "prestation" ADD CONSTRAINT prestation_description_longueur
  CHECK (description IS NULL OR length(description) <= 1000);
ALTER TABLE "correspondance_service" ADD CONSTRAINT correspondance_service_code
  CHECK (service ~ '^[a-z][a-z0-9_]{1,39}$');

-- La prestation appartient à l'entité de la correspondance.
CREATE FUNCTION app_correspondance_entite() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM prestation p
                 WHERE p.id = NEW.prestation_id AND p.entite_id = NEW.entite_id) THEN
    RAISE EXCEPTION 'La prestation n''appartient pas à cette entité.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER correspondance_service_entite
  BEFORE INSERT OR UPDATE ON "correspondance_service"
  FOR EACH ROW EXECUTE FUNCTION app_correspondance_entite();

ALTER TABLE "correspondance_service" ENABLE ROW LEVEL SECURITY;
CREATE POLICY correspondance_service_lecture ON "correspondance_service" FOR SELECT
  USING (app_contexte_present());
CREATE POLICY correspondance_service_ecriture ON "correspondance_service" FOR ALL
  USING (app_est_interne() OR app_a_permission('referentiel.gerer'))
  WITH CHECK (app_est_interne() OR app_a_permission('referentiel.gerer'));

CREATE TRIGGER audit_correspondance_service
  AFTER INSERT OR UPDATE OR DELETE ON "correspondance_service"
  FOR EACH ROW EXECUTE FUNCTION audit_modification();
