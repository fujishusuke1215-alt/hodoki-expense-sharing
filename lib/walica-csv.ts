import { isDay, limits, parseYen, sameName } from "./forms.ts";

const columns = ["登録日", "品目名", "通貨", "金額", "払った人", "借りている人"];
export const exampleCsv = [
  columns.join(","),
  '2026/06/13,"海辺のランチ",JPY,6600,"はる","はる/そうた/みお"',
  '2026/06/13,"電車の切符",JPY,2400,"そうた","はる/そうた/みお"',
  '2026/06/13,"カフェ",JPY,1200,"みお","はる/みお"',
  "",
].join("\r\n");

export interface Payment {
  date: string;
  title: string;
  amount: number;
  payer: string;
  participants: string[];
}

function invalid(line: number, reason: string): never {
  throw new Error(line + "行目：" + reason);
}

// Quoted commas, escaped quotes and multi-line fields are data. Keep the
// physical line of each record so the error points back to the original file.
function* records(text: string) {
  const input = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  let cells: string[] = [];
  let field = "";
  let inQuotes = false;
  let closed = false;
  let start = 1;
  let line = 1;
  for (let i = 0; i <= input.length; i++) {
    const c = input[i] ?? "\n";
    if (inQuotes) {
      if (c === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
        closed = true;
      } else {
        if (c === "\n") line++;
        field += c;
      }
    } else if (c === "," || c === "\n") {
      if (cells.length >= columns.length)
        invalid(start, "列が多すぎます。カンマを含む欄は引用符で囲んでください。");
      if (c === "\n" && !cells.length && !closed && !field.trim()) {
        start = ++line;
        field = "";
        continue;
      }
      cells.push(field.trim());
      field = "";
      closed = false;
      if (c === "\n") {
        yield { line: start, cells };
        cells = [];
        start = ++line;
      }
    } else if (closed) {
      if (c !== " " && c !== "\t") invalid(start, "閉じ引用符の後に文字があります。");
    } else if (c === '"') {
      if (field) invalid(start, "引用符の位置を確認してください。");
      inQuotes = true;
    } else field += c;
  }
  if (inQuotes) invalid(start, "引用符が閉じていません。");
}

export function parseWalicaCsv(text: string): Payment[] {
  if (text.includes("\0")) throw new Error("CSVをUTF-8で保存し直してください。");
  const payments: Payment[] = [];
  const people: string[] = [];
  let order: number[] | undefined;
  for (const { line, cells } of records(text)) {
    if (!order) {
      order = columns.map((label) => cells.indexOf(label));
      if (order.includes(-1))
        invalid(line, "見出しが違います。「" + columns.join("、") + "」の6列が必要です。");
      continue;
    }
    if (cells.length !== columns.length) invalid(line, "6列すべてを入力してください。");
    if (payments.length >= limits.expenses)
      invalid(line, "立て替えは500件までです。ファイルを分けてください。");
    const [rawDate, title, currency, rawAmount, payer, borrowers] = order.map((i) => cells[i]);
    const parts = /^(\d{4})([/-])(\d{1,2})\2(\d{1,2})$/.exec(rawDate);
    if (!parts) invalid(line, "登録日を「2026/06/13」のように入力してください。");
    const date = [parts[1], parts[3].padStart(2, "0"), parts[4].padStart(2, "0")].join("-");
    if (!isDay(date)) invalid(line, "登録日が実在する日付か確認してください。");
    if (!title || title.length > limits.title)
      invalid(line, "品目名を1〜80文字で入力してください。");
    if (currency.toUpperCase() !== "JPY")
      invalid(line, "日本円（JPY）のみ取り込めます。外貨の自動換算は行いません。");
    const amount = parseYen(rawAmount);
    if (amount === null) invalid(line, "金額は1円から1億円までの整数で入力してください。");
    if (!payer || payer.includes("/")) invalid(line, "「払った人」は1人だけ指定してください。");
    const participants = borrowers.split("/", limits.members + 1).map((entry) => entry.trim());
    if (participants.some((n) => !n))
      invalid(line, "「借りている人」に負担する人を / で区切って指定してください。");
    if (participants.length > limits.members) invalid(line, "負担する人は30人までです。");
    if (new Set(participants).size !== participants.length)
      invalid(line, "「借りている人」に同じ人が複数回入っています。");
    for (const name of [payer, ...participants]) {
      if (name.length > limits.name || /[\r\n\t]/.test(name))
        invalid(line, "名前は改行やタブを含めず40文字以内にしてください。");
      if (people.includes(name)) continue;
      if (people.some((other) => sameName(other, name)))
        invalid(
          line,
          "大文字・小文字や全角・半角だけが違う名前があります。表記を確認してください。",
        );
      if (people.length >= limits.members) invalid(line, "メンバーは30人までです。");
      people.push(name);
    }
    payments.push({ date, title, amount, payer, participants });
  }
  if (!payments.length)
    throw new Error("立て替えがありません。見出しと明細が入ったCSVを選んでください。");
  return payments;
}

export async function readWalicaFile(file: File) {
  if (!/\.csv$/i.test(file.name)) throw new Error("拡張子が .csv のファイルを選んでください。");
  if (file.size > 1_000_000) throw new Error("CSVは1MBまでです。ファイルを分けてください。");
  const bytes = await file.arrayBuffer();
  for (const encoding of ["utf-8", "shift_jis"]) {
    let text: string;
    try {
      text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch {
      continue;
    }
    return parseWalicaCsv(text);
  }
  throw new Error("文字を読み取れません。UTF-8またはShift_JISで保存し直してください。");
}
