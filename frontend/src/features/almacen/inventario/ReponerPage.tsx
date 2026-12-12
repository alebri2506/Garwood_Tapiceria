import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../shared/api/http';
import { Alert } from '../../../shared/ui/Alert';
import { Ayuda } from '../../../shared/ui/Ayuda';
import { Icon } from '../../../shared/ui/Icon';
import { Aviso, CabeceraInventario, Pasos, cantidad, diaCorto, dinero, enUnidadTela } from './comunes';
import { inventarioApi, type Reponer } from './inventarioApi';

// A8 Reponer (CU-A02, A03, A04): qué encargar, qué pedir y qué llegó. GARWEB no le escribe al proveedor:
// el Administrador pide por teléfono o WhatsApp como siempre y aquí solo lo marca.

export function ReponerPage() {
  const [datos, setDatos] = useState<Reponer | null>(null);
  const [cantidades, setCantidades] = useState<Record<number, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ t: string; b: string } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const cargar = useCallback(() => inventarioApi.reponer().then((r) => {
    setDatos(r);
    // RG-01: se conserva lo que el Administrador ya ajustó en las líneas que siguen en la lista (al marcar un proveedor
    // como pedido, los demás no vuelven a la sugerida). Solo las líneas nuevas parten de la cantidad sugerida.
    setCantidades((antes) => Object.fromEntries(r.porProveedor.flatMap((p) => p.lineas.map((l) => [l.materialId, antes[l.materialId] ?? l.sugerido]))));
  }).catch((e) => setError(e instanceof ApiError ? e.message : 'No pudimos cargar la lista de reposición.')), []);
  useEffect(() => { cargar(); }, [cargar]);

  const accion = async (clave: string, fn: () => Promise<{ t: string; b: string }>) => {
    setOcupado(clave);
    setError(null);
    try {
      setAviso(await fn());
      await cargar();
    } catch (e) {
      // 409: alguien ya lo registró (otra pestaña u otra persona). Se actualiza la lista para no mostrar algo viejo.
      if (e instanceof ApiError && e.status === 409) {
        await cargar();
        setAviso({ t: 'Ya estaba registrado', b: `${e.message} Actualizamos la lista.` });
      } else {
        setError(e instanceof ApiError ? e.message : 'No se pudo completar. Intente de nuevo.');
      }
    } finally {
      setOcupado(null);
    }
  };

  const u = enUnidadTela(datos?.unidadTelas ?? 'yd');
  const porReponer = datos?.porProveedor.reduce((t, p) => t + p.lineas.length, 0);
  // Por llegar: UNA tarjeta por compra (una OC puede traer la tela de varios pedidos). «Llegó» recibe la compra entera.
  const compras = Object.values((datos?.porLlegar ?? []).reduce<Record<number, NonNullable<typeof datos>['porLlegar']>>((acc, w) => { (acc[w.compraId] ??= []).push(w); return acc; }, {}));

  return (
    <div className="iv iv-reponer">
      <CabeceraInventario seccion="Reponer" porReponer={porReponer} />
      {aviso && <Aviso titulo={aviso.t} onClose={() => setAviso(null)}> {aviso.b}</Aviso>}
      {error && <Alert tone="danger" title="No se pudo completar" compact>{error}</Alert>}
      {!datos && !error && <p className="muted" role="status">Cargando…</p>}

      {datos && (
        <>
          <div className="sh">
            <span className="row" style={{ gap: 4, alignItems: 'center' }}>
              <h2>Telas para encargar <em>{datos.telasParaEncargar.length}</em></h2>
              <Ayuda tema="Telas para encargar">La tela se elige en el <b>libro de muestras</b> del proveedor (modelo y color) y se encarga recién cuando el cliente paga el adelanto. Al llegar queda asignada a su pedido, no entra al stock; si sobra, es del cliente.</Ayuda>
            </span>
            <p>Bajo pedido · no hay stock de telas</p></div>
          <section className="pv">
            {datos.telasParaEncargar.map((t) => (
              <div key={t.materialId} className="ln tl3">
                <div className="nm3">
                  <b>Tela {t.nombre}{t.modelo ? ` · ${t.modelo}` : ''}</b>
                  <small>{t.pedidos.map((p) => `${p.codigo} (${u.cantidad(p.cantidad)} ${u.abrev})`).join(' + ')}</small>
                </div>
                <div className="nm3"><b>{u.cantidad(t.cantidad)} {u.abrev}</b><small>lo cotizado · {dinero(u.precio(t.precio))} por {u.abrev}</small></div>
                <div className="sub"><b>{dinero(t.subtotal)}</b><small>{t.proveedor ? `${t.proveedor.nombre} · ${t.proveedor.tarda}` : 'Sin proveedor'}</small></div>
                <div className="bt2">
                  <button type="button" className="gw-btn gw-btn-primary gw-btn-sm" disabled={ocupado === `tela-${t.materialId}`}
                    onClick={() => accion(`tela-${t.materialId}`, async () => { const r = await inventarioApi.encargarTela(t.materialId); return { t: `Tela encargada · ${t.nombre}`, b: `Orden ${r.codigo} · ya figura en Por llegar. Cuando reciba la tela, pulse Llegó y se asignará a sus pedidos.` }; })}>
                    Marcar como encargada
                  </button>
                </div>
              </div>
            ))}
            {datos.telasParaEncargar.length === 0 && <p className="vacio">No hay telas por encargar.</p>}
          </section>

          <div className="sh">
            <span className="row" style={{ gap: 4, alignItems: 'center' }}>
              <h2>Materiales de stock por reponer <em>{datos.porProveedor.length} {datos.porProveedor.length === 1 ? 'proveedor' : 'proveedores'}</em></h2>
              <Ayuda tema="Cantidad sugerida">Cantidad sugerida = consumo de {datos.semanas} {datos.semanas === 1 ? 'semana' : 'semanas'} − disponible − lo que ya viene (nunca menos de lo que falta para el mínimo). Las semanas se cambian en Parámetros.</Ayuda>
            </span>
            <p>Revise la cantidad sugerida, pida al proveedor como siempre y márquelo como pedido</p>
          </div>
          {datos.sinProveedor.length > 0 && <Alert tone="warning" title="Materiales sin proveedor" compact>{datos.sinProveedor.join(', ')}: asígneles un proveedor en Stock para poder pedirlos.</Alert>}
          {datos.porProveedor.map((p) => {
            const total = p.lineas.reduce((s, l) => s + (cantidades[l.materialId] ?? 0) * l.precio, 0);
            const lineas = p.lineas.map((l) => ({ materialId: l.materialId, cantidad: cantidades[l.materialId] ?? 0 })).filter((l) => l.cantidad > 0);
            return (
              <section key={p.id} className="pv">
                <div className="pvh"><div><b>{p.nombre}</b><small>{p.canal} {p.contacto} · tarda {p.tarda}</small></div><div className="tot"><small>Costo estimado</small><b>{dinero(total)}</b></div></div>
                {p.lineas.map((l) => (
                  <div key={l.materialId} className="ln">
                    <div className="nm3"><b>{l.nombre}</b><span className={l.urgente ? 'tag bad' : 'tag warn'} style={{ alignSelf: 'flex-start' }}>{l.razon}</span><small>{l.calculo}</small></div>
                    <Pasos valor={cantidades[l.materialId] ?? 0} unidad={l.unidad} etiqueta={l.nombre} onChange={(n) => setCantidades((c) => ({ ...c, [l.materialId]: n }))} />
                    <div className="sub"><b>{dinero((cantidades[l.materialId] ?? 0) * l.precio)}</b><small>× {dinero(l.precio)}</small></div>
                  </div>
                ))}
                <div className="pvf">
                  <span className="hint">Se pide por {p.canal}</span>
                  <button type="button" className="gw-btn gw-btn-primary gw-btn-sm" disabled={!lineas.length || ocupado === `prov-${p.id}`}
                    onClick={() => accion(`prov-${p.id}`, async () => { const r = await inventarioApi.marcarPedido(p.id, lineas); return { t: `Marcado como pedido · ${p.nombre}`, b: `Orden ${r.codigo} · ya figura en Por llegar. Cuando reciba el material, pulse Llegó y se sumará al stock.` }; })}>
                    Marcar como pedido
                  </button>
                </div>
              </section>
            );
          })}
          {datos.porProveedor.length === 0 && <section className="pv"><p className="vacio"><Icon name="check" size={16} /> Nada por reponer: todo está sobre el mínimo o ya viene en camino.</p></section>}

          <div className="sh"><h2>Por llegar <em>{compras.length}</em></h2><p>Una compra por tarjeta. Cuando llegue, pulse Llegó: los materiales suman al stock y la tela queda en sus pedidos</p></div>
          <div className="pl2">
            {compras.map((lineas) => {
              const w = lineas[0]!;
              // Lo mismo de la compra junto: cada material con su cantidad total y, si es tela, para qué pedidos va.
              const materiales = Object.values(lineas.reduce<Record<string, { nombre: string; cantidad: number; unidad: string; esTela: boolean; pedidos: string[] }>>((acc, l) => {
                const m = (acc[l.nombre] ??= { nombre: l.nombre, cantidad: 0, unidad: l.unidad, esTela: l.esTela, pedidos: [] });
                m.cantidad += l.cantidad;
                const ped = /PED-\d+/.exec(l.para)?.[0];
                if (ped) m.pedidos.push(ped);
                return acc;
              }, {}));
              const uno = materiales.length === 1 ? materiales[0]! : null;
              const qty = (m: (typeof materiales)[number]) => (m.esTela ? `${u.cantidad(m.cantidad)} ${u.abrev}` : cantidad(m.cantidad, m.unidad));
              return (
              <div key={w.compraId} className="pr2">
                <div className="nm3">
                  <b>{uno ? uno.nombre : `${materiales.length} materiales`}</b>
                  <small>{w.proveedor} · {w.codigo} · pedido {diaCorto(w.pedidoEl)}</small>
                  {uno
                    ? <small>{uno.esTela ? `Para ${uno.pedidos.join(', ')} · no entra al stock` : 'Reposición del stock'}</small>
                    : <small>{materiales.map((m) => `${m.nombre} (${qty(m)})`).join(' · ')}</small>}
                </div>
                <span className="qy">{uno ? qty(uno) : ''}</span>
                <div className="wh">
                  {/* Sin fecha estimada (el proveedor tarda un rango): cuántos días lleva pedido y, de referencia, cuánto suele tardar. */}
                  <b>{w.diasPedido === 0 ? 'Pedido hoy' : `Pedido hace ${w.diasPedido} ${w.diasPedido === 1 ? 'día' : 'días'}`}</b>
                  <span className={w.demorado ? 'tag warn' : 'tag'} style={{ alignSelf: 'flex-start' }}>
                    {w.demorado ? `Pasó lo que suele tardar (${w.tarda}): llame al proveedor` : `Suele tardar ${w.tarda}`}
                  </span>
                </div>
                <div className="bt">
                  <button type="button" className="gw-btn gw-btn-primary gw-btn-sm" disabled={ocupado === `compra-${w.compraId}`}
                    onClick={() => accion(`compra-${w.compraId}`, async () => { const r = await inventarioApi.llego(w.compraId); return { t: `${r.codigo} recibida`, b: `${r.efectos.join(' · ')}. Si llegó menos, corríjalo en Movimientos › Corregir stock.` }; })}>
                    Llegó
                  </button>
                </div>
              </div>
              );
            })}
            {compras.length === 0 && <div className="pr2"><span className="muted">No hay compras en camino.</span></div>}
          </div>
          <p className="why">Llegó recibe toda la compra. Si llegó incompleta, corríjalo en <b>Movimientos › Corregir stock › Sale › Llegó menos de lo pedido</b>.</p>
        </>
      )}
    </div>
  );
}
