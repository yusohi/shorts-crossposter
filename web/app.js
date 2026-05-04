const form = document.querySelector("#publishForm");
const output = document.querySelector("#output");
const dropzone = document.querySelector("#dropzone");
const videoFile = document.querySelector("#videoFile");
const preview = document.querySelector("#preview");
const fileStatus = document.querySelector("#fileStatus");
const publicUrl = document.querySelector("#publicUrl");
const createPublicUrl = document.querySelector("#createPublicUrl");
const publicUrlStatus = document.querySelector("#publicUrlStatus");
const privacy = document.querySelector("#privacy");
const scheduleField = document.querySelector("#scheduleField");
const publishAt = document.querySelector("#publishAt");
const contentBrief = document.querySelector("#contentBrief");
const analysisStatus = document.querySelector("#analysisStatus");
const youtubeConnect = document.querySelector("#youtubeConnect");
const youtubeStatus = document.querySelector("#youtubeStatus");
const instagramConnect = document.querySelector("#instagramConnect");
const instagramStatus = document.querySelector("#instagramStatus");
const tiktokConnect = document.querySelector("#tiktokConnect");
const tiktokStatus = document.querySelector("#tiktokStatus");
const publishStatus = document.querySelector("#publishStatus");
const publishSubmitButton = form.querySelector('button[type="submit"]');
const analysisProgressLabel = document.querySelector("#analysisProgressLabel");
const analysisProgressValue = document.querySelector("#analysisProgressValue");
const analysisProgressBar = document.querySelector("#analysisProgressBar");
const publishProgressLabel = document.querySelector("#publishProgressLabel");
const publishProgressValue = document.querySelector("#publishProgressValue");
const publishProgressBar = document.querySelector("#publishProgressBar");
const backgroundScene = document.querySelector(".background-scene");
let currentVideoContext = null;
let currentVideoPath = null;
let lastAnalysis = null;
let previousTitles = [];
let activeProgressTimer = null;

const APP_ORIGIN = window.location.origin;
const PUBLISH_TIMEOUT_MS = 8 * 60 * 1000;
const PLATFORM_LABELS = {
  youtube: "YouTube",
  instagram: "Instagram",
  tiktok: "TikTok"
};

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function syncBackgroundScroll() {
  if (!backgroundScene) return;
  backgroundScene.style.setProperty("--scroll-shift", `${Math.min(window.scrollY, 1800)}px`);
}

function randomizeBackgroundLogos() {
  if (!backgroundScene) return;
  const tiles = [...backgroundScene.querySelectorAll(".platform-tile")];
  if (!tiles.length) return;

  const pageHeight = Math.max(document.body.scrollHeight, window.innerHeight + 900);
  const maxTop = Math.max(180, pageHeight - 170);
  const gap = Math.max(128, maxTop / Math.max(tiles.length, 1));
  const shuffled = [...tiles].sort(() => Math.random() - 0.5);
  const columns = [
    { side: "left", min: 2, max: 12 },
    { side: "left", min: 10, max: 22 },
    { side: "right", min: 2, max: 12 },
    { side: "right", min: 10, max: 22 }
  ];

  shuffled.forEach((tile, index) => {
    const column = columns[index % columns.length];
    const top = Math.max(52, Math.min(maxTop, 74 + index * gap + randomBetween(-46, 46)));
    const rotateY = (column.side === "left" ? -1 : 1) * randomBetween(10, 24);

    tile.style.top = `${top.toFixed(0)}px`;
    tile.style.left = column.side === "left" ? `${randomBetween(column.min, column.max).toFixed(1)}vw` : "auto";
    tile.style.right = column.side === "right" ? `${randomBetween(column.min, column.max).toFixed(1)}vw` : "auto";
    tile.style.setProperty("--tile-scale", randomBetween(0.78, 1.12).toFixed(2));
    tile.style.setProperty("--tile-rotate-x", `${randomBetween(8, 18).toFixed(1)}deg`);
    tile.style.setProperty("--tile-rotate-y", `${rotateY.toFixed(1)}deg`);
    tile.style.setProperty("--tile-rotate-z", `${randomBetween(-14, 14).toFixed(1)}deg`);
    tile.style.setProperty("--drift", `-${randomBetween(0.035, 0.105).toFixed(3)}`);
    tile.classList.add("is-randomized");
  });
}

