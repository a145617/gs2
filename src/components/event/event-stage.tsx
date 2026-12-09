import Link from "next/link";
import { ColorTile } from "./event-parts";
import type { PostDTO } from "@/lib/types";

/** 写真を表示する縦横比（極端な縦長・横長は少し抑える） */
function ratioOf(w: number, h: number) {
  return Math.min(1.9, Math.max(0.56, w / h));
}

/** モザイクアートの投稿の写真と、どの絵のどの色の1マスかの説明 */
export function EventStage({ post, src }: { post: PostDTO & { image: NonNullable<PostDTO["image"]>; event: NonNullable<PostDTO["event"]> }; src: string }) {
  const { image, event } = post;
  return (
    <figure className="flex flex-col gap-2.5" data-testid="event-stage">
      <div className="relative overflow-hidden bg-mat" style={{ aspectRatio: String(ratioOf(image.width, image.height)) }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 同一オリジンで配信する画像 */}
        <img
          src={src}
          alt={post.title}
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          style={{ background: `url(${post.placeholder}) center/cover` }}
        />
      </div>
      <figcaption className="flex items-center gap-2 px-1.5 text-xs leading-snug text-ink-2">
        <ColorTile hex={event.colorHex} width={18} />
        <span>
          モザイクアート
          <Link href={`/events/${event.id}`} className="font-bold text-accent">
            「{event.title}」
          </Link>
          の「{event.colorName}」の1マス
        </span>
      </figcaption>
    </figure>
  );
}
