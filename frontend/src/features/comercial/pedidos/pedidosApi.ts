// W6a Mis pedidos · En curso (CU-C16): los pedidos reales del cliente y cómo se presentan en la tarjeta y en la ficha.
// La API devuelve hechos (estado, recojo, pagos confirmados); aquí se decide qué ve el cliente y qué le toca hacer.
// Sin VITE_API_URL se usan los datos de ejemplo del diseño. RG-08: no llega ningún costo interno.
import { API_URL, apiFetch } from '../../../shared/api/http';
import { PEDIDOS_ANTERIORES, PEDIDOS_EN_CURSO, dolares as dolaresAnt, type Aviso, type Accion, type Etapa, type PedidoAnterior, type PedidoEnCurso } from './datos';
import { dia } from './tarjetasSolicitud';

export interface PedidoClienteDto {
  codigo: string;
  /** Generado · Esperando mueble · Esperando material · Listo para producir · En producción · En pausa · Terminado · En reparto · Listo para retiro */
  estado: string;
  descripcion: string;
  /** Dónde y en qué horario traer o retirar el mueble (decisiones AP): la dirección y el horario de atención de Parámetros. */
  taller?: { direccion: string; horario: string };
  creado: string;
  solicitud: string | null;
  cotizacion: string | null;
  traslado: 'delivery' | 'propio' | null;
  telaOpcion: string;
  /** false: fabricación a medida (no hay mueble que recoger). Puede faltar en datos antiguos. */
  conMueble?: boolean;
  /** El mueble ya llegó al taller. */
  recibido?: boolean;
  direccion: string | null;
  muebles: { tipo: string; cantidad: number; servicio: string; trabajos: { nombre: string; hecha: boolean }[]; telas: string[]; foto: string | null }[];
  /** Avance real del taller (actividades de la orden de trabajo marcadas ✓). */
  avance?: { hechas: number; total: number; actualizado: string | null };
  recojo: { tipo: 'agendado' | 'en_visita'; fecha: string | null; hora: string | null; duracionMin: number; estado: string } | null;
  /** La entrega programada en una salida (A13 · W7) y si todavía puede avisar «No estaré». */
  entrega?: { fecha: string; horario: 'manana' | 'tarde'; rango: string; enRuta: boolean; puedeAvisar: boolean; limite: string } | null;
  cuenta: { total: number; transporte: number; pagado: number; saldo: number; porConfirmar?: number; pagos: { concepto: string; metodo: string; monto: number; fecha: string }[] };
}

