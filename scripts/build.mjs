// Compiles the CSS into assets/css/ and stamps ?v=<content hash> on local CSS/JS
// references so those files can be cached as immutable.
// Run `npm run build` after editing HTML classes, src/*.css or assets/js/*.js, then commit the result.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

for (const [input, output] of [
  ['src/site.css', 'assets/css/site.css'],
  ['src/investors.css', 'assets/css/investors.css'],
]) {
  if (!existsSync(input)) continue;
  execFileSync('npx', ['tailwindcss', '-c', 'tailwind.config.js', '-i', input, '-o', output, '--minify'], { stdio: 'inherit' });
}

for (const page of ['index.html', 'investors.html', '404.html']) {
  if (!existsSync(page)) continue;
  const html = readFileSync(page, 'utf8');
  const stamped = html.replace(/(\/assets\/(?:css|js)\/[\w.-]+\.(?:css|js))(?:\?v=\w+)?/g, (_, file) => {
    const hash = createHash('sha256').update(readFileSync('.' + file)).digest('hex').slice(0, 10);
    return `${file}?v=${hash}`;
  });
  if (stamped !== html) writeFileSync(page, stamped);
}
