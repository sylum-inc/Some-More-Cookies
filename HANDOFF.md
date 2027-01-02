# Handoff — 2 January 2027

For whoever picks this up next. It says where the work stands, what it is trying
to be, what to do next and what will trip you up. It is a note and not a
document: **delete it in the last commit before #5 is merged.** What should
outlast it is in [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) (Sessions 22
to 26 are this stretch of work, and "Known shortfalls" is the list),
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
- Nothing is half done and nothing is uncommitted. On 2 January the types, the
  7,232 unit tests and all twenty-one browser suites passed in the container this was
  written in.
- **GitHub has run none of it.** From 17:34 UTC on 30 December it has started no job
  for this repository, so every check since is red without having looked at anything.
  Only the owner can change that. The last run on this branch that finished was at
  `96a099a`, with `hands` and `pwa-update` red, and both were put right after it. So
  look at the newest run before anything else, and at #5's checks before calling it
  ready.
- Nothing here has ever been on a real phone.

## What it is trying to be

A handheld game from the early 2000s made by the best people who made them: PS1
corners and dots, and richer than anything that machine ever ran. Cozy and a
little eerie, and never horror. Four things steer everything:

- **Show it, and do not say it.** One line at a time, two short rows at the most, and
  only what cannot be seen from there. Whoever has the picture read to them is told
  the rest.
- **What is on the screen belongs to this moment**, is drawn in the game's own
  dots, and can be pressed.
- **Moving the camera is an event.** What is bright drags, the sun flares through
  the trees, the head has weight.
- **No marks out of ten.** One list of what is wrong with it, worst first, and
  work goes on the top of the list.

That came out of five things the owner asked for. All of them are done, so keep them
that way and do not start them again:

| Asked for | |
| --- | --- |
| Less text | **Done** (Session 22, and then properly in Session 26). One voice at a time, each hint and each remark once ever, and nothing that can be seen. What is new to be said at a campsite goes into its file's `says`, and `validate.ts` and `plates.test.ts` hold it to two rows. |
| A rich HUD that fits the moment and can be pressed | **Done.** Drawn icons that change with what you are doing. |
| Sprite sheets, and a much richer world | **Done**, for the woods, the ground, the landmarks and the HUD. |
| Far more to see when the camera moves | **Done** (Session 22). |
| Modelled like a big game on a handheld of the early 2000s | **Done.** The animals (Session 23), and then the other people at a shared fire and everything there is to find (Session 26). |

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
   somebody who is there. And it is worth saying only if they cannot see it from there.
5. **What you press is the thing**, and not the ground behind it.
6. **Nothing painted is one dot wide, and no noise has a direction.** Both turn
   into sparkle and stripes at 240 lines.
7. **A test that wobbles has a cause.** Every one so far had: either the game had
   a fault or the test asked in the wrong way.
8. **One evening never shows that all of them are the same.** Look at the second and
   the third. Half the wood had moved by the next evening, and everything that came and
   went did it at the same second as the time before, and each picture was a good one.
9. **A tool sees what the tool does.** Playwright presses a page by looking into it, so
   in every test there was sound, and whoever had only the keys heard nothing. A radio
   measured by itself was well, and beside the fire nobody could hear it. So ask once in
   a while the way somebody who plays it would: with the keys alone, on a phone, from
   the seat, in the largest letters there are, with everything else going on. And what
   a tool says it cannot do is where to look next. The one that measures the sound could
   not do an echo, and said so under every number, and at three campsites the echo was
   louder than what it was the echo of.

## What to do next, worst first

The S numbers are rows in "Known shortfalls".

1. **What is told of each machine's habits (S43)**: the door that wants a second push, the run that is a
   few seconds longer, the one that sounds lazy in the cold. It is told there, and they all do the same.
2. **Two s'mores at once at a shared fire (S35).** Now each is somebody's, but there is one
   stick, one stump and one machine. It is the largest thing on the list and changes what the
   place is, so ask the owner first.

What is told at a campsite happens (S38), all eighteen of them, and the two things that are brought
back from one are in the Passport. What there is to find (S37) is done, all thirty-one of them. Another one wants a place in the model of
what it is on, and a test fails until it has one (ARCHITECTURE 4.1am). So is where the wood is
kept (S39), all thirty-nine of them: another wants a picture, and a place in the model of whatever
keeps it, and a test fails until it has both (4.1ao). And so is what is on the radio (S41), all
fifty-four stations: another wants to have written down what it plays and what is said on it, and each
word of that wants to be in `audio/words.ts` (4.1aq).

What the campsites are for (S29) is done, all twelve of them. If there is ever another:
each is something that is done with the hands and answered, by a key as well as a finger.
`scene/heldFinger.ts` is a finger held to something, a button that is held and slid is
`handleCall` in `App.tsx`, and `scene/soak.ts`, `mothsheet.ts`, `shadowplay.ts`,
`register.ts`, `listening.ts`, `whistle.ts` and `rail.ts` are what each looks like.

A real phone comes before any of it, if the owner can hold one: whether 240 lines
read at arm's length, whether roasting works under a thumb, how long the first
picture takes (S2, S3, S9, S18). None of that can be found out here. Nor can what any
of it sounds like (S7): every sound at every campsite is new since anybody could have
heard one, and `npm run audio:soundscape` leaves all of them in `artifacts/audio` to be
played.

## How to work here

