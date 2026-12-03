/**
 * 应用常量配置
 */

/** DeepSeek API 基础地址 */
export const DEEPSEEK_BASE_URL =
  process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1";

/** 默认模型名称 */
export const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || "deepseek-chat";

/**
 * API Key（仅服务端可用）
 *
 * 优先读 AI_API_KEY：某些工具（IDE、Agent、终端环境）会注入
 * DEEPSEEK_API_KEY，而已存在的环境变量会覆盖 .env.local 里的同名变量，
 * 导致请求带着错误的 key 发出去、返回 401。
 * 用一个新变量名可以绕开这种冲突。
 */
export const AI_API_KEY =
  process.env.AI_API_KEY ||
  process.env.OPENROUTER_API_KEY ||
  process.env.DEEPSEEK_API_KEY ||
  "";

/** 兼容旧代码里的名字 */
export const DEEPSEEK_API_KEY = AI_API_KEY;

/**
 * 模型降级链
 *
 * 免费模型经常 429 / 404，主模型（DEEPSEEK_MODEL）失败时按顺序换下一个。
 * 可以用环境变量 AI_MODEL_FALLBACKS 覆盖，逗号分隔。
 */
export const AI_MODEL_FALLBACKS = (
  process.env.AI_MODEL_FALLBACKS ||
  [
    "google/gemma-4-31b-it:free",
    "nvidia/nemotron-3.5-lightning:free",
    "nvidia/nemotron-3-ultra-550b-a55b:free",
    "openrouter/free",
  ].join(",")
)
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);

// 启动自检：OpenRouter 的 key 必须以 sk-or- 开头。
// 这次就是被外部注入的旧 key 覆盖，静默失败了两天才发现。
if (
  DEEPSEEK_BASE_URL.includes("openrouter.ai") &&
  AI_API_KEY &&
  !AI_API_KEY.startsWith("sk-or-")
) {
  console.error(
    "[config] 当前 baseURL 是 OpenRouter，但 API Key 不是 sk-or- 开头。" +
      "检查是否有外部环境变量覆盖了 AI_API_KEY / DEEPSEEK_API_KEY。"
  );
}

/** 最大请求重试次数 */
export const MAX_RETRIES = 3;

/** 单次请求的最大消息数 */
export const MAX_MESSAGES = 100;

/** 单个消息的最大字符数 */
export const MAX_MESSAGE_LENGTH = 10000;

/** 系统提示词 */
export const SYSTEM_PROMPT = `你是一个智能的AI聊天助手。
请用中文回答用户的问题。
回答应当简洁、准确、有帮助。
支持 Markdown 格式输出，包括代码块、表格、列表等。`;
