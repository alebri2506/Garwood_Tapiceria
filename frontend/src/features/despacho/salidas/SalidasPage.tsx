import { useCallback, useEffect, useMemo, useState } from 'react';
import { TopAdmin } from '../../../app/layout/AdminLayout';
import { MapsProvider } from '../../../shared/maps/MapsProvider';
import { ApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { Icon } from '../../../shared/ui/Icon';
import { Toast } from '../../../shared/ui/Toast';
import type { Parada } from '../conductor/datos';
import { MapaRuta } from '../conductor/MapaRuta';
import {
  DIAS_AVISO, HORARIOS, TALLER, dinero, esDomingo, fechaLarga, sumarDias, type Horario, type PorEntregar, type SalidaPlan,
} from './datos';
import { conBackend, salidasApi, type DatosSalida, type VistaSalidas } from './salidasApi';
import '../conductor/conductor.css';
import './salidas.css';

/**
 * A13 Salidas (CU-D01 y D02 · decisiones AC) — SOLO DISEÑO, con datos de ejemplo.
 * Una sola vista, como se hace hoy: juntar pedidos terminados en un recorrido y programarlo. La salida le aparece al
 * repartidor ese día y a cada cliente le llega el aviso. No hay pantalla para vigilar confirmaciones: si un cliente dice
 * «No estaré», su pedido se mueve solo y el Administrador recibe un aviso. Las salidas ya programadas se ven en una línea
 * y, al abrir una, solo se puede quitar un pedido o cancelarla (p. ej., cuando un cliente llama).
 */
export function SalidasPage() {
  const [datos, setDatos] = useState<VistaSalidas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ t: string; txt: string } | null>(null);
  const [planes, setPlanes] = useState(0); // para empezar una salida nueva en limpio después de programar

  const cargar = useCallback(() => salidasApi.vista().then((v) => { setDatos(v); setError(null); }).catch((e) => setError(mensaje(e, 'No pudimos cargar las salidas.'))), []);
  useEffect(() => { void cargar(); }, [cargar]);

  const salidas = datos?.programadas ?? [];
  const salidaAbierta = salidas.find((s) => s.codigo === abierta);
  const horarios = HORARIOS.map((h) => ({ ...h, rango: datos?.horarios.find((x) => x.id === h.id)?.rango.replace('–', ' – ') ?? h.rango }));

  const programar = async (d: DatosSalida) => {
    await salidasApi.programar(d);
    await cargar();
    setPlanes((n) => n + 1);
    const conductor = datos?.conductores.find((c) => c.id === d.conductorId)?.nombre ?? 'el repartidor';
    setAviso({ t: 'Salida programada', txt: `${fechaLarga(d.fecha)}, en la ${d.horario === 'manana' ? 'mañana' : 'tarde'}: ya está en la ruta de ${conductor} y se avisó a ${d.pedidos.length} ${d.pedidos.length === 1 ? 'cliente' : 'clientes'}.` });
  };
  const quitar = async (s: SalidaPlan, codigo: string) => {
    const p = s.pedidos.find((x) => x.codigo === codigo)!;
    try {
      await salidasApi.quitar(s.codigo, codigo);
      if (s.pedidos.length === 1) setAbierta(null);
      await cargar();
      setAviso({ t: 'Pedido quitado de la salida', txt: `${p.codigo} volvió a «Por entregar» como prioridad. Se avisó a ${p.cliente.split(' ')[0]}.` });
    } catch (e) { setAviso({ t: 'No se pudo quitar', txt: mensaje(e, 'Intente de nuevo.') }); }
  };
  const cancelar = async (s: SalidaPlan) => {
    try {
      await salidasApi.cancelar(s.codigo);
      setAbierta(null);
      await cargar();
      setAviso({ t: 'Salida cancelada', txt: `Los ${s.pedidos.length} pedidos volvieron a «Por entregar» como prioridad. Se avisó a los clientes.` });
    } catch (e) { setAviso({ t: 'No se pudo cancelar', txt: mensaje(e, 'Intente de nuevo.') }); }
  };

  return (
    <MapsProvider>
      <TopAdmin crumb="Despacho › Salidas" titulo="Salidas"
        debajo={<p className="muted sl-sub">Arme el recorrido del camión con los pedidos terminados: le aparece al repartidor ese día y se avisa a los clientes.</p>} />
      {aviso && <Toast title={aviso.t} onClose={() => setAviso(null)}>{aviso.txt}</Toast>}
      {error && <Alert tone="danger" title="No pudimos cargar las salidas">{error}</Alert>}
      {!datos && !error && <p className="muted" role="status">Cargando…</p>}

      {datos && (
        <>
          {/* Las salidas ya programadas, en una línea (no es una pantalla aparte). */}
          <div className="sl-proximas-linea" aria-label="Salidas programadas">
            <span className="sl-prox-tit"><Icon name="calendar" size={16} />Programadas:</span>
            {salidas.length ? salidas.map((s) => (
              <button key={s.codigo} type="button" className={`sl-prox-chip${s.estado === 'En ruta' ? ' en-ruta' : ''}`} onClick={() => setAbierta(s.codigo)}>
                {s.estado === 'En ruta' && <span className="sl-en-ruta"><Icon name="truck" size={13} />En ruta</span>}
                <b>{fechaCorta(s.fecha)}</b> · {s.horario === 'manana' ? 'mañana' : 'tarde'} · {s.pedidos.length} {s.pedidos.length === 1 ? 'entrega' : 'entregas'}
              </button>
            )) : <span className="muted">ninguna por ahora</span>}
            {!conBackend && <span className="audit sl-demo"><Icon name="info" size={14} />Datos de ejemplo: sin conexión al servidor</span>}
          </div>

          <Planificar key={planes} hoy={datos.hoy} porEntregar={datos.porEntregar} conductores={datos.conductores} horarios={horarios} onProgramar={programar} />
          {salidaAbierta && <PanelSalida s={salidaAbierta} horarios={horarios} onCerrar={() => setAbierta(null)} onQuitar={(c) => quitar(salidaAbierta, c)} onCancelar={() => cancelar(salidaAbierta)} />}
        </>
      )}
    </MapsProvider>
  );
}

