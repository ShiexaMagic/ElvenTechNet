// Generates every image in assets/img/ (plus favicons, logo.png) from the masters in src/img/.
// Generated files are cached for a year: when a picture changes, give it a new name.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const SRC = 'src/img';
const OUT = 'assets/img';
mkdirSync(OUT, { recursive: true });

// name: responsive AVIF + WebP at these widths
const responsive = {
  'hero.jpg': [640, 1024, 1600, 2200],
  'storage-container.png': [640, 1024, 1600],
  'scene-material.png': [640, 1200],
  'scene-custom.png': [640, 1200],
};
for (const [file, widths] of Object.entries(responsive)) {
  if (!existsSync(`${SRC}/${file}`)) { console.warn(`skipped ${file}: no master`); continue; }
  const name = file.replace(/\.\w+$/, '');
  for (const width of widths) {
    const img = sharp(`${SRC}/${file}`).resize({ width, withoutEnlargement: true });
    await img.clone().avif({ quality: 50 }).toFile(`${OUT}/${name}-${width}.avif`);
    await img.clone().webp({ quality: 74 }).toFile(`${OUT}/${name}-${width}.webp`);
  }
}

// Fixed-size crops: [master, output, width, height, position]
const crops = [
  ['material-video.jpg', 'preview-material-video', 384, 224],
  ['datasheet.png', 'preview-datasheet', 384, 224, 'top'],
  ['case-studies.png', 'preview-case-studies', 384, 224],
  ['battery-test.jpg', 'preview-battery-test', 384, 224],
  ['uniform-test.jpg', 'preview-uniform-test', 384, 224],
  ['stunt.jpg', 'preview-stunt', 384, 224],
  ...['gallery-containment.jpg', 'gallery-testing.jpg', 'gallery-sheet.jpg', 'gallery-installation.jpg']
    .map((f) => [f, f.replace(/\.\w+$/, ''), 640, 640]),
  ...['farid', 'vamekh', 'sandro', 'bella', 'giorgi', 'levan']
    .map((n) => [`team-${n}.jpg`, `team-${n}`, 800, 512, 'top']),
];
for (const [file, name, width, height, position = 'centre'] of crops) {
  if (!existsSync(`${SRC}/${file}`)) { console.warn(`skipped ${file}: no master`); continue; }
  await sharp(`${SRC}/${file}`).rotate().resize(width, height, { fit: 'cover', position }).webp({ quality: 74 }).toFile(`${OUT}/${name}.webp`);
}

// Social card
await sharp(`${SRC}/storage-container.png`).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 80, mozjpeg: true }).toFile(`${OUT}/og.jpg`);

// Logo and favicons
const logo = `${SRC}/logo.png`;
await sharp(logo).resize({ height: 96 }).webp({ quality: 90 }).toFile(`${OUT}/logo-96.webp`);
await sharp(logo).resize({ height: 512 }).png({ palette: true }).toFile('logo.png');
const square = (size, background) => sharp(logo).trim().resize(size, size, { fit: 'contain', background }).png().toBuffer();
const white = { r: 255, g: 255, b: 255, alpha: 1 };
const mark = await square(148, white);
await sharp(mark).extend({ top: 16, bottom: 16, left: 16, right: 16, background: white }).png().toFile('apple-touch-icon.png');
const png = await square(32, { r: 0, g: 0, b: 0, alpha: 0 });
const ico = Buffer.alloc(22); // ICO container holding one 32px PNG
ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4);
ico[6] = 32; ico[7] = 32;
ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(png.length, 14); ico.writeUInt32LE(22, 18);
writeFileSync('favicon.ico', Buffer.concat([ico, png]));
