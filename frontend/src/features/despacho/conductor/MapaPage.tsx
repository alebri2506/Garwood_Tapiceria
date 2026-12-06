import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '../../../shared/ui/Icon';
import { MapsProvider } from '../../../shared/maps/MapsProvider';
import { ChipParada } from './Comunes';
import { direccionDe, esEntrega, textoPiezas, type Parada } from './datos';
import { MapaRuta } from './MapaRuta';
import { horaEn, millas, useHastaSiguiente, usePosicion } from './rutas';
import { piezasDe, sePuedeHacer, useSalida } from './salida';

/**
 * D1 Mapa a pantalla completa (decisiones AF): todo dentro de la app, sin abrir Google Maps.
 *  - **Recojo** (va a una casa): un solo viaje, la ruta hasta esa casa; con el recorrido iniciado, el camión se mueve con
 *    el GPS y dice cuánto falta. Si el día tiene varios recojos, «Mapa» los muestra como pines sueltos (no es un
 *    recorrido); al tocar uno se dibuja la ruta solo hasta esa casa.
 *  - **Reparto** (entregas): el recorrido planificado por el Administrador, taller → parada 1 → parada 2…
 * Arriba, la flecha para volver a la hoja de ruta; abajo, la tarjeta de la parada elegida con sus acciones.
 */
export function MapaPage() {
  return <MapsProvider><Mapa /></MapsProvider>;
}

function Mapa() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { e, paradas, estadoDe, taller } = useSalida();
  const enRuta = e.estado === 'En ruta';
  const pedida = Number(params.get('parada')) || null;
  // Desde la pestaña «Recojos» se ven los recojos aunque el día tenga entregas (decisiones AM).
  const soloRecojos = params.get('tipo') === 'recojos';
  const entregas = paradas.filter(esEntrega);
  const recojos = paradas.filter((p) => !esEntrega(p));
  const [sel, setSel] = useState<number | null>(pedida);
  const elegida = paradas.find((p) => p.n === sel) ?? null;

  // Qué se dibuja: el recorrido de las entregas, el viaje a un recojo o los recojos sueltos.
  const modo: 'reparto' | 'viaje' | 'sueltos' = elegida && !esEntrega(elegida) ? 'viaje'
      : entregas.length && !soloRecojos && (!elegida || esEntrega(elegida)) ? 'reparto'
        : 'sueltos';
  const enMapa = modo === 'reparto' ? entregas : modo === 'viaje' ? [elegida!] : modo === 'sueltos' ? recojos : [];
  const destino = elegida?.ubicacion ?? null;

  // El GPS: con el reparto en ruta, o al ir a un recojo (decisiones AU: el recojo no espera a «Iniciar»).
  const gps = enRuta || (modo === 'viaje' && e.estado !== 'Cerrada');
  const { pos, error: errorGps } = usePosicion(gps);
  const [seguir, setSeguir] = useState(true);
  const falta = useHastaSiguiente(gps ? pos : null, destino);
  const titulo = modo === 'viaje' ? `Recojo · ${elegida!.cliente}` : modo === 'reparto' ? 'Recorrido de entregas' : 'Recojos de hoy';
  const volver = () => (window.history.length > 1 ? navigate(-1) : navigate('/conductor'));

  return (
    <div className="cd-mapa-pantalla">
      <header className="cd-mapa-cab">
        <button type="button" className="volver" aria-label="Volver a la hoja de ruta" onClick={volver}><Icon name="arrow-left" size={24} /></button>
        <div className="tit"><b>{titulo}</b>{modo === 'sueltos' && <small>Toque un recojo para ver cómo llegar</small>}</div>
      </header>

      <div className="cd-mapa-lienzo">
        <MapaRuta
          key={`${modo}-${elegida?.n ?? ''}`}
          paradas={enMapa}
          estadoDe={estadoDe}
          sel={elegida?.n ?? -1}
          onElegir={setSel}
          taller={taller?.ubicacion ?? null}
          camion={pos ? { lat: pos.lat, lng: pos.lng, rumbo: pos.rumbo } : null}
          seguir={seguir && gps}
          soloIda
          sinLinea={modo === 'sueltos'}
        />
      </div>

      <section className="cd-mapa-tarjeta" aria-live="polite">
        {gps && destino && (
          <div className={`cd-gps${errorGps ? ' mal' : pos ? ' ok' : ''}`} role="status">
            <Icon name={errorGps ? 'alert' : 'navigation'} size={18} />
            <span>{errorGps ?? (!pos ? 'Buscando su ubicación…' : falta ? <>Faltan <b>{millas(falta.metros)}</b> · llega {horaEn(falta.segundos)}</> : 'Calculando…')}</span>
            {pos && <button type="button" className={seguir ? 'on' : ''} aria-pressed={seguir} onClick={() => setSeguir((v) => !v)}>{seguir ? 'Siguiendo' : 'Seguir'}</button>}
          </div>
        )}
        {elegida ? (
          <TarjetaMapa p={elegida} />
        ) : (
          <>
            <b>{modo === 'reparto' ? `${entregas.length} ${entregas.length === 1 ? 'entrega' : 'entregas'} en orden` : `${recojos.length} ${recojos.length === 1 ? 'recojo' : 'recojos'} hoy`}</b>
            <div className="mv-chips cd-elegir" role="group" aria-label="Elegir parada">
              {(modo === 'reparto' ? entregas : recojos).map((p) => (
                <button key={p.n} type="button" onClick={() => setSel(p.n)}>{estadoDe(p) === 'Hecha' ? '✓ ' : ''}{p.franja.split('–')[0]} · {p.cliente.split(' ')[0]}</button>
              ))}
            </div>
          </>
        )}
        {elegida && (modo === 'viaje' ? recojos.length > 1 : true) && (
          <button type="button" className="cd-enlace" onClick={() => setSel(null)}>{modo === 'viaje' ? 'Ver todos los recojos' : 'Ver todas las paradas'}</button>
        )}
      </section>
    </div>
  );
}

