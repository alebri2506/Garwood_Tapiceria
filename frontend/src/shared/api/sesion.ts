export type Rol = 'Administrador' | 'Tapicero' | 'Conductor' | 'Cliente';

export interface Sesion {
  token: string;
  /** debeCambiarContrasena: entró con una contraseña temporal y debe crear una propia (decisiones D.1.3). */
  usuario: { id: string; nombre: string; rol: Rol; debeCambiarContrasena?: boolean };
}

/** Pantalla obligatoria tras ingresar con una contraseña temporal. */
export const RUTA_CAMBIO_CONTRASENA = '/cambiar-contrasena';

/** Zona de la app de cada rol (RG-07: cada rol ve solo lo suyo). */
export const ZONA_POR_ROL: Record<Rol, string> = {
  Cliente: '/cliente',
  Administrador: '/admin',
  Tapicero: '/taller',
  Conductor: '/conductor',
};

/** Pantalla con la que abre cada rol al ingresar. */
export const INICIO_POR_ROL: Record<Rol, string> = {
  Cliente: '/cliente/pedidos',
  Administrador: '/admin',
  Tapicero: '/taller',
  Conductor: '/conductor',
};

export const NOMBRE_ROL: Record<Rol, string> = {
  Cliente: 'Cliente',
  Administrador: 'Administración',
  Tapicero: 'Producción',
  Conductor: 'Conductor',
};

/** Personal con app propia en el celular (decisiones R.10). */
export type RolEquipo = 'Tapicero' | 'Conductor';
export const esRolEquipo = (rol?: Rol): rol is RolEquipo => rol === 'Tapicero' || rol === 'Conductor';

/** Ingreso único del personal: Producción y Conductor. */
export const RUTA_INGRESO_EQUIPO = '/equipo/ingresar';
/** Dónde inicia sesión cada rol: Producción y Conductor, en el ingreso del equipo; los demás, en G1 Acceso. */
export const ingresoDe = (rol?: Rol) => (esRolEquipo(rol) ? RUTA_INGRESO_EQUIPO : '/acceso');

/** Ruta a la que ir tras ingresar: la que pidió antes del login si es de su zona, si no su inicio. */
export function destinoTrasIngreso(rol: Rol, desde?: string) {
  return desde?.startsWith(ZONA_POR_ROL[rol]) ? desde : INICIO_POR_ROL[rol];
}
