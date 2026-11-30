import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';

/** Lo que se muestra en la hoja de ruta al volver de registrar una parada (decisiones AG). */
export interface AvisoRegistro { tono: 'ok' | 'warn'; titulo: string; texto: string }
import { Chips, Paso } from '../../../shared/movil/Movil';
import { Icon } from '../../../shared/ui/Icon';
import { Cabecera, ChipParada, FotosCaptura, ListaPiezas, type ItemPieza } from './Comunes';
import {
  INCIDENCIAS_ENTREGA, INCIDENCIAS_RECOJO, MEDIOS_COBRO, NO_SE_HACE, cuantasPiezas, dinero, direccionDe, esEntrega,
  type Incidencia, type MedioCobro, type Parada,
} from './datos';
import { ApiError } from '../../../shared/api/http';
import { conductorApi } from './conductorApi';
import { horaAhora, piezasDe, useSalida, type Resultado } from './salida';

/** Qué pasa con cada incidencia (prototipo D3/D4). */
const EFECTO: Record<Incidencia, { titulo: string; texto: string; ejemplo: string }> = {
  'Cliente ausente': { titulo: 'Queda por reprogramar', texto: 'El mueble vuelve al taller y el Administrador acuerda otra fecha con el cliente.', ejemplo: 'Ej.: nadie abrió, llamé 2 veces' },
  'Dirección incorrecta': { titulo: 'Queda por reprogramar', texto: 'El Administrador corrige la dirección con el cliente y lo pone en otra salida.', ejemplo: 'Ej.: el número no existe' },
  'Rechaza una pieza': { titulo: 'Se abre un reclamo', texto: 'La pieza rechazada vuelve al taller; las demás se entregan si el cliente acepta. Tome foto del daño.', ejemplo: 'Ej.: mancha en el cojín derecho' },
  'Piezas distintas': { titulo: 'Entrega con observación', texto: 'Se anota la diferencia y se avisa al Administrador.', ejemplo: 'Ej.: el cliente dice que eran 10 piezas' },
};
const NOTA_COBRO: Record<MedioCobro, string> = {
  Efectivo: 'Cuente el dinero delante del cliente. Entréguelo al Administrador al volver.',
  Cheque: 'Revise el monto y que el cheque esté firmado. Entréguelo al Administrador al volver. Foto opcional.',
  Zelle: 'Tome foto de la captura en el celular del cliente (obligatoria).',
};

/** D3 Recojo / D4 Entrega (CU-D05, D06, D07): lo que se hace en cada parada. */
export function ParadaPage() {
  const n = Number(useParams().n);
  const { e, estadoDe, siguiente, paradas, despachar } = useSalida();
  const p = paradas.find((x) => x.n === n);
  if (!p) return <Navigate to="/conductor" replace />;
  const r = e.resultados[p.n];
  const estado = estadoDe(p);
  const titulo = `${p.tipo} · parada ${p.n}`;

  return (
    <>
      <Cabecera volver="/conductor" titulo={titulo} sub={`${p.codigo} · ${p.cliente}`} extra={<ChipParada estado={estado} />} />
      <div className="movil-body">
        <div className="movil-card cd-donde">
          <div><b>{p.mueble}</b><div className="muted">{direccionDe(p)} · {p.franja}</div></div>
          {p.reclamo && <div className="movil-aviso">{p.reclamo}</div>}
          {/* Ya hecha: solo se consulta lo registrado; no hace falta ir ni llamar (decisiones AH). */}
          {!r && (
            <div className="mv-mini">
              <Link className="mv-btn chico" to={`/conductor/mapa?parada=${p.n}`}><Icon name="map-pin" size={20} />Ver en el mapa</Link>
              <a className="mv-btn chico" href={`tel:${p.telefono}`}><Icon name="phone" size={20} />Llamar</a>
            </div>
          )}
        </div>
        {!r && e.estado === 'Programada' && <Previa p={p} hayEntregas={paradas.some(esEntrega)} />}
        {r && <Hecho p={p} r={r} siguiente={siguiente} />}
      </div>
      {!r && e.estado === 'En ruta' && (esEntrega(p) ? <Entrega p={p} /> : <Recojo p={p} />)}
      {/* Antes de salir: desde aquí mismo se inicia el recorrido (o se valida la carga si hay entregas). */}
      {!r && e.estado === 'Programada' && (
        <div className="movil-foot">
          {paradas.some(esEntrega)
            ? <Link to="/conductor/carga" className="mv-btn pri"><Icon name="package" size={22} />Validar la carga</Link>
            : <button type="button" className="mv-btn pri" onClick={() => { despachar({ tipo: 'iniciar' }); window.scrollTo(0, 0); }}><Icon name="truck" size={22} />Iniciar el recorrido</button>}
          <Link to="/conductor" className="mv-btn chico">Volver a la hoja de ruta</Link>
        </div>
      )}
      {/* Sin «Volver a la hoja de ruta» abajo: para eso está la flecha de arriba (decisiones AH). */}
    </>
  );
}

