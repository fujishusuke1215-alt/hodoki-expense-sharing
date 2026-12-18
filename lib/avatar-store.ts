import { encode } from "fast-png";
import { iconSize, storedPhoto } from "./avatars.ts";
import type { Member } from "./types";

type Bucket = Pick<R2Bucket, "put" | "delete">;
export const photoKey = (groupId: string, photoId: string) => "avatars/" + groupId + "/" + photoId;

// A client can retain its own photo, replace it with pixels, or clear it.
// It cannot reattach an old key or copy a reference from another group/member.
export function keepsOwnPhotos(before: Member[], after: Member[]) {
  return after.every((member) => {
    const photo = storedPhoto(member.icon);
    return !photo || before.some((old) => old.id === member.id && storedPhoto(old.icon) === photo);
  });
}

async function discard(bucket: Bucket | undefined, keys: string[]) {
  if (!bucket || !keys.length) return;
  try {
    await bucket.delete(keys);
  } catch {
    // Reads require a current DB reference. A cleanup failure must not cause
    // the client to repeat a successful update.
    console.warn("Could not clean up unused member icons.");
  }
}

export async function saveWithPhotos<T>(
  bucket: Bucket | undefined,
  groupId: string,
  before: Member[],
  incoming: Member[],
  write: (members: Member[]) => Promise<T | undefined>,
) {
  const uploads: { key: string; pixels: string }[] = [];
  const next = incoming.map((member) => {
    const icon = member.icon;
    if (!icon || typeof icon === "string" || !("pixels" in icon)) return member;
    const photoId = crypto.randomUUID();
    uploads.push({ key: photoKey(groupId, photoId), pixels: icon.pixels });
    return { ...member, icon: { photoId } };
  });
  // Only encode fixed-size pixels validated by the group API. No user file,
  // URL, metadata or user-supplied MIME type is stored or served.
  const created = uploads.map(({ key }) => key);
  if (uploads.length) {
    if (!bucket) throw new Error("Icon storage unavailable");
    const writes = await Promise.allSettled(
      uploads.map(async ({ key, pixels }) => {
        const data = Uint8Array.from(atob(pixels), (c) => c.charCodeAt(0));
        const png = encode(
          { width: iconSize, height: iconSize, channels: 4, data },
          { zlib: { level: 1 } },
        );
        await bucket.put(key, png, { httpMetadata: { contentType: "image/png" } });
      }),
    );
    if (writes.some((result) => result.status === "rejected")) {
      await discard(bucket, created);
      throw new Error("Icon upload failed");
    }
  }
  // Unique keys per attempt keep racing writes isolated. If D1 throws, the
  // commit may have succeeded, so only discard on a *confirmed* lost race.
  const result = await write(next);
  if (!result) {
    await discard(bucket, created);
  } else {
    const live = new Set(next.map((m) => storedPhoto(m.icon)));
    const unused = before.flatMap((m) => {
      const old = storedPhoto(m.icon);
      return old && !live.has(old) ? [photoKey(groupId, old)] : [];
    });
    await discard(bucket, unused);
  }
  return result;
}
