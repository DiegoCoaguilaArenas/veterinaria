-- CreateEnum
CREATE TYPE "categoria_producto" AS ENUM ('ALIMENTO', 'ACCESORIO', 'HIGIENE', 'MEDICAMENTO_VENTA_LIBRE', 'OTRO');

-- CreateEnum
CREATE TYPE "estado_pedido" AS ENUM ('PENDIENTE', 'CONFIRMADO', 'LISTO', 'ENTREGADO', 'CANCELADO', 'RECHAZADO');

-- CreateEnum
CREATE TYPE "metodo_pago_pedido" AS ENUM ('EFECTIVO', 'YAPE_PLIN', 'TARJETA_EN_TIENDA');

-- CreateEnum
CREATE TYPE "estado_adopcion" AS ENUM ('DISPONIBLE', 'EN_PROCESO', 'ADOPTADA');

-- CreateEnum
CREATE TYPE "sexo_adopcion" AS ENUM ('MACHO', 'HEMBRA');

-- CreateEnum
CREATE TYPE "tamano_adopcion" AS ENUM ('PEQUENO', 'MEDIANO', 'GRANDE');

-- CreateEnum
CREATE TYPE "estado_solicitud_adopcion" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'CANCELADA');

-- CreateTable
CREATE TABLE "productos" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "descripcion" VARCHAR(1000),
    "precio" DECIMAL(10,2) NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "categoria" "categoria_producto" NOT NULL DEFAULT 'OTRO',
    "imagen_clave" VARCHAR(120),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pedidos" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "estado" "estado_pedido" NOT NULL DEFAULT 'PENDIENTE',
    "total" DECIMAL(10,2) NOT NULL,
    "metodo_pago" "metodo_pago_pedido",
    "nota_cliente" VARCHAR(500),
    "motivo_rechazo" VARCHAR(500),
    "motivo_cancelacion" VARCHAR(500),
    "leido_en" TIMESTAMPTZ(3),
    "respondido_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pedidos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pedido_items" (
    "id" UUID NOT NULL,
    "pedido_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "cantidad" INTEGER NOT NULL,
    "precio_unitario" DECIMAL(10,2) NOT NULL,
    "nombre_producto" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pedido_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mascotas_adopcion" (
    "id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "especie" VARCHAR(20) NOT NULL,
    "raza" VARCHAR(80),
    "sexo" "sexo_adopcion" NOT NULL,
    "edad_meses" INTEGER NOT NULL,
    "tamano" "tamano_adopcion" NOT NULL,
    "descripcion" VARCHAR(2000) NOT NULL,
    "estado_salud" VARCHAR(500),
    "vacunado" BOOLEAN NOT NULL DEFAULT false,
    "esterilizado" BOOLEAN NOT NULL DEFAULT false,
    "caracter" VARCHAR(500),
    "estado" "estado_adopcion" NOT NULL DEFAULT 'DISPONIBLE',
    "adoptada_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "mascotas_adopcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fotos_adopcion" (
    "id" UUID NOT NULL,
    "mascota_adopcion_id" UUID NOT NULL,
    "clave" VARCHAR(120) NOT NULL,
    "orden" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fotos_adopcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solicitudes_adopcion" (
    "id" UUID NOT NULL,
    "mascota_adopcion_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "mensaje" VARCHAR(1000) NOT NULL,
    "telefono_contacto" VARCHAR(30),
    "estado" "estado_solicitud_adopcion" NOT NULL DEFAULT 'PENDIENTE',
    "motivo_rechazo" VARCHAR(500),
    "leida_en" TIMESTAMPTZ(3),
    "respondida_en" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "solicitudes_adopcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "favoritos_clinicas" (
    "id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "clinica_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favoritos_clinicas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "productos_clinica_id_activo_categoria_idx" ON "productos"("clinica_id", "activo", "categoria");

-- CreateIndex
CREATE UNIQUE INDEX "productos_clinica_id_nombre_key" ON "productos"("clinica_id", "nombre");

-- CreateIndex
CREATE INDEX "pedidos_clinica_id_estado_created_at_idx" ON "pedidos"("clinica_id", "estado", "created_at");

-- CreateIndex
CREATE INDEX "pedidos_cliente_id_created_at_idx" ON "pedidos"("cliente_id", "created_at");

-- CreateIndex
CREATE INDEX "pedido_items_pedido_id_idx" ON "pedido_items"("pedido_id");

-- CreateIndex
CREATE INDEX "pedido_items_producto_id_idx" ON "pedido_items"("producto_id");

-- CreateIndex
CREATE INDEX "mascotas_adopcion_clinica_id_estado_idx" ON "mascotas_adopcion"("clinica_id", "estado");

-- CreateIndex
CREATE INDEX "mascotas_adopcion_estado_especie_idx" ON "mascotas_adopcion"("estado", "especie");

-- CreateIndex
CREATE INDEX "fotos_adopcion_mascota_adopcion_id_orden_idx" ON "fotos_adopcion"("mascota_adopcion_id", "orden");

-- CreateIndex
CREATE INDEX "solicitudes_adopcion_mascota_adopcion_id_estado_idx" ON "solicitudes_adopcion"("mascota_adopcion_id", "estado");

-- CreateIndex
CREATE INDEX "solicitudes_adopcion_cliente_id_created_at_idx" ON "solicitudes_adopcion"("cliente_id", "created_at");

-- CreateIndex
CREATE INDEX "favoritos_clinicas_clinica_id_idx" ON "favoritos_clinicas"("clinica_id");

-- CreateIndex
CREATE UNIQUE INDEX "favoritos_clinicas_cliente_id_clinica_id_key" ON "favoritos_clinicas"("cliente_id", "clinica_id");

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedido_items" ADD CONSTRAINT "pedido_items_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedido_items" ADD CONSTRAINT "pedido_items_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mascotas_adopcion" ADD CONSTRAINT "mascotas_adopcion_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos_adopcion" ADD CONSTRAINT "fotos_adopcion_mascota_adopcion_id_fkey" FOREIGN KEY ("mascota_adopcion_id") REFERENCES "mascotas_adopcion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_adopcion" ADD CONSTRAINT "solicitudes_adopcion_mascota_adopcion_id_fkey" FOREIGN KEY ("mascota_adopcion_id") REFERENCES "mascotas_adopcion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_adopcion" ADD CONSTRAINT "solicitudes_adopcion_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favoritos_clinicas" ADD CONSTRAINT "favoritos_clinicas_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favoritos_clinicas" ADD CONSTRAINT "favoritos_clinicas_clinica_id_fkey" FOREIGN KEY ("clinica_id") REFERENCES "clinicas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reglas que Prisma no expresa (SQL manual). `stock >= 0` es la última barrera contra vender de más.
ALTER TABLE "productos" ADD CONSTRAINT "productos_stock_no_negativo" CHECK ("stock" >= 0);
ALTER TABLE "productos" ADD CONSTRAINT "productos_precio_no_negativo" CHECK ("precio" >= 0);
ALTER TABLE "pedido_items" ADD CONSTRAINT "pedido_items_cantidad_positiva" CHECK ("cantidad" > 0);
ALTER TABLE "pedido_items" ADD CONSTRAINT "pedido_items_precio_no_negativo" CHECK ("precio_unitario" >= 0);
ALTER TABLE "mascotas_adopcion" ADD CONSTRAINT "mascotas_adopcion_edad_valida" CHECK ("edad_meses" BETWEEN 0 AND 360);
