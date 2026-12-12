import { Module } from "@nestjs/common";
import { SessionService } from "./session.service.js";

/** ログイン状態の確認。APIとリアルタイム配信の両方で使うため、AuthModuleと分けている */
@Module({ providers: [SessionService], exports: [SessionService] })
export class SessionModule {}