let backgroundLogoResizeTimer = null;
function queueBackgroundLogoRandomize() {
  clearTimeout(backgroundLogoResizeTimer);
  backgroundLogoResizeTimer = setTimeout(randomizeBackgroundLogos, 160);
}

window.addEventListener("scroll", syncBackgroundScroll, { passive: true });
window.addEventListener("resize", queueBackgroundLogoRandomize, { passive: true });
window.addEventListener("load", randomizeBackgroundLogos);
syncBackgroundScroll();
randomizeBackgroundLogos();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {
      // The app still works without offline shell caching.
    });
  });
}

function normalizeConnectLinks() {
  youtubeConnect.href = `${APP_ORIGIN}/auth/youtube/start`;
  instagramConnect.href = `${APP_ORIGIN}/auth/instagram/start`;
  tiktokConnect.href = `${APP_ORIGIN}/auth/tiktok/start`;
}

function getPlatforms() {
  return [...document.querySelectorAll('input[name="platform"]')].reduce((platforms, input) => {
    platforms[input.value] = input.checked;
    return platforms;
  }, {});
}

function formatPlatformList(platforms) {
  return platforms.map((platform) => PLATFORM_LABELS[platform] ?? platform).join(", ");
}

async function refreshYouTubeStatus() {
  const response = await fetch("/api/youtube/status");
  const payload = await response.json();
  const status = payload.youtube;

  youtubeConnect.classList.remove("connected", "not-configured");
  if (!status.configured) {
    youtubeConnect.textContent = "YouTube 설정 필요";
    youtubeConnect.classList.add("not-configured");
    youtubeStatus.textContent = "Google OAuth 설정 필요";
    return;
  }

  if (status.connected) {
    youtubeConnect.textContent = "YouTube 연결됨";
    youtubeConnect.classList.add("connected");
    youtubeStatus.textContent = "YouTube 계정 연결 완료";
    return;
  }

  youtubeConnect.textContent = "YouTube 연결";
  youtubeStatus.textContent = "YouTube 계정 연결 전";
}

async function refreshTikTokStatus() {
  const response = await fetch("/api/tiktok/status");
  const payload = await response.json();
  const status = payload.tiktok;

  tiktokConnect.classList.remove("connected", "not-configured");
  if (!status.configured) {
    tiktokConnect.textContent = "TikTok 설정 필요";
    tiktokConnect.classList.add("not-configured");
    tiktokStatus.textContent = "TikTok Client Key/Secret 설정 필요";
    tiktokStatus.title = `Redirect URI: ${status.redirectUri}`;
    return;
  }

  if (status.connected) {
    tiktokConnect.textContent = "TikTok 연결됨";
    tiktokConnect.classList.add("connected");
    tiktokStatus.textContent = "TikTok 계정 연결 완료";
    tiktokStatus.title = `권한: ${status.scopes.join(", ")}`;
    return;
  }

  tiktokConnect.textContent = "TikTok 연결";
  tiktokStatus.textContent = "TikTok 계정 연결 전";
  tiktokStatus.title = `Redirect URI: ${status.redirectUri}`;
}

async function refreshInstagramStatus() {
  const response = await fetch("/api/instagram/status");
  const payload = await response.json();
  const status = payload.instagram;

  instagramConnect.classList.remove("connected", "not-configured");
  if (!status.configured) {
    instagramConnect.textContent = "Instagram 설정 필요";
    instagramConnect.classList.add("not-configured");
    instagramStatus.textContent = "Facebook App ID/Secret 필요";
    instagramStatus.title = `Redirect URI: ${status.redirectUri}`;
    return;
  }

  if (status.oauthConnected) {
    instagramConnect.textContent = "Instagram 연결됨";
    instagramConnect.classList.add("connected");
    instagramStatus.textContent = status.username
      ? `Instagram 계정 연결 완료 (@${status.username})`
      : `Instagram API 설정 완료 (${status.igUserId})`;
    instagramStatus.title = "Instagram은 로컬 파일 직접 업로드 방식을 사용합니다.";
    return;
  }

  if (status.envConnected) {
    instagramConnect.textContent = "Instagram 다시 연결";
    instagramStatus.textContent = "수동 토큰 감지됨. Meta 로그인으로 다시 연결 필요";
    instagramStatus.title = `Redirect URI: ${status.redirectUri}`;
    return;
  }

  instagramConnect.textContent = "Instagram 연결";
  instagramStatus.textContent = "Instagram 계정 연결 전";
  instagramStatus.title = `Redirect URI: ${status.redirectUri}`;
}

