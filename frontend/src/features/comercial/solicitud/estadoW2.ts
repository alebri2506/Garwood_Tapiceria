// Estado del asistente W2 (CU-C01) y lo que se envía a la API. Las reglas de validación están en validacion.ts.
import type { Catalogo, CodigoAcabado, CodigoServicio, DireccionEnvio, SolicitudEnvio, TelaApi, TipoMuebleApi } from './solicitudApi';

export type OpcionTelaW2 = SolicitudEnvio['tela'];

export interface MuebleW2 {
  uid: number;
  tipoId: number;
  servicio: CodigoServicio;
  acabado: CodigoAcabado;
  cantidad: number;
  medidas: string;
  archivos: File[];
  modoTela: 'una' | 'partes';
  /** "Una tela para todo": la tela elegida (una sola). */
  telas: number[];
  /** "Distintas telas por partes": id de la parte → id de la tela. */
  telaPorParte: Record<number, number>;
  parteActiva: number;
}

/** Dirección elegida: una guardada del cliente (su id) o una nueva escrita aquí. */
export interface DireccionW2 {
  guardadaId: number | null;
  texto: string;
  ubicacion: google.maps.LatLngLiteral | null;
  referencia: string;
  guardar: boolean;
}

export interface EstadoW2 {
  paso: number;
  muebles: MuebleW2[];
  activo: number;
  mismaTela: boolean;
  tela: OpcionTelaW2;
  familia: string;
  telaTraida: string;
  telaBusca: string;
  telaConocida: string;
  traslado: 'delivery' | 'propio';
  dir: DireccionW2;
}

let uid = 1;

export function nuevoMueble(c: Catalogo, codigo = 's3', servicio: CodigoServicio = 'retapizado_espuma'): MuebleW2 {
  const tipo = c.tiposMueble.find((t) => t.codigo === codigo) ?? c.tiposMueble[0]!;
  return {
    uid: uid++, tipoId: tipo.id, servicio, acabado: 'liso', cantidad: 1, medidas: '', archivos: [],
    modoTela: 'una', telas: c.telas[0] ? [c.telas[0].id] : [], telaPorParte: telasPorDefecto(tipo, c.telas), parteActiva: 0,
  };
}

/** Por partes: todas con la primera tela y el asiento con otra, para que se note la diferencia en el dibujo. */
export function telasPorDefecto(tipo: TipoMuebleApi, telas: TelaApi[]): Record<number, number> {
  const a = telas[0]?.id, b = (telas[3] ?? telas[0])?.id;
  return Object.fromEntries(tipo.partes.map((p, i) => [p.id, i === 1 ? b : a]).filter(([, t]) => t != null));
}

export const direccionVacia = (guardadaId: number | null): DireccionW2 => ({ guardadaId, texto: '', ubicacion: null, referencia: '', guardar: true });

export function estadoInicial(c: Catalogo, primeraGuardada: number | null): EstadoW2 {
  return {
    paso: 0, muebles: [nuevoMueble(c)], activo: 0, mismaTela: true, tela: 'local', familia: 'Todas',
    telaTraida: '', telaBusca: '', telaConocida: '',
    traslado: 'delivery', dir: direccionVacia(primeraGuardada),
  };
}

/**
 * «Repetir trabajo» (CU-H05 · decisiones AW): la solicitud nueva con los datos de un pedido anterior. Solo lo que sigue
 * vigente: tipos de mueble y servicios que existen y telas activas del catálogo. Las fotos van vacías: se piden las de hoy.
 */
