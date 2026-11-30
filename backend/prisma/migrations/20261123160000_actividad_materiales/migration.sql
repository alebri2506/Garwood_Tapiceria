-- Taller · los materiales de cada actividad (decisiones R.13): se registran al hacerla, no solo al final.

-- 1) Lo planificado sale de la cotización congelada; «cantidad» es lo que registró el taller (NULL = falta registrar;
--    0 = no se usó, con motivo). El retiro del estante queda, como siempre, en movimiento_inventario.
CREATE TABLE "ot_actividad_material" (
  "id" SERIAL PRIMARY KEY,
  "actividad_id" INTEGER NOT NULL REFERENCES "ot_actividad"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "material_id" INTEGER NOT NULL REFERENCES "material"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "plan" DECIMAL(10, 2) NOT NULL,
  "cantidad" DECIMAL(10, 2),
  "motivo" VARCHAR(160),
  "registrado_por" INTEGER REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "fecha" TIMESTAMPTZ,
  CONSTRAINT "ot_actividad_material_key" UNIQUE ("actividad_id", "material_id"),
  CONSTRAINT "ot_actividad_material_check" CHECK ("plan" > 0 AND ("cantidad" IS NULL OR "cantidad" >= 0) AND ("cantidad" IS DISTINCT FROM 0 OR "motivo" IS NOT NULL))
);
CREATE INDEX "ot_actividad_material_material_id_idx" ON "ot_actividad_material"("material_id");

-- 2) Las órdenes que todavía no terminan reciben los suyos. Las actividades de la OT están en el orden de la cotización
--    (mueble por mueble · 20261122140000_orden_trabajo). Las terminadas no se tocan.
INSERT INTO "ot_actividad_material" ("actividad_id", "material_id", "plan")
SELECT oa."id", cmat."material_id", ROUND(SUM(cmat."cantidad" * a."muebles"), 2)
FROM (
  SELECT o."id" AS "ot_id", ca."id" AS "ca_id", ca."nombre", sm."cantidad" AS "muebles",
    ROW_NUMBER() OVER (PARTITION BY o."id" ORDER BY sm."orden", ca."orden") AS "orden"
  FROM "orden_trabajo" o
  JOIN "pedido" p ON p."id" = o."pedido_id"
  JOIN "cotizacion_mueble" cm ON cm."cotizacion_id" = p."cotizacion_id"
  JOIN "solicitud_mueble" sm ON sm."id" = cm."solicitud_mueble_id"
  JOIN "cotizacion_actividad" ca ON ca."mueble_id" = cm."id"
  WHERE o."estado" IN ('Emitida', 'En proceso', 'Pausada')
) a
JOIN "ot_actividad" oa ON oa."ot_id" = a."ot_id" AND oa."orden" = a."orden" AND oa."nombre" = a."nombre"
JOIN "cotizacion_material" cmat ON cmat."actividad_id" = a."ca_id"
JOIN "material" m ON m."id" = cmat."material_id" AND m."categoria" <> 'tela'
GROUP BY oa."id", cmat."material_id"
HAVING ROUND(SUM(cmat."cantidad" * a."muebles"), 2) > 0;
