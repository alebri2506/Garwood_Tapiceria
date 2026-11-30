-- Decisiones U · A18 Recepciones: piezas que llegaron y observación si el mueble no coincidía con lo cotizado.
ALTER TABLE "pedido"
  ADD COLUMN "piezas" INTEGER,
  ADD COLUMN "observacion_recepcion" VARCHAR(300);
ALTER TABLE "pedido" ADD CONSTRAINT "pedido_piezas_check" CHECK ("piezas" IS NULL OR "piezas" > 0);
