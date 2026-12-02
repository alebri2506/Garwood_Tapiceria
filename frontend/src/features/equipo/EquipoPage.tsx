import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RUTA_INGRESO_EQUIPO } from '../../shared/api/sesion';
import { Icon } from '../../shared/ui/Icon';
import '../../shared/movil/movil.css';
import './equipo.css';

/** Evento de Chrome/Android para instalar la app con un botón propio (no está en los tipos del DOM). */
interface EventoInstalar extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

// Chrome lo lanza una sola vez, apenas carga la página: se guarda aquí aunque la pantalla aún no se haya dibujado.
let pendiente: EventoInstalar | null = null;
const oyentes = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pendiente = e as EventoInstalar; oyentes.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { pendiente = null; oyentes.forEach((f) => f()); });
}

const esIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const yaInstalada = () => window.matchMedia('(display-mode: standalone)').matches;

/**
 * /equipo · Instalar la app del equipo (decisiones R): la página que se comparte por enlace o QR con el personal.
 * No es una tienda: es una PWA que se agrega a la pantalla de inicio. Una sola app para todo el personal: el rol de la cuenta decide qué ve.
 */
export function EquipoPage() {
  const [, refrescar] = useState(0);
  const [resultado, setResultado] = useState<'' | 'ok' | 'no'>('');
  const [ayuda, setAyuda] = useState(false);
  useEffect(() => {
    const f = () => refrescar((n) => n + 1);
    oyentes.add(f);
    return () => { oyentes.delete(f); };
  }, []);

  const iphone = esIphone();
  const instalada = yaInstalada();

  const instalar = async () => {
    if (!pendiente) { setAyuda(true); return; }
    await pendiente.prompt();
    const { outcome } = await pendiente.userChoice;
    pendiente = null;
    setResultado(outcome === 'accepted' ? 'ok' : 'no');
  };

  return (
    <div className="movil equipo">
      <header className="movil-top">
        <span className="av" aria-hidden="true">G</span>
        <div style={{ flex: 1 }}><b style={{ fontSize: 16 }}>App del equipo</b><div className="sub">Tapicería Garwood</div></div>
        <span className="marca">GARWEB</span>
      </header>
      <div className="movil-body">
        <div>
          <h1>Instale su app de trabajo</h1>
          <p className="muted" style={{ fontSize: 15, lineHeight: '22px', margin: '6px 0 0' }}>
            Queda en la pantalla de inicio del celular, como cualquier otra. No hace falta tienda de aplicaciones.
          </p>
        </div>

        <section className="movil-card eq-app" aria-labelledby="eq-app">
          <div className="eq-cab">
            <img src="/iconos/equipo-192.png" alt="" width={56} height={56} />
            <div style={{ flex: 1 }}>
              <h2 id="eq-app" style={{ fontSize: 18 }}>Garwood Equipo</h2>
              <span className="muted" style={{ fontSize: 14 }}>Una sola app para producción y reparto</span>
            </div>
          </div>

          {instalada ? (
            <>
              <div className="movil-aviso ok">Ya está usando la app instalada.</div>
              <Link className="mv-btn pri" to={RUTA_INGRESO_EQUIPO}>Abrir la app</Link>
            </>
          ) : iphone ? (
            <div className="eq-pasos">
              <b>En iPhone, desde Safari:</b>
              <ol>
                <li>Toque el botón <b>Compartir</b> <span className="eq-ico" aria-hidden="true">⬆︎</span> abajo en la pantalla.</li>
                <li>Elija <b>Agregar a inicio</b>.</li>
                <li>Toque <b>Agregar</b>. Aparece el ícono «Equipo».</li>
              </ol>
              <span className="audit">Si abrió el enlace desde WhatsApp u otra app, ábralo primero en Safari.</span>
            </div>
          ) : (
            <>
              {resultado === 'ok' && <div className="movil-aviso ok" role="status">Listo. Busque el ícono «Equipo» en la pantalla de inicio.</div>}
              {resultado === 'no' && <div className="movil-aviso warn" role="status">No se instaló. Puede intentarlo de nuevo cuando quiera.</div>}
              {resultado !== 'ok' && <button type="button" className="mv-btn pri" onClick={instalar}><Icon name="upload" size={22} />Instalar app</button>}
              {ayuda && (
                <div className="eq-pasos" role="status">
                  <b>Instálela desde el menú del navegador:</b>
                  <ol>
                    <li>Abra este enlace en <b>Chrome</b> desde el celular.</li>
                    <li>Toque el menú <b>⋮</b> arriba a la derecha.</li>
                    <li>Elija <b>Instalar app</b> o <b>Agregar a pantalla principal</b>.</li>
                  </ol>
                </div>
              )}
            </>
          )}
          <Link className="eq-web" to={RUTA_INGRESO_EQUIPO}>o úsela en el navegador sin instalar</Link>
        </section>

        <section className="movil-card" aria-label="Qué encuentra cada área">
          <div className="eq-area"><Icon name="scissors" size={22} /><div><b>Producción</b><span className="muted">Órdenes del taller, actividades y materiales</span></div></div>
          <div className="eq-area"><Icon name="truck" size={22} /><div><b>Reparto</b><span className="muted">Hoja de ruta, recojos y entregas</span></div><span className="pill">Próximamente</span></div>
        </section>

        <p className="audit">Al ingresar, la app abre lo que corresponde a su trabajo. Entre con su correo y la contraseña que le dio el Administrador. Si la olvidó, puede recuperarla al ingresar o pedirle una nueva.</p>
      </div>
    </div>
  );
}
