# Hodoki（ほどき）｜旅行や食事の割り勘

Hodokiは、友人同士で立て替えた金額を記録し、**誰が、誰に、あといくら返せばよいか**を確認するWebアプリです。支払いごとに参加者を選べるので、3人旅の途中で2人だけが寄ったカフェの代金も分けられます。

**[鎌倉日帰り旅のサンプルを開く](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo)**　·　[グループを作る](https://hodoki-expense-sharing.starrybook7.chatgpt.site/?new=1)　·　[スマホでの操作](docs/design/03-screens.md)　·　[設計資料の目次](docs/README.md)

登録は不要です。サンプルで試した変更はこの画面だけに反映され、再読み込みで元に戻ります。

[![鎌倉日帰り旅の精算画面。左に2件の精算案、右にランチ・電車・カフェの明細を表示](docs/images/settlement.png)](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo)

## 1. サンプルで一部だけ返す（約1分）

はるがランチ代6,600円、そうたが電車代2,400円、みおがカフェ代1,200円を立て替えました。帰りの駅で、みおがはるに1,000円だけ返します。

1. [サンプル](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo)で「カフェ」を開きます。はるとみおが600円ずつ負担し、そうたは「対象外」です。
2. 「みお → はる」の行を押し、金額を `1000` に変更します。保存前に、みおがあとで返す金額が1,400円と表示されます。
3. 「精算記録を保存」を押します。「精算履歴」に記録が1件加わり、次に返す金額が変わります。

| 確認する金額 | 返す前 | 1,000円返した後 |
| --- | ---: | ---: |
| みお → はる | 2,400円 | 1,400円 |
| そうた → はる | 600円 | 600円 |
| **残りの精算額** | **3,000円** | **2,000円** |
| 立て替え合計 | 10,200円 | 10,200円 |

みおの負担はランチ2,200円、電車800円、カフェ600円の計3,600円です。自分が立て替えた1,200円を引くと、最初に返す金額は2,400円になります。[3人ともカフェに行った場合](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo?cafe=all)は、そうたも400円負担します。

[全員の金額を手計算で確かめる](docs/design/02-settlement.md)　·　[ホームでカフェの参加者を切り替える](https://hodoki-expense-sharing.starrybook7.chatgpt.site/)

## 2. 仲間と使う

| いつ | 操作 | 確認できること |
| --- | --- | --- |
| 出かける前 | 「グループを作る」で名前と2〜30人のニックネームを入力し、「共有」でリンクを渡す | 参加者が同じ記録を開けます。ニックネームの左の丸から写真やイラストも選べます。 |
| 誰かがまとめて払ったとき | 「立て替えを追加」で金額と支払者を入力し、参加していない人のチェックを外す | 保存前に一人ずつ負担額が分かります。「割合を指定」も選べます。 |
| 同じ仲間でまた集まるとき | 立て替えを入力しながら「日程を追加」を選ぶ | 日程ごとの小計と、全日程を通じた未精算額を見比べられます。 |
| お金を返したとき | 現金や送金アプリで返した金額を「精算を記録」に入力する | 「メンバー」で残高を確認できます。全員が0円になると「精算完了」です。 |
| 記録を残したいとき | 右上の「…」から「CSV出力」を開く | 明細だけを保存するか、収支や精算履歴を含む5種類の表をZIPにまとめられます。 |

> [!IMPORTANT]
> 共有リンクを知っている人は、全員が記録や画像を閲覧・編集できます。参加者だけに共有し、氏名や口座情報の入力は避けてください。端末の履歴から外してもグループは残ります。金額だけを伝える場合は、編集リンクを含まない「精算メモをコピー」を使えます。Hodokiに送金機能はありません。

Walicaの履歴は[新しいグループに取り込む](https://hodoki-expense-sharing.starrybook7.chatgpt.site/?import=walica)か、共有グループの「…」→「CSV取込」で追加できます。1ファイルを1日程にまとめます。保存前に参加者と精算額を確認してください。[CSVの記入例と出力表の見方](docs/design/05-csv.md)

## 3. 構成と技術スタック

| 担当 | 技術 | 主な処理 |
| --- | --- | --- |
| [画面](app/GroupExperience.tsx)と[計算](lib/splits.ts) | React 19、TypeScript | 入力中に負担額を表示。サンプル、共有画面、CSVで同じ計算関数を使用 |
| [画面配信とAPI](worker/index.ts) | Vinext、Vite、Cloudflare Workers、Zod | ページとAPIを配信し、保存前に金額・日付・メンバーの参照を検証 |
| [グループの保存](db/schema.ts) | Drizzle ORM、Cloudflare D1 | 1グループを1行にまとめ、更新番号の一致を条件に保存 |
| [画像の保存](lib/avatar-store.ts) | Cloudflare R2、fast-png | 端末で切り抜いたアイコンを96×96ピクセルのPNGで保存 |
| [検証](docs/runbooks/verification.md) | Node.js標準テスト、Playwright、axe | 端数の配分、同時保存、画面幅、キーボード操作を確認 |

## 4. 設計資料

[資料一覧](docs/README.md)では、機能ごとに要件、実装、テストをたどれます。

| 知りたいこと | 資料 |
| --- | --- |
| どんな場面を想定し、何を対象外にしたか | [要件定義](docs/requirements.md) |
| サンプルと共有グループで何を共通にしたか | [システム構成](docs/design.md) |
| 途中で合流した人に朝の電車代を負担させない仕組みは何か | [データ設計](docs/design/01-data-model.md) |
| 割り切れない1円を誰に配り、誰と誰を精算するか | [精算の計算](docs/design/02-settlement.md) |
| スマホからどの順で入力し、誤りを直すか | [画面と操作](docs/design/03-screens.md) |
| 2人が同じグループを同時に変更したらどうなるか | [APIと競合処理](docs/design/04-api.md) |
| 移行した明細や出力した金額をどう照合するか | [CSVの取込と出力](docs/design/05-csv.md) |

<a name="ローカルで動かす"></a>

## 5. ローカルで動かす

Node.js 24 と pnpm 11.25.0 を使う手順です。D1とR2はローカルで動作し、Cloudflareのアカウントや接続キーは不要です。

```sh
git clone https://github.com/fujishusuke1215-alt/hodoki-expense-sharing.git
cd hodoki-expense-sharing
pnpm install --frozen-lockfile
pnpm build
pnpm db:local
pnpm dev --host 127.0.0.1
```

[ローカルのサンプル](http://127.0.0.1:5173/demo)に「鎌倉日帰り旅」と残り3,000円が表示されれば起動できています。停止は `Ctrl+C` です。初回はビルドで設定を作ってから、ローカルDBにテーブルを作成します。

<a name="テスト"></a>

## 6. テスト

```sh
pnpm test
```

計算、入力検証、画像保存、CSVをまとめて確認します。ブラウザーでの確認にはビルド済みのローカルWorkerを使います。[起動・検証手順とトラブル対応](docs/runbooks/verification.md)

掲載画像はリポジトリをローカルで動かして撮影したもので、公開デモと配置が異なる場合があります。

[MIT License](LICENSE)
