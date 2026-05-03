import { readFileSync } from "node:fs";
import { resolve } from "node:path";

loadDotEnv();

function loadDotEnv() {
  const envPath = resolve(".env");
  let file;
  try {
    file = readFileSync(envPath, "utf8");
  } catch {
    return;
  }

  for (const rawLine of file.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const separator = line.indexOf("=");
    if (separator === -1) continue;

    const key = line.slice(0, separator).trim();
    const value = stripQuotes(line.slice(separator + 1).trim());
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

function stripQuotes(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}
