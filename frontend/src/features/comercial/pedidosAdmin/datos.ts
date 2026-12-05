// Datos de ejemplo de A6 Pedidos y A6b Ficha del pedido: se ven solo SIN backend (VITE_API_URL vacío). Con backend, A6 y
// A6b usan pedidosAdminApi.ts. Mismo formato que la API: el avance va por actividades (sin etapas fijas · decisiones P).
import type { FilaPedido } from './pedidosAdminApi';

type Aviso = [string, 'danger' | 'warn' | 'info'];
const P = (fase: FilaPedido['fase'], codigo: string, descripcion: string, cliente: string, estado: string, avance: [number, number, string | null],
  desde: string, dias: number, traslado: 'Entrega' | 'Retiro', conMueble: boolean, avisos: Aviso[] = [], saldo = 0): FilaPedido => ({
  fase, codigo, descripcion, cliente, solicitud: null, estado, tipo: { conMueble, delivery: traslado === 'Entrega' }, traslado,
  avance: { hechas: avance[0], total: avance[1], actual: avance[2] }, etapa: { desde, dias, largo: dias > 14 && (estado === 'Listo para producir' || estado === 'En producción') }, saldo, total: 0, recojo: null,
  avisos: avisos.map(([texto, tono]) => ({ texto, tono })),
});

export const PEDIDOS: FilaPedido[] = [
  P(0, 'PED-0080', 'Banqueta', 'Daniel Cruz', 'Listo para producir', [0, 5, null], '2026-09-27', 16, 'Entrega', true, [['Lleva 16 días listo sin empezar', 'warn']]),
  P(0, 'PED-0082', '6 × Silla de comedor', 'Priya Shah', 'Esperando material', [0, 6, null], '2026-10-10', 3, 'Retiro', true, [['Falta material para empezar', 'info']]),
  P(0, 'PED-0084', 'Puff a juego', 'Hotel Willow', 'Esperando material', [0, 5, null], '2026-10-09', 4, 'Entrega', false, [['Fabricación a medida: falta el material', 'info']]),
  P(0, 'PED-0085', 'Cabecera', 'Grace Lin', 'Esperando mueble', [0, 4, null], '2026-10-12', 1, 'Entrega', true, [['Falta agendar el recojo', 'warn']]),
  P(1, 'PED-0081', 'Sofá + 3 cojines', 'J. Ortega', 'En producción', [6, 8, 'Tapizar brazos, respaldo y asiento'], '2026-10-07', 6, 'Entrega', true),
  P(1, 'PED-0076', 'Sofá de 3 cuerpos', 'Laura Méndez', 'En producción', [3, 6, 'Coser cojines, vivos y cremalleras'], '2026-10-12', 1, 'Entrega', true),
  P(1, 'PED-0077', 'Sillón Berger', 'Robert King', 'En pausa', [1, 6, 'Revisión del mueble al recibirlo'], '2026-10-11', 2, 'Retiro', true, [['En pausa', 'warn']]),
  P(2, 'PED-0079', 'Mesa de centro tapizada', 'Emily Stone', 'Terminado', [5, 5, null], '2026-10-05', 8, 'Entrega', true, [['Terminado hace 8 días sin salida', 'warn']]),
  P(2, 'PED-0078', 'Silla de escritorio', 'Daniel Cruz', 'Listo para retiro', [4, 4, null], '2026-10-13', 0, 'Retiro', true),
  P(3, 'PED-0072', 'Cabecera', 'Hotel Willow', 'Entregado', [4, 4, null], '2026-10-05', 8, 'Entrega', true, [['Debe $380', 'warn']], 380),
];

export const FASES = [
  { titulo: 'Por empezar', detalle: 'Esperan mueble o material, o están listos para el taller', color: '#38BDF8' },
  { titulo: 'En el taller', detalle: 'El equipo marca el avance desde su celular', color: 'var(--primary)' },
  { titulo: 'Para despacho', detalle: 'Terminados: salida programada o retiro en el taller', color: 'var(--warning-500)' },
  { titulo: 'Entregados con saldo', detalle: 'Pasan al Historial cuando terminan de pagar', color: 'var(--success-500)' },
];

/** A6b · ficha de ejemplo (PED-0076). */
export const FICHA = {
  fechaHoy: 'mar 13 oct',
  telefono: '(973) 555-0142',
  direccion: '48 Park St, Montclair',
  traslado: 'delivery ida y vuelta',
  saldoCliente: '$684',
  pedidosAbiertos: 1,
  etapaCiclo: 'En producción',
  fechasCiclo: ['2 oct', '6–8 oct', '8 oct', 'desde 12 oct'],
  cancelacion: {
    lineas: [['Horas trabajadas · 5.8 h × $15', '$87'], ['Tela comprada (Lino Navy 204 · 14 yd)', '$238'], ['Espuma usada · 7 planchas', '$168'], ['Transporte hecho (recojo)', '$45']],
    cargo: '$538', adelanto: '$456', acordado: '456.00',
  },
  versiones: [
    { codigo: 'V1 · COT-0076', detalle: 'Publicada 6 oct · aceptada 6 oct por la web', total: '$1,140', estado: 'Aceptada' },
  ],
  precios: { sugerido: '$1,268', propuesto: '$1,050', transporte: '$90' },
  pagos: { total: '$1,140', pagado: '$456', saldo: '$684' },
  movPagos: [
    { cuando: '7 oct 09:10', texto: 'Adelanto 40 % · Zelle · comprobante subido por la clienta', estado: 'Confirmado' },
    { cuando: 'al entregar', texto: 'Saldo · se cobra en la entrega', estado: 'Pendiente' },
  ],
  produccion: {
    tela: 'Tela del cliente · Lino Navy 204 · 14 yd', telaEstado: 'Pedida mié 7 · Llegó jue 8 ✓',
    actividades: '3 de 6', avance: 60, horas: '5.8 h / 14 h',
    movimientos: [
      { cuando: 'lun 12, 08:40', texto: 'Carlos retiró 6 planchas de espuma', marca: 'plan' },
      { cuando: 'hoy 10:05', texto: 'Carlos retiró 1 plancha más', marca: 'Consumo adicional' },
    ],
  },
  despacho: [
    { cuando: 'jue 8 oct', texto: 'Recojo a domicilio · 9 piezas · 4 fotos · conductor', estado: 'Realizada' },
    { cuando: 'por definir', texto: 'Entrega en salida grupal cuando esté terminado', estado: 'Pendiente' },
  ],
  actividad: [
    { cuando: 'hoy 10:05', texto: 'Carlos (producción) registró consumo adicional: +1 plancha de espuma', chip: 'Aviso', tono: 'warning' as const },
    { cuando: 'lun 12 · 08:40', texto: 'Estado: Listo para producir → En producción · Carlos inició la orden', chip: 'En producción' },
    { cuando: 'jue 8 · 11:31', texto: 'Sistema: mueble y materiales completos → Listo para producir · la orden aparece en el celular del taller', chip: 'Automático', tono: 'info' as const },
    { cuando: 'jue 8 · 11:30', texto: 'Luis (conductor) registró el recojo: 9 piezas y 4 fotos', chip: 'Realizada' },
    { cuando: 'mié 7 · 09:20', texto: 'Administrador confirmó el adelanto de $456 · se generó PED-0076 con fecha para terminar mié 21 oct, materiales reservados y orden de trabajo', chip: 'Confirmado' },
    { cuando: 'mar 6 · 11:20', texto: 'Laura Méndez aceptó la cotización COT-0076 en la web', chip: 'Aceptada' },
  ],
};
