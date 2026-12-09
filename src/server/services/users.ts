import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "../db/client";
import { nameKeySql, users, type UserRow } from "../db/schema";
import { deleteUserSessions } from "../auth/session";
import { generateHandle, randomId } from "../auth/tokens";
import { HttpError, notFound } from "../http/respond";
import { deleteObject, mediaUrl, putObject } from "../storage";
import { processAvatar } from "../images";
import { DELETED_USER_NAME, displayNameSchema } from "@/lib/validation";
import type { Me, PublicUser } from "@/lib/types";

export function toPublicUser(u: UserRow): PublicUser {
  return {
    id: u.id,
    handle: u.handle,
    displayName: u.displayName,
    avatarUrl: mediaUrl(u.avatarKey),
    bio: u.bio,
    role: u.role,
    createdAt: u.createdAt.toISOString(),
  };
}

export function toMe(u: UserRow): Me {
  return { ...toPublicUser(u), isTestUser: u.isTestUser };
}

const NAME_TAKEN = "このユーザー名はすでに使われています";
/** ほかの人が使っているユーザー名（入力欄の下にも表示する） */
const nameTaken = () => new HttpError(409, "name_taken", NAME_TAKEN, { fields: { displayName: NAME_TAKEN } });

/** DB の一意制約に引っかかったとき、その制約（インデックス）の名前を返す。ほかのエラーなら null */
function uniqueViolation(e: unknown): string | null {
  const err = (e instanceof Error && e.cause ? e.cause : e) as { code?: string; constraint_name?: string } | null;
  return err?.code === "23505" ? (err.constraint_name ?? "") : null;
}

/** ユーザーIDを重複しないように割り振る */
async function uniqueHandle(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const handle = generateHandle();
    const hit = await db.query.users.findFirst({ where: eq(users.handle, handle), columns: { id: true } });
    if (!hit) return handle;
  }
  throw new Error("ユーザーIDの割り当てに失敗しました");
}

/** そのユーザー名（全角・半角や大文字・小文字のゆれを含めて同じ名前）の、削除されていないアカウント */
export async function findActiveUserByName(displayName: string): Promise<UserRow | null> {
  const user = await db.query.users.findFirst({
    where: and(eq(users.nameKey, nameKeySql(sql`${displayName}::text`)), eq(users.status, "active")),
  });
  return user ?? null;
}

/** アカウントを作る。ユーザー名がほかの人と重なっていれば 409 */
export async function createUser(input: {
  displayName: string;
  role?: "user" | "admin";
  isTestUser?: boolean;
}): Promise<UserRow> {
  if (await findActiveUserByName(input.displayName)) throw nameTaken();
  const handle = await uniqueHandle();
  try {
    const [row] = await db
      .insert(users)
      .values({
        displayName: input.displayName,
        handle,
        role: input.role ?? "user",
        isTestUser: input.isTestUser ?? false,
      })
      .returning();
    return row;
  } catch (e) {
    // ほぼ同時に、同じ名前で登録されたとき
    if (uniqueViolation(e) === "users_name_key_idx") throw nameTaken();
    throw e;
  }
}

/** ログインする（パスワードはなく、ユーザー名だけでアカウントを見つける） */
export async function loginByName(displayName: string): Promise<UserRow> {
  const user = await findActiveUserByName(displayName);
  if (!user) {
    const message = "このユーザー名のアカウントはありません";
    throw new HttpError(401, "unauthorized", message, { fields: { displayName: message } });
  }
  return user;
}

export async function getUserById(id: string): Promise<UserRow | null> {
  return (await db.query.users.findFirst({ where: eq(users.id, id) })) ?? null;
}

export async function getActiveUserByHandle(handle: string): Promise<UserRow> {
  const user = await db.query.users.findFirst({
    where: and(eq(users.handle, handle.toLowerCase()), eq(users.status, "active")),
  });
  if (!user) throw notFound("ユーザーが見つかりませんでした");
  return user;
}

