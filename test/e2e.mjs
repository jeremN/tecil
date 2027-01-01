// Bout en bout : un vrai OpenWriter, un vrai client MCP, un vrai navigateur. `npm run e2e`
// Utilise Chrome installé sur la machine, ou CHROME_PATH. CAPTURES=dossier garde des images.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { chromium } from 'playwright-core';

const NAME = 'openwriter-plugin-tecil';
const PORT = 5077;
const base = `http://localhost:${PORT}`;
const data = mkdtempSync(join(tmpdir(), 'tecil-'));
const captures = process.env.CAPTURES;

const installed = join(data, 'plugins/node_modules', NAME);
mkdirSync(installed, { recursive: true });
cpSync('package.json', join(installed, 'package.json'));
cpSync('dist', join(installed, 'dist'), { recursive: true });

const brain = join(data, 'Second-Brain');
const notes = {
  '3-Resources/AI & Agents/Fiabilité des agents.md': '---\nsource: x-bookmark\n---\n# Fiabilité\n\n- En production, **les tests de résultat** ne voient pas la dérive des agents. [Étude](https://exemple.fr/etude)\n',
  '3-Resources/Cuisine.md': 'Une recette de tarte.\n',
  '2-Areas/Santé.md': 'Agents, tests et fiabilité : note privée.\n',
};
for (const [path, text] of Object.entries(notes)) {
  mkdirSync(join(brain, path, '..'), { recursive: true });
  writeFileSync(join(brain, path), text);
}

const ARTICLE = `Tester un agent, ce n'est pas tester une fonction.

La plupart des équipes **testent leurs agents** comme du code classique. Elles écrivent une entrée, vérifient une sortie, et passent à la suite.

## Le piège

Un agent qui passe ses tests est un agent fiable. C’est ce que 90 % des équipes pensent, et c'est assez faux pour la bonne raison que les tests ne vérifient que le résultat.

- Le coût dérive
- La latence aussi

Les tests vérifient un résultat, pas la façon d'y arriver.`;

const RICHE = `Un aperçu fidèle montre ce que la plateforme garde, et ce qu'elle perd.

## Les outils

| Outil | Prix |
| --- | --- |
| Tecil | 0 € |

- Un
  - Deux

Le code \`{a}\` passe, mais {pas ceci}.`;

// Remplace Gemini : même adresse, même format, et un dessin de référence en guise de réponse.
const asked = [];
const gemini = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  const { parts } = JSON.parse(body).contents[0];
  asked.push({ url: req.url, key: req.headers['x-goog-api-key'], references: parts.filter((p) => p.inlineData).length, text: parts.at(-1).text });
  const fails = /panne/.test(parts.at(-1).text);
  await new Promise((r) => setTimeout(r, 400));
  res.writeHead(fails ? 429 : 200, { 'Content-Type': 'application/json' });
  const data = readFileSync(`src/house-style/references/${/haltère/.test(parts.at(-1).text) ? 'learning-go-in-2026' : 'from-logs-to-evals'}.png`).toString('base64');
  res.end(JSON.stringify(fails ? { error: { message: 'Quota exceeded' } } : { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data } }] } }] }));
});
await new Promise((r) => gemini.listen(0, '127.0.0.1', r));

async function start() {
  const client = new Client({ name: 'tecil-e2e', version: '1' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['node_modules/openwriter/dist/bin/pad.js', '--port', String(PORT), '--no-open'],
      env: { ...process.env, OW_DATA_DIR: data, TECIL_SECOND_BRAIN: brain, TECIL_CLAUDE: resolve('test/fake-claude.mjs'), TECIL_GEMINI_URL: `http://127.0.0.1:${gemini.address().port}`, GEMINI_API_KEY: '' },
      stderr: 'ignore',
    }),
  );
  await until(async () => (await fetch(`${base}/api/plugins`).catch(() => null))?.ok, 'serveur démarré');
  return client;
}

async function until(fn, what, ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await fn()) return;
  assert.fail(`Délai dépassé : ${what}`);
}

const post = (path, body) =>
  fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());

