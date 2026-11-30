import { useEffect, useMemo, useRef, useState } from 'react';
import { AdvancedMarker, Map, Polyline, useMap } from '@vis.gl/react-google-maps';
import { GOOGLE_MAPS_MAP_ID, mapsHabilitado } from '../../../shared/maps/config';
import { Icon } from '../../../shared/ui/Icon';
import type { Parada } from './datos';
import type { EstadoParada } from './salida';
import { duracion, millas, rutaPorCalles, type Punto, type Ruta } from './rutas';

export interface Camion extends Punto { rumbo: number | null }

interface Props {
  paradas: Parada[];
  estadoDe(p: Parada): EstadoParada;
  sel: number;
  onElegir(n: number): void;
  /** De dónde sale y adónde vuelve la camioneta. */
  taller: Punto | null;
  /** Dónde va el camión ahora (GPS del celular); null si no hay ubicación. */
  camion: Camion | null;
  /** El mapa sigue al camión mientras avanza. */
  seguir: boolean;
  /** Solo de ida: taller → paradas, sin la vuelta al taller (A13 Salidas · decisiones AC). */
  soloIda?: boolean;
  /** Solo los pines, sin unirlos con la ruta (recojos sueltos o volver al taller · decisiones AF). */
  sinLinea?: boolean;
}

/**
 * Mapa de la ruta (D1b · decisiones T.8): Google Maps con la ruta por las calles (OSRM · OpenStreetMap) desde el taller,
 * por las paradas en el orden planificado y de vuelta al taller; pines numerados y el camión moviéndose con el GPS del
 * celular. Sin clave de Google, el mapa ilustrado del diseño con la ruta en línea recta.
 */
export function MapaRuta(props: Props) {
  const paradas = useMemo(() => props.paradas.filter((p) => p.ubicacion), [props.paradas]);
  // Taller → paradas → taller. La ruta se pide una sola vez por cada conjunto de puntos (rutas.ts guarda las consultadas).
  const puntos = useMemo(() => {
    const ps = paradas.map((p) => p.ubicacion!);
    if (!props.taller) return ps;
    return props.soloIda ? [props.taller, ...ps] : [props.taller, ...ps, props.taller];
  }, [paradas, props.taller, props.soloIda]);
  const [ruta, setRuta] = useState<Ruta | null>(null);
  useEffect(() => {
    if (props.sinLinea || puntos.length < 2) { setRuta(null); return; }
    const ctl = new AbortController();
    rutaPorCalles(puntos, ctl.signal).then(setRuta).catch(() => undefined);
    return () => ctl.abort();
  }, [puntos, props.sinLinea]);

  const conPunto = { ...props, paradas };
  return (
    <div className="cd-mapa-caja">
      {mapsHabilitado ? <MapaGoogle {...conPunto} ruta={ruta} /> : <MapaIlustrado {...conPunto} ruta={ruta} />}
      {ruta && (
        <div className="cd-mapa-pie">
          <span><b>{millas(ruta.metros)}</b> · {duracion(ruta.segundos)} de manejo{ruta.modo === 'recta' ? ' (aprox., en línea recta)' : ''}</span>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">Rutas © OpenStreetMap</a>
        </div>
      )}
    </div>
  );
}

const clasePin = (p: Parada, e: EstadoParada, sel: boolean) =>
  `cd-pin${e === 'Hecha' ? ' ok' : e === 'No se pudo' ? ' mal' : p.tipo.startsWith('Recojo') ? ' recojo' : ''}${sel ? ' sel' : ''}`;
const textoPin = (p: Parada, e: EstadoParada) => (e === 'Hecha' ? '✓' : e === 'No se pudo' ? '!' : String(p.n));

/** El camión: ícono que gira hacia donde va (si el GPS da el rumbo). */
function IconoCamion({ rumbo }: { rumbo: number | null }) {
  return (
    <span className="cd-camion" aria-label="Usted está aquí">
      {rumbo != null && <span className="flecha" style={{ transform: `rotate(${rumbo}deg)` }} aria-hidden="true" />}
      <Icon name="truck" size={20} />
    </span>
  );
}

