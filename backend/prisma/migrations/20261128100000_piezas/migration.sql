-- Decisiones V: piezas típicas por tipo de mueble (Plantillas) y piezas registradas de cada pedido (recojo y recepción).
CREATE TABLE "tipo_mueble_pieza" (
  "id" SERIAL PRIMARY KEY,
  "tipo_mueble_id" INTEGER NOT NULL,
  "nombre" VARCHAR(60) NOT NULL,
  "cantidad" INTEGER NOT NULL,
  "orden" INTEGER NOT NULL,
  "activo" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "tipo_mueble_pieza_cantidad_check" CHECK ("cantidad" > 0)
);
CREATE INDEX "tipo_mueble_pieza_tipo_mueble_id_idx" ON "tipo_mueble_pieza"("tipo_mueble_id");
ALTER TABLE "tipo_mueble_pieza" ADD CONSTRAINT "tipo_mueble_pieza_tipo_mueble_id_fkey" FOREIGN KEY ("tipo_mueble_id") REFERENCES "tipo_mueble"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "pedido_pieza" (
  "id" SERIAL PRIMARY KEY,
  "pedido_id" INTEGER NOT NULL,
  "momento" VARCHAR(12) NOT NULL,
  "nombre" VARCHAR(60) NOT NULL,
  "cantidad" INTEGER NOT NULL,
  "agregada" BOOLEAN NOT NULL DEFAULT false,
  "registrado_por" INTEGER NOT NULL,
  "fecha" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "pedido_pieza_check" CHECK ("cantidad" > 0 AND "momento" IN ('recojo', 'recepcion'))
);
CREATE INDEX "pedido_pieza_pedido_id_momento_idx" ON "pedido_pieza"("pedido_id", "momento");
ALTER TABLE "pedido_pieza" ADD CONSTRAINT "pedido_pieza_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "pedido_pieza" ADD CONSTRAINT "pedido_pieza_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