function setDropzoneState(state, title, detail) {
  dropzone.classList.remove("is-uploading", "is-attached", "is-error");
  if (state) dropzone.classList.add(state);

  const titleNode = dropzone.querySelector("[data-drop-title]");
  const detailNode = dropzone.querySelector("[data-drop-detail]");
  if (titleNode) titleNode.textContent = title;
  if (detailNode) detailNode.textContent = detail;
}

function friendlyPublicUrlError(message = "") {
  const text = String(message);
  if (text.includes("ENOENT") || text.includes("no such file") || text.includes("/uploads/")) {
    return "서버 임시 저장소에서 영상을 찾지 못했습니다. 영상을 다시 첨부한 뒤 Instagram용 공개 URL을 만들어 주세요.";
  }
  return text || "공개 URL 생성에 실패했습니다.";
}

function buildManifest() {
  const title = document.querySelector("#title").value.trim();
  const description = document.querySelector("#description").value.trim();

  return {
    video: {
      path: document.querySelector("#videoPath").value.trim(),
      publicUrl: publicUrl.value.trim()
    },
    post: {
      title,
      description: description || title,
      hashtags: document.querySelector("#hashtags").value
        .split(",")
        .map((tag) => tag.replace(/^#/, "").trim())
        .filter(Boolean),
      privacy: privacy.value,
      publishAt: publishAt.value ? new Date(publishAt.value).toISOString() : ""
    },
    platforms: getPlatforms()
  };
}

function updateScheduleVisibility() {
  const scheduled = privacy.value === "scheduled";
  scheduleField.hidden = !scheduled;
  publishAt.required = scheduled;
  if (scheduled && !publishAt.value) {
    const defaultDate = new Date(Date.now() + 60 * 60 * 1000);
    publishAt.value = toDateTimeLocalValue(defaultDate);
  }
}

function toDateTimeLocalValue(date) {
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return offsetDate.toISOString().slice(0, 16);
}

function applySuggestions(payload) {
  const title = payload.suggestions.title;
  document.querySelector("#title").value = title;
  document.querySelector("#description").value = shortDescription(payload.suggestions.description);
  document.querySelector("#hashtags").value = normalizeUiTags(payload.suggestions.hashtags).join(", ");
  if (title && !previousTitles.includes(title)) previousTitles.push(title);
}

function setAnalysisStatus(message, type = "idle") {
  analysisStatus.textContent = message;
  analysisStatus.classList.remove("success", "error");
  if (type !== "idle") analysisStatus.classList.add(type);
}

function setPublishStatus(message, type = "idle") {
  publishStatus.textContent = message;
  publishStatus.classList.remove("running", "success", "error");
  if (type !== "idle") publishStatus.classList.add(type);
}

function setPublishStatusHtml(html, type = "idle") {
  publishStatus.innerHTML = html;
  publishStatus.classList.remove("running", "success", "error");
  if (type !== "idle") publishStatus.classList.add(type);
}

function setProgress(target, percent, label) {
  const safePercent = Math.max(0, Math.min(100, Math.round(percent)));
  const labelNode = target === "analysis" ? analysisProgressLabel : publishProgressLabel;
  const valueNode = target === "analysis" ? analysisProgressValue : publishProgressValue;
  const barNode = target === "analysis" ? analysisProgressBar : publishProgressBar;
  labelNode.textContent = label;
  valueNode.textContent = `${safePercent}%`;
  barNode.style.width = `${safePercent}%`;
}

function startSoftProgress(target, from, to, label) {
  stopSoftProgress();
  let current = from;
  setProgress(target, current, label);
  activeProgressTimer = window.setInterval(() => {
    current += Math.max(1, Math.round((to - current) * 0.08));
    if (current >= to) current = to;
    setProgress(target, current, label);
  }, 700);
}

function stopSoftProgress() {
  if (activeProgressTimer) {
    window.clearInterval(activeProgressTimer);
    activeProgressTimer = null;
  }
}

async function fetchJsonWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = {
        ok: false,
        errors: [text || `서버 응답을 읽지 못했습니다. HTTP ${response.status}`]
      };
    }

    if (!response.ok && payload.ok !== false) {
      return {
        ok: false,
        errors: [`요청이 실패했습니다. HTTP ${response.status}`],
        payload
      };
    }

    return payload;
  } finally {
    window.clearTimeout(timer);
  }
}

