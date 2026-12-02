import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TopAdmin } from '../../app/layout/AdminLayout';
import { ApiError } from '../../shared/api/http';
import { Alert } from '../../shared/ui/Alert';
import { Icon } from '../../shared/ui/Icon';
import { StatusChip } from '../../shared/ui/StatusChip';
import { panelApi, type PanelHoy } from './panelApi';
import { vistaPanel, type Fila } from './vista';
import './panel.css';

/** Cada cuánto se vuelve a leer el panel mientras está abierto (el día avanza: recojos, entregas, pagos). */
const REFRESCO_MS = 60_000;

function FilaPunto({ f }: { f: Fila }) {
  const contenido = (
    <>
      <span className={`p-dot p-dot-${f.punto}`} aria-hidden="true" />
      <div><b>{f.titulo}</b><span>{f.detalle}</span></div>
      <StatusChip status={f.chip.texto} tone={f.chip.tono} />
    </>
  );
  return f.a ? <Link className="p-li" to={f.a}>{contenido}</Link> : <div className="p-li">{contenido}</div>;
}

function Tarjeta({ id, titulo, enlace, children }: { id: string; titulo: string; enlace: { texto: string; a: string }; children: React.ReactNode }) {
  return (
    <section className="card stack p-card" aria-labelledby={id}>
      <div className="between"><h2 id={id}>{titulo}</h2><Link to={enlace.a}>{enlace.texto}</Link></div>
      {children}
    </section>
  );
}

