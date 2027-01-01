# Factory Life

Factory Life adds fictional culture to the existing pixel factory, using only a locally installed Ollama model. Open **Factory Life** in the top bar, the CEO office, or Search. It starts **disabled**. Enable it and choose a discovered model; the preferred default is `hf.co/Qtensor/Qwen3.5-9B-qtensor-GGUF:IQ4_XS`. The existing IQ3_XS variant and other installed local models use the same provider. No models are downloaded automatically. The main branch and any separately running installation are unaffected by this experimental branch.

## Office Gossip

Employees and their floor manager exchange short fictional conversations about observed activity, or coffee during quiet periods. Speech in the factory is labelled **Fiction**. Idle employees can walk to the existing lounge; working agents stay at their desks and approval indicators take priority. Conversation history shows the observed facts separately. Click an employee, then **Personality & office interactions**, to read their persistent character card and recent interactions.

Use the compact **Factory Life · … · Watch** button at the bottom of the screen to go straight to the floor. Enabled specialists walk between departments with recognizable props, stop at the coffee area, meeting room, radio desk or server rack, and display their activity or latest local report headline. Staff take short coffee and conversation breaks based on sociability and friendships. These presentation routines use no inference and never issue operational commands. Reduced-motion mode keeps the visitors stationary.

Dialogue waits in a bounded playback queue until its floor is visible. Opening a menu or switching tabs pauses playback, so a model response cannot expire while you are reading settings. **Watch this conversation on the floor** replays a saved conversation. The demo also lets its fictional workers take breaks, because its simulated engineering activity runs continuously; real workers and pending approvals retain priority.

Conversations appear as compact, rounded speech bubbles with warm paper backgrounds, plain left-aligned text, colored speaker names and short pointers. Visiting specialists use the same style for their activity or local report headline. Placement favors nearby space around the character and avoids the project card and pending-approval indicators. At most two bubbles appear at once, or one on narrow screens. The previous speaker's line can remain briefly in a softer bubble when there is room; secondary remarks yield in crowded groups instead of stretching tails across the floor. Pointers stay within 16 CSS pixels. Bubbles hide behind menus, and the accessible live caption remains available without a second fixed subtitle box.

The observer uses status transitions, board-task state, tool failure counters and combined-test readiness. A stopped agent is only a stopped turn, not proof of completion or delivery. Initial observations seed a baseline instead of replaying old activity. No task text, transcript, tool input/output, source file, path, environment variable or credential is sent to creative prompts. Department labels are filtered; roles are mapped to a small vocabulary. Generated dialogue and compact personality memories are fictional.

## Local controls and limits

Every specialist is independently switchable. Only Office Gossip is selected by default; the others start off. Manual **Generate now** can run a selected specialist immediately. The history filter separates conversations, newspapers, reports and radio. Specialists use a common bounded report format with validated evidence refs and interview speakers.

| Creative agent | Automatic trigger / minimum cooldown | Output |
|---|---|---|
| Office Gossip | Observed activity or quiet periods / 3 min | Brief fictional employee conversations |
| Factory Journalist | Board milestones or combined-test readiness / 30 min | The Daily Pixel, with fictional commentary and interviews |
| Surprise Auditor | Failed attempts or high recorded output / 60 min | Speculative efficiency advice, measured evidence, imaginary coffee fines |
| HR Manager | Newly observed colleagues or milestones / 45 min | Welcome, interview, ceremony or fictional mediation |
| Devil’s Advocate | Failed attempts, waiting or review / 30 min | Conditional concerns and alternatives, explicitly unverified |
| Game Master | Quiet periods / 45 min | Competition, celebration, coffee shortage, challenge, inspection, award or incident |
| Factory Radio | Milestones, arrivals or quiet periods / 10 min | Pixel FM text bulletin; optional explicit playback using a local system voice |

The auditor knows only cumulative **written output tokens**, tool-step counts and model families for visible sessions. Input/cache tokens, billing, historical sessions and task complexity are unavailable. It cannot verify unnecessary expense or model suitability. Numbers in audit prose must come from supplied evidence; invented percentages and currency claims are rejected. The Advocate sees activity metadata, not actual code or design decisions, so it cannot make a code-review finding. Neither can start, stop, reconfigure or block any real job.

Radio is text-only by default. **Read with a local voice** reuses the app's speech controls but requires a browser voice with `localService: true`. It refuses remote voices, and never starts playback automatically or requests a microphone.

## Persistent fictional culture

Character traits, favorite topics and communication styles influence prompts. Short remarks form compact memories; relationships develop into friendships or friendly rivalries. Conversations grant culture XP, observed board milestones grant fictional ribbons and reputation, and participation can slightly develop confidence or sociability. Titles such as Coffee Scholar are purely fictional. Satisfaction is a simulation score, not a real employee assessment.

HR's **ceremony** selects the employee of the month from simulation participation, at most once per calendar month. Game Master's **competition** starts a 15-minute culture-points cup between known departments. Deterministic code scores observed milestones, resolves ties and records an imaginary cup; the model cannot choose operational effects or issue work. All these points, awards and titles are independent of `team.js`'s existing project experience and coins.

