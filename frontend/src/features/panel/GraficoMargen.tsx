import { useId } from 'react';
import type { Serie } from './vista';

const dolares = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

// Área del trazado en el viewBox 0–100 (como en el prototipo).
const X0 = 2, X1 = 98, ARRIBA = 4, ABAJO = 98;

/** Curva suave (Catmull-Rom → Bézier) entre los puntos [desde, hasta]. */
function curva(P: { px: number; py: number }[], desde: number, hasta: number) {
  const n = P.length;
  const limitar = (y: number) => Math.min(ABAJO, Math.max(ARRIBA - 2, y));
  let d = `M${P[desde]!.px.toFixed(2)} ${P[desde]!.py.toFixed(2)}`;
  for (let i = desde; i < hasta; i++) {
    const a = P[i]!, b = P[i + 1]!, pa = P[Math.max(0, i - 1)]!, pb = P[Math.min(n - 1, i + 2)]!;
    const t = 1 / 6;
    d += ` C${(a.px + (b.px - pa.px) * t).toFixed(2)} ${limitar(a.py + (b.py - pa.py) * t).toFixed(2)}`
      + ` ${(b.px - (pb.px - a.px) * t).toFixed(2)} ${limitar(b.py - (pb.py - a.py) * t).toFixed(2)}`
      + ` ${b.px.toFixed(2)} ${b.py.toFixed(2)}`;
  }
  return d;
}

/** Margen bruto día a día o de los últimos 12 meses, con el pico marcado y el detalle al pasar el mouse. */
export function GraficoMargen({ serie, titulo }: { serie: Serie; titulo: string }) {
  // Un id propio por gráfico: con uno fijo, dos gráficos en la misma página compartirían (y pisarían) el degradado.
  const relleno = `gw-margen-${useId().replace(/:/g, '')}`;
  const { puntos, lo, hi, proyeccion } = serie;
  const n = puntos.length;
  // Todo en $0 (todavía no hay pedidos cerrados): una raya plana no dice nada; se explica con texto.
  if (puntos.every((p) => p.v === 0)) {
    return (
      <div className="p-chart">
        <h3>{titulo}</h3>
        <p className="muted">Todavía no hay pedidos cerrados en este periodo. El gráfico aparece con el primero.</p>
      </div>
    );
  }
  // Una curva necesita al menos dos puntos (el 1.° del mes, el día a día tiene uno solo).
  if (n < 2) {
    return (
      <div className="p-chart">
        <h3>{titulo}</h3>
        <p className="muted">El gráfico aparece desde el segundo día del mes. Hoy: {dolares(puntos[0]?.v ?? 0)}.</p>
      </div>
    );
  }
  const P = puntos.map((p, i) => ({ ...p, px: X0 + ((X1 - X0) * i) / (n - 1), py: ABAJO - ((p.v - lo) / (hi - lo)) * (ABAJO - ARRIBA) }));
  const ultimo = proyeccion ? n - 2 : n - 1;
  const linea = curva(P, 0, ultimo);
  const area = `${linea} L${P[ultimo]!.px.toFixed(2)} ${ABAJO} L${P[0]!.px.toFixed(2)} ${ABAJO} Z`;
  const paso = (X1 - X0) / (n - 1);
  const pico = P.slice(0, ultimo + 1).reduce((m, p) => (p.v > m.v ? p : m));
  const total = P.slice(0, ultimo + 1).reduce((s, p) => s + p.v, 0);
  const descripcion = proyeccion
    ? `${titulo}: pico en ${pico.t} con ${dolares(pico.v)}, el mes en curso proyectado en ${dolares(P[n - 1]!.v)}`
    : `${titulo}: suma ${dolares(total)}, pico el ${pico.t} con ${dolares(pico.v)}`;

  return (
    <div className="p-chart">
      <h3>{titulo}</h3>
      <div className="p-plot" role="img" aria-label={descripcion}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={relleno} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" style={{ stopColor: 'var(--primary)' }} stopOpacity=".14" />
              <stop offset="1" style={{ stopColor: 'var(--primary)' }} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${relleno})`} />
          <path d={linea} fill="none" style={{ stroke: 'var(--primary)' }} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {proyeccion && (
            <path d={curva(P, n - 2, n - 1)} fill="none" style={{ stroke: 'var(--primary)' }} strokeWidth="2.5" strokeDasharray="5 6" strokeLinecap="round" opacity=".55" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        <span className="peak" style={{ left: `${pico.px}%`, top: `${pico.py}%` }} aria-hidden="true" />
        <span className="pk" style={{ left: `${pico.px}%`, top: `${pico.py}%` }} aria-hidden="true">{dolares(pico.v)}</span>
        {P.map((p) => (
          <div key={p.t} className="hit" style={{ left: `${p.px - paso / 2}%`, width: `${paso}%` }} tabIndex={0} role="img" aria-label={`${p.t}: ${dolares(p.v)}, ${p.n}`}>
            <span className="guide" />
            <span className="pt" style={{ top: `calc(${p.py}% + 30px)` }} />
            <span className={p.px > 85 ? 'tip r' : p.px < 15 ? 'tip l' : 'tip'} style={{ top: `calc(${p.py}% + 30px)` }}>
              <b>{dolares(p.v)}</b>{p.t}<br />{p.n}
            </span>
          </div>
        ))}
      </div>
      <div className="p-xl" aria-hidden="true">
        {P.map((p, i) => <span key={p.t} className={i === n - 1 ? 'now' : undefined} style={{ left: `${p.px}%` }}>{p.x}</span>)}
      </div>
      {/* La definición del margen está en la ayuda del título; aquí solo la nota de esta serie. */}
      <p className="p-cap">{serie.nota}</p>
    </div>
  );
}
