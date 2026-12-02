-- CreateEnum
CREATE TYPE "rol" AS ENUM ('SUPER_ADMIN', 'ADMIN_CLINICA', 'VETERINARIO', 'CLIENTE');

-- CreateEnum
CREATE TYPE "estado_clinica" AS ENUM ('ACTIVA', 'SUSPENDIDA');

-- CreateEnum
CREATE TYPE "modalidad" AS ENUM ('PRESENCIAL', 'VIRTUAL');

-- CreateEnum
CREATE TYPE "estado_cita" AS ENUM ('PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO');

-- CreateTable
CREATE TABLE "clinicas" (
    "id" UUID NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "direccion" VARCHAR(255) NOT NULL,
    "telefono" VARCHAR(30),
    "latitud" DECIMAL(9,6) NOT NULL,
    "longitud" DECIMAL(9,6) NOT NULL,
    "logo_url" VARCHAR(500),
    "color_primario" VARCHAR(7) NOT NULL DEFAULT '#0F766E',
    "color_secundario" VARCHAR(7) NOT NULL DEFAULT '#F59E0B',
    "estado" "estado_clinica" NOT NULL DEFAULT 'ACTIVA',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clinicas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "servicios" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "descripcion" VARCHAR(500),
    "nombre_icono" VARCHAR(40) NOT NULL,
    "duracion_min" INTEGER NOT NULL DEFAULT 30,
    "precio" DECIMAL(10,2),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "servicios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" UUID NOT NULL,
    "clinica_id" UUID,
    "nombre" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password" VARCHAR(100) NOT NULL,
    "telefono" VARCHAR(30),
    "rol" "rol" NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mascotas" (
    "id" UUID NOT NULL,
    "usuario_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "especie" VARCHAR(40) NOT NULL,
    "raza" VARCHAR(80),
    "fecha_nacimiento" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mascotas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "citas" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "servicio_id" UUID NOT NULL,
    "veterinario_id" UUID NOT NULL,
    "mascota_id" UUID NOT NULL,
    "fecha_hora" TIMESTAMPTZ(3) NOT NULL,
    "fecha_fin" TIMESTAMPTZ(3) NOT NULL,
    "modalidad" "modalidad" NOT NULL DEFAULT 'PRESENCIAL',
    "estado" "estado_cita" NOT NULL DEFAULT 'PENDIENTE',
    "link_reunion" VARCHAR(500),
    "motivo" VARCHAR(500),
    "motivo_cancelacion" VARCHAR(500),
    "iniciada_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "citas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "historias_clinicas" (
    "id" UUID NOT NULL,
    "cita_id" UUID NOT NULL,
    "diagnostico" TEXT NOT NULL,
    "receta" TEXT,
    "observaciones" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "historias_clinicas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clinicas_slug_key" ON "clinicas"("slug");

-- CreateIndex
CREATE INDEX "clinicas_estado_latitud_longitud_idx" ON "clinicas"("estado", "latitud", "longitud");

-- CreateIndex
CREATE INDEX "servicios_clinica_id_activo_idx" ON "servicios"("clinica_id", "activo");

-- CreateIndex
CREATE UNIQUE INDEX "servicios_clinica_id_nombre_key" ON "servicios"("clinica_id", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE INDEX "usuarios_clinica_id_rol_activo_idx" ON "usuarios"("clinica_id", "rol", "activo");

-- CreateIndex
CREATE INDEX "mascotas_usuario_id_idx" ON "mascotas"("usuario_id");

-- CreateIndex
CREATE INDEX "citas_clinica_id_fecha_hora_idx" ON "citas"("clinica_id", "fecha_hora");

-- CreateIndex
CREATE INDEX "citas_veterinario_id_fecha_hora_fecha_fin_idx" ON "citas"("veterinario_id", "fecha_hora", "fecha_fin");

-- CreateIndex
CREATE INDEX "citas_mascota_id_fecha_hora_idx" ON "citas"("mascota_id", "fecha_hora");

-- CreateIndex
CREATE INDEX "citas_clinica_id_estado_idx" ON "citas"("clinica_id", "estado");

-- CreateIndex
CREATE INDEX "citas_servicio_id_idx" ON "citas"("servicio_id");

-- CreateIndex
CREATE UNIQUE INDEX "historias_clinicas_cita_id_key" ON "historias_clinicas"("cita_id");

-- AddForeignKey
ALTER TABLE "servicios" ADD CONSTRAINT "servicios_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mascotas" ADD CONSTRAINT "mascotas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citas" ADD CONSTRAINT "citas_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citas" ADD CONSTRAINT "citas_servicio_id_fkey" FOREIGN KEY ("servicio_id") REFERENCES "servicios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citas" ADD CONSTRAINT "citas_veterinario_id_fkey" FOREIGN KEY ("veterinario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "citas" ADD CONSTRAINT "citas_mascota_id_fkey" FOREIGN KEY ("mascota_id") REFERENCES "mascotas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "historias_clinicas" ADD CONSTRAINT "historias_clinicas_cita_id_fkey" FOREIGN KEY ("cita_id") REFERENCES "citas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
