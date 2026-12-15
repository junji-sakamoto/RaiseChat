import { Global, Module } from "@nestjs/common";
import { createStorage, StorageService } from "./storage.service.js";

/** どのモジュールからもファイルの保存先を使えるようにする */
@Global()
@Module({
  providers: [
    { provide: StorageService, useFactory: () => createStorage(process.env) },
  ],
  exports: [StorageService],
})
export class StorageModule {}
