import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomBytes } from "node:crypto";

const TOKEN_PATH = resolve("tokens/youtube-token.json");
const SCOPES = ["https://www.googleapis.com/auth/youtube.upload"];
const REDIRECT_URI = process.env.YOUTUBE_REDIRECT_URI ?? "http://127.0.0.1:4173/auth/youtube/callback";
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const pendingStates = new Set();

export function getYouTubeAuthStatus() {
  return {
    configured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    connected: existsSync(TOKEN_PATH),
    scope: SCOPES[0],
    redirectUri: REDIRECT_URI
  };
}

export function createYouTubeAuthUrl() {
  assertGoogleOAuthConfigured();
  const state = randomBytes(18).toString("hex");
  pendingStates.add(state);

  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

export async function handleYouTubeOAuthCallback({ code, state }) {
  assertGoogleOAuthConfigured();
  if (!state || !pendingStates.has(state)) {
    throw new Error("YouTube 연결 state가 올바르지 않습니다. 다시 시도해 주세요.");
  }
  pendingStates.delete(state);

  const body = new URLSearchParams({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID,
    client_secret: process.env.GOOGLE_CLIENT_SECRET,
    redirect_uri: REDIRECT_URI,
    grant_type: "authorization_code"
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });

  const token = await response.json();
  if (!response.ok) {
    throw new Error(`YouTube 토큰 교환 실패: ${token.error_description ?? token.error ?? response.status}`);
  }

  await saveToken(withExpiry(token));
  return token;
}

export async function getYouTubeAccessToken() {
  if (process.env.YOUTUBE_ACCESS_TOKEN) return process.env.YOUTUBE_ACCESS_TOKEN;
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
  assertGoogleOAuthConfigured();
  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    client_secret: process.env.GOOGLE_CLIENT_SECRET,
    refresh_token: refreshToken,
    grant_type: "refresh_token"
  });

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body
  });

  const token = await response.json();
  if (!response.ok) {
    throw new Error(`YouTube 토큰 갱신 실패: ${token.error_description ?? token.error ?? response.status}`);
  }
  return token;
}

function withExpiry(token) {
  return {
    ...token,
    expires_at: Date.now() + Number(token.expires_in ?? 3600) * 1000
  };
}

async function readToken() {
  return JSON.parse(await readFile(TOKEN_PATH, "utf8"));
}

async function saveToken(token) {
  await mkdir(dirname(TOKEN_PATH), { recursive: true });
  await writeFile(TOKEN_PATH, JSON.stringify(token, null, 2));
}

function assertGoogleOAuthConfigured() {
  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    throw new Error("GOOGLE_CLIENT_ID와 GOOGLE_CLIENT_SECRET이 필요합니다.");
  }
}