function uploadWaitMessage(platforms) {
  if (platforms.includes("instagram")) {
    return "Instagram Reels는 Meta에서 영상 처리를 끝낼 때까지 2-5분 정도 걸릴 수 있습니다. 88%는 서버 응답 대기 단계예요.";
  }

  if (platforms.includes("youtube") && platforms.includes("tiktok")) {
    return "YouTube와 TikTok을 차례로 업로드하는 중입니다. 영상 용량이 크면 몇 분 걸릴 수 있어요.";
  }

  return "플랫폼 서버에 영상을 보내는 중입니다. 영상 용량이 크면 잠시 88%에서 대기할 수 있어요.";
}

function createPlatformStates(platforms) {
  return platforms.map((platform) => ({
    platform,
    status: "queued",
    message: "대기 중"
  }));
}

function platformStatusText(state) {
  if (state.status === "running") return "처리 중";
  if (state.status === "published") return "게시 완료";
  if (state.status === "uploaded") return "업로드 완료";
  if (state.status === "dry-run") return "검증 완료";
  if (state.status === "blocked") return "차단됨";
  if (state.status === "failed") return "실패";
  return "대기 중";
}

function platformRunningMessage(platform, dryRun) {
  if (dryRun) return `${PLATFORM_LABELS[platform] ?? platform} 설정 확인 중...`;
  if (platform === "instagram") return "Instagram 처리 중...";
  if (platform === "tiktok") return "TikTok 업로드 처리 중...";
  return "YouTube 업로드 처리 중...";
}

function platformDoneMessage(result, dryRun) {
  if (dryRun) return "설정 확인 완료";
  return cleanResultMessage(result);
}

function renderPlatformProgress(states, type = "running") {
  const items = states.map((state) => {
    const label = PLATFORM_LABELS[state.platform] ?? state.platform;
    const safeMessage = escapeHtml(state.message || platformStatusText(state));
    return `
      <li class="platform-progress-item ${escapeHtml(state.status)}">
        <span class="platform-progress-main">
          <strong>${escapeHtml(label)}</strong>
          <span>${safeMessage}</span>
        </span>
        <span class="platform-progress-pill">${escapeHtml(platformStatusText(state))}</span>
      </li>
    `;
  }).join("");

  setPublishStatusHtml(`<ul class="platform-progress-list">${items}</ul>`, type);
}

function platformProgressPercent(states) {
  if (!states.length) return 0;
  const finishedWeight = states.reduce((total, state) => {
    if (["published", "uploaded", "dry-run"].includes(state.status)) return total + 1;
    if (["failed", "blocked"].includes(state.status)) return total + 1;
    if (state.status === "running") return total + 0.5;
    return total;
  }, 0);

  return Math.max(8, Math.min(100, Math.round((finishedWeight / states.length) * 100)));
}

function getVideoMetadata(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    preview.src = url;
    preview.hidden = false;
    preview.onloadedmetadata = () => {
      resolve({
        duration: preview.duration,
        width: preview.videoWidth,
        height: preview.videoHeight
      });
    };
    preview.onerror = () => resolve({ duration: "", width: "", height: "" });
  });
}

async function analyzeFile(file) {
  fileStatus.textContent = `${file.name} 분석 중...`;
  setDropzoneState("is-uploading", "영상 저장 중...", `${file.name} 파일을 서버에 보내고 있습니다.`);
  output.textContent = "영상 파일을 저장하고 게시글 초안을 만드는 중...";
  setProgress("analysis", 5, "영상 메타데이터 읽는 중");

  const metadata = await getVideoMetadata(file);
  setProgress("analysis", 12, "로컬 서버로 영상 보내는 중");
  const formData = new FormData();
  formData.append("video", file);
  formData.append("duration", String(metadata.duration || ""));
  formData.append("width", String(metadata.width || ""));
  formData.append("height", String(metadata.height || ""));
  formData.append("brief", contentBrief.value.trim());

  const payload = await postFormWithProgress("/api/analyze-video", formData, (percent) => {
    setProgress("analysis", 12 + percent * 0.28, "로컬 서버에 영상 저장 중");
  });

  if (!payload.ok) {
    output.textContent = JSON.stringify(payload, null, 2);
    fileStatus.textContent = "영상 분석에 실패했습니다.";
    setDropzoneState("is-error", "영상 저장 실패", "다시 드래그 앤 드롭해 주세요.");
    setAnalysisStatus("영상 저장 중 문제가 생겼습니다. 결과 로그를 확인해 주세요.", "error");
    setProgress("analysis", 0, "영상 저장 실패");
    return;
  }

  setProgress("analysis", 45, "게시글 초안 적용 중");
  document.querySelector("#videoPath").value = payload.video.path;
  publicUrl.value = "";
  publicUrlStatus.textContent = "Instagram은 로컬 파일 직접 업로드 방식을 사용합니다. 공개 URL은 예비 방식입니다.";
  applySuggestions(payload);
  currentVideoPath = payload.video.path;
  currentVideoContext = {
    fileName: payload.video.fileName,
    duration: metadata.duration || "",
    width: metadata.width || "",
    height: metadata.height || ""
  };

  fileStatus.textContent = `${payload.video.fileName} 저장 완료`;
  setDropzoneState("is-attached", "영상 첨부 완료", `${payload.video.fileName} 저장 완료`);
  setAnalysisStatus("영상은 저장됐습니다. 정확한 제목은 AI 음성/장면 분석을 실행하면 생성됩니다.");
  setProgress("analysis", 50, "영상 저장 완료");
  output.textContent = JSON.stringify(
    {
      ok: true,
      message: "게시글 초안을 자동으로 채웠습니다.",
      analysis: payload.suggestions.analysis
    },
    null,
    2
  );
}

