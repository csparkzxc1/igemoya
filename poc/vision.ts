// Usage:
//   GEMINI_API_KEY=... npm run vision -- <image-path>
//
// 이미지 한 장 → 한국어 일반명사 1개. 토큰 사용량과 (paid-tier 환산) 비용을 JSON으로 출력한다.
// Gemini 2.5 Flash 무료 티어 사용 (하루 1500회). cost.totalUsd는 paid-tier 환산 참고값.

import { GoogleGenAI } from "@google/genai";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const MODEL = "gemini-2.5-flash";

// Gemini 2.5 Flash paid-tier 환산 (USD per 1M tokens).
// 무료 티어 한도 내에서는 실제 0원. 변경 시 ai.google.dev/pricing 확인.
const PRICING = {
  inputPerM: 0.3,
  outputPerM: 2.5,
};

const MEDIA_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".heif": "image/heif",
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
    console.error("Usage: GEMINI_API_KEY=... npm run vision -- <image-path>");
    process.exit(1);
  }

  const ext = extname(imagePath).toLowerCase();
  const mimeType = MEDIA_TYPES[ext];
  if (!mimeType) {
    console.error(
      `Unsupported extension: ${ext}. Supported: ${Object.keys(MEDIA_TYPES).join(", ")}`,
    );
    process.exit(1);
  }

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    console.error(
      "Set GEMINI_API_KEY. Get one at https://aistudio.google.com/apikey",
    );
    process.exit(1);
  }

  const bytes = await readFile(imagePath);
  const base64 = bytes.toString("base64");

  const ai = new GoogleGenAI({ apiKey });

  const start = Date.now();
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType, data: base64 } },
          { text: "이게 뭐야?" },
        ],
      },
    ],
    config: {
      systemInstruction: SYSTEM,
      maxOutputTokens: 32,
      // 한 단어 출력에 reasoning 불필요. 토큰/지연시간 절약.
      thinkingConfig: { thinkingBudget: 0 },
    },
  });
  const latencyMs = Date.now() - start;

  const word = (response.text ?? "").trim();

  const usage = response.usageMetadata ?? {};
  const inputTokens = usage.promptTokenCount ?? 0;
  const outputTokens = usage.candidatesTokenCount ?? 0;
  const thoughtTokens = usage.thoughtsTokenCount ?? 0;
  const inputCost = (inputTokens / 1_000_000) * PRICING.inputPerM;
  const outputCost = ((outputTokens + thoughtTokens) / 1_000_000) * PRICING.outputPerM;

  const report = {
    word,
    imagePath,
    imageBytes: bytes.length,
    latencyMs,
    model: response.modelVersion ?? MODEL,
    finishReason: response.candidates?.[0]?.finishReason,
    usage: {
      inputTokens,
      outputTokens,
      thoughtTokens,
      totalTokens: usage.totalTokenCount ?? 0,
    },
    cost: {
      // 무료 티어에서는 실제 0원. paid-tier 환산 참고값.
      inputUsd: +inputCost.toFixed(6),
      outputUsd: +outputCost.toFixed(6),
      totalUsdIfPaid: +(inputCost + outputCost).toFixed(6),
    },
  };

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
