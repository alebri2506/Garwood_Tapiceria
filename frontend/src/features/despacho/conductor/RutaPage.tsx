import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { AvisoRegistro } from './ParadaPage';
import { useAuth } from '../../../app/auth/AuthProvider';
import { ingresoDe } from '../../../shared/api/sesion';
import { ErrorCarga, HojaInferior, Puntadas } from '../../../shared/movil/Movil';
import { Icon, type IconName } from '../../../shared/ui/Icon';
import { dinero, direccionDe, esEntrega, textoPiezas, type Parada } from './datos';
import { piezasDe, useSalida, type EstadoParada, type EstadoSalida } from './salida';
import { FiltroDia, lunesDe, sumarDias, VistaOtrosDias, type Vista } from './OtrosDias';

/** Cómo se dice el estado de la salida (la de cada parada es otra cosa: Pendiente · Hecha · No se pudo). */
const SALIDA: Record<EstadoSalida, { texto: string; clase: string; icono: IconName }> = {
  Programada: { texto: 'Sin iniciar', clase: 'gris', icono: 'clock' },
  'En ruta': { texto: 'En ruta', clase: 'azul', icono: 'truck' },
  Cerrada: { texto: 'Terminada', clase: 'verde', icono: 'check' },
};
const PARADA: Record<EstadoParada, { clase: string; icono: IconName }> = {
  Pendiente: { clase: 'gris', icono: 'clock' }, Hecha: { clase: 'verde', icono: 'check' },
  'No se pudo': { clase: 'rojo', icono: 'alert' }, 'Fuera de la ruta': { clase: 'gris', icono: 'x' },
};

/** «0 de 1 recojo hecho» · «1 de 3 paradas hechas»: concuerda en número y género. */
function avance(hechas: number, total: number, soloRecojos: boolean) {
  const [uno, varios, hecho, hechos] = soloRecojos ? ['recojo', 'recojos', 'hecho', 'hechos'] : ['parada', 'paradas', 'hecha', 'hechas'];
  return total === 1 ? `${hechas} de 1 ${uno} ${hecho}` : `${hechas} de ${total} ${varios} ${hechos}`;
}

/** Solo las entregas cobran; un recojo no muestra nada de cobro (decisiones W). */
function cobroDe(p: Parada) {
  if (!esEntrega(p)) return null;
  if (p.saldo > 0) return { texto: `Cobrar ${dinero(p.saldo)}`, clase: 'cobrar' };
  return { texto: p.pagado ? 'Pagado' : 'Sin saldo', clase: 'pagado' };
}

/** Acciones directas de una parada, al alcance del pulgar (48 px). */
function Acciones({ p }: { p: Parada }) {
  return (
    <div className="cd-acciones">
      <a className="mv-btn chico" href={`tel:${p.telefono}`} aria-label={`Llamar a ${p.cliente}`}><Icon name="phone" size={20} />Llamar</a>
      <Link className="mv-btn chico" to={`/conductor/mapa?parada=${p.n}`} aria-label={`Ver en el mapa la parada de ${p.cliente}`}><Icon name="map-pin" size={20} />Ver en el mapa</Link>
    </div>
  );
}

