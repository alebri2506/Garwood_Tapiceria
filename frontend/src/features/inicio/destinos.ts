import { INICIO_POR_ROL, type Rol } from '../../shared/api/sesion';

/**
 * A dónde lleva cada botón de W1 según quién la mira.
 * - Sin sesión: «Solicitar cotización» → crear la cuenta (al terminar, el registro abre la solicitud W2);
 *   «Ver mis pedidos» → Mis pedidos (el guardia pide iniciar sesión y vuelve ahí); «Iniciar sesión» → G1.
 * - Cliente: directo a su solicitud y a sus pedidos.
 * - Personal del taller: no cotiza ni tiene pedidos; un solo botón a su propia zona (RG-07).
 * Si alguien debe cambiar su contraseña temporal, el guardia de cada zona lo lleva a hacerlo.
 */
export type Destinos =
  | { modo: 'invitado'; cotizar: string; pedidos: string; ingresar: string; registro: string }
  | { modo: 'cliente'; cotizar: string; pedidos: string }
  | { modo: 'personal'; panel: string; textoPanel: string };

const TEXTO_PANEL: Record<Exclude<Rol, 'Cliente'>, string> = {
  Administrador: 'Ir al panel',
  Tapicero: 'Ir a las órdenes del taller',
  Conductor: 'Ir a la hoja de ruta',
};

export function destinosInicio(rol: Rol | null): Destinos {
  if (!rol) return { modo: 'invitado', cotizar: '/registro', pedidos: '/cliente/pedidos', ingresar: '/acceso', registro: '/registro' };
  if (rol === 'Cliente') return { modo: 'cliente', cotizar: '/cliente/solicitud', pedidos: '/cliente/pedidos' };
  return { modo: 'personal', panel: INICIO_POR_ROL[rol], textoPanel: TEXTO_PANEL[rol] };
}
