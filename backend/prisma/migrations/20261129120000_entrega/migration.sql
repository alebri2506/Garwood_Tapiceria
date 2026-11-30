-- D4 Entrega (decisiones AD): el repartidor registra la entrega sin firma (piezas, foto y cobro) o por qué no se pudo.
ALTER TABLE "salida_pedido" ADD COLUMN "registrado_en" TIMESTAMPTZ;
ALTER TABLE "salida_pedido" ADD COLUMN "registrado_por" INTEGER;
ALTER TABLE "salida_pedido" ADD COLUMN "incidencia" VARCHAR(30);
ALTER TABLE "salida_pedido" ADD COLUMN "detalle" VARCHAR(200);
ALTER TABLE "salida_pedido" ADD CONSTRAINT "salida_pedido_incidencia_check" CHECK ("incidencia" IS NULL OR "incidencia" IN ('Cliente ausente', 'Dirección incorrecta'));

-- La foto del mueble entregado es la prueba de la entrega (no hay firma).
ALTER TABLE "foto_pedido" DROP CONSTRAINT "foto_pedido_tipo_check";
ALTER TABLE "foto_pedido" ADD CONSTRAINT "foto_pedido_tipo_check" CHECK ("tipo" IN ('final', 'recepcion', 'recojo', 'entrega'));

-- Las piezas que el cliente recibió.
ALTER TABLE "pedido_pieza" DROP CONSTRAINT "pedido_pieza_check";
ALTER TABLE "pedido_pieza" ADD CONSTRAINT "pedido_pieza_check" CHECK ("cantidad" > 0 AND "momento" IN ('recojo', 'recepcion', 'entrega'));
