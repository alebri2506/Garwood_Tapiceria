import { Icon, type IconName } from '../ui/Icon';
import { useTema, type Tema } from './tema';

const OPCIONES: { valor: Tema; texto: string; icono: IconName; ayuda: string }[] = [
  { valor: 'sistema', texto: 'Sistema', icono: 'monitor', ayuda: 'Apariencia del sistema (la del celular o computadora)' },
  { valor: 'claro', texto: 'Claro', icono: 'sun', ayuda: 'Modo claro' },
  { valor: 'oscuro', texto: 'Oscuro', icono: 'moon', ayuda: 'Modo oscuro' },
];

/**
 * Apariencia: Sistema · Claro · Oscuro. `enOscuro`: en la barra lateral (siempre oscura) va solo con íconos
 * (pantalla, sol, luna); el nombre queda para el lector de pantalla y como globo al pasar el mouse.
 */
export function SelectorTema({ enOscuro }: { enOscuro?: boolean }) {
  const [tema, elegir] = useTema();
  return (
    <div className={enOscuro ? 'gw-tema gw-tema-oscuro' : 'gw-tabs gw-tema'} role="radiogroup" aria-label="Apariencia">
      {OPCIONES.map((o) => (
        <button
          key={o.valor} type="button" role="radio" aria-checked={tema === o.valor} className="gw-tab"
          aria-label={enOscuro ? o.ayuda : undefined} title={o.ayuda} onClick={() => elegir(o.valor)}
        >
          <Icon name={o.icono} size={enOscuro ? 18 : 16} />
          {!enOscuro && o.texto}
        </button>
      ))}
    </div>
  );
}
