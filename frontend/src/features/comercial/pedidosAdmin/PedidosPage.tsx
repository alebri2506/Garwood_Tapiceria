import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TopAdmin } from '../../../app/layout/AdminLayout';
import { API_URL, ApiError } from '../../../shared/api/http';
import { normalizar } from '../../../shared/texto';
import { Alert } from '../../../shared/ui/Alert';
import { Ayuda } from '../../../shared/ui/Ayuda';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { Icon } from '../../../shared/ui/Icon';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { FASES, PEDIDOS } from './datos';
import { dinero, haceCuanto, pedidosAdminApi, type FilaPedido, type ListaPedidos } from './pedidosAdminApi';
import './pedidosAdmin.css';

const atencion = (p: FilaPedido) => p.avisos.some((a) => a.tono === 'danger' || a.tono === 'warn');
const FILTROS: [string, (p: FilaPedido) => boolean][] = [
  ['Todos', () => true],
  ['Necesitan atención', atencion],
  ['Entrega', (p) => p.traslado === 'Entrega'],
  ['Retiro', (p) => p.traslado === 'Retiro'],
  ['Fabricación', (p) => !p.tipo.conMueble],
];

/** Avance por actividades de la cotización (decisiones P: sin etapas fijas; el admin puede agregar actividades). */
function Avance({ p }: { p: FilaPedido }) {
  const { hechas, total, actual } = p.avance;
  const pct = total ? Math.round((hechas / total) * 100) : 0;
  const texto = p.fase >= 2 ? 'Trabajo terminado' : actual ?? (hechas === 0 ? 'Sin empezar' : 'En el taller');
  return (
    <div className="pd-pa">
      <small title={texto}>{texto}</small>
      <div className={p.estado === 'En pausa' ? 'pd-bar pd-pause' : 'pd-bar'} role="progressbar" aria-label={`${hechas} de ${total} actividades`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={hechas}>
        <i style={{ width: `${p.fase >= 2 ? 100 : pct}%` }} />
      </div>
      <small className="pd-cnt">{p.fase >= 2 ? `${total} de ${total}` : `${hechas} de ${total}`} actividades</small>
    </div>
  );
}

/** A6 Pedidos (C16): cada pedido activo con su avance por actividades, cuánto lleva en su etapa y lo que necesita atención. */
export function PedidosPage() {
  const [datos, setDatos] = useState<ListaPedidos | null>(API_URL ? null : { hoy: '', limite: 14, resumen: resumenDe(PEDIDOS), pedidos: PEDIDOS });
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState(0);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    if (!API_URL) return;
    pedidosAdminApi.lista().then(setDatos).catch((e) => setError(e instanceof ApiError ? e.message : 'No pudimos cargar los pedidos.'));
  }, []);

  if (error) return <Alert tone="danger" title="No pudimos cargar los pedidos">{error}</Alert>;
  if (!datos) return <p className="muted" role="status">Cargando los pedidos…</p>;

  const todos = datos.pedidos;
  const q = normalizar(busca.trim());
  const visibles = todos.filter(FILTROS[filtro]![1]).filter((p) => !q || normalizar(`${p.codigo} ${p.cliente} ${p.descripcion}`).includes(q));
  const r = datos.resumen;
  const indicadores: { v: string; l: string; alerta: boolean; f: number }[] = [
    { v: String(r.activos), l: 'Pedidos activos', alerta: false, f: 0 },
    { v: String(r.enTaller), l: 'En el taller', alerta: false, f: 0 },
    { v: String(r.paraDespacho), l: 'Para despacho', alerta: true, f: 0 },
    { v: String(r.largos), l: `Más de ${datos.limite} días`, alerta: true, f: 1 },
  ];

  return (
    <>
      <TopAdmin
        crumb="Comercial › Pedidos"
        titulo="Pedidos"
      >
        <label className="search pd-search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Buscar pedido o cliente" aria-label="Buscar pedido o cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
      </TopAdmin>

      <div className="pd-sum">
        {indicadores.map((k) => (
          <button key={k.l} type="button" className="pd-st" onClick={() => setFiltro(k.f)}>
            {/* Sin cuadrito de ícono: el número basta; en amarillo solo si hay algo que mirar. */}
            <div><div className={k.alerta && k.v !== '0' ? 'pd-v pd-v-warn' : 'pd-v'}>{k.v}</div><div className="pd-l">{k.l}</div></div>
          </button>
        ))}
      </div>

      <div className="between" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div className="pd-flt" role="group" aria-label="Filtrar pedidos">
          {FILTROS.map(([l, f], i) => (
            <button key={l} type="button" aria-pressed={filtro === i} onClick={() => setFiltro(i)}>{l} <i>{todos.filter(f).length}</i></button>
          ))}
        </div>
        <span className="row" style={{ gap: 4, alignItems: 'center' }}>
          <span className="pd-note">{visibles.length} de {todos.length} pedidos{r.saldoPorCobrar > 0 ? ` · entregados con saldo: ${dinero(r.saldoPorCobrar)}` : ''}</span>
          <Ayuda tema="Pedidos">
            Cada pedido nace cuando el cliente acepta y paga el adelanto. Aquí ve en qué está, cuántas actividades lleva y hace cuánto está en su etapa.
            Los días cuentan desde que el pedido entró a su etapa; se resalta si lleva más de {datos.limite} días listo sin empezar o en producción (Parámetros).
            El avance cuenta las actividades de la cotización; el taller las irá marcando. Los pedidos cerrados o cancelados están en el Historial.
          </Ayuda>
        </span>
      </div>

      {FASES.map((g, fase) => {
        const filas = visibles.filter((p) => p.fase === fase);
        if (!filas.length) return null;
        return (
          <section key={g.titulo} className="pd-grp" aria-labelledby={`pd-g${fase}`}>
            <div className="pd-gh"><span className="pd-gd" style={{ background: g.color }} /><b id={`pd-g${fase}`}>{g.titulo}</b><i>{filas.length}</i><small>{g.detalle}</small></div>
            {filas.map((p) => {
              const aviso = p.avisos[0];
              return (
                <div key={p.codigo} className={p.etapa.largo ? 'pd-pr pd-late' : 'pd-pr'}>
                  <Link className="pd-pc" to={`/admin/pedidos/${p.codigo}`}>
                    <em>{p.codigo}</em><b>{p.descripcion}</b>
                    <small>{p.cliente} · {p.traslado === 'Entrega' ? 'Entrega' : 'Retiro en el taller'}{!p.tipo.conMueble ? ' · fabricación' : ''}</small>
                  </Link>
                  <div className="pd-pe">
                    <StatusChip status={p.estado} tone={p.fase === 3 && p.saldo > 0 ? 'warning' : undefined} />
                    {aviso && <small className={`pd-det pd-det-${aviso.tono}`}>{aviso.texto}</small>}
                  </div>
                  <Avance p={p} />
                  <div className="pd-pp">
                    <small>En esta etapa</small>
                    <b className={p.etapa.largo ? 'pd-plz pd-mid' : undefined}>{haceCuanto(p.etapa)}</b>
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
      {visibles.length === 0 && (
        <EmptyState icon={todos.length ? 'search' : 'package'} title={todos.length ? 'Sin resultados' : 'Todavía no hay pedidos'}>
          {todos.length ? 'No hay pedidos con ese filtro.' : 'Un pedido aparece aquí cuando el cliente acepta su cotización y paga el adelanto.'}
        </EmptyState>
      )}
    </>
  );
}

function resumenDe(p: FilaPedido[]): ListaPedidos['resumen'] {
  return {
    activos: p.filter((x) => x.fase < 3).length, enTaller: p.filter((x) => x.fase === 1).length, paraDespacho: p.filter((x) => x.fase === 2).length,
    largos: p.filter((x) => x.etapa.largo).length, saldoPorCobrar: p.filter((x) => x.fase === 3).reduce((a, x) => a + x.saldo, 0),
  };
}
