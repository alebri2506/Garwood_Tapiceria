import { useEffect, useState } from 'react';
import { Chips, HojaInferior, Paso } from '../../shared/movil/Movil';
import { Icon } from '../../shared/ui/Icon';
import { cifra, pasoPlan, type Actividad, type MaterialActividad, type UsoMaterial } from './tallerApi';

/** «Cambiar»: corregir cuánto sacó (o poner 0 con motivo). */
interface Edicion { cantidad: number; motivo: string | null; detalle: string }
const cuantos = (n: number) => `${n} ${n === 1 ? 'material' : 'materiales'}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Detalle de una actividad (decisiones R.13, S.8): sus materiales y sus horas. Lo planificado ya viene puesto y se confirma
 * con un toque; «Cambiar» corrige cuánto sacó. Sacar más de lo planificado es consumo adicional (no es merma) y se avisa
 * al Administrador. Lo que sobre o se arruine se anota una sola vez, al terminar el trabajo.
 * Un solo botón principal, por pasos: 1) retirar los materiales y 2) anotar las horas y marcarla hecha.
 */
export function HojaActividad({ act, trabajando, motivosSinUso, ocupado, onCerrar, onMarcar, onRegistrar, onQuitar }: {
  act: Actividad; trabajando: boolean; motivosSinUso: string[]; ocupado: boolean;
  onCerrar(): void; onMarcar(horas: number): void; onRegistrar(usos: UsoMaterial[]): void; onQuitar(): void;
}) {
  const [horas, setHoras] = useState(act.horasReales ?? (act.horasPlan > 0 ? act.horasPlan : 1));
  const [edicion, setEdicion] = useState<Record<number, Edicion>>({});
  // Al guardar, lo editado ya está en el servidor: la hoja sigue abierta y pasa al paso siguiente.
  const guardado = act.materiales.map((m) => `${m.cantidad}/${m.motivo}`).join();
  useEffect(() => { setEdicion({}); }, [guardado]);

  const valor = (m: MaterialActividad) => edicion[m.materialId]?.cantidad ?? m.cantidad ?? m.plan;
  const pendientes = act.materiales.filter((m) => m.cantidad == null);
  const cambiados = act.materiales.filter((m) => m.cantidad != null && edicion[m.materialId] && (edicion[m.materialId]!.cantidad !== m.cantidad || m.cantidad === 0));
  const usos: UsoMaterial[] = [...pendientes, ...cambiados].map((m) => {
    const e = edicion[m.materialId];
    return { materialId: m.materialId, cantidad: valor(m), motivo: e?.motivo ?? undefined, detalle: e?.detalle.trim() || undefined };
  });
  // Qué impide guardar, en palabras (se muestra sobre los botones).
  const sinMotivo = usos.find((u) => u.cantidad === 0 && (!u.motivo || (u.motivo === 'Otro' && !u.detalle)));
  const sinStock = [...pendientes, ...cambiados].find((m) => valor(m) > m.maximo);
  const bajoLoArruinado = cambiados.find((m) => valor(m) > 0 && valor(m) < m.perdida);
  const nombre = (id: number) => act.materiales.find((m) => m.materialId === id)!.nombre;
  const impide = sinMotivo ? `Diga por qué no se usó ${nombre(sinMotivo.materialId)}.`
    : sinStock ? `No alcanza ${sinStock.nombre}: quedan ${cifra(sinStock.maximo)}. Avise y pause la orden por «Falta material».`
      : bajoLoArruinado ? `De ${bajoLoArruinado.nombre} ya se anotó que se arruinó ${cifra(bajoLoArruinado.perdida)}: no puede haber sacado menos.` : null;

  const editar = (m: MaterialActividad, cambio: Partial<Edicion>) => setEdicion((x) => ({
    ...x, [m.materialId]: { cantidad: valor(m), motivo: x[m.materialId]?.motivo ?? null, detalle: x[m.materialId]?.detalle ?? '', ...cambio },
  }));
  // El único botón principal, según lo que toque ahora.
  const aRetirar = pendientes.filter((m) => valor(m) > 0).length;
  const principal = pendientes.length > 0 ? { texto: aRetirar ? `Retirar ${cuantos(aRetirar)}` : 'Confirmar que no se usaron', hacer: () => onRegistrar(usos), listo: true }
    : cambiados.length > 0 ? { texto: 'Guardar el cambio', hacer: () => onRegistrar(usos), listo: true }
      : !act.hecha ? { texto: 'Marcar como hecha', hacer: () => onMarcar(horas), listo: horas > 0 }
        : { texto: 'Guardar las horas', hacer: () => onMarcar(horas), listo: horas > 0 && horas !== act.horasReales };

  return (
    <HojaInferior titulo={act.nombre} onCerrar={onCerrar}>
      {act.materiales.length > 0 && (
        <section className="tl-usos">
          <span className="rotulo">Materiales</span>
          {act.materiales.map((m) => {
            const e = edicion[m.materialId];
            const v = valor(m);
            const listo = m.cantidad != null && !e;
            return (
              <div key={m.materialId} className={`tl-uso${listo ? ' listo' : ''}`}>
                <div className="fila">
                  <span className="txt">
                    <b>{m.nombre}</b>
                    <small>{listo ? resumen(m) : `Planificado: ${cifra(m.plan)} ${m.unidad}`}</small>
                  </span>
                  {listo && <span className="ok" aria-hidden="true"><Icon name="check" size={18} strokeWidth={2.5} /></span>}
                  {trabajando && !e && <button type="button" className="cambiar" aria-label={`Cambiar la cantidad de ${m.nombre}`} onClick={() => editar(m, {})}>Cambiar</button>}
                </div>
                {e && (
                  <>
                    <div className="between"><b style={{ fontSize: 15 }}>{m.cantidad == null ? 'Saco del estante' : 'Saqué del estante'}</b><Paso etiqueta={`cantidad que sacó de ${m.nombre}`} valor={v} paso={pasoPlan(m.unidad, m.plan)} min={0} onCambio={(c) => editar(m, { cantidad: c })} /></div>
                    {m.cantidad != null && v < m.cantidad && <small className="vuelve">Corrección: {cifra(m.cantidad - v)} {m.unidad} no se sacaron. Si le sobró material, anótelo al terminar el trabajo.</small>}
                    {v > m.plan && <div className="movil-aviso warn">{cifra(r2(v - m.plan))} más de lo planificado. Se avisará al Administrador. Si fue porque algo se arruinó, anótelo al terminar.</div>}
                    {v === 0 && (
                      <>
                        <span className="rotulo">¿Por qué no se usó?</span>
                        <Chips etiqueta={`Motivo de ${m.nombre}`} opciones={motivosSinUso} valor={e.motivo} onCambio={(motivo) => editar(m, { motivo })} />
                        {e.motivo === 'Otro' && <input className="gw-input" maxLength={150} aria-label="Escriba el motivo" placeholder="Escriba el motivo" value={e.detalle} onChange={(x) => editar(m, { detalle: x.target.value })} />}
                      </>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </section>
      )}

      {(!trabajando || pendientes.length === 0) && (
        <section className="tl-usos">
          <span className="rotulo">Horas reales <span className="muted">(planificado {cifra(act.horasPlan)} h)</span></span>
          {trabajando ? <Paso ancho etiqueta="horas reales" valor={horas} onCambio={setHoras} paso={0.5} /> : <b>{act.horasReales == null ? 'Sin anotar' : `${cifra(act.horasReales)} h`}</b>}
        </section>
      )}

      {trabajando && (
        <div className="pie">
          {impide && <p className="nota err" role="alert">{impide}</p>}
          <button type="button" className="mv-btn pri" disabled={ocupado || impide != null || !principal.listo} onClick={principal.hacer}>
            <Icon name={pendientes.length > 0 ? 'package' : 'check'} size={22} />{principal.texto}
          </button>
          {act.hecha && pendientes.length === 0 && <button type="button" className="mv-btn chico" disabled={ocupado} onClick={onQuitar}>Quitar ✓ (no está hecha)</button>}
        </div>
      )}
      {!trabajando && <p className="audit">Para registrar, la orden debe estar En producción.</p>}
    </HojaInferior>
  );
}

/** «Sacó 6 planchas, Carlos». Lo arruinado anotado antes de la versión final (S.8) se sigue viendo. */
function resumen(m: MaterialActividad) {
  if (m.cantidad === 0) return `No se sacó: ${(m.motivo ?? '').replace(/^Otro: /, '').toLowerCase()}`;
  const base = `Sacó ${cifra(m.cantidad!)} ${m.unidad}${m.quien ? `, ${m.quien}` : ''}`;
  return m.perdida > 0 ? `${base}. Se arruinó ${cifra(m.perdida)} (${(m.causa ?? '').toLowerCase()})` : base;
}
