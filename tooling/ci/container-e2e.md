# Container E2E

通常開発と非 E2E CI は既存 Node/pnpm のままです。ローカル、CI、手動 E2E
だけ、公式 Playwright Ubuntu image を使い、依存導入・smoke・build・verify・
cf・Vite preview・使い捨て D1・Playwright を同じ container/path で実行します。

## 実行

Linux x86_64/amd64、bash、プロジェクト定義の Node が必要です。
コンテナーの既定は Docker Engine と BuildKit で、GitHub Actions でも変更しません。Node は `.node-version`、pnpm は `package.json#packageManager`、
Playwright の解決版は `pnpm-lock.yaml` が正です。通常開発の手順は変えません。

```bash
pnpm test:e2e
bash scripts/e2e-shard.sh 1
bash scripts/e2e-shard.sh 2
pnpm test:e2e --grep 'budget'
```

CI と手動 E2E は `scripts/e2e-shard.sh` から同じコンテナーを起動します。
ファイル別の実測時間で第2グループを決め、同じ正規表現を第2グループには
`--grep`、第1グループには `--grep-invert` で渡します。リストにない新規・改名後の
ファイルも第1グループに入ります。配分を更新する際は、両方の実行結果が重複なく
`pnpm test:e2e` の全テストを網羅することを確認してください。
`pnpm test:e2e --shard=1/2` などは Playwright 標準の分割を引き続き使えます。

ローカルでは、Docker の代わりに rootless Podman を選べます。

```bash
YOSAN_CONTAINER_ENGINE=podman pnpm test:e2e
```

Podman は一般ユーザーで実行し、`--userns=keep-id` で成果物を呼出し元の
UID/GID で書き込みます。Docker 互換パッケージや Podman の API ソケットは不要です。
イメージとそのキャッシュは Docker とは別です。

標準入口は `scripts/e2e-container.sh` です。CI/手動 workflow も同じ入口を使い、
shard は別 runner、各１ worker で実行します。Playwright 引数は literal argv
として渡し、wrapper が workers=1 を固定します。`test:e2e:worker` は container
内部専用の Playwright command で、host 開発環境の代替入口ではありません。
ローカルでは suite 全体を実行し、元の build-before-migration path を使います。

E2E checkout に `.env*` / `.dev.vars*`（example 除く）がある場合は、内容を
表示せず実行前に拒否します。開発用秘密情報を削除せず、必要なら secret-free
worktree を使ってください。未コミット変更を試す場合も env file を含まない
作業領域が必要です。host の cloud token / app env は container に転送しません。
CI の E2E checkout は `persist-credentials: false` にし、Git token を残しません。
HTTP/HTTPS proxy URL を転送する場合は、host の flag の有無にかかわらず
container 内で `NODE_USE_ENV_PROXY=1` を設定し、bootstrap の native fetch に適用します。
host の環境や TLS/CA 設定は変更しません。Docker CLI は既存の
`DOCKER_CONFIG` を保持し、proxy/registry 設定を空の設定で置き換えません。
その設定や認証情報を build context / container へ mount しません。

```bash
git worktree add --detach ../yosan-flow-e2e HEAD
cd ../yosan-flow-e2e
# Node/pnpm はプロジェクト定義を使用する
pnpm test:e2e
```

workspace は生成物のため writable、外部 Git metadata は read-only で mount。
node_modules は呼出し元 UID が所有する専用 `.tmp-container-modules` に分離し、
実行後に回収します。host の開発依存を上書きせず、root の chown 操作も使いません。
pnpm store だけを別の専用 bind mount で再利用します。
一つの container を `/work/yosan-flow` で動かし、呼出し元 UID/GID を使います。
既存の CI prebuild SHA/run/attempt/job/cwd/Node/env/output digest/timing guard
は変更しません。CI だけ container 内で build 後に PREBUILT flag を設定します。
local-intent/reset token、local migrations、D1 分離、test inventory、Quality、
JSON/HTML/Wrangler diagnostics と７日の保持を維持します。remote D1 は使いません。

## 固定と配布元

`container/image.json` は公式 MCR Playwright Noble の readable tag と
linux/amd64 manifest digest を固定します。`e2e-container-config.ts` は package
range だけでなく lock の解決済み Playwright を読み、image tag と一致しない
変更、曖昧・未対応 lock layout を取得前に拒否します。smoke では installed
@test / Playwright / core、headless revision と実 browser version、FFmpeg
revision/executable と real video、日本語 font selection/screenshot を確認します。

Node tag は `.node-version` から組み立て、公式 `docker.io/library/node` の
`nodeDigest` 固定 executable を Noble に取り込み、実行版を再検証します。
pnpm の版・official registry archive の SHA-512 は既存定義と manager lock を
再利用する `scripts/pnpm-e2e.ts` で検証し、手作業の別 version 定義を持ちません。
取得済みの archive は `.tmp-container-store/manager-archives` に置き、毎回
lock の SHA-512 で照合してから展開します。不足分は並行取得します。
照合に失敗した archive は使用せず、実行を中断します。次回取得するには該当ファイルを削除します。
依存は frozen lock、release-age/supply-chain/build policy を維持します。

