import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorCarga } from '../../../shared/movil/Movil';
import { Icon, type IconName } from '../../../shared/ui/Icon';
import { avisosCambiaron, notificacionesApi, type Bandeja, type Notificacion } from '../../notificaciones/notificacionesApi';
import { Cabecera } from './Comunes';

/**
 * D6 Avisos del repartidor (decisiones AM): solo lo que le cambia el trabajo, en su campana (sin correo):
 * una salida nueva, cambios en su salida (pedido quitado, salida cancelada, «No estaré» del cliente) y recojos nuevos.
 * Al tocar uno, se marca leído y abre ese día.
 */
const ICONO: Record<string, IconName> = {
  conductor_salida_nueva: 'package',
  conductor_salida_cambio: 'alert',
  conductor_recojo_nuevo: 'truck',
};
const cuando = (f: string) => new Date(f).toLocaleString('es-US', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York' });

export function AvisosPage() {
  const navigate = useNavigate();
  const [b, setB] = useState<Bandeja | null>(null);
  const [error, setError] = useState('');
  const cargar = useCallback(() => {
    setError('');
    return notificacionesApi.listar()
      .then((r) => { setB(r); return true; })
      .catch((x: Error) => { setError(x.message); return false; });
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const abrir = async (n: Notificacion) => {
    if (!n.leida) { await notificacionesApi.leida(n.id).catch(() => undefined); avisosCambiaron(); }
    if (n.enlace) navigate(n.enlace); else cargar();
  };
  const leerTodas = async () => { await notificacionesApi.leerTodas().catch(() => undefined); avisosCambiaron(); cargar(); };

  return (
    <>
      <Cabecera volver="/conductor" titulo="Avisos" sub={b ? (b.sinLeer ? `${b.sinLeer} sin leer` : 'Todo leído') : ''} />
      <div className="movil-body">
        {error && <ErrorCarga mensaje={error} onReintentar={cargar} />}
        {!b && !error && <p className="muted" role="status">Cargando…</p>}
        {b && b.sinLeer > 0 && <button type="button" className="cd-enlace cd-leer-todas" onClick={() => void leerTodas()}>Marcar todo como leído</button>}
        {b && b.notificaciones.length === 0 && (
          <p className="muted cd-vacio">No tiene avisos. Aquí le avisamos cuando le asignen una salida, cambie una o haya un recojo nuevo.</p>
        )}
        {b && b.notificaciones.length > 0 && (
          <ul className="cd-avisos">
            {b.notificaciones.map((n) => (
              <li key={n.id}>
                <button type="button" className={`cd-aviso-item${n.leida ? '' : ' nuevo'}`} onClick={() => void abrir(n)}>
                  <span className="ic" aria-hidden="true"><Icon name={ICONO[n.tipo] ?? 'bell'} size={20} /></span>
                  <span className="txt">
                    <b>{n.titulo}</b>
                    <span>{n.mensaje}</span>
                    <small>{cuando(n.fecha)}{n.leida ? '' : ' · Nuevo'}</small>
                  </span>
                  {n.enlace && <Icon name="chevron-right" size={18} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