let client = await start();
let browser;
try {
  assert.equal((await post('/api/plugins/enable', { name: NAME })).success, true);
  await client.close();
  await until(async () => !(await fetch(`${base}/api/plugins`).catch(() => null)), 'serveur arrêté');
  client = await start(); // OpenWriter ne sert l'interface d'un plugin qu'au démarrage suivant son activation
  const call = async (name, args = {}) => (await client.callTool({ name, arguments: args })).content.map((c) => c.text).join('\n');
  const ok = (label) => console.log(`✓ ${label}`);

  const { tools } = await client.listTools();
  for (const t of ['add_remarks', 'list_remarks', 'search_notes', 'read_note', 'add_sources', 'list_sources', 'create_illustration']) assert(tools.some((x) => x.name === t), t);
  ok("l'agent voit les outils");

  await call('create_document', { title: 'Tester ses agents', content_type: 'document' });
  const docId = /\b[0-9a-f]{8}\b/.exec((await call('list_documents')).split('Tester ses agents').join(' '))[0];
  await call('populate_document', { docId, content: ARTICLE });
  await call('switch_document', { docId });

  browser = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }), args: process.env.CI ? ['--no-sandbox'] : [] });
  const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/api\/mcp-call/.test(m.location().url) && errors.push(m.text()));
  const editor = page.locator('.ProseMirror').first();
  const cards = page.locator('.rq-card');
  const mdFile = () => readdirSync(data, { recursive: true }).filter((f) => f.endsWith('.md')).map((f) => join(data, f)).find((f) => readFileSync(f, 'utf8').includes('## Le piège'));
  const marked = () => page.locator('.rq-mark').evaluateAll((els) => new Set(els.map((e) => e.dataset.markId)).size);

  await page.goto(base);
  await editor.getByText('Tester un agent').waitFor();
  await page.getByText(/^Accept all$/i).first().click();
  await until(async () => /pending: 0/.test(await call('read_pad', { docId })), 'brouillon accepté');
  const before = await editor.innerText();

  const twice = { kind: 'style', quote: 'assez faux pour la bonne raison que', body: 'Tournure lourde. « Faux, car » suffirait.' };
  const result = JSON.parse(
    await call('add_remarks', {
      docId,
      remarks: [
        { kind: 'fond', quote: 'Un agent qui passe ses tests est un agent fiable', body: "Tu énonces l'idée reçue avant de la démentir. Un lecteur pressé retiendra l'inverse de ton propos." },
        { kind: 'source', quote: "C'est ce que 90 % des équipes pensent", body: "D'où vient ce chiffre ? Sans source, il fragilise l'argument." },
        twice,
        { kind: 'style', quote: 'testent leurs agents comme du code', body: 'Tu répètes « tester » dans deux phrases de suite.' },
        { kind: 'fond', quote: 'une phrase absente du texte', body: 'Refusée.' },
      ],
    }),
  );
  assert.equal(result.added.length, 4);
  assert.deepEqual(result.rejected.map((r) => r.index), [4]);
  ok('quatre remarques posées, la citation inventée est refusée');

  await until(async () => (await marked()) === 4, 'quatre passages surlignés');
  assert.equal(await editor.innerText(), before);
  ok("surlignage en direct, texte intact");

  await page.getByText('Voir', { exact: true }).click();
  await cards.first().waitFor();
  assert.equal(await cards.count(), 4);
  assert.match(await cards.first().innerText(), /répètes/);
  await page.locator('.rq-mark[data-kind=source]').first().click();
  await page.locator('.rq-card[data-kind=source][data-active]').waitFor();
  ok('panneau dans l’ordre du texte, clic dans le texte → carte');

  if (captures) {
    await page.getByText('4 nouvelles remarques').waitFor({ state: 'detached', timeout: 10000 });
    await page.screenshot({ path: join(captures, 'clair.png') });
    await page.evaluate(() => document.documentElement.setAttribute('data-mode', 'dark'));
    await page.screenshot({ path: join(captures, 'sombre.png') });
  }

  await page.evaluate(() => {
    const p = [...document.querySelectorAll('.ProseMirror p')].find((e) => e.textContent.startsWith('Un agent qui'));
    p.closest('.ProseMirror').focus();
    getSelection().collapse(document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode(), 9);
  });
  await page.waitForTimeout(100);
  await page.keyboard.type('bien ');
  await page.getByText('Passage retouché depuis').waitFor();
  assert.equal(await marked(), 4);
  ok('le passage retouché est suivi');

  await cards.filter({ hasText: 'Tournure lourde' }).getByText('Ignorer').click();
  await page.getByText('Classées 1').waitFor();
  await cards.filter({ hasText: 'Tu répètes' }).getByText('Traitée').click();
  await page.getByText('Classées 2').waitFor();
  const statuses = JSON.parse(await call('list_remarks', { docId })).remarks.map((r) => r.status).sort();
  assert.deepEqual(statuses, ['done', 'ignored', 'open', 'open']);
  assert.equal(JSON.parse(await call('add_remarks', { docId, remarks: [twice] })).added.length, 0);
  ok("l'agent voit tes décisions et ne repose pas une remarque ignorée");

  await page.reload();
  await until(async () => (await marked()) === 2, 'remarques conservées');
  const files = readdirSync(data, { recursive: true }).filter((f) => f.endsWith('.md'));
  assert(files.length && files.every((f) => !readFileSync(join(data, f), 'utf8').includes('Tournure lourde')));
  ok('conservées après rechargement, rien dans les .md');

  // ---- Chat, avec un faux Claude Code (test/fake-claude.mjs) ----

  const tab = page.getByRole('tab', { name: 'Chat', exact: true });
  const log = page.getByRole('log');
  const input = page.getByLabel("Message à l’agent");
  const replies = page.locator('.ch-agent:not([data-live])');
  const chatFile = () => join(data, readdirSync(data, { recursive: true }).find((f) => f.endsWith(join('chat', `${docId}.json`))));
  await tab.click();
  await page.getByText('Parle de ton article').waitFor();
  await editor.getByText('Le coût dérive').click({ clickCount: 3 });
  await page.locator('.ch-quote').getByText('Le coût dérive').waitFor();
  await input.fill('Que penses-tu de ce passage ?');
  await input.press('Enter');
  await replies.first().waitFor();
  const first = await replies.first().innerText();
  assert.match(first, /Lit l'article\s+Pose des remarques en marge\s+Passage : Le coût dérive\. Suite : non\. Rappel : false/);
  assert.equal(await input.inputValue(), '');
  assert.equal(await page.locator('.ch-quote').count(), 0);
  assert.equal(await log.locator('img').count(), 0);
  assert.equal(await log.getByRole('link', { name: 'la source' }).getAttribute('target'), '_blank');
  await until(async () => (await marked()) === 3, 'remarque du chat surlignée');
  ok('chat : le passage sélectionné part avec la question, la remarque arrive en marge');
  if (captures) await page.screenshot({ path: join(captures, 'chat.png') });

  await input.fill('Et ensuite ?');
  await page.getByRole('button', { name: 'Envoyer' }).click();
  await until(async () => (await replies.count()) === 2, 'deuxième réponse');
  assert.match(await replies.nth(1).innerText(), /Passage : aucun\. Suite : session-1/);
  writeFileSync(chatFile(), JSON.stringify({ ...JSON.parse(readFileSync(chatFile(), 'utf8')), sessionId: 'perdue' }));
  await input.fill('Encore là ?');
  await input.press('Enter');
  await until(async () => (await replies.count()) === 3, 'troisième réponse');
  assert.match(await replies.nth(2).innerText(), /Suite : non\. Rappel : true/);
  ok('la conversation continue, même si Claude Code a perdu la sienne');

  await input.fill('Fais une réponse longue');
  await input.press('Enter');
  await log.getByText('Je commence.').waitFor();
  assert.equal((await fetch(`${base}/api/tecil/chat/${docId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"text":"x"}' })).status, 409);
  await page.reload();
  await editor.getByText('Tester un agent').waitFor();
  if (!(await tab.getAttribute('aria-selected').then((v) => v === 'true'))) await tab.click();
  await log.getByText('Je commence.').waitFor();
  await page.getByRole('button', { name: 'Arrêter' }).click();
  await log.getByText('Réponse arrêtée').waitFor();
  await input.fill('Simule une panne');
  await input.press('Enter');
  await log.getByText('Not logged in').waitFor();
  ok('réponse retrouvée après rechargement, arrêt, erreur affichée');

  await input.fill('Réécris le premier point');
  await input.press('Enter');
  await editor.getByText('Un test juge le résultat').waitFor();
  assert.match(await call('read_pad', { docId }), /pending: [1-9]/);
  await log.getByText('Proposition faite.').waitFor(); // sans changer d'onglet : le chat reste ouvert
  // j, k, a et r pilotent la relecture d'OpenWriter : tapés dans le chat, ils ne doivent rien valider.
  await input.pressSequentially('jark');
  assert.equal(await input.inputValue(), 'jark');
  assert.match(await call('read_pad', { docId }), /pending: [1-9]/);
  ok('une réécriture arrive en proposition, à valider, et le chat reste ouvert');

  await page.getByRole('button', { name: 'Nouvelle conversation' }).click();
  await page.getByText('Parle de ton article').waitFor();
  ok('nouvelle conversation');
  // Une proposition laissée en attente ramènerait OpenWriter à son onglet de relecture pendant la suite.
  await page.getByRole('tab', { name: 'Review', exact: true }).click();
  await page.getByText(/^Accept all$/i).first().click();
  await until(async () => /pending: 0/.test(await call('read_pad', { docId })), 'proposition acceptée');

  // ---- Sources ----

  const found = JSON.parse(await call('search_notes', { query: 'fiabilite des agent' }));
  const [notePath] = Object.keys(notes);
  assert.deepEqual(found.notes.map((n) => n.path), [notePath]);
  assert.deepEqual(found.notes[0].urls, ['https://exemple.fr/etude']);
  assert.deepEqual(found.hidden_folders, ['2-Areas']);
  for (const path of ['2-Areas/Santé.md', '../config.json']) assert.match(await call('read_note', { path }), /introuvable/);
  ok('recherche dans le second brain, dossier privé invisible');

  const claim = "C'est ce que 90 % des équipes pensent";
  const web = { quote: claim, title: 'Enquête 2026', url: 'https://exemple.fr/enquete', excerpt: '90 % des équipes interrogées', why: 'Donne le chiffre, sur 200 équipes.' };
  const sourced = JSON.parse(
    await call('add_sources', {
      docId,
      sources: [web, { ...web, note: notePath, url: undefined, excerpt: 'une phrase que la note ne contient pas' }, { ...web, url: 'javascript:alert(1)' }, { ...web, quote: 'absent du texte' }],
    }),
  );
  assert.equal(sourced.added.length, 1);
  assert.deepEqual(sourced.rejected.map((r) => r.index), [1, 2, 3]);
  ok('extrait inventé, adresse douteuse et phrase absente refusés');

  await tab.click();
  await input.fill('Trouve des sources');
  await input.press('Enter');
  await log.getByText('Une source rattachée').waitFor();
  assert.match(await replies.last().innerText(), /Cherche dans tes notes : agents fiabilité tests\s+Lit la note « Fiabilité des agents »\s+Rattache des sources/);
  const sourceMarks = () => page.locator('.sr-mark').evaluateAll((els) => new Set(els.map((e) => e.dataset.markId)).size);
  await until(async () => (await sourceMarks()) === 2, 'deux phrases sourcées');
  await page.locator('.sr-mark').last().click();
  const sources = page.locator('.sr-card');
  await page.locator('.sr-card[data-active]', { hasText: 'Fiabilité des agents' }).waitFor();
  assert.equal(await sources.count(), 2);
  assert.match(await sources.first().innerText(), /90 %[^]*Enquête 2026[^]*à vérifier sur la page/);
  assert.match(await sources.last().innerText(), /Extrait retrouvé dans ta note/);
  assert.equal(await sources.last().getByRole('link', { name: 'Ouvrir la note' }).getAttribute('href'), `obsidian://open?path=${encodeURIComponent(join(brain, notePath))}`);
  assert.match(await page.locator('.sr-brain').innerText(), /^2 notes dans .*Second-Brain\. Laissés de côté : 2-Areas$/);
  ok('chat → notes → source sur sa phrase, clic dans le texte → carte');
  if (captures) await page.screenshot({ path: join(captures, 'sources.png') });

  // La même phrase porte aussi une remarque : c'est elle qui répond au clic.
  await page.locator('.rq-mark[data-kind=source]').first().click();
  await page.locator('.rq-card[data-kind=source][data-active]').waitFor();
  await page.getByRole('tab', { name: 'Sources', exact: true }).click();
  await sources.first().getByText('Retirer').click();
  await page.getByText('Retirées 1').waitFor();
  assert.equal(await sourceMarks(), 1);
  assert.match(await call('add_sources', { docId, sources: [web] }), /a retiré cette source/);
  await post('/api/plugins/config', { name: NAME, config: { 'second-brain': join(data, 'absent') } });
  assert.match(await call('search_notes', { query: 'agents' }), /Second brain introuvable/);
  await post('/api/plugins/config', { name: NAME, config: { 'second-brain': brain } });
  ok('une source retirée ne revient pas, un dossier absent est expliqué');
  // ---- Illustrations, avec un faux Gemini ----

  const hiddenTabs = await page.locator('.rail-icon-strip').evaluate((strip) => {
    const box = strip.getBoundingClientRect();
    return [...strip.children].filter((b) => b.getBoundingClientRect().left < box.left || b.getBoundingClientRect().right > box.right).length;
  });
  assert.equal(hiddenTabs, 0);
  await page.getByRole('tab', { name: 'Illustrations', exact: true }).click();
  const scene = page.getByLabel('Que montre le dessin ?');
  const drawings = page.locator('.il li');
  await page.getByText('Il manque une clé Gemini').waitFor();
  await scene.fill('Le personnage lit un journal à la loupe.');
  await scene.press('Enter');
  await page.getByText('Il manque une clé Gemini. Ajoute-la').waitFor();
  assert.equal(asked.length, 0);
  // Chrome note lui-même le refus voulu dans la console.
  assert.match(errors.splice(0).join(), /^[^,]*409 \(Conflict\)$/);
  await post('/api/plugins/config', { name: NAME, config: { 'gemini-api-key': 'cle-de-test' } });
  assert(!(await (await fetch(`${base}/api/available-plugins`)).text()).includes('cle-de-test'));
  await page.getByRole('button', { name: 'Dessiner' }).click();
  await page.getByText('Dessin en cours…').waitFor();
  await drawings.first().waitFor();
  assert.equal(await scene.inputValue(), '');
  assert.equal(await page.locator('.il-key').count(), 0);
  assert.equal(asked[0].url, '/v1beta/models/gemini-nano-banana-2.1:generateContent');
  assert.equal(asked[0].key, 'cle-de-test');
  assert.equal(asked[0].references, 3);
  assert.match(asked[0].text, /Style:[^]*Scene to draw:\nLe personnage lit un journal/);
  await until(() => drawings.first().locator('img').evaluate((i) => i.naturalWidth > 0), 'dessin affiché');
  const corner = await drawings.first().locator('img').evaluate((i) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
    ctx.drawImage(i, 0, 0);
    return ctx.getImageData(0, 0, 1, 1).data[3];
  });
  assert.equal(corner, 0);
  ok('illustration : clé prise en compte sans redémarrer, style et références joints');

  // OpenWriter ignore l'éditeur pendant 3 s après une écriture de l'agent, ici la réécriture du chat.
  await page.waitForTimeout(3100);
  await editor.getByText('Le piège').click();
  await drawings.first().getByRole('button', { name: 'Insérer' }).click();
  await editor.locator('h2 + img').waitFor();
  await until(async () => /!\[Le personnage lit un journal à la loupe\.\]\(\/_images\/tecil-/.test(readFileSync(mdFile(), 'utf8')), 'image enregistrée');
  if (captures) await page.screenshot({ path: join(captures, 'illustrations.png') });
  // À l'enregistrement, OpenWriter peut renuméroter un bloc réécrit par l'agent : il compte alors pour une annulation.
  await editor.press('ControlOrMeta+z');
  if (await editor.locator('h2 + img').count()) await editor.press('ControlOrMeta+z');
  await editor.locator('h2 + img').waitFor({ state: 'detached' });
  ok('insérée sous le bloc du curseur, enregistrée, annulable');

  await scene.fill('Une panne');
  await page.getByRole('button', { name: 'Dessiner' }).click();
  await page.locator('.il-error').getByText('facturation active').waitFor();
  await drawings.first().getByRole('button', { name: 'Reprendre' }).click();
  assert.match(await scene.inputValue(), /journal/);
  await tab.click();
  await input.fill('Dessine une haltère');
  await input.press('Enter');
  await log.getByText('Dessin prêt.').waitFor();
  await log.getByText('Dessine une illustration').waitFor();
  await page.getByRole('tab', { name: 'Illustrations', exact: true }).click();
  await until(async () => (await drawings.count()) === 2, 'dessin demandé dans le chat');
  assert.match(await scene.inputValue(), /journal/);
  assert.equal(await editor.locator('img').count(), 0);
  await drawings.nth(1).getByRole('button', { name: 'Retirer' }).click();
  await until(async () => (await drawings.count()) === 1, 'dessin retiré');
  assert.equal(readdirSync(data, { recursive: true }).filter((f) => f.includes(join('_images', 'tecil-'))).length, 2);
  ok("erreur expliquée, dessin demandé dans le chat, jamais inséré tout seul");

  await call('create_document', { title: 'Aperçu riche', content_type: 'document' });
  const richId = /\b[0-9a-f]{8}\b/.exec((await call('list_documents')).split('Aperçu riche').join(' '))[0];
  await call('populate_document', { docId: richId, content: RICHE });
  await call('switch_document', { docId: richId });
  await editor.getByText('Un aperçu fidèle').waitFor();
  await page.getByRole('tab', { name: 'Aperçu', exact: true }).click();
  const preview = page.locator('.ap > .ap-page');
  const alerts = page.locator('.ap-alerts');
  await preview.locator('table').waitFor();
  await page.getByText(/^Aperçu avec .* en attente/).waitFor();
  assert.match(await alerts.innerText(), /Accolade/);
  assert.equal(await preview.locator('header h1').innerText(), 'Aperçu riche');
  ok('aperçu jeremn.dev : titre, tableau, accolade signalée');

  await page.getByRole('button', { name: 'Medium', exact: true }).click();
  await preview.locator('li', { hasText: 'Prix' }).waitFor();
  assert.equal(await preview.locator('table, li li').count(), 0);
  assert.match(await alerts.innerText(), /1 tableau converti[^]*1 liste imbriquée/);
  ok('aperçu Medium : tableau en liste, liste à plat');

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await page.getByRole('button', { name: 'Copier pour Medium' }).click();
  await page.getByText('Article copié').waitFor();
  const copied = await page.evaluate(async () => (await (await navigator.clipboard.read())[0].getType('text/html')).text());
  assert.match(copied, /<h1[^>]*>Aperçu riche<\/h1>[^]*Prix/);
  ok('copie pour Medium, titre compris');

  // Tant qu'une proposition attend, un clic dans le texte ramène OpenWriter à son onglet de relecture.
  await page.getByRole('tab', { name: 'Review', exact: true }).click();
  await page.getByText(/^Accept all$/i).first().click();
  await page.getByRole('tab', { name: 'Aperçu', exact: true }).click();
  await editor.getByText('Un aperçu fidèle').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Vraiment.');
  await preview.getByText('Vraiment.').waitFor();
  ok("l'aperçu suit la frappe");

  // Une illustration doit tenir dans les deux aperçus, et laisser sa place dans la copie.
  await page.getByRole('tab', { name: 'Illustrations', exact: true }).click();
  await scene.fill('Le personnage trie des outils.');
  await page.getByRole('button', { name: 'Dessiner' }).click();
  await drawings.first().waitFor();
  await editor.getByText('Un aperçu fidèle').click();
  await drawings.first().getByRole('button', { name: 'Insérer' }).click();
  await editor.locator('p + img').waitFor();
  await page.getByRole('tab', { name: 'Aperçu', exact: true }).click();
  const picture = preview.locator('img[alt="Le personnage trie des outils."]');
  const fits = () => picture.evaluate((i) => i.naturalWidth > 0 && i.getBoundingClientRect().right <= i.getRootNode().host.getBoundingClientRect().right);
  await picture.waitFor();
  await until(fits, 'illustration dans Medium');
  assert.match(await alerts.innerText(), /1 image à ajouter à la main/);
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.getByRole('button', { name: 'Copier pour Medium' }).click();
  await until(() => page.evaluate(async () => (await navigator.clipboard.readText()).includes('[Image : Le personnage trie des outils.]')), 'place marquée dans la copie');
  await page.getByRole('button', { name: 'jeremn.dev', exact: true }).click();
  await until(fits, 'illustration dans jeremn.dev');
  assert.match(await alerts.innerText(), /1 image locale à copier/);
  if (captures) {
    for (const mode of ['clair', 'sombre']) {
      if (mode === 'sombre') await page.evaluate(() => document.documentElement.setAttribute('data-mode', 'dark'));
      await picture.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(captures, `apercu-illustration-${mode}.png`) });
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-mode', 'light'));
  }
  await page.getByRole('button', { name: 'Medium', exact: true }).click();
  ok('illustration visible dans les deux aperçus, place marquée dans la copie');

  await page.getByRole('button', { name: 'Agrandir' }).click();
  const large = page.locator('.ap-dialog .ap-page');
  await large.waitFor();
  assert.equal(await large.locator('header h1').evaluate((e) => getComputedStyle(e).fontSize), '42px');
  if (captures) await page.screenshot({ path: join(captures, 'apercu-medium.png') });
  await page.keyboard.press('Escape');
  await large.waitFor({ state: 'hidden' });
  assert(await preview.isVisible());
  ok('agrandi à la largeur réelle, Échap ne ferme que la fenêtre');

  assert.deepEqual(errors, []);
  ok('aucune erreur dans la console');
} finally {
  await browser?.close();
  await client.close();
  gemini.close();
  rmSync(data, { recursive: true, force: true });
}
