import fs from "fs-extra";
import path from "node:path";

const ENV_FILES = [
  ".env.local",
  ".env.development",
  ".env.development.local",
  ".env",
];

const API_URL_PATTERNS = [
  "API_URL",
  "API_BASE_URL",
  "API_BASE",
  "BASE_URL",
  "BACKEND_URL",
  "SERVER_URL",
];

export async function parseEnvFiles(projectRoot) {
  const envMap = new Map();

  for (const envFile of ENV_FILES) {
    const filePath = path.join(projectRoot, envFile);
    if (!(await fs.pathExists(filePath))) continue;

    let content;
    try {
      content = await fs.readFile(filePath, "utf-8");
    } catch {
      continue;
    }

    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const eqIndex = trimmed.indexOf("=");
      if (eqIndex === -1) continue;

      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();

      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      if (key && value && !envMap.has(key)) {
        envMap.set(key, value);
      }
    }
  }

  return envMap;
}

export function extractBaseUrlFromEnv(envMap) {
  for (const [key, value] of envMap) {
    const upperKey = key.toUpperCase();
    for (const pattern of API_URL_PATTERNS) {
      if (upperKey.includes(pattern) && value.startsWith("http")) {
        return value.replace(/\/$/, "");
      }
    }
  }
  return null;
}
