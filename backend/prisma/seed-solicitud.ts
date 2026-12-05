// Catálogo que usa la solicitud de cotización (CU-C01).
//  - Tipos de mueble y sus partes: los del diseño W2 (pendiente confirmar con el dueño cuáles son los más frecuentes).
//  - Telas: DATOS DE PRUEBA. El Administrador todavía no tiene la pantalla A15 Catálogo para cargarlas;
//    cuando exista, se reemplazan por las reales y este bloque se quita.
import type { PrismaClient } from '@prisma/client';

// tamano: tamaño de carga para el transporte (A4), según los ejemplos de las tarifas en Parámetros. Editable en A14.
export const TIPOS_MUEBLE: { codigo: string; nombre: string; partes: string[]; tamano?: 'chica' | 'grande' }[] = [
  { codigo: 's2', tamano: 'grande', nombre: 'Sofá de 2 cuerpos', partes: ['Respaldo', 'Asiento (cojines)', 'Brazo izquierdo', 'Brazo derecho', 'Base y faldón', 'Parte trasera'] },
  { codigo: 's3', tamano: 'grande', nombre: 'Sofá de 3 cuerpos', partes: ['Respaldo', 'Asiento (cojines)', 'Brazo izquierdo', 'Brazo derecho', 'Base y faldón', 'Parte trasera'] },
  { codigo: 'sL', tamano: 'grande', nombre: 'Sofá seccional (en L)', partes: ['Respaldo', 'Asiento (cojines)', 'Chaise (extensión)', 'Brazo izquierdo', 'Brazo derecho', 'Base y faldón'] },
  { codigo: 'sc', tamano: 'grande', nombre: 'Sofá cama', partes: ['Respaldo', 'Asiento (cojines)', 'Brazo izquierdo', 'Brazo derecho', 'Base y faldón', 'Parte trasera'] },
  { codigo: 'ar', nombre: 'Sillón', partes: ['Respaldo', 'Asiento', 'Brazo izquierdo', 'Brazo derecho', 'Base y faldón'] },
  { codigo: 'ch', tamano: 'chica', nombre: 'Silla de comedor', partes: ['Respaldo', 'Asiento'] },
  { codigo: 'hb', nombre: 'Cabecera de cama', partes: ['Frente', 'Bordes y ribete'] },
  { codigo: 'bed', tamano: 'grande', nombre: 'Cama tapizada', partes: ['Cabecera', 'Laterales y piecera', 'Faldón'] },
  { codigo: 'ot', tamano: 'chica', nombre: 'Otomán o puf', partes: ['Tapa (arriba)', 'Lados'] },
  { codigo: 'bn', nombre: 'Banco (bench)', partes: ['Asiento', 'Lados'] },
  { codigo: 'bq', nombre: 'Banqueta de restaurante', partes: ['Respaldo', 'Asiento', 'Base (frente)'] },
  { codigo: 'wn', tamano: 'chica', nombre: 'Cojín de ventana o asiento empotrado', partes: ['Cojín del asiento', 'Frente del cojín', 'Cojines del respaldo'] },
];

// Los parámetros de la solicitud (muebles por solicitud, franjas, agenda…) están en seed-parametros.ts.

// DATOS DE PRUEBA · telas del catálogo en línea (código TP-… = tela de prueba).
export const TELAS_PRUEBA = [
  { codigo: 'TP-204-4', nombre: 'Lino Navy 204', familia: 'Lino', pattern: '204', numeroColor: '4', colorHex: '#1E2A4A', descripcion: '100 % lino · azul marino' },
  { codigo: 'TP-110-11', nombre: 'Lino Arena 110', familia: 'Lino', pattern: '110', numeroColor: '11', colorHex: '#CDBA96', descripcion: 'Lino y algodón · arena' },
  { codigo: 'TP-318-2', nombre: 'Pana Gris 318', familia: 'Pana', pattern: '318', numeroColor: '2', colorHex: '#6B7280', descripcion: 'Pana de algodón · gris' },
  { codigo: 'TP-52-7', nombre: 'Chenille Verde 52', familia: 'Chenille', pattern: '52', numeroColor: '7', colorHex: '#3F6B4E', descripcion: 'Chenille · verde bosque' },
  { codigo: 'TP-12-1', nombre: 'Chenille Marfil 12', familia: 'Chenille', pattern: '12', numeroColor: '1', colorHex: '#E7DFCF', descripcion: 'Chenille · marfil' },
  { codigo: 'TP-640-5', nombre: 'Cuero sint. Café', familia: 'Cuero sintético', pattern: '640', numeroColor: '5', colorHex: '#6B4226', descripcion: 'Fácil de limpiar · café' },
  { codigo: 'TP-220-9', nombre: 'Terciopelo Vino', familia: 'Terciopelo', pattern: '220', numeroColor: '9', colorHex: '#6D1F3A', descripcion: 'Terciopelo · vino' },
  { codigo: 'TP-224-3', nombre: 'Terciopelo Mostaza', familia: 'Terciopelo', pattern: '224', numeroColor: '3', colorHex: '#B8860B', descripcion: 'Terciopelo · mostaza' },
  { codigo: 'TP-760-2', nombre: 'Estampado Floral', familia: 'Estampado', pattern: '760', numeroColor: '2', colorHex: '#9C6B5B', descripcion: 'Estampado · floral' },
  // Descontinuada: no aparece en el catálogo en línea (CU-C01: solo telas activas).
  { codigo: 'TP-300-8', nombre: 'Terciopelo Gris 300', familia: 'Terciopelo', pattern: '300', numeroColor: '8', colorHex: '#71717A', descripcion: 'Terciopelo · gris · descontinuada', activo: false },
];

