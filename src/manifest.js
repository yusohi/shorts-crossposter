import { existsSync } from "node:fs";

const VALID_PRIVACY = new Set(["private", "unlisted", "public", "scheduled"]);

export function validateManifest(manifest) {
  const errors = [];

  if (!manifest || typeof manifest !== "object") {
    return { ok: false, errors: ["Manifest must be a JSON object."] };
  }

  if (!manifest.video?.path) errors.push("video.path is required.");
  if (manifest.video?.path && !existsSync(manifest.video.path)) {
    errors.push(`video.path does not exist: ${manifest.video.path}`);
  }

  if (!manifest.post?.title) errors.push("post.title is required.");
  if (manifest.post?.privacy && !VALID_PRIVACY.has(manifest.post.privacy)) {
    errors.push("post.privacy must be private, unlisted, public, or scheduled.");
  }
  if (manifest.post?.privacy === "scheduled") {
    if (!manifest.platforms?.youtube) {
      errors.push("Scheduled publishing is currently available for YouTube only.");
    }
    if (!manifest.post?.publishAt) {
      errors.push("post.publishAt is required for scheduled publishing.");
    } else if (Number.isNaN(Date.parse(manifest.post.publishAt))) {
      errors.push("post.publishAt must be a valid date.");
    } else if (Date.parse(manifest.post.publishAt) <= Date.now() + 5 * 60 * 1000) {
      errors.push("post.publishAt must be at least a few minutes in the future.");
    }
  }
  if (manifest.post?.hashtags && !Array.isArray(manifest.post.hashtags)) {
    errors.push("post.hashtags must be an array.");
  }

  const enabledPlatforms = Object.entries(manifest.platforms ?? {})
    .filter(([, enabled]) => Boolean(enabled))
    .map(([platform]) => platform);

  if (enabledPlatforms.length === 0) {
    errors.push("At least one platform must be enabled.");
  }

  for (const platform of enabledPlatforms) {
    if (!["youtube", "instagram", "tiktok"].includes(platform)) {
      errors.push(`Unsupported platform: ${platform}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function buildCaption(post) {
  const hashtags = normalizeTags(post.hashtags)
    .map((tag) => `#${tag}`)
    .join(" ");

  return [post.description || post.title, hashtags].filter(Boolean).join("\n\n");
}

export function normalizeTags(tags = []) {
  const cleaned = tags
    .map((tag) => String(tag).replace(/^#/, "").trim())
    .map((tag) => tag.replace(/\s+/g, " "))
    .filter(Boolean)
    .filter((tag) => !["유소", "Shorts"].includes(tag));

  return ["유소", ...cleaned, "Shorts"]
    .filter((tag, index, all) => all.indexOf(tag) === index)
    .slice(0, 20);
}
