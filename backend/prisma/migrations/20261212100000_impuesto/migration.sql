-- Impuesto a las ventas de NJ (decisiones BA): se calcula una vez sobre el total de la cotización (servicio +
-- transporte) y se suma aparte. Se congela con la cotización: el porcentaje y el monto quedan guardados.
ALTER TABLE "cotizacion" ADD COLUMN "impuesto_pct" DECIMAL(6,3) NOT NULL DEFAULT 0;
ALTER TABLE "cotizacion" ADD COLUMN "impuesto" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- El porcentaje vive en Parámetros (RG-04). El seed completa la etiqueta y la ayuda; aquí solo se asegura que exista.
INSERT INTO "parametro" ("clave", "valor", "unidad", "descripcion", "tipo", "etiqueta", "grupo", "minimo", "maximo", "ayuda", "orden")
VALUES ('impuesto.venta_pct', '6.625', '%', 'Impuesto que se suma al total de la cotización: servicio y transporte (decisiones BA)', 'porcentaje',
        'Impuesto a las ventas (sales tax)', 'Cotización y pagos', 0, 20,
        'New Jersey: 6.625 %. Se suma aparte en cada cotización nueva; las ya publicadas no cambian.', 100)
ON CONFLICT ("clave") DO NOTHING;
