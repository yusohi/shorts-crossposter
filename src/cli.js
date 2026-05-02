#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { publishPost } from "./publisher.js";
import { validateManifest } from "./manifest.js";

const args = process.argv.slice(2);

function usage() {
  console.log(`Usage:
  node src/cli.js validate <manifest.json>
  node src/cli.js publish <manifest.json> [--platform youtube|instagram|tiktok] [--dry-run]
`);
}

function parseOptions(argv) {
  const options = { dryRun: false, platform: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") options.dryRun = true;
    if (arg === "--platform") {
      options.platform = argv[i + 1];
      i += 1;
    }
  }
  return options;
}

async function loadManifest(path) {
  const absolutePath = resolve(path);
  const raw = await readFile(absolutePath, "utf8");
  return JSON.parse(raw);
}

async function main() {
  const [command, manifestPath, ...rest] = args;
  if (!command || !manifestPath || !["validate", "publish"].includes(command)) {
    usage();
    process.exitCode = 1;
    return;
  }

  const manifest = await loadManifest(manifestPath);
  const validation = validateManifest(manifest);

  if (!validation.ok) {
    console.error("Manifest validation failed:");
    for (const error of validation.errors) console.error(`- ${error}`);
    process.exitCode = 1;
    return;
  }

  if (command === "validate") {
    console.log("Manifest is valid.");
    return;
  }

  const options = parseOptions(rest);
  const results = await publishPost(manifest, options);
  for (const result of results) {
    const suffix = result.url ? ` ${result.url}` : "";
    console.log(`${result.platform}: ${result.status}${suffix}`);
    if (result.message) console.log(`  ${result.message}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
