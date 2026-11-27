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