async function createInstagramPublicUrl() {
  const videoPath = currentVideoPath || document.querySelector("#videoPath").value.trim();
  if (!videoPath) {
    publicUrlStatus.textContent = "먼저 영상을 드래그 앤 드롭해 주세요.";
    return;
  }

  createPublicUrl.disabled = true;
  publicUrlStatus.textContent = "영상을 임시 저장소에 업로드해서 공개 URL을 만드는 중...";
  setProgress("publish", 12, "Instagram 공개 URL 준비 중");

  try {
    const response = await fetch("/api/create-public-video-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoPath })
    });
    const payload = await response.json();
    if (!payload.ok) {
      publicUrlStatus.textContent = friendlyPublicUrlError(payload.errors?.[0]);
      setProgress("publish", 0, "공개 URL 생성 실패");
      return;
    }

    publicUrl.value = payload.publicUrl;
    publicUrlStatus.textContent = "Instagram용 공개 URL이 준비됐습니다.";
    setProgress("publish", 100, "공개 URL 생성 완료");
  } catch (error) {
    publicUrlStatus.textContent = friendlyPublicUrlError(error.message);
    setProgress("publish", 0, "공개 URL 생성 실패");
  } finally {
    createPublicUrl.disabled = false;
  }
}

function needsInstagramPublicUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol !== "https:" || ["example.com", "localhost", "127.0.0.1"].includes(url.hostname);
  } catch {
    return true;
  }
}

async function ensureInstagramPublicUrl(platforms) {
  if (!platforms.includes("instagram")) return true;
  if (!needsInstagramPublicUrl(publicUrl.value.trim())) return true;

  setPublishStatus("Instagram용 공개 영상 URL을 먼저 준비하고 있습니다...", "running");
  await createInstagramPublicUrl();
  return !needsInstagramPublicUrl(publicUrl.value.trim());
}

function postFormWithProgress(url, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress((event.loaded / event.total) * 100);
    };
    request.onload = () => {
      try {
        resolve(JSON.parse(request.responseText));
      } catch (error) {
        reject(error);
      }
    };
    request.onerror = () => reject(new Error("요청 중 네트워크 오류가 발생했습니다."));
    request.send(formData);
  });
}

async function captureFrames(count = 5, onFrame = () => {}) {
  if (!preview.src) return [];
  const duration = preview.duration;
  if (!Number.isFinite(duration) || duration <= 0) return [];

  const canvas = document.createElement("canvas");
  const width = Math.min(preview.videoWidth || 720, 720);
  const height = Math.round(width * ((preview.videoHeight || 1280) / (preview.videoWidth || 720)));
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  const originalTime = preview.currentTime;
  const frames = [];

  for (let i = 0; i < count; i += 1) {
    const ratio = count === 1 ? 0.5 : (i + 1) / (count + 1);
    await seekVideo(duration * ratio);
    context.drawImage(preview, 0, 0, width, height);
    frames.push(canvas.toDataURL("image/jpeg", 0.72));
    onFrame(i + 1, count);
  }

  await seekVideo(originalTime);
  return frames;
}

