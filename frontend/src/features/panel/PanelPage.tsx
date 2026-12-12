import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { TopAdmin } from '../../app/layout/AdminLayout';
import { ApiError } from '../../shared/api/http';
import { Alert } from '../../shared/ui/Alert';
import { Icon } from '../../shared/ui/Icon';
import { StatusChip } from '../../shared/ui/StatusChip';
import { Ayuda } from '../../shared/ui/Ayuda';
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

/** Un bloque del tablero: título, enlace a su pantalla y, si hace falta, una nota de ayuda. Sin tarjeta propia. */
function Bloque({ id, titulo, enlace, ayuda, ancho, children }: {
  id: string; titulo: string; enlace: { texto: string; a: string }; ayuda?: ReactNode; ancho?: boolean; children: ReactNode;
}) {
  return (
    <section className={ancho ? 'pz-sec pz-sec-ancha' : 'pz-sec'} aria-labelledby={id}>
      <div className="pz-sec-h">
        <h2 id={id}>{titulo}</h2>
        {ayuda && <Ayuda tema={titulo}>{ayuda}</Ayuda>}
        <Link className="pz-ir" to={enlace.a}>{enlace.texto}<Icon name="chevron-right" size={14} /></Link>
      </div>
      {children}
    </section>
  );
}

/** Lo vacío se dice en una línea, sin caja. */
const Vacio = ({ children }: { children: ReactNode }) => <p className="pz-vacio">{children}</p>;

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
    <div className="pz">
      <TopAdmin
        crumb={v ? <>Hoy · {v.ahora.fecha} · <b className="num">{v.ahora.hora}</b></> : 'Hoy'}
        titulo="Hoy en el taller"
      >
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <Link className="gw-btn gw-btn-secondary" to="/admin/historial"><Icon name="search" size={18} />Buscar en el historial</Link>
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
          <section className="pz-now" aria-labelledby="p-now">
            <div className="pz-now-h">
              <h2 id="p-now">Atención ahora</h2>
              <span className="muted">{v.atencion.length ? `${v.atencion.length} ${v.atencion.length === 1 ? 'asunto' : 'asuntos'} · del más urgente al menos` : 'Nada urgente por ahora'}</span>
            </div>
            {v.atencion.length > 0 && (
              <ul className="pz-acts">
                {v.atencion.map((x) => (
                  <li key={x.titulo} className={`pz-act pz-act-${x.tono}`}>
                    <span className="pz-ai"><Icon name={x.icono} size={18} /></span>
                    <div className="pz-at"><b>{x.titulo}</b><span>{x.detalle}</span></div>
                    <div className="pz-ab">
                      {x.acciones.map((a) => <Link key={a.texto} className={`gw-btn gw-btn-sm ${a.primaria ? 'gw-btn-primary' : 'gw-btn-secondary'}`} to={a.a}>{a.texto}</Link>)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="pz-cifras" aria-label="El día en números">
            {v.dia.map((c) => (
              <Link key={c.etiqueta} className={c.mal ? 'pz-c pz-c-mal' : 'pz-c'} to={c.a}>
                <span className="pz-lb">{c.etiqueta}</span>
                <span className="pz-vl">{c.valor}{c.de && <small>{c.de}</small>}</span>
                <span className="pz-ft">{c.pie}</span>
              </Link>
            ))}
          </section>

          <div className="pz-board">
            <Bloque id="p-agenda" titulo="Agenda de hoy" enlace={{ texto: 'Agenda', a: '/admin/agenda' }}>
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
              ) : <Vacio>Sin citas hoy.</Vacio>}
            </Bloque>

            <Bloque id="p-salidas" titulo="Salidas de hoy" enlace={{ texto: 'Salidas', a: '/admin/salidas' }}>
              {v.salidas.resumen.map((r) => <p key={r} className="pz-resumen">{r}</p>)}
              {v.salidas.filas.length > 0
                ? <div>{v.salidas.filas.map((f) => <FilaPunto key={f.titulo} f={f} />)}</div>
                : <Vacio>Sin entregas ni recojos hoy.</Vacio>}
            </Bloque>

            <Bloque id="p-taller" titulo="Taller hoy" enlace={{ texto: 'Pedidos', a: '/admin/pedidos' }}>
              <p className="pz-trio">
                <span><b className="num">{v.taller.trio.enTrabajo}</b> en trabajo</span>
                <span><b className="num">{v.taller.trio.terminados}</b> terminados hoy</span>
                <span className={v.taller.trio.paraRevisar ? 'pz-w' : undefined}><b className="num">{v.taller.trio.paraRevisar}</b> para revisar</span>
              </p>
              {v.taller.alertas.length > 0 && <div>{v.taller.alertas.map((f) => <FilaPunto key={f.titulo + f.chip.texto} f={f} />)}</div>}
            </Bloque>

            <Bloque
              id="p-material" titulo="Material que se acaba" enlace={{ texto: 'Qué pedir', a: '/admin/inventario/reponer' }}
              ayuda="«Reservado» es lo que los pedidos aceptados ya necesitan. Si lo que hay no alcanza, el material aparece aquí el mismo día."
            >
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
              ) : <Vacio>Todo el material alcanza.</Vacio>}
            </Bloque>

            <Bloque
              id="p-pagos" titulo="Pagos por confirmar" enlace={{ texto: 'Pagos', a: '/admin/pagos' }} ancho
              ayuda="Los pagos con tarjeta se confirman solos. Aquí llegan los Zelle que informan los clientes y lo que cobró el repartidor."
            >
              {v.pagos.length > 0
                ? <div>{v.pagos.map((f) => <FilaPunto key={f.titulo} f={f} />)}</div>
                : <Vacio>No hay pagos por confirmar.</Vacio>}
            </Bloque>
          </div>
        </>
      )}
    </div>
  );
}
