import { env } from "cloudflare:workers";
import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../../../../db";
import { groups } from "../../../../db/schema";
import { changeInput } from "../../../../lib/group-input";
import { notFound, readInput, reply, unavailable } from "../../../../lib/group-api";
import { keepsOwnPhotos, saveWithPhotos } from "../../../../lib/avatar-store";

export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ id: string }> };

async function findGroup(id: string) {
  const [group] = await getDb().select().from(groups).where(eq(groups.id, id)).limit(1);
  return group;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  try {
    const group = await findGroup(id);
    return group ? reply({ group, readAt: new Date().toISOString() }) : notFound();
  } catch {
    return unavailable();
  }
}

export async function PUT(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const input = await readInput(request, changeInput);
  if (input instanceof Response) return input;
  try {
    const [current] = await getDb()
      .select({ members: groups.members, version: groups.version })
      .from(groups)
      .where(eq(groups.id, id))
      .limit(1);
    if (!current) return notFound();
    if (current.version !== input.version) return reply({ group: await findGroup(id) }, 409);
    if (!keepsOwnPhotos(current.members, input.group.members))
      return reply({ error: "アイコンを確認できません。画像を選び直してください。" }, 400);
    const group = await saveWithPhotos(
      env.BUCKET,
      id,
      current.members,
      input.group.members,
      async (members) => {
        // Compare and increment in one statement. No stale read followed by an unconditional write.
        const [updated] = await getDb()
          .update(groups)
          .set({
            ...input.group,
            members,
            version: sql`${groups.version} + 1`,
            updatedAt: new Date().toISOString(),
          })
          .where(and(eq(groups.id, id), eq(groups.version, input.version)))
          .returning();
        return updated;
      },
    );
    if (group) return reply({ group });
    const latest = await findGroup(id);
    return latest
      ? reply(
          { error: "先に別の変更が保存されました。最新の内容を確認してください。", group: latest },
          409,
        )
      : notFound();
  } catch {
    return unavailable();
  }
}
