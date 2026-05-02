import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createHash, randomBytes } from "node:crypto";

const TOKEN_PATH = resolve("tokens/tiktok-token.json");
const DEFAULT_SCOPES = ["user.info.basic", "video.upload"];
const REDIRECT_URI = process.env.TIKTOK_REDIRECT_URI ?? "http://127.0.0.1:4173/auth/tiktok/callback";
const AUTH_URL = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/";
const pendingStates = new Map();

export function getTikTokAuthStatus() {
  return {
    configured: Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET),
    connected: existsSync(TOKEN_PATH) || Boolean(process.env.TIKTOK_ACCESS_TOKEN),
    scopes: getScopes(),
    redirectUri: REDIRECT_URI
  };
}

export function createTikTokAuthUrl() {
  assertTikTokOAuthConfigured();
  const state = randomBytes(18).toString("hex");
  const codeVerifier = base64Url(randomBytes(48));
  const codeChallenge = base64Url(createHash("sha256").update(codeVerifier).digest());
  pendingStates.set(state, codeVerifier);

  const url = new URL(AUTH_URL);
  url.searchParams.set("client_key", process.env.TIKTOK_CLIENT_KEY);
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", getScopes().join(","));
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export async function handleTikTokOAuthCallback({ code, state }) {
  assertTikTokOAuthConfigured();
  if (!code) throw new Error("TikTok 연결 코드가 없습니다. 다시 시도해 주세요.");
  if (!state || !pendingStates.has(state)) {
    throw new Error("TikTok 연결 state가 올바르지 않습니다. 다시 시도해 주세요.");
  }

  const codeVerifier = pendingStates.get(state);
  pendingStates.delete(state);

  const body = new URLSearchParams({
    client_key: process.env.TIKTOK_CLIENT_KEY,
    client_secret: process.env.TIKTOK_CLIENT_SECRET,
    code,
    grant_type: "authorization_code",
    redirect_uri: REDIRECT_URI,
    code_verifier: codeVerifier
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });

  const token = await response.json();
  if (!response.ok) {
    throw new Error(`TikTok 토큰 교환 실패: ${token.error_description ?? token.error ?? response.status}`);
  }

  await saveToken(withExpiry(token));
  return token;
}

export async function getTikTokAccessToken() {
  if (process.env.TIKTOK_ACCESS_TOKEN) return process.env.TIKTOK_ACCESS_TOKEN;
  if (!existsSync(TOKEN_PATH)) return null;

  const token = await readToken();
  if (token.access_token && token.expires_at && Date.now() < token.expires_at - 60_000) {
    return token.access_token;
  }

  if (!token.refresh_token) return token.access_token ?? null;
  const refreshed = await refreshAccessToken(token.refresh_token);
  const nextToken = {
    ...token,
    ...withExpiry(refreshed),
    refresh_token: refreshed.refresh_token ?? token.refresh_token
  };
  await saveToken(nextToken);
  return nextToken.access_token;
}

async function refreshAccessToken(refreshToken) {
  assertTikTokOAuthConfigured();
  const body = new URLSearchParams({
    client_key: process.env.TIKTOK_CLIENT_KEY,
    client_secret: process.env.TIKTOK_CLIENT_SECRET,
    grant_type: "refresh_token",
    refresh_token: refreshToken
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });

  const token = await response.json();
  if (!response.ok) {
    throw new Error(`TikTok 토큰 갱신 실패: ${token.error_description ?? token.error ?? response.status}`);
  }
  return token;
}

function getScopes() {
  return (process.env.TIKTOK_SCOPES ?? DEFAULT_SCOPES.join(","))
    .split(",")
    .map((scope) => scope.trim())
    .filter(Boolean);
}

function withExpiry(token) {
  return {
    ...token,
    expires_at: Date.now() + Number(token.expires_in ?? 86_400) * 1000
  };
}

async function readToken() {
  return JSON.parse(await readFile(TOKEN_PATH, "utf8"));
}

async function saveToken(token) {
  await mkdir(dirname(TOKEN_PATH), { recursive: true });
  await writeFile(TOKEN_PATH, JSON.stringify(token, null, 2));
}

function base64Url(buffer) {
  return buffer
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function assertTikTokOAuthConfigured() {
  if (!process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET) {
    throw new Error("TIKTOK_CLIENT_KEY와 TIKTOK_CLIENT_SECRET이 필요합니다.");
  }
}
