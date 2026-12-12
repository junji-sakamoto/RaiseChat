import { Global, Module } from "@nestjs/common";
import { RedisService } from "./redis.service.js";

/** どのモジュールからもRedisを使えるようにする */
@Global()
@Module({ providers: [RedisService], exports: [RedisService] })
export class RedisModule {}
