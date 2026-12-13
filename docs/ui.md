# Frontend

The frontend is a React single-page application. This document records cross-cutting boundaries and correctness rules; component behavior belongs in the code and tests.

## Architecture

[`app/app.tsx`](../frontend/src/app/app.tsx) owns routing, [`app/providers.tsx`](../frontend/src/app/providers.tsx) installs application providers, and [`runtime/create-runtime.ts`](../frontend/src/runtime/create-runtime.ts) constructs replaceable browser services. Keep module initialization free of browser side effects so tests can inject fakes through the production provider tree.

| Data | Owner | Rule |
| --- | --- | --- |
| Session and HTTP resources | TanStack Query | The server response is authoritative; query keys contain resource identity, not viewer state unless the response is viewer-specific. |
| Live snapshots | Zustand in `live/` | Store complete server replacements without re-running game rules. |
| Board annotations | `@poe2/rules` selectors | Derive them from the current snapshot. |
| Analysis line | `features/analysis/` state and URL | Store legal move history and derive the position through `@poe2/rules`. |
| Replay engine results | `features/replay/use-game-analysis.ts` | Index completed results by ply and retain them across cancellation or failure. |
| Games against the bot | `features/bot/bot-game-storage.ts` | Keep them in local storage only; replay every saved move when reading, and drop an entry that does not replay. |
| UI preferences | Component or provider state | Keep them out of server-backed stores. |

Do not optimistically mutate authoritative game state. A command acknowledgement means its transaction committed; render the following snapshot. If the connection is lost before acknowledgement, the result remains unknown until synchronization.

## Routes

| Route                 | Access    | Purpose                                           |
| --------------------- | --------- | ------------------------------------------------- |
| `/`                   | Public    | Landing page                                      |
| `/signin`             | Public    | Registration and sign-in                          |
| `/analysis`           | Public    | Local analysis board                              |
| `/player/:username`   | Public    | Profile and game history                          |
| `/replay/:gameId`     | Public    | Finished-game replay                              |
| `/bot`                | Public    | Set up a game against the bot, and its kept games |
| `/bot/:gameId`        | Public    | A game against the bot                            |
| `/bot/:gameId/review` | Public    | A finished game against the bot, in the replay    |
| `/lobby`              | Signed in | Lobby                                             |
| `/game/:gameId`       | Signed in | Live game                                         |

Authentication redirects may preserve only a same-origin return path. Track deliberate sign-out separately from session expiry.

## Live connection

[`live/client.ts`](../frontend/src/live/client.ts) owns one socket and [`live/store.ts`](../frontend/src/live/store.ts) owns its snapshots. Live state is usable only after the exact-version `session.ready` handshake and final `session.synced` frame. An opening replay replaces retained socket state; absence before synchronization is not evidence that data disappeared.

The session user ID and live-store user ID must match before rendering live state. Invalid protocol frames permanently close the connection for that page load. Policy closes and refused upgrades trigger a session recheck rather than signing the user out locally.

Use the shared command runner for request IDs, acknowledgements, timeouts, and connection loss. Ready checks belong in the application shell so deadlines remain visible away from the game route.

See [the protocol guide](./protocol.md) for message ordering and authority.

## Boards and analysis

`frontend/src/board/` contains shared board presentation and deterministic derivations. It must not depend on player routing or live-game commands. Live games render authoritative snapshots; replays and analysis rebuild positions locally from canonical moves with `@poe2/rules`. A board played or analyzed on stops at 560px wide unless the large board is chosen in the settings; then, whatever its size, it fills the width of its column, with the timeline beneath it, but grows only as tall as the window below the top bar, so the whole board shows once scrolled to, and is never held under 560px (`playingBoardWidth` in [`board-model.ts`](../frontend/src/board/board-model.ts)).

A casual game against another player may take any board from 3×3 to 11×11 and another base, chosen in the lobby's new-game form ([`variant-fields.tsx`](../frontend/src/features/variant-fields.tsx)); the analysis board offers every one too, in its board settings dialog, and the bot only the sizes and the base the engine plays. The base field offers 2, √2, φ, e and π as chips and takes any other base typed, as a decimal or by name, with [`base-notes.ts`](../frontend/src/features/base-notes.ts) saying a line about it: the silver ratio and the plastic number are left off the chips to be found, a decimal within a hundredth of a constant offers to play that constant, and text that is no base says why while the last base stands. Whatever derives from the board takes the game's base from its variant, through `variantBase`: runs, gains, the exponent ladder, the lead and the replay's frames. Under a base that makes fractions, a score or lead shows to two places (`formatPoints`) and a square's gain to one (`formatGain`), signed because joining lines can lose points under a small base; the run marks keep to lines of four or more, whatever they are worth. The engine plays only base 2, so a game under another base is reviewed and analyzed without it, as a 9×9 or 11×11 game is: its switch is disabled, and the readout, and the analysis board's settings dialog before saving, say what keeps it off (`engineUnsupportedMessage`).

