# Shorts Crossposter

로컬에서 하나의 쇼츠 매니페스트를 검증하고, 준비된 플랫폼에 업로드하는 CLI입니다.

## 현실적인 API 제약

- YouTube Shorts: YouTube Data API `videos.insert`로 파일 업로드가 가능합니다. 단, 신규/미검증 API 프로젝트는 업로드 영상이 private으로 제한될 수 있고, 프로젝트 audit이 필요할 수 있습니다.
- Instagram Reels: Instagram Graph API Content Publishing을 사용합니다. 계정은 Instagram Business/Creator 계정이어야 하며 Facebook Page와 연결되어야 합니다. Reels 업로드는 보통 공개 접근 가능한 `video_url`을 기반으로 media container를 만든 뒤 publish합니다.
- TikTok: Content Posting API를 사용합니다. 앱 권한과 사용자 OAuth가 필요하며, 일부 플로우는 TikTok 앱 inbox에서 사용자가 최종 편집/게시를 완료해야 합니다.

공식 API를 쓰는 이유는 계정 정지 위험이 낮고, 장기적으로 유지보수할 수 있기 때문입니다.

## 사용법

```bash
npm run check
npm run dry-run
node src/cli.js publish examples/post.sample.json --platform youtube --dry-run
```

웹앱 실행:

```bash
npm run web
```

브라우저에서 `http://localhost:4173`을 열면 업로드 대시보드를 사용할 수 있습니다.

실제 사이트 배포는 [DEPLOY.md](./DEPLOY.md)를 참고하세요. 이 앱은 OAuth와 영상 업로드 API를 처리하는 Node 서버가 필요해서 GitHub Pages 단독 배포가 아니라 Render 같은 Node 웹서비스 배포가 맞습니다.

실제 게시:

```bash
export YOUTUBE_ACCESS_TOKEN="..."
node src/cli.js publish examples/post.sample.json --platform youtube
```

예제의 `examples/sample-short.mp4`는 dry-run 검증용 placeholder입니다. 실제 게시 전에는 진짜 mp4 파일 경로로 바꾸세요.

Instagram/TikTok은 먼저 `video.publicUrl`을 설정하세요. 로컬 파일을 직접 올리는 대신 S3, Cloudflare R2, Google Cloud Storage 같은 공개 HTTPS URL을 API에 전달하는 방식이 운영에 안정적입니다.

## 매니페스트 형식

```json
{
  "video": {
    "path": "./videos/my-short.mp4",
    "publicUrl": "https://example.com/my-short.mp4"
  },
  "post": {
    "title": "오늘의 쇼츠 제목",
    "description": "본문 설명",
    "hashtags": ["shorts", "reels", "tiktok"],
    "privacy": "private"
  },
  "platforms": {
    "youtube": true,
    "instagram": true,
    "tiktok": true
  }
}
```

## 다음 단계

1. Google Cloud Console에서 YouTube Data API를 켜고 OAuth client를 만듭니다.
2. Meta Developers에서 Instagram Graph API 앱을 만들고 Content Publishing 권한을 준비합니다.
3. TikTok Developers에서 Content Posting API 권한을 신청합니다.
4. 영상 파일을 공개 HTTPS URL로 올리는 storage 모듈을 추가합니다.
5. 업로드 성공/실패 로그를 SQLite나 Supabase에 저장하고, 예약 게시 UI를 얹습니다.
