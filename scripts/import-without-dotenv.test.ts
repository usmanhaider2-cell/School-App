import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { importWithoutDotenv } from './import-without-dotenv.ts';

test('repository import ignores dotenv command-line path overrides', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'school-app-dotenv-test-'));
  const alternateEnvPath = path.join(directory, 'alternate.env');
  const markerName = 'SCHOOL_APP_DOTENV_OVERRIDE_PROBE';
  const previousMarker = process.env[markerName];
  const originalArgv = [...process.argv];
  const overrideArgument = `dotenv_config_path=${alternateEnvPath}`;

  delete process.env[markerName];
  try {
    await writeFile(alternateEnvPath, `${markerName}=loaded\n`, 'utf8');
    process.argv.push(overrideArgument);

    const argsDuringImport = await importWithoutDotenv(async () => {
      const currentArgs = [...process.argv];
      await import('../src/server/repository.ts');
      return currentArgs;
    });

    assert.equal(argsDuringImport.includes(overrideArgument), false);
    assert.equal(process.env[markerName], undefined);
  } finally {
    process.argv.splice(0, process.argv.length, ...originalArgv);
    if (previousMarker === undefined) {
      delete process.env[markerName];
    } else {
      process.env[markerName] = previousMarker;
    }
    await rm(directory, { recursive: true, force: true });
  }
});
