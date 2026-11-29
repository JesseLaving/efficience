# Efficience

Application de marketing pour TPE/PME : planning éditorial assisté par IA,
rédaction et publication sur les réseaux sociaux, base clients et campagnes
e-mail, analyse d'entreprise et audit de site.

- **Interface** : React 19 + TypeScript + Vite (`src/`)
- **Serveur** : fonctions serverless Vercel (`api/`), Postgres, Vercel KV, Vercel Blob
- **Production** : https://app.efficienceconsulting.com

## Développement

```bash
npm ci
npm run dev        # interface + routes /api, sur http://localhost:5173
npm test           # tests unitaires (Vitest)
npx tsc -b --noEmit
npm run build
```

Node 22 est requis (voir `.nvmrc`).

## Configuration

Toutes les variables d'environnement sont décrites dans [`.env.example`](.env.example).
Le minimum pour qu'un utilisateur puisse se connecter et créer un espace :
`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` et `POSTGRES_URL`.
Chaque autre fonction (réseaux, e-mail, IA, programmation) s'active avec ses
propres variables et s'annonce indisponible à l'écran tant qu'elles manquent.

Pour chaque domaine servant l'application, l'URL de retour
`https://<domaine>/api/<fournisseur>/callback` doit être déclarée chez le
fournisseur concerné (Google, Meta, LinkedIn, TikTok).

## Ouvrir l'application à des utilisateurs externes

Le code ne suffit pas : tant que les applications OAuth sont en mode test, seuls
les comptes déclarés comme testeurs peuvent se connecter.

- **Google** : écran de consentement publié ; les accès sensibles (Business
  Profile, YouTube, Agenda, Contacts) demandent une validation Google.
- **Meta** : application en mode « Live » et permissions de publication
  approuvées en App Review.
- **LinkedIn** : produit *Share on LinkedIn* ; les pages entreprise demandent
  l'API Community Management.
- **TikTok** : application auditée pour la publication directe.
- **Resend** : domaine d'expédition vérifié (SPF/DKIM) et webhook déclaré sur
  `/api/email/webhook`.
- **Cron** : un appel à `/api/cron/publish?key=…` toutes les dix minutes ; sans
  lui, ni les publications ni les campagnes programmées ne partent.

## Sécurité

- Toutes les routes fonctionnelles exigent une session ; seules restent
  publiques les étapes OAuth, la désinscription (lien signé), le webhook Resend
  (signature vérifiée) et la page d'aperçu des visuels.
- Les sessions sont des cookies signés, valables 30 jours.
- Les jetons d'accès aux réseaux sont conservés dans le navigateur de
  l'utilisateur et synchronisés avec son espace.
