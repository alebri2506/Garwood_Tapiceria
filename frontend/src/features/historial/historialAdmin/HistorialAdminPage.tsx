import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TopAdmin } from '../../../app/layout/AdminLayout';
import { API_URL, ApiError, apiFetch } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { Icon } from '../../../shared/ui/Icon';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { TextField } from '../../../shared/ui/TextField';
import { UploadZone } from '../../../shared/ui/UploadZone';
import { pedidoAnterior, type PedidoAnteriorDto } from '../../comercial/pedidos/pedidosApi';
import { dolares, type PedidoAnterior } from '../../comercial/pedidos/datos';
import './historialAdmin.css';

/**
 * A12 Historial del Administrador (CU-H04, H07 · decisiones AY, 05/12).
 *  - «Trabajos»: los pedidos terminados (Cerrados y Cancelados) de todos los clientes, con DATOS REALES. Una sola barra
 *    busca por cliente, teléfono, mueble, tela o código (sin tildes ni mayúsculas); filtros por mueble, servicio, fecha y
 *    estado; al elegir uno, su ficha a la derecha con antes / después, lo que pasó y los pagos (sin costos · RG-08).
 *  - «Folders en papel» (H07): SOLO DISEÑO. Digitalizar las órdenes antiguas todavía no guarda nada.
 */
type Trabajo = PedidoAnterior & { cliente: { nombre: string; telefono: string | null; ciudad: string | null } };
type Dto = PedidoAnteriorDto & { cliente: Trabajo['cliente'] };

const normalizar = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const soloDigitos = (t: string) => t.replace(/\D/g, '');
const telefono = (t: string | null) => (t ? t.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3') : '—');
const FECHAS = ['Cualquier fecha', 'Últimos 3 meses', 'Este año', 'Años anteriores'] as const;
const ORDENES = ['Más recientes', 'Más antiguos', 'Mayor monto'] as const;

export function HistorialAdminPage() {
  const [tab, setTab] = useState<'trabajos' | 'folders'>('trabajos');
  const [datos, setDatos] = useState<Trabajo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!API_URL) { setDatos([]); return; }
    apiFetch<Dto[]>('/admin/historial')
      .then((r) => setDatos(r.map((d) => ({ ...pedidoAnterior(d), cliente: d.cliente }))))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'No pudimos cargar el historial.'));
  }, []);

  return (
    <>
      <TopAdmin
        crumb="Historial"
        titulo="Historial de trabajos"
        debajo={<p className="muted ha-sub">Lo que se entregó y cerró. Busque por cliente, teléfono, mueble, tela o código.</p>}
      />
      <div className="ha-tabs" role="tablist" aria-label="Historial">
        <button type="button" role="tab" aria-selected={tab === 'trabajos'} className={tab === 'trabajos' ? 'on' : ''} onClick={() => setTab('trabajos')}>
          Trabajos <span>{datos ? datos.length : '…'}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'folders'} className={tab === 'folders' ? 'on' : ''} onClick={() => setTab('folders')}>
          Folders en papel
        </button>
      </div>
      {error && <Alert tone="danger" title="No pudimos cargar el historial">{error}</Alert>}
      {tab === 'trabajos' ? (datos ? <Trabajos datos={datos} /> : !error && <p className="muted" role="status">Cargando el historial…</p>) : <Folders />}
    </>
  );
}

