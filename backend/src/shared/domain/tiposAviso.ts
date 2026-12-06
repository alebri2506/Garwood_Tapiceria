// RG-05 y decisiones-recientes.md E.3: qué avisos al cliente llegan SIEMPRE por correo y cuáles puede apagar en W10.
// En la campana (W11) el cliente ve todos; esta clasificación solo decide el correo.
// Cada aviso al cliente debe estar en una de las dos listas: `avisoAlCliente` solo acepta estos tipos, así que un tipo
// nuevo sin clasificar no compila.

/**
 * Obligatorios: no se pueden apagar ("sin ellos el conductor podría llegar y no encontrar a nadie").
 * Cuando existan los módulos de despacho y producción se agregan aquí recojo, entrega, retiro en el taller y daño oculto.
 */
export const AVISOS_OBLIGATORIOS = [
  // Citas y visitas (incluye sus recordatorios).
  'cita_programada',
  'cita_reprogramada',
  'cita_inasistencia',
  'cita_recordatorio',
  // Respuesta dada en la cita o la visita: es la constancia de lo que aceptó (ya no se firma en la tablet · decisiones L).
  'cotizacion_aceptada',
  'pedido_generado',
  // Recojo del mueble (decisiones L).
  'recojo_programado',
  // Entrega del pedido (A13 Salidas · decisiones AC): el día y el horario de referencia, o que se reprograma.
  'entrega_programada',
  'entrega_reprogramada',
  // Su mueble está terminado (decisiones S): no hay fecha prometida, así que este aviso tiene que llegar siempre.
  'pedido_terminado',
  // Pagos (A5 · W5): un pago rechazado o anulado cambia lo que debe; tiene que enterarse.
  'pago_rechazado',
  'pago_anulado',
  // Cierre de la solicitud.
  'solicitud_vencida',
  'solicitud_descartada',
  // Seguridad de la cuenta (E.1.4 y E.4.1).
  'contrasena_cambiada',
  'correo_cambio_solicitado',
] as const;

/** Informativos: llegan por correo solo si el cliente deja encendido "Avance del pedido, cotización y pagos por correo". */
export const AVISOS_INFORMATIVOS = ['solicitud_registrada', 'fotos_recibidas', 'cotizacion_publicada', 'pago_confirmado', 'pedido_avance', 'pedido_cerrado'] as const;

export type TipoAvisoCliente = (typeof AVISOS_OBLIGATORIOS)[number] | (typeof AVISOS_INFORMATIVOS)[number];

export const esAvisoObligatorio = (tipo: string) => (AVISOS_OBLIGATORIOS as readonly string[]).includes(tipo);

/**
 * ¿Se le manda correo? Siempre que tenga correo (decisiones AA: ya no hay «Avisos por correo» en Mi perfil ni casilla al
 * registrarse; el cliente recibe todos los avisos por correo y en la campana). La columna `acepta_avisos_correo` queda
 * en la base sin uso. La lista de obligatorios e informativos se conserva como clasificación.
 */
export function correoPermitido(_tipo: TipoAvisoCliente, cliente: { email: string | null }) {
  return Boolean(cliente.email);
}
