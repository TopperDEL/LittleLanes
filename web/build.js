import { build } from 'esbuild';
import { readFileSync as read, writeFileSync, mkdirSync } from 'node:fs';

const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  write: false,
  target: ['safari16', 'chrome110', 'firefox115'],
  legalComments: 'inline',
});
const fonts = [
  ['fredoka', 700],
  ['nunito', 900],
  ['nunito', 700],
];
const art = read('src/room.jpg').toString('base64');
const css =
  fonts
    .map(([font, weight]) => {
      const name = font + '-latin-' + weight + '-normal.woff2';
      const data = read('node_modules/@fontsource/' + font + '/files/' + name).toString('base64');
      return `@font-face{font-family:${font};font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
    })
    .join('\n') + read('src/ui.css', 'utf8').replace('room.jpg', 'data:image/jpeg;base64,' + art) +
  read('src/showroom.css', 'utf8') + read('src/tour.css', 'utf8');
const licenses = ['three', '@fontsource/nunito', '@fontsource/fredoka']
  .map((pkg) => pkg + '\n' + read('node_modules/' + pkg + '/LICENSE', 'utf8'))
  .join('\n');
const html = read('src/index.html', 'utf8')
  .replace('/* style */', () => css)
  .replace('/* bundle */', () => result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
  .replace('<!-- licenses -->', () => '<script type="text/plain" id="licenses">' + licenses + '</script>');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/index.html', html);
