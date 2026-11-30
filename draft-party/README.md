# Draft Party

Jeu d'enchères entre amis. Trois types de jeu : draft classique, création de personnage et création de team (One Piece). L'accueil (`index.html`) mène à tous les drafts, sur un seul écran, et au mode **en ligne** (`enligne.html`) où chacun joue sur son téléphone avec un code de salon.

## Tester sur ton ordinateur

```
node server.js
```

Puis ouvre http://localhost:3000 dans le navigateur.

## Mettre en ligne sur Render

1. Mets ce dossier dans un dépôt GitHub (avec `server.js`, `package.json` et le dossier `public/` à la racine).
2. Sur render.com, connecte-toi avec GitHub, puis **New → Web Service** et choisis le dépôt.
3. Réglages :
   - Language : **Node**
   - Build Command : `npm install`
   - Start Command : `npm start`
   - Instance Type : **Free**
4. Clique **Deploy**. Au bout de quelques minutes, Render te donne une adresse en `https://….onrender.com` : c'est le lien à envoyer à tes amis.

Chaque fois que tu pousses une modification sur GitHub, Render redéploie tout seul.

## Bon à savoir

- Avec l'offre gratuite, le serveur s'endort après un moment sans visite : la première ouverture peut prendre jusqu'à une minute. Ouvre le site un peu avant de jouer.
- Si le serveur redémarre pendant une partie, les salons sont perdus côté serveur, mais l'hôte garde la partie dans son navigateur : chacun touche « Reprendre » et ça repart.
- Pour ajouter un nouveau draft, mets son fichier `.html` dans `public/` et ajoute sa tuile dans `public/index.html`.

## Classement commun (base de données gratuite Upstash)

Sans base, chaque appareil garde son propre classement. Avec une base Upstash Redis (gratuite, sans carte bancaire), tout le monde partage le même classement, et il survit aux redémarrages de Render.

1. Crée un compte sur https://upstash.com puis crée une base **Redis** (offre Free, région Europe si possible).
2. Sur la page de la base, dans la partie **REST API**, copie les deux valeurs `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN`.
3. Sur Render, ouvre ton service, onglet **Environment**, et ajoute ces deux variables avec exactement ces noms et les valeurs copiées.
4. Enregistre : Render redéploie. Dans les **Logs**, tu dois voir « classement commun : base Upstash connectée ».

L'accueil affiche alors « Classement de tous les joueurs ». Une partie jouée en ligne n'est comptée qu'une fois, même si chaque téléphone l'envoie.

Pour remettre le classement à zéro : dans la console Upstash (onglet Data Browser ou CLI), supprime les clés `dp:names`, `dp:games` et `dp:wins`.

Garde le token secret : ne le mets jamais dans un fichier du dépôt GitHub, seulement dans les variables d'environnement de Render.
