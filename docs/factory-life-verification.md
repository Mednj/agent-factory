# Factory Life verification

Verified locally on Windows on 1 January 2027, using Node 22.16.0 and the user's RTX 3060 Laptop GPU (6144 MiB). Work is confined to `feature/ollama-factory-life`; `main` and the existing running factory were not modified.

## Visible activity follow-up

The original demo continuously marks fake engineering agents busy. The default engineering-priority guard consequently postponed automatic Factory Life forever. This is now a demo-only exception; real engineering work retains priority. Enabling or resuming an agent brings forward the next eligible generation, with individual cooldowns and the RAM guard still enforced.

Office routines are now visible independently of inference: staff take short coffee breaks and enabled specialists walk through departments with role-specific props. Conversations use bounded playback that pauses behind menus, in background tabs and on other floors. A compact Watch button navigates to the activity and replays the latest conversation. Specialist visitors can display the latest report headline for their department.

On the isolated preview at port 4759, all seven enabled switches, the selected IQ4_XS model and all 23 saved stories survived the restart. A subsequent automatic IQ4_XS request generated and saved a fresh three-person conversation in **29.7 seconds**, including **17.5 seconds loading**, with 582 prompt tokens and 115 output tokens. Browser inspection confirmed speech bubbles, readable captions, staff walking and specialist visitors. The existing factory at port 4747 continued returning HTTP 200; the remote `main` reference remained unchanged.

The prompt no longer quotes recent character remarks as memory, and an otherwise valid conversation can retain two fresh speakers after removing one repeated line. The final `npm test` run passed **111 tests**, zero failures, followed by all smoke checks passing. The focused run passed **38 tests**, including playback timing and bounds, demo versus real-worker priority, activation timing, individual switches, approval precedence and partial repetition handling. Settings and history now persist across preview restarts with a dedicated `--demo-home` folder. This folder must be separate from real factory data because demo sample boards are seeded at startup.

## Persistent rooms and activity-driven visits

Returning from the building view previously deleted the cached room, recreating everyone at the entry point. The room now remains alive across navigation, including offscreen movement. Initial residents are placed at their desks or coffee spots; newly observed members enter once. The repeated specialist patrol and arrival/wait/arrival loop have been replaced with a visit tied to an active report request or a newly published report. An existing specialist stays on site for another request in the same room, and old reports do not trigger fresh arrivals after a page load. Reset immediately clears active simulation visits.

The focused checks passed **44 tests**, including the actual room synchronization and movement functions with rendering stubbed, membership baselines, one-time arrivals, coffee-to-desk movement, expired offscreen arrivals, room reconstruction, specialist request completion/cancellation/reset, and one-time departure. Browser inspection confirmed navigation from api-gateway to the building and back, and a separate round trip for web-shop: existing employees remained at their desks or in the lounge, with no group entrance from the door. A manual IQ4_XS audit then produced “Telemetry Limits Require Executive Verification” and triggered the auditor's on-floor visit. No browser errors were reported during these checks. All 42 stories present before the preview restart and all saved settings were retained; the normal factory on port 4747 continued returning HTTP 200.

The first full run encountered an `EBUSY` Windows directory lock in HTTP-test cleanup. The test now waits for child-process stream closure and permits a longer bounded retry for deleting its verified temporary folder. The final complete rerun passed **117 tests**, zero failures, followed by all smoke checks passing.

## Automated and UI checks

The initial manga-balloon presentation change passed JavaScript syntax checks and the **six playback/API regression tests**. The running preview was reloaded in the in-app browser and inspected visually: paper balloons followed Hana and Wanda, a prior speaker's line remained visible in a softer balloon, Pixel FM used the same balloon treatment, the project card stayed clear after the positioning fix, and opening the Factory Life menu removed the balloons. No browser errors were reported during this check. This frontend change required no server restart or settings/history changes. The full-suite results below describe the preceding implementation and visible-activity runs, rather than a new full-suite run for the styling change.

After appearance feedback, the bubbles were redesigned with smaller rounded shapes, plain left-aligned type, a single-line speaker header and short pointers capped at 16 CSS pixels. Nearby placement replaces the earlier distant stacking, and secondary bubbles yield when they would overlap or need a long tail. Speaker-state changes now invalidate the cached measurement before placement. Syntax checks and the same **six playback/API regression tests** passed. The isolated preview was reopened with its saved data, reloaded in the in-app browser and inspected on the factory floor; the compact bubble stayed beside Hana with her full quote visible. The browser reported no errors during that check. This was a frontend styling/layout revision, not a new full-suite run.

- `npm test`: **102 tests passed**, zero failures, followed by all smoke checks passing. This includes the existing engineering, review, deployment, task-board, night-shift, transcript and attachment regressions.
- The final focused Factory Life run: **29 tests passed**, zero failures. Coverage includes real HTTP mock Ollama responses, serial queueing, cancellation, inactivity release, installed-model discovery, local-only addresses/models, malformed output, evidence validation, rate limits, low-RAM deferral, bounded memory, stale-result/reset races, persistence, corrupt-store recovery, culture scoring, competitions, monthly awards and local-only voices.
- HTTP integration starts the real factory with isolated sessions and a mocked Ollama server. CEO actions require the existing order key. Gossip and reset leave the real task-board file unchanged. Restart retains settings and personalities; invalid simulation storage does not prevent the core factory starting.
- Chrome checks covered the CEO panel, discovered IQ4_XS/IQ3_XS model choices, editable context/settings controls, all specialist cards and scenario controls, newspaper filtering, employee cards and fictional conversation history. The existing pixel-art canvas and operational controls remain in place. Optional radio voice selection is mocked in automated tests; audible speech quality was not evaluated.

