// Arma lo que muestran A1 y A21 a partir de los datos de la API (o del ejemplo): textos, tonos y enlaces.
// Los textos siguen los del prototipo; los números salen de lo que registran la agenda, el taller, el conductor y los pagos.
import type { IconName } from '../../shared/ui/Icon';
import type { Estadisticas, PanelHoy, ResumenPeriodo } from './panelApi';
import { conUnidad } from '../../shared/unidades';

type Tono = 'neutral' | 'info' | 'progress' | 'warning' | 'success' | 'danger';

// Nombres de días y meses con Intl (fechas guardadas como día calendario: se leen en UTC para no correrse de día).
const nombre = (opciones: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('es', { timeZone: 'UTC', ...opciones });
  return (d: Date) => f.format(d).replace('.', '');
};
const mesLargo = nombre({ month: 'long' });
const diaLargo = nombre({ weekday: 'long' });
const diaCorto = (d: Date) => nombre({ weekday: 'short' })(d).slice(0, 3);
const MESES = Array.from({ length: 12 }, (_, m) => mesLargo(new Date(Date.UTC(2026, m, 15))));
const corto = (m: number) => MESES[m]!.slice(0, 3);
const leer = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split('-').map(Number) as [number, number, number]; return new Date(Date.UTC(a, m - 1, d)); };
const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);
/** «60 %» con espacio que no se corta: el número y el signo nunca quedan en renglones distintos. */
export const pct = (n: number | string) => `${n} %`;

export const dolares = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
/** '16:20' → '4:20 p. m.' */
export function hora12(h: string) {
  const [hh, mm] = h.split(':').map(Number) as [number, number];
  return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
}
/** '2026-10-13' → 'martes 13 de octubre' */
export const fechaLarga = (iso: string) => { const d = leer(iso); return `${diaLargo(d)} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`; };
/** '2026-10-09' → 'vie 9 oct' */
export const fechaCorta = (iso: string) => { const d = leer(iso); return `${diaCorto(d)} ${d.getUTCDate()} ${corto(d.getUTCMonth())}`; };
/** Instante → fecha y hora de Nueva Jersey, como las registra el sistema. */
const enNY = (iso: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
};
const franja = (h: string | null, fin: string | null) => (h && fin ? `${hora12(h)}–${hora12(fin)}` : h ? hora12(h) : '');

// ================================================================ A1 Panel de hoy

export interface Asunto { tono: 'danger' | 'warning'; icono: IconName; titulo: string; detalle: string; acciones: { texto: string; a: string; primaria?: boolean }[] }
export interface Contador { etiqueta: string; valor: string; de?: string; pie: string; a: string; mal?: boolean }
export interface Linea { hora: string; titulo: string; detalle?: string; estado?: string; hecha?: boolean; ahora?: boolean }
export interface Fila { punto: 'ok' | 'bad' | 'warn' | 'info'; titulo: string; detalle: string; chip: { texto: string; tono: Tono }; a?: string }
export interface MaterialFila { nombre: string; hay: string; reservado: string; llega: string; pedir: boolean; tono: 'bad' | 'warn' }

/** «Lleva 18 días en producción» / «Lleva 16 días listo sin empezar»: las mismas frases de A6 Pedidos. */
const llevaDias = (x: { estado: string; dias: number }) =>
  x.estado === 'En producción' ? `lleva ${x.dias} días en producción` : `lleva ${x.dias} días listo sin empezar`;

