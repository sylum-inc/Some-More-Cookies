# Handoff — 30 December 2026

For whoever picks this up next. It says where the work stands, what it is trying
to be, what to do next and what will trip you up. It is a note and not a
document: **delete it in the last commit before #5 is merged.** What should
outlast it is in [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) (Session 22
is this stretch of work, and "Known shortfalls" is the list),
[`ARCHITECTURE.md`](./ARCHITECTURE.md) (4.1 is how the picture is made) and
[`PRODUCT_SPEC.md`](./PRODUCT_SPEC.md).

## Where things stand

| | Branch | Into | State |
| --- | --- | --- | --- |
| [#4](https://github.com/sylum-inc/Some-More-Cookies/pull/4) | `claude/test-coverage-analysis-zd7etk` | `main` | Finished. Every check green. Waiting for the owner. |
| [#5](https://github.com/sylum-inc/Some-More-Cookies/pull/5) | `claude/landmarks-and-coals` | #4's branch | **Work goes on here.** |

- **Start from `claude/landmarks-and-coals`.** `main` is over a hundred commits
  behind it, and a fresh clone opens on `main`.
- Merging is the owner's to do: #4, then #5, which GitHub points at `main` by
  itself once #4's branch is gone. The public site changes only when the Pages
  workflow is run by hand after that, and that is the owner's too.
- Nothing is half done and nothing is uncommitted. On 30 December the types, the
  3,579 unit tests and all twenty browser suites passed in the container this was
  written in, at `12b49cb`, which is the last commit that changed more than words.
- **GitHub had run none of it by then.** From 17:34 UTC that day it gave this
  repository no machine, and its newest run sat at "queued". The last run on this
  branch that finished was at `96a099a`, with `hands` and `pwa-update` red, and both
  were put right after it. So look at the newest run before anything else, and at
  #5's checks before calling it ready. One that says "pending" is behind an older
  run whose last job never got a machine, and
  `gh api -X POST repos/sylum-inc/Some-More-Cookies/actions/runs/<id>/force-cancel`
  on the older one lets it through.
- Nothing here has ever been on a real phone.

## What it is trying to be

A handheld game from the early 2000s made by the best people who made them: PS1
corners and dots, and richer than anything that machine ever ran. Cozy and a
little eerie, and never horror. Four things steer everything:

- **Show it, and do not say it.** A line or two at a time, and the rest only for
  somebody who asks.
- **What is on the screen belongs to this moment**, is drawn in the game's own
  dots, and can be pressed.
- **Moving the camera is an event.** What is bright drags, the sun flares through
  the trees, the head has weight.
- **No marks out of ten.** One list of what is wrong with it, worst first, and
  work goes on the top of the list.

That came out of five things the owner asked for. Four are done, so keep them that
way and do not start them again:

| Asked for | |
| --- | --- |
| Less text | **Done** (Session 22). |
| A rich HUD that fits the moment and can be pressed | **Done.** Drawn icons that change with what you are doing. |
| Sprite sheets, and a much richer world | **Done**, for the woods, the ground, the landmarks and the HUD. |
| Far more to see when the camera moves | **Done** (Session 22). |
| Modelled like a big game on a handheld of the early 2000s | **All but the animals**, which are the last of the stand-ins (S27). |

Settled, and not to be opened again: the colour of the ground stays as it is.
Trees are the species the file names, at the heights it gives. The fire throws a
shadow only on the `high` setting. A bite is taken out of the s'more itself.
Everything is drawn by code (ADR-0002) and `packages/sim` never touches the clock
or `Math.random` (ADR-0001). No player is ever shown a number, a bar or a streak.

## How to judge it

These are the ideas that found nearly everything worth fixing.

1. **A campsite's own file is the brief** (`packages/content/src/environments`).
   Each names its ground, its trees, its landmarks, its animals, its air and its
   sounds, in good sentences. Whenever something looked generic, the file had said
   exactly what it should be and nothing had read it.
2. **What is written and never drawn looks just like what was never written.** No
   test fails. Search for the fields nothing reads.
3. **Look first. Then measure, then fix, then prove the test fails on the old
   build.** Guessing from the code has been wrong more often than right.
4. **What is said at every campsite is true at every campsite**, in the words of
   somebody who is there. One sentence at a time.
5. **What you press is the thing**, and not the ground behind it.
6. **Nothing painted is one dot wide, and no noise has a direction.** Both turn
   into sparkle and stripes at 240 lines.
7. **A test that wobbles has a cause.** Every one so far had: either the game had
   a fault or the test asked in the wrong way.

## What to do next, worst first

The S numbers are rows in "Known shortfalls".

1. **The animals (S27).** The biggest thing left, by a distance. Sixty-five kinds
   are one black box with a tail, and a loon, a crab, a seal and a firefly are all
   it. See for yourself:

   ```bash
   npm run look -- now animals "loonwater_narrows;noon;3.2,3.2,0.78,-0.5;;;loon" \
     "longlight_shore;noon;3.2,3.2,0.78,-0.5;;;harbour_seal" "mirror_flats;dusk;3.2,3.2,0.78,-0.5;;;kit_fox"
   ```

   The landmarks were in the same state and are the pattern to follow
   (`render/landmarkModels.ts`, ARCHITECTURE 4.1v): one builder to a sentence, one
   sheet, one material, and a test that asks something of all of them at once.
   Each animal's `note` says how it looks and what it does. Shape and way of
   moving come first (walks, hops, flies, swims, sits on a rail), and then where it
   may be: a loon belongs on the water, and today it is stood on the ground as if
   the lake were not there. Eyes that catch the firelight before the body does are
   the best thing in `Wildlife.tsx`, so keep them. One mesh for each and its eyes
   would cost less than the five that are drawn now.

   Read through, the sixty-five come to thirteen bodies, and the rest is size,
   colour and one thing each is known by (the ringtail's bands, the kit fox's ears,
   the notch in the shore fox's):

   | Body | Kinds | |
   | --- | --- | --- |
   | A bird that perches | 17 | Jays, finches, wrens, a thrush, the raven, the swallow. The lark and the ptarmigan run. |
   | An owl | 5 | Upright, with a face. Two hunt low and without a sound. |
   | A nightjar | 3 | Long wings. Sits lengthways on a rail, or on warm rock. |
   | A bird on long legs | 5 | Oystercatcher, sanderlings, avocets, heron, curlew. |
   | A big bird at the water | 2 | The loon, and nine pelicans in a line. |
   | Small, on four legs | 11 | Squirrels, mice and rats, pika, hare, ermine, ringtail. |
   | The size of a dog | 6 | Two foxes, the coyote, the raccoon, two beavers. |
   | On hooves | 2 | Three sheep, four pronghorn. |
   | Low and wet | 4 | Three frogs and a newt. |
   | More than four legs | 2 | The crab, and six scorpions that only show under UV. |
   | A back or a head in the water | 3 | Seal, catfish, gar. |
   | A cloud | 3 | Fireflies, midges, brine flies. Points, and never one alone. |
   | A sign of one | 2 | The bear and the moose. |

   Many of them come as several (a dozen sanderlings "as one animal") and the pool
   is four of anything. And three should hardly be seen at all. The curlew is
   "never seen" and comes within six metres, the bear "never appears" and does,
   and the moose is four hundred metres off in its file and twenty-one in the game.
2. **Lights that are only in the words (S28).** Fireflies at Cicada Bottoms, which
   is for watching them as much as for fishing, going off "in something that is
   almost but not quite a rhythm" and leaving when a torch comes on. Then the
   aurora at Loonwater, where "the lake doubles it": put it in `skyColour`
   (`render/sky.ts`) and the water has it too, because it asks the same function.
   Then moths at the lantern, heat lightning and the moonbow. `weather.skyEvent` is
   stepped already and nothing draws it.

   Where I would start: the flies share a beat that keeps nearly catching and then
   slips, worked out from the time alone, in one batch of points, and the black
   water has them too. The aurora is rays that lean and travel, green at the foot,
   and the radio's static comes up before it does, which the files of Loonwater and
   Ashfall both ask for.
3. **What the campsites are for (S29).** Four promise something you cannot do.
   Begin with answering the loon and calling into the slot, because the loon's
   call and the canyon's echo are already in `apps/web/src/audio` and only the
   asking is missing.

   Where I would start: hold to call, and slide up for the break in the wail. If it
   is near enough the pair answers from wherever they are and everything else goes
   quiet, and if it is not you get your own voice back off the island and nothing
   says you failed. In the slot a press is a clap and a hold is a note, and it comes
   back twice, after 0.4 seconds and 1.6, in two tones. Each needs a key as well as
   a finger.
4. **The grey sheet on wet ground at night (S30).**
   `npm run look -- now wet "pine_hollow;night;4,-2,0.6,-0.2;rain;0.6"`
5. **Reference pictures that notice (S26).** Hold the weather and the hour in
   `e2e/stages.ts`, then tighten. Worth doing before much more art.
6. **Look at what nobody has looked at (S31).**
7. **The small things (S32).**

A real phone comes before any of it, if the owner can hold one: whether 240 lines
read at arm's length, whether roasting works under a thumb, how long the first
picture takes (S2, S3, S9, S18). None of that can be found out here.

## How to work here

One pair of hands, in the open: the owner asked for no agents and no workflows,
for small finished pieces, and for each to be committed and pushed as it is done.
Which branches you may push to is theirs to tell you.

```bash
git checkout claude/landmarks-and-coals && npm install
npm run typecheck && npx tsc -p e2e --noEmit     # a minute
npx vitest run                                   # a minute and a half, 3,579 tests
npm run look:build -- now                        # six seconds
npm run look -- now sheet "pine_hollow;noon"     # any campsite, hour, weather and place
npm run look:what -- now "pine_hollow;noon" 0.5,0.8   # what is drawn there
npm run e2e:beside -- now 2 hands place          # suites side by side; perf and visual alone
```

[`tools/README.md`](./tools/README.md) has the rest. The rhythm that works: keep a
build called `before`, change something, build `after`, look at both on one sheet,
run the suites it touches, write a line in the plan, commit, push.

- **GitHub runs everything on every push, and a push cancels the run before it.**
  It is 23 checks and takes 25 to 40 minutes once it starts. Finish the piece and
  then push.
- **Room to spare.** On the middle setting 90 draw calls of 120 and 48,905
  triangles of 75,000, both at arrival. On `high` 174 of 200 at Loonwater and
  84,721 of 88,000 at Cedar Switchback, which is almost none: something has to
  come out of Cedar before much more goes in. `invariants` allows it 18 kinds of
  material and it has 18.
- **Every piece of work ends in the documents**: what was wrong in the plan, how it
  is done now in ARCHITECTURE, the row in "Known shortfalls".
- **The repository is public.** Nothing about anybody goes in it.

## What will trip you up

- **An id no campsite has is quietly another campsite.** They are pine_hollow,
  cedar_switchback, meltwater_cirque, loonwater_narrows, longlight_shore,
  lantern_mesa, foxglove_fells, ashfall_barrens, sweetgrass_coulee,
  copperline_halt, mirror_flats and cicada_bottoms. `npm run look` says so; a page
  opened by hand does not.
- **`--update-snapshots` on its own rewrites only pictures that fail.** Use
  `npm run visual:update`, and look at all sixteen.
- **After `act(page, 'arrive')`, wait** for the stage to be `at-fire` and for
  `waitForCameraStill` before moving anybody. Their height is the ground's to
  decide, so set `x` and `z` and leave `y`.
- **Read boxes that belong together in one `page.evaluate`.** Two questions are two
  frames, and with no graphics card a frame can be half a second.
- **Points, lines and anything additive must say `fog: false`**, and points
  `frustumCulled={false}` and a size from `pointSize`. By day, additive orange on a
  blue sky is white.
- **Snow only falls at Ashfall, Meltwater and Loonwater.** Asking for it elsewhere
  proves nothing.
- **Angles.** A bearing b points to (cos b, sin b) in x and z. `rotation.y = t`
  takes +x to (cos t, −sin t). The animals keep theirs the other way about
  (`wildlife.ts` puts them at sin, cos).
- **A landmark's geometry is in its own coordinates.** Use `matrixWorld`.
- **The scene hears a press before the page does.** That is how a thing says the
  press is its own (`onTheMachine`, `onTheSmore`). A click comes after the finger
  has lifted, which is too late, and `footwork` in `World.tsx` is what puts that
  right.
- **`vite-node` needs `--config vitest.config.ts`** to find the packages.
- **The `ground` suite rewrites `artifacts/ground-profile.png`**, which is tracked,
  and the flame in it is never twice the same. Put it back
  (`git checkout -- artifacts/ground-profile.png`) unless the ground has changed.
- **`artifacts/look` is thrown away with the machine.** A build called `before` has
  to be made again in a new session, from the commit you want to compare with.

## Looked into, and not faults

- The white stripe in the ground at Loonwater is the quartz seam, which is a
  landmark. The dark boxes on Cedar's moss are the trail sign's shadow. Longlight's
  small stones are dark because its rock is.
- The vivid green rings at Ashfall are thermal moss round the vents. The file asks
  for them, and for that green.
- With no graphics card and nothing else running the world opens in 3.1 seconds,
  against 2.8 on #4's branch. That quarter of a second is known. If it is six, or
  twelve, something else has the processor.
- Walking on after a tap on the ground is right. It is only a tap on a *thing* that
  should not do it.