/** ユーザー名・自己紹介を変える。ユーザー名がほかの人と重なっていれば 409 */
export async function updateProfile(userId: string, patch: { displayName?: string; bio?: string }): Promise<UserRow> {
  const values: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (patch.displayName !== undefined) {
    const other = await findActiveUserByName(patch.displayName);
    if (other && other.id !== userId) throw nameTaken();
    values.displayName = patch.displayName;
  }
  if (patch.bio !== undefined) values.bio = patch.bio;
  let row: UserRow | undefined;
  try {
    [row] = await db.update(users).set(values).where(eq(users.id, userId)).returning();
  } catch (e) {
    if (uniqueViolation(e) === "users_name_key_idx") throw nameTaken();
    throw e;
  }
  if (!row) throw notFound();
  return row;
}

export async function setAvatar(userId: string, image: Buffer): Promise<UserRow> {
  const user = await getUserById(userId);
  if (!user) throw notFound();
  const webp = await processAvatar(image);
  const key = `avatars/${userId}/${randomId(16)}.webp`;
  await putObject(key, webp, "image/webp");
  const [row] = await db
    .update(users)
    .set({ avatarKey: key, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  await deleteObject(user.avatarKey);
  return row;
}

/** アプリに同梱した写真をアイコンにする（デバッグのテスト用ユーザー。保存先にはアップロードしない） */
export async function setBundledAvatar(userId: string, key: string): Promise<UserRow> {
  const user = await getUserById(userId);
  if (!user) throw notFound();
  const [row] = await db
    .update(users)
    .set({ avatarKey: key, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  await deleteObject(user.avatarKey);
  return row;
}

export async function removeAvatar(userId: string): Promise<UserRow> {
  const user = await getUserById(userId);
  if (!user) throw notFound();
  const [row] = await db
    .update(users)
    .set({ avatarKey: null, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  await deleteObject(user.avatarKey);
  return row;
}

/**
 * アカウントを削除する（退会・管理者による削除の共通処理）。
 * 個人情報を消し、ログインできなくする（元のユーザー名は、ほかの人が使えるようになる）。
 * 投稿などは各機能側で非表示扱いにする。
 */
export async function deleteAccount(userId: string): Promise<void> {
  const user = await getUserById(userId);
  if (!user || user.status === "deleted") return;
  await db
    .update(users)
    .set({
      status: "deleted",
      deletedAt: new Date(),
      displayName: DELETED_USER_NAME,
      bio: "",
      avatarKey: null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
  await deleteObject(user.avatarKey);
  await deleteUserSessions(userId);
}

export type AdminSetup =
  | { status: "created" | "exists"; user: UserRow }
  | { status: "unset" }
  | { status: "invalid"; message: string }
  | { status: "taken"; name: string };

/**
 * 初期管理者を用意する（npm run seed）。環境変数 ADMIN_NAME のユーザー名で、管理者のアカウントを作る。
 * その名前のアカウントがすでにあって管理者でなければ、ほかの人のアカウントかもしれないので、管理者にはしない。
 */
export async function ensureAdminFromEnv(): Promise<AdminSetup> {
  const raw = process.env.ADMIN_NAME;
  if (!raw?.trim()) return { status: "unset" };
  const parsed = displayNameSchema.safeParse(raw);
  if (!parsed.success) return { status: "invalid", message: parsed.error.issues[0]?.message ?? "使えない名前です" };
  const name = parsed.data;
  const existing = await findActiveUserByName(name);
  if (existing) return existing.role === "admin" ? { status: "exists", user: existing } : { status: "taken", name };
  return { status: "created", user: await createUser({ displayName: name, role: "admin" }) };
}

export async function countActiveUsers(excludeTest = false): Promise<number> {
  const where = excludeTest
    ? and(eq(users.status, "active"), eq(users.isTestUser, false))
    : and(eq(users.status, "active"), ne(users.handle, ""));
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(where);
  return row?.n ?? 0;
}
