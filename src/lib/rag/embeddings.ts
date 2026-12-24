/**
 * Embedding 模型工厂
 *
 * 支持三种 Embedding 模型：
 * 1. OpenAI text-embedding-3-small — 默认，高质量
 * 2. BGE (BAAI/bge-base-zh-v1.5) — 需安装 @huggingface/inference
 * 3. local — 本地哈希向量，零依赖零成本，没有 API Key 时兜底
 *
 * 切换方式：
 *   RAG_EMBEDDING_PROVIDER=openai  # 使用 OpenAI
 *   RAG_EMBEDDING_PROVIDER=bge     # 使用 BGE
 *   RAG_EMBEDDING_PROVIDER=local   # 使用本地哈希向量
 *
 * 没配置 OPENAI_API_KEY（或还是占位符）时，会自动回退到 local，
 * 保证整条 RAG 链路在没有外部凭证的情况下也能跑通。
 */

import { Embeddings } from "@langchain/core/embeddings";
import { OpenAIEmbeddings } from "@langchain/openai";
import type { EmbeddingModel } from "@/types/rag";

/** 本地哈希向量的维度（与 OpenAI 的 dimensions 保持一致，切换时不必重建索引维度） */
const LOCAL_DIMENSION = 768;

export async function createEmbeddings(
  provider?: EmbeddingModel
): Promise<Embeddings> {
  const selected =
    provider ||
    ((process.env.RAG_EMBEDDING_PROVIDER as EmbeddingModel) || "openai");

  switch (selected) {
    case "local":
      return new LocalHashEmbeddings();
    case "bge":
      return createBGEEmbeddings();
    case "openai":
    default:
      // OpenAI Key 没配置或还是占位符时，直接降级，避免每轮请求都抛错
      if (!hasUsableOpenAIKey()) {
        console.warn(
          "[embeddings] 未检测到可用的 OPENAI_API_KEY，改用本地哈希向量（local）"
        );
        return new LocalHashEmbeddings();
      }
      return createOpenAIEmbeddings();
  }
}

function hasUsableOpenAIKey(): boolean {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return false;
  // 示例配置里的占位符（sk-your-xxx-here）不算可用
  return !/your|xxx|placeholder|example|here$/i.test(apiKey);
}

function createOpenAIEmbeddings(): OpenAIEmbeddings {
  return new OpenAIEmbeddings({
    model: "text-embedding-3-small",
    apiKey: process.env.OPENAI_API_KEY,
    dimensions: LOCAL_DIMENSION,
  });
}

/**
 * BGE Embedding (动态加载，按需安装依赖)
 *
 * 使用方式：
 *   1. npm install @huggingface/inference
 *   2. 在 .env.local 中设置 RAG_EMBEDDING_PROVIDER=bge
 *
 * 模型: BAAI/bge-base-zh-v1.5 (768维，中文优秀)
 */
async function createBGEEmbeddings(): Promise<Embeddings> {
  try {
    const { HuggingFaceInferenceEmbeddings } = await import(
      "@langchain/community/embeddings/hf"
    );
    return new HuggingFaceInferenceEmbeddings({
      model: "BAAI/bge-base-zh-v1.5",
      apiKey: process.env.HF_API_KEY || undefined,
    });
  } catch {
    throw new Error(
      "BGE Embedding 需要额外依赖。\n" +
        "请运行: npm install @huggingface/inference\n" +
        "或使用默认的 OpenAI Embedding。"
    );
  }
}

/**
 * 本地哈希向量（零依赖兜底方案）
 *
 * 原理：把文本切成「词 + 中文单字/双字组合」，对每个 token 做哈希映射到固定维度，
 * 累加成词频向量后归一化。本质是带哈希的 TF 向量，属于词面匹配，
 * 语义能力弱于真模型，但胜在离线可用、确定性、跨进程一致。
 */
class LocalHashEmbeddings extends Embeddings {
  constructor() {
    super({});
  }

  async embedDocuments(documents: string[]): Promise<number[][]> {
    return documents.map((doc) => this.vectorize(doc));
  }

  async embedQuery(document: string): Promise<number[]> {
    return this.vectorize(document);
  }

  private vectorize(text: string): number[] {
    const vector = new Array<number>(LOCAL_DIMENSION).fill(0);
    const normalized = text.toLowerCase();

    // 英文/数字按词切；中文按单字 + 双字组合切
    const latinWords = normalized.match(/[a-z0-9_+#.]+/g) || [];
    const chineseChars = normalized.match(/[\u4e00-\u9fff]/g) || [];

    const tokens: string[] = [...latinWords, ...chineseChars];
    for (let i = 0; i < chineseChars.length - 1; i++) {
      tokens.push(chineseChars[i] + chineseChars[i + 1]);
    }

    for (const token of tokens) {
      const hash = fnv1a(token);
      const index = hash % LOCAL_DIMENSION;
      // 用另一个哈希位决定符号，减少碰撞带来的系统性偏差
      const sign = (hash & 0x100) === 0 ? 1 : -1;
      vector[index] += sign;
    }

    // L2 归一化，方便直接算余弦相似度
    let norm = 0;
    for (const value of vector) norm += value * value;
    if (norm === 0) return vector;

    const denom = Math.sqrt(norm);
    for (let i = 0; i < vector.length; i++) vector[i] /= denom;
    return vector;
  }
}

/** FNV-1a 32 位哈希，稳定且够快 */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}
