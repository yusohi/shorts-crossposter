export function suggestPostMetadata({ fileName, duration, width, height }) {
  return suggestPostMetadataFromBrief({ fileName, duration, width, height, brief: "" });
}

export function suggestPostMetadataFromBrief({ fileName, duration, width, height, brief }) {
  const topic = chooseTopic({ fileName, brief });
  const isVertical = Number(height) > Number(width);
  const seconds = Number.isFinite(Number(duration)) ? Math.round(Number(duration)) : null;

  if (topic === null) {
    return {
      title: "AI 분석 후 제목을 생성하세요",
      description: "영상 상단 자막과 실제 내용을 기준으로 짧게 정리합니다.",
      hashtags: ["유소", "쇼츠", "Shorts"],
      analysis: {
        topic: "unknown",
        durationSeconds: seconds,
        resolution: width && height ? `${width}x${height}` : null,
        format: isVertical ? "vertical" : "unknown"
      }
    };
  }

  const title = compactTitle(makeHookTitle(topic));
  const descriptionLines = [
    makeHookDescription(topic),
    `${topic}의 핵심만 가볍게 담았습니다.`
  ].filter((line) => line !== null);

  return {
    title,
    description: descriptionLines.join("\n"),
    hashtags: buildHashtags(topic),
    analysis: {
      topic,
      durationSeconds: seconds,
      resolution: width && height ? `${width}x${height}` : null,
      format: isVertical ? "vertical" : "unknown"
    }
  };
}

function chooseTopic({ fileName, brief }) {
  const cleanedBrief = String(brief ?? "").trim();
  if (cleanedBrief.length >= 4) return cleanedBrief;

  const fileTopic = humanizeFileName(fileName);
  if (looksLikeCameraFileName(fileTopic)) return null;
  return fileTopic;
}

function humanizeFileName(fileName = "오늘의 쇼츠") {
  const withoutExtension = fileName.replace(/\.[a-z0-9]+$/i, "");
  const cleaned = withoutExtension
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "오늘의 쇼츠";
  return cleaned
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function looksLikeCameraFileName(topic) {
  return [
    /^img\s?\d+/i,
    /^video\s?\d+/i,
    /^mov\s?\d+/i,
    /^dsc\s?\d+/i,
    /^screen\s?recording/i,
    /^kakaotalk/i,
    /^\d{6,}/
  ].some((pattern) => pattern.test(topic));
}

function compactTitle(title) {
  if (title.length <= 28) return title;
  return `${title.slice(0, 25).trim()}...`;
}

function buildHashtags(topic) {
  const topicTags = topic
    .split(/\s+/)
    .map((word) => cleanTag(word))
    .filter((word) => word.length >= 2)
    .filter((word) => !["영상", "쇼츠", "내용", "보고", "하고"].includes(word))
    .slice(0, 3);

  const middle = [...new Set([...topicTags, ...topicBasedTags(topic)])]
    .filter((tag) => !["유소", "Shorts"].includes(tag))
    .slice(0, 4);
  return ["유소", ...middle, "Shorts"];
}

function makeHookTitle(topic) {
  const keyword = pickKeyword(topic);
  if (topic.includes("깨달")) return `${shortenSituation(topic, "깨달")} 깨달았을 때`;
  if (topic.includes("나온")) return `${shortenSituation(topic, "나온")} 나온 걸 알았을 때`;
  if (topic.includes("생각")) return `${extractExperience(topic)}의 생각`;
  if (topic.includes("비교")) return `${keyword} 비교하다가 멈칫함`;
  if (topic.includes("가격")) return `가격 보고 다시 본 ${keyword}`;
  if (topic.includes("먹") || topic.includes("맛")) return `${keyword} 왜 괜찮지`;
  if (topic.includes("방법") || topic.includes("팁")) return `다들 놓치는 ${keyword}`;
  if (topic.includes("실수") || topic.includes("망")) return `${keyword} 깨달았을 때`;
  return `${keyword}인 것 같은 영상`;
}

function makeHookDescription(topic) {
  if (topic.includes("비교")) return "결과가 생각보다 확실하게 갈렸습니다.";
  if (topic.includes("먹") || topic.includes("맛")) return "첫입보다 마지막 판단이 더 중요했습니다.";
  if (topic.includes("방법") || topic.includes("팁")) return "짧지만 바로 써먹을 수 있는 포인트만 담았습니다.";
  return "짧은 장면 안에 핵심 포인트를 담았습니다.";
}

function cleanTag(word) {
  return word
    .replace(/[^가-힣a-zA-Z0-9]/g, "")
    .replace(/(을|를|이|가|은|는|과|와|로|으로|에서|에게|한|해본|해보는)$/u, "");
}

function topicBasedTags(topic) {
  const tags = [];
  if (topic.includes("라면")) tags.push("라면리뷰");
  if (topic.includes("편의점")) tags.push("편의점신상");
  if (topic.includes("가격") || topic.includes("비교")) tags.push("가격비교");
  if (topic.includes("맛") || topic.includes("먹")) tags.push("먹방리뷰");
  if (topic.includes("방법") || topic.includes("팁")) tags.push("꿀팁");
  if (topic.includes("제품") || topic.includes("리뷰")) tags.push("제품리뷰");
  return tags.length ? tags : ["리뷰", "일상"];
}

function pickKeyword(topic) {
  const candidates = topic
    .split(/\s+/)
    .map((word) => cleanTag(word))
    .filter((word) => word.length >= 2)
    .filter((word) => !["영상", "비교", "가격", "먹어", "먹어보고", "보고"].includes(word));

  if (topic.includes("라면")) return "이 라면";
  if (topic.includes("편의점")) return "편의점 신상";
  if (topic.includes("기능")) return "이 기능";
  if (topic.includes("방법")) return "이 방법";
  return candidates[0] ? `이 ${candidates[0]}` : "이 장면";
}

function shortenSituation(topic, marker) {
  if (topic.includes("카드키") && topic.includes("두고")) return "카드키 두고 나온 걸";

  const cleaned = topic
    .replace(/한 영상$/u, "")
    .replace(/영상$/u, "")
    .replace(/걸$/u, "")
    .trim();
  const markerIndex = cleaned.indexOf(marker);
  const phrase = markerIndex > 0 ? cleaned.slice(0, markerIndex).trim() : cleaned;
  return phrase.length > 16 ? `${phrase.slice(0, 16).trim()}...` : phrase;
}

function extractExperience(topic) {
  const match = topic.match(/([가-힣A-Za-z0-9]+\s*\d+년\s*차)/u) ?? topic.match(/([가-힣A-Za-z0-9]+\s*차)/u);
  if (match?.[1]) return match[1].trim();
  const words = topic.split(/\s+/).slice(0, 3).join(" ");
  return words || "그 순간";
}
