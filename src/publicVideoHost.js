import { readFile, stat } from "node:fs/promises";
import { createHmac, createHash, randomUUID } from "node:crypto";
import { basename, extname, resolve, sep } from "node:path";

const SERVICE = "s3";
const REGION = "auto";

export function getPublicVideoHostStatus() {
  const tmpFilesConfigured = process.env.PUBLIC_VIDEO_HOST_PROVIDER === "tmpfiles";
  const tunnelConfigured = Boolean(process.env.PUBLIC_TUNNEL_BASE_URL);
  const r2Configured = Boolean(
    process.env.R2_ACCOUNT_ID &&
      process.env.R2_ACCESS_KEY_ID &&
      process.env.R2_SECRET_ACCESS_KEY &&
      process.env.R2_BUCKET &&
      process.env.R2_PUBLIC_BASE_URL
  );

  return {
    configured: tmpFilesConfigured || tunnelConfigured || r2Configured,
    provider: tmpFilesConfigured ? "tmpfiles" : tunnelConfigured ? "public-tunnel" : "cloudflare-r2",
    tmpFilesConfigured,
    tunnelConfigured,
    r2Configured
  };
}

export async function createPublicVideoUrl(videoPath) {
  if (!videoPath) throw new Error("공개 URL을 만들 영상 경로가 없습니다.");
  try {
    if (process.env.PUBLIC_VIDEO_HOST_PROVIDER === "tmpfiles") return await createTmpFilesVideoUrl(videoPath);
    if (process.env.PUBLIC_TUNNEL_BASE_URL) return await createTunnelVideoUrl(videoPath);

    assertR2Configured();

    const file = await readFile(videoPath);
    const info = await stat(videoPath);
    if (!info.isFile()) throw new Error("영상 파일 경로가 올바르지 않습니다.");

    const extension = extname(videoPath).toLowerCase() || ".mp4";
    const key = `shorts-crossposter/${new Date().toISOString().slice(0, 10)}/${randomUUID()}-${safeObjectName(basename(videoPath, extension))}${extension}`;
    await uploadToR2({ key, file, contentType: contentTypeFor(extension) });

    return {
      publicUrl: `${trimTrailingSlash(process.env.R2_PUBLIC_BASE_URL)}/${encodeObjectKey(key)}`,
      key
    };
  } catch (error) {
    throw new Error(toPublicVideoErrorMessage(error));
  }
}

function toPublicVideoErrorMessage(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (error?.code === "ENOENT" || message.includes("ENOENT") || message.includes("no such file")) {
    return "서버 임시 저장소에서 영상 파일을 찾지 못했습니다. Render가 재시작됐거나 오래된 파일 경로입니다. 영상을 다시 첨부한 뒤 공개 URL을 만들어 주세요.";
  }
  return message;
}