function Trabajos({ datos }: { datos: Trabajo[] }) {
  const [q, setQ] = useState('');
  const [mueble, setMueble] = useState('');
  const [servicio, setServicio] = useState('');
  const [fecha, setFecha] = useState(0);
  const [estado, setEstado] = useState('');
  const [orden, setOrden] = useState(0);
  const [elegido, setElegido] = useState<string | null>(null);

  const opciones = useMemo(() => ({
    muebles: [...new Set(datos.map((d) => d.mueble))].sort(),
    servicios: [...new Set(datos.map((d) => d.servicio))].sort(),
  }), [datos]);

  const hoy = new Date().toISOString().slice(0, 10);
  const hace3m = new Date(Date.now() - 92 * 86_400_000).toISOString().slice(0, 10);
  const palabras = normalizar(q).split(/\s+/).filter(Boolean);
  const resultado = datos.filter((d) => {
    const texto = normalizar([d.codigo, d.titulo, d.tela, d.servicio, d.cliente.nombre, d.cliente.ciudad ?? ''].join(' '));
    const tel = soloDigitos(d.cliente.telefono ?? '');
    const pasaQ = palabras.every((w) => texto.includes(w) || (soloDigitos(w).length >= 3 && tel.includes(soloDigitos(w))));
    const pasaF = fecha === 0 || (fecha === 1 ? d.iso >= hace3m : fecha === 2 ? d.iso.slice(0, 4) === hoy.slice(0, 4) : d.iso.slice(0, 4) < hoy.slice(0, 4));
    return pasaQ && pasaF && (!mueble || d.mueble === mueble) && (!servicio || d.servicio === servicio) && (!estado || d.estado === estado);
  }).sort(orden === 0 ? (a, b) => b.iso.localeCompare(a.iso) : orden === 1 ? (a, b) => a.iso.localeCompare(b.iso) : (a, b) => b.total - a.total);
  const hayFiltros = Boolean(q || mueble || servicio || fecha || estado);
  const sel = resultado.find((d) => d.codigo === elegido) ?? null;
  const limpiar = () => { setQ(''); setMueble(''); setServicio(''); setFecha(0); setEstado(''); };

  if (datos.length === 0) {
    return <EmptyState icon="history" title="Todavía no hay trabajos terminados">Cuando un pedido se entregue y quede pagado (o se cancele), aparecerá aquí.</EmptyState>;
  }

  return (
    <>
      <div className="card ha-buscar">
        <label className="ha-q">
          <Icon name="search" size={20} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar en el historial"
            placeholder="Cliente, teléfono, mueble, tela o código (ej.: Laura, 973 555, sofá, chenille, PED-0004)" />
        </label>
        <div className="ha-filtros">
          <select className="gw-input" value={mueble} onChange={(e) => setMueble(e.target.value)} aria-label="Mueble">
            <option value="">Mueble: todos</option>{opciones.muebles.map((m) => <option key={m}>{m}</option>)}
          </select>
          <select className="gw-input" value={servicio} onChange={(e) => setServicio(e.target.value)} aria-label="Servicio">
            <option value="">Servicio: todos</option>{opciones.servicios.map((m) => <option key={m}>{m}</option>)}
          </select>
          <select className="gw-input" value={fecha} onChange={(e) => setFecha(Number(e.target.value))} aria-label="Fecha">
            {FECHAS.map((f, i) => <option key={f} value={i}>{f}</option>)}
          </select>
          <select className="gw-input" value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado">
            <option value="">Estado: todos</option><option>Cerrado</option><option>Cancelado</option>
          </select>
          {hayFiltros && <button type="button" className="ha-enlace" onClick={limpiar}>Limpiar</button>}
          <span className="ha-cuenta" role="status"><b>{resultado.length}</b> {resultado.length === 1 ? 'trabajo' : 'trabajos'}</span>
          <select className="gw-input ha-orden" value={orden} onChange={(e) => setOrden(Number(e.target.value))} aria-label="Ordenar">
            {ORDENES.map((o, i) => <option key={o} value={i}>{o}</option>)}
          </select>
        </div>
      </div>

      <div className="ha-cols">
        <div className="ha-lista">
          {resultado.length === 0 && <EmptyState icon="search" title="Sin resultados">Pruebe con otra palabra o quite algún filtro.</EmptyState>}
          {resultado.map((d) => (
            <button key={d.codigo} type="button" className={`card ha-item${sel?.codigo === d.codigo ? ' on' : ''}`} aria-pressed={sel?.codigo === d.codigo} onClick={() => setElegido(d.codigo)}>
              <span className="ha-fotos" aria-hidden="true">
                {d.fotoAntes ? <img src={d.fotoAntes} alt="" /> : <span />}
                {d.fotoDespues ? <img src={d.fotoDespues} alt="" /> : <span />}
              </span>
              <span className="ha-tx">
                <span className="ov">{d.codigo} · {d.estado === 'Cancelado' ? 'cancelado' : 'entregado'} {d.entregado}</span>
                <b>{d.titulo}</b>
                <span className="ha-cli">{d.cliente.nombre}{d.cliente.ciudad ? ` · ${d.cliente.ciudad}` : ''}</span>
                <span className="ha-tela">{d.servicio} · {d.tela}</span>
              </span>
              <span className="ha-der">
                <StatusChip status={d.estado} tone={d.estado === 'Cancelado' ? 'danger' : 'neutral'} />
                <b className="num">{dolares(d.total)}</b>
              </span>
            </button>
          ))}
        </div>

        <aside className="ha-ficha" aria-live="polite">
          {sel ? <Ficha d={sel} onCerrar={() => setElegido(null)} /> : (
            <div className="card ha-vacia"><Icon name="clipboard" size={22} /><span>Elija un trabajo para ver su ficha: antes y después, lo que pasó y los pagos.</span></div>
          )}
        </aside>
      </div>
    </>
  );
}