function MapaGoogle({ paradas, estadoDe, sel, onElegir, taller, camion, seguir, ruta }: Props & { ruta: Ruta | null }) {
  return (
    <div className="cd-mapa">
      <Map mapId={GOOGLE_MAPS_MAP_ID} defaultCenter={paradas[0]?.ubicacion ?? taller ?? { lat: 40.65, lng: -74.34 }} defaultZoom={11} gestureHandling="greedy" disableDefaultUI zoomControl clickableIcons={false}>
        {ruta && (
          <>
            {/* Borde blanco debajo para que la ruta se lea sobre cualquier calle. */}
            <Polyline path={ruta.camino} strokeColor="#FFFFFF" strokeOpacity={0.9} strokeWeight={8} />
            <Polyline path={ruta.camino} strokeColor="#2563EB" strokeOpacity={0.95} strokeWeight={5} />
          </>
        )}
        {taller && (
          <AdvancedMarker position={taller} title="Taller" zIndex={1}>
            <span className="cd-pin taller" aria-label="Taller">G</span>
          </AdvancedMarker>
        )}
        {paradas.map((p) => (
          <AdvancedMarker key={p.n} position={p.ubicacion!} title={`Parada ${p.n}, ${p.cliente}`} onClick={() => onElegir(p.n)} zIndex={sel === p.n ? 3 : 2}>
            <span className={clasePin(p, estadoDe(p), sel === p.n)}>{textoPin(p, estadoDe(p))}</span>
          </AdvancedMarker>
        ))}
        {camion && (
          <AdvancedMarker position={camion} title="Usted está aquí" zIndex={5}>
            <IconoCamion rumbo={camion.rumbo} />
          </AdvancedMarker>
        )}
        <Encuadre puntos={[...(taller ? [taller] : []), ...paradas.map((p) => p.ubicacion!)]} camion={camion} seguir={seguir} />
      </Map>
    </div>
  );
}

/** Al abrir, se ven todas las paradas; si «seguir» está activo, el mapa acompaña al camión. */
function Encuadre({ puntos, camion, seguir }: { puntos: Punto[]; camion: Punto | null; seguir: boolean }) {
  const map = useMap();
  const listo = useRef(false);
  useEffect(() => {
    if (!map || listo.current || !puntos.length) return;
    const b = new google.maps.LatLngBounds();
    puntos.forEach((p) => b.extend(p));
    if (camion) b.extend(camion);
    map.fitBounds(b, 48);
    listo.current = true;
  }, [map, puntos, camion]);
  useEffect(() => {
    if (!map || !seguir || !camion) return;
    map.panTo(camion);
    if ((map.getZoom() ?? 0) < 14) map.setZoom(15);
  }, [map, seguir, camion]);
  return null;
}

function MapaIlustrado({ paradas, estadoDe, sel, onElegir, taller, camion, soloIda, sinLinea }: Props & { ruta: Ruta | null }) {
  // Posición relativa dentro del recuadro (con margen para que los pines no se corten).
  const todos = [...paradas.map((p) => p.ubicacion!), ...(taller ? [taller] : []), ...(camion ? [camion] : [])];
  const lat = todos.map((p) => p.lat), lng = todos.map((p) => p.lng);
  const [a0, a1, o0, o1] = [Math.min(...lat), Math.max(...lat), Math.min(...lng), Math.max(...lng)];
  const x = (p: Punto) => 10 + ((p.lng - o0) / (o1 - o0 || 1)) * 80;
  const y = (p: Punto) => 10 + ((a1 - p.lat) / (a1 - a0 || 1)) * 80;
  const pos = (p: Punto) => ({ left: `${x(p)}%`, top: `${y(p)}%` });
  const linea = sinLinea ? [] : [...(taller ? [taller] : []), ...paradas.map((p) => p.ubicacion!), ...(taller && !soloIda ? [taller] : [])];
  return (
    <div className="map cd-mapa ilustrado" role="group" aria-label="Mapa de la ruta (vista previa)">
      <svg className="cd-linea" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={linea.map((p) => `${x(p)},${y(p)}`).join(' ')} />
      </svg>
      {taller && <span className="cd-pin taller" style={pos(taller)} aria-label="Taller">G</span>}
      {paradas.map((p) => (
        <button key={p.n} type="button" className={clasePin(p, estadoDe(p), sel === p.n)} style={pos(p.ubicacion!)} aria-label={`Parada ${p.n}, ${p.cliente}`} aria-pressed={sel === p.n} onClick={() => onElegir(p.n)}>
          {textoPin(p, estadoDe(p))}
        </button>
      ))}
      {camion && <span className="cd-camion-pos" style={pos(camion)}><IconoCamion rumbo={camion.rumbo} /></span>}
      <span className="mapa-lbl">Vista previa · con la clave de Google Maps se ve el mapa real</span>
    </div>
  );
}
