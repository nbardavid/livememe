# LiveMeme

Envoie un mème depuis Discord, il s'affiche en même temps sur l'écran de tous ceux qui sont en vocal, avec ta tête et ton pseudo.

## Installer

Télécharge la dernière version sur la page [Releases](https://github.com/nbardavid/livememe/releases/latest) :

- **Mac (puce Apple, M1 et plus)** : `LiveMeme-…-mac-arm64.dmg`
- **Mac (Intel)** : `LiveMeme-…-mac-x64.dmg`
- **Windows** : `LiveMeme-…-windows-setup.exe`

L'app n'est pas signée par Apple ou Microsoft, donc au premier lancement :

- **Mac** : ouvre l'app une fois, puis Réglages Système → Confidentialité et sécurité → « Ouvrir quand même ».
- **Windows** : « Informations complémentaires » → « Exécuter quand même ».

L'app vit dans la barre des menus (Mac) ou près de l'horloge (Windows). Au premier lancement, la fenêtre de réglages s'ouvre avec un code : sur le serveur Discord, tape `/lier` et colle-le. C'est fait une fois pour toutes.

## Utiliser

| Commande | Effet |
|---|---|
| `/meme` | Affiche un fichier ou un lien (TikTok, YouTube, image, vidéo) chez tous ceux qui sont en vocal |
| `/stop` | Coupe le mème en cours chez tout le monde |
| `/clearqueue` | Coupe le mème en cours et vide la file |
| `/nuisible` | Lâche un pigeon, Brigitte, Warrox, l’inspecteur, Bigo ou Petite crotte (`qui`, sinon au hasard) sur l’écran de quelqu’un en vocal : tu peux répéter la commande sur la même cible. Chaque nuisible a 3 vies et son propre chrono, visible uniquement par son expéditeur |
| `/gang personne` | Envoie Brigitte et Bigo par la gauche, Warrox et Petite crotte par la droite, et l’inspecteur par le bas. Les cinq résultats sont privés. |
| `/lier` | Relie ton app à ton compte Discord (une fois par appareil : Mac et PC peuvent être liés au même compte) |
| `/delier` | Déconnecte toutes tes apps (appareil vendu ou prêté), puis refais `/lier` sur ceux que tu gardes |

**Petite crotte** joue au Petit Poucet dans ton code. Suis la traînée de chiasse et de `// TODO` jusqu’à son petit sourire niais. Son rituel, c’est trois bagels deux fois par semaine. Au premier clic, il rougit, planque ses dégâts sous un tapis, engloutit les trois bagels tombés dedans et enfile sa capuche. Au deuxième, il la retire et déclenche une tempête de merde en grelottant. Au troisième, il dégage.

**Ctrl + Maj + X** coupe le mème en cours chez toi seulement. Écran, position, volume et son se règlent dans les réglages de l'app.

Tu ne reçois rien quand tu n'es pas dans un salon vocal du serveur.

## Développer

- `server/` : bot Discord + relais WebSocket + téléchargement des vidéos (yt-dlp gardé chargé par `ytdl.py`). TypeScript lancé tel quel par Bun en prod et Node 24 en local : `npm start`, `npm run check` pour les types. `DISCORD_TOKEN`, `SEND_KEY` et `YTDLP_PYTHON` dans `server/.env`.
- `app/` : l'app Electron en TypeScript (`src/`, compilé dans `out/` par `tsc`). `npm start` ; `LIVEMEME_SERVER=ws://localhost:3210` pour viser un serveur local.
- `deploy/` : service systemd et `deploy.sh`, qui met en ligne ce qui est sur `main`.
- Nouvelle version de l'app : monter `version` dans `app/package.json`, puis `npm run ship` dans `app/`. Seul notre code part (moins de 1 Mo, signé avec `.release-key.pem`, à ne pas perdre) : les apps ouvertes sont prévenues par le serveur et redémarrent dessus en une seconde, jamais pendant un mème. Si une version ne démarre pas, l'app revient à celle installée.
- Nouvel Electron ou changement de `boot.ts` seulement : monter aussi `shell` à cette version et faire `npm run release` (installateurs complets sur GitHub).