/** Atención ahora: lo que necesita una decisión hoy, del más urgente al menos. */
function atencion(p: PanelHoy): Asunto[] {
  const lista: Asunto[] = [];
  const vencidos = p.recojos.filter((r) => r.vencido);
  if (vencidos.length) {
    lista.push({
      tono: 'danger', icono: 'truck',
      titulo: `${vencidos.length} ${plural(vencidos.length, 'recojo de hoy sigue sin hacerse', 'recojos de hoy siguen sin hacerse')}`,
      detalle: vencidos.map((r) => `${r.pedido} · ${r.cliente}${r.hora ? ` · franja ${franja(r.hora, r.fin)}` : ''}`).join(' · '),
      acciones: [{ texto: 'Ver la ruta', a: '/admin/salidas', primaria: true }],
    });
  }
  const fallidas = p.salidas.flatMap((s) => s.paradas).filter((x) => x.estado === 'No entregado');
  if (fallidas.length) {
    lista.push({
      tono: 'danger', icono: 'truck',
      titulo: `${fallidas.length} ${plural(fallidas.length, 'entrega de hoy no se pudo hacer', 'entregas de hoy no se pudieron hacer')}`,
      detalle: fallidas.map((x) => `${x.pedido} · ${x.cliente}${x.incidencia ? ` · ${x.incidencia.toLowerCase()}` : ''}`).join(' · '),
      acciones: [{ texto: 'Ver salidas', a: '/admin/salidas', primaria: true }],
    });
  }
  for (const m of p.material.filter((x) => x.falta).slice(0, 2)) {
    lista.push({
      tono: 'warning', icono: 'package',
      titulo: `Falta ${m.nombre} y ${m.pedidos.length} ${plural(m.pedidos.length, 'pedido la necesita', 'pedidos la necesitan')}`,
      detalle: `${m.pedidos.join(', ')} · faltan ${conUnidad(-m.libre, m.unidad)}${m.llegaEl ? ` · llega el ${fechaCorta(m.llegaEl)}` : ''}`,
      acciones: [{ texto: m.porLlegar > 0 ? 'Ver inventario' : 'Qué pedir', a: m.porLlegar > 0 ? '/admin/inventario' : '/admin/inventario/reponer', primaria: true }],
    });
  }
  // Decisiones S: sin fecha prometida ni «atrasado»; solo la señal de A6 («Lleva N días en producción»).
  for (const x of p.taller.largos.slice(0, 3)) {
    lista.push({
      tono: 'warning', icono: 'clock',
      titulo: `${x.pedido} · ${x.mueble} · ${llevaDias(x)}`,
      detalle: `${x.cliente} · más de ${p.taller.plazoDias} días, el plazo de Parámetros`,
      acciones: [{ texto: 'Abrir pedido', a: `/admin/pedidos/${encodeURIComponent(x.pedido)}` }],
    });
  }
  return lista;
}

function contadores(p: PanelHoy): Contador[] {
  const { citas, recojos, entregas, cobrado, solicitudes } = p.dia;
  const enCamino = entregas.total - entregas.hechas - entregas.fallidas;
  const antigua = solicitudes.masAntigua ? enNY(solicitudes.masAntigua) : null;
  return [
    // Sin nada programado se dice en una palabra («Ninguna hoy»), sin «0 de 0».
    citas.total
      ? { etiqueta: 'Citas', valor: String(citas.atendidas), de: `de ${citas.total}`, pie: `atendidas${citas.proxima ? ` · próxima ${hora12(citas.proxima)}` : ''}`, a: '/admin/agenda' }
      : { etiqueta: 'Citas', valor: '0', pie: 'Ninguna hoy', a: '/admin/agenda' },
    recojos.total
      ? { etiqueta: 'Recojos', valor: String(recojos.hechos), de: `de ${recojos.total}`, pie: `hechos${recojos.vencidos ? ` · ${recojos.vencidos} sin hacer` : ''}`, a: '/admin/salidas', mal: recojos.vencidos > 0 }
      : { etiqueta: 'Recojos', valor: '0', pie: 'Ninguno hoy', a: '/admin/salidas' },
    entregas.total
      ? { etiqueta: 'Entregas', valor: String(entregas.hechas), de: `de ${entregas.total}`, pie: `hechas${enCamino > 0 ? ` · ${enCamino} en camino` : ''}${entregas.fallidas ? ` · ${entregas.fallidas} no se pudo` : ''}`, a: '/admin/salidas', mal: entregas.fallidas > 0 }
      : { etiqueta: 'Entregas', valor: '0', pie: 'Ninguna hoy', a: '/admin/salidas' },
    { etiqueta: 'Cobrado hoy', valor: dolares(cobrado.monto), pie: `${cobrado.pagos} ${plural(cobrado.pagos, 'pago', 'pagos')}${cobrado.pasarela ? ` · ${dolares(cobrado.pasarela)} confirmados solos por la pasarela` : ''}`, a: '/admin/pagos' },
    {
      etiqueta: 'Solicitudes', valor: String(solicitudes.nuevasHoy), de: 'nuevas hoy',
      pie: `${solicitudes.sinResponder} sin responder${antigua ? ` · la más antigua ${antigua.fecha === p.ahora.fecha ? 'de hoy' : `del ${fechaCorta(antigua.fecha)}`} ${hora12(antigua.hora)}` : ''}`,
      a: '/admin/solicitudes',
    },
  ];
}