const mensaje = (e: unknown, def: string) => (e instanceof ApiError ? e.message : def);
const textoPiezas = (n: number | null) => (n == null ? 'piezas por contar' : `${n} ${n === 1 ? 'pieza' : 'piezas'}`);
type HorarioVista = (typeof HORARIOS)[number];

/** «Jue 3 dic». */
const fechaCorta = (f: string) => {
  const t = new Date(`${f}T12:00:00Z`).toLocaleDateString('es-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(/\./g, '').replace(',', '');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/**
 * Una salida programada, en un panel lateral: lo que lleva y solo dos acciones para corregir algo puntual. Quitar o
 * cancelar devuelve los pedidos a «Por entregar» y avisa a los clientes.
 */
function PanelSalida({ s, horarios, onCerrar, onQuitar, onCancelar }: { s: SalidaPlan; horarios: HorarioVista[]; onCerrar(): void; onQuitar(codigo: string): void; onCancelar(): void }) {
  const enRuta = s.estado === 'En ruta';
  const [confirmar, setConfirmar] = useState(false);
  const h = horarios.find((x) => x.id === s.horario)!;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);
  const cobrar = s.pedidos.reduce((t, p) => t + p.saldo, 0);
  return (
    <div className="sl-capa">
      <div className="sl-capa-fondo" onClick={onCerrar} aria-hidden="true" />
      <aside className="sl-panel" role="dialog" aria-modal="true" aria-labelledby="sl-panel-tit">
        <header className="sl-panel-cab">
          <div>
            <span className="ov">{enRuta ? 'En ruta · solo para ver' : 'Salida programada'}</span>
            <h2 id="sl-panel-tit">{fechaLarga(s.fecha)}</h2>
            <p className="muted">{h.titulo} ({h.rango}) · {s.conductor}</p>
          </div>
          <button type="button" className="sl-panel-x" aria-label="Cerrar" onClick={onCerrar}><Icon name="x" size={18} /></button>
        </header>
        <div className="sl-panel-cuerpo">
          <div className="sl-resumen"><span><Icon name="truck" size={16} /><b>{s.pedidos.length} {s.pedidos.length === 1 ? 'entrega' : 'entregas'}</b></span>{cobrar > 0 && <span>Cobrar {dinero(cobrar)}</span>}</div>
          <ol className="sl-paradas">
            {s.pedidos.map((p, i) => (
              <li key={p.codigo}>
                <span className="sl-pin">{i + 1}</span>
                <span className="sl-parada-tx">
                  <b>{p.cliente} · {p.ciudad}</b>
                  <small>{p.codigo} · {p.mueble} · {textoPiezas(p.piezas)} · {p.saldo ? `cobrar ${dinero(p.saldo)}` : 'pagado'}</small>
                </span>
                {!enRuta && <button type="button" className="sl-quitar" onClick={() => onQuitar(p.codigo)}>Quitar</button>}
              </li>
            ))}
          </ol>
          {enRuta
            ? <p className="sl-ya-salio"><Icon name="truck" size={16} /><span>{s.conductor} ya salió con estos pedidos: no se pueden quitar ni cancelar. Lo que no se entregue vuelve a «Por entregar» como prioridad cuando cierre el día.</span></p>
            : <p className="muted sl-nota">Si un cliente dice «No estaré», su pedido sale solo de esta salida, vuelve a «Por entregar» como prioridad y le llega un aviso. Use «Quitar» si un cliente lo pide por teléfono.</p>}
        </div>
        {!enRuta && <footer className="sl-panel-pie">
          {confirmar ? (
            <div className="sl-confirmar">
              <span>¿Cancelar la salida? Los {s.pedidos.length} pedidos vuelven a «Por entregar» y se avisa a los clientes.</span>
              <div className="sl-confirmar-bt">
                <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" onClick={() => setConfirmar(false)}>No</button>
                <button type="button" className="gw-btn gw-btn-danger gw-btn-sm" onClick={onCancelar}>Sí, cancelar</button>
              </div>
            </div>
          ) : <button type="button" className="sl-cancelar" onClick={() => setConfirmar(true)}>Cancelar esta salida</button>}
        </footer>}
      </aside>
    </div>
  );
}

/** Un pedido como parada para el mapa del repartidor (mismo componente, misma ruta por las calles). */
const comoParada = (p: PorEntregar, n: number): Parada => ({
  n, tipo: 'Entrega', codigo: p.codigo, cliente: p.cliente, telefono: p.telefono, direccion: p.direccion, ciudad: p.ciudad,
  ubicacion: p.ubicacion, franja: '', mueble: p.mueble, piezas: p.piezas, confirmacion: 'Confirmada', saldo: p.saldo,
});

// ---------------------------------------------------------------- planificar
function Planificar({ hoy, porEntregar, conductores, horarios, onProgramar }: {
  hoy: string; porEntregar: PorEntregar[]; conductores: { id: number; nombre: string }[]; horarios: HorarioVista[]; onProgramar(d: DatosSalida): Promise<void>;
}) {
  // Lo que lleva más días esperando, arriba; los que pasan el aviso ya vienen marcados.
  const lista = useMemo(() => [...porEntregar].sort((a, b) => Number(Boolean(b.prioridad)) - Number(Boolean(a.prioridad)) || b.dias - a.dias), [porEntregar]);
  // Orden por cercanía (decisiones AC): cada vez que se marca o quita un pedido, el recorrido se reordena solo, desde el
  // taller siempre a la parada más cercana. Si el Administrador mueve una con las flechas, queda su orden («manual»).
  const cercania = (codigos: string[]) => {
    const quedan = codigos.map((c) => porEntregar.find((p) => p.codigo === c)).filter((p): p is PorEntregar => Boolean(p));
    const sale: string[] = [];
    let aqui = TALLER.ubicacion;
    while (quedan.length) {
      // Sin punto en el mapa, al final.
      const dist = (p: PorEntregar) => (p.ubicacion ? (p.ubicacion.lat - aqui.lat) ** 2 + ((p.ubicacion.lng - aqui.lng) * Math.cos((aqui.lat * Math.PI) / 180)) ** 2 : Infinity);
      const i = quedan.reduce((m, p, k) => (dist(p) < dist(quedan[m]!) ? k : m), 0);
      const [p] = quedan.splice(i, 1);
      sale.push(p!.codigo); if (p!.ubicacion) aqui = p!.ubicacion;
    }
    return sale;
  };
  const [orden, setOrden] = useState<string[]>(() => cercania(lista.filter((p) => p.prioridad || p.dias > DIAS_AVISO).map((p) => p.codigo)));
  const [manual, setManual] = useState(false);
  // El día que se propone nunca es domingo (el taller atiende de lunes a sábado).
  const [fecha, setFecha] = useState(() => { const f = sumarDias(hoy, 2); return esDomingo(f) ? sumarDias(f, 1) : f; });
  const [domingoMovido, setDomingoMovido] = useState(false);
  const [horario, setHorario] = useState<Horario>('manana');
  const [conductorId, setConductorId] = useState(conductores[0]?.id ?? 0);
  const conductor = conductores.find((c) => c.id === conductorId)?.nombre ?? 'el repartidor';
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);

  const elegidos = orden.map((c) => porEntregar.find((p) => p.codigo === c)).filter((p): p is PorEntregar => Boolean(p));
  const ciudades = [...new Set(lista.map((p) => p.ciudad))];

  // Marcar o quitar: con orden automático se reordena por cercanía; con orden manual, el nuevo va al final.
  const ajustar = (o: string[]) => (manual ? o : cercania(o));
  const alternar = (c: string) => setOrden((o) => (o.includes(c) ? o.filter((x) => x !== c) : ajustar([...o, c])));
  const ciudad = (cd: string, marcar: boolean) => setOrden((o) => {
    const de = lista.filter((p) => p.ciudad === cd).map((p) => p.codigo);
    return marcar ? ajustar([...o, ...de.filter((c) => !o.includes(c))]) : o.filter((c) => !de.includes(c));
  });
  const mover = (i: number, d: -1 | 1) => { setManual(true); setOrden((o) => { const n = [...o]; [n[i], n[i + d]] = [n[i + d]!, n[i]!]; return n; }); };
  const ordenarPorCercania = () => { setManual(false); setOrden((o) => cercania(o)); };

  const cobrar = elegidos.reduce((s, p) => s + p.saldo, 0);
  // El rango es solo de referencia para el cliente: no limita cuántos pedidos van en la salida (decisiones AC).
  const listo = elegidos.length > 0 && conductorId > 0 && !ocupado;
  const asignar = async () => {
    setOcupado(true); setFalla(null);
    try { await onProgramar({ fecha, horario, conductorId, pedidos: elegidos.map((p) => p.codigo) }); }
    catch (e) { setFalla(mensaje(e, 'No se pudo programar. Intente de nuevo.')); setOcupado(false); }
  };

  return (
    <div className="sl-plan">
      <section className="card sl-lista" aria-labelledby="sl-pe">
        <div className="between">
          <h2 id="sl-pe">Por entregar</h2>
          <span className="muted">{orden.length} de {lista.length} marcados</span>
        </div>
        <p className="muted sl-nota">Pedidos terminados que se entregan a domicilio, por ciudad.</p>
        {!lista.length && <p className="sl-vacio">No hay pedidos terminados por entregar.</p>}
        {ciudades.map((cd) => {
          const deCiudad = lista.filter((p) => p.ciudad === cd);
          const todos = deCiudad.every((p) => orden.includes(p.codigo));
          return (
            <div key={cd} className="sl-grupo">
              <div className="sl-grupo-cab">
                <span><Icon name="map-pin" size={15} />{cd} <small>· {deCiudad.length}</small></span>
                {deCiudad.length > 1 && <button type="button" className="sl-enlace" onClick={() => ciudad(cd, !todos)}>{todos ? 'Quitar todos' : 'Marcar todos'}</button>}
              </div>
              {deCiudad.map((p) => {
                const on = orden.includes(p.codigo);
                const tarde = p.dias > DIAS_AVISO;
                return (
                  <label key={p.codigo} className={`sl-pedido${on ? ' on' : ''}${p.prioridad ? ' prioridad' : ''}`}>
                    <input type="checkbox" checked={on} onChange={() => alternar(p.codigo)} />
                    <span className="sl-pedido-tx">
                      <span className="between"><b>{p.cliente}</b><small className="sl-cod">{p.codigo}</small></span>
                      {p.prioridad && <span className="sl-prioridad" title="Ya estaba en una salida y no se entregó: el cliente lleva más tiempo esperando"><Icon name="alert" size={13} strokeWidth={2.5} />Prioridad · {p.prioridad.toLowerCase()}</span>}
                      <span className="muted">{p.mueble} · {textoPiezas(p.piezas)}</span>
                      <span className="sl-chips">
                        <span className={`sl-chip ${p.saldo ? 'cobrar' : 'pagado'}`}>{p.saldo ? `Cobrar ${dinero(p.saldo)}` : 'Pagado'}</span>
                        <span className={`sl-chip${tarde ? ' alerta' : ''}`}><Icon name={tarde ? 'alert' : 'clock'} size={13} />{p.dias === 0 ? 'Terminado hoy' : `Espera ${p.dias} ${p.dias === 1 ? 'día' : 'días'}`}</span>
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          );
        })}
      </section>

      <section className="card sl-armar" aria-labelledby="sl-ar">
        <h2 id="sl-ar">Nueva salida</h2>

        <div className="sl-paso">
          <span className="sl-n">1</span>
          <div className="sl-paso-cuerpo">
            <h3>Día, horario y conductor</h3>
            <div className="sl-datos">
              <label className="gw-field"><span className="gw-field-label">Día</span>
                <input type="date" className="gw-input" min={sumarDias(hoy, 1)} value={fecha}
                  aria-describedby={domingoMovido ? 'sl-domingo' : undefined}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    // Los domingos el taller no atiende: se pasa solo al lunes y se avisa (no se puede programar en domingo).
                    const domingo = esDomingo(e.target.value);
                    setDomingoMovido(domingo);
                    setFecha(domingo ? sumarDias(e.target.value, 1) : e.target.value);
                  }} />
                {domingoMovido && <small id="sl-domingo" className="sl-domingo" role="status"><Icon name="info" size={14} />Los domingos no hay salidas: se pasó al {fechaLarga(fecha).toLowerCase()}.</small>}
              </label>
              <label className="gw-field"><span className="gw-field-label">Conductor</span>
                <select className="gw-input" value={conductorId} onChange={(e) => setConductorId(Number(e.target.value))}>
                  {!conductores.length && <option value={0}>No hay conductores activos</option>}
                  {conductores.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </label>
            </div>
            <div className="sl-horarios" role="radiogroup" aria-label="Horario de la salida">
              {horarios.map((h) => (
                <button key={h.id} type="button" role="radio" aria-checked={horario === h.id} className={`sl-horario${horario === h.id ? ' on' : ''}`} onClick={() => setHorario(h.id)}>
                  <b>{h.titulo}</b><small>{h.rango}</small>
                </button>
              ))}
            </div>
            <small className="muted">El rango sale del horario del taller y es una referencia para el cliente.</small>
          </div>
        </div>

        <div className="sl-paso">
          <span className="sl-n">2</span>
          <div className="sl-paso-cuerpo">
            <h3>Recorrido</h3>
            {!elegidos.length ? (
              <p className="sl-vacio">Marque pedidos en la lista: aparecen aquí en el orden del recorrido.</p>
            ) : (
              <>
                <MapaRuta paradas={elegidos.map((p, i) => comoParada(p, i + 1))} estadoDe={() => 'Pendiente'} sel={-1} onElegir={() => undefined} taller={TALLER.ubicacion} camion={null} seguir={false} soloIda />
                <div className="sl-resumen">
                  <span><Icon name="truck" size={16} /><b>{elegidos.length} {elegidos.length === 1 ? 'entrega' : 'entregas'}</b></span>
                  {cobrar > 0 && <span>Cobrar {dinero(cobrar)}</span>}
                  {elegidos.length > 1 && (manual
                    ? <button type="button" className="sl-enlace" onClick={ordenarPorCercania}><Icon name="navigation" size={14} /> Volver a ordenar por cercanía</button>
                    : <span className="sl-auto"><Icon name="navigation" size={14} />Ordenado por cercanía</span>)}
                </div>
                <ol className="sl-paradas">
                  {elegidos.map((p, i) => {
                    return (
                      <li key={p.codigo}>
                        <span className="sl-pin">{i + 1}</span>
                        <span className="sl-parada-tx">
                          <b>{p.cliente} · {p.ciudad}</b>
                          <small>{p.codigo} · {p.mueble} · {textoPiezas(p.piezas)} · {p.saldo ? `cobrar ${dinero(p.saldo)}` : 'pagado'}</small>
                        </span>
                        <span className="sl-mover">
                          <button type="button" aria-label={`Subir ${p.cliente}`} disabled={i === 0} onClick={() => mover(i, -1)}><Icon name="chevron-down" size={16} className="sl-gira" /></button>
                          <button type="button" aria-label={`Bajar ${p.cliente}`} disabled={i === elegidos.length - 1} onClick={() => mover(i, 1)}><Icon name="chevron-down" size={16} /></button>
                          <button type="button" aria-label={`Quitar ${p.cliente}`} onClick={() => alternar(p.codigo)}><Icon name="x" size={16} /></button>
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <small className="muted">{manual ? 'Orden manual: los pedidos que marque se agregan al final.' : 'Se ordena solo, desde el taller hacia el más cercano. Si lo necesita, ajústelo con las flechas.'}</small>
              </>
            )}
          </div>
        </div>

        {/* Sin vista previa del aviso (decisiones AC): al asignar, a cada cliente le llega el aviso por correo y en la plataforma. */}
        {falla && <Alert tone="danger" title="No se pudo programar" compact>{falla}</Alert>}
        <footer className="sl-asignar">
          <div className="sl-asignar-tx">
            <b>{!elegidos.length ? 'Marque al menos un pedido' : `${fechaLarga(fecha)} · ${horarios.find((h) => h.id === horario)!.titulo.toLowerCase()} · ${elegidos.length} ${elegidos.length === 1 ? 'entrega' : 'entregas'}`}</b>
            <small>Le aparece a {conductor} en su ruta de ese día. Cada cliente recibe un aviso por correo y en la plataforma con el día y el rango de horas.</small>
          </div>
          <button type="button" className="gw-btn gw-btn-primary" disabled={!listo} onClick={() => void asignar()}>
            <Icon name="truck" size={18} />{ocupado ? 'Programando…' : 'Programar y avisar'}
          </button>
        </footer>
      </section>
    </div>
  );
}
