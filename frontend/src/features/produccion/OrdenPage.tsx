import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../../shared/api/http';
import { ErrorCarga, Puntadas, Toast, type Aviso } from '../../shared/movil/Movil';
import { Icon } from '../../shared/ui/Icon';
import { StatusChip } from '../../shared/ui/StatusChip';
import { HojaActividad } from './HojaActividad';
import { HojaPausa } from './HojasOrden';
import { cifra, cuanto, momento, tallerApi, type Actividad, type Orden, type TelaOrden } from './tallerApi';
import './taller.css';
import { Dialogo } from '../../shared/ui/Dialogo';

type Hoja =
  | { tipo: 'actividad'; n: number }
  | { tipo: 'pausar' }
  | null;
const PESTANAS = ['Actividades', 'Datos'] as const;

/** Cabecera de T2 y T3: volver, título y subtítulo. */
export function CabeceraOrden({ volver, etiqueta, titulo, sub }: { volver: string; etiqueta: string; titulo: string; sub: string }) {
  return (
    <header className="movil-top tl-top">
      <Link to={volver} className="volver" aria-label={etiqueta}><Icon name="arrow-left" size={24} /></Link>
      <div className="tit"><h1>{titulo}</h1><div className="sub">{sub}</div></div>
    </header>
  );
}

