"use client";

import { useEffect } from "react";
import { useInterviewStore } from "@/store/interview-store";

/**
 * 进入面试模块时，从数据库加载当前用户的简历。
 *
 * 放在 interview/layout 里，所有面试子页面共享：
 * 简历列表、分析报告、面试页的简历上下文都从这里拿到数据。
 */
export function ResumeSync() {
  const loadResumesFromServer = useInterviewStore(
    (s) => s.loadResumesFromServer
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch("/api/resumes");
        if (!response.ok) return;

        const data = await response.json();
        if (!cancelled) loadResumesFromServer(data.resumes ?? []);
      } catch {
        // 加载失败不阻塞页面，各页面会显示空状态
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadResumesFromServer]);

  return null;
}
