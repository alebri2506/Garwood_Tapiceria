-- Decisiones T: lo que registra el conductor al hacer el recojo (D3): cuántas piezas recogió, cuándo y quién, o por qué
-- no se pudo (estado «Fallido»). Las piezas son solo el número (T.3).
ALTER TABLE "recojo"
  ADD COLUMN "piezas" INTEGER,
  ADD COLUMN "realizado_en" TIMESTAMPTZ,
  ADD COLUMN "realizado_por" INTEGER,
  ADD COLUMN "incidencia" VARCHAR(30),
  ADD COLUMN "detalle" VARCHAR(200);

ALTER TABLE "recojo" ADD CONSTRAINT "recojo_realizado_por_fkey" FOREIGN KEY ("realizado_por") REFERENCES "usuario"("id") ON DELETE SET NULL ON UPDATE CASCADE;