/** Una parada en la línea del día: la hora a la izquierda y la tarjeta a la derecha. */
function TarjetaParada({ p, sigue, ultima }: { p: Parada; sigue: boolean; ultima: boolean }) {
  const { e, estadoDe } = useSalida();
  const estado = estadoDe(p);
  const st = PARADA[estado];
  const r = e.resultados[p.n];
  const c = cobroDe(p);
  const pendiente = estado === 'Pendiente';
  const detalle = r?.enTaller ? 'Ya está en el taller'
    : estado === 'Hecha' ? `${esEntrega(p) ? 'Entregado' : 'Recogido'}${r?.hora ? ` a las ${r.hora}` : ''} · ${textoPiezas(r?.piezas || piezasDe(e, p))}`
      : estado === 'No se pudo' ? r?.incidencia ?? 'No se pudo' : null;
  return (
    <li className={`cd-paso-dia ${st.clase}${sigue ? ' sigue' : ''}${ultima ? ' ultima' : ''}`}>
      <div className="hora" aria-hidden="true"><b>{p.franja.split('–')[0]}</b><span className="punto"><Icon name={st.icono} size={14} strokeWidth={2.5} /></span></div>
      <article className="cd-tarjeta" aria-label={`${p.tipo} · ${p.cliente} · ${p.franja} · ${estado}`}>
        <div className="arriba">
          <span className={`cd-tipo-chip${esEntrega(p) ? ' entrega' : ''}`}><Icon name={esEntrega(p) ? 'package' : 'truck'} size={15} />{p.tipo}</span>
          <span className={`cd-estado ${st.clase}`}><Icon name={st.icono} size={15} strokeWidth={2.5} />{sigue ? 'Sigue' : estado}</span>
        </div>
        <b className="cliente">{p.cliente}</b>
        <span className="donde">{direccionDe(p)}</span>
        <span className="que">{p.mueble} · {textoPiezas(piezasDe(e, p))} · {p.franja}</span>
        {detalle && <span className={`resultado ${st.clase}`}>{detalle}</span>}
        {c && <span className={`cd-cobro ${c.clase}`}>{c.texto}</span>}
        {pendiente && e.estado !== 'Cerrada' && <Acciones p={p} />}
        <Link to={`/conductor/parada/${p.n}`} className={`mv-btn chico${pendiente && e.estado === 'En ruta' ? ' pri' : ''}`}>
          {pendiente && e.estado === 'En ruta' ? (esEntrega(p) ? 'Hacer la entrega' : 'Hacer el recojo') : 'Ver detalle'}<Icon name="chevron-right" size={20} />
        </Link>
      </article>
    </li>
  );
}