/**
 * Antes de iniciar el recorrido: lo que hará en esta parada, para llegar preparado (piezas que se esperan, fotos, cobro).
 * Se registra cuando el recorrido está iniciado.
 */
function Previa({ p, hayEntregas }: { p: Parada; hayEntregas: boolean }) {
  const entrega = esEntrega(p);
  const lista = p.lista ?? [];
  const total = lista.reduce((t, x) => t + x.cantidad, 0);
  const pasos = entrega
    ? ['Entregue las piezas y revíselas con el cliente', 'Tome una foto del mueble entregado (es la prueba)', p.saldo > 0 ? `Cobre el saldo: ${dinero(p.saldo)} (efectivo, cheque o Zelle)` : 'No hay nada que cobrar']
    : ['Marque las piezas que recoge (ajuste o agregue si hace falta)', 'Tome al menos una foto del mueble', 'Registre el recojo: el mueble va al taller'];
  return (
    <>
      <div className="movil-aviso" role="status">
        <b>{hayEntregas ? 'Primero valide la carga.' : 'Inicie el recorrido para registrar esta parada.'}</b>{' '}
        {hayEntregas ? 'Confirme las piezas de cada pedido y luego inicie la salida.' : `Mientras tanto, esto es lo que hará en ${entrega ? 'la entrega' : 'el recojo'}.`}
      </div>
      {p.referencia && <div className="movil-card cd-previa"><span className="rotulo">Referencia</span><span>{p.referencia}</span></div>}
      <section className="movil-card cd-previa" aria-labelledby="cd-pv-pasos">
        <b id="cd-pv-pasos">Al llegar</b>
        <ol className="cd-previa-pasos">{pasos.map((x) => <li key={x}>{x}</li>)}</ol>
      </section>
      <section className="movil-card cd-previa" aria-labelledby="cd-pv-piezas">
        <div className="between"><b id="cd-pv-piezas">{entrega ? 'Piezas que entrega' : 'Piezas que se esperan'}</b>{lista.length > 0 && <span className="muted">{cuantasPiezas(total)}</span>}</div>
        {lista.length ? (
          <ul className="cd-previa-piezas">{lista.map((x, i) => <li key={`${x.nombre}-${i}`}><span>{x.nombre}</span><b>× {x.cantidad}</b></li>)}</ul>
        ) : <p className="audit">{entrega ? textoPiezasEntrega(p.piezas) : `Lo típico de un ${p.mueble.toLowerCase()}: cuéntelas con el cliente.`}</p>}
        {!entrega && <p className="audit">Es lo típico de este mueble. Si el cliente tiene algo más (patas sueltas, cojines extra), lo agrega al recoger.</p>}
      </section>
      <p className="audit cd-previa-nota">Si el cliente no está o la dirección no existe, lo registra como «No se pudo» en la misma pantalla.</p>
    </>
  );
}
const textoPiezasEntrega = (n: number | null) => (n == null ? 'Las cuenta al cargar el camión.' : `${cuantasPiezas(n)}, confirmadas al recibir el mueble en el taller.`);

