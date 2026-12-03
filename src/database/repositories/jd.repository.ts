/**
 * JdRepository —— JD 的数据管家
 *
 * 只做一件事：和数据库聊天（JD 的增删改查）
 * 不做业务判断，那是 Service 的事
 */

import { prisma } from "@/database/client";
import type { Prisma } from "@/generated/prisma/client";

export const jdRepository = {
  /**
   * 新建一条 JD 分析记录
   */
  async create(data: {
    userId: string;
    content: string;
    company?: string;
    position?: string;
    analysis?: Prisma.InputJsonValue;
  }) {
    return prisma.jobDescription.create({
      data: {
        userId: data.userId,
        content: data.content,
        company: data.company,
        position: data.position,
        analysis: data.analysis,
      },
    });
  },

  /**
   * 查询某个用户的全部 JD（按创建时间倒序）
   */
  async findByUserId(userId: string) {
    return prisma.jobDescription.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  },

  /**
   * 根据 ID 查询单条 JD
   */
  async findById(id: string) {
    return prisma.jobDescription.findUnique({
      where: { id },
    });
  },

  /**
   * 根据 ID 删除
   */
  async remove(id: string) {
    return prisma.jobDescription.delete({
      where: { id },
    });
  },
};