/** T2 Orden de trabajo (celular): datos para trabajar, actividades con horas reales y materiales del pedido. */
export function OrdenPage() {
  const codigo = String(useParams().codigo);
  const [o, setO] = useState<Orden | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<(typeof PESTANAS)[number]>('Actividades');
  const [hoja, setHoja] = useState<Hoja>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = useCallback(() => tallerApi.orden(codigo)
    .then((x) => { setO(x); setError(''); return true; })
    .catch((e: Error) => { setError(e.message); return false; }), [codigo]);
  useEffect(() => { void cargar(); }, [cargar]);

  /** Ejecuta una acción, muestra el resultado y recarga la orden (el servidor decide el estado). */
  const hacer = async (accion: () => Promise<unknown>, ok: (r: unknown) => Aviso | null, seguirAbierta = false) => {
    setOcupado(true);
    try {
      const r = await accion();
      if (!seguirAbierta) setHoja(null);
      setAviso(ok(r));
      await cargar();
    } catch (e) {
      setAviso({ tono: 'err', texto: e instanceof ApiError ? Object.values(e.errores)[0] ?? e.message : 'No se pudo guardar. Revise la señal e intente de nuevo.' });
    } finally {
      setOcupado(false);
    }
  };
  const bien = (texto: string) => (): Aviso => ({ tono: 'ok', texto });
  const cerrarHoja = () => setHoja(null);

  if (!o) {
    return (
      <>
        <CabeceraOrden volver="/taller" etiqueta="Volver a las órdenes del taller" titulo={codigo} sub={error ? 'No se pudo abrir' : 'Cargando la orden…'} />
        {error && <div className="movil-body"><ErrorCarga mensaje={error} onReintentar={cargar} /></div>}
      </>
    );
  }

  const trabajando = o.puede.trabajar;
  const hechas = o.actividades.filter((a) => a.hecha).length;
  const pendientes = o.actividades.length - hechas;
  const sinRegistrar = o.actividades.filter((a) => a.hecha && faltan(a) > 0).length;
  const p = cuanto(o.estado, o.etapa);
  const act = hoja?.tipo === 'actividad' ? o.actividades.find((a) => a.n === hoja.n) : undefined;

  return (
    <>
      <CabeceraOrden volver="/taller" etiqueta="Volver a las órdenes del taller" titulo={o.descripcion} sub={`${o.codigo}, ${o.cliente}`} />
      <section className="tl-resumen" aria-label="Resumen de la orden">
        <div className="between"><div className={`tl-plazo ${p.tono}`}><Icon name={p.tono ? 'alert' : 'clock'} size={20} />{p.texto}</div><StatusChip status={o.estado} /></div>
        <Puntadas oscura hechas={hechas} total={o.actividades.length} pausa={o.estado === 'En pausa'} />
        <div className="between"><span>{hechas} de {o.actividades.length} actividades</span><span className="num">{cifra(o.horas.reales)} de {cifra(o.horas.plan)} h</span></div>
      </section>

      <div className="tl-pestanas">
        <div className="mv-seg" role="tablist" aria-label="Secciones de la orden">
          {PESTANAS.map((x) => <button key={x} type="button" role="tab" aria-selected={tab === x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{x}</button>)}
        </div>
      </div>

      <div className="movil-body">
        {o.puede.iniciar && <div className="mv-ban"><Icon name="info" size={22} /><div><b>Todavía no empezó</b><p>Revise los datos y toque «Iniciar trabajo» cuando empiece.</p></div></div>}
        {o.pausa && (
          <div className="mv-ban warn"><Icon name="pause" size={22} /><div><b>En pausa: {o.pausa.motivo}</b><p>{o.pausa.detalle ? `${o.pausa.detalle}. ` : ''}{o.pausa.quien ? `La pausó ${o.pausa.quien}, ` : 'Desde '}{momento(o.pausa.desde)}. El Administrador ya fue avisado.</p></div></div>
        )}
        {tab === 'Datos' && <Datos o={o} />}
        {tab === 'Actividades' && <Actividades o={o} ocupado={ocupado} onTocar={(act) => setHoja({ tipo: 'actividad', n: act.n })} />}
      </div>

      {(o.puede.iniciar || o.puede.reanudar || trabajando) && (
        <div className="movil-foot">
          {o.puede.iniciar && <button type="button" className="mv-btn pri" disabled={ocupado} onClick={() => hacer(() => tallerApi.iniciar(codigo), bien('Trabajo iniciado. Se avisó al cliente.'))}>Iniciar trabajo</button>}
          {o.puede.reanudar && <button type="button" className="mv-btn pri" disabled={ocupado} onClick={() => hacer(() => tallerApi.reanudar(codigo), bien('Trabajo reanudado.'))}>Reanudar trabajo</button>}
          {trabajando && (
            <>
              {!o.puede.terminar && <p className="nota">{pendientes > 0 ? `Para terminar ${pendientes === 1 ? 'falta 1 actividad' : `faltan ${pendientes} actividades`}` : `Falta registrar los materiales de ${sinRegistrar} ${sinRegistrar === 1 ? 'actividad' : 'actividades'}`}</p>}
              <div className="mv-mini uno-dos">
                <button type="button" className="mv-btn" disabled={ocupado} onClick={() => setHoja({ tipo: 'pausar' })}><Icon name="pause" size={20} />Pausar</button>
                {o.puede.terminar
                  ? <Link className="mv-btn pri" to={`/taller/${codigo}/terminar`}><Icon name="check" size={22} />Terminar trabajo</Link>
                  : <button type="button" className="mv-btn pri" disabled>Terminar trabajo</button>}
              </div>
            </>
          )}
        </div>
      )}

      {aviso && <Toast aviso={aviso} onCerrar={() => setAviso(null)} />}

      {hoja?.tipo === 'actividad' && act && (
        <HojaActividad key={act.n} act={act} trabajando={trabajando} motivosSinUso={o.motivosSinUso} ocupado={ocupado} onCerrar={cerrarHoja}
          onMarcar={(horas) => hacer(() => tallerApi.marcar(codigo, act.n, { hecha: true, horas }), bien(`${act.nombre}: hecha en ${cifra(horas)} h.`))}
          onRegistrar={(materiales) => hacer(() => tallerApi.registrar(codigo, act.n, materiales), (r) => ((r as { adicional?: boolean }).adicional ? { tono: 'warn', texto: 'Hubo consumo adicional: se avisó al Administrador.' } : null), true)}
          onQuitar={() => hacer(() => tallerApi.marcar(codigo, act.n, { hecha: false }), bien(`${act.nombre}: quedó sin marcar. Los materiales siguen registrados.`))} />
      )}
      {hoja?.tipo === 'pausar' && <HojaPausa motivos={o.motivosPausa} ocupado={ocupado} onCerrar={cerrarHoja} onGuardar={(motivo, detalle) => hacer(() => tallerApi.pausar(codigo, motivo, detalle), bien('Orden en pausa. Se avisó al Administrador.'))} />}
    </>
  );
}

// ---------------------------------------------------------------- Actividades

/** Materiales de la actividad que todavía no se registran. */
const faltan = (a: Actividad) => a.materiales.filter((m) => m.cantidad == null).length;
const cuantos = (n: number) => `${n} ${n === 1 ? 'material' : 'materiales'}`;
function resumen(a: Actividad) {
  if (a.hecha) return `Hecha en ${cifra(a.horasReales ?? 0)} h${a.quien ? ` por ${a.quien}` : ''}`;
  const n = a.materiales.length;
  return `${cifra(a.horasPlan)} h planificadas${n === 0 ? '' : faltan(a) === 0 ? ', materiales retirados' : `, ${cuantos(n)}`}`;
}

function Actividades({ o, ocupado, onTocar }: { o: Orden; ocupado: boolean; onTocar(a: Actividad): void }) {
  const trabajando = o.puede.trabajar;
  const sigue = trabajando ? o.actividades.find((a) => !a.hecha)?.n : undefined;
  // Con varios muebles, cada actividad va bajo el suyo.
  const grupos: { mueble: string; lista: Actividad[] }[] = [];
  for (const a of o.actividades) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.mueble === a.mueble) ultimo.lista.push(a); else grupos.push({ mueble: a.mueble, lista: [a] });
  }
  return (
    <>
      {grupos.map((g, i) => (
        <section key={i} className="tl-lista">
          {grupos.length > 1 && <h2>{g.mueble}</h2>}
          {g.lista.map((a) => (
            <button key={a.n} type="button" className={`tl-act${a.hecha ? ' hecha' : ''}${a.n === sigue ? ' sigue' : ''}`} disabled={ocupado} onClick={() => onTocar(a)}>
              <span className="box"><Icon name="check" size={22} strokeWidth={2.5} /></span>
              <span className="txt">
                <b>{a.nombre}</b>
                <small>{resumen(a)}</small>
                {a.hecha && faltan(a) > 0 && <small className="falta">Falta registrar {cuantos(faltan(a))}</small>}
              </span>
              {a.n === sigue && <em>Sigue</em>}
              {a.hecha && <span className="sr-only">Hecha</span>}
            </button>
          ))}
        </section>
      ))}
      {trabajando && <div className="tl-pronto"><Icon name="alert" size={20} />Reportar daño oculto<span className="pill">Pronto</span></div>}
    </>
  );
}

