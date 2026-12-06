import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from '../../../shared/ui/Alert';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { Icon, type IconName } from '../../../shared/ui/Icon';
import { StatusChip } from '../../../shared/ui/StatusChip';
import { UploadZone } from '../../../shared/ui/UploadZone';
import { pedidosApi } from '../../comercial/pedidos/pedidosApi';
import type { PedidoAnterior } from '../../comercial/pedidos/datos';
import './reclamos.css';

/**
 * W9 Reclamos del cliente (CU-D07 · rediseño, 05/12 · decisiones AX). Tres vistas, una tarea a la vez:
 *  - Lista: lo que puede reportar (sus pedidos dentro del plazo) y sus reclamos, cada uno con lo que sigue.
 *  - Reportar: pedido → qué pasó → cuéntenos → fotos → enviar.
 *  - Detalle: la respuesta del taller primero, luego el avance (vertical, legible en el celular) y lo que envió.
 * SOLO DISEÑO: enviar no se guarda en el servidor (el módulo A19 todavía no existe). Los pedidos sí son los reales.
 */
type Estado = 'Recibido' | 'En revisión' | 'Reposición aprobada' | 'No procede' | 'Resuelto';
const TIPOS: { id: string; icono: IconName; texto: string }[] = [
  { id: 'Costura o tela', icono: 'scissors', texto: 'Costura o tela' },
  { id: 'Falta una pieza', icono: 'package', texto: 'Falta una pieza' },
  { id: 'Daño en el traslado', icono: 'truck', texto: 'Daño en el traslado' },
  { id: 'Otro', icono: 'info', texto: 'Otro' },
];

interface Reclamo {
  codigo: string; pedido: string; mueble: string; tipo: string; detalle: string; fotos: number; reportado: string; estado: Estado;
  pasos: { t: string; d: string; hecho: boolean }[];
  respuesta?: { fecha: string; motivo?: string; haremos?: string; costo?: string; recojo?: string; devolucion?: string };
}

const TONO: Record<Estado, 'info' | 'warning' | 'success' | 'danger' | 'neutral'> = {
  Recibido: 'info', 'En revisión': 'warning', 'Reposición aprobada': 'success', 'No procede': 'danger', Resuelto: 'neutral',
};
/** Qué sigue, en una línea, para la tarjeta de la lista. */
const SIGUE: Record<Estado, string> = {
  Recibido: 'El taller lo revisa con sus fotos y le responde en 1 a 2 días hábiles.',
  'En revisión': 'El taller lo está revisando.',
  'Reposición aprobada': 'Lo arreglamos sin costo: vea el día del recojo.',
  'No procede': 'Vea la respuesta del taller.',
  Resuelto: 'Reclamo cerrado.',
};

// Ejemplos para ver cómo se muestra cada respuesta del taller (solo diseño; se cargan a pedido).
const EJEMPLOS: Reclamo[] = [
  {
    codigo: 'REC-0012', pedido: 'PED-0076', mueble: 'Sofá de 3 cuerpos', tipo: 'Costura o tela', detalle: 'La costura del cojín central se abrió por el lado del cierre.', fotos: 2,
    reportado: 'sáb 24 oct', estado: 'Reposición aprobada',
    pasos: [{ t: 'Recibido', d: 'sáb 24 oct', hecho: true }, { t: 'Revisado por el taller', d: 'lun 26 oct', hecho: true }, { t: 'Recojo del cojín', d: 'mar 27 oct · 10:00–12:00', hecho: false }, { t: 'Devuelto reparado', d: 'jue 29 oct', hecho: false }],
    respuesta: { fecha: 'lun 26 oct', haremos: 'Recoser el cojín central', costo: 'Sin costo', recojo: 'mar 27 oct · 10:00–12:00', devolucion: 'jue 29 oct' },
  },
  {
    codigo: 'REC-0009', pedido: 'PED-0071', mueble: 'Sillón', tipo: 'Costura o tela', detalle: 'Hay una marca en el brazo derecho.', fotos: 1,
    reportado: 'mié 7 oct', estado: 'No procede',
    pasos: [{ t: 'Recibido', d: 'mié 7 oct', hecho: true }, { t: 'Revisado por el taller', d: 'jue 8 oct', hecho: true }],
    respuesta: { fecha: 'jue 8 oct', motivo: 'La costura está en buen estado; la marca es por roce de uso después de la entrega y no la cubre la garantía del trabajo.' },
  },
];

