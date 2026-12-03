"use client";

import { useEffect, useState } from "react";
import { useInterviewStore } from "@/store/interview-store";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import type { InterviewSessionDTO } from "@/types/interview";
import {
  MessageSquare,
  User,
  ExternalLink,
  Clock,
  BarChart3,
} from "lucide-react";

// ============================================
// 模拟面试 - 新建 & 历史列表
// ============================================

export default function MockInterviewPage() {
  const router = useRouter();
  const { addSessionFromServer, resumes, currentResumeId } = useInterviewStore();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 历史面试：直接从数据库读，不再信任 localStorage
  const [history, setHistory] = useState<InterviewSessionDTO[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch("/api/interviews");
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(data?.error || `加载历史失败 (${response.status})`);
        }
        if (!cancelled) setHistory(data.sessions ?? []);
      } catch (err) {
        if (!cancelled) {
          setHistoryError(err instanceof Error ? err.message : "加载历史失败");
        }
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreateSession = async () => {
    setCreating(true);
    setError(null);
    try {
      // 简历 id 现在来自数据库（数字），可以直接关联到面试
      const resume =
        resumes.find((r) => r.id === currentResumeId) ?? resumes[0];
      const resumeId =
        resume && /^\d+$/.test(resume.id) ? Number(resume.id) : undefined;

      const response = await fetch("/api/interview/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "tech",
          difficulty: "mid",
          resumeId,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || `创建面试失败 (${response.status})`);
      }

      // data.session 是数据库返回的原始格式，先转成前端格式再存
      const id = addSessionFromServer(data.session, 45);
      router.push(`/interview/mock/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "创建面试失败");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">模拟面试</h1>
        <p className="text-muted-foreground mt-1">
          基于你的简历和 JD，进行 AI 驱动的模拟面试
        </p>
      </div>

      {/* 新建面试 */}
      <div className="mb-8 rounded-lg border bg-gradient-to-r from-green-50 to-emerald-50 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold mb-1">开始新的模拟面试</h2>
            <p className="text-sm text-muted-foreground">
              AI 面试官会根据你的简历和 JD 动态出题，模拟真实面试场景
            </p>
          </div>
          <Button onClick={handleCreateSession} disabled={creating}>
            <MessageSquare className="h-4 w-4 mr-2" />
            {creating ? "创建中..." : "开始面试"}
          </Button>
        </div>
        {error && (
          <p className="mt-3 text-sm text-destructive">⚠️ {error}</p>
        )}
      </div>

      {/* 历史记录 */}
      <h2 className="text-lg font-semibold mb-3">
        历史面试 ({history.length})
      </h2>
      <div className="space-y-3">
        {history.map((session) => (
          <div
            key={session.id}
            className="rounded-lg border p-4 flex items-center justify-between"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-blue-50 p-2">
                <User className="h-4 w-4 text-blue-500" />
              </div>
              <div>
                <p className="text-sm font-medium">
                  {modeLabel(session.mode)}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {statusLabel(session.status)}
                  </span>
                </p>
                <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {session.duration ?? 45}min
                  </span>
                  <span className="flex items-center gap-1">
                    <BarChart3 className="h-3 w-3" />
                    {session.score ?? "?"} 分
                  </span>
                  <span>{new Date(session.createdAt).toLocaleDateString("zh-CN")}</span>
                </div>
              </div>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href={`/interview/mock/${session.id}`}>
                <ExternalLink className="h-4 w-4 mr-1" />
                查看
              </Link>
            </Button>
          </div>
        ))}
        {historyLoading && (
          <p className="text-sm text-muted-foreground text-center py-8">
            加载中...
          </p>
        )}
        {!historyLoading && history.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">
            {historyError ?? "还没有面试记录"}
          </p>
        )}
      </div>
    </div>
  );
}

/** 面试模式 → 中文 */
function modeLabel(mode: string): string {
  if (mode === "tech") return "技术面试";
  if (mode === "hr") return "HR 面试";
  return "综合面试";
}

/** 数据库里的状态 → 中文 */
function statusLabel(status: string): string {
  const map: Record<string, string> = {
    preparing: "未开始",
    "in-progress": "进行中",
    completed: "已结束",
    cancelled: "已取消",
  };
  return map[status] ?? status;
}
