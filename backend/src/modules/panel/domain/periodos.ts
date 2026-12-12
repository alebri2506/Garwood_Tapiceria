// A21 Estadísticas (decisiones C.7): el mes en curso se compara con los MISMOS días del mes anterior y del mismo mes
// del año pasado. Hoy 13 de octubre → 1–13 oct contra 1–13 sep y 1–13 oct del año anterior. Si el mes anterior es
// más corto (13 de marzo → febrero tiene 28 días), se corta en su último día.
// Las fechas son de Nueva Jersey, como 'AAAA-MM-DD'; `hasta` es inclusive.

export interface Rango { desde: string; hasta: string }

const dos = (n: number) => String(n).padStart(2, '0');
const diasDelMes = (anio: number, mes: number) => new Date(Date.UTC(anio, mes, 0)).getUTCDate(); // mes 1–12
const fecha = (anio: number, mes: number, dia: number) => `${anio}-${dos(mes)}-${dos(dia)}`;

/** Mes `delta` meses antes (o después) de anio/mes, normalizado. */
export function moverMes(anio: number, mes: number, delta: number) {
  const t = anio * 12 + (mes - 1) + delta;
  return { anio: Math.floor(t / 12), mes: (t % 12) + 1 };
}

/** Del día 1 hasta el día `dia` de ese mes (o hasta su último día si el mes es más corto). */
function primerosDias(anio: number, mes: number, dia: number): Rango {
  return { desde: fecha(anio, mes, 1), hasta: fecha(anio, mes, Math.min(dia, diasDelMes(anio, mes))) };
}

export function rangosDeComparacion(hoy: string) {
  const [anio, mes, dia] = hoy.split('-').map(Number) as [number, number, number];
  const antes = moverMes(anio, mes, -1);
  return {
    actual: primerosDias(anio, mes, dia),
    mesAnterior: primerosDias(antes.anio, antes.mes, dia),
    anioPasado: primerosDias(anio - 1, mes, dia),
  };
}

/** Los 12 meses que terminan en el mes de `hoy` (el último va en curso), como 'AAAA-MM'. */
export function ultimos12Meses(hoy: string): string[] {
  const [anio, mes] = hoy.split('-').map(Number) as [number, number];
  return Array.from({ length: 12 }, (_, i) => {
    const m = moverMes(anio, mes, i - 11);
    return `${m.anio}-${dos(m.mes)}`;
  });
}

/** Cada día del rango, como 'AAAA-MM-DD'. */
export function diasDelRango({ desde, hasta }: Rango): string[] {
  const dias: string[] = [];
  for (let t = Date.parse(`${desde}T00:00:00Z`); t <= Date.parse(`${hasta}T00:00:00Z`); t += 86_400_000) dias.push(new Date(t).toISOString().slice(0, 10));
  return dias;
}

/** Variación porcentual de `antes` a `ahora`, redondeada. null si no hay base para comparar (antes = 0). */
export function variacion(ahora: number, antes: number): number | null {
  if (!antes) return null;
  return Math.round(((ahora - antes) / antes) * 100);
}

/** Porcentaje entero de `parte` sobre `total` (0 si no hay total). */
export const porcentaje = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0);

export const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Margen bruto de un pedido entregado: lo cobrado − el material que se retiró del inventario para él − el transporte
 * cotizado. No descuenta sueldos ni alquiler (así lo dice la pantalla).
 */
export const margenDe = (p: { cobrado: number; materiales: number; transporte: number }) => r2(p.cobrado - p.materiales - p.transporte);
