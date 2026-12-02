-- CreateEnum
CREATE TYPE "categoria_recomendacion" AS ENUM ('LIMPIEZA', 'CUIDADO', 'ALIMENTACION', 'COMPORTAMIENTO');

-- CreateTable
CREATE TABLE "recomendaciones" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "autor_id" UUID NOT NULL,
    "especie" VARCHAR(40) NOT NULL,
    "categoria" "categoria_recomendacion" NOT NULL,
    "titulo" VARCHAR(100) NOT NULL,
    "contenido" VARCHAR(2000) NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "recomendaciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recomendaciones_clinica_id_especie_categoria_activa_idx" ON "recomendaciones"("clinica_id", "especie", "categoria", "activa");

-- CreateIndex
CREATE INDEX "recomendaciones_autor_id_idx" ON "recomendaciones"("autor_id");

-- AddForeignKey
ALTER TABLE "recomendaciones" ADD CONSTRAINT "recomendaciones_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recomendaciones" ADD CONSTRAINT "recomendaciones_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricciones que Prisma no expresa (no las crea `db push`; ver tests/db/recomendaciones.restricciones.db.test.js). Una por línea.
-- Título y contenido no pueden ser solo espacios.
ALTER TABLE "recomendaciones" ADD CONSTRAINT "recomendaciones_texto_no_vacio" CHECK (length(btrim("titulo")) > 0 AND length(btrim("contenido")) > 0);
