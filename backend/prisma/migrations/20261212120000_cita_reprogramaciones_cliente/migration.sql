-- Reprogramaciones que el cliente hace por su cuenta en la cita en el local (decisiones BB.6): hasta este número;
-- después, el cambio lo hace el Administrador. Vive en Parámetros (RG-04). El seed completa la etiqueta, la ayuda y
-- el orden; aquí solo se asegura que exista en las bases ya creadas.
INSERT INTO "parametro" ("clave", "valor", "unidad", "descripcion", "tipo", "etiqueta", "grupo", "minimo", "maximo", "ayuda", "orden")
VALUES ('cita.reprogramaciones_cliente', '1', 'veces', 'Veces que el cliente puede reprogramar por su cuenta su cita en el local (CU-C04 · decisiones BB). Después, el cambio lo hace el Administrador.', 'entero',
        'El cliente reprograma su cita en el local hasta', 'Agenda y despacho', 0, 10,
        'Con 1, puede cambiar el turno una vez desde su cuenta; para otro cambio llama al taller. No cuenta lo que mueve el Administrador.', 0)
ON CONFLICT ("clave") DO NOTHING;
