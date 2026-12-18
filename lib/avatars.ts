// Keep saved choices stable even when the illustrations are rearranged.
export const portraits = {
  bob: "オレンジの服とボブヘア",
  waves: "緑のシャツとウェーブヘア",
  ponytail: "しま模様の服とポニーテール",
  glasses: "青いシャツと黒縁メガネ",
  bun: "ピンクの服とお団子ヘア",
  hoodie: "黄色のパーカー",
  round: "白い服と丸メガネ",
  cap: "赤いキャップ",
  short: "緑の服とショートヘア",
  beard: "グレーの髪とひげ",
  headband: "黄色いヘアバンド",
  beanie: "緑のニット帽",
};

export type Portrait = keyof typeof portraits;
export const isPortrait = (value: unknown): value is Portrait =>
  typeof value === "string" && Object.hasOwn(portraits, value);

export const iconSize = 96;
// Only the crop is transferred. RGBA at this size has no base64 padding.
export const pixelLength = (iconSize * iconSize * 4 * 4) / 3;
export type IconChoice = Portrait | { pixels: string } | { photoId: string };

export function storedPhoto(icon?: IconChoice) {
  return icon && typeof icon === "object" && "photoId" in icon ? icon.photoId : undefined;
}
