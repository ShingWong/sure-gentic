import type { ProviderType } from './types.js';

export interface SureGenticConfig {
  provider?: ProviderType;
  apiKey?: string;
  model?: string;
  temperature: number;
  ollamaBaseUrl: string;
}

export function nodeEnv(): Record<string, string | undefined> {
  return typeof process !== 'undefined' ? process.env : {};
}

interface NodeFsLike {
  existsSync(p: string): boolean;
  readFileSync(p: string, enc: 'utf8'): string;
  statSync(p: string): { isFile(): boolean; mode: number };
}

interface NodePathLike {
  join(...parts: string[]): string;
  resolve(...parts: string[]): string;
}

function getNodeBuiltins(): { fs: NodeFsLike; path: NodePathLike } | null {
  if (typeof process === 'undefined' || typeof (process as any).getBuiltinModule !== 'function') {
    return null;
  }
  const fs = (process as any).getBuiltinModule('node:fs') as NodeFsLike | undefined;
  const path = (process as any).getBuiltinModule('node:path') as NodePathLike | undefined;
  return fs && path ? { fs, path } : null;
}

function readRestrictedSecretFile(
  filePath: string,
  label: string,
  allowGroupRead: boolean,
): string {
  const builtins = getNodeBuiltins();
  if (!builtins) {
    throw new Error(`${label} cannot be read outside a Node.js runtime`);
  }
  const resolved = builtins.path.resolve(filePath);
  let stats;
  try {
    stats = builtins.fs.statSync(resolved);
  } catch (cause) {
    throw new Error(`${label} secret file could not be read`, { cause });
  }
  if (!stats.isFile()) {
    throw new Error(`${label} secret path must be a regular file`);
  }
  if (typeof process !== 'undefined' && process.platform !== 'win32') {
    const mask = allowGroupRead ? 0o007 : 0o077;
    if ((stats.mode & mask) !== 0) {
      throw new Error(
        `${label} secret file permissions are too open (require ${allowGroupRead ? 'no world access' : '0600 or 0400'})`,
      );
    }
  }
  return builtins.fs.readFileSync(resolved, 'utf8').trim();
}

/**
 * Resolve a secret without requiring it to live in /proc/<pid>/environ:
 * 1. `<NAME>_FILE` — explicit file path (must be owner-only 0600/0400 on POSIX).
 * 2. `${CREDENTIALS_DIRECTORY}/<NAME>` — systemd LoadCredential= / SetCredentialEncrypted=.
 * 3. `<NAME>` — raw environment variable fallback.
 *
 * Browser/non-Node safe: returns undefined when `process` is absent.
 */
export function readSecretEnv(
  name: string,
  env: Record<string, string | undefined> = nodeEnv(),
): string | undefined {
  const fileVar = `${name}_FILE`;
  const explicitPath = env[fileVar];
  if (typeof explicitPath === 'string' && explicitPath.trim().length > 0) {
    return readRestrictedSecretFile(explicitPath.trim(), fileVar, false);
  }
  const credDir = env.CREDENTIALS_DIRECTORY;
  if (
    typeof credDir === 'string' &&
    credDir.trim().length > 0 &&
    /^[A-Za-z0-9_.-]+$/.test(name)
  ) {
    const builtins = getNodeBuiltins();
    if (builtins) {
      const candidate = builtins.path.join(credDir.trim(), name);
      if (builtins.fs.existsSync(candidate)) {
        return readRestrictedSecretFile(candidate, `CREDENTIALS_DIRECTORY/${name}`, true);
      }
    }
  }
  const raw = env[name];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

export function loadConfig(): SureGenticConfig {
  const env = nodeEnv();
  return {
    provider: (env.AI_PROVIDER as ProviderType) || undefined,
    apiKey:
      readSecretEnv('OPENAI_API_KEY', env) ||
      readSecretEnv('ANTHROPIC_API_KEY', env) ||
      readSecretEnv('GOOGLE_GEMINI_API_KEY', env),
    model: env.AI_MODEL,
    temperature: parseFloat(env.AI_TEMPERATURE || '0.7'),
    ollamaBaseUrl: env.OLLAMA_BASE_URL || 'http://localhost:11434',
  };
}
