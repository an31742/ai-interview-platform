/**
 * DELETE /api/jds/:id — 删除 JD
 *
 * Controller 三步骨架：
 *   ① 解析请求（Token + 路径参数）
 *   ② 调 Service（权限检查 + 删除）
 *   ③ 返回响应
 */

import { NextRequest, NextResponse } from "next/server";
import { jdService } from "@/database/services/jd.service";
import { BusinessError } from "@/database/services/user.service";
import {
  extractTokenFromCookie,
  extractTokenFromHeader,
  verifyToken,
} from "@/lib/auth/utils";

async function getUserId(request: NextRequest): Promise<string | null> {
  const token =
    extractTokenFromCookie(request) ||
    extractTokenFromHeader(request);
  if (!token) return null;

  const payload = await verifyToken(token);
  if (!payload || !payload.sub) return null;

  return payload.sub;
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // ① 解析请求
    const userId = await getUserId(request);
    if (!userId) {
      return NextResponse.json({ error: "未登录" }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "JD ID 不能为空" }, { status: 400 });
    }

    // ② 调 Service（内部会检查是不是当前用户的）
    const deleted = await jdService.deleteJD(id, userId);

    // ③ 返回响应
    return NextResponse.json({ success: true, id: deleted.id });
  } catch (err) {
    if (err instanceof BusinessError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "删除 JD 失败";
    console.error("[jd delete] Error:", message);
    return NextResponse.json({ error: "服务器内部错误" }, { status: 500 });
  }
}
