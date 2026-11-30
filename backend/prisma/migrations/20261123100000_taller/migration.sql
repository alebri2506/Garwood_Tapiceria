-- Taller · app de Producción (T1–T3 · CU-A06, A07 · decisiones R, 23/11).

-- 1) La orden de trabajo guarda cuándo empezó y terminó el taller.
ALTER TABLE "orden_trabajo" ADD COLUMN "fecha_inicio" TIMESTAMPTZ, ADD COLUMN "fecha_fin" TIMESTAMPTZ;

-- 2) Horas reales de cada actividad (obligatorias al marcarla hecha): cotizado vs ejecutado.
ALTER TABLE "ot_actividad" ADD COLUMN "horas_reales" DECIMAL(6, 2);
ALTER TABLE "ot_actividad" ADD CONSTRAINT "ot_actividad_horas_check" CHECK ("horas_reales" IS NULL OR "horas_reales" > 0);

-- 3) Cada pausa: por qué, quién la pausó y la reanudó, desde y hasta (cuánto estuvo detenida).
CREATE TABLE "pausa_ot" (
  "id" SERIAL PRIMARY KEY,
  "ot_id" INTEGER NOT NULL REFERENCES "orden_trabajo"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "motivo" VARCHAR(40) NOT NULL,
  "detalle" VARCHAR(200),
  "pausada_por" INTEGER NOT NULL REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "desde" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "reanudada_por" INTEGER REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "hasta" TIMESTAMPTZ
);
CREATE INDEX "pausa_ot_ot_id_idx" ON "pausa_ot"("ot_id");

-- 4) Mermas del pedido (CU-A07): retazo útil o pérdida con su causa, de tela del pedido o de material de stock.
--    No son consumo adicional. Un retazo de stock vuelve al almacén (su entrada queda en movimiento_inventario).
CREATE TABLE "merma_pedido" (
  "id" SERIAL PRIMARY KEY,
  "pedido_id" INTEGER NOT NULL REFERENCES "pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "material_id" INTEGER NOT NULL REFERENCES "material"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "tipo" VARCHAR(10) NOT NULL,
  "causa" VARCHAR(40),
  "cantidad" DECIMAL(10, 2) NOT NULL,
  "usuario_id" INTEGER NOT NULL REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "fecha" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "merma_pedido_check" CHECK ("tipo" IN ('retazo', 'perdida') AND "cantidad" > 0)
);
CREATE INDEX "merma_pedido_pedido_id_idx" ON "merma_pedido"("pedido_id");

-- 5) Fotos del pedido: las finales del taller (T3, al menos 1). La recepción (A18) usará la misma tabla.
CREATE TABLE "foto_pedido" (
  "id" SERIAL PRIMARY KEY,
  "pedido_id" INTEGER NOT NULL REFERENCES "pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "tipo" VARCHAR(12) NOT NULL,
  "ruta" VARCHAR(200) NOT NULL,
  "mime" VARCHAR(60) NOT NULL,
  "usuario_id" INTEGER NOT NULL REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "fecha" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "foto_pedido_tipo_check" CHECK ("tipo" IN ('final', 'recepcion'))
);
CREATE INDEX "foto_pedido_pedido_id_idx" ON "foto_pedido"("pedido_id");
