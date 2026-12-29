/**
 * Relit le format compact de `read_pad` (`[type:id] texte`, une ligne par nœud) pour en tirer
 * le texte brut de chaque bloc : c'est la seule lecture du document offerte à un plugin serveur.
 */

const NODE_LINE = /^(\s*)\[([a-z]+\d*):([\w-]+)\] ?(.*)$/i;

/** Retire la syntaxe Markdown en ligne. Un élément sans texte devient U+FFFC, comme dans l'éditeur. */
export function plain(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '\uFFFC')
    .replace(/\[\^[^\]]+\]/g, '\uFFFC')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|~~|\+\+|==)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/\*(?=\S)([^*]+?)(?<=\S)\*/g, '$1');
}

export function readBlocks(compact: string): string[] {
  const body = compact.slice(compact.indexOf('\n---\n') + 5);
  const blocks: string[] = [];
  let code: string[] | null = null;
  let codeIndent = '';
  for (const line of body.split('\n')) {
    if (code) {
      if (line === `${codeIndent}  \`\`\``) {
        blocks.push(code.join('\n'));
        code = null;
      } else code.push(line.slice(codeIndent.length + 2));
      continue;
    }
    const node = NODE_LINE.exec(line);
    if (!node) {
      // Suite d'un paragraphe coupé par un saut de ligne ; les notes de fin de `read_pad` passent aussi ici, sans gêner.
      if (blocks.length) blocks[blocks.length - 1] += '\n' + plain(line);
      continue;
    }
    const text = node[4]!;
    if (text.startsWith('```')) {
      code = [];
      codeIndent = node[1]!;
    } else if (text.startsWith('| ')) blocks.push(...text.slice(2, -2).split(' | ').map(plain));
    else blocks.push(plain(text.replace(/^\[[ x]\] /, '').replace(/^\[\^[^\]]+\]: /, '')));
  }
  return blocks;
}
