import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { TopAdmin } from '../../../app/layout/AdminLayout';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { ModoArmar, type Cabecera } from './ModoArmar';
import './cotizaciones.css';

/**
 * A4 Cotización: armar y publicar (CU-C08). Solo esta vista (decisiones Y): la V2 por daño oculto, registrar la respuesta
 * y renovar una vencida eran escenarios del prototipo, no pestañas de la misma pantalla. La cotización vence sola al pasar
 * la vigencia del parámetro.
 */
export function CotizarPage() {
  const [cabecera, setCabecera] = useState<Cabecera | null>(null);
  const [estado, setEstado] = useState('Borrador');
  const alCargar = useCallback((x: Cabecera) => setCabecera(x), []);
  const alEstado = useCallback((x: string) => setEstado(x), []);

  return (
    <>
      <TopAdmin
        crumb={<><Link to="/admin/solicitudes">Solicitudes y cotizaciones</Link> › {cabecera?.crumb ?? 'Armar cotización'}</>}
        titulo={cabecera?.titulo ?? 'Cotización'}
        debajo={<div style={{ marginTop: 8 }}><StatusChip status={estado} /></div>}
      />
      <ModoArmar onEstado={alEstado} onCabecera={alCargar} />
    </>
  );
}
