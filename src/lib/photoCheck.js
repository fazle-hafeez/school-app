import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import jpeg from 'jpeg-js';

const MAX_MB = 5;
const MIN_SIDE = 700;
const BLUR_LIMIT = 150;
const CHECK_WIDTH = 800;

function base64ToBytes(base64) {
  const alphabet =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');

  const outputLength =
    Math.floor((clean.length * 3) / 4) -
    (clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0);

  const bytes = new Uint8Array(outputLength);
  let outputIndex = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]);
    const b = alphabet.indexOf(clean[i + 1]);
    const c = clean[i + 2] === '=' ? 0 : alphabet.indexOf(clean[i + 2]);
    const d = clean[i + 3] === '=' ? 0 : alphabet.indexOf(clean[i + 3]);

    if (a < 0 || b < 0 || c < 0 || d < 0) {
      throw new Error('Invalid base64 image data');
    }

    const value = (a << 18) | (b << 12) | (c << 6) | d;

    if (outputIndex < outputLength) bytes[outputIndex++] = (value >> 16) & 255;
    if (outputIndex < outputLength) bytes[outputIndex++] = (value >> 8) & 255;
    if (outputIndex < outputLength) bytes[outputIndex++] = value & 255;
  }

  return bytes;
}

export function sharpness({ data, width, height }) {
  if (!data || !width || !height || width < 4 || height < 4) {
    return 0;
  }

  const gray = new Float32Array(width * height);

  for (let i = 0; i < gray.length; i++) {
    const p = i * 4;
    gray[i] =
      0.299 * data[p] +
      0.587 * data[p + 1] +
      0.114 * data[p + 2];
  }

  const scores = [];
  const size = 48;

  for (let by = 1; by + size < height; by += size) {
    for (let bx = 1; bx + size < width; bx += size) {
      let sum = 0;
      let squares = 0;

      for (let y = by; y < by + size; y++) {
        for (let x = bx; x < bx + size; x++) {
          const i = y * width + x;

          const value =
            gray[i - 1] +
            gray[i + 1] +
            gray[i - width] +
            gray[i + width] -
            4 * gray[i];

          sum += value;
          squares += value * value;
        }
      }

      const count = size * size;
      scores.push(squares / count - (sum / count) ** 2);
    }
  }

  if (!scores.length) return 0;

  scores.sort((a, b) => a - b);
  return scores[Math.floor(scores.length * 0.95)] ?? 0;
}

export async function photoProblem(asset) {
  if (!asset?.uri) {
    return 'could not be opened. Please select the photo again.';
  }

  const fileSize = Number(asset.fileSize);

  if (Number.isFinite(fileSize) && fileSize > 0) {
    if (fileSize > MAX_MB * 1024 * 1024) {
      return `is too large (${(fileSize / 1048576).toFixed(1)} MB). The limit is ${MAX_MB} MB.`;
    }
  }

  const width = Number(asset.width);
  const height = Number(asset.height);

  if (
    width > 0 &&
    height > 0 &&
    Math.min(width, height) < MIN_SIDE
  ) {
    return 'is too small to read. Please take a clearer photo.';
  }

  try {
    const resize =
      width >= height
        ? { width: CHECK_WIDTH }
        : { height: CHECK_WIDTH };

    const image = await ImageManipulator.manipulate(asset.uri)
      .resize(resize)
      .renderAsync();

    const processed = await image.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.85,
      base64: true,
    });

    if (!processed?.base64) {
      throw new Error('Expo did not return processed image data');
    }

    const bytes = base64ToBytes(processed.base64);

    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
      throw new Error('Processed image is not a valid JPEG');
    }

    const decoded = jpeg.decode(bytes, { useTArray: true });

    if (!decoded?.data || !decoded.width || !decoded.height) {
      throw new Error('Processed JPEG could not be decoded');
    }

    const score = sharpness(decoded);

    if (__DEV__) {
      console.log('Photo sharpness:', Math.round(score));
    }

    return score < BLUR_LIMIT
      ? 'is blurry. Hold the phone steady in good light and take it again.'
      : null;
  } catch (error) {
    if (__DEV__) {
      console.warn(
        'Blur check skipped (photo will still be allowed):',
        error?.message || error
      );
    }

    return null;
  }
}