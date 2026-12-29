# Tecil

Atelier d'écriture au-dessus d'[OpenWriter](https://github.com/travsteward/openwriter), sous forme de plugin.
Premier module : **les remarques en marge**. L'agent relit et commente, il ne touche pas au texte.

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

## Comment ça marche

| Dossier | Rôle | Dépend d'OpenWriter |
|---|---|---|
| `src/core` | Remarques, ancrage des passages, tri des propositions | Non |
| `src/ui` | Panneau React, piloté uniquement par ses props | Non |
| `src/openwriter` | Outils MCP, routes, stockage, surlignage | Oui |

Un test vérifie que `core` et `ui` n'en dépendent pas.

- **Outils MCP** : `add_remarks` (pose des remarques `fond`, `style` ou `source`) et `list_remarks` (avec leur statut, pour que l'agent ne répète pas ce que tu as ignoré).
- **Ancrage** : citation exacte, départagée par le contexte, puis rapprochement approximatif si le passage a bougé de moins de 30 %. Au-delà, la remarque reste dans le panneau, marquée « Passage réécrit ou supprimé ».
- **Stockage** : un JSON par document dans `_tecil/remarques/`, dans le dossier du profil. Les `.md` ne sont jamais modifiés.

## Limites connues

- Une remarque porte sur un seul paragraphe.
- Le texte est relu via `read_pad`. Un astérisque littéral dans un paragraphe peut faire refuser une citation.

## Développer

```bash
npm test            # ancrage, tri, lecture du document
npm run typecheck
npm run e2e         # vrai OpenWriter + client MCP + Chrome
```