function Ficha({ d, onCerrar }: { d: Trabajo; onCerrar(): void }) {
  return (
    <section className="card stack ha-detalle" aria-labelledby="ha-tit">
      <div className="between" style={{ alignItems: 'flex-start', gap: 10 }}>
        <div className="stack" style={{ gap: 4 }}>
          <span className="ov">{d.codigo} · {d.servicio}</span>
          <h2 id="ha-tit" style={{ fontSize: 19 }}>{d.titulo}</h2>
        </div>
        <button type="button" className="ha-cerrar" aria-label="Cerrar la ficha" onClick={onCerrar}><Icon name="x" size={18} /></button>
      </div>
      <div className="ha-antes">
        <figure>{d.fotoAntes ? <img src={d.fotoAntes} alt="Antes: foto de la solicitud" /> : <span />}<figcaption>Antes</figcaption></figure>
        <figure>{d.fotoDespues ? <img src={d.fotoDespues} alt="Después: mueble entregado" /> : <span />}<figcaption>Después</figcaption></figure>
      </div>
      <dl className="ha-kv">
        <div><dt>Cliente</dt><dd>{d.cliente.nombre}<small>{telefono(d.cliente.telefono)}{d.cliente.ciudad ? ` · ${d.cliente.ciudad}` : ''}</small></dd></div>
        <div><dt>Tela</dt><dd>{d.tela}{d.yardas !== '—' && <small>{d.yardas}</small>}</dd></div>
        <div><dt>{d.estado === 'Cancelado' ? 'Cancelado' : 'Entregado'}</dt><dd>{d.entregado}<small>{d.duracion}</small></dd></div>
        <div><dt>Piezas · traslado</dt><dd>{d.piezas}<small>{d.traslado}</small></dd></div>
        <div><dt>Total</dt><dd>{dolares(d.total)}<small>pagado · {d.medios}</small></dd></div>
        <div><dt>Estado</dt><dd><StatusChip status={d.estado} tone={d.estado === 'Cancelado' ? 'danger' : 'neutral'} /></dd></div>
      </dl>
      <div className="stack" style={{ gap: 6 }}>
        <span className="ov">Qué se hizo</span>
        <p style={{ margin: 0, fontSize: 14, lineHeight: '21px' }}>{d.trabajo}</p>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        <span className="ov">Lo que pasó <small className="muted">(se arma solo)</small></span>
        <ol className="ha-linea">{d.eventos.map((e) => <li key={e.d + e.t}><span className="d">{e.d}</span><span>{e.t}</span></li>)}</ol>
      </div>
      {d.pagos.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <span className="ov">Pagos</span>
          {d.pagos.map((p) => <div key={p.m} className="between ha-pago"><span>{p.c}<small>{p.m}</small></span><b className="num">{p.a}</b></div>)}
        </div>
      )}
      <Link className="gw-btn gw-btn-secondary gw-btn-block" to={`/admin/pedidos/${d.codigo}`}>Abrir la ficha del pedido</Link>
    </section>
  );
}

/** H07 Folders en papel: SOLO DISEÑO (todavía no se guardan). */
function Folders() {
  const [scan, setScan] = useState<File[]>([]);
  return (
    <div className="ha-cols">
      <div className="card stack" style={{ gap: 16 }}>
        <h2 style={{ fontSize: 18 }}>Digitalizar una orden del folder</h2>
        <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: '20px' }}>
          Escanee o fotografíe la orden y anote lo mínimo para encontrarla. Aparecerá en «Trabajos» como «Folder» con el año.
        </p>
        <UploadZone title="Escanee o fotografíe la orden" hint="PDF o fotos · todas las hojas" accept="image/*,application/pdf" files={scan} onChange={setScan} />
        <div className="ha-grid3">
          <TextField label="Cliente" required placeholder="Ej.: Robert King" />
          <TextField label="Teléfono" required inputMode="tel" placeholder="(973) 555-0119" />
          <TextField label="Mueble" required placeholder="Ej.: Sillón Berger" />
          <TextField label="Tela" optional placeholder="Ej.: Terciopelo verde" />
          <TextField label="Fecha aproximada" required placeholder="Ej.: mar 2021" />
          <TextField label="Monto" optional prefix="$" inputMode="decimal" placeholder="0.00" />
        </div>
        <button type="button" className="gw-btn gw-btn-primary" style={{ alignSelf: 'flex-start' }} disabled title="Disponible cuando se habilite la digitalización (H07)">Guardar y siguiente folder</button>
        <p className="audit" style={{ margin: 0 }}>Diseño: la digitalización de folders (H07) todavía no guarda en el sistema.</p>
      </div>
      <aside className="ha-ficha">
        <div className="card stack" style={{ gap: 10 }}>
          <span className="ov">Avance</span>
          <b style={{ fontSize: 22 }}>0 folders digitalizados</b>
          <div className="ha-barra" aria-hidden="true"><span style={{ width: '0%' }} /></div>
          <span className="muted" style={{ fontSize: 13.5, lineHeight: '19px' }}>Orden sugerido: primero los clientes que vuelven, luego los últimos 2 años y al final el resto.</span>
        </div>
      </aside>
    </div>
  );
}
