# yosan-flow

Yosan Flow は Cloudflare Workers 上で動く、SvelteKit 製の期間単位の予算管理アプリです。

## 前提

- Node.js: [.node-version](.node-version) に指定されたバージョンを使用
- pnpm: [package.json](package.json) の `packageManager` に指定されたバージョンを使用
- Cloudflare アカウント（D1/Workers 利用時）
- E2E: Linux amd64 上の Docker/BuildKit（既定）、またはローカルの rootless Podman（通常の開発には不要）

## フレームワーク設定

SvelteKit の設定は `vite.config.ts` の `sveltekit(...)` にまとめています。
`src/lib` の共有モジュールは `package.json` の subpath imports を使い、
`#lib/...` に `.ts` / `.svelte` などの拡張子を付けて import します。
`tsconfig.json` は `svelte-kit sync` が生成する `$app/tsconfig` を参照します。
設定変更時も型・lint・Fallow と既存のテストをすべて実行してください。
移行仕様は [SvelteKit の公式ガイド](https://svelte.dev/docs/kit/migrating-to-sveltekit-3) を参照してください。

### スタイルと共通テーマ

Tailwind CSS v4 は開発依存の `tailwindcss` / `@tailwindcss/vite` を通じて生成します。
ルート `src/routes/+layout.svelte` が `src/app.css` を一度だけ読み込み、追加の DOM
ラッパーを設けず子ページを描画します。layer 順序は `theme, base, components, utilities`。
theme / Preflight / utilities を読み込み、utility の探索元は `src` に限定します。
`app.css` の `:root` が意味ベースの色・角丸・影・共通余白の正本で、`@theme inline static` が
同じ値を Tailwind utility へ接続します。`static` は、対応する utility をまだ使っていない
角丸などの alias も出力し、scoped CSS の `var()` 参照を有効に保ちます。
背景・文字・日本語フォント・標準フォーカスは
base が所有し、ページ・error 画面の `dashboard-shell.css` はページ配置を所有します。

Preflight の標準 reset を採用し、行間・box sizing・フォームのフォントを揃えます。
移行前とのピクセル一致は要求せず、読みやすさ、業務状態の区別、キーボード操作、
モバイルでの収まりを維持します。見出しの強調や入力欄の表示は各部品で明示します。

既存の layer 外の CSS は通常の utility 宣言より優先されます。例えば `.dashboard-page`
の padding は `p-0` を追加するだけでは変わりません。移行時は対象の旧宣言を局所的に置換し、
全体への `!important` 追加で競合を隠さないでください。shadcn 部品を導入するときも、この
テーマと reset を維持します。トークン対応表、所有範囲、表示・生成 CSS の確認方法は
[Styling migration](CONTRIBUTING.md#styling-migration) を参照してください。

共通UIは `src/lib/components/ui` の shadcn-svelte 由来のプロジェクト所有コードです。
Button / Input / Textarea / Label / Native Select / Card を使い、業務状態や API 操作は
既存のフォームと controller が所有します。期間切替は native `<select>` のままです。
配置先は `components.json`、取得元・CLI・生成時のハッシュは
[`tooling/shadcn/source.json`](tooling/shadcn/source.json) に記録しています。
更新時は [Basic UI maintenance](CONTRIBUTING.md#basic-ui-maintenance) に従い、
生成コードとローカル変更を比較してください。

Bits UI は `ui/**` 内部の依存として保持し、業務コンポーネントは共通UIを経由します。
Dialog / AlertDialog と期間範囲カレンダーもこの境界に含みます。業務側に残る scoped CSS は
画面配置、入力グループ、履歴や予算の状態表示を所有します。共通部品の表面や入力の基本スタイルを
画面側から重ねて定義せず、トークン、共通部品、業務側の所有範囲を
[Styling migration](CONTRIBUTING.md#styling-migration) に沿って変更してください。

## セットアップ（ローカル）

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm wrangler d1 migrations apply DB --local
pnpm dev
```

補足:

- `pnpm dev` (`vite dev`) は Cloudflare adapter のローカル proxy を通じて `.dev.vars` と D1 binding を利用します。実際の Worker 出力は `pnpm build` 後の `pnpm exec vite preview --mode local-build` で確認します。
- API / page は `cloudflare:workers` の `env.DB` を使用します。DB がない場合はエラーにし、自動で in-memory へ切り替えません。
- D1 を使わない UI 開発だけは `YOSAN_FLOW_FORCE_IN_MEMORY_DEV=1 pnpm dev` で明示的に in-memory を選べます。Vite の開発時だけ有効で、ビルド済み Worker ではこの flag を無視します。

## モバイルでの期間設定と期間作成

モバイル表示では、カレンダー下の「期間の日付や予算を変更する」「次の予算期間を作成する」を押すと、日次入力と同じシートが開きます。「閉じる」または Escape キーで閉じられ、入力途中の値は保持されます。PC 表示では、これまでどおり画面内でフォームを開閉します。

日次入力とモバイルシートは `ui/dialog`、期間境界確認は `ui/alert-dialog` の
shadcn-svelte 由来の共通部品を使います。760px 以下の日次入力・期間設定・作成・
期間境界確認は下端シート、761px 以上の期間設定・作成は `details` です。
日次入力の保存中制御や閉鎖後のフォーカスは
既存の画面側が管理します。取得記録は
[`tooling/shadcn/dialog-source.json`](tooling/shadcn/dialog-source.json)、
更新時の注意点は [Dialog UI maintenance](CONTRIBUTING.md#dialog-ui-maintenance) を参照してください。

## 期間作成とカレンダー

期間の作成は日付と予算を入力して進めます。期間IDは開始日から自動設定され、必要な場合だけ「詳細設定（任意）」で変更できます。カレンダーの「今日へ戻る」は今日のセルへ移動してフォーカスします。支出の入力は開きません。今日が期間外の場合、このボタンは表示しません。

期間 ID に `.` と `..` を新規指定すると HTTP 400 が返ります。

## 今日の支出を追加

ホームでは「今日あと使える金額」を先頭に表示します。今日が選択中の予算期間に含まれるときは、そのすぐ下の「今日の支出を追加」から入力できます。入力を閉じると、このボタンにフォーカスが戻ります。

## 選択中の予算期間

期間の見出しに「利用中」「開始前」「終了済み」を表示します。判定はアプリのJST基準の今日を使い、開始日と終了日を利用中に含めます。設定の「予算を保存」は予算だけ、「日付を保存」は開始日・終了日だけを更新します。

金額は 0〜9,007,199,254,740,991 円の整数で入力できます。正確に扱える範囲を超える予算・支出額は、画面と API の両方で拒否します。

支出の日計と期間合計も同じ上限です。上限を超える追加・上書き・履歴変更は、API が `YEN_TOTAL_OUT_OF_RANGE`（HTTP 400）を返します。範囲外の既存データは丸めず、金額を取得または変更する際に検出します。

## 支出入力の下書き

金額とメモは予算期間・日付ごとに保持し、閉じる／Escapeの後で同じ日を開くと復元します。保存成功時は送信した版だけを消し、保存中の新しい編集は残します。下書きは現在のページ内だけに保持され、再読み込みやページを離れると消えます。履歴行の編集中の内容は対象外です。

## 支出入力の試算

「追加する支出額」は現在の日計に加算されます。金額・メモの下で「現在＋今回の追加＝日計」を確認し、「支出を追加」で保存します。「期間残額・推奨予算を確認」を開くと、期間全体の試算を確認できます。

追加・上書き API の保存には `Idempotency-Key` が必要です。`GET /api/periods` の `Day-Entry-Epoch` と保存ごとの乱数をドットで連結します。同じキーと入力の再送は元の保存を再適用しません。現在の epoch を持たないキーは HTTP 412、同じキーで別の支出を送ると HTTP 409 が返ります。保存後に集計だけ取得できなかった場合は HTTP 204 で保存成功を返します。表示が未同期のときはダッシュボードの「集計を再取得」で表示を更新できます。移行と配備の順序は [支出履歴の切り替え手順](tooling/database/day-entry-cutover.md) を参照してください。

## スマートフォンでの画面復帰

画面オフや別のアプリ・タブから戻ると、予算期間の一覧と選択中の期間の最新データを再取得します。開いている日次入力の履歴と、日付が変わった場合のカレンダーの「今日」も更新します。通信が復旧したときにも更新します。表示中の画面で再取得するときは、入力途中の金額・メモ・期間設定を保持します。

## 連続する予算期間の境界を変更する

明示的に前後の関連付けがあり、日付が連続する予算期間では、前の期間の終了日の延長・短縮、または後の期間の開始日を前倒しすると、両方の期間の変更前後を確認するダイアログが表示されます。日付が連続するだけでは自動で関連付けられません。関連付けのない期間の短縮や重ならない変更は通常の単独編集です。

- キャンセルまたは Escape キーで閉じた場合は、どちらの期間も変更されません。
- 確定すると、編集した期間と関連する期間の境界が一度に更新されます。
- 確認中に対象データが更新されていた場合は競合として扱われます。最新の内容を確認して、もう一度操作してください。
- さらに後の期間や支出・履歴は移動しません。変更後の日付範囲が成立しない場合は更新が拒否されます。

## 期間範囲カレンダー

期間設定・期間作成の日付選択は、`ui/range-calendar` の共有 UI を使用します。
開始日を選び直すと以前の終了日を消し、終了日を選ぶまで途中状態として扱います。
同じ日をもう一度選ぶと1日分の範囲になります。手入力中の不正な文字列は保持し、
入力欄を離れたときや保存時に確認します。
取得コードと期間選択の状態管理の境界は
[Range calendar maintenance](CONTRIBUTING.md#range-calendar-maintenance) を参照してください。

## ローカル検証コマンド

コード整形:

```bash
pnpm format
pnpm format:check
```

Lint:

```bash
pnpm lint
```

ローカルと CI の基本検証順:

```bash
pnpm format:check
pnpm lint:ci
pnpm check:ci
pnpm fallow:ci
pnpm db:verify
pnpm test:unit
pnpm test:integration
pnpm build
pnpm test:e2e
```

通常の開発中は `pnpm lint` / `pnpm check` を使用できます。CI と同じ警告ゼロの確認には `pnpm lint:ci` / `pnpm check:ci` を使ってください。採用ルールと例外の方針は [CONTRIBUTING.md](CONTRIBUTING.md#static-analysis-policy) を参照してください。

コードベース全体の構造検査は `pnpm fallow`、CI と同じ新規 finding / 古い baseline の検証は `pnpm fallow:ci` で実行できます。Fallow 専用 job はレビュー済み baseline と比較し、dead code・重複・health の新規 finding を失敗扱いにします。固定 version、生成物・暗黙の entry、例外方針と失敗時の手順は [Fallow quality gate](tooling/fallow/README.md) を参照してください。生のレポートには既存 finding が残るため、終了コードだけで問題なしと判断しないでください。

CI gate policy:

- Pull request and `main` push CI runs `pnpm format:check`, `pnpm lint:ci`, `pnpm check:ci`, `pnpm fallow:ci`, `pnpm db:verify`, `pnpm test:unit`, `pnpm test:integration`, `pnpm build`, and `pnpm test:e2e`.
- CI executes independent checks in parallel, then reports the aggregate `Quality checks` job after all required jobs succeed. Only complete, explicitly allowlisted docs-only PR diffs skip both E2E shards; all other gates still run, and main pushes always run E2E. Same-PR pushes cancel obsolete CI runs. See [CI runner efficiency](tooling/ci/README.md) for fail-closed classification, measurements, and rollback.
- Renovate update branch pushes do not run CI directly. Renovate creates PRs immediately after any required Dependency Dashboard approval, and pull request CI is the authoritative validation gate.
- The `E2E` GitHub Actions workflow is still available through `workflow_dispatch` for manual Playwright checks.
- `pnpm test:coverage` reports server/API coverage for unit and integration tests. It is a visibility check, not a required PR gate.

## Dependency updates

Renovate is configured in `renovate.json`.

- Dependency Dashboard Issue is enabled as `Dependency Dashboard`.
- npm package updates wait until the released version is at least 3 days old before Renovate creates an update branch or PR. Local and CI `pnpm install` also enforce the same 3-day minimum release age for direct and transitive dependencies.
- A Renovate-only formatting workflow runs `pnpm install --frozen-lockfile` and `pnpm format` on Renovate PR branches, then commits formatter changes back to the PR branch when dependency updates change formatter output.
- Stable patch/minor updates create PRs immediately, and PR CI is the validation gate.
- Major updates and current `0.x` dependencies require manual approval from the Dependency Dashboard before Renovate creates the update branch or PR.
- Core dependencies still require Dependency Dashboard approval for major updates, but their patch/minor updates create PRs automatically after the 3-day release age gate.
- Core dependencies are the SvelteKit/Svelte/Vite stack, Cloudflare/Wrangler deployment path, Drizzle/Effect server boundary, TypeScript/check/test tooling, and primary Bits UI/date UI dependencies.

E2E を確認する場合（秘密 env file を含まない checkout を使用）:

```bash
pnpm test:e2e
```

ローカル／CI とも [コンテナー E2E](tooling/ci/container-e2e.md) を使います。
`.dev.vars` を使う通常開発とは別に、secret-free worktree で検証できます。

Server/API coverage を確認する場合:

```bash
pnpm test:coverage
```

## 環境フロー（local / preview / production）

重要:

- 開発と配備には `cloudflare.config.ts` を使います。`pnpm dev` と `pnpm build` はローカル用の Worker / D1（`yosan-flow-local`）を選びます。ローカルの D1 ID はプレースホルダーです。
- 配備には `pnpm run deploy:preview` または `pnpm run deploy:production` を使います。Workers Builds でも同じコマンドを指定してください。各スクリプトは対象の mode でビルドしてから `cf deploy --prebuilt` を実行します。末尾に `--dry-run` を付けるとアップロードせずに確認できます。
- D1 の SQL 適用は preview / production で `cloudflare.config.ts` の DB ID を cf に渡します。開発用 DB は既存の全ゼロ ID を cf の移行コマンドが受け付けないため、Wrangler を使います。配備とは別に対象環境の `cf:migrate:*` を実行してください。切り戻しは [Cloudflare Deployments](CONTRIBUTING.md#cloudflare-deployments) を参照してください。

### local

1. `pnpm install`
2. `cp .dev.vars.example .dev.vars`
3. `pnpm run cf:migrate:local`
4. UI 開発は `pnpm dev`
5. Workers 実行系の確認は `pnpm exec vite preview --mode local-build`
6. 必要に応じて `pnpm format:check && pnpm lint && pnpm check && pnpm test:unit && pnpm test:integration && pnpm build && pnpm test:e2e`

### preview

preview は専用 D1 `yosan-flow-preview` と `yosan-preview.sh4869221b.work` を使用します。配備と SQL 適用には `cloudflare.config.ts` の同じ DB ID を使います。

1. 配備前に preview ホストの専用 Cloudflare Access アプリが production と同じ限定された許可対象を持つことを確認する
2. `verify_history_and_fence_writers` が未適用なら、移行コマンドを実行する前に切り替え手順の適用前確認を完了する。[支出履歴の切り替え手順](tooling/database/day-entry-cutover.md)
3. `pnpm run cf:migrate:preview`
4. `pnpm run deploy:preview --dry-run`
5. `pnpm run deploy:preview`
6. preview ホストで未認証アクセスが Access に転送または拒否され、認証後にアプリへ到達できることを確認する

### PRごとの公開Preview

Issue #544 のPR専用Worker Preview / D1自動化は[運用手順](tooling/ci/pr-preview.md)を参照してください。
既存の共用previewと本番とは別の公開・使い捨て環境です。利用開始には専用親WorkerとSecretsの設定が必要です。

### production

1. 既存の `yosan-flow-prod` の UUID が `cloudflare.config.ts` と `wrangler.jsonc` の `env.production` で一致し、`yosan.sh4869221b.work` が Access で保護されていることを確認する
2. `verify_history_and_fence_writers` が未適用なら、移行コマンドを実行する前に切り替え手順の適用前確認を完了する。[支出履歴の切り替え手順](tooling/database/day-entry-cutover.md)
3. `pnpm run cf:migrate:production`
4. `pnpm format:check && pnpm lint && pnpm check && pnpm test:unit && pnpm test:integration && pnpm build && pnpm test:e2e`
5. `pnpm run deploy:production`
6. production ホストが Cloudflare Access 保護対象であることを確認

## Cloudflare Access 保護メモ

- 本アプリは Access 通過後のトラフィックのみ到達する前提です。
- preview / production それぞれの公開ホスト名を Access policy に登録してください。
- 未保護の公開 URL を残さないように、DNS/route 設定後に Access 適用漏れを確認してください。
- `cloudflare.config.ts` では `workersDev` / `previewUrls` を明示的に `false` にして、未保護の `*.workers.dev` / preview URL が出ない前提にしています。

## 観察可能性

- preview / production は `cloudflare.config.ts` で Workers Observability、invocation logs、logs / traces の永続化を有効にしています。Observability / logs / traces の `headSamplingRate` はすべて `1` で、既存の production の全件サンプリング方針を preview にも適用しています。
- invocation logs / persistent logs / traces は Cloudflare dashboard の Workers Observability から確認します。
- production deploy では source maps も upload します。

### アプリケーションのログ・カスタム span のプライバシー契約

共通基盤は [`src/lib/server/observability/`](src/lib/server/observability/) にあります。ログ payload とカスタム span の名前・属性には、金額、期間・履歴などのドメイン ID、具体的な日付、request / response body、認証情報・headers、ユーザー入力、raw Error・message・stack を含めません。

`TelemetryEvent` は次の六つの必須フィールドと、許可リストにある任意の `error_code` を持ちます。

| フィールド   | 許可する値                                                                                                                                                                                                     |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event`      | `operation.completed`                                                                                                                                                                                          |
| `operation`  | `period.list` / `period.create` / `period.read` / `period.update` / `period.boundary.propose` / `period.boundary.confirm` / `day.add` / `day.overwrite` / `history.list` / `history.update` / `history.delete` |
| `route`      | `ROUTE_TEMPLATES` の六つの API route template、または `unknown`                                                                                                                                                |
| `method`     | `GET` / `POST` / `PUT` / `PATCH` / `DELETE`                                                                                                                                                                    |
| `outcome`    | `success` / `validation` / `conflict` / `unexpected_error`                                                                                                                                                     |
| `status`     | HTTP response status（100〜599 の整数）                                                                                                                                                                        |
| `error_code` | `schema.ts` の固定コード集合。未知の API error code はログ上だけ `UNKNOWN_ERROR` に置換し、成功時は省略                                                                                                        |

`sanitizeEvent(input)` は六つの必須 own field を検証して新しいオブジェクトへ取り出し、任意の `error_code` も own field かつ許可リスト内の場合だけ追加します。余分なキーやネストしたデータ、未登録・継承された任意コードを捨て、必須フィールドが不正なら `undefined` を返します。`createLogger(sink?).log(input)` はこの処理を通したイベントだけを一つ出力し、不正な入力は出力しません。既定の sink は単一オブジェクトを受け取る `console.log` です。

期間作成・更新、日次加算・上書き、履歴更新・削除では、共通の mutation response 処理が応答を組み立てた後に終端イベントを一度だけ出力します。書込み後の summary / histories 再取得に失敗した場合は、成功イベントを先に出さずエラーイベントだけを記録し、書込みは再実行しません。GET や通常の request log は追加しません。期間削除 API は現時点では存在せず、ログ導入の対象もありません。

成功は `success`、既知の未検出を含む通常の 4xx は `validation`、競合コードまたは 409 は `conflict` です。`PERIOD_OVERLAP` は HTTP 400 のまま `conflict` になります。5xx または `INTERNAL_ERROR` はこれらより優先して `unexpected_error` とし、それ以外の非 4xx エラーも `unexpected_error` にします。分類は既存 API error mapper の status / code を利用し、HTTP status / body は変更しません。想定内の 400 / 404 / 409 も `console.log` に出力し、一律 ERROR 扱いにはしません。

linked boundary の確認要求は `period.boundary.propose` / `PERIOD_BOUNDARY_CONFIRMATION_REQUIRED`、解析に成功した confirmation 付きリクエストは `period.boundary.confirm` で記録します。確認要求の 409 と後続の確定リクエストは、それぞれ一つの操作です。解析前・不正な confirmation は `period.update` のままです。

サービス初期化だけが失敗した場合は、元の例外を伝播したまま `unexpected_error` / 500 / `INTERNAL_ERROR` を一度記録します。この 500 は初期化失敗の分類であり、SvelteKit が生成した最終応答の観測値ではありません。通常のログ sink 例外は再分類せず伝播し、初期化失敗と sink 失敗が重なった場合だけ元の初期化例外を優先します。エラー応答自体を構築できない場合は既存の throw を維持し、存在しない完了応答のイベントは作りません。

API / page は request ごとに `tracing-workers.ts` の `getRequestTracing()` を呼び、`cloudflare:workers` の `tracing` を `createTracing(native)` に渡します。native tracing がなければ `noopTracing` を使い、request の adapter を D1 binding ごとのサービスキャッシュに保存しません。Cloudflare adapter の Vite 開発用 native tracing は no-op です。`platform.env` / `platform.ctx` には依存しません。

業務 span は次の八つの固定名です。

| span 名                                     | 囲む処理                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------------- |
| `api.budget_period.create`                  | 期間作成の入力解析から応答構築・終端ログまで                              |
| `api.budget_period.update`                  | 通常更新・linked 更新の入力解析から応答構築・終端ログまで                 |
| `api.budget_period.linked_boundary.propose` | 更新親 span 内の、確認要求に必要な両期間の範囲検査と proposal 結果生成    |
| `api.budget_period.linked_boundary.confirm` | 更新親 span 内の、確認時の再判定・proposal 比較・両期間の atomic 更新     |
| `api.daily_total.upsert`                    | 日次加算・上書きの入力解析から summary 再取得・応答構築・終端ログまで     |
| `api.history.update`                        | 履歴更新の入力解析から summary / histories 再取得・応答構築・終端ログまで |
| `api.history.delete`                        | 履歴削除の入力解析から summary / histories 再取得・応答構築・終端ログまで |
| `summary.calculate`                         | 日次集計と期間の読み込みを含む summary 計算全体                           |

`summary.calculate` は mutation 後の再取得では mutation span の子、期間 GET / page load では invocation 配下になります。linked 更新の前後の期間の読み込みは更新親 span 内にあり、通常更新には proposal / confirm の子 span を作りません。サービス初期化失敗は業務 span の開始前です。期間削除 API は存在しないため、`api.budget_period.delete` は導入していません。D1 のクエリごとの手動 span は追加せず、自動計装を使います。

業務 span の属性は、選んだ固定 span 名と一致する `app.operation` と、既存 route template の任意の `app.route` だけです。加算・上書きは同じ span 名でも異なる固定 route を使い、linked 子 span の route は `/api/periods/[periodId]`、summary では route を省略します。`outcome` / `error_code` は既存の終端ログに残します。属性 supplier は native span に入った後、`isTraced` が true の場合だけ評価・検証し、余分な属性は捨てます。unsampled / no-op では supplier を呼びません。

共通の `TracingAdapter.withSpan` は固定の業務 span 名と任意の属性 supplier を受け取ります。callback に native Span は渡さず、不正な名前では span を作らず work を一度実行し、同期 return / throw と Promise 自体の同一性を維持します。`withTracingEffect` は Effect 実行時に span を開始し、元の成功・失敗・defect を保ったまま完了を待ち、中断時は内部処理の finalizer 完了を待ちます。戻り値やエラーを span 属性やログにコピーしません。

`runApiEffect` は通常の typed error を元の値のまま返却境界へ伝えます。defect または中断を含む失敗は、原因全体を `Error.cause` に保持した内部エラーとして扱い、業務エラーの 4xx に再分類しません。Effect が typed failure と finalizer defect を合成すると、typed failure も Die に昇格します。tracing bridge はこの原因構造を保持し、typed-error recovery が finalizer defect を握りつぶさないことを検証しています。原因を response body・span 属性・ログ payload にコピーしません。

この契約はアプリケーションが作る payload / カスタム span に適用します。Cloudflare が付加する URL・ID・SQL などの標準メタデータは、所有者が承認した例外であり、この sanitizer の対象外です。保存される telemetry 全体の無害化は保証しません。アプリケーション側でこれらの値を payload にコピーすることも禁止します。標準属性は [Cloudflare の Spans and attributes](https://developers.cloudflare.com/workers/observability/traces/spans-and-attributes/) を参照してください。この一覧から D1 の bind 値が SQL に含まれるとは断定しません。

業務 span のコード導入は [#337](https://github.com/sh4869221b/yosan-flow/issues/337)、以下の運用手順と環境検証は [#338](https://github.com/sh4869221b/yosan-flow/issues/338) に対応します。ローカルテストの native fake や過去 PR の記録は、現在の Dashboard と実 trace の確認を代替しません。

### Dashboard での調査手順

Cloudflare Dashboard の **Workers & Pages → 対象 Worker → Observability** を開きます。preview は `yosan-flow-preview`、production は `yosan-flow` です。2026-09-13 の実画面では Overview 子タブはなく、**Toggle query builder** で折り畳まれた Query Builder を開き、Events / Invocations / Traces / Visualizations を選択できます。現行 version、logs / traces の設定、利用プランを確認し、保持期間内の開始・終了時刻を固定します。記録は UTC に統一し、画面のタイムゾーンも確認してください。[Query Builder 公式資料](https://developers.cloudflare.com/workers/observability/query-builder/)

Events の `event = "operation.completed"` で終端ログを開きます。実イベントでは `event` / `operation` / `route` / `outcome` / `status` / `error_code` は top-level キーです。Cloudflare 側は Worker 名が `$workers.scriptName`、version が `$workers.scriptVersion.id`、HTTP status が `$workers.event.response.status`、runtime outcome が `$workers.outcome`、CPU / wall time が `$workers.cpuTimeMs` / `$workers.wallTimeMs` です。アプリの `outcome` / `status` と混同しないでください。別環境や UI 更新後も Events と **Select key** で実キーを確かめ、未確認の prefix を追加しません。

全行で Worker と時間範囲を固定し、前の調査の Filter を残さず条件を組み直します。**trace から戻ると時間範囲・種別・Filter がリセットされるため、再設定してから実行します。** アプリの終端ログの Count は操作件数、Invocations の Count は呼出し件数です。Events の UI に表示される Success は業務 `outcome=success` 件数ではありません。表の条件文字列を入力したら **Enter で条件を確定して「クエリーを実行」**します。集計時は Visualizations で Count などを選び、必要な Filter / Group By を設定します。

| 調査入口                      | Visualization / 種別                                            | Filter / Group By                                                                                                                          | 結果の読み方・次の画面                                                                                                                                             |
| ----------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1. 業務操作の内訳             | Events、Count                                                   | `event = "operation.completed"`。`operation`、`route`、`outcome` ごとに集計                                                                | 対象操作の Events を開く。GET に mutation 終端ログを期待しない                                                                                                     |
| 2. 想定外の業務エラー         | Events、Count                                                   | `event = "operation.completed" AND outcome = "unexpected_error"`。`error_code` ごとに集計し、必要なら `operation` / `route` で絞る         | 終端ログの「呼び出しを表示」または「トレースを表示」から、失敗箇所と書込み後の再取得を確認                                                                         |
| 3. HTTP 5xx                   | Invocations、Count                                              | `$workers.event.response.status >= 500 AND $workers.event.response.status < 600`。同 status キーごとに集計                                 | アプリの `status` と分けて実 HTTP 応答を確認。該当 invocation のログと trace へ進む                                                                                |
| 4. runtime failure の切り分け | Invocations、Count                                              | `exists($workers.outcome) AND $workers.outcome != "ok"`。`$workers.outcome` ごとに集計                                                     | 非 `ok` の実値を確認し、exception / resource / internal error などを切り分ける。非 `ok` 全件を同じ障害と数えず、Metrics の errors と照合                           |
| 5. CPU / wall time            | Visualizations（invocation 数値キー）、Median (P50) / P95 / Max | `$workers.cpuTimeMs` と `$workers.wallTimeMs` を各統計のキーに選択。Worker / 時間範囲を固定し、必要なら `$workers.scriptVersion.id` で絞る | 単位は ms。キー選択や集計が失敗したらエラーを記録し、同じ Worker / 窓の Metrics の CPU Time / Wall Time per execution へ進む。Query Builder の集計成功とは扱わない |
| 6. 遅い業務処理と D1          | 遅い invocation または対象操作の Events → Traces                | 終端ログの `operation` / `route` で対象を絞り「トレースを表示」。trace 内で固定 span 名または `app.operation`、必要なら `app.route` を確認 | 業務 span から子孫の自動 D1 span を展開し、時間・重なり・親子関係を比較。span に `outcome` / `error_code` 条件を作らない                                           |
| 7. deploy 直後の回帰          | Invocations の Count、同じ時間統計                              | 同じ `$workers.scriptName` で配備直前 15 分と直後 15 分を別々に実行。`$workers.scriptVersion.id` と request mix を確認                     | requests、runtime errors / 率、HTTP 5xx / 率、CPU / wall time / request duration を比較。対象 version の標本がなければ比較不能とし、増加した分類は 2〜6 へ進む     |

Events を展開した「呼び出しを表示」/「トレースを表示」から関連付けを辿り、trace 内で上記八種の業務 span と自動 D1 span を確認します。関連付けが表示されない場合は trace 収集・sampling・保持期間を確認し、未取得として残します。URL や対応関係を推測して補いません。D1 span の時間だけで SQL、ロック、ネットワークなどの原因を断定せず、親の処理時間と他の子 span を合わせて確認します。

確認要求の 409 / `PERIOD_BOUNDARY_CONFIRMATION_REQUIRED` は通常の提案経路です。400 / `PERIOD_OVERLAP` もログ分類は `conflict` で、`UNKNOWN_ERROR` は未知コードのログ上の正規化です。詳細は上記分類契約を参照してください。500 でも書込み後の再取得失敗があり得るため、mutation を再送せず、まず GET または画面の再取得で現状態を確認します。

検索が成功して 0 件だった場合と、クエリエラー、権限不足、Access 未通過、保持期限外、未収集・sampling による欠落を分けて記録します。5xx / runtime failure の 0 件は障害を再現した証拠ではありません。認証が使えない画面では操作を止め、Access policy を緩めません。

### 指標と配備前後比較の読み方

CPU time は I/O 待ちを除く実行時間です。Wall time は I/O 待ちや `waitUntil()` を含む JavaScript context の経過時間で、クライアントへの応答完了時間とは一致しません。Metrics の quantile は sampling に基づくため、Query Builder の標本・統計と混ぜず取得元を記録します。[Metrics 公式資料](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)

Request duration は実画面で提供有無を確認し、提供されていればその正式な指標名・統計・単位で記録します。2026-09-13 の production Metrics では、Smart Placement が有効でない旨の案内があっても「リクエスト期間」の P50 / P90 / P99 / P999 カードが表示されました。[公式資料の提供条件](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/#request-duration) だけで取得不能とは判断しません。取得できなければ実画面での理由を残し、同種の認証済み通常 GET の **Fetch Handler trace duration**、それもなければ **ブラウザーネットワーク所要時間** を別名の補助指標として使います。前後で取得元・操作・単位を揃え、wall time や補助値を request duration と呼ばず、補助値も取れなければ未取得とします。Smart Placement 設定は変更しません。

production 反映は preview 受け入れ後に既存の環境別配備手順で行います。同じアプリ版が配備済みで前後の保持データが使える場合は、それを利用し、比較や文書更新のためだけの再配備はしません。production は通常 GET と自然発生トラフィックで確認し、試験用 mutation・負荷試験・故意の障害は加えません。

比較では UTC の窓、version、request 件数、runtime failure 件数 / request 件数、HTTP 5xx 件数 / HTTP request 件数をそれぞれ記録します。0/0 は 0% にしません。CPU / wall time は同じ表示統計・単位で比較し、request mix、sampling、少数標本の制約を添えます。request なし、権限なし、version 不明、比較窓欠損は比較不能であり「回帰なし」と判定しません。新しい失敗や遅延は上の表から調査し、独断で rollback やアプリ修正は行いません。

### 両環境のリアルタイム tail

Workers Logs を有効にした対象の Worker 名を指定します。出力は改行区切りの JSON です。

```bash
pnpm exec cf observability tail --help
pnpm exec cf observability tail --worker yosan-flow-preview
pnpm exec cf observability tail --worker yosan-flow
```

接続時の Worker 名がそれぞれ `yosan-flow-preview` / `yosan-flow` であることを確認します。接続中に認証済み通常 GET を一度行い、対象、接続成立、イベント受信を別々に記録し、各最大 60 秒で Ctrl-C 終了します。Access への転送をアプリ到達と扱わず、GET に mutation 終端ログを期待しません。

cf の絞り込みには `--filters` を使います。従来の `pnpm exec wrangler tail --env preview` に `--status error` を付けると runtime の invocation status で絞れます。`--status` の値は `ok` / `error` / `canceled` で、HTTP 5xx や全業務失敗のフィルターではありません。`--search operation.completed` は終端ログ文字列、`--version-id <実際の version ID>` は特定配備版に絞る用途です。構造化フィールド別の集計には Query Builder を使います。[Wrangler tail オプション](https://developers.cloudflare.com/workers/wrangler/commands/workers/#tail)

tail は過去の永続ログを検索する機能ではありません。高負荷では一部イベントが sampling で欠落するため、受信なしを正常性や未実行の証明に使いません。[Real-time logs](https://developers.cloudflare.com/workers/observability/logs/real-time-logs/)

### Sampling・保持期間・費用・共有

この checkout は両環境で logs / traces をそれぞれ有効化し、各 `head_sampling_rate: 1`（100%）を維持します。logs は request 単位で選ばれ、その request 内のログが収集されます。traces は別の有効化・sampling 設定なので、ログ設定だけで trace の収集率を判断しません。[Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/) / [Traces](https://developers.cloudflare.com/workers/observability/traces/)

導入直後、障害調査中、低トラフィックで契約枠・費用に余裕がある場合は 100% を維持します。実際のログ数・span 数、契約枠、費用見込みに問題がある場合は、必要な調査標本が残るか確認して logs / traces 個別の低減案を所有者に提示します。本手順では設定変更や任意の費用上限を追加しません。低減すると稀な障害や対応する trace が欠ける可能性があり、100% 設定でも保持期限やプラットフォーム制限による欠落は別に確認します。

以下は **2026-09-13 に公式資料を確認した値**です。同日の Dashboard では Free の 200K events / 日表示を確認しました。使用量と契約枠は調査時に再確認します。

| Workers プラン | Workers Logs の書込み枠・追加料金                                | ログ保持期間 |
| -------------- | ---------------------------------------------------------------- | ------------ |
| Free           | 200,000 events / 日                                              | 3 日         |
| Paid           | 20 million events / 月を含む。超過 1 million events あたり $0.60 | 7 日         |

課金単位は request 数ではなく書き込まれる log event 数です。Traces は確認日時点では beta 無料で、**2026-10-01 から**各 span が一つの observability event として Workers Logs と共通の枠・料金に算入される予定です。同料金表の保持期間も Free 3 日 / Paid 7 日です。自動 span と custom span を含む実数で費用を見積もり、施行時に公式条件を再確認してください。[Workers Logs の料金・保持期間](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#pricing) / [Traces の料金](https://developers.cloudflare.com/workers/observability/traces/#limits--pricing)

保存ログ・trace は短期の障害調査用で、長期監査記録にはしません。共有時は上記プライバシー契約に従い、画面・tail・標準属性に含まれ得る具体的 URL、ID、SQL、認証情報などを除去します。Cloudflare 標準属性の承認済み例外は独自 payload への転記を許可するものではありません。README には生の telemetry や金額・入力値を貼らず、確認日時、環境、deployment version、検索条件、件数・指標、判定と制約だけを記録します。

### 受け入れ・配備後確認結果

**2026-09-13 確認。preview の受け入れは合格、本番の過去配備前後比較は未完了です。** 認証済み Dashboard で、[PR #419](https://github.com/sh4869221b/yosan-flow/pull/419) の操作時に保存されたログ・trace を開き直しました。その後、両アプリの Access 認証を通過し、preview に不正金額と linked 確認要求の検証リクエストを各 1 件送信しました。保存内容の変更・reset・配備は行っていません。

`wrangler deployments list` と Dashboard で確認した現行 version は、preview が `f1b3b434-bc80-4f78-b05a-f829229708f9`（配備作成 2026-09-13T02:31:50.636Z）、production が `98f6c31c-6368-4e2b-8da4-18720466fcbb`（2026-09-13T02:40:54.690Z）で、それぞれ 100% 配信でした。preview の binding `DB` が参照する D1 は `yosan-flow-preview` です。

| 対象                                  | 操作・取得条件                                                                                                                                          | 確認結果・制約                                                                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 両環境の設定                          | Worker の Settings → Observability                                                                                                                      | Workers Logs / Traces が有効、各 sampling 100%。invocation logs・logs persist・traces persist の3項目も有効。Free 200K events / 日の表示を確認。保持期間は上記公式資料の値                                                                    |
| preview の終端ログ                    | UTC 2026-09-13 02:30–02:40（画面 JST 11:30–11:40）、Events で `event = "operation.completed"`、Visualizations で Count                                  | 11 件。別の確認操作でも Events 11 件と Count 11 を再確認。業務 outcome は success 8、validation 1、conflict 2。UI の「11 Success」は業務成功 11 件を意味しない                                                                                |
| preview の失敗ログ                    | 同じ窓で終端ログを展開                                                                                                                                  | validation は 400 / `INVALID_AMOUNT`、conflict は確認要求 409 / `PERIOD_BOUNDARY_CONFIRMATION_REQUIRED` と古い確認の 409 / `PERIOD_UPDATE_CONFLICT`。保存内容不変・確定前の範囲不変は、後述の新しい検証リクエストで確認                       |
| preview の障害検索                    | 同じ窓で調査入口 2・3・4 の条件文字列を個別に実行                                                                                                       | unexpected_error、HTTP 5xx、runtime 非 `ok` は各 0 件、クエリエラーなし。障害再現ではなく保持窓内の検索結果。非 `ok` の個別分類値は未検証                                                                                                     |
| preview の業務 span / D1 / privacy    | 同じ窓、version `f1b3b434` の終端ログから「呼び出しを表示」/「トレースを表示」                                                                          | 下表の八種・計 24 custom spans と実 D1 親子関係を確認。確認した業務 span の独自属性は `app.operation` / `app.route` のみで固定値に一致                                                                                                        |
| Query Builder の CPU / wall time 集計 | preview UTC 04:12–04:16（画面 JST 13:12–13:16）、追加 Filter なし。Visualizations → 計算「中央値」→ `$workers.cpuTimeMs` / `$workers.wallTimeMs` を選択 | CPU 中央値 3 ms、wall time 中央値 34 ms をグラフ・結果表で確認し、別の確認操作でも再確認。Worker の同時間窓全体で、version / route の追加絞り込みなし。初回のキー取得・クエリエラーは後続操作で解消。P95 はメニュー候補の確認のみで集計未実行 |
| preview tail                          | 上記 `--env preview --format pretty`、Access 認証後の GET                                                                                               | `yosan-flow-preview` に接続し、対応する GET の `Ok` を 1 件受信。60 秒以内に Ctrl-C 終了（exit 130）                                                                                                                                          |
| production tail                       | 上記 `--env production --format pretty`、Access 認証後の GET                                                                                            | `yosan-flow` に接続し、対応する GET の `Ok` を 1 件受信。60 秒以内に Ctrl-C 終了（exit 130）                                                                                                                                                  |
| 両ホストへの GET `/`                  | Access 認証後の通常 reload。preview UTC 04:12:50.193、production 04:13:25.272                                                                           | 両方で HTTP 200 とアプリ見出し 1 件を確認。初回の匿名 403、その後の Access ログイン HTML（最終 200）とは別試行で、認証済みアプリ到達を確認                                                                                                    |

preview の保持窓内 custom span 数は次のとおりです。全件が同じ preview version `f1b3b434` で、囲む処理と属性の契約は上記一覧を参照してください。

| Custom span                                 | 件数 |
| ------------------------------------------- | ---: |
| `summary.calculate`                         |   10 |
| `api.budget_period.update`                  |    4 |
| `api.budget_period.create`                  |    2 |
| `api.budget_period.linked_boundary.confirm` |    2 |
| `api.budget_period.linked_boundary.propose` |    1 |
| `api.daily_total.upsert`                    |    3 |
| `api.history.update`                        |    1 |
| `api.history.delete`                        |    1 |

代表の linked PUT trace は 135 ms、更新親 span 134 ms、confirm 子 span 56 ms、その D1 run 32 ms、summary 子 span 39 ms と D1 read 18 / 20 ms を実画面で確認しました。親子の時間は重なるため合算しません。不正金額の upsert span は 0 ms 表示で、D1 span はありませんでした。これらは保持 trace の検証であり、現在の保存値を GET で検証した結果ではありません。

以下は同日の Access 認証後に専用の既存検証期間へ送った 2 件です。上記 UTC 02:30–02:40 の 24 spans とは別の時間窓で、両終端ログの version は `f1b3b434` でした。

| 検証操作（UTC）                                          | 応答・保存内容の確認                                                                                                                              | 新しい終端ログ・実 trace                                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 04:14:24.867、不正金額の日次加算 POST                    | 400 / `INVALID_AMOUNT`。前後の summary GET はともに 200、JSON が一致し保存内容不変                                                                | ログ 04:14:24.793、`day.add` / `validation` / 400。upsert span 0 ms、D1 span なし                                            |
| 04:14:45.985、linked 検証期間の終了日を 1 日延長する PUT | 409 / `PERIOD_BOUNDARY_CONFIRMATION_REQUIRED` と proposal。前後の全期間 GET はともに 200、JSON が一致し確定前の範囲不変。確認リクエストは送信せず | ログ 04:14:45.916、`period.boundary.propose` / `conflict` / 409。update 100 ms → propose 66 ms → D1 read 4 spans、write なし |

production は Metrics の分単位で選択できる窓を使い、データの可用性を調べました。以下は厳密な配備前後各 15 分の計測ではありません。

| UTC 2026-09-13 の窓 | Invocations / version             | CPU / wall time / リクエスト期間                    | 判定                                                                                    |
| ------------------- | --------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 02:25–02:40         | 0 件                              | 時間データなし                                      | 比較用標本なし。error 率を 0/0 = 0% としない                                            |
| 02:40–02:56         | 旧 version `faae0ee9` の 1 件のみ | CPU 119 ms、wall time 594 ms、リクエスト期間 594 ms | 現行 `98f6c31c` の標本なし。旧版 1 件の表示値で、現行版の性能・配備後値として採用しない |

production Metrics の「リクエスト期間」には P50 / P90 / P99 / P999 カードがあり、Smart Placement 未有効の案内だけで取得不能とは判定しませんでした。ただし、上記の過去配備に対応する窓には現行 version の標本がなく、CPU / wall time / request duration と runtime errors / 率・HTTP 5xx / 率の前後比較は未完了です。その後の現行版の通常 GET 到達と tail 受信は上表のとおり確認済みで、両 tail の残存セッションはありません。

未完了項目は production の過去配備前後比較です。preview の受け入れ合格と現行 production への到達確認で比較窓の欠損を置き換えず、「回帰なし」や #338 / 親 #257 の完了とは扱いません。

## D1 migration 運用メモ

今後の schema の正本は `src/lib/server/db/schema.ts` です。Drizzle Kit で SQL と snapshot / journal を `migrations/` へ生成し、D1 への適用には環境別のスクリプトを使います。request path に runtime migrator / DDL は追加しません。

```bash
# schema.ts を変更した後、内容がわかる名前で生成する
pnpm db:generate --name describe_schema_change
pnpm db:check
# SQL・snapshot・journal をレビューしてからローカルだけへ適用する
pnpm wrangler d1 migrations list DB --local
pnpm run cf:migrate:local
```

- 生成された SQL と `migrations/meta/` を schema の変更と同じ PR に含めます。データ移行などの手書き SQL が必要なら `pnpm db:generate:custom --name describe_data_change` を使い、生成された空の SQL を編集します。
- `0001_initial.sql` / `0002_reset_to_budget_periods.sql` は既存履歴として変更・移動・再生成しません。`0002` は table を削除するため、既存 DB で再実行してはいけません。
- 最初の Drizzle migration は `20261002021516_legacy_baseline.sql` です。既存 schema の snapshot を記録しますが、SQL は `SELECT 1` だけで業務 table / data を変更しません。空 DB は legacy 2本 → baseline、両 legacy 適用済み DB は baseline だけを適用します。
- 生成名の timestamp prefix と全環境共通の flat `migrations/*.sql` により、cf と Wrangler は legacy → baseline → 後続 migration の順で認識します。Drizzle journal は baseline から始まり、両 CLI 共通の適用履歴 `d1_migrations` とは別物です。
- 既存 DB は適用前に legacy 2本の記録を確認してください。業務 data があるのに `0001` / `0002` が未適用と表示される場合は中止し、履歴を調査します。履歴を削除・偽装したり `cf:reset:local` を upgrade 手順に使ったりしません。
- `pnpm db:verify` は `db:check` に加え、生成漏れ、履歴の改変、空 DB / legacy 適用済み DB の upgrade、schema / PK / FK / CHECK / 値 / rowid の保持と実 SQL 経由の API を検証します。専用 **Migration safety** CI job が必須の `Quality checks` に含まれます。Node SQLite と cf / Wrangler の local D1 の使い捨て DB だけを使い、普段のローカル DB や remote DB は変更しません。
- `db:check` 単独は Drizzle metadata の検査です。`db:verify` は ID・timestamp の生の git diff に頼らず snapshot の schema 内容と適用後の物理 schema を別々に比較します。既知の legacy nullable TEXT PK と無名 CHECK の違いだけを明示的に扱います。fixture は人工データであり、全ての実データに対する移行安全性を保証するものではありません。生成 SQL のレビューは引き続き必要です。
- schema / custom SQL のレビュー観点、baseline の制約、具体的な適用前確認は [migration policy](CONTRIBUTING.md#migration-policy) を参照してください。
- preview / production の適用は別途承認した作業として既存の `cf:migrate:preview` / `cf:migrate:production` を使います。この基盤の導入自体で remote DB へ適用しません。`drizzle-kit push` / `migrate` から D1 へ直接適用しないでください。

## Cloudflare 設定

- D1 binding 名は全環境で `DB`（`cloudflare.config.ts` と `wrangler.jsonc`）です。
- `cloudflare.config.ts` の型は `pnpm exec cf workers types --mode local-build` で `.cloudflare/types/index.d.ts` に生成できます。
- `wrangler.jsonc` の binding を変更したら、`XDG_CONFIG_HOME="$PWD/.tmp-xdg-config" pnpm wrangler types` と `XDG_CONFIG_HOME="$PWD/.tmp-xdg-config" pnpm wrangler types worker-runtime.d.ts --include-env false` を再実行してください。
- deploy 前に `env.preview` / `env.production` の `database_id` がプレースホルダ (`00000000-0000-0000-0000-000000000000`) のままでないことを確認してください。
- Cloudflare Workers Builds の Build Variable `PNPM_VERSION` は `package.json` の `packageManager` のバージョン部分（`pnpm@` を除いた値）に合わせてください。Renovate が `packageManager` を更新した際は、この Build Variable も更新してください。
- Cloudflare dashboard の Deploy command 例:
  - preview: `pnpm run deploy:preview`
  - production: `pnpm run deploy:production`
