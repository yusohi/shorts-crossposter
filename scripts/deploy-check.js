import "../src/env.js";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const required = [
  "OPENAI_API_KEY",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "YOUTUBE_REDIRECT_URI",
  "FACEBOOK_APP_ID",
  "FACEBOOK_APP_SECRET",
  "INSTAGRAM_REDIRECT_URI",
  "INSTAGRAM_ACCESS_TOKEN",
  "INSTAGRAM_IG_USER_ID",
  "TIKTOK_CLIENT_KEY",
  "TIKTOK_CLIENT_SECRET",
  "TIKTOK_REDIRECT_URI",
  "TIKTOK_SCOPES",
  "TIKTOK_POST_MODE",
  "PUBLIC_VIDEO_HOST_PROVIDER"
];

const optional = ["HOST"];

function hasValue(key) {
  return Boolean(process.env[key] && process.env[key].trim());
}

function runGit(args) {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

const missing = required.filter((key) => !hasValue(key));
const present = required.filter(hasValue);
const remote = runGit(["remote", "-v"]);
const status = runGit(["status", "--short"]);

console.log("Shorts Crossposter deployment check\n");

console.log("Files");
console.log(`- render.yaml: ${existsSync("render.yaml") ? "OK" : "MISSING"}`);
console.log(`- Procfile: ${existsSync("Procfile") ? "OK" : "MISSING"}`);
console.log(`- .node-version: ${existsSync(".node-version") ? "OK" : "MISSING"}`);
console.log(`- PWA manifest: ${existsSync("web/manifest.webmanifest") ? "OK" : "MISSING"}`);
console.log(`- service worker: ${existsSync("web/service-worker.js") ? "OK" : "MISSING"}`);

console.log("\nGit");
console.log(`- committed state: ${status ? "HAS LOCAL CHANGES" : "CLEAN"}`);
console.log(`- GitHub remote: ${remote ? "SET" : "NOT SET"}`);
if (remote) console.log(remote);

console.log("\nEnvironment");
for (const key of present) console.log(`- ${key}: OK`);
for (const key of optional) console.log(`- ${key}: ${hasValue(key) ? "OK" : "optional"}`);
for (const key of missing) console.log(`- ${key}: MISSING`);

if (missing.length) {
  console.log("\nRender에 아래 환경변수를 추가해야 합니다:");
  for (const key of missing) console.log(key);
  process.exitCode = 1;
} else {
  console.log("\nAll required deployment variables are present locally.");
}
