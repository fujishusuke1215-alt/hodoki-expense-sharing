"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  CircleAlert,
  History,
  Home,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Share2,
  Users,
} from "lucide-react";
import { calculateLedger } from "../lib/splits";
import type { ExpenseGroup } from "../lib/types";
import { Conflict, loadGroup, remember, saveGroup, Uncertain } from "../lib/groups-client";
import { FormError, Header, People, homePath } from "../components/hodoki/common";
import { Expenses, PeopleList, Repayments } from "../components/hodoki/Lists";
import { CsvExportDialog } from "../components/hodoki/CsvExport";
import { GroupTools } from "../components/hodoki/GroupTools";
import { IconGroup } from "../components/hodoki/Avatar";
import { Settlement } from "../components/hodoki/Settlement";
import EditorDialog from "../components/hodoki/EditorDialog";
import type { Editor } from "../components/hodoki/editor";

type Source = { id: string; sample?: never } | { sample: ExpenseGroup; id?: never };
type Tab = "expenses" | "members" | "repayments";
type Panel = Editor | { kind: "export" };

export default function GroupExperience({ id, sample }: Source) {
  const [initial, setInitial] = useState<ExpenseGroup | undefined>(sample);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!id) return;
    let active = true;
    loadGroup(id)
      .then((book) => {
        if (!active) return;
        remember(book);
        setInitial(book);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [id]);
  if (!initial)
    return (
      <>
        <Header>
          <a className="nav-text" href={homePath}>
            <Home />
            ホーム
          </a>
        </Header>
        <main className="load-state wrap" id="main">
          {error ? (
            <>
              <CircleAlert />
              <h1>グループを開けませんでした</h1>
              <p role="alert">{error}</p>
              <button
                className="btn primary"
                type="button"
                onClick={() => window.location.reload()}
              >
                読み直す
              </button>
            </>
          ) : (
            <p role="status">グループを開いています…</p>
          )}
        </main>
      </>
    );
  return (
    <IconGroup value={initial.id}>
      <Book initial={initial} demo={!!sample} />
    </IconGroup>
  );
}

