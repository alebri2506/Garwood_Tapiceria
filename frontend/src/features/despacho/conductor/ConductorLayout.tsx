import { Outlet } from 'react-router-dom';
import { MapsProvider } from '../../../shared/maps/MapsProvider';
import { SalidaProvider } from './salida';
import '../../../shared/movil/movil.css';
import './conductor.css';

/**
 * Marco de la app del conductor (celular · PWA): una columna, como la del taller. La salida del día vive en SalidaProvider,
 * así sigue igual al pasar de la hoja de ruta a una parada y volver. Google Maps se carga solo si hay clave.
 */
export function ConductorLayout() {
  return (
    <MapsProvider>
      <SalidaProvider>
        <main className="movil"><Outlet /></main>
      </SalidaProvider>
    </MapsProvider>
  );
}