/** Resultado ya guardado de la parada. */
function Hecho({ p, r, siguiente }: { p: Parada; r: Resultado; siguiente?: Parada }) {
  const fallida = r.incidencia != null && NO_SE_HACE.includes(r.incidencia);
  if (r.enTaller) {
    return (
      <>
        <div className="movil-aviso ok" role="status"><b>El mueble ya está en el taller.</b> El Administrador registró que llegó: no hay nada que hacer en esta parada.</div>
        {siguiente && <Link to={`/conductor/parada/${siguiente.n}`} className="mv-btn pri"><Icon name="truck" size={22} />Siguiente: parada {siguiente.n} · {siguiente.cliente.split(' ')[0]}</Link>}
      </>
    );
  }
  const entrega = esEntrega(p);
  const lista = r.lista ?? [];
  const urls = r.fotosUrls ?? [];
  return (
    <>
      {/* Lo que registró el repartidor, solo para ver (decisiones AH). */}
      <section className={`movil-card cd-registro${fallida ? ' mal' : ''}`} aria-labelledby="cd-reg-tit">
        <div className="between">
          <b id="cd-reg-tit">{fallida ? (entrega ? 'Entrega no realizada' : 'Recojo no realizado') : entrega ? 'Entrega registrada' : 'Recojo registrado'}</b>
          <span className="muted">{r.hora}{r.quien ? ` · ${r.quien}` : ''}</span>
        </div>
        {fallida ? (
          <div className="cd-registro-dato"><span className="rotulo">Qué pasó</span><span>{r.incidencia}{r.detalle ? `: ${r.detalle}` : ''}</span></div>
        ) : (
          <div className="cd-registro-cifras">
            <div><b>{r.piezas}</b><span>{r.piezas === 1 ? 'pieza' : 'piezas'}</span></div>
            <div><b>{r.fotos}</b><span>{r.fotos === 1 ? 'foto' : 'fotos'}</span></div>
            {entrega && <div><b>{r.cobro ? dinero(r.cobro.monto) : '—'}</b><span>{r.cobro ? `cobrado · ${r.cobro.medio.toLowerCase()}` : 'sin cobro'}</span></div>}
          </div>
        )}
        {!fallida && r.detalle && <div className="cd-registro-dato"><span className="rotulo">Observación</span><span>{r.detalle}</span></div>}
      </section>

      {!fallida && lista.length > 0 && (
        <section className="movil-card cd-previa" aria-labelledby="cd-reg-piezas">
          <b id="cd-reg-piezas">{entrega ? 'Piezas entregadas' : 'Piezas recogidas'}</b>
          <ul className="cd-previa-piezas">
            {lista.map((x, i) => <li key={`${x.nombre}-${i}`}><span>{x.nombre}{x.agregada ? <small className="muted"> · agregada</small> : null}</span><b>× {x.cantidad}</b></li>)}
          </ul>
        </section>
      )}

      {urls.length > 0 && (
        <section className="movil-card cd-previa" aria-labelledby="cd-reg-fotos">
          <b id="cd-reg-fotos">Fotos</b>
          <div className="cd-registro-fotos">
            {urls.map((u, i) => <a key={u + i} href={u} target="_blank" rel="noreferrer" aria-label={`Ver la foto ${i + 1} en grande`}><img src={u} alt={`Foto ${i + 1} ${entrega ? 'de la entrega' : 'del recojo'}`} /></a>)}
          </div>
        </section>
      )}
      {entrega && r.cobro && <p className="audit">El cobro queda «Por confirmar» hasta que el Administrador lo reciba.</p>}
      {siguiente && <Link to={`/conductor/parada/${siguiente.n}`} className="mv-btn pri"><Icon name="truck" size={22} />Siguiente: parada {siguiente.n} · {siguiente.cliente.split(' ')[0]}</Link>}
    </>
  );
}

