import { fileURLToPath } from "node:url";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ServeStaticModule } from "@nestjs/serve-static";
import { AuthModule } from "./auth/auth.module.js";
import { SessionGuard } from "./auth/session.guard.js";
import { SessionModule } from "./auth/session.module.js";
import { ApiErrorFilter } from "./common/api-error.filter.js";
import { OriginGuard } from "./common/origin.guard.js";
import { HealthController } from "./health/health.controller.js";
import { MeController } from "./me/me.controller.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { RealtimeModule } from "./realtime/realtime.module.js";

// 公開時だけ、ビルドした画面もここから配る。開発中の画面はViteが配る
const frontend =
  process.env.NODE_ENV === "production"
    ? [
        ServeStaticModule.forRoot({
          rootPath: fileURLToPath(
            new URL("../../frontend/dist", import.meta.url),
          ),
          // 存在しないAPIには、画面ではなく404を返す
          exclude: ["/api", "/api/{*path}"],
        }),
      ]
    : [];

@Module({
  imports: [
    PrismaModule,
    SessionModule,
    RealtimeModule,
    AuthModule,
    ...frontend,
  ],
  controllers: [HealthController, MeController],
  providers: [
    { provide: APP_FILTER, useClass: ApiErrorFilter },
    // 書いた順に動く: 送信元の確認 → ログインの確認
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
})
export class AppModule {}
