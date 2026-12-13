-- Reseñas de clientes sobre citas COMPLETADAS (una por cita). La calificación va de 1 a 5.
CREATE TABLE "resenas" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "cita_id" UUID NOT NULL,
    "calificacion" INTEGER NOT NULL,
    "comentario" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "resenas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "resenas_cita_id_key" ON "resenas"("cita_id");
CREATE INDEX "resenas_clinica_id_created_at_idx" ON "resenas"("clinica_id", "created_at");
CREATE INDEX "resenas_cliente_id_idx" ON "resenas"("cliente_id");

ALTER TABLE "resenas" ADD CONSTRAINT "resenas_calificacion_valida" CHECK ("calificacion" BETWEEN 1 AND 5);

ALTER TABLE "resenas" ADD CONSTRAINT "resenas_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "resenas" ADD CONSTRAINT "resenas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "resenas" ADD CONSTRAINT "resenas_cita_id_fkey" FOREIGN KEY ("cita_id") REFERENCES "citas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
