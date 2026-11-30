import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../ui/Icon';
import './movil.css';

/** Hoja inferior táctil (prototipo T2): se cierra con la ×, tocando fuera o con Escape; el fondo no se desplaza. */
export function HojaInferior({ titulo, onCerrar, children }: { titulo: string; onCerrar(): void; children: ReactNode }) {
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') cerrar.current(); };
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', tecla);
    return () => { document.body.style.overflow = antes; document.removeEventListener('keydown', tecla); };
  }, []);
  return (
    <div className="mv-scrim" onClick={onCerrar}>
      <div className="mv-sheet" role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
        <span className="grab" />
        <div className="between"><h3>{titulo}</h3><button type="button" className="cerrar" aria-label="Cerrar" onClick={onCerrar}><Icon name="x" size={22} /></button></div>
        {children}
      </div>
    </div>
  );
}

const redondo = (n: number) => Math.round(n * 100) / 100;

/** Cantidad con − / + grandes; también se puede escribir (p. ej. 0.36). Nunca baja de `min` ni pasa de `max`. */
export function Paso({ valor, onCambio, paso = 1, min = paso, max, etiqueta, ancho }: { valor: number; onCambio(v: number): void; paso?: number; min?: number; max?: number; etiqueta: string; ancho?: boolean }) {
  const [texto, setTexto] = useState<string | null>(null);
  const tope = max ?? Infinity;
  const escribir = (t: string) => {
    const limpio = t.replace(',', '.');
    if (!/^\d*\.?\d{0,2}$/.test(limpio)) return;
    setTexto(limpio);
    const n = Number(limpio);
    if (limpio && Number.isFinite(n)) onCambio(Math.min(tope, n));
  };
  return (
    <div className={`mv-step${ancho ? ' ancho' : ''}`} role="group" aria-label={etiqueta}>
      <button type="button" aria-label={`Menos ${etiqueta}`} disabled={valor <= min} onClick={() => { setTexto(null); onCambio(redondo(Math.max(min, valor - paso))); }}>−</button>
      <input inputMode="decimal" aria-label={etiqueta} value={texto ?? String(redondo(valor))} onFocus={(e) => e.target.select()} onChange={(e) => escribir(e.target.value)} onBlur={() => setTexto(null)} />
      <button type="button" aria-label={`Más ${etiqueta}`} disabled={valor >= tope} onClick={() => { setTexto(null); onCambio(redondo(Math.min(tope, valor + paso))); }}>+</button>
    </div>
  );
}

/** Botones de opción única. */
export function Chips<T extends string>({ opciones, valor, onCambio, etiqueta }: { opciones: readonly T[]; valor: T | null; onCambio(v: T): void; etiqueta: string }) {
  return (
    <div className="mv-chips" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o} type="button" className={valor === o ? 'on' : ''} aria-pressed={valor === o} onClick={() => onCambio(o)}>{o}</button>
      ))}
    </div>
  );
}

/** Avance en puntadas: una por actividad. El texto «3 de 6» va aparte (aquí es solo el dibujo). */
export function Puntadas({ hechas, total, pausa, oscura }: { hechas: number; total: number; pausa?: boolean; oscura?: boolean }) {
  const clase = ['mv-puntadas', total > 0 && hechas === total && !oscura && 'completa', pausa && 'pausa', oscura && 'oscura'].filter(Boolean).join(' ');
  return <div className={clase} aria-hidden="true">{Array.from({ length: Math.max(total, 1) }, (_, i) => <i key={i} className={i < hechas ? 'ok' : undefined} />)}</div>;
}

/**
 * No se pudo cargar: mensaje y «Reintentar». Muestra que está intentando y, si vuelve a fallar, a qué hora fue el último
 * intento (antes se repetía el mismo mensaje y parecía que el botón no hacía nada). Al volver la señal reintenta solo.
 */
export function ErrorCarga({ mensaje, onReintentar }: { mensaje: string; onReintentar(): Promise<boolean> }) {
  const [probando, setProbando] = useState(false);
  const [ultimo, setUltimo] = useState<string | null>(null);
  const ocupado = useRef(false);
  const accion = useRef(onReintentar);
  accion.current = onReintentar;
  const reintentar = useCallback(async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    setProbando(true);
    // Medio segundo como mínimo: si falla al instante, igual se alcanza a ver que lo intentó.
    const [ok] = await Promise.all([accion.current().catch(() => false), new Promise((r) => { setTimeout(r, 500); })]);
    ocupado.current = false;
    setProbando(false);
    if (!ok) setUltimo(new Date().toLocaleTimeString('es-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }));
  }, []);
  useEffect(() => {
    const alVolver = () => void reintentar();
    window.addEventListener('online', alVolver);
    return () => window.removeEventListener('online', alVolver);
  }, [reintentar]);
  return (
    <>
      <div className="movil-aviso err" role="alert">{mensaje}</div>
      <button type="button" className="mv-btn" disabled={probando} aria-busy={probando} onClick={() => void reintentar()}>
        {probando ? <><Icon name="loader" size={20} className="mv-gira" />Reintentando…</> : 'Reintentar'}
      </button>
      {ultimo && !probando && <p className="audit" role="status" style={{ textAlign: 'center' }}>Todavía no se pudo. Último intento: {ultimo}</p>}
    </>
  );
}

export interface Aviso { tono: 'ok' | 'warn' | 'err'; texto: string }
/** Resultado de una acción. Lo que salió bien se va solo; un error se queda hasta cerrarlo. */
export function Toast({ aviso, onCerrar }: { aviso: Aviso; onCerrar(): void }) {
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    if (aviso.tono === 'err') return undefined;
    const t = setTimeout(() => cerrar.current(), aviso.tono === 'warn' ? 8000 : 4500);
    return () => clearTimeout(t);
  }, [aviso]);
  return (
    <div className={`mv-toast ${aviso.tono}`} role={aviso.tono === 'err' ? 'alert' : 'status'}>
      <Icon name={aviso.tono === 'ok' ? 'check' : 'alert'} size={22} />
      <span>{aviso.texto}</span>
      <button type="button" aria-label="Cerrar aviso" onClick={onCerrar}><Icon name="x" size={20} /></button>
    </div>
  );
}
