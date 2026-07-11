import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * @returns {boolean}
 */
export function isPackaged() {
  return Boolean(process.pkg);
}

/**
 * Project root: repository root in development, executable directory when packaged.
 * @returns {string}
 */
export function getProjectRoot() {
  if (isPackaged()) {
    return path.dirname(process.execPath);
  }

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(__dirname, '..', '..');
}
