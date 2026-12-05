-- Decisiones T: el recojo puede quedar «Fallido» (cliente ausente o dirección incorrecta) y guarda cuántas piezas recogió.
ALTER TABLE "recojo" DROP CONSTRAINT "recojo_check";
ALTER TABLE "recojo" ADD CONSTRAINT "recojo_check" CHECK ("tipo" IN ('agendado', 'en_visita')
  AND "estado" IN ('Programado', 'Realizado', 'Fallido', 'Cancelado')
  AND "duracion_min" > 0
  AND ("tipo" <> 'agendado' OR ("fecha" IS NOT NULL AND "hora" IS NOT NULL))
  AND ("piezas" IS NULL OR "piezas" > 0)
  AND ("incidencia" IS NULL OR "incidencia" IN ('Cliente ausente', 'Dirección incorrecta')));
