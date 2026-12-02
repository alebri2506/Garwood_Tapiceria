// A16 Plantillas (CU-C06): crea las plantillas que faltan (tipo de mueble × servicio), con el mismo criterio que las 7 del
// diseño (seed-plantillas.ts): las mismas actividades, máquinas y materiales, escalados según el tamaño del mueble.
//  - Usa crearPlantilla de la app: pasa sus validaciones y queda en la bitácora a nombre del Administrador.
//  - Solo crea las combinaciones SIN plantilla activa: se puede correr varias veces y no toca las existentes.
//  - DATOS PROVISIONALES para la demo: horas y cantidades por confirmar con el dueño (se corrigen en A16 › Editar).
//
// Uso:  npx tsx prisma/completar-plantillas.ts            → crea las que faltan
//       npx tsx prisma/completar-plantillas.ts --probar   → solo muestra qué crearía
import { prisma } from '../src/shared/infrastructure/prisma.js';
import { crearPlantilla } from '../src/modules/comercial/application/plantillas.js';
import type { ActividadEntrada } from '../src/modules/comercial/domain/plantillas.js';

const PROBAR = process.argv.includes('--probar');
const SERVICIOS = ['retapizado', 'retapizado_espuma', 'espuma', 'estructura', 'fabricacion'] as const;

/**
 * Tamaño de cada mueble respecto del sofá de 3 cuerpos (k = 1) y lo que lleva:
 *  - espuma: planchas de espuma HD 2" para cambiarla;
 *  - cojines: lleva fundas o cojines cosidos (con hilo y cierres); si no, el tapiz va engrapado a la base;
 *  - cierres: cierres por funda.
 */
const PERFIL: Record<string, { k: number; espuma: number; cojines: boolean; cierres: number; extra?: [string, number] }> = {
  s2: { k: 0.8, espuma: 5, cojines: true, cierres: 2 },
  s3: { k: 1, espuma: 6, cojines: true, cierres: 3 },
  sL: { k: 1.5, espuma: 9, cojines: true, cierres: 5 },
  sc: { k: 1.1, espuma: 6, cojines: true, cierres: 3, extra: ['Revisar y ajustar el mecanismo de la cama', 0.5] },
  ar: { k: 0.5, espuma: 3, cojines: true, cierres: 1 },
  ch: { k: 0.15, espuma: 0.25, cojines: false, cierres: 0 },
  hb: { k: 0.4, espuma: 1, cojines: false, cierres: 0 },
  bed: { k: 0.8, espuma: 2, cojines: false, cierres: 0 },
  ot: { k: 0.3, espuma: 1, cojines: true, cierres: 0 },
  bn: { k: 0.35, espuma: 1, cojines: false, cierres: 0 },
  bq: { k: 0.6, espuma: 3, cojines: false, cierres: 0 },
  wn: { k: 0.2, espuma: 1, cojines: true, cierres: 1 },
};

// Horas al cuarto de hora (mínimo 0.25); materiales con 2 decimales (mínimo 0.05).
const h = (n: number) => Math.max(0.25, Math.round(n * 4) / 4);
const q = (n: number) => Math.max(0.05, Math.round(n * 100) / 100);