function seekVideo(time) {
  return new Promise((resolve) => {
    const done = () => {
      preview.removeEventListener("seeked", done);
      resolve();
    };
    preview.addEventListener("seeked", done);
    preview.currentTime = Math.max(0, Math.min(time, preview.duration || time));
  });
}

async function analyzeWithAI() {
  const videoPath = currentVideoPath || document.querySelector("#videoPath").value.trim();
  if (!videoPath) {
    output.textContent = "먼저 영상을 드래그 앤 드롭해 주세요.";
    setAnalysisStatus("먼저 영상을 드래그 앤 드롭해 주세요.", "error");
    return;
  }

  setAnalysisStatus("AI가 음성과 장면을 분석하고 있습니다...");
  output.textContent = "AI가 음성과 장면을 분석하는 중입니다. 영상 길이에 따라 시간이 걸릴 수 있습니다...";
  setProgress("analysis", 52, "프레임 캡처 준비 중");
  const frames = await captureFrames(5, (done, total) => {
    setProgress("analysis", 52 + (done / total) * 18, `장면 프레임 캡처 중 ${done}/${total}`);
  });
  if (frames.length === 0) {
    setAnalysisStatus("프레임 캡처를 하지 못했습니다. 영상 미리보기가 로드된 뒤 다시 눌러 주세요.", "error");
    output.textContent = "프레임 캡처 실패: 영상 미리보기가 로드되지 않았습니다.";
    setProgress("analysis", 0, "프레임 캡처 실패");
    return;
  }

  startSoftProgress("analysis", 72, 92, "OpenAI가 음성과 장면을 분석 중");
  const response = await fetch("/api/ai-analyze-video", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      videoPath,
      frames,
      duration: currentVideoContext?.duration || preview.duration || "",
      width: currentVideoContext?.width || preview.videoWidth || "",
      height: currentVideoContext?.height || preview.videoHeight || ""
    })
  });

  const payload = await response.json();
  stopSoftProgress();
  if (payload.ok) {
    applySuggestions(payload);
    if (payload.suggestions.analysis?.topic) {
      contentBrief.value = payload.suggestions.analysis.topic;
    }
    lastAnalysis = payload.suggestions.analysis;
    const confidence = payload.suggestions.analysis?.confidence ?? "unknown";
    setAnalysisStatus(`AI 분석 완료. 신뢰도: ${confidence}`, "success");
    setProgress("analysis", 100, "AI 분석 완료");
  } else {
    const message = payload.errors?.[0] ?? "AI 분석에 실패했습니다.";
    setAnalysisStatus(message, "error");
    setProgress("analysis", 0, "AI 분석 실패");
  }
  output.textContent = JSON.stringify(payload, null, 2);
}

async function remixPost(mode = "all") {
  if (!lastAnalysis?.topic) {
    setAnalysisStatus("먼저 음성/장면 분석을 실행해 주세요.", "error");
    output.textContent = "다른 버전은 마지막 AI 분석 내용을 바탕으로 생성됩니다.";
    return;
  }

  const modeLabel = mode === "title" ? "제목" : mode === "description" ? "설명" : mode === "hashtags" ? "태그" : "제목/설명";
  setAnalysisStatus(`같은 분석 내용을 바탕으로 다른 ${modeLabel}을 만드는 중...`);
  output.textContent = `다른 ${modeLabel} 버전을 생성하는 중...`;
  startSoftProgress("analysis", 62, 92, `다른 ${modeLabel} 생성 중`);

  const response = await fetch("/api/remix-post", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: lastAnalysis.topic,
      evidence: lastAnalysis.evidence,
      transcriptPreview: lastAnalysis.transcriptPreview,
      previousTitles,
      currentTitle: document.querySelector("#title").value.trim(),
      currentDescription: document.querySelector("#description").value.trim(),
      mode
    })
  });
  const payload = await response.json();
  stopSoftProgress();
  if (payload.ok) {
    applyRemixSuggestions(payload, mode);
    lastAnalysis = {
      ...lastAnalysis,
      ...payload.suggestions.analysis
    };
    setAnalysisStatus(`다른 ${modeLabel} 버전으로 다시 만들었습니다.`, "success");
    setProgress("analysis", 100, `다른 ${modeLabel} 생성 완료`);
  } else {
    setAnalysisStatus(payload.errors?.[0] ?? "다른 버전 생성에 실패했습니다.", "error");
    setProgress("analysis", 0, "다른 버전 생성 실패");
  }
  output.textContent = JSON.stringify(payload, null, 2);
}

