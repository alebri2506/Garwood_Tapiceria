// Cantidad con su unidad, en español: «1 plancha», «2 planchas», «0.5 gal», «14 yd».
// Las unidades del inventario se guardan en plural («planchas», «cajas», «conos»); con exactamente 1 va en singular.
// Las abreviaturas (yd, kg, gal, u, m) no cambian.

const SINGULAR: Record<string, string> = { unidades: 'unidad', rollos: 'rollo', pliegos: 'pliego', metros: 'metro', yardas: 'yarda', galones: 'galón' };

export function unidadPara(cantidad: number, unidad: string) {
  if (Math.abs(cantidad) !== 1) return unidad;
  const u = unidad.trim();
  if (SINGULAR[u]) return SINGULAR[u];
  // «planchas» → «plancha», «cajas» → «caja», «conos» → «cono»: solo palabras (no abreviaturas) que terminan en vocal + s.
  return u.length > 3 && /[aeiou]s$/i.test(u) ? u.slice(0, -1) : u;
}

/** «7 planchas», «1 plancha». Redondea a 2 decimales sin ceros de más. */
export const conUnidad = (cantidad: number, unidad: string) =>
  `${Math.round(cantidad * 100) / 100} ${unidadPara(cantidad, unidad)}`;
