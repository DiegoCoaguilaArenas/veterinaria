-- CreateEnum
CREATE TYPE "origen_cita" AS ENUM ('CLIENTE', 'CLINICA');

-- CreateEnum
CREATE TYPE "plantilla_ficha" AS ENUM ('CLASICA', 'EDITORIAL', 'MOSAICO');

-- AlterEnum
ALTER TYPE "estado_cita" ADD VALUE 'RECHAZADA';

-- AlterTable
ALTER TABLE "citas" ADD COLUMN     "leida_en" TIMESTAMPTZ(3),
ADD COLUMN     "motivo_rechazo" VARCHAR(500),
ADD COLUMN     "origen" "origen_cita" NOT NULL DEFAULT 'CLIENTE',
ADD COLUMN     "respondida_en" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "clinicas" ADD COLUMN     "logo_clave" VARCHAR(120),
ADD COLUMN     "plantilla" "plantilla_ficha" NOT NULL DEFAULT 'CLASICA';

-- AlterTable
ALTER TABLE "servicios" ADD COLUMN     "etiqueta" VARCHAR(40);

-- CreateTable
CREATE TABLE "clinica_especialidades" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "etiqueta" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinica_especialidades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "archivos" (
    "id" UUID NOT NULL,
    "clave" VARCHAR(120) NOT NULL,
    "mime" VARCHAR(40) NOT NULL,
    "tamano" INTEGER NOT NULL,
    "contenido" BYTEA NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "archivos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clinica_especialidades_etiqueta_idx" ON "clinica_especialidades"("etiqueta");

-- CreateIndex
CREATE UNIQUE INDEX "clinica_especialidades_clinica_id_etiqueta_key" ON "clinica_especialidades"("clinica_id", "etiqueta");

-- CreateIndex
CREATE UNIQUE INDEX "archivos_clave_key" ON "archivos"("clave");

-- CreateIndex
CREATE INDEX "citas_veterinario_id_estado_idx" ON "citas"("veterinario_id", "estado");

-- AddForeignKey
ALTER TABLE "clinica_especialidades" ADD CONSTRAINT "clinica_especialidades_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

