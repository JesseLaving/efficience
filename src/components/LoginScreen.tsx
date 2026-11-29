import { useEffect, useState } from 'react';
import { loginWithGoogle } from '../lib/auth';
import './LoginScreen.css';

/* Motif d'échec renvoyé par le callback Google dans le fragment de l'URL
   (#auth_error=…). Il n'était lu nulle part : une connexion refusée ramenait
   sur cet écran sans un mot, et l'utilisateur recliquait indéfiniment. */
function readAuthError(): string | null {
  try {
    const raw = new URLSearchParams(window.location.hash.slice(1)).get('auth_error');
    if (!raw) return null;
    if (raw === 'access_denied') return 'Connexion annulée. Vous pouvez réessayer quand vous voulez.';
    return `La connexion n’a pas abouti (${raw.slice(0, 120)}). Réessayez ; si le problème persiste, contactez-nous.`;
  } catch {
    return null;
  }
}

export function LoginScreen() {
  const [mounted, setMounted] = useState(false);
  const [authError] = useState(readAuthError);

  // Le motif est affiché : on nettoie l'URL pour qu'un rechargement ne le
  // ressorte pas, et qu'il ne reste pas dans l'historique.
  useEffect(() => {
    if (authError) history.replaceState(null, '', window.location.pathname + window.location.search);
  }, [authError]);

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <div className={`login-screen ${mounted ? 'mounted' : ''}`}>
      <div className="login-card">
        <div className="login-logo">
          <img src={`${import.meta.env.BASE_URL}assets/logo-green.png`} alt="Efficience" style={{ height: 48, width: 'auto' }} />
        </div>

        <div className="login-content">
          <h1 className="login-title">Efficience Marketing</h1>
          <p className="login-subtitle">Gérez vos réseaux sociaux simplement</p>

          <div className="login-divider" />

          <p className="login-description">
            Connectez-vous pour créer votre espace personnalisé
          </p>

          {authError && (
            <p className="login-error" role="alert">{authError}</p>
          )}

          <button className="login-button google" onClick={loginWithGoogle}>
            <svg className="google-icon" viewBox="0 0 24 24" width="20" height="20">
              <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            Se connecter avec Google
          </button>

          <p className="login-footer">
            Données sécurisées • Sans publicités • Gratuit
          </p>
          <p className="login-legal">
            <a href={`${import.meta.env.BASE_URL}confidentialite.html`} target="_blank" rel="noopener">Politique de confidentialité</a>
            {' · '}
            <a href={`${import.meta.env.BASE_URL}conditions.html`} target="_blank" rel="noopener">Conditions d’utilisation</a>
          </p>
        </div>
      </div>

      <div className="login-background" />
    </div>
  );
}
