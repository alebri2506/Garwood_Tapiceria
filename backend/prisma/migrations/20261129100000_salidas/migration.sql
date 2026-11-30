-- A13 Salidas (decisiones AC): recorridos del camión de un solo día con los pedidos terminados con delivery.
ALTER TABLE "pedido" ADD COLUMN "prioridad_entrega" VARCHAR(30);
ALTER TABLE "pedido" ADD CONSTRAINT "pedido_prioridad_entrega_check"
  CHECK ("prioridad_entrega" IS NULL OR "prioridad_entrega" IN ('Pidió otra fecha', 'No se pudo entregar', 'Salida cancelada', 'Quitado de una salida'));

CREATE TABLE "salida" (
  "id" SERIAL PRIMARY KEY,
  "codigo" VARCHAR(12) NOT NULL,
  "fecha" DATE NOT NULL,
  "horario" VARCHAR(6) NOT NULL,
  "conductor_id" INTEGER NOT NULL,
  "estado" VARCHAR(12) NOT NULL DEFAULT 'Programada',
  "creado_por" INTEGER NOT NULL,
  "fecha_creacion" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "iniciada_en" TIMESTAMPTZ,
  "cerrada_en" TIMESTAMPTZ,
  CONSTRAINT "salida_check" CHECK ("horario" IN ('manana', 'tarde') AND "estado" IN ('Programada', 'En ruta', 'Cerrada', 'Cancelada'))
);
CREATE UNIQUE INDEX "salida_codigo_key" ON "salida"("codigo");
CREATE INDEX "salida_fecha_estado_idx" ON "salida"("fecha", "estado");
ALTER TABLE "salida" ADD CONSTRAINT "salida_conductor_id_fkey" FOREIGN KEY ("conductor_id") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salida" ADD CONSTRAINT "salida_creado_por_fkey" FOREIGN KEY ("creado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "salida_pedido" (
  "id" SERIAL PRIMARY KEY,
  "salida_id" INTEGER NOT NULL,
  "pedido_id" INTEGER NOT NULL,
  "orden" INTEGER NOT NULL,
  "estado" VARCHAR(15) NOT NULL DEFAULT 'Asignado',
  "motivo" VARCHAR(30),
  "fecha" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "salida_pedido_check" CHECK ("orden" > 0 AND "estado" IN ('Asignado', 'Quitado', 'Entregado', 'No entregado'))
);
CREATE INDEX "salida_pedido_pedido_id_estado_idx" ON "salida_pedido"("pedido_id", "estado");
CREATE INDEX "salida_pedido_salida_id_idx" ON "salida_pedido"("salida_id");
-- Un pedido está asignado a lo más a una salida a la vez.
CREATE UNIQUE INDEX "salida_pedido_un_asignado" ON "salida_pedido"("pedido_id") WHERE "estado" = 'Asignado';
ALTER TABLE "salida_pedido" ADD CONSTRAINT "salida_pedido_salida_id_fkey" FOREIGN KEY ("salida_id") REFERENCES "salida"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "salida_pedido" ADD CONSTRAINT "salida_pedido_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