const hoyCorto = () => new Date().toLocaleDateString('es-US', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '').replace('.', '');

export function ReclamosPage() {
  const [params, setParams] = useSearchParams();
  const [reclamos, setReclamos] = useState<Reclamo[]>([]);
  const [pedidos, setPedidos] = useState<PedidoAnterior[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // La vista vive en la dirección: ?nuevo=PED-0004 (reportar) · ?ver=REC-0012 (detalle) · nada (lista).
  const nuevo = params.get('nuevo') ?? params.get('pedido');
  const ver = params.get('ver');
  const ir = (p: Record<string, string>) => { setParams(p); window.scrollTo({ top: 0 }); };

  useEffect(() => {
    pedidosApi.anteriores().then((ps) => setPedidos(ps.filter((p) => p.reclamo.puede))).catch(() => setPedidos([]));
  }, []);

  const enviar = (r: Reclamo) => {
    setReclamos((x) => [r, ...x]);
    setAviso(r.codigo);
    ir({ ver: r.codigo });
  };

  if (nuevo !== null && pedidos) {
    return <Reportar pedidos={pedidos} inicial={nuevo} numero={reclamos.length + 13} onCancelar={() => ir({})} onEnviar={enviar} />;
  }
  const elegido = ver ? reclamos.find((r) => r.codigo === ver) : undefined;
  if (elegido) return <Detalle r={elegido} aviso={aviso === elegido.codigo} onVolver={() => { setAviso(null); ir({}); }} />;

  return (
    <>
      <div className="whead">
        <div>
          <div className="crumb">Postventa</div>
          <h1>Reclamos</h1>
          <p className="muted rcl-sub">Si algo de un pedido entregado no quedó bien, avísenos dentro de los 7 días: lo revisamos con sus fotos.</p>
        </div>
      </div>

      <div className="rcl-col">
        {/* Lo que puede reportar: sus pedidos dentro del plazo, cada uno con su acción. */}
        <section className="stack" style={{ gap: 10 }} aria-labelledby="rcl-puede">
          <h2 id="rcl-puede" className="rcl-h2">Puede reportar</h2>
          {pedidos === null && <p className="muted" role="status">Cargando sus pedidos…</p>}
          {pedidos?.length === 0 && (
            <div className="card rcl-vacio"><Icon name="lock" size={20} /><span>No tiene pedidos dentro del plazo de 7 días desde la entrega.</span></div>
          )}
          {pedidos?.map((p) => (
            <div key={p.codigo} className="card rcl-pedido">
              <span className="rcl-foto" aria-hidden="true">{p.fotoDespues ? <img src={p.fotoDespues} alt="" /> : <Icon name="sofa" size={22} />}</span>
              <div className="rcl-pedido-tx">
                <b>{p.titulo}</b>
                <span className="muted">{p.codigo} · entregado {p.entregado}</span>
                <span className={`rcl-plazo ${p.reclamo.tono}`}><Icon name="clock" size={14} />{p.reclamo.corto.replace('Puede reportar un problema ', 'Hasta ').replace('hasta el ', '')}</span>
              </div>
              <button type="button" className="gw-btn gw-btn-secondary gw-btn-sm" onClick={() => ir({ nuevo: p.codigo })}>Reportar un problema</button>
            </div>
          ))}
        </section>

        {/* Sus reclamos: cada tarjeta dice en qué va y qué sigue. */}
        <section className="stack" style={{ gap: 10 }} aria-labelledby="rcl-mios">
          <h2 id="rcl-mios" className="rcl-h2">Sus reclamos</h2>
          {reclamos.length === 0 ? (
            <EmptyState icon="check" title="No tiene reclamos">
              Cuando reporte un problema, aquí verá en qué va y la respuesta del taller.{' '}
              <button type="button" className="rcl-enlace" onClick={() => setReclamos(EJEMPLOS)}>Ver un ejemplo</button>
            </EmptyState>
          ) : reclamos.map((r) => (
            <button key={r.codigo} type="button" className="card rcl-item" onClick={() => ir({ ver: r.codigo })}>
              <span className="rcl-item-cab"><span className="ov">{r.codigo} · {r.pedido}</span><StatusChip status={r.estado} tone={TONO[r.estado]} /></span>
              <b className="rcl-item-tit">{r.tipo} · {r.mueble}</b>
              <span className="muted rcl-item-sig">{SIGUE[r.estado]}</span>
              <span className="rcl-item-ver">Ver reclamo <Icon name="chevron-right" size={16} /></span>
            </button>
          ))}
        </section>
      </div>
    </>
  );
}

/** Reportar: una sola columna, en el orden en que se piensa (qué pedido, qué pasó, cuéntenos, fotos). */
function Reportar({ pedidos, inicial, numero, onCancelar, onEnviar }: {
  pedidos: PedidoAnterior[]; inicial: string; numero: number; onCancelar(): void; onEnviar(r: Reclamo): void;
}) {
  const [pedido, setPedido] = useState(pedidos.some((p) => p.codigo === inicial) ? inicial : pedidos[0]?.codigo ?? '');
  const [tipo, setTipo] = useState<string | null>(null);
  const [detalle, setDetalle] = useState('');
  const [fotos, setFotos] = useState<File[]>([]);
  const [intento, setIntento] = useState(false);
  const p = pedidos.find((x) => x.codigo === pedido);
  const faltan = [!pedido && 'el pedido', !tipo && 'qué pasó', detalle.trim().length < 10 && 'contarnos qué pasó'].filter(Boolean) as string[];

  const enviar = () => {
    setIntento(true);
    if (faltan.length || !p || !tipo) return;
    const hoy = hoyCorto();
    onEnviar({
      codigo: `REC-${String(numero).padStart(4, '0')}`, pedido: p.codigo, mueble: p.titulo, tipo, detalle: detalle.trim(), fotos: fotos.length,
      reportado: hoy, estado: 'Recibido',
      pasos: [{ t: 'Recibido', d: hoy, hecho: true }, { t: 'Revisado por el taller', d: 'en 1 a 2 días hábiles', hecho: false }],
    });
  };

  return (
    <>
      <div className="whead">
        <div>
          <button type="button" className="rcl-volver" onClick={onCancelar}><Icon name="arrow-left" size={18} />Reclamos</button>
          <h1>Reportar un problema</h1>
        </div>
      </div>
      <div className="rcl-col">
        {pedidos.length === 0 ? (
          <div className="card rcl-vacio"><Icon name="lock" size={20} /><span>No tiene pedidos dentro del plazo de 7 días desde la entrega.</span></div>
        ) : (
          <div className="card stack rcl-form">
            <div className="rcl-paso" role="group" aria-labelledby="rcl-p1">
              <h3 id="rcl-p1" className="rcl-leg"><span className="rcl-n">1</span>¿Qué pedido?</h3>
              <div className="rcl-opciones">
                {pedidos.map((x) => (
                  <label key={x.codigo} className={`rcl-opcion${pedido === x.codigo ? ' on' : ''}`}>
                    <input type="radio" name="rcl-pedido" value={x.codigo} checked={pedido === x.codigo} onChange={() => setPedido(x.codigo)} />
                    <span className="rcl-foto" aria-hidden="true">{x.fotoDespues ? <img src={x.fotoDespues} alt="" /> : <Icon name="sofa" size={20} />}</span>
                    <span className="rcl-opcion-tx"><b>{x.titulo}</b><small>{x.codigo} · entregado {x.entregado}</small></span>
                  </label>
                ))}
              </div>
              {p && <span className={`rcl-plazo ${p.reclamo.tono}`}><Icon name="clock" size={14} />{p.reclamo.corto}</span>}
            </div>

            <div className="rcl-paso" role="group" aria-labelledby="rcl-p2">
              <h3 id="rcl-p2" className="rcl-leg"><span className="rcl-n">2</span>¿Qué pasó?</h3>
              <div className="rcl-tipos">
                {TIPOS.map((t) => (
                  <button key={t.id} type="button" className={tipo === t.id ? 'on' : ''} aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)}>
                    <Icon name={t.icono} size={20} />{t.texto}
                  </button>
                ))}
              </div>
              {intento && !tipo && <p className="gw-field-error" role="alert">Elija qué pasó.</p>}
            </div>

            <div className="rcl-paso" role="group" aria-labelledby="rcl-p3">
              <h3 id="rcl-p3" className="rcl-leg"><span className="rcl-n">3</span>Cuéntenos</h3>
              <textarea className="gw-input gw-textarea" rows={4} maxLength={500} value={detalle} aria-label="Cuéntenos qué pasó"
                placeholder="¿Qué pasó y en qué parte del mueble? Ej.: se abrió la costura del cojín central." onChange={(e) => setDetalle(e.target.value)} />
              <small className="muted rcl-cuenta">{detalle.length}/500</small>
              {intento && detalle.trim().length < 10 && <p className="gw-field-error" role="alert">Cuéntenos qué pasó (al menos 10 caracteres).</p>}
            </div>

            <div className="rcl-paso" role="group" aria-labelledby="rcl-p4">
              <h3 id="rcl-p4" className="rcl-leg"><span className="rcl-n">4</span>Fotos <small className="muted">(recomendado)</small></h3>
              <UploadZone title="Tome fotos del problema" hint="Con fotos lo resolvemos más rápido · JPG o PNG" accept="image/*" files={fotos} onChange={setFotos} />
            </div>

            <div className="rcl-acciones">
              <button type="button" className="gw-btn gw-btn-ghost" onClick={onCancelar}>Cancelar</button>
              <button type="button" className="gw-btn gw-btn-primary" onClick={enviar}>Enviar reclamo</button>
            </div>
            {intento && faltan.length > 0 && <p className="gw-field-error" role="alert" style={{ margin: 0 }}>Falta: {faltan.join(', ')}.</p>}
          </div>
        )}
      </div>
    </>
  );
}