/**
 * La tela del pedido, solo para consultar (S.8): se mide y se compra al cotizar y es del cliente, así que el taller no la
 * registra. Si no alcanza, se pausa la orden por «Espera de tela». Lo anotado antes de la versión final (S.8) se sigue viendo.
 */
function Tela({ t }: { t: TelaOrden }) {
  return (
    <div className="tl-mat" style={{ padding: 0, border: 0 }}>
      <div className="tl-tela">
        <span className="sw" style={t.colorHex ? { background: t.colorHex } : undefined} />
        <div><div className="nom">{t.nombre}{t.color ? ` ${t.color}` : ''}</div><span className="muted">{t.llego ? 'En el taller' : 'Todavía no llega'}</span></div>
        <b className="num">{cifra(t.yardas)} yd</b>
      </div>
      {t.retazos > 0 && <div className="cta"><span>Sobró (retazo para el cliente)</span><b>{cifra(t.retazos)} yd</b></div>}
      {t.perdidas > 0 && <div className="cta"><span>Se arruinó</span><b>{cifra(t.perdidas)} yd</b></div>}
    </div>
  );
}

// ---------------------------------------------------------------- Datos

function Datos({ o }: { o: Orden }) {
  const [foto, setFoto] = useState<string | null>(null);
  return (
    <>
      <div className="movil-card">
        {o.trabajo.map((t, i) => (
          <div key={i} className="tl-dato">
            <span>{t.mueble}</span>
            <b>{t.servicio}</b>
            {t.medidas && <div>Medidas: {t.medidas}</div>}
            {t.acabado && <div>Acabado: {t.acabado}</div>}
          </div>
        ))}
        {o.notas.length > 0 && <div className="tl-dato"><span>Notas</span>{o.notas.length === 1 ? <b>{o.notas[0]}</b> : <ul className="tl-notas">{o.notas.map((n, i) => <li key={i}>{n}</li>)}</ul>}</div>}
      </div>
      {o.telas.length > 0 && (
        <>
          <h2>Tela del pedido</h2>
          <div className="movil-card" style={{ gap: 16 }}>{o.telas.map((t) => <Tela key={t.materialId} t={t} />)}</div>
        </>
      )}
      {o.fotos.length > 0 && (
        <>
          <h2>Fotos del mueble</h2>
          <div className="tl-fotos">{o.fotos.map((f, i) => <button key={f} type="button" aria-label={`Ampliar foto ${i + 1}`} onClick={() => setFoto(f)}><img src={f} alt="" loading="lazy" /></button>)}</div>
        </>
      )}
      {o.materiales.length > 0 && (
        <>
          <div><h2>Materiales de la orden</h2><p className="audit">Lo retirado hasta ahora. Se registran en cada actividad.</p></div>
          <div className="movil-card">
            {o.materiales.map((m) => (
              <div key={m.materialId} className="between" style={{ alignItems: 'flex-start', fontSize: 15, lineHeight: '21px' }}>
                <span>{m.nombre}</span>
                <b className="num" style={{ whiteSpace: 'nowrap', color: m.adicional ? 'var(--warning-ink)' : undefined }}>{cifra(m.retirado - m.devuelto)} de {cifra(m.plan)} {m.unidad}</b>
              </div>
            ))}
          </div>
        </>
      )}
      {foto && (
        <Dialogo className="tl-visor" aria-label="Foto del mueble" onClick={() => setFoto(null)} onCerrar={() => setFoto(null)}>
          <img src={foto} alt="Foto del mueble enviada por el cliente" />
          <button type="button" aria-label="Cerrar foto" onClick={() => setFoto(null)}><Icon name="x" size={26} /></button>
        </Dialogo>
      )}
    </>
  );
}
