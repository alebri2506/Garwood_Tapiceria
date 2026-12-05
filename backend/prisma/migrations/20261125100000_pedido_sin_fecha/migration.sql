-- Pedidos sin fecha para terminar (decisiones S, 25/11). La columna pedido.fecha_compromiso se conserva con lo que tenía
-- (RG-03), pero los pedidos nuevos ya no la llenan ni se muestra. El plazo pasa a ser solo el límite del contador interno.
UPDATE "parametro"
SET "etiqueta" = 'Resaltar un pedido que lleva más de',
    "descripcion" = 'Días que un pedido puede llevar listo sin empezar, o en producción, antes de resaltarlo. Solo lo ven el Administrador y el taller',
    "ayuda" = 'El dueño indicó 1 a 2 semanas. No es una fecha límite ni se le muestra al cliente.'
WHERE "clave" = 'pedido.plazo_dias';
