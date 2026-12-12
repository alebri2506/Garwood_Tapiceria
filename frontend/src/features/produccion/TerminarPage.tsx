import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../../shared/api/http';
import { Chips, ErrorCarga, Paso } from '../../shared/movil/Movil';
import { Icon } from '../../shared/ui/Icon';
import { StatusChip } from '../../shared/ui/StatusChip';
import { CabeceraOrden } from './OrdenPage';
import { cifra, pasoDe, tallerApi, type Orden } from './tallerApi';
import './taller.css';

/** Una sola respuesta por material: no se puede marcar «Sobró» y «Merma» a la vez. */
type Opcion = 'Se usó todo' | 'Sobró' | 'Merma';
interface Fila { opcion: Opcion; cant: number; causa: string | null; detalle: string }
const VACIA: Fila = { opcion: 'Se usó todo', cant: 0, causa: null, detalle: '' };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Un material de stock como fila de T3. */
interface Item { clave: string; id: number; nombre: string; unidad: string; tiene: number; saco: number }

/**
 * T3 Terminar trabajo (R.7, S.8). Cada material del almacén tiene una sola respuesta: «Se usó todo» (por defecto),
 * «Sobró» (vuelve al estante) o «Merma» (lo que se echó a perder, con causa; «Otra» pide escribir la razón).
 * La app muestra la cuenta. La tela del pedido no se registra en el taller (S.8).
 */
