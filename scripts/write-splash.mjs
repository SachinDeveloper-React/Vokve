/**
 * Draws the iOS launch screen's pictures from the brand art, into
 * ios/vokve/Images.xcassets (LaunchScreen.storyboard lays them out):
 *
 *   SplashMark      the arrow-and-walker on a transparent field, from the
 *                   classic icon (light) and the night icon (dark), so the
 *                   splash shows the same mark the phone's home screen does
 *   SplashWordmark  the two-tone VOKVE logo (the admin panel's copy of it)
 *
 * Both are cut from art that already exists rather than redrawn, so a
 * change of logo is a change of those files and a run of this script:
 * `npm run splash:ios`. The colours (SplashBackground, SplashTagline) are
 * plain colour sets beside them, edited by hand.
 *
 * iOS keeps a copy of an app's launch screen and does not always notice a
 * new one: on a phone that had the app, delete it (or restart the phone)
 * before judging a change here.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const catalogDir = path.join(root, 'ios/vokve/Images.xcassets');

/** Same as write-app-icons.mjs: sharp comes with the admin panel's install. */
function loadSharp() {
  for (const from of [root, path.join(root, 'vokve-crm')]) {
    try {
      return createRequire(path.join(from, 'package.json'))('sharp');
    } catch {
      // try the next one
    }
  }
  throw new Error('sharp is not installed. Run `npm install` in vokve-crm (or add sharp to this app) and try again.');
}
const sharp = loadSharp();

/** On-screen sizes, in points. The storyboard's constraints use the same numbers. */
const MARK_WIDTH = 112;
const WORDMARK_WIDTH = 168;
const SCALES = [1, 2, 3];

const ART = {
  markLight: path.join(root, 'assets/app-icons/base/Vokve_Base_Original_Square_1024.png'),
  markDark: path.join(root, 'assets/app-icons/base/Vokve_Base_Dark_Square_1024.png'),
  wordLight: path.join(root, 'vokve-crm/public/logo/vokve-logo-light.png'),
  wordDark: path.join(root, 'vokve-crm/public/logo/vokve-logo-dark.png'),
};

/**
 * The mark with its square field taken away.
 *
 * Only the field around the arrow goes: the walker is the field's colour
 * too, but it sits inside the arrow, so a fill from the edges never reaches
 * it and it stays solid (white in the light art, black in the dark). The
 * antialiased rim between field and arrow is un-blended from the field
 * colour, so the edge stays smooth on any background.
 */
async function cutMark(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const ch = info.channels;
  const field = [data[0], data[1], data[2]];
  // The arrow's ink is the field's opposite: near-black on white, white on near-black.
  const ink = field[0] > 128 ? 10 : 255;
  const span = Math.abs(ink - field[0]);
  const at = (x, y) => (y * width + x) * ch;
  const isField = i => Math.max(Math.abs(data[i] - field[0]), Math.abs(data[i + 1] - field[1]), Math.abs(data[i + 2] - field[2])) < 8;

  // Flood the field in from the border.
  const outside = new Uint8Array(width * height);
  const stack = [];
  for (let x = 0; x < width; x += 1) stack.push([x, 0], [x, height - 1]);
  for (let y = 0; y < height; y += 1) stack.push([0, y], [width - 1, y]);
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const k = y * width + x;
    if (outside[k] || !isField(at(x, y))) continue;
    outside[k] = 1;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }

  // The rim: anything within a few pixels of the field is partly field.
  const RIM = 3;
  const nearField = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!outside[y * width + x]) continue;
      for (let dy = -RIM; dy <= RIM; dy += 1) {
        for (let dx = -RIM; dx <= RIM; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height) nearField[ny * width + nx] = 1;
        }
      }
    }
  }

  const out = Buffer.alloc(width * height * 4);
  for (let k = 0; k < width * height; k += 1) {
    const i = k * ch;
    const j = k * 4;
    if (!nearField[k]) {
      out[j] = data[i];
      out[j + 1] = data[i + 1];
      out[j + 2] = data[i + 2];
      out[j + 3] = 255;
      continue;
    }
    // How far the pixel has moved from the field towards ink: its cover.
    // Measured on the channel that moved most, so the red wedge (which
    // keeps one channel near the field in either art) still reads as ink.
    const moved = Math.max(
      Math.abs(data[i] - field[0]),
      Math.abs(data[i + 1] - field[1]),
      Math.abs(data[i + 2] - field[2]),
    );
    const a = Math.min(1, moved / span);
    out[j + 3] = Math.round(a * 255);
    for (let c = 0; c < 3; c += 1) {
      const un = a > 0 ? (data[i + c] - (1 - a) * field[c]) / a : 0;
      out[j + c] = Math.max(0, Math.min(255, Math.round(un)));
    }
  }
  return sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

/** The smallest box holding every visible pixel. */
async function trim(png) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  let left = info.width, top = info.height, right = -1, bottom = -1;
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (data[(y * info.width + x) * info.channels + 3] < 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return sharp(png).extract({ left, top, width: right - left + 1, height: bottom - top + 1 }).png().toBuffer();
}

/** One image set, light and dark, at @1x–@3x of `points` wide. Returns the height in points. */
async function writeImageSet(name, light, dark, points) {
  const dir = path.join(catalogDir, `${name}.imageset`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const images = [];
  let heightPt = 0;
  for (const [variant, png] of [['light', light], ['dark', dark]]) {
    const meta = await sharp(png).metadata();
    heightPt = Math.round(((points * meta.height) / meta.width) * 10) / 10;
    for (const scale of SCALES) {
      const filename = `${name}-${variant}@${scale}x.png`;
      await sharp(png)
        .resize(Math.round(points * scale), null, { kernel: 'lanczos3' })
        .png({ compressionLevel: 9 })
        .toFile(path.join(dir, filename));
      images.push({
        ...(variant === 'dark' ? { appearances: [{ appearance: 'luminosity', value: 'dark' }] } : {}),
        filename,
        idiom: 'universal',
        scale: `${scale}x`,
      });
    }
  }
  writeFileSync(path.join(dir, 'Contents.json'), `${JSON.stringify({ images, info: { author: 'xcode', version: 1 } }, null, 2)}\n`);
  return heightPt;
}

const markHeight = await writeImageSet(
  'SplashMark',
  await trim(await cutMark(ART.markLight)),
  await trim(await cutMark(ART.markDark)),
  MARK_WIDTH,
);
const wordHeight = await writeImageSet(
  'SplashWordmark',
  await trim(await sharp(ART.wordLight).png().toBuffer()),
  await trim(await sharp(ART.wordDark).png().toBuffer()),
  WORDMARK_WIDTH,
);

console.log(`SplashMark      ${MARK_WIDTH} × ${markHeight} pt`);
console.log(`SplashWordmark  ${WORDMARK_WIDTH} × ${wordHeight} pt`);
console.log('The storyboard sizes its image views from these pictures: rebuild the app to see them.');
