// Datos de ejemplo del A1 Panel de hoy y de A21 Estadísticas para el modo sin backend (los del prototipo GARWEB,
// al martes 13 de octubre de 2026, 4:20 p. m.). Tienen la misma forma que la respuesta de la API.
import type { Estadisticas, PanelHoy } from './panelApi';

const LAURA = 'Laura Méndez';

export const panelDeEjemplo = (): PanelHoy => ({
  ahora: { fecha: '2026-10-13', hora: '16:20' },
  dia: {
    citas: { total: 5, atendidas: 3, proxima: '16:30' },
    recojos: { total: 2, hechos: 0, vencidos: 2 },
    entregas: { total: 3, hechas: 2, fallidas: 0 },
    cobrado: { monto: 1340, pagos: 5, pasarela: 1060 },
    solicitudes: { nuevasHoy: 4, sinResponder: 6, masAntigua: '2026-10-12T14:15:00.000Z' },
  },
  agenda: [
    { hora: '09:30', tipo: 'local', estado: 'Atendida', solicitud: 'SOL-0138', cliente: 'Mark Ellison', muebles: ['Sillón'], direccion: null, reprogramaciones: 0 },
    { hora: '11:00', tipo: 'local', estado: 'Atendida', solicitud: 'SOL-0139', cliente: 'Priya Shah', muebles: ['6 × Silla de comedor'], direccion: null, reprogramaciones: 0 },
    { hora: '14:00', tipo: 'local', estado: 'Atendida', solicitud: 'SOL-0141', cliente: LAURA, muebles: ['Sofá de 3 cuerpos'], direccion: null, reprogramaciones: 0 },
    { hora: '16:30', tipo: 'local', estado: 'Programada', solicitud: 'SOL-0143', cliente: 'Tom Becker', muebles: ['Cabecera'], direccion: null, reprogramaciones: 2 },
    { hora: '17:30', tipo: 'domicilio', estado: 'Programada', solicitud: 'SOL-0144', cliente: 'Linda Park', muebles: ['Sofá seccional (en L)'], direccion: '48 Elm St, Montclair', reprogramaciones: 0 },
  ],
  salidas: [{
    codigo: 'SAL-0012', horario: 'manana', estado: 'En ruta', conductor: 'Diego Ramos', iniciadaEn: '2026-10-13T13:05:00.000Z',
    paradas: [
      { pedido: 'PED-0083', cliente: 'Ana Torres', mueble: 'Sofá de 3 cuerpos', estado: 'Entregado', hora: '10:40', incidencia: null },
      { pedido: 'PED-0084', cliente: 'Hotel Willow', mueble: '8 sillas', estado: 'Entregado', hora: '12:15', incidencia: null },
      { pedido: 'PED-0087', cliente: 'Kevin Moss', mueble: 'Sillón', estado: 'Asignado', hora: null, incidencia: null },
    ],
  }],
  recojos: [
    { pedido: 'PED-0089', cliente: 'Sarah Kim', mueble: 'Sofá de 3 cuerpos', hora: '15:00', fin: '16:00', estado: 'Programado', vencido: true },
    { pedido: 'PED-0090', cliente: 'Paul Grant', mueble: '2 sillones', hora: '15:00', fin: '16:00', estado: 'Programado', vencido: true },
  ],
  taller: {
    enTrabajo: 7,
    terminadosHoy: 2,
    atrasados: [{ pedido: 'PED-0080', mueble: 'Banqueta', estado: 'En producción', cliente: 'Bistró Lucca', prometido: '2026-10-09', dias: 4 }],
    esperandoMaterial: [{ pedido: 'PED-0086', mueble: 'Sofá', materiales: ['Velvet Navy'] }],
    sinSalida: [{ pedido: 'PED-0079', mueble: 'Mesa de centro tapizada', dias: 8 }],
  },
  material: [
    { nombre: 'Plumas (relleno)', unidad: 'kg', hay: 1, reservado: 3, libre: -2, pedidos: ['PED-0082'], llegaEl: '2026-10-14', porLlegar: 4, falta: true },
    { nombre: 'Espuma HD 2"', unidad: 'u', hay: 7, reservado: 5, libre: 2, pedidos: ['PED-0081', 'PED-0085', 'PED-0086'], llegaEl: null, porLlegar: 0, falta: false },
  ],
  porConfirmar: [
    { pedido: 'PED-0085', cliente: 'Grace Lin', monto: 280, concepto: 'adelanto', metodo: 'zelle', fecha: '2026-10-13T12:40:00.000Z' },
    { pedido: 'PED-0081', cliente: 'J. Ortega', monto: 520, concepto: 'saldo', metodo: 'cheque', fecha: '2026-10-13T15:10:00.000Z' },
  ],
});