export function TerminarPage() {
  const codigo = String(useParams().codigo);
  const [o, setO] = useState<Orden | null>(null);
  const [error, setError] = useState('');
  const [filas, setFilas] = useState<Record<string, Fila>>({});
  const [fotos, setFotos] = useState<File[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<{ devuelto: string[]; cuando: string } | null>(null);

  const cargar = useCallback(() => tallerApi.orden(codigo)
    .then((x) => { setO(x); setError(''); return true; })
    .catch((e: Error) => { setError(e.message); return false; }), [codigo]);
  useEffect(() => { void cargar(); }, [cargar]);

  const cabecera = <CabeceraOrden volver={hecho ? '/taller' : `/taller/${codigo}`} etiqueta={hecho ? 'Volver a las órdenes' : 'Volver a la orden'} titulo={hecho ? 'Trabajo terminado' : 'Terminar trabajo'} sub={o ? `${codigo}, ${o.descripcion}` : codigo} />;
  if (!o) return <>{cabecera}<div className="movil-body">{error ? <ErrorCarga mensaje={error} onReintentar={cargar} /> : <p className="muted">Cargando…</p>}</div></>;

  const items: Item[] = [
    ...o.materiales.filter((m) => m.enMano > 0).map((m) => ({ clave: `m${m.materialId}`, id: m.materialId, nombre: m.nombre, unidad: m.unidad, tiene: m.enMano, saco: r2(m.retirado - m.devuelto) })),
  ];
  const fila = (it: Item) => filas[it.clave] ?? VACIA;
  const cambiar = (it: Item, c: Partial<Fila>) => setFilas((x) => ({ ...x, [it.clave]: { ...(x[it.clave] ?? VACIA), ...c } }));
  const sobro = (it: Item) => (fila(it).opcion === 'Sobró' ? fila(it).cant : 0);
  const perdida = (it: Item) => (fila(it).opcion === 'Merma' ? fila(it).cant : 0);
  // Qué falta responder, en palabras (sobre el botón de confirmar).
  const sinCausa = items.find((it) => perdida(it) > 0 && !fila(it).causa);
  const sinRazon = items.find((it) => perdida(it) > 0 && fila(it).causa === 'Otra' && !fila(it).detalle.trim());
  const falta = sinCausa ? `Diga por qué hubo merma de ${sinCausa.nombre}.`
    : sinRazon ? `Escriba la razón de la merma de ${sinRazon.nombre}.`
      : fotos.length === 0 ? 'Falta al menos 1 foto' : null;

  const confirmar = async () => {
    setEnviando(true);
    setError('');
    try {
      const con = items.filter((it) => sobro(it) + perdida(it) > 0);
      await tallerApi.terminar(codigo, {
        materiales: con.map((it) => ({
          materialId: it.id, entero: sobro(it), perdida: perdida(it), causa: perdida(it) > 0 ? fila(it).causa ?? undefined : undefined,
          detalle: perdida(it) > 0 && fila(it).causa === 'Otra' ? fila(it).detalle.trim() : undefined,
        })),
      }, fotos);
      setHecho({
        devuelto: items.filter((it) => sobro(it) > 0).map((it) => `${it.nombre}: ${cifra(sobro(it))} (${it.unidad})`),
        cuando: new Date().toLocaleString('es-US', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }),
      });
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e instanceof ApiError ? Object.values(e.errores)[0] ?? e.message : 'No se pudo terminar. Revise la señal e intente de nuevo.');
    } finally {
      setEnviando(false);
    }
  };

  if (hecho) {
    return (
      <>
        {cabecera}
        <div className="movil-body">
          <div className="movil-aviso ok" role="status"><b>{codigo} está terminado.</b> Se avisó al Administrador y al cliente.</div>
          <div className="movil-card">
            <div className="between"><b style={{ fontSize: 16 }}>{o.descripcion}</b><StatusChip status="Terminado" /></div>
            <div className="tl-sum">
              <span>Terminado</span><b>{hecho.cuando}</b>
              <span>Horas reales</span><b>{cifra(o.horas.reales)} h</b>
              <span>Volvió al estante</span><b>{hecho.devuelto.length ? hecho.devuelto.map((d) => <div key={d}>{d}</div>) : 'Nada'}</b>
            </div>
          </div>
        </div>
        <div className="movil-foot"><Link className="mv-btn pri" to="/taller">Volver a las órdenes del taller</Link></div>
      </>
    );
  }
  if (!o.puede.terminar) {
    return (
      <>
        {cabecera}
        <div className="movil-body"><div className="movil-aviso warn">Para terminar, la orden debe estar En producción, con todas las actividades marcadas y sus materiales registrados.</div></div>
        <div className="movil-foot"><Link className="mv-btn pri" to={`/taller/${codigo}`}>Volver a la orden</Link></div>
      </>
    );
  }

  const adicionales = o.materiales.filter((m) => m.adicional);
  return (
    <>
      {cabecera}
      <div className="movil-body" style={{ gap: 28 }}>
        <section className="tl-paso">
          <span className="n" aria-hidden="true">1</span>
          <div>
            <h2>¿Sobró material o hubo merma?</h2>
            <p>{items.length ? 'Si se usó todo, no toque nada. Cambie la respuesta solo en el material que sobró o tuvo merma.' : 'No tiene material del almacén por revisar.'}</p>
          </div>
          {items.length > 0 && (
            <div className="cont movil-card tl-mats">
              {items.map((it) => <FilaFin key={it.clave} it={it} f={fila(it)} causas={o.causasMaterial} onCambio={(c) => cambiar(it, c)} />)}
            </div>
          )}
        </section>

        <section className="tl-paso">
          <span className={`n${fotos.length ? ' ok' : ''}`} aria-hidden="true">{fotos.length ? <Icon name="check" size={18} strokeWidth={2.5} /> : 2}</span>
          <div><h2>Fotos del trabajo terminado</h2><p>Al menos 1. El cliente las verá como el «después».</p></div>
          <div className="cont"><Fotos fotos={fotos} onCambio={setFotos} /></div>
        </section>

        <section className="movil-card" aria-label="Resumen para el Administrador">
          <b style={{ fontSize: 16 }}>Resumen para el Administrador</b>
          <div className="tl-sum">
            <span>Actividades</span><b>{o.actividades.length} de {o.actividades.length}</b>
            <span>Horas reales</span><b>{cifra(o.horas.reales)} h (planificado {cifra(o.horas.plan)} h)</b>
            {adicionales.length > 0 && <><span>Adicional</span><b>{adicionales.map((m) => <div key={m.materialId}>{m.nombre}: {cifra(m.retirado - m.devuelto - m.plan)} ({m.unidad})</div>)}</b></>}
          </div>
        </section>
      </div>
      <div className="movil-foot">
        {error && <div className="movil-aviso err" role="alert">{error}</div>}
        {falta && <p className="nota">{falta}</p>}
        <button type="button" className="mv-btn pri" disabled={enviando || falta != null} onClick={confirmar}>{enviando ? 'Guardando…' : 'Confirmar y marcar terminado'}</button>
      </div>
    </>
  );
}

