import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TopAdmin } from '../../../app/layout/AdminLayout';
import { ApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { Icon, type IconName } from '../../../shared/ui/Icon';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { Toast } from '../../../shared/ui/Toast';
import { recepcionesApi, type ListaRecepciones, type PorRecibir, type Situacion } from './recepcionesApi';
import './recepciones.css';

/** Cómo se ve cada situación en la lista: ícono, color y etiqueta corta. */
const SIT: Record<Situacion, { icono: IconName; tono: 'ok' | 'info' | 'mal' | 'gris'; etiqueta: string }> = {
  recogido: { icono: 'truck', tono: 'ok', etiqueta: 'Recogido' },
  en_visita: { icono: 'user', tono: 'ok', etiqueta: 'Llevado en la visita' },
  lo_trae: { icono: 'home', tono: 'info', etiqueta: 'Lo trae el cliente' },
  detenido: { icono: 'alert', tono: 'mal', etiqueta: 'Revisar con el cliente' },
  fallido: { icono: 'x', tono: 'mal', etiqueta: 'Recojo no realizado' },
  agendado: { icono: 'clock', tono: 'gris', etiqueta: 'Recojo agendado' },
  sin_recojo: { icono: 'calendar', tono: 'gris', etiqueta: 'Sin recojo' },
};
type Grupo = 'recibir' | 'revisar' | 'llegan';
const grupoDe = (p: PorRecibir): Grupo => (p.sePuedeRecibir ? 'recibir' : p.situacion === 'detenido' ? 'revisar' : 'llegan');
const GRUPOS: { id: Grupo; titulo: string; icono: IconName; clase: string; vacio: string }[] = [
  { id: 'recibir', titulo: 'Por recibir', icono: 'sofa', clase: 'ok', vacio: 'No hay muebles esperando en la puerta.' },
  { id: 'revisar', titulo: 'Revisar con el cliente', icono: 'alert', clase: 'mal', vacio: 'Ninguno detenido.' },
  { id: 'llegan', titulo: 'Todavía no llegan', icono: 'truck', clase: 'gris', vacio: 'Nada en camino.' },
];
const mensaje = (e: unknown, defecto: string) => (e instanceof ApiError ? Object.values(e.errores)[0] ?? e.message : defecto);
const telefono = (t: string) => t.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');

/**
 * A18 Taller: recepciones (CU-D05 en el taller · decisiones U). El Administrador recibe el mueble en 2 pasos (decisiones AB): cuántas
 * piezas llegaron (sugiere las que contó el conductor), fotos y la revisión «¿está como se cotizó?». Antes de guardar ve qué
 * pasará: producción, esperar material o quedar detenido hasta hablar con el cliente.
 */
export function RecepcionesPage() {
  const [datos, setDatos] = useState<ListaRecepciones | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const [aviso, setAviso] = useState<{ t: string; txt: string } | null>(null);

  const cargar = useCallback(() => recepcionesApi.lista().then((x) => { setDatos(x); setError(null); }).catch((e) => setError(mensaje(e, 'No pudimos cargar las recepciones.'))), []);
  useEffect(() => { void cargar(); }, [cargar]);

  const pedidos = datos?.pedidos ?? [];
  const elegido = pedidos.find((p) => p.codigo === params.get('pedido')) ?? pedidos.find((p) => grupoDe(p) !== 'llegan') ?? pedidos[0];
  const elegir = (codigo: string) => setParams({ pedido: codigo }, { replace: true });
  const listo = (t: string, txt: string) => { setAviso({ t, txt }); setParams({}, { replace: true }); void cargar(); };

  return (
    <>
      <TopAdmin crumb="Despacho › Taller" titulo="Taller: recepciones"
        debajo={<p className="muted rc-sub">Cada mueble que entra al taller se registra en 2 pasos: las piezas y si está como se cotizó. Con todo en orden pasa solo a producción.</p>} />
      {aviso && <Toast title={aviso.t} onClose={() => setAviso(null)}>{aviso.txt}</Toast>}
      {error && <Alert tone="danger" title="No pudimos cargar las recepciones">{error}</Alert>}
      {!datos && !error && <p className="muted" role="status">Cargando…</p>}

      {datos && (
        <div className="rc-sum">
          {GRUPOS.map((g) => {
            const lista = pedidos.filter((p) => grupoDe(p) === g.id);
            return (
              <button key={g.id} type="button" className="rc-st" disabled={!lista.length} onClick={() => lista[0] && elegir(lista[0].codigo)}>
                <span className={`rc-ic ${g.clase}`}><Icon name={g.icono} size={22} /></span>
                <span><b>{lista.length}</b><small>{g.titulo}</small></span>
              </button>
            );
          })}
        </div>
      )}

      {datos && pedidos.length === 0 && <EmptyState icon="sofa" title="No hay muebles por recibir">Aparecen aquí cuando un pedido espera el mueble del cliente.</EmptyState>}

      {datos && pedidos.length > 0 && (
        <div className="rc-grid">
          <nav className="rc-lista" aria-label="Muebles">
            {GRUPOS.map((g) => {
              const lista = pedidos.filter((p) => grupoDe(p) === g.id);
              if (!lista.length && g.id !== 'recibir') return null;
              return (
                <section key={g.id} className="rc-grupo">
                  <span className="ov">{g.titulo} · {lista.length}</span>
                  {!lista.length && <p className="muted rc-vacio">{g.vacio}</p>}
                  {lista.map((p) => <Item key={p.codigo} p={p} on={elegido?.codigo === p.codigo} onElegir={() => elegir(p.codigo)} />)}
                </section>
              );
            })}
          </nav>
          {elegido && (
            grupoDe(elegido) === 'revisar' ? <Detenido key={elegido.codigo} p={elegido} onListo={listo} />
              : grupoDe(elegido) === 'recibir' ? <Recibir key={elegido.codigo} p={elegido} fotosMinimas={datos.fotosMinimas} onListo={listo} />
                : <TodaviaNo p={elegido} />
          )}
        </div>
      )}
    </>
  );
}

function Item({ p, on, onElegir }: { p: PorRecibir; on: boolean; onElegir(): void }) {
  const s = SIT[p.situacion];
  return (
    <button type="button" className={`rc-item${on ? ' on' : ''}`} aria-current={on} onClick={onElegir}>
      <span className={`rc-ic chico ${s.tono}`}><Icon name={s.icono} size={18} /></span>
      <span className="txt">
        <span className="between"><b>{p.cliente}</b><em>{p.codigo}</em></span>
        <span className="mueble">{p.descripcion}</span>
        <small>{s.etiqueta}{p.recojo?.piezas ? ` · ${p.recojo.piezas} ${p.recojo.piezas === 1 ? 'pieza' : 'piezas'}` : ''}</small>
      </span>
      <Icon name="chevron-right" size={18} />
    </button>
  );
}

/** Encabezado del panel: qué mueble es, de quién y cómo llegó. */
function Cabeza({ p, children }: { p: PorRecibir; children?: ReactNode }) {
  const s = SIT[p.situacion];
  return (
    <header className="rc-cab">
      <div className="between" style={{ alignItems: 'flex-start' }}>
        <div>
          <span className="ov">{p.codigo}{p.cotizacion ? ` · ${p.cotizacion}` : ''}</span>
          <h2>{p.descripcion}</h2>
          <span className="muted">{p.cliente} · <a href={`tel:${p.telefono}`}>{telefono(p.telefono)}</a></span>
        </div>
        <Link to={`/admin/pedidos/${p.codigo}`} className="gw-btn gw-btn-ghost gw-btn-sm">Ver ficha</Link>
      </div>
      <div className={`rc-llego ${s.tono}`}><Icon name={s.icono} size={18} /><span>{p.texto}</span></div>
      {children}
    </header>
  );
}

/** Un paso numerado que se marca con ✓ cuando está completo. */
function Paso({ n, titulo, ok, children }: { n: number; titulo: string; ok: boolean; children: ReactNode }) {
  return (
    <section className="rc-paso">
      <span className={`rc-n${ok ? ' ok' : ''}`} aria-hidden="true">{ok ? <Icon name="check" size={16} strokeWidth={2.5} /> : n}</span>
      <div className="rc-cuerpo"><h3>{titulo}</h3>{children}</div>
    </section>
  );
}

function Recibir({ p, fotosMinimas, onListo }: { p: PorRecibir; fotosMinimas: number; onListo(t: string, txt: string): void }) {
  // Piezas (decisiones AB): si las registró el repartidor al recoger, aquí solo se miran. Si no hubo recojo (lo trajo el
  // cliente, se lo llevó en la visita), las cuenta el Administrador con la lista típica del mueble y puede agregar.
  const fijas = p.listaDelRecojo;
  const [items, setItems] = useState(() => p.lista.map((x) => ({ ...x, marcada: fijas })));
  const [nueva, setNueva] = useState('');
  const marcadas = items.filter((x) => x.marcada);
  const piezas = marcadas.reduce((s, x) => s + x.cantidad, 0);
  const cambiarItem = (i: number, c: (x: (typeof items)[number]) => Partial<(typeof items)[number]>) => setItems((l) => l.map((x, j) => (j === i ? { ...x, ...c(x) } : x)));
  const agregarItem = () => { const n = nueva.trim(); if (!n) return; setItems((l) => [...l, { nombre: n, cantidad: 1, marcada: true, agregada: true }]); setNueva(''); };
  const [fotos, setFotos] = useState<File[]>([]);
  const [coincide, setCoincide] = useState<boolean | null>(null);
  const [observacion, setObservacion] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const vistas = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos]);
  useEffect(() => () => vistas.forEach((u) => URL.revokeObjectURL(u)), [vistas]);

  // Las fotos son la prueba del daño: solo se piden cuando el mueble no está como se cotizó.
  const fotosOk = coincide !== false || fotos.length >= fotosMinimas;
  const revisionOk = coincide === true || (coincide === false && observacion.trim().length >= 5 && fotosOk);
  const falta = !marcadas.length ? 'Marque las piezas que llegaron'
    : coincide == null ? 'Diga si el mueble está como se cotizó'
      : coincide === false && observacion.trim().length < 5 ? 'Cuente qué encontró'
        : !fotosOk ? `Falta ${fotosMinimas - fotos.length === 1 ? '1 foto' : `${fotosMinimas - fotos.length} fotos`} de lo que encontró` : null;
  const agregar = (l: FileList | null) => { if (l?.length) setFotos([...fotos, ...Array.from(l).filter((f) => f.type.startsWith('image/'))]); };

  // Qué pasará al guardar, en palabras.
  const resultado = p.materiales?.completo
      ? { tono: 'ok', icono: 'check' as IconName, texto: <>Pasará a <b>«Listo para producir»</b>: los materiales están completos.</> }
      : { tono: 'info', icono: 'package' as IconName, texto: <>Quedará <b>«Esperando material»</b>{p.materiales?.faltan.length ? ` (falta: ${p.materiales.faltan.slice(0, 2).join(', ')}${p.materiales.faltan.length > 2 ? '…' : ''})` : ''} y pasará solo a producir cuando llegue.</> };

  const guardar = async () => {
    setOcupado(true); setFalla(null);
    try {
      const r = await recepcionesApi.recibir(p.codigo, {
        // Con la lista del repartidor no se mandan: el sistema usa las del recojo.
        piezas: fijas ? undefined : marcadas.map((x) => ({ nombre: x.nombre, cantidad: x.cantidad, agregada: x.agregada })),
        coincide: coincide!, observacion: coincide ? undefined : observacion.trim(),
      }, coincide ? [] : fotos);
      onListo('Mueble recibido', coincide
        ? `${p.codigo}: ${r.estado === 'Listo para producir' ? 'pasó a «Listo para producir»' : 'espera el material para empezar'}. Se le avisó al cliente.`
        : `${p.codigo} quedó en el taller, sin pasar a producción, para recotizar con el cliente. Se le avisó que lo llamarán.`);
    } catch (e) { setFalla(mensaje(e, 'No se guardó. Intente de nuevo.')); } finally { setOcupado(false); }
  };

  return (
    <section className="card rc-panel" aria-label={`Recibir ${p.codigo}`}>
      <Cabeza p={p} />

      <Paso n={1} titulo={fijas ? 'Piezas que llegaron' : '¿Qué piezas llegaron?'} ok={marcadas.length > 0}>
        {fijas ? (
          <>
            <p className="muted">Las registró {p.recojo?.quien ?? 'el repartidor'} al recoger, frente al cliente. No se cambian en el taller: si algo no está bien, márquelo en el paso 2.</p>
            <ul className="rc-piezas-lista fija">
              {items.map((x, i) => (
                <li key={`${x.nombre}-${i}`} className="on">
                  <span className="rc-fija"><Icon name="check" size={16} strokeWidth={2.5} /><span>{x.nombre}{x.agregada && <small> · la agregó el repartidor</small>}</span></span>
                  <b className="rc-cant-fija">{x.cantidad}</b>
                </li>
              ))}
            </ul>
            {p.recojo && p.recojo.fotos.length > 0 && (
              <div className="rc-recojo">
                <small className="muted">Fotos del recojo, para comparar:</small>
                <div className="rc-galeria chica">{p.recojo.fotos.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" className="rc-foto"><img src={u} alt={`Foto ${i + 1} del recojo`} /></a>)}</div>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="muted">Marque cada pieza que llegó y corrija la cantidad. Agregue lo que no esté en la lista.</p>
            <ul className="rc-piezas-lista">
              {items.map((x, i) => (
                <li key={`${x.nombre}-${i}`} className={x.marcada ? 'on' : ''}>
                  <label className="rc-check">
                    <input type="checkbox" checked={x.marcada} onChange={(e) => { const v = e.target.checked; cambiarItem(i, () => ({ marcada: v })); }} />
                    <span>{x.nombre}{x.agregada && <small> · agregada</small>}</span>
                  </label>
                  <span className="rc-cant">
                    <button type="button" aria-label={`Una ${x.nombre} menos`} disabled={!x.marcada || x.cantidad <= 1} onClick={() => cambiarItem(i, (y) => ({ cantidad: Math.max(1, y.cantidad - 1) }))}>−</button>
                    <b>{x.cantidad}</b>
                    <button type="button" aria-label={`Una ${x.nombre} más`} disabled={!x.marcada} onClick={() => cambiarItem(i, (y) => ({ cantidad: y.cantidad + 1 }))}>+</button>
                  </span>
                </li>
              ))}
            </ul>
            <div className="rc-agregar-pieza">
              <input className="gw-input" maxLength={60} placeholder="Otra pieza (ej.: patas sueltas)" aria-label="Nombre de otra pieza" value={nueva} onChange={(e) => setNueva(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') agregarItem(); }} />
              <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" disabled={!nueva.trim()} onClick={agregarItem}><Icon name="plus" size={16} />Agregar</button>
            </div>
          </>
        )}
        <span className="rc-total">{fijas ? 'Recogidas' : 'Llegaron'} <b>{piezas}</b> {piezas === 1 ? 'pieza' : 'piezas'}</span>
      </Paso>

      <Paso n={2} titulo="¿El mueble está como se cotizó?" ok={revisionOk}>
        <div className="rc-cotizado">
          <span className="ov">Lo cotizado{p.cotizacion ? ` en ${p.cotizacion}` : ''}</span>
          <ul>{p.trabajo.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
        <p className="muted">Revíselo antes de tocarlo. Si tiene un daño o algo que la cotización no consideraba (estructura rota, polilla, resortes vencidos), no se empieza: hay que recotizar con el cliente.</p>
        <div className="rc-opciones" role="radiogroup" aria-label="¿El mueble está como se cotizó?">
          <button type="button" role="radio" aria-checked={coincide === true} className={`rc-opcion${coincide === true ? ' on' : ''}`} onClick={() => setCoincide(true)}>
            <span className="rc-ic chico ok"><Icon name="check" size={18} strokeWidth={2.5} /></span>
            <span><b>Sí, como se cotizó</b><small>Sigue a producción</small></span>
          </button>
          <button type="button" role="radio" aria-checked={coincide === false} className={`rc-opcion mal${coincide === false ? ' on' : ''}`} onClick={() => setCoincide(false)}>
            <span className="rc-ic chico mal"><Icon name="alert" size={18} /></span>
            <span><b>No, tiene un daño o algo no cotizado</b><small>Queda detenido para recotizar (V2) con el cliente</small></span>
          </button>
        </div>
        {coincide === false && (
          <div className="rc-dano" role="group" aria-labelledby="rc-dano-tit">
            <div className="rc-dano-cab">
              <b id="rc-dano-tit">Registre el daño</b>
              <span>Con esto se arma la recotización para el cliente.</span>
            </div>
            <div className={`rc-dano-campo${observacion.trim().length >= 5 ? ' ok' : ''}`}>
              <label htmlFor="rc-dano-obs" className="rc-dano-lbl">
                <span className="rc-dano-n" aria-hidden="true">{observacion.trim().length >= 5 ? <Icon name="check" size={13} strokeWidth={3} /> : 'a'}</span>
                <span>¿Qué encontró?</span>
              </label>
              <textarea id="rc-dano-obs" className="gw-input" rows={3} maxLength={300} placeholder="Ej.: polilla en la base, estructura rota en el brazo izquierdo" value={observacion} onChange={(e) => setObservacion(e.target.value)} />
              <small className="rc-dano-cuenta">{observacion.length}/300</small>
            </div>
            <div className={`rc-dano-campo${fotos.length >= fotosMinimas ? ' ok' : ''}`}>
              <span className="rc-dano-lbl">
                <span className="rc-dano-n" aria-hidden="true">{fotos.length >= fotosMinimas ? <Icon name="check" size={13} strokeWidth={3} /> : 'b'}</span>
                <span>Fotos del daño <small>· mínimo {fotosMinimas}</small></span>
              </span>
              <div className="rc-galeria">
                {vistas.map((u, i) => (
                  <span key={u} className="rc-foto"><img src={u} alt={`Foto ${i + 1} del daño`} /><button type="button" aria-label={`Quitar foto ${i + 1}`} onClick={() => setFotos(fotos.filter((_, j) => j !== i))}><Icon name="x" size={14} /></button></span>
                ))}
                <label className="rc-agregar">
                  <Icon name="camera" size={22} /><span>{fotos.length ? 'Otra foto' : 'Tomar o subir'}</span>
                  <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} />
                </label>
              </div>
            </div>
          </div>
        )}
      </Paso>

      <footer className="rc-pie">
        {coincide === true && <div className={`rc-resultado ${resultado.tono}`}><Icon name={resultado.icono} size={18} /><span>{resultado.texto}</span></div>}
        {falla && <Alert tone="danger" title="No se guardó" compact>{falla}</Alert>}
        <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <span className="muted">{falta ?? 'Todo listo para registrar.'}</span>
          <button type="button" className={`gw-btn ${coincide === false ? 'gw-btn-danger' : 'gw-btn-primary'}`} disabled={ocupado || falta != null} onClick={() => void guardar()}>
            {ocupado ? 'Guardando…' : coincide === false ? 'Registrar y detener' : 'Registrar recepción'}
          </button>
        </div>
      </footer>
    </section>
  );
}

function Detenido({ p, onListo }: { p: PorRecibir; onListo(t: string, txt: string): void }) {
  const [ocupado, setOcupado] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const continuar = async () => {
    setOcupado(true); setFalla(null);
    try {
      const r = await recepcionesApi.continuar(p.codigo);
      onListo('Pedido en marcha', `${p.codigo}: ${r.estado === 'Listo para producir' ? 'pasó a «Listo para producir»' : 'espera el material para empezar'}.`);
    } catch (e) { setFalla(mensaje(e, 'No se guardó. Intente de nuevo.')); } finally { setOcupado(false); }
  };
  return (
    <section className="card rc-panel" aria-label={`Revisar ${p.codigo}`}>
      <Cabeza p={p} />
      <div className="rc-hallazgo">
        <span className="ov">Daño o algo no cotizado, encontrado al recibirlo</span>
        <p>{p.detenido?.observacion}</p>
        {p.detenido?.piezas ? <small className="muted">Llegaron {p.detenido.piezas} {p.detenido.piezas === 1 ? 'pieza' : 'piezas'}.</small> : null}
      </div>
      <ol className="rc-pasos-txt">
        <li>Llame al cliente para recotizar (V2): <a href={`tel:${p.telefono}`}>{telefono(p.telefono)}</a>.</li>
        <li>Cuando lo acuerden, toque «Continuar». La recotización desde aquí llega con la etapa de daño oculto.</li>
      </ol>
      <footer className="rc-pie">
        {p.materiales && <div className={`rc-resultado ${p.materiales.completo ? 'ok' : 'info'}`}><Icon name={p.materiales.completo ? 'check' : 'package'} size={18} /><span>Al continuar pasará a <b>{p.materiales.completo ? '«Listo para producir»' : '«Esperando material»'}</b>.</span></div>}
        {falla && <Alert tone="danger" title="No se guardó" compact>{falla}</Alert>}
        <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <StatusChip status="Detenido" tone="danger" />
          <button type="button" className="gw-btn gw-btn-primary" disabled={ocupado} onClick={() => void continuar()}>{ocupado ? 'Guardando…' : 'Ya hablé con el cliente: continuar'}</button>
        </div>
      </footer>
    </section>
  );
}

function TodaviaNo({ p }: { p: PorRecibir }) {
  return (
    <section className="card rc-panel" aria-label={p.codigo}>
      <Cabeza p={p} />
      <div className="rc-espera">
        <Icon name="clock" size={28} />
        <b>Todavía no está en el taller</b>
        <span className="muted">{p.situacion === 'fallido' ? 'Acuerde otra fecha con el cliente.' : p.situacion === 'sin_recojo' ? 'Falta agendar el recojo con el cliente.' : 'Se podrá recibir cuando el conductor lo recoja.'}</span>
      </div>
    </section>
  );
}
