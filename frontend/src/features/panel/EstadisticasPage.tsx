import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TopAdmin } from '../../app/layout/AdminLayout';
import { ApiError } from '../../shared/api/http';
import { Alert } from '../../shared/ui/Alert';
import { Icon } from '../../shared/ui/Icon';
import { GraficoMargen } from './GraficoMargen';
import { panelApi, type Estadisticas } from './panelApi';
import { vistaEstadisticas, type Comparacion, type Puesto } from './vista';
import './panel.css';

function Ranking({ filas, etiqueta, vacio }: { filas: Puesto[]; etiqueta: string; vacio: string }) {
  if (!filas.length) return <p className="muted">{vacio}</p>;
  return (
    <ol className="es-rk" aria-label={etiqueta}>
      {filas.map((f) => (
        <li key={f.nombre}>
          <span className="es-rn">{f.nombre}</span>
          <span className="es-rb" aria-hidden="true"><i style={{ width: `${f.ancho}%` }} /></span>
          <b className="num">{f.valor}</b>
          <small>{f.pct != null ? `${f.pct} %` : ''}</small>
        </li>
      ))}
    </ol>
  );
}

/** «vs. 1–13 sep  ↑ +9 %  $58,600». Sin datos de ese periodo, se dice (no se inventa un porcentaje). */
function Contra({ etiqueta, c }: { etiqueta: string; c: Comparacion | null }) {
  if (!c) return <div><span>vs. {etiqueta}</span><small>Todavía no hay datos</small></div>;
  const baja = c.pct != null && c.pct < 0;
  return (
    <div>
      <span>vs. {etiqueta}</span>
      {/* Sin base para comparar o sin cambio: en gris. Verde solo si subió; rojo si bajó. */}
      {c.pct == null || c.pct === 0
        ? <span className="es-up es-flat">{c.pct === 0 ? 'Igual' : '—'}</span>
        : <span className={baja ? 'es-up es-down' : 'es-up'}><Icon name={baja ? 'trending-down' : 'trending-up'} size={15} />{c.pct > 0 ? '+' : '−'}{Math.abs(c.pct)} %</span>}
      <small>{c.antes}</small>
    </div>
  );
}

