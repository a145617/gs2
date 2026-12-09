export {};

// 初期データを投入する（何度実行しても安全）: npm run seed
//  - お題の候補（毎朝5時に、この中から自動で選ばれる）
//  - 初期管理者（ADMIN_NAME のユーザー名で作る）
try {
  process.loadEnvFile(".env.local");
} catch {
  // 本番では環境変数をそのまま使う
}

const { ensureAdminFromEnv } = await import("../src/server/services/users");
const { seedThemePool } = await import("../src/server/services/themes");
const { closeDb } = await import("../src/server/db/client");

try {
  const added = await seedThemePool();
  console.log(`[seed] お題の候補を ${added} 件追加しました`);
  const admin = await ensureAdminFromEnv();
  switch (admin.status) {
    case "created":
    case "exists":
      console.log(
        `[seed] 管理者アカウント: ${admin.user.displayName}（@${admin.user.handle}）${admin.status === "created" ? "を作成しました" : ""}`,
      );
      break;
    case "unset":
      console.log("[seed] ADMIN_NAME が未設定のため、管理者は作成しませんでした");
      break;
    case "invalid":
      console.warn(`[seed] ADMIN_NAME をユーザー名として使えません: ${admin.message}`);
      break;
    case "taken":
      console.warn(
        `[seed] ユーザー名「${admin.name}」は管理者でないアカウントが使っているため、管理者を作成しませんでした。` +
          "ADMIN_NAME をほかの名前にするか、管理画面からそのアカウントを管理者にしてください",
      );
      break;
  }
} finally {
  await closeDb();
}
