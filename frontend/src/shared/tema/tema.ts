import { useEffect, useState } from 'react';

/**
 * Apariencia de GARWEB: «sistema» sigue el ajuste claro/oscuro del celular o la computadora; «claro» y «oscuro» lo fijan.
 * Es una preferencia de este dispositivo (no de la cuenta): se guarda en el navegador. El script de index.html la
 * aplica antes de dibujar la página para que no se vea un destello del tema equivocado; mantener los dos iguales.
 */
export type Tema = 'sistema' | 'claro' | 'oscuro';

const CLAVE = 'garweb.tema';
const OSCURO = '(prefers-color-scheme: dark)';
const oyentes = new Set<(t: Tema) => void>();

export function temaGuardado(): Tema {
  try {
    const t = localStorage.getItem(CLAVE);
    return t === 'claro' || t === 'oscuro' ? t : 'sistema';
  } catch {
    return 'sistema';
  }
}

function aplicar(t: Tema) {
  const oscuro = t === 'oscuro' || (t === 'sistema' && window.matchMedia(OSCURO).matches);
  document.documentElement.setAttribute('data-theme', oscuro ? 'dark' : 'light');
}

export function elegirTema(t: Tema) {
  try {
    if (t === 'sistema') localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, t);
  } catch { /* sin almacenamiento: vale solo mientras la página esté abierta */ }
  aplicar(t);
  oyentes.forEach((f) => f(t));
}

/** Se llama una vez al arrancar: aplica el tema y, en «sistema», sigue los cambios del dispositivo en vivo. */
export function iniciarTema() {
  aplicar(temaGuardado());
  window.matchMedia(OSCURO).addEventListener('change', () => { if (temaGuardado() === 'sistema') aplicar('sistema'); });
}

export function useTema(): [Tema, (t: Tema) => void] {
  const [tema, setTema] = useState<Tema>(temaGuardado);
  useEffect(() => {
    oyentes.add(setTema);
    return () => { oyentes.delete(setTema); };
  }, []);
  return [tema, elegirTema];
}
