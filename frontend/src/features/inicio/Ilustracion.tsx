import { useId } from 'react';

export type Mueble = 'sofa' | 'sillon' | 'silla';

/** Tela gastada del «antes»: el mismo tono apagado para todos los muebles. */
const GASTADA = '#8C7F70';
const MADERA = '#8A6440';

/**
 * Dibujo de referencia (no es la foto de un cliente): el mismo mueble gastado («antes») o retapizado («después»).
 * Es decorativo: el texto alternativo lo pone la tarjeta que lo contiene.
 */
export function Ilustracion({ mueble, estado, tela }: { mueble: Mueble; estado: 'antes' | 'despues'; tela: string }) {
  const id = useId().replace(/:/g, '');
  const antes = estado === 'antes';
  const color = antes ? GASTADA : tela;
  const relleno = `url(#t${id})`;

  return (
    <svg viewBox="0 0 200 140" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
      <defs>
        {/* Tejido: líneas diagonales muy suaves sobre el color de la tela. */}
        <pattern id={`t${id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill={color} />
          <line x1="0" y1="0" x2="0" y2="6" stroke="#FFFFFF" strokeOpacity={antes ? 0.05 : 0.12} strokeWidth="2" />
        </pattern>
      </defs>
      <ellipse cx="100" cy="129" rx={mueble === 'silla' ? 42 : 86} ry="5" fill="#000000" opacity=".18" />
      {mueble === 'sofa' && <Sofa relleno={relleno} antes={antes} />}
      {mueble === 'sillon' && <Sillon relleno={relleno} antes={antes} />}
      {mueble === 'silla' && <Silla relleno={relleno} antes={antes} />}
    </svg>
  );
}

/** Marcas del desgaste: manchas, una rotura con la espuma a la vista. */
function Mancha({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return <ellipse cx={cx} cy={cy} rx={r} ry={r * 0.7} fill="#4A4038" opacity=".28" />;
}
function Rotura({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <path d={`M${x} ${y} l4 -3 l3 4 l4 -4 l3 3`} fill="#E8D48A" stroke="#3B342D" strokeWidth="1.2" strokeLinejoin="round" />
    </g>
  );
}
/** Ribete del «después»: costura fina sobre los cojines. */
function Ribete({ d }: { d: string }) {
  return <path d={d} stroke="#FFFFFF" strokeOpacity=".35" strokeWidth="1.2" strokeDasharray="3 3" fill="none" strokeLinecap="round" />;
}

function Sofa({ relleno, antes }: { relleno: string; antes: boolean }) {
  return (
    <g>
      <rect x="30" y="32" width="140" height="52" rx="14" fill={relleno} />
      <rect x="14" y="60" width="32" height="56" rx="12" fill={relleno} />
      <rect x="154" y="60" width="32" height="56" rx="12" fill={relleno} />
      {/* Cojines: en el «antes» el del medio está hundido. */}
      <rect x="44" y="78" width="38" height="30" rx="8" fill={relleno} stroke="#00000026" />
      <rect x="81" y={antes ? 86 : 78} width="38" height={antes ? 22 : 30} rx="8" fill={relleno} stroke="#00000026" />
      <rect x="118" y="78" width="38" height="30" rx="8" fill={relleno} stroke="#00000026" />
      <rect x="40" y="106" width="120" height="12" rx="6" fill={relleno} />
      <rect x="44" y="116" width="6" height="11" rx="2" fill={MADERA} />
      <rect x="150" y="116" width="6" height="11" rx="2" fill={MADERA} />
      {antes ? (
        <>
          <Mancha cx={66} cy={52} r={9} /><Mancha cx={132} cy={90} r={6} />
          <Rotura x={20} y={78} /><Rotura x={92} y={94} />
        </>
      ) : (
        <Ribete d="M48 84 h30 M85 84 h30 M122 84 h30 M36 40 h128" />
      )}
    </g>
  );
}

function Sillon({ relleno, antes }: { relleno: string; antes: boolean }) {
  return (
    <g>
      <rect x="58" y="20" width="84" height="66" rx="20" fill={relleno} />
      <rect x="42" y="60" width="28" height="56" rx="11" fill={relleno} />
      <rect x="130" y="60" width="28" height="56" rx="11" fill={relleno} />
      <rect x="66" y={antes ? 86 : 80} width="68" height={antes ? 22 : 28} rx="9" fill={relleno} stroke="#00000026" />
      <rect x="62" y="106" width="76" height="11" rx="5" fill={relleno} />
      <rect x="66" y="115" width="6" height="12" rx="2" fill={MADERA} />
      <rect x="128" y="115" width="6" height="12" rx="2" fill={MADERA} />
      {antes ? (
        <>
          <Mancha cx={88} cy={44} r={8} /><Mancha cx={146} cy={80} r={5} />
          <Rotura x={48} y={74} /><Rotura x={104} y={94} />
        </>
      ) : (
        <>
          {/* Capitoneado: botones en el respaldo. */}
          {[[80, 40], [100, 40], [120, 40], [90, 58], [110, 58]].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2" fill="#00000040" />
          ))}
          <Ribete d="M70 86 h60" />
        </>
      )}
    </g>
  );
}

function Silla({ relleno, antes }: { relleno: string; antes: boolean }) {
  return (
    <g>
      {/* Estructura de madera. */}
      <rect x="72" y="14" width="6" height="80" rx="2" fill={MADERA} />
      <rect x="122" y="14" width="6" height="80" rx="2" fill={MADERA} />
      <rect x="72" y="92" width="6" height="35" rx="2" fill={MADERA} />
      <rect x="122" y="92" width="6" height="35" rx="2" fill={MADERA} />
      <rect x="76" y="108" width="48" height="4" rx="2" fill={MADERA} />
      {/* Respaldo y asiento tapizados. */}
      <rect x="78" y="20" width="44" height="46" rx="8" fill={relleno} />
      <rect x="66" y={antes ? 82 : 78} width="68" height={antes ? 14 : 18} rx="6" fill={relleno} stroke="#00000026" />
      {antes ? (
        <><Mancha cx={96} cy={38} r={7} /><Rotura x={88} y={88} /></>
      ) : (
        <Ribete d="M82 26 h36 M70 84 h60" />
      )}
    </g>
  );
}
