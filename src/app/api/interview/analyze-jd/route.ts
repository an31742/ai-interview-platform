/**
 * POST /api/interview/analyze-jd
 *
 * JD 分析 API（分析 + 写数据库）
 *
 * 流程：
 *   ① 验证 Token → userId
 *   ② 解析 body（JD 文本 + 可选简历）
 *   ③ 调 Agent 分析
 *   ④ 存数据库
 *   ⑤ 返回数据库记录
 *
 * Request:
 * {
 *   jdContent: string
 *   resume?: Resume
 * }
 */

import { NextRequest, NextResponse } from "next/server";
import { analyzeJD } from "@/lib/interview/agents/jd-analyzer";
import { jdService } from "@/database/services/jd.service";
import { BusinessError } from "@/database/services/user.service";
import {
  extractTokenFromCookie,
  extractTokenFromHeader,
  verifyToken,
} from "@/lib/auth/utils";
import type { Prisma } from "@/generated/prisma/client";
import type { Resume } from "@/types/interview";

export async function POST(request: NextRequest) {
  try {
    // ① 解析请求：用户
    const token =
      extractTokenFromCookie(request) ||
      extractTokenFromHeader(request);
    if (!token) {
      return NextResponse.json({ error: "未登录" }, { status: 401 });
    }
    const payload = await verifyToken(token);
    if (!payload || !payload.sub) {
      return NextResponse.json({ error: "Token 无效或已过期" }, { status: 401 });
    }
    const userId = payload.sub;

    // ② 解析请求：body
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "请求体格式错误" }, { status: 400 });
    }

    const { jdContent, resume } = body as {
      jdContent?: string;
      resume?: Resume;
    };

    if (!jdContent || typeof jdContent !== "string") {
      return NextResponse.json({ error: "请提供 JD 内容" }, { status: 400 });
    }

    if (jdContent.trim().length < 20) {
      return NextResponse.json(
        { error: "JD 内容过短，请粘贴完整的岗位描述" },
        { status: 400 }
      );
    }

    // ③ 调 Agent 分析（resume 由客户端传入）
    const { jd, analysis } = await analyzeJD(jdContent, resume);

    // ④ 存数据库
    const record = await jdService.createJD(userId, {
      content: jdContent,
      company: jd.company,
      position: jd.position,
      analysis: analysis as unknown as Prisma.InputJsonValue,
    });

    // ⑤ 返回数据库记录
    return NextResponse.json({ jd: record, analysis }, { status: 201 });
  } catch (err) {
    if (err instanceof BusinessError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "JD 分析失败";
    console.error("[analyze-jd] Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
