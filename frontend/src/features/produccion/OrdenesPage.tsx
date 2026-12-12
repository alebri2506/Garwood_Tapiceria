import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../app/auth/AuthProvider';
import { ErrorCarga, HojaInferior, Puntadas } from '../../shared/movil/Movil';
import { ingresoDe } from '../../shared/api/sesion';
import { Icon } from '../../shared/ui/Icon';
import { StatusChip } from '../../shared/ui/StatusChip';
import { cuanto, tallerApi, type OrdenFila } from './tallerApi';
import './taller.css';

// [nombre, condición, valor de ?ver=]: el filtro va en la dirección para que siga puesto al volver con Atrás del celular.
const FILTROS: [string, (o: OrdenFila) => boolean, string][] = [
  ['Todas', () => true, ''],
  ['En producción', (o) => o.estado === 'En producción', 'produccion'],
  ['En pausa', (o) => o.estado === 'En pausa', 'pausa'],
  ['Por iniciar', (o) => o.estado === 'Listo para producir', 'iniciar'],
];

function Tarjeta({ o }: { o: OrdenFila }) {
  const p = cuanto(o.estado, o.etapa);
  return (
    <Link to={`/taller/${o.codigo}`} className="tl-oc">
      <div className="cab"><StatusChip status={o.estado} /><span className="quien num">{o.codigo}</span></div>
      <div>
        <h2>{o.descripcion}</h2>
        <div className="quien">{o.cliente}{o.tela !== 'Sin tela del taller' && `, ${o.tela.replace(/^Tela/, 'tela')}`}</div>
      </div>
      {o.pausa && <div className="tl-plazo warn"><Icon name="pause" size={20} />{o.pausa.motivo}{o.pausa.detalle ? `: ${o.pausa.detalle}` : ''}</div>}
      <div className={`tl-plazo ${p.tono}`}><Icon name={p.tono ? 'alert' : 'clock'} size={20} />{p.texto}</div>
      <div className="tl-avance">
        <Puntadas hechas={o.avance.hechas} total={o.avance.total} pausa={o.estado === 'En pausa'} />
        <span>{o.avance.hechas} de {o.avance.total} actividades</span>
      </div>
      <div className="pie">Abrir orden<Icon name="chevron-right" size={22} /></div>
    </Link>
  );
}

/** T1 Órdenes del taller: todo el equipo ve todas las órdenes listas, en producción o en pausa (decisiones R.2). */
export function OrdenesPage() {
  const { sesion, salir } = useAuth();
  const navigate = useNavigate();
  const [saliendo, setSaliendo] = useState(false);
  const [ordenes, setOrdenes] = useState<OrdenFila[] | null>(null);
  const [error, setError] = useState('');
  const [params, setParams] = useSearchParams();
  const filtro = Math.max(0, FILTROS.findIndex(([, , ver]) => ver === (params.get('ver') ?? '')));

  const cargar = useCallback(() => tallerApi.ordenes()
    .then((o) => { setOrdenes(o); setError(''); return true; })
    .catch((e: Error) => { setError(e.message); return false; }), []);
  useEffect(() => {
    void cargar();
    // Al volver a la app (otro compañero pudo avanzar una orden) se refresca la lista.
    const alVolver = () => { if (document.visibilityState === 'visible') void cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [cargar]);

  const cerrar = async () => {
    await salir();
    navigate(ingresoDe('Tapicero'), { replace: true });
  };

  const nombre = sesion?.usuario.nombre ?? '';
  const hoy = new Date().toLocaleDateString('es-US', { weekday: 'long', day: 'numeric', month: 'long' });
  const lista = (ordenes ?? []).filter(FILTROS[filtro]![1]);

  return (
    <>
      <header className="movil-top">
        <span className="av" aria-hidden="true">{nombre.charAt(0).toUpperCase()}</span>
        <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16 }}>{nombre}</b><div className="sub">{hoy}</div></div>
        <button type="button" className="salir" onClick={() => setSaliendo(true)}><Icon name="lock" size={20} />Salir</button>
      </header>
      <div className="movil-body">
        <h1>Órdenes del taller</h1>
        {ordenes && ordenes.length > 0 && (
          <div className="mv-cuentas" role="group" aria-label="Filtrar órdenes">
            {FILTROS.map(([l, f, ver], i) => (
              <button key={l} type="button" className={filtro === i ? 'on' : ''} aria-pressed={filtro === i} onClick={() => setParams(ver ? { ver } : {}, { replace: true })}>
                <b>{ordenes.filter(f).length}</b>{l}
              </button>
            ))}
          </div>
        )}
        {error && <ErrorCarga mensaje={error} onReintentar={cargar} />}
        {!ordenes && !error && <p className="muted" role="status">Cargando órdenes…</p>}
        {ordenes && lista.length === 0 && (
          <div className="movil-card tl-vacio">
            <Icon name="clipboard" size={32} />
            <b>{ordenes.length ? `No hay órdenes ${filtro === 3 ? 'por iniciar' : FILTROS[filtro]![0].toLowerCase()}` : 'No hay órdenes para trabajar'}</b>
            <span className="muted">{ordenes.length ? 'Toque «Todas» para ver las demás.' : 'Aparecen aquí cuando el mueble y los materiales están en el taller.'}</span>
          </div>
        )}
        {lista.map((o) => <Tarjeta key={o.codigo} o={o} />)}
      </div>
      {saliendo && (
        <HojaInferior titulo="¿Cerrar sesión?" onCerrar={() => setSaliendo(false)}>
          <p className="audit">Su trabajo ya está guardado. Para volver a entrar necesitará su contraseña.</p>
          <div className="mv-mini">
            <button type="button" className="mv-btn" onClick={() => setSaliendo(false)}>Seguir aquí</button>
            <button type="button" className="mv-btn danger" onClick={cerrar}>Cerrar sesión</button>
          </div>
        </HojaInferior>
      )}
    </>
  );
}