Noto CJK は `container/font.json` の exact package version、サイズ、SHA-256
で固定し、scoped fontconfig で Noto JP / DejaVu を選びます。pin は Ubuntu Noble
の署名済み InRelease → Packages.xz → fonts-noto-cjk の配布情報を照合済みです。
`e2e-font.ts` は official HTTPS archive、失敗時は official Azure mirror を使い、
各要求を本文取得も含め60秒に制限します。image pulls と並列に取得し、検証後だけ
cache に原子的に保存します。cache hit でも毎回サイズとSHA-256を照合し、破損時は
失敗にします。削除・再取得する場合も pin を緩めないでください。

Docker build context は Dockerfile、fonts.conf、font.json、検証済み font.deb
だけです。app checkout、node_modules、env、Git credentials、D1 state を COPY
しません。build 内でも hash / size / package / version を検証し、`dpkg -i` で
同一パッケージを導入します。APT index更新・font download はbuild中に不要です。
read-only build mount で Node/fontconfig/package を入れ、derived filesystem を
一つの layer にまとめます。browser / Japanese font / video smoke は毎回実行します。

[公式 Playwright Docker](https://playwright.dev/docs/docker) が配布元と対応
image を説明しています。digest は content identity で、publisher signature
の検証ではありません。以前の Nix trusted-cache signature verification と同じ
保証ではありません。OCI publisher signature/attestation は未検証です。
font package の内容も固定しますが、derived image 全体の独立 digest は固定して
いません。pin の更新時に署名済み配布情報を再確認する必要があります。各実行で
APT metadata を再取得する方式ではありません。kernel/engine/resource policy も
host に依存します。

## Cache と容量

Actions cache は `.tmp-container-store` の pnpm store と、独立した
`.tmp-container-fonts/*.deb` です。pnpm exact key は lock、Node、install policy、
OS/architecture を含みます。同じ Node / policy / OS / architecture なら過去の
lock の store も再利用し、不足分だけ取得します。`pnpm install --frozen-lockfile`
と integrity / release-age / supply-chain policy は毎回適用します。font/build
設定の変更で依存 cache 全体を無効にしません。font cache は font.json の hash
を key にし、約61.2MBの検証済みdebだけを保存します。依存lockの更新と独立です。
image は各 hosted runner で official registry の digest から取得し、build します。
Docker のその runner/local 内の layer cache は再利用しますが、image tar/gzip を
repository cache に保存・復元しません。比較用 workflow / artifact snapshot
transport は運用に持ち込みません。過去の Nix cache をこの PR で削除しません。

[draft comparison #527](https://github.com/sh4869221b/yosan-flow/pull/527) では、
元の image gzip 保存に約124秒、復元に34〜48秒、image snapshot は約1.06GB
かかりました。この移行ではその保存/転送をなくしますが、この新しい cache 方針
そのものを同条件の Nix より速いと主張しません。official base の不要 browser
も含む取得サイズ、registry availability/rate limits、初回font取得は残ります。

`.tmp-container-e2e/*-timing.json` は pulls/build/bootstrap/dependencies/smoke/
app build/test/total を記録し、manifest と image ID/cache-hit を timing artifact
へ常時保存します。失敗時は元の diagnostics と日本語 screenshot を保存します。
`vfs` driver は layer/container 全体をコピーし、overlay2 より disk を使う場合が
あります。ホスト設定・権限・sandbox・sysctl を変えて実行を通すことはしません。

## 更新と既存 PR

Playwright の解決版が変わったら、同じ release の official MCR tag/digest を
review して image.json と一緒に更新します。Node 更新も対応する official Node
digest を review し、binary/smoke/E2E を再検証します。pnpm は manager lock と
packageManager の更新を再利用します。font/Ubuntu 変更は package pin/config を
review。Ubuntuの公式archive keyringでInRelease署名を検証し、そこに記された
Packages indexのhashとpackage stanzaのsize/SHA-256を順に照合してfont.jsonを更新
してください。cache keyとlocal image keyもこのpinを含みます。`latest` や古い browser、host executable への自動 fallback はありません。

Playwright update は npm の要求版・lock の解決版と official image tag/digest を
同じ PR で更新して検証します。npm-only update は fail closed です。
重複する lock maintenance #526 は別 PR として扱い、更新後に rebase/再検証が
必要です。比較 PR #527 は独立した計測記録として扱います。

CachyOS では Ubuntu userland の隔離が目的ですが、今回の検証環境は cloud Linux
と hosted Ubuntu です。CachyOS、Podman/rootless、他 architecture は未検証です。

現在の待ち時間調査・pinの検証記録・変更の計測限界は [CI latency](latency.md) を参照してください。