function agenda(p: PanelHoy): Linea[] {
  const lineas: Linea[] = p.agenda.map((c) => ({
    hora: c.hora,
    titulo: c.tipo === 'domicilio' ? `Visita a domicilio · ${c.cliente}` : c.cliente,
    detalle: [c.muebles.join(', '), c.tipo === 'domicilio' ? c.direccion : 'en el taller', c.reprogramaciones ? `${c.reprogramaciones}.ª reprogramación` : null].filter(Boolean).join(' · '),
    estado: c.estado,
    hecha: c.estado === 'Atendida' || c.estado === 'No asistió',
  }));
  // La raya de «Ahora» entre lo que ya pasó y lo que viene.
  const i = lineas.findIndex((l) => l.hora > p.ahora.hora);
  lineas.splice(i < 0 ? lineas.length : i, 0, { hora: p.ahora.hora, titulo: 'Ahora', ahora: true });
  return lineas;
}

const HORARIO: Record<string, string> = { manana: 'mañana', tarde: 'tarde' };
function salidas(p: PanelHoy): { resumen: string[]; filas: Fila[] } {
  const resumen = p.salidas.map((s) => [
    s.codigo, s.conductor, `salida de la ${HORARIO[s.horario] ?? s.horario}`,
    s.iniciadaEn ? `salió ${hora12(enNY(s.iniciadaEn).hora)}` : s.estado.toLowerCase(),
    `${s.paradas.length} ${plural(s.paradas.length, 'parada', 'paradas')}`,
  ].filter(Boolean).join(' · '));
  const entregas: Fila[] = p.salidas.flatMap((s) => s.paradas.map((x): Fila => {
    const titulo = `Entrega · ${x.pedido} · ${x.cliente}`;
    if (x.estado === 'Entregado') return { punto: 'ok', titulo, detalle: `${x.mueble}${x.hora ? ` · hecha ${hora12(x.hora)}` : ''}`, chip: { texto: 'Hecha', tono: 'success' } };
    if (x.estado === 'No entregado') return { punto: 'bad', titulo, detalle: `${x.mueble}${x.incidencia ? ` · ${x.incidencia.toLowerCase()}` : ''}`, chip: { texto: 'No se pudo', tono: 'danger' } };
    return s.estado === 'En ruta'
      ? { punto: 'info', titulo, detalle: x.mueble, chip: { texto: 'En camino', tono: 'info' } }
      : { punto: 'info', titulo, detalle: x.mueble, chip: { texto: 'Programada', tono: 'neutral' } };
  }));
  const recojos: Fila[] = p.recojos.map((r): Fila => {
    const titulo = `Recojo · ${r.pedido} · ${r.cliente}`;
    const detalle = [r.mueble, r.hora ? `franja ${franja(r.hora, r.fin)}` : null].filter(Boolean).join(' · ');
    if (r.estado === 'Realizado') return { punto: 'ok', titulo, detalle, chip: { texto: 'Hecho', tono: 'success' } };
    if (r.estado === 'Fallido') return { punto: 'bad', titulo, detalle, chip: { texto: 'No se pudo', tono: 'danger' } };
    return r.vencido ? { punto: 'bad', titulo, detalle, chip: { texto: 'Sin hacer', tono: 'danger' } } : { punto: 'info', titulo, detalle, chip: { texto: 'Programado', tono: 'neutral' } };
  });
  return { resumen, filas: [...entregas, ...recojos] };
}

