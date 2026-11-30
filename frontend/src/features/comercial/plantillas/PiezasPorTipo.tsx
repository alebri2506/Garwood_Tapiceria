import { useCallback, useEffect, useState } from 'react';
import { TopAdmin } from '../../../app/layout/AdminLayout';
import { ApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { Icon } from '../../../shared/ui/Icon';
import { Toast } from '../../../shared/ui/Toast';
import { PestanasPlantillas } from './PlantillasPage';
import { plantillasApi, type PiezaTipica, type PiezasPorTipo } from './plantillasApi';
import './plantillas.css';

/** Lo que se edita: la cantidad puede estar a medio escribir. */
interface Fila { nombre: string; cantidad: number }
const total = (l: Fila[]) => l.reduce((s, p) => s + (p.cantidad > 0 ? p.cantidad : 0), 0);
const iguales = (a: PiezaTipica[], b: Fila[]) => JSON.stringify(a) === JSON.stringify(b.map((p) => ({ nombre: p.nombre.trim(), cantidad: p.cantidad })));

/**
 * Plantillas › Piezas por tipo de mueble (decisiones V). El Administrador define las piezas típicas de cada tipo (estructura,
 * cojines, patas sueltas…). El conductor las ve como lista al recoger: marca lo que hay, ajusta la cantidad o agrega lo que
 * falte; el taller las confirma al recibir y se comparan al cargar y al entregar. Van por tipo de mueble, no por plantilla:
 * las piezas son del mueble, no del servicio.
 */
export function PiezasPorTipoMueble() {
  const [datos, setDatos] = useState<PiezasPorTipo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tipoId, setTipoId] = useState<number | null>(null);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [falla, setFalla] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ t: string; txt: string } | null>(null);

  const cargar = useCallback(() => plantillasApi.piezas().then((d) => { setDatos(d); setError(null); return d; }).catch((e) => { setError(e instanceof ApiError ? e.message : 'No pudimos cargar las piezas.'); return null; }), []);
  useEffect(() => { void cargar().then((d) => { const t = d?.tipos[0]; if (t) { setTipoId(t.id); setFilas(structuredClone(t.piezas)); } }); }, [cargar]);

  const tipo = datos?.tipos.find((t) => t.id === tipoId);
  const cambios = tipo ? !iguales(tipo.piezas, filas) : false;
  const elegir = (id: number) => {
    if (cambios && !window.confirm('Hay cambios sin guardar en este mueble. ¿Descartarlos?')) return;
    const t = datos!.tipos.find((x) => x.id === id)!;
    setTipoId(id); setFilas(structuredClone(t.piezas)); setFalla(null);
  };
  // Actualizaciones funcionales: dos toques seguidos no se pisan.
  const cambiar = (i: number, c: (f: Fila) => Partial<Fila>) => setFilas((l) => l.map((f, j) => (j === i ? { ...f, ...c(f) } : f)));
  const sinNombre = filas.some((f) => !f.nombre.trim());
  const guardar = async () => {
    if (!tipo) return;
    setGuardando(true); setFalla(null);
    try {
      const r = await plantillasApi.guardarPiezas(tipo.id, filas.map((f) => ({ nombre: f.nombre.trim(), cantidad: f.cantidad })));
      setDatos(r);
      setFilas(structuredClone(r.tipos.find((t) => t.id === tipo.id)?.piezas ?? []));
      setAviso(r.sinCambios ? { t: 'No había cambios', txt: 'La lista quedó igual.' } : { t: 'Piezas guardadas', txt: `${tipo.nombre}: desde ahora el conductor verá esta lista al recoger.` });
    } catch (e) { setFalla(e instanceof ApiError ? Object.values(e.errores)[0] ?? e.message : 'No se guardó. Intente de nuevo.'); } finally { setGuardando(false); }
  };

  return (
    <>
      <TopAdmin crumb="Comercial › Plantillas" titulo="Piezas por tipo de mueble"
        debajo={<p className="muted pt-sub">Lo que trae cada mueble por defecto. El conductor lo ve como lista al recoger, marca lo que hay y agrega lo que falte; luego se compara al entregar.</p>} />
      <PestanasPlantillas actual="piezas" />
      {aviso && <Toast title={aviso.t} onClose={() => setAviso(null)}>{aviso.txt}</Toast>}
      {error && <Alert tone="danger" title="No pudimos cargar las piezas">{error}</Alert>}
      {!datos && !error && <p className="muted" role="status">Cargando…</p>}

      {datos && (
        <div className="pz-grid">
          <nav className="card pz-tipos" aria-label="Tipos de mueble">
            {datos.tipos.map((t) => (
              <button key={t.id} type="button" className={`pz-tipo${t.id === tipoId ? ' on' : ''}`} aria-current={t.id === tipoId} onClick={() => elegir(t.id)}>
                <b>{t.nombre}</b>
                <small>{t.piezas.length ? `${total(t.piezas)} piezas · ${t.piezas.length} ${t.piezas.length === 1 ? 'tipo' : 'tipos'}` : 'Sin definir'}</small>
              </button>
            ))}
          </nav>

          {tipo && (
            <section className="card stack pz-editor" aria-labelledby="pz-tit">
              <div className="between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <h2 id="pz-tit" style={{ fontSize: 19 }}>{tipo.nombre}</h2>
                <span className="pz-total"><b>{total(filas)}</b> {total(filas) === 1 ? 'pieza' : 'piezas'} en total</span>
              </div>
              {filas.length === 0 && (
                <div className="pz-vacio">
                  <Icon name="sofa" size={26} />
                  <span>Sin piezas definidas: el conductor verá el mueble como <b>una sola pieza</b> y podrá agregar lo demás.</span>
                </div>
              )}
              {filas.length > 0 && (
                <ul className="pz-lista">
                  {filas.map((f, i) => (
                    <li key={i}>
                      <span className="pz-n">{i + 1}</span>
                      <input className="gw-input" maxLength={60} aria-label={`Nombre de la pieza ${i + 1}`} placeholder="Ej.: Cojín de asiento" value={f.nombre} onChange={(e) => { const v = e.target.value; cambiar(i, () => ({ nombre: v })); }} />
                      <span className="pz-cant">
                        <button type="button" aria-label="Una menos" disabled={f.cantidad <= 1} onClick={() => cambiar(i, (x) => ({ cantidad: Math.max(1, x.cantidad - 1) }))}>−</button>
                        <b aria-live="polite">{f.cantidad}</b>
                        <button type="button" aria-label="Una más" disabled={f.cantidad >= 99} onClick={() => cambiar(i, (x) => ({ cantidad: Math.min(99, x.cantidad + 1) }))}>+</button>
                      </span>
                      <button type="button" className="pz-quitar" aria-label={`Quitar ${f.nombre || 'la pieza'}`} onClick={() => setFilas((l) => l.filter((_, j) => j !== i))}><Icon name="x" size={18} /></button>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setFilas((l) => [...l, { nombre: '', cantidad: 1 }])}>
                <Icon name="plus" size={16} />Agregar pieza
              </button>
              <p className="muted pz-ayuda">Cuente como pieza todo lo que viaja suelto: estructura, cada cojín, patas o brazos desmontables. Si el pedido trae varios muebles iguales, la lista se multiplica sola.</p>
              {falla && <Alert tone="danger" title="No se guardó" compact>{falla}</Alert>}
              <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="gw-btn gw-btn-primary" disabled={!cambios || guardando || sinNombre} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar piezas'}</button>
                {cambios && <button type="button" className="gw-btn gw-btn-ghost" onClick={() => setFilas(structuredClone(tipo.piezas))}>Descartar cambios</button>}
                {sinNombre && <span className="muted">Falta el nombre de alguna pieza.</span>}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
