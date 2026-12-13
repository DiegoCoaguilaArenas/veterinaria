-- Invitaciones para crear cuentas de la plataforma (SUPER_ADMIN o EDITOR_CONTENIDO). Del token solo se guarda su hash.
CREATE TABLE "invitaciones" (
    "id" UUID NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "rol" "rol" NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expira_en" TIMESTAMPTZ(3) NOT NULL,
    "aceptada_en" TIMESTAMPTZ(3),
    "creada_por_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitaciones_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "invitaciones_token_hash_key" ON "invitaciones"("token_hash");
CREATE INDEX "invitaciones_email_idx" ON "invitaciones"("email");

ALTER TABLE "invitaciones" ADD CONSTRAINT "invitaciones_creada_por_id_fkey" FOREIGN KEY ("creada_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