export const dolares = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const METODO: Record<string, string> = { tarjeta: 'Tarjeta', efectivo: 'Efectivo', zelle: 'Zelle', cheque: 'Cheque', transferencia: 'Transferencia' };
/** «hoy 10:05» o «12 oct 10:05» de un instante (cuándo marcó el taller el último trabajo). */
const momento = (iso: string) => {
  const f = new Date(iso);
  const hora = f.toLocaleTimeString('es-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  return f.toDateString() === new Date().toDateString() ? `hoy ${hora}` : `${dia(iso.slice(0, 10))} ${hora}`;
};
const hoyIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const sumarMin =(hora: string, min: number) => {
  const [h, m] = hora.split(':').map(Number) as [number, number];
  const t = h * 60 + m + min;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** En qué etapa va: 0 confirmado · 1 recojo (o lo trae) · 2 en el taller · 3 listo · 4 entrega (o retiro). */
function etapaDe(p: PedidoClienteDto, muebleEnTaller: boolean) {
  // Fabricación a medida: el primer paso es conseguir el material (no hay recojo).
  if (p.conMueble === false && (p.estado === 'Generado' || p.estado === 'Esperando material')) return 1;
  switch (p.estado) {
    case 'Generado': case 'Esperando mueble': return muebleEnTaller ? 2 : 1;
    case 'Terminado': return 3;
    // Entregado: sigue aquí mientras deba algo (decisiones AQ); al pagarlo se cierra solo y sale de «En curso».
    case 'En reparto': case 'Listo para retiro': case 'Entregado': return 4;
    default: return 2; // Esperando material · Listo para producir · En producción · En pausa
  }
}

export function pedidoEnCurso(p: PedidoClienteDto): PedidoEnCurso {
  const delivery = p.traslado === 'delivery';
  const fabricacion = p.conMueble === false;
  const r = p.recojo;
  const recogido = Boolean(p.recibido || (r && (r.tipo === 'en_visita' || r.estado === 'Realizado')));
  const etapa = etapaDe(p, recogido);
  const verCotizacion = p.solicitud ? `/cliente/cotizacion?solicitud=${p.solicitud}` : '/cliente/pedidos/solicitudes';
  const varios = p.muebles.length > 1;
  const su = varios ? 'sus muebles' : 'su mueble';
  const servicios = [...new Set(p.muebles.map((m) => m.servicio))];
  const telas = [...new Set(p.muebles.flatMap((m) => m.telas))];
  // Muebles iguales se cuentan juntos: «2 × Sofá de 3 cuerpos» (no «Sofá de 3 cuerpos, Sofá de 3 cuerpos»).
  const cuantos = new Map<string, number>();
  p.muebles.forEach((m) => cuantos.set(m.tipo, (cuantos.get(m.tipo) ?? 0) + m.cantidad));
  const titulo = p.muebles.length ? [...cuantos].map(([t, n]) => (n > 1 ? `${n} × ${t}` : t)).join(', ') : p.descripcion;
  const telaCorta = telas.length > 2 ? `${telas[0]} y ${telas.length - 1} telas más` : telas.join(', ');
  // Sin telas del taller: la trae el cliente, no lleva, o el servicio no usa tela (p. ej. solo espuma) → no se muestra.
  const tela = telas.length ? telas.join(', ') : p.telaOpcion === 'trae' ? 'La brinda usted' : p.telaOpcion === 'sin' ? 'No lleva tela' : '';
  const linea = [p.codigo, servicios.join(' + ').toLowerCase(), telaCorta || tela].filter(Boolean).join(' · ');
  // W7: la entrega programada (día y horario de referencia) y hasta cuándo puede avisar que no estará.
  const e = p.entrega;
  const entrega = e ? {
    cuando: `${new Date(`${e.fecha}T12:00:00Z`).toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}, en la ${e.horario === 'manana' ? 'mañana' : 'tarde'} (${e.rango.replace('–', ' a ')})`,
    corto: `${dia(e.fecha)} · ${e.horario === 'manana' ? 'mañana' : 'tarde'}`,
    limite: new Date(e.limite).toLocaleString('es-US', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York' }).replace(',', '').replace(/, (\d)/, ' a las $1'),
    puedeAvisar: e.puedeAvisar, enRuta: e.enRuta,
  } : null;
  const cuandoRecojo =r?.fecha && r.hora ? `${dia(r.fecha)}, de ${r.hora} a ${sumarMin(r.hora, r.duracionMin)}` : null;
  const totalTrabajos = p.muebles.reduce((a, m) => a + m.trabajos.length, 0);
  // Lo que marcó el taller; al terminar, todo cuenta como hecho.
  const hechos = etapa >= 3 ? totalTrabajos : p.muebles.reduce((a, m) => a + m.trabajos.filter((t) => t.hecha).length, 0);
  const enCurso = p.muebles.flatMap((m) => m.trabajos).find((t) => !t.hecha);

  // Qué sigue y si le toca al cliente.
  let siguiente: Aviso;
  let accion: Accion | undefined;
  if (etapa === 1 && fabricacion) {
    siguiente = { quien: 'us', icono: 'clock', texto: `Estamos consiguiendo la tela y los materiales para fabricar ${varios ? 'sus muebles' : 'su mueble'}. No hace falta recoger nada en su casa.` };
  } else if (etapa === 1 && delivery && !r) {
    siguiente = { quien: 'you', icono: 'calendar', texto: `Le toca a usted: elija el día y la hora en que pasamos por ${su}. Solo verá las horas libres del taller.` };
    accion = { texto: 'Elegir día del recojo', a: verCotizacion, tipo: 'primary' };
  } else if (etapa === 1 && delivery && r?.fecha && r.fecha < hoyIso()) {
    // El recojo ya pasó pero el taller aún no registra que recibió el mueble.
    siguiente = { quien: 'us', icono: 'truck', texto: `El recojo estaba previsto el ${cuandoRecojo}. En cuanto el taller registre que recibió ${su}, lo verá aquí. Si no pasamos, el taller lo reprograma con usted.` };
  } else if (etapa === 1 && delivery) {
    siguiente = { quien: 'us', icono: 'truck', texto: `Pasamos por ${su} el ${cuandoRecojo ?? 'día acordado'}${p.direccion ? `, en ${p.direccion}` : ''}. Le avisamos un día antes.` };
  } else if (etapa === 1) {
    siguiente = { quien: 'you', icono: 'home', texto: `Le toca a usted: traiga ${su} al taller${p.taller ? ` (${p.taller.direccion}) en el horario de atención: ${p.taller.horario}` : ' en el horario de atención'}.` };
  } else if (p.estado === 'Esperando material') {
    siguiente = { quien: 'us', icono: 'clock', texto: 'Estamos consiguiendo la tela y los materiales de su pedido. Cuando lleguen empezamos el trabajo y le avisamos aquí.' };
  } else if (p.estado === 'En pausa') {
    siguiente = { quien: 'us', icono: 'pause', texto: 'Su pedido está en pausa. El taller se comunicará con usted para explicarle el motivo.' };
  } else if (p.estado === 'Terminado' && entrega) {
    siguiente = { quien: 'us', icono: 'calendar', texto: `Lo entregamos el ${entrega.cuando}. ${entrega.puedeAvisar ? `Si no estará, avísenos hasta el ${entrega.limite}.` : 'Ya no se puede cambiar desde aquí.'}` };
  } else if (p.estado === 'Terminado') {
    siguiente = { quien: 'us', icono: 'check', texto: delivery
      ? `${varios ? 'Sus muebles están terminados' : 'Su mueble está terminado'}. Cuando el taller arme la salida le avisamos la fecha y hora de entrega para que la confirme.`
      : `${varios ? 'Sus muebles están terminados' : 'Su mueble está terminado'}. Le avisamos cuando pueda pasar a retirarlo.` };
  } else if (p.estado === 'En reparto') {
    siguiente = { quien: 'us', icono: 'truck', texto: 'Su pedido va en camino. El conductor lo llamará antes de llegar.' };
  } else if (p.estado === 'Entregado') {
    // Ya lo tiene y quedó debiendo: puede pagar aquí, con tarjeta o Zelle (decisiones AQ).
    const debe = Math.max(0, p.cuenta.saldo - (p.cuenta.porConfirmar ?? 0));
    siguiente = debe > 0
      ? { quien: 'you', icono: 'payment', texto: `Ya ${delivery ? 'recibió' : 'retiró'} ${su}. Le falta pagar ${dolares(debe)}: puede hacerlo aquí, con tarjeta o Zelle.` }
      : { quien: 'us', icono: 'clock', texto: `Ya ${delivery ? 'recibió' : 'retiró'} ${su}. Su último pago está en revisión: cuando el taller lo confirme, el pedido queda completo.` };
    if (debe > 0) accion = { texto: 'Pagar el saldo', a: `/cliente/pagos?pedido=${p.codigo}`, tipo: 'primary' };
  } else if (p.estado === 'Listo para retiro') {
    siguiente = { quien: 'you', icono: 'package', texto: `Le toca a usted: su pedido está listo para retirar en el taller${p.taller ? ` (${p.taller.direccion}) en el horario de atención: ${p.taller.horario}` : ''}.` };
  } else if (p.estado === 'En producción') {
    siguiente = { quien: 'us', icono: 'info', texto: 'Por ahora no necesita hacer nada: el equipo del taller está trabajando en su pedido. Le avisaremos por aquí y por correo apenas esté listo.' };
  } else {
    siguiente = { quien: 'us', icono: 'info', texto: `Por ahora no necesita hacer nada: ${su} ya ${varios ? 'están' : 'está'} con nosotros y el taller está planificando el trabajo.` };
  }

  const etapas: Etapa[] = [
    { l: 'Pedido confirmado', d: dia(p.creado.slice(0, 10)) },
    fabricacion
      ? { l: 'Material', d: etapa > 1 ? 'listo' : 'en camino' }
      : delivery
        ? { l: 'Recojo', d: r?.tipo === 'en_visita' ? 'en la visita' : recogido ? 'recibido' : cuandoRecojo ?? 'día por elegir' }
        : { l: 'Lo trae al taller', d: recogido ? 'recibido' : 'cuando pueda' },
    { l: 'En el taller', d: p.estado === 'Esperando material' ? 'esperando material' : p.estado === 'En pausa' ? 'en pausa' : etapa > 2 ? 'hecho' : 'pronto' },
    { l: 'Listo', d: etapa >= 3 ? 'terminado' : 'le avisaremos' },
    { l: delivery ? 'Entrega' : 'Retiro', d: p.estado === 'Entregado' ? (delivery ? 'entregado' : 'retirado') : p.estado === 'Listo para retiro' ? 'cuando pueda' : entrega ? entrega.corto : 'fecha por asignar' },
  ];

  const pagos = p.cuenta.pagos.map((x) => ({ l: `${x.concepto === 'adelanto' ? 'Adelanto' : 'Pago'} · ${METODO[x.metodo] ?? x.metodo} · ${dia(x.fecha.slice(0, 10))}`, v: dolares(x.monto) }));
  const sinSaldo = p.cuenta.saldo <= 0;

  return {
    id: p.codigo, titulo, codigo: linea, descripcion: linea,
    icono: 'sofa', thumb: '', estado: p.estado, pasos: ['Confirmado', fabricacion ? 'Material' : delivery ? 'Recojo' : 'Lo trae', 'En el taller', 'Listo', delivery ? 'Entrega' : 'Retiro'], pasoActual: etapa,
    necesitaAccion: siguiente.quien === 'you', aviso: siguiente, siguiente, accion,
    monto: sinSaldo
      ? { valor: dolares(p.cuenta.total), sub: 'pagado por completo' }
      : { valor: dolares(p.cuenta.saldo), sub: p.cuenta.pagado > 0 ? `saldo pendiente · pagó ${dolares(p.cuenta.pagado)}` : 'saldo pendiente' },
    etapas, etapaActual: etapa,
    trabajo: {
      texto: etapa < 2
        ? `Todavía no empezamos: el trabajo arranca cuando ${su} ${varios ? 'lleguen' : 'llegue'} al taller. Esto es lo que haremos:`
        : etapa === 2
          ? p.estado === 'En producción' && hechos > 0 && enCurso
            ? `El equipo del taller está trabajando en su pedido. Ahora sigue: ${enCurso.nombre.toLowerCase()}.`
            : p.estado === 'En producción' ? 'El equipo del taller empezó a trabajar en su pedido.' : 'Esto es lo que haremos en su pedido. Verá aquí el avance de cada trabajo cuando el taller lo registre.'
          : 'Terminamos todos los trabajos de su pedido.',
      hechos, total: Math.max(totalTrabajos, 1),
      pie: `${hechos} de ${totalTrabajos} trabajos`,
      actualizado: p.avance?.actualizado ? momento(p.avance.actualizado) : dia(p.creado.slice(0, 10)),
    },
    tareas: p.muebles.map((m) => ({ mueble: `${m.cantidad > 1 ? `${m.cantidad} × ` : ''}${m.tipo} · ${m.servicio.toLowerCase()}`, trabajos: m.trabajos.map((t) => ({ ...t, hecha: t.hecha || etapa >= 3 })) })),
    imagenes: p.muebles.map((m) => m.foto).filter((x): x is string => Boolean(x)),
    fotos: recogido ? 'Fotos que nos envió en su solicitud. Las fotos del recojo y del avance aparecerán aquí.' : 'Fotos que nos envió en su solicitud. Cuando recibamos su mueble verá aquí las del taller.',
    datos: [
      { l: 'Trabajo', v: servicios.join(' + ') },
      ...(tela ? [{ l: 'Tela', v: tela }] : []),
      { l: 'Traslado', v: delivery ? 'Recojo y entrega' : 'Lo trae y lo retira usted' },
      ...(delivery && p.direccion ? [{ l: 'Dirección', v: p.direccion }] : []),
      ...(delivery && !fabricacion ? [{ l: 'Recojo', v: r?.tipo === 'en_visita' ? 'Hecho en la visita' : cuandoRecojo ?? 'Por elegir', ok: recogido }] : []),
      ...(p.cotizacion ? [{ l: 'Cotización aceptada', v: `${p.cotizacion} · ver`, a: verCotizacion }] : []),
    ],
    cuenta: {
      total: dolares(p.cuenta.total), pagos, saldo: dolares(p.cuenta.saldo), sinSaldo,
      enRevision: !sinSaldo && p.cuenta.saldo - (p.cuenta.porConfirmar ?? 0) <= 0.005,
    },
    entrega: entrega ? {
      asignada: true,
      texto: `${entrega.cuando.charAt(0).toUpperCase()}${entrega.cuando.slice(1)}${p.direccion ? `, en ${p.direccion}` : ''}. El horario es de referencia: el conductor lo llamará antes de llegar.`,
      programada: { puedeAvisar: entrega.puedeAvisar, enRuta: entrega.enRuta, limite: entrega.limite },
    } : {
      asignada: false,
      texto: delivery
        ? `La fecha se asigna cuando ${su} ${varios ? 'estén terminados' : 'esté terminado'} y el taller lo incluya en una salida de reparto.`
        : `Cuando ${su} ${varios ? 'estén listos' : 'esté listo'} le avisamos aquí y por correo para que pase a retirarlo.`,
      pasos: delivery
        ? ['Terminamos su pedido.', 'El taller arma la salida y le asigna el día y el horario.', 'Le avisamos aquí y por correo el día y el horario. Si no estará, nos avisa hasta 24 h antes.']
        : undefined,
    },
    cancelarPorTelefono: true,
  };
}

/** W6b (decisiones AV): un pedido terminado (Cerrado o Cancelado) tal como lo manda la API. Sin costos (RG-08). */
export interface PedidoAnteriorDto {
  codigo: string; estado: 'Cerrado' | 'Cancelado'; descripcion: string;
  muebles: { tipo: string; cantidad: number; servicio: string; actividades: string[]; telas: { nombre: string; yardas: number }[] }[];
  total: number; transporte: number; traslado: string; conMueble: boolean; delivery: boolean; telaOpcion: string; piezas: number | null;
  creado: string; entregado: string | null; terminado: string;
  reclamo: { hasta: string; abierto: boolean; dias: number } | null;
  eventos: { fecha: string; texto: string }[];
  pagos: { concepto: string; metodo: string; monto: number; fecha: string; recibo: string | null }[];
  fotoAntes: string | null; fotoDespues: string | null;
  /** «Repetir trabajo» (decisiones AW): lo que se precarga en una solicitud nueva (sin precios). */
  repetir?: DatosRepetir;
}

export interface DatosRepetir {
  muebles: { tipoMuebleId: number; servicio: string; acabado: string | null; cantidad: number; medidas: string | null; modoTela: string | null; telas: { materialId: number; parteId: number | null }[] }[];
  tela: string; mismaTela: boolean; telaDescripcion: string | null; telaConocida: string | null; traslado: string | null; direccionId: number | null;
}

const conAnio = (iso: string) => `${dia(iso)} ${iso.slice(0, 4)}`;
const diasEntre = (a: string, b: string) => Math.max(0, Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000));

/** Lo que manda la API → la tarjeta y el panel de W6b (mismo diseño que el prototipo). */
export function pedidoAnterior(d: PedidoAnteriorDto): PedidoAnterior {
  const cuantos = new Map<string, number>();
  d.muebles.forEach((m) => cuantos.set(m.tipo, (cuantos.get(m.tipo) ?? 0) + m.cantidad));
  const titulo = d.muebles.length ? [...cuantos].map(([t, n]) => (n > 1 ? `${n} × ${t}` : t)).join(', ') : d.descripcion;
  const telas = [...new Set(d.muebles.flatMap((m) => m.telas.map((t) => t.nombre)))];
  const yardas = d.muebles.reduce((s, m) => s + m.telas.reduce((a, t) => a + t.yardas, 0), 0);
  const fin = d.entregado ?? d.terminado;
  const tiempo = diasEntre(d.creado, fin);
  // «tarjeta, Zelle y efectivo» (Zelle es un nombre propio).
  const medios = [...new Set(d.pagos.map((p) => (p.metodo === 'tarjeta en línea' ? 'tarjeta' : p.metodo === 'zelle' ? 'Zelle' : (METODO[p.metodo] ?? p.metodo).toLowerCase())))];
  const enLista = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] ?? '');
  const cancelado = d.estado === 'Cancelado';
  const r = d.reclamo;
  const quedan = r ? diasEntre(new Date().toISOString().slice(0, 10), r.hasta) : 0;
  return {
    codigo: d.codigo, titulo,
    mueble: cuantos.size > 1 ? 'Varios' : d.muebles[0]?.tipo ?? 'Otros',
    servicio: [...new Set(d.muebles.map((m) => m.servicio))].join(' + ') || '—',
    anio: Number(fin.slice(0, 4)), iso: fin, entregado: conAnio(fin), total: d.total,
    tela: telas.length > 2 ? `${telas[0]} y ${telas.length - 1} telas más` : telas.join(', ') || (d.telaOpcion === 'trae' ? 'La brindó usted' : 'No lleva tela'),
    yardas: yardas ? `${Math.round(yardas * 10) / 10} yd` : '—',
    piezas: d.piezas ? `${d.piezas} ${d.piezas === 1 ? 'pieza' : 'piezas'}` : '—',
    traslado: d.delivery ? (d.conMueble ? 'Recojo y entrega' : 'Entrega a domicilio') : (d.conMueble ? 'Lo trajo y lo retiró en el taller' : 'Lo retiró en el taller'),
    duracion: tiempo === 0 ? 'El mismo día' : tiempo >= 14 ? `${Math.round(tiempo / 7)} semanas` : `${tiempo} ${tiempo === 1 ? 'día' : 'días'}`,
    antes: 'foto de su solicitud', medios: enLista(medios) || '—',
    trabajo: d.muebles.map((m) => `${m.cantidad > 1 ? `${m.cantidad} × ` : ''}${m.tipo} · ${m.servicio.toLowerCase()}${m.actividades.length ? `: ${m.actividades.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join('; ')}` : ''}.`).join(' '),
    estado: d.estado,
    reclamo: cancelado
      ? { tono: 'off', icono: 'x', corto: 'Pedido cancelado', largo: 'Pedido cancelado: no aplica reclamo.', caja: 'no', puede: false }
      : r?.abierto
        ? { tono: quedan <= 2 ? 'warn' : 'open', icono: 'clock', corto: `Puede reportar un problema hasta el ${dia(r.hasta)} · ${quedan <= 1 ? 'queda 1 día' : `quedan ${quedan} días`}`, largo: `Sin reclamos. Si nota algún problema, puede reportarlo hasta el ${dia(r.hasta)}.`, caja: 'ok', puede: true }
        : { tono: 'off', icono: 'lock', corto: 'Plazo de reclamo cerrado', largo: 'Sin reclamos.', caja: 'no', puede: false },
    eventos: d.eventos.map((e) => ({ d: dia(e.fecha), t: e.texto })),
    pagos: d.pagos.map((p) => ({ c: p.concepto === 'adelanto' ? 'Adelanto' : 'Pago', m: `${p.metodo === 'tarjeta en línea' ? 'Tarjeta en línea' : METODO[p.metodo] ?? p.metodo} · ${dia(p.fecha)}${p.recibo ? ` · ${p.recibo}` : ''}`, a: dolaresAnt(p.monto) })),
    documentos: [...d.pagos.filter((p) => p.recibo).map((p) => `Recibo ${p.recibo}`), ...(d.estado === 'Cerrado' ? ['Comprobante final'] : [])],
    fotoAntes: d.fotoAntes, fotoDespues: d.fotoDespues,
  };
}