function applyRemixSuggestions(payload, mode) {
  if (mode === "title") {
    const title = payload.suggestions.title;
    document.querySelector("#title").value = title;
    if (title && !previousTitles.includes(title)) previousTitles.push(title);
    return;
  }

  if (mode === "description") {
    document.querySelector("#description").value = shortDescription(payload.suggestions.description);
    return;
  }

  if (mode === "hashtags") {
    document.querySelector("#hashtags").value = normalizeUiTags(payload.suggestions.hashtags).join(", ");
    return;
  }

  applySuggestions(payload);
}

function normalizeUiTags(tags = []) {
  const middle = tags
    .map((tag) => String(tag).replace(/^#/, "").trim())
    .filter(Boolean)
    .filter((tag) => !["유소", "Shorts", "shorts"].includes(tag))
    .slice(0, 4);
  return ["유소", ...middle, "Shorts"];
}

function shortDescription(value = "") {
  const cleaned = String(value).replace(/#[^\s#]+/g, "").trim();
  return cleaned.length > 100 ? `${cleaned.slice(0, 97).trim()}...` : cleaned;
}

async function regeneratePost() {
  output.textContent = "영상 내용 한 줄을 기준으로 다시 만드는 중...";
  startSoftProgress("analysis", 55, 86, "입력 내용으로 생성 중");
  const context = currentVideoContext ?? {
    fileName: "오늘의 쇼츠",
    duration: "",
    width: "",
    height: ""
  };

  const response = await fetch("/api/suggest-post", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...context,
      brief: contentBrief.value.trim()
    })
  });
  const payload = await response.json();
  stopSoftProgress();
  if (payload.ok) {
    applySuggestions(payload);
    setAnalysisStatus("입력한 영상 내용 한 줄을 기준으로 다시 만들었습니다.", "success");
    setProgress("analysis", 100, "입력 내용 생성 완료");
  } else {
    setAnalysisStatus("입력 내용 기반 생성에 실패했습니다.", "error");
    setProgress("analysis", 0, "입력 내용 생성 실패");
  }
  output.textContent = JSON.stringify(payload, null, 2);
}

function handleFiles(files) {
  const file = files?.[0];
  if (!file) return;
  if (!file.type.startsWith("video/")) {
    fileStatus.textContent = "영상 파일만 선택할 수 있습니다.";
    setDropzoneState("is-error", "영상 파일만 선택 가능", "mp4 또는 mov 파일로 다시 선택해 주세요.");
    return;
  }
  analyzeFile(file);
}

