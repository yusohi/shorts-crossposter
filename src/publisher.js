import { uploadToYouTube } from "./platforms/youtube.js";
import { publishToInstagram } from "./platforms/instagram.js";
import { publishToTikTok } from "./platforms/tiktok.js";

const ADAPTERS = {
  youtube: uploadToYouTube,
  instagram: publishToInstagram,
  tiktok: publishToTikTok
};

export async function publishPost(manifest, options = {}) {
  const requestedPlatforms = options.platform
    ? [options.platform]
    : Object.entries(manifest.platforms)
        .filter(([, enabled]) => Boolean(enabled))
        .map(([platform]) => platform);

  const results = [];
  for (const platform of requestedPlatforms) {
    const adapter = ADAPTERS[platform];
    if (!adapter) {
      results.push({ platform, status: "skipped", message: "Unsupported platform." });
      continue;
    }

    results.push(await adapter(manifest, { dryRun: Boolean(options.dryRun) }));
  }

  return results;
}
