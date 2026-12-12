# Deadline Lens — Real-Time Sports Lab

**Created by Kato / 果糖**  
部門: Developer Tooling & Host Tools

**概要。** Deadline LensはQNXを使ってリアルタイム処理の性能回帰を再現・観察・診断し、条件をそろえて比較して再発を防ぐための開発者ツールです。

## 開発のきっかけ

速さだけでは、間に合いません。平均遅延が短くても、待機している一つのスレッドは何度も期限を超えることがあります。原因を入力ごとに説明し、開発者が実験を再現して次のビルドを判定できる道具を作りました。

## 機能

QNX上で固定優先度と優先度継承ありを同じ入力で比較できます。Deadline Doctorは原因候補を入力IDと観測値に結び付け、Time Microscopeで起床、送信、サーバー処理、応答、期限を見比べます。生ログ、CSV、日英レポート、SHA-256付きExperiment Capsuleを保存し、同じ条件の次回ビルドをCIで判定できます。Sports ArenaではQNXが採点し、ロボット・搬送教材は選択したタイミングを図解します。

「自分のQNXプログラムを分析」では、CとC++から利用できる独自計測ライブラリを組み込み、単調時計のイベントを固定容量のRAMに記録します。実験後のJSONを読み込めば、組み込み実験と共通の診断、比較、レポート、性能ゲートを使えます。独立した周期センサーとネイティブIPCサービスの両方で、この手順を実証しました。

## QNXの利用

WindowsのNode.jsサービスがQNX SDP 8.0でビルドしてQEMUを起動します。ゲストはFIFO、固定優先度チャネルと優先度継承、単調時計、`MsgSend`、`MsgReceive`、`MsgReply` を使用します。Recovery Labでは専用の子プロセスにパルスを送り、`TimerTimeout`を観測した後、子サーバーを立て直して最初の応答まで測ります。

## 実測値と範囲

QNX 8.0.0、QEMU 1 vCPU、期限10 ms、競合CPU負荷12 msの従来の実験では、実行順を入れ替えた2組で固定優先度120件から継承あり1件に減り、IPC p99は12.646→0.401 ms、12.470→0.351 msでした。残った2件は起床時点で期限を過ぎていました。RC2の独立センサーは各120入力で、無負荷0件・1件、負荷あり15件・16件でした。独立IPCは36件から0件に減り、最大IPC応答は13.112→0.343 msでした。同一条件の無負荷同士でも厳格なゲートは1件の超過を検出しました。Recovery Labの再測定5回の中央値は19.239 msでした。数値はこのVM構成での測定です。時系列の出所はアプリケーションイベントです。

## 学び方

10レッスンの日英Codelabで、周期処理、計測コードの追加、期限超過の診断、再計測、CI、専用サーバーの復旧を順に試せます。生成AIは開発・検証・資料作成を支援しました。製品内の診断は明示したルールと観測データに基づきます。

## 復元版の計測

復元ソースのライブ比較では、固定先行で120/120→1/120件（IPC p99は12.726→0.415 ms）、継承先行で120/120→0/120件（12.495→0.347 ms）でした。無負荷対照にも起床遅延による超過が1件ありました。独立IPCの36標本でのp99は観測最大値です。同一条件のセンサー性能ゲートの不合格（終了コード2）も生データと一緒に保存しています。QEMU上の計測であり、物理QNXターゲットの性能、カーネルトレース取得、M5StickC PLUS2の実機動作は未検証です。

ソースの[ネイティブIPCとチャネル設定](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/native/guest/deadline_lens.c#L283)、[独立IPC](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/sdk/examples/ipc_control.c#L34)、[SDKの単調時計](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/sdk/deadline_lens.c#L13)、[復旧要求](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/qnx-draft/recovery_lab.c#L97)、[実測ログ](https://github.com/takkaspringer/deadline-lens/blob/9870286af3f8e53e412415c005b3a90fb9894fa6/evidence/rc2/README.md)を参照できます。

[Source repository](https://github.com/takkaspringer/deadline-lens) · [Browser demo](https://takkaspringer.github.io/deadline-lens/) · [Video](https://youtu.be/jLJreM3HHSQ) · [English Codelab](https://takkaspringer.github.io/deadline-lens/docs/codelab-en.html) · [日本語Codelab](https://takkaspringer.github.io/deadline-lens/docs/codelab-ja.html)
