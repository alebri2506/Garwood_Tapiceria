// Ruta por las calles y ubicación del taller con servicios de OpenStreetMap (decisiones T.8), sin clave:
//  - OSRM (router.project-osrm.org): ruta en auto entre puntos, con distancia y tiempo. El servidor público es de pruebas
//    (máx. ~1 consulta por segundo, sin garantía): para producción, un servidor OSRM propio u OpenRouteService.
//  - Nominatim (nominatim.openstreetmap.org): las coordenadas del taller a partir de `taller.direccion` (se guardan en el
//    celular para no repetir la consulta).
// El mapa sigue siendo Google Maps, como en los demás módulos; la ruta se dibuja encima. Créditos: © OpenStreetMap.
import { useEffect, useRef, useState } from 'react';

export interface Punto { lat: number; lng: number }
export interface Ruta {
  camino: Punto[];
  metros: number;
  segundos: number;
  /** Un tramo por cada par de puntos seguidos (taller → parada 1, parada 1 → parada 2…). */
  tramos: { metros: number; segundos: number }[];
  /** «calles» con OSRM; «recta» si el servicio no respondió (se unen los puntos en línea recta). */
  modo: 'calles' | 'recta';
}

const OSRM = 'https://router.project-osrm.org/route/v1/driving';
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const cache = new Map<string, Ruta>();

/** Distancia en línea recta (para el respaldo sin servicio). */
function metrosEntre(a: Punto, b: Punto) {
  const r = 6371000, rad = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(x));
}
function enRecta(puntos: Punto[]): Ruta {
  // ~40 km/h promedio en ciudad para estimar el tiempo.
  const tramos = puntos.slice(1).map((p, i) => { const m = metrosEntre(puntos[i]!, p) * 1.3; return { metros: m, segundos: m / 11 }; });
  return { camino: puntos, metros: tramos.reduce((s, t) => s + t.metros, 0), segundos: tramos.reduce((s, t) => s + t.segundos, 0), tramos, modo: 'recta' };
}

/** Ruta en auto por las calles, en el orden dado. Si OSRM no responde, en línea recta. */
export async function rutaPorCalles(puntos: Punto[], senal?: AbortSignal): Promise<Ruta> {
  if (puntos.length < 2) return enRecta(puntos);
  const clave = puntos.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  const guardada = cache.get(clave);
  if (guardada) return guardada;
  try {
    const r = await fetch(`${OSRM}/${clave}?overview=full&geometries=geojson`, { signal: senal });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { code: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { distance: number; duration: number }[] }[] };
    const ruta = j.routes?.[0];
    if (j.code !== 'Ok' || !ruta) throw new Error(j.code);
    const resultado: Ruta = {
      camino: ruta.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })), metros: ruta.distance, segundos: ruta.duration,
      tramos: ruta.legs.map((l) => ({ metros: l.distance, segundos: l.duration })), modo: 'calles',
    };
    cache.set(clave, resultado);
    return resultado;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    return enRecta(puntos);
  }
}

/** Coordenadas del taller desde su dirección (Nominatim), guardadas en el celular por dirección. */
export async function ubicarDireccion(direccion: string): Promise<Punto | null> {
  const clave = `garweb.ubicacion.${direccion}`;
  try { const t = localStorage.getItem(clave); if (t) return JSON.parse(t) as Punto; } catch { /* sin almacenamiento */ }
  // OpenStreetMap no siempre entiende el número de local o el punto cardinal abreviado («South Avenue E B»): se prueban
  // variantes, una por segundo (política de Nominatim).
  const sinLocal = direccion.replace(/\s+[A-Z](?=,)/, '');
  const cardinal = sinLocal.replace(/\s+([NSEW])(?=,)/, (_m, c: string) => ` ${({ N: 'North', S: 'South', E: 'East', W: 'West' } as Record<string, string>)[c]}`);
  for (const [i, q] of [...new Set([direccion, sinLocal, cardinal])].entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 1100));
    try {
      const r = await fetch(`${NOMINATIM}?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' } });
      const j = (await r.json()) as { lat: string; lon: string }[];
      if (!j[0]) continue;
      const p = { lat: Number(j[0].lat), lng: Number(j[0].lon) };
      try { localStorage.setItem(clave, JSON.stringify(p)); } catch { /* sin almacenamiento */ }
      return p;
    } catch { return null; }
  }
  return null;
}

export const millas = (m: number) => `${(m / 1609.344).toFixed(m < 16093 ? 1 : 0)} mi`;
export const duracion = (s: number) => {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
};
export const horaEn = (s: number) => new Date(Date.now() + s * 1000).toLocaleTimeString('es-US', { hour: '2-digit', minute: '2-digit', hour12: false });

/** Posición del camión con el GPS del celular (solo en el celular: no se envía ni se guarda · decisiones T.8). */
export function usePosicion(activo: boolean) {
  const [pos, setPos] = useState<(Punto & { rumbo: number | null; precision: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!activo) return;
    if (!('geolocation' in navigator)) { setError('Este celular no comparte su ubicación.'); return; }
    const id = navigator.geolocation.watchPosition(
      (p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude, rumbo: p.coords.heading, precision: p.coords.accuracy }); setError(null); },
      (e) => setError(e.code === e.PERMISSION_DENIED ? 'Permita la ubicación para ver el camión en el mapa.' : 'No se pudo leer la ubicación. Revise el GPS.'),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [activo]);
  return { pos, error };
}

/**
 * Cuánto falta hasta la siguiente parada desde donde va el camión. Se vuelve a calcular cada minuto o si avanzó más de
 * 300 m (respeta el límite del servidor público de OSRM).
 */
export function useHastaSiguiente(pos: Punto | null, destino: Punto | null) {
  const [falta, setFalta] = useState<{ metros: number; segundos: number } | null>(null);
  const ultimo = useRef<{ p: Punto; t: number; d: string } | null>(null);
  useEffect(() => {
    if (!pos || !destino) { setFalta(null); return; }
    const d = `${destino.lat},${destino.lng}`;
    const u = ultimo.current;
    if (u && u.d === d && Date.now() - u.t < 60_000 && metrosEntre(u.p, pos) < 300) return;
    ultimo.current = { p: pos, t: Date.now(), d };
    const ctl = new AbortController();
    rutaPorCalles([pos, destino], ctl.signal).then((r) => setFalta({ metros: r.metros, segundos: r.segundos })).catch(() => undefined);
    return () => ctl.abort();
  }, [pos, destino]);
  return falta;
}