/** Detalle: lo que más le importa al cliente (la respuesta) va primero; luego el avance y lo que envió. */
function Detalle({ r, aviso, onVolver }: { r: Reclamo; aviso: boolean; onVolver(): void }) {
  return (
    <>
      <div className="whead">
        <div>
          <button type="button" className="rcl-volver" onClick={onVolver}><Icon name="arrow-left" size={18} />Reclamos</button>
          <div className="crumb">{r.codigo} · {r.pedido} · {r.mueble}</div>
          <h1>{r.tipo}</h1>
        </div>
        <StatusChip status={r.estado} tone={TONO[r.estado]} size="lg" />
      </div>
      <div className="rcl-col">
        {aviso && <Alert tone="success" title={`Reclamo ${r.codigo} enviado`}>Le respondemos aquí y por correo. (Diseño: todavía no se guarda en el sistema.)</Alert>}

        {r.respuesta?.haremos && (
          <section className="card rcl-resp ok" aria-labelledby="rcl-resp">
            <h2 id="rcl-resp" className="rcl-h2"><Icon name="check" size={20} />Lo arreglamos</h2>
            <dl className="rcl-kv">
              <div><dt>Qué haremos</dt><dd>{r.respuesta.haremos}</dd></div>
              <div><dt>Costo para usted</dt><dd>{r.respuesta.costo}</dd></div>
              {r.respuesta.recojo && <div><dt>Pasamos a recoger</dt><dd>{r.respuesta.recojo}</dd></div>}
              {r.respuesta.devolucion && <div><dt>Se lo devolvemos</dt><dd>{r.respuesta.devolucion}</dd></div>}
            </dl>
          </section>
        )}
        {r.respuesta?.motivo && (
          <section className="card rcl-resp no" aria-labelledby="rcl-resp">
            <h2 id="rcl-resp" className="rcl-h2"><Icon name="info" size={20} />Respuesta del taller</h2>
            <p>{r.respuesta.motivo}</p>
            <small className="muted">Revisado por el Administrador el {r.respuesta.fecha}, con las fotos que envió.</small>
          </section>
        )}
        {!r.respuesta && (
          <section className="card rcl-resp espera">
            <Icon name="clock" size={20} />
            <span><b>Lo estamos revisando.</b> Le respondemos en 1 a 2 días hábiles, aquí y por correo.</span>
          </section>
        )}

        <section className="card" aria-labelledby="rcl-avance">
          <h2 id="rcl-avance" className="rcl-h2">En qué va</h2>
          <ol className="rcl-linea">
            {r.pasos.map((x) => (
              <li key={x.t} className={x.hecho ? 'hecho' : undefined}>
                <span className="punto" aria-hidden="true">{x.hecho && <Icon name="check" size={12} strokeWidth={3} />}</span>
                <span className="tx"><b>{x.t}</b><small>{x.d}</small></span>
              </li>
            ))}
          </ol>
        </section>

        <section className="card stack" style={{ gap: 6 }} aria-labelledby="rcl-envio">
          <h2 id="rcl-envio" className="rcl-h2">Lo que nos envió</h2>
          <p style={{ margin: 0, fontSize: 15, lineHeight: '22px' }}>{r.detalle}</p>
          <small className="muted">Reportado el {r.reportado} · {r.fotos === 0 ? 'sin fotos' : `${r.fotos} ${r.fotos === 1 ? 'foto' : 'fotos'}`}</small>
        </section>
      </div>
    </>
  );
}
