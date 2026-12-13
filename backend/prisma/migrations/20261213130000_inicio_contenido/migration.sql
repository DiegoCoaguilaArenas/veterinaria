-- Contenido del inicio: rol de editor, banners y clínicas destacadas a mano.
ALTER TYPE "rol" ADD VALUE 'EDITOR_CONTENIDO';

CREATE TABLE "banners" (
    "id" UUID NOT NULL,
    "titulo" VARCHAR(80) NOT NULL,
    "texto" VARCHAR(200),
    "etiqueta_boton" VARCHAR(30),
    "enlace" VARCHAR(255),
    "estilo" VARCHAR(12) NOT NULL DEFAULT 'PRIMARIO',
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "banners_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "banners_activo_orden_idx" ON "banners"("activo", "orden");

CREATE TABLE "clinicas_destacadas" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinicas_destacadas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "clinicas_destacadas_clinica_id_key" ON "clinicas_destacadas"("clinica_id");
CREATE INDEX "clinicas_destacadas_orden_idx" ON "clinicas_destacadas"("orden");

ALTER TABLE "clinicas_destacadas" ADD CONSTRAINT "clinicas_destacadas_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
