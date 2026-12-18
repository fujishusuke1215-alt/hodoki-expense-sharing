import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../../../../db";
import { groups } from "../../../../db/schema";
import { changeInput } from "../../../../lib/group-input";
import { notFound, readInput, reply, unavailable } from "../../../../lib/group-api";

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
    return group ? reply({ group }) : notFound();
  } catch {
    return unavailable();
  }
}

export async function PUT(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const input = await readInput(request, changeInput);
  if (input instanceof Response) return input;
  try {
    // Compare and increment in one statement. No stale read followed by an unconditional write.
    const [group] = await getDb()
      .update(groups)
      .set({
        ...input.group,
        version: sql`${groups.version} + 1`,
        updatedAt: new Date().toISOString(),
      })
      .where(and(eq(groups.id, id), eq(groups.version, input.version)))
      .returning();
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