/** A1 Panel de hoy: lo que pasa hoy en el taller y lo que necesita una decisión ahora. Los resultados del mes están en A21. */
export function PanelPage() {
  const [datos, setDatos] = useState<PanelHoy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(() => panelApi.hoy()
    .then((d) => { setDatos(d); setError(null); })
    .catch((e) => setError(e instanceof ApiError ? e.message : 'No pudimos cargar el panel. Intente de nuevo.')), []);
  useEffect(() => {
    void cargar();
    const t = window.setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, REFRESCO_MS);
    return () => window.clearInterval(t);
  }, [cargar]);

  const v = datos ? vistaPanel(datos) : null;

  return (
    <>
      <TopAdmin
        crumb={v ? <>Hoy · {v.ahora.fecha} · <b className="num">{v.ahora.hora}</b></> : 'Hoy'}
        titulo="Hoy en el taller"
        debajo={<p className="muted" style={{ marginTop: 4 }}>Primero, lo que necesita una decisión suya.</p>}
      >
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <Link className="search" to="/admin/historial"><Icon name="search" size={18} />Buscar cliente, teléfono, mueble o tela…</Link>
          <Link className="gw-btn gw-btn-secondary" to="/admin/estadisticas"><Icon name="trending-up" size={18} />Estadísticas del mes</Link>
        </div>
      </TopAdmin>

      {error && (
        <Alert tone="danger" title="No pudimos cargar el panel">
          {error} <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" onClick={() => void cargar()}>Reintentar</button>
        </Alert>
      )}
      {!v && !error && <p className="muted" role="status">Cargando el panel…</p>}

      {v && (
        <>
          <section className="p-now" aria-labelledby="p-now">
            <div className="p-now-h">
              <h2 id="p-now">Atención ahora</h2>
              <span className="muted">{v.atencion.length ? `${v.atencion.length} ${v.atencion.length === 1 ? 'asunto' : 'asuntos'} · ordenados por urgencia` : 'Nada urgente por ahora'}</span>
            </div>
            {v.atencion.length > 0 && (
              <div className="p-acts">
                {v.atencion.map((x) => (
                  <div key={x.titulo} className={`p-act p-act-${x.tono}`}>
                    <span className="p-ai"><Icon name={x.icono} /></span>
                    <div className="p-at"><b>{x.titulo}</b><span>{x.detalle}</span></div>
                    <div className="p-ab">
                      {x.acciones.map((a) => <Link key={a.texto} className={`gw-btn gw-btn-sm ${a.primaria ? 'gw-btn-primary' : 'gw-btn-secondary'}`} to={a.a}>{a.texto}</Link>)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="p-cnt5" aria-label="El día en números">
            {v.dia.map((c) => (
              <Link key={c.etiqueta} className={c.mal ? 'p-c p-c-mal' : 'p-c'} to={c.a}>
                <span className="p-lb">{c.etiqueta}</span>
                <span className="p-vl">{c.valor}{c.de && <small>{c.de}</small>}</span>
                {c.avance != null && <span className="p-br" aria-hidden="true"><i style={{ width: `${Math.round(c.avance * 100)}%` }} /></span>}
                <span className="p-ft">{c.pie}</span>
              </Link>
            ))}
          </section>

          <div className="grid2">
            <Tarjeta id="p-agenda" titulo="Agenda de hoy" enlace={{ texto: 'Ver agenda', a: '/admin/agenda' }}>
              {v.agenda.length > 1 ? (
                <ol className="p-tl">
                  {v.agenda.map((c) => (
                    c.ahora
                      ? <li key="ahora" className="p-ahora" aria-label={`Ahora, ${c.hora}`}><b className="num">{c.hora}</b><div /></li>
                      : (
                        <li key={`${c.hora}-${c.titulo}`} className={c.hecha ? 'p-hecha' : undefined}>
                          <b className="num">{c.hora}</b>
                          <div><b>{c.titulo}</b><span>{c.detalle}</span></div>
                          {c.estado && <StatusChip status={c.estado} />}
                        </li>
                      )
                  ))}
                </ol>
              ) : <p className="muted">No hay citas hoy.</p>}
            </Tarjeta>

            <Tarjeta id="p-salidas" titulo="Salidas de hoy" enlace={{ texto: 'Ver salida', a: '/admin/salidas' }}>
              {v.salidas.resumen.map((r) => <p key={r} className="muted">{r}</p>)}
              {v.salidas.filas.length > 0
                ? <div>{v.salidas.filas.map((f) => <FilaPunto key={f.titulo} f={f} />)}</div>
                : <p className="muted">Hoy no hay entregas ni recojos.</p>}
            </Tarjeta>

            <Tarjeta id="p-taller" titulo="Taller hoy" enlace={{ texto: 'Ver pedidos', a: '/admin/pedidos' }}>
              <div className="p-trio">
                <div><b className="num">{v.taller.trio.enTrabajo}</b><span>en trabajo</span></div>
                <div><b className="num">{v.taller.trio.terminados}</b><span>terminados hoy</span></div>
                <div className={v.taller.trio.enRiesgo ? 'p-w' : undefined}><b className="num">{v.taller.trio.enRiesgo}</b><span>en riesgo</span></div>
              </div>
              {v.taller.alertas.length > 0 && <div>{v.taller.alertas.map((f) => <FilaPunto key={f.titulo + f.chip.texto} f={f} />)}</div>}
            </Tarjeta>

            <Tarjeta id="p-material" titulo="Material que se acaba" enlace={{ texto: 'Qué pedir', a: '/admin/inventario/reponer' }}>
              {v.material.length > 0 ? (
                <div className="p-mtbox" role="region" aria-label="Material que se acaba, en tabla" tabIndex={0}>
                  <table className="p-mt">
                    <thead><tr><th>Material</th><th>Hay</th><th>Reservado para pedidos</th><th>Llega en</th></tr></thead>
                    <tbody>
                      {v.material.map((m) => (
                        <tr key={m.nombre} className={`p-mt-${m.tono}`}>
                          <td><b>{m.nombre}</b></td>
                          <td className="num">{m.hay}</td>
                          <td className="num">{m.reservado}</td>
                          <td>{m.llega}{m.pedir && <> <Link to="/admin/inventario/reponer">Pedir</Link></>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="muted">Todo el material alcanza.</p>}
              <p className="audit">«Reservado» = lo que los pedidos aceptados ya necesitan. Si «hay» no alcanza, el material aparece aquí el mismo día.</p>
            </Tarjeta>

            <Tarjeta id="p-pagos" titulo="Pagos por confirmar" enlace={{ texto: 'Revisar', a: '/admin/pagos' }}>
              {v.pagos.length > 0
                ? <div>{v.pagos.map((f) => <FilaPunto key={f.titulo} f={f} />)}</div>
                : <p className="muted">No hay pagos por confirmar.</p>}
              <p className="audit">Tarjeta y cuenta bancaria se confirman solas. Solo Zelle y cheque necesitan su revisión.</p>
            </Tarjeta>

            <Link className="card stack p-go" to="/admin/estadisticas">
              <span className="p-gi"><Icon name="trending-up" /></span>
              <h2>¿Cómo va el mes?</h2>
              <p className="muted">Ventas, cobros y margen comparados con el mes anterior y con el mismo mes del año pasado; formas de pago en porcentaje y lo que más se vende.</p>
              <span className="p-go-a">Abrir estadísticas →</span>
            </Link>
          </div>
        </>
      )}
    </>
  );
}
