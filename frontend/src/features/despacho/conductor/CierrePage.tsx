import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ApiError } from '../../../shared/api/http';
import { conductorApi } from './conductorApi';
import { Icon } from '../../../shared/ui/Icon';
import { Cabecera, ChipParada } from './Comunes';
import { MEDIOS_COBRO, cuantasPiezas, dinero, esEntrega } from './datos';
import { piezasDe, useSalida } from './salida';

/**
 * D5 Cierre de salida (CU-D07): al volver al taller, el resumen de lo hecho, lo que hay que entregar al Administrador
 * (efectivo y cheques: él confirma esos cobros en A5) y lo que vuelve al taller (recojos y entregas que no se hicieron).
 */
export function CierrePage() {
  const navigate = useNavigate();
  const { e, despachar, paradas, estadoDe, deEjemplo } = useSalida();
  const [cerrando, setCerrando] = useState(false);
  const [falla, setFalla] = useState('');
  if (e.estado === 'Programada') return <Navigate to="/conductor" replace />;

  const pendientes = paradas.filter((p) => !e.resultados[p.n]);
  const realizadas = paradas.filter((p) => estadoDe(p) === 'Hecha');
  const fallidas = paradas.filter((p) => estadoDe(p) === 'No se pudo');
  const cobros = paradas.flatMap((p) => (e.resultados[p.n]?.cobro ? [{ p, ...e.resultados[p.n]!.cobro! }] : []));
  const porMedio = MEDIOS_COBRO.map((m) => ({ m, lista: cobros.filter((c) => c.medio === m) }));
  const efectivo = porMedio.find((x) => x.m === 'Efectivo')!.lista.reduce((s, c) => s + c.monto, 0);
  const cheques = porMedio.find((x) => x.m === 'Cheque')!.lista;
  const total = cobros.reduce((s, c) => s + c.monto, 0);
  // Vuelve al taller: lo recogido y lo que no se pudo entregar.
  const devolver = paradas.flatMap((p) => {
    const r = e.resultados[p.n];
    if (!r) return [];
    if (!esEntrega(p) && estadoDe(p) === 'Hecha') return [{ p, texto: `${p.mueble} recogido`, piezas: r.piezas }];
    if (esEntrega(p) && estadoDe(p) === 'No se pudo') return [{ p, texto: `${p.mueble} (no entregado)`, piezas: piezasDe(e, p) ?? 0 }];
    if (r.incidencia === 'Rechaza una pieza') return [{ p, texto: 'Pieza rechazada por el cliente', piezas: Math.max(1, (piezasDe(e, p) ?? 0) - r.piezas) }];
    return [];
  });
  const cerrada = e.estado === 'Cerrada';
  // D5: se cierra en el servidor (la salida queda «Cerrada» y al Administrador le llega el resumen · decisiones AE).
  const cerrar = async () => {
    setCerrando(true); setFalla('');
    try {
      if (!deEjemplo) await conductorApi.cerrar();
      despachar({ tipo: 'cerrar' });
      window.scrollTo(0, 0);
    } catch (x) { setFalla(x instanceof ApiError ? x.message : 'No se pudo cerrar. Revise la señal e intente de nuevo.'); }
    finally { setCerrando(false); }
  };

  return (
    <>
      <Cabecera volver="/conductor" titulo="Cierre de salida" sub={`${e.salida.vehiculo} · ${paradas.length} paradas`} />
      <div className="movil-body">
        {cerrada && <div className="movil-aviso ok" role="status"><b>Salida cerrada.</b> El Administrador ya tiene el resumen y confirmará los cobros al recibirlos.</div>}
        {!cerrada && pendientes.length > 0 && (
          <div className="movil-aviso warn"><b>Faltan {pendientes.length} {pendientes.length === 1 ? 'parada' : 'paradas'} por registrar.</b> Regístrelas (o anote la incidencia) antes de cerrar.</div>
        )}

        <div className="cd-resumen">
          <div><b>{realizadas.length}</b><span>Realizadas</span></div>
          <div className={fallidas.length ? 'mal' : ''}><b>{fallidas.length}</b><span>No realizadas</span></div>
          <div><b>{dinero(total)}</b><span>Cobrado</span></div>
        </div>

        <section className="movil-card cd-lista">
          <b>Paradas</b>
          {paradas.map((p) => {
            const r = e.resultados[p.n];
            return (
              <div key={p.n} className="fila">
                <span className="n">{p.n}</span>
                <div><b>{p.codigo} · {p.cliente}</b>
                  <div className="muted">{!r ? 'Sin registrar' : r.incidencia && estadoDe(p) === 'No se pudo' ? `${r.incidencia} · por reprogramar`
                    : `${p.tipo} · ${cuantasPiezas(r.piezas)}${r.incidencia ? ` · ${r.incidencia.toLowerCase()}` : ''}`}</div>
                </div>
                {r?.cobro ? <b className="num">{dinero(r.cobro.monto)}</b> : <ChipParada estado={estadoDe(p)} />}
              </div>
            );
          })}
        </section>

        <section className="movil-card cd-entregar">
          <span className="cd-tipo">ENTREGAR AL ADMINISTRADOR</span>
          <b style={{ fontSize: 18 }}>{dinero(efectivo)} en efectivo · {cheques.length} {cheques.length === 1 ? 'cheque' : 'cheques'}</b>
          {cheques.map((c) => <div key={c.p.n} className="muted">Cheque de {dinero(c.monto)} ({c.p.codigo})</div>)}
          <div className="cd-medios">
            {porMedio.map(({ m, lista }) => (
              <div key={m} className="between"><span>{m}{lista.length ? ` · ${lista.length}` : ''}</span><b className="num">{dinero(lista.reduce((s, c) => s + c.monto, 0))}</b></div>
            ))}
            <div className="between total"><span>Total cobrado</span><b className="num">{dinero(total)}</b></div>
          </div>
          <p className="audit">Todos quedan «Por confirmar»: el Administrador los confirma en Pagos al recibir el dinero (Zelle, al verlo en la cuenta).</p>
        </section>

        {devolver.length > 0 && (
          <section className="movil-card cd-lista">
            <b>Para dejar en el taller</b>
            {devolver.map((d) => (
              <div key={d.p.n} className="fila"><Icon name="package" size={20} /><div><b>{d.p.codigo} · {d.texto}</b></div><span className="num">{cuantasPiezas(d.piezas)}</span></div>
            ))}
            <p className="audit">Las piezas pasan a la recepción del taller (A18).</p>
          </section>
        )}
      </div>
      <div className="movil-foot">
        {cerrada
          ? <button type="button" className="mv-btn pri" onClick={() => navigate('/conductor')}>Volver a la hoja de ruta</button>
          : (
            <>
              {falla && <div className="movil-aviso warn" role="alert">{falla}</div>}
              <button type="button" className="mv-btn pri" disabled={pendientes.length > 0 || cerrando} onClick={() => void cerrar()}><Icon name="check" size={22} />{cerrando ? 'Cerrando…' : 'Cerrar salida y entregar'}</button>
              <Link to="/conductor" className="mv-btn chico">Volver a la hoja de ruta</Link>
            </>
          )}
      </div>
    </>
  );
}