/** La parada elegida: quién, dónde, cuándo y la acción que toca (iniciar, hacerla o ya hecha). */
function TarjetaMapa({ p }: { p: Parada }) {
  const { e, estadoDe } = useSalida();
  const estado = estadoDe(p);
  const pendiente = estado === 'Pendiente';
  return (
    <>
      <div className="between">
        <span className={`cd-tipo-chip${esEntrega(p) ? ' entrega' : ''}`}><Icon name={esEntrega(p) ? 'package' : 'truck'} size={15} />{p.tipo} · {p.franja}</span>
        <ChipParada estado={estado} />
      </div>
      <b className="cd-mapa-cliente">{p.cliente}</b>
      <span className="muted">{direccionDe(p)}</span>
      <span className="muted">{p.mueble} · {textoPiezas(piezasDe(e, p))}</span>
      <div className="cd-acciones">
        <a className="mv-btn chico" href={`tel:${p.telefono}`} aria-label={`Llamar a ${p.cliente}`}><Icon name="phone" size={20} />Llamar</a>
        {pendiente && sePuedeHacer(e, p) && <Link to={`/conductor/parada/${p.n}`} className="mv-btn chico pri">{esEntrega(p) ? 'Hacer la entrega' : 'Hacer el recojo'}<Icon name="chevron-right" size={20} /></Link>}
        {/* Antes de salir: «Ver detalle» (validar la carga e iniciar van en la hoja de ruta · decisiones AK). */}
        {(!pendiente || !sePuedeHacer(e, p)) && <Link to={`/conductor/parada/${p.n}`} className="mv-btn chico">Ver detalle<Icon name="chevron-right" size={20} /></Link>}
      </div>
    </>
  );
}
