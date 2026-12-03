import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  Resume,
  JD,
  InterviewSession,
  ResumeDTO,
  JDDTO,
  InterviewSessionDTO,
  InterviewSessionDetailDTO,
  InterviewMessage,
  InterviewReview,
  ErrorBookEntry,
  DashboardStats,
  InterviewScore,
  InterviewPhase,
  InterviewStatus,
} from "@/types/interview";
import { v4Id, getCurrentTimestamp } from "@/lib/utils";

// ============================================
// 面试平台状态管理 (Zustand + persist)
// ============================================

interface InterviewState {
  // ── 简历 ──
  resumes: Resume[];
  currentResumeId: string | null;

  // ── JD ──
  jds: JD[];
  currentJdId: string | null;

  // ── 面试会话 ──
  sessions: InterviewSession[];
  currentSessionId: string | null;

  // ── 流式状态 ──
  streamStatus: "idle" | "streaming" | "error";
  streamingContent: string;
  pendingEvaluation: { score: number; comment: string } | null;

  // ── 复盘 ──
  reviews: InterviewReview[];

  // ── 错题本 ──
  errorBook: ErrorBookEntry[];

  // ── 仪表盘 ──
  stats: DashboardStats;

  // ── Hydration ──
  _hydrated: boolean;

  // ========== Actions ==========

  // 简历操作（数据来自数据库，本地只做缓存）
  /** 从数据库加载简历列表（覆盖本地缓存） */
  loadResumesFromServer: (dtos: ResumeDTO[]) => void;
  /** 把后端刚分析完的简历转成前端格式并存进 store，返回 id */
  addResumeFromServer: (dto: ResumeDTO) => string;
  deleteResume: (id: string) => void;
  selectResume: (id: string | null) => void;

  // JD 操作
  /** 从数据库加载 JD 列表（覆盖本地缓存） */
  loadJdsFromServer: (dtos: JDDTO[]) => void;
  /** 把后端分析好的 JD 转成前端格式并存进 store，返回 id */
  addJdFromServer: (dto: JDDTO) => string;
  deleteJD: (id: string) => void;
  selectJD: (id: string | null) => void;

  // 面试会话操作
  createSession: (config: {
    resumeId?: string;
    jdContent?: string;
    mode: "tech" | "hr" | "mixed";
    difficulty: "junior" | "mid" | "senior";
    duration: number;
  }) => string;
  /** 把后端创建的面试（数据库格式）转成前端格式并存进 store，返回 id */
  addSessionFromServer: (dto: InterviewSessionDTO, plannedDuration: number) => string;
  /** 从数据库加载面试详情（含消息），覆盖 store 里的旧数据 */
  loadSessionFromServer: (dto: InterviewSessionDetailDTO, plannedDuration?: number) => void;
  updateSession: (id: string, data: Partial<InterviewSession>) => void;
  selectSession: (id: string | null) => void;
  addMessage: (sessionId: string, message: Omit<InterviewMessage, "id" | "timestamp">) => void;
  setSessionPhase: (sessionId: string, phase: InterviewPhase) => void;
  completeSession: (sessionId: string, score: InterviewScore) => void;
  getSessionById: (id: string) => InterviewSession | undefined;

  // 流式操作
  setStreamStatus: (status: "idle" | "streaming" | "error") => void;
  appendStreamContent: (chunk: string) => void;
  clearStreamContent: () => void;
  setPendingEvaluation: (evaluation: { score: number; comment: string } | null) => void;

  // 复盘操作
  addReview: (review: Omit<InterviewReview, "id" | "createdAt">) => string;
  deleteReview: (id: string) => void;

  // 错题本操作
  addErrorEntry: (entry: Omit<ErrorBookEntry, "id" | "createdAt">) => string;
  updateErrorEntry: (id: string, data: Partial<ErrorBookEntry>) => void;
  deleteErrorEntry: (id: string) => void;

