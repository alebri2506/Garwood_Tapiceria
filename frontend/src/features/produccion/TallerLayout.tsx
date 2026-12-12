import { Outlet } from 'react-router-dom';
import '../../shared/movil/movil.css';

/** Marco de la app del taller (celular): una sola columna. Sin barra inferior (R.12): T1 es la única pantalla de inicio. */
export function TallerLayout() {
  return <main className="movil"><Outlet /></main>;
}
