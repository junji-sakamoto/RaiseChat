import { Global, Module } from "@nestjs/common";
import { PermissionsService } from "./permissions.service.js";

/** どのモジュールからも権限を確認できるようにする */
@Global()
@Module({ providers: [PermissionsService], exports: [PermissionsService] })
export class PermissionsModule {}
