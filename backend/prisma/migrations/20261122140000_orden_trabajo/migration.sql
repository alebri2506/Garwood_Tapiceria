-- Pedidos · etapa 2 (decisiones Q, 22/11): orden de trabajo emitida al nacer el pedido, reservas de stock y tela encargada.

-- 1) Orden de trabajo (OT): una por pedido, con las actividades de la cotización congelada. La verá el taller (T1–T3).
--    Sin responsable (varios se especializan en un mismo pedido). Nada se borra: una OT se anula.
CREATE TABLE "orden_trabajo" (
  "id" SERIAL PRIMARY KEY,
  "pedido_id" INTEGER NOT NULL UNIQUE REFERENCES "pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "codigo" VARCHAR(12) NOT NULL UNIQUE,
  "estado" VARCHAR(15) NOT NULL DEFAULT 'Emitida',
  "fecha_emision" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "orden_trabajo_estado_check" CHECK ("estado" IN ('Emitida', 'En proceso', 'Pausada', 'Terminada', 'Cerrada', 'Anulada'))
);

-- Cada actividad: para qué mueble, horas planificadas (por la cantidad del mueble) y, cuando el taller la marque, hecha.
CREATE TABLE "ot_actividad" (
  "id" SERIAL PRIMARY KEY,
  "ot_id" INTEGER NOT NULL REFERENCES "orden_trabajo"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "orden" INTEGER NOT NULL,
  "mueble" VARCHAR(120) NOT NULL,
  "nombre" VARCHAR(80) NOT NULL,
  "horas_plan" DECIMAL(6, 2) NOT NULL DEFAULT 0,
  "hecha" BOOLEAN NOT NULL DEFAULT false,
  "fecha_hecha" TIMESTAMPTZ,
  "hecha_por" INTEGER REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ot_actividad_ot_id_orden_key" UNIQUE ("ot_id", "orden")
);

-- 2) Los pedidos que ya existían reciben su OT (mismo número que el pedido: PED-0003 → OT-0003).
INSERT INTO "orden_trabajo" ("pedido_id", "codigo", "estado", "fecha_emision")
SELECT p."id", 'OT-' || SUBSTRING(p."codigo" FROM 5), CASE WHEN p."estado" = 'Cancelado' THEN 'Anulada' ELSE 'Emitida' END, p."fecha_creacion"
FROM "pedido" p
WHERE p."cotizacion_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "orden_trabajo" o WHERE o."pedido_id" = p."id");

INSERT INTO "ot_actividad" ("ot_id", "orden", "mueble", "nombre", "horas_plan")
SELECT o."id",
  ROW_NUMBER() OVER (PARTITION BY o."id" ORDER BY sm."orden", ca."orden"),
  (CASE WHEN sm."cantidad" > 1 THEN sm."cantidad" || ' × ' ELSE '' END) || tm."nombre",
  ca."nombre", ca."horas_persona" * sm."cantidad"
FROM "orden_trabajo" o
JOIN "pedido" p ON p."id" = o."pedido_id"
JOIN "cotizacion_mueble" cm ON cm."cotizacion_id" = p."cotizacion_id"
JOIN "solicitud_mueble" sm ON sm."id" = cm."solicitud_mueble_id"
JOIN "tipo_mueble" tm ON tm."id" = sm."tipo_mueble_id"
JOIN "cotizacion_actividad" ca ON ca."mueble_id" = cm."id"
WHERE NOT EXISTS (SELECT 1 FROM "ot_actividad" x WHERE x."ot_id" = o."id");

-- 3) Reservas de stock de los pedidos activos que todavía no tenían (CU-A02: la reserva baja el disponible, no el físico).
--    Cantidad = lo de cada actividad × la cantidad del mueble. La tela no se reserva: se encarga.
INSERT INTO "reserva_material" ("pedido_id", "material_id", "cantidad", "retirado", "activa", "fecha")
SELECT p."id", cmat."material_id", SUM(cmat."cantidad" * sm."cantidad"), 0, true, p."fecha_creacion"
FROM "pedido" p
JOIN "cotizacion_mueble" cm ON cm."cotizacion_id" = p."cotizacion_id"
JOIN "solicitud_mueble" sm ON sm."id" = cm."solicitud_mueble_id"
JOIN "cotizacion_actividad" ca ON ca."mueble_id" = cm."id"
JOIN "cotizacion_material" cmat ON cmat."actividad_id" = ca."id"
JOIN "material" m ON m."id" = cmat."material_id"
WHERE p."estado" NOT IN ('Entregado', 'Cerrado', 'Cancelado') AND m."categoria" <> 'tela'
  AND NOT EXISTS (SELECT 1 FROM "reserva_material" r WHERE r."pedido_id" = p."id")
GROUP BY p."id", cmat."material_id", p."fecha_creacion";

-- 4) La tela que pone el taller se encarga al proveedor «lo antes posible» (fecha necesaria = hoy): aparece en
--    Inventario › Reponer › Telas para encargar.
INSERT INTO "encargo_tela" ("pedido_id", "material_id", "cantidad", "precio", "estado", "fecha_necesaria", "fecha")
SELECT p."id", ct."material_id", SUM(ct."yardas"), MAX(ct."precio"), 'por_encargar', (now() AT TIME ZONE 'America/New_York')::date, now()
FROM "pedido" p
JOIN "cotizacion_mueble" cm ON cm."cotizacion_id" = p."cotizacion_id"
JOIN "cotizacion_tela" ct ON ct."mueble_id" = cm."id"
WHERE p."estado" NOT IN ('Entregado', 'Cerrado', 'Cancelado')
  AND NOT EXISTS (SELECT 1 FROM "encargo_tela" e WHERE e."pedido_id" = p."id")
GROUP BY p."id", ct."material_id";
