import { defineConfig } from "vitest/config";
import path from "node:path";

try {
  process.loadEnvFile(".env.local");
} catch {
  // CI では環境変数をそのまま使う
}

// vitest 本体を小文字のドライブ文字のパス（c:\…）で起動すると、vitest が二重に読み込まれて
// すべてのテストファイルが「reading 'config'」で落ちる。わかりにくい失敗の代わりに、直し方を表示して止める
// （npm test は scripts/vitest.mjs が大文字にそろえて起動するので、この状態にならない）
if (/^[a-z]:[\\/]/.test(process.argv[1] ?? "")) {
  throw new Error(
    "vitest が小文字のドライブ文字のパス（c:\\…）で起動されたため、このままではすべてのテストが失敗します。" +
      "npm test（監視するときは npm run test:watch）で実行してください。",
  );
}

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "server-only": path.resolve(import.meta.dirname, "tests/support/empty.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // 統合テストは同じテスト用DBを使うので並列実行しない
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    setupFiles: ["tests/support/setup.ts"],
    globalSetup: ["tests/support/global-setup.ts"],
  },
});