async function createTmpFilesVideoUrl(videoPath) {
  const absolutePath = resolve(videoPath);
  const info = await stat(absolutePath);
  if (!info.isFile()) throw new Error("영상 파일 경로가 올바르지 않습니다.");

  const file = await readFile(absolutePath);
  const extension = normalizedVideoExtension(extname(absolutePath).toLowerCase());
  const fileName = `instagram-video-${randomUUID()}${extension}`;
  const form = new FormData();
  form.append("file", new Blob([file], { type: contentTypeFor(extension) }), fileName);

  const response = await fetch("https://tmpfiles.org/api/v1/upload", {
    method: "POST",
    body: form
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.status !== "success" || !payload?.data?.url) {
    throw new Error(`tmpfiles 업로드 실패 HTTP ${response.status}: ${JSON.stringify(payload)}`);
  }

  const directUrl = payload.data.url
    .replace(/^http:\/\//, "https://")
    .replace("tmpfiles.org/", "tmpfiles.org/dl/");

  return {
    publicUrl: directUrl,
    key: fileName
  };
}

async function createTunnelVideoUrl(videoPath) {
  const absolutePath = resolve(videoPath);
  const uploadRoot = resolve("uploads");
  if (absolutePath !== uploadRoot && !absolutePath.startsWith(`${uploadRoot}${sep}`)) {
    throw new Error("무료 터널 방식은 앱에 드래그해서 저장된 uploads 폴더 영상만 공개 URL로 만들 수 있습니다.");
  }

  const info = await stat(absolutePath);
  if (!info.isFile()) throw new Error("영상 파일 경로가 올바르지 않습니다.");

  return {
    publicUrl: `${trimTrailingSlash(process.env.PUBLIC_TUNNEL_BASE_URL)}/uploads/${encodeURIComponent(basename(absolutePath))}`,
    key: basename(absolutePath)
  };
}

async function uploadToR2({ key, file, contentType }) {
  const bucket = process.env.R2_BUCKET;
  const host = `${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const path = `/${bucket}/${encodeObjectKey(key)}`;
  const url = `https://${host}${path}`;
  const now = new Date();
  const amzDate = toAmzDate(now);
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(file);

  const headers = {
    "content-type": contentType,
    host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate
  };
  headers.authorization = buildAuthorizationHeader({
    method: "PUT",
    path,
    query: "",
    headers,
    payloadHash,
    dateStamp,
    amzDate
  });

  const response = await fetch(url, {
    method: "PUT",
    headers,
    body: file
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Cloudflare R2 업로드 실패 HTTP ${response.status}: ${detail}`);
  }
}

function buildAuthorizationHeader({ method, path, query, headers, payloadHash, dateStamp, amzDate }) {
  const signedHeaders = Object.keys(headers).sort().join(";");
  const canonicalHeaders = Object.keys(headers)
    .sort()
    .map((name) => `${name}:${String(headers[name]).trim()}\n`)
    .join("");
  const canonicalRequest = [
    method,
    path,
    query,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join("\n");
  const credentialScope = `${dateStamp}/${REGION}/${SERVICE}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest)
  ].join("\n");
  const signingKey = getSigningKey(process.env.R2_SECRET_ACCESS_KEY, dateStamp);
  const signature = hmacHex(signingKey, stringToSign);

  return [
    `AWS4-HMAC-SHA256 Credential=${process.env.R2_ACCESS_KEY_ID}/${credentialScope}`,
    `SignedHeaders=${signedHeaders}`,
    `Signature=${signature}`
  ].join(", ");
}

function getSigningKey(secret, dateStamp) {
  const kDate = hmac(Buffer.from(`AWS4${secret}`, "utf8"), dateStamp);
  const kRegion = hmac(kDate, REGION);
  const kService = hmac(kRegion, SERVICE);
  return hmac(kService, "aws4_request");
}

function hmac(key, value) {
  return createHmac("sha256", key).update(value).digest();
}

function hmacHex(key, value) {
  return createHmac("sha256", key).update(value).digest("hex");
}

function sha256Hex(value) {
  return createHash("sha256").update(value).digest("hex");
}

function toAmzDate(date) {
  return date.toISOString().replace(/[:-]|\.\d{3}/g, "");
}

function encodeObjectKey(key) {
  return key.split("/").map(encodeURIComponent).join("/");
}

function safeObjectName(value) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "video";
}

function trimTrailingSlash(value) {
  return String(value).replace(/\/+$/, "");
}

function contentTypeFor(extension) {
  if (extension === ".mov") return "video/quicktime";
  if (extension === ".webm") return "video/webm";
  return "video/mp4";
}

function normalizedVideoExtension(extension) {
  if (extension === ".mov") return ".mov";
  if (extension === ".webm") return ".webm";
  return ".mp4";
}

function assertR2Configured() {
  if (!getPublicVideoHostStatus().configured) {
    throw new Error("Instagram 공개 URL 설정이 필요합니다. 무료로 하려면 cloudflared 터널을 켠 뒤 PUBLIC_TUNNEL_BASE_URL을 .env에 넣어 주세요. 저장소 방식을 쓰려면 R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_BASE_URL을 넣어 주세요.");
  }
}