const MARGEN_DIA = [2250, 2750, 1250, 0, 2500, 2000, 3000, 2250, 3250, 1500, 0, 1750, 1250];
const MARGEN_MES: [string, number][] = [['2025-11', 46800], ['2025-12', 52400], ['2026-01', 38900], ['2026-02', 41200], ['2026-03', 47600], ['2026-04', 50250], ['2026-05', 53800], ['2026-06', 49100], ['2026-07', 44300], ['2026-08', 47900], ['2026-09', 51750], ['2026-10', 23750]];

export const estadisticasDeEjemplo = (): Estadisticas => ({
  hoy: '2026-10-13',
  periodos: {
    actual: { desde: '2026-10-01', hasta: '2026-10-13' },
    mesAnterior: { desde: '2026-09-01', hasta: '2026-09-13' },
    anioPasado: { desde: '2025-10-01', hasta: '2025-10-13' },
  },
  resumen: {
    actual: { cobrado: 63900, adelantos: 21500, saldos: 42400, ventas: 99, ventaPromedio: 640, aceptacion: 82, margen: 23750, entregados: 95, materialUsado: 18380, materialCotizado: 18000 },
    mesAnterior: { cobrado: 58600, adelantos: 19800, saldos: 38800, ventas: 91, ventaPromedio: 615, aceptacion: 80, margen: 21900, entregados: 88, materialUsado: 17100, materialCotizado: 17000 },
    anioPasado: { cobrado: 52100, adelantos: 17600, saldos: 34500, ventas: 84, ventaPromedio: 590, aceptacion: 78, margen: 19400, entregados: 80, materialUsado: 15900, materialCotizado: 15700 },
  },
  sinRespuesta: { cantidad: 11, monto: 7040, venceEnDias: 5 },
  formasPago: {
    total: 63900,
    formas: [
      { clave: 'tarjeta_pasarela', nombre: 'Tarjeta (pasarela)', monto: 24282, pct: 38, pctAntes: 35 },
      { clave: 'zelle', nombre: 'Zelle', monto: 17253, pct: 27, pctAntes: 29 },
      { clave: 'cheque', nombre: 'Cheque', monto: 8307, pct: 13, pctAntes: 14 },
      { clave: 'ach_pasarela', nombre: 'Cuenta bancaria · ACH (pasarela)', monto: 7668, pct: 12, pctAntes: 10 },
      { clave: 'efectivo', nombre: 'Efectivo', monto: 6390, pct: 10, pctAntes: 12 },
    ],
  },
  porMueble: [{ nombre: 'Sillas de comedor', n: 31 }, { nombre: 'Sofás', n: 22 }, { nombre: 'Sillones', n: 18 }, { nombre: 'Cabeceras', n: 11 }, { nombre: 'Banquetas de restaurante', n: 9 }, { nombre: 'Otros (otomán, bancos, cojines)', n: 8 }],
  porServicio: [{ nombre: 'Retapizado completo', n: 46 }, { nombre: 'Retapizado + cambio de espuma', n: 24 }, { nombre: 'Solo cambio de espuma', n: 12 }, { nombre: 'Fabricación a medida', n: 10 }, { nombre: 'Reparación de estructura', n: 8 }],
  telas: [{ nombre: 'Velvet Navy', yardas: 64 }, { nombre: 'Lino natural', yardas: 48 }, { nombre: 'Cuero sintético negro', yardas: 41 }, { nombre: 'Chenille gris', yardas: 33 }],
  serieDia: MARGEN_DIA.map((margen, i) => ({ fecha: `2026-10-${String(i + 1).padStart(2, '0')}`, margen, entregados: margen / 250 })),
  serieMeses: MARGEN_MES.map(([mes, margen]) => ({ mes, margen, entregados: Math.round(margen / 250) })),
});
