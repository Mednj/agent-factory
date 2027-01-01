# Agent Factory

A pixel-art building on your own computer. Each project is a floor, and each Claude Code session is an agent working at a desk.

You see at a glance who is working, who is thinking, who needs you and who is done. You can start agents, answer their approval requests, give them a task board, let them work through the night, and check what they changed before you keep it.

**It runs only on your computer.** Watching costs no tokens: the factory reads the session files that Claude Code already writes. Node.js 18 or newer, no `npm install`, no dependencies.

![The building: the CEO office on top, then one floor per project, with agents at their desks. One raises a hand because it needs an approval](docs/building.png)

## What it shows

**Experimental Factory Life:** local Ollama-powered office gossip, newspapers, surprise audits, HR ceremonies, a Devil's Advocate, fictional events and Pixel FM. Employees develop persistent personalities, relationships and culture awards. Open **Factory Life** in the top bar or CEO office to enable it, then use the compact **Watch** button to see coffee breaks, conversations and visiting specialists on the floor. Fiction stays separate from real work. See [settings, architecture and limits](docs/factory-life.md).

| Question | Answer in the factory |
|---|---|
| What are my agents doing right now? | Each one sits at a desk. The screen colour shows the kind of step: reading, editing, running a command, searching the web |
| Who needs me? | A raised hand and a `!` sign. The top bar counts them, on every floor |
| Can I approve without the terminal? | Yes. A hook sends Claude Code's approval requests here, and your click goes back. It never decides by itself |
| What did an agent really change? | The review desk compares the project's files before and after, then you keep, undo or commit |
| Can agents work while I sleep? | The night shift runs the task boards, or one goal, between two times, and leaves a report |
| How much usage is left? | The TV on each floor shows the 5-hour and weekly limits, and when they reset |
| What about my Claude chats? | A small Claude Desktop extension lets chats check in, so they appear as agents too |

## Try it

