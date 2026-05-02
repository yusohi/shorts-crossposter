import "./env.js";
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { suggestPostMetadataFromBrief } from "./analyzer.js";
import { analyzeVideoWithOpenAI, remixMetadataWithOpenAI } from "./openaiVideoAnalyzer.js";
import { readMultipartForm } from "./multipart.js";
import { publishPost } from "./publisher.js";
import { validateManifest } from "./manifest.js";
import { createYouTubeAuthUrl, getYouTubeAuthStatus, handleYouTubeOAuthCallback } from "./youtubeAuth.js";
import { createTikTokAuthUrl, getTikTokAuthStatus, handleTikTokOAuthCallback } from "./tiktokAuth.js";
import { createInstagramAuthUrl, getInstagramAuthStatus, handleInstagramOAuthCallback } from "./instagramAuth.js";
import { createPublicVideoUrl, getPublicVideoHostStatus } from "./publicVideoHost.js";

const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? "0.0.0.0";
const PUBLIC_DIR = resolve("web");
const UPLOAD_DIR = resolve("uploads");

const MIME_TYPES = {
  ".html": "text/html; charset=UTF-8",
  ".css": "text/css; charset=UTF-8",
  ".js": "text/javascript; charset=UTF-8",
  ".json": "application/json; charset=UTF-8",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm"
};

function json(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=UTF-8" });
  response.end(JSON.stringify(payload, null, 2));
}

