# Why memory works the way it does

The [memory](../packages/memory/README.md) plugin lets the agent keep notes between sessions. Its README says how to use it. This page says why it is built that way: what others do, what studies found, what we chose, and what speaks against it.

**In short:**

- **No study we found shows that memory written by an agent reliably helps it solve more coding tasks.** Several found no difference, and some found harm. So the plugin is built to cost little, to be easy to check, and to be easy to undo.
- **What you want and why something was decided** is what the code cannot tell the agent. That is what the notes are for, not a record of past work.
- **We have not measured whether our version helps.** See [What we do not know](#what-we-do-not-know).

Each figure from a study was checked against the linked source on 2027-01-01. Most of them are preprints.

## The problem

A new session knows the repository and its `AGENTS.md`, and nothing of what you said yesterday. If you corrected the agent, you correct it again. `AGENTS.md` solves that for rules that everybody working on the project should follow, but somebody has to write it, and it is the wrong place for what only concerns you.

The engine has no memory of its own. It has what one needs: messages that stay in a session, tools, and a model for small background work.

## What others do

| | What it keeps | What a session starts with | How it finds the rest | Who writes |
| --- | --- | --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/memory) | Markdown: one file for each memory, and the index `MEMORY.md` | The first 200 lines or 25 KB of the index | The model opens the files | The agent while it works. On by default |
| [Codex](https://learn.chatgpt.com/docs/customization/memories) | [Markdown](https://github.com/openai/codex/blob/main/codex-rs/memories/README.md): `MEMORY.md`, `memory_summary.md`, and a summary of each session it used | Memories it made earlier | Files | A background job, once a session was idle for [6 hours](https://learn.chatgpt.com/docs/config-file/config-reference). Off by default |
| [Hermes Agent](https://hermesagent.com/docs/user-guide/features/memory) | Two Markdown files of 2,200 and 1,375 characters | Both files | Full-text search in old sessions, without a model | The agent while it works, and a background review after a turn. Approval can be turned on |

Three very different teams arrived at the same base: **plain text files, a small part of them loaded at the start, the rest on demand**. None of these pages mentions embeddings for the built-in memory. Hermes can add outside services that search by meaning.

## What studies found

### Memory rarely helps with coding tasks

| Study | Result |
| --- | --- |
| [VibeMemBench](https://arxiv.org/abs/2609.23570): 111 tasks from 90 repositories | 11 of 12 combinations of a memory system and a model did no better than without memory. One was clearly worse, by 5.5 points |
| [Delivered, Not Used](https://arxiv.org/abs/2611.01718): 8,000 runs, three memory systems | All within 0.4 points of no memory. Most of what was delivered was irrelevant, and 51 to 80% of what was relevant went unused |
| [REM](https://arxiv.org/abs/2610.27377): 99 tasks | Its own system gained 2.7 points, which is not significant. The two strongest models it tried **lost** 2.0 to 9.1 points with memory |
| [Evaluating AGENTS.md](https://arxiv.org/abs/2602.11988), version 3 | Context files written by a model changed success by -0.5 and -2 points, which is not significant, and raised the cost by more than 20% on average |

The first study also shows that something useful is there. Given one hand-checked experience, four of five models solved 1.1 to 4.5 points more, although none of these gains is statistically certain, and all five needed fewer steps. So the experience existed, and the memory systems lost it on the way.

### How it gets lost

VibeMemBench looked at 231 failures. By its own rule, 69% of them had a relevant record whose **form** had ruined it:

- Systems that store pieces of transcripts brought along old instructions and the output of tools.
- Systems that store short facts made them too general, or dropped the part that mattered.

A wrong record was the cause in 1%, and in 16% the useful one had never been stored. These shares are not firm: two other judges often called a bad form a wrong record. All agreed on the larger point, that 62 to 81% of the failures lay in the record that the memory system supplied. Supplying up to five records in place of one did not help either, in the one case that was tried.

### Letting the agent look beats handing it results

[LongMemEval-V2](https://arxiv.org/abs/2605.12493) asks questions about very long histories, of 25 to 115 million tokens:

| Method | Small | Medium |
| --- | --- | --- |
| Simple search by meaning | 42.8% | 38.1% |
| The best pipeline with such a search | 58.6% | 57.0% |
| An agent that searches files | 69.9% | 68.7% |
| The same, with helpers made for it | 74.9% | 70.1% |

The agents needed about 2 to 3 minutes for each question, the simple search less than a second. And this is about browsing websites and answering questions, **not about coding**. We take only the direction from it: files and a model that decides what to open are not the poor man's version.

### Memory can be poisoned

An attack on a conversation ends with it. One on a memory waits for the next.

- [MemSecBench](https://arxiv.org/abs/2607.27080) tried 310 cases in 24 setups, one of the two agents being Hermes. On average, harmful content stayed in memory in 84.2% of them, and did damage in 50.3%.
- [Insecure preferences in memory](https://arxiv.org/abs/2607.17619) made four models write 2.7 to 50.3 points more vulnerable code, and were hard to overwrite in normal use.
- [MINJA](https://arxiv.org/abs/2503.03704) got harmful records into the memory that an agent shares between its users in 98.2% of attempts, only by talking to it. None of the agents in it was a coding agent.
- A [study of defenses](https://arxiv.org/abs/2601.05504) let a model rate how far an entry can be trusted. With one model, 54 of the 82 entries that it trusted fully were harmful. It also found that attacks work much less often when the memory already holds real entries.

## What we chose, and why

| Choice | Reason | What speaks against it |
| --- | --- | --- |
| **Short notes, never transcripts** | Transcripts carried the old instructions and tool output that did the most harm | Short notes lose details and become too general. So the tool asks for the reason too |
| **One line for each note at the start, the text on demand** | Claude Code does the same with its index. The model decides what matters, and can decide that nothing does | Most deliveries in the studies were irrelevant. These lines are sent whether they are needed or not |
| **Markdown files, one for each note** | You can read, edit and delete them with any program. Claude Code's format, so moving is easy. Without a stored index, nothing can be out of step | You cannot share them through Git |
| **No embeddings, no database** | See [below](#why-there-is-no-vector-search) | Search finds only the words that are there |
| **Only in your folder, never in the repository** | A repository can come from a stranger. Notes in it would be instructions from that stranger, and yours could be published by accident | A second computer does not have them |
| **Saves without asking** | A decision about the product, not a finding. Claude Code works this way, and Hermes does unless you change it. A question for each note would interrupt you, and soon be answered without reading | The agent can save something wrong or planted. So each note shows below the answer, with **Delete** |
| **A second look after two minutes** | The agent is busy with the task and forgets to save. Codex waits hours. We wait minutes, so that you see the note while you still remember the conversation | It costs a request, and is one more model that can get it wrong. It has a switch |
| **On by default** | Also a decision about the product. Something you have to find first helps nobody | The studies give no reason to expect better results, and for the strongest models some reason for doubt |

### What is worth a note

There are four kinds, those of Claude Code: how you want the agent to work, who you are, a decision with its reason, and where something is kept. The agent is told not to save what the repository, its history or `AGENTS.md` already says.

That follows from the studies. They tested whether old solutions help with new tasks, and mostly they did not. What you prefer and why something was decided is different: the agent cannot work it out from the code. No study we found tests this kind alone, so it is a reasonable guess, not a result.

Rules that must always hold belong in `AGENTS.md`. Codex gives the same advice. The list of notes tells the agent that your message and `AGENTS.md` come first.

### Why there is no vector search

- **There is little to search.** At most 200 notes for a project and 200 for all. We filled both, 410 KB of text: reading everything took 15 ms the first time and 4 ms after that, and a search 5 ms (median, Apple M4 Max).
- **The model already sees the descriptions.** As long as the list fits, it compares meanings itself, which is what embeddings would be for.
- **VibeMemBench points at the form of a record first**, not at the search. The four systems in it did no better although they searched by meaning.
- **It would need a model** for the embeddings: a download, or sending each note to a service. Neither may happen on its own in bundsh.

A search for words is worse when you use others than the note does. In a [small benchmark](https://github.com/trileminh94/sqlite-agent-memory-bench) with made-up notes, the full-text search of SQLite found 69.0% and the one by meaning 99.3%. Combining both was worse than meaning alone. This starts to matter when the list is full: 6,000 characters, or about 40 notes with descriptions of 120 characters.

We do not use SQLite's full-text search either. With its default settings it did not find `部署` or `数据库` in a Chinese sentence that contains both, because there are no spaces between the words. Its `trigram` setting finds the second, but nothing shorter than three characters. Looking for the text itself finds both, and is fast enough here.

### Why the list is a message

The notes could be a part of the system prompt. But a provider can reuse what it computed only as far as the start of a request stays the same, so each new note would make the whole conversation more expensive. Hermes freezes its memory for a session for the same reason. We add the list as a message with your first one, and send it again only after the notes changed elsewhere, or the conversation was compacted.

### How planted text is held back

Saving without a question makes this the weakest point, so the rules are in the code that writes the files. No model decides about them, because the study of defenses shows how that can end.

1. **A note stays in its project** unless the agent quotes what you typed in that session. The code compares the quote. This is meant to keep what a hostile repository plants away from your other projects.
2. **What you wrote is protected** in the same way, and the second look can never change it.
3. **The second look never gets what tools returned**, so it does not see files and websites. Codex can leave out whole sessions that used the web or an MCP server, but does not do so by default.
4. **Notes with known kinds of keys are refused**, and characters that cannot be seen are spelled out.
5. **Child agents and the runs of Inbox get no memory.** They work on the text of strangers, or without you.

This makes an attack harder, and does not rule it out. An answer can repeat planted text, a quote can be real and the note still wrong, and a note in its own project can do harm there. **Look at what shows below the answer.** The [README](../packages/memory/README.md#safety) has the limits.

## What we did not build

- **An existing plugin of the Pi agent, through a bridge.** It would put two more projects between the notes and the engine, which already has all the hooks that are needed.
- **A search in old sessions.** The [session-search](../packages/session-search) plugin has one.
- **Merging and tidying by a model**, as Codex does. Each rewrite is another chance to lose the part that matters, without you there to notice.
- **Marking notes that are out of date.** It would help: a note about a file is wrong once the file changes. For now a note carries its date, and the agent is told to check before it relies on one.

## What we do not know

- **Whether it helps.** Nobody has compared the agent with and without these notes on the same tasks. Our tests show that notes are saved, listed, protected and deleted as described, with a scripted model. They do not show that a real one saves the right things.
- **What it costs in practice.** The tool adds about 470 tokens to a request, and the list up to about 1,500. How often a second look finds something is unknown.
- **Whether the strongest models are better off without it.** One study suggests so, for records of earlier solutions.

To find out, one would run the same tasks with the same model several times: without memory, with the list only, and with the second look too. Some notes should be irrelevant, out of date or planted. What counts is how many tasks are solved and what they cost, not how many notes were found.

**What would change our mind:** if the notes make results worse, memory should be off by default. If people keep many more than 40 notes and searches miss them, search by meaning is worth its price. If most second looks save nothing, they should go.
