import { createReadStream, statSync } from "node:fs";
import { buildCaption, normalizeTags } from "../manifest.js";
import { getYouTubeAccessToken } from "../youtubeAuth.js";

const UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";

export async function uploadToYouTube(manifest, options = {}) {
  const scheduled = manifest.post.privacy === "scheduled";
  const privacyStatus = scheduled ? "private" : manifest.post.privacy ?? "private";
  const body = {
    snippet: {
      title: manifest.post.title,
      description: buildCaption(manifest.post),
      tags: normalizeTags(manifest.post.hashtags),
      categoryId: "22"
    },
    status: {
      privacyStatus,
      selfDeclaredMadeForKids: false
    }
  };

  if (scheduled) {
    body.status.publishAt = manifest.post.publishAt;
  }

  if (options.dryRun) {
    const scheduleMessage = scheduled ? ` 예약 공개 시간: ${manifest.post.publishAt}.` : "";
    return {
      platform: "youtube",
      status: "dry-run",
      message: `Would upload ${manifest.video.path} with title "${body.snippet.title}", privacy "${privacyStatus}" and tags: ${body.snippet.tags.join(", ") || "none"}.${scheduleMessage}`
    };
  }

  const token = await getYouTubeAccessToken();
  if (!token) {
    return {
      platform: "youtube",
      status: "blocked",
      message: "YouTube 계정 연결이 필요합니다."
    };
  }

  const initResponse = await fetch(UPLOAD_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "video/mp4",
      "X-Upload-Content-Length": String(statSync(manifest.video.path).size)
    },
    body: JSON.stringify(body)
  });

  if (!initResponse.ok) {
    return failure("youtube", "Could not initialize YouTube upload.", initResponse);
  }

  const location = initResponse.headers.get("location");
  if (!location) {
    return { platform: "youtube", status: "failed", message: "YouTube did not return an upload URL." };
  }

  const uploadResponse = await fetch(location, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4" },
    body: createReadStream(manifest.video.path),
    duplex: "half"
  });

  if (!uploadResponse.ok) {
    return failure("youtube", "YouTube upload failed.", uploadResponse);
  }

  const uploaded = await uploadResponse.json();
  return {
    platform: "youtube",
    status: "published",
    url: `https://www.youtube.com/watch?v=${uploaded.id}`,
    message: scheduled ? `Video id: ${uploaded.id} 예약 공개 설정 완료` : `Video id: ${uploaded.id}`
  };
}

async function failure(platform, prefix, response) {
  const detail = await response.text();
  return {
    platform,
    status: "failed",
    message: `${prefix} HTTP ${response.status}: ${detail}`
  };
}
