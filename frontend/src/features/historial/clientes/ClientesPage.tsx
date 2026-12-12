import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { TopAdmin } from '../../../app/layout/AdminLayout';
import { API_URL, ApiError, apiFetch } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { Icon } from '../../../shared/ui/Icon';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { TextField } from '../../../shared/ui/TextField';
import { Paginacion, usePaginacion } from '../../../shared/ui/Paginacion';
import { EIN_RE } from '../../seguridad/schemas';
import { MapsProvider } from '../../../shared/maps/MapsProvider';
import { MapaUbicacion } from '../../../shared/maps/MapaUbicacion';
import { DireccionAutocompletar } from '../../../shared/maps/DireccionAutocompletar';
import { mapsHabilitado } from '../../../shared/maps/config';
import './clientes.css';

/**
 * A17 Clientes (CU-H01 Registrar · H02 Actualizar o desactivar · decisiones AZ). La vista POR PERSONA.
 *  - Tabla a todo el ancho: se comparan clientes de un vistazo (en curso, último trabajo, saldo) y se ordena por lo que
 *    importa; pestañas con cuántos hay en cada grupo.
 *  - Expediente en un panel lateral (no saca de la lista) con pestañas Resumen · Pedidos · Pagos; «Desactivar» aparte,
 *    al final, para no tocarlo sin querer.
 *  - «Nuevo cliente» en el mismo panel.
 * Datos reales: GET /api/admin/clientes/todos y /:id; registrar, editar, desactivar y reactivar se guardan (bitácora).
 */
interface Fila {
  id: number; nombre: string; email: string | null; telefono: string; activo: boolean; motivoInactivo: string | null; desde: string;
  enCurso: number; ultimo: { codigo: string; mueble: string; fecha: string } | null;
  total: number; pagado: number; porConfirmar: number; saldo: number;
}
interface Movimiento { id: number; pedido: string; concepto: string; metodo: string; origen: string; monto: number; estado: 'Confirmado' | 'Por confirmar'; fecha: string }
interface Expediente {
  id: number; nombre: string; tipoPersona: 'persona' | 'empresa'; nombres: string; apellidos: string; razonSocial: string | null;
  email: string | null; telefono: string; tieneCuenta: boolean; canal: 'web' | 'local' | 'telefono'; desde: string;
  activo: boolean; motivoInactivo: string | null;
  direcciones: { id: number; texto: string; etiqueta: string | null; principal: boolean }[];
  solicitudes: { codigo: string; estado: string }[];
  enCurso: { codigo: string; mueble: string; estado: string }[];
  terminados: { codigo: string; mueble: string; fecha: string }[];
  cuenta: { total: number; pagado: number; porConfirmar: number; saldo: number };
  movimientos: Movimiento[];
  adelantoSugeridoPct: number; pedidosCerrados: number;
}

const dinero = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const tel = (t: string) => t.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
const iniciales = (n: string) => n.split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const fecha = (iso: string, conAnio = false) =>
  new Date(iso).toLocaleDateString('es-US', { weekday: 'short', day: 'numeric', month: 'short', ...(conAnio ? { year: 'numeric' } : {}), timeZone: 'America/New_York' }).replace(/[.,]/g, '');
const CANAL = { web: 'por la web', local: 'en el taller', telefono: 'por teléfono' } as const;
const METODO: Record<string, string> = { efectivo: 'efectivo', cheque: 'cheque', zelle: 'Zelle', transferencia: 'transferencia', tarjeta: 'tarjeta' };
const textoMovimiento = (m: Movimiento) =>
  `${m.concepto === 'adelanto' ? 'Adelanto' : 'Pago'} · ${METODO[m.metodo] ?? m.metodo}${m.origen === 'pasarela' ? ' en línea' : ''}`;
const errorDe = (e: unknown, porDefecto: string) => (e instanceof ApiError ? e.message : porDefecto);

type Grupo = 'Activos' | 'Con saldo' | 'En curso' | 'Inactivos';
const GRUPOS: { id: Grupo; pasa(c: Fila): boolean }[] = [
  { id: 'Activos', pasa: (c) => c.activo },
  { id: 'Con saldo', pasa: (c) => c.activo && c.saldo > 0 },
  { id: 'En curso', pasa: (c) => c.activo && c.enCurso > 0 },
  { id: 'Inactivos', pasa: (c) => !c.activo },
];
type Orden = 'nombre' | 'saldo' | 'reciente';