Treat `/analysis?size=...&handicap=...&base=...&moves=...` as untrusted input: validate the settings, then every coordinate by replaying the complete history on that board. Omitted settings mean 7×7, the size's default handicap and base 2; a base is written as games store it, `base=phi` or `base=1.7`, and any other spelling is refused. Each board size keeps its own saved tree, so a link to another size, handicap or base remounts the page instead of moving the current tree; another handicap or base keeps the position, since the moves are the same. The size, handicap and base are chosen in the board's settings dialog, beside its title, and saved together; the engine switch lives above the remount, so the engine stays on across them. Every line tried is kept in that move tree; playing from an earlier ply starts a branch rather than replacing the line.

Engine access is isolated behind [`browser-engine-client.ts`](../frontend/src/features/analysis/browser-engine-client.ts). Each board size gets its own engine in its own module Worker, started the first time that board is analyzed, so the main thread stays responsive and an engine's transposition table survives completed searches. Only one search is live at a time, and stale messages are rejected by request ID. `analyze` is synchronous inside a Worker, so how a search is cancelled depends on the board:

- A 7×7 search runs to a time limit that can be hours away, so cancelling ends its Worker; a new 7×7 engine is ready at once.
- The 5×5 engine downloads and unpacks its 2.7 MB table for about a second when created, then answers any position in about a second at most, whatever the time setting. A search it no longer needs is left to finish, and only the newest request waits to run after it.
- The 3×3 engine's table is inside the WASM, so it downloads nothing more and is ready in tens of milliseconds; every position then takes well under a millisecond. It is cancelled like the 5×5 engine.

The engine settings choose how 7×7 is searched: minimax (the default), which looks ahead through every reply, judges where each line ends with a net and values a position by its margin, or MCTS, which plays out random games and values it by a chance to win; 3×3 and 5×5 are solved either way. Under minimax they choose the net too, from those [`engine-nets.ts`](../frontend/src/features/analysis/engine-nets.ts) lists, strongest first, which is the default; MCTS reads no net, so the choice shows only under minimax. The search and the net are engine options, so `EngineSettingsProvider` hands them to the client with the threads and table, and a change ends the 7×7 engine. Each MCTS line carries `winRate`, Player 1's share of the playouts' results with a draw counting half, `visits`, its playouts, and a variation of its most played replies. On 7×7 under MCTS the win rate replaces the margin everywhere: the readout's main number ("62% for Player 1 to win"), each line with its playouts, the ghost pieces' evaluations (two digits over the playouts), and the strip under the board. A win rate is kept as Player 1's lead in percentage points over an even game, so 62% for Player 1 is +12 and 62% for Player 2 is −12, and the strips, colours and costs that serve margins serve it too: it shows as a chance, 1 to 99 or 0 and 100 only when the game is decided, in the colour of the side that leads, and the strip's scale always runs from a sure win to a sure loss. A finished game is a certain win, loss or draw. MCTS's own margin, the mean of random games, is never shown. Values of two engines never mix, an engine being MCTS or minimax with one net (`engineIdentity`): the cache keys a result by it, the analysis board shows only the results of the engine its last search asked for, and starts another engine's search empty rather than with the last one's lines, and a replay starts its game analysis again when it changes. MCTS reports as minimax does, whenever another move becomes the most played and at least every half second, so a live search fills in as it runs. Its depth is its playouts' average depth in the tree, with the deepest after it (`depth 3/7`), and its playouts stand where minimax's nodes do. With a whole-point handicap playouts can draw: each line then carries `drawRate`, and under the chance to win, which counts a draw half, the readout splits it into wins, draws and losses for the viewer. An MCTS engine continues its tree from one search to the next when the new position is the last one or follows it, so stepping forward through a game, or analyzing a whole game in order, starts each search with part of its playouts made. Its `nodes` count those, so its playouts a second are counted from its first report, which already holds them, and a node limit is reached sooner. A cancelled 7×7 search ends its Worker, so the tree, like minimax's table, survives only searches that finish. The node limit counts playouts under MCTS, which searches on the engine's threads; it sets aside 1/256 of its tree again for pruning, which the dialog's memory total counts.

