import { fileURLToPath } from "node:url";

/** テスト用の添付ファイルの置き場所。開発用(backend/uploads)とは分ける */
export const TEST_UPLOAD_DIR = fileURLToPath(
  new URL("../../uploads/test", import.meta.url),
);
