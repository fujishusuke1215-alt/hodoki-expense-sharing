import type { ZodType, ZodTypeDef } from "zod";

export function reply(data: unknown, status = 200) {
  return Response.json(data, { status });
}

export const notFound = () =>
  reply({ error: "グループが見つかりません。共有リンクを確認してください。" }, 404);
export const unavailable = () =>
  reply(
    { error: "保存先に接続できませんでした。最新の内容を確認してから、もう一度お試しください。" },
    503,
  );

// Leave headroom for D1's per-row limit. Bound streamed bodies too.
const maxBytes = 1_700_000;
const tooLarge = () =>
  reply({ error: "記録の容量が上限を超えました。新しいグループに分けてください。" }, 413);
const malformed = () =>
  reply(
    { error: "入力内容を確認してください。金額、日付、メンバーと負担割合を見直してください。" },
    400,
  );

export async function readInput<T>(
  request: Request,
  schema: ZodType<T, ZodTypeDef, unknown>,
): Promise<T | Response> {
  const json =
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";
  const unsupported = () => reply({ error: "JSON形式で送信してください。" }, 415);
  if (!request.body) return json ? malformed() : unsupported();
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0,
    body = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      // Drain any remainder without buffering it. Ending the response while
      // the client is still writing may break its next keep-alive request.
      if (json && bytes <= maxBytes) body += decoder.decode(value, { stream: true });
    }
    if (bytes > maxBytes) return tooLarge();
    if (!json) return unsupported();
    const result = schema.safeParse(JSON.parse(body + decoder.decode()));
    return result.success ? result.data : malformed();
  } catch {
    return malformed();
  } finally {
    reader.releaseLock();
  }
}
