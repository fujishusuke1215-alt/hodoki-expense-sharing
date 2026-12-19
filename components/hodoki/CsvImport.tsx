import { useRef, useState, type FormEvent } from "react";
import { CalendarDays, ChevronDown, FileDown, FileSpreadsheet, FileUp, Link2 } from "lucide-react";
import { limits } from "../../lib/forms";
import { createImportedGroup, remember } from "../../lib/groups-client";
import { defaultImportName, prepareImport, type ImportPreview } from "../../lib/import-ledger";
import { formatYen } from "../../lib/splits";
import { readWalicaFile } from "../../lib/walica-csv";
import { Actions, Dialog, FormError, PaymentPair, Person } from "./common";
import type { SaveForm } from "./editor";

function Preview({ preview, append }: { preview: ImportPreview; append: boolean }) {
  const { group, ledger, rows, newMembers, repeated } = preview;
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <section className="import-plan">
        <h3>{append ? "取り込み後の精算" : "これからの精算"}</h3>
        {ledger.settlements.length ? (
          <ul>
            {ledger.settlements.map(({ from, to, amount }) => (
              <li key={from.id + ":" + to.id}>
                <PaymentPair from={from} to={to} members={group.members} />
                <strong>{formatYen(amount)}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p>返すお金はありません。</p>
        )}
        <p className="hint">
          {append && "今ある記録も含めた金額です。"}
          端数はCSV全体で配分します。移行元の精算額と見比べてください。
        </p>
      </section>
      <details
        className="import-members"
        open={group.members.length <= 6 || (append && newMembers.length > 0)}
      >
        <summary>
          メンバー {group.members.length}人
          {append && newMembers.length > 0 && "（追加 " + newMembers.length + "人）"}
          <ChevronDown aria-hidden="true" />
        </summary>
        <ul>
          {group.members.map((m) => (
            <li key={m.id}>
              <Person member={m} members={group.members} />
              {append && newMembers.some((n) => n.id === m.id) && <small>追加</small>}
            </li>
          ))}
        </ul>
        <p className="hint">アイコンは取り込んだ後に「メンバー」の鉛筆から変更できます。</p>
      </details>
      <details className="import-lines" onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary>
          取り込む明細を確認（{rows.length}件）
          <ChevronDown aria-hidden="true" />
        </summary>
        {expanded && (
          <ul tabIndex={0} aria-label="取り込む明細">
            {rows.map((row, i) => (
              <li key={i}>
                <span>{row.title}</span>
                <b>{formatYen(row.amount)}</b>
                <small>
                  {row.date}　{row.payer}が立て替え
                </small>
                <small>負担する人　{row.participants.join("・")}</small>
              </li>
            ))}
          </ul>
        )}
      </details>
      {repeated > 0 && (
        <label className="import-confirm">
          <input type="checkbox" required />
          同じ内容の行が{repeated}件あります。重複分もそれぞれ1件として取り込みます。
        </label>
      )}
      {append && (
        <label className="import-confirm">
          <input type="checkbox" required />
          <span>
            同じ名前の人を既存のメンバーとして取り込みます。名前と明細を確認しました。
            {newMembers.length > 0 &&
              "過去の負担額はそのままです。今後の割り勘には新しいメンバーも加わります。"}
          </span>
        </label>
      )}
    </>
  );
}

type FormProps = Pick<SaveForm, "busy" | "onClose" | "onSave"> &
  Partial<Pick<SaveForm, "group">> & {
    initialTitle?: string;
    saveError?: { id: string; message: string };
  };

export function CsvImportForm({
  group,
  initialTitle,
  busy,
  onClose,
  onSave,
  saveError,
}: FormProps) {
  const [title, setTitle] = useState(group?.title ?? initialTitle ?? "");
  const [activity, setActivity] = useState(defaultImportName);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const readId = useRef(0);

  async function choose(files: FileList | null) {
    if (!files?.length || busy) return;
    const generation = ++readId.current;
    setPreview(null);
    setError("");
    setReading(true);
    try {
      if (files.length !== 1) throw new Error("CSVは1ファイルずつ選んでください。");
      const rows = await readWalicaFile(files[0]);
      if (generation !== readId.current) return;
      setPreview(prepareImport(rows, group));
    } catch (e) {
      if (generation === readId.current)
        setError(e instanceof Error ? e.message : "CSVを読み取れませんでした。");
    } finally {
      if (generation === readId.current) setReading(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy || reading || !preview) return;
    if (!title.trim() || !activity.trim())
      return setError("グループ名と日程の名前を入力してください。");
    if (
      group?.activities.some((a) => a.title === activity.trim() && a.date === preview.activity.date)
    )
      return setError("同じ日付・名前の日程があります。日程の名前を変更してください。");
    setError("");
    const activities = preview.group.activities.map((item) =>
      item.id === preview.activity.id ? { ...item, title: activity.trim() } : item,
    );
    onSave(
      { ...preview.group, title: title.trim(), activities },
      preview.rows.length + "件を取り込みました",
    );
  }

  return (
    <form onSubmit={save} className="csv-import">
      <div className="form-body" inert={busy}>
        {group && (
          <p>
            「<b>{group.title}</b>」に、新しい日程として追加します。
          </p>
        )}
        {!preview && (
          <div className="import-intro">
            <p>Walicaのグループで「CSVでダウンロード」を押し、保存したファイルを選んでください。</p>
            <p className="hint">
              この端末で内容を確認してから取り込めます。元のグループは変わりません。
            </p>
          </div>
        )}
        <input
          type="file"
          ref={picker}
          hidden
          aria-label="WalicaのCSVファイル"
          accept=".csv,text/csv"
          onChange={(e) => {
            void choose(e.currentTarget.files);
            e.currentTarget.value = "";
          }}
        />
        {!preview ? (
          <button
            type="button"
            data-initial
            className={"csv-drop" + (dragging ? " dragging" : "")}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void choose(e.dataTransfer.files);
            }}
            onClick={() => picker.current?.click()}
          >
            <FileUp aria-hidden="true" />
            {reading ? "確認中…" : "CSVファイルを選ぶ"}
            <small>日本円・1MBまで・最大500件</small>
          </button>
        ) : (
          <div className="import-summary" role="status">
            <div>
              <FileSpreadsheet />
              立て替え {preview.rows.length}件{" "}
              <button type="button" className="link-btn" onClick={() => picker.current?.click()}>
                選び直す
              </button>
            </div>
            <strong>{formatYen(preview.total)}</strong>
            <p>
              <CalendarDays />
              {preview.first}
              {preview.first !== preview.activity.date && " 〜 " + preview.activity.date}
            </p>
          </div>
        )}
        {error && (
          <div
            ref={(node) => {
              node?.scrollIntoView({ block: "center" });
            }}
          >
            <FormError message={error} />
          </div>
        )}
        {!preview ? (
          <div className="import-intro">
            <p className="hint">
              「借りている人」に書かれた人だけで均等に分けます。ファイルにない人は後から追加できます。
            </p>
            <a className="link-btn" href="/api/groups/import" download="hodoki-example.csv">
              <FileDown />
              記入例のCSVをダウンロード
            </a>
          </div>
        ) : (
          <>
            {!group && (
              <label className="field">
                グループ名
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="例：いつもの仲間"
                  required
                  maxLength={limits.title}
                />
              </label>
            )}
            <label className="field">
              日程の名前
              <input
                value={activity}
                onChange={(e) => {
                  setActivity(e.target.value);
                  setError("");
                }}
                required
                maxLength={limits.title}
              />
            </label>
            <p className="hint import-dates">
              1つの日程にまとめます。日程には最新の登録日を使い、各明細には元の日付を残します。
            </p>
            <Preview key={preview.activity.id} preview={preview} append={!!group} />
            <p className="notice">
              <Link2 />
              共有リンクを知る人は全員、名前や明細を閲覧・編集できます。
            </p>
            {saveError?.id === preview.group.id && (
              <div
                ref={(node) => {
                  node?.scrollIntoView({ block: "center" });
                }}
              >
                <FormError message={saveError.message} />
              </div>
            )}
          </>
        )}
      </div>
      {preview && (
        <Actions
          busy={busy}
          onClose={onClose}
          disabled={reading || !title.trim() || !activity.trim()}
        >
          {group ? preview.rows.length + "件を追加" : "取り込んで作成"}
        </Actions>
      )}
    </form>
  );
}

export function ImportDialog({
  onClose,
  initialTitle,
}: {
  onClose: () => void;
  initialTitle?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ id: string; message: string }>();
  const lock = useRef(false);
  async function create(group: ImportPreview["group"]) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const saved = await createImportedGroup(group);
      remember(saved);
      window.location.href = new URL("/g/" + saved.id, window.location.origin).href;
    } catch (e) {
      lock.current = false;
      setBusy(false);
      setError({
        id: group.id,
        message: e instanceof Error ? e.message : "グループを作れませんでした。",
      });
    }
  }
  return (
    <Dialog title="CSVからグループを作る" busy={busy} onClose={onClose} wide>
      <CsvImportForm
        initialTitle={initialTitle}
        busy={busy}
        onClose={onClose}
        onSave={create}
        saveError={error}
      />
    </Dialog>
  );
}
