/**
 * 向量存储
 *
 * 支持两种模式：
 * 1. Chroma — 持久化向量数据库（生产推荐）
 * 2. MemoryStore — 本地文件持久化（开发/演示，零外部依赖）
 *
 * 通过环境变量 CHROMA_URL 控制：
 * - 设置 CHROMA_URL → 使用 Chroma 服务器
 * - 未设置 → 使用本地文件模式
 *
 * 本地文件模式的关键点：
 * - 向量和原文一起落盘（.rag-data/<collection>.json），下次进程启动时加载，
 *   所以「上传完就丢」不会再发生；
 * - 同一进程内按 collection 复用一个实例，避免每个请求都重复读盘；
 * - 写入用「临时文件 + rename」，避免半截文件。
 */

import { Document } from "@langchain/core/documents";
import type { Embeddings } from "@langchain/core/embeddings";
import path from "path";

/** 元数据过滤条件（值统一按字符串比较） */
export type MetadataFilter = Record<string, string>;

// ============================================
// 向量存储接口
// ============================================

export interface VectorStore {
  /** 添加文档到向量库 */
  addDocuments: (docs: Document[]) => Promise<void>;

  /** 相似度检索（filter 可选，用于只在一部分文档里检索） */
  similaritySearch: (
    query: string,
    k: number,
    filter?: MetadataFilter
  ) => Promise<Array<Document & { score: number }>>;

  /** 删除指定文档的向量 */
  deleteDocuments: (filename: string) => Promise<void>;

  /** 按元数据删除向量（如某份简历的全部切片） */
  deleteByMetadata: (filter: MetadataFilter) => Promise<void>;

  /** 统计向量条数（filter 可选） */
  count: (filter?: MetadataFilter) => Promise<number>;

  /** 清空所有数据 */
  clear: () => Promise<void>;
}

/** RAG 数据目录（默认项目根目录下的 .rag-data） */
export function getRagDataDir(): string {
  const dir = process.env.RAG_DATA_DIR || ".rag-data";
  return path.isAbsolute(dir) ? dir : path.join(process.cwd(), dir);
}

// ============================================
// 向量存储工厂
// ============================================

export async function createVectorStore(
  embeddings: Embeddings,
  collectionName: string = "rag_knowledge"
): Promise<VectorStore> {
  const chromaUrl = process.env.CHROMA_URL;

  if (chromaUrl) {
    try {
      return await createChromaStore(embeddings, collectionName, chromaUrl);
    } catch (err) {
      console.warn("Chroma 连接失败，回退到本地文件模式:", err);
      return getMemoryStore(embeddings, collectionName);
    }
  }

  return getMemoryStore(embeddings, collectionName);
}

// ============================================
// Chroma 实现
// ============================================

async function createChromaStore(
  embeddings: Embeddings,
  collectionName: string,
  chromaUrl: string
): Promise<VectorStore> {
  const { Chroma } = await import("@langchain/community/vectorstores/chroma");

  let store: InstanceType<typeof Chroma>;

  try {
    store = await Chroma.fromExistingCollection(embeddings, {
      collectionName,
      url: chromaUrl,
    });
  } catch {
    // 集合不存在，创建一个新的
    store = await Chroma.fromDocuments([], embeddings, {
      collectionName,
      url: chromaUrl,
    });
  }

  /** 把 MetadataFilter 转成 Chroma 的 where 条件 */
  function toWhere(filter?: MetadataFilter) {
    if (!filter) return undefined;
    return filter as Parameters<typeof store.similaritySearchWithScore>[2];
  }

  return {
    addDocuments: async (docs) => {
      await store.addDocuments(docs);
    },

    similaritySearch: async (query, k, filter) => {
      const results = await store.similaritySearchWithScore(
        query,
        k,
        toWhere(filter)
      );
      return results.map(([doc, score]) => ({
        ...doc,
        score: 1 - score, // Chroma 返回距离，转成相似度
      }));
    },

    deleteDocuments: async (filename) => {
      try {
        await store.delete({ filter: { filename } as never });
      } catch (err) {
        // Chroma 不支持按条件删除时，跳过
        console.warn("[vector-store] 按文件名删除向量失败:", err);
      }
    },

    deleteByMetadata: async (filter) => {
      try {
        await store.delete({ filter: filter as never });
      } catch (err) {
        console.warn("[vector-store] 按元数据删除向量失败:", err);
      }
    },

    count: async (filter) => {
      try {
        if (filter) {
          // Chroma 没有带条件的 count，只能先查出来再数
          const docs = await store.similaritySearch("", 1000, toWhere(filter));
          return docs.length;
        }
        const collection = await store.ensureCollection();
        return await collection.count();
      } catch {
        return 0;
      }
    },

    clear: async () => {
      try {
        await store.delete({ filter: {} as never });
      } catch {
        // 忽略 Chroma 清空错误
      }
    },
  };
}

// ============================================
// 本地文件模式实现（零外部依赖，适合开发/演示）
// ============================================

