import { createElement, type HTMLAttributes, type ReactNode } from 'react';
import { useDialogo } from './useDialogo';

type Props = HTMLAttributes<HTMLElement> & { onCerrar(): void; fijarFondo?: boolean; como?: 'div' | 'aside'; children: ReactNode };

/** Panel u hoja que se abre encima de la pantalla, con el foco y el teclado de `useDialogo`. */
export function Dialogo({ onCerrar, fijarFondo, como = 'div', children, ...resto }: Props) {
  const ref = useDialogo<HTMLElement>(onCerrar, { fijarFondo });
  return createElement(como, { ...resto, ref, role: 'dialog', 'aria-modal': true }, children);
}
