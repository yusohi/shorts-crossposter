import { readFile, stat } from "node:fs/promises";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const MAX_TRANSCRIPTION_BYTES = 25 * 1024 * 1024;

export async function analyzeVideoWithOpenAI({ videoPath, frames, duration, width, height }) {
  if (!OPENAI_API_KEY) {
    return {
      ok: false,
      errors: ["OPENAI_API_KEY가 설정되어 있지 않습니다."]
    };
  }

  const transcript = await transcribeVideo(videoPath);
  const suggestions = await generateSuggestions({
    transcript,
    frames: frames.slice(0, 6),
    duration,
    width,
    height
  });

  return {
    ok: true,
    transcript,
    suggestions
  };
}

export async function remixMetadataWithOpenAI({ topic, evidence, transcriptPreview, previousTitles = [], currentTitle = "", currentDescription = "", mode = "all", tone = "shorts-hook" }) {
  if (!OPENAI_API_KEY) {
    return {
      ok: false,
      errors: ["OPENAI_API_KEY가 설정되어 있지 않습니다."]
    };
  }

  const suggestions = await generateSuggestions({
    transcript: transcriptPreview || "",
    frames: [],
    duration: "",
    width: "",
    height: "",
    remixContext: { topic, evidence, previousTitles, currentTitle, currentDescription, mode, tone }
  });

  return {
    ok: true,
    suggestions
  };
}

