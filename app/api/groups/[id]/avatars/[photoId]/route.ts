import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { getDb } from "../../../../../../db";
import { groups } from "../../../../../../db/schema";
import { photoKey } from "../../../../../../lib/avatar-store";
import { storedPhoto } from "../../../../../../lib/avatars";
import { unavailable } from "../../../../../../lib/group-api";

type Context = { params: Promise<{ id: string; photoId: string }> };

export async function GET(_request: Request, context: Context) {
  const { id, photoId } = await context.params;
  const missing = () => new Response(null, { status: 404 });
  try {
    const [group] = await getDb()
      .select({ members: groups.members })
      .from(groups)
      .where(eq(groups.id, id))
      .limit(1);
    if (!group?.members.some((member) => storedPhoto(member.icon) === photoId)) return missing();
    if (!env.BUCKET) return unavailable();
    const file = await env.BUCKET.get(photoKey(id, photoId));
    if (!file) return missing();
    return new Response(file.body, {
      headers: {
        "Content-Type": "image/png",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return unavailable();
  }
}
