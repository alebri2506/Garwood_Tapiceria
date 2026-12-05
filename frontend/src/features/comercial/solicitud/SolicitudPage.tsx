import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../../shared/api/http';
import { MapsProvider } from '../../../shared/maps/MapsProvider';
import { Alert } from '../../../shared/ui/Alert';
import { WizardSteps } from '../../../shared/ui/WizardSteps';
import { borradorW2 } from './borrador';
import {
  construirEnvio, estadoDesde, estadoInicial, etiquetaMueble, hayRecojo, necesitaCita, nombreServicio, pasoInterno, pasosDe, pasoVecino, pasoVisible, textoRecojo, textoTelaW2, textoTraslado,
  type EstadoW2,
} from './estadoW2';
import { PasoMuebles, PasoTelaW2, PasoTrasladoW2, type PropsPaso } from './PasosW2';
import { solicitudApi, type Catalogo, type DireccionGuardada, type SolicitudCreada } from './solicitudApi';
import { pasoDeCampo, validarPaso, type Errores } from './validacion';
import { pedidosApi, type PedidoAnteriorDto } from '../pedidos/pedidosApi';
import './solicitud.css';

/**
 * W2 Solicitar cotización (CU-C01): guarda la solicitud en la API con sus muebles, fotos, tela y traslado.
 * Con cita en el local o visita, el último paso es W3 / W3b: ahí se envía la solicitud junto con el turno.
 */
export function SolicitudPage() {
  const [carga, setCarga] = useState<{ c: Catalogo; guardadas: DireccionGuardada[]; base: PedidoAnteriorDto | null } | { error: string } | null>(null);
  const [intento, setIntento] = useState(0);
  // «Repetir trabajo» (decisiones AW): ?repetir=PED-0004 precarga los datos de ese pedido.
  const [params] = useSearchParams();
  const repetir = params.get('repetir');

  useEffect(() => {
    let vigente = true;
    setCarga(null);
    Promise.all([solicitudApi.catalogo(), solicitudApi.direcciones(), repetir ? pedidosApi.paraRepetir(repetir).catch(() => null) : Promise.resolve(null)])
      .then(([c, guardadas, base]) => vigente && setCarga({ c, guardadas, base }))
      .catch((err) => vigente && setCarga({ error: err instanceof ApiError ? err.message : 'No pudimos cargar el formulario. Intente de nuevo.' }));
    return () => { vigente = false; };
  }, [intento, repetir]);

  if (!carga) return <p className="muted" role="status">Cargando el formulario…</p>;
  if ('error' in carga) {
    return (
      <Alert tone="danger" title="No pudimos abrir la solicitud">
        {carga.error} <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" onClick={() => setIntento((x) => x + 1)}>Reintentar</button>
      </Alert>
    );
  }
  return <Asistente key={carga.base?.codigo ?? 'nueva'} c={carga.c} guardadas={carga.guardadas} base={carga.base} />;
}