function taller(p: PanelHoy): { trio: { enTrabajo: number; terminados: number; paraRevisar: number }; alertas: Fila[] } {
  const t = p.taller;
  const alertas: Fila[] = [
    ...t.largos.map((x): Fila => ({ punto: 'warn', titulo: `${x.pedido} · ${x.mueble}`, detalle: `${x.estado} · más de ${t.plazoDias} días`, chip: { texto: `${x.dias} días`, tono: 'warning' }, a: `/admin/pedidos/${encodeURIComponent(x.pedido)}` })),
    ...t.esperandoMaterial.map((x): Fila => ({ punto: 'warn', titulo: `${x.pedido} · ${x.mueble}`, detalle: x.materiales.length ? `No puede empezar: falta ${x.materiales.join(', ')}` : 'No puede empezar: falta material', chip: { texto: 'Espera material', tono: 'warning' }, a: `/admin/pedidos/${encodeURIComponent(x.pedido)}` })),
    ...t.sinSalida.map((x): Fila => ({ punto: 'warn', titulo: `${x.pedido} · ${x.mueble}`, detalle: `Terminado hace ${x.dias} ${plural(x.dias, 'día', 'días')} · sin salida asignada`, chip: { texto: 'Asignar salida', tono: 'warning' }, a: '/admin/salidas' })),
  ];
  return { trio: { enTrabajo: t.enTrabajo, terminados: t.terminadosHoy, paraRevisar: t.largos.length + t.esperandoMaterial.length }, alertas: alertas.slice(0, 5) };
}

function material(p: PanelHoy): MaterialFila[] {
  return p.material.map((m) => ({
    nombre: m.nombre,
    hay: conUnidad(m.hay, m.unidad),
    reservado: m.reservado ? `${conUnidad(m.reservado, m.unidad)} · ${m.pedidos.length === 1 ? m.pedidos[0] : `${m.pedidos.length} pedidos`}` : '—',
    llega: m.llegaEl ? `${fechaCorta(m.llegaEl)} · pedido` : '—',
    pedir: m.porLlegar === 0,
    tono: m.falta ? 'bad' : 'warn',
  }));
}

