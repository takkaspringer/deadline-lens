# Submission checklist

## Deadline and public fields

- Category: Developer Tooling & Host Tools. The deadline is December 15, 2026 at 14:00 EST (December 16 at 04:00 JST). Internal goal: December 15 at 21:00 JST.
- After owner review, approve the proposed MIT license for code the owner has the right to license. Publish the contents of the Source Candidate ZIP to a repository such as `deadline-lens`. Include `README.md`, QNX 8.0 build/runtime requirements and tests. Upload the approved demonstration publicly to YouTube and enter its link. The rules ask for a video under three minutes with the software running on its intended platform, plus English materials or translations.
- Use `submission/DEVPOST_EN.md`, `assets/cover-rc2.png`, and the approved `captures/` screenshots. Publish the contents of the **Public Demo** archive to the chosen GitHub Pages directory. Use `docs/codelab-en.html` for the English tutorial URL, with the link to the Japanese tutorial beside it. The QNX 8.0 task tutorial and intended platform demonstration support Best Codelab / Tutorial and Best use of QNX-specific Technologies. The rules limit each project to one overall, one bonus and one community choice prize.
- Verify links in a signed-out window, select the category, complete the required fields and submit before the cutoff. Only the owner performs publication and submission.
- If a blocking problem is found, use the preserved RC1 with its own release documents and footage. The exact fields of the authenticated submission form still require owner review.

[Official Devpost rules](https://qnx.devpost.com/rules)

## Evidence for the four judging criteria

| Criterion | What to show |
|---|---|
| Technological Implementation | Buildable QNX guest, native message passing and both priority policies. Reproduce a 120-sample comparison and a recovery timeout. |
| Design | Four task-focused entry points, visible source labels, matched samples, bilingual guides and keyboard/touch controls. |
| Potential Impact | Instrument an independent QNX process, diagnose a miss, share a capsule and gate later builds under comparable conditions. |
| Innovation & AI Creativity | Combine controlled native scheduling, per-input diagnosis, portable evidence and a sports interaction that surfaces deadline overhead. Disclose AI-assisted development and deterministic diagnostics. |

## Owner’s final checks

- Launch QNX, run One-Click Diagnosis, inspect one input and download one capsule. Open the recorded path with the server closed.
- Import the two SDK sensor logs in the Measurement Kit. Check their input IDs, report and release gate outputs. The comparison with different loads is useful for diagnosis. The like-for-like idle captures demonstrate the gate.
- Play with A/L and touch. Select 30/60 seconds, compare scores only within the same scoring engine, and review the automated return in exhibition mode.
- Play the final clip and switch subtitles between English and Japanese. Confirm the host commands and visible timing match the actual run.
- Review the MIT notice, asset origins and approved public archive. The writable working copy contains local logs, build products and optional firmware binaries; take public source from the curated source ZIP.
- MIT would allow use, modification, redistribution and sale of the covered code if copies retain the copyright and permission notice. It includes a warranty disclaimer. Confirm rights to the included application, documentation and visuals before approving this candidate. Users obtain QNX SDP, QEMU and optional firmware dependencies independently under their respective terms.
- If testing the M5StickC PLUS2, first identify and back up its current firmware. The board build has succeeded; only proceed with optional flashing and pairing when you have decided to replace the current application.
