import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../../../shared/ui/Alert';
import { Icon } from '../../../shared/ui/Icon';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { TextField } from '../../../shared/ui/TextField';
import type { PedidoEnCurso } from './datos';
import { AvisoSiguiente } from './TarjetaPedido';
import { ApiError } from '../../../shared/api/http';
import { pedidosApi } from './pedidosApi';
import { useMisPedidos } from './MisPedidosLayout';

const METODOS = ['Tarjeta', 'Cuenta bancaria', 'Zelle', 'Cheque', 'Efectivo'];
/** Desde que el trabajo terminó ya no se pide la cancelación (02/12 · decisiones AR): el mueble está listo para entregar. */
const SIN_CANCELACION = ['Terminado', 'En reparto', 'Listo para retiro', 'Entregado'];

type Cancelacion = 'no' | 'abierta' | 'enviada';

/** Ficha de un pedido en curso: etapas, avance, datos, cuenta, entrega y cancelación (CU-C15). */
export function DetallePedido({ pedido: p, volver }: { pedido: PedidoEnCurso; volver?: { n: number; ir(): void } }) {
  const [cancelacion, setCancelacion] = useState<Cancelacion>('no');
  const [motivo, setMotivo] = useState('');
  const [errorMotivo, setErrorMotivo] = useState('');
  const enPausa = cancelacion === 'enviada';
  // W7 «No estaré» (decisiones AD).
  const { recargarPedidos } = useMisPedidos();
  const [noEstare, setNoEstare] = useState<'no' | 'abierta' | 'enviando'>('no');
  const [motivoNoEstare, setMotivoNoEstare] = useState('');
  const [fallaNoEstare, setFallaNoEstare] = useState<string | null>(null);
  const avisarNoEstare = async () => {
    setNoEstare('enviando'); setFallaNoEstare(null);
    try { await pedidosApi.noEstare(p.id, motivoNoEstare.trim() || undefined); await recargarPedidos(); }
    catch (e) { setFallaNoEstare(e instanceof ApiError ? e.message : 'No se pudo enviar. Intente de nuevo.'); setNoEstare('abierta'); }
  };
  const prog = p.entrega.programada;
  const c = p.cancelacion;

  const enviar = () => {
    if (!motivo.trim()) { setErrorMotivo('Cuéntenos el motivo para que el taller pueda revisarlo.'); return; }
    setCancelacion('enviada');
  };

  return (
    <>
      {volver && (
        <button type="button" className="gw-btn gw-btn-ghost gw-btn-sm" style={{ alignSelf: 'flex-start' }} onClick={volver.ir}>
          ← Todos mis pedidos en curso ({volver.n})
        </button>
      )}
      <section className="hero" aria-label={`Pedido ${p.id}`}>
        <div className="between" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div className="row" style={{ gap: 14 }}>
            <span className={`thumb ${p.thumb}`} style={{ width: 64, height: 64, borderRadius: 16 }}><Icon name={p.icono} size={28} /></span>
            <div><h2>{p.titulo}</h2><span className="muted" style={{ fontSize: 14 }}>{p.descripcion}</span></div>
          </div>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            <StatusChip status={enPausa ? 'En pausa' : p.estado} size="lg" />
          </div>
        </div>
        <ol className="etapas" style={{ '--etapas': p.etapas.length } as CSSProperties} aria-label="Etapas del pedido">
          {p.etapas.map((s, i) => {
            const hecho = i < p.etapaActual;
            return (
              <li key={s.l} className={hecho ? 'st d' : i === p.etapaActual ? 'st c' : 'st'} aria-current={i === p.etapaActual ? 'step' : undefined}>
                <i aria-hidden="true">{hecho ? '✓' : i + 1}</i><b>{s.l}</b><small>{s.d}</small>
              </li>
            );
          })}
        </ol>
        <AvisoSiguiente
          aviso={enPausa
            ? { quien: 'you', icono: 'pause', texto: 'Su pedido está en pausa mientras el taller revisa la solicitud de cancelación.' }
            : p.siguiente}
        />
        {!enPausa && p.accion && (
          <Link className={`gw-btn gw-btn-${p.accion.tipo}`} style={{ alignSelf: 'flex-start' }} to={p.accion.a}>{p.accion.texto}</Link>
        )}
      </section>

      <div className="cols">
        <div className="stack" style={{ gap: 16 }}>
          <div className="card stack">
            <div className="between"><h3>Qué estamos haciendo</h3><span className="muted" style={{ fontSize: 13 }}>actualizado {p.trabajo.actualizado}</span></div>
            <p style={{ fontSize: 15, lineHeight: '23px' }}>{p.trabajo.texto}</p>
            <div className="gw-progress" role="progressbar" aria-label="Avance del trabajo" aria-valuemin={0} aria-valuemax={p.trabajo.total} aria-valuenow={p.trabajo.hechos}>
              <span className="gw-progress-fill" style={{ width: `${(p.trabajo.hechos / p.trabajo.total) * 100}%` }} />
            </div>
            <span className="muted" style={{ fontSize: 13 }}>{p.trabajo.pie}</span>
            {p.tareas?.map((t) => (
              <div key={t.mueble} className="mp-tareas">
                <b>{t.mueble}</b>
                {t.trabajos.length > 0 && <ul>{t.trabajos.map((x, i) => <li key={i} className={x.hecha ? 'hecha' : ''}><Icon name={x.hecha ? 'check' : 'clock'} size={14} />{x.nombre}{x.hecha && <span className="sr-only"> (hecho)</span>}</li>)}</ul>}
              </div>
            ))}
          </div>
          <div className="card stack">
            <h3>{p.imagenes ? 'Su mueble' : 'Su mueble en el taller'}</h3>
            {p.imagenes?.length
              ? <div className="ph2">{p.imagenes.slice(0, 3).map((u) => <img key={u} src={u} alt="Foto de su mueble" />)}</div>
              : <div className="ph2" aria-hidden="true"><span className="thumb b" /><span className="thumb" /><span className="thumb c" /></div>}
            <small className="muted">{p.fotos}</small>
          </div>
          <div className="card stack">
            <h3>Datos del pedido</h3>
            <dl className="kvs">
              {p.datos.map((d) => (
                <div key={d.l}>
                  <dt>{d.l}</dt>
                  <dd style={d.ok ? { color: 'var(--success-ink)' } : undefined}>{d.a ? <Link to={d.a}>{d.v}</Link> : d.v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <aside className="stack" style={{ gap: 16 }}>
          <div className="card acct">
            <span className="ov">Su cuenta</span>
            <div className="row2"><span>Total</span><b className="num">{p.cuenta.total}</b></div>
            {p.cuenta.pagos.map((x) => (
              <div key={x.l} className="row2"><span>{x.l}</span><b className="num" style={{ color: 'var(--success-ink)' }}>{x.v}</b></div>
            ))}
            {/* Sin saldo, o con lo que falta ya pagado y en revisión: no hay nada que pagar, solo ver los recibos (05/12). */}
            {p.cuenta.sinSaldo ? (
              <>
                <div className="row2 saldo"><b>Saldo</b><b className="num" style={{ color: 'var(--success-ink)' }}>$0 · pagado</b></div>
                <small className="muted">Su pedido está pagado por completo.</small>
                <Link className="gw-btn gw-btn-secondary gw-btn-block" to={`/cliente/pagos?pedido=${p.id}`}>Ver recibos</Link>
              </>
            ) : p.cuenta.enRevision ? (
              <>
                <div className="row2 saldo"><b>Saldo pendiente</b><b className="num">{p.cuenta.saldo}</b></div>
                <small className="muted">Ya informó el pago de lo que falta: el taller lo está revisando.</small>
                <Link className="gw-btn gw-btn-secondary gw-btn-block" to={`/cliente/pagos?pedido=${p.id}`}>Ver pagos y recibos</Link>
              </>
            ) : (
              <>
                <div className="row2 saldo"><b>Saldo pendiente</b><b className="num">{p.cuenta.saldo}</b></div>
                <small className="muted">Puede pagarlo antes de la entrega o al recibir su pedido con:</small>
                <div className="meth">{METODOS.map((m) => <span key={m}>{m}</span>)}</div>
                <Link className="gw-btn gw-btn-primary gw-btn-block" to={`/cliente/pagos?pedido=${p.id}`}>Pagar saldo y ver recibos</Link>
              </>
            )}
          </div>

          <div className="card stack" style={{ gap: 10 }}>
            <div className="between">
              <span className="ov">Fecha y hora de la entrega</span>
              {p.entrega.asignada
                ? <StatusChip status="Asignada" tone="warning" />
                : <span className="pill" style={{ whiteSpace: 'nowrap' }}>Aún no disponible</span>}
            </div>
            <p style={{ fontSize: 14, lineHeight: '21px' }}>{p.entrega.texto}</p>
            {p.entrega.pasos && (
              <ol className="muted" style={{ fontSize: 13, lineHeight: '20px', paddingLeft: 18, margin: 0 }}>
                {p.entrega.pasos.map((x) => <li key={x}>{x}</li>)}
              </ol>
            )}
            {prog?.puedeAvisar && noEstare === 'no' && (
              <button type="button" className="gw-btn gw-btn-secondary gw-btn-block" onClick={() => setNoEstare('abierta')}>No estaré</button>
            )}
            {prog?.puedeAvisar && noEstare !== 'no' && (
              <div className="stack mp-noestare" style={{ gap: 10 }}>
                <p style={{ margin: 0, fontSize: 14, lineHeight: '20px' }}><b>¿No estará ese día?</b> Sacamos su pedido de esta entrega y le avisamos la nueva fecha.</p>
                <TextField label="Motivo (opcional)" value={motivoNoEstare} maxLength={200} onChange={(e) => setMotivoNoEstare(e.target.value)} placeholder="Ej.: viajo ese día" />
                {fallaNoEstare && <Alert tone="danger" title="No se pudo enviar" compact>{fallaNoEstare}</Alert>}
                <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="gw-btn gw-btn-ghost gw-btn-sm" disabled={noEstare === 'enviando'} onClick={() => setNoEstare('no')}>Volver</button>
                  <button type="button" className="gw-btn gw-btn-primary gw-btn-sm" disabled={noEstare === 'enviando'} onClick={() => void avisarNoEstare()}>{noEstare === 'enviando' ? 'Enviando…' : 'Sí, no estaré'}</button>
                </div>
              </div>
            )}
            {prog && !prog.puedeAvisar && (
              <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: '19px' }}>
                {prog.enRuta ? 'Su pedido ya va en camino.' : 'Ya pasó el plazo para cambiarla.'}
              </p>
            )}
            {p.entrega.accion && (
              <Link
                className={p.entrega.accion.tipo === 'primary' ? 'gw-btn gw-btn-primary gw-btn-block' : 'gw-btn gw-btn-ghost gw-btn-sm'}
                to={p.entrega.accion.a}
              >
                {p.entrega.accion.texto}
              </Link>
            )}
          </div>

          {/* Sin «Llamar al taller» (decisiones AR). La cancelación solo mientras el trabajo no terminó. */}
          {cancelacion === 'no' && !SIN_CANCELACION.includes(p.estado) && (
            <div className="card stack" style={{ gap: 8 }}>
              <span className="ov">¿Necesita algo?</span>
              <button type="button" className="gw-btn gw-btn-ghost gw-btn-block lnk-danger" onClick={() => setCancelacion('abierta')}>
                Solicitar cancelación
              </button>
            </div>
          )}

          {cancelacion === 'abierta' && (
            <div className="card stack cancel-card">
              <h3>Solicitar cancelación</h3>
              {c ? (
                <>
                  <p className="muted" style={{ fontSize: 13.5, lineHeight: '20px' }}>{c.explicacion}</p>
                  {c.lineas.map((x) => <div key={x.l} className="ln2"><span className="muted">{x.l}</span><b className="num">{x.v}</b></div>)}
                  <hr className="stitch" />
                  <div className="ln2"><b>Cargo estimado</b><b className="num">{c.cargo}</b></div>
                  <div className="ln2"><span className="muted">Adelanto pagado</span><b className="num">{c.adelanto}</b></div>
                  <div className="ln2"><b>{c.resultado.l}</b><b className="num" style={{ color: 'var(--warning-ink)' }}>{c.resultado.v}</b></div>
                </>
              ) : (
                <p className="muted" style={{ fontSize: 13.5, lineHeight: '20px' }}>
                  Se cobra solo lo hecho hasta hoy (horas, materiales comprados para su pedido y traslados) y se le devuelve el resto.
                  El taller calcula el monto y lo confirma con usted.
                </p>
              )}
              {p.cancelarPorTelefono ? (
                <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: '20px' }}>Avísenos en el taller: calculamos el cargo con usted y le devolvemos el resto.</p>
              ) : (
                <>
                  <TextField
                    label="¿Por qué quiere cancelar?"
                    required
                    value={motivo}
                    error={errorMotivo}
                    onChange={(e) => { setMotivo(e.target.value); setErrorMotivo(''); }}
                  />
                  <button type="button" className="gw-btn gw-btn-danger gw-btn-block" onClick={enviar}>Enviar solicitud</button>
                </>
              )}
              <button type="button" className="gw-btn gw-btn-ghost gw-btn-block" onClick={() => setCancelacion('no')}>Seguir con mi pedido</button>
            </div>
          )}
          {enPausa && (
            <Alert tone="warning" title="Solicitud de cancelación enviada">
              El taller revisará el cargo{c ? ` estimado (${c.cargo})` : ''}, lo confirmará o ajustará con usted y le avisará el monto final.
              Su pedido queda en pausa mientras tanto.
            </Alert>
          )}
        </aside>
      </div>
    </>
  );
}
