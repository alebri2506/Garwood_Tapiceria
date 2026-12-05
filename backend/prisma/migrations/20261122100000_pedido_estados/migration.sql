-- Pedidos · máquina de estados (decisiones P, 22/11 · RG-02, RG-09).
-- 1) Historial de estados del pedido: cada cambio con quién, cuándo y por qué. `usuario_id` vacío = lo hizo el sistema.
CREATE TABLE "historial_estado_pedido" (
  "id" SERIAL PRIMARY KEY,
  "pedido_id" INTEGER NOT NULL REFERENCES "pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "estado_anterior" VARCHAR(30),
  "estado_nuevo" VARCHAR(30) NOT NULL,
  "motivo" VARCHAR(200),
  "usuario_id" INTEGER REFERENCES "usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "fecha" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "historial_estado_pedido_pedido_id_fecha_idx" ON "historial_estado_pedido"("pedido_id", "fecha");

-- 2) Cuándo llegó el mueble del cliente al taller (recojo hecho o lo trajo él). Vacío: todavía no llega.
ALTER TABLE "pedido" ADD COLUMN "fecha_recepcion" TIMESTAMPTZ;

-- 3) Fecha para terminar de los pedidos que no la tenían: el día en que nacieron (en New York) + el plazo estándar
--    (parámetro pedido.plazo_dias; 14 si todavía no existe).
UPDATE "pedido"
SET "fecha_compromiso" = ("fecha_creacion" AT TIME ZONE 'America/New_York')::date
  + COALESCE((SELECT "valor"::int FROM "parametro" WHERE "clave" = 'pedido.plazo_dias'), 14)
WHERE "fecha_compromiso" IS NULL;

-- 4) Fabricación a medida: si TODOS sus muebles son fabricación, no hay mueble del cliente que traer. Los que nacieron
--    «Esperando mueble» pasan a «Esperando material» (queda en el historial como cambio del sistema).
WITH solo_fabricacion AS (
  SELECT p."id" FROM "pedido" p
  WHERE p."estado" = 'Esperando mueble'
    AND NOT EXISTS (SELECT 1 FROM "solicitud_mueble" m WHERE m."solicitud_id" = p."solicitud_id" AND m."servicio" <> 'fabricacion')
), cambiados AS (
  UPDATE "pedido" SET "estado" = 'Esperando material' WHERE "id" IN (SELECT "id" FROM solo_fabricacion) RETURNING "id"
)
INSERT INTO "historial_estado_pedido" ("pedido_id", "estado_anterior", "estado_nuevo", "motivo")
SELECT "id", 'Esperando mueble', 'Esperando material', 'Fabricación a medida: no hay mueble del cliente que traer' FROM cambiados;