The engine settings also choose whose side the numbers take: Player 1's (the default), so plus and the chance to win are always Player 1's, or the side to move's, so they are the player's about to move. Values stay signed for Player 1 in the cache, the reports and the strip's data; only their display turns, through `viewerOf` and the `viewer` that `formatEngineValue`, the readout, the ghost pieces and the scrubber take. The colours never turn: blue is Player 1 and orange Player 2 in either view, so a "−2" for Player 2 when Player 1 leads is blue. The readout names whose number it is ("+2 for Player 1"). The evaluation strip never turns: Player 1's side is always on top, its axis marks the leader's margin or Player 1's chance to win, from 100 at the top to 0 at the bottom, so it holds still from move to move in either view. Only its numbers follow the setting: the hover note and the spoken value read each position for the player to move in it (`viewerAtPly`), so in the side to move's view a steady lead for Player 1 reads +2 and −2 at alternate moves. A move's cost reads the same from either side. The score timeline is the game's actual score, not the engine's, and keeps Player 1 on top too.

Live analysis and game analysis each stop at a time (1 second to 12 hours) or at a node count (1,000 to 100 billion, in steps of about three), chosen with a Time / Nodes switch on each slider. Both values are saved, so switching back brings the other one back. A node-limited request sends `maxNodes` alone, with no time: a slow device takes longer, but searches as many positions as a fast one. Minimax searches a node limit on one thread whatever the threads setting, and the dialog says so; MCTS searches it on every thread, so on more than one its result can change from run to run. The analysis engine keeps what it searched between requests, so a node limit does not promise the same result every time.

The restart icon in the corner of the engine settings, explained in a tooltip on hover or focus, ends every engine, freeing its memory, and starts the live search again on a new one.

The engine settings also choose the 7×7 engine's threads (1 by default) and search table (64 MiB by default, a power of two from 1 MiB to 2 GiB), saved in the browser with the rest. An engine has both for life, so `EngineSettingsProvider` hands them to the client in a layout effect, before any child's effect can start a search, and a change ends the 7×7 engine and runs its live search on a new one. The 3×3 and 5×5 engines use neither and carry on. The dialog offers threads up to the package's `threadSupport().maxThreads`, read in the page: the processors the browser reports, at most 256, and never more than 8 in Safari. It says why when that is one, and shows the memory an engine with the draft settings takes. When the browser refuses what was asked, [`engine-loader.ts`](../frontend/src/features/analysis/engine-loader.ts) creates a smaller engine instead: one thread when the threads' Workers do not start, and one thread with a 16 MiB table when the memory is refused. The Worker reports what each engine got, and the dialog says so, with the reason when it is less than asked. Only the 7×7 engine has threads, and a new one starts after the old one ends, so one tab stays under the 512 Workers Firefox allows a site; Firefox up to 153 freezes a page that asks for more, which several tabs each analyzing on over 200 threads could still do.

Threads need a cross-origin isolated page. Every response, 304 Not Modified included, carries `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`: [`caddy/site.caddy`](../caddy/site.caddy) sends them in production, and a plugin in [`vite.config.ts`](../frontend/vite.config.ts) in development and preview, because `server.headers` leaves them off 304s and Safari then refuses the threads. Under these headers the page loads an image, script or frame from another origin only when it opts in with `Cross-Origin-Resource-Policy` or CORS, and cannot talk to a window of another origin that it opens, such as a sign-in pop-up. The site uses neither today; revisit the headers before adding one. Workers are bundled as ES modules (`worker.format`), the format the engine's threads were tested with.

Requests name the board only when it is not 7×7, the engine's default, and the handicap for every game but the standard one: the engine's default handicap depends on the board (7 points on 3×3, 8 on 5×5 since 0.11.0), so leaving out 5½ points on a smaller board would analyze another game. The engine's evaluations include the handicap: never shift an evaluation to fit another handicap in the UI. `engine-support.ts` turns the engine off for a board, handicap or base the installed release cannot analyze, reading the board sizes from the package's `supportedBoardSizes`; every base but 2 is one. Read each result's `exact` flag rather than inferring it from the board: every 3×3 and 5×5 result is exact, and late in a 7×7 game a search can become exact once it reaches the end of the game. An exact result shows as exact in place of depth and node counts.

