import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomBytes } from "node:crypto";

const TOKEN_PATH = resolve("tokens/instagram-token.json");
const REDIRECT_URI = process.env.INSTAGRAM_REDIRECT_URI ?? "http://127.0.0.1:4173/auth/instagram/callback";
const AUTH_URL = "https://www.facebook.com/v22.0/dialog/oauth";
const GRAPH_URL = "https://graph.facebook.com/v22.0";
const SCOPES = ["pages_show_list", "pages_read_engagement", "instagram_basic", "instagram_content_publish"];
const pendingStates = new Set();

export function getInstagramAuthStatus() {
  const token = readTokenSync();
  const envConfigured = Boolean(process.env.INSTAGRAM_ACCESS_TOKEN && process.env.INSTAGRAM_IG_USER_ID);
  const oauthConnected = Boolean(token?.access_token && token?.ig_user_id);
  const connected = oauthConnected || envConfigured;

  return {
    configured: Boolean(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET) || envConfigured,
    connected,
    oauthConnected,
    envConnected: envConfigured,
    hasAccessToken: Boolean(token?.access_token || process.env.INSTAGRAM_ACCESS_TOKEN),
    hasIgUserId: Boolean(token?.ig_user_id || process.env.INSTAGRAM_IG_USER_ID),
    igUserId: maskId(token?.ig_user_id ?? process.env.INSTAGRAM_IG_USER_ID),
    username: token?.username ?? null,
    redirectUri: REDIRECT_URI,
    scopes: SCOPES,
    requiresPublicVideoUrl: true
  };
}

export function createInstagramAuthUrl() {
  assertFacebookOAuthConfigured();
  const state = randomBytes(18).toString("hex");
  pendingStates.add(state);

  const url = new URL(AUTH_URL);
  url.searchParams.set("client_id", process.env.FACEBOOK_APP_ID);
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES.join(","));
  url.searchParams.set("state", state);
  return url.toString();
}

export async function handleInstagramOAuthCallback({ code, state }) {
  assertFacebookOAuthConfigured();
  if (!code) throw new Error("Instagram 연결 코드가 없습니다. 다시 시도해 주세요.");
  if (!state || !pendingStates.has(state)) {
    throw new Error("Instagram 연결 state가 올바르지 않습니다. 다시 시도해 주세요.");
  }
  pendingStates.delete(state);

  const shortToken = await exchangeCodeForToken(code);
  const token = await exchangeForLongLivedToken(shortToken.access_token);
  const account = await findInstagramAccount(token.access_token).catch(async (error) => {
    const configuredIgUserId = process.env.INSTAGRAM_IG_USER_ID;
    if (!configuredIgUserId) throw error;
    return verifyConfiguredInstagramAccount(token.access_token, configuredIgUserId);
  });
  const saved = {
    ...token,
    ig_user_id: account.id,
    username: account.username,
    page_id: account.pageId,
    page_name: account.pageName,
    expires_at: Date.now() + Number(token.expires_in ?? 5_184_000) * 1000
  };
  await saveToken(saved);
  return saved;
}

export async function getInstagramCredentials() {
  if (existsSync(TOKEN_PATH)) {
    const token = JSON.parse(await readFile(TOKEN_PATH, "utf8"));
    if (token.access_token && token.ig_user_id) {
      return {
        accessToken: token.access_token,
        igUserId: token.ig_user_id
      };
    }
  }

  if (process.env.INSTAGRAM_ACCESS_TOKEN && process.env.INSTAGRAM_IG_USER_ID) {
    return {
      accessToken: process.env.INSTAGRAM_ACCESS_TOKEN,
      igUserId: process.env.INSTAGRAM_IG_USER_ID
    };
  }

  return { accessToken: null, igUserId: null };
}

async function exchangeCodeForToken(code) {
  const url = new URL(`${GRAPH_URL}/oauth/access_token`);
  url.searchParams.set("client_id", process.env.FACEBOOK_APP_ID);
  url.searchParams.set("client_secret", process.env.FACEBOOK_APP_SECRET);
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("code", code);
  return fetchJson(url, "Instagram 코드 교환 실패");
}