/** D1 Hoja de ruta (CU-D03 · rediseño de decisiones W): el día del repartidor, de un vistazo y con una acción a la vez. */
export function RutaPage() {
  const { sesion, salir } = useAuth();
  const navigate = useNavigate();
  const { e, despachar, paradas, siguiente, cargando, error, recargar, deEjemplo } = useSalida();
  const hayEntregas = paradas.some(esEntrega);
  const soloRecojos = paradas.length > 0 && !hayEntregas;
  const [params, setParams] = useSearchParams();
  // Qué día se mira (decisiones X): «Hoy» es donde se trabaja; los demás son solo para consultar.
  const pedida = params.get('vista');
  const vista: Vista = pedida === 'manana' || pedida === 'semana' || pedida === 'fecha' ? pedida : 'hoy';
  const hoyFecha = e.salida.fecha;
  const semana = params.get('s') ?? (hoyFecha ? lunesDe(hoyFecha) : '');
  const fechaElegida = params.get('f') ?? (hoyFecha ? sumarDias(hoyFecha, 1) : '');
  const cambiarVista = (v: Vista) => setParams(v === 'hoy' ? {} : { vista: v }, { replace: true });
  const [saliendo, setSaliendo] = useState(false);
  // Aviso de lo que se acaba de registrar en una parada (decisiones AG): arriba de la hoja de ruta, se cierra solo.
  const { state } = useLocation() as { state: { aviso?: AvisoRegistro } | null };
  const [aviso, setAviso] = useState<AvisoRegistro | null>(state?.aviso ?? null);
  // Se quita del historial para que no vuelva a salir al recargar; el aviso se cierra solo a los 8 s.
  useEffect(() => { if (state?.aviso) navigate('/conductor', { replace: true, state: null }); }, [state, navigate]);
  useEffect(() => {
    if (!aviso) return;
    const t = window.setTimeout(() => setAviso(null), 8000);
    return () => window.clearTimeout(t);
  }, [aviso]);

  const nombre = sesion?.usuario.nombre ?? '';
  const fechaTexto = new Date(`${e.salida.fecha}T12:00:00`).toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long' });
  const dia = fechaTexto.charAt(0).toUpperCase() + fechaTexto.slice(1);
  const hechas = paradas.filter((p) => e.resultados[p.n]).length;
  const todas = paradas.length > 0 && hechas === paradas.length;
  const sacados = e.salida.paradas.filter((p) => e.sacados.includes(p.codigo));
  const enRuta = e.estado === 'En ruta';
  // Un día de solo recojos termina al hacer el último: no pasa por el cierre (no hay cobros que entregar).
  const recojosHechos = soloRecojos && todas;
  const st = SALIDA[recojosHechos ? 'Cerrada' : e.estado];
  const horario = paradas.length ? `${paradas[0]!.franja.split('–')[0]} a ${paradas[paradas.length - 1]!.franja.split('–')[1] ?? ''}` : '';
  const cerrar = async () => { await salir(); navigate(ingresoDe('Conductor'), { replace: true }); };

  return (
    <>
      <header className="movil-top">
        <span className="av" aria-hidden="true">{nombre.charAt(0).toUpperCase()}</span>
        <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>{nombre}</b><div className="sub">{dia}</div></div>
        <button type="button" className="salir" onClick={() => setSaliendo(true)}><Icon name="lock" size={20} />Salir</button>
      </header>

      <div className="movil-body">
        {aviso && (
          <div className={`movil-aviso ${aviso.tono} cd-aviso-registro`} role="status">
            <Icon name={aviso.tono === 'ok' ? 'check' : 'alert'} size={20} strokeWidth={2.5} />
            <span><b>{aviso.titulo}</b><br />{aviso.texto}</span>
            <button type="button" aria-label="Cerrar el aviso" onClick={() => setAviso(null)}><Icon name="x" size={18} /></button>
          </div>
        )}
        {error && <ErrorCarga mensaje={error} onReintentar={recargar} />}
        {cargando && !error && <p className="muted" role="status">Cargando la ruta…</p>}

        {!cargando && !error && hoyFecha && <FiltroDia vista={vista} onCambio={cambiarVista} />}

        {!cargando && !error && hoyFecha && vista !== 'hoy' && (
          <VistaOtrosDias
            vista={vista} hoy={hoyFecha} semana={semana} fecha={fechaElegida}
            onSemana={(l) => setParams({ vista: 'semana', s: l }, { replace: true })}
            onFecha={(f) => setParams({ vista: 'fecha', f }, { replace: true })}
            onHoy={() => cambiarVista('hoy')}
          />
        )}

        {vista === 'hoy' && <>
        {!cargando && !error && (
          <section className="cd-hoy" aria-labelledby="cd-hoy-tit">
            <div className="between">
              <h1 id="cd-hoy-tit">Hoy</h1>
              <span className={`cd-estado grande ${st.clase}`}><Icon name={st.icono} size={16} strokeWidth={2.5} />{st.texto}</span>
            </div>
            {paradas.length === 0 ? (
              <p className="muted">No hay paradas para hoy. Los recojos aparecen aquí el día que el cliente los agendó.</p>
            ) : (
              <>
                <p className="resumen">
                  <b>{paradas.length} {soloRecojos ? (paradas.length === 1 ? 'recojo' : 'recojos') : (paradas.length === 1 ? 'parada' : 'paradas')}</b>
                  {horario && <> · de {horario}</>} · {e.salida.vehiculo}
                </p>
                <div className="cd-avance" aria-label={avance(hechas, paradas.length, soloRecojos)}>
                  <Puntadas hechas={hechas} total={paradas.length} />
                  <span>{avance(hechas, paradas.length, soloRecojos)}</span>
                </div>
                {e.estado === 'Programada' && !recojosHechos && (
                  <p className="paso"><Icon name="info" size={16} />{hayEntregas ? 'Primero valide la carga: confirme las piezas de cada pedido.' : 'No hay nada que cargar: inicie el recorrido y cuente las piezas en cada recojo.'}</p>
                )}
              </>
            )}
          </section>
        )}

        {paradas.length > 0 && (
          <div className="mv-seg" role="group" aria-label="Ver la ruta como">
            <button type="button" className="on" aria-pressed="true"><Icon name="clipboard" size={18} /> Lista</button>
            {/* El mapa se abre a pantalla completa, con su flecha para volver (decisiones AF). */}
            <button type="button" aria-pressed="false" onClick={() => navigate('/conductor/mapa')}><Icon name="map-pin" size={18} /> Mapa</button>
          </div>
        )}

        {paradas.length > 0 && (
          <ol className="cd-dia" aria-label="Paradas de hoy, por hora">
            {paradas.map((p, i) => <TarjetaParada key={p.n} p={p} sigue={siguiente?.n === p.n} ultima={i === paradas.length - 1} />)}
          </ol>
        )}

        {(e.salida.fueraDeRuta.length > 0 || sacados.length > 0) && (
          <section className="cd-fuera">
            <h2>Fuera de esta ruta</h2>
            {sacados.map((p) => (
              <div key={p.codigo} className="item"><b>{p.cliente} · {p.codigo}</b><span>Faltan piezas: se sacó de la ruta. El Administrador y el cliente ya tienen el aviso.</span></div>
            ))}
            {e.salida.fueraDeRuta.map((f) => <div key={f.codigo} className="item"><b>{f.cliente} · {f.codigo}</b><span>{f.motivo}</span></div>)}
          </section>
        )}
        </>}
        {deEjemplo && <p className="audit cd-demo"><Icon name="info" size={16} />Datos de ejemplo: sin conexión al servidor.</p>}
      </div>

      {vista === 'hoy' && paradas.length > 0 && (
        <div className="movil-foot">
          {e.estado === 'Programada' && hayEntregas && <Link to="/conductor/carga" className="mv-btn pri"><Icon name="package" size={22} />Validar la carga</Link>}
          {e.estado === 'Programada' && !hayEntregas && !recojosHechos && <button type="button" className="mv-btn pri" onClick={() => despachar({ tipo: 'iniciar' })}><Icon name="truck" size={22} />Iniciar el recorrido</button>}
          {enRuta && siguiente && <Link to={`/conductor/parada/${siguiente.n}`} className="mv-btn pri"><Icon name="truck" size={22} />Ir a {siguiente.cliente.split(' ')[0]} · {siguiente.franja.split('–')[0]}</Link>}
          {/* Al terminar (decisiones AI): solo el reparto entrega cuentas (lo cobrado y lo que no se entregó); un día de solo recojos no tiene nada que cerrar. */}
          {enRuta && hayEntregas && todas && <Link to="/conductor/cierre" className="mv-btn pri"><Icon name="home" size={22} />Volví al taller: entregar lo cobrado</Link>}
          {recojosHechos && <p className="nota">Recojos hechos: deje los muebles en el taller.</p>}
          {e.estado === 'Cerrada' && !recojosHechos && <p className="nota">Día cerrado. ¡Buen trabajo!</p>}
        </div>
      )}

      {saliendo && (
        <HojaInferior titulo="¿Cerrar sesión?" onCerrar={() => setSaliendo(false)}>
          <p className="audit">{enRuta ? 'Lo que registró ya está guardado. Podrá seguir al volver a entrar.' : 'Para volver a entrar necesitará su contraseña.'}</p>
          <div className="mv-mini">
            <button type="button" className="mv-btn" onClick={() => setSaliendo(false)}>Seguir aquí</button>
            <button type="button" className="mv-btn danger" onClick={cerrar}>Cerrar sesión</button>
          </div>
        </HojaInferior>
      )}
    </>
  );
}
