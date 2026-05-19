const DEFAULT_BASE_URL = 'http://localhost:3000';
const DEFAULT_ENV_NAME = 'local';

export type RuntimeEnv = {
  baseUrl: string;
  ci: boolean;
  envName: string;
  headed: boolean;
  workers?: number;
};

function parseBoolean(input: string | undefined): boolean {
  if (!input) {
    return false;
  }

  const normalized = input.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

function getWorkers(): number | undefined {
  const value = process.env.WORKERS?.trim();
  if (!value) {
    return undefined;
  }

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid WORKERS value: "${value}". Expected a positive integer.`);
  }

  return parsed;
}

export function getRuntimeEnv(): RuntimeEnv {
  return {
    baseUrl: process.env.BASE_URL?.trim() || DEFAULT_BASE_URL,
    ci: parseBoolean(process.env.CI),
    envName: process.env.ENV?.trim() || DEFAULT_ENV_NAME,
    headed: parseBoolean(process.env.HEADED),
    workers: getWorkers(),
  };
}
