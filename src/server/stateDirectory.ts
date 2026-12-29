import path from 'node:path';

/** Set a mounted writable directory in hosted environments; retain existing local paths by default. */
export function stateDirectory(name: string): string {
  return path.join(process.env.JOTTINGS_STATE_DIR?.trim() || process.cwd(), name);
}