export function estadoDesde(c: Catalogo, primeraGuardada: number | null, r: {
  muebles: { tipoMuebleId: number; servicio: string; acabado: string | null; cantidad: number; medidas: string | null; modoTela: string | null; telas: { materialId: number; parteId: number | null }[] }[];
  tela: string; mismaTela: boolean; telaDescripcion: string | null; telaConocida: string | null; traslado: string | null; direccionId: number | null;
}, guardadas: number[]): EstadoW2 {
  const base = estadoInicial(c, primeraGuardada);
  const activas = new Set(c.telas.map((t) => t.id));
  const muebles = r.muebles.flatMap((m) => {
    const tipo = c.tiposMueble.find((t) => t.id === m.tipoMuebleId);
    const servicio = c.servicios.find((s) => s.codigo === m.servicio);
    if (!tipo || !servicio) return [];
    const nuevo = nuevoMueble(c, tipo.codigo, servicio.codigo);
    const telas = m.telas.filter((t) => activas.has(t.materialId));
    const porPartes = m.modoTela === 'partes' && telas.some((t) => t.parteId != null);
    return [{
      ...nuevo, cantidad: m.cantidad, medidas: m.medidas ?? '',
      acabado: (c.acabados.find((a) => a.codigo === m.acabado)?.codigo ?? nuevo.acabado),
      modoTela: porPartes ? 'partes' as const : 'una' as const,
      telas: !porPartes && telas[0] ? [telas[0].materialId] : nuevo.telas,
      telaPorParte: porPartes ? { ...nuevo.telaPorParte, ...Object.fromEntries(telas.filter((t) => t.parteId != null).map((t) => [t.parteId!, t.materialId])) } : nuevo.telaPorParte,
    }];
  });
  if (!muebles.length) return base;
  // Si ya se sabe qué tela usó y sigue en el catálogo, se elige del catálogo (sin cita); si la trajo o no llevaba, igual que antes.
  const conTelaCatalogo = r.muebles.some((m) => m.telas.some((t) => activas.has(t.materialId)));
  const tela: OpcionTelaW2 = conTelaCatalogo ? 'catalogo' : r.tela === 'trae' || r.tela === 'sin' ? r.tela : base.tela;
  return {
    ...base, muebles, mismaTela: r.mismaTela, tela,
    telaTraida: tela === 'trae' ? r.telaDescripcion ?? '' : '', telaConocida: r.telaConocida ?? '',
    traslado: r.traslado === 'propio' ? 'propio' : 'delivery',
    dir: r.direccionId != null && guardadas.includes(r.direccionId) ? direccionVacia(r.direccionId) : base.dir,
  };
}

export const tipoDe = (c: Catalogo, m: MuebleW2) => c.tiposMueble.find((t) => t.id === m.tipoId)!;
export const servicioDe = (c: Catalogo, m: MuebleW2) => c.servicios.find((s) => s.codigo === m.servicio)!;
export const necesitaCita = (tela: OpcionTelaW2) => tela === 'local' || tela === 'domicilio';
/** "No lleva tela" solo si ningún mueble necesita tela nueva (solo espuma o estructura). */
export const sinTelaPosible = (c: Catalogo, e: EstadoW2) => e.muebles.every((m) => !servicioDe(c, m).requiereTela);
/** Todos los muebles son nuevos: no hay nada que recoger, solo entregar. */
export const todoFabricacion = (e: EstadoW2) => e.muebles.every((m) => m.servicio === 'fabricacion');
export const hayRecojo = (e: EstadoW2) => e.muebles.some((m) => m.servicio !== 'fabricacion');
/** Con la misma tela para varios muebles de distinto tipo no hay partes comunes: solo "una tela para todo". */
export const porPartesPosible = (e: EstadoW2) => e.muebles.length === 1 || !e.mismaTela;

/**
 * Sin paso «Tela» (decisiones Z): si ningún mueble necesita tela (solo espuma o estructura), la solicitud queda «No lleva
 * tela» sola y el paso se salta. Por dentro los pasos siguen numerados 0 muebles · 1 tela · 2 traslado · 3 revisar.
 */
export const saltaTela = (e: EstadoW2) => e.tela === 'sin';
/** Paso interno → posición en la barra de pasos (sin «Tela», traslado y revisar suben uno). */
export const pasoVisible = (e: EstadoW2, paso = e.paso) => (saltaTela(e) && paso >= 2 ? paso - 1 : paso);
/** Posición en la barra de pasos → paso interno. */
export const pasoInterno = (e: EstadoW2, visible: number) => (saltaTela(e) && visible >= 1 ? visible + 1 : visible);
/** El paso siguiente o anterior, saltando «Tela» cuando no corresponde. */
export const pasoVecino = (e: EstadoW2, dir: 1 | -1) => {
  const n = e.paso + dir;
  return saltaTela(e) && n === 1 ? n + dir : n;
};

export function pasosDe(e: EstadoW2) {
  if (saltaTela(e)) return ['Mueble y fotos', 'Traslado', 'Revisar y enviar'];
  if (e.tela === 'local') return ['Mueble y fotos', 'Tela', 'Cita en el local'];
  if (e.tela === 'domicilio') return ['Mueble y fotos', 'Tela', 'Visita a domicilio'];
  return ['Mueble y fotos', 'Tela', 'Traslado', 'Revisar y enviar'];
}

