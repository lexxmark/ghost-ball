# Ghost Ball: billiards shot trainer

A browser trainer for shot selection and cue-ball control. The player declares a shot (ball, pocket, optional
cue-ball target, speed, tip position, elevation); the app solves the aim, simulates it, and explains the result.
There is no stroke gesture: this trains decisions, not the arm.

Owner's goal: intuition across pool, snooker and Russian billiards (pyramid). It must work on a laptop (mouse
or touch), a phone and a tablet. The owner plans to rework the controls himself, so do not redesign the control
layout unless asked.

## Guiding principle: real look and feel
The player should see and do everything as close as possible to how it is at a real table. Concretely:
- Views are places a player's eyes can be. Sight sits on the cue (`camera.js` `SIGHT_EYE`: eyes directly above
  the cue, 12 cm over it, a little behind the bridge), moves sideways with side spin and rises with elevation.
  "My view" is the same construction with the player's own numbers (`cfg.eye`: height, sideways offset, distance
  back), set by dragging in that view and saved, so every shot and every game is sighted from the same place.
  Stand is upright behind the cue and never over the middle of the table. After a shot the views stay where the
  player stood. Top is the one deliberate exception, a planning diagram.
- Turning the cue is the aim wheel along the bottom of the table (`session.turnCue`, `AIM_GEARS` of 1, 0.1 and
  0.01 degrees per tick; arrow keys do the same; dragging sideways in Sight too). The angle is kept exact, never
  rounded per step. This precision is required: measured pot windows on the pyramid table are about ±0.05 to
  ±0.09 degrees for ordinary pots, and about ±0.01 for the break shot that sends the cue ball off the corner of
  the rack into the far corner pocket. Do not coarsen the finest step.
- Equipment is to scale for each game: ball size, pocket size and shape, table markings, cue thickness.
- When adding anything, ask what the player would see or do at the table and match that before adding helpers.
  Helpers (guide lines, solved aim) must be things the player can turn down.

