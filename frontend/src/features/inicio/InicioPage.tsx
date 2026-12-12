import { Link } from 'react-router-dom';
import { useAuth } from '../../app/auth/AuthProvider';
import { Icon, type IconName } from '../../shared/ui/Icon';
import { StatusChip } from '../../shared/ui/StatusChip';
import { SelectorTema } from '../../shared/tema/SelectorTema';
import { destinosInicio, type Destinos } from './destinos';
import { Ilustracion, type Mueble } from './Ilustracion';
import { useInicioPublico, type InicioPublico } from './inicioApi';
import './inicio.css';

const SERVICIOS: { icono: IconName; titulo: string; texto: string }[] = [
  { icono: 'sofa', titulo: 'Retapizado completo', texto: 'Tela nueva para sofás, sillones, sillas y cabeceras, con costuras y ribetes a medida.' },
  { icono: 'package', titulo: 'Cambio de espuma', texto: 'Asientos firmes otra vez. Espuma de alta densidad cortada a la medida de cada cojín.' },
  { icono: 'scissors', titulo: 'Reparación de estructura', texto: 'Resortes, travesaños y uniones. Si al desarmar aparece un daño, se lo mostramos antes de seguir.' },
  // Decisión Y: el selector Persona/Empresa salió de Mi perfil, pero el registro sigue ofreciendo «Empresa».
  { icono: 'building', titulo: 'Muebles para empresas', texto: 'Pedidos de varias piezas con una cuenta a nombre de su empresa y entregas coordinadas.' },
];

// Textos del prototipo W1, corregidos según decisiones-recientes (AQ pagos, AD.1 «No estaré», AP traslado, A.6 telas).
const PASOS: { titulo: string; texto: string }[] = [
  { titulo: 'Envíe fotos o videos', texto: 'Tipo de mueble, servicio y fotos desde su celular. Las medidas son opcionales.' },
  { titulo: 'Elija la tela', texto: 'Del catálogo en línea, la suya, o véala en el local o en una visita a su casa, sin costo.' },
  { titulo: 'Acepte la cotización', texto: 'Ve los trabajos, el precio y el total. Acéptela y pague el adelanto que indica, con tarjeta en línea o por Zelle.' },
  { titulo: 'Siga su pedido', texto: 'Vea cada avance desde su cuenta, elija el día del recojo y sepa cuándo llega su mueble.' },
];

const TRABAJOS: { mueble: Mueble; titulo: string; detalle: string; tela: string; alt: string }[] = [
  { mueble: 'sofa', titulo: 'Sofá de 3 cuerpos', detalle: 'Lino azul marino · espuma nueva', tela: '#1E2A4A', alt: 'Sofá de 3 cuerpos: antes, con la tela gastada, manchas y un cojín hundido; después, retapizado en lino azul marino con espuma nueva.' },
  { mueble: 'sillon', titulo: 'Sillón Berger', detalle: 'Terciopelo verde · resortes', tela: '#3F6B4E', alt: 'Sillón Berger: antes, con la tela rota y el asiento hundido; después, en terciopelo verde capitoneado y con resortes nuevos.' },
  { mueble: 'silla', titulo: 'Sillas de comedor', detalle: 'Lino arena · asientos', tela: '#CDBA96', alt: 'Silla de comedor: antes, con el asiento roto; después, con respaldo y asiento en lino arena.' },
];

const PREGUNTAS: { pregunta: string; respuesta: string }[] = [
  { pregunta: '¿Necesito ir al local?', respuesta: 'Solo si quiere ver y tocar las telas. Si elige del catálogo en línea o trae su propia tela, cotizamos con sus fotos. Si prefiere, lo visitamos en su casa sin costo.' },
  { pregunta: '¿Cuánto es el adelanto?', respuesta: 'Lo verá en su cotización antes de aceptar. Si ya tiene un pedido terminado con nosotros, normalmente no pedimos adelanto: su pedido empieza en cuanto acepta.' },
  { pregunta: '¿Cómo pago?', respuesta: 'Desde su cuenta, con tarjeta (se confirma al instante) o Zelle (suba la captura y lo confirmamos al verlo en el banco). Puede pagar en partes, lo que quiera cada vez. También puede pagar en efectivo o cheque al recibir su mueble o al retirarlo en el taller.' },
  { pregunta: '¿Y si encuentran un daño al desarmar?', respuesta: 'Pausamos el trabajo y le mostramos fotos con el precio nuevo. Usted decide si seguimos.' },
  { pregunta: '¿Puedo cambiar la fecha de entrega?', respuesta: 'Si no estará el día de la entrega, avísenos desde su pedido con anticipación y la volvemos a programar. Si prefiere, tráigalo y retírelo usted en el taller, en el horario de atención.' },
];