export function ClientesPage() {
  const [clientes, setClientes] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [grupo, setGrupo] = useState<Grupo>('Activos');
  const [orden, setOrden] = useState<Orden>('nombre');
  const [panel, setPanel] = useState<number | 'nuevo' | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(() => {
    if (!API_URL) { setClientes([]); return Promise.resolve(); }
    return apiFetch<Fila[]>('/admin/clientes/todos')
      .then((r) => { setClientes(r); setError(null); })
      .catch((e) => setError(errorDe(e, 'No pudimos cargar los clientes.')));
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const todos = clientes ?? [];
  const palabras = normalizar(q).split(/\s+/).filter(Boolean);
  const coincide = (c: Fila) => {
    const texto = normalizar(`${c.nombre} ${c.email ?? ''}`);
    const digitos = c.telefono.replace(/\D/g, '');
    return palabras.every((w) => texto.includes(w) || (w.replace(/\D/g, '').length >= 3 && digitos.includes(w.replace(/\D/g, ''))));
  };
  const g = GRUPOS.find((x) => x.id === grupo)!;
  const lista = todos.filter((c) => g.pasa(c) && coincide(c)).sort(
    orden === 'saldo' ? (a, b) => b.saldo - a.saldo : orden === 'reciente' ? (a, b) => b.desde.localeCompare(a.desde) : (a, b) => a.nombre.localeCompare(b.nombre),
  );
  // Vuelve a la primera página al cambiar de pestaña, búsqueda u orden (el mismo pie que Pagos y Usuarios).
  const pagina = usePaginacion(lista, [grupo, q, orden]);
  /** Tras guardar algo: aviso arriba y la tabla al día. */
  const alCambiar = (msg: string) => { setAviso(msg); void cargar(); };

  return (
    <>
      <TopAdmin crumb="Clientes" titulo="Clientes" debajo={<p className="muted cla-sub">Quién es cada cliente, cómo contactarlo, qué tiene abierto y cuánto debe.</p>}>
        <button type="button" className="gw-btn gw-btn-primary" onClick={() => { setPanel('nuevo'); setAviso(null); }}><Icon name="plus" size={18} />Nuevo cliente</button>
      </TopAdmin>
      {aviso && <Alert tone="success" title={aviso} />}
      {error && <Alert tone="danger" title="No pudimos cargar los clientes">{error}</Alert>}

      <div className="card cla-barra">
        <div className="cla-tabs" role="tablist" aria-label="Grupo de clientes">
          {GRUPOS.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={grupo === x.id} className={grupo === x.id ? 'on' : ''} onClick={() => setGrupo(x.id)}>
              {x.id} <span>{clientes ? todos.filter(x.pasa).length : '…'}</span>
            </button>
          ))}
        </div>
        <div className="cla-buscar">
          <label className="cla-q">
            <Icon name="search" size={18} />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, teléfono o correo" aria-label="Buscar cliente" />
          </label>
          <select className="gw-input cla-orden" value={orden} onChange={(e) => setOrden(e.target.value as Orden)} aria-label="Ordenar">
            <option value="nombre">Nombre (A–Z)</option><option value="saldo">Mayor saldo</option><option value="reciente">Más recientes</option>
          </select>
        </div>
      </div>

      {!clientes ? (!error && <p className="muted" role="status">Cargando clientes…</p>) : lista.length === 0 ? (
        <EmptyState icon="user" title={q ? 'Sin resultados' : `No hay clientes en «${grupo}»`}>{q ? 'Pruebe con otro nombre, teléfono o correo.' : 'Cambie de grupo arriba.'}</EmptyState>
      ) : (
        <div className="gw-con-pg">
        <div className="tbl-box cla-tabla">
          <table className="t">
            <thead><tr><th>Cliente</th><th>Teléfono</th><th>En curso</th><th>Último trabajo</th><th className="r">Saldo</th><th><span className="sr-only">Abrir</span></th></tr></thead>
            <tbody>
              {pagina.visibles.map((c) => (
                <tr key={c.id} className={panel === c.id ? 'cla-sel' : undefined} onClick={() => setPanel(c.id)}>
                  <td>
                    <button type="button" className="cla-nombre" onClick={(e) => { e.stopPropagation(); setPanel(c.id); }}>
                      <span className={`cla-av${c.activo ? '' : ' off'}`} aria-hidden="true">{iniciales(c.nombre)}</span>
                      <span><b>{c.nombre}</b><small>{c.email ?? 'Sin correo'}</small></span>
                    </button>
                  </td>
                  <td className="num">{tel(c.telefono)}</td>
                  <td>{c.activo ? (c.enCurso ? <span className="cla-pill">{c.enCurso} en curso</span> : <span className="muted">—</span>) : <StatusChip status="Inactivo" tone="neutral" />}</td>
                  <td>{c.ultimo ? <span>{c.ultimo.mueble}<small className="muted cla-bloque">{fecha(c.ultimo.fecha)}</small></span> : <span className="muted">Sin trabajos</span>}</td>
                  <td className={`r num${c.saldo > 0 ? ' cla-debe' : ''}`}>{c.saldo > 0 ? dinero(c.saldo) : <span className="muted">$0</span>}</td>
                  <td className="r"><Icon name="chevron-right" size={18} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Paginacion {...pagina.props} />
        </div>
      )}

      {panel === 'nuevo' && (
        <Panel titulo="Nuevo cliente" sub="Para quien llama o viene al taller" onCerrar={() => setPanel(null)}>
          <MapsProvider><Nuevo existentes={todos} onAbrir={(id) => setPanel(id)} onCancelar={() => setPanel(null)}
            onGuardado={(e) => { setPanel(e.id); alCambiar(`Cliente ${e.nombre} registrado${e.tieneCuenta ? ': le llegará un correo para crear su contraseña' : ''}`); }} /></MapsProvider>
        </Panel>
      )}
      {typeof panel === 'number' && <PanelCliente key={panel} id={panel} onCerrar={() => setPanel(null)} onCambio={alCambiar} />}
    </>
  );
}

/** Panel lateral (diálogo): Esc cierra, el foco entra y vuelve; en pantallas angostas ocupa todo el ancho. */
function Panel({ titulo, sub, avatar, inactivo, onCerrar, children }: { titulo: string; sub: string; avatar?: string; inactivo?: boolean; onCerrar(): void; children: ReactNode }) {
  const cerrarRef = useRef<HTMLButtonElement>(null);
  const alCerrar = useRef(onCerrar);
  alCerrar.current = onCerrar;
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    cerrarRef.current?.focus();
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar.current(); };
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('keydown', tecla); previo?.focus(); };
  }, []);
  return createPortal(
    <>
      <div className="cla-dim" onClick={onCerrar} aria-hidden="true" />
      <aside className="cla-drw" role="dialog" aria-modal="true" aria-labelledby="cla-drw-tit">
        <header className="cla-drw-cab">
          {avatar && <span className={`cla-av grande${inactivo ? ' off' : ''}`} aria-hidden="true">{avatar}</span>}
          <div className="cla-drw-tx"><h2 id="cla-drw-tit">{titulo}</h2><span className="muted">{sub}</span></div>
          <button ref={cerrarRef} type="button" className="cla-x" aria-label="Cerrar" onClick={onCerrar}><Icon name="x" size={20} /></button>
        </header>
        <div className="cla-drw-cuerpo">{children}</div>
      </aside>
    </>,
    document.body,
  );
}

