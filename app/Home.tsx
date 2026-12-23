"use client";

import {
  ArrowRight,
  CircleHelp,
  FileInput,
  Coffee,
  History,
  MapPin,
  Plus,
  ReceiptText,
  TrainFront,
  Utensils,
  X,
  CirclePlay,
  BookOpen,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { Header, Dialog, Person, Help, CopyButton } from "../components/hodoki/common";
import CreateGroup from "../components/hodoki/CreateGroup";
import { ImportDialog } from "../components/hodoki/CsvImport";
import { ToolsMenu } from "../components/hodoki/GroupTools";
import { forget, recentGroups } from "../lib/groups-client";
import { calculateLedger, formatYen } from "../lib/splits";
import { exampleTrip } from "../lib/sample";

function Example() {
  const [two, setTwo] = useState(true);
  const group = exampleTrip(two);
  const ledger = calculateLedger(group);
  const icons = [Utensils, TrainFront, Coffee];
  return (
    <section className="example" aria-labelledby="example-title">
      <div className="wrap">
        <div className="example-heading">
          <div>
            <span className="section-label">
              <MapPin />
              割り勘の例
            </span>
            <h2 id="example-title">3人で鎌倉へ行ったら？</h2>
          </div>
          <div className="toggle-line">
            <span>カフェ代を分ける人</span>
            <div className="switcher" role="group" aria-label="カフェ代を分ける人">
              <button type="button" onClick={() => setTwo(false)} aria-pressed={!two}>
                全員
              </button>
              <button type="button" onClick={() => setTwo(true)} aria-pressed={two}>
                はる・みおだけ
              </button>
            </div>
          </div>
        </div>
        <div className="ticket">
          <div className="ticket-half">
            <h3>
              <ReceiptText />
              立て替えたお金 <b>{formatYen(ledger.total)}</b>
            </h3>
            {group.expenses.map((item, i) => {
              const Icon = icons[i];
              return (
                <div key={item.id} className="bill-line">
                  <span className="activity-icon">
                    <Icon />
                  </span>
                  <span>
                    {item.title}
                    <small>{group.members[i].name}が立て替え</small>
                  </span>
                  <b>{formatYen(item.amount)}</b>
                </div>
              );
            })}
          </div>
          <div className="ticket-half" aria-live="polite" aria-atomic="true">
            <h3>
              <Wallet />
              返す人と受け取る人
            </h3>
            {ledger.settlements.map((s) => (
              <div className="transfer-line" key={s.from.id}>
                <Person member={s.from} members={group.members} />
                <ArrowRight className="direction" aria-hidden="true" />
                <span className="sr-only">から</span>
                <Person member={s.to} members={group.members} />
                <span className="sr-only">に</span>
                <b>{formatYen(s.amount)}</b>
              </div>
            ))}
            <p className="hint">
              {two
                ? "カフェに行かなかったそうたは、ランチと電車代だけを負担します。"
                : "3人の負担は1人3,400円。立て替えた分を引いて精算します。"}
            </p>
          </div>
        </div>
        <div className="example-open">
          <a href={two ? "/demo" : "/demo?cafe=all"} className="link-btn">
            <BookOpen />
            この例で立て替えを追加してみる
          </a>
        </div>
      </div>
    </section>
  );
}

function HistoryList() {
  const [rows, setRows] = useState(recentGroups);
  const [removing, setRemoving] = useState("");
  const [error, setError] = useState(false);
  return (
    <div className="form-body">
      {rows.length ? (
        <>
          <p>このブラウザーで開いたグループを、新しい順に8件まで表示します。</p>
          <ul className="recent">
            {rows.map((row) => (
              <li key={row.id}>
                <a href={`/g/${row.id}`}>
                  <BookOpen />
                  {row.title}
                </a>
                <button
                  type="button"
                  aria-label={row.title + "を履歴から外す"}
                  className="icon-btn"
                  onClick={() => setRemoving(row.id)}
                >
                  <X />
                </button>
                {removing === row.id && (
                  <div className="recent-confirm">
                    <p>
                      この端末の履歴から外します。共有データは残ります。再び開くにはリンクが必要です。
                    </p>
                    <button type="button" onClick={() => setRemoving("")} className="btn ghost">
                      キャンセル
                    </button>
                    <button
                      type="button"
                      className="btn outline"
                      onClick={() => {
                        if (forget(row.id)) {
                          setRows(recentGroups());
                          setRemoving("");
                        } else setError(true);
                      }}
                    >
                      履歴から外す
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {error && (
            <p role="alert" className="error">
              このブラウザーでは履歴を変更できません。
            </p>
          )}
        </>
      ) : (
        <p>
          グループを作るか、友達から届いた共有リンクを開くと、このブラウザーからもう一度開けます。
        </p>
      )}
    </div>
  );
}

export default function Home({ creating, importing }: { creating: boolean; importing: boolean }) {
  const [modal, setModal] = useState<"history" | "create" | "import" | null>(
    importing ? "import" : creating ? "create" : null,
  );
  const close = () => {
    setModal(null);
    if (creating || importing) window.history.replaceState(window.history.state, "", "/");
  };
  return (
    <div className="home">
      <Header>
        <a className="nav-text" href="#guide">
          <CircleHelp />
          使い方
        </a>
        <button className="nav-text" onClick={() => setModal("history")}>
          <History />
          グループ履歴
        </button>
        <ToolsMenu label="ホームの操作">
          <button type="button" aria-haspopup="dialog" onClick={() => setModal("history")}>
            <History />
            グループ履歴
          </button>
          <button type="button" aria-haspopup="dialog" onClick={() => setModal("import")}>
            <FileInput />
            CSV取込
          </button>
          <a href="#guide">
            <CircleHelp />
            使い方
          </a>
        </ToolsMenu>
      </Header>
      <main id="main">
        <section className="hero wrap">
          <div className="pitch">
            <h1>
              誰が、誰に、
              <br />
              <em>いくら返す？</em>
            </h1>
            <p className="lead">
              立て替えた人と金額を入力すると、
              <br />
              返す相手と金額がわかります。
            </p>
            <div className="hero-actions">
              <button className="btn primary" type="button" onClick={() => setModal("create")}>
                <Plus />
                グループを作る
              </button>
              <a className="btn outline" href="/demo">
                <CirclePlay />
                サンプルで試す
              </a>
            </div>
            <p className="hint">登録不要・リンクで共有</p>
            <button
              className="link-btn import-link"
              type="button"
              onClick={() => setModal("import")}
            >
              <FileInput />
              WalicaのCSVを取り込む
            </button>
          </div>
          <picture className="art">
            <img
              src="/kamakura-lunch.webp"
              alt="海辺のカフェでレシートとスマホを見ながら割り勘をする3人"
              width="1536"
              height="1024"
              fetchPriority="high"
            />
          </picture>
        </section>
        <Example />
        <section className="guide wrap" id="guide" aria-labelledby="guide-title">
          <h2 id="guide-title">使い方とよくある質問</h2>
          <Help />
          <button className="btn primary" type="button" onClick={() => setModal("create")}>
            <Plus />
            グループを作る
          </button>
        </section>
      </main>
      <footer className="wrap foot">
        <strong>Hodoki（ほどき）</strong>
        <CopyButton
          text={typeof window !== "undefined" ? window.location.origin : ""}
          cl="link-btn"
        >
          このアプリのURLをコピー
        </CopyButton>
      </footer>
      {modal === "create" && <CreateGroup onClose={close} />}
      {modal === "import" && <ImportDialog onClose={close} />}
      {modal === "history" && (
        <Dialog title="最近のグループ" onClose={close}>
          <HistoryList />
        </Dialog>
      )}
    </div>
  );
}