function Book({ initial, demo }: { initial: ExpenseGroup; demo: boolean }) {
  const [group, setGroup] = useState(initial);
  const ledger = useMemo(() => calculateLedger(group), [group]);
  const [tab, setTab] = useState<Tab>("expenses");
  const [filter, setFilter] = useState("all");
  const [editor, setEditor] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState<ExpenseGroup | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const [searchKey, setSearchKey] = useState(0);

  useEffect(() => {
    if (!notice) return;
    const handle = window.setTimeout(() => setNotice(""), 3200);
    return () => window.clearTimeout(handle);
  }, [notice]);

  function open(next: Panel) {
    if (lock.current) return;
    setEditor(next);
    setNotice("");
    setError("");
  }

  function accept(next: ExpenseGroup) {
    setGroup(next);
    if (!demo) remember(next);
    if (filter !== "all" && filter !== "none" && !next.activities.some((a) => a.id === filter))
      setFilter("all");
    if (!next.activities.length) setFilter("all");
  }

  function close() {
    if (lock.current) return;
    if (conflict) {
      accept(conflict);
      setConflict(null);
      setNotice("最新の内容を表示しました");
    }
    setEditor(null);
    setError("");
  }

  function reset() {
    accept(initial);
    setEditor(null);
    setTab("expenses");
    setFilter("all");
    setSearchKey((k) => k + 1);
    setNotice("サンプルを元に戻しました");
  }

  async function save(next: ExpenseGroup, message: string) {
    if (lock.current || conflict) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const saved = demo ? { ...next, version: group.version + 1 } : await saveGroup(next);
      accept(saved);
      if (editor?.kind === "activity" && !editor.item) setFilter(saved.activities.at(-1)!.id);
      if (editor?.kind === "import") {
        setTab("expenses");
        setFilter(saved.activities.at(-1)!.id);
        setSearchKey((k) => k + 1);
      }
      if (editor?.kind === "expense") {
        const id = editor.item?.id ?? saved.expenses.at(-1)!.id;
        const outing = saved.expenses.find((e) => e.id === id)?.eventId;
        if (outing && !group.activities.some((a) => a.id === outing)) setFilter(outing);
        else if (filter !== "all" && filter !== (outing ?? "none")) setFilter("all");
        setTab("expenses");
      }
      if (editor?.kind === "expense" || editor?.kind === "activity") setSearchKey((k) => k + 1);
      setEditor(null);
      setNotice(message);
    } catch (e) {
      if (e instanceof Conflict) {
        setConflict(e.latest);
        setError("先にほかの変更が保存されました。今回の内容は上書きせずに止めました。");
      } else if (e instanceof Uncertain) {
        setError(e.message);
        // Retry only with the version the user actually edited. Even if the
        // response was lost after a commit, the same version cannot win twice.
        const latest = await loadGroup(group.id).catch(() => null);
        if (latest && latest.version !== group.version) setConflict(latest);
      } else setError(e instanceof Error ? e.message : "変更を保存できませんでした。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    if (lock.current || demo) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const latest = await loadGroup(group.id);
      accept(latest);
      setNotice(latest.version === group.version ? "変更はありません" : "最新の内容を表示しました");
    } catch (e) {
      setError(e instanceof Error ? e.message : "更新できませんでした。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const add = () =>
    open({ kind: "expense", activityId: group.activities.find((a) => a.id === filter)?.id });
  const addButton = (
    <div className="add-dock">
      <button className="btn primary add-main" type="button" disabled={busy} onClick={add}>
        <Plus />
        {group.activities.some((a) => a.id === filter)
          ? "この日の立て替えを追加"
          : "立て替えを追加"}
      </button>
    </div>
  );
  const tabs = [
    { id: "expenses", label: "立て替え", icon: ReceiptText },
    { id: "members", label: "メンバー", icon: Users },
    { id: "repayments", label: "精算履歴", icon: History },
  ] as const;
  return (
    <div className="book">
      <Header>
        <a className="nav-text home-link" href={homePath} aria-label="ホーム">
          <ChevronLeft />
          <span>ホーム</span>
        </a>
        {!demo && (
          <>
            <button
              type="button"
              className="nav-text"
              onClick={refresh}
              disabled={busy}
              aria-label={busy && !editor ? "更新中" : "更新"}
            >
              <RefreshCw />
              <span>{busy && !editor ? "更新中" : "更新"}</span>
            </button>
            <button
              type="button"
              className="btn primary small share"
              aria-label="共有"
              onClick={() => open({ kind: "share" })}
              disabled={busy}
            >
              <Share2 />
              <span>共有</span>
            </button>
          </>
        )}
        <GroupTools
          disabled={busy}
          onImport={demo ? undefined : () => open({ kind: "import" })}
          onExport={() => open({ kind: "export" })}
        />
      </Header>
      <main className="wrap book-main" id="main">
        <div className="group-title">
          <div>
            <h1>{group.title}</h1>
            <button
              type="button"
              className="icon-btn"
              aria-label="グループ名を変更"
              onClick={() => open({ kind: "title" })}
            >
              <Pencil />
            </button>
          </div>
          <div className="group-members">
            <People members={group.members} />
            {demo && (
              <div className="demo-strip">
                <b>サンプル</b>
                <span>変更はこの画面だけに反映されます。</span>
                <button type="button" className="link-btn" onClick={() => open({ kind: "reset" })}>
                  <RotateCcw />
                  元に戻す
                </button>
              </div>
            )}
          </div>
        </div>
        {!editor && <FormError message={error} />}
        <Settlement group={group} ledger={ledger} open={open} />
        <section className="records" aria-label="記録とメンバー">
          <div className="record-header">
            <div className="tab-buttons" role="group" aria-label="表示内容">
              {tabs.map(({ id, label, icon: Icon }) => (
                <button type="button" key={id} onClick={() => setTab(id)} aria-pressed={tab === id}>
                  <Icon />
                  {label}
                  <span>{group[id].length}</span>
                </button>
              ))}
            </div>
            {tab !== "expenses" && addButton}
          </div>
          <div className="record-body">
            {tab === "expenses" && (
              <Expenses
                key={searchKey}
                group={group}
                open={open}
                filter={filter}
                setFilter={setFilter}
                addButton={addButton}
              />
            )}
            {tab === "members" && <PeopleList group={group} ledger={ledger} open={open} />}
            {tab === "repayments" && <Repayments group={group} open={open} />}
          </div>
        </section>
      </main>
      <footer className="wrap foot">
        {demo ? (
          <>
            <p>サンプルは再読み込みで元に戻ります。</p>
            <a className="link-btn" href={homePath + "?new=1"}>
              <Plus />
              自分のグループを作る
            </a>
          </>
        ) : (
          <>
            <p>リンクを知っている人は誰でも閲覧・編集できます。</p>
            <button type="button" className="link-btn" onClick={() => open({ kind: "share" })}>
              <Share2 />
              共有リンクを確認
            </button>
          </>
        )}
      </footer>
      {notice && (
        <div className="toast" role="status">
          <Check />
          {notice}
        </div>
      )}
      {editor?.kind === "export" ? (
        <CsvExportDialog
          group={group}
          initialFilter={tab === "expenses" ? filter : "all"}
          demo={demo}
          onClose={close}
          onRefresh={(latest) => {
            accept(latest);
            setNotice("最新の内容を表示しました");
          }}
        />
      ) : (
        editor && (
          <EditorDialog
            editor={editor}
            group={group}
            onClose={close}
            onSave={save}
            busy={busy}
            onReset={reset}
            error={error}
            conflict={conflict}
          />
        )
      )}
    </div>
  );
}
