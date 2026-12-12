-- Anticipación mínima de la cita en el local (decisiones BB): el cliente toma un turno con al menos estos minutos de
-- anticipación; el Administrador agenda sin ella. Vive en Parámetros (RG-04). El seed completa la etiqueta, la ayuda y
-- el orden; aquí solo se asegura que exista en las bases ya creadas.
INSERT INTO "parametro" ("clave", "valor", "unidad", "descripcion", "tipo", "etiqueta", "grupo", "minimo", "maximo", "ayuda", "orden")
VALUES ('cita.anticipacion_min', '120', 'min', 'Anticipación mínima con la que el cliente puede tomar un turno de cita en el local (CU-C03 · decisiones BB). El Administrador agenda sin esta anticipación.', 'entero',
        'El cliente pide la cita en el local con', 'Agenda y despacho', 0, 1440,
        'Con 120 min, a las 10:59 el cliente ve turnos desde la 1:00 p. m. Con 0, puede tomar cualquier turno que aún no empezó.', 0)
ON CONFLICT ("clave") DO NOTHING;
