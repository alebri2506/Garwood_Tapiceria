import { useTema, type Tema } from './tema';

const OPCIONES: { valor: Tema; texto: string }[] = [
  { valor: 'sistema', texto: 'Sistema' },
  { valor: 'claro', texto: 'Claro' },
  { valor: 'oscuro', texto: 'Oscuro' },
];

/** Apariencia: Sistema · Claro · Oscuro. `enOscuro` para ponerlo sobre la barra lateral (siempre oscura). */
export function SelectorTema({ enOscuro }: { enOscuro?: boolean }) {
  const [tema, elegir] = useTema();
  return (
    <div className={enOscuro ? 'gw-tema gw-tema-oscuro' : 'gw-tabs gw-tema'} role="radiogroup" aria-label="Apariencia">
      {OPCIONES.map((o) => (
        <button key={o.valor} type="button" role="radio" aria-checked={tema === o.valor} className="gw-tab" onClick={() => elegir(o.valor)}>
          {o.texto}
        </button>
      ))}
    </div>
  );
}
