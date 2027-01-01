# Tecil

Atelier d'écriture au-dessus d'[OpenWriter](https://github.com/travsteward/openwriter), sous forme de plugin.
Cinq modules :

- **les remarques en marge** : l'agent relit et commente, il ne touche pas au texte ;
- **le chat** : une conversation par article, avec Claude Code, à côté du texte ;
- **les sources** : tirées de tes notes d'abord, du web ensuite, et rattachées à la phrase qu'elles appuient ;
- **les illustrations** : des dessins au style de jeremn.dev, à insérer dans l'article ;
- **l'aperçu** : l'article tel qu'il sortira sur jeremn.dev ou Medium, avec ce qui cassera ou se perdra.

## Installer

Testé avec OpenWriter **0.53.2**. L'API de plugins est jeune : garde cette version.

```bash
npm install -g openwriter@0.53.2
claude mcp add -s user openwriter -- openwriter --no-open

npm install
npm run install:local
```

Lance Claude Code, ouvre http://localhost:5050, active **Tecil** dans Settings > Plugins, puis **redémarre OpenWriter**
(donc Claude Code, qui le lance). OpenWriter ne sert l'interface d'un plugin qu'au démarrage suivant son activation.

Ensuite, article ouvert : « Relis cet article et pose tes remarques en marge. »
Tu peux aussi le demander dans l'onglet **Chat** (la bulle) du panneau de droite.
Pour mettre à jour, `git pull`, puis les deux dernières commandes, puis redémarre Claude Code.
Pour les illustrations, il faut une clé Gemini : voir [plus bas](#les-illustrations).
Pour l'aperçu, ouvre l'onglet **Aperçu** (l'œil) dans le panneau de droite.

## Comment ça marche

| Dossier | Rôle | Dépend d'OpenWriter |
|---|---|---|
| `src/core` | Remarques, ancrage des passages, tri des propositions | Non |
| `src/ui` | Panneaux React, pilotés uniquement par leurs props | Non |
| `src/templates` | Une destination par dossier : réglages, CSS, règles | Non |
| `src/house-style` | Le style des illustrations : consignes, dessins de référence, modèle | Non |
| `src/agent` | Lance Claude Code ou appelle Gemini, et lit la réponse | Non |
| `src/vault` | Lit le second brain | Non |
| `src/openwriter` | Outils MCP, routes, stockage, surlignage, lecture du document | Oui |

Un test vérifie que `core`, `ui`, `templates`, `house-style`, `agent` et `vault` n'en dépendent pas.

- **Outils MCP** : `add_remarks` (pose des remarques `fond`, `style` ou `source`), `list_remarks` (avec leur statut, pour que l'agent ne répète pas ce que tu as ignoré) et `create_illustration`. Ceux des sources sont [plus bas](#les-sources).
- **Ancrage** : citation exacte, départagée par le contexte, puis rapprochement approximatif si le passage a bougé de moins de 30 %. Au-delà, la remarque reste dans le panneau, marquée « Passage réécrit ou supprimé ».
- **Stockage** : un JSON par document dans `_tecil/remarques/`, dans le dossier du profil. Les `.md` ne sont jamais modifiés.

## Le chat

Chaque message lance `claude -p` en arrière-plan, avec le compte déjà connecté dans Claude Code : il compte dans les limites
de ton abonnement ([aide](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)).
C'est une conversation à part, elle ne voit pas celle du terminal.

- **Passage** : sélectionne du texte dans l'article, il part avec ton message.
- **Ce que l'agent peut faire** : chercher dans ton second brain et sur le web, lire tes documents OpenWriter, rattacher des sources, poser des remarques, dessiner si tu le demandes, proposer des modifications à valider. Il n'a ni terminal ni accès aux autres fichiers, et les outils d'OpenWriter qui publient, envoient ou suppriment lui sont cachés. La liste est dans `src/openwriter/chat.ts` (`STEPS`), avec ses consignes (`SYSTEM`).
- **Stockage** : `_tecil/chat/<docId>.json`, dans le dossier du profil. « Nouvelle conversation » garde l'ancienne à côté, datée.
- **Claude Code introuvable** : donne son chemin dans la variable `TECIL_CLAUDE`.

## Les sources

« Trouve des sources pour cet article, d'abord dans mes notes », dans le chat ou dans le terminal.
Les phrases sourcées sont sur fond vert, et l'onglet **Sources** (le livre) donne pour chacune le passage qui l'appuie.

- **Second brain** : `~/Documents/Second-Brain` par défaut. Autre dossier : Settings > Plugins > Tecil. Tecil le lit, sans jamais y écrire.
- **Dossiers laissés de côté** : `2-Areas` par défaut, parce que l'agent va aussi sur le web et qu'une page piégée pourrait chercher à lui faire sortir tes notes. Même endroit pour changer la liste, ou `aucun` pour tout ouvrir. Dans le terminal, Claude Code peut toujours lire ces dossiers par ses propres outils.
- **Recherche** : par mots, sans accents ni pluriels. L'agent essaie en français et en anglais.
- **Vérification** : un extrait de note est refusé s'il n'est pas dans la note. Celui d'une page web n'est pas vérifié, le panneau le rappelle.
- **Outils MCP** : `search_notes`, `read_note`, `add_sources`, `list_sources`. Une source que tu retires n'est pas reproposée.
- **Stockage** : `_tecil/sources/<docId>.json`, dans le dossier du profil. L'article n'est pas modifié : pour y mettre les liens, demande-le dans le chat.
## Les illustrations

Dans l'onglet **Illustrations** (l'image) du panneau de droite, décris la scène et choisis un format. Le style, lui, est fixe.
« Insérer » place le dessin sous le paragraphe où se trouve le curseur ; Ctrl+Z ou Cmd+Z l'enlève.
Tu peux aussi demander un dessin à l'agent : il arrive dans l'onglet, jamais directement dans le texte.

- **Clé** : [crée-la chez Google](https://aistudio.google.com/apikey), avec la facturation active (pas d'offre gratuite pour ce modèle), puis colle-la dans Settings > Plugins > Tecil. OpenWriter l'enregistre en clair dans son `config.json`. Sinon, la variable `GEMINI_API_KEY` est lue.
- **Prix** : environ 0,034 $ par dessin en 1K fin 2026, et un peu plus pour les références jointes ([tarifs](https://ai.google.dev/gemini-api/docs/pricing)).
- **Ce qui part chez Google** : la scène, les consignes de style et trois dessins de référence. Pas l'article.
- **Fond** : blanc chez Gemini, puis rendu transparent par Tecil. Un fin contour crème, invisible sur jeremn.dev en clair, garde l'encre marine lisible en sombre. Si Gemini ne rend pas un fond blanc, l'image reste telle quelle.
- **Stockage** : les images dans `_images/`, la liste dans `_tecil/illustrations/<docId>.json`. « Retirer » ne vide que la liste, l'image reste sur le disque.

**Changer le style** : tout est dans `src/house-style`. Les consignes et le modèle sont dans `index.ts`, et les PNG de `references/` comptent autant qu'elles : ce sont des dessins publiés sur jeremn.dev.

Le plugin d'images fourni avec OpenWriter 0.53.2 appelle `gemini-3.1-flash-image-preview`, [arrêté par Google le 25 juin 2026](https://ai.google.dev/gemini-api/docs/deprecations). Tecil ne s'en sert pas.

## L'aperçu

Dans le panneau, la page s'affiche à la largeur d'un téléphone ; **Agrandir** la montre à sa largeur réelle.
Elle suit la frappe, et compte les propositions en attente comme acceptées. Le brouillon n'est jamais modifié.

| | jeremn.dev | Medium |
|---|---|---|
| Style | Repris du dépôt du site | Mesures publiées par des tiers, polices proches |
| Bloquant | `{` hors code, paragraphe vide ou commençant par `import`, titre ou description hors schéma | |
| Converti | Surligné, souligné, exposant, indice : affichés comme le site les affichera | Tableaux, sous-listes, notes, titres de niveau 4 et plus, mises en forme absentes |
| À faire | Images locales, liens internes | Images, liens internes |

« Copier pour Medium » met la version convertie dans le presse-papiers, avec `[Image : description]` à la place des images.
Préfère l'import depuis l'URL de jeremn.dev : Medium renseigne alors l'URL canonique.

Le résumé, la description, les tags, `publishedAt` et `lang` viennent du frontmatter de l'article, s'ils y sont.

**Ajouter une destination** : copier un dossier de `src/templates`, puis l'ajouter à `src/templates/index.ts`.

- `template.json` : nom, largeur, limites ;
- `style.css` : le look, isolé dans un shadow DOM. Utiliser `@container`, pas `@media` ;
- `rules.ts` : ce que la plateforme change, et les alertes ;
- `index.ts` : assemble le tout, avec les polices.

Sources pour Medium : [aide, mise en forme](https://help.medium.com/hc/en-us/articles/215194537), [aide, import](https://help.medium.com/hc/en-us/articles/214550207), [typub, limites](https://lucifer1004.github.io/typub/guide/platforms/medium), [mesures typographiques](https://github.com/rapsealk/rapsealk.github.io/issues/6).

## Limites connues

- Sources : la recherche ne trouve pas les synonymes. « Notes d'abord, web ensuite » est une consigne donnée à l'agent, pas un verrou.
- Sources : si une phrase porte une remarque et une source, le clic ouvre la remarque.
- Aperçu jeremn.dev : code sans coloration, pas d'illustration d'en-tête, temps de lecture à une minute près.
- Aperçu Medium : pas comparé à une vraie page, et le collage n'a pas été essayé dans l'éditeur de Medium. L'absence de sous-listes n'est pas documentée par Medium.
- Si le style de jeremn.dev change, `src/templates/jeremn-dev/style.css` est à mettre à jour à la main.
- Chat : si un article est en « auto-accept » dans OpenWriter, les modifications s'appliquent sans validation.
- Illustrations : aucun vrai dessin n'a encore été produit, faute de clé. Les consignes de style restent à régler sur les premiers résultats.
- Illustrations : ce sont des PNG à fond blanc. Ceux de jeremn.dev sont des SVG qui suivent le thème sombre : pour l'en-tête d'un article du site, il faut encore vectoriser.
- OpenWriter n'enregistre pas ce que fait l'éditeur dans les 3 secondes qui suivent une écriture de l'agent, une validation comprise. La modification suivante rattrape tout.
- Une remarque porte sur un seul paragraphe.
- Le texte est relu via `read_pad`. Un astérisque littéral dans un paragraphe peut faire refuser une citation.

## Développer

```bash
npm test            # ancrage, tri, lecture du document, templates, chat, sources, illustrations
npm run typecheck
npm run e2e         # vrai OpenWriter + client MCP + Chrome, avec un faux Claude Code et un faux Gemini
```
