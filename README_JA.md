# Deadline Lens — Real-Time Sports Lab

**Award Edition · 0.3.0-rc.2**  
Created by Kato / 果糖 · QNX Global Hackathon 2026 · Developer Tooling & Host Tools

**速さだけでは、間に合わない。** QNXの期限超過を再現し、原因を調べ、次のビルドの性能悪化を検出します。固定優先度と優先度継承の比較に加え、独自の計測SDKで自分のC/C++プログラムも分析できます。

[Browser demo](https://takkaspringer.github.io/deadline-lens/) · [English Codelab](https://takkaspringer.github.io/deadline-lens/docs/codelab-en.html) · [日本語Codelab](https://takkaspringer.github.io/deadline-lens/docs/codelab-ja.html) · [紹介動画（YouTube）](https://youtu.be/jLJreM3HHSQ)

## 起動

- **Windowsライブ版。** ライセンスを設定したQNX SDP 8.0とWindows版QEMUを用意します。確認環境はNode.js 22.23.4、GCC 12.2.0、QEMU 10.2.0 TCG（x86-64、1 vCPU、256 MiB、ゲストネットワークなし）です。`node tools/start-live.mjs --sdp <qnx800の場所> --qemu <QEMUの場所>` を実行し、`http://127.0.0.1:4197/` を開きます。QEMUのフォルダには `qemu-system-x86_64.exe` と `share` が必要です。ライセンス格納先が標準以外なら `--configuration <場所>`、ポート競合時は `--port <番号>` を指定します。終了は `Ctrl+C` です。
- **静的・オフライン版。** 静的ZIPの `Open-Offline-Demo.html` を開きます。**保存済みQNXの比較を開く** で実測記録を再分析できます。模擬プリセットとブラウザ採点は出所を表示します。
- **テスト。** `node --test tests/*.test.mjs native/tests/core.test.mjs` でNode.jsテスト、`node ci/verify-examples.mjs` でCIサンプルを実行できます。手順は[日本語Codelab](docs/codelab-ja.html)にあります。

## 使い方

1. **審査員デモを開始**。QNXが接続済みなら短いA/B計測を開始し、78秒のデモで用途を紹介します。静的版は保存済みQNX記録を使用できます。
2. **開発ラボを開く**。One-Click DiagnosisでCPU負荷または無負荷対照を選びます。Deadline Doctorで根拠と候補を読み、Time Microscopeで同じ入力IDを比較します。結果を基準として保存し、性能ゲートまたはExperiment Capsuleから再分析できます。
3. **スポーツアリーナで遊ぶ**。ライブ版はQNX採点です。A／Lキーとタッチパッドで、30／60秒のソロ・リレー・ランキング対象外の練習を遊べます。展示モードは結果表示後に準備画面に戻ります。
4. **自分のQNXプログラムを分析**。独立した周期センサー／IPCサービスの実測例と自作アプリのJSONを開けます。[SDKのビルド・API](docs/instrumentation.md) · [10レッスンの日本語Codelab](docs/codelab-ja.md)

Windowsホストはビルド、操作、検証、集計と保存を担当します。QNXゲストはネイティブIPC、固定優先度／優先度継承、採点と単調時計での計測を担当します。時系列の出所はアプリケーションの打刻です。カーネルトレースの採取は保留です。ロボット・搬送画面は教育用シミュレーションです。[テスト結果](TEST_RESULTS.md) · [ライブAPI](docs/live-api.md) · [AI利用開示](AI_USAGE.md)