async function exchangeForLongLivedToken(accessToken) {
  const url = new URL(`${GRAPH_URL}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", process.env.FACEBOOK_APP_ID);
  url.searchParams.set("client_secret", process.env.FACEBOOK_APP_SECRET);
  url.searchParams.set("fb_exchange_token", accessToken);
  return fetchJson(url, "Instagram 장기 토큰 교환 실패");
}

async function findInstagramAccount(accessToken) {
  const url = new URL(`${GRAPH_URL}/me/accounts`);
  url.searchParams.set("fields", "id,name,access_token,instagram_business_account{id,username}");
  url.searchParams.set("access_token", accessToken);
  const payload = await fetchJson(url, "Instagram 계정 조회 실패");
  const page = payload.data?.find((item) => item.instagram_business_account?.id);
  if (page) {
    return {
      id: page.instagram_business_account.id,
      username: page.instagram_business_account.username,
      pageId: page.id,
      pageName: page.name
    };
  }

  for (const item of payload.data ?? []) {
    const fallback = await findInstagramAccountFromPage(item);
    if (fallback) return fallback;
  }

  throw new Error(
    "연결된 Facebook 페이지에서 Instagram professional 계정을 찾지 못했습니다. Instagram 계정이 프로페셔널 계정인지, Facebook 페이지와 연결되어 있는지, 현재 Facebook 계정이 그 페이지 관리자 권한을 갖고 있는지 확인해 주세요."
  );
}

async function findInstagramAccountFromPage(page) {
  if (!page?.id) return null;
  const url = new URL(`${GRAPH_URL}/${page.id}/instagram_accounts`);
  url.searchParams.set("fields", "id,username");
  url.searchParams.set("access_token", page.access_token);

  try {
    const payload = await fetchJson(url, "Instagram 페이지 계정 조회 실패");
    const account = payload.data?.[0];
    if (!account?.id) return null;
    return {
      id: account.id,
      username: account.username,
      pageId: page.id,
      pageName: page.name
    };
  } catch {
    return null;
  }
}

async function verifyConfiguredInstagramAccount(accessToken, igUserId) {
  const url = new URL(`${GRAPH_URL}/${igUserId}`);
  url.searchParams.set("fields", "id,username");
  url.searchParams.set("access_token", accessToken);

  try {
    const account = await fetchJson(url, "설정된 Instagram 계정 확인 실패");
    return {
      id: account.id,
      username: account.username ?? null,
      pageId: null,
      pageName: "직접 입력한 Instagram 계정"
    };
  } catch (error) {
    throw new Error(
      `${error.message}. Meta가 Facebook 페이지에서 Instagram 계정을 찾지 못했고, .env의 INSTAGRAM_IG_USER_ID도 현재 로그인 토큰으로 확인하지 못했습니다. Instagram 앱에서 프로페셔널 계정과 Facebook 페이지 연결을 다시 확인해야 합니다.`
    );
  }
}

async function fetchJson(url, prefix) {
  const response = await fetch(url);
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(`${prefix}: ${payload.error?.message ?? payload.error?.code ?? response.status}`);
  }
  return payload;
}

async function saveToken(token) {
  await mkdir(dirname(TOKEN_PATH), { recursive: true });
  await writeFile(TOKEN_PATH, JSON.stringify(token, null, 2));
}

function readTokenSync() {
  if (!existsSync(TOKEN_PATH)) return null;
  try {
    return JSON.parse(readFileSync(TOKEN_PATH, "utf8"));
  } catch {
    return null;
  }
}

function maskId(value) {
  if (!value) return null;
  if (value.length <= 6) return value;
  return `${value.slice(0, 4)}...${value.slice(-4)}`;
}

function assertFacebookOAuthConfigured() {
  if (!process.env.FACEBOOK_APP_ID || !process.env.FACEBOOK_APP_SECRET) {
    throw new Error("FACEBOOK_APP_ID와 FACEBOOK_APP_SECRET이 필요합니다.");
  }
}
