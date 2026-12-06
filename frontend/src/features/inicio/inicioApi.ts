import { useEffect, useState } from 'react';
import { API_URL, apiFetch } from '../../shared/api/http';

/** Tela del catálogo en línea (solo lo que se puede mostrar sin sesión: nunca precio ni stock). */
export interface TelaPublica {
  id: number;
  nombre: string;
  familia: string | null;
  pattern: string | null;
  numeroColor: string | null;
  colorHex: string | null;
}

export interface InicioPublico {
  telas: TelaPublica[];
  /** Horario de atención (Parámetros › Horario de citas · decisión AP). */
  horario: { dias: string; manana: string; tarde: string };
  /** Dirección del taller (`taller.direccion`). */
  direccion: string;
}

const httpInicio = () => apiFetch<InicioPublico>('/publico/inicio');

// Sin VITE_API_URL (solo diseño): los mismos datos de ejemplo que el catálogo de W2 y los valores del seed.
const EJEMPLO: InicioPublico = {
  telas: ([
    ['Lino Navy 204', 'Lino', '204', '4', '#1E2A4A'], ['Lino Arena 110', 'Lino', '110', '11', '#CDBA96'],
    ['Pana Gris 318', 'Pana', '318', '2', '#6B7280'], ['Chenille Verde 52', 'Chenille', '52', '7', '#3F6B4E'],
    ['Chenille Marfil 12', 'Chenille', '12', '1', '#E7DFCF'], ['Cuero sint. Café', 'Cuero sint.', '640', '5', '#6B4226'],
    ['Terciopelo Vino', 'Terciopelo', '220', '9', '#6D1F3A'], ['Terciopelo Mostaza', 'Terciopelo', '224', '3', '#B8860B'],
  ] as const).map(([nombre, familia, pattern, numeroColor, colorHex], i) => ({ id: i + 1, nombre, familia, pattern, numeroColor, colorHex })),
  horario: { dias: 'Lunes a sábado', manana: '9:30–12:00', tarde: '15:00–17:00' },
  direccion: '469 South Avenue E B, Westfield, NJ 07090',
};
const ejemploInicio = () => new Promise<InicioPublico>((ok) => setTimeout(() => ok(EJEMPLO), 300));

const cargarInicio = API_URL ? httpInicio : ejemploInicio;

/** null mientras carga; 'error' si no se pudo (la página se sigue viendo, sin telas ni horario). */
export function useInicioPublico(): InicioPublico | null | 'error' {
  const [datos, setDatos] = useState<InicioPublico | null | 'error'>(null);
  useEffect(() => {
    let vivo = true;
    cargarInicio().then((d) => { if (vivo) setDatos(d); }, () => { if (vivo) setDatos('error'); });
    return () => { vivo = false; };
  }, []);
  return datos;
}