async function readRequestJson(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

async function serveStatic(request, pathname, response) {
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  const filePath = join(PUBLIC_DIR, cleanPath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const file = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": MIME_TYPES[extname(filePath)] ?? "application/octet-stream",
      "Content-Length": file.length
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    response.end(file);
  } catch {
    response.writeHead(404);
    response.end("Not found");
  }
}

async function serveUploadedVideo(request, pathname, response) {
  const fileName = basename(decodeURIComponent(pathname.replace("/uploads/", "")));
  const filePath = resolve(UPLOAD_DIR, fileName);

  if (!filePath.startsWith(UPLOAD_DIR)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  try {
    const info = await stat(filePath);
    const contentType = MIME_TYPES[extname(filePath)] ?? "application/octet-stream";
    const range = request.headers.range;

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        response.writeHead(416, { "Content-Range": `bytes */${info.size}` });
        response.end();
        return;
      }

      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Number(match[2]) : info.size - 1;
      if (start >= info.size || end >= info.size || start > end) {
        response.writeHead(416, { "Content-Range": `bytes */${info.size}` });
        response.end();
        return;
      }

      response.writeHead(206, {
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=3600",
        "Content-Length": end - start + 1,
        "Content-Range": `bytes ${start}-${end}/${info.size}`,
        "Content-Type": contentType
      });
      if (request.method === "HEAD") {
        response.end();
        return;
      }
      createReadStream(filePath, { start, end }).pipe(response);
      return;
    }

    response.writeHead(200, {
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=3600",
      "Content-Length": info.size,
      "Content-Type": contentType
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    createReadStream(filePath).pipe(response);
  } catch {
    response.writeHead(404);
    response.end("Not found");
  }
}

function safeFileName(fileName) {
  return fileName.replace(/[^가-힣a-zA-Z0-9._-]/g, "_");
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host}`);

  if (["GET", "HEAD"].includes(request.method) && url.pathname.startsWith("/uploads/")) {
    await serveUploadedVideo(request, url.pathname, response);
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/youtube/status") {
    json(response, 200, { ok: true, youtube: getYouTubeAuthStatus() });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/tiktok/status") {
    json(response, 200, { ok: true, tiktok: getTikTokAuthStatus() });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/instagram/status") {
    json(response, 200, { ok: true, instagram: getInstagramAuthStatus() });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/public-video-host/status") {
    json(response, 200, { ok: true, publicVideoHost: getPublicVideoHostStatus() });
    return;
  }

  if (request.method === "GET" && url.pathname === "/auth/youtube/start") {
    try {
      response.writeHead(302, { Location: createYouTubeAuthUrl() });
      response.end();
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("YouTube 연결 준비 실패", error instanceof Error ? error.message : String(error)));
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/auth/youtube/callback") {
    try {
      const error = url.searchParams.get("error");
      if (error) throw new Error(`Google OAuth 오류: ${error}`);
      await handleYouTubeOAuthCallback({
        code: url.searchParams.get("code"),
        state: url.searchParams.get("state")
      });
      response.writeHead(200, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("YouTube 연결 완료", "이 창을 닫고 앱으로 돌아가 새로고침하세요."));
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("YouTube 연결 실패", error instanceof Error ? error.message : String(error)));
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/auth/tiktok/start") {
    try {
      response.writeHead(302, { Location: createTikTokAuthUrl() });
      response.end();
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("TikTok 연결 준비 실패", error instanceof Error ? error.message : String(error)));
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/auth/tiktok/callback") {
    try {
      const error = url.searchParams.get("error");
      const errorDescription = url.searchParams.get("error_description");
      if (error) throw new Error(`TikTok OAuth 오류: ${errorDescription ?? error}`);
      await handleTikTokOAuthCallback({
        code: url.searchParams.get("code"),
        state: url.searchParams.get("state")
      });
      response.writeHead(200, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("TikTok 연결 완료", "이 창을 닫고 앱으로 돌아가 새로고침하세요."));
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("TikTok 연결 실패", error instanceof Error ? error.message : String(error)));
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/auth/instagram/start") {
    try {
      response.writeHead(302, { Location: createInstagramAuthUrl() });
      response.end();
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("Instagram 연결 준비 실패", error instanceof Error ? error.message : String(error)));
    }
    return;
  }

  if (request.method === "GET" && url.pathname === "/auth/instagram/callback") {
    try {
      const error = url.searchParams.get("error");
      const errorDescription = url.searchParams.get("error_description");
      if (error) throw new Error(`Meta OAuth 오류: ${errorDescription ?? error}`);
      const token = await handleInstagramOAuthCallback({
        code: url.searchParams.get("code"),
        state: url.searchParams.get("state")
      });
      response.writeHead(200, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("Instagram 연결 완료", `${token.username ?? "Instagram"} 계정이 연결됐습니다. 이 창을 닫고 앱으로 돌아가 새로고침하세요.`));
    } catch (error) {
      response.writeHead(500, { "Content-Type": "text/html; charset=UTF-8" });
      response.end(authResultPage("Instagram 연결 실패", error instanceof Error ? error.message : String(error)));
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/analyze-video") {
    try {
      const form = await readMultipartForm(request);
      const video = form.files.video;
      if (!video) {
        json(response, 400, { ok: false, errors: ["video file is required."] });
        return;
      }

      await mkdir(UPLOAD_DIR, { recursive: true });
      const savedName = `${randomUUID()}-${safeFileName(video.fileName)}`;
      const savedPath = join(UPLOAD_DIR, savedName);
      await writeFile(savedPath, video.buffer);

      const suggestions = suggestPostMetadataFromBrief({
        fileName: video.fileName,
        duration: form.fields.duration,
        width: form.fields.width,
        height: form.fields.height,
        brief: form.fields.brief
      });

      json(response, 200, {
        ok: true,
        video: {
          path: savedPath,
          fileName: video.fileName,
          size: video.buffer.length,
          contentType: video.contentType
        },
        suggestions
      });
    } catch (error) {
      json(response, 500, {
        ok: false,
        errors: [error instanceof Error ? error.message : String(error)]
      });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/publish") {
    try {
      const payload = await readRequestJson(request);
      const manifest = payload.manifest;
      const validation = validateManifest(manifest);

      if (!validation.ok) {
        json(response, 400, { ok: false, errors: validation.errors });
        return;
      }

      const results = await publishPost(manifest, {
        dryRun: payload.dryRun !== false,
        platform: payload.platform || null
      });

      json(response, 200, { ok: true, results });
    } catch (error) {
      json(response, 500, {
        ok: false,
        errors: [error instanceof Error ? error.message : String(error)]
      });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/create-public-video-url") {
    try {
      const payload = await readRequestJson(request);
      const result = await createPublicVideoUrl(payload.videoPath);
      json(response, 200, { ok: true, ...result });
    } catch (error) {
      json(response, 400, {
        ok: false,
        errors: [error instanceof Error ? error.message : String(error)]
      });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/ai-analyze-video") {
    try {
      const payload = await readRequestJson(request);
      const result = await analyzeVideoWithOpenAI(payload);
      json(response, result.ok ? 200 : 400, result);
    } catch (error) {
      json(response, 500, {
        ok: false,
        errors: [error instanceof Error ? error.message : String(error)]
      });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/remix-post") {
    try {
      const payload = await readRequestJson(request);
      const result = await remixMetadataWithOpenAI(payload);
      json(response, result.ok ? 200 : 400, result);
    } catch (error) {
      json(response, 500, {
        ok: false,
        errors: [error instanceof Error ? error.message : String(error)]
      });
    }
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/suggest-post") {
    try {
      const payload = await readRequestJson(request);
      json(response, 200, {
        ok: true,
        suggestions: suggestPostMetadataFromBrief(payload)
      });
    } catch (error) {
      json(response, 500, {
        ok: false,
        errors: [error instanceof Error ? error.message : String(error)]
      });
    }
    return;
  }

  if (["GET", "HEAD"].includes(request.method)) {
    await serveStatic(request, url.pathname, response);
    return;
  }

  response.writeHead(405);
  response.end("Method not allowed");
});

server.listen(PORT, HOST, () => {
  const displayHost = HOST === "0.0.0.0" ? "localhost" : HOST;
  console.log(`Shorts Crossposter running at http://${displayHost}:${PORT}`);
});

function authResultPage(title, message) {
  return `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <style>
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #eef2f7; color: #172033; font-family: system-ui, sans-serif; }
      main { width: min(520px, calc(100vw - 40px)); background: white; border: 1px solid #d8dee8; border-radius: 18px; padding: 28px; box-shadow: 0 20px 60px rgba(26,37,62,.12); }
      h1 { margin: 0 0 12px; font-size: 28px; }
      p { color: #657084; line-height: 1.6; }
      a { color: #0e7c86; font-weight: 800; }
    </style>
  </head>
  <body>
    <main>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(message)}</p>
      <p><a href="/">앱으로 돌아가기</a></p>
    </main>
  </body>
</html>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
