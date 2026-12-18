-- DropForeignKey
ALTER TABLE "Pedido" DROP CONSTRAINT "Pedido_pagoId_fkey";

-- DropIndex
DROP INDEX "Pedido_pagoId_key";

-- AlterTable
ALTER TABLE "Cliente" ADD COLUMN     "direccionMapa" TEXT,
ADD COLUMN     "latitud" DOUBLE PRECISION,
ADD COLUMN     "longitud" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Empleado" ADD COLUMN     "pagoDiario" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Gasto" ADD COLUMN     "empleadoId" INTEGER;

-- AlterTable
ALTER TABLE "PagoPlanilla" ADD COLUMN     "dias" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "montoDias" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "RegistroPago" ADD COLUMN     "pedidoId" INTEGER;

-- Un pedido pasa a tener varios pagos: se conserva el enlace existente antes de quitar la columna
UPDATE "RegistroPago" r SET "pedidoId" = p."id" FROM "Pedido" p WHERE p."pagoId" = r."id";
ALTER TABLE "Pedido" DROP COLUMN "pagoId";

-- CreateTable
CREATE TABLE "CorreccionPedido" (
    "id" SERIAL NOT NULL,
    "pedidoId" INTEGER NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuarioNombre" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "cambios" TEXT NOT NULL,

    CONSTRAINT "CorreccionPedido_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asistencia" (
    "id" SERIAL NOT NULL,
    "empleadoId" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "trabajo" BOOLEAN NOT NULL,
    "nota" TEXT,
    "marcadoPor" TEXT,
    "marcadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Asistencia_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CorreccionPedido_pedidoId_idx" ON "CorreccionPedido"("pedidoId");

-- CreateIndex
CREATE INDEX "Asistencia_fecha_idx" ON "Asistencia"("fecha");

-- CreateIndex
CREATE UNIQUE INDEX "Asistencia_empleadoId_fecha_key" ON "Asistencia"("empleadoId", "fecha");

-- CreateIndex
CREATE INDEX "RegistroPago_pedidoId_idx" ON "RegistroPago"("pedidoId");

-- CreateIndex
CREATE INDEX "RegistroPago_fechaHora_idx" ON "RegistroPago"("fechaHora");

-- AddForeignKey
ALTER TABLE "CorreccionPedido" ADD CONSTRAINT "CorreccionPedido_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "Pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gasto" ADD CONSTRAINT "Gasto_empleadoId_fkey" FOREIGN KEY ("empleadoId") REFERENCES "Empleado"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asistencia" ADD CONSTRAINT "Asistencia_empleadoId_fkey" FOREIGN KEY ("empleadoId") REFERENCES "Empleado"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegistroPago" ADD CONSTRAINT "RegistroPago_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "Pedido"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Operarios y repartidores pasan a cobrar S/ 40 por día trabajado (antes: producción y básico)
UPDATE "Empleado"
SET "pagoDiario" = 40, "sueldoBase" = 0, "tarifaLavado" = 0, "tarifaEntrega" = 0, "tarifaPlanta" = 0
WHERE "cargo" IN ('OPERARIO', 'REPARTIDOR');

-- Asistencia de los días anteriores: se considera trabajado todo día con entregas o lavados a su nombre.
-- Las fechas se guardan en UTC; se restan 5 horas para obtener el día en Perú.
INSERT INTO "Asistencia" ("empleadoId", "fecha", "trabajo", "marcadoPor")
SELECT DISTINCT x."empleadoId", x."dia", true, 'Sistema (según entregas y lavados)'
FROM (
  SELECT "repartidorId" AS "empleadoId", ("fechaCompletado" - INTERVAL '5 hours')::date AS "dia"
  FROM "Pedido" WHERE "estado" = 'COMPLETADO' AND "repartidorId" IS NOT NULL AND "fechaCompletado" IS NOT NULL
  UNION
  SELECT "empleadoId", ("fecha" - INTERVAL '5 hours')::date
  FROM "MovimientoInventario" WHERE "tipo" = 'LAVADO' AND "empleadoId" IS NOT NULL
) x
JOIN "Empleado" e ON e."id" = x."empleadoId"
WHERE e."cargo" IN ('OPERARIO', 'REPARTIDOR');
