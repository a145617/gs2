// デバッグ用の写真（assets/demo-photos）の縮小版を、先に作っておく: npm run demo-media
// Render の無料インスタンスは CPU が 0.1 しかなく、ダミー投稿などを開くたびに縮小すると遅いため、
// ビルドのとき（npm run render-build）に DEMO_MEDIA_DIR へ作る。DEMO_MEDIA_DIR が無ければ何もしない
// （アプリは、作っていない縮小版をその場で作って返す）。
import os from "node:os";
import path from "node:path";
import { prerenderDemoMedia } from "../src/server/debug/demo-media";

const dir = process.env.DEMO_MEDIA_DIR;
if (!dir) {
  console.log("[demo-media] DEMO_MEDIA_DIR が設定されていないので、縮小版は作りません");
} else {
  const started = Date.now();
  const count = await prerenderDemoMedia(path.resolve(dir), { concurrency: os.availableParallelism() });
  console.log(`[demo-media] 縮小版を ${count} 枚、${dir} に作りました（${Math.round((Date.now() - started) / 1000)} 秒）`);
}
