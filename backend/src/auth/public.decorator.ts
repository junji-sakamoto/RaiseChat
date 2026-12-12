import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC = "isPublic";

/** ログインしていなくても使えるAPIに付ける。付けていないAPIは、すべてログインが必要 */
export const Public = () => SetMetadata(IS_PUBLIC, true);
