// vitest を起動する。npm test / npm run test:watch から呼ばれ、引数はそのまま vitest に渡す。
// Windows で vitest 本体を小文字のドライブ文字のパス（c:\…）で起動すると、vitest の中身が
// 「c:\…」と「C:\…」の2つのパスで二重に読み込まれ、すべてのテストファイルが最初の describe で
// 「Cannot read properties of undefined (reading 'config')」になり「テストがない」と表示される。
// npm は今いるフォルダのパスから vitest を探すので、VS Code のターミナル（c:\ で開くことが多い）で起きやすい。
// ドライブ文字を大文字にそろえたパスで vitest を起動し直す。
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..").replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const cli = path.join(root, "node_modules", "vitest", "vitest.mjs");
const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { cwd: root, stdio: "inherit" });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
