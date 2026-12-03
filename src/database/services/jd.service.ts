/**
 * JdService —— JD 的业务管家
 *
 * 负责：业务规则判断 + 协调 Repository
 * 不处理 HTTP 请求（那是 Controller 的事）
 */

import { jdRepository } from "@/database/repositories/jd.repository";
import { BusinessError } from "@/database/services/user.service";
import type { Prisma } from "@/generated/prisma/client";

export const jdService = {
  /**
   * 创建一条 JD 记录（AI 分析完成后调用）
   */
  async createJD(
    userId: string,
    data: {
      content: string;
      company?: string;
      position?: string;
      analysis?: Prisma.InputJsonValue;
    }
  ) {
    const content = data.content?.trim();
    if (!content) {
      throw new BusinessError("JD 内容不能为空");
    }

    return jdRepository.create({
      ...data,
      userId,
      content,
    });
  },

  /**
   * 获取当前用户的 JD 列表
   */
  async getJDs(userId: string) {
    return jdRepository.findByUserId(userId);
  },

  /**
   * 删除 JD
   * 业务规则：只能删自己的
   */
  async deleteJD(id: string, userId: string) {
    const jd = await jdRepository.findById(id);

    if (!jd || jd.userId !== userId) {
      throw new BusinessError("JD 不存在或无权访问");
    }

    return jdRepository.remove(id);
  },
};
