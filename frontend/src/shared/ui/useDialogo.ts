import { useEffect, useRef } from 'react';

const ENFOCABLES = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), video[controls], [tabindex]:not([tabindex="-1"])';

/** Diálogos abiertos, el de más arriba al final: solo ese responde a Escape y a Tab. */
const pila: HTMLElement[] = [];

/**
 * Comportamiento de un panel o una hoja que se abre encima (role="dialog" aria-modal="true"):
 * al abrir, el foco entra al panel; Tab y Mayús+Tab dan la vuelta dentro de él; Escape lo cierra;
 * al cerrar, el foco vuelve al botón que lo abrió. Con `fijarFondo`, la página de atrás no se desplaza.
 * `onCerrar` puede cambiar en cada dibujo: se guarda aparte para no volver a mover el foco mientras se escribe.
 */
export function useDialogo<T extends HTMLElement>(onCerrar: () => void, { fijarFondo = false } = {}) {
  const ref = useRef<T>(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  useEffect(() => {
    const caja = ref.current;
    if (!caja) return;
    const previo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pila.push(caja);
    if (!caja.hasAttribute('tabindex')) caja.tabIndex = -1;
    if (!caja.contains(document.activeElement)) caja.focus({ preventScroll: true });

    const tecla = (e: KeyboardEvent) => {
      if (pila[pila.length - 1] !== caja) return;
      if (e.key === 'Escape') { e.preventDefault(); cerrar.current(); return; }
      if (e.key !== 'Tab') return;
      const lista = [...caja.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((x) => x.getClientRects().length > 0);
      if (!lista.length) { e.preventDefault(); caja.focus(); return; }
      const primero = lista[0]!;
      const ultimo = lista[lista.length - 1]!;
      const activo = document.activeElement;
      if (e.shiftKey && (activo === primero || activo === caja || !caja.contains(activo))) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && (activo === ultimo || !caja.contains(activo))) { e.preventDefault(); primero.focus(); }
    };
    document.addEventListener('keydown', tecla);
    const overflow = document.body.style.overflow;
    if (fijarFondo) document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', tecla);
      pila.splice(pila.indexOf(caja), 1);
      if (fijarFondo) document.body.style.overflow = overflow;
      if (previo?.isConnected) previo.focus({ preventScroll: true });
    };
  }, [fijarFondo]);

  return ref;
}
