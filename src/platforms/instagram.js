import { readFile, stat } from "node:fs/promises";
import { buildCaption } from "../manifest.js";
import { getInstagramCredentials } from "../instagramAuth.js";
import { createPublicVideoUrl } from "../publicVideoHost.js";

const GRAPH_URL = "https://graph.facebook.com/v22.0";

export async function publishToInstagram(manifest, options = {}) {
  const { accessToken, igUserId } = await getInstagramCredentials();
  const videoUrl = manifest.video.publicUrl;
  const uploadMode = process.env.INSTAGRAM_UPLOAD_MODE ?? "resumable";

  if (options.dryRun) {
    return {
      platform: "instagram",
      status: "dry-run",
      message: uploadMode === "url"
        ? `Would create a REELS media container from ${videoUrl || "[missing publicUrl]"}.`
        : `Would upload ${manifest.video.path} to Instagram using the resumable upload flow.`
    };
  }

  if (!accessToken || !igUserId) {
    return {
      platform: "instagram",
      status: "blocked",
      message: "Missing INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_IG_USER_ID."
    };
  }

  if (uploadMode === "url") return publishInstagramFromPublicUrl({ manifest, accessToken, igUserId, videoUrl });

  return publishInstagramResumable({ manifest, accessToken, igUserId });
}

async function publishInstagramFromPublicUrl({ manifest, accessToken, igUserId, videoUrl }) {
  if (!videoUrl) {
    return {
      platform: "instagram",
      status: "blocked",
      message: "Instagram publishing requires video.publicUrl."
    };
  }

  const videoUrlCheck = await validateInstagramVideoUrl(videoUrl);
  if (!videoUrlCheck.ok) {
    return {
      platform: "instagram",
      status: "blocked",
      message: videoUrlCheck.message
    };
  }

  const createUrl = new URL(`${GRAPH_URL}/${igUserId}/media`);
  createUrl.searchParams.set("media_type", "REELS");
  createUrl.searchParams.set("video_url", videoUrl);
  createUrl.searchParams.set("caption", buildInstagramCaption(manifest.post));
  createUrl.searchParams.set("access_token", accessToken);

  const createResponse = await fetch(createUrl, { method: "POST" });
  if (!createResponse.ok) return failure("instagram", "Could not create Instagram media container.", createResponse);
  const container = await createResponse.json();
  return publishContainerWithRetries({ igUserId, containerId: container.id, accessToken });
}