interface StoredEntry {
  id: string;
  pageContent: string;
  metadata: Record<string, unknown>;
  vector: number[];
}

interface StoreFile {
  collection: string;
  updatedAt: number;
  entries: StoredEntry[];
}

/** 同一进程内每个 collection 只加载一次 */
const memoryStoreCache = new Map<string, Promise<VectorStore>>();

/** 向量维度不匹配的告警只打一次，避免刷屏 */
let dimMismatchWarned = false;

function getMemoryStore(
  embeddings: Embeddings,
  collectionName: string
): Promise<VectorStore> {
  const cached = memoryStoreCache.get(collectionName);
  if (cached) return cached;

  const created = createMemoryStore(embeddings, collectionName).catch((err) => {
    // 创建失败不要把失败结果永久缓存
    memoryStoreCache.delete(collectionName);
    throw err;
  });
  memoryStoreCache.set(collectionName, created);
  return created;
}

/** 元数据是否命中过滤条件 */
function matchFilter(
  metadata: Record<string, unknown> | undefined,
  filter: MetadataFilter
): boolean {
  if (!metadata) return false;
  return Object.entries(filter).every(
    ([key, value]) => String(metadata[key]) === value
  );
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0,
    normA = 0,
    normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

async function createMemoryStore(
  embeddings: Embeddings,
  collectionName: string
): Promise<VectorStore> {
  const fs = await import("fs/promises");

  const filePath = path.join(
    getRagDataDir(),
    `${collectionName.replace(/[^\w.-]/g, "_")}.json`
  );

  let entries: StoredEntry[] = await load();
  let writeQueue: Promise<void> = Promise.resolve();

  /** 从磁盘加载（文件不存在 = 空库） */
  async function load(): Promise<StoredEntry[]> {
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<StoreFile>;
      if (!Array.isArray(parsed.entries)) return [];
      return parsed.entries.filter(
        (e): e is StoredEntry =>
          typeof e?.pageContent === "string" &&
          Array.isArray(e?.vector) &&
          e.vector.length > 0
      );
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        console.warn(`[vector-store] 读取 ${filePath} 失败，按空库处理:`, err);
      }
      return [];
    }
  }

  /** 落盘（串行写入，临时文件 + rename 保证原子性） */
  function persist(): Promise<void> {
    const snapshot: StoreFile = {
      collection: collectionName,
      updatedAt: Date.now(),
      entries: entries.map((e) => ({ ...e })),
    };

    writeQueue = writeQueue
      .then(async () => {
        await fs.mkdir(path.dirname(filePath), { recursive: true });
        const tmpPath = `${filePath}.${process.pid}.tmp`;
        await fs.writeFile(tmpPath, JSON.stringify(snapshot), "utf8");
        await fs.rename(tmpPath, filePath);
      })
      .catch((err) => {
        // 落盘失败不影响本次进程内的检索
        console.warn(`[vector-store] 写入 ${filePath} 失败:`, err);
      });

    return writeQueue;
  }

  return {
    addDocuments: async (docs) => {
      if (docs.length === 0) return;

      const vectors = await embeddings.embedDocuments(
        docs.map((d) => d.pageContent)
      );

      entries.push(
        ...docs.map((doc, i) => ({
          id: crypto.randomUUID(),
          pageContent: doc.pageContent,
          metadata: { ...doc.metadata },
          vector: vectors[i],
        }))
      );

      await persist();
    },

    similaritySearch: async (query, k, filter) => {
      const pool = filter
        ? entries.filter((e) => matchFilter(e.metadata, filter))
        : entries;
      if (pool.length === 0) return [];

      const queryVector = await embeddings.embedQuery(query);

      // 切换过 embedding 模型时维度会变，旧向量直接跳过（需重新索引）
      const usable = pool.filter((e) => e.vector.length === queryVector.length);
      if (usable.length === 0) {
        if (!dimMismatchWarned) {
          dimMismatchWarned = true;
          console.warn(
            `[vector-store] ${collectionName} 中向量维度与当前 embedding 不一致，` +
              "请重新上传/索引文档"
          );
        }
        return [];
      }

      const scored = usable.map((entry) => ({
        doc: new Document({
          pageContent: entry.pageContent,
          metadata: entry.metadata,
        }),
        score: cosineSimilarity(queryVector, entry.vector),
      }));

      return scored
        .sort((a, b) => b.score - a.score)
        .slice(0, k)
        .map(({ doc, score }) => Object.assign(doc, { score }));
    },

    deleteDocuments: async (filename) => {
      entries = entries.filter((e) => e.metadata?.filename !== filename);
      await persist();
    },

    deleteByMetadata: async (filter) => {
      entries = entries.filter((e) => !matchFilter(e.metadata, filter));
      await persist();
    },

    count: async (filter) => {
      const pool = filter
        ? entries.filter((e) => matchFilter(e.metadata, filter))
        : entries;
      return pool.length;
    },

    clear: async () => {
      entries = [];
      await writeQueue;
      try {
        await fs.rm(filePath, { force: true });
      } catch {
        // ignore
      }
    },
  };
}
