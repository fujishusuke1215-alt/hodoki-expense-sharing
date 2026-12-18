import { createContext, useContext, useLayoutEffect, useRef } from "react";
import { iconSize, isPortrait, portraits, storedPhoto } from "../../lib/avatars";
import type { MemberDraft } from "../../lib/types";

export const IconGroup = createContext<string | null>(null);
const faces = Object.keys(portraits);

function UnsavedPhoto({ pixels }: { pixels: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const data = Uint8ClampedArray.from(atob(pixels), (c) => c.charCodeAt(0));
    ref.current?.getContext("2d")?.putImageData(new ImageData(data, iconSize, iconSize), 0, 0);
  }, [pixels]);
  return (
    <canvas
      aria-hidden="true"
      ref={ref}
      width={iconSize}
      height={iconSize}
      className="avatar portrait photo"
    />
  );
}

export function Avatar({ member: { name, icon }, index }: { member: MemberDraft; index: number }) {
  const group = useContext(IconGroup);
  if (isPortrait(icon)) {
    const i = faces.indexOf(icon);
    const col = i % 3;
    const row = Math.max(0, Math.floor(i / 3) - 1);
    return (
      <span
        aria-hidden="true"
        className={i < 3 ? "avatar portrait friends" : "avatar portrait more-friends"}
        data-portrait={icon}
        style={{ backgroundPosition: col * 50 + "% " + row * 50 + "%" }}
      />
    );
  }
  if (icon && "pixels" in icon) return <UnsavedPhoto pixels={icon.pixels} />;
  const photo = storedPhoto(icon);
  const initial = Array.from(name.trim())[0] || index + 1;
  return (
    <span
      aria-hidden="true"
      className={`avatar color-${index % 6}${photo ? " portrait photo" : ""}`}
    >
      {initial}
      {photo && group && (
        <span
          className="photo-image"
          style={{
            backgroundImage: `url("/api/groups/${encodeURIComponent(group)}/avatars/${encodeURIComponent(photo)}")`,
          }}
        />
      )}
    </span>
  );
}
