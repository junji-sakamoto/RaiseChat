import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { StorageClient } from "@supabase/storage-js";
import type { Response } from "express";
import { parseEnv } from "../common/env.js";

const BACKEND_DIR = fileURLToPath(new URL("../../", import.meta.url));
// Supabaseのバケット(ファイルの入れ物)の名前。非公開で作る(docs/09-deploy.md)
const BUCKET = "files";
// 期限つきURLの有効な時間。権限を確かめた直後に使うだけなので短くする
const SIGNED_URL_SECONDS = 60;
// serve() が付ける見出し。エラーを返すときは外す
const SERVE_HEADERS = [
  "Content-Type",
  "Content-Disposition",
  "Content-Security-Policy",
  "Cache-Control",
];

/**
 * ファイル本体の保存先。PC内とSupabaseを、環境変数 FILE_STORAGE で切り替える。
 * 保存場所の名前(key)はアプリが作ったものだけを渡す。利用者の入力をそのまま使わない。
 */
export abstract class StorageService {
  abstract save(key: string, data: Buffer, mimeType: string): Promise<void>;
  /** 権限を確かめた後に呼ぶ。ファイルを返すか、期限つきURLへ移動させる */
  abstract send(key: string, response: Response): Promise<void>;
  protected abstract removeAll(keys: string[]): Promise<void>;

  /**
   * 権限を確かめた後で、利用者が置いたファイルを表示させる。
   * スクリプトを動かさない見出しを付ける。失敗したときは見出しを外して、エラーの返事に任せる
   */
  async serve(
    key: string,
    response: Response,
    file: { mimeType: string; fileName: string },
  ): Promise<void> {
    // 全体に付けている画面用のCSP。失敗したときは、ファイル用の sandbox からこれに戻す
    const pageCsp = response.get("Content-Security-Policy");
    response.set({
      "Content-Type": file.mimeType,
      // ダウンロードさせずにその場で表示する。保存するときは元の名前を使う
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      // 万一中身がページとして開かれても、スクリプトを動かさない
      "Content-Security-Policy": "sandbox",
      // 本人のブラウザにだけ、短い間覚えさせる。キックの後も長く見え続けないようにする
      "Cache-Control": "private, max-age=60",
    });
    try {
      await this.send(key, response);
    } catch (error) {
      if (!response.headersSent) {
        for (const name of SERVE_HEADERS) response.removeHeader(name);
        if (pageCsp) response.set("Content-Security-Policy", pageCsp);
      }
      throw error;
    }
  }

  /**
   * 削除する。失敗してもログに残すだけで、処理は止めない。
   * データベースの行はすでに消えているため、残ったファイルは誰も開けない。
   */
  async remove(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    try {
      await this.removeAll(keys);
    } catch (error) {
      console.error(`ファイル${keys.length}件を削除できませんでした`, error);
    }
  }
}

/** PC内のフォルダに保存する。開発中とテスト用 */
export class LocalStorage extends StorageService {
  private readonly root: string;

  constructor(dir: string) {
    super();
    this.root = isAbsolute(dir) ? dir : join(BACKEND_DIR, dir);
  }

  /** 保存フォルダの外を指していないかを確かめる */
  private path(key: string): string {
    const path = resolve(this.root, key);
    const inside = relative(this.root, path);
    if (inside.startsWith("..") || isAbsolute(inside)) {
      throw new Error("保存フォルダの外は使えません");
    }
    return path;
  }

  async save(key: string, data: Buffer): Promise<void> {
    const path = this.path(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data, { flag: "wx" });
  }

  send(key: string, response: Response): Promise<void> {
    // sendFile は、動画の早送りに使う部分的な読み込み(Range)にも対応している
    return new Promise((done, fail) => {
      response.sendFile(this.path(key), { cacheControl: false }, (error) =>
        error ? fail(error) : done(),
      );
    });
  }

  protected async removeAll(keys: string[]): Promise<void> {
    await Promise.all(keys.map((key) => rm(this.path(key), { force: true })));
  }
}

/** Supabase Storageの非公開バケットに保存する。公開先で使う */
export class SupabaseStorage extends StorageService {
  private readonly bucket;

  constructor(url: string, secretKey: string) {
    super();
    const client = new StorageClient(new URL("storage/v1", url).href, {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
    });
    this.bucket = client.from(BUCKET);
  }

  async save(key: string, data: Buffer, mimeType: string): Promise<void> {
    const { error } = await this.bucket.upload(key, data, {
      contentType: mimeType,
      upsert: false,
    });
    if (error) throw error;
  }

  async send(key: string, response: Response): Promise<void> {
    const { data, error } = await this.bucket.createSignedUrl(
      key,
      SIGNED_URL_SECONDS,
    );
    if (error) throw error;
    // 移動先のURLは期限つきなので、移動の指示そのものも覚えさせない
    response.set("Cache-Control", "no-store").redirect(302, data.signedUrl);
  }

  protected async removeAll(keys: string[]): Promise<void> {
    const { error } = await this.bucket.remove(keys);
    if (error) throw error;
  }
}

/** 環境変数から、使う保存先を選ぶ */
export function createStorage(
  source: Record<string, string | undefined>,
): StorageService {
  const env = parseEnv(source);
  if (env.FILE_STORAGE === "supabase") {
    // 必要な値があることは parseEnv で確かめている
    return new SupabaseStorage(env.SUPABASE_URL!, env.SUPABASE_SECRET_KEY!);
  }
  return new LocalStorage(env.UPLOAD_DIR);
}
