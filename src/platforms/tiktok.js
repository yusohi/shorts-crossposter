import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { getTikTokAccessToken } from "../tiktokAuth.js";
import { normalizeTags } from "../manifest.js";

const INBOX_INIT_URL = "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/";
const DIRECT_INIT_URL = "https://open.tiktokapis.com/v2/post/publish/video/init/";
const MIN_CHUNK_SIZE = 5 * 1024 * 1024;
const DEFAULT_CHUNK_SIZE = 10 * 1024 * 1024;
const MAX_SINGLE_CHUNK_SIZE = 64 * 1024 * 1024;

export async function publishToTikTok(manifest, options = {}) {
  const token = await getTikTokAccessToken();
  const videoSize = statSync(manifest.video.path).size;
  const uploadPlan = createUploadPlan(videoSize);
  const postMode = getPostMode();

  if (options.dryRun) {
    return {
      platform: "tiktok",
      status: "dry-run",
      message: postMode === "direct"
        ? `Would upload ${manifest.video.path} with TikTok caption metadata.`
        : `Would send ${manifest.video.path} to TikTok inbox upload.`
    };
  }

  if (!token) {
    return {
      platform: "tiktok",
      status: "blocked",
      message: "TikTok 계정 연결이 필요합니다."
    };
  }

  const initResponse = await fetch(postMode === "direct" ? DIRECT_INIT_URL : INBOX_INIT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8"
    },
    body: JSON.stringify({
      source_info: {
        source: "FILE_UPLOAD",
        video_size: videoSize,
        chunk_size: uploadPlan.chunkSize,
        total_chunk_count: uploadPlan.totalChunkCount
      },
      ...(postMode === "direct" ? { post_info: buildDirectPostInfo(manifest.post) } : {})
    })
  });

  if (!initResponse.ok) {
    return failure("tiktok", "Could not initialize TikTok upload.", initResponse, { postMode });
  }
  const initialized = await initResponse.json();
  const apiError = initialized.error;
  if (apiError && apiError.code && apiError.code !== "ok") {
    return {
      platform: "tiktok",
      status: "failed",
      message: `TikTok upload init failed: ${apiError.message ?? apiError.code}`
    };
  }

  const uploadUrl = initialized.data?.upload_url;
  const publishId = initialized.data?.publish_id;
  if (!uploadUrl) {
    return {
      platform: "tiktok",
      status: "failed",
      message: "TikTok did not return an upload URL."
    };
  }

  const video = await readFile(manifest.video.path);
  const uploadResult = await uploadVideoChunks({
    uploadUrl,
    video,
    chunkSize: uploadPlan.chunkSize,
    totalChunkCount: uploadPlan.totalChunkCount,
    contentType: contentTypeFor(manifest.video.path)
  });
  if (uploadResult) return uploadResult;

  return {
    platform: "tiktok",
    status: "uploaded",
    message: postMode === "direct"
      ? `TikTok 비공개 업로드 완료. 제목/설명/해시태그가 TikTok 캡션에 반영되었습니다. publish_id: ${publishId ?? "[unknown]"}`
      : `TikTok 받은편지함 업로드 완료. TikTok 앱 알림에서 최종 게시하세요. publish_id: ${publishId ?? "[unknown]"}`
  };
}

function getPostMode() {
  return process.env.TIKTOK_POST_MODE === "direct" ? "direct" : "inbox";
}

function buildDirectPostInfo(post) {
  return {
    title: buildTikTokCaption(post),
    privacy_level: "SELF_ONLY",
    disable_duet: false,
    disable_comment: false,
    disable_stitch: false
  };
}

function buildTikTokCaption(post) {
  const tags = normalizeTags(post.hashtags).map((tag) => `#${tag}`).join(" ");
  return [post.title, post.description, tags]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 2200);
}

function createUploadPlan(videoSize) {
  if (videoSize <= 0) {
    throw new Error("TikTok 업로드 파일 크기를 확인할 수 없습니다.");
  }

  if (videoSize < MIN_CHUNK_SIZE || videoSize <= MAX_SINGLE_CHUNK_SIZE) {
    return {
      chunkSize: videoSize,
      totalChunkCount: 1
    };
  }

  return {
    chunkSize: DEFAULT_CHUNK_SIZE,
    totalChunkCount: Math.floor(videoSize / DEFAULT_CHUNK_SIZE)
  };
}

async function uploadVideoChunks({ uploadUrl, video, chunkSize, totalChunkCount, contentType }) {
  for (let index = 0; index < totalChunkCount; index += 1) {
    const firstByte = index * chunkSize;
    const isFinalChunk = index === totalChunkCount - 1;
    const lastByte = isFinalChunk ? video.length - 1 : firstByte + chunkSize - 1;
    const chunk = video.subarray(firstByte, lastByte + 1);

    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(chunk.length),
        "Content-Range": `bytes ${firstByte}-${lastByte}/${video.length}`
      },
      body: chunk
    });

    if (!response.ok) {
      return failure("tiktok", `Could not upload TikTok chunk ${index + 1}/${totalChunkCount}.`, response);
    }
  }

  return null;
}

function contentTypeFor(filePath) {
  const extension = extname(filePath).toLowerCase();
  if (extension === ".mov" || extension === ".qt") return "video/quicktime";
  if (extension === ".webm") return "video/webm";
  return "video/mp4";
}

async function failure(platform, prefix, response, context = {}) {
  const detail = await response.text();
  const parsed = parseJson(detail);
  const code = parsed?.error?.code;

  if (context.postMode === "direct" && code === "unaudited_client_can_only_post_to_private_accounts") {
    return {
      platform,
      status: "blocked",
      message: [
        "TikTok Direct Post는 현재 앱이 심사 전이라 비공개 TikTok 계정에만 업로드할 수 있습니다.",
        "해결 방법: TikTok 앱에서 계정 공개 범위를 비공개로 바꾼 뒤 다시 업로드하거나, TikTok Developer Portal에서 앱 심사를 통과해야 합니다.",
        "계정을 공개 상태로 유지하려면 Direct Post 대신 받은편지함 업로드 모드를 써야 하지만, 그 방식은 TikTok 제한 때문에 캡션이 자동으로 들어가지 않습니다."
      ].join(" ")
    };
  }

  return {
    platform,
    status: "failed",
    message: `${prefix} HTTP ${response.status}: ${detail}`
  };
}

function parseJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