/** Incidencia de la parada: tipo, detalle y foto (obligatoria si rechaza una pieza). */
function BloqueIncidencia({ opciones, valor, onCambio, detalle, onDetalle, fotos, onFotos }: {
  opciones: readonly Incidencia[]; valor: Incidencia | null; onCambio(i: Incidencia): void;
  detalle: string; onDetalle(d: string): void; fotos: File[]; onFotos(f: File[]): void;
}) {
  const ef = valor ? EFECTO[valor] : null;
  return (
    <section className="movil-card cd-incid">
      <b>¿Qué pasó?</b>
      <Chips<Incidencia> etiqueta="Incidencia" opciones={opciones} valor={valor} onCambio={onCambio} />
      {ef && (
        <>
          <div className="movil-aviso warn"><b>{ef.titulo}.</b> {ef.texto}</div>
          <input className="gw-input" maxLength={200} aria-label="Detalle de la incidencia" placeholder={ef.ejemplo} value={detalle} onChange={(x) => onDetalle(x.target.value)} />
          <span className="rotulo">{valor === 'Rechaza una pieza' ? 'Foto del daño · obligatoria' : 'Foto · opcional'}</span>
          <FotosCaptura fotos={fotos} onCambio={onFotos} />
        </>
      )}
    </section>
  );
}

