# Factory Life

Factory Life adds fictional culture to the existing pixel factory, using only a locally installed Ollama model. Open **Factory Life** in the top bar (also available in Search). It starts **disabled**. Enable it and choose a discovered model; the preferred default is `hf.co/Qtensor/Qwen3.5-9B-qtensor-GGUF:IQ4_XS`. The existing IQ3_XS variant and other installed local models use the same provider. No models are downloaded automatically.

## Office Gossip

Employees and their floor manager exchange short fictional conversations about observed activity, or coffee during quiet periods. Speech in the factory is labelled **Fiction**. Conversation history shows the observed facts separately. Click an employee, then **Personality & office interactions**, to read their persistent character card and recent interactions.

The observer uses status transitions, board-task state, tool failure counters and combined-test readiness. A stopped agent is only a stopped turn, not proof of completion or delivery. Initial observations seed a baseline instead of replaying old activity. No task text, transcript, tool input/output, source file, path, environment variable or credential is sent to creative prompts. Department labels are filtered; roles are mapped to a small vocabulary. Generated dialogue and compact personality memories are fictional.

## Local controls and limits

**Factory Journalist** edits a small newspaper from observed milestones, with fictional headlines and interviews. Enable it independently in the creative-agent cards. Its automatic cooldown is 30 minutes. Use the history filter to read its newspapers. Other specialists can be added to `life/registry.js`; all use the same validated, bounded report format and provider.

- Global enable, pause and Office Gossip switches are independent. Pausing/disabling cancels active and queued requests. Reset discards in-flight results as well as history; it retains character traits and settings.
- Automatic generation waits while engineering agents are working by default. Manual generation is an explicit exception. It never waits inside the engineering execution path.
- One inference at a time, at most four queued requests, 24 pending observations, 100 conversations, 100 factual events, 512 deduplication keys and 256 character profiles. Each character has a short memory, not a growing transcript.
- Defaults: 4096 context tokens, 384 maximum output tokens, temperature 0.7, four CPU threads, 60-second model keep-alive, 120-second request timeout, 180-second generation cooldown and 600-second idle-chat interval. Configure these under **Local model and frequency settings**.
- `/api/tags` discovers models and `/api/ps` reports loaded models every 30 seconds. Those checks do not load a model. Inference uses `/api/chat`, structured JSON and `think: false`; models unable to honor that API report an error. Bad or repetitive output is skipped, without paid retries.
- Addresses must be HTTP loopback. Missing models, cloud model tags and models reporting `remote_host`/`remote_model` are refused. There is no cloud provider, automatic fallback, tool calling, model pull, or workflow execution capability in this subsystem.
- Finite `keep_alive` lets Ollama unload after inactivity even if the factory exits. The scheduler also explicitly releases the model it used after inactivity, pause, disable or a model switch. Models already loaded by another application are not claimed merely by discovery. Ollama shares a runner for the same model across clients, so another client using that same model can influence residency.

The panel shows actual request latency, input/output token counts, load time and decoding rate when Ollama reports them. Loaded-model VRAM and total footprint come from `/api/ps`; factory-process RAM and free system RAM are separate metrics. Total model footprint is **not** an Ollama process working-set measurement. Staying within 6 GB VRAM and 6 GB additional system RAM is a target, not a guarantee: measure on the machine while using the selected model and context.

## Architecture and isolation

`life/ollama.js` owns HTTP, discovery, timeouts, cancellation, queueing and model residency. `life/observer.js` creates factual events from an allowlisted server projection. `life/personalities.js` builds deterministic character profiles. `life/engine.js` validates outputs, schedules gossip and bounds persistence. `public/life.js` uses the existing panel and pixel plates. Settings and state live in `factory-life.json` within the normal factory data folder; the demo uses its own temporary data folder.

The simulation has no callbacks to the operational runner, boards, permissions, git or deployment. Its only output is simulation state. All mutations use the existing order-key and same-origin checks. Fiction never enters operational conversations or task boards.

Run `node --test test/unit/ollama.test.js test/unit/life.test.js test/unit/life-api.test.js` for isolated HTTP mocks, cancellation and reset races, factual transitions, bounded memory, settings persistence, prompt filtering and operational isolation. `npm test` includes those checks plus the existing regression suite. Live model quality and hardware usage require an explicit local run; mocks cannot verify them.
