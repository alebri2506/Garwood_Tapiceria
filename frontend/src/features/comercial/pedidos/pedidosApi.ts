// W6a Mis pedidos · En curso (CU-C16): los pedidos reales del cliente y cómo se presentan en la tarjeta y en la ficha.
// La API devuelve hechos (estado, recojo, pagos confirmados); aquí se decide qué ve el cliente y qué le toca hacer.
// Sin VITE_API_URL se usan los datos de ejemplo del diseño. RG-08: no llega ningún costo interno.
import { API_URL, apiFetch } from '../../../shared/api/http';
import { PEDIDOS_EN_CURSO, type Aviso, type Accion, type Etapa, type PedidoEnCurso } from './datos';
import { dia } from './tarjetasSolicitud';

export interface PedidoClienteDto {
  codigo: string;
  /** Generado · Esperando mueble · Esperando material · Listo para producir · En producción · En pausa · Terminado · En reparto · Listo para retiro */
  estado: string;
  descripcion: string;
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
  cuenta: { total: number; transporte: number; pagado: number; saldo: number; pagos: { concepto: string; metodo: string; monto: number; fecha: string }[] };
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
    case 'En reparto': case 'Listo para retiro': return 4;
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
    siguiente = { quien: 'us', icono: 'truck', texto: `El recojo estaba previsto el ${cuandoRecojo}. En cuanto el taller registre que recibió ${su}, lo verá aquí. Si no pasamos, llámenos y lo reprogramamos.` };
  } else if (etapa === 1 && delivery) {
    siguiente = { quien: 'us', icono: 'truck', texto: `Pasamos por ${su} el ${cuandoRecojo ?? 'día acordado'}${p.direccion ? `, en ${p.direccion}` : ''}. Le avisamos un día antes.` };
  } else if (etapa === 1) {
    siguiente = { quien: 'you', icono: 'home', texto: `Le toca a usted: traiga ${su} al taller (Garwood, NJ) en el horario de atención. Si necesita coordinar el día, llámenos.` };
  } else if (p.estado === 'Esperando material') {
    siguiente = { quien: 'us', icono: 'clock', texto: 'Estamos consiguiendo la tela y los materiales de su pedido. Cuando lleguen empezamos el trabajo y le avisamos aquí.' };
  } else if (p.estado === 'En pausa') {
    siguiente = { quien: 'us', icono: 'pause', texto: 'Su pedido está en pausa. El taller se comunicará con usted para explicarle el motivo.' };
  } else if (p.estado === 'Terminado' && entrega) {
    siguiente = { quien: 'us', icono: 'calendar', texto: `Lo entregamos el ${entrega.cuando}. ${entrega.puedeAvisar ? `Si no estará, avísenos hasta el ${entrega.limite}.` : 'Si necesita cambiarla, llame al taller.'}` };
  } else if (p.estado === 'Terminado') {
    siguiente = { quien: 'us', icono: 'check', texto: delivery
      ? `${varios ? 'Sus muebles están terminados' : 'Su mueble está terminado'}. Cuando el taller arme la salida le avisamos la fecha y hora de entrega para que la confirme.`
      : `${varios ? 'Sus muebles están terminados' : 'Su mueble está terminado'}. Le avisamos cuando pueda pasar a retirarlo.` };
  } else if (p.estado === 'En reparto') {
    siguiente = { quien: 'us', icono: 'truck', texto: 'Su pedido va en camino. El conductor lo llamará antes de llegar.' };
  } else if (p.estado === 'Listo para retiro') {
    siguiente = { quien: 'you', icono: 'package', texto: 'Le toca a usted: su pedido está listo para retirar en el taller.' };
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
    { l: delivery ? 'Entrega' : 'Retiro', d: entrega ? entrega.corto : 'fecha por asignar' },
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
    cuenta: { total: dolares(p.cuenta.total), pagos, saldo: dolares(p.cuenta.saldo) },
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

export const pedidosApi = {
  /** W7 «No estaré»: la entrega sale de la salida y el taller la reprograma (decisiones AD). */
  noEstare: async (codigo: string, motivo?: string) => {
    if (!API_URL) return;
    await apiFetch(`/solicitudes/pedidos/${encodeURIComponent(codigo)}/no-estare`, { method: 'POST', body: JSON.stringify({ motivo }) });
  },
  /** Los pedidos que todavía no se entregan ni se cancelan. */
  enCurso: async (): Promise<PedidoEnCurso[]> =>
    API_URL ? (await apiFetch<PedidoClienteDto[]>('/solicitudes/pedidos/en-curso')).map(pedidoEnCurso) : [...PEDIDOS_EN_CURSO],
};
