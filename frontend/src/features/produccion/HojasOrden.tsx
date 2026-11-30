// Hojas inferiores de T2 (prototipo T2-Orden): pausar. La de la actividad está en HojaActividad.
import { useState } from 'react';
import { Chips, HojaInferior } from '../../shared/movil/Movil';

interface Base { ocupado: boolean; onCerrar(): void }

export function HojaPausa({ motivos, ocupado, onCerrar, onGuardar }: Base & { motivos: string[]; onGuardar(motivo: string, detalle?: string): void }) {
  const [motivo, setMotivo] = useState<string | null>(null);
  const [detalle, setDetalle] = useState('');
  const falta = !motivo ? 'Elija el motivo' : motivo === 'Otro' && !detalle.trim() ? 'Escriba el motivo' : null;
  return (
    <HojaInferior titulo="¿Por qué pausa la orden?" onCerrar={onCerrar}>
      <Chips etiqueta="Motivo de pausa" opciones={motivos} valor={motivo} onCambio={setMotivo} />
      <label className="rotulo" htmlFor="pausa-detalle">Detalle {motivo !== 'Otro' && <span className="muted">(opcional)</span>}</label>
      <input id="pausa-detalle" className="gw-input" maxLength={200} placeholder="Ej.: faltan 2 cierres de 60 cm" value={detalle} onChange={(e) => setDetalle(e.target.value)} />
      <p className="audit">Se avisa al Administrador. Usted mismo la reanuda cuando esté listo.</p>
      <button type="button" className="mv-btn pri" disabled={ocupado || falta != null} onClick={() => onGuardar(motivo!, detalle.trim() || undefined)}>{falta ?? 'Pausar orden'}</button>
    </HojaInferior>
  );
}
