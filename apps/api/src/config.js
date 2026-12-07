import { fileURLToPath } from 'node:url';
import path from 'node:path';

const apiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Settings read from environment variables, with local defaults. */
export const config = {
  port: Number(process.env.PORT ?? 4000),
  // All saved data lives here. Default: apps/api/data
  dataDir: path.resolve(process.env.DATA_DIR ?? path.join(apiRoot, 'data')),
  maxUploadBytes: 20 * 1024 * 1024,
};
