"use client";

import { useEffect } from "react";
import { useInterviewStore } from "@/store/interview-store";

/**
 * 进入面试模块时，从数据库加载简历和 JD。
 *
 * 放在 interview/layout 里，所有面试子页面共享：
 * 简历列表、JD 列表、分析报告、面试页的上下文都从这里拿到数据。
 */
export function InterviewDataSync() {
  const loadResumesFromServer = useInterviewStore(
    (s) => s.loadResumesFromServer
  );
  const loadJdsFromServer = useInterviewStore((s) => s.loadJdsFromServer);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [resumeResponse, jdResponse] = await Promise.all([
        fetch("/api/resumes").catch(() => null),
        fetch("/api/jds").catch(() => null),
      ]);

      if (cancelled) return;

      if (resumeResponse?.ok) {
        const data = await resumeResponse.json().catch(() => null);
        if (!cancelled) loadResumesFromServer(data?.resumes ?? []);
      }

      if (jdResponse?.ok) {
        const data = await jdResponse.json().catch(() => null);
        if (!cancelled) loadJdsFromServer(data?.jds ?? []);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadResumesFromServer, loadJdsFromServer]);

  return null;
}