function Asistente({ c, guardadas, base }: { c: Catalogo; guardadas: DireccionGuardada[]; base: PedidoAnteriorDto | null }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Al volver desde W3 / W3b ("Atrás" o un paso hecho) se recupera lo llenado, en el paso pedido.
  const [e, setE] = useState<EstadoW2>(() => {
    const b = borradorW2.leer();
    const paso = Number(params.get('paso'));
    if (b && params.has('paso') && paso >= 0 && paso <= 1) return { ...b.e, paso };
    borradorW2.limpiar();
    if (base?.repetir) return estadoDesde(c, guardadas[0]?.id ?? null, base.repetir, guardadas.map((g) => g.id));
    return estadoInicial(c, guardadas[0]?.id ?? null);
  });
  const [errores, setErrores] = useState<Errores>({});
  const [enviando, setEnviando] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [creada, setCreada] = useState<SolicitudCreada | null>(null);
  const set = (cambio: Partial<EstadoW2>) => {
    setE((x) => ({ ...x, ...cambio }));
    setFalla(null);
  };

  // El paso más lejano al que llegó el cliente: el resumen solo muestra lo que ya vio y eligió
  // (la tela viene marcada por defecto, pero no cuenta como elegida hasta llegar a ese paso).
  const [alcanzado, setAlcanzado] = useState(e.paso);
  useEffect(() => { setAlcanzado((a) => Math.max(a, e.paso)); }, [e.paso]);
  const pasos = pasosDe(e);
  const cita = necesitaCita(e.tela);
  const ultimo = cita ? 1 : 3;

  // Al cambiar de paso, el foco y la vista vuelven arriba para que se lea el paso nuevo.
  const tituloRef = useRef<HTMLHeadingElement>(null);
  const primerRender = useRef(true);
  useEffect(() => {
    if (primerRender.current) { primerRender.current = false; return; }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    tituloRef.current?.focus({ preventScroll: true });
  }, [e.paso]);

  /** Muestra los errores; si hay, lleva al paso y al mueble del primero. Devuelve true si no hay errores. */
  const mostrarErrores = (errs: Errores, paso: number) => {
    setErrores(errs);
    const primero = Object.keys(errs)[0];
    if (!primero) return true;
    const mueble = /^muebles\.(\d+)/.exec(primero);
    setE((x) => ({ ...x, paso, activo: mueble ? +mueble[1]! : x.activo }));
    setFalla('Revise lo marcado en rojo para continuar.');
    setTimeout(() => document.querySelector('.w2-error, .gw-field.is-invalid')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
    return false;
  };

  const continuar = () => {
    if (mostrarErrores(validarPaso(c, e, e.paso), e.paso)) set({ paso: pasoVecino(e, 1) });
  };

  /** Con cita: nada se envía todavía; lo llenado pasa a W3 / W3b, donde se elige el turno y se envía todo junto. */
  const irACita = () => {
    for (let paso = 0; paso <= 1; paso++) {
      if (!mostrarErrores(validarPaso(c, e, paso), paso)) return;
    }
    borradorW2.guardar({ e, c });
    navigate(e.tela === 'local' ? '/cliente/cita?nueva=1' : '/cliente/visita?nueva=1');
  };

  const enviar = async () => {
    for (let paso = 0; paso <= Math.min(ultimo, 2); paso++) {
      if (!mostrarErrores(validarPaso(c, e, paso), paso)) return;
    }
    setEnviando(true);
    setFalla(null);
    try {
      const { datos, fotos } = construirEnvio(c, e);
      setCreada(await solicitudApi.enviar(datos, fotos));
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errores).length) {
        const [campo] = Object.keys(err.errores);
        // Sin paso «Tela», un error de tela se corrige cambiando el servicio (paso 0).
        const paso = pasoDeCampo(campo!);
        mostrarErrores(err.errores, paso === 1 && e.tela === 'sin' ? 0 : paso);
        setFalla(err.message);
      } else {
        setFalla(err instanceof ApiError ? err.message : 'No pudimos enviar la solicitud. Intente de nuevo.');
      }
    } finally {
      setEnviando(false);
    }
  };

  // Lo que falta en el paso actual, calculado en vivo: mientras haya algo, «Continuar» queda deshabilitado.
  const faltan = validarPaso(c, e, e.paso);
  const pendientes = [...new Set(Object.keys(faltan).map((k) => /^muebles\.(\d+)\./.exec(k)?.[1]).filter((x) => x != null).map(Number))];
  const bloqueado = Object.keys(faltan).length > 0;

  const props: PropsPaso = { c, e, set, errores, guardadas, pendientes };
  const totalArchivos = e.muebles.reduce((t, m) => t + m.archivos.length, 0);
  const fabricacion = e.muebles.length === 1 && e.muebles[0]!.servicio === 'fabricacion';

  return (
    <MapsProvider>
      <div className="whead">
        <div>
          <div className="crumb">Nueva solicitud</div>
          <h1 ref={tituloRef} tabIndex={-1}>Solicitar cotización</h1>
        </div>
      </div>
      {/* Repetir trabajo (decisiones AW): el pedido anterior solo como referencia; las fotos se piden nuevas. */}
      {base && !creada && (
        <div className="card w2-repetir" role="note">
          <div className="w2-repetir-fotos" aria-hidden="true">
            {base.fotoAntes ? <img src={base.fotoAntes} alt="" /> : <span />}
            {base.fotoDespues ? <img src={base.fotoDespues} alt="" /> : <span />}
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <b>Basado en su pedido {base.codigo} · {base.descripcion}</b>
            <span className="muted" style={{ fontSize: 14, lineHeight: '20px' }}>
              Ya llenamos los datos de ese pedido: revíselos y cambie lo que quiera. Suba fotos de cómo está su mueble hoy;
              la cotización se hace con los precios de hoy.
            </span>
          </div>
        </div>
      )}
      <div className="card" style={{ padding: 20 }}>
        <WizardSteps steps={pasos} current={Math.min(pasoVisible(e), pasos.length - 1)} onStep={creada ? undefined : (paso) => set({ paso: pasoInterno(e, paso) })} />
      </div>

      <div className="wcols">
        <div className="wl">
          {e.paso === 0 && <PasoMuebles {...props} />}
          {e.paso === 1 && <PasoTelaW2 {...props} />}
          {e.paso === 2 && !cita && <PasoTrasladoW2 {...props} />}
          {e.paso === 3 && !cita && (
            <section className="card stack" aria-labelledby="w2-rev">
              <h2 id="w2-rev" className="w2-h2">Revise y envíe</h2>
              <p className="muted">Revise el resumen de su solicitud antes de enviarla.</p>
              {creada ? (
                <>
                  <Alert tone="success" title={`Solicitud ${creada.codigo} enviada`}>Le avisaremos por correo y aquí mismo cuando su cotización esté lista.</Alert>
                  <Link className="gw-btn gw-btn-secondary" style={{ alignSelf: 'flex-start' }} to="/cliente/pedidos/solicitudes">Ir a Mis pedidos › Solicitudes</Link>
                </>
              ) : (
                <Alert tone="info" title="Siguiente: su cotización" compact>El taller la arma con sus fotos y le avisa por correo y aquí mismo.</Alert>
              )}
            </section>
          )}

          {falla && <Alert tone="danger" title="No se pudo continuar" compact>{falla}</Alert>}

          {!creada && (
            <div className="between w2-pie">
              {e.paso > 0
                ? <button type="button" className="gw-btn gw-btn-ghost" disabled={enviando} onClick={() => set({ paso: pasoVecino(e, -1) })}>Atrás</button>
                : <Link className="gw-btn gw-btn-ghost" to="/cliente/pedidos/solicitudes">Atrás</Link>}
              {e.paso < ultimo && (
                <button type="button" className="gw-btn gw-btn-primary gw-btn-lg" disabled={bloqueado} onClick={continuar}>Continuar</button>
              )}
              {e.paso === ultimo && (
                <button type="button" className="gw-btn gw-btn-primary gw-btn-lg" disabled={enviando} onClick={cita ? irACita : enviar}>
                  {enviando ? 'Enviando…' : e.tela === 'local' ? 'Elegir día y hora de la cita' : e.tela === 'domicilio' ? 'Elegir día de la visita' : 'Enviar solicitud'}
                </button>
              )}
            </div>
          )}
          {e.paso === ultimo && cita && <p className="audit">Su solicitud se envía cuando confirme el día{e.tela === 'local' ? ' y la hora' : ''}, en el siguiente paso.</p>}
        </div>

        <aside className="wr" aria-label="Resumen de su solicitud">
          <div className="card stack" style={{ gap: 10 }}>
            <span className="ov">Resumen de su solicitud</span>
            {e.muebles.length > 1
              ? e.muebles.map((m, i) => <div key={m.uid} className="kv"><span>Mueble {i + 1}</span><b>{etiquetaMueble(c, m)} · {nombreServicio(c, m).toLowerCase()}</b></div>)
              : (
                <>
                  <div className="kv"><span>Mueble</span><b>{etiquetaMueble(c, e.muebles[0]!)}</b></div>
                  <div className="kv"><span>Servicio</span><b>{nombreServicio(c, e.muebles[0]!)}</b></div>
                </>
              )}
            {fabricacion && <div className="kv"><span>Acabado</span><b>{c.acabados.find((a) => a.codigo === e.muebles[0]!.acabado)?.nombre}</b></div>}
            <div className="kv"><span>Fotos</span><b>{totalArchivos === 0 ? 'Ninguna aún' : `${totalArchivos} ${totalArchivos === 1 ? 'archivo' : 'archivos'}`}</b></div>
            <hr className="stitch" />
            {/* Sin tela (decisiones Z) ya se sabe desde el servicio: no hay nada que elegir ni cita. */}
            <div className="kv"><span>Tela</span>{alcanzado >= 1 || e.tela === 'sin' ? <b>{textoTelaW2(c, e)}</b> : <b className="w2-pendiente">Por elegir</b>}</div>
            {/* Con cita, el traslado se define en la cita (se sabe al elegir la tela); sin cita, en el paso Traslado. */}
            <div className="kv"><span>Traslado</span>{(cita ? alcanzado >= 1 : alcanzado >= 2) ? <b>{textoTraslado(e)}</b> : <b className="w2-pendiente">Por elegir</b>}</div>
            {!cita && alcanzado >= 2 && e.traslado === 'delivery' && hayRecojo(e) && <div className="kv"><span>Recojo</span><b>{textoRecojo(c, e)}</b></div>}
            <div className="kv"><span>Cita</span>{alcanzado >= 1 || e.tela === 'sin'
              ? <b>{e.tela === 'domicilio' ? 'Visita a domicilio sin costo · la elige en el siguiente paso' : e.tela === 'local' ? 'En el local · la elige en el siguiente paso' : 'No necesita'}</b>
              : <b className="w2-pendiente">Por elegir</b>}</div>
          </div>
        </aside>
      </div>
    </MapsProvider>
  );
}
