import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { ApiError, getSpaceData, loginWithGoogle, saveSpaceData } from '../lib/auth';
import { SpaceProvider, useSpaces } from '../state/SpaceContext';
import { AuthUserProvider } from '../state/AuthUserContext';
import { LoginScreen } from './LoginScreen';
import { SpaceSelector } from './SpaceSelector';
import { ProfileMenu } from './ProfileMenu';
import { App } from '../App';
import '../styles/AuthWrapper.css';

// Contenu de la zone principale quand aucun espace n'est actif — distingue un
// vrai échec réseau (avec bouton Réessayer), la toute première connexion
// (accueil + création de l'espace) et le cas transitoire où un espace existe
// et va être activé par le sélecteur.
function NoActiveSpace({ onSelect, firstName }: { onSelect: (id: number) => void; firstName?: string }) {
  const { spaces, loading, error, retry, createSpace } = useSpaces();
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  if (loading) return <div className="auth-loading">Chargement de vos espaces…</div>;
  if (error) {
    return (
      <div className="auth-empty">
        <p style={{ color: 'var(--danger)' }}>{error}</p>
        <button className="btn acc" onClick={retry}>Réessayer</button>
      </div>
    );
  }
  // Des espaces existent : le sélecteur active le premier, rien à demander.
  if (spaces.length > 0) return <div className="auth-loading">Ouverture de votre espace…</div>;

  /* Première connexion. L'écran se réduisait à une phrase — « Sélectionnez ou
     créez un espace » — sans aucune action : il fallait deviner que la création
     se cachait dans le menu de l'en-tête. C'est le premier écran du produit,
     il doit dire quoi faire et permettre de le faire. */
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const space = await createSpace(trimmed);
      onSelect(space.id);
    } catch {
      setCreateError('La création de l’espace a échoué. Vérifiez votre connexion et réessayez.');
      setCreating(false);
    }
  };

  return (
    <div className="auth-empty">
      <form className="first-space" onSubmit={submit}>
        <h1>Bienvenue{firstName ? `, ${firstName}` : ''}</h1>
        <p>
          Un <b>espace</b> regroupe tout ce qui concerne une entreprise : ses réseaux, son planning,
          ses contacts et ses campagnes. Créez le vôtre pour commencer — vous pourrez en ajouter
          d’autres ensuite.
        </p>
        <label className="field-lbl" htmlFor="first-space-name">Nom de votre entreprise</label>
        <input
          id="first-space-name"
          className="inp"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Atelier Durand"
          maxLength={80}
          autoFocus
        />
        {createError && <p className="first-space-error" role="alert">{createError}</p>}
        <button className="btn acc" type="submit" disabled={creating || !name.trim()}>
          {creating ? 'Création…' : 'Créer mon espace'}
        </button>
      </form>
    </div>
  );
}

// localStorage key that records which space's data is currently loaded into
// localStorage. Excluded from the synced snapshot.
const ACTIVE_KEY = 'eff_active_space';
// Marque (par onglet) une sauvegarde restée en échec, avec l'espace concerné.
// En sessionStorage : hors de l'instantané synchronisé, et conservée pendant
// l'aller-retour de reconnexion Google.
const PENDING_KEY = 'eff_pending_save';

function snapshot(): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || k === ACTIVE_KEY) continue;
    const v = localStorage.getItem(k);
    if (v != null) out[k] = v;
  }
  return out;
}

/* L'autosave sérialisait TOUT le localStorage toutes les 4 s pour détecter un
   changement. On lève plutôt un drapeau « sale » à chaque écriture du même
   onglet (setItem/removeItem/clear) : tant que rien n'a bougé, le tick ne
   coûte rien. Le drapeau démarre à true pour garantir un premier état de
   référence. (Les écritures des autres onglets ne comptent pas : chaque
   onglet flushe les siennes.) */
let storageDirty = true;
if (typeof Storage !== 'undefined') {
  const origSet = Storage.prototype.setItem;
  const origRemove = Storage.prototype.removeItem;
  const origClear = Storage.prototype.clear;
  Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
    storageDirty = true;
    origSet.call(this, key, value);
  };
  Storage.prototype.removeItem = function (this: Storage, key: string) {
    storageDirty = true;
    origRemove.call(this, key);
  };
  Storage.prototype.clear = function (this: Storage) {
    storageDirty = true;
    origClear.call(this);
  };
}

