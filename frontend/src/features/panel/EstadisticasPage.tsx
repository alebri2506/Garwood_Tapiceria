import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TopAdmin } from '../../app/layout/AdminLayout';
import { ApiError } from '../../shared/api/http';
import { Alert } from '../../shared/ui/Alert';
import { Icon } from '../../shared/ui/Icon';
import { Ayuda } from '../../shared/ui/Ayuda';
import { GraficoMargen } from './GraficoMargen';
import { panelApi, type Estadisticas } from './panelApi';
import { pct, vistaEstadisticas, type Comparacion, type Puesto } from './vista';
import './panel.css';

function Ranking({ filas, etiqueta, vacio }: { filas: Puesto[]; etiqueta: string; vacio: string }) {
  if (!filas.length) return <p className="pz-vacio">{vacio}</p>;
  return (
    <ol className="es-rk" aria-label={etiqueta}>
      {filas.map((f) => (
        <li key={f.nombre}>
          <span className="es-rn">{f.nombre}</span>
          <span className="es-rb" aria-hidden="true"><i style={{ width: `${f.ancho}%` }} /></span>
          <b className="num">{f.valor}</b>
          <small className="num">{f.pct != null ? pct(f.pct) : ''}</small>
        </li>
      ))}
    </ol>
  );
}

/** Una comparación en una línea: «+9 % vs. 1–13 sep ($58,600)». Verde solo si subió; rojo si bajó; gris si igual o sin base. */
function Contra({ etiqueta, c }: { etiqueta: string; c: Comparacion }) {
  const tono = c.pct == null || c.pct === 0 ? 'es-flat' : c.pct < 0 ? 'es-down' : 'es-up';
  const cifra = c.pct == null ? '—' : c.pct === 0 ? 'Igual' : `${c.pct > 0 ? '+' : '−'}${pct(Math.abs(c.pct))}`;
  return <li><b className={`num ${tono}`}>{cifra}</b> vs. {etiqueta} <span className="num">({c.antes})</span></li>;
}

/** Sección del tablero de Estadísticas. */
function Seccion({ id, titulo, nota, ayuda, children }: { id: string; titulo: string; nota?: string; ayuda?: ReactNode; children: ReactNode }) {
  return (
    <section className="pz-sec" aria-labelledby={id}>
      <div className="pz-sec-h">
        <h2 id={id}>{titulo}</h2>
        {ayuda && <Ayuda tema={titulo}>{ayuda}</Ayuda>}
        {nota && <span className="pz-sec-nota">{nota}</span>}
      </div>
      {children}
    </section>
  );
}