export const pedidosApi = {
  /** «Repetir trabajo» (decisiones AW): el pedido anterior con sus fotos y los datos para precargar. Sin API, nada. */
  paraRepetir: async (codigo: string): Promise<PedidoAnteriorDto | null> =>
    API_URL ? (await apiFetch<PedidoAnteriorDto[]>('/solicitudes/pedidos/anteriores')).find((p) => p.codigo === codigo) ?? null : null,
  /** W6b (decisiones AV): sus pedidos cerrados y cancelados. Sin API, los de ejemplo del diseño. */
  anteriores: async (): Promise<PedidoAnterior[]> =>
    API_URL ? (await apiFetch<PedidoAnteriorDto[]>('/solicitudes/pedidos/anteriores')).map(pedidoAnterior) : [...PEDIDOS_ANTERIORES],
  /** W7 «No estaré»: la entrega sale de la salida y el taller la reprograma (decisiones AD). */
  noEstare: async (codigo: string, motivo?: string) => {
    if (!API_URL) return;
    await apiFetch(`/solicitudes/pedidos/${encodeURIComponent(codigo)}/no-estare`, { method: 'POST', body: JSON.stringify({ motivo }) });
  },
  /** Los pedidos que todavía no se entregan ni se cancelan. */
  enCurso: async (): Promise<PedidoEnCurso[]> =>
    API_URL ? (await apiFetch<PedidoClienteDto[]>('/solicitudes/pedidos/en-curso')).map(pedidoEnCurso) : [...PEDIDOS_EN_CURSO],
};