export const etiquetaMueble = (c: Catalogo, m: MuebleW2) => `${m.cantidad > 1 ? `${m.cantidad} × ` : ''}${tipoDe(c, m).nombre}`;
export const nombreServicio = (c: Catalogo, m: MuebleW2) => servicioDe(c, m).nombre.replace(' (desde una foto)', '');

/** El mueble cuyas telas se editan: con la misma tela, siempre el primero. */
export const muebleDeTela = (e: EstadoW2) => (e.mismaTela ? 0 : e.activo);

export function textoTelaW2(c: Catalogo, e: EstadoW2) {
  const m = e.muebles[muebleDeTela(e)]!;
  switch (e.tela) {
    case 'trae': return 'La trae el cliente';
    case 'local': return 'La elige en el local (cita)';
    case 'domicilio': return 'La elige en su casa (visita)';
    case 'sin': return 'No lleva (su servicio no la necesita)';
    default: {
      if (m.modoTela === 'partes' && porPartesPosible(e)) {
        const n = new Set(Object.values(m.telaPorParte)).size;
        return `${n} ${n === 1 ? 'tela' : 'telas'} por partes`;
      }
      return c.telas.find((t) => t.id === m.telas[0])?.nombre ?? 'Elija una tela';
    }
  }
}

export function textoTraslado(e: EstadoW2) {
  if (e.tela === 'local') return 'Lo definimos en la cita';
  if (e.tela === 'domicilio') return 'Lo definimos en la visita';
  if (todoFabricacion(e)) return e.traslado === 'delivery' ? 'Entrega a domicilio' : 'Lo recojo en el taller';
  return e.traslado === 'delivery' ? 'Delivery (recojo y entrega)' : 'Lo llevo y lo recojo yo';
}

/** Resumen de W2 (decisiones A.7): el día y la hora del recojo los elige el cliente cuando se confirma su pago. */
export const textoRecojo = (_c: Catalogo, _e: EstadoW2) => 'Lo elige al confirmarse el pago';

export function direccionEnvio(d: DireccionW2): DireccionEnvio {
  if (d.guardadaId != null) return { tipo: 'guardada', id: d.guardadaId };
  return {
    tipo: 'nueva', texto: d.texto.trim(), referencia: d.referencia.trim() || undefined, guardar: d.guardar,
    ...(d.ubicacion ? { latitud: d.ubicacion.lat, longitud: d.ubicacion.lng } : {}),
  };
}

/**
 * Lo que se envía a POST /solicitudes. Solo viaja lo que corresponde a la opción elegida.
 * Con cita en el local o visita, va también el turno elegido en W3 / W3b (último paso).
 */
export function construirEnvio(c: Catalogo, e: EstadoW2, cita?: SolicitudEnvio['cita']): { datos: SolicitudEnvio; fotos: File[][] } {
  const catalogo = e.tela === 'catalogo';
  const base = e.muebles[0]!;
  const datos: SolicitudEnvio = {
    tela: e.tela,
    mismaTela: e.muebles.length === 1 || e.mismaTela,
    muebles: e.muebles.map((m) => {
      const fuente = e.mismaTela ? base : m;
      const partes = catalogo && fuente.modoTela === 'partes' && porPartesPosible(e);
      return {
        tipoMuebleId: m.tipoId,
        servicio: m.servicio,
        acabado: m.servicio === 'fabricacion' ? m.acabado : undefined,
        cantidad: m.cantidad,
        medidas: m.medidas.trim() || undefined,
        modoTela: catalogo ? (partes ? 'partes' : 'una') : undefined,
        telas: !catalogo ? [] : partes
          ? tipoDe(c, m).partes.map((p) => ({ materialId: m.telaPorParte[p.id]!, parteId: p.id }))
          : fuente.telas.slice(0, 1).map((materialId) => ({ materialId })),
      };
    }),
  };
  if (e.tela === 'trae') datos.telaDescripcion = e.telaTraida.trim() || undefined;
  if (necesitaCita(e.tela)) datos.telaDescripcion = e.telaBusca.trim() || undefined;
  if (catalogo) datos.telaConocida = e.telaConocida.trim() || undefined;
  if (necesitaCita(e.tela) && cita) datos.cita = cita;
  if (!necesitaCita(e.tela)) {
    datos.traslado = e.traslado;
    if (e.traslado === 'delivery') {
      datos.direccion = direccionEnvio(e.dir);
    }
  }
  return { datos, fotos: e.muebles.map((m) => m.archivos) };
}
