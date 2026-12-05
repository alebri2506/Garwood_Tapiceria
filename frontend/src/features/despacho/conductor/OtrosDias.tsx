import { useCallback, useEffect, useState } from 'react';
import { ErrorCarga } from '../../../shared/movil/Movil';
import { Icon, type IconName } from '../../../shared/ui/Icon';
import { dinero, direccionDe, esEntrega, type PiezaLista } from './datos';
import { conductorApi, type AgendaApi, type ParadaApi } from './conductorApi';

/**
 * D1 · Ver otros días (decisiones X): el repartidor mira lo que le toca mañana, en una semana o en una fecha, y lo que
 * hizo en los últimos días. SOLO PARA MIRAR: aquí no hay botones para registrar; eso se hace el mismo día, en «Hoy».
 */
export type Vista = 'hoy' | 'manana' | 'semana' | 'fecha';

/** 'AAAA-MM-DD' ± n días (en UTC: la fecha no se corre por la zona horaria). */
export function sumarDias(fecha: string, n: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Lunes de la semana de una fecha (la semana va de lunes a domingo). */
export function lunesDe(fecha: string) {
  const dow = new Date(`${fecha}T12:00:00Z`).getUTCDay(); // 0 = domingo
  return sumarDias(fecha, dow === 0 ? -6 : 1 - dow);
}
const largo = (f: string) => {
  const t = new Date(`${f}T12:00:00Z`).toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const corto = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '');

/** Selector de días: Hoy (donde se trabaja) · Mañana · Semana · Fecha. */
export function FiltroDia({ vista, onCambio }: { vista: Vista; onCambio(v: Vista): void }) {
  const ops: { v: Vista; texto: string }[] = [{ v: 'hoy', texto: 'Hoy' }, { v: 'manana', texto: 'Mañana' }, { v: 'semana', texto: 'Semana' }, { v: 'fecha', texto: 'Fecha' }];
  return (
    <div className="mv-seg cd-filtro" role="group" aria-label="Qué día ver">
      {ops.map((o) => (
        <button key={o.v} type="button" className={vista === o.v ? 'on' : ''} aria-pressed={vista === o.v} onClick={() => onCambio(o.v)}>{o.texto}</button>
      ))}
    </div>
  );
}

/** Cómo se lee cada parada cuando solo se mira: lo que viene está «Agendado»; lo pasado, cómo terminó. */
function estadoConsulta(p: ParadaApi, pasado: boolean): { texto: string; clase: string; icono: IconName; detalle: string | null } {
  const r = p.resultado;
  if (p.estado === 'Realizado') {
    return { texto: 'Hecho', clase: 'verde', icono: 'check', detalle: r?.enTaller ? 'Ya está en el taller' : `${esEntrega(p) ? 'Entregado' : 'Recogido'}${r?.hora ? ` a las ${r.hora}` : ''}${r?.piezas ? ` · ${r.piezas} ${r.piezas === 1 ? 'pieza' : 'piezas'}` : ''}${r?.quien ? ` · ${r.quien}` : ''}` };
  }
  if (p.estado === 'Fallido') return { texto: 'No se pudo', clase: 'rojo', icono: 'alert', detalle: `${r?.incidencia ?? 'No se pudo'}${r?.detalle ? `: ${r.detalle}` : ''}` };
  return pasado
    ? { texto: 'Sin registrar', clase: 'ambar', icono: 'alert', detalle: 'No se registró ese día. Avise al Administrador.' }
    : { texto: 'Agendado', clase: 'azul', icono: 'calendar', detalle: null };
}

/** «2 entregas · 1 recojo»: cuántas de cada una (solo las que hay). */
function cuantas(ps: ParadaApi[]) {
  const e = ps.filter(esEntrega).length;
  const r = ps.length - e;
  return [e && `${e} ${e === 1 ? 'entrega' : 'entregas'}`, r && `${r} ${r === 1 ? 'recojo' : 'recojos'}`, !ps.length && '0 paradas'].filter(Boolean).join(' · ');
}

function ListaCorta({ titulo, lista }: { titulo: string; lista: PiezaLista[] }) {
  const total = lista.reduce((t, x) => t + x.cantidad, 0);
  return (
    <details className="cd-piezas-consulta">
      <summary>{titulo} ({total})<Icon name="chevron-down" size={18} /></summary>
      <ul>{lista.map((x, i) => <li key={`${x.nombre}-${i}`}><span>{x.nombre}{x.agregada ? ' · agregada' : ''}</span><b>{x.cantidad}</b></li>)}</ul>
    </details>
  );
}

function TarjetaConsulta({ p, pasado, ultima }: { p: ParadaApi; pasado: boolean; ultima: boolean }) {
  const st = estadoConsulta(p, pasado);
  const entrega = esEntrega(p);
  const registradas = p.resultado?.lista;
  return (
    <li className={`cd-paso-dia ${st.clase === 'azul' ? 'gris' : st.clase}${ultima ? ' ultima' : ''}`}>
      <div className="hora" aria-hidden="true"><b>{p.franja.split('–')[0]}</b><span className="punto"><Icon name={st.icono} size={14} strokeWidth={2.5} /></span></div>
      <article className="cd-tarjeta" aria-label={`${p.tipo} · ${p.cliente} · ${p.franja} · ${st.texto}`}>
        <div className="arriba">
          <span className={`cd-tipo-chip${entrega ? ' entrega' : ''}`}><Icon name={entrega ? 'package' : 'truck'} size={15} />{p.tipo}</span>
          <span className={`cd-estado ${st.clase}`}><Icon name={st.icono} size={15} strokeWidth={2.5} />{st.texto}</span>
        </div>
        <b className="cliente">{p.cliente}</b>
        <span className="donde">{direccionDe(p)}</span>
        {p.referencia && <span className="que">Referencia: {p.referencia}</span>}
        <span className="que">{p.mueble} · {p.franja}</span>
        {/* En una entrega que viene: lo que tendrá que cobrar (solo el saldo, nunca costos · RG-08). */}
        {entrega && p.estado === 'Programado' && p.saldo > 0 && <span className="cd-cobro cobrar">Cobrar {dinero(p.saldo)}</span>}
        {st.detalle && <span className={`resultado ${st.clase}`}>{st.detalle}</span>}
        {registradas?.length ? <ListaCorta titulo={entrega ? 'Piezas entregadas' : 'Piezas recogidas'} lista={registradas} />
          : p.lista?.length ? <ListaCorta titulo={entrega ? 'Piezas que lleva' : 'Piezas que se esperan'} lista={p.lista} /> : null}
        {/* «Llamar» solo sirve antes de ir: no en días pasados ni en un recojo ya registrado (hecho o que no se pudo). */}
        {!pasado && p.estado !== 'Realizado' && p.estado !== 'Fallido' && (
          <div className="cd-acciones">
            <a className="mv-btn chico" href={`tel:${p.telefono}`} aria-label={`Llamar a ${p.cliente}`}><Icon name="phone" size={20} />Llamar</a>
          </div>
        )}
      </article>
    </li>
  );
}

/**
 * La consulta de otros días. `hoy` sale de la ruta del día (la fecha del negocio que dio la API). La semana y la fecha
 * elegidas viven en la dirección (?s= · ?f=) para que «atrás» del celular vuelva a lo mismo.
 */
export function VistaOtrosDias({ vista, hoy, semana, fecha, onSemana, onFecha, onHoy }: {
  vista: Exclude<Vista, 'hoy'>; hoy: string; semana: string; fecha: string;
  onSemana(lunes: string): void; onFecha(f: string): void; onHoy(): void;
}) {
  const [datos, setDatos] = useState<AgendaApi | null>(null);
  const [error, setError] = useState('');
  const [historial, setHistorial] = useState(7);
  // Entregas | Recojos, igual que en «Hoy» (decisiones AM): si no elige, se abre en el tipo que tiene paradas.
  const [elegido, setElegido] = useState<'entregas' | 'recojos' | null>(null);
  const [desde, hasta] = vista === 'manana' ? [sumarDias(hoy, 1), sumarDias(hoy, 1)] : vista === 'semana' ? [semana, sumarDias(semana, 6)] : [fecha, fecha];
  const limite = sumarDias(hoy, -historial);
  const muyAtras = hasta < limite;

  const cargar = useCallback(() => {
    setDatos(null); setError('');
    return conductorApi.agenda(desde, hasta)
      .then((r) => { setDatos(r); setHistorial(r.historialDias); return true; })
      .catch((x: Error) => { setError(x.message); return false; });
  }, [desde, hasta]);
  useEffect(() => { if (!muyAtras) void cargar(); }, [cargar, muyAtras]);

  const total = datos?.dias.reduce((t, d) => t + d.paradas.length, 0) ?? 0;
  const todas = datos?.dias.flatMap((d) => d.paradas) ?? [];
  const nEntregas = todas.filter(esEntrega).length;
  const nRecojos = todas.length - nEntregas;
  const tipo = elegido ?? (nEntregas || !nRecojos ? 'entregas' : 'recojos');
  const delTipo = (ps: ParadaApi[]) => ps.filter((p) => (tipo === 'entregas') === esEntrega(p));
  const dias = (datos?.dias ?? []).map((d) => ({ ...d, paradas: delTipo(d.paradas) })).filter((d) => d.paradas.length > 0);
  const titulo = vista === 'manana' ? largo(desde) : vista === 'semana' ? `Semana del ${corto(desde)} al ${corto(hasta)}` : largo(fecha);
  const etiquetaDia = (f: string) => (f === hoy ? `Hoy · ${largo(f)}` : f === sumarDias(hoy, 1) ? `Mañana · ${largo(f)}` : f === sumarDias(hoy, -1) ? `Ayer · ${largo(f)}` : largo(f));

  return (
    <>
      <section className="cd-hoy" aria-labelledby="cd-otro-tit">
        <div className="between">
          <h1 id="cd-otro-tit" className="cd-tit-otro">{titulo}</h1>
          <span className="cd-estado grande gris"><Icon name="search" size={16} strokeWidth={2.5} />Solo consulta</span>
        </div>
        {vista === 'semana' && (
          <div className="cd-semana" role="group" aria-label="Cambiar de semana">
            <button type="button" className="mv-btn chico" disabled={sumarDias(semana, -1) < limite} onClick={() => onSemana(sumarDias(semana, -7))} aria-label="Semana anterior">
              <Icon name="chevron-right" size={20} className="cd-gira" />Anterior
            </button>
            {semana !== lunesDe(hoy) && <button type="button" className="cd-enlace" onClick={() => onSemana(lunesDe(hoy))}>Esta semana</button>}
            <button type="button" className="mv-btn chico" onClick={() => onSemana(sumarDias(semana, 7))} aria-label="Semana siguiente">Siguiente<Icon name="chevron-right" size={20} /></button>
          </div>
        )}
        {vista === 'fecha' && (
          <label className="cd-fecha">
            <span>Elija el día</span>
            <input type="date" className="gw-input" value={fecha} min={limite} onChange={(e) => { if (e.target.value) onFecha(e.target.value); }} />
          </label>
        )}
        {datos && !error && (
          <p className="resumen"><b>{cuantas(datos.dias.flatMap((d) => d.paradas))}</b>{vista === 'semana' && total > 0 ? ` en ${datos.dias.length} ${datos.dias.length === 1 ? 'día' : 'días'}` : ''}</p>
        )}
      </section>

      {muyAtras && <p className="muted" role="status">Solo puede ver hasta {historial} {historial === 1 ? 'día' : 'días'} atrás. Para fechas anteriores, consulte al Administrador.</p>}
      {error && <ErrorCarga mensaje={error} onReintentar={cargar} />}
      {!datos && !error && !muyAtras && <p className="muted" role="status">Cargando…</p>}
      {datos && !error && total === 0 && (
        <p className="muted cd-vacio">{vista === 'semana' ? 'No hay entregas ni recojos esa semana.' : 'No hay entregas ni recojos ese día.'}</p>
      )}

      {datos && !error && total > 0 && (
        <div className="mv-seg" role="group" aria-label="Qué paradas ver">
          {(['entregas', 'recojos'] as const).map((t) => (
            <button key={t} type="button" className={tipo === t ? 'on' : ''} aria-pressed={tipo === t} onClick={() => setElegido(t)}>
              <Icon name={t === 'entregas' ? 'package' : 'truck'} size={18} />{t === 'entregas' ? 'Entregas' : 'Recojos'} ({t === 'entregas' ? nEntregas : nRecojos})
            </button>
          ))}
        </div>
      )}
      {datos && !error && total > 0 && dias.length === 0 && (
        <p className="muted cd-vacio">{`No hay ${tipo} ${vista === 'semana' ? 'esa semana' : 'ese día'}.`}</p>
      )}

      {dias.map((d) => (
        <section key={d.fecha} className="cd-dia-consulta" aria-labelledby={`cd-d-${d.fecha}`}>
          <div className="between">
            <h2 id={`cd-d-${d.fecha}`}>{etiquetaDia(d.fecha)}</h2>
            <span className="muted">{cuantas(d.paradas)}</span>
          </div>
          {d.fecha === hoy && <button type="button" className="mv-btn chico pri" onClick={onHoy}><Icon name="truck" size={20} />Ir a la ruta de hoy</button>}
          <ol className="cd-dia" aria-label={`Paradas del ${largo(d.fecha)}`}>
            {d.paradas.map((p, i) => <TarjetaConsulta key={`${p.tipo}-${p.id}`} p={p} pasado={d.fecha < hoy} ultima={i === d.paradas.length - 1} />)}
          </ol>
        </section>
      ))}
    </>
  );
}