const METODO: Record<string, string> = { zelle: 'Zelle', cheque: 'Cheque', efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
function pagos(p: PanelHoy): Fila[] {
  return p.porConfirmar.map((x) => {
    const f = enNY(x.fecha);
    return {
      punto: 'warn',
      titulo: `${x.pedido} · ${x.cliente} · ${dolares(x.monto)}`,
      detalle: `${x.concepto === 'adelanto' ? 'Adelanto' : 'Saldo'} · ${METODO[x.metodo] ?? x.metodo} · subido ${f.fecha === p.ahora.fecha ? 'hoy' : fechaCorta(f.fecha)} ${hora12(f.hora)}`,
      chip: { texto: 'Por confirmar', tono: 'warning' },
      a: '/admin/pagos',
    };
  });
}

export function vistaPanel(p: PanelHoy) {
  return {
    ahora: { fecha: fechaLarga(p.ahora.fecha), hora: hora12(p.ahora.hora) },
    atencion: atencion(p),
    dia: contadores(p),
    agenda: agenda(p),
    salidas: salidas(p),
    taller: taller(p),
    material: material(p),
    pagos: pagos(p),
  };
}

// ================================================================ A21 Estadísticas

export interface Comparacion { pct: number | null; antes: string }
export interface Metrica { etiqueta: string; valor: string; acento?: boolean; vsMes: Comparacion | null; vsAnio: Comparacion | null; pie: [string, string?, string?, string?] }
export interface Puesto { nombre: string; valor: string; pct?: number; ancho: number }
/** Un punto del gráfico: valor, etiqueta del eje, título y nota del tooltip. */
export interface Punto { v: number; x: string; t: string; n: string }
export interface Serie { puntos: Punto[]; lo: number; hi: number; proyeccion: boolean; nota: string }

const variacion = (ahora: number, antes: number) => (antes ? Math.round(((ahora - antes) / antes) * 100) : null);
const rango = (desde: string, hasta: string, conAnio = false) => {
  const a = leer(desde), b = leer(hasta);
  return `${a.getUTCDate()}–${b.getUTCDate()} ${corto(b.getUTCMonth())}${conAnio ? ` ${b.getUTCFullYear()}` : ''}`;
};
/** Tope «redondo» del eje: 3.200 → 3.500, 51.750 → 60.000. */
function tope(max: number) {
  if (max <= 0) return 100;
  const paso = 10 ** Math.floor(Math.log10(max)) / 2;
  return Math.ceil((max * 1.08) / paso) * paso;
}

function metricas(e: Estadisticas): Metrica[] {
  const { actual: a, mesAnterior: m, anioPasado: y } = e.resumen;
  const cmp = (f: (r: ResumenPeriodo) => number, fmt: (n: number) => string) => ({
    vsMes: m ? { pct: variacion(f(a), f(m)), antes: fmt(f(m)) } : null,
    vsAnio: y ? { pct: variacion(f(a), f(y)), antes: fmt(f(y)) } : null,
  });
  return [
    { etiqueta: 'Cobrado', valor: dolares(a.cobrado), ...cmp((r) => r.cobrado, dolares), pie: ['Adelantos ', dolares(a.adelantos), ' · saldos ', dolares(a.saldos)] },
    { etiqueta: 'Ventas cerradas', valor: String(a.ventas), ...cmp((r) => r.ventas, String), pie: a.aceptacion != null ? ['Cotizaciones aceptadas · ', pct(a.aceptacion), ' de las enviadas'] : ['Cotizaciones aceptadas'] },
    { etiqueta: 'Venta promedio por pedido', valor: dolares(a.ventaPromedio), ...cmp((r) => r.ventaPromedio, dolares), pie: ['Lo que paga en promedio un cliente por pedido'] },
    // Se resalta solo si hay margen: un $0 en color llama la atención sobre nada.
    { etiqueta: 'Margen bruto', valor: dolares(a.margen), acento: a.margen > 0, ...cmp((r) => r.margen, dolares), pie: [`Cobrado de ${a.entregados} ${plural(a.entregados, 'pedido cerrado', 'pedidos cerrados')} − materiales − transporte`] },
  ];
}

const COLOR: Record<string, string> = {
  tarjeta_pasarela: 'var(--blue-600)', zelle: 'var(--cat-violet)', cheque: 'var(--cat-cyan)', ach_pasarela: 'var(--cat-teal)',
  efectivo: 'var(--cat-amber)', tarjeta: 'var(--cat-rose)', transferencia: 'var(--ink-muted)',
};

const ranking = (filas: { nombre: string; n: number }[]): Puesto[] => {
  const total = filas.reduce((t, f) => t + f.n, 0);
  return filas.map((f) => ({ nombre: f.nombre, valor: String(f.n), pct: total ? Math.round((f.n / total) * 100) : 0, ancho: Math.round((f.n / filas[0]!.n) * 100) }));
};

function serieDia(e: Estadisticas): Serie {
  const ultimo = e.serieDia.length - 1;
  const puntos = e.serieDia.map((d, i) => {
    const f = leer(d.fecha);
    const dia = `${diaCorto(f)} ${f.getUTCDate()}`;
    return {
      v: d.margen,
      x: i === ultimo ? 'Hoy' : dia,
      t: `${dia} ${corto(f.getUTCMonth())}${i === ultimo ? ' · hoy (en curso)' : ''}`,
      n: d.entregados ? `${d.entregados} ${plural(d.entregados, 'pedido cerrado', 'pedidos cerrados')}` : f.getUTCDay() === 0 ? 'Domingo · taller cerrado' : 'Sin pedidos cerrados',
    };
  });
  return { puntos, lo: 0, hi: tope(Math.max(0, ...puntos.map((p) => p.v))), proyeccion: false, nota: 'Domingos en $0: el taller no atiende' };
}

function serieMeses(e: Estadisticas): Serie {
  const puntos = e.serieMeses.map((m, i) => {
    const [anio, mes] = m.mes.split('-').map(Number) as [number, number];
    const nombre = corto(mes - 1);
    return {
      v: m.margen,
      x: i === 0 || mes === 1 ? `${nombre} ${String(anio).slice(2)}` : nombre,
      t: `${nombre} ${anio}${i === e.serieMeses.length - 1 ? ' · en curso' : ''}`,
      n: `${m.entregados} ${plural(m.entregados, 'pedido cerrado', 'pedidos cerrados')}`,
    };
  });
  return { puntos, lo: 0, hi: tope(Math.max(0, ...puntos.map((p) => p.v))), proyeccion: false, nota: `${capital(MESES[leer(e.hoy).getUTCMonth()]!)} va hasta hoy` };
}
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function vistaEstadisticas(e: Estadisticas) {
  const hoy = leer(e.hoy);
  const mes = MESES[hoy.getUTCMonth()]!;
  const { actual, mesAnterior, anioPasado } = e.periodos;
  const mesAntes = MESES[leer(mesAnterior.hasta).getUTCMonth()]!;
  const { actual: a } = e.resumen;
  const desvio = a.materialCotizado ? Math.round(((a.materialUsado / a.materialCotizado) - 1) * 1000) / 10 : null;
  const pasarela = e.formasPago.formas.filter((f) => f.clave.endsWith('_pasarela')).reduce((t, f) => t + f.pct, 0);

  return {
    periodo: {
      titulo: `${capital(mes)} ${hoy.getUTCFullYear()}`,
      detalle: `Del 1 al ${hoy.getUTCDate()} de ${mes}, comparado con los mismos días de ${mesAntes} y de ${mes} del año pasado.`,
      antes: rango(mesAnterior.desde, mesAnterior.hasta),
      anioPasado: rango(anioPasado.desde, anioPasado.hasta, true),
      // Sin datos de un periodo se dice una sola vez para toda la página, no en cada cifra.
      sinMes: !e.resumen.mesAnterior,
      sinAnio: !e.resumen.anioPasado,
      mesAntesCorto: corto(leer(mesAnterior.hasta).getUTCMonth()),
    },
    actualDesde: actual.desde,
    metricas: metricas(e),
    mini: [
      {
        a: '/admin/solicitudes?etapa=esperando-al-cliente', icono: 'quote' as IconName, titulo: 'Cotizaciones sin respuesta',
        texto: `${e.sinRespuesta.cantidad} ${plural(e.sinRespuesta.cantidad, 'publicada', 'publicadas')}${e.sinRespuesta.venceEnDias != null ? ` · ${e.sinRespuesta.venceEnDias === 0 ? 'la primera vence hoy' : `vencen en ${e.sinRespuesta.venceEnDias} ${plural(e.sinRespuesta.venceEnDias, 'día', 'días')}`}` : ''}`,
        valor: dolares(e.sinRespuesta.monto),
      },
      {
        a: '/admin/pedidos', icono: 'package' as IconName, titulo: 'Material usado vs. cotizado',
        texto: desvio == null ? 'Sin pedidos cerrados en el mes' : desvio > 0 ? 'Se gastó más de lo previsto' : 'Se gastó lo previsto o menos',
        valor: desvio == null ? '—' : pct(`${desvio > 0 ? '+' : ''}${desvio.toLocaleString('en-US')}`),
        tono: desvio != null && desvio > 0 ? ('wr' as const) : undefined,
      },
    ],
    formasPago: e.formasPago.formas.map((f) => ({
      nombre: f.nombre, pct: f.pct, monto: dolares(f.monto), color: COLOR[f.clave] ?? 'var(--ink-muted)',
      vs: f.pctAntes == null ? '—' : `${f.pct - f.pctAntes > 0 ? '+' : f.pct - f.pctAntes < 0 ? '−' : ''}${Math.abs(f.pct - f.pctAntes)} pts`,
    })),
    cobradoTotal: dolares(e.formasPago.total),
    pasarelaPct: pasarela,
    ventas: a.ventas,
    porMueble: ranking(e.porMueble),
    porServicio: ranking(e.porServicio),
    telas: e.telas.map((t) => ({ nombre: t.nombre, valor: `${Math.round(t.yardas)} yd`, ancho: Math.round((t.yardas / e.telas[0]!.yardas) * 100) })),
    serieDia: serieDia(e),
    serieMeses: serieMeses(e),
  };
}
