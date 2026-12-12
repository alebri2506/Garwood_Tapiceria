import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TopAdmin } from '../../../app/layout/AdminLayout';
import { ApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { Icon } from '../../../shared/ui/Icon';
import { OrderTimeline } from '../../../shared/ui/OrderTimeline';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { ProduccionPedido } from './ProduccionPedido';
import { cuandoFue, dinero, diaCorto, haceCuanto, pedidosAdminApi, type FichaPedido, type LineaMaterial } from './pedidosAdminApi';
import './pedidosAdmin.css';

const mensaje = (e: unknown, def: string) => (e instanceof ApiError ? e.message : def);
const telefono = (t: string | null) => (t ? t.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3') : '—');
const METODO: Record<string, string> = { efectivo: 'Efectivo', cheque: 'Cheque', zelle: 'Zelle', transferencia: 'Transferencia', tarjeta: 'Tarjeta' };
const TONO_MAT: Record<LineaMaterial['estado'], 'success' | 'warning' | 'danger' | 'info' | 'neutral'> = {
  Reservado: 'success', Llegó: 'success', Retirado: 'neutral', Encargada: 'info', 'Por encargar': 'warning', Faltante: 'danger', Usado: 'success', Perdido: 'danger', 'No se usó': 'neutral',
};
/** Qué pasó con la orden de trabajo y cuándo. */
function ordenTexto(ot: NonNullable<FichaPedido['ot']>) {
  if (ot.fin) return `terminada el ${diaCorto(ot.fin)}`;
  if (ot.inicio) return `${ot.estado.toLowerCase()}, empezó el ${diaCorto(ot.inicio)}`;
  return `${ot.estado.toLowerCase()} el ${diaCorto(ot.emitida)}`;
}
const CHIP: Record<FichaPedido['actividad'][number]['tipo'], string> = { estado: 'Estado', pago: 'Pago', recojo: 'Recojo', fecha: 'Fecha', cotizacion: 'Cotización' };

/**
 * A6b Ficha del pedido con datos reales (CU-C16 · decisiones P): cliente y su saldo, línea de tiempo según el tipo de pedido,
 * cotización, pagos, trabajo (actividades), traslado y actividad. Las acciones son las que permite la máquina de estados.
 * Sin V2 ni cancelación: esos flujos todavía no existen.
 */
export function FichaPedidoConectada({ codigo }: { codigo: string }) {
  const [f, setF] = useState<FichaPedido | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retirando, setRetirando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [fallaRetiro, setFallaRetiro] = useState('');

  const cargar = useCallback(() => {
    pedidosAdminApi.ficha(codigo).then((x) => { setF(x); setError(null); }).catch((e) => setError(mensaje(e, 'No pudimos cargar el pedido.')));
  }, [codigo]);
  useEffect(cargar, [cargar]);
  // Lo que registran el repartidor o el taller desde el celular aparece solo: al volver a esta pestaña y cada minuto.
  useEffect(() => {
    const visible = () => { if (document.visibilityState === 'visible') cargar(); };
    const t = window.setInterval(visible, 60_000);
    document.addEventListener('visibilitychange', visible);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', visible); };
  }, [cargar]);

  const entregar = async () => {
    setGuardando(true); setFallaRetiro('');
    try { await pedidosAdminApi.entregarEnTaller(codigo); setRetirando(false); cargar(); }
    catch (e) { setFallaRetiro(mensaje(e, 'No se pudo guardar. Intente de nuevo.')); }
    finally { setGuardando(false); }
  };

  if (error) return <Alert tone="danger" title="No pudimos abrir el pedido">{error} <Link to="/admin/pedidos">Volver a Pedidos</Link></Alert>;
  if (!f) return <p className="muted" role="status">Cargando el pedido…</p>;

  const traslado = f.tipo.delivery
    ? (f.tipo.conMueble ? 'Delivery: recojo y entrega' : 'Delivery: entrega a domicilio')
    : (f.tipo.conMueble ? 'Lo trae y lo retira el cliente' : 'Lo retira el cliente en el taller');
  const accionRecibir = f.acciones.find((a) => a.id === 'recibir_mueble');
  const accionRetiro = f.acciones.find((a) => a.id === 'entregar_taller');
  const faltan = f.materiales.lineas.filter((l) => !l.ok);
  const usado = f.materiales.lineas.some((l) => ['Usado', 'Perdido', 'No se usó'].includes(l.estado));
  // Lo que falta cobrar sin contar lo que ya se cobró y espera confirmación (p. ej., lo que cobró el repartidor al entregar).
  const porCobrar = Math.max(0, f.pagos.saldo - f.pagos.porConfirmar);
  const entregado = f.estado === 'Entregado' || f.estado === 'Cerrado';
  const en = f.entrega;
  const HORARIO: Record<string, string> = { manana: 'mañana', tarde: 'tarde' };

  return (
    <>
      <TopAdmin
        crumb={<><Link to="/admin/pedidos">Comercial › Pedidos</Link> › {f.codigo}</>}
        titulo={<span className="row" style={{ flexWrap: 'wrap', gap: 10 }}>{f.descripcion} · {f.codigo}<StatusChip status={f.estado} /></span>}
        debajo={
          <div className="muted pd-sub">
            {f.cliente.nombre} · {telefono(f.cliente.telefono)}{f.cliente.direccion ? ` · ${f.cliente.direccion}` : ''} · {traslado}{f.fabricacion ? ' · fabricación a medida' : ''} · <b style={{ color: 'var(--ink)' }}>saldo total del cliente: {dinero(f.cliente.saldoTotal)}</b> ({f.cliente.pedidosAbiertos} {f.cliente.pedidosAbiertos === 1 ? 'pedido abierto' : 'pedidos abiertos'})
          </div>
        }
      />


      <div className="pd-actbar">
        <span className="ov" style={{ marginRight: 6 }}>Acciones según el estado</span>
        {accionRecibir && <Link className="gw-btn gw-btn-primary gw-btn-sm" to={`/admin/taller?pedido=${f.codigo}`} title={accionRecibir.detalle}>{accionRecibir.texto}</Link>}
        {accionRetiro && !retirando && <button type="button" className="gw-btn gw-btn-primary gw-btn-sm" onClick={() => setRetirando(true)}>{accionRetiro.texto}</button>}
        {accionRetiro && retirando && (
          <span className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14 }}>¿El cliente se llevó su pedido?{porCobrar > 0 ? ` Debe ${dinero(porCobrar)}: si paga ahora, regístrelo con «Registrar pago».` : ''}</span>
            <button type="button" className="gw-btn gw-btn-primary gw-btn-sm" disabled={guardando} onClick={() => void entregar()}>{guardando ? 'Guardando…' : 'Sí, se lo llevó'}</button>
            <button type="button" className="gw-btn gw-btn-ghost gw-btn-sm" onClick={() => setRetirando(false)}>Cancelar</button>
          </span>
        )}
        {fallaRetiro && <span style={{ color: 'var(--danger-ink)', fontSize: 14 }}>{fallaRetiro}</span>}
        {porCobrar > 0 && <Link className="gw-btn gw-btn-secondary gw-btn-sm" to="/admin/pagos">Registrar pago</Link>}
        {porCobrar === 0 && f.pagos.porConfirmar > 0 && <Link className="gw-btn gw-btn-secondary gw-btn-sm" to="/admin/pagos">Confirmar pago</Link>}
      </div>


      <div className="card" style={{ padding: 20 }}>
        {f.ciclo.cancelado
          ? <Alert tone="danger" title="Pedido cancelado" compact>Ya no avanza. Queda en el Historial.</Alert>
          : <OrderTimeline steps={f.ciclo.pasos} current={f.ciclo.actual} paused={f.ciclo.pausado} dates={f.ciclo.fechas.map((d) => (d ? diaCorto(d) : ''))} />}
      </div>

      <div className="grid2">
        <section className="card pd-sec" aria-labelledby="pd-cot">
          <div className="between"><h2 id="pd-cot" style={{ fontSize: 17 }}>Cotización aceptada</h2>{f.solicitud && <Link to={`/admin/solicitudes?ver=${f.solicitud}`} className="pd-lnk">Ver la solicitud</Link>}</div>
          {f.cotizacion ? (
            <>
              <div className="pd-ver"><div><b>V{f.cotizacion.version} · {f.cotizacion.codigo}</b><div className="muted" style={{ fontSize: 13 }}>{f.cotizacion.aceptada ? `Aceptada el ${diaCorto(f.cotizacion.aceptada)}${f.cotizacion.medio ? ` · ${f.cotizacion.medio.toLowerCase()}` : ''}` : 'Aceptada'}</div></div><div className="row"><b className="num">{dinero(f.cotizacion.total)}</b><StatusChip status="Aceptada" /></div></div>
              <div className="kv"><span>Precio sugerido · propuesto</span><b>{dinero(f.cotizacion.sugerido)} · {dinero(f.cotizacion.propuesto)}</b></div>
              <div className="kv"><span>Transporte</span><b>{f.cotizacion.transporte > 0 ? dinero(f.cotizacion.transporte) : 'Sin transporte'}</b></div>
              {f.cotizacion.impuesto > 0 && <div className="kv"><span>Impuesto ({f.cotizacion.impuestoPct} %)</span><b>{dinero(f.cotizacion.impuesto)}</b></div>}
              <div className="kv"><span>Adelanto</span><b>{f.cotizacion.adelanto > 0 ? dinero(f.cotizacion.adelanto) : 'Sin adelanto (0 %)'}</b></div>
            </>
          ) : <p className="muted">Sin cotización enlazada (pedido de prueba).</p>}
        </section>

        <section className="card pd-sec" aria-labelledby="pd-pag">
          <div className="between"><h2 id="pd-pag" style={{ fontSize: 17 }}>Pagos y saldo</h2><Link to="/admin/pagos" className="pd-lnk">Ir a Pagos</Link></div>
          <div className="pd-tot">
            <div><span className="ov">Total</span><b className="num">{dinero(f.pagos.total)}</b></div>
            <div><span className="ov">Pagado</span><b className="num" style={{ color: 'var(--success-ink)' }}>{dinero(f.pagos.pagado)}</b></div>
            <div><span className="ov">Saldo</span><b className="num" style={{ color: f.pagos.saldo > 0 ? 'var(--warning-ink)' : 'var(--success-ink)' }}>{dinero(f.pagos.saldo)}</b></div>
          </div>
          {f.pagos.lista.map((m) => (
            <div key={m.id} className="pd-mov">
              <span>{diaCorto(m.fecha)}</span>
              <span>{m.concepto === 'adelanto' ? 'Adelanto' : 'Saldo'} {dinero(m.monto)} · {m.origen === 'pasarela' ? 'tarjeta en línea' : (METODO[m.metodo] ?? m.metodo).toLowerCase()}{m.recibo ? ` · ${m.recibo}` : ''}</span>
              <StatusChip status={m.estado} />
            </div>
          ))}
          {porCobrar > 0 && <div className="pd-mov"><span>{entregado ? 'por cobrar' : 'al entregar'}</span><span>Saldo {dinero(porCobrar)} · {entregado ? 'no se cobró al entregar' : 'se paga antes o al recibir'}</span><StatusChip status="Pendiente" tone={entregado ? 'warning' : 'neutral'} /></div>}
        </section>

        <section className="card pd-sec" aria-labelledby="pd-prod">
          <div className="between"><h2 id="pd-prod" style={{ fontSize: 17 }}>Trabajo</h2><span className="muted" style={{ fontSize: 12.5 }}>{f.avance.hechas} de {f.avance.total} actividades</span></div>
          {f.ot && <div className="kv"><span>Orden de trabajo</span><b>{f.ot.codigo} · {ordenTexto(f.ot)}</b></div>}
          <div className="kv"><span>Materiales</span><b>{f.materiales.completo ? <span className="pd-plz pd-ok">Completos</span> : <a href="#pd-mat" className="pd-plz pd-mid">Faltan {faltan.length} · ver abajo</a>}</b></div>
          {f.etapa && <div className="kv"><span>En esta etapa</span><b>{f.estado} · <span className={f.etapa.largo ? 'pd-plz pd-mid' : undefined}>{haceCuanto(f.etapa).toLowerCase()}</span></b></div>}
          {f.tipo.conMueble && !entregado && f.estado !== 'En reparto' && <div className="kv"><span>Mueble en el taller</span><b>{f.fechaRecepcion ? `Desde el ${diaCorto(f.fechaRecepcion)}` : 'Todavía no llega'}</b></div>}
          {f.estado === 'En reparto' && <div className="kv"><span>Mueble</span><b>En el camión{en ? ` · ${en.salida}` : ''}</b></div>}
          {entregado && <div className="kv"><span>Mueble</span><b>Entregado{en?.registradoEn ? ` el ${diaCorto(en.registradoEn)}` : ''}</b></div>}
          <div className="gw-progress" role="progressbar" aria-valuemin={0} aria-valuemax={f.avance.total} aria-valuenow={f.avance.hechas} aria-label="Avance del trabajo"><span className="gw-progress-fill" style={{ width: `${f.avance.total ? (f.avance.hechas / f.avance.total) * 100 : 0}%` }} /></div>
          {f.muebles.map((m, i) => (
            <div key={i} className="pd-mueble">
              <b>{m.cantidad > 1 ? `${m.cantidad} × ` : ''}{m.tipo} · {m.servicio.toLowerCase()}</b>
              {m.telas.length > 0 && <div className="pd-telas">{m.telas.map((t) => <span key={t.nombre + t.color}><i style={{ background: t.colorHex ?? 'var(--surface-sunken)' }} />{t.nombre}{t.color ? ` · color ${t.color}` : ''} · {t.yardas} yd</span>)}</div>}
              <ol className="pd-acts">{m.actividades.map((a, j) => <li key={j} className={a.hecha ? 'hecha' : undefined}>{a.nombre}{a.hecha && <><span aria-hidden="true"> ✓</span><span className="sr-only"> (hecha)</span></>}</li>)}</ol>
            </div>
          ))}
          <p className="audit" style={{ margin: 0 }}>La orden de trabajo se emitió sola al nacer el pedido; el taller marca cada actividad desde su celular.</p>
        </section>

        <section className="card pd-sec" aria-labelledby="pd-desp">
          <div className="between"><h2 id="pd-desp" style={{ fontSize: 17 }}>Traslado</h2><span className="muted" style={{ fontSize: 12.5 }}>{traslado}</span></div>
          {f.tipo.conMueble && (f.tipo.delivery
            ? (f.recojo
              ? <div className="pd-mov"><span>{f.recojo.tipo === 'en_visita' ? 'en la visita' : `${diaCorto(f.recojo.fecha)} · ${f.recojo.hora}`}</span><span>Recojo{f.recojo.direccion ? ` · ${f.recojo.direccion}` : ''}</span><StatusChip status={f.recojo.estado === 'Realizado' ? 'Realizada' : f.recojo.estado} tone={f.recojo.estado === 'Realizado' ? 'success' : 'info'} /></div>
              : <div className="pd-mov"><span>sin fecha</span><span>Recojo · falta que el cliente elija el día (o agéndelo en la atención)</span><StatusChip status="Pendiente" tone="warning" /></div>)
            : <div className="pd-mov"><span>—</span><span>El cliente trae el mueble al taller</span><StatusChip status={f.fechaRecepcion ? 'Recibido' : 'Pendiente'} tone={f.fechaRecepcion ? 'success' : 'neutral'} /></div>)}
          {!f.tipo.conMueble && <div className="pd-mov"><span>—</span><span>Fabricación a medida: no hay mueble que recoger</span><StatusChip status="No aplica" tone="neutral" /></div>}
          {/* La entrega según su salida (A13 · D4); sin salida, todavía por definir. */}
          {en && en.estado === 'Entregado' ? (
            <div className="pd-mov"><span>{en.registradoEn ? diaCorto(en.registradoEn) : diaCorto(en.fecha!)}</span><span>Entrega · {en.salida}{en.quien ? ` · la registró ${en.quien}` : ''}</span><StatusChip status="Entregada" tone="success" /></div>
          ) : en && en.estado === 'No entregado' ? (
            <div className="pd-mov"><span>{diaCorto(en.fecha!)}</span><span>Entrega · {en.salida} · no se pudo{en.incidencia ? `: ${en.incidencia.toLowerCase()}` : ''}. Volvió a «Por entregar»</span><StatusChip status="No se pudo" tone="danger" /></div>
          ) : en && en.estado === 'Asignado' ? (
            <div className="pd-mov"><span>{diaCorto(en.fecha!)} · {HORARIO[en.horario] ?? en.horario}</span><span>Entrega en la salida {en.salida}</span><StatusChip status={en.estadoSalida === 'En ruta' ? 'En ruta' : 'Programada'} tone="info" /></div>
          ) : en && en.estado === 'Quitado' && !entregado ? (
            <div className="pd-mov"><span>{diaCorto(en.fecha!)}</span><span>Salió de la salida {en.salida}{en.motivo ? ` (${en.motivo.toLowerCase()})` : ''}: está en «Por entregar»</span><StatusChip status="Por reprogramar" tone="warning" /></div>
          ) : !f.tipo.delivery && (f.estado === 'Listo para retiro' || entregado) ? (
            <div className="pd-mov"><span>{entregado ? 'en el taller' : 'desde que terminó'}</span><span>{entregado ? 'Retirado en el taller' : 'Listo para retirar en el taller: el cliente ya tiene el aviso'}</span><StatusChip status={entregado ? 'Entregada' : 'Listo para retiro'} tone={entregado ? 'success' : 'info'} /></div>
          ) : (
            <div className="pd-mov"><span>por definir</span><span>{f.tipo.delivery ? 'Entrega en una salida del camión cuando esté terminado' : 'Retiro en el taller cuando esté terminado'}</span><StatusChip status="Pendiente" tone="neutral" /></div>
          )}
        </section>
      </div>

      {/* Materiales (decisiones Q · antes era la pantalla A7): qué falta para producir y el estado de cada material. */}
      <section className="card pd-sec" aria-labelledby="pd-mat-t" id="pd-mat">
        <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
          <h2 id="pd-mat-t" style={{ fontSize: 17 }}>Materiales</h2>
          <span className="muted" style={{ fontSize: 13 }}>{usado ? 'Lo que usó el taller. El detalle está en Producción' : 'La reserva baja el disponible, no el estante · la tela se encarga por pedido'}</span>
        </div>
        {f.requisitos.length > 0 && <div className="pd-reqs" aria-label="Para entrar a producción">
          <span className="ov">Para entrar a producción</span>
          {f.requisitos.map((r) => (
            <div key={r.id} className={`pl-req ${r.ok === true ? 'ok' : r.ok === false ? 'no' : 'na'}`}>
              <i aria-hidden="true">{r.ok === true ? '✓' : r.ok === false ? '✕' : '—'}</i>
              <div><b>{r.texto}</b><small>{r.detalle}</small></div>
            </div>
          ))}
          {f.fase === 0 && <p className="audit" style={{ margin: 0 }}>Cuando se cumpla todo, el pedido pasa solo a «Listo para producir» y se le avisa al cliente.</p>}
        </div>}
        {f.materiales.lineas.length === 0 ? <p className="muted" style={{ margin: 0 }}>Este pedido no lleva materiales de stock ni tela del taller.</p> : (
          <div className="tbl-box" style={{ boxShadow: 'none' }}>
            <table className="t">
              <thead><tr><th>Material</th><th>Origen</th><th className="r">Necesita</th><th className="r">{usado ? 'Usado o recibido' : 'Disponible'}</th><th>Estado</th></tr></thead>
              <tbody>
                {f.materiales.lineas.map((l, j) => (
                  <tr key={j}>
                    <td><b>{l.nombre}</b>{!l.ok && l.falta > 0 && <div className="pl-falta">Faltan {l.falta} {l.unidad}</div>}</td>
                    <td className="muted">{l.origen !== 'Stock' ? 'Bajo pedido (tela)' : l.estado === 'Reservado' || l.estado === 'Faltante' ? 'Stock (reservado)' : 'Stock'}</td>
                    <td className="r num">{l.necesario} {l.unidad}</td>
                    <td className="r num">{l.disponible} {l.unidad}</td>
                    <td><StatusChip status={l.estado} tone={TONO_MAT[l.estado]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {!usado && f.materiales.lineas.length > 0 && <p className="audit" style={{ margin: 0 }}>Disponible: lo que queda en el estante después de apartar lo de los pedidos anteriores; en tela, lo que ya llegó.</p>}
        {f.materiales.lineas.some((l) => l.estado === 'Por encargar' || l.estado === 'Faltante') && (
          <div className="pd-dec">
            <Icon name="cart" size={20} />
            <span>Hay material por encargar o que no alcanza: se pide en <Link to="/admin/inventario/reponer">Inventario › Reponer</Link>. Cuando marque Llegó, el pedido se revisa solo.</span>
          </div>
        )}
      </section>

      <ProduccionPedido codigo={f.codigo} estado={f.estado} />

      {/* Plegado: repite lo de arriba, pero es donde se ve quién cambió cada estado y por qué. */}
      <details className="card pd-hist">
        <summary><h2 style={{ fontSize: 17 }}>Historial del pedido</h2><span className="pd-hist-n">{f.actividad.length === 1 ? '1 movimiento' : `${f.actividad.length} movimientos`}<Icon name="chevron-down" size={20} /></span></summary>
        {f.actividad.map((a, i) => <div key={i} className="pd-mov"><span>{cuandoFue(a.fecha)}</span><span>{a.texto} <small className="muted">· {a.quien}</small></span><StatusChip status={CHIP[a.tipo]} tone={a.tipo === 'estado' ? 'info' : 'neutral'} /></div>)}
      </details>
      <p className="audit">Cada acción de esta ficha queda en la auditoría con usuario, fecha y hora (A20).</p>
    </>
  );
}
