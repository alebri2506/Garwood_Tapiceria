-- Decisiones T: las fotos que toma el conductor al recoger el mueble (D3) son del pedido, tipo «recojo».
ALTER TABLE "foto_pedido" DROP CONSTRAINT "foto_pedido_tipo_check";
ALTER TABLE "foto_pedido" ADD CONSTRAINT "foto_pedido_tipo_check" CHECK ("tipo" IN ('final', 'recepcion', 'recojo'));