Engine evaluations are normalized to Player 1. Preserve the engine's candidate order rather than sorting the numeric values for the side to move, and treat the first line's equivalent placements as the same ranked choice. Once a streamed or completed search result exists, the board automatically shows the engine-evaluation timeline and candidate markers; board score remains the fallback before that. A replay's full-board position uses its exact final margin instead of starting a search with no legal move.

Completed results use a bounded, tab-local cache keyed by board size, handicap, move history and candidate count. A longer time, or more nodes, must still search unless the result is exact. A completed timed search counts for a node limit up to the nodes it reached, but a node-limited search never counts for a time. Of two results for one position, keep the exact one, else the one that searched more nodes, else the newer: a finished 5×5 search reports the same nodes as its progress update but carries the best line to the end of the game. Streamed depths may update the active readout, but only a finished search becomes a completed replay timeline point.

The frontend installs `@poe2/engine-wasm` through the named `engine` catalog in [`pnpm-workspace.yaml`](../pnpm-workspace.yaml). The catalog value is an opaque, exact package spec: use the artifact spec published by an engine release rather than constructing a URL from its version. `frontend/package.json` must keep using `catalog:engine` so the source remains centralized.

The engine is a build dependency: Vite emits the Worker, the WASM and the 5×5 table for browsers to download from the application origin. To upgrade it:

1. replace only the `catalogs.engine` package spec with the release-provided spec;
2. run `pnpm install` to resolve the artifact and update `pnpm-lock.yaml`;
3. inspect the installed package's version, exports, and TypeScript contract instead of assuming they match the previous release; and
4. run the frontend typecheck, analysis tests, and production bundle. The typecheck checks every project again after an install, so it sees the new types ([dev.md](dev.md#quality-and-tests)).

[`scripts/upgrade-engine.sh`](../scripts/upgrade-engine.sh) does all four, and moves the test fixture's engine version to the new release.

Minimax's nets are listed in [`engine-nets.ts`](../frontend/src/features/analysis/engine-nets.ts), strongest first: each by its name, the SHA-256 of its file, the file's URL, and a line on how strong it is, which the net choice shows and nothing else does, so the search descriptions say what each search does rather than how strong it is. The engine has one net built in, which needs no file; through 0.13.x it is the only one the package ships, `run2/g000`. Any other net is a file of the package, named with a `?url` import as the WASM is: the Worker downloads it and creates the engine with its bytes, and refuses the engine unless `engine.info.net.sha256` is the one listed, so a net is never played under another's name. A test runs the installed engine, asks it for its built-in net and checks that the list names it, so an upgrade that changes it fails the tests until the list does too. To offer a net the package ships, add it to the list. A saved setting or bot game naming a net the list no longer has plays the strongest.

Engine and API versions shown in the UI come from each engine response; application models must not encode a particular release version. UI-supported time and node limits and Multi-PV values live once in `analysis-settings.ts`, and cached reports from different engine or API versions are never compared as interchangeable search results. Serve emitted `.wasm` files as `application/wasm` in production. The 5×5 table is fetched as plain bytes and is already compressed, so any content type works and it needs no further compression. The engine needs WebAssembly's vector instructions and shared memory; in a browser without them `createEngine` rejects with `EngineLoadError` code `unsupported_browser` before downloading anything, and the Worker reports that the browser is too old. Code `out_of_memory` that survives the smaller engine asks the user to close tabs or choose a smaller table.

## Playing the bot

A game against the bot never reaches the server: the engine runs in the browser, and the game is kept in local storage under `poe2-bot-games`, the last setup under `poe2-bot-setup`. The bot has an engine client of its own, [`bot-engine.ts`](../frontend/src/features/bot/bot-engine.ts), apart from the analysis engine, so the analysis settings never change how it plays: one thread, the default 64 MiB table, and its own search and net. It keeps what it searched from one move to the next, as the analysis engine does: minimax its table, and MCTS its tree, so after your reply MCTS starts from the playouts it already made below the new position, and they count towards its node limit. A position's move can therefore depend on the moves that led to it, and a resumed game, whose engine starts empty, can play otherwise than one played straight through. On 7×7 the bot searches by minimax, with the net chosen (the strongest unless another is), or MCTS, chosen when the game starts, to a node limit (`maxNodes` alone, however long a slow device takes) or a time limit; on 3×3 and 5×5 the engine is exact, so the bot plays perfectly and ignores both. A search that ends before minimax finishes its first depth is asked again for that depth alone. The bot's reply waits at least 400 ms after your move, so you see yours land first.

Only your side has a clock. It runs on your turn and never pauses, closed tab included: the game keeps when your turn began, in wall time, and is lost on time as soon as a page reads it after your balance is spent. A finished game opens in the replay view (`ReplayView`, given who played by a `ReplayIdentity`), with the full engine analysis; saving with the move count it was played on keeps two tabs from both moving.

## Clocks

PostgreSQL decides elapsed time and timeout for games on the server; only a game against the bot, which the server never sees, is timed in the browser. The browser subtracts monotonic time from the latest snapshot only for display; it must never finish a game locally or reset the clock anchor when a screen mounts. Finished replays use persisted final balances.

## UI and accessibility

Global tokens and responsive layout live in [`index.css`](../frontend/src/index.css); reusable controls live in `ui/`. Prefer existing tokens and primitives, and make selected controls distinguishable without relying on a subtle shadow or color alone.

Interactive behavior must remain usable without a pointer:

- use native controls where their semantics fit;
- keep one interactive board cell in the tab order and support spatial keyboard movement;
- expose unavailable cells with `aria-disabled`;
- label read-only boards and playback controls;
- manage modal focus and safe dismissal; and
- honor reduced-motion preferences.

Theme bootstrap in [`index.html`](../frontend/index.html) must remain behaviorally aligned with the React theme provider.

Keep words on screen few and plain:

- name a control or a field, and let a hint add only what the control cannot show;
- say a state in a line ("Your turn", "Draw"), and leave the reasons the page already shows unsaid;
- word an error as what happened and what to do, not how the client or server works; and
- call a placement a move, not a ply, and Player 2's extra points the handicap, not a head start.

The gear in the top bar opens the settings: what the board draws, whether a board to play on is large (off until switched on, as above), whether the timeline under the board draws a line (the default) or bars, whether that timeline shows its y-axis (on) and faint grid lines (on), whether the exponent ladder shows (off until switched on), and how an analysis board marks the engine's top moves: as ghost pieces (the default), see-through discs with a dashed rim where the piece would go and the number inside, or as numbered badges in the squares' corners. A ghost covers the square's gain, so the gain number is not drawn there, but it stays in the square's name. A ghost can show its line's evaluation instead of its rank (off until switched on), in the readout's colours: blue when it favours Player 1, orange when it favours Player 2. A corner badge has no room for one, so the switch shows only beside ghost pieces. Each timeline's scale is the tightest round one that holds every value it shows, in at most four even steps of half a point or a round number of points, and at least one point tall, so it changes as the values do and small swings stay visible. A line's scale takes zero in only when its values reach it, so a lead that stays between +1 and +2½ fills the strip; bars measure from zero, so theirs always does, wherever zero then falls. Components in `board/` take the look as a prop rather than reading the settings themselves. A scrubber's range input spans only the plot, past the y-axis, so a click selects the move under it. Each change applies at once and is kept in this browser's local storage, never on the server. Rated games draw neither board aid, whatever is chosen. The settings dialog is portalled to `document.body`, because the top bar's backdrop blur would otherwise contain its fixed overlay.

## Tests

Tests are colocated with source. [`test/render.tsx`](../frontend/src/test/render.tsx) renders the real route and provider tree, while [`test/fakes.ts`](../frontend/src/test/fakes.ts) supplies injected services and protocol-valid fixtures. Generate game facts through `@poe2/rules` instead of duplicating rule logic.

A test named `*.node.test.ts` runs in Node, not jsdom, as the `@poe2/frontend-node` Vitest project, and is typechecked with `tsconfig.node.json`: it is for what jsdom cannot run, such as the engine itself, which [`engine-nets.node.test.ts`](../frontend/src/features/analysis/engine-nets.node.test.ts) creates to read its built-in net. Add what such a test imports to that config's `include`.

JSDOM does not verify layout, native range behavior, focus-ring appearance, or animation timing. Check those behaviors in a browser when changing shared controls or responsive board layout. Commands are listed in [the developer guide](./dev.md#quality-and-tests).
