-- CreateTable
CREATE TABLE "horarios_veterinario" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "veterinario_id" UUID NOT NULL,
    "dia_semana" INTEGER,
    "fecha" DATE,
    "libre" BOOLEAN NOT NULL DEFAULT false,
    "inicio_min" INTEGER,
    "fin_min" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "horarios_veterinario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "horarios_veterinario_veterinario_id_dia_semana_idx" ON "horarios_veterinario"("veterinario_id", "dia_semana");

-- CreateIndex
CREATE INDEX "horarios_veterinario_veterinario_id_fecha_idx" ON "horarios_veterinario"("veterinario_id", "fecha");

-- CreateIndex
CREATE INDEX "horarios_veterinario_clinica_id_idx" ON "horarios_veterinario"("clinica_id");

-- AddForeignKey
ALTER TABLE "horarios_veterinario" ADD CONSTRAINT "horarios_veterinario_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "horarios_veterinario" ADD CONSTRAINT "horarios_veterinario_veterinario_id_fkey" FOREIGN KEY ("veterinario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Restricciones que Prisma no expresa (no las crea `db push`; ver tests/db/horarios.restricciones.db.test.js). Una por línea.
-- Un bloque es de la semana tipo (dia_semana) O de una fecha concreta (fecha), nunca de ambas.
ALTER TABLE "horarios_veterinario" ADD CONSTRAINT "horarios_veterinario_dia_o_fecha" CHECK (("dia_semana" IS NOT NULL AND "fecha" IS NULL) OR ("dia_semana" IS NULL AND "fecha" IS NOT NULL));
ALTER TABLE "horarios_veterinario" ADD CONSTRAINT "horarios_veterinario_dia_valido" CHECK ("dia_semana" IS NULL OR "dia_semana" BETWEEN 0 AND 6);
-- «Libre» (día sin atención) solo existe en una fecha y no lleva horas; un bloque normal exige 0 <= inicio < fin <= 1440.
ALTER TABLE "horarios_veterinario" ADD CONSTRAINT "horarios_veterinario_libre_o_bloque" CHECK (("libre" AND "fecha" IS NOT NULL AND "inicio_min" IS NULL AND "fin_min" IS NULL) OR (NOT "libre" AND "inicio_min" IS NOT NULL AND "fin_min" IS NOT NULL AND "inicio_min" >= 0 AND "fin_min" <= 1440 AND "fin_min" > "inicio_min"));
