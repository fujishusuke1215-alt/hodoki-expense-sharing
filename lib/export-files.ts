import { zipSync } from "fflate";
import { reportRows, type ExportPlan, type Report } from "./export-ledger.ts";
import { formatYen } from "./splits.ts";

const encoder = new TextEncoder();
const bom = "\uFEFF";
const crlf = "\r\n";

export type ExportStamp = { at: string; demo: boolean };
export type DownloadKind = Report | "zip";

function inJapan(instant: string) {
  return new Date(Date.parse(instant) + 9 * 3_600_000).toISOString().slice(0, 23).replace("T", " ");
}

// Quoting a spreadsheet formula does not make it plain text. Protect only
// text values: in particular a negative balance is still a numeric cell.
function cell(value: string | number) {
  if (typeof value === "number") return String(value);
  const text = value.replaceAll("\0", "�").replace(/\r\n?|\n/g, crlf);
  const formula =
    /^[\s\p{Cf}\p{Cc}]*[=+\-@]/u.test(text.normalize("NFKC")) || /^[\t\r\n]/.test(text);
  return '"' + (formula ? "'" : "") + text.replaceAll('"', '""') + '"';
}

async function metadata({ group, scope }: ExportPlan, stamp: ExportStamp) {
  // The group ID grants edit access. A stable reference works across renames
  // without including the bearer link or its ID in a shared file.
  const reference = stamp.demo
    ? "サンプル"
    : "H-" + (await sha256(encoder.encode("Hodoki-book-v1:" + group.id))).slice(0, 20);
  return {
    グループ名: group.title,
    グループ照合番号: reference,
    出力範囲: scope,
    台帳の版: group.version,
    "グループ作成日時（日本時間）": group.createdAt ? inJapan(group.createdAt) : "",
    "グループ更新日時（日本時間）": group.updatedAt ? inJapan(group.updatedAt) : "",
    "出力基準日時（日本時間）": inJapan(stamp.at),
    出力元: stamp.demo ? "Hodoki サンプル（端末）" : "Hodoki 共有グループ",
  };
}

type Metadata = Awaited<ReturnType<typeof metadata>>;

function csvBytes(plan: ExportPlan, report: Report, meta: Metadata) {
  const suffix = [Object.keys(meta), Object.values(meta)].map(
    (cells) => "," + cells.map(cell).join(",") + crlf,
  );
  const lines = [bom];
  for (const row of reportRows(plan, report)) {
    lines.push(row.map(cell).join(",") + suffix[lines.length === 1 ? 0 : 1]);
  }
  return encoder.encode(lines.join(""));
}

async function sha256(data: Uint8Array<ArrayBuffer>) {
  const bytes = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function guide(plan: ExportPlan, stamp: ExportStamp, meta: Metadata) {
  const { ledger, group, expenses, files } = plan;
  const description = [
    "Hodoki 立て替えの記録",
    ...Object.entries(meta).map(
      ([name, value]) => name + "　" + String(value).replace(/[\r\n\t]/g, " "),
    ),
    "",
    "立て替え　" + expenses.length + "件　" + formatYen(plan.total),
    ...(ledger
      ? [
          "記録済みの精算　" +
            group.repayments.length +
            "件　" +
            formatYen(ledger.balances.reduce((sum, b) => sum + b.sent, 0)),
          "未精算　" + formatYen(ledger.outstanding),
        ]
      : ["精算はグループ全体の記録のため、日程別の出力には含みません。"]),
    "",
    ...files.map((file) => file.file + "　" + file.count + "行（見出しを除く）"),
    "",
    "立て替え明細は支払い1件につき1行です。支払日は日程の代表日と異なる場合があります。",
    "WalicaのCSVから取り込んだ明細では、元の登録日を支払日の初期値にしています。",
    "各人の負担額が空欄なら対象外です。0円は対象に含まれ、配分結果が0円です。",
    "負担内訳は明細IDごとに全員の行があります。負担額には端数加算を含みます。均等割りは対象人数で割ります。",
    "負担内訳の負担額を明細ID別に合計すると、その明細の立て替え額と一致します。",
    ...(ledger
      ? [
          "精算履歴は返したと入力された記録です。精算案は計算上の提案で、精算履歴には含めません。",
          "残高 ＝ 立て替え合計 − 負担合計 ＋ 返した額 − 受け取った額。正なら受け取る側、負なら返す側です。",
        ]
      : []),
    "CSVから取り込んだ品目は名称にかかわらず立て替えとして扱います。",
    "グループ名を変更しても、同じ共有グループの照合番号は変わりません。台帳の版は保存のたびに進みます。",
    "日時は日本時間です。出力基準日時は" +
      (stamp.demo ? "サンプルを出力した端末の時刻です。" : "サーバーが台帳を読み取った時刻です。"),
    "文字列が数式として解釈されるおそれがあるときは、先頭にアポストロフィを付けています。",
    "出力時点の記録です。送金の事実、本人確認、変更前の内容や入力者を証明するものではありません。",
    "SHA256SUMS.txt には各ファイルの照合値を収録しています。ZIP全体の照合値はダウンロード画面から別に保管できます。",
  ];
  return encoder.encode(bom + description.join(crlf) + crlf);
}

async function archive(plan: ExportPlan, stamp: ExportStamp, meta: Metadata) {
  const files: Record<string, Uint8Array<ArrayBuffer>> = {
    "00_記録の見方.txt": guide(plan, stamp, meta),
  };
  for (const file of plan.files) files[file.file] = csvBytes(plan, file.id, meta);
  const sums = await Promise.all(
    Object.entries(files).map(async ([name, bytes]) => (await sha256(bytes)) + "  " + name),
  );
  files["SHA256SUMS.txt"] = encoder.encode(sums.join("\n") + "\n");
  return zipSync(files, { level: 1 });
}

function cleanTitle(title: string) {
  const safe = title.replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, "_");
  return Array.from(safe).slice(0, 20).join("").trim();
}

export async function buildDownload(plan: ExportPlan, kind: DownloadKind, stamp: ExportStamp) {
  if (plan.empty) throw new Error("出力する記録がありません。");
  const report = plan.files.find((f) => f.id === kind);
  if (kind !== "zip" && !report) throw new Error("この日程では出力できません。");
  const meta = await metadata(plan, stamp);
  const data = kind === "zip" ? await archive(plan, stamp, meta) : csvBytes(plan, kind, meta);
  const timestamp = inJapan(stamp.at).slice(0, 19).replaceAll(/[-:]/g, "").replace(" ", "-");
  const name =
    [
      stamp.demo ? "Hodoki_サンプル" : "Hodoki",
      cleanTitle(plan.group.title),
      plan.ledger ? "全日程" : cleanTitle(plan.scope),
      report?.name ?? "記録一式",
      "v" + plan.group.version,
      timestamp,
    ].join("_") + (kind === "zip" ? ".zip" : ".csv");
  return {
    name,
    data,
    checksum: await sha256(data),
    type: kind === "zip" ? "application/zip" : "text/csv;charset=utf-8",
  };
}