You need [Node.js](https://nodejs.org) 18 or newer and nothing else.

**With fake agents first:** double-click `demo.cmd`, or run `npm run demo`. It opens http://localhost:4748 with nine invented agents on four floors, written in the same format Claude Code uses, so the demo runs the real code.

**With your own sessions:**

- **Windows:** double-click `start.cmd`. Keep its window open while you play.
- **Anywhere:** `npm start`

Then open <http://localhost:4747>. If the factory crashes, it restarts by itself. To open it with Windows, go to the CEO floor, press **Connection** and turn on **Start with Windows**.

## A tour

### A floor

When you step onto a floor, a project card says what you are looking at: the project's name, what it is, the last task finished there with the agent's own summary, and who is busy now. Click the floor to fold it into a small tag, and click the tag to open it again.

Agents come in by the elevator and sit down. Each one has a first name, always the same for the same conversation. The manager stands by the lounge, the task board and the review desk are at the front, and the TV on the wall shows your usage.

![The web-shop floor: four agents, the manager, the task board with 4 to do and 1 to check, the review desk with 1 to review, and the usage TV](docs/floor.png)

| Agent | Meaning |
|---|---|
| Typing at a desk | Running a step |
| `...` bubble | Thinking |
| Hand raised, `!` sign | Needs your approval or an answer |
| Coffee in the lounge | Finished |
| `z` | Finished over 10 minutes ago. After an hour it goes home. Find it again at the manager, under Recently |

### The laptop

Click a desk or an agent to read its conversation, live. Steps are grouped so you read what the agent says, not every file it opened. The side shows its task list, the files it changed, its model and its branch. You can write to it, also while it works: your message goes out when its turn ends.

![An agent's laptop: the conversation, its task list with 4 of 4 done, the files it changed, and the box to send more work](docs/laptop.png)

### The manager

You are the project manager, and the floor's manager takes care of the technical side. You tell it what you want, answer its questions about direction, and decide when something goes to production.

Click the manager and you get one big chat. Tabs at the top hold the rest: **Changes** (what is finished and what is live), **Tasks**, **Project** and **Settings**.

**Say what you want.** Write it in the chat and press **Send**. If you ask for work, the manager starts on it at once, in a separate copy, and you follow it in the chat. When it is finished, the chat says three things: whether the change is made and tested, whether it is live, and what you need to do. The manager, one Claude conversation, carries it out from start to finish and tests it. The manager decides alone whether to do everything or to give separate parts to helpers: nothing in the factory asks for helpers, and you never have to choose. If there were any, you see what each was asked and what came back. Goals run one at a time on each floor, wait their turn, and go on by themselves after a restart or a usage limit.

**Your answers go to the same conversation.** When the manager asks you something, or you add to work that is finished, the conversation that did the work goes on. It doesn't study the project again, which saves a lot of your limit.

**Connected apps are off by default.** Agents start without your claude.ai apps (Notion, Gmail and so on), because those add thousands of tokens to every step. If a floor needs them, switch them on under **Settings**, **Technical details**.

**Attach files.** Press **+ Attach** next to the message box, drop files on the conversation, or paste a picture, also with your very first message. Pictures (PNG, JPG, GIF, WebP), PDFs and documents (Word, Excel, PowerPoint, OpenDocument, text, Markdown, CSV) can go, up to 20 MB each and 10 per message. You see them before you send and can remove one; afterwards they stay in the conversation. The manager looks at them before it answers, and the work it starts gets the same files.

**The work chat.** Press **Work chat**, next to the tabs, to open the conversation that does the work. You see what it is doing right now, what it says, the files it changed and any helpers. You can write to it while it works, also with files: it gets your message when it finishes its turn. **← Back to the manager chat** brings you back.

![The work chat: the manager carrying out a goal step by step, with the files it changed on the right and the box to write, attach files or stop it below](docs/work-chat.png)

*The work chat while the manager works on a goal, on an invented project from the demo.*

**Documents.** When you ask for a file, such as a CV, a PDF or a report, there is nothing to deploy. The chat says it is done and gives you the file, and it is saved in your real project folder, also when the project keeps such files out of its history. A different file of yours with the same name is never overwritten.

**Rooms.** The manager walks to the place that fits what is really happening: the whiteboard to read and plan, the table to write, the server room while tests run (their own, or those of everything together), and the review desk when a change waits for your yes. This comes from the steps the factory sees anyway, so it uses no tokens.

**Changes: ready, not live yet.** Every agent started from the factory works in its own copy of the project, knows what its colleagues are doing, and starts from everything that is already finished. When it stops, the manager collects its work and puts it together with the rest. If two agents changed the same lines, one of them fits the two together. Then the project's own tests run on the whole. If they fail, an agent repairs it, at most three times; after that the piece is left out and you are told. Your own files are never touched by this.

**Deploy to production.** One button. It is green only when that exact version passed the project's tests, and it lists what goes out. If the project has no tests, or they already failed before, the button says so. Deploying sends the version to the project's main branch on GitHub, and then the manager watches the checks, the deployment (when the project reports it to GitHub) and the address of your app, if you entered one. **Go back to the version before** undoes a deployment with one click. If a project doesn't publish itself from its main branch, Deploy only updates that branch.

**Talk to the manager.** Ask anything, by typing or by voice: how the work is going, what an agent did, what to do next. With each question it gets the facts of the whole floor (agents, task board, reviews and git) and it may read files of the project, with the Sonnet model. That conversation can't change anything itself. Work you ask for starts at once as a goal; the manager's own ideas, and deploying, become a button and wait for your click.

**Technical details**, under Settings, is closed by default. It holds the test command, the address of your app, and a button to handle git yourself on this floor. **Branches** in there shows a tree of what is in `main` and what is not: files not committed, branches only on this computer, branches pushed but not merged. You commit, push and merge from there. The factory asks git, not the agent: an agent only shows **Done, live** when GitHub reports a production deployment that contains its work (this needs the `gh` command, signed in, and a project that reports deployments to GitHub). Otherwise it says where the work is. A merge never forces anything, stops at conflicts, and leaves your unsaved files alone. The factory doesn't run your tests before such a merge; it does before Deploy.

The manager also shows the floor's workload: what is waiting, what waits for your check, how long tasks take, and how far each goal is. Under **Tasks**, you can also split a goal: write what you want to reach: the manager reads the project (read-only, with the small Haiku model, like a briefing) and splits it into 2 to 8 tasks in order, each with its type, priority and the checks that say it is done. Untick what you don't want, then put the rest on the board in one click. Nothing starts until you say so.

![The manager of web-shop](docs/manager.png)

### The task board and the review desk

Write down everything you want done. An agent takes one task at a time, and you check the result before it counts as done. With **Automatic** on, the next task starts as soon as the floor is free. It pauses at your usage limit and stops after 2 failures in a row.

It works like a small Jira. Every task has a number, a type (feature, bug, chore, research) and a priority, and keeps its history. A task can wait for another one. Group tasks under a **goal** to see its progress, and click a goal to show only its tasks. Under **Done when**, write one check per line: the agent gets the list and must say which checks it met, and you see the same list when you check its work. **Send back** gives the same agent your feedback, and that work goes before new tasks.

![The task board: to do, working on it, check it and done](docs/board.png)

Each time an agent from the factory finishes, the review desk compares the project's files before and after. You see exactly what changed, then keep it, undo it or commit it.

**Own workspace for each agent** (off by default, turn it on per floor at the review desk): every new job gets its own git worktree on its own branch (`factory/…`), starting from your files as they are, uncommitted changes included. Agents working at the same time can't touch each other's files or yours. When one is done, **Bring into my project** copies its changes into your folder: files you didn't touch are copied, files you both changed are merged by git, and if the same lines clash nothing is written. What was brought in waits at the review desk like any other change, so you can still undo or commit it. **Throw it away** deletes the worktree and its branch (the branch stays if the agent committed on it). Files git ignores, like `node_modules` or `.env`, aren't in the workspace, so an agent may have to install things first.

![The review desk: one change to check and one already kept and committed](docs/review.png)

### The CEO office

On top of the building: reports, orders to every floor, boost, night shift, new projects, the shop, former staff, the connection settings and the red button that takes full access back.

![The CEO office: the trophy shelf, the usage screen, the desk with the red button, and ten stations](docs/ceo.png)

### The night shift

Agents work between two times you choose, on the task boards or toward one goal, and a report waits for you in the morning. They are told not to push or publish anything, and every change waits at the review desk.

You choose what happens to work still running at the end time: **let it finish** (nothing new starts, and what runs may finish for at most 30 minutes before it is stopped) or **stop at the end time**. Ending the shift yourself always stops it at once. A stopped task goes back to the board with the reason, and the report lists it.

![The night shift report: one task ready to check, an API goal reached in 6 rounds, and the form to plan the next shift](docs/night.png)

## Connect Claude

**Claude Code:** its sessions appear on their own. Run `connect-claude-code.cmd` once so you can answer their approval requests here. Run it again after updating the factory. This adds one hook to `~/.claude/settings.json` and keeps a copy named `settings.json.before-agent-factory`. The hook passes on your click and never decides by itself. The same request stays open in Claude Code, so you can answer in either place. Undo it with `connect-claude-code.cmd --remove`.

**Claude chats:** double-click `agent-factory.mcpb` and install it in Claude Desktop. In chats that can use it, Claude checks in when it starts a task, changes stage, needs you, or finishes. Each check-in costs a few hundred tokens at most. If Claude forgets, say "check in to the factory".

## How it works

```mermaid
flowchart LR
    subgraph You["Your browser"]
        UI["The game<br/>public/*.js, one canvas"]
    end
    subgraph Factory["Agent Factory (Node.js, localhost only)"]
        S["server.js<br/>reads sessions, serves the game"]
        R["runner.js<br/>starts Claude Code"]
        T["team.js · review.js · manager.js<br/>board, night shift, review, facts"]
        H["health.js<br/>connection and usage"]
    end
    subgraph Claude["Claude"]
        CC["Claude Code sessions<br/>~/.claude/projects/*.jsonl"]
        HK["connect/hook.js<br/>approval hook"]
        EXT["Claude Desktop extension<br/>agent-factory.mcpb"]
    end
    STORE[("~/.agent-factory<br/>boards, reports, reviews")]

    CC -- "session files (read only)" --> S
    HK -- "approval request, waits for your click" --> S
    EXT -- "check-ins" --> STORE
    S <--> UI
    UI -- "orders, with a private key" --> S
    S --> R --> CC
    S --> T --> STORE
    S --> H
```

- **Watching:** `server.js` reads the session files that Claude Code writes in `~/.claude/projects`. Watching uses no tokens. Only this computer can open the page. The factory changes that folder only when you fire, rehire or delete an agent.
- **Orders:** they need a private key that `start` gives to the browser window it opens. The key changes when you start the factory again. Any other window can only watch. The key keeps other websites out, but a program already running under your user account could still find it.
- **Starting agents:** `runner.js` runs Claude Code. Every argument is written by the factory. Text from you or a project only ever goes in through stdin.
- **Reviews:** before and after each job, the review desk stores a picture of the project's files inside the project's own git storage. It doesn't touch your branch or your staged files. Undo restores only files nobody changed since.
- **Own workspaces:** `workspace.js` keeps the worktrees in `~/.agent-factory/worktrees`. Creating one adds a branch to your repository and nothing else. They keep code apart, not programs: an agent in a workspace can still run commands that reach the rest of your computer, so they are not a sandbox.
- **Memory:** everything the factory remembers is in `~/.agent-factory`: boards, reports, attached files (30 days), fired agents, and approvals given under full access.
- **Updates:** when its files are replaced by a newer version, the factory restarts by itself as soon as no agent is working.
- **Safe text:** agent answers are turned into elements from text only, so an answer can't run code in the page.

### Project layout

| File | Role |
|---|---|
| `server.js` | Reads transcripts, works out each agent's state, serves the game and its API |
| `launch.js` | Keeps the factory running and restarts it after a crash, with the same key |
| `runner.js` | Starts Claude Code for agents, boosts, briefings and the sign-in check |
| `team.js` | Task board, night shift, experience and trophies, floor themes |
| `review.js` | Before and after pictures of the project in git, diff, keep, undo, commit. The pictures are kept by refs under `refs/agent-factory/`, so `git gc` can't delete them. A commit is refused if the files changed since you reviewed them |
| `transcript.js` | Reads Claude Code's session files and stream output, which are internal formats, into one stable shape. Tested versions and samples are in `test/fixtures` |
| `manager.js` | What each floor's manager knows, from the project's files and git |
| `ship.js` | Where finished work really is, from git and GitHub, and your commit, push and merge clicks |
| `next.js` | The next version: puts the agents' finished work together, tests it, has it repaired, deploys it and goes back |
| `goals.js` | The goals you give the manager: one conversation each, and the room that fits what the manager is doing |
| `public/outcome.js` | What a finished goal means for you: done or not, live or not, and what is left to do |
| `talk.js` | The conversation with a floor's manager |
| `access.js` | Full access: what was approved in your name, and taking it back |
| `policy.js` | The rules: allow, ask or never, for each kind of step |
| `sandbox.js` | The Docker sandbox: runs an agent's commands in a container that sees only its workspace |
| `staff.js` | Firing, rehiring and deleting conversations |
| `health.js` | Connection and usage limits, without tokens |
| `desk.js` | Attached files, slash commands, `@` files and queued messages |
| `connect/` | Adds or removes the approval hook in Claude Code's settings; `guard.js` checks each step against the rules |
| `extension/` | The Claude Desktop extension: one `check_in` tool, no dependencies |
| `public/` | The game: pixel art, office, sky, sound, voice, laptop and panels, all in plain JavaScript |
| `demo.js` | Fake sessions for the demo |

## What you can do

Press **?** in the game for a description of every mode. In short:

- **Start agents** with attached files, a model, an effort level, `/` commands and `@` files. Four ways of working: ask first, plan first, edit freely, work alone.
- **Answer** a raised hand: approve, always allow, or refuse and say what to do instead.
- **Write to an agent**, also while it works. Your message goes out when its turn ends.
- **Task board:** agents take your tasks one by one.
- **Boost:** one agent works toward a goal, round after round, at most 60.
- **Night shift:** the same between two times you choose, with a report. The computer must stay on and awake.
- **Talk to a floor's manager** about everything that happens there, and answer its questions about direction.
- **Deploy** the finished and tested work of a floor with one button, and go back with one click.
- **Review desk:** see what an agent changed, then keep, undo or commit it. Needs git.
- **New project:** open a folder, create one, or clone from GitHub.
- **Remove a floor:** at its manager. It only leaves the building: project files, chats, board and level stay. Bring it back from the CEO office, under **New project**.
- **Fire, rehire or delete** conversations.
- **Search or speak:** `Ctrl K` opens one box to go anywhere or ask for anything. Press **V** for voice. It works in Chrome and Edge, which send the sound to Google or Microsoft to turn it into text.
- **Themes, coins, missions, trophies and a shop.** No real money.

Agents that you start here use your Claude usage like any other session. Claude chats and helpers can only be watched.

## Full access

You can give one agent, one floor or everyone full access. Then every request is approved in your name and nothing asks you anymore: agents don't ask you questions either, they choose themselves and tell you at the end what they chose. Only a plan made in plan mode still waits for you to read it. Agents can run any command and change any file that you can. The red button in the CEO office shows what was approved, and takes the access back at once. Rules that deny something in your Claude Code settings still apply, and so do the factory's rules you keep "even with full access" (below).

## Rules and the Docker sandbox

Before every step of an agent started from the factory, Claude Code asks the factory's rules (`policy.js`, through the `PreToolUse` hook in `connect/guard.js`). A step they deny doesn't run, whatever the agent's mode or prompt says; if the factory can't be reached, the step is denied too. Change them at a floor's manager, under **Rules and sandbox**.

| Step | Suggested rule |
|---|---|
| Read project files | Allow |
| Edit its own workspace | Allow |
| Run unit tests | Allow |
| Install dependencies | Ask me |
| Access credentials (`.env`, keys, `~/.ssh`, tokens, the factory's own key) | Never, even with full access |
| Push to GitHub | Ask me |
| Deploy or publish | Ask me |
| Change files outside its workspace (or Claude Code's own settings) | Never |

Full access skips every rule except the ones marked "even with full access". "Ask me first" and "Plan first" still ask for edits and tests. Steps no rule is about follow the agent's mode, as before. Agents you start outside the factory aren't checked.

Commands are judged by their text, so a script can still do things its name doesn't say. For a real boundary, turn on the **Docker sandbox** for a floor: every Bash command then runs in a throwaway container (`node:22-bookworm-slim` by default, changeable) that sees only the agent's workspace, with no network unless you allow it, fewer kernel powers, and memory, CPU and process limits. It needs Docker Desktop running. Commands run in Linux, so agents can't use PowerShell there, and git doesn't work inside the container for an agent's own workspace.

## Options

| Option | Use |
|---|---|
| `--dir <folder>` | Another Claude folder, for example one inside WSL. Repeat it for several |
| `--days <n>` | How long an unused project keeps its floor (default 14) |
| `--port <n>` | Another port (default 4747) |

Example: `start.cmd --dir "%USERPROFILE%\.claude" --dir "\\wsl$\Ubuntu\home\me\.claude"`

## Automatic deploys (CI/CD)

Every push and pull request runs `npm test` on GitHub Actions, on Windows and Linux with Node 18 and 22 (`.github/workflows/ci.yml`). The test checks every script, the manifests, that `agent-factory.mcpb` still matches `extension/`, and starts the demo to load the page and its live state. Run it yourself with `npm test`: first the unit and integration tests in `test/unit` (the review desk on real git repositories, the night shift's stop rules, the session-file formats), then that end-to-end check. `npm run test:unit` and `npm run test:e2e` run one half.

If the factory stops in the middle of a job, the next start picks it up: the job's changes get a review marked as interrupted, waiting messages are back in their queue, and boosts continue a minute later.

When `main` passes, CI moves the `stable` branch to that commit. A copy of the factory cloned on `stable` deploys itself:

1. Keep this folder for editing. Install a second copy that only runs the factory: `git clone -b stable https://github.com/<you>/<repo>.git "%LOCALAPPDATA%\agent-factory"`.
2. Start that copy (`start.cmd`), and turn on **Start with Windows** from it.
3. Every 5 minutes it fetches `stable`. When there is a new commit, it downloads it and restarts as soon as no agent is working. Agents, boosts and the night shift are never cut off.

If files in the installed copy were changed by hand, it doesn't update and says so. Copies on any other branch never update themselves. To check every 15 minutes instead, set `FACTORY_UPDATE_MINUTES=15`.

## Known limits

- **Undo covers files in the project that git doesn't ignore.** It can't take back commands with effects elsewhere, such as an upload.
- **Two agents in one project at the same time** can show up in each other's changes. The review says so.
- **A chat shows only what Claude reports,** not every step. It needs this computer on with Claude Desktop open.
- **Agents started here can't show multiple-choice questions.** They ask in their last message, and you reply from the laptop.
- **Claude Code settings screens,** such as `/config` or `/mcp`, still need a terminal. The manager opens one for you.
- **Closing the factory stops the agents that you started from it.**
- **Without the hook,** a command waiting for approval looks the same as one still running.
- **The session file format is internal to Claude Code,** so an update could require a fix here.

## Credits

The pixel art in `public/sprites.js` comes from [pixtuoid](https://github.com/pixtuoid/pixtuoid) (MIT License), which also inspired the office. See [NOTICE.md](NOTICE.md).