## Actual Ollama checks

Ollama at `http://localhost:11434` was reachable and returned both installed models:

- `hf.co/Qtensor/Qwen3.5-9B-qtensor-GGUF:IQ4_XS`
- `hf.co/Qtensor/Qwen3.5-9B-qtensor-GGUF:IQ3_XS`

Actual inference used 4096 context tokens, at most 384 output tokens, temperature 0.7 and four CPU threads. These tests generated dialogue and reports about demo/synthetic factory activity, not the user's real projects. No paid provider or engineering agent was invoked.

All seven agents produced validated IQ4_XS outputs during live checks: gossip, newspaper, audit, HR ceremony, Advocate advice, Game Master competition and radio bulletin. Approximate request times in one sequence were 26.4 s, 17.3 s, 23.1 s (the accepted audit in a separate run), 13.5 s, 14.0 s, 18.9 s and 14.2 s. Most later calls reused the loaded model. Short structured prompts reduced load, but generated prose was not consistently polished. Some drafts were skipped for numeric validation or incomplete output. Validation passing does not prove a fictional statement is a real project fact; the evidence section is the factual source.

An IQ3_XS gossip check also succeeded: **27.1 s** including **17.2 s loading**, 404 prompt tokens, 124 output tokens and **14.3 output tokens/s** as reported by Ollama. Sampled factory API latency during that run was **10–36 ms**. Several early IQ4_XS gossip checks succeeded in approximately 21–26 seconds, with sampled API latency at or below 18 ms. These are small samples of responsiveness, not proof that the model never affects other applications.

With a 10-second test keep-alive, `/api/ps` returned no loaded models after the subsequent idle wait. Pausing inference explicitly released the model. The shipped default keep-alive remains 60 seconds.

## Hardware observations and limitation

Memory was sampled with `/api/ps`, `nvidia-smi` and Windows process working-set/private-memory counters. They measure different things. `/api/ps` reports loaded-model footprint and `size_vram`; these are not total application RAM or total device allocation. See the [Ollama running-model API](https://docs.ollama.com/api/ps).

| Observation | Measurement |
|---|---|
| IQ4_XS model VRAM reported by Ollama during successful inference | About 3666 MiB |
| IQ3_XS model VRAM reported by Ollama during successful inference | About 3672 MiB |
| Total GPU use sampled during the successful IQ3_XS run, including other applications | Up to 5866 / 6144 MiB |
| IQ3_XS sampled Ollama/llama-server process working sets combined | About 1398 MiB |
| IQ3_XS sampled combined private committed memory | About 6395 MiB |
| One successful IQ4_XS residency observation, combined process working sets | About 3195 MiB |
| Same IQ4_XS observation, combined private committed memory | About 8422 MiB |
| Free system RAM observed during one model residency | Approximately 621–729 MiB |

**The 6 GB hardware target is not guaranteed.** Physical working sets were below that target in these observations, but private committed memory exceeded it and the GPU had little spare capacity. Private committed bytes can include paged allocations and are not the same as physical RAM usage.

One later IQ4_XS reload failed inside Ollama's `llama-server` with an HTTP 500 CUDA/Windows runner error. During that failed load, combined private committed memory was sampled near **12895 MiB**. Factory API samples remained **5–12 ms**, the application returned the error, and `/api/ps` later showed no model loaded. Factory Life neither switched providers nor changed Ollama's installation or system configuration. The provider now gives a concise CUDA/memory error with local model/context options.

A subsequent, explicitly requested IQ3_XS test returned normally from Ollama in 17.2 seconds. It repeated an earlier fictional line, so the conversation was discarded by the repetition check. The model then unloaded. This was an explicit model-selection test, not automatic fallback.

Keep the conservative defaults, watch available RAM and GPU use on the actual workload, and select the installed IQ3_XS variant or a smaller local model/context if needed. Automatic inference defers below 1 GiB available system RAM and yields to active engineering by default; manual generation is an explicit exception. This guard is sampled and cannot prevent every load-time allocation failure. Long-duration stability, every configurable model, and every combination of concurrent applications have not been verified.

## Reproduce

On this feature branch, run `npm test`, then `npm run demo`. Open **Factory Life**, enable the desired creative agent and choose an installed local model. Use **Generate now** and the history/evidence filter to inspect results. Watch measured activity in the panel and, on this NVIDIA/Windows machine, compare it with:

```powershell
nvidia-smi --query-gpu=name,memory.total,memory.used,utilization.gpu --format=csv
Get-Process -Name '*llama*' | Select-Object ProcessName,WorkingSet64,PrivateMemorySize64
Invoke-RestMethod http://localhost:11434/api/ps
```

Pause Factory Life after testing. No model is downloaded and no real project needs to run for these checks.
