# Shorts Crossposter Studio 배포 가이드

이 앱은 단순 HTML 사이트가 아니라 OAuth 로그인, 영상 분석, 업로드 API를 처리하는 Node 서버가 필요합니다. 그래서 GitHub Pages 단독 배포보다 Render 같은 Node 웹서비스 배포가 맞습니다. 무료로 시작하려면 Render Free Web Service를 추천합니다.

Render 무료 웹서비스는 공개 `onrender.com` 주소를 제공하고, Node 앱을 실행할 수 있습니다. 단, 15분 정도 사용하지 않으면 잠들 수 있고 다음 접속 때 다시 켜지는 시간이 걸릴 수 있습니다.

## 1. GitHub에 올리기

`.env`, `tokens/`, `uploads/`는 `.gitignore`에 넣어 두었습니다. 비밀키와 기존 로그인 토큰, 업로드 영상은 GitHub에 올리지 마세요.

배포 전에 아래 명령으로 준비 상태를 확인할 수 있습니다.

```bash
npm run deploy:check
```

## 2. 무료 Render Web Service 만들기

1. Render에서 `New` -> `Web Service`를 선택합니다.
2. 이 프로젝트가 올라간 GitHub 저장소를 연결합니다.
3. 설정값은 아래처럼 둡니다.
   - Build Command: `npm install`
   - Start Command: `npm run web`
   - Instance Type: 처음 테스트는 Free로 시작해도 됩니다.
4. Instance Type은 `Free`를 선택합니다.
5. 배포가 끝나면 `https://서비스이름.onrender.com` 주소가 생깁니다. 이 주소가 실제 모바일에서도 열리는 무료 사이트 주소입니다.

Render 무료 웹서비스는 일정 시간 사용하지 않으면 잠들고, 다음 접속 때 다시 켜지는 데 시간이 걸릴 수 있습니다. 무료 서비스의 로컬 파일은 재시작/재배포 때 사라질 수 있으므로, 배포 후 각 플랫폼 연결은 다시 진행하는 것을 권장합니다.

핸드폰에서는 Render 주소를 Safari/Chrome으로 열고, 공유 버튼에서 홈 화면에 추가하면 앱처럼 실행할 수 있습니다.

## 3. Render Environment Variables

Render의 `Environment` 메뉴에 아래 값을 넣습니다. 값은 로컬 `.env`에 있던 것을 복사하되, 토큰 파일 자체는 올리지 않습니다.

```bash
HOST=0.0.0.0
OPENAI_API_KEY=...

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
YOUTUBE_REDIRECT_URI=https://YOUR-RENDER-URL/auth/youtube/callback

FACEBOOK_APP_ID=...
FACEBOOK_APP_SECRET=...
INSTAGRAM_REDIRECT_URI=https://YOUR-RENDER-URL/auth/instagram/callback
INSTAGRAM_ACCESS_TOKEN=...
INSTAGRAM_IG_USER_ID=...

TIKTOK_CLIENT_KEY=...
TIKTOK_CLIENT_SECRET=...
TIKTOK_REDIRECT_URI=https://YOUR-RENDER-URL/auth/tiktok/callback
TIKTOK_SCOPES=user.info.basic,video.upload
TIKTOK_POST_MODE=inbox

PUBLIC_VIDEO_HOST_PROVIDER=tmpfiles
```

`YOUR-RENDER-URL`은 실제 Render 주소로 바꿔야 합니다. 예: `https://shorts-crossposter-studio.onrender.com`

## 4. OAuth 리디렉션 URL 추가

배포 주소가 생기면 각 개발자 콘솔에 아래 URL을 추가합니다.

- Google OAuth: `https://YOUR-RENDER-URL/auth/youtube/callback`
- Meta/Facebook Login for Business: `https://YOUR-RENDER-URL/auth/instagram/callback`
- TikTok Login Kit: `https://YOUR-RENDER-URL/auth/tiktok/callback`

그 다음 배포된 사이트에서 YouTube, Instagram, TikTok 연결 버튼을 다시 눌러 계정을 연결합니다.

## 5. 배포 후 테스트 순서

1. 배포 사이트 접속
2. OpenAI 분석이 되는지 확인
3. YouTube만 체크해서 비공개 업로드 테스트
4. TikTok만 체크해서 받은편지함 업로드 테스트
5. Instagram만 체크해서 업로드 테스트
6. 세 플랫폼 동시 체크 후 결과 메시지 확인

## 6. `shorts.wootso.app` 같은 고정 주소로 쓰기

고정 주소를 쓰는 방법은 두 가지입니다.

### 추천: Render + 커스텀 도메인

맥북을 꺼도 사이트가 열려야 한다면 이 방식이 맞습니다.

1. Render에 Web Service를 먼저 배포합니다.
2. Render 서비스의 `Settings` -> `Custom Domains`에서 원하는 주소를 추가합니다.
   - 예: `shorts.wootso.app`
3. Render가 안내하는 DNS 값을 도메인 DNS에 추가합니다.
   - 보통 `shorts`라는 CNAME을 Render 주소로 연결합니다.
4. Render에서 `Verify`를 누릅니다.
5. 검증이 끝나면 HTTPS 인증서가 자동으로 붙습니다.
6. Render Environment와 각 개발자 콘솔의 OAuth URL을 아래처럼 바꿉니다.

```bash
YOUTUBE_REDIRECT_URI=https://shorts.wootso.app/auth/youtube/callback
INSTAGRAM_REDIRECT_URI=https://shorts.wootso.app/auth/instagram/callback
TIKTOK_REDIRECT_URI=https://shorts.wootso.app/auth/tiktok/callback
```

각 개발자 콘솔에도 같은 주소를 추가합니다.

```text
https://shorts.wootso.app/auth/youtube/callback
https://shorts.wootso.app/auth/instagram/callback
https://shorts.wootso.app/auth/tiktok/callback
```

### 임시/개인용: Cloudflare Tunnel + 커스텀 도메인

돈을 최대한 쓰지 않고, 맥북을 켜둔 상태에서만 쓰고 싶다면 이 방식도 가능합니다.

1. `wootso.app` 도메인을 Cloudflare DNS에 연결합니다.
2. Cloudflare Tunnel에서 Public Hostname을 추가합니다.
   - Hostname: `shorts.wootso.app`
   - Service: `http://localhost:4173`
3. 맥북에서 앱 서버와 tunnel을 계속 켜둡니다.
4. OAuth URL도 `https://shorts.wootso.app/...` 기준으로 바꿉니다.

이 방식은 맥북을 끄면 사이트도 같이 꺼집니다.
