import { useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../../shared/ui/Icon';
import { StatusChip } from '../../../shared/ui/StatusChip';
import type { EstadoParada } from './salida';

/** Cabecera con «volver» (D2–D5), igual que la del taller. */
export function Cabecera({ volver, titulo, sub, extra }: { volver: string; titulo: string; sub: string; extra?: ReactNode }) {
  return (
    <header className="movil-top cd-top">
      <Link to={volver} className="volver" aria-label="Volver a la hoja de ruta"><Icon name="arrow-left" size={24} /></Link>
      <div className="tit"><h1>{titulo}</h1><div className="sub">{sub}</div></div>
      {extra}
    </header>
  );
}

const TONO: Record<EstadoParada, 'info' | 'progress' | 'success' | 'danger' | 'neutral'> = {
  'Pendiente': 'neutral', 'Hecha': 'success', 'No se pudo': 'danger', 'Fuera de la ruta': 'neutral',
};
export function ChipParada({ estado }: { estado: EstadoParada }) {
  return <StatusChip status={estado} tone={TONO[estado]} />;
}

/** Fotos con la cámara o de la galería, con miniaturas para revisar y quitar. */
export function FotosCaptura({ fotos, onCambio, sugeridas }: { fotos: File[]; onCambio(f: File[]): void; sugeridas?: string[] }) {
  const vistas = useMemo(() => fotos.map((f) => URL.createObjectURL(f)), [fotos]);
  useEffect(() => () => vistas.forEach((u) => URL.revokeObjectURL(u)), [vistas]);
  const agregar = (l: FileList | null) => { if (l?.length) onCambio([...fotos, ...Array.from(l).filter((f) => f.type.startsWith('image/'))]); };
  return (
    <div className="cd-fotos">
      {sugeridas && <p className="audit">Sugeridas: {sugeridas.join(' · ')}. Con una foto ya puede registrar.</p>}
      {fotos.length > 0 && (
        <div className="cd-miniaturas">
          {vistas.map((u, i) => (
            <div key={u} className="foto">
              <img src={u} alt={`Foto ${i + 1}`} />
              <button type="button" className="quitar" aria-label={`Quitar foto ${i + 1}`} onClick={() => onCambio(fotos.filter((_, j) => j !== i))}><Icon name="x" size={20} /></button>
            </div>
          ))}
        </div>
      )}
      <div className="mv-mini">
        <label className="mv-btn chico cd-archivo"><Icon name="camera" size={22} />Tomar foto<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} /></label>
        <label className="mv-btn chico cd-archivo"><Icon name="image" size={22} />De la galería<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { agregar(e.target.files); e.target.value = ''; }} /></label>
      </div>
    </div>
  );
}

/** Firma de conformidad con el dedo (CU-D06). Devuelve si ya hay un trazo. */
export function Firma({ nombre, onFirmado }: { nombre: string; onFirmado(ok: boolean): void }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const [hay, setHay] = useState(false);

  useEffect(() => {
    const c = lienzo.current;
    if (!c) return;
    // Resolución real de la pantalla para que el trazo no se vea borroso.
    const r = c.getBoundingClientRect();
    const k = window.devicePixelRatio || 1;
    c.width = r.width * k; c.height = r.height * k;
    const ctx = c.getContext('2d');
    if (ctx) { ctx.scale(k, k); ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0A1630'; }
  }, []);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const empezar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* algunos navegadores no lo permiten: se dibuja igual */ }
    dibujando.current = true;
    const [x, y] = punto(e);
    ctx.beginPath(); ctx.moveTo(x, y);
  };
  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando.current) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const [x, y] = punto(e);
    ctx.lineTo(x, y); ctx.stroke();
    if (!hay) { setHay(true); onFirmado(true); }
  };
  const borrar = () => {
    const c = lienzo.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    setHay(false); onFirmado(false);
  };

  return (
    <div className="cd-firma">
      <canvas ref={lienzo} aria-label={`Firma de ${nombre}`} role="img" onPointerDown={empezar} onPointerMove={mover} onPointerUp={() => { dibujando.current = false; }} onPointerCancel={() => { dibujando.current = false; }} />
      {!hay && <span className="guia" aria-hidden="true">Firme aquí con el dedo</span>}
      <div className="between">
        <small className="muted">{nombre} · recibí conforme</small>
        {hay && <button type="button" className="cd-enlace" onClick={borrar}>Borrar</button>}
      </div>
    </div>
  );
}

export interface ItemPieza { nombre: string; cantidad: number; marcada: boolean; agregada?: boolean }

/**
 * Lista de piezas para marcar (decisiones V): cada línea con su ✓ y su cantidad (se ajusta solo si está marcada), y
 * «Agregar pieza» para lo que no está en la lista. Se usa al recoger (D3).
 */
export function ListaPiezas({ items, onCambio, etiqueta }: { items: ItemPieza[]; onCambio: Dispatch<SetStateAction<ItemPieza[]>>; etiqueta: string }) {
  const [nueva, setNueva] = useState('');
  // Actualizaciones funcionales: dos toques seguidos no se pisan.
  const cambiar = (i: number, c: (x: ItemPieza) => Partial<ItemPieza>) => onCambio((l) => l.map((x, j) => (j === i ? { ...x, ...c(x) } : x)));
  const agregar = () => {
    const nombre = nueva.trim();
    if (!nombre) return;
    onCambio((l) => [...l, { nombre, cantidad: 1, marcada: true, agregada: true }]);
    setNueva('');
  };
  return (
    <div className="cd-lista-piezas" role="group" aria-label={etiqueta}>
      {items.map((x, i) => (
        <div key={`${x.nombre}-${i}`} className={`cd-linea-pieza${x.marcada ? ' on' : ''}`}>
          <button type="button" className="marca" aria-pressed={x.marcada} aria-label={`${x.marcada ? 'Quitar' : 'Marcar'} ${x.nombre}`} onClick={() => cambiar(i, (y) => ({ marcada: !y.marcada }))}>
            <span className="box" aria-hidden="true">{x.marcada && <Icon name="check" size={20} strokeWidth={2.5} />}</span>
            <span className="nom">{x.nombre}{x.agregada && <small> · agregada</small>}</span>
          </button>
          <span className="cant">
            <button type="button" aria-label={`Una ${x.nombre} menos`} disabled={!x.marcada || x.cantidad <= 1} onClick={() => cambiar(i, (y) => ({ cantidad: Math.max(1, y.cantidad - 1) }))}>−</button>
            <b>{x.cantidad}</b>
            <button type="button" aria-label={`Una ${x.nombre} más`} disabled={!x.marcada} onClick={() => cambiar(i, (y) => ({ cantidad: y.cantidad + 1 }))}>+</button>
          </span>
          {/* Solo lo que agregó el repartidor se puede quitar; lo de la lista del tipo de mueble se desmarca (decisiones W). */}
          {x.agregada && (
            <button type="button" className="quitar" aria-label={`Quitar ${x.nombre}`} onClick={() => onCambio((l) => l.filter((_, j) => j !== i))}>
              <Icon name="x" size={20} />
            </button>
          )}
        </div>
      ))}
      <div className="cd-agregar-pieza">
        <input className="gw-input" maxLength={60} placeholder="Otra pieza (ej.: patas sueltas)" aria-label="Nombre de otra pieza" value={nueva} onChange={(e) => setNueva(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') agregar(); }} />
        <button type="button" className="mv-btn chico" disabled={!nueva.trim()} onClick={agregar}><Icon name="plus" size={18} />Agregar</button>
      </div>
    </div>
  );
}
