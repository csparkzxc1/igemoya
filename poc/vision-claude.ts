// Usage:
//   ANTHROPIC_API_KEY=... npx tsx poc/vision.ts <image-path>
//
// 이미지 한 장 → 한국어 일반명사 1개. 토큰 사용량과 비용을 JSON으로 출력한다.

import Anthropic from "@anthropic-ai/sdk";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const MODEL = "claude-haiku-4-5";

// Claude Haiku 4.5 pricing (USD per 1M tokens). 변경 시 docs.claude.com 확인.
const PRICING = {
  inputPerM: 1.0,
  outputPerM: 5.0,
};

const MEDIA_TYPES: Record<
  string,
  "image/png" | "image/jpeg" | "image/gif" | "image/webp"
> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

const SYSTEM = [
  "당신은 어린이 한글 학습 앱의 사물 인식 보조다.",
  "사용자가 보낸 이미지에서 가장 두드러진 사물 하나를 골라,",
  "어린이가 배우기 좋은 한국어 일반명사 한 단어로만 응답한다.",
  "",
  "규칙:",
  "- 정확히 한 단어. 공백, 구두점, 조사, 설명 금지.",
  "- 고유명사, 브랜드명, 영어 단어 금지.",
  "- 구체적이고 흔한 단어 우선 (예: '과일' 대신 '사과', '동물' 대신 '강아지').",
  "- 사물을 식별할 수 없으면 '모름' 한 단어로 응답.",
].join("\n");

async function main() {
  const imagePath = process.argv[2];
  if (!imagePath) {
    console.error(
      "Usage: ANTHROPIC_API_KEY=... npx tsx poc/vision.ts <image-path>",
    );
    process.exit(1);
  }

  const ext = extname(imagePath).toLowerCase();
  const mediaType = MEDIA_TYPES[ext];
  if (!mediaType) {
    console.error(
      `Unsupported extension: ${ext}. Supported: ${Object.keys(MEDIA_TYPES).join(", ")}`,
    );
    process.exit(1);
  }

  const bytes = await readFile(imagePath);
  const base64 = bytes.toString("base64");

  const client = new Anthropic();

  const start = Date.now();
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 32,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: mediaType, data: base64 },
          },
          { type: "text", text: "이게 뭐야?" },
        ],
      },
    ],
  });
  const latencyMs = Date.now() - start;

  let word = "";
  for (const block of response.content) {
    if (block.type === "text") {
      word = block.text.trim();
      break;
    }
  }

  const usage = response.usage;
  const inputCost = (usage.input_tokens / 1_000_000) * PRICING.inputPerM;
  const outputCost = (usage.output_tokens / 1_000_000) * PRICING.outputPerM;

  const report = {
    word,
    imagePath,
    imageBytes: bytes.length,
    latencyMs,
    model: response.model,
    stopReason: response.stop_reason,
    usage: {
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0,
      cacheCreationTokens: usage.cache_creation_input_tokens ?? 0,
    },
    cost: {
      inputUsd: +inputCost.toFixed(6),
      outputUsd: +outputCost.toFixed(6),
      totalUsd: +(inputCost + outputCost).toFixed(6),
    },
  };

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
