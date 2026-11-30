import { useState, type ReactNode } from 'react';
import { LoginForm } from './components/LoginForm';
import { RecuperarForm } from './components/RecuperarForm';
import './components/acceso.css';
import './components/accesoEquipo.css';

/** Marco del acceso del personal: compacto para celular, sin nada dirigido al cliente. */
export function MarcoEquipo({ texto = 'Producción y reparto: ingrese con su cuenta de trabajo.', children }: { texto?: string; children: ReactNode }) {
  return (
    <div className="acceso-eq">
      <header className="acceso-eq-top">
        <img src="/iconos/equipo-192.png" alt="" width={56} height={56} />
        <div>
          <span>GARWEB · App del personal</span>
          <h1>Garwood Equipo</h1>
          <p>{texto}</p>
        </div>
      </header>
      <main className="acceso-eq-panel">
        <div className="card acceso-card">{children}</div>
      </main>
    </div>
  );
}

/**
 * Ingreso único del personal (Producción y Conductor · decisiones R.10): según el rol de la cuenta, cada quien entra a su
 * app. Solo «Iniciar sesión»: las cuentas las crea el Administrador en Usuarios y seguridad (D.1), así que no hay registro.
 */
export function AccesoEquipo() {
  const [recuperando, setRecuperando] = useState(false);
  return (
    <MarcoEquipo>
      {recuperando ? (
        <RecuperarForm onVolver={() => setRecuperando(false)} />
      ) : (
        <>
          <LoginForm soloPersonal onOlvido={() => setRecuperando(true)} />
          <p className="acceso-eq-nota">¿No tiene cuenta? Pídala al Administrador.</p>
        </>
      )}
    </MarcoEquipo>
  );
}
