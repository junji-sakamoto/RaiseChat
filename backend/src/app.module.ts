import { fileURLToPath } from "node:url";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ServeStaticModule } from "@nestjs/serve-static";
import { AttachmentsModule } from "./attachments/attachments.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { SessionGuard } from "./auth/session.guard.js";
import { SessionModule } from "./auth/session.module.js";
import { ChannelsModule } from "./channels/channels.module.js";
import { ApiErrorFilter } from "./common/api-error.filter.js";
import { OriginGuard } from "./common/origin.guard.js";
import { HealthController } from "./health/health.controller.js";
import { ProfileModule } from "./me/profile.module.js";
import { MessagesModule } from "./messages/messages.module.js";
import { PermissionsModule } from "./permissions/permissions.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";
import { RealtimeModule } from "./realtime/realtime.module.js";
import { RedisModule } from "./redis/redis.module.js";
import { StorageModule } from "./storage/storage.module.js";
import { WorkspacesModule } from "./workspaces/workspaces.module.js";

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
          serveStaticOptions: {
            // assetsの中は、内容が変わるとファイル名も変わるため、ブラウザに長く覚えさせる。
            // index.html などは、標準の設定のまま毎回新しいものがないか確かめさせる
            setHeaders: (response, path) => {
              if (/[\\/]assets[\\/][^\\/]+$/.test(path)) {
                response.set(
                  "Cache-Control",
                  "public, max-age=31536000, immutable",
                );
              }
            },
          },
        }),
      ]
    : [];

@Module({
  imports: [
    PrismaModule,
    RedisModule,
    StorageModule,
    PermissionsModule,
    SessionModule,
    RealtimeModule,
    AuthModule,
    WorkspacesModule,
    ChannelsModule,
    MessagesModule,
    AttachmentsModule,
    ProfileModule,
    ...frontend,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: ApiErrorFilter },
    // 書いた順に動く: 送信元の確認 → ログインの確認
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
})
export class AppModule {}
