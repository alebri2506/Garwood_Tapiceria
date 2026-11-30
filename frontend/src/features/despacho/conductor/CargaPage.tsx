import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { HojaInferior, Paso } from '../../../shared/movil/Movil';
import { Icon } from '../../../shared/ui/Icon';
import { Cabecera } from './Comunes';
import { cuantasPiezas, esEntrega, textoPiezas, type Parada } from './datos';
import { porCargar, useSalida } from './salida';
import { ApiError } from '../../../shared/api/http';
import { conductorApi } from './conductorApi';

/**
 * D2 Validar carga (CU-D04 · decisión T.3): en el taller, con wifi, se confirma cuántas piezas sube de cada pedido. Si ya
 * se contaron al recogerlo, es un toque; si nadie las contó (lo trajo el cliente o es nuevo), las cuenta aquí. Si falta
 * alguna, solo ese pedido se queda (D2b): no hay entregas parciales; los demás salen.
 */
export function CargaPage() {
  const navigate = useNavigate();
  const { e, despachar, paradas, deEjemplo } = useSalida();
  const [bloqueo, setBloqueo] = useState<Parada | null>(null);
  // D2b: sacar de la ruta se guarda en el servidor (vuelve a «Por entregar» como prioridad · decisiones AE).
  const [sacando, setSacando] = useState(false);
  const [falla, setFalla] = useState('');
  const sacar = async (p: Parada) => {
    setSacando(true); setFalla('');
    try {
      if (!deEjemplo && p.id != null) await conductorApi.sacar(p.id, 'Faltan piezas al cargar');
      despachar({ tipo: 'sacar', codigo: p.codigo });
      setBloqueo(null);
    } catch (x) { setFalla(x instanceof ApiError ? x.message : 'No se pudo guardar. Revise la señal e intente de nuevo.'); }
    finally { setSacando(false); }
  };
  if (e.estado !== 'Programada') return <Navigate to="/conductor" replace />;

  const entregas = paradas.filter(esEntrega);
  const recojos = paradas.filter((p) => !esEntrega(p));
  const pendientes = entregas.filter((p) => porCargar(e, p));
  const iniciar = () => { despachar({ tipo: 'iniciar' }); navigate('/conductor', { replace: true }); };

  return (
    <>
      <Cabecera volver="/conductor" titulo="Validar carga" sub={`${e.salida.vehiculo} · ${entregas.length} ${entregas.length === 1 ? 'pedido' : 'pedidos'} por cargar`} />
      <div className="movil-body">
        <p className="audit">Confirme cuántas piezas sube de cada pedido. Si a uno le falta algo, solo ese pedido se queda: los demás salen.</p>
        {entregas.map((p) => <PedidoCarga key={p.codigo} p={p} onFalta={() => setBloqueo(p)} />)}
        {recojos.map((p) => (
          <div key={p.codigo} className="cd-recojo-nota">
            <Icon name="truck" size={20} />
            <span><b>{p.codigo} · {p.cliente}</b> · parada {p.n}: recojo. Las piezas se cuentan allá.</span>
          </div>
        ))}
      </div>

      <div className="movil-foot">
        <p className="nota">{pendientes.length > 0 ? `Falta confirmar ${pendientes.length} ${pendientes.length === 1 ? 'pedido' : 'pedidos'}.` : 'Al iniciar, la salida queda congelada y las paradas pasan a En ruta.'}</p>
        <button type="button" className="mv-btn pri" disabled={pendientes.length > 0} onClick={iniciar}>
          <Icon name="truck" size={22} />Iniciar salida · {paradas.length} {paradas.length === 1 ? 'parada' : 'paradas'}
        </button>
      </div>

      {bloqueo && <HojaBloqueo p={bloqueo} sacando={sacando} falla={falla} onCerrar={() => { setBloqueo(null); setFalla(''); }} onSacar={() => void sacar(bloqueo)} />}
    </>
  );
}