/**
 * Piezas que viajan sueltas en cada tipo de mueble (decisiones V): lo que el conductor marca al recoger y el taller
 * confirma al recibir. Valores de un taller de tapicería residencial en EE. UU.; el Administrador los ajusta en Plantillas ›
 * «Piezas por tipo de mueble», y el conductor agrega lo que varía en cada pedido (patas desmontables, tapa de baúl…).
 */
export const PIEZAS_TIPICAS: Record<string, [string, number][]> = {
  s2: [['Estructura del sofá', 1], ['Cojín de asiento', 2], ['Cojín de respaldo', 2], ['Cojín decorativo', 2]],
  s3: [['Estructura del sofá', 1], ['Cojín de asiento', 3], ['Cojín de respaldo', 3], ['Cojín decorativo', 2]],
  sL: [['Sección con chaise', 1], ['Sección de sofá', 1], ['Cojín de asiento', 4], ['Cojín de respaldo', 4], ['Cojín decorativo', 2], ['Herraje de unión de secciones', 2]],
  sc: [['Estructura con mecanismo de cama', 1], ['Cojín de asiento', 3], ['Cojín de respaldo', 3]],
  ar: [['Estructura del sillón', 1], ['Cojín de asiento', 1], ['Cojín de respaldo', 1]],
  ch: [['Estructura de la silla', 1], ['Asiento desmontable', 1]],
  hb: [['Cabecera', 1], ['Pata o riel de montaje', 2]],
  bed: [['Cabecera', 1], ['Piecera', 1], ['Larguero lateral', 2], ['Travesaño central', 1]],
  ot: [['Otomán o puf', 1]],
  bn: [['Banco', 1]],
  bq: [['Estructura de la banqueta', 1], ['Cojín de asiento', 1], ['Respaldo acolchado', 1]],
  wn: [['Cojín de asiento', 1], ['Cojín de respaldo', 2]],
};

export async function sembrarCatalogoSolicitud(prisma: PrismaClient) {
  for (const [orden, t] of TIPOS_MUEBLE.entries()) {
    const tipo = await prisma.tipoMueble.upsert({
      where: { codigo: t.codigo },
      update: { nombre: t.nombre, orden },
      create: { codigo: t.codigo, nombre: t.nombre, orden, tamanoCarga: t.tamano ?? 'mediana' },
    });
    // Piezas típicas (decisiones V): solo si el tipo nunca tuvo lista. Si el Administrador ya la definió o la vació en
    // Plantillas, se respeta (el seed no la vuelve a escribir).
    const piezas = PIEZAS_TIPICAS[t.codigo];
    if (piezas && (await prisma.tipoMueblePieza.count({ where: { tipoMuebleId: tipo.id } })) === 0) {
      await prisma.tipoMueblePieza.createMany({ data: piezas.map(([nombre, cantidad], i) => ({ tipoMuebleId: tipo.id, nombre, cantidad, orden: i + 1 })) });
    }
    for (const [i, nombre] of t.partes.entries()) {
      await prisma.tipoMuebleParte.upsert({
        where: { tipoMuebleId_orden: { tipoMuebleId: tipo.id, orden: i + 1 } },
        update: { nombre },
        create: { tipoMuebleId: tipo.id, nombre, orden: i + 1 },
      });
    }
  }
  for (const t of TELAS_PRUEBA) {
    const datos = { ...t, categoria: 'tela', unidadMedida: 'yd', activo: t.activo ?? true };
    await prisma.material.upsert({ where: { codigo: t.codigo }, update: datos, create: datos });
  }
}
