import { Controller, Get, Res } from "@nestjs/common";
import type { Response } from "express";
import { Public } from "../auth/public.decorator.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { RedisService } from "../redis/redis.service.js";

@Controller("health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** データベースとRedisにつながるかを返す。Redisがなくても動くため、正常かどうかには含めない */
  @Public()
  @Get()
  async check(@Res({ passthrough: true }) response: Response) {
    const redis = await this.redis.status();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: "ok", database: "ok", redis };
    } catch (error) {
      // 接続先などが漏れないよう、詳細はサーバーのログだけに出す
      console.error("データベースに接続できません", error);
      response.status(503);
      return { status: "error", database: "unavailable", redis };
    }
  }
}
