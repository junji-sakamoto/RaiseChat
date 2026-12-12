import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { databaseConnection } from "../../src/common/database-connection.js";

const REMOTE = "postgresql://user:p%40ss@db.example.com:5432/app";
const dir = mkdtempSync(join(tmpdir(), "raisechat-ca-"));
const caFile = join(dir, "ca.crt");
writeFileSync(caFile, "test-ca");
afterAll(() => rmSync(dir, { recursive: true }));

describe("databaseConnection", () => {
  it("PCの中のデータベースには、証明書なしでつなげる", () => {
    const url = "postgresql://user:pass@127.0.0.1:5432/app";
    expect(databaseConnection({ DATABASE_URL: url })).toEqual({
      app: { connectionString: url },
      migrationUrl: url,
    });
  });

  it("PCの外のデータベースには、証明書がなければつながない", () => {
    for (const url of [REMOTE, `${REMOTE}?sslmode=require`]) {
      const connect = () => databaseConnection({ DATABASE_URL: url });
      expect(connect).toThrow(/DATABASE_CA_FILE/);
      expect(connect).not.toThrow(/p%40ss/);
    }
  });

  it("証明書があれば、アプリもマイグレーションも相手を確かめてつなぐ", () => {
    const { app, migrationUrl } = databaseConnection({
      DATABASE_URL: REMOTE,
      DATABASE_CA_FILE: caFile,
    });
    expect(app).toEqual({
      connectionString: REMOTE,
      ssl: { ca: "test-ca", rejectUnauthorized: true },
    });
    const params = new URL(migrationUrl).searchParams;
    expect(Object.fromEntries(params)).toEqual({
      sslmode: "require",
      sslaccept: "strict",
      sslcert: caFile,
    });
  });

  it("URLに確認を弱める指定があっても、使わない", () => {
    const { app, migrationUrl } = databaseConnection({
      DATABASE_URL: `${REMOTE}?sslmode=no-verify&sslaccept=accept_invalid_certs&schema=public`,
      DATABASE_CA_FILE: caFile,
    });
    expect(app.connectionString).toBe(`${REMOTE}?schema=public`);
    expect(new URL(migrationUrl).searchParams.get("sslaccept")).toBe("strict");
  });

  it("証明書のファイルがなければ、つながずに止める", () => {
    expect(() =>
      databaseConnection({
        DATABASE_URL: REMOTE,
        DATABASE_CA_FILE: join(dir, "missing.crt"),
      }),
    ).toThrow(/ENOENT/);
  });
});