async function transcribeVideo(videoPath) {
  const fileStat = await stat(videoPath);
  if (fileStat.size > MAX_TRANSCRIPTION_BYTES) {
    return "영상 파일이 25MB를 넘어 자동 음성 전사를 건너뛰었습니다.";
  }

  const form = new FormData();
  const buffer = await readFile(videoPath);
  form.append("model", "gpt-4o-mini-transcribe");
  form.append("file", new Blob([buffer], { type: "video/mp4" }), "video.mp4");

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`
    },
    body: form
  });

  if (!response.ok) {
    throw new Error(await openAIErrorMessage(response, "음성 전사"));
  }

  const payload = await response.json();
  return payload.text || "";
}

async function generateSuggestions({ transcript, frames, duration, width, height, remixContext = null }) {
  const content = [
    {
      type: "input_text",
      text: [
        "너는 한국 쇼츠 채널 '유소'의 제목/설명 카피라이터다.",
        "목표는 사람들이 스크롤 중 멈추고 누르게 만드는 것이다. 단, 영상에 없는 내용은 절대 만들지 않는다.",
        "제공된 영상 프레임과 음성 전사에서 확인되는 내용만 근거로 작성하라.",
        "파일명, 추측, 일반적인 문구에 의존하지 마라.",
        "가장 중요한 우선순위:",
        "1순위: 영상 화면 상단에 이미 보이는 제목/자막/큰 글씨가 있으면 그 문구의 감정, 리듬, 길이, 말투를 가장 먼저 참고해서 제목을 만든다.",
        "2순위: 상단 제목글을 확인하기 어렵거나 없으면 영상 내용과 음성 전사를 근거로 제목을 만든다.",
        "제목 전략:",
        "- 제목은 8~22자 사이로 더 짧게 작성한다.",
        "- 제목은 모바일 Shorts 피드에서 한눈에 읽혀야 한다.",
        "- 설명형 제목보다 영상 상단 자막처럼 보이는 상황 한 줄, 혼잣말, 리액션형 문장을 우선한다.",
        "- 소정아리/찰스엔터 계열 쇼츠처럼 '상황 자체가 궁금한 문장'으로 쓴다.",
        "- 핵심 키워드는 0~1개만 넣고, 나머지는 감정/상황/반전으로 끌어라.",
        "- 좋은 구조: '~했을 때', '~인 것 같은 영상', '~차의 생각', '~인 줄 알았는데', '이거 나만 그래?', '그 순간 드는 생각'",
        "- 좋은 예: '카드키 두고 나온 걸 깨달았을 때', '있으면 안 될 게 있는 영상', '이 라면 왜 괜찮지', '가격 보고 멈칫한 순간', '첫입보다 뒤가 반전'",
        "- 나쁜 예: '오늘의 쇼츠', '끝까지 보게 되는 30초 포인트', '대박 충격 레전드', '#shorts 붙은 제목'.",
        "- 허위 과장, 낚시, '무조건', '충격', '역대급', '미쳤다' 같은 빈말은 금지한다.",
        "설명 전략:",
        "- 설명은 한두 문장으로 끝낸다.",
        "- 총 80자 이내를 목표로 한다.",
        "- 검색 키워드는 자연스럽게 0~1개만 넣는다.",
        "- 설명 안에 해시태그를 쓰지 않는다.",
        "해시태그 전략:",
        "- 4~6개만 만든다.",
        "- # 없이 단어만 반환한다.",
        "- 첫 번째 해시태그는 반드시 '유소'로 한다.",
        "- 마지막 해시태그는 반드시 'Shorts'로 한다.",
        "- 영상 주제와 직접 관련된 니치 해시태그를 우선한다.",
        "- viral, fyp, reels, tiktok, 유튜브쇼츠 같은 범용/플랫폼 태그는 쓰지 않는다.",
        "분석 근거가 부족하면 confidence를 low로 두고, bestTitle은 '영상 내용 확인 필요'로 반환하라.",
        remixContext
          ? "이번 요청은 이미 분석된 영상의 다른 제목/설명 버전을 만드는 것이다. 이전 제목과 다른 구조로 작성하라."
          : "",
        remixContext?.mode === "title"
          ? "이번에는 제목만 새로 고르는 상황이다. description과 hashtags는 기존 톤을 유지하되, bestTitle과 titleCandidates를 특히 다르게 만들어라."
          : "",
        remixContext?.mode === "description"
          ? "이번에는 설명만 새로 고르는 상황이다. bestTitle은 현재 제목을 유지하고, description만 다른 문장 구조로 만들어라."
          : "",
        remixContext?.mode === "hashtags"
          ? "이번에는 YouTube 태그만 새로 고르는 상황이다. bestTitle과 description은 현재 값을 유지하고, hashtags만 다른 관련 태그 조합으로 만들어라."
          : "",
        remixContext?.previousTitles?.length
          ? `피해야 할 이전 제목:\n${remixContext.previousTitles.join("\n")}`
          : "",
        remixContext?.currentTitle ? `현재 제목:\n${remixContext.currentTitle}` : "",
        remixContext?.currentDescription ? `현재 설명:\n${remixContext.currentDescription}` : "",
        remixContext?.topic ? `영상 요약:\n${remixContext.topic}` : "",
        remixContext?.evidence ? `분석 근거:\n${remixContext.evidence}` : "",
        `영상 메타데이터: ${duration || "unknown"}초, ${width || "?"}x${height || "?"}`,
        `캡처 프레임 수: ${frames.length}`,
        `음성 전사:\n${transcript || "음성 없음 또는 전사 실패"}`
      ].join("\n")
    },
    ...frames.map((imageUrl) => ({
      type: "input_image",
      image_url: imageUrl,
      detail: "low"
    }))
  ];

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "gpt-4.1-mini",
      input: [{ role: "user", content }],
      text: {
        format: {
          type: "json_schema",
          name: "shorts_metadata",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              bestTitle: { type: "string" },
              titleCandidates: {
                type: "array",
                items: { type: "string" },
                minItems: 5,
                maxItems: 5
              },
              description: { type: "string" },
              hashtags: {
                type: "array",
                items: { type: "string" },
                minItems: 4,
                maxItems: 6
              },
              contentSummary: { type: "string" },
              evidence: { type: "string" },
              confidence: { type: "string", enum: ["low", "medium", "high"] }
            },
            required: ["bestTitle", "titleCandidates", "description", "hashtags", "contentSummary", "evidence", "confidence"]
          },
          strict: true
        }
      }
    })
  });

  if (!response.ok) {
    throw new Error(await openAIErrorMessage(response, "장면 분석"));
  }

  const payload = await response.json();
  const outputText = extractResponseText(payload);
  if (!outputText) {
    throw new Error("OpenAI 장면 분석 응답에서 생성된 JSON 텍스트를 찾지 못했습니다.");
  }

  let parsed;
  try {
    parsed = JSON.parse(outputText);
  } catch {
    throw new Error(`OpenAI 장면 분석 응답을 JSON으로 해석하지 못했습니다: ${outputText.slice(0, 500)}`);
  }

  return {
    title: parsed.bestTitle,
    description: shortenDescription(parsed.description),
    hashtags: normalizeShortsTags(parsed.hashtags),
    analysis: {
      topic: parsed.contentSummary,
      evidence: parsed.evidence,
      confidence: parsed.confidence,
      titleCandidates: parsed.titleCandidates,
      transcriptPreview: transcript.slice(0, 500)
    }
  };
}

function normalizeShortsTags(tags = []) {
  const middle = tags
    .map((tag) => String(tag).replace(/^#/, "").trim())
    .filter(Boolean)
    .filter((tag) => !["유소", "Shorts", "shorts"].includes(tag))
    .slice(0, 4);
  return ["유소", ...middle, "Shorts"];
}

function shortenDescription(description = "") {
  const sentences = String(description)
    .replace(/#[^\s#]+/g, "")
    .split(/(?<=[.!?。！？])\s+|(?<=다\.)\s*/u)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .slice(0, 2);
  const text = (sentences.join(" ") || String(description).trim()).slice(0, 100).trim();
  return text || "짧게 보고 바로 느껴지는 순간만 담았습니다.";
}

function extractResponseText(payload) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text;
  }

  const textParts = [];
  for (const item of payload.output ?? []) {
    for (const content of item.content ?? []) {
      if (typeof content.text === "string") textParts.push(content.text);
      if (typeof content.output_text === "string") textParts.push(content.output_text);
    }
  }

  return textParts.join("").trim();
}

async function openAIErrorMessage(response, stepName) {
  const raw = await response.text();
  let payload = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    // Keep raw text below.
  }

  const code = payload?.error?.code;
  const message = payload?.error?.message ?? raw;

  if (response.status === 429 && code === "insufficient_quota") {
    return [
      `OpenAI ${stepName}을 실행할 수 없습니다.`,
      "현재 OpenAI API 프로젝트의 사용 가능 크레딧이나 결제 한도가 부족합니다.",
      "OpenAI Platform의 Billing/Usage에서 결제 수단, 크레딧, 프로젝트 한도를 확인해 주세요."
    ].join(" ");
  }

  return `OpenAI ${stepName} 실패: HTTP ${response.status} ${message}`;
}