One pair of hands, in the open: the owner asked for no agents and no workflows,
for small finished pieces, and for each to be committed and pushed as it is done.
Which branches you may push to is theirs to tell you.

```bash
git checkout claude/landmarks-and-coals && npm install
npm run typecheck && npx tsc -p e2e --noEmit     # a minute
npx vitest run                                   # two minutes, 7,232 tests
npm run look:build -- now                        # six seconds
npm run look -- now sheet "pine_hollow;noon"     # any campsite, hour, weather and place
npm run look:what -- now "pine_hollow;noon" 0.5,0.8   # what is drawn there
npm run look:company -- now two "pine_hollow;night;2.4,1,3.5,-0.2;-1.5,0.9,-0.5,seated"   # with friends
npm run audio:soundscape -- --only night-pine_hollow,far-foghorn   # what is heard there
npm run e2e:beside -- now 2 hands place          # suites side by side; perf and visual alone
```

[`tools/README.md`](./tools/README.md) has the rest. The rhythm that works: keep a
build called `before`, change something, build `after`, look at both on one sheet,
run the suites it touches, write a line in the plan, commit, push.

- **GitHub runs everything on every push, and a push cancels the run before it.**
  It is 23 checks and takes 25 to 40 minutes once it starts. Finish the piece and
  then push.
- **Room to spare.** On the middle setting 88 draw calls of 120 and 50,476
  triangles of 75,000, both at arrival. On `high` 163 of 200 and 85,048 of 88,000, both
  at Cedar Switchback, which is not much: something has to come out of Cedar before a
  lot more goes in. Three kinds of animal at once are up
  to eleven more draws and 18,000 more triangles, most at Longlight and Foxglove,
  which have the room. Three other people are seven more and 3,000 more on the middle
  setting, and about sixteen and 7,000 on `high`. `invariants` allows it 18 kinds of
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
  `npm run visual:update`, and look at all twenty-eight. If they changed and you did
  not mean them to, they are right and you are wrong: the clock is held while they are
  taken (`e2e/heldClock.ts`), and nothing in them is left to luck.
- **With the clock held nothing moves until it is let go**, not even what the page is
  waiting for. `openHeld` gets a campsite open that way, and `time.pass(ms)` lets some of
  it go. It is also how to ask what is told to the page and when.
- **A note in a campsite's file never reaches the screen.** It is for whoever draws the place.
  What is said is in `says`, and what could be seen goes to `seen(…)`, which is only read out:
  a test that waits for it on a plate waits for ever.
- **A hint is had once ever**, so a test that plays two evenings in one browser sees it in
  the first. `keepHints` leaves them up.
- **Whatever has a `filter` is what anything `position: absolute` inside it is placed against.**
  The box at the foot of the screen has one until a key is used.
- **To look into a page with Playwright is to press it**, as far as sound goes: `evaluate`,
  `waitForFunction` and every locator. A test of when a page can be heard asks nothing of it
  before the press (`access`, "the sound").
- **How loud something is has to be asked of the whole night.** `audio-stations.test.ts` shows how: the
  same evening twice, the second time with that one thing unplugged. `e2e/ear.ts` listens to the page
  itself. There is no sound in it until something has been pressed, and it stands still for a third of a
  second when there first is, which is long enough to make a voice of a clap.
- **With reduced motion the picture is black for a moment** each time the game takes somebody
  somewhere. `waitForCameraStill` waits for their eyes to be open.
- **After `act(page, 'arrive')`, wait** for the stage to be `at-fire` and for
  `waitForCameraStill` before moving anybody. Their height is the ground's to
  decide, so set `x` and `z` and leave `y`.
- **Read boxes that belong together in one `page.evaluate`.** Two questions are two
  frames, and with no graphics card a frame can be half a second.
- **Points, lines and anything additive must say `fog: false`**, and points
  `frustumCulled={false}` and a size from `pointSize`. By day, additive orange on a
  blue sky is white. And whatever says `fog: false` has to ask `render/mist.ts` how much of it there
  is in thick fog, or it hangs there by itself. `mist.test.ts` names the one that does not.
- **Snow only falls at Ashfall, Meltwater and Loonwater.** Asking for it elsewhere
  proves nothing.
- **Angles.** A bearing b points to (cos b, sin b) in x and z. `rotation.y = t`
  takes +x to (cos t, −sin t). An animal's `facing` is a bearing like any other,
  and its `bearing` in `wildlife.ts` is the other way about (sin, cos).
- **A landmark's geometry is in its own coordinates.** Use `matrixWorld`.
- **What a frame eases, the page must not give as well.** A light whose strength is worked out in
  the JSX jumps each time a line of words has the page drawn again. It says 0 there, and
  `changedByALine` is how to ask.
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

- **How far through the night it is stands still in the middle of it** (`nightProgressFromSun`), from four
  minutes into most evenings until forty. What happens at a time of night asks `hoursPastMidnight`.
- **What is left to chance goes by the evening or by the place**, `ritual.night` or `ritual.seed`
  (ARCHITECTURE 3.1b). On a first visit they are one number, so whoever takes the wrong one sees it on
  the second.
- **What is at a campsite every evening may not go by anything that is only so tonight**: how wide the
  creek is, how much firewood there is, what has been found already. One thing put clear of that and
  every tree after it stands somewhere else. `campground.test.ts` is what says so, and `inSpate` is the
  creek to ask.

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
