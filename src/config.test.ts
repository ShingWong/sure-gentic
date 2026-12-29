import { describe, it, expect } from 'vitest';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSecretEnv } from './config.js';

describe('readSecretEnv', () => {
  it('resolves *_FILE, CREDENTIALS_DIRECTORY, precedence, and rejects loose permissions', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sure-gentic-secret-'));
    const credDir = mkdtempSync(join(tmpdir(), 'sure-gentic-creds-'));
    try {
      const explicitFile = join(dir, 'openai-key');
      writeFileSync(explicitFile, 'sk-file-secret\n', { mode: 0o600 });
      chmodSync(explicitFile, 0o600);

      const credFile = join(credDir, 'OPENAI_API_KEY');
      writeFileSync(credFile, 'sk-systemd-secret\r\n', { mode: 0o400 });
      chmodSync(credFile, 0o400);

      expect(
        readSecretEnv('OPENAI_API_KEY', {
          OPENAI_API_KEY_FILE: explicitFile,
          CREDENTIALS_DIRECTORY: credDir,
          OPENAI_API_KEY: 'sk-raw',
        }),
      ).toBe('sk-file-secret');

      expect(
        readSecretEnv('OPENAI_API_KEY', {
          CREDENTIALS_DIRECTORY: credDir,
          OPENAI_API_KEY: 'sk-raw',
        }),
      ).toBe('sk-systemd-secret');

      expect(
        readSecretEnv('OPENAI_API_KEY', {
          CREDENTIALS_DIRECTORY: dir,
          OPENAI_API_KEY: 'sk-raw',
        }),
      ).toBe('sk-raw');

      if (process.platform !== 'win32') {
        const loose = join(dir, 'loose-key');
        writeFileSync(loose, 'sk-loose\n', { mode: 0o644 });
        chmodSync(loose, 0o644);
        expect(() =>
          readSecretEnv('OPENAI_API_KEY', { OPENAI_API_KEY_FILE: loose }),
        ).toThrow(/permissions are too open/i);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(credDir, { recursive: true, force: true });
    }
  });
});
