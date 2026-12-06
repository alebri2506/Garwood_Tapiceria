import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

/**
 * Nota de ayuda discreta junto a un título: un ícono «i» que se abre con clic, Enter o Espacio (details/summary).
 * Se cierra con Escape (el foco vuelve al ícono) o con un clic fuera de la nota.
 * Reemplaza las notas sueltas debajo de cada bloque (docs/contexto/guia-diseno.md): la explicación está, pero no compite con los datos.
 */
export function Ayuda({ tema, children }: { tema: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [abierta, setAbierta] = useState(false);

  // Los oyentes solo existen mientras la nota está abierta.
  useEffect(() => {
    if (!abierta) return;
    const cerrar = () => { if (ref.current) ref.current.open = false; };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      cerrar();
      ref.current?.querySelector('summary')?.focus();
    };
    const alPulsar = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) cerrar(); };
    document.addEventListener('keydown', alTeclear);
    document.addEventListener('pointerdown', alPulsar);
    return () => {
      document.removeEventListener('keydown', alTeclear);
      document.removeEventListener('pointerdown', alPulsar);
    };
  }, [abierta]);

  return (
    <details ref={ref} className="gw-ayuda" onToggle={(e) => setAbierta(e.currentTarget.open)}>
      <summary aria-label={`Qué significa: ${tema}`} title="Qué significa">
        <Icon name="info" size={16} />
      </summary>
      <p>{children}</p>
    </details>
  );
}
