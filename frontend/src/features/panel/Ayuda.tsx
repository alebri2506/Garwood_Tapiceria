import type { ReactNode } from 'react';
import { Icon } from '../../shared/ui/Icon';

/**
 * Nota de ayuda discreta junto a un título: un ícono «i» que se abre con clic, Enter o Espacio (details/summary, sin JS).
 * Reemplaza las notas sueltas debajo de cada bloque: la explicación está, pero no compite con los datos.
 */
export function Ayuda({ tema, children }: { tema: string; children: ReactNode }) {
  return (
    <details className="pz-ayuda">
      <summary aria-label={`Qué significa: ${tema}`} title="Qué significa">
        <Icon name="info" size={16} />
      </summary>
      <p>{children}</p>
    </details>
  );
}
