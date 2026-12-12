import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../docs/', import.meta.url));
const out = resolve(process.argv[2] || root);
const escape = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = value => escape(value).replace(
  /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(((?:\.\.\/)?[\w/-]+\.md)\)/g,
  (match, code, bold, label, href) => code ? '<code>' + code + '</code>' :
    bold ? '<strong>' + bold + '</strong>' : '<a href="' + href + '">' + label + '</a>'
);

for (const lang of ['en', 'ja']) {
  const source = await readFile(resolve(root, 'codelab-' + lang + '.md'), 'utf8');
  const [title, ...blocks] = source.trim().replace(/\r\n/g, '\n').split(/\n\n/);
  const sections = [];
  const content = blocks.map(block => {
    if (block.startsWith('```')) return '<pre><code>' + escape(block.split('\n').slice(1, -1).join('\n')) + '</code></pre>';
    if (!block.startsWith('## ')) return '<p>' + inline(block) + '</p>';
    const id = 'lesson-' + (sections.length + 1);
    const label = inline(block.slice(3));
    sections.push('<li><a href="#' + id + '">' + label.replace(/^\d+\.\s+/, '') + '</a></li>');
    return '<h2 id="' + id + '">' + label + '</h2>';
  });
  const other = lang === 'en' ? 'ja' : 'en';
  const heading = escape(title.slice(2));
  const contents = lang === 'en' ? 'Lessons' : 'レッスン一覧';
  const back = lang === 'en' ? 'Open Deadline Lens' : 'Deadline Lensを開く';
  await writeFile(resolve(out, 'codelab-' + lang + '.html'), `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${heading}</title><link rel="stylesheet" href="../styles.css"></head>
<body><main class="codelab-page">
<header class="panel"><p><a href="../index.html">${back}</a> · <a href="./codelab-${other}.html" hreflang="${other}">${other === 'en' ? 'English' : '日本語'}</a></p><h1>${heading}</h1><nav aria-label="${contents}"><ol>${sections.join('')}</ol></nav></header>
<article class="panel">${content.join('\n')}</article>
</main></body></html>\n`);
}