dropzone.addEventListener("click", () => videoFile.click());
dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") videoFile.click();
});
dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzone.classList.add("dragover");
});
dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});
dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("dragover");
  handleFiles(event.dataTransfer.files);
});
videoFile.addEventListener("change", () => handleFiles(videoFile.files));
document.querySelector("#aiAnalyzePost").addEventListener("click", analyzeWithAI);
document.querySelector("#remixTitle").addEventListener("click", () => remixPost("title"));
document.querySelector("#remixDescription").addEventListener("click", () => remixPost("description"));
document.querySelector("#remixTags").addEventListener("click", () => remixPost("hashtags"));
document.querySelector("#regeneratePost").addEventListener("click", regeneratePost);
createPublicUrl.addEventListener("click", createInstagramPublicUrl);
privacy.addEventListener("change", updateScheduleVisibility);
publishAt.min = toDateTimeLocalValue(new Date(Date.now() + 10 * 60 * 1000));
updateScheduleVisibility();
normalizeConnectLinks();
refreshYouTubeStatus();
refreshInstagramStatus();
refreshTikTokStatus();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const dryRun = Boolean(document.querySelector("#dryRun")?.checked);
  const platforms = Object.entries(getPlatforms()).filter(([, enabled]) => enabled).map(([platform]) => platform);

  if (!platforms.length) {
    setPublishStatus("업로드할 플랫폼을 하나 이상 선택해 주세요.", "error");
    setProgress("publish", 0, "플랫폼 선택 필요");
    return;
  }

  const manifest = buildManifest();
  const states = createPlatformStates(platforms);
  const results = [];
  setProgress("publish", 8, "게시 설정 확인 중");
  output.textContent = "실행 중...";
  renderPlatformProgress(states, "running");
  publishSubmitButton.disabled = true;

  try {
    for (const [index, platform] of platforms.entries()) {
      const state = states[index];
      state.status = "running";
      state.message = platformRunningMessage(platform, dryRun);
      renderPlatformProgress(states, "running");

      const start = Math.max(8, Math.round((index / platforms.length) * 100));
      const end = Math.min(94, Math.round(((index + 0.82) / platforms.length) * 100));
      startSoftProgress("publish", start, end, state.message);

      try {
        const payload = await fetchJsonWithTimeout("/api/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dryRun,
            platform,
            manifest
          })
        }, PUBLISH_TIMEOUT_MS);

        const result = payload.results?.[0] ?? {
          platform,
          status: "failed",
          message: payload.errors?.[0] ?? "결과를 받지 못했습니다."
        };
        results.push(result);
        state.status = result.status;
        state.message = platformDoneMessage(result, dryRun);
      } catch (error) {
        const timedOut = error.name === "AbortError";
        const result = {
          platform,
          status: "failed",
          message: timedOut
            ? "8분 이상 응답이 없어 중단했습니다. 영상 처리 상태를 확인한 뒤 다시 시도해 주세요."
            : error.message
        };
        results.push(result);
        state.status = "failed";
        state.message = result.message;
      } finally {
        stopSoftProgress();
      }

      const hasFailed = results.some((result) => ["failed", "blocked"].includes(result.status));
      setProgress("publish", platformProgressPercent(states), `${PLATFORM_LABELS[platform] ?? platform} 처리 완료`);
      renderPlatformProgress(states, hasFailed ? "error" : "running");
    }

    const payload = {
      ok: !results.some((result) => ["failed", "blocked"].includes(result.status)),
      results
    };
    output.textContent = JSON.stringify(payload, null, 2);
    updatePublishStatusFromResults(payload, dryRun);
  } finally {
    publishSubmitButton.disabled = false;
  }
});

function updatePublishStatusFromResults(payload, dryRun) {
  if (!payload.ok) {
    setPublishStatus(payload.errors?.[0] ?? "업로드 요청이 실패했습니다.", "error");
    setProgress("publish", 0, "업로드 요청 실패");
    return;
  }

  const failed = payload.results.find((result) => ["failed", "blocked"].includes(result.status));
  if (failed) {
    setPublishStatusHtml(formatResultList(payload.results), "error");
    setProgress("publish", 0, "업로드 실패");
    return;
  }

  if (dryRun) {
    setPublishStatus("Dry run 완료. 설정은 정상이며 실제 업로드는 하지 않았습니다.", "success");
    setProgress("publish", 100, "Dry run 완료");
    return;
  }

  const completed = payload.results.filter((result) => ["published", "uploaded"].includes(result.status));
  if (completed.length) {
    setPublishStatusHtml(formatResultList(payload.results), "success");
    setProgress("publish", 100, "업로드 완료");
    return;
  }

  setPublishStatusHtml(formatResultList(payload.results), "error");
  setProgress("publish", 0, "결과 확인 필요");
}

function formatResultList(results = []) {
  const items = results.map((result) => {
    const label = formatPlatformList([result.platform]);
    const statusLabel = result.status === "published"
      ? "게시 완료"
      : result.status === "uploaded"
        ? "업로드 완료"
        : result.status === "dry-run"
          ? "Dry run 완료"
          : result.status === "blocked"
            ? "차단됨"
            : "실패";
    const safeMessage = escapeHtml(cleanResultMessage(result));
    const safeUrl = result.url ? escapeHtml(result.url) : "";
    const link = safeUrl ? `<a href="${safeUrl}">${label}에서 영상 열기</a><span class="published-url">${safeUrl}</span>` : "";
    return `<li><strong>${escapeHtml(label)}</strong> ${statusLabel}<br><span>${safeMessage}</span>${link}</li>`;
  }).join("");

  return `<div class="result-summary"><strong>업로드 결과</strong><ul>${items}</ul></div>`;
}

function cleanResultMessage(result) {
  if (result.platform === "instagram" && result.status === "published") {
    return "릴스 게시가 완료됐습니다.";
  }
  if (result.platform === "tiktok" && result.status === "uploaded") {
    return "TikTok 받은편지함으로 보냈습니다. 앱 알림에서 최종 게시하세요.";
  }
  if (result.platform === "youtube" && ["published", "uploaded"].includes(result.status)) {
    return "YouTube 업로드가 완료됐습니다.";
  }
  return result.message ?? "";
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
