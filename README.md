# Hodoki（ほどき）｜旅行や食事の割り勘アプリ

友人3人で鎌倉へ。はるがランチ代、そうたが電車代、みおがカフェ代を立て替えました。カフェに寄ったのは2人だけです。

**最後に誰が、誰に、いくら返せばいい？** Hodoki は支払いごとに参加者を選べる割り勘アプリです。全員の立て替えと、すでに返したお金をまとめて計算します。

**[3人の旅行で試す](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo)**　｜　[自分のグループを作る](https://hodoki-expense-sharing.starrybook7.chatgpt.site/)　｜　[要件と使い方](docs/requirements.md)　｜　[計算とデータの設計](docs/design.md)　｜　[ローカルで動かす](#ローカルで動かす)

[![鎌倉日帰り旅の精算画面。立て替え合計は10,200円。みおははるに2,400円、そうたははるに600円を返す。](docs/images/settlement.png)](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo)

## 1分で試す

登録は不要です。[サンプル](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo)での変更は、再読み込みで元に戻ります。

1. **カフェ**の明細を開くと、はるとみおが600円ずつを負担し、そうたは対象外になっています。
2. **みお → はる** の「精算を記録」を開き、金額を **1,000円** に変更します。みおがあとで返す金額は **1,400円** と表示されます。
3. 「精算記録を保存」を押すと、全員の残りは **3,000円から2,000円** に減ります。旅行で使った金額は **10,200円** のままです。
4. 「メンバー」で一人ずつの内訳を確認できます。「元に戻す」で最初から試せます。

[トップページ](https://hodoki-expense-sharing.starrybook7.chatgpt.site/)では、カフェ代を「全員」と「はる・みおだけ」で切り替えて、返す金額を比べられます。

## 仲間と使う

- **入力**　グループ名と2〜30人のニックネームを登録します。各支払いは均等割り、参加者だけの割り勘、割合指定から選べます。途中から参加した人に過去の支払いを負担させずに追加できます。
- **確認**　日程別に支出を絞り込み、明細名や立て替えた人で検索できます。精算額は全日程が対象です。
- **共有**　「共有」で編集リンクを渡せます。返す相手と金額だけを知らせたい場合は「精算メモをコピー」を使います。メモに編集リンクは入りません。
- **精算**　現金や送金アプリなどで実際に返した後、金額を記録します。Hodoki に送金機能はありません。

> [!IMPORTANT]
> 共有グループは保存され、**リンクを知る人全員が閲覧・編集できます**。参加者だけに送り、氏名・口座情報などは記録しないでください。ブラウザーの履歴から外しても共有データは残ります。保存せず試すときはサンプルをご利用ください。

## 実装で工夫したところ

| 起こりやすい問題 | 設計と検証 |
| --- | --- |
| 3万円を3人で割ると、割合を丸めたせいで1人だけ高くなる | 均等割りでは人数を使って直接配分し、余った円だけを端数順に割り振ります。[計算](lib/splits.ts) · [境界と収支のテスト](tests/ledger.test.mjs) |
| 旅行の途中で合流した人に、朝の電車代まで割り振られる | 追加時に過去の分け方を固定できます。個別に参加者を決めた支払いも維持します。[変更処理](lib/group-changes.ts) · [操作テスト](tests/e2e/sharing.spec.ts) |
| 別の端末から同時に保存すると、先に入力した人の明細が消える | バージョンの確認と更新を1つのSQLで実行。競合時は下書きと警告を表示します。[保存API](app/api/groups/%5Bid%5D/route.ts) · [並行保存テスト](tests/e2e/api.spec.ts) |

React 19・TypeScript・Vinext（Next.js App Router 互換）で画面とAPIを構成し、Cloudflare Workers と D1、Drizzle ORM を使用しています。計算は画面やDBに依存しない関数にまとめました。[構成図、API、保存の仕組み](docs/design.md)

## ローカルで動かす

Node.js 24 と pnpm 11.25.0 を使用します。共有機能もローカルの D1 で動きます。Cloudflare アカウントや接続キーは不要です。

```sh
git clone https://github.com/fujishusuke1215-alt/hodoki-expense-sharing.git
cd hodoki-expense-sharing
pnpm install --frozen-lockfile
pnpm build
pnpm db:local
pnpm dev --host 127.0.0.1
```

[http://127.0.0.1:5173/](http://127.0.0.1:5173/) を開きます。停止はターミナルで `Ctrl+C`。次回は `pnpm dev --host 127.0.0.1` で再開できます。

- `pnpm build` がローカルDBの設定元を生成します。初回は `pnpm db:local` より先に実行してください。
- `pnpm db:local` は `.wrangler/state` に未適用のマイグレーションを反映します。公開環境は更新しません。
- 配信用ビルドで試すときは `pnpm dev` の代わりに `pnpm start` を実行し、[http://127.0.0.1:8787/](http://127.0.0.1:8787/) を開きます。

## テスト

```sh
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Playwright はローカルの Worker をポート `8798` で起動し、テスト用D1（`.wrangler/e2e`）を使います。コードを変更したら E2E の前に再度ビルドしてください。Windows でインストール済みの Microsoft Edge を使う場合は、Chromium のインストールを省き、PowerShell で `$env:PLAYWRIGHT_CHANNEL = "msedge"` を設定してから実行できます。

[テストの観点と対象外の範囲](docs/requirements.md#検証範囲) · [MIT License](LICENSE)