## Commands
- `npm install` once (esbuild, plus three for offline test builds).
- `npm test` runs the unit tests (Node's built-in runner, no browser).
- `npm run build` writes `dist/ghost-ball.html`: one self-contained page, three.js r128 from cdnjs.
- `npm run build:local` writes `dist/test.html` with three.js from node_modules and the `window.__gb` test hook.
- `python3 tests/e2e/smoke.py [screenshot-dir] [parts]` drives `dist/test.html` in headless Chromium (Playwright).
  Parts: basic, endstate, games, progressive, advice, phone-ru (comma-separated; default all). The whole run takes about 6 minutes,
  so in a time-limited shell run the parts separately.
- `npm run serve` serves `src/` unbundled at http://localhost:8080 for quick edits (ES modules load directly).

## Layers (imports only go downward)
```
src/app/     DOM and three.js: scene, camera, guides, planner, session, controls, coachPanel, input, main
src/coach/   wording: facts -> sentences and HTML strings in the current language (no DOM access)
src/i18n/    index.js (t, say, num, ordinal, plural rules) and one catalogue per language: en.js, ru.js
src/games/   rule modules: practice, eightball, nineball (+ common, index)
src/core/    physics, aiming, analysis, presets, positions, drills (pure, deterministic, runs in Node)
```
`core` and `games` never produce wording. When they must say something (a foul, a status line) they return a
message, `msg(key, params)` from `core/message.js`, and the app turns it into words with `say()`.
- `core/table.js` `makeTable(spec)`: geometry and friction. Every dimension is a spec field with a pool default,
  including rounded pocket jaws. `core/presets.js` `FAMILIES` holds one spec per kind of table (pool, snooker,
  pyramid) with its sizes and pocket openings; `tableFromConfig(cfg, family)` also adds `T.marks` (spots, baulk
  line, the D). `core/ballsets.js` says which balls each game uses and what they are called.
- `core/simulate.js` `simulate(T, balls, shot, opt)`: variable step, exact motion inside a step (slide then
  roll), time-of-impact backtracking. Full 3D spin; ball-ball friction gives throw; cushions take spin; squirt is
  an angle at the strike; swerve comes from elevation plus side spin.
- `core/aim.js`: `geoAim` (plain ghost ball), `solveAim` (secant refinement against the simulation, then the pot
  window; the aim is the middle of the window), `solveCarom` (the cue ball itself drops after hitting an object
  ball: pyramid's "свояк"), `minElevation`, `rollDistance`.
- `core/progressive.js`: progressive drills (six, built from the table's own size so they work on every table),
  `attemptMade` (judged from the simulation alone), and run logic: ten attempts, a make moves up a level and
  scores that level, a miss moves down. History per drill and table is in localStorage `ghostball.progressive`
  (`session.progressHistory`): the next run starts where the last ended, best run is kept.
- `core/advice.js`: the coach's advice after a shot. Diagnoses what the shot needed (pot, ring, no scratch),
  then searches for the smallest change that does it, checked by simulation: speed only, then tip height, then
  side spin off, then speed and tip together. A missed pot with a window gets an aim correction instead (fuller
  or thinner, mm at the object ball, degrees on the aim wheel). `replayWith` uses the planner's own elevation
  rule, so "Try this" (`coachPanel.tryAdvice`) plays exactly the stroke that was tested. `coach/advice.js` words it:
  what to change, why (one mechanics sentence chosen for this shot), and one thing to remember.
- `core/shotfacts.js`: simulation -> facts (cut, roll state at contact, throw, deflection, miss reason).
- `core/evaluate.js`: replay with execution errors -> pot percentage. `core/alternatives.js`: rank every plain
  pot. `core/variants.js`: tip-height comparison and the speed/spin search for a cue-ball target.
- `games/common.js` documents the game-module interface and the report/verdict shapes.
- `app/store.js`: the shared state `S`, saved settings `cfg`, and a small event bus. Read its header first.
- `app/session.js`: set-up, shoot, judge by the game's rules, retry, play on, saved positions.

## Conventions
- Metres, seconds, radians (S.shot.elev and aimOff are degrees because they mirror sliders). Origin at the table
  centre, x along the length, z up. Pockets are indexed 0 to 5 counter-clockwise from the bottom-left corner.
- `balls` has one entry per ball of the game's set, indexed by id (16 for pool and pyramid, 22 for snooker);
  id 0 is the cue ball; `on: false` means off the table. Snooker: 1 to 15 reds, 16 yellow ... 21 black.
- The table and ball meshes are rebuilt by `session.ensureEquipment` whenever the game's family or ball set, or
  a table setting, changes. Table size is stored per family in `cfg.sizes`.
- Tip offsets `a` (right +) and `b` (up +) are in ball radii; 0.5 is the miscue limit; `b = 0.4` is natural roll.
- The planned simulation is the shot: Shoot replays `plan.sim`, so guide lines never disagree with the result.
- Core and game functions do not mutate their inputs; `judge` returns a new state.
- three.js is a global from a script tag (`app/three.js`); only touch it inside functions.
- New behaviour in core, games or coach gets a unit test. UI flows get a line in the smoke test.
- No user-visible text in code or in `index.html`. Markup carries `data-i18n` (text), `data-i18n-title` and
  `data-i18n-aria`; code calls `t('key', {params})`. Each sentence is one key: do not glue fragments together,
  because word order and grammatical case differ between languages. Counts use plural forms keyed by `count`;
  numbers shown to the player go through `num()` (Russian uses a decimal comma).
- Things with names (pockets, drills, cloths, speeds, skills, games) have ids; the name is the key
  `<prefix>.<id>`. Stored data keeps ids and numbers, never text, so it follows the language when shown.
- Interface text: sentence case, plain words, typographic quotes, no jargon the player has not met.

## Adding a language
1. Copy `src/i18n/en.js` to `<id>.js` and translate the values. Keep every key and every `{placeholder}`.
   Plural entries need the forms that language uses (`Intl.PluralRules` categories; Russian: one, few, many, other).
2. Register it in `src/i18n/index.js` (`CATALOGUES` and `LANGUAGES`).
3. Run `npm test`: `tests/i18n.test.js` fails on a missing key, a lost placeholder or a missing plural form,
   and renders rule verdicts and a shot breakdown in every language to catch gaps.
4. Check the phone layout: `tests/e2e/smoke.py` asserts the toolbar does not run under the Shoot button.
Russian notes: ball and pocket names are written to stand in the nominative or accusative ("шар 3", "в правую
верхнюю угловую лузу"), so sentences are phrased to need only those cases. Terms: биток, прицельный шар, луза,
борт, накат, оттяжка, клапштос, резка, снос (squirt), отброс (throw), выход (position), подход (inning).
The language is the saved choice, else the browser's, else English; the menu is in the header.

## Games
- `practice` (drills, open table), `eightball`, `nineball`: pool. `snooker`: reds and colours, respotting, foul
  values, score, break, visits. `pyramid`: dynamic (Nevsky) pyramid, where object balls and cue-ball pots both
  score and a foul gives a ball back.
- A cue-ball pot is declared with `S.sel.potCue` (checkbox shown when `game.cuePotCounts`): `chain[0]` is the ball
  to play off, `pocket` is where the cue ball goes; the planner uses `solveCarom` and sets `plan.carom`.

## Adding a game
1. Table: add or reuse a family in `core/presets.js` `FAMILIES` (ball radius, pocket mouths, facing angles, jaw
   radius, shelf, cloth) and its marks.
2. Balls: add the set to `core/ballsets.js` (count, names) and `app/theme.js` `ballLook` (how each is painted).
3. Rules: write `games/<name>.js` with the interface in `games/common.js`; register it in `games/index.js`
   (`BY_MODE`, `GAME_MODES`, `ALL_GAMES`); add its names, memo, fouls, notes and status lines to every catalogue;
   add tests next to `tests/families.test.js`.
4. Free pyramid ("американка") is the next one wanted. It lets any ball be struck, so `cueId` must stop being 0
   in `app/` (the core functions already take `cueId`): `planner`, `guides`, `camera.aimFrame`, `scene.placeCue`,
   `shotfacts.firstCueHit`, `alternatives`, `variants`, plus a way to pick the cue ball in `input.js`.

## Known limits
- Pocket and cushion behaviour is plausible, not calibrated against measurements. Constants are in `makeTable`.
- Rules are for one player: fouls, legal first ball, 8-ball groups, innings. No opponent, no push-out, no
  three-foul rule, no break requirements.
- Snooker leaves out the free ball, the miss rule and touching balls; a colour whose spot is taken goes to the
  nearest free place, not the highest free spot. Pyramid: after a cue-ball pot the trainer removes the ball that
  was played off (a player would choose), and "from hand" restrictions are not applied.
- Snooker and pyramid pocket shapes and sizes are approximations from published dimensions, not templates.
- The coach's spin comparison, target search and shot ranking cover object-ball pots only, not cue-ball pots.
- The fixed drills exist for pool only; the progressive drills work on every table.
- No bank or kick solver, no jump shots; massé only as far as swerve.
- No lint or type checking yet. JSDoc types are written so `tsc --checkJs` can be switched on.
- Not tried on real phones or tablets; the phone toolbar is tight at 390 px wide, more so in Russian.
- The fonts are IBM Plex Sans and IBM Plex Sans Condensed (chosen because they include Cyrillic). They load
  from Google Fonts, so the test browser, which has no network, shows a fallback font.
- The Russian wording has not been reviewed by a native-speaking player.

## Scored drills are played as at the table
In a progressive drill (`S.game.progressive`): no guide lines (`guides.js`), no solved aim (`planner.js` points the
cue at the object ball's centre and the player turns it; `plan.manual`), no cut angle, window or throw in the
Shot tab, and the coach tools refuse until the balls stop. The solution is still computed for the breakdown
afterwards ("your aim was 0.04° left of the middle of the pot window"). Try again is a practice repeat
(`S.repeat`) and is not scored. Keep it this way: helpers before the shot would make the score meaningless.
Speeds are kept to 0.01 m/s (slider of 1000 steps, plus buttons of about 1%) because the lag drill needs it.

`tests/progressive.test.js` proves every drill can be made at levels 1, 4, 7 and 10 on all three tables by
searching tip heights and bisecting speed. Run it after changing any drill, table or physics constant.
Pyramid windows are tiny: the cut drill is ±0.027° at level 1 and ±0.007° at level 10, below one 0.01° tick, so
only a drag on the aim wheel reaches the top levels. That is a consequence of the modelled 68 mm balls and tight
pockets; the owner has not yet decided whether to shorten the pyramid distances.

## When nothing is left to play
`games/index.js` `tableStatus(game, state, balls)` returns 'over' (rack won or lost), 'empty' (no object ball on
the table) or 'play'. Progressive drills are always 'play' (the lag drill uses the cue ball alone). While it is not
'play', the planner makes no plan, the shot controls are hidden and an end card sits on the table
(`controls.updateEndCard`): New rack, Set up again or New open table, plus Next drill for fixed drills. After the
shot that ends the rack, the after-shot "Play on" button carries the same label and starts again. Never ask the
player for a shot when there is nothing legal to hit.

## The breakdown after a shot
Order on the Coach tab: verdict, drill or game result, what happened (miss reason, position), the advice box,
fouls, and then the full mechanics folded under "Full breakdown". Keep the advice to one change, one reason and
one reminder: the owner asked for advice that is clear, simple and about this shot only. Every advised change
must be verified by simulation before it is shown; never give advice from rules of thumb alone.

## Practice methods to adopt (researched November 2026; keep each one physical)
- Progressive drills (Bob Jewett; used throughout Dr. Dave's Billiard University exams): done, see above. More
  drills would fit the same shape: stun to a ring, rail cut shots, position for the next ball.
- Scored exams: fixed sets of drills with a total score, to see progress over weeks. Needs stored history.
- Playing the ghost: break, take ball in hand, try to run out; one miss and the rack is lost. A widely used
  self-rating game for 9-ball and 10-ball. Our 9-ball module already has everything except the scoring.
- Other solo rating games named by the same sources: Equal Offense, Hopkins Q Skills, 15-ball rotation.
- Real-table apps (DrillRoom, WPB Pool Training) track drills by category: speed control, shotmaking, position,
  safety. A category label and per-drill history would let this trainer plan a session the same way.
- Not adopted on purpose: anything that plays the shot for the player or shows the answer before they commit.

## Next steps
- Turn on ESLint and `tsc --noEmit --checkJs`; fix what they find.
- Free pyramid (any ball as the cue ball), then combined (Moscow) pyramid.
- Drills for snooker and pyramid; cue-ball pots in the shot ranking.
- Bank and kick aiming; a manual-aim mode; progress history beyond the last 30 guesses.