/** Una fila: una sola respuesta (Se usó todo · Sobró · Merma), su detalle y la cuenta. */
function FilaFin({ it, f, causas, onCambio }: { it: Item; f: Fila; causas: string[]; onCambio(c: Partial<Fila>): void }) {
  const paso = pasoDe(it.unidad);
  const elegir = (opcion: Opcion) => onCambio({ opcion, cant: opcion === 'Se usó todo' ? 0 : Math.min(paso, it.tiene), causa: null, detalle: '' });
  const queda = r2(it.tiene - f.cant);
  return (
    <div className="tl-mat">
      <div>
        <div className="nom">{it.nombre}</div>
        <span className="muted">Sacó {cifra(it.saco)} {it.unidad}</span>
      </div>
      <Chips<Opcion> etiqueta={`Qué pasó con ${it.nombre}`} opciones={['Se usó todo', 'Sobró', 'Merma']} valor={f.opcion} onCambio={elegir} />

      {f.opcion !== 'Se usó todo' && (
        <div className="tl-detalle">
          <div className="between">
            <b>{f.opcion === 'Sobró' ? '¿Cuánto sobró?' : '¿Cuánto se echó a perder?'}</b>
            <Paso etiqueta={`cantidad de ${it.nombre}`} valor={f.cant} paso={paso} min={Math.min(paso, it.tiene)} max={it.tiene} onCambio={(cant) => onCambio({ cant })} />
          </div>
          {f.opcion === 'Sobró' ? (
            <small className="muted">Vuelve al estante para otro pedido.</small>
          ) : (
            <>
              <span className="rotulo">¿Por qué?</span>
              <Chips etiqueta={`Por qué hubo merma de ${it.nombre}`} opciones={causas} valor={f.causa} onCambio={(causa) => onCambio({ causa, detalle: '' })} />
              {f.causa === 'Otra' && <input className="gw-input" maxLength={120} aria-label={`Razón de la merma de ${it.nombre}`} placeholder="Escriba la razón" value={f.detalle} onChange={(e) => onCambio({ detalle: e.target.value })} />}
            </>
          )}
          <p className="tl-ahora">
            {f.opcion === 'Sobró' ? 'Sobró' : 'Merma'} {cifra(f.cant)} → quedó en el mueble <b>{cifra(Math.max(0, queda))} {it.unidad}</b>
          </p>
        </div>
      )}
    </div>
  );
}

/** Cámara directa o galería, con miniaturas para revisar y quitar. */
function Fotos({ fotos, onCambio }: { fotos: File[]; onCambio(f: File[]): void }) {
  const vistas = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos]);
  useEffect(() => () => vistas.forEach((u) => URL.revokeObjectURL(u)), [vistas]);
  const agregar = (l: FileList | null) => { if (l?.length) onCambio([...fotos, ...Array.from(l).filter((f) => f.type.startsWith('image/'))]); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {fotos.length > 0 && (
        <div className="tl-fotos">
          {vistas.map((u, i) => <div key={u} className="foto"><img src={u} alt={`Foto ${i + 1} del trabajo terminado`} /><button type="button" className="quitar" aria-label={`Quitar foto ${i + 1}`} onClick={() => onCambio(fotos.filter((_, j) => j !== i))}><Icon name="x" size={20} /></button></div>)}
        </div>
      )}
      <div className="mv-mini">
        <label className="mv-btn chico tl-archivo"><Icon name="camera" size={22} />Tomar foto<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} /></label>
        <label className="mv-btn chico tl-archivo"><Icon name="image" size={22} />De la galería<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} /></label>
      </div>
    </div>
  );
}