export function AuthWrapper() {
  const { isAuth, user, loading } = useAuth();
  const initialActive = typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_KEY) : null;
  const [activeSpaceId, setActiveSpaceId] = useState<number | null>(initialActive ? Number(initialActive) : null);
  const [activating, setActivating] = useState(false);
  const lastSaved = useRef<string>('');
  /* La session peut expirer pendant le travail (30 jours, ou cookie effacé).
     Les sauvegardes échouaient alors en silence dans la console : l'utilisateur
     continuait à travailler sans savoir que plus rien n'était enregistré. */
  const [sessionExpired, setSessionExpired] = useState(false);
  /* Bascule d'espace en cours : localStorage contient déjà les données du
     NOUVEL espace alors que activeSpaceId pointe encore l'ancien. Tant que ce
     drapeau est levé, autosave et beacon de sortie sont suspendus — sinon le
     beforeunload du reload enverrait les données de l'espace B sous l'id de
     l'espace A, écrasant A côté serveur. */
  const switchingRef = useRef(false);

  // Switch space: pull the space's stored data into localStorage and reload so
  // every provider (which reads localStorage at boot) re-initialises.
  // Isolation rules:
  //  - Existing target (has stored data) → replace localStorage with its snapshot.
  //  - Empty target while another space was active → start CLEAN (don't leak the
  //    previous space's networks/data into the new one).
  //  - Empty target with no prior active space → keep current localStorage as the
  //    seed (first space adopts the visitor's pre-login setup).
  // Before swapping we flush the current space to the server so unsaved changes
  // (e.g. a network connected seconds ago) are never lost.
  const activateSpace = useCallback(async (spaceId: number) => {
    const current = localStorage.getItem(ACTIVE_KEY);
    if (current === String(spaceId)) {
      setActiveSpaceId(spaceId);
      return;
    }
    setActivating(true);
    try {
      if (current) {
        try { await saveSpaceData(Number(current), snapshot()); } catch (e) { console.error('Flush before switch failed:', e); }
      }
      // L'ancien espace est flushé : à partir d'ici, plus aucune sauvegarde
      // automatique ne doit partir sous son id.
      switchingRef.current = true;
      const data = await getSpaceData(spaceId) as Record<string, string>;
      const keys = Object.keys(data || {});
      if (keys.length > 0) {
        Object.keys(snapshot()).forEach((k) => localStorage.removeItem(k));
        for (const [k, v] of Object.entries(data)) {
          if (typeof v === 'string') localStorage.setItem(k, v);
        }
      } else if (current) {
        // Empty target, switching from another space → clean slate for isolation.
        Object.keys(snapshot()).forEach((k) => localStorage.removeItem(k));
      }
      // (no prior active space + empty target) → keep current localStorage as seed.
      localStorage.setItem(ACTIVE_KEY, String(spaceId));
      window.location.reload();
    } catch (e) {
      console.error('Failed to activate space:', e);
      switchingRef.current = false;
      setActivating(false);
    }
  }, []);

  // L'espace ACTUELLEMENT actif vient d'être supprimé (depuis Réglages) :
  // ses données locales n'ont plus de raison d'être — on nettoie et on
  // recharge, exactement comme après un changement d'espace normal.
  const handleActiveSpaceDeleted = useCallback(() => {
    // Même précaution qu'à la bascule : le beacon de sortie ne doit pas
    // renvoyer ce localStorage vidé (ou celui d'un autre état) au serveur.
    switchingRef.current = true;
    localStorage.removeItem(ACTIVE_KEY);
    Object.keys(snapshot()).forEach((k) => localStorage.removeItem(k));
    window.location.reload();
  }, []);

  // Autosave: snapshot localStorage to the server when it changes.
  useEffect(() => {
    if (!activeSpaceId) return;
    /* Une sauvegarde restée en échec avant un rechargement (reconnexion après
       expiration de session, par exemple) doit repartir : on ne prend donc pas
       l'état local pour « déjà enregistré », et le premier tick le renvoie. */
    const pending = sessionStorage.getItem(PENDING_KEY) === String(activeSpaceId);
    lastSaved.current = pending ? '' : JSON.stringify(snapshot());
    if (pending) storageDirty = true;
    let saving = false;
    const tick = () => {
      if (switchingRef.current || saving) return;
      // Rien n'a été écrit depuis le dernier tick → pas de sérialisation.
      if (!storageDirty) return;
      storageDirty = false;
      const snap = JSON.stringify(snapshot());
      if (snap === lastSaved.current) return;
      const previous = lastSaved.current;
      lastSaved.current = snap;
      saving = true;
      saveSpaceData(activeSpaceId, JSON.parse(snap))
        .then(() => {
          sessionStorage.removeItem(PENDING_KEY);
          setSessionExpired(false);
        })
        .catch((e) => {
          console.error('Autosave failed:', e);
          /* L'échec n'était jamais rattrapé : l'état était noté « enregistré »
             avant l'envoi, donc rien ne repartait tant qu'une AUTRE modification
             n'arrivait pas. On remet l'état en attente pour le prochain tick. */
          lastSaved.current = previous;
          storageDirty = true;
          sessionStorage.setItem(PENDING_KEY, String(activeSpaceId));
          if (e instanceof ApiError && e.status === 401) setSessionExpired(true);
        })
        .finally(() => { saving = false; });
    };
    const id = window.setInterval(tick, 4000);
    const onLeave = () => {
      if (switchingRef.current) return;
      const snap = JSON.stringify(snapshot());
      if (snap !== lastSaved.current) {
        navigator.sendBeacon?.(
          `/api/spaces/data?spaceId=${activeSpaceId}`,
          new Blob([JSON.stringify({ data: JSON.parse(snap) })], { type: 'application/json' })
        );
      }
    };
    window.addEventListener('beforeunload', onLeave);
    return () => { window.clearInterval(id); window.removeEventListener('beforeunload', onLeave); };
  }, [activeSpaceId]);

  if (loading) {
    return <div className="auth-loading">Authentification…</div>;
  }

  if (!isAuth) {
    return <LoginScreen />;
  }

  const spaceSelector = <SpaceSelector selectedSpaceId={activeSpaceId ?? undefined} onSelect={activateSpace} />;
  const profileMenu = <ProfileMenu name={user?.name} email={user?.email} />;

  /* Un espace est actif → l'App fournit la seule barre d'en-tête, dans laquelle
     on injecte le sélecteur d'espace et le menu profil. Auparavant cette barre
     s'ajoutait à celle de l'App : deux bandeaux empilés (133 px, 15 % de la
     hauteur écran) affichant deux fois le nom du client. */
  if (activeSpaceId && !activating) {
    return (
      <AuthUserProvider user={user}>
        <SpaceProvider activeSpaceId={activeSpaceId} onActiveSpaceDeleted={handleActiveSpaceDeleted}>
          {sessionExpired && (
            <div className="session-expired" role="alert">
              <span>
                <b>Votre session a expiré.</b> Vos modifications restent sur cet appareil, mais ne
                sont plus enregistrées en ligne tant que vous n’êtes pas reconnecté.
              </span>
              <button className="btn acc sm" onClick={loginWithGoogle}>Se reconnecter</button>
            </div>
          )}
          <App headerLeft={spaceSelector} headerRight={profileMenu} />
        </SpaceProvider>
      </AuthUserProvider>
    );
  }

  /* Aucun espace actif (ou bascule en cours) : l'App n'est pas montée, donc on
     garde une barre autonome pour permettre de choisir ou créer un espace. */
  return (
    <SpaceProvider activeSpaceId={activeSpaceId} onActiveSpaceDeleted={handleActiveSpaceDeleted}>
      <div className="auth-layout">
        <header className="auth-header">
          <div className="auth-header-left">
            <img src={`${import.meta.env.BASE_URL}assets/logo-green.png`} alt="Efficience" style={{ height: 24, width: 'auto' }} />
            {/* Marque, pas titre de page : un h1 ici en créait un second, en
                concurrence avec le titre réel de l'écran. */}
            <span className="auth-brand">Efficience</span>
          </div>
          <div className="auth-header-center">{spaceSelector}</div>
          <div className="auth-header-right">{profileMenu}</div>
        </header>

        <div className="auth-content">
          {activating
            ? <div className="auth-loading">Chargement de l'espace…</div>
            : <NoActiveSpace onSelect={activateSpace} firstName={user?.name?.trim().split(/\s+/)[0]} />}
        </div>
      </div>
    </SpaceProvider>
  );
}