/** Cuántas telas se muestran; el resto se ve al pedir la cotización. */
const MAX_TELAS = 8;

/** W1 Inicio (web): página pública de Garwood. Se ve sin iniciar sesión; con sesión, los botones llevan a la zona del rol. */
export function InicioPage() {
  const { sesion } = useAuth();
  const d = destinosInicio(sesion?.usuario.rol ?? null);
  const datos = useInicioPublico();
  const publico = datos && datos !== 'error' ? datos : null;

  return (
    <div className="ini">
      <a className="ini-saltar" href="#contenido">Saltar al contenido</a>

      <header className="ini-hero">
        <div className="ini-wrap">
          <nav className="ini-nav" aria-label="Principal">
            <Link className="ini-logo" to="/" aria-label="Garwood, inicio">
              <i aria-hidden="true">G</i>
              <span><b>Garwood</b><span>Tapicería de Interiores · New Jersey</span></span>
            </Link>
            <a className="ini-ancla" href="#servicios">Servicios</a>
            <a className="ini-ancla" href="#como">Cómo funciona</a>
            <a className="ini-ancla" href="#trabajos">Trabajos</a>
            <a className="ini-ancla" href="#preguntas">Preguntas</a>
            {d.modo === 'invitado' && <Link className="gw-btn gw-btn-on-dark" to={d.ingresar}>Iniciar sesión</Link>}
            {d.modo === 'cliente' && <Link className="gw-btn gw-btn-on-dark" to={d.pedidos}>Mis pedidos</Link>}
            {d.modo === 'personal' && <Link className="gw-btn gw-btn-on-dark" to={d.panel}>{d.textoPanel}</Link>}
          </nav>

          <div className="ini-hgrid">
            <div className="ini-hcopy">
              <span className="ini-badge"><em>NUEVO</em>Cotice y siga su pedido en línea</span>
              <h1>Su mueble, como nuevo.<br /><span>Su pedido, siempre a la vista.</span></h1>
              <p className="ini-lead">
                Envíe fotos de su sofá, sillón o sillas y reciba su cotización. Elija la tela, apruebe el precio y vea cada
                paso hasta que lo entregamos en su casa o lo retira en el taller.
              </p>
              <BotonesPrincipales d={d} />
              <ul className="ini-trust">
                <li><Icon name="truck" size={18} />Recojo y entrega a domicilio</li>
                <li><Icon name="calendar" size={18} />Cita en el local solo si la necesita</li>
                <li><Icon name="check" size={18} />Más de 24 años en New Jersey</li>
              </ul>
            </div>
            <ArteHero />
          </div>
        </div>
      </header>

      <main id="contenido" tabIndex={-1}>
        <section id="servicios" className="ini-wrap ini-sec" aria-labelledby="t-servicios">
          <div className="ini-sh">
            <span className="ov">Servicios</span>
            <h2 id="t-servicios">Lo que hacemos por su mueble</h2>
            <p>Para casas y para empresas: hoteles, restaurantes y oficinas.</p>
          </div>
          <ul className="ini-svc">
            {SERVICIOS.map((s) => {
              const contenido = (
                <>
                  <span className="ini-ic"><Icon name={s.icono} size={24} /></span>
                  <h3>{s.titulo}</h3>
                  <p>{s.texto}</p>
                  {d.modo !== 'personal' && <span className="ini-more" aria-hidden="true">Cotizar →</span>}
                </>
              );
              return (
                <li key={s.titulo}>
                  {d.modo === 'personal'
                    ? <div className="ini-card">{contenido}</div>
                    : <Link className="ini-card ini-card-link" to={d.cotizar} aria-label={`${s.titulo}: solicitar cotización`}>{contenido}</Link>}
                </li>
              );
            })}
          </ul>
        </section>

        <section id="como" className="ini-banda" aria-labelledby="t-como">
          <div className="ini-wrap ini-sec">
            <div className="ini-sh">
              <span className="ov">Cómo funciona</span>
              <h2 id="t-como">Cuatro pasos, sin papeles</h2>
              <p>Todo queda en su cuenta: la cotización, los pagos y la fecha de entrega.</p>
            </div>
            <ol className="ini-steps">
              {PASOS.map((p, i) => (
                <li key={p.titulo} className="ini-stp">
                  <b className="ini-n" aria-hidden="true">{i + 1}</b>
                  <h3><span className="ini-sr">Paso {i + 1}: </span>{p.titulo}</h3>
                  <p>{p.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="trabajos" className="ini-wrap ini-sec" aria-labelledby="t-trabajos">
          <div className="ini-sh">
            <span className="ov">Trabajos</span>
            <h2 id="t-trabajos">Antes y después</h2>
            <p>Imágenes de referencia. Las fotos reales de su mueble las verá en su cuenta al terminar.</p>
          </div>
          <ul className="ini-ba">
            {TRABAJOS.map((t) => (
              <li key={t.titulo} className="ini-bac">
                <div className="ini-bai" role="img" aria-label={t.alt}>
                  <div className="ini-antes"><span className="ini-lbl">ANTES</span><Ilustracion mueble={t.mueble} estado="antes" tela={t.tela} /></div>
                  <div className="ini-despues"><span className="ini-lbl">DESPUÉS</span><Ilustracion mueble={t.mueble} estado="despues" tela={t.tela} /></div>
                </div>
                <div className="ini-cap"><b>{t.titulo}</b><span className="muted">{t.detalle}</span></div>
              </li>
            ))}
          </ul>
        </section>

        <section id="telas" className="ini-wrap ini-sec ini-sec-pegada" aria-labelledby="t-telas">
          <Telas datos={datos} d={d} />
        </section>

        <section id="preguntas" className="ini-wrap ini-sec ini-sec-pegada" aria-labelledby="t-preguntas">
          <div className="ini-cols">
            <div className="ini-faq-col">
              <div className="ini-sh">
                <span className="ov">Preguntas frecuentes</span>
                <h2 id="t-preguntas">Antes de empezar</h2>
              </div>
              <div className="ini-faq">
                {PREGUNTAS.map((p, i) => (
                  <details key={p.pregunta} open={i === 0}>
                    <summary>{p.pregunta}</summary>
                    <p>{p.respuesta}</p>
                  </details>
                ))}
              </div>
            </div>
            <TarjetaCuenta d={d} nombre={sesion?.usuario.nombre} />
          </div>
        </section>

        <section className="ini-wrap ini-final" aria-labelledby="t-final">
          <div className="ini-cta-band">
            <div>
              <h2 id="t-final">¿Listo para renovar su mueble?</h2>
              <p>Envíe sus fotos hoy y reciba su cotización en su cuenta y por correo.</p>
            </div>
            {d.modo === 'personal'
              ? <Link className="gw-btn gw-btn-lg ini-cta-w" to={d.panel}>{d.textoPanel}</Link>
              : <Link className="gw-btn gw-btn-lg ini-cta-w" to={d.cotizar}>Solicitar cotización</Link>}
          </div>
        </section>
      </main>

      <Pie publico={publico} d={d} />
    </div>
  );
}

function BotonesPrincipales({ d }: { d: Destinos }) {
  if (d.modo === 'personal') {
    return <div className="ini-ctas"><Link className="gw-btn gw-btn-lg ini-cta-w" to={d.panel}>{d.textoPanel}</Link></div>;
  }
  return (
    <div className="ini-ctas">
      <Link className="gw-btn gw-btn-lg ini-cta-w" to={d.cotizar}>Solicitar cotización</Link>
      <Link className="gw-btn gw-btn-on-dark gw-btn-lg" to={d.pedidos}>Ver mis pedidos</Link>
    </div>
  );
}

/** Ilustración de la portada: sofá, muestras de tela y un pedido de ejemplo. Decorativa. */
function ArteHero() {
  return (
    <div className="ini-hart" aria-hidden="true">
      <div className="ini-sofa">
        <svg width="86%" viewBox="0 0 360 200" fill="none">
          <defs>
            <linearGradient id="ini-fab" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2B3B66" /><stop offset="1" stopColor="#1E2A4A" /></linearGradient>
            <pattern id="ini-weave" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="url(#ini-fab)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#FFFFFF" strokeOpacity=".08" strokeWidth="2" />
            </pattern>
          </defs>
          <ellipse cx="180" cy="188" rx="150" ry="8" fill="#000000" opacity=".25" />
          <rect x="40" y="30" width="280" height="92" rx="26" fill="url(#ini-weave)" />
          <rect x="18" y="74" width="54" height="96" rx="22" fill="url(#ini-weave)" />
          <rect x="288" y="74" width="54" height="96" rx="22" fill="url(#ini-weave)" />
          <rect x="64" y="104" width="78" height="54" rx="14" fill="#33467A" />
          <rect x="141" y="104" width="78" height="54" rx="14" fill="#33467A" />
          <rect x="218" y="104" width="78" height="54" rx="14" fill="#33467A" />
          <path d="M70 116 h66 M147 116 h66 M224 116 h66" stroke="#67E8F9" strokeOpacity=".5" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round" />
          <rect x="60" y="154" width="240" height="18" rx="9" fill="#26355E" />
          <rect x="56" y="170" width="10" height="16" rx="3" fill="#C9A66B" />
          <rect x="294" y="170" width="10" height="16" rx="3" fill="#C9A66B" />
        </svg>
      </div>
      <div className="ini-sw">
        {['#1E2A4A', '#CDBA96', '#3F6B4E', '#6D1F3A'].map((c) => <i key={c} style={{ background: c }} />)}
      </div>
      <div className="ini-ocard">
        <div className="ini-ocard-top"><span className="ov">PED-0076</span><StatusChip status="En producción" /></div>
        <b>Sofá de 3 cuerpos</b>
        <div className="ini-bars"><i className="d" /><i className="d" /><i className="d" /><i className="c" /><i /><i /></div>
        <span className="muted">Entrega: jue 22 oct, 10:00–12:00</span>
      </div>
    </div>
  );
}

/** Telas activas del catálogo en línea (las mismas que el cliente ve en W2). */
function Telas({ datos, d }: { datos: InicioPublico | null | 'error'; d: Destinos }) {
  const telas = datos && datos !== 'error' ? datos.telas : [];
  const visibles = telas.slice(0, MAX_TELAS);
  const resto = telas.length - visibles.length;

  return (
    <div className="ini-cols ini-telas">
      <div className="ini-sh">
        <span className="ov">Telas</span>
        <h2 id="t-telas" className="ini-h2-chico">Vea las telas disponibles antes de venir</h2>
        <p>Elija del catálogo en línea al pedir su cotización, o agende una cita para tocarlas en el local.</p>
        {d.modo !== 'personal' && (
          <Link className="gw-btn gw-btn-secondary ini-telas-btn" to={d.cotizar}>Elegir mi tela al cotizar</Link>
        )}
      </div>
      <div aria-live="polite" aria-busy={datos === null}>
        {datos === null && (
          <ul className="ini-fab" aria-label="Cargando telas">
            {Array.from({ length: 6 }, (_, i) => <li key={i} className="ini-fab-carga"><i /><span /></li>)}
          </ul>
        )}
        {datos !== null && visibles.length === 0 && (
          <p className="ini-fab-vacio muted">Verá todas las telas disponibles al pedir su cotización.</p>
        )}
        {visibles.length > 0 && (
          <>
            <ul className="ini-fab">
              {visibles.map((t) => (
                <li key={t.id}>
                  <i style={{ background: t.colorHex ?? 'var(--neutral-soft)' }} aria-hidden="true" />
                  <b>{t.nombre}</b>
                  {t.familia && <span className="muted">{t.familia}</span>}
                </li>
              ))}
            </ul>
            {resto > 0 && <p className="muted ini-fab-mas">Y {resto} {resto === 1 ? 'tela más' : 'telas más'} en el catálogo.</p>}
          </>
        )}
      </div>
    </div>
  );
}

function TarjetaCuenta({ d, nombre }: { d: Destinos; nombre?: string }) {
  if (d.modo === 'personal') {
    return (
      <aside className="ini-login" aria-labelledby="t-cuenta">
        <span className="ov">Personal del taller</span>
        <h2 id="t-cuenta" className="ini-h2-cuenta">Ya inició sesión{nombre ? `, ${nombre}` : ''}</h2>
        <p className="muted">Vuelva a su zona de trabajo cuando quiera.</p>
        <Link className="gw-btn gw-btn-primary gw-btn-lg gw-btn-block" to={d.panel}>{d.textoPanel}</Link>
      </aside>
    );
  }
  if (d.modo === 'cliente') {
    return (
      <aside className="ini-login" aria-labelledby="t-cuenta">
        <span className="ov">Clientes</span>
        <h2 id="t-cuenta" className="ini-h2-cuenta">Hola{nombre ? `, ${nombre}` : ''}</h2>
        <p className="muted">Vea su cotización, sus pagos y la fecha de entrega.</p>
        <Link className="gw-btn gw-btn-primary gw-btn-lg gw-btn-block" to={d.pedidos}>Ver mis pedidos</Link>
        <Link className="gw-btn gw-btn-secondary gw-btn-block" to={d.cotizar}>Solicitar otra cotización</Link>
      </aside>
    );
  }
  return (
    <aside className="ini-login" aria-labelledby="t-cuenta">
      <span className="ov">Clientes</span>
      <h2 id="t-cuenta" className="ini-h2-cuenta">¿Ya tiene un pedido con nosotros?</h2>
      <p className="muted">Ingrese para ver su cotización, pagos y fecha de entrega.</p>
      <Link className="gw-btn gw-btn-primary gw-btn-lg gw-btn-block" to={d.pedidos}>Entrar a Mis pedidos</Link>
      <p className="muted ini-login-nota">¿Primera vez? <Link to={d.registro}>Cree su cuenta</Link> en un minuto.</p>
    </aside>
  );
}

function Pie({ publico, d }: { publico: InicioPublico | null; d: Destinos }) {
  return (
    <footer className="ini-foot">
      <div className="ini-wrap ini-foot-in">
        <div className="ini-foot-col">
          <b>Garwood</b>
          <span>Tapicería de Interiores Garwood LLC</span>
          {publico && <span>{publico.direccion}</span>}
          {publico && (
            <span>Horario de atención: {publico.horario.dias.toLowerCase()}, {publico.horario.manana} y {publico.horario.tarde}</span>
          )}
        </div>
        <nav className="ini-foot-col" aria-label="Secciones">
          <a href="#servicios">Servicios</a>
          <a href="#como">Cómo funciona</a>
          <a href="#preguntas">Preguntas</a>
        </nav>
        <nav className="ini-foot-col" aria-label="Su cuenta">
          {d.modo === 'invitado' && <><Link to={d.cotizar}>Solicitar cotización</Link><Link to={d.ingresar}>Iniciar sesión</Link></>}
          {d.modo === 'cliente' && <><Link to={d.cotizar}>Solicitar cotización</Link><Link to={d.pedidos}>Mis pedidos</Link></>}
          {d.modo === 'personal' && <Link to={d.panel}>{d.textoPanel}</Link>}
        </nav>
        <div className="ini-foot-col ini-foot-tema">
          <span>Apariencia</span>
          <SelectorTema enOscuro />
        </div>
      </div>
    </footer>
  );
}
