/**
 * 统一的非流式 LLM 调用（带模型降级）
 *
 * 为什么需要它：
 *   OpenRouter 的免费模型经常 429 / 404（模型下线）/ 5xx。
 *   单个模型失败时，按 AI_MODEL_FALLBACKS 列表自动换下一个，
 *   全部失败才把最后一个错误抛出去。
 *
 * 注意：流式接口（SSE）暂时不在这里处理。
 */

import OpenAI from "openai";
import {
  AI_API_KEY,
  DEEPSEEK_BASE_URL,
  AI_MODEL_FALLBACKS,
} from "@/lib/constants";

// maxRetries: 0 —— 重试交给下面的模型降级链，
// 避免 SDK 自己重试两次导致等待时间翻倍。
const client = new OpenAI({
  baseURL: DEEPSEEK_BASE_URL,
  apiKey: AI_API_KEY,
  timeout: 45000,
  maxRetries: 0,
});

export type ChatCompletionParams =
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming;

/**
 * 判断这个错误值不值得换模型重试
 * - 400：不同模型对参数/JSON 模式的支持不一样
 * - 402：余额/额度问题，换个免费模型可能能跑
 * - 404：模型下线
 * - 429：限流
 * - 5xx / 网络错误：服务端问题
 */
function isRetryable(err: unknown): boolean {
  if (err instanceof OpenAI.APIError) {
    const status = err.status;
    if (status === undefined) return true;
    return (
      status === 400 ||
      status === 402 ||
      status === 404 ||
      status === 429 ||
      status >= 500
    );
  }
  return true;
}

/**
 * 依次尝试「主模型 + 降级模型」，返回第一个成功的结果
 */
export async function createChatCompletion(
  params: ChatCompletionParams
): Promise<OpenAI.Chat.Completions.ChatCompletion> {
  const models = Array.from(
    new Set([params.model, ...AI_MODEL_FALLBACKS].filter(Boolean))
  );

  let lastError: unknown;

  for (const model of models) {
    try {
      return await client.chat.completions.create({ ...params, model });
    } catch (err) {
      lastError = err;

      const status = err instanceof OpenAI.APIError ? err.status : undefined;
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(
        `[ai] 模型 ${model} 失败 (${status ?? "network"}): ${reason.slice(0, 120)}`
      );

      if (!isRetryable(err)) throw err;
    }
  }

  throw lastError;
}
