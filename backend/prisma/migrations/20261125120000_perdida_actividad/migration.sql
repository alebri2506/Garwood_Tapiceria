-- Taller · lo perdido se anota en la actividad, como parte de lo retirado (decisiones S.8): retirado = en el mueble + perdido.
-- «cantidad» es lo que se retiró para la actividad. Las pérdidas de material ya anotadas en merma_pedido se conservan ahí;
-- desde ahora merma_pedido es solo para la tela del pedido (no está ligada a una actividad).
ALTER TABLE "ot_actividad_material"
  ADD COLUMN "perdida" DECIMAL(10, 2) NOT NULL DEFAULT 0,
  ADD COLUMN "causa" VARCHAR(40);
ALTER TABLE "ot_actividad_material" ADD CONSTRAINT "ot_actividad_material_perdida_check"
  CHECK ("perdida" >= 0 AND "perdida" <= COALESCE("cantidad", 0) AND ("perdida" = 0 OR "causa" IS NOT NULL));
