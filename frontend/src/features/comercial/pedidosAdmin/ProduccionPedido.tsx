import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { cuandoFue, pedidosAdminApi, type Produccion } from './pedidosAdminApi';

const n = (x: number) => String(Math.round(x * 100) / 100);

/** A6b › Producción (decisiones R.15): lo que registró el taller. Un aviso de pérdida lleva aquí (#produccion). */
export function ProduccionPedido({ codigo, estado }: { codigo: string; estado: string }) {
  const [p, setP] = useState<Produccion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { hash } = useLocation();
  const seccion = useRef<HTMLElement>(null);

  useEffect(() => {
    let vigente = true;
    pedidosAdminApi.produccion(codigo).then((x) => { if (vigente) { setP(x); setError(null); } })
      .catch((e) => { if (vigente) setError(e instanceof ApiError ? e.message : 'No pudimos cargar lo que registró el taller.'); });
    return () => { vigente = false; };
  }, [codigo, estado]);
  useEffect(() => { if (p && hash === '#produccion') seccion.current?.scrollIntoView({ block: 'start' }); }, [p, hash]);

  if (error) return <Alert tone="danger" title="Producción">{error}</Alert>;
  if (!p) return null;
  const perdidas = p.mermas.filter((m) => m.tipo === 'perdida');
  const retazos = p.mermas.filter((m) => m.tipo === 'retazo');

  return (
    <section ref={seccion} id="produccion" className="card pd-sec" aria-labelledby="pd-produ-t">
      <h2 id="pd-produ-t" style={{ fontSize: 16 }}>Producción</h2>
      {!p.inicio ? <p className="muted" style={{ margin: 0 }}>El taller todavía no empieza. Aquí verá las horas, los materiales usados, las pérdidas y las fotos que registre el taller.</p> : (
        <>
          <h3 className="pd-sub3">Pérdidas y retazos</h3>
          {p.mermas.length === 0 ? <p className="muted" style={{ margin: 0 }}>El taller no anotó ninguno.</p> : [...perdidas, ...retazos].map((m) => (
            <div key={m.id} className="pd-mov">
              <span>{cuandoFue(m.fecha)}</span>
              <span>
                <b>{n(m.cantidad)} {m.tela ? 'yd' : m.unidad}</b> de {m.material}
                {m.causa && <>: {m.causa.toLowerCase()}</>}
                {m.tipo === 'retazo' && (m.tela ? ', se entrega al cliente' : ', volvió al almacén')}
                {m.quien && <small className="muted"> {m.actividad ? `En «${m.actividad}». ` : ''}Lo anotó {m.quien}</small>}
              </span>
              <StatusChip status={m.tipo === 'perdida' ? 'Pérdida' : 'Retazo'} tone={m.tipo === 'perdida' ? 'danger' : 'neutral'} />
            </div>
          ))}

          {p.consumo.length > 0 && (
            <>
              <h3 className="pd-sub3">Materiales del almacén</h3>
              <div className="tbl-box" style={{ boxShadow: 'none' }}>
                <table className="t">
                  <thead><tr><th>Material</th><th className="r">Planificado</th><th className="r">Retirado</th><th className="r">Perdido</th><th className="r">En el mueble</th></tr></thead>
                  <tbody>
                    {p.consumo.map((c) => {
                      return (
                        <tr key={c.materialId}>
                          <td>{c.nombre}</td><td className="r">{n(c.plan)} {c.unidad}</td><td className={c.retirado > c.plan ? 'r pd-plz pd-bad' : 'r'}>{n(c.retirado)} {c.unidad}</td>
                          <td className="r">{c.perdido > 0 ? <b className="pd-plz pd-bad">{n(c.perdido)} {c.unidad}</b> : '—'}</td><td className="r"><b>{n(c.enMueble)} {c.unidad}</b></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="audit" style={{ margin: 0 }}>Retirado = lo que salió del estante menos lo devuelto. En el mueble = retirado menos lo perdido. {p.fin ? '' : 'Mientras el trabajo siga, lo que falta puede no haberse retirado aún.'}</p>
            </>
          )}

          <h3 className="pd-sub3">Actividades</h3>
          {p.actividades.map((a) => {
            const distintos = a.materiales.filter((m) => m.cantidad != null && (m.cantidad !== m.plan || m.perdida > 0));
            return (
              <div key={a.n} className="pd-mov">
                <span>{a.horasReales == null ? `${n(a.horasPlan)} h plan` : `${n(a.horasReales)} de ${n(a.horasPlan)} h`}</span>
                <span>
                  {a.nombre} <small className="muted">{a.mueble}{a.quien && a.fecha ? `, ${a.quien}, ${cuandoFue(a.fecha)}` : ''}</small>
                  {distintos.map((m) => (
                    <small key={m.nombre} style={{ display: 'block' }} className={m.cantidad! > m.plan || m.perdida > 0 ? 'pd-plz pd-bad' : 'muted'}>
                      {m.nombre}: {m.cantidad === 0 ? `no se usó (${(m.motivo ?? '').replace(/^Otro: /, '').toLowerCase()})` : `${m.cantidad !== m.plan ? `retiró ${n(m.cantidad!)} en vez de ${n(m.plan)} ${m.unidad}` : `retiró ${n(m.cantidad!)} ${m.unidad}`}${m.perdida > 0 ? `, perdió ${n(m.perdida)} (${(m.causa ?? '').toLowerCase()})` : ''}`}
                    </small>
                  ))}
                </span>
                <StatusChip status={a.hecha ? 'Hecha' : 'Pendiente'} tone={a.hecha ? 'success' : 'neutral'} />
              </div>
            );
          })}

          {p.pausas.length > 0 && (
            <>
              <h3 className="pd-sub3">Pausas</h3>
              {p.pausas.map((x) => (
                <div key={x.id} className="pd-mov">
                  <span>{cuandoFue(x.desde)}</span>
                  <span>{x.motivo}{x.detalle ? `: ${x.detalle}` : ''}<small className="muted"> {x.quien}{x.hasta ? `. Se reanudó ${cuandoFue(x.hasta)}` : ''}</small></span>
                  <StatusChip status={x.hasta ? 'Reanudada' : 'En pausa'} tone={x.hasta ? 'neutral' : 'warning'} />
                </div>
              ))}
            </>
          )}

          {p.fotos.length > 0 && (
            <>
              <h3 className="pd-sub3">Fotos del trabajo terminado</h3>
              <div className="pd-fotos">{p.fotos.map((f, i) => <a key={f} href={f} target="_blank" rel="noreferrer"><img src={f} alt={`Trabajo terminado, foto ${i + 1}`} loading="lazy" /></a>)}</div>
            </>
          )}
        </>
      )}
    </section>
  );
}