/** Carga el expediente y lo muestra en el panel. */
function PanelCliente({ id, onCerrar, onCambio }: { id: number; onCerrar(): void; onCambio(msg: string): void }) {
  const [c, setC] = useState<Expediente | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiFetch<Expediente>(`/admin/clientes/${id}`).then(setC).catch((e) => setError(errorDe(e, 'No pudimos abrir el expediente.')));
  }, [id]);
  if (!c) {
    return (
      <Panel titulo={error ? 'No se pudo abrir' : 'Cargando…'} sub="Expediente del cliente" onCerrar={onCerrar}>
        {error ? <Alert tone="danger" title={error} /> : <p className="muted" role="status">Cargando el expediente…</p>}
      </Panel>
    );
  }
  return (
    <Panel titulo={c.nombre} sub={`Cliente desde el ${fecha(c.desde, true)} · se registró ${CANAL[c.canal]}`} avatar={iniciales(c.nombre)} inactivo={!c.activo} onCerrar={onCerrar}>
      <Ficha c={c} onCambio={(nuevo, msg) => { setC(nuevo); onCambio(msg); }} />
    </Panel>
  );
}

function Ficha({ c, onCambio }: { c: Expediente; onCambio(c: Expediente, aviso: string): void }) {
  const [tab, setTab] = useState<'resumen' | 'pedidos' | 'pagos'>('resumen');
  const [editando, setEditando] = useState(false);
  const [desactivando, setDesactivando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [f, setF] = useState({ nombres: c.nombres, apellidos: c.apellidos, telefono: tel(c.telefono) });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<{ mensaje: string; errores: Record<string, string> } | null>(null);
  const nPedidos = c.enCurso.length + c.terminados.length + c.solicitudes.length;
  const saldo = c.cuenta.saldo;

  const enviar = async (ruta: string, init: RequestInit, msg: string, despues?: () => void) => {
    setEnviando(true);
    setError(null);
    try {
      const nuevo = await apiFetch<Expediente>(ruta, init);
      onCambio(nuevo, msg);
      despues?.();
    } catch (e) {
      setError({ mensaje: errorDe(e, 'No se pudo guardar. Intente de nuevo.'), errores: e instanceof ApiError ? e.errores : {} });
    } finally {
      setEnviando(false);
    }
  };
  const guardarDatos = () => {
    const digitos = f.telefono.replace(/\D/g, '').slice(-10);
    void enviar(`/admin/clientes/${c.id}`, { method: 'PATCH', body: JSON.stringify({ nombres: f.nombres.trim(), apellidos: f.apellidos.trim(), telefono: `+1${digitos}` }) },
      'Datos guardados', () => setEditando(false));
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      {!c.activo && <Alert tone="info" compact title="Cliente inactivo">{c.motivoInactivo ? `Motivo: ${c.motivoInactivo}. ` : ''}Sus pedidos y pagos se conservan.</Alert>}

      <div className="cla-cifras">
        <div><span>En curso</span><b>{c.enCurso.length}</b></div>
        <div><span>Terminados</span><b>{c.terminados.length}</b></div>
        <div className={saldo > 0 ? 'debe' : ''}><span>Saldo</span><b>{dinero(saldo)}</b>{c.cuenta.porConfirmar > 0 && <small>{dinero(c.cuenta.porConfirmar)} por confirmar</small>}</div>
      </div>

      <div className="cla-tabs chica" role="tablist" aria-label="Expediente">
        {([['resumen', 'Resumen'], ['pedidos', `Pedidos (${nPedidos})`], ['pagos', `Pagos (${c.movimientos.length})`]] as const).map(([id, t]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{t}</button>
        ))}
      </div>

      {error && !desactivando && <Alert tone="danger" compact title={error.mensaje} />}

      {tab === 'resumen' && (
        <section className="stack" style={{ gap: 12 }} aria-label="Contacto">
          <div className="between"><h3 className="cla-h3">Contacto</h3>{c.activo && !editando && <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" onClick={() => { setEditando(true); setError(null); }}>Editar datos</button>}</div>
          {editando ? (
            <div className="stack" style={{ gap: 12 }}>
              <TextField label={c.tipoPersona === 'empresa' ? 'Nombres del contacto' : 'Nombres'} required value={f.nombres} error={error?.errores.nombres} onChange={(e) => setF({ ...f, nombres: e.target.value })} />
              <TextField label={c.tipoPersona === 'empresa' ? 'Apellidos del contacto' : 'Apellidos'} required value={f.apellidos} error={error?.errores.apellidos} onChange={(e) => setF({ ...f, apellidos: e.target.value })} />
              <TextField label="Teléfono" required inputMode="tel" value={f.telefono} error={error?.errores.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} />
              <p className="cla-nota"><Icon name="info" size={16} />El correo lo cambia el cliente desde Mi perfil: con él entra a su cuenta.</p>
              <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="gw-btn gw-btn-ghost gw-btn-sm" onClick={() => { setEditando(false); setError(null); }}>Cancelar</button>
                <button type="button" className="gw-btn gw-btn-primary gw-btn-sm" disabled={enviando} onClick={guardarDatos}>{enviando ? 'Guardando…' : 'Guardar'}</button>
              </div>
            </div>
          ) : (
            <dl className="cla-kv">
              <div><dt>Teléfono</dt><dd>{tel(c.telefono)}</dd></div>
              <div><dt>Correo</dt><dd>{c.email ?? <span className="muted">Sin correo · no tiene cuenta</span>}</dd></div>
              <div className="ancho"><dt>Direcciones</dt><dd>
                {c.direcciones.length ? c.direcciones.map((d) => <span key={d.id}>{d.texto}{d.principal && <small className="cla-principal"> · principal</small>}</span>) : <span className="muted">Sin dirección guardada</span>}
              </dd></div>
            </dl>
          )}
          <p className="cla-nota"><Icon name="info" size={16} />Su próxima cotización sugerirá {c.adelantoSugeridoPct} % de adelanto ({c.pedidosCerrados > 0 ? 'ya tiene pedidos cerrados' : 'todavía no tiene pedidos cerrados'}).</p>
        </section>
      )}

      {tab === 'pedidos' && (
        <section className="stack" style={{ gap: 10 }} aria-label="Pedidos">
          {nPedidos === 0 ? <p className="muted" style={{ margin: 0 }}>Todavía no tiene solicitudes ni pedidos.</p> : (
            <ul className="cla-filas">
              {c.solicitudes.map((s) => <li key={s.codigo}><Link to={`/admin/solicitudes?ver=${s.codigo}`}><b>{s.codigo}</b><span>Solicitud</span><StatusChip status={s.estado} tone="info" /></Link></li>)}
              {c.enCurso.map((p) => <li key={p.codigo}><Link to={`/admin/pedidos/${p.codigo}`}><b>{p.codigo}</b><span>{p.mueble}</span><StatusChip status={p.estado} /></Link></li>)}
              {c.terminados.map((p) => <li key={p.codigo}><Link to={`/admin/pedidos/${p.codigo}`}><b>{p.codigo}</b><span>{p.mueble} · {fecha(p.fecha)}</span><StatusChip status="Cerrado" tone="neutral" /></Link></li>)}
            </ul>
          )}
          <Link to="/admin/historial" className="cla-enlace">Ver sus trabajos con fotos en Historial →</Link>
        </section>
      )}

      {tab === 'pagos' && (
        <section className="stack" style={{ gap: 10 }} aria-label="Pagos">
          <div className="cla-cuenta"><span>Total <b>{dinero(c.cuenta.total)}</b></span><span>Pagado <b>{dinero(c.cuenta.pagado)}</b></span><span>Saldo <b className={saldo > 0 ? 'cla-debe' : ''}>{dinero(saldo)}</b></span></div>
          {c.movimientos.length ? (
            <ul className="cla-movs">
              {c.movimientos.map((m) => (
                <li key={m.id}><span><b>{textoMovimiento(m)}</b><small>{fecha(m.fecha)} · {m.pedido}</small></span><span className="cla-mov-der"><b className="num">{dinero(m.monto)}</b><StatusChip status={m.estado} tone={m.estado === 'Confirmado' ? 'success' : 'warning'} /></span></li>
              ))}
            </ul>
          ) : <p className="muted" style={{ margin: 0 }}>Sin pagos registrados.</p>}
          <Link to="/admin/pagos" className="cla-enlace">Ir a Pagos →</Link>
        </section>
      )}

      {/* Aparte y al final: desactivar o reactivar (nada se borra · RG-03). */}
      <section className="cla-cuidado" aria-label="Estado del cliente">
        {c.activo ? (desactivando ? (
          <div className="stack" style={{ gap: 10 }}>
            <b>¿Desactivar a {c.nombre}?</b>
            <span className="muted" style={{ fontSize: 13.5 }}>No se borra nada: sus pedidos y pagos se conservan. Deja de aparecer en «Activos» y ya no puede entrar a su cuenta.</span>
            {c.enCurso.length > 0 ? <Alert tone="warning" compact title="Tiene pedidos en curso">Termínelos o cancélelos antes de desactivarlo.</Alert> : (
              <TextField label="Motivo" required value={motivo} error={error?.errores.motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: registro duplicado" />
            )}
            {error && <Alert tone="danger" compact title={error.mensaje} />}
            <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" className="gw-btn gw-btn-ghost gw-btn-sm" onClick={() => { setDesactivando(false); setError(null); }}>Cancelar</button>
              <button type="button" className="gw-btn gw-btn-danger gw-btn-sm" disabled={motivo.trim().length < 3 || c.enCurso.length > 0 || enviando}
                onClick={() => void enviar(`/admin/clientes/${c.id}/desactivar`, { method: 'POST', body: JSON.stringify({ motivo: motivo.trim() }) }, `${c.nombre} quedó inactivo`, () => setDesactivando(false))}>
                {enviando ? 'Desactivando…' : 'Desactivar'}
              </button>
            </div>
          </div>
        ) : <button type="button" className="cla-enlace peligro" onClick={() => { setDesactivando(true); setError(null); }}>Desactivar cliente</button>)
          : <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" disabled={enviando}
              onClick={() => void enviar(`/admin/clientes/${c.id}/reactivar`, { method: 'POST' }, `${c.nombre} se reactivó`)}>Reactivar cliente</button>}
      </section>
    </div>
  );
}

const TIPOS = [
  { valor: 'persona', titulo: 'Persona', desc: 'Muebles de su casa', icono: 'user' },
  { valor: 'empresa', titulo: 'Empresa', desc: 'Hoteles, oficinas, decoradores · pide el EIN', icono: 'building' },
] as const;

/**
 * H01 Registrar cliente (llamada o visita): lo mínimo para cotizarle; avisa si ya existe. Persona o empresa con los
 * mismos campos que A3; el tipo se elige solo aquí y después no se edita (decisiones BC).
 */
function Nuevo({ existentes, onAbrir, onCancelar, onGuardado }: { existentes: Fila[]; onAbrir(id: number): void; onCancelar(): void; onGuardado(e: Expediente): void }) {
  const [f, setF] = useState({
    tipoPersona: 'persona' as 'persona' | 'empresa', razonSocial: '', documento: '',
    nombres: '', apellidos: '', telefono: '', email: '', direccion: '',
  });
  // Decisiones BD: el punto del mapa (al elegir una sugerencia o tocar el mapa); se borra si se reescribe la dirección.
  const [ubicacion, setUbicacion] = useState<google.maps.LatLngLiteral | null>(null);
  const empresa = f.tipoPersona === 'empresa';
  const [intento, setIntento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorApi, setErrorApi] = useState<{ mensaje: string; errores: Record<string, string> } | null>(null);
  const digitos = f.telefono.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  const correo = f.email.trim().toLowerCase();
  const duplicado = existentes.find((c) => (digitos.length === 10 && c.telefono.endsWith(digitos)) || (correo && c.email?.toLowerCase() === correo));
  const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim());
  const err = {
    razonSocial: empresa && !f.razonSocial.trim() ? 'Falta el nombre legal de la empresa' : '',
    documento: empresa && !EIN_RE.test(f.documento.trim()) ? 'El EIN tiene 9 dígitos: 12-3456789' : '',
    nombres: !f.nombres.trim() ? (empresa ? 'Ingrese el nombre del contacto' : 'Ingrese los nombres') : '',
    apellidos: !empresa && !f.apellidos.trim() ? 'Ingrese los apellidos' : '',
    telefono: digitos.length !== 10 ? 'Código de área + 7 dígitos (EE. UU.)' : '',
    email: empresa && !f.email.trim() ? 'Falta el correo de trabajo' : f.email && !correoValido ? 'Revise el correo' : '',
    direccion: f.direccion.trim().length < 5 ? 'Ingrese la dirección' : '',
  };
  const guardar = async () => {
    setIntento(true);
    if (Object.values(err).some(Boolean) || duplicado) return;
    setEnviando(true);
    setErrorApi(null);
    try {
      const e = await apiFetch<Expediente>('/admin/clientes', {
        method: 'POST',
        body: JSON.stringify({
          tipoPersona: f.tipoPersona, nombres: f.nombres.trim(), apellidos: f.apellidos.trim(),
          ...(empresa && { razonSocial: f.razonSocial.trim(), documento: f.documento.trim() }),
          telefono: `+1${digitos}`, email: correo || undefined, direccion: f.direccion.trim(),
          ...(ubicacion && { latitud: ubicacion.lat, longitud: ubicacion.lng }),
        }),
      });
      onGuardado(e);
    } catch (e) {
      setErrorApi({ mensaje: errorDe(e, 'No se pudo registrar. Intente de nuevo.'), errores: e instanceof ApiError ? e.errores : {} });
    } finally {
      setEnviando(false);
    }
  };
  const errorCampo = (k: keyof typeof err) => (intento ? err[k] || errorApi?.errores[k] : undefined);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <span className="gw-field-label" id="cla-tipo">Tipo de cliente</span>
      <div role="radiogroup" aria-labelledby="cla-tipo" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
        {TIPOS.map((t) => (
          <button key={t.valor} type="button" role="radio" aria-checked={f.tipoPersona === t.valor} className={f.tipoPersona === t.valor ? 'opt on' : 'opt'}
            onClick={() => setF({ ...f, tipoPersona: t.valor })}>
            <span className="ic"><Icon name={t.icono} /></span><span><b>{t.titulo}</b><small>{t.desc}</small></span>
          </button>
        ))}
      </div>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>El tipo no se cambia después: revíselo antes de registrar.</p>
      {empresa && (
        <>
          <TextField label="Nombre legal de la empresa" required maxLength={160} value={f.razonSocial} error={errorCampo('razonSocial')} onChange={(e) => setF({ ...f, razonSocial: e.target.value })} placeholder="Ej.: Maple Grove Offices LLC" />
          <TextField label="EIN · identificación fiscal" required value={f.documento} error={errorCampo('documento')} onChange={(e) => setF({ ...f, documento: e.target.value })} placeholder="12-3456789" hint="9 dígitos que emite el IRS" />
          <span className="gw-field-label">Persona de contacto</span>
        </>
      )}
      <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 200px' }}><TextField label="Nombres" required value={f.nombres} error={errorCampo('nombres')} onChange={(e) => setF({ ...f, nombres: e.target.value })} placeholder="Ej.: Pedro" /></div>
        <div style={{ flex: '1 1 200px' }}><TextField label="Apellidos" required={!empresa} optional={empresa} value={f.apellidos} error={errorCampo('apellidos')} onChange={(e) => setF({ ...f, apellidos: e.target.value })} placeholder="Ej.: Ruiz" /></div>
      </div>
      <TextField label="Teléfono" required inputMode="tel" value={f.telefono} error={errorCampo('telefono')} onChange={(e) => setF({ ...f, telefono: e.target.value })} placeholder="(973) 555-0142" />
      <TextField label={empresa ? 'Correo de trabajo' : 'Correo'} required={empresa} optional={!empresa} type="email" value={f.email} error={errorCampo('email')} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder={empresa ? 'compras@empresa.com' : 'pedro@correo.com'}
        hint={empresa ? 'Aquí le llegan la cotización, los comprobantes y la invitación a su cuenta' : 'Con correo le llega la invitación para crear su contraseña'} />
      <div className="stack" style={{ gap: 8 }}>
        {mapsHabilitado ? (
          <>
            <DireccionAutocompletar label={empresa ? 'Dirección de la empresa' : 'Dirección'} required error={errorCampo('direccion')} value={f.direccion}
              onChange={(texto) => { setF({ ...f, direccion: texto }); setUbicacion(null); }}
              onElegir={(d) => { setF({ ...f, direccion: d.texto }); setUbicacion(d.ubicacion); }} />
          </>
        ) : (
          <TextField label={empresa ? 'Dirección de la empresa' : 'Dirección'} required value={f.direccion} error={errorCampo('direccion')}
            onChange={(e) => { setF({ ...f, direccion: e.target.value }); setUbicacion(null); }} placeholder="Calle, número, ciudad" hint="Para el recojo, la visita y el transporte" />
        )}
        <MapaUbicacion alto={200} ubicacion={ubicacion} etiqueta={ubicacion ? f.direccion.split(',')[0] : undefined}
          onElegir={(d) => { setF((x) => ({ ...x, direccion: d.texto })); setUbicacion(d.ubicacion); }} />
      </div>
      {duplicado && (
        <Alert tone="warning" compact title={`Ya existe: ${duplicado.nombre}`}>
          Ese teléfono o correo ya es de un cliente. <button type="button" className="cla-enlace" onClick={() => onAbrir(duplicado.id)}>Abrir su expediente</button>
        </Alert>
      )}
      {errorApi && <Alert tone="danger" compact title={errorApi.mensaje} />}
      <div className="row cla-drw-pie">
        <button type="button" className="gw-btn gw-btn-ghost" onClick={onCancelar}>Cancelar</button>
        <button type="button" className="gw-btn gw-btn-primary" disabled={enviando} onClick={() => void guardar()}>{enviando ? 'Registrando…' : empresa ? 'Registrar empresa' : 'Registrar cliente'}</button>
      </div>
    </div>
  );
}
