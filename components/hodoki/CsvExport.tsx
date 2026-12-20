import { useMemo, useRef, useState } from "react";
import {
  Download,
  FileArchive,
  FileSpreadsheet,
  ReceiptText,
  Users,
  History,
  HandCoins,
  ListChecks,
  CircleCheck,
  RefreshCw,
} from "lucide-react";
import { exportPlan } from "../../lib/export-ledger";
import type { DownloadKind } from "../../lib/export-files";
import { loadSnapshot, NotFound, Uncertain } from "../../lib/groups-client";
import { formatYen } from "../../lib/splits";
import type { ExpenseGroup } from "../../lib/types";
import { ActivitySelect, CopyButton, Dialog, FormError } from "./common";

const icons = {
  expenses: ReceiptText,
  shares: Users,
  repayments: History,
  balances: ListChecks,
  suggestions: HandCoins,
};

type Props = {
  group: ExpenseGroup;
  demo: boolean;
  initialFilter: string;
  onRefresh: (next: ExpenseGroup) => void;
};

export function CsvExportButton({ disabled, ...props }: Props & { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn small outline csv-open"
        onClick={() => setOpen(true)}
        disabled={disabled}
        aria-haspopup="dialog"
      >
        <Download />
        CSV出力
      </button>
      {open && <ExportDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function downloadFile({
  data,
  type,
  name,
}: {
  data: Uint8Array<ArrayBuffer>;
  type: string;
  name: string;
}) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Some browsers start consuming the object URL after the click returns.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

function ExportDialog({
  group,
  initialFilter,
  demo,
  onRefresh,
  onClose,
}: Props & { onClose: () => void }) {
  const [filter, setFilter] = useState(initialFilter);
  const plan = useMemo(() => exportPlan(group, filter), [group, filter]);
  const [busy, setBusy] = useState<DownloadKind | null>(null);
  const lock = useRef(false);
  const [latest, setLatest] = useState<ExpenseGroup | null>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{ name: string; checksum: string } | null>(null);

  async function save(kind: DownloadKind) {
    if (lock.current || latest || plan.empty) return;
    lock.current = true;
    setBusy(kind);
    setError("");
    setReceipt(null);
    try {
      // Never merge a visible selection with another revision of the ledger.
      const snapshot = demo
        ? { group, readAt: new Date().toISOString() }
        : await loadSnapshot(group.id);
      if (snapshot.group.id !== group.id || !snapshot.readAt)
        throw new Uncertain("台帳を確認できませんでした。画面を更新してください。");
      if (snapshot.group.version !== group.version) {
        setLatest(snapshot.group);
        return;
      }
      const { buildDownload } = await import("../../lib/export-files");
      const file = await buildDownload(exportPlan(snapshot.group, filter), kind, {
        at: snapshot.readAt,
        demo,
      });
      downloadFile(file);
      setReceipt({ name: file.name, checksum: file.checksum });
    } catch (e) {
      setError(
        e instanceof Uncertain || e instanceof NotFound
          ? e.message
          : "ファイルを作れませんでした。画面を更新してからもう一度お試しください。",
      );
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  return (
    <Dialog title="CSV出力" wide busy={!!busy} onClose={onClose}>
      <div className="export-sheet">
        <div className="form-body">
          <div className="export-total">
            <div>
              <h3>
                {demo && "サンプル・"}
                {group.title}
              </h3>
              <span>第{group.version}版</span>
            </div>
            <p>
              <span>立て替え {plan.expenses.length}件</span>
              <strong>{formatYen(plan.total)}</strong>
            </p>
          </div>
          <div inert={!!busy || !!latest}>
            {group.activities.length > 0 && (
              <label className="field">
                出力する日程
                <ActivitySelect
                  label="出力する日程"
                  value={filter}
                  activities={group.activities}
                  onChange={(id) => {
                    setFilter(id);
                    setError("");
                    setReceipt(null);
                  }}
                />
              </label>
            )}
            <p className="hint">
              {plan.ledger
                ? "一覧の検索に関係なく、すべての記録を出力します。"
                : "選んだ日程の立て替えをすべて出力します。精算履歴や収支も含めるには「すべての日程」を選んでください。"}
            </p>
          </div>
          {plan.empty ? (
            <p className="notice" role="status">
              <FileSpreadsheet />
              {plan.ledger
                ? "まだ立て替えや精算の記録がありません。"
                : "この日程には立て替えがありません。"}
            </p>
          ) : (
            <ul className="export-files" aria-label="CSVを個別にダウンロード">
              {plan.files.map(({ id, name, count, detail }) => {
                const Icon = icons[id];
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => save(id)}
                      disabled={!!busy || !!latest}
                      aria-label={name + "のCSVをダウンロード"}
                      aria-describedby={"desc-" + id}
                    >
                      <Icon aria-hidden="true" />
                      <span id={"desc-" + id}>
                        <b>{name}</b>
                        <small>
                          {count ? count.toLocaleString("ja-JP") + "行" : "0行・見出しのみ"}
                        </small>
                        <span>{detail}</span>
                      </span>
                      <span className="csv-save">
                        {busy === id ? "作成中" : "CSV"}
                        <Download aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="hint">
            名前やメモが含まれます。入力された記録の控えとして、領収書や送金明細と一緒に保管してください。
          </p>
        </div>
        {!plan.empty && (
          <div className="actions export-actions">
            {latest ? (
              <>
                <p role="alert">
                  別の端末で記録が更新されたため、出力を止めました。最新の内容を確認してからもう一度出力してください。
                </p>
                <button
                  className="btn primary"
                  type="button"
                  onClick={() => {
                    onRefresh(latest);
                    onClose();
                  }}
                >
                  <RefreshCw />
                  最新の内容を表示
                </button>
              </>
            ) : (
              <>
                <FormError message={error} />
                {receipt && (
                  <div className="export-result">
                    <p role="status">
                      <CircleCheck />
                      ダウンロードを開始しました
                    </p>
                    <details>
                      <summary>ファイル名と照合値を確認</summary>
                      <p>{receipt.name}</p>
                      <p>SHA-256</p>
                      <code>{receipt.checksum}</code>
                      <CopyButton text={receipt.checksum} cl="link-btn">
                        照合値をコピー
                      </CopyButton>
                      <p>
                        別に控えると、後で同じファイルか照合できます。送金の事実や入力者を証明するものではありません。
                      </p>
                    </details>
                  </div>
                )}
                <button
                  type="button"
                  className="btn primary"
                  disabled={!!busy}
                  onClick={() => save("zip")}
                >
                  <FileArchive />
                  {busy === "zip"
                    ? "作成中…"
                    : plan.files.length + "種類のCSVをまとめて保存（ZIP）"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
