# Setup and reproducibility

## Live prerequisites

Windows x86-64, Node.js 22+, QNX SDP 8.0 with a deployed license, and a QEMU for Windows install with a `share` directory. The tested environment used GCC 12.2.0 and QEMU 10.2.0 with TCG, one vCPU and 256 MiB. Cross-build products and local diagnostics live in per-run directories under `native/vm` and `native/logs`. Obtain the SDK and QEMU independently. Use the [QNX SDK instructions](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.qnxsdp.quickstart/topic/install_host.html) and [QEMU downloads](https://www.qemu.org/download/).

```powershell
node tools/start-live.mjs --sdp 'D:/path/qnx800' --qemu 'D:/path/qemu' --port 4197
```

Open `http://127.0.0.1:4197/REVIEW.html`. Use **Reconnect QNX** after a boot failure. Review the newest local build and serial diagnostics if needed. The launcher binds only to loopback and starts a guest without a network interface. `Ctrl+C` stops the launcher and guest. Use the static archive if you only need playback and offline analysis.

The CMD launcher will discover an existing `tools/qnx800` and `tools/qemu` in a parent directory. When your installed tools are elsewhere, give their paths as `--sdp` and `--qemu` options.

## Tests

```powershell
node --test tests/*.test.mjs native/tests/core.test.mjs
node ci/verify-examples.mjs
node tests/verify-qnx.mjs http://127.0.0.1:4197
```

The native verification suite records independent A/B arms in both orders and runs the unload control. Leave the arena and other native experiments idle during measurement. The strict policy may correctly fail when the VM encounters a wake delay. For QNX-specific smoke verification, call `node native/scripts/run-qnx-lab.mjs --sdp <qnx800> --qemu <qemu>`. Its boot image probes RR, FIFO and native IPC separately from gameplay.

For a separately built application's QNX measurements and SDK overhead, run the two host commands in [the instrumentation guide](docs/instrumentation.md). The Measurement Kit contains a captured run, its raw files and its regenerated reports.