/** D4 Entrega (decisiones AD): piezas, foto (la prueba de la entrega, sin firma) y cobro; se guarda en el servidor. */
function Entrega({ p }: { p: Parada }) {
  const { e, despachar, deEjemplo, recargar } = useSalida();
  const navigate = useNavigate();
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  // Las piezas que se cargaron (D2): ese número es el que se confirma con el cliente (decisión T.3).
  const lleva = piezasDe(e, p) ?? 1;
  const [recibio, setRecibio] = useState(false);
  const [entrego, setEntrego] = useState(lleva);
  // Con la lista del taller (decisiones V): el cliente revisa línea por línea.
  const lista = p.lista ?? [];
  const [vistas, setVistas] = useState<Record<number, boolean>>({});
  const todasVistas = lista.length > 0 && lista.every((_, i) => vistas[i]);
  const [fotos, setFotos] = useState<File[]>([]);
  const [medio, setMedio] = useState<MedioCobro | null>(null);
  const [fotoCobro, setFotoCobro] = useState<File[]>([]);
  const [conIncid, setConIncid] = useState(false);
  const [incid, setIncid] = useState<Incidencia | null>(null);
  const [detalle, setDetalle] = useState('');
  const [fotosIncid, setFotosIncid] = useState<File[]>([]);

  const fallida = conIncid && incid != null && NO_SE_HACE.includes(incid);
  const observacion = conIncid && incid != null && !fallida;
  const nEntregadas = lista.length ? lista.reduce((s, x, i) => s + (vistas[i] ? x.cantidad : 0), 0) : recibio ? lleva : entrego;
  const confirmado = lista.length ? todasVistas : recibio;
  const cobra = p.saldo > 0;
  const falta = conIncid && !incid ? 'Elija qué pasó'
    : fallida ? null
      : incid === 'Rechaza una pieza' && fotosIncid.length === 0 ? 'Falta la foto del daño'
        : !observacion && !confirmado ? (lista.length ? 'Revise cada pieza con el cliente' : lleva === 1 ? 'Confirme que el cliente recibió la pieza' : `Confirme que el cliente recibió las ${lleva} piezas`)
            : fotos.length === 0 ? 'Falta la foto de la entrega'
              : cobra && !medio ? 'Elija cómo pagó'
                : cobra && medio === 'Zelle' && fotoCobro.length === 0 ? 'Falta la foto de la captura de Zelle' : null;
  // Se guarda en el servidor; sin backend, la salida de ejemplo lo deja solo en memoria.
  const guardar = async () => {
    setEnviando(true);
    setErrorEnvio('');
    try {
      if (!deEjemplo && p.id != null) {
        const piezas = lista.length
          ? lista.filter((_, i) => vistas[i]).map((x) => ({ nombre: x.nombre, cantidad: x.cantidad }))
          : [{ nombre: p.mueble, cantidad: nEntregadas }];
        await conductorApi.registrarEntrega(
          p.id,
          fallida
            ? { resultado: 'fallida', incidencia: incid!, detalle: detalle.trim() || undefined }
            : {
              resultado: 'entregada', piezas: piezas.length ? piezas : [{ nombre: p.mueble, cantidad: nEntregadas || 1 }],
              cobro: cobra && medio ? { metodo: medio.toLowerCase() as 'efectivo' | 'cheque' | 'zelle', monto: p.saldo } : undefined,
              observacion: observacion ? `${incid}${detalle.trim() ? `: ${detalle.trim()}` : ''}` : undefined,
            },
          fallida ? fotosIncid : [...fotos, ...fotosIncid],
          !fallida && cobra && fotoCobro[0] ? fotoCobro[0] : undefined,
        );
      }
      despachar({
        tipo: 'registrar', n: p.n, r: {
          hora: horaAhora(), incidencia: conIncid ? incid : null, detalle: detalle.trim(), fotos: fallida ? fotosIncid.length : fotos.length,
          piezas: fallida ? 0 : nEntregadas, cobro: !fallida && cobra && medio ? { medio, monto: p.saldo } : null, firma: false,
        },
      });
      // Vuelve a la hoja de ruta con el aviso de lo registrado (decisiones AG).
      const aviso: AvisoRegistro = fallida
        ? { tono: 'warn', titulo: `Entrega no realizada · ${p.cliente}`, texto: `${incid}: vuelve a «Por entregar» y el Administrador la reprograma.` }
        : { tono: 'ok', titulo: `Entrega registrada · ${p.cliente}`, texto: `${cuantasPiezas(nEntregadas)} entregadas${cobra && medio ? ` · cobró ${dinero(p.saldo)} en ${medio.toLowerCase()} (por confirmar)` : ''}.` };
      if (!deEjemplo) void recargar();
      navigate('/conductor', { replace: true, state: { aviso } });
    } catch (x) {
      setErrorEnvio(x instanceof ApiError ? Object.values(x.errores)[0] ?? x.message : 'No se pudo guardar. Revise la señal e intente de nuevo: lo anotado sigue aquí.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <div className="movil-body cd-pasos">
        {conIncid && <BloqueIncidencia opciones={INCIDENCIAS_ENTREGA} valor={incid} onCambio={setIncid} detalle={detalle} onDetalle={setDetalle} fotos={fotosIncid} onFotos={setFotosIncid} />}
        {!fallida && (
          <>
            <section className="movil-card">
              <b>1. Entregue las piezas al cliente</b>
              {lista.length > 0 ? (
                <>
                  <p className="audit">Revíselas juntos: toque cada línea que el cliente recibe. Es lo que se confirmó al recibir el mueble en el taller.</p>
                  <div className="cd-lista-piezas" role="group" aria-label="Piezas que recibe el cliente">
                    {lista.map((x, k) => (
                      <div key={`${x.nombre}-${k}`} className={`cd-linea-pieza${vistas[k] ? ' on' : ''}`}>
                        <button type="button" className="marca" aria-pressed={Boolean(vistas[k])} onClick={() => setVistas((v) => ({ ...v, [k]: !v[k] }))}>
                          <span className="box" aria-hidden="true">{vistas[k] && <Icon name="check" size={20} strokeWidth={2.5} />}</span>
                          <span className="nom">{x.nombre}</span>
                        </button>
                        <b className="cd-x">× {x.cantidad}</b>
                      </div>
                    ))}
                  </div>
                  <div className="cd-total-piezas"><span>Recibe</span><b>{nEntregadas} de {lleva}</b></div>
                  {!todasVistas && !observacion && Object.values(vistas).some(Boolean) && <p className="audit">Si falta alguna, toque «Registrar incidencia» › Piezas distintas.</p>}
                </>
              ) : (
                <>
                  <button type="button" className={`cd-pieza${recibio ? ' on' : ''}`} aria-pressed={recibio} onClick={() => setRecibio((v) => !v)}>
                    <span className="box" aria-hidden="true">{recibio && <Icon name="check" size={20} strokeWidth={2.5} />}</span>{lleva === 1 ? 'El cliente recibió la pieza' : `El cliente recibió las ${lleva} piezas`}
                  </button>
                  {observacion && !recibio && (
                    <div className="between"><b>¿Cuántas recibió?</b><Paso etiqueta="piezas que recibió el cliente" valor={entrego} onCambio={setEntrego} min={1} /></div>
                  )}
                  {!observacion && <p className="audit">Cuéntelas juntos. Si no coinciden, toque «Registrar incidencia» › Piezas distintas.</p>}
                </>
              )}
            </section>
            <section className="movil-card">
              <b>2. Foto del mueble entregado · mínimo 1</b>
              <p className="audit">Es la prueba de la entrega: tome el mueble ya en su lugar, en la casa del cliente.</p>
              <FotosCaptura fotos={fotos} onCambio={setFotos} />
            </section>
            <section className="movil-card">
              <b>3. Cobro del saldo</b>
              {cobra ? (
                <>
                  <div className="cd-saldo"><span>Saldo a cobrar</span><b>{dinero(p.saldo)}</b></div>
                  <Chips<MedioCobro> etiqueta="Cómo pagó" opciones={MEDIOS_COBRO} valor={medio} onCambio={(m) => { setMedio(m); setFotoCobro([]); }} />
                  {medio && <p className="audit">{NOTA_COBRO[medio]}</p>}
                  {(medio === 'Cheque' || medio === 'Zelle') && <FotosCaptura fotos={fotoCobro} onCambio={setFotoCobro} />}
                  <p className="audit">Queda «Por confirmar»: el Administrador lo confirma al recibirlo (A5). Con tarjeta, el cliente paga en línea desde su cuenta.</p>
                </>
              ) : <div className="cd-saldo pagado"><span>{p.pagado ?? 'Sin saldo pendiente'}</span><b>Nada que cobrar</b></div>}
            </section>
          </>
        )}
      </div>
      <div className="movil-foot">
        {errorEnvio && <div className="movil-aviso warn" role="alert">{errorEnvio}</div>}
        {falta && <p className="nota">{falta}</p>}
        <button type="button" className={`mv-btn ${fallida ? 'warn' : 'pri'}`} disabled={falta != null || enviando} onClick={() => void guardar()}>
          {enviando ? 'Guardando…' : fallida ? 'Guardar: no se pudo entregar' : observacion ? 'Entregar con observación' : 'Entrega realizada'}
        </button>
        <button type="button" className="mv-btn chico" onClick={() => { setConIncid((v) => !v); setIncid(null); }}>
          {conIncid ? 'Quitar la incidencia' : 'Registrar incidencia'}
        </button>
      </div>
    </>
  );
}

const ANGULOS = ['Frente', 'Costado izquierdo', 'Costado derecho', 'Detalle o daño'];

function Recojo({ p }: { p: Parada }) {
  const { despachar, deEjemplo, recargar } = useSalida();
  const navigate = useNavigate();
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');
  // La lista sugerida por el tipo de mueble (decisiones V): el conductor marca lo que tiene, ajusta y agrega.
  const sugerida = p.lista?.length ? p.lista : [{ nombre: p.mueble, cantidad: 1 }];
  const [items, setItems] = useState<ItemPieza[]>(() => sugerida.map((x) => ({ nombre: x.nombre, cantidad: x.cantidad, marcada: false })));
  const marcadas = items.filter((x) => x.marcada);
  const piezas = marcadas.reduce((s, x) => s + x.cantidad, 0);
  const tipico = sugerida.reduce((s, x) => s + x.cantidad, 0);
  const distinta = marcadas.length > 0 && (piezas !== tipico || items.some((x) => x.agregada && x.marcada));
  const [fotos, setFotos] = useState<File[]>([]);
  const [conIncid, setConIncid] = useState(false);
  const [incid, setIncid] = useState<Incidencia | null>(null);
  const [detalle, setDetalle] = useState('');
  const [fotosIncid, setFotosIncid] = useState<File[]>([]);
  const fallida = conIncid && incid != null;
  const falta = conIncid && !incid ? 'Elija qué pasó' : !fallida && !marcadas.length ? 'Marque las piezas que recoge' : !fallida && fotos.length === 0 ? 'Falta al menos 1 foto del mueble' : null;
  // Se guarda en el servidor (decisiones T); sin backend, la salida de ejemplo lo deja solo en memoria.
  const guardar = async () => {
    setEnviando(true);
    setErrorEnvio('');
    try {
      if (!deEjemplo && p.id != null) {
        await conductorApi.registrarRecojo(p.id, fallida ? { resultado: 'fallido', incidencia: incid!, detalle: detalle.trim() || undefined } : { resultado: 'realizado', piezas: marcadas.map((x) => ({ nombre: x.nombre, cantidad: x.cantidad, agregada: x.agregada })) }, fallida ? fotosIncid : fotos);
      }
      despachar({
        tipo: 'registrar', n: p.n, r: {
          hora: horaAhora(), incidencia: fallida ? incid : null,
          detalle: fallida ? detalle.trim() : '',
          fotos: fallida ? fotosIncid.length : fotos.length, piezas: fallida ? 0 : piezas, cobro: null, firma: false,
        },
      });
      // Vuelve a la hoja de ruta con el aviso de lo registrado (decisiones AG).
      const aviso: AvisoRegistro = fallida
        ? { tono: 'warn', titulo: `Recojo no realizado · ${p.cliente}`, texto: `${incid}: el Administrador acuerda otra fecha con el cliente.` }
        : { tono: 'ok', titulo: `Recojo registrado · ${p.cliente}`, texto: `${cuantasPiezas(piezas)} y ${fotos.length} ${fotos.length === 1 ? 'foto' : 'fotos'}: el mueble va al taller.` };
      if (!deEjemplo) void recargar();
      navigate('/conductor', { replace: true, state: { aviso } });
    } catch (e) {
      setErrorEnvio(e instanceof ApiError ? Object.values(e.errores)[0] ?? e.message : 'No se pudo guardar. Revise la señal e intente de nuevo: lo anotado sigue aquí.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <div className="movil-body cd-pasos">
        {conIncid && <BloqueIncidencia opciones={INCIDENCIAS_RECOJO} valor={incid} onCambio={setIncid} detalle={detalle} onDetalle={setDetalle} fotos={fotosIncid} onFotos={setFotosIncid} />}
        {!fallida && (
          <>
            <ol className="cd-indicador" aria-label="Pasos del recojo">
              <li className={marcadas.length ? 'ok' : 'actual'}><span>{marcadas.length ? <Icon name="check" size={14} strokeWidth={3} /> : 1}</span>Piezas</li>
              <li className={fotos.length ? 'ok' : marcadas.length ? 'actual' : ''}><span>{fotos.length ? <Icon name="check" size={14} strokeWidth={3} /> : 2}</span>Fotos</li>
              <li className={marcadas.length && fotos.length ? 'actual' : ''}><span>3</span>Registrar</li>
            </ol>
            <section className="movil-card">
              <b>1. Marque lo que se lleva</b>
              <p className="audit">Toque cada pieza que tiene en la mano y corrija la cantidad si no coincide. Si hay algo más, agréguelo.</p>
              <ListaPiezas items={items} onCambio={setItems} etiqueta="Piezas que recoge" />
              <div className="cd-total-piezas"><span>Se lleva</span><b>{piezas} {piezas === 1 ? 'pieza' : 'piezas'}</b></div>
              {distinta && <p className="audit">Es distinto a lo típico de este mueble ({tipico}). Queda registrado tal cual: el taller lo confirma al recibirlo.</p>}
            </section>
            <section className="movil-card">
              <b>2. Fotos del mueble · mínimo 1</b>
              <FotosCaptura fotos={fotos} onCambio={setFotos} sugeridas={ANGULOS} />
            </section>
          </>
        )}
      </div>
      <div className="movil-foot">
        {falta && <p className="nota">{falta}</p>}
        {errorEnvio && <div className="movil-aviso err" role="alert">{errorEnvio}</div>}
        <button type="button" className={`mv-btn ${fallida ? 'warn' : 'pri'}`} disabled={falta != null || enviando} onClick={() => void guardar()}>{enviando ? 'Guardando…' : fallida ? 'Guardar: no se pudo recoger' : 'Registrar recojo'}</button>
        <button type="button" className="mv-btn chico" onClick={() => { setConIncid((v) => !v); setIncid(null); }}>{conIncid ? 'Quitar la incidencia' : 'Registrar incidencia'}</button>
      </div>
    </>
  );
}
