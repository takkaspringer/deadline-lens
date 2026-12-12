# RC2 measurement evidence

The SDK captures, strict sensor gate failure, overhead sample arrays, live A/B and recovery are retained as recorded. See [test results](../../TEST_RESULTS.md) for the QNX and QEMU setup. The IPC p99 at 36 samples is the observed maximum.

Use the CLI to verify the original JSON and regenerate an Experiment Capsule analysis.

```sh
node tools/cli.mjs capsule-open evidence/rc2/sdk-verified/sdk-sensor-pair-capsule.json --format json
node tools/cli.mjs compare evidence/rc2/restored-native/fixed-first-120.json
```
