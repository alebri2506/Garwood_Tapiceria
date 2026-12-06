import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '../../shared/ui/Icon';
import { LoginForm } from './components/LoginForm';
import { RegistroForm } from './components/RegistroForm';
import { RecuperarForm } from './components/RecuperarForm';
import { RestablecerForm } from './components/RestablecerForm';
import { CambiarContrasenaForm } from './components/CambiarContrasenaForm';
import { ConfirmarCorreo } from '../historial/perfil/ConfirmarCorreo';
import { CambiarMiContrasena } from '../historial/perfil/CambiarMiContrasena';
import { MarcoEquipo } from './AccesoEquipo';
import { useAuth } from '../../app/auth/AuthProvider';
import { esRolEquipo } from '../../shared/api/sesion';
import './components/acceso.css';

type Modo = 'login' | 'registro' | 'restablecer' | 'cambiar' | 'confirmar-correo' | 'mi-contrasena';

const PESTANAS: { modo: Modo; texto: string; ruta: string }[] = [
  { modo: 'login', texto: 'Iniciar sesión', ruta: '/acceso' },
  { modo: 'registro', texto: 'Crear cuenta', ruta: '/registro' },
];

/** G1 Acceso — común a todos los roles. */
export function AccesoPage({ modo }: { modo: Modo }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const rol = useAuth().sesion?.usuario.rol;
  const [recuperando, setRecuperando] = useState(false);
  const irA = (m: Modo) => {
    setRecuperando(false);
    navigate(PESTANAS.find((p) => p.modo === m)!.ruta);
  };

  // Primer ingreso de Producción o Conductor: el mismo formulario, con el marco del equipo.
  if (modo === 'cambiar' && esRolEquipo(rol)) {
    return <MarcoEquipo texto="Primer ingreso: cree su contraseña."><CambiarContrasenaForm /></MarcoEquipo>;
  }

  return (
    <div className="acceso">
      <header className="acceso-hero">
        {/* La marca vuelve a la página de inicio (W1). */}
        <Link className="acceso-brand" to="/" aria-label="GARWEB, volver a la página de inicio">
          <b>GARWEB</b>
          <span>Tapicería de Interiores Garwood LLC</span>
        </Link>
        <div className="acceso-claim">
          <h1>Sus muebles, de la cotización a la entrega.</h1>
          <p>Pida cotizaciones, apruebe el trabajo y siga su pedido. El personal del taller entra con su cuenta de trabajo.</p>
        </div>
      </header>

      <main className="acceso-panel">
        <div className="card acceso-card">
          {modo === 'mi-contrasena' ? (
            <CambiarMiContrasena />
          ) : modo === 'confirmar-correo' ? (
            <ConfirmarCorreo token={params.get('token')} />
          ) : modo === 'cambiar' ? (
            <CambiarContrasenaForm />
          ) : modo === 'restablecer' ? (
            <RestablecerForm token={params.get('token')} />
          ) : recuperando ? (
            <RecuperarForm onVolver={() => irA('login')} />
          ) : (
            <>
              <div className="ctx">
                <Icon name="user" size={20} />
                <span><b>¿Es cliente nuevo?</b> Cree su cuenta gratis para pedir cotizaciones y seguir sus pedidos.</span>
              </div>
              <div className="seg" role="tablist">
                {PESTANAS.map((p) => (
                  <button
                    key={p.modo}
                    type="button"
                    role="tab"
                    aria-selected={modo === p.modo}
                    className={modo === p.modo ? 'on' : undefined}
                    onClick={() => irA(p.modo)}
                  >
                    {p.texto}
                  </button>
                ))}
              </div>
              {modo === 'login' ? (
                <LoginForm onOlvido={() => setRecuperando(true)} />
              ) : (
                <RegistroForm onIrLogin={() => irA('login')} />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
