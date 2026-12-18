import { Check, ImagePlus, Pencil } from "lucide-react";
import { useContext, useRef, useState } from "react";
import { isPortrait, portraits, type IconChoice } from "../../lib/avatars";
import type { MemberDraft } from "../../lib/types";
import { Dialog, FormError } from "./common";
import { Avatar, IconGroup } from "./Avatar";
import PhotoCrop, { readPhoto } from "./PhotoCrop";

type Props = {
  member: MemberDraft;
  index: number;
  onChange: (icon?: IconChoice) => void;
};

function IconPicker({ member, index, onChange, close }: Props & { close: () => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<HTMLImageElement>();
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const sample = useContext(IconGroup) === "demo";
  async function selectFile(file: File) {
    setError("");
    setReading(true);
    try {
      setImage(await readPhoto(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "画像を読み込めませんでした。");
    } finally {
      setReading(false);
    }
  }
  return (
    <Dialog title={image ? "画像の位置を調整" : "アイコンを選ぶ"} onClose={close}>
      {image ? (
        <PhotoCrop
          image={image}
          back={() => setImage(undefined)}
          choose={(pixels) => onChange({ pixels })}
        />
      ) : (
        <div className="form-body icon-picker">
          <div>
            <input
              hidden
              type="file"
              aria-label="アイコン用の画像"
              accept="image/jpeg,image/png,image/webp"
              ref={fileInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void selectFile(file);
              }}
            />
            <button
              type="button"
              className="btn outline"
              disabled={reading}
              onClick={() => fileInput.current?.click()}
            >
              <ImagePlus />
              {reading ? "画像を読み込んでいます…" : "端末から画像を選ぶ"}
            </button>
            <p className="hint">
              JPEG・PNG・WebP（10MB・5,000万画素まで）。
              {sample
                ? "サンプルで選んだ画像はこの画面だけで使用します。"
                : "保存したアイコンは共有リンクを知る人全員に見えます。共有してよい画像を選んでください。"}
            </p>
            <FormError message={error} />
          </div>
          <div>
            <h3>イラストから選ぶ</h3>
            <div className="face-grid">
              {Object.keys(portraits)
                .filter(isPortrait)
                .map((icon) => (
                  <button
                    key={icon}
                    type="button"
                    aria-label={portraits[icon]}
                    title={portraits[icon]}
                    aria-pressed={icon === member.icon}
                    onClick={() => onChange(icon)}
                  >
                    <Avatar member={{ name: "", icon }} index={index} />
                    {member.icon === icon && <Check />}
                  </button>
                ))}
            </div>
          </div>
          <button
            type="button"
            className="btn ghost initials"
            aria-pressed={!member.icon}
            onClick={() => onChange(undefined)}
          >
            <Avatar member={{ name: member.name }} index={index} />
            頭文字を使う
            {!member.icon && <Check />}
          </button>
        </div>
      )}
    </Dialog>
  );
}

export default function MemberIcon({ member, index, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const current = isPortrait(member.icon)
    ? portraits[member.icon]
    : member.icon
      ? "選んだ画像"
      : "頭文字";
  return (
    <>
      <button
        type="button"
        className="icon-trigger"
        title="アイコンを選ぶ"
        aria-haspopup="dialog"
        aria-label={`${index + 1}人目のアイコンを選ぶ（現在は${current}）`}
        onClick={() => setOpen(true)}
      >
        <Avatar member={member} index={index} />
        <Pencil />
      </button>
      {open && (
        <IconPicker
          member={member}
          index={index}
          close={() => setOpen(false)}
          onChange={(icon) => {
            onChange(icon);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