  // 仪表盘
  refreshStats: () => void;

  // Hydration
  _setHydrated: (v: boolean) => void;
}

export const useInterviewStore = create<InterviewState>()(
  persist(
    (set, get) => ({
      // ========== 初始状态 ==========
      resumes: [],
      currentResumeId: null,
      jds: [],
      currentJdId: null,
      sessions: [],
      currentSessionId: null,
      streamStatus: "idle",
      streamingContent: "",
      pendingEvaluation: null,
      reviews: [],
      errorBook: [],
      stats: {
        totalInterviews: 0,
        avgScore: 0,
        totalQuestions: 0,
        errorBookCount: 0,
        weakCategories: [],
        recentSessions: [],
        masteredRate: 0,
      },
      _hydrated: false,

      // ========== 简历操作 ==========

      // 数据库是简历的唯一数据源：进面试模块时整批覆盖本地缓存
      loadResumesFromServer: (dtos) => {
        const resumes = dtos.map(mapResumeDTO);
        set((state) => ({
          resumes,
          currentResumeId: resumes.some((r) => r.id === state.currentResumeId)
            ? state.currentResumeId
            : resumes[0]?.id ?? null,
        }));
      },

      // 上传分析成功后调用：用数据库返回的记录替换/新增
      addResumeFromServer: (dto) => {
        const resume = mapResumeDTO(dto);
        set((state) => ({
          resumes: [
            resume,
            ...state.resumes.filter((r) => r.id !== resume.id),
          ],
          currentResumeId: resume.id,
        }));
        return resume.id;
      },

      deleteResume: (id) => {
        set((state) => {
          const filtered = state.resumes.filter((r) => r.id !== id);
          return {
            resumes: filtered,
            currentResumeId:
              state.currentResumeId === id
                ? filtered[0]?.id ?? null
                : state.currentResumeId,
          };
        });
      },

      selectResume: (id) => set({ currentResumeId: id }),

      // ========== JD 操作 ==========

      // 数据库是 JD 的唯一数据源
      loadJdsFromServer: (dtos) => {
        const jds = dtos.map(mapJDDTO);
        set((state) => ({
          jds,
          currentJdId: jds.some((j) => j.id === state.currentJdId)
            ? state.currentJdId
            : jds[0]?.id ?? null,
        }));
      },

      addJdFromServer: (dto) => {
        const jd = mapJDDTO(dto);
        set((state) => ({
          jds: [jd, ...state.jds.filter((j) => j.id !== jd.id)],
          currentJdId: jd.id,
        }));
        return jd.id;
      },

      deleteJD: (id) => {
        set((state) => {
          const jds = state.jds.filter((j) => j.id !== id);
          return {
            jds,
            currentJdId:
              state.currentJdId === id
                ? jds[0]?.id ?? null
                : state.currentJdId,
          };
        });
      },

      selectJD: (id) => set({ currentJdId: id }),

      // ========== 面试会话 ==========

      createSession: (config) => {
        const id = v4Id();
        const session: InterviewSession = {
          id,
          status: "preparing",
          ...config,
          messages: [],
          currentPhase: "self-intro",
          createdAt: getCurrentTimestamp(),
        };
        set((state) => ({
          sessions: [session, ...state.sessions],
          currentSessionId: id,
        }));
        return id;
      },

      // 后端（数据库）创建的面试 → 前端格式
      // 不做转换直接用会出事：日期格式、score 类型、resumeId 类型都不一样
      addSessionFromServer: (dto, plannedDuration) => {
        const session: InterviewSession = {
          id: dto.id,
          status: dto.status as InterviewStatus,
          resumeId: dto.resumeId === null ? undefined : String(dto.resumeId),
          jdContent: dto.jdContent ?? undefined,
          mode: dto.mode as InterviewSession["mode"],
          difficulty: dto.difficulty as InterviewSession["difficulty"],
          duration: plannedDuration,
          messages: [],
          currentPhase: "self-intro",
          createdAt: new Date(dto.createdAt).getTime(),
        };
        set((state) => ({
          sessions: [session, ...state.sessions],
          currentSessionId: session.id,
        }));
        return session.id;
      },

      // 从数据库加载面试详情：把 DB 的消息翻译成前端消息，覆盖 store
      loadSessionFromServer: (dto, plannedDuration = 45) => {
        const messages: InterviewMessage[] = dto.messages.map((m) => ({
          id: m.id,
          role: m.role as InterviewMessage["role"],
          content: m.content,
          type: m.type as InterviewMessage["type"],
          phase: (m.phase ?? undefined) as InterviewMessage["phase"],
          score: m.score ?? undefined,
          evaluation: m.evaluation ?? undefined,
          timestamp: new Date(m.createdAt).getTime(),
        }));

        const lastMessage = messages[messages.length - 1];
        const session: InterviewSession = {
          id: dto.id,
          // 数据库的 status 还没同步（第 4 步做），但"有消息"就说明面试进行中
          status: (dto.status === "preparing" && messages.length > 0
            ? "in-progress"
            : dto.status) as InterviewStatus,
          resumeId: dto.resumeId === null ? undefined : String(dto.resumeId),
          jdContent: dto.jdContent ?? undefined,
          mode: dto.mode as InterviewSession["mode"],
          difficulty: dto.difficulty as InterviewSession["difficulty"],
          duration: dto.duration ?? plannedDuration,
          messages,
          currentPhase: lastMessage?.phase ?? "self-intro",
          createdAt: new Date(dto.createdAt).getTime(),
        };

        set((state) => ({
          sessions: state.sessions.some((s) => s.id === dto.id)
            ? state.sessions.map((s) => (s.id === dto.id ? session : s))
            : [session, ...state.sessions],
          currentSessionId: dto.id,
        }));
      },

      updateSession: (id, data) => {
        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === id ? { ...s, ...data } : s
          ),
        }));
      },

      selectSession: (id) => set({ currentSessionId: id }),

      addMessage: (sessionId, message) => {
        const newMessage: InterviewMessage = {
          id: v4Id(),
          ...message,
          timestamp: getCurrentTimestamp(),
        };
        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === sessionId
              ? { ...s, messages: [...s.messages, newMessage] }
              : s
          ),
        }));
      },

      setSessionPhase: (sessionId, phase) => {
        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === sessionId ? { ...s, currentPhase: phase } : s
          ),
        }));
      },

      completeSession: (sessionId, score) => {
        set((state) => ({
          sessions: state.sessions.map((s) =>
            s.id === sessionId
              ? {
                  ...s,
                  status: "completed" as InterviewStatus,
                  score,
                  completedAt: getCurrentTimestamp(),
                }
              : s
          ),
        }));
      },

      getSessionById: (id) => get().sessions.find((s) => s.id === id),

      // ========== 流式操作 ==========

      setStreamStatus: (status) => set({ streamStatus: status }),

      appendStreamContent: (chunk) => {
        set((state) => ({
          streamingContent: state.streamingContent + chunk,
        }));
      },

      clearStreamContent: () => set({ streamingContent: "" }),

      setPendingEvaluation: (evaluation) => set({ pendingEvaluation: evaluation }),

      // ========== 复盘操作 ==========

      addReview: (reviewData) => {
        const id = v4Id();
        const review: InterviewReview = {
          ...reviewData,
          id,
          createdAt: getCurrentTimestamp(),
        };
        set((state) => ({ reviews: [review, ...state.reviews] }));
        return id;
      },

      deleteReview: (id) => {
        set((state) => ({ reviews: state.reviews.filter((r) => r.id !== id) }));
      },

      // ========== 错题本 ==========

      addErrorEntry: (entryData) => {
        const id = v4Id();
        const entry: ErrorBookEntry = {
          ...entryData,
          id,
          createdAt: getCurrentTimestamp(),
        };
        set((state) => ({ errorBook: [entry, ...state.errorBook] }));
        return id;
      },

      updateErrorEntry: (id, data) => {
        set((state) => ({
          errorBook: state.errorBook.map((e) =>
            e.id === id ? { ...e, ...data } : e
          ),
        }));
      },

      deleteErrorEntry: (id) => {
        set((state) => ({
          errorBook: state.errorBook.filter((e) => e.id !== id),
        }));
      },

      // ========== 仪表盘 ==========

      refreshStats: () => {
        const state = get();
        const completed = state.sessions.filter(
          (s) => s.status === "completed" && s.score
        );
        const totalInterviews = completed.length;
        const avgScore =
          totalInterviews > 0
            ? Math.round(
                completed.reduce((sum, s) => sum + (s.score?.overall ?? 0), 0) /
                  totalInterviews
              )
            : 0;

        // 统计最弱的维度
        const dimensionScores: Record<string, number[]> = {
          fundamentals: [],
          projectDepth: [],
          systemDesign: [],
          expression: [],
          aiCapability: [],
        };
        completed.forEach((s) => {
          if (s.score) {
            Object.entries(s.score.dimensions).forEach(([key, val]) => {
              dimensionScores[key]?.push(val);
            });
          }
        });
        const weakCategories = Object.entries(dimensionScores)
          .map(([key, scores]) => ({
            key,
            avg: scores.length > 0
              ? scores.reduce((a, b) => a + b, 0) / scores.length
              : 0,
          }))
          .sort((a, b) => a.avg - b.avg)
          .slice(0, 3)
          .map((item) => item.key);

        const masteredCount = state.errorBook.filter(
          (e) => e.mastery >= 4
        ).length;
        const masteredRate =
          state.errorBook.length > 0
            ? Math.round((masteredCount / state.errorBook.length) * 100)
            : 100;

        set({
          stats: {
            totalInterviews,
            avgScore,
            totalQuestions: completed.reduce(
              (sum, s) => sum + (s.messages?.filter((m) => m.role === "user").length ?? 0),
              0
            ),
            errorBookCount: state.errorBook.length,
            weakCategories,
            recentSessions: state.sessions.slice(0, 5),
            masteredRate,
          },
        });
      },

      // ========== Hydration ==========

      _setHydrated: (v) => set({ _hydrated: v }),
    }),
    {
      name: "ai-interview-storage",
      onRehydrateStorage: () => {
        return (state) => {
          if (state) {
            state._setHydrated(true);
            state.refreshStats();
          }
        };
      },
      partialize: (state) => ({
        resumes: state.resumes,
        currentResumeId: state.currentResumeId,
        jds: state.jds,
        currentJdId: state.currentJdId,
        sessions: state.sessions,
        reviews: state.reviews,
        errorBook: state.errorBook,
      }),
    }
  )
);

// ============================================
// DTO 转换：数据库格式 → 前端格式
// ============================================

function mapJDDTO(dto: JDDTO): JD {
  return {
    id: dto.id,
    content: dto.content,
    company: dto.company ?? undefined,
    position: dto.position ?? undefined,
    createdAt: new Date(dto.createdAt).getTime(),
    analysis: (dto.analysis ?? undefined) as JD["analysis"],
  };
}

function mapResumeDTO(dto: ResumeDTO): Resume {
  return {
    id: String(dto.id), // 前端统一用 string，发回后端时再转 Number
    fileName: dto.resumeName,
    fileSize: dto.size,
    uploadTime: new Date(dto.createdAt).getTime(),
    status: dto.status === "ready" ? "ready" : "analyzing",
    rawText: dto.rawText ?? undefined,
    parsed: (dto.resumeContext ?? undefined) as Resume["parsed"],
    analysis: (dto.analysis ?? undefined) as Resume["analysis"],
  };
}