Each profile holds at most 12 relationships and eight awards. Culture stores at most 100 department records, 40 fictional events, 12 competitions and 12 monthly awards. Reset clears those records, conversations and pending generations, and resets culture XP and relationships while retaining current personality traits and settings.

- Global enable, inference pause and individual agent switches are independent. Pausing/disabling cancels active and queued requests. Disable freezes culture scoring; pausing inference still allows deterministic culture updates. Reset discards in-flight results as well as history.
- Automatic generation waits while real engineering agents work by default, and whenever available system RAM is below 1 GiB. Continuous fake work in demo mode does not block stories. Enabling or resuming an agent schedules the next eligible generation after about eight seconds; subsequent generations retain the configured frequency and individual cooldowns. Manual generation is an explicit exception to those automatic guards. It never waits inside the engineering execution path. The RAM check is sampled, not a hard memory cap.
- One inference at a time, at most four queued requests, 24 pending observations, 100 total stories/reports, 100 factual events, 512 deduplication keys and 256 character profiles. Each character has a short memory, not a growing transcript. Automatic prompts discard observations older than an hour. Per-agent cooldowns also apply to failed attempts so one failing specialist cannot starve the others.
- Defaults: 4096 context tokens, 384 maximum output tokens, temperature 0.7, four CPU threads, 60-second model keep-alive, 120-second request timeout, 180-second generation cooldown and 600-second idle-chat interval. Configure these under **Local model and frequency settings**.
- `/api/tags` discovers models and `/api/ps` reports loaded models every 30 seconds. Those checks do not load a model. Inference uses `/api/chat`, structured JSON and `think: false`; models unable to honor that API report an error. Bad or repetitive output is skipped, without paid retries.
- Addresses must be HTTP loopback. Missing models, cloud model tags and models reporting `remote_host`/`remote_model` are refused. There is no cloud provider, automatic fallback, tool calling, model pull, or workflow execution capability in this subsystem.
- Finite `keep_alive` lets Ollama unload after inactivity even if the factory exits. The scheduler also explicitly releases the model it used after inactivity, pause, disable or a model switch. Models already loaded by another application are not claimed merely by discovery. Ollama shares a runner for the same model across clients, so another client using that same model can influence residency.

The panel shows actual request latency, input/output token counts, load time and decoding rate when Ollama reports them. Loaded-model VRAM and total footprint come from `/api/ps`; factory-process RAM and free system RAM are separate metrics. Total model footprint is **not** an Ollama process working-set measurement. Staying within 6 GB VRAM and 6 GB additional system RAM is a target, not a guarantee: measure on the machine while using the selected model and context.

## Architecture and isolation

`life/ollama.js` owns HTTP, discovery, timeouts, cancellation, queueing and model residency. `life/observer.js` creates factual events from an allowlisted server projection. `life/personalities.js` builds deterministic character profiles. `life/registry.js` defines each specialist, structured reports and evidence refs. `life/telemetry.js` limits the auditor to known counters. `life/culture.js` contains deterministic fictional mechanics. `life/engine.js` observes, schedules, dispatches validated simulation results and bounds persistence. `public/life.js` uses the existing panel, pixel plates and character sprites; `public/life-stage.js` holds presentation routines and playback without network or operational access. `public/life-bubbles.js` positions accessible DOM speech balloons over the pixel canvas. Settings and versioned state live in `factory-life.json` within the normal factory data folder; the demo uses its own temporary data folder. Older gossip-only state is upgraded on load.

For a demo that retains its settings and history across restarts, launch `node launch.js --demo --demo-home <separate-preview-folder> --port 4759 --open`. Choose a dedicated preview folder: demo sample boards and other sample data are seeded there at startup. Do not point it at your real factory data folder. The normal factory and its default port remain separate.

The simulation has no callbacks to the operational runner, boards, permissions, git or deployment. Its only output is simulation state. All mutations use the existing order-key and same-origin checks. Fiction never enters operational conversations or task boards.

Run `node --test test/unit/ollama.test.js test/unit/life.test.js test/unit/life-stage.test.js test/unit/life-api.test.js test/unit/creative.test.js test/unit/culture.test.js test/unit/local-voice.test.js` for isolated HTTP mocks, cancellation and reset races, factual transitions, bounded memory and playback, persistence, prompt filtering, specialist routines, monthly award deduplication, competition scoring, local-only voices and operational isolation. `npm test` includes those checks plus the existing regression suite. See [local verification and hardware measurements](factory-life-verification.md) for what was actually tested; mocks cannot verify model quality or hardware limits.

To add a specialist, register its metadata, trigger and short instruction in `life/registry.js`, add its default switch in `life/settings.js`, and test its schema and isolation. New model prose must not be interpreted as actions. If it needs a culture effect, add a deterministic, explicitly typed effect in `life/culture.js` rather than accepting model-selected commands.