/** A21 Estadísticas del mes: cobros, ventas y margen comparados, formas de pago y lo que más se vende. */
export function EstadisticasPage() {
  // El gráfico elegido va en la dirección (?grafico=dia): se puede recargar o compartir sin perderlo.
  const [params, setParams] = useSearchParams();
  const grafico = params.get('grafico') === 'dia' ? 'dia' : 'anio';
  const elegir = (g: 'dia' | 'anio') => setParams((p) => { if (g === 'dia') p.set('grafico', 'dia'); else p.delete('grafico'); return p; }, { replace: true });

  const [datos, setDatos] = useState<Estadisticas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cargar = useCallback(() => panelApi.estadisticas()
    .then((d) => { setDatos(d); setError(null); })
    .catch((e) => setError(e instanceof ApiError ? e.message : 'No pudimos cargar las estadísticas. Intente de nuevo.')), []);
  useEffect(() => { void cargar(); }, [cargar]);

  const v = datos ? vistaEstadisticas(datos) : null;
  const faltan = v ? [v.periodo.sinMes && 'el mes anterior', v.periodo.sinAnio && 'el año pasado'].filter(Boolean) : [];

  return (
    <div className="pz">
      <TopAdmin
        crumb="Estadísticas"
        titulo={v?.periodo.titulo ?? 'Estadísticas del mes'}
        debajo={v && <p className="pz-sub">{v.periodo.detalle}</p>}
      >
        <Link className="gw-btn gw-btn-secondary" to="/admin"><Icon name="arrow-left" size={18} />Volver al panel de hoy</Link>
      </TopAdmin>

      {error && (
        <Alert tone="danger" title="No pudimos cargar las estadísticas">
          {error} <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" onClick={() => void cargar()}>Reintentar</button>
        </Alert>
      )}
      {!v && !error && <p className="muted" role="status">Cargando las estadísticas…</p>}

      {v && (
        <>
          {faltan.length > 0 && <p className="pz-aviso">Todavía no hay datos de {faltan.join(' ni de ')} para comparar.</p>}

          <section className="pz-cifras pz-cifras-4" aria-label="Comparación del mes">
            {v.metricas.map((m) => (
              <div key={m.etiqueta} className="pz-c">
                <span className="pz-lb">{m.etiqueta}</span>
                <span className={m.acento ? 'pz-vl pz-acc' : 'pz-vl'}>{m.valor}</span>
                {(m.vsMes || m.vsAnio) && (
                  <ul className="es-vs">
                    {m.vsMes && <Contra etiqueta={v.periodo.antes} c={m.vsMes} />}
                    {m.vsAnio && <Contra etiqueta={v.periodo.anioPasado} c={m.vsAnio} />}
                  </ul>
                )}
                <span className="pz-ft">{m.pie[0]}{m.pie[1] && <b className="num">{m.pie[1]}</b>}{m.pie[2]}{m.pie[3] && <b className="num">{m.pie[3]}</b>}</span>
              </div>
            ))}
          </section>

          <div className="pz-board">
            <Seccion id="es-pend" titulo="Para tener en cuenta">
              <div>
                {v.mini.map((m) => (
                  <Link key={m.titulo} className="es-mini" to={m.a}>
                    <span><b>{m.titulo}</b>{m.texto}</span>
                    <strong className={m.tono ? `num ${m.tono}` : 'num'}>{m.valor}</strong>
                  </Link>
                ))}
              </div>
            </Seccion>

            <Seccion
              id="es-pago" titulo="Formas de pago del mes" nota={`sobre ${v.cobradoTotal} cobrados`}
              ayuda={v.formasPago.length > 0 ? `El ${pct(v.pasarelaPct)} ya entra por la pasarela y se confirma solo.` : undefined}
            >
              {v.formasPago.length > 0 ? (
                <>
                  <div className="es-stk" role="img" aria-label={v.formasPago.map((f) => `${f.nombre} ${pct(f.pct)}`).join(', ')}>
                    {v.formasPago.map((f) => <i key={f.nombre} style={{ width: `${f.pct}%`, background: f.color }} />)}
                  </div>
                  <div className="p-mtbox" role="region" aria-label="Formas de pago del mes, en tabla" tabIndex={0}>
                    <table className="p-mt">
                      <thead><tr><th>Forma de pago</th><th className="r">%</th><th className="r">Monto</th><th className="r">vs. {v.periodo.mesAntesCorto}</th></tr></thead>
                      <tbody>
                        {v.formasPago.map((f) => (
                          <tr key={f.nombre}>
                            <td><span className="es-sw" style={{ background: f.color }} aria-hidden="true" />{f.nombre}</td>
                            <td className="num r"><b>{pct(f.pct)}</b></td>
                            <td className="num r">{f.monto}</td>
                            <td className={f.vs.startsWith('+') ? 'num r es-pos' : 'num r muted'}>{f.vs}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : <p className="pz-vacio">Todavía no hay pagos confirmados este mes.</p>}
            </Seccion>

            <Seccion id="es-vende" titulo="Lo que más se vende" nota={`${v.ventas} ${v.ventas === 1 ? 'venta' : 'ventas'} del mes`}>
              <h3 className="es-sh">Por tipo de mueble</h3>
              <Ranking filas={v.porMueble} etiqueta="Ventas por tipo de mueble" vacio="Todavía no hay ventas este mes." />
              <h3 className="es-sh">Por servicio</h3>
              <Ranking filas={v.porServicio} etiqueta="Ventas por servicio" vacio="Todavía no hay ventas este mes." />
            </Seccion>

            <Seccion id="es-telas" titulo="Telas más usadas" nota="yardas del mes">
              <Ranking filas={v.telas} etiqueta="Telas más usadas" vacio="Todavía no se retiraron telas este mes." />
            </Seccion>

            <section className="pz-sec pz-sec-ancha" aria-labelledby="es-margen">
              <div className="pz-sec-h">
                <h2 id="es-margen">Margen bruto en el tiempo</h2>
                <Ayuda tema="Margen bruto">Margen bruto = lo cobrado de los pedidos cerrados − materiales reales − transporte. No descuenta sueldos ni alquiler.</Ayuda>
                <div className="p-seg" role="group" aria-label="Periodo del gráfico">
                  <button type="button" aria-pressed={grafico === 'dia'} onClick={() => elegir('dia')}>Día a día</button>
                  <button type="button" aria-pressed={grafico === 'anio'} onClick={() => elegir('anio')}>12 meses</button>
                </div>
              </div>
              {grafico === 'dia'
                ? <GraficoMargen serie={v.serieDia} titulo="Margen bruto día a día" />
                : <GraficoMargen serie={v.serieMeses} titulo="Margen bruto de los últimos 12 meses" />}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
