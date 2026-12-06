import { prisma } from '../../../shared/infrastructure/prisma.js';
import { parametroTexto } from '../../../shared/infrastructure/parametros.js';

/** A14 guarda el horario como "09:30-12:00"; en la página se lee "9:30–12:00". */
export function horarioLegible(valor: string): string {
  return valor
    .split(/[-–]/)
    .map((h) => h.trim().replace(/^0(\d)/, '$1'))
    .join('–');
}

/**
 * W1 Inicio (página pública, sin sesión): lo mínimo para mostrar a quien todavía no tiene cuenta.
 * - Telas: solo las activas y marcadas «Mostrar al cliente en Telas en línea» (A15b), las mismas que ve el cliente en W2.
 *   Nunca precio, stock, proveedor ni ubicación (RG-08): solo nombre, familia, código y color.
 * - Horario de atención: el de «Parámetros › Horario de citas» (decisión AP), de lunes a sábado como la Agenda.
 * - Dirección del taller: `taller.direccion` (la misma que ve el cliente en Mis pedidos).
 * Es solo lectura: no escribe nada, así que no va a la bitácora.
 */
export async function consultarInicioPublico() {
  const [telas, manana, tarde, direccion] = await Promise.all([
    prisma.material.findMany({
      where: { categoria: 'tela', activo: true, enWeb: true },
      orderBy: [{ familia: 'asc' }, { nombre: 'asc' }],
      select: { id: true, nombre: true, familia: true, pattern: true, numeroColor: true, colorHex: true },
    }),
    parametroTexto(prisma, 'agenda.turnos_manana'),
    parametroTexto(prisma, 'agenda.turnos_tarde'),
    parametroTexto(prisma, 'taller.direccion'),
  ]);
  return {
    telas,
    horario: { dias: 'Lunes a sábado', manana: horarioLegible(manana), tarde: horarioLegible(tarde) },
    direccion,
  };
}
