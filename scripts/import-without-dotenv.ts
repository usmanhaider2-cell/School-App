import { devNull } from 'node:os';

export async function importWithoutDotenv<T>(
  loadModule: () => Promise<T>
): Promise<T> {
  const originalArgv = [...process.argv];
  const originalConfigPath = process.env.DOTENV_CONFIG_PATH;
  const safeArgs = originalArgv.slice(1).filter(
    (argument) => !/^dotenv_config_/i.test(argument)
  );
  process.argv.splice(1, process.argv.length - 1, ...safeArgs);
  process.env.DOTENV_CONFIG_PATH = devNull;

  try {
    return await loadModule();
  } finally {
    process.argv.splice(0, process.argv.length, ...originalArgv);
    if (originalConfigPath === undefined) {
      delete process.env.DOTENV_CONFIG_PATH;
    } else {
      process.env.DOTENV_CONFIG_PATH = originalConfigPath;
    }
  }
}