/** A21 Estadísticas del mes: cobros, ventas y margen comparados, formas de pago y lo que más se vende. */
export function EstadisticasPage() {
  const [periodo, setPeriodo] = useState<'dia' | 'anio'>('anio');
  const [datos, setDatos] = useState<Estadisticas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(() => panelApi.estadisticas()
    .then((d) => { setDatos(d); setError(null); })
    .catch((e) => setError(e instanceof ApiError ? e.message : 'No pudimos cargar las estadísticas. Intente de nuevo.')), []);
  useEffect(() => { void cargar(); }, [cargar]);

  const v = datos ? vistaEstadisticas(datos) : null;

  return (
    <>
      <TopAdmin
        crumb="Estadísticas"
        titulo={v?.periodo.titulo ?? 'Estadísticas del mes'}
        debajo={v && <p className="muted" style={{ marginTop: 4 }}>{v.periodo.detalle}</p>}
      >
        <Link className="gw-btn gw-btn-secondary" to="/admin">← Volver al panel de hoy</Link>
      </TopAdmin>

      {error && (
        <Alert tone="danger" title="No pudimos cargar las estadísticas">
          {error} <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" onClick={() => void cargar()}>Reintentar</button>
        </Alert>
      )}
      {!v && !error && <p className="muted" role="status">Cargando las estadísticas…</p>}

      {v && (
        <>
          <section className="p-earn" aria-label="Comparación del mes">
            <div className="es-mc4">
              {v.metricas.map((m) => (
                <div key={m.etiqueta} className="p-m">
                  <span className="lb">{m.etiqueta}</span>
                  <span className={m.acento ? 'vl es-acc' : 'vl'}>{m.valor}</span>
                  <div className="es-vs">
                    <Contra etiqueta={v.periodo.antes} c={m.vsMes} />
                    <Contra etiqueta={v.periodo.anioPasado} c={m.vsAnio} />
                  </div>
                  <span className="ft2">{m.pie[0]}{m.pie[1] && <b>{m.pie[1]}</b>}{m.pie[2]}{m.pie[3] && <b>{m.pie[3]}</b>}</span>
                </div>
              ))}
            </div>
            <div className="p-mini">
              {v.mini.map((m) => (
                <Link key={m.titulo} to={m.a}>
                  <span className="ic"><Icon name={m.icono} size={18} /></span>
                  <span><b>{m.titulo}</b>{m.texto}</span>
                  <strong className={m.tono}>{m.valor}</strong>
                </Link>
              ))}
            </div>
          </section>

          <div className="grid2">
            <section className="card stack" aria-labelledby="es-pago">
              <div className="between" style={{ flexWrap: 'wrap' }}><h2 id="es-pago" className="es-h2">Formas de pago del mes</h2><span className="muted">sobre {v.cobradoTotal} cobrados</span></div>
              {v.formasPago.length > 0 ? (
                <>
                  <div className="es-stk" role="img" aria-label={v.formasPago.map((f) => `${f.nombre} ${f.pct} %`).join(', ')}>
                    {v.formasPago.map((f) => <i key={f.nombre} style={{ width: `${f.pct}%`, background: f.color }} title={`${f.nombre} ${f.pct} %`} />)}
                  </div>
                  <div className="p-mtbox" role="region" aria-label="Formas de pago del mes, en tabla" tabIndex={0}>
                    <table className="p-mt">
                      <thead><tr><th>Forma de pago</th><th>%</th><th>Monto</th><th>vs. {v.periodo.mesAntesCorto}</th></tr></thead>
                      <tbody>
                        {v.formasPago.map((f) => (
                          <tr key={f.nombre}>
                            <td><span className="es-sw" style={{ background: f.color }} aria-hidden="true" />{f.nombre}</td>
                            <td className="num"><b>{f.pct} %</b></td>
                            <td className="num">{f.monto}</td>
                            <td className={f.vs.startsWith('+') ? 'num es-pos' : 'num muted'}>{f.vs}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="audit">El {v.pasarelaPct} % ya entra por la pasarela y se confirma solo.</p>
                </>
              ) : <p className="muted">Todavía no hay pagos confirmados este mes.</p>}
            </section>

            <section className="card stack" aria-labelledby="es-vende">
              <div className="between" style={{ flexWrap: 'wrap' }}><h2 id="es-vende" className="es-h2">Lo que más se vende</h2><span className="muted">{v.ventas} {v.ventas === 1 ? 'venta' : 'ventas'} del mes</span></div>
              <h3 className="es-sh">Por tipo de mueble</h3>
              <Ranking filas={v.porMueble} etiqueta="Ventas por tipo de mueble" vacio="Todavía no hay ventas este mes." />
              <h3 className="es-sh">Por servicio</h3>
              <Ranking filas={v.porServicio} etiqueta="Ventas por servicio" vacio="Todavía no hay ventas este mes." />
            </section>

            <section className="card stack" aria-labelledby="es-telas">
              <div className="between" style={{ flexWrap: 'wrap' }}><h2 id="es-telas" className="es-h2">Telas más usadas</h2><span className="muted">yardas del mes</span></div>
              <Ranking filas={v.telas} etiqueta="Telas más usadas" vacio="Todavía no se retiraron telas este mes." />
            </section>
          </div>

          <section className="p-earn" aria-labelledby="es-margen">
            <div className="p-earn-h">
              <div>
                <h2 id="es-margen">Margen bruto en el tiempo</h2>
                <p>Margen bruto = lo cobrado de los pedidos cerrados − materiales − transporte. No descuenta sueldos ni alquiler.</p>
              </div>
              <div className="p-seg" role="group" aria-label="Periodo del gráfico">
                <button type="button" aria-pressed={periodo === 'dia'} onClick={() => setPeriodo('dia')}>Día a día</button>
                <button type="button" aria-pressed={periodo === 'anio'} onClick={() => setPeriodo('anio')}>12 meses</button>
              </div>
            </div>
            {periodo === 'dia'
              ? <GraficoMargen serie={v.serieDia} titulo="Margen bruto día a día" />
              : <GraficoMargen serie={v.serieMeses} titulo="Margen bruto de los últimos 12 meses" />}
          </section>
        </>
      )}
    </>
  );
}