/** Un pedido por cargar: confirmar el número conocido o contarlo por primera vez. */
function PedidoCarga({ p, onFalta }: { p: Parada; onFalta(): void }) {
  const { e, despachar } = useSalida();
  const [cuenta, setCuenta] = useState(p.piezas ?? 1);
  const cargadas = e.cargadas[p.codigo];
  const cargar = (piezas: number | null) => despachar({ tipo: 'cargar', codigo: p.codigo, piezas });
  // Con la lista que confirmó el taller (decisiones V): se marca cada línea al subirla.
  const [subidas, setSubidas] = useState<Record<number, boolean>>({});
  const lista = p.lista ?? [];
  const todas = lista.length > 0 && lista.every((_, i) => subidas[i]);
  const totalLista = lista.reduce((s, x) => s + x.cantidad, 0);

  return (
    <section className={`movil-card cd-grupo${cargadas != null ? ' ok' : ''}`}>
      <div><b>{p.codigo} · {p.cliente}</b><div className="muted">Parada {p.n} · {p.mueble}</div></div>
      {cargadas != null ? (
        <div className="between">
          <span className="cd-listo"><Icon name="check" size={20} strokeWidth={2.5} />Cargó {cuantasPiezas(cargadas)}</span>
          <button type="button" className="cd-enlace" onClick={() => cargar(null)}>Cambiar</button>
        </div>
      ) : lista.length > 0 ? (
        <>
          <div className="cd-lista-piezas" role="group" aria-label={`Piezas de ${p.codigo}`}>
            {lista.map((x, i) => (
              <div key={`${x.nombre}-${i}`} className={`cd-linea-pieza${subidas[i] ? ' on' : ''}`}>
                <button type="button" className="marca" aria-pressed={Boolean(subidas[i])} onClick={() => setSubidas((v) => ({ ...v, [i]: !v[i] }))}>
                  <span className="box" aria-hidden="true">{subidas[i] && <Icon name="check" size={20} strokeWidth={2.5} />}</span>
                  <span className="nom">{x.nombre}</span>
                </button>
                <b className="cd-x">× {x.cantidad}</b>
              </div>
            ))}
          </div>
          <button type="button" className="mv-btn chico pri" disabled={!todas} onClick={() => cargar(totalLista)}><Icon name="check" size={20} />{todas ? `Cargué todo · ${cuantasPiezas(totalLista)}` : 'Marque cada pieza al subirla'}</button>
          <button type="button" className="cd-enlace" onClick={onFalta}>Falta alguna</button>
        </>
      ) : p.piezas != null ? (
        <>
          <div className="cd-conocidas"><b>{cuantasPiezas(p.piezas)}</b><span>{p.piezasNota ?? 'Ya contadas'}</span></div>
          <button type="button" className="mv-btn chico pri" onClick={() => cargar(p.piezas)}><Icon name="check" size={20} />{p.piezas === 1 ? 'Cargué la pieza' : `Cargué las ${p.piezas} piezas`}</button>
          <button type="button" className="cd-enlace" onClick={onFalta}>Falta alguna</button>
        </>
      ) : (
        <>
          <p className="audit">{p.piezasNota ?? 'Nadie contó las piezas todavía.'} Cuente todo lo que sube: estructura, cojines, patas sueltas…</p>
          <div className="between"><b>¿Cuántas piezas carga?</b><Paso etiqueta={`piezas de ${p.codigo}`} valor={cuenta} onCambio={setCuenta} min={1} /></div>
          <button type="button" className="mv-btn chico pri" onClick={() => cargar(cuenta)}><Icon name="check" size={20} />Cargué {textoPiezas(cuenta)}</button>
        </>
      )}
    </section>
  );
}

/** D2b Pedido bloqueado: buscar otra vez o sacar ese pedido de la ruta (se avisa al Administrador y al cliente). */
function HojaBloqueo({ p, sacando, falla, onCerrar, onSacar }: { p: Parada; sacando: boolean; falla: string; onCerrar(): void; onSacar(): void }) {
  return (
    <HojaInferior titulo={`Faltan piezas de ${p.codigo}`} onCerrar={onCerrar}>
      <div className="movil-aviso warn"><b>Solo este pedido no sale.</b> No hay entregas parciales: búsquelas otra vez o saque el pedido de la ruta. Las demás paradas salen igual.</div>
      <p className="audit">Deberían ser {textoPiezas(p.piezas)} ({p.mueble}). Al sacarlo se avisa al Administrador y a {p.cliente}; el pedido vuelve a «Por entregar» como prioridad.</p>
      {falla && <div className="movil-aviso warn" role="alert">{falla}</div>}
      <div className="mv-mini">
        <button type="button" className="mv-btn" disabled={sacando} onClick={onCerrar}>Buscar de nuevo</button>
        <button type="button" className="mv-btn danger" disabled={sacando} onClick={onSacar}>{sacando ? 'Guardando…' : 'Sacar de la ruta'}</button>
      </div>
    </HojaInferior>
  );
}