async function main() {
  const admin = await prisma.usuario.findUnique({ where: { nombreUsuario: 'admin' } });
  if (!admin) throw new Error('No existe el usuario admin.');
  const tipos = await prisma.tipoMueble.findMany({ where: { activo: true }, orderBy: { orden: 'asc' } });
  const maq = Object.fromEntries((await prisma.maquina.findMany({ where: { activo: true } })).map((m) => [m.nombre, m.id]));
  const mat = Object.fromEntries((await prisma.material.findMany({ where: { activo: true } })).map((m) => [m.codigo, m.id]));
  const con = await prisma.plantilla.findMany({ where: { activa: true }, select: { tipoMuebleId: true, servicio: true } });
  const yaTiene = (tipoId: number, s: string) => con.some((p) => p.tipoMuebleId === tipoId && p.servicio === s);

  const MAQ = (nombre: string) => { const id = maq[nombre]; if (!id) throw new Error(`Falta la máquina «${nombre}».`); return id; };
  const MAT = (codigo: string, cantidad: number) => { const id = mat[codigo]; if (!id) throw new Error(`Falta el material ${codigo}.`); return { materialId: id, cantidad: q(cantidad) }; };
  const act = (nombre: string, horas: number, maquina: string | null = null, horasMaq = 0, materiales: { materialId: number; cantidad: number }[] = []): ActividadEntrada =>
    ({ nombre, horasPersona: h(horas), maquinaId: maquina ? MAQ(maquina) : null, horasMaquina: maquina ? h(horasMaq) : 0, materiales });

  // Materiales de stock (códigos del inventario de ejemplo).
  const espuma2 = 'MAT-0001', espuma4 = 'MAT-0002', guata = 'MAT-0005', hilo = 'MAT-0006', cierre = 'MAT-0007', grapas = 'MAT-0008', pegContacto = 'MAT-0010', pegMadera = 'MAT-0011';

  const coser = (k: number, p: (typeof PERFIL)[string], nombre = 'Coser fundas y cojines') =>
    act(nombre, 4 * k, 'Máquina de coser industrial', 4 * k, [MAT(hilo, Math.max(0.5, 2 * k)), ...(p.cierres ? [MAT(cierre, p.cierres)] : [])]);
  const tapizar = (k: number, nombre = 'Tapizar y armar') =>
    act(nombre, 3 * k, 'Engrapadora neumática', 2 * k, [MAT(grapas, Math.max(0.1, k)), MAT(pegContacto, Math.max(0.1, 0.5 * k))]);
  const cortarTela = (k: number) => act('Cortar tela', 1.5 * k, 'Mesa de corte', 0.5 * k);

  const PLANTILLA: Record<(typeof SERVICIOS)[number], (p: (typeof PERFIL)[string]) => ActividadEntrada[]> = {
    retapizado: (p) => [
      act('Desmontar tapiz', 1.5 * p.k), cortarTela(p.k), ...(p.cojines ? [coser(p.k, p)] : []), tapizar(p.k),
      ...(p.extra ? [act(p.extra[0], p.extra[1])] : []),
    ],
    retapizado_espuma: (p) => [
      act('Desmontar tapiz y espuma antigua', 2.5 * p.k),
      act('Revisar y reforzar estructura', 1.5 * p.k, null, 0, [MAT(pegMadera, 0.1 * p.k)]),
      cortarTela(p.k), ...(p.cojines ? [coser(p.k, p)] : []),
      act('Cambiar espuma', 1.5 * p.k, 'Cortadora de espuma', 0.5 * p.k, [MAT(espuma2, p.espuma)]),
      tapizar(p.k), ...(p.extra ? [act(p.extra[0], p.extra[1])] : []),
    ],
    espuma: (p) => p.cojines
      ? [act('Abrir cojines', 0.5 * p.k), act('Cortar espuma nueva', 1 * p.k, 'Cortadora de espuma', 0.5 * p.k, [MAT(espuma2, p.espuma)]), act('Rellenar y cerrar cojines', 1 * p.k, null, 0, [MAT(guata, 2 * p.k)])]
      : [act('Desmontar tapiz', 1 * p.k), act('Cortar espuma nueva', 1 * p.k, 'Cortadora de espuma', 0.5 * p.k, [MAT(espuma2, p.espuma), MAT(guata, Math.max(0.5, 2 * p.k))]), tapizar(p.k * 0.6, 'Volver a tapizar')],
    estructura: (p) => [
      act('Desmontar lo necesario para llegar a la estructura', 1 * p.k),
      act('Reparar estructura (travesaños, uniones y resortes)', 3 * p.k, null, 0, [MAT(pegMadera, Math.max(0.1, 0.25 * p.k)), MAT(grapas, Math.max(0.1, 0.25 * p.k))]),
      tapizar(p.k * 0.7, 'Volver a tapizar y armar'),
      ...(p.extra ? [act(p.extra[0], p.extra[1])] : []),
    ],
    fabricacion: (p) => [
      act('Armar estructura de madera', 6 * p.k, null, 0, [MAT(pegMadera, Math.max(0.1, 0.5 * p.k)), MAT(grapas, Math.max(0.1, 0.5 * p.k))]),
      act('Cortar y pegar espuma', 2 * p.k, 'Cortadora de espuma', 1 * p.k, [MAT(p.k >= 0.5 ? espuma4 : espuma2, p.espuma), MAT(pegContacto, Math.max(0.1, 0.25 * p.k))]),
      cortarTela(p.k), ...(p.cojines ? [coser(p.k, p, 'Coser fundas')] : []),
      act('Tapizar y terminar', 3 * p.k, 'Engrapadora neumática', 2 * p.k, [MAT(grapas, Math.max(0.1, p.k)), MAT(guata, Math.max(0.5, 3 * p.k))]),
    ],
  };

  let creadas = 0, saltadas = 0;
  for (const t of tipos) {
    const perfil = PERFIL[t.codigo];
    if (!perfil) { console.log(`· ${t.nombre}: sin perfil, se salta`); continue; }
    for (const s of SERVICIOS) {
      if (yaTiene(t.id, s)) { saltadas++; continue; }
      const actividades = PLANTILLA[s](perfil);
      const horas = actividades.reduce((a, x) => a + x.horasPersona, 0);
      if (PROBAR) { console.log(`+ ${t.nombre} · ${s}: ${actividades.length} actividades, ${horas} h`); creadas++; continue; }
      await crearPlantilla(t.id, s, actividades, { usuarioId: admin.id, ip: 'script' });
      console.log(`✓ ${t.nombre} · ${s}: ${actividades.length} actividades, ${horas} h`);
      creadas++;
    }
  }
  console.log(`\n${PROBAR ? 'Se crearían' : 'Creadas'}: ${creadas} · ya tenían plantilla: ${saltadas}`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
