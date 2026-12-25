# Hodoki 設計資料

[プロジェクト概要](../README.md)　·　[鎌倉日帰り旅のサンプル](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo)

**カフェに行かなかったそうたは、なぜ600円を返すのでしょうか。**

鎌倉を旅した3人の例を使って、画面に表示された金額を手計算で確かめ、どのデータが使われたかを追います。

## 1. 目的から探す

| 目的 | 読む資料 | 分かること |
| --- | --- | --- |
| まず使ってみる | [画面と操作](design/03-screens.md) | 参加者を選ぶ、一部だけ返す、誤った記録を直す |
| 金額の根拠を知る | [精算の計算](design/02-settlement.md) | 3人の手計算、端数の1円、払い過ぎ、精算案の作り方 |
| 記録を移す・残す | [CSVの取込と出力](design/05-csv.md) | Walicaの6列、重複の扱い、5種類の表の照合方法 |
| 対象と制約を把握する | [要件定義](requirements.md) | 利用者と課題、操作ごとの完了条件、共有範囲 |
| アプリの全体像をつかむ | [システム構成](design.md) | ブラウザーとサーバーの役割、技術選択と制約 |
| 保存される値を調べる | [データ設計](design/01-data-model.md) | 1グループの構造、日程と支払日、変更が過去の負担に及ぼす影響 |
| 通信の流れを追う | [APIと競合処理](design/04-api.md) | 作成・取得・更新の入力例、同時更新と再試行、画像の差し替え |
| 手元で再現する | [起動・検証手順](runbooks/verification.md) | ローカル環境、実行コマンド、期待結果、未検証の範囲 |

## 2. 旅行の例を追う

1. **画面で見る**　[サンプル](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo)で「カフェ」を開くと、そうたの欄は「対象外」です。
2. **自分の負担を計算する**　そうたの負担はランチ2,200円と電車800円です。電車代2,400円を立て替えたので、残り600円をはるに返します。
3. **別の条件で確かめる**　[全員がカフェに行った場合](https://hodoki-expense-sharing.starrybook7.chatgpt.site/demo?cafe=all)は、そうたの負担が400円増えます。旅行の総額は同じで、そうたが返す金額は1,000円です。

## 3. 要件からコードとテストを探す

左端の番号は[要件定義](requirements.md)の機能番号です。各行に、同じ動作を確認できる実装とテストを並べました。

| 要件 | 実装の入口 | 動作を確認するテスト |
| --- | --- | --- |
| F01 サンプル | [初期データ](../lib/sample.ts)・[ホームの比較](../app/Home.tsx) | [参加者の切替と初期化](../tests/e2e/demo.spec.ts) |
| F02 グループ作成 | [作成フォーム](../components/hodoki/CreateGroup.tsx)・[入力検証](../lib/group-input.ts) | [名前・人数・割合の検証](../tests/validation.test.mjs) |
| F03 立て替え | [支払者と金額](../components/hodoki/RecordForms.tsx)・[参加者と割合](../components/hodoki/SplitFields.tsx) | [入力から編集まで](../tests/e2e/demo.spec.ts) |
| F04 日程と検索 | [明細一覧](../components/hodoki/Lists.tsx)・[日程変更](../lib/group-changes.ts) | [日程と明細の同時保存](../tests/e2e/sharing.spec.ts) |
| F05 精算 | [計算](../lib/splits.ts)・[精算案の表示](../components/hodoki/Settlement.tsx) | [合計・残高・完済](../tests/ledger.test.mjs) |
| F06 メンバー変更 | [設定画面](../components/hodoki/SettingsForms.tsx)・[過去の割合の保持](../lib/group-changes.ts) | [途中参加と割合変更](../tests/ledger.test.mjs) |
| F07 共有 | [通信と履歴](../lib/groups-client.ts)・[保存API](../app/api/groups/%5Bid%5D/route.ts) | [同時更新](../tests/e2e/api.spec.ts)・[通信断](../tests/e2e/sharing.spec.ts) |
| F08 アイコン | [選択](../components/hodoki/MemberIcon.tsx)・[保存](../lib/avatar-store.ts) | [別端末からの確認](../tests/e2e/icons.spec.ts)・[保存失敗](../tests/avatar-store.test.mjs) |
| F09 CSV取込 | [解析](../lib/walica-csv.ts)・[日程への変換](../lib/import-ledger.ts) | [端数と重複](../tests/walica.test.mjs)・[プレビューと保存](../tests/e2e/csv-import.spec.ts) |
| F10 CSV出力 | [表の組み立て](../lib/export-ledger.ts)・[ファイル生成](../lib/export-files.ts) | [各表の照合](../tests/export.test.mjs)・[ダウンロード](../tests/e2e/csv-export.spec.ts) |

画面幅やキーボード操作は、複数の機能を横断する[表示テスト](../tests/e2e/display.spec.ts)で確認します。