async function publishInstagramResumable({ manifest, accessToken, igUserId }) {
  const videoPath = manifest.video.path;
  const info = await stat(videoPath);
  if (!info.isFile()) {
    return {
      platform: "instagram",
      status: "blocked",
      message: "Instagram에 업로드할 로컬 영상 파일을 찾지 못했습니다."
    };
  }

  const initUrl = new URL(`${GRAPH_URL}/${igUserId}/media`);
  const initBody = new URLSearchParams({
    media_type: "REELS",
    upload_type: "resumable",
    caption: buildInstagramCaption(manifest.post)
  });

  const initResponse = await fetch(initUrl, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${accessToken}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: initBody
  });
  if (!initResponse.ok) return failure("instagram", "Could not initialize Instagram resumable upload.", initResponse);
  const container = await initResponse.json();

  const file = await readFile(videoPath);
  const uploadResponse = await fetch(container.uri, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${accessToken}`,
      "Content-Type": "application/octet-stream",
      offset: "0",
      file_size: String(info.size)
    },
    body: file
  });
  if (!uploadResponse.ok) {
    const directFailure = await failure("instagram", "Could not upload Instagram video bytes.", uploadResponse);
    const fallback = await publishInstagramFromGeneratedPublicUrl({
      manifest,
      accessToken,
      igUserId,
      directFailureMessage: directFailure.message
    });
    return fallback ?? directFailure;
  }

  return publishContainerWithRetries({ igUserId, containerId: container.id, accessToken });
}

async function publishInstagramFromGeneratedPublicUrl({ manifest, accessToken, igUserId, directFailureMessage }) {
  try {
    const { publicUrl } = await createPublicVideoUrl(manifest.video.path);
    const result = await publishInstagramFromPublicUrl({
      manifest: {
        ...manifest,
        video: {
          ...manifest.video,
          publicUrl
        }
      },
      accessToken,
      igUserId,
      videoUrl: publicUrl
    });

    if (["published", "uploaded"].includes(result.status)) {
      return result;
    }

    return {
      ...result,
      message: `${directFailureMessage}\nFallback public URL result: ${result.message}`
    };
  } catch (error) {
    return {
      platform: "instagram",
      status: "failed",
      message: `${directFailureMessage}\nFallback public URL failed: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

async function publishContainer({ igUserId, containerId, accessToken }) {
  const publishUrl = new URL(`${GRAPH_URL}/${igUserId}/media_publish`);
  publishUrl.searchParams.set("creation_id", containerId);
  publishUrl.searchParams.set("access_token", accessToken);

  const publishResponse = await fetch(publishUrl, { method: "POST" });
  if (!publishResponse.ok) return failure("instagram", "Could not publish Instagram Reel.", publishResponse);
  const published = await publishResponse.json();

  return {
    platform: "instagram",
    status: "published",
    message: `릴스 게시가 완료됐습니다.`
  };
}

async function publishContainerWithRetries({ igUserId, containerId, accessToken }) {
  const deadline = Date.now() + 300_000;
  let lastError = "";

  while (Date.now() < deadline) {
    const result = await tryPublishContainer({ igUserId, containerId, accessToken });
    if (result.ok) return result.value;

    lastError = result.message;
    if (!isMediaNotReadyError(result.payload)) {
      return {
        platform: "instagram",
        status: "failed",
        message: result.message
      };
    }

    await delay(10_000);
  }

  return {
    platform: "instagram",
    status: "failed",
    message: `Instagram media container was not ready in time. Last error=${lastError}`
  };
}

async function tryPublishContainer({ igUserId, containerId, accessToken }) {
  const publishUrl = new URL(`${GRAPH_URL}/${igUserId}/media_publish`);
  publishUrl.searchParams.set("creation_id", containerId);
  publishUrl.searchParams.set("access_token", accessToken);

  const response = await fetch(publishUrl, { method: "POST" });
  const text = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch {
    payload = null;
  }

  if (!response.ok) {
    return {
      ok: false,
      payload,
      message: `Could not publish Instagram Reel. HTTP ${response.status}: ${text}`
    };
  }

  return {
    ok: true,
    value: {
      platform: "instagram",
      status: "published",
      message: "릴스 게시가 완료됐습니다."
    }
  };
}

function isMediaNotReadyError(payload) {
  return payload?.error?.code === 9007 || payload?.error?.error_subcode === 2207027;
}

async function waitForContainerReady(containerId, accessToken) {
  const deadline = Date.now() + 600_000;
  let lastStatus = "UNKNOWN";

  while (Date.now() < deadline) {
    const statusUrl = new URL(`${GRAPH_URL}/${containerId}`);
    statusUrl.searchParams.set("fields", "status_code,status");
    statusUrl.searchParams.set("access_token", accessToken);

    const response = await fetch(statusUrl);
    if (!response.ok) {
      const detail = await response.text();
      return {
        ok: false,
        message: `Could not check Instagram media container status. HTTP ${response.status}: ${detail}`
      };
    }

    const payload = await response.json();
    lastStatus = payload.status_code ?? payload.status ?? "UNKNOWN";

    if (["FINISHED", "PUBLISHED"].includes(lastStatus)) return { ok: true };
    if (["ERROR", "EXPIRED"].includes(lastStatus)) {
      return {
        ok: false,
        message: `Instagram media container is not publishable. status=${lastStatus}. detail=${JSON.stringify(payload)}`
      };
    }

    await delay(10_000);
  }

  return {
    ok: false,
    message: `Instagram media container was not ready in time. Last status=${lastStatus}. 잠시 후 다시 업로드해 주세요.`
  };
}

function buildInstagramCaption(post) {
  return [post.title, buildCaption(post)].filter(Boolean).join("\n\n").slice(0, 2200);
}

async function validateInstagramVideoUrl(videoUrl) {
  let url;
  try {
    url = new URL(videoUrl);
  } catch {
    return {
      ok: false,
      message: "Instagram 공개 영상 URL이 올바른 URL 형식이 아닙니다."
    };
  }

  if (url.protocol !== "https:") {
    return {
      ok: false,
      message: "Instagram 공개 영상 URL은 https:// 로 시작하는 공개 주소여야 합니다."
    };
  }

  if (["example.com", "localhost", "127.0.0.1"].includes(url.hostname)) {
    return {
      ok: false,
      message: "Instagram 공개 영상 URL이 실제 공개 영상 파일 주소가 아닙니다. Dropbox/Google Drive 페이지 링크가 아니라, Meta가 바로 다운로드할 수 있는 mp4 또는 mov 직접 링크가 필요합니다."
    };
  }

  try {
    let response = await fetch(url, { method: "HEAD" });
    if (response.status === 405) {
      response = await fetch(url, {
        method: "GET",
        headers: { Range: "bytes=0-0" }
      });
    }
    if (!response.ok) {
      return {
        ok: false,
        message: `Instagram 공개 영상 URL에 접근할 수 없습니다. HTTP ${response.status}`
      };
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType && !contentType.startsWith("video/") && contentType !== "application/octet-stream") {
      return {
        ok: false,
        message: `Instagram 공개 영상 URL이 영상 파일로 보이지 않습니다. content-type=${contentType}`
      };
    }
  } catch (error) {
    return {
      ok: false,
      message: `Instagram 공개 영상 URL 확인에 실패했습니다: ${error instanceof Error ? error.message : String(error)}`
    };
  }

  return { ok: true };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function failure(platform, prefix, response) {
  const detail = await response.text();
  return {
    platform,
    status: "failed",
    message: `${prefix} HTTP ${response.status}: ${detail}`
  };
}
