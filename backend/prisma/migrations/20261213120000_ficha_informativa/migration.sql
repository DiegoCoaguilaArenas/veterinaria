-- Ficha informativa de la clínica (la edita el SUPER_ADMIN): una fila por clínica, con borrado en cascada.
CREATE TABLE "fichas_informativas" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "descripcion" VARCHAR(600),
    "sitio_web" VARCHAR(255),
    "facebook" VARCHAR(255),
    "instagram" VARCHAR(255),
    "horario_texto" VARCHAR(150),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "fichas_informativas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fichas_informativas_clinica_id_key" ON "fichas_informativas"("clinica_id");

ALTER TABLE "fichas_informativas" ADD CONSTRAINT "fichas_informativas_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
