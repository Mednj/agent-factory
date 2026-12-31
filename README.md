# Agent Factory

A pixel-art building on your own computer. Each project is a floor, and each Claude Code session is an agent working at a desk.

You see at a glance who is working, who is thinking, who needs you and who is done. You can start agents, answer their approval requests, give them a task board, let them work through the night, and check what they changed before you keep it.

**It runs only on your computer.** Watching costs no tokens: the factory reads the session files that Claude Code already writes. Node.js 18 or newer, no `npm install`, no dependencies.

![The building: the CEO office on top, then one floor per project, with agents at their desks. One raises a hand because it needs an approval](docs/building.png)

## What it shows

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

Each floor's manager knows what the project is, where it stands in git, and who does what. The facts come from the project's files and git, so they cost no tokens. The buttons start common jobs: brief me, run and fix the tests, review the code, improve the README, or open Claude Code in a terminal.

![The manager of web-shop: what the project is, its last change, who does what, and actions for the floor](docs/manager.png)

### The task board and the review desk

Write down everything you want done. An agent takes one task at a time, and you check the result before it counts as done. With **Automatic** on, the next task starts as soon as the floor is free. It pauses at your usage limit and stops after 2 failures in a row.

![The task board: to do, working on it, check it and done](docs/board.png)

Each time an agent from the factory finishes, the review desk compares the project's files before and after. You see exactly what changed, then keep it, undo it or commit it.

![The review desk: one change to check and one already kept and committed](docs/review.png)

### The CEO office

On top of the building: reports, orders to every floor, boost, night shift, new projects, the shop, former staff, the connection settings and the red button that takes full access back.

![The CEO office: the trophy shelf, the usage screen, the desk with the red button, and ten stations](docs/ceo.png)

### The night shift

Agents work between two times you choose, on the task boards or toward one goal, and a report waits for you in the morning. They are told not to push or publish anything, and every change waits at the review desk.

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
| `review.js` | Before and after pictures of the project in git, diff, keep, undo, commit |
| `manager.js` | What each floor's manager knows, from the project's files and git |
| `access.js` | Full access: what was approved in your name, and taking it back |
| `staff.js` | Firing, rehiring and deleting conversations |
| `health.js` | Connection and usage limits, without tokens |
| `desk.js` | Attached files, slash commands, `@` files and queued messages |
| `connect/` | Adds or removes the approval hook in Claude Code's settings |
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
- **Review desk:** see what an agent changed, then keep, undo or commit it. Needs git.
- **New project:** open a folder, create one, or clone from GitHub.
- **Remove a floor:** at its manager. It only leaves the building: project files, chats, board and level stay. Bring it back from the CEO office, under **New project**.
- **Fire, rehire or delete** conversations.
- **Search or speak:** `Ctrl K` opens one box to go anywhere or ask for anything. Press **V** for voice. It works in Chrome and Edge, which send the sound to Google or Microsoft to turn it into text.
- **Themes, coins, missions, trophies and a shop.** No real money.

Agents that you start here use your Claude usage like any other session. Claude chats and helpers can only be watched.

## Full access

You can give one agent, one floor or everyone full access. Then every request is approved in your name and nothing asks you anymore. Agents can run any command and change any file that you can. The red button in the CEO office shows what was approved, and takes the access back at once. Rules that deny something in your Claude Code settings still apply.

## Options

| Option | Use |
|---|---|
| `--dir <folder>` | Another Claude folder, for example one inside WSL. Repeat it for several |
| `--days <n>` | How long an unused project keeps its floor (default 14) |
| `--port <n>` | Another port (default 4747) |

Example: `start.cmd --dir "%USERPROFILE%\.claude" --dir "\\wsl$\Ubuntu\home\me\.claude"`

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
