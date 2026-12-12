# Deadline Lens architecture

```mermaid
flowchart LR
    B[Browser: Lab and Arena] -->|Loopback HTTP and SSE| H[Windows Node service]
    H -->|Replay or action over COM1| G[QNX 8.0 guest · QEMU TCG]
    G -->|MsgSend| C[QNX channel: fixed or inherited priority]
    C -->|MsgReceive| S[Server workload]
    S -->|MsgReply| G
    G -->|Guest-clock samples and scores| H
    X[Independent QNX application] -->|C or C++ markers| I[Deadline Lens SDK · bounded RAM]
    I -->|Export after measurement| J[Versioned instrumentation JSON]
    J -->|File import| A
    H --> E[Raw JSON and CSV]
    E --> A[Doctor · Microscope · Quality gate]
    A --> K[Experiment Capsule and report]
    E --> P[Static demo: recorded evidence]
```

The host keeps source and operation IDs, and the guest owns IPC, scoring and measured timestamps. The guest clock is relative to each arm. The host UTC timestamps are experiment metadata. Time Microscope shows observed application stamps and inferred intervals. Recovery Lab uses a separate dedicated child process. The robot and conveyor animate selected timing as educational illustrations.

An external program can run independently of the lab service. Each SDK session uses its own monotonic origin and retains its input IDs. The browser aligns runs relative to scheduled releases. The importer validates clocks, units, workload and completion metadata before comparisons. The gate checks equivalent conditions before applying budgets.
