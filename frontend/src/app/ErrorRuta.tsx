import { useRouteError } from 'react-router-dom';
import { EmptyState } from '../shared/ui/EmptyState';

/**
 * Si una pantalla no se pudo abrir. Lo más común: cada pantalla se descarga al abrirla y, tras publicar una versión
 * nueva, el archivo de la anterior ya no existe (o se cortó la conexión). Recargar trae la versión vigente.
 */
export function ErrorRuta() {
  const error = useRouteError();
  if (import.meta.env.DEV) console.error(error);
  return (
    <div style={{ width: '100%', maxWidth: 520, margin: '48px auto', padding: '0 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <EmptyState icon="alert" title="No se pudo abrir esta pantalla">
        Puede que haya una versión nueva de GARWEB o que se haya cortado la conexión.
      </EmptyState>
      <button type="button" className="gw-btn gw-btn-primary gw-btn-block" onClick={() => window.location.reload()}>
        Volver a cargar
      </button>
    </div>
  );
}
