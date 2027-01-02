# Some More — Implementation Plan

**Status:** living document · updated continuously · last updated: session 20
**Companions:** [`PRODUCT_SPEC.md`](./PRODUCT_SPEC.md) · [`ARCHITECTURE.md`](./ARCHITECTURE.md)

---

## Current state

**Session 1 complete.** The repository was empty at session start (a README
containing one line). Everything below was built from zero.

| Area | State |
| --- | --- |
| Monorepo, TypeScript, Vite, Vitest, Playwright | ✅ |
| PRODUCT_SPEC / ARCHITECTURE / 6 ADRs / README | ✅ |
| `packages/sim` simulation core | ✅ 233 tests |
| PS1 render layer + procedural materials | ✅ 32 tests |
| Procedural audio engine | ✅ 102 tests |
| `packages/content` — 26 concepts scored, 12 encoded | ✅ 79 tests |
| `packages/protocol` + `services/api` | ✅ 230 tests |
| P1 playable ritual, end to end | ✅ driven by E2E in Chromium |
| Passport, photo mode, accessibility | ✅ built, E2E-verified |
| Free movement and exploration | ✅ 37 tests |
| Wildlife, radio, secrets — wired into the ritual | ✅ 78 tests |
| Campsite memory (the significance model, persisted) | ✅ 8 tests |
| PostgreSQL adapter + hand-rolled wire protocol | ✅ 18 + 18 tests |
| Realtime transport and multiplayer authority | ✅ RFC 6455 by hand, no new deps |
| Client ↔ server seam, commerce and rewards | ✅ 10 seam tests against the real service |
| Live ops / CMS · QR and events · live-ops console | ✅ |
| Secondary activities (skipping, stars, torch, fishing, sitting) | ✅ 128 tests |
| Multiplayer client — two browsers share a fire | ✅ convergence proven patch by patch |
| Content overlay · signed codes · scan and redeem | ✅ |
| Media storage · photo upload · campsite memory sync | ✅ |
| Installable PWA · cold offline boot to a finished sandwich | ✅ |

**2,899 unit, integration and seam tests in 142 files**, and 26 more that run
only against Postgres. Playwright has twenty projects that can fail, and every
one of them runs in CI: `acceptance`, `access`, `perf` and `visual` as jobs of
their own, the other sixteen as named entries in a matrix. That is checked by a
test, because eight of them were once green and enforced by nobody. The
twenty-first, `gallery`, asserts nothing. It takes the pictures people look at.

### What "playable" currently means

A person can load the page, walk in through the dark toward a lit fire, rake
the coals, wait for the fire to burn down, take a marshmallow, roast it with
one continuous drag that controls both distance and rotation, watch it brown
unevenly if they do not turn it, take it to the plate, stack four components
by hand with visible offsets, load the SM-01, close its heavy door, throw the
latch, choose a program, confirm, pull the lever, watch amber become blue and
frost spread, hear the compressor and the relays, release the latch, open the
door into falling vapour, take out a sandwich whose appearance is derived from
everything they just did, photograph it, save it into a scrapbook Passport,
bite it from a chosen side, and be offered — only now — the chance to order a
real one.

Or set it down on the ground instead, and walk away, and have something come
out of the dark for it — which is the only thing the ritual's output has ever
been for besides being eaten, and the only place it touches the rest of the
world.

All of which happens inside a night that ends. About an hour of dark, and then
the sky genuinely greys and the sun comes up: everything spent away from the
fire is time the fire spends burning down, and the fire says so once while
there is still a bed under it worth saving. Then the day runs its course —
morning, midday, afternoon, dusk — and the night comes back, so nobody is
ejected and a wasted evening costs a turn of the sky rather than the session.

No step in that sentence is a placeholder button.

---

## What looking at the running product found

Ten defects that reading the code would not have surfaced, all fixed, most
with regression tests:

| # | Found | Cause |
| --- | --- | --- |
| 1 | The opening image had no fire in it | An established fire decayed to embers within seconds, because fuel could only ever be as lit as its surroundings — there was no self-sustaining term |
| 2 | Every roast charred, at every distance | Flame radiance was calibrated when flames were weak; once fires actually flamed it swamped the entire browning band |
| 3 | A naturally burned-down bed could not roast at all | Coal radiance scaled linearly with pile size, so a half-spent bed radiated half as hard rather than covering half the ground |
| 4 | Frost grew past its target and then visibly retreated mid-run | The freezing stage had no cap, and the transforming stage eased *down* toward one |
| 5 | The finished sandwich rendered as an unlit silhouette | Nothing lit it; it is small, dark-backed and away from the fire |
| 6 | The whole assembly stage rendered black | It happens away from the fire, and by then the fire has burned to coals. Fixed with a camp lantern on the stump, not an invisible fill light |
| 7 | Photographs saved as black frames | A WebGL drawing buffer is cleared once composited; the capture now re-renders synchronously first |
| 8 | The blow-out gesture was inert for the first 900 ms | Its cooldown initialised to `0` rather than `-Infinity` |
| 9 | The marshmallow read as a tiny blob | Roasting was framed from standing height rather than at arm's length |
| 10 | **The reveal showed solid enamel with the sandwich sealed inside the geometry** | The SM-01's body was a single `boxGeometry` — the cabinet had no opening. The door opened onto the machine's own front panel |

Numbers 5, 6 and 10 are the ones worth dwelling on. The most important object
in the product was invisible; an entire interaction stage rendered black; and
the machine at the centre of the whole fantasy had no hole in it. All three
were invisible to a fully green test suite, and none would have been found by
reading the code.

Number 10 also took three attempts. The first two "fixes" moved the camera,
because the symptom looked like a framing problem. It was only after querying
the actual scene graph — door bounds, camera position, sandwich world
position — that the real cause showed up: the sight line was not blocked by
anything, the sandwich was simply *inside solid geometry*. Measuring beat
reasoning.

### Session 2: the eleventh, and the largest

| # | Found | Cause |
| --- | --- | --- |
| 11 | **Every random stream in the simulation was frozen.** | `Rng.split(name)` derives a child from the parent's *current* state, and nothing in the ritual ever drew from the parent — so splitting `'fire'` on every step produced the identical child on every step. Fire, weather, roasting, assembly and wildlife each sampled one value and then repeated it for the entire session. |

This surfaced because a newly wired wildlife system produced exactly zero
sightings over ten simulated minutes with a perfectly still player, when the
model's own tests said it should produce roughly one and a half. The model was
right; the ritual was handing it the same coin, flipped once, forever.

Nothing failed. Everything compiled, 887 tests passed, and the fire on screen
still flickered — because the *deterministic* parts of the fire model still
varied. What was gone was all the stochastic texture: crackle scheduling,
weather transitions, roast variation between two identical roasts. Three
regression tests now cover it, and per-step streams are derived from a tick
counter that is part of the simulation's identity.

The general lesson is the same one as #5, #6 and #10, in a different disguise:
a green suite means the assertions passed, not that the system works. Here the
assertions passed because every test that could have caught it built its own
`Rng` and passed it in directly — which is exactly what a careful unit test
does, and exactly why it could not see this.

### Session 3, part two: what wiring the seams found

Four workstreams wired the client to things that existed only server-side.
Each found something that had been invisible precisely because nothing
consumed it.

| # | Found | Cause |
| --- | --- | --- |
| 18 | **The entire WebSocket stack was unreachable in a real boot.** | `services/api/src/main.ts` never called `attachRealtime`. The module's own comment promised "a one-liner in `main.ts`", and the one-liner had never been written. Every realtime test passed, because every one of them attached it itself |
| 19 | **The service had no CORS at all**, so no browser client on another origin could ever have talked to it | Never needed until a console existed. Preflight now runs before auth, and headers are on error responses too — without which "LIVE_OPS_TOKEN is not set" arrives at a browser as an opaque network failure |
| 20 | **A player scanning a recalled wrapper was signed out.** | `ApiClient` treated any 401/403 as a bad token; a retired print run answers 403 |
| 21 | **The service worker never cached the shell.** A fully-downloaded campsite would have shown "the campsite has not been downloaded yet" | The precache list came from `Object.keys(bundle)` in `generateBundle`, and this Vite emits the HTML *after* that hook. Worse, the worker's version hash had the same blind spot: a build changing only `index.html` would have shipped a byte-identical `sw.js` and reached no device, ever |
| 22 | **A second device pitched a second campsite**, so two devices had nothing to merge | `SyncEngine.ensureCampsite` only checked `localStorage` |
| 23 | **Three HUD controls sat under the notch or the home indicator**, and the bite ring cleared the corner group by 0.7px on every notched iPhone | Each read the safe-area insets except the ones that did not. The 0.7px gap is 27px on a laptop, which is why nothing showed it |
| 24 | **Render resolution stayed at portrait's after a rotation** — roughly twice the pixels it should be | `dpr` was derived from `window.innerHeight` read once at mount. A frame-rate defect only a real rotating device would ever show |

Numbers 18 and 21 are the pair worth keeping together. Both are the same
shape: a complete, well-tested subsystem that nothing actually reached. The
realtime stack had seven test files and a full protocol; the service worker
cached every asset it was told about. In each case the tests attached the
thing under test themselves, so the one line that would have connected it to
the running product was the only line nobody wrote a test for.

### Session 3: measuring the two things that were only ever guessed at

Roasting and the SM-01 run are the two riskiest claims in the product (R1, R2)
and both had been tuned by reading rather than measuring. Sweeping the whole
input surface found four more defects, none of which could fail a test,
because in every case nothing was broken — the system simply did the wrong
thing correctly.

| # | Found | Cause |
| --- | --- | --- |
| 12 | **Golden was unreachable over open flame.** A marshmallow held in the flames went from pale straight to blackening. | Browning and charring are both sigmoids on temperature, both saturate over a hot fire, and charring has the higher rate — so above ~300 °C char accumulated 1.18× faster than brown, forever, at every distance. Charring is now gated on the patch's own browning: sugar caramelises, then carbonises through the caramel |
| 13 | **The SM-01 said nothing for 11.9 seconds of a 50-second run**, right after the lever comes down | The amber pull-down had three scheduled beats in its first two seconds and none after. It now narrates the pull-down, scaled to the program |
| 14 | **Frost ticked like a metronome** — 129 crackles, evenly spaced at four a second for the back half | The rate was proportional to how much frost there was. It is now driven by how fast frost is *forming* and metal *contracting*, clumped by value noise, so it nucleates and then settles |
| 15 | **The machine could be permanently wedged by looking inside it.** Opening the empty SM-01 and closing it left it in a state whose only legal action led to a lever that refuses to run empty | An empty machine that is shut now returns to `idle`, where its door eases open again |
| 16 | **The renderer had no tone mapping at all**, so every value above 1.0 clipped straight to white — and next to a fire a great deal is above 1.0 | Found while chasing #17. It had already cost the project once undiagnosed: the fire-ring stones carry a hand-darkened albedo and a comment reading "raw stone albedo next to a fire blows out to paper white", which is this bug worked around one object at a time. Reinhard rather than ACES, because ACES desaturates highlights toward white — the thing being fixed |
| 17 | ~~Seventy seconds of browning was invisible on screen.~~ **Not a defect. I was wrong.** | Recorded because being wrong in a particular way is worth keeping. See below |

**Number 17 is a false positive, and the most instructive entry here.**

I spent a long time convinced that the marshmallow's browning was not
reaching the screen. Three screenshots showed it black, then cream-white, then
cold blue-grey, while the model reported it browned and the HUD said
"SCORCHING". I diagnosed it four times and was wrong every time: first that a
rock was occluding it (it was a burning log), then that vertex colours were not
reaching the shader, then that it was over-exposed — and I *added* light, which
made it worse.

It was none of those. Forcing every vertex to pure red rendered red, which
proved the colour pipeline end to end. Then, with a genuinely hot ember bed —
three oak logs and 150 seconds — the model reached brown 0.911 and the
marshmallow rendered `206,140,66`: a warm toasted amber, exactly right.

Every earlier reading was an artefact of my own test pose:

| What I saw | What it actually was |
| --- | --- |
| Black | A burning log between the camera and the marshmallow |
| Cream-white | A marshmallow browned to 0.05–0.35, which *is* pale |
| Cold blue-grey | A marshmallow over a nearly-dead fire on a moonlit night, which *is* blue-grey |

The lesson is not "measure rather than reason" — this project already knew
that, and I was measuring the whole time. It is that **a measurement of a
badly-set-up scene is worth less than no measurement**, because it carries the
authority of evidence. I built the pose myself, it never had a real fire in it,
and I read four different conclusions out of it before checking the one thing
that would have settled it in a minute.

Two real improvements came out of the hunt and are kept: the tone-mapping curve
(#16), which was genuinely missing, and a properly-sized warm fill on the
marshmallow, which the raised night ambient had left undersized. Neither was
what I set out to fix.

Two things measured and found *not* to be defects, which is worth recording so
they are not re-litigated: the spin control is right (a still marshmallow comes
out visibly one-sided, and a lazy quarter-turn a second evens it), and weather
genuinely reaches the fire (rain kills the flame inside two minutes, and a gale
makes the ember bed run hotter and more even than still air).

### Session 4: what two browsers at one fire looked like

Eight defects found the only way they could be: by opening two browsers on one
campfire and looking at the pictures. Not one of them could fail a test, because
in every case the code did what it said.

| # | Found | Cause |
| --- | --- | --- |
| 26 | **The second player's browser showed a title card instead of a campsite** | Chromium throttles a backgrounded tab's animation frames to nothing, and `scene/World.tsx` publishes the ritual stage from inside its render loop — so a page never brought to the front never leaves the trail. The spec now brings each page forward before anything that needs a frame, and waits on the shared tick advancing rather than on the wall clock |
| 27 | **Two people at one fire, with no fire in shot** | `framePortrait` stood the camera a fixed 2.6 m from the pit on the bearing opposite the other player, which frames both only when they happen to be far from it |
| 28 | **A photograph taken from inside another player's jacket** — a flat brown slab filling the frame | The same fixed standoff, when *they* are near the fire, lands about a metre from where they are standing. The standoff is now measured from the person, and the spec asserts a minimum separation, so it fails rather than quietly captures that picture again |
| 29 | **Nobody had a name.** No nameplate appeared above any remote player, at any distance | `scene/Campfire.tsx` drew it as a `THREE.Sprite`, which does not survive the PS1 pass, and faded it 2.2 m → 7 m — invisible at exactly the distance people sit apart at a fire. Now a camera-facing quad with `fog: false`, faded 4 m → 11 m |
| 30 | **"[Ash Creek is coming down the trail]" stayed on screen for the rest of the night** | The simulation's own cues expire on a timer inside `onSimStep`; campfire lines arrive from the socket outside that loop and had no timer of their own |
| 31 | **Two buttons printed on top of each other** — "AT THE FIRE · 2" over "TAKE IT TO THE PLATE" | The campfire panel button was placed bottom-left, which is the HUD's own action-button zone. Moved to the top-left, the one corner nothing else uses |
| 32 | **A joining player was stranded on the trail**, drawn to everyone else as a silhouette at the treeline that never came closer | Adopting a shared world changes the campsite seed and environment, which recreates the `walkable` memo and with it the `PlayerState` — *after* `World`'s `lastStage` ref has already spent the `arriving → at-fire` transition that would have placed them |
| 33 | **A title card over a live campsite**: a player already sitting at the fire was invited to walk in to it | `arriving → at-fire` is deliberately local — it is where a camera is, not a fact about the world — but it lives on the *shared* ritual, so every snapshot rebuild undid it |

Numbers 27 and 28 are worth keeping as a pair, because they are the same
mistake twice and neither is a rendering bug: both are the *test* framing a
picture badly, and both would have been recorded as evidence about multiplayer
if nobody had looked at them. The lesson from #17 generalises — a screenshot is
only worth what the pose behind it is worth.

### Session 5: you can ask the campsite what is around you

The audit's last open accessibility item, and the one it had deliberately not
answered: everything in the product narrates *change*, and there was no way to
ask what is *here*. A campsite you can only learn about by bumping into things
is not a place you can be in.

`Q` now asks, and it answers in prose — what is in reach, how the fire is
actually burning, what is close enough to walk to and in which direction
relative to your own body, where you are standing, the weather, and whether
anything is at the edge of the light. Composed from the world the renderer
draws, so nothing in it can drift from what is on screen.

Three deliberate restraints, and one mistake worth keeping:

* **Asked for, never volunteered.** A world that describes itself unprompted is
  one nobody is standing in.
* **Shown as well as announced.** A survey only a screen reader receives would
  be the §12 single-channel rule broken by the feature written to keep it.
* **Prose, not a readout.** Bearings are "behind you and to the left" rather
  than degrees; distances are paces rather than metres.
* The first version said **"You are in water-edge."** — an identifier read
  straight into a sentence, which is the whole difference between a survey and
  a data dump. Places with no phrasing are now left out rather than mangled.

The toggle was also wrong on its first run, in a way this session has now seen
three times: it read `state.survey` from the value the key handler closed over,
and the effect does not re-register when the survey changes, so the second press
saw a stale `null` and re-opened instead of closing. Reading `store.state`
directly is the fix. Correct about the thing it was looking at, wrong about
when.

### Session 5: the last two buttons

§1.3 rules out a "Roast" button and a "Build" button. Two acts had held out as
controls anyway — taking the marshmallow to the plate, and taking the sandwich
out of the machine — and both were a button in the corner of the screen right
up until now.

They are gestures now. The stick is **pulled back past the edge of the coals**:
the band's outer end is the edge of the fire, so anything beyond it is already
off the fire, and 0.35 of a band further is about a hundred pixels of deliberate
pull. Drawing the marshmallow back to cool it cannot finish the roast by
accident, and the same key that already means "further away" carries it to the
plate on the keyboard, so there is no second mechanism to keep in step with the
first. The sandwich is **taken hold of and lifted** off the tray — `pointerdown`
and a lift, not a click, because a click is a press and a release in the same
place and this is not that.

The buttons still exist, and are still reachable, because a gesture is not a
control scheme (§12). They are in the accessibility tree and not on the screen
unless the player is actually using a keyboard — kept mounted rather than
conditionally rendered, because a virtual cursor that never fires a keydown
would otherwise be reading a document where the button does not exist.

The test for this was wrong twice before it was right, which is worth keeping:

1. `toBeHidden` — wrong, because the button is *deliberately* in the tree.
2. Measuring its box — wrong, because `overflow: hidden` on a clipped parent
   changes what is painted and not what a child measures, so the button still
   reported 179×30 while being invisible.
3. Asking whether a pointer at the button's own centre hits it — right, because
   hit-testing follows painting, and that is exactly the claim: reachable by a
   screen reader and by Tab, not there for a thumb.

### Session 6: what the verification itself was not verifying

Asked to install the coverage provider and sweep the browser suites for the
stale-build pattern found in the console. Both turned out to be larger than the
thing they were following up on.

| # | Found | Cause |
| --- | --- | --- |
| 50 | **Eleven of the thirteen Playwright projects ran against a build nothing rebuilt.** `webServer` was `vite preview`, which serves `apps/web/dist` and never builds it, with `reuseExistingServer: true` on top — so a source change with no rebuild was tested as the previous version, and a preview server left running from an earlier build was adopted silently | The console case (defect #48) was not a one-off, it was the same configuration one level up and across the *player* app rather than the admin tool. `subpath` was immune because it builds its own artifact on purpose, and its comment already gave the general reason — "a prebuilt artifact would beg the question" — which was true of every other project too. Fixed by building inside the `webServer` command and refusing to reuse a server; verified by touching a source file and confirming `dist` is rebuilt mid-run |
| 51 | **Coverage had never been measured, and the config would have understated it if it had.** `vitest.config.ts` carried a `coverage` block, but `@vitest/coverage-v8` was not installed and not declared, so the block had never executed once | Two layers. The provider was missing, so the number did not exist. And the `include` globs covered `packages/` and `services/` only, so the first number it *would* have produced was a confident 92.6% that said nothing whatsoever about `apps/web` — the largest area in the repository, and the one carrying the renderer, the audio engine and the UI. Widened to include `apps/`, which is what makes the honest number below possible |
| 52 | **One assertion tolerated an ambiguity instead of resolving it.** `access.spec.ts` accepted `/machine is (open and empty\|ready)/`, so it could not have noticed if the two narrations swapped | The door is genuinely mid-animation at boot, so the alternation was an accommodation rather than laziness — but the door value is readable, and reading it first makes exactly one sentence correct. The sweep found no other assertion of this shape: the only other alternation is a *negative* one (asserting neither identifier leaks), which is correct as written |

**The first coverage numbers this project has ever had**, unit and integration
only — Playwright is not measured here, which is why the two browser-driven
apps score as they do:

| Area | Lines |
| --- | --- |
| `packages/protocol` | 99.86 % |
| `packages/content` | 97.01 % |
| `packages/sim` | 96.99 % |
| `services/api` | 87.50 % |
| `apps/web` | 48.65 % |
| `apps/console` | 0.00 % |
| **Whole codebase** | **71.70 %** (83.32 % functions, 81.39 % branches) |

`apps/console` at zero is not a gap in disguise: it has no unit tests at all and
is driven entirely through Playwright, which this instrument cannot see. The
same is true of much of `apps/web`. The useful reading is not the headline but
the shape — the deterministic, pure parts of the system are near-total, and
everything that needs a browser is measured by a different tool or not at all.

The through-line of both sessions is worth stating plainly, because it has now
happened often enough to be a property rather than a run of bad luck: **the
defects in this repository are not found by reading it.** Seven separate things
— a resolver comment, a compiled output, a Dockerfile, a schema comment, two
build pipelines and a coverage block — were written, described confidently, and
never executed. Every one was found by running something. The narrative in this
repository is unusually thorough, and that is exactly what makes a stale
sentence in it dangerous: it reads like it was checked.

### Session 5: the operator model, and what only a real database says

Closing Blocker 9 — one shared `LIVE_OPS_TOKEN` replaced by named capabilities
— and Blocker 11, moving the velocity limiter out of process memory. Four of
the five defects below were found by running the thing rather than by reading
it.

| # | Found | Cause |
| --- | --- | --- |
| 45 | **Revoking a capability was a 500 against PostgreSQL and a pass against everything else.** The `UPDATE` bound one placeholder twice — `SET revoked_at = $3` (a `timestamptz`) and `to_jsonb($3::text)` — and Postgres rejects a parameter inferred as two types (`42P08`) | It passed in memory because there is no planner, and it passed when the same SQL was pasted into `psql` because literals are not parameters. Only a *parameterised* statement against a real server produces it. Two hours went into the array parameter that was not the problem; the fix is the `$3::text::timestamptz` pin two sibling adapters already used |
| 46 | **The concurrency suite asserted the old permission model as a feature.** Five cases in `postgres.test.ts` minted codes and published documents by presenting `LIVE_OPS_TOKEN`, which Blocker 9 had just stopped meaning anything | The suite is about races in the database, so the credential was setup nobody re-read. They now grant the capability the route actually checks, which is also a clearer statement of what each case needs |
| 47 | **The console gated every control on the spent bootstrap secret.** `canAuthor` read `credentials.opsToken.length > 0`, so after Blocker 9 it was wrong in both directions: an operator holding real capabilities but no bootstrap string saw everything greyed out, and anybody holding the spent string saw everything live until the service said 403 | The change landed in the service and the screen was never re-derived from it. Each control is now disabled from the capability its route checks, and the banner names what the account holds instead of telling everyone to paste `LIVE_OPS_TOKEN` |
| 48 | **`vite preview` served a stale console build, and the suite passed anyway.** The banner's wording changed, the *previous* wording was served, and every assertion stayed green | Two failures compounding: `preview` never rebuilds, and the assertion was `/Authoring enabled\|not configured/` against the whole panel — which the code-signing line satisfied on its own, so it had stopped saying anything about authoring. The assertion now names a capability, and the fixture refuses to run when `dist` is older than `src` |
| 49 | **`liveOps.status()` could no longer return `not_configured`.** Its `ready` branch became unconditional when authoring moved to capabilities, leaving a protocol state nothing can produce | Recorded rather than removed: the discriminated union is still the right shape for a credential-gated subsystem, and code signing still uses both branches |

Blocker 11 went the same way. Redis was the assumed answer and stayed unbought;
the database was already there, already durable, and already the thing two
instances agree on. `rate_limit_windows` counts a shared window in one atomic
upsert that decides in a single statement whether the current window is live or
expired — so no read-then-write between two instances can lose a count.

Both blockers were waiting on a purchase that turned out not to be the
dependency. Blocker 9 was framed as needing a staff identity provider; what it
actually needed was the service's own model of what a person may do, and
accounts already existed. Worth remembering the next time a blocker names
somebody else's product.

### Session 5: the service had no way to run

Asked to give the shared campfire somewhere to live. There was not a single
deployment manifest in the repository, which was the known part. The unknown
part was worse.

| # | Found | Cause |
| --- | --- | --- |
| 43 | **The compiled service could not run, and never had.** `tsc -b` emitted JavaScript into `services/api/dist`, and the first thing that JavaScript does is import `@somemore/protocol` — whose `package.json` declares `"exports": "./src/index.ts"`. Node resolves it to TypeScript source and dies on the first `./version.js` inside it | Nothing consumed that output and nothing had ever executed it. There was no working production start path at all, and the artifact that looked like one was a trap. The comment in the resolver hook even asserted the opposite — "a production build goes through `tsc`, so neither path loads this file" — which nothing had ever checked |
| 44 | **The container would have built perfectly and died on its first line.** `services/api` imports `@somemore/protocol` and `@somemore/content`; `@somemore/content` imports `@somemore/sim`, which the service never mentions | Found by assembling the runtime stage on disk exactly as the Dockerfile lays it out and booting from it. A missing `COPY` only ever announces itself by running the thing |

The resolution for #43 was to run from source in production, as development and
every test already do. The alternative — pointing the packages at built
JavaScript — would have meant tests resolving `src` while production resolved
`dist`, which is the exact shape of defect #18: a well-tested subsystem that
nothing actually reached. One loading path is worth more here than a
conventional build artifact. `tsc -b` now emits declarations only, so there is
nothing left in `dist/` that can be mistaken for something to deploy.

There is no Docker daemon in this environment, so **the image has never been
built** and no manifest has ever been applied. That is stated at the top of
`services/api/DEPLOY.md` rather than implied by a green checkmark. What was run,
step by step, is everything the image does: the dependency install in a
manifest-only tree (73 packages), the production start, the assembled runtime
stage, the migrations against a real PostgreSQL, health reporting the pool, and
a CORS preflight from a `github.io` origin.

Two smaller things the exercise surfaced, both now in the manifests and the
guide: `HOST` defaults to `127.0.0.1`, which inside a container means nothing
outside it can connect; and the service **refuses to start** in production
without `AUTH_TOKEN_SECRET` rather than signing sessions with a known
development key — correct, and exactly the sort of correctness that reads as a
broken deployment if the manifest does not set it.

### Session 4: the app could only ever be served from a root

Asked to host it on a GitHub project page, which serves from a subdirectory.
Nothing about that had ever been considered, and the result would not have been
a wonky layout — it would have been a site that does not start.

| # | Found | Cause |
| --- | --- | --- |
| 40 | **Every path in the build was root-absolute.** Assets, the manifest link, the favicons, the apple-touch icon, twenty-two launch images, the manifest's `id`/`start_url`/`scope`/icons, the worker's registration scope, its precache list and its own script path | One value, `BASE_PATH`, now threaded through all of them, with the client half reading `import.meta.env.BASE_URL` so there is no second place to keep in step |
| 41 | **The client asked the origin root for its service.** On a project page `/v1/auth/anonymous` is not this app's service — it is whatever else that account publishes at its root | The API base now falls back to the app's own base, so an app that has been moved takes its service with it. `VITE_API_URL` still overrides |
| 42 | **`realtimeUrl` silently discarded a path.** `new URL('/v1/realtime', 'http://host/prefix')` is `http://host/v1/realtime` | Found while fixing #41 — it also means a configured `VITE_API_URL` with a path has always been ignored. The path is joined relatively now |

Three things are worth keeping from how this went.

**The test found #41, not me.** The spec records every request the page makes
and asserts none falls outside the base — written that way precisely to catch
the paths nobody thought of, rather than the ones the test remembered to look
for. It immediately produced three I had not considered.

**Then my next assertion was wrong.** With #41 fixed, the API calls moved inside
the base and 404ed, and "nothing 404s" went red. But a static host *has* no
service, and the whole product is built to shrug at that. Asserting no 404s was
asserting that a GitHub Pages deployment has a backend. The suite now separates
a missing asset (a broken deploy) from a missing service (Tuesday), and asserts
the campsite reaches the fire anyway — which is the actual claim.

**The dangerous failures here are the quiet ones.** A worker registered with a
scope of `/` from a subdirectory is refused outright, and a precache list of
root paths installs another site on that origin as this app's offline shell.
Neither shows up as a broken picture, and both are found by deploying, which is
the worst place to find anything.

### Session 4: closing the audit's accessibility findings

The adversarial pass left three §12 findings written up rather than fixed,
because each needed a decision or a refactor across files somebody else was in.
They are closed now, and two of them were spec violations rather than
improvements — §12 says no information may be delivered through a single
channel, and the SM-01's state was a colour.

| # | Found | Cause |
| --- | --- | --- |
| 37 | **No overlay moved focus.** Six dialogs, every one named, every one closing on Escape, and `.focus()` was not called anywhere in `apps/web/src`. Opening the Passport on a keyboard did not take you to it, and Tab walked straight back out into the campsite behind a panel covering the screen | One shared `useDialog` hook now sets `aria-modal`, moves focus in, cycles Tab and Shift+Tab inside, and gives focus back to the control that opened it. `Scan` and `Terminal` were the sharp cases — a code entry form and a checkout |
| 38 | **The SM-01's state was a colour and nothing else.** Amber is working, blue is transforming, pulsing amber is a fault; `displayText()` exists but is drawn as a texture *inside* the canvas, so it was never a second channel | A visually-hidden live region narrates the machine in words at every stage and names the colour as well as the state, so the two channels describe the same machine. The canvas itself is no longer an anonymous rectangle |
| 39 | **A failure report could vanish silently.** "This campsite cannot sign you in yet" went out as a subtitle, and subtitles sit behind a setting | Subtitles are the text channel for something *audible*. A report that is not a transcript now goes to a `notice` channel that is never optional |

The instructive one is #37's second half. The first version of the hook passed
every assertion about the trap and failed the one about giving focus back,
because the cleanup asked `panel.contains(document.activeElement)` — and by the
time it runs React has already detached the panel, so the answer is always no.
It is the same shape as defect #25: code that is correct about the thing it is
looking at and wrong about *when* it is looking.

### Session 4: three found by reading the words on the screen

The visual suite compares whole frames against a baseline, with tolerances of
six to twelve per cent of the pixels — measured from the fire's own flicker,
and correctly so. A line of thirteen-pixel type is about three tenths of one
per cent. So the guidance line was, in practice, unverified: it could be
replaced entirely and every baseline would still pass, and
`--update-snapshots` would not even rewrite the files, because by that measure
nothing had changed.

The suite now reads that line as *text* at every stage and prints what it said.
The first run of that readout found the first of these.

| # | Found | Cause |
| --- | --- | --- |
| 34 | **The SM-01 asked to be loaded while it was running.** "Load it, shut the door, and set the machine running" was held across all twelve stages of the machine sequence, so it was still on screen three quarters of the way through freezing | One string for a stage that is really twelve. It now follows `machine.stage`: put it in, shut the door, throw the latch, pick a program, pull the lever — and, while it runs, "Nothing to do now but listen to it", because a machine that keeps issuing instructions while it works reads as one that is waiting for you |
| 35 | **The guidance line was below AA contrast on a light background.** Measured 2.87:1 over the SM-01's chamber wall | Cream type with a downward drop shadow, which works over a night campsite and nowhere else. A heavier halo made it worse — five black offsets round a small glyph fill in its counters. It now has the same scrim the subtitle has at about half the weight: 11.3:1 measured, and still a line in the world rather than a panel |
| 36 | **The sandwich was 8 % of the frame in the reveal** — the one shot the whole ritual builds to | The camera was aimed at the geometric centre of the chamber opening, 13 cm above where the sandwich actually sits, from 1.15 m at 36°. It is now aimed at the sandwich from 0.95 m at 28°, looking down onto the tray. Deliberately not pushed all the way in: the chamber mouth still frames it, because the beat is that it is *in the machine* — it is in your hands one beat later, and that shot is the close-up |

Number 35 is worth a note on method. I first called it "nearly illegible" from
a downscaled thumbnail, which is precisely the mistake defect #17 records. At
1:1 it was perfectly readable. It was still worth fixing — 2.87:1 is under AA,
and that is a number rather than an impression — but the fix was justified by
measuring the contrast, not by squinting at a picture of a picture.

### Session 4: and one found by refusing to accept a plausible diagnosis

| # | Found | Cause |
| --- | --- | --- |
| 25 | **Keyboard roasting dropped nearly every press.** Twenty-four presses of the turn key moved the marshmallow through *one* turn, so it browned on a single face — and every visual baseline downstream was generated from that marshmallow | The controller accumulated all of them correctly; the *ritual* only read it once per rendered frame, in `useFrame`. The simulation steps sixty times a second regardless of frame rate, so on a slow renderer the sim ran a full second against an input sampled at the start of it |

The harness reported this as "the keyboard-only roasting path is broken (spec
§12)", which was a reasonable reading of the symptom and the wrong diagnosis.
The path was wired correctly end to end: the handler ran, the controller took
every press, `RoastController.nudge` did exactly what it says. Under software
rendering the roasting close-up runs at about 1.5 frames a second, and ten
presses spaced 60 ms apart landed inside a single frame; waiting 1.5 s
afterwards, without touching the keyboard, made all ten appear at once. That
observation is what separated "the input never arrives" from "the input arrives
and is then held for six hundred milliseconds".

It is a real product defect and not only a harness one, and the fix is in the
product rather than in the test: `applyRoastPose` now writes the pose the
instant a key is pressed as well as on the frame. A drag can afford to be
sampled a frame late because it is continuous; a key press is a discrete act,
and the keyboard is the accessibility alternative to the drag — so the players
it exists for are precisely the ones most likely to be on the device that
renders slowly.

The test-side lesson is the sharper one. The end-to-end driver advances
simulation time through `advanceSeconds`, which steps the model directly
without rendering. That is what makes long waits bearable, and it is exactly
what hid this: input applied on the frame and time advanced off the frame are
two clocks, and every roast baseline in the repository had been generated
between them.

### Session 6: the catalogue was writing to nobody

An audit of the twelve environment manifests against the code that reads them
found **46 of 131 fields unread** by either the client or the simulation. Not
stubs — finished, evocative, authored content: a five-beat arrival sequence per
campsite, three or four described landmarks each, every soundscape, every
firewood source and how damp it is, each campsite's own firelight colour, and
what its SM-01 tends to be like. The catalogue described twelve distinct places
and the game rendered one clearing with a machine in it.

Twenty-nine of those were wired earlier this session. These are the last five,
and the two defects that turned up while wiring them.

| # | Found | Cause |
| --- | --- | --- |
| 37 | **Every visit to a campsite was the identical visit.** Sixty `SeededVariation`s across the catalogue — five per campsite, each with a range, a unit and a note written as an instruction to the implementer ("Drives fog density, star visibility and how the point light reads", "Changes footstep sound and the moisture of gathered kindling", "Never zero. Fuel is not a pressure") — and nothing had ever rolled one | `procedural` was the field that promised a place would be worth coming back to, and it was a comment. `variation.ts` now rolls each on a stream named after itself, so adding a sixth to a manifest cannot shift the five already there; `tonight.ts` applies the roll by handing each system an adjusted copy of the content it was going to be built from anyway, so no system knows §5.4 exists. Forty-seven of the sixty turn a dial; the other thirteen are recorded in the same table as driving nothing, because a cairn's restacked shape is not modelled |
| 38 | **The renderer contradicted the axis the catalogue grades campsites on.** `character.treeCover` had never been read. The treeline was summed from vegetation-kit densities instead, which drew the cedar switchback — authored `canopy`, sky openness 0.08 — with *half* the trees of a `moderate` lake shore, and put two trees on a mesa graded `none` | Two reasonable-sounding rules for one thing. The kits are the authority on what grows here; the cover axis always was the authority on how much sky is left. `treesForCover` reads the axis and lets the kits place a campsite within a band, so two dense woods are still two different woods. Verified against the budget rather than assumed: at 53 triangles a tree the largest increase in the catalogue is about 3,200 triangles against 60,000, and the treeline is instanced, so draw calls do not move |
| 39 | **A player at the fire could be told that fishing is "the most patient activity in the game and people love it".** The client had started reading activity notes out as notices, and 22 of the catalogue's 113 notes carry a sentence addressed to the team rather than the player — "the reference implementation", "the shot this environment exists to produce", "this is the reason the audio engine has a canyon impulse response" | One field, two voices. The design commentary is worth keeping — it is the clearest record anywhere of what each campsite is *for* — so `inWorld` splits the voices at presentation time rather than editing them out of the manifests, and a test pins the player-facing half of all 113. Fifteen were a single sentence carrying both voices at once and were split in the manifest, so nothing was lost |
| 42 | **And it was not only the activity notes.** The first fix filtered those and stopped, and the new end-to-end survey test immediately read a player two sentences of the cicada bottoms' own ambience prose: "that silence is the eeriest sound in the game", and "which is why the environment feels sheltered" | Nineteen more of the catalogue's **386** player-facing strings carry the same kind of sentence — ground notes, weather character, ambience, distant sounds, arrival beats, landmarks, firewood, wildlife, the SM-01's sticker. The filter now runs once, in a new `worldContent.ts` that is also the *single* builder for the object handed to the simulation; it had been copied between the solo and shared paths, and two copies that must agree is a promise rather than a guarantee. Writing that test also found a bug in the filter itself: a naive sentence split cut "DEPT. OF PARKS · CLEARED" after the abbreviation and kept only "DEPT." |
| 40 | **The eeriness of a place decided nothing**, and the survey never said what a campsite was *for* | `character.eeriness` grades all twelve 1..5 and `activities[].prominence` marks exactly one activity per campsite `signature`. Eeriness now decides how often, and how unpredictably, a place is heard from a long way off — and nothing more, because the schema's own calibration rule says the axis "never reaches *threatening*". Prominence now decides what the survey names, which matters most for the player who cannot see the screen and would otherwise find the tide pools by walking into them or not at all |

| 41 | **The fire suite ran at a different campsite on every run.** Nine end-to-end tests about the pit opened `/` with no `camp=`, and with an empty `localStorage` — which is every Playwright context — the client invents a seed with `Math.random()` *and selects the environment from it*. So the fire tests ran at a random one of the twelve campsites, with different wood, different weather and a different established fire each time | Found by reading a failure that made no sense: the page snapshot on a failing draught assertion described cedar litter and a moss carpet, at a suite developed against a pine hollow. The property it was testing holds with a margin of about 0.19 across all twelve campsites, twenty-five seeds and three arrival times — 900 combinations, none failing — so the failure was the campsite, not the claim. They are pinned now. A test that cannot be run again is not a test |

### Session 6: and nine found by opening the screenshots

The end-to-end suite was green. Every one of these was on screen the whole time.

One of them nearly went the other way. The multiplayer nameplate looked dim to
me at a glance, and defect #35 is the standing record of what that impression
is worth — so I measured it instead: **5.43:1**, comfortably past AA. Nothing
to fix. The difference between #35 and this one is only that the measurement
happened before the change rather than after.

| # | Found | Cause |
| --- | --- | --- |
| 43 | **The notice covered the reach prompt** — the sentence introducing a campsite's firewood sat squarely on top of the "Gather tinder" button, at the exact moment both appear | The HUD's channels are absolutely positioned by percentage from the bottom, and the reach prompt was at 18% with the notice at 19% — one percent apart on a button five percent tall. Both elements were present, both had the right text, and every assertion about them passed. The notice moves to 26%, and `access.spec.ts` now reads the *boxes* of every HUD channel and fails on any two that share pixels |
| 44 | **The campsite recited its own description over its title card.** The elevation remark's condition is "more than five and a half metres from the fire", which is true of every frame of the walk in — so a boxed note about the shape of the land sat under the arrival beat and on top of the title, before the player had done anything | `place.ts`'s own docstring says a campsite reciting its description on arrival would be a loading screen with trees, and the module was right; nothing stopped it. The place is silent through `arriving` now — the walk in has its own five beats, written for it |

| 45 | **The guidance line ran under the corner controls on all three phones.** Its comment said it was "placed clear of the corner controls so it never collides with them on a narrow viewport"; it overlapped them by eight pixels on the SE, the 15 and the Pixel 7 | The line sat at `46px * textScale` from the top. The buttons are `7px * textScale` of padding around `12px * textScale` of type inside a container with a *fixed* 12px pad, so their height and the line's offset scale at different rates and **no single constant clears them at every text size** — it was worst for exactly the players who most need the type large. The top band is a flex column now: the corner row takes the height it takes and the line goes under it. A column cannot get this wrong |
| 46 | **The sandwich was 3.4% of the frame in the reveal** — the shot the whole ritual builds to, and *worse than the 8% that defect #36 called a defect* | #36's fix was a composed camera pose, "0.95 m at 28°, aimed down onto the tray". Then #27 removed the camera cuts and `isCameraAnchored` became permanently `false`, so that pose went dead for this stage and the sandwich went back to being seen from wherever the body stood, through the same 48° lens as the three stages where your *hands* are busy. Nobody re-measured, and this plan still recorded #36 as fixed. Checked first that the camera had settled — identical at 0 ms and 16 s — so it was the framing and not the capture. The close-work lens is per stage now, and the value was chosen by rendering it and looking |
| 47 | **The campsite recited its own description over the reveal as well.** Walking to the SM-01 is walking away from the fire, so the elevation remark comes due and lands while the player is looking into the open chamber | The same cause as 44 at the other end of the night. Both beats are gated now, and nothing else is: roasting, assembling and working the machine are all *being at the campsite*, and the wind note landing while you tend a fire in that wind is the whole point of the remark system |
| 48 | **The assembly lantern floated ten centimetres above the table and over its edge.** Its own comment says "a lantern on the stump" | The group sat at `y = 0.09` with its base mesh another 0.02 above that, over a table top at `y = 0`, at a radius of 0.214 on a stump whose top radius is 0.2. In the assembly shot it hangs in the dark beside the table with nothing under it. No test could have caught this: nothing in the suite knows what rests on what |
| 49 | **A notice never went away.** `setNotice` has always taken `string \| null` and nothing ever passed null, so the first report of a session went up and stayed up, replaced only by the next one — a line about how the ground rises on three sides was still sitting over the SM-01 when the door opened ten minutes later | Found by noticing that *almost every screenshot in `artifacts/` has one camped on it*, which is what a whole-directory pass buys you that any single frame does not. It is an over-correction with a traceable history: the notice channel exists because reports used to go out as subtitles and vanished for anybody with subtitles off, and the fix for "it disappeared too fast" became "it never leaves". It now dwells at a reading speed — about twelve characters a second, floored at four seconds and capped at eleven — because these range from "Nothing left here worth carrying." to two lines of a campsite describing its own topography |
| 50 | **"Text size 16%".** The settings panel showed every slider's *position on its track* rather than its value. For a dial running 0..1 those are the same number, so five of the seven looked right and hid the two that did not: text size runs 0.85..1.8 and read **16%** at its own default, and fire brightness runs 0.35..1.5 and read 57% with the fire at exactly the brightness its author chose | A figure that is not a text size, shown to somebody who opened that screen *because the type was too small*. Fixed in the default formatter rather than by passing a `format` to the two offenders, so the next slider with a non-zero minimum does not arrive with the same bug. Every 0..1 dial is unchanged, which is why this survived so long |
| 51 | **"1 problem, all of them:"** in the live-ops console | "All of them" is the point of that line — the publish gate reports every failure rather than stopping at the first — and it does not survive a count of one. The clause is plural or it is absent |

And one near-miss worth writing down, because it is the same failure the
whole session has been about. `w3-walked.png` is a black rectangle: seventy
per cent of the frame is pure black and the ground the player stands on
renders at **0.58 out of 255** — a fifth of the floor `night.spec.ts` sets,
and worse than the four-to-seven that test was written to fix. I had it
written up as a defect before checking its date. It is from a session three
days earlier, no spec in the repository produces it, and
`artifacts/screenshots/` is gitignored — so it had sat there through every run
since, indistinguishable at a glance from the hundred and seventeen frames the
suite had just written.

The lesson is not about that frame. It is that a scratch directory which
accumulates across sessions will eventually be read as current by whoever
audits it, and auditing is precisely the activity that trusts it. Four stale
files removed. The check that caught it is two lines of `os.path.getmtime`
comparing every capture against the newest, and it is worth running first next
time.

Number 43 is the sharper of the two. A visual baseline compares whole frames at
a six to twelve per cent tolerance, and one UI panel moving under another is a
fraction of one per cent of the pixels — so the visual suite could not have
caught it, and the functional suite was asking the wrong question. "Is the text
right" and "can you read it" are different tests, and only one of them was
being run.


Two of these were caught by a test I nearly did not write. The eeriness gap
factor was applied twice — once when scheduling the next distant sound and
again on the countdown toward it — so the strangest campsite in the catalogue
spoke up roughly twice as often as intended. And the first attempt to test
*which* sound a strange place picks measured nothing of the kind: the fixture's
two sounds carry different `minGapSeconds`, so at a campsite that speaks up
often the sound with the long gap is usually still inside it, and frequency
decided the mix rather than the weights. The fixture now equalises the gaps and
the test measures what it says it measures.

---

### Session 7: what the runner's clock was measuring

The pull request went up with every suite green here and four of them red on
CI. None of the four was the product being wrong; all four were a test — or,
twice, the model itself — reading a clock it had no business reading. The
common root: the fixed-step clock caps catch-up at sixteen steps a frame
(`time.ts`), so on a software renderer drawing a frame every hundred and fifty
milliseconds, simulated time runs at roughly sixty per cent of wall time.
Anything that counts in wall-clock, or samples once a frame, measures the
renderer rather than the world.

| # | Found | Cause |
| --- | --- | --- |
| 53 | **The torch minded a raked beam less the slower the machine drawing it.** `activities` failed on CI with `torch.sweep` at 0.415 against a floor of 0.5, and passed here every time. | The beam's angular speed was read one fixed step at a time, and drag-to-look lands in the first step of a frame and is spent (`locomotion.ts`) — so on a renderer stepping four times a frame a smooth quarter-turn arrived as one jump and three steps of nothing, and the wildlife's alarm depended on the frame rate. `torch.ts` now averages the aim's movement over the last 0.3 s of steps, and a new test pins the same turn reading the same at one, four and sixteen steps a frame. A model fix, not a tolerance |
| 54 | **The roast loop was closing on the wrong clock.** `acceptance` failed with a mean brown of 0.297 against 0.3. | The loop turned the marshmallow for a fixed count of wall-clock iterations, so the same loop roasted for fewer fire-seconds on CI than here. It now reads the fire's own elapsed time and the mean brown, and stops on either the golden reading or a fire-second budget, logging fire-seconds against wall-seconds so the ratio is on the record |
| 55 | **"Camera still" was measured from outside, on a wall-clock interval.** `visual` failed on screenshots that would not settle, then on `assembled` alone by twelve per cent. | `waitForCameraStill` sampled the camera between round trips, which on a slow renderer compared two samples of the same frame and called that still. It now samples position, orientation and field of view on rendered frames inside the page, requires three consecutive still frames with no walk target, and says what it saw when it gives up. The `assembled` baseline had been captured before the walk to the machine had finished — the old wait could not see the difference — and was regenerated, never updated |
| 56 | **A constellation was recognised according to where the head happened to be, and what time it was.** `activities` failed on CI at 20:15 UTC with nothing recognised, and had passed at 19:23. | The test hook `lookAtSky` wrote an aim straight into the stargazing model, and the frame loop derives that aim from the player's facing and pitch on every step (`World.tsx`), so the hook's aim lasted exactly one frame. Whether anything was then recognised depended on whether a constellation lay within the field of wherever the reclined head was pointing — and the sky turns with the real clock, so the answer changed by the hour. `scene/skyAim.ts` now carries both directions of the head-to-sky conversion, the hook turns the head, and the test asserts that a frame later the model still looks where the head does before it holds |
| 57 | **The first browser at a shared fire never showed a frame in the time allowed.** `campfire` failed in the *first* `walkIn` of each two-browser test, at `awaitFrames`, while the third test — the same helper — passed every time. | Joined, socket live, `arrive` applied, and twenty seconds in which a wait polled on animation frames never saw the tick move. The first explanation written down here was shader compilation on the software renderer, twenty to thirty seconds of it, and it was wrong: once the wait was made to measure, CI reported the first page's first tick 1.6–3.3 s after joining and the second page's 3–16 s (it shares the runner with a page that is still drawing) — here, 2–2.5 s and 8–9 s. The page was ticking; the wait was not looking. Frame waits now poll on an interval rather than on animation frames, because a wait that itself needs a frame cannot report that frames are not running, and on failure they describe the page: visibility, whether an animation frame fires at all, whether the canvas exists, and where the shared timeline has got to. What is *not* established is why an animation-frame-polled wait in the first page of a fresh browser never re-evaluated; the diagnostic exists so that a recurrence answers it |
| 58 | **`npm run typecheck` — the command the workflow comment names as the local equivalent — was red at HEAD, and CI could not see it.** | CI runs `tsc -b`; the script also checks `test/integration`, where five `add-log` actions still carried the `placement` field removed when logs became things you place (`e9ba23c`). Vitest runs the file without typechecking, so the drift was invisible everywhere except the one command the comment says to run. Fixed. The same sweep found that `e2e/` is typechecked by nothing at all — recorded as S15 |
| 59 | **The first Pages deploy asked the account's root for its service.** Found by rendering the deployed bytes and recording every request: `/v1/auth/anonymous`, `/v1/codes/keys` and `/v1/content/manifest` went to `/` on `github.io`, not under `/Some-More-Cookies/` — defect 41 again, from the other side. | The workflow bakes `VITE_API_URL=""` into a build whose `api_url` input is left blank, and `""` is not `undefined`, so `import.meta.env.VITE_API_URL ?? defaultApiBaseUrl()` kept it. The `subpath` project could not see it because it built without the variable; it now builds exactly as the deploy does, and failed on the unfixed client before passing on the fixed one. `apiBaseUrlFrom` treats blank as unset, the workflow exports the variable only when there is one, and the run that found it is the first time this app was loaded from anywhere but this machine |
| 60 | **The draw-call budget warning would have thrown the first time draw calls went over budget.** `perf.spec.ts` built its message from `KNOWN_DEVIATIONS.drawCalls.status`, and there has never been a `drawCalls` entry in that table — only `dynamicLights`. | Found on the first day `e2e/` was typechecked (S15, now closed). The branch had never executed because draw calls have never exceeded the budget, which is exactly the moment the message exists for. It now looks the deviation up as something that may not exist, and says nothing when it does not |

Two of the six are model corrections that happened to be found by a slow
machine: the torch (53) and the sky aim (56) were both wrong on a phone in
exactly the way they were wrong on CI, and a fast desktop was hiding it. The
other four are the same lesson as defect 50, one level down — a wait that
measures the renderer is not a wait, it is a guess with a timeout on it. And
57 carries its own footnote: the first cause written for it was plausible,
confidently stated, and contradicted by the first number the fix produced.
That is the reason the fix prints the number.

---

### Session 8: seven readers, and thirty-seven things they found

The first structured review of the product as a player meets it: five
readers, one per surface (the ritual; the fire and the campsite; the
activities and the night; everything that is not the world; two people at
one fire), each made to open every screenshot in its surface and cite the
picture or the line, and two skeptics whose only job was to refute what the
readers said. The skeptics confirmed thirty, downgraded seven and refuted
none, which says less about the readers than about how much there was to
find by looking. All thirty-seven are landed. The table records what a
player saw and what changed; the pictures are in `artifacts/screenshots/`.

| # | A player saw | Now |
| --- | --- | --- |
| F1, F23 | SCORCHING half buried under TAKE IT TO THE PLATE in the bottom-left corner — the one non-colour channel for heat, covered | One bottom-left column: readout above, keyboard button below, and the readout is a live region (F29) |
| F2 | The s'more vanished when the top cracker went on; "Put it in." over an empty lit tray; a run happened to nothing | `PlacedStack` draws the layers as built, on the plate and then on the SM-01's tray from the moment it is loaded, visible through the smoked window |
| F3 | On two of three phones the reveal opened on the chamber wall with the sandwich out of shot | A 44° lens on a portrait frame, and a look goal that is not abandoned while the eye is still settling |
| F4 | "Take a marshmallow" while setting a cracker down; "Poke the coals" on the way to the machine; "The SM-01" for a whole run | Nothing offered while assembling; at the machine only the machine, and only while the tray is waiting |
| F5 | The frost note across the machine ten seconds later, over the first bite, doubled with the vapour subtitle | Cleared when the sandwich is in hand |
| F6 | "Walk toward the fire." above "TAP TO WALK IN", and nothing moved when they tried | "The fire is ahead." |
| F7 | Complete looked like freezing with a different word on the readout | Rime on the window, where frost is legible, growing with the run |
| F8 | Ten bright coals sitting on top of grey ash under "heat still under it" | The coals' emissive light follows the ash |
| F9 | The notice and the reach prompt across the flame base and the log ends in the crouched view | Both move up into the top band while the pit is what is in reach |
| F10 | The lie-of-the-land remark boxed over the fire on the first frame of every session | The landing happens inside the step, before the world is asked where you are |
| F11 | A tepee and the same logs raked flat looked alike; the fire's own vocabulary for it reached nobody | Moving a log says what the arrangement has become, when it changes |
| F12 | A frame ninety-five per cent black at the tinder patch; a torch disc with no sticks in it | Thicker, paler dead wood on a low heap of litter |
| F13 | BANK THE COALS floating at mid-left over a healthy fire whenever rain was a minute out | The assist column is an assist: only under simplified gestures. The weather speaks for itself |
| F14 | "Take a log" with the pile behind you and out of frame | An arc on the woodpile and the patches, from a step away; standing on a thing, it is in reach whichever way you face |
| F15 | No plume over the soaked log the frame exists to show drying | The wisp has a floor under the quantiser and a little firelight in it |
| F16 | Lying back, the binoculars, the beam's width and "what is around me?" existed on four keys and nowhere else | An acts row in the top band, only while each applies |
| F17 | "Drag to look" with a stone in hand, when a drag was the throw | The guidance says what the thing in hand makes the controls do |
| F18 | "[you pick the torch up off the log]" still on screen through the sweep and the refocus | Any subtitle expires |
| F19 | "Pick up a stone" under "The float goes under." | With the line out, the rod is what is offered |
| F20 | "Saw-whet owl" as a subtitle over an empty picture, the moment it spawned twenty metres out | "[something, out past the firelight]" when it appears; its name once it has settled in |
| F21 | Binoculars darkened the HUD and changed nothing in view | A 22° lens; the vignette sits under the controls |
| F22 | A fifteen-centimetre grey cylinder on a dark log, reachable only by a button that appeared within 1.35 m | The torch, the stones, the rod and the radio can be tapped, gated by the same reach |
| F24 | "The order domain, the payment abstraction, idempotency and the fulfilment state machine are implemented and tested" on a readout the player is looking at | "THE DEPOT CANNOT TAKE PAYMENT TONIGHT. THE ONE YOU MADE IS YOURS." |
| F25 | Settings ended cleanly after Resolution with Assists, Keys and Sound below the fold and no sign of them | A fade at the panel's bottom edge |
| F26 | The serial printed twice | Once |
| F27 | "No voice here" above a live volume slider | Disabled, and it says so |
| F28 | "9/2/2026, 1:09:46 AM" and "bat_-VRqBn9M" on keepsake pages | A date and a time; the id gone |
| F30 | A `?fire=` link on the static site opened a plain campsite with no word said | "That link led to somebody else's fire, and this campsite has no signal tonight. This one is your own." |
| F31 | "AT THE FIRE · 2" and a frozen figure for the rest of the night after the socket dropped | The others leave the way a dropped connection leaves |
| F32 | After the pass, still coached to drag it in and out, meter lit, "Take it to the plate" offered | "Moss Larch has the stick." and nothing else |
| F33 | The name over the other person, a row of dots in the guest view | Baked near the size it is seen: glyphs that fill the canvas, on a wider plate |
| F34 | The only way to pass the stick was a panel button one thumb-width from "Block" | Hold the marshmallow within arm's reach of somebody for a moment and it is offered, through the same rule |
| F35 | A scanned camp invite: "That is an invitation to somebody else's fire." and nothing | The service says where an invite leads — `GET /v1/invites/:token`, the token being the credential — and the page walks down the link, invite in hand |
| F36 | A bearer token in a pasted link was a credential on the public site | Honoured only in a harness build, and stripped from the address either way |
| F37 | A line from somebody else, and no way in sight to answer | The first time, once: how to answer |

**What the verification of it found, which is the part worth keeping.**
Three tests were right for the wrong reasons, and one fix was.

- The banking test "taps the middle of the pit to rake it back open". It had
  been tapping the reach button that stood over the pit at 18% from the
  bottom; with the button moved (F9) the tap found a log standing at the pit
  centre and moved it nowhere. A tap on a log is now a poke at the bed, which
  is what the sentence always claimed.
- The two-browser suite's guest sometimes reached its own campsite alone
  with "no join message arrived". Its first frame took eleven seconds on this
  machine and the service closes an unjoined socket at ten; the socket had
  been opened before the draw that stalled the thread. The first fix opened it
  two animation frames after mount, on the theory that the stall was in the
  commit before them. CI then measured a guest first frame of 13.4 s with the
  two frames already gone by, and failed the same way on one of two runs of
  the same commit. The gate is now the render loop's own second frame, and
  the transport treats "Join timed out" as a reason to ask again rather than
  as a refusal, since a slow phone will meet the same ten-second window.
- The same suite waited on a page it had put in the background, where
  Chromium throttles the frame loop the shared tick rides on. Its own comment
  said "one page at a time, each in front while it waits"; now every
  cross-page wait does.

- The eeriness statistic in `place.test.ts` (a hundred and twenty simulated
  hours at sixty hertz, 2.7 s alone here) timed out at vitest's default five
  seconds on a CI runner sharing its machine with a second run of the same
  commit. It now carries its own budget, with the measurement beside it.
- F2's own fix was the fourth. The stack was drawn on the tray, the pane's
  opacity was lowered so it would show, the visual project went green twice,
  and the regenerated `processing.png` still showed a blank grey square. The
  smoked window had been a plate glued to the face of a solid 55 mm door, with
  a solid rubber gasket behind that; nothing had ever been visible through
  it, and its comment said you could watch the transformation happen. The
  door and the gasket are now frames around a hole, and the pane sits in it.

The pattern is defect 50's again: a green test is a claim about what it
measured, not about what it says it measured. A regenerated baseline is not
verification either, until somebody opens it.

---

### Session 9: four things the product had already built and could not reach

Not defects found by looking at the screen, but by reading the simulation
against the client and asking which of its outputs a player can actually
arrive at. Four systems were complete, tested, and wired to nothing.

| # | What the build already had | What a player could do with it | Now |
| --- | --- | --- | --- |
| G1 | `photograph(ritual, subjects)`, the discovery model's `photographed` channel, and every secret that depends on having taken a picture of a thing | Nothing. The Photo button opened the Passport and never told the simulation what was in the frame, so the channel was fed by a test hook only | `subjectsInFrame(camera, ritual)` tests the render camera's own frustum against the animals, the landmarks, the water and the sky, and `handlePhoto` passes what it finds. Nine unit tests, including the cases where a subject is genuinely out of shot |
| G2 | Twelve authored environments, `§5.4`'s promise that every player can eventually reach every one of them | Nothing. The campsite id was a constant: one device, one environment, forever. Eleven of the twelve were unreachable except by hand-editing a query string | A root seed minted once per device, a campsite derived from it, and a **trail out** at the edge of the clearing — `state/journey.ts`, with `nextCampsite` preferring somewhere you have not been. Nine unit tests walk the trail from twenty-four different devices and assert all twelve are reached from every one |
| G3 | Environment manifests specifying walkable radii up to 34 m, and landmarks placed against them | Two thirds of the authored landmarks stood outside a hard 16 m clamp — placed, named, described, and behind an invisible fence | `campsiteRadiusM` caps at 34 m and is the single reader of `scene.walkableRadiusM`; the terrain, treeline and wildlife departure radius all follow it. Paid for with `mergePlaced`, which cut the SM-01 from 45 static meshes to 6 — the merge is pixel-identical because `createPs1Material` flat-shades per fragment, and the visual baselines say so |
| G4 | Twenty-eight of the catalogue's forty-seven secrets, each carrying a `notes` or `strange-objects` channel, for which `defaultConditions` infers `{ kind: 'inspecting' }` | Nothing, and nothing was even possible: no code anywhere in the product wrote `presence.inspecting`. A shelf of shift entries stopping mid-sentence with the pencil still in the fold had been written, validated, shipped, and made unreachable by construction | `placeCurios` stands each of them somewhere — from the campsite's own seed, out of the fire, clear of the landmarks — and `lookCloser`/`stopLooking` latch the posture the condition wants. All 28 now have a place; 23 are findable on a first visit and every campsite has at least one |

Three things about G4 were only found by running it rather than by testing it:

- **The condition asked for a hold nobody would ever survive.** Left at the
  witnessing rate, a deliberate look wanted twenty-six seconds of crouching
  *and* then had to win a rarity roll. `stepDiscovery` now recognises a
  deliberate secret — one whose conditions include `inspecting` — and asks
  five to twelve seconds with no roll: you looked, so you found it. Being
  there when something happens is luck; crouching over a thing is not.
- **The prop was off screen at the moment it was offered.** The eye is at
  1.58 m and a tin on its side is 0.16 m tall, so at the reach that offers
  the prompt the thing is about twenty degrees *below* the bottom of the
  frame. The first build put a button reading "Look closely at the tin in
  the creek" over an empty patch of ground — the same failure the curios
  exist to fix, moved one step later. Coming within reach now stoops the
  body, the way standing at the pit already did, and crouching over one
  kneels and aims the head at it. `e2e/place.spec.ts` asserts the stance in
  metres at the moment the button appears, and fails without the stoop.
- **The shape has to match the words.** Picking it from the channel alone
  put a plank shelf under a label reading *tin*. `SHAPE_WORDS` reads the
  nouns out of titles somebody already wrote — "The tackle cans", "The
  sixth cairn", "The thirty-second stake" — and 24 of the 28 now look like
  what they are called. The draw is still taken from the campsite's stream
  whether or not a word matches, so renaming one secret cannot move
  another's curio.

None of the four needed new content, and none of them was a bug a test could
have caught: every test passed before and after, because in each case the
thing being tested worked and had no caller.

---

### Session 10: the middle of the screen is the world

The heads-up display had five text channels stacked down the centre — the
reach prompt at 18% from the bottom, the notice at 26%, what is in your hands
at 13%, subtitles at 5%, the guidance line across the top — over the one thing
the player is here to look at. Two of the three HUD defects this document
already records are two of those channels landing on each other, each fixed by
moving one of them a few per cent; the third is the notice sitting on the fire
it was describing. The percentages were never the bug.

Now: one column down the left for what the world is saying, one column up the
right for what a thumb can do, the two corners for everything else, and nothing
between them. The bottom of the screen is a single flex row with three
slots — lane, bite ring, thumb cluster — so the three things that live down
there cannot reach each other at any width or text scale. The bite ring was
`position: fixed` at "nine per cent up, *plus* the home indicator", with a
comment about landing within a pixel of the "Make this real" corner on a
notched phone; it is one of the row's slots now and that arithmetic is gone.

One test had to change, and it is worth recording why. `mobile.spec.ts`
asserted no bite target sits under the home indicator by measuring the *raw*
box against an inset-aware bound — a comparison only ever satisfied by a
control that is **not** anchored to the bottom edge. The ring passed it by
being placed high up the screen, and failed it the moment it started
respecting the safe area properly. The file already contains
`layoutUnderRealInsets`, written for exactly this question; the assertion now
reads off that. Proved by dropping `safe-area-inset-bottom` from the new row:
it fails.

---

### Session 10, part two: the pad you walk with

The product had a virtual joystick and no player would ever have found it:
invisible, floating to wherever the finger first landed on the canvas, behind
an accessibility toggle that defaults off. What actually arrived on a phone was
tap-to-move — a fine way to cross a clearing and a poor way to stand at the
edge of a fire and turn around, which is most of what there is to do here.

There is a drawn pad in the bottom-left corner now, on any device whose primary
pointer is coarse, and dragging anywhere else still looks around: left thumb
walks, right thumb looks. The vector lives in `interaction/thumbStick.ts` with
nine tests, because the parts worth getting wrong — the dead zone, the clamp,
which way is forward — are the parts a browser test would only catch by
accident.

Two things the e2e found that the unit tests could not:

- **A pad taken away mid-drag left the player walking.** Its own pointer
  handlers cannot catch that: an overlay opens, the pad unmounts, and the last
  thing it wrote to the movement intent is left standing — full speed, no
  input, until the fence. It stops on unmount now, and on a window `pointerup`,
  `pointercancel` or `blur` while held, because a release can go missing for
  reasons that have nothing to do with this code.
- **The first version of that test could not tell the difference.** Asserting
  "stopped six seconds later" is true either way, because a player left walking
  eventually stops anyway — by reaching the fence. What differs is the ground
  covered in between: 0.12 m with the guard, 1.25 m without. The test measures
  drift now.

Both stick tests also had to stop measuring the runner. They passed alone and
failed in the suite with `speed` frozen at exactly its last value, which is
what a starved render loop looks like rather than a stuck control; distance and
stopping are polled rather than read once after a fixed wait.

---

### Session 11: the fire you left is the fire you come back to

`createRitual` knew a first night from a return and nothing else. First visit,
somebody's fire is going; every visit after that, a banked pit at a fixed two
hundred degrees. Whether last night ended with the coals buried under a careful
cover of ash or with bare flame left burning in the rain, tonight was identical
— the hundred lines the fire model spends on banking, ash cover and ember decay
stopped mattering the moment the tab closed.

`packages/sim/src/hearth.ts` carries it across. What you leave is what you
find: the coals, the ash raked over them, the wood not burnt. Ash decides how
much survives, which is not a rule invented for this — it is what banking a
fire *is*. A bare bed halves in about ninety minutes; a well-covered one lasts
the night and then some. Measured across seeds:

| ash cover | dry campsite | wet campsite |
| --- | --- | --- |
| 0 (walked away) | never kept | never kept |
| 0.3 (half-hearted) | 55% | 17% |
| 0.6 | always | 77% |
| 0.85+ | always | always |

The skill decides it and the place modulates the middle, which is the right way
round: a rain forest is a harder place to keep a fire, and no campsite is a
campsite where care does not work. `wetnessOf` reads that out of the weather
weights the catalogue already writes, so nobody had to add a difficulty field.

**Nothing counts nights.** There is no streak, no total, and no number about
this anywhere a player can see — the e2e asserts the arrival line contains no
digit, because "4 nights kept" is the entire design lost in one string and is
exactly the shape of thing somebody adds later while being helpful. A long run
of kept fires shows up as a deeper bed and more ash. A lost one shows up as a
cold pit and a wet woodpile, which the place says in its own words for a visit
or two and then stops mentioning.

Two things worth recording:

- **A gap is a night, however long it really was.** Coals cool in hours, so
  cooling against the wall clock would mean a player who comes back tomorrow
  can keep a fire and one who comes back next month cannot, whatever either of
  them did before leaving. That is not a mechanic, it is a tax on having a job.
  What a long absence does cost is chances of rain, which is weather rather
  than calendar.
- **The first version of the e2e passed on the wrong sentence.** It asserted
  "a notice is visible" and got the campsite's description of its own ground,
  because the hearth line was being written and overwritten in the same frame
  by the place remark. The line now lands when the player is over the pit —
  truer anyway, since that is when you find out what is in one — and the test
  asserts the string the simulation composes, reached through the test handle
  rather than copied into the spec.

---

### Session 12: the animals get used to you

The wildlife model already carried `individual.visits` and handed it to the
significance model, so a sighting could be told as a first meeting or a fourth.
It changed nothing about the animal. A fox that had watched you sit still by
the same fire nine nights running bolted at exactly the distance it bolted on
the first, and nine visits bought a different sentence and nothing else.

Two layers now, because the two things a person actually learns are different
things. You get better at *being around foxes*, which travels with you to a
campsite you have never seen and lives on the Passport; and a particular fox at
a particular fire gets used to *you*, which does not travel, is worth two and a
half times as much, and lives with that campsite's memory.

What earns it is a night that ended without the animal startling — not time
spent nearby. One that fled learned the opposite about you, and paying for the
minutes it spent frightened would teach a player that standing over a nervous
fox is how you befriend it. A photograph earns about half a night, and only
when the subject was still standing there afterwards: `photograph` already
makes the flash a real trade by setting `startle`, so a picture that finds its
subject calm is by construction one taken carefully. The photograph wiring from
Phase 0 is what makes that reachable at all.

Over one quiet evening in the browser at Pine Hollow: a saw-whet owl, two deer
mice and a flying squirrel came to know the player, and the species floors
followed at a fifth of the rate. Blundering about for the same evening teaches
nothing whatsoever.

Two things worth recording:

- **The first version credited nobody.** `spooked` latched on `fleeing` as well
  as `startled` — and `fleeing` is the only route out of this model, since an
  animal that has simply had enough of watching you leaves through the same
  phase a frightened one does. Every departure was a flight, and a whole quiet
  evening taught the place nothing. Startling is the honest signal.
- **The test that missed it was worse than the bug.** The first pass asserted
  `typeof spooked === 'boolean'` — filler that would have passed against any
  implementation at all. It compares a quiet evening against a loud one now,
  which is the actual claim.

Nothing here is a meter. Familiarity reaches the player as an animal standing
its ground where it would have run, and §7's "not collectible pets" is tested
directly: both layers at maximum still leave a shy species shy.

---

### Session 13: the dead end the fire spine nearly shipped with

Found by opening a screenshot of a cold pit and reading the button under it,
which said **"Poke the coals"** over a pit with no coals in it.

That was the small half. `stepFire` has exactly one route to ignition — heat
already in the pit — and until a night could be lost there was always some: the
opening fire is established, and every return was a banked bed holding two
hundred degrees. The moment the hearth made a genuinely cold pit possible, a
player could arrive at one, gather every stick in the wood, lay all of it on,
and watch nothing happen for as long as they cared to wait. Measured: tinder,
kindling and a log in a cold pit, two minutes of simulation, `flame=0.000`.

`strikeSpark` is the missing verb. It needs tinder in the pit, it can fail, and
what decides whether it fails is how wet that tinder is — 37 strikes in 40 at
five per cent moisture, 7 in 40 at ninety. So a hearth that took rain while you
were away is harder to bring back, which is the lesson the rest of the model
already teaches. Anybody camping has a means of lighting a fire; the
interesting part was never the match.

A cold pit now offers **"Lay a new fire"**, and once there is tinder in it,
**"Put a light to it"**. The whole loop is walked in the browser: cold pit,
gather tinder, lay it on, strike, and the clearing is lit.

Three things worth recording, all of them mine:

- **I twice concluded the fire model was broken when my test was.** The first
  attempt put oak straight onto a match and established 0/20; a realistic
  sequence — tinder, kindling on top, more kindling as it takes, then wood —
  establishes 20/20. The model was right the whole time.
- **The success message read the wrong signal.** `strikeSpark` seeds the ember
  bed; `flame` is computed by `stepFire` and is still exactly what it was until
  the next step. Comparing flame reported "The light does not take. Damp,
  probably." over a fire visibly going up.
- **The e2e asserted a moment rather than an event.** It polled
  `emberTemp > 200`, passed alone, and failed in the suite — an armful of
  tinder with nothing above it burns out in twenty seconds, so under load the
  poll sampled after it was gone. It waits for the line the product says now.

A fire verb also has to cross the wire, or two people at one fire desync: the
strike is in `TendFireActionSchema`, the client's mapping, the replication path
and the server's replay.

### Session 14: the night ends, the fire speaks, and the s'more goes to a mouse

Three things, all following from the same measurement: **nothing in this
product cost anything, because the night could not end.** `windowAt` walks
dusk to dawn and then clamps there for ever, so a session left running sat in
a permanent sunrise. Every activity was available always; nothing competed
with anything; and the fire burning down, the wood being a walk away and the
secondary activities taking real minutes added up to nothing at all. Measured
before touching any of it: 56 minutes of windows and then a permanent dawn; an
untended fire loses its flame in five minutes and is a bare bed by morning;
and fuel is 80–140 pieces per campsite, so scarcity was never the pressure.
The trip is — and a trip only costs something once there is an ending.

**Dawn closes it.** `nightIsOver` reads the start window and the elapsed time
against the length of the whole night, plus four minutes of grace past
daybreak. Roughly an hour, half an hour in it is still night, and the one
thing enforced rather than described is that `beginRoasting` is refused in the
morning. Nothing is taken out of anybody's hands: a marshmallow on a stick at
daybreak is still theirs to finish, because ending the night and confiscating
the evening are different acts. So tending well buys a better tomorrow and
never a longer tonight.

**The fire says when it is going.** One line, when the flame has dropped away
over a bed that is still live — a log's worth of trouble, not a rebuild.
Latched on the way down and released well above where it fires, so a fire
hovering at the line does not repeat itself; measured at two remarks in
forty-five minutes. It describes the pit and never instructs: no "add a log",
because a person knows what a fire wants.

**And the s'more can be left out.** The ritual is the deepest system here and
it terminated in nothing — the object it produced had exactly one use,
vanishing into the player, and no other system ever touched it. It is now an
unattended thing that smells of food, in a model that has always known what
animals do about those: `WildlifeObject` carries `portable` and `food`, the
steal chance is built from both, and a whole s'more on the ground puts
`food-smell` at 0.8, which is what half a pine campsite's roster is drawn by.
Nothing new was needed for something to come for it. It takes between two and
fifteen minutes, which is right: it has to be drawn in, settle, and decide it
is brave enough.

What it buys is the bond with *that animal* and nothing at all for the species
floor. §7 is explicit that these are not collectible pets and there is no
feeding quest, and a mechanic where food bought general tameness would be a
feeding quest with the word filed off.

Four things worth recording:

- **The obvious reading of "which animal took it" is wrong.** Everything a
  player drops is stealable, so "an animal with `tookObject`" is not the same
  question as "the animal that took this". Two animals and a dropped bag is
  all it takes: on one seed a squirrel makes off with the bag and is still
  retreating with it when a mouse takes the s'more. That seed is in the test
  because it does that.
- **A one-step flag is a line the player may never be shown.** The first
  version set `offeringTaken` for exactly one simulation step. The client
  reads the world once a frame over a simulation stepping thirty times a
  second, and its own fast-forward runs a whole evening inside one call — so
  the notice fired sometimes and not others. It is a record that stays set
  plus a count, read the way the discovery log has always been read.
- **The world showed nothing.** The first screenshot of a s'more set down was
  a picture of an empty clearing: nothing was drawn, and then, once it was,
  it was drawn at the player's feet where a camera that pitches 49° cannot
  see it. It is the s'more that was actually made — the record travels with
  the offering — set a step ahead along the way you are looking, and the
  simulation refuses to put it on the coals however the position arrives.
- **The e2e read the notice a minute later and got the rain.** The world goes
  on talking. The channel is recorded as it is written, not sampled.

Leaving something on the ground crosses the wire, or two people at one fire
stop seeing the same animals: `leave_offering` is in the intent schema, the
client's mapping, the replication path and the server's replay, and the drift
test now asserts its own claim — that the stream really is every intent kind,
rather than every kind that existed when it was written.


### Session 15: the sun was already there, and nothing drew it

Dawn ending the night created a hole, and looking at it found a bigger one.

The simulation has had a **real sun** since the astronomy module was written:
`sunState` returns its altitude and azimuth, `stargazing` advances the sky
across a session, and the sun genuinely crosses the horizon partway through.
None of it reached the screen. `Campsite` called `curatedSky()` once, inside a
`useMemo` with an empty dependency array, and painted one fixed night for ever
— the dusk screenshot and the dawn screenshot have the same stars in the same
places, and the only thing that changed across six simulated hours was the fire
burning down. So the line the world said at daybreak, *"the sky has gone grey
behind the trees"*, was describing something nothing drew.

And there were **two clocks**. A stopwatch counting fourteen-minute windows,
and a real sun, on separate schedules. Measured: the stopwatch declared the
night over with the sun still 7.6° below the horizon and every star at full
brightness.

Now there is one clock and it is the sun, the sky goes all the way round, and
the ritual stays night-only — so a wasted evening costs a turn of the sky
rather than the session. Each campsite gained a day bird or two, deliberately
sparse: the morning after is meant to be mostly evidence.

Six things found by measuring rather than assuming, all of them real:

- **The scene has never had fog.** `<fog attach="fog">` and `<color
  attach="background">` were children of a `<group>`, and `attach` binds to the
  parent — so `scene.fog` and `scene.background` were both null. Every read and
  write through `fogRef` worked; they were landing on an object nothing renders
  from. The "short draw distance and heavy fog" that file's own header credits
  for the draw budget were doing none of it.
- **Daylight is not in the moon's numeric range.** The first ramp peaked at 2.9
  against a moon that peaks near 3. The scene is tone-mapped, so a noon
  numerically equal to a full moon renders as a slightly brighter night. On the
  forest floor: 66/255 at the old peak, 107 at four times the light.
- **Every surface was authored for firelight at two metres.** The forest floor
  read as a hole in the world at noon. Lifting the ground's palette with the
  hour fixes it; adding light until it reads blows out everything that already
  read.
- **The rising test was backwards**, so the day ran in reverse and a climbing
  sun was labelled `dusk`. Established against the model rather than from
  memory of the azimuth convention, and now pinned by a test that samples the
  real sun an hour apart and compares the direction it actually moved.
- **`startWindow` cannot be a clock hour.** Half past eight is dusk in August,
  full dark in March and daylight in June. It is solved against the real sky
  now.
- **The moon's height floor was load-bearing.** Dropping it from twelve to six
  halved the light landing on flat ground — a horizontal surface takes light by
  the sine of the elevation — and took the far side of the clearing from a dark
  wood to a black rectangle: 10.7 to 5.4 against the D7 floor of 6.

Three lessons about the tests themselves:

- **Two e2e assertions were built on the frozen sky, not on what they meant.**
  "Never turns into a morning" was right while the world was always night and
  is now the opposite of the product. "At no point did it become daytime",
  applied to every shot, was safe only because dusk and midnight rendered as
  the same pixels.
- **A generous tolerance hides a regenerated baseline.** `--update-snapshots`
  rewrites nothing when the comparison passes, and the visual tolerances are
  six to twelve per cent of the frame. Two "regenerations" produced byte-identical
  files and I read the same stale arrival three times before measuring it. The
  baselines have to be deleted to be rebuilt.
- **The window list existed three times** — the sim's type, a hand-written
  duplicate union in the content schema, and a third copy in the runtime
  validator. All three went stale at once and twelve manifests could not name
  an hour the model they feed understands. There is one now, exported as data.

Also: the arrival's look is load-bearing. Making the sun the clock briefly
changed the default start to a literal dusk, and a light sky the fire has to
compete with is not this product. Sessions open at `early-night`, which is
where they always effectively opened.

### Session 16: an art director graded it, and the interface was the problem

Twenty-nine screens were captured and handed to a critic who writes no code and
only looks at pictures. The verdict was **6.1/10** and the sentence that did the
work was "you have made a genuinely beautiful night and bolted a browser onto
it": the world graded 7.5, the interface graded 4, and the interface is on
screen in every frame.

**The heads-up display stopped being words.** Eighty-eight icons in one atlas,
drawn by code across five subagent-authored families (verbs, objects, state,
bezel, life) plus two more the critique demanded. Every channel moved onto one
shared plate. Two things that were forbidden by the product's own §5.3 came out
in the process, and neither had been noticed by reading the code:

- The roasting readout was the word "BURNING" over an **amber bar that filled**.
  It is the marshmallow itself now, as one of six drawn states, with the word
  underneath — the bar was colour doing the job twice, where §12 asks for a
  channel that is *not* colour.
- The eight bite targets were **circles containing the numerals 1 to 8**. A
  counter on screen, and it looked like a debug control. Each is now the
  sandwich seen from above with the bite taken out of the side that target
  aims at, so the row says *where* rather than *how many*.

**Three findings had the same shape: built, but never reaching the frame.** The
sky dome was outside the far plane. The shadow camera's far plane sat exactly on
the campsite. The fire's `distance: 5` was drawing a hard ellipse on the dirt
rather than fading. Each looked plausible in a screenshot and each needed a
measurement to see. The pattern is worth naming: **a render feature that is
silently clipped looks exactly like one that was never written**, and the only
thing that tells them apart is sampling pixels.

**And the contact sheet itself was lying.** The gallery advanced a fixed number
of minutes per shot and hoped; what it captured was `midday` twice, filing the
second under `hour-dusk`. The critic's "there is no dusk in this build" was
exactly right about the evidence and exactly wrong about the cause. Worse, the
weather was left to the seed, which ran overcast for the whole capture — so nine
weather states rendered as one clear night with a different HUD glyph, and the
first grade of that set was a grade of the harness rather than of the game.

The rule this leaves behind: **a harness that samples reality at arbitrary
moments has not covered anything.** The gallery now names the hour it wants and
solves for it with the same function the campsite uses to decide when a visit
starts, and sets every scalar the weather derives rather than only its kind.

Round one took it to **6.4** with seven errors named.

### Session 17: the grade went down, and that was the point

Round two came back at **6.3** — lower than round one — and the critic's own
explanation was the most useful sentence of the whole exercise: round one's 6.4
had been scored against nine weather frames that were all the same clear night,
because the harness set the weather's *kind* without the scalars everything
derives from. Once the evidence was honest the weather system turned out to
have almost no art in it, and the gains the round had genuinely made were paid
straight back. **An improving number against a broken measurement is worse than
a falling number against a good one**, and it took a critic who could not see
the code to make that visible.

Rounds two and three then produced the same finding in five different files,
which is written up as a category in ARCHITECTURE §4.1d: a render feature that
is silently discarded looks exactly like one that was never written. Every
star in the game painted the fog colour by a defaulted boolean. Tree tone bands
computed as sRGB byte ratios and applied in a linear space. A sky dome outside
the far plane. A shadow camera whose far plane sat on the campsite. A point
light whose `distance` drew a hard-edged ellipse on the ground. Three rounds
were spent adjusting art that was never reaching the screen.

The most valuable single change was one line and came straight from the review:
distance fog resolving to a colour with nothing behind it, which had every
distant tree in the game reading as a pale cutout in front of a dark sky at
every hour of the day.

Where it ended: the sun casts, the sky has a horizon and a cloud deck, nine
weathers are nine pictures, the HUD is eighty-eight drawn icons on one plate
with no meter or counter left in it, the camera has a neck, and there is a hand
in the frame. It is not the 8.5 the brief asked for, and the remaining distance
is written down rather than rounded off.


### Session 18: the fifth grade, and the two things that were never seen

The round that had never been graded came back at **6.2**, and the sub-scores
said where it lives: the sky and the framing device score around 6.8, the
ritual close-ups 5.7, and the three overlays 4.0. The overall number moved
almost nothing across five gradings, which is the honest signal — four rounds
of work on the sky and the treeline cannot move a score whose weight is in the
bottom half of the frame and in three screens that look like a different
product.

Two findings this round were about things nobody had ever actually looked at.

**The high tier had never been measured.** The campfire's cube shadow was put
back on `high` last session and committed unverified. The tier comes from a
startup probe reading cores and memory, so on a four-core runner the answer is
always `mid` and the tier carrying the single most expensive thing in the build
was invisible to every run. Measured: **76 draw calls on `mid` against 153 on
`high`** at the same moment at the same fire — a point light's shadow is a cube,
six faces, so everything that casts is drawn six more times. Taking that
measurement also caught the §10 test drifting from 85 draw calls to 182 against
a 120 ceiling, and the regression was not in the scene: `AdaptiveQuality`
promotes as readily as it demotes, so a run that rendered cheaply for a few
seconds was being measured on `high` and held to the mid tier's budget. A budget
that names a tier has to be measured on that tier. (That was not the whole of it.
See Session 20: it promoted every device there is and demoted none.)

**The hand had never been seen through the game's lens.** The eating shot —
the emotional climax — was graded "the single most programmer's test scene
object in all 42 screenshots": a staircase of untextured boxes with no wrist, no
knuckles and no thumb. Every one of those parts existed. The fingers pointed
straight away from the eye, and a fist seen end-on has no silhouette, because
the silhouette of a hand is the gaps between the fingers. Rendering the buffer
geometry offline through a 68° pinhole — a hundred lines, no browser — showed it
in one image and let four candidate poses be judged by eye in four minutes.
Written up as ARCHITECTURE §4.1f, along with the trap that followed: once a pose
is baked in, a test that measures the world's axes is measuring the rotation and
not the model, and the hand's own finger-gap test kept passing for exactly that
wrong reason.

Also this session: the thing in the player's hands got an arm to be on the end
of. A second, deliberately detuned spring at a quarter of the look lag's
frequency, so the eyes settle in a tenth of a second and the hand is still
coming back half a second later.


### Session 19: what nobody was looking at

Four gaps were closed this session, and all four were the same gap: something
real that no judgement was being applied to. The dominant finding of the
previous session — a feature that is computed and never reaches the output
looks exactly like one that was never written — turned out to be a statement
about *measurement*, not about rendering.

**Motion was ungraded.** The art director grades PNGs, and a PNG cannot show a
camera with a neck. Every term the camera learned — the head trailing a turn on
a spring and coming back past where it stopped, the arm lagging half a second
behind the eyes, a flame bending into a gale — was invisible to the only
judgement being applied. Five contact strips now capture eight frames each,
*after* the input stops, because the interesting part of a spring is what it
does when you let go.

**Half the game was ungraded.** Five frames out of forty-seven covered
everything a player does between fires. Ten exploration frames and six phone
frames took the sheet to sixty-one, composed from the scene graph rather than
from coordinates so they survive the campsite being rearranged.

**The sound had never been assessed by anybody**, in a game whose tone is at
least half sound. `tools/audio/soundscape.mjs` renders twenty-one scenes
offline with spectrograms, envelopes and measurements — and found the same
disease as the render layer, three more times: footsteps that were synthesised
and never called, a mixer fader for a bus with no sources, and no precipitation
layer at all. Written up as ARCHITECTURE §4.1g and §4.1h.

The single most useful thing it produced was not a finding but a correction to
itself. **The loop detector scored 0.95 on a single non-looping noise buffer**,
and was caught only because the run included a control with a known answer. An
instrument used on a question it has never been calibrated against is not
evidence — which is the same lesson as the weather harness two sessions ago,
arrived at from the other direction.

**And the grading instrument itself was unexamined.** Five gradings had come
back 6.1, 6.4, 6.3, 6.5, 6.2 — a flat line across an enormous amount of change.
A single critic's absolute number on an undefined scale is close to
meaningless, so grading moves to a panel of three with the median as the score
and the spread reported, because a wide spread is the signal that the scale is
ill-defined rather than the build ambiguous.

Two defects the new frames exposed and nobody had seen: portrait puts the fire
half off the bottom edge with two-thirds empty sky — the game does not adapt
pitch or field of view to a tall aspect at all, on the device most people would
play on — and thin pale diagonal streaks cross the sky in clear weather, still
unidentified.

`e2e/invariants.spec.ts` is the net under all of this: five rules walked over
the live scene graph at every stage. It went in as a ratchet with ten recorded
findings rather than a wall, because a guard that starts red is a guard people
delete — and it was watched catching a deliberately broken material before it
was trusted, because a net nobody has seen catch anything might have a hole in
it.

### Session 20: the list, in order, and the thing nobody could do

A panel of three critics scored the build within 0.2 of each other, and within
0.5 of every score before that. The number had stopped saying anything, so it was
dropped and their ranked list was worked from the top instead. Eight of the nine
are done ([`docs/ART_DIRECTION_PANEL.md`](./docs/ART_DIRECTION_PANEL.md) says how
each was settled). Every campsite now has its own ground, trees, undergrowth,
stones, water and horizon, all from the sentences already in its file, and the
hands, the stick, the fire, the stump and the SM-01 have been modelled.

Doing it turned up things the pictures had not shown, and they matter more.

**Nobody could build a s'more with a mouse or a finger.** From 31 August until 22
December the pieces on the stump could not be picked up except from the keyboard,
and the keys that start the machine were behind its shut door. Every suite was
green, because every suite got through that part by calling the model.
`e2e/hands.spec.ts` does it with a pointer, presses only what is on the screen
with nothing in front of it, and fails at the first drag on the build before.

**Every device was given the most expensive picture.** `AdaptiveQuality` timed the
game's own work, which takes a few milliseconds on anything, and not the drawing,
which is where the time goes. So about a second and a half after arriving,
everything was moved up to `high`, the slowest along with the rest. It had turned
up in measurements twice before, and both times the answer was to hold the tier
still in the harness, which is how it stayed hidden. One test now runs the way a
visitor does.

**The picture stopped whenever a lamp came or went.** three.js writes the number
of lights into every shader, so each change of stage, and the sunrise, rebuilt all
of them. The lamps are all there from the start now, and mostly out.

**The game opened on a bare campsite, seen from the ground.** The wood was put in
just after the first picture instead of just before, and the head had to come up
from nought. A test caught the missing trees by reading the first frame, and the
first explanation was that the test had read too early.

**The sky was a mirror image**, constellations and all (S14).

**The s'more was inside out**, from its first day. Every face of it was wound
against the way it said it faced, so what was drawn was the far side of it, seen
through the near one. The holes in the crackers had been painted all along and
nobody had ever seen them, and a tap on it bit the side facing away. It had taken
five passes of light and colour to make it look good to eat (R3), and none of
them asked which way out it was. It is five closed solids now, a bite is a hole
with teeth marks through all of them, and a test asks whether it is a solid at
all.

**It was never in the middle of its own picture.** The head stopped turning once
it was within a degree or so of what it was turning to. Through the lens for the
reveal that is a fifth of the way across a phone, always on the same side. The
unit test for that shot looked straight at the s'more, which the game never did.

**The stump was on fire.** It stood straight between the trail and the pit, so in
the title picture the flames came out of the top of it. It was found by looking at
the sixteen reference pictures one at a time before accepting them, and so were
the last of the bites, a wrapper that spelled nothing, and a card that said
BURNING over a golden marshmallow.

**A slower machine found three more.** CI draws about half as many pictures a
second as the machine this was written on. Somebody who arrived before the world
was built was left looking at the title for good, because the interface was only
told of a change of stage by a world that saw it happen. The walk in took twice
as long as it should at two pictures a second. And the check that nothing
outshines the fire was reading whichever fire was left by the time it got there,
which is how S20 came to light.

**Nobody had read the pages on a phone.** The last line of a long one could not be
scrolled to, a page jumped to its top when anything on it changed, a letter with
an accent was an empty box, a long message ran out of its field, and the code
reader left the camera on. Two thumbs threw the view round by a third of a turn,
Enter picked the torch up and switched it off again, and lying back with C left
you on the ground with no way to stand. `mobile` now has a test with two fingers
in it, and `access` presses real keys on real buttons.

What these have in common is in Session 19 already: nothing was wrong with the
part that was tested. The new kinds of check are a real pointer, two of them at once, the tier a
visitor gets, the first picture against the settled one, drawing the real
geometry from the real eye without a browser (`apps/web/test/raster.ts`), and
asking of a solid whether it is one.

The named landmarks were still mostly plain poles and boxes at the end of it
(S17). They are Session 21.

## Session 21 — What is standing about in it

**The coals were a smudge.** What a fire burns down to is a heap of charcoal now,
yellow in the middle, going over to black and red at the edge, that dims under ash
and comes back up when it is raked. It outshines the buttons on a clear night, at
midday and in snow at dusk, which it never did (S20).

**Fifty-four things were seven shapes.** Every campsite names four to six things
and describes each in a sentence, and a lamp post, a tide gauge and a stake line
were the same pole. Each is made to its own sentence now, stands where the
sentence says and not where things of its sort go, and is solid: you walk round
the wall and up on to the platform (S17). A catalogue entry can say where it
stands, so the bridge is over the creek and not up the trail.

**The rod never left the bank**, whatever the words said, and the torch was a
white tube that floated along beside you. Both are in your hands.

**A fish could be hooked and never landed** (S21). Nothing had ever called the
part of the simulation that plays one.

**At four in ten of the campsites on open water, the way in ran along the bed of
the lake** (S22), and a visitor at a shared fire found the ground dug on one side
and the water drawn on the other. One shore, now, for everybody.

Standing the landmarks up and walking over to each of them turned up faults that
had nothing to do with them:

- **A seventh of the litter was under the ground**, at every campsite, and the
  rest was drawn at half the sharpness of what it lay on. Both halves of the sum
  that did it were right by themselves.
- **Concrete turned to brick when you stood on it.** The warp in the textures
  divides by how far off a corner is, and one behind you is less than nothing
  away.
- **Something grew up through what you stand on** at all ten of the campsites
  that have anything to stand on.
- **A leaf in a gale was up to four metres long**, and there were as many out over
  the lake as over the ground. Every streak in the air, the rain's as well, leaned
  the other way from the way it was going.
- **Cedar Switchback cost more than the best setting allows.** Every stone on its
  creek bank was drawn again for each side of the fire, for shadows smaller than a
  pixel. Only Pine Hollow had ever been measured. The two dearest are now.
- **Snow fell on the ground, the trees and the rocks, and on nothing else.** The
  machine, the log, the woodpile and every landmark stood bare in it, the rocks
  were white down to the ground, and the leaves stayed brown. It lies on whatever
  faces up now, a fleck here and there and then the lot, and between the leaves.

The checks for these had to be made twice. The first one for the brick passed on
the shader that had the fault, because from where it stood the fault did not
show. It lays its own slab now, from behind you to well in front, and nothing
passes it by luck.

Six checks then failed that should not have, five of them only on GitHub's
machine, and the fault was in every one of them and not in the game. Two moved
somebody in the same instant as they arrived, and the world, which hears of that
one picture later, put them back by the fire. Arrive, wait for the camera to be
still, and only then move anybody. Two looked again before a slow machine had
drawn anything new, or while a page was still coming to rest. One read a row of
the world as part of a button, and one measured how dark a stormy night is in
the instant of a flash of lightning. What found the hardest of them, after two
wrong guesses, was having the check keep the picture it had judged.

## Session 22 — What it says, what it sounds like, and turning round

With the last of the stand-in shapes gone, the whole game was looked over from
the first screen to the last bite and one list made of what was wrong with it,
worst first.

**It said too much.** Pine Hollow put a hundred and eighty words on the screen in
its first half minute, over a picture of the things they describe. One sentence
at a time now, and the ground and the shape of the land are for somebody who asks.
Settings had a sentence of explanation under almost every dial and twenty lines of
prose about keys. The keys are drawn as keys, and an empty booklet has empty
places in it and not four ways of saying so.

**It said it in somebody else's letters.** The booklets were lettered in the
game's own dots and everything else was in whatever Courier the machine had. Those
dots are made into a typeface when the page starts, and it is all in one hand. The
name on the title is drawn, and smoulders at the edge.

**A gale was the rain in another colour.** Leaves now, off that campsite's own
ground, and the flames lean the way the trees do.

**Rain, snow and thunder could be seen and not heard**, and one of the volumes in
Settings had nothing on the end of it. Lightning struck every eight and a half
seconds to the millisecond.

**Turning round moved the body and left the picture alone.** What is bright drags
across the dark now, for a tenth of a second, and the sun and a bright moon flare
through whatever is in front of them.

**A bite dropped nothing** (S19). Crumbs, and chocolate when it snaps.

**Twelve campsites had one floor between them**, and it was a pine wood's: rust
needles with white dots all over them, in the desert, on the beach and on the
salt. Half of every picture is floor. Each file has always said what its ground
is, and nothing but the leaves in a gale had ever read it. There are twelve now,
and a thirteenth for where people have trodden, which had the same dots on it.

And what turned up on the way:

- **The hint about how to walk was never shown to anybody.** Visits are counted
  from one, and it took the first for a second. Once it was shown, it was gone
  before it could be read: the last steps of the walk in counted as theirs.
- **Thirty-nine more sentences written to the team could reach a player**, among
  them "the cosiest the game ever gets", on a beach, and at Loonwater "a real
  input with a real success curve". The check that looks for them had not been
  reading the secrets or the radio, and did not know every way of saying it.
- **The button that closes a page had room in it for a dot and not for a cross**,
  and the ring round it took the end off whatever number was beside it.
- **Most of the thunder was too low to hear.** A sound can be loud by every
  measure and not come out of a telephone.
- **A s'more set down away from the fire was inside the ground.** It was drawn at
  the height of the fire wherever it was, and it went a metre and a half straight
  ahead whatever was there. It goes where they are looking now (`setDownSpot`),
  if that is in reach and clear and dry, and it can be seen leaving the hand.
- **Every bite sent them off for a walk.** A press on the s'more in the hand was
  a press on the ground behind it as well: three mouthfuls took somebody six and
  a half metres into the trees, and each was aimed at a s'more swinging about in
  the hand of somebody walking, so some of them missed. It looked like one test in
  twenty failing on GitHub.
- **And so did everything else they touched.** Picking the torch up off the log
  walked them a metre and a half past it, and the bear box pressed from over by
  the fire was walked at from the front for a place behind it, for ever. Within
  reach it is a hand now and nobody goes anywhere, and from further off it is the
  way over to it.
- **"The sky has gone grey behind the trees" was said on a beach**, on a moor and
  on a field of lava. What `packages/sim` says is said at all twelve campsites, so
  there is nothing in it now that only some of them have, and a test that reads it.
- **By day the sparks were white dots in the sky**, being added to what was behind
  them, which in the dark is the same as covering it. Over the coals, where the
  lens is long, each was a tan square five dots across that could be seen through.
- **`npm run visual:update` did not update them.** Playwright rewrites the pictures
  that fail, and these forgive so much (S26) that a new floor at every campsite
  passed. It rewrites all of them now, as it always said it did.

## Session 23 — Who else is there

Sixty-five kinds of animal are described in the campsites' files, a sentence or
two each, and every one of them was the same black box with two ears and a tail. A
loon was, and a crab, and a seal. They came in on a straight line from forty metres
off, through the trees, and stood on the ground as if there were no lake in it.

**Each has a body now**, made from its own note: the notch in the shore fox's ear,
the ringtail's bands, the avocet's bill. A dozen sanderlings run as one animal,
nine pelicans go by in a line, and a scorpion is a scorpion.

**And each lives somewhere.** The swallows hunt up and down the rails, the lark
sits on the fence wire, and the flying squirrel comes down its own trunk head
first. The loon is on the water, which has it in it upside down and goes in rings
round it. Nothing walks through a tree or into the sea.

Five are still not to be seen. Three are clouds of something and belong with the
other lights and specks (S28). The curlew and the bear are "never seen" in their own
files, and now they are not.

And what turned up on the way:

- **A good fire frightened a moose on the other side of a lake**, whose file calls it
  "completely unbothered by you". What goes on at the fire got to every animal in
  full, however far off it was. The coyote, which stays at forty metres, and the
  pronghorn, a long way out, never came at all while a fire was burning, and there
  is always a fire burning.
- **What keeps its distance came by way of the middle.** The coyote set out from
  twenty-four metres and walked outwards.
- **The small ones sat where nobody could see them.** They knew about trunks and
  stones and not about anything that grows, so a pipit was lost in the heather two
  times in three, and a wren in the ferns nearly as often. They are told how high it
  all is now, and settle in the open.
- **"It has a UV mode. Nobody tells you this."** It had not. The flashlight at
  Lantern Mesa twists one further than the others now, the light goes purple and
  nearly out, and six scorpions that "you would never know" were there light up one
  at a time as it comes to them.
- **Everything that sat down sat in the ground**, or over it. The foxes were in as far
  as the elbow. It took a test that asks where the lowest corner is, because in long
  grass nobody would ever have noticed.
- **The nearest a wren ever got was four dots.** What is small is drawn larger than
  life, and nothing else is.

## Session 24 — Lights that were only in the words

A good deal of what the campsites' files are proudest of is light, and none of it
was there. The simulation had been stepping an aurora for months and nothing drew it.

**The fireflies are out at Cicada Bottoms.** A hundred and ten of them over the
black water, each a little off one shared beat. Left alone they gather until nearly
all of them go at once, hold it for some seconds, and slip. Shine the torch and they
go out, and come back a few at a time. The black water has them in it too. The
midges at Ashfall stand in columns over the vents, and the brine flies at Mirror
Flats are a carpet along the waterline that opens round your feet.

**Something comes to the lantern**, at the campsites that say so and in the numbers
they say: seven moths in the bottoms, one fly at the shore that came in with the
bait, and nothing at all at the two where there is nothing to come.

**And the sky has its rare nights.** The aurora is along the north, and at
Loonwater over the lake as well, so "the lake doubles it" from wherever you stand.
Lightning flickers inside a cloud behind the windmill, eighty kilometres off, and
twelve seconds later there is thunder. There is a bow opposite a low full moon, and
a shower whose meteors all leave one point.

What turned up on the way:

- **There could be an aurora at noon.** Nothing asked when these came, because
  nothing drew them. All four want the dark now, a moonbow wants the right moon, and
  each comes up and goes instead of being there and not.
- **The radio could not hear it.** Two campsites say the static is there before the
  light is, and an empty dial was already as loud as it goes. It swells with the
  curtain now, and leads it by twenty-two seconds.
- **Meteors went round in hoops.** They kept to one bearing, which on a sky is a
  curve. Forty seconds of pictures laid on top of each other showed it at once, and
  no one picture ever would have.
- **A full moon took nine tenths of a shower away.** It was taken off twice.
- **"There are stars underneath you"**, says the pothole at Lantern Mesa, and there
  was a grey disc. Stars were only ever put in lakes.
- **A photograph of an aurora only had to be aimed at the sky.** It has to have the
  aurora in it now.
- **Fifty-two of the fifty-four far-off sounds were a caption and nothing else** (S33,
  and put right in Session 26). The thunder and a loon could be heard.

## Session 25 — What the campsites are for

Each campsite's file marks what it is for, and says it to whoever asks what is
around them. Four of those could not be done.

**You can answer the loon.** At the water's edge at Loonwater, or anywhere for a
while after one of them has called, hold and it is your voice; slide up and it
breaks the way theirs does. Done something like a wail it is usually answered, by
the pair if they are about and from down the lake if they are not, and everything
else goes quiet for it. Done badly it is your own voice back off the island, two and
a half seconds later. Several good ones on a still night by a low fire, and one
comes in to see who that is.

**You can call into the slot, and down the wash.** A press is a clap. Cedar
Switchback sends it back twice, hard off the slot at 0.4 seconds and dull off the far
wall at 1.6. Lantern Mesa sends it back two seconds later and a little changed. It is
the sound itself that comes back, so a stone and the SM-01 do as well.

**You can put a finger in a rock pool.** The shore's file has always said there are
three at low tide, with an anemone in each and a hermit crab in a bottle cap in the
third. There was rippled sand. There is a shelf of black rock now with three holes in
it, on the nights when the tide is out. Get down beside one, press the water, and
whatever is touched shuts on the finger. Put a torch on them and they all do.

**You can get into the hot tub.** "Pull the plug, let it drain and refill, wait. Sit in
it in the cold with steam coming off the water and the fire ten feet away." It is
fed at 41 degrees and it cools, so some nights it is right when you get there and some
nights it is too hot to get into and wants new water or a few minutes. A hand finds out
which. Then it is over the side and down, with the fire in front of you, your knees
under the water and the bent pine overhead, and `C` lies back under that. The pine is
bowed almost flat at last, as its note says it is.

**You can hang the moth sheet.** There was no sheet at Pine Hollow, nor a line to hang it
on. There is a cord between two poles now, with a pale sheet folded over one end of it.
Hang it, stand your torch on the stump behind it, and give it a few minutes. They come
one at a time and nobody is told what they are called: something small and brown, a
grey one with a dagger on each wing, one the colour of bark until it opens, one as big as
a palm, a lacewing, and on some nights one as wide as a hand with an eye on every wing. A
beetle in a striped coat hits the sheet like a thrown acorn. Put your nose to it and
hold a finger to one of them, and each makes something else of that. Take the light away
and they go, and the beetle stays where it is.

**You can throw shadows.** Lantern Mesa's file calls it the reason to come: forty feet of
bare rock, and a hand that is a two-storey animal on it. After dark, with some flame on the
fire, put a hand up. You sit down with your back to it, your eyes get used to that, the
light goes right out over the rock, and there is your own hand lying across it. Press, and
it is a coyote, and then a hare, and then with both hands an eagle. Hold, and its mouth
opens, its ears go back, its wings beat. Lift it and it goes away towards the butte. Let
the coyote sing and then stop, and one takes it up several ridges over, and then there are
six, and then in the middle of a note there are none. Fly the eagle, and something small
drums its feet in the brush and the cricket stops.

**You can read the register at Meltwater Cirque, and write in it.** The cache under the
capstone had a sentence about a book, and no book. Take it out, and you are on the flat
stone with the headwall in front of you and seventeen pages in your lap that go back to
1957. The handwriting changes from one to the next. Somebody called E.V. has been drawing
the same mountain in it since 1964 and gets a little better at it every time, and there is
a page from 1979 whose e and whose seven you may know. The last page is a clean one. Put the
pencil to it and the day and the sky go down in your own hand, and what you draw under them
is there the next time you come, and by then somebody has been since, and has something to
say about it.

**You can put your ear to the wall at Foxglove Fells.** The brief says that every course of
it makes a note of its own, and that people find the one gap that whistles and come back to
it. Walk up to the side of the fold and lean on it, and there is a wall a hand's breadth from
your face, with moss in it and wool that the sheep have left. Go along it with the arrows or
by pulling the stones along, and the notes go up and down with how wide the gaps are. Put a
finger over one and it goes up, and stops. Do that to the one that whistles, and out on the
moor a curlew answers, and then another a long way behind it.

**You can whistle on a blade of grass at Sweetgrass Coulee.** The brief says that it takes
several tries to get a note, and that once you can, you can do it every time, forever. Out in
the grass, or on the log by the fire, pick a broad one and it is up between your two thumbs.
Blow on it and it flaps. Pull it tighter and it hisses. Somewhere in between it speaks, and it
is so loud that the first two times you let it slip. By the sixth try anybody has it, and has it
from then on, at any fire there is grass by. A long way off a cow has something to say about
that. And in the small hours, for somebody who keeps at it, there are two eyes out past the
firelight, because what it sounds like is something small being eaten.

**You can walk a rail at Copperline Halt, and there is somewhere to walk it to.** The file says
that the line goes four hundred metres in either direction and that the far end is worth
reaching. There were fifty metres of it and then a fence. All of it is there now, with the light
running along the top of both rails and weeds coming up between the sleepers. Step up on one and
your arms go out. Go on, lean when you start to go over, stop when that is not enough, and every
thirty-nine feet a joint clanks under you and tries to have you off. When it does you are told
how far that was, in rails, the once, and nobody writes it down. Out one way is the gantry, that
you could see from the fire, with both its arms down and one note in it that the wind finds and
loses again. The other way the rails stop, and somebody has stood a kitchen chair there, facing
on out. You can sit in it. From either of them the fire is one orange dot, and there is a button
that walks you home.

What turned up on the way:

- **Once the fire had burned down nobody was told how to do anything.** It has three
  things to say and they came before what was in anybody's hands, so for most of an
  evening the line at the bottom said "The fire has burned down to coals" to somebody
  whose float had just gone under. What they are doing comes first now, and that line is
  gone, because the world says the same thing as it happens.
- **One press in twenty never got there.** Every thing at every campsite was pressed
  from eight places, 5,562 walks in all, and 267 ended with somebody's nose against a
  rock or the end of the log and their feet still going. The way is worked out before
  they set off now, and all of them arrive.
- **Something was shut up inside a cedar** on eleven visits in forty.
- **Sitting in the tub was one draw call over the budget.** The litter, the steam and
  the radio were each several and are one or two now, at every campsite.

- **"The night it comes close" could be found by anybody who sat there** on any night
  with any animal about. It wants a loon that has been called in now.
- **The buttons moved under the thumb on a phone**, 68 pixels up as the line about the
  echo came and 44 down again as another went. The test that does it with a finger
  missed the button, which is how it was found. It was then put right only where there
  is somewhere to call from, and the same test at the tub reached for "Get out" as a
  line faded and opened the Passport. It is put right everywhere now.
- **"Twenty metres off the rock, black and white and enormous"** was six pixels. It
  comes in to three metres, and the words say so.
- **Every animal's voice is a sum done on its name.** The black bear trills and the
  loon chittered. The loon has its own voice when it answers; the rest are in S33.
- **The arrow keys looked the wrong way.** Right turned you left, while a drag and the
  keys that step sideways went the right way. The tests had it written in them backwards
  as well. They go by where it leaves you now: turning right brings up what stepping right
  goes towards.
- **A tap on a phone could put a hand up and straight down again**, because the button
  that came up under the finger got the end of the same tap.
- **Nine things you could look at said nothing to anybody on a first visit.** Each wanted
  something else to be true as well: a second visit, an animal about, the radio on, or
  twenty-five seconds of having kept still. Nothing said so, and one of them is the initials
  under the table at Pine Hollow, which is where everybody starts. A look is all it takes now.
- **On a phone, with the text up, buttons went where nobody could press them.** With high
  contrast on "Settings" was mostly off the edge, and without it the torch went up under
  the corners for as long as anything was being said. It is the words that give way now.
- **What was in your hands was lit by where the torch was.** Three lamps are shared by
  everything held, and they never left it.
- **A find was told all at once**, up to 222 letters of it, and gone in eleven seconds. It is
  a line at a time now, like everything else.
- **A drag that began in the sky did nothing.** The row the corners are in went right across
  the picture and took it.
- **The top of the fold's wall was in the air.** Where the wall dipped, the row of stones along
  the top of it did not, and there was a hand's breadth of moor to be seen underneath. It was
  built out of panels that each had a height of their own, and painted as bricks. It follows
  the ground in one line now, and so do the wall at the gate and the one round the shelter at
  Meltwater, and all three are painted as stone that somebody laid.
- **The sheep had nowhere to stand.** At one campsite in three there was bracken up to 69 cm
  high right across the way into the fold. It is trodden now, by the sheep.
- **No animal ever blinked.** Two green dots that never went out were two green dots.
- **One blue in the palette had a word in the middle of it**, and had been put right further
  down the file since the first icons. Every colour is looked at as the palette loads now.
- **A mouse that had just clicked one button could not hold the next.** The first one losing the
  focus to the second was taken for the window losing it, which lets go of everything that is
  held: calling out, winding in, a finger on the water, all of them. A finger never saw it. The
  test that does it with a mouse is how it was found.
- **`W` did nothing for anybody who was sitting down**, under a line that said it walks. Setting
  off gets you up now, from the log, from lying back, and from the chair.
- **On some visits nobody could get up on to the platform at Copperline.** It was a centimetre
  higher than a step, so they walked into the side of it and stood there. Somebody who is sent
  somewhere takes a slightly higher step now.
- **Every patch of sticks in the woods was drawn twice by day**, for shadows thinner than one dot
  of the map they are drawn on. That is three to five draws fewer at every campsite.
- **The fire you left could be forgotten.** Whatever the service sent back took the place
  of all that a campsite remembers, and the service is never told about the coals in the
  pit or how well the animals know you. Anybody who switched to something else and did not
  come back that night found a pit that nobody had used.

## Session 26 — The rest of the list

**Wet ground is still the ground.** In the rain at night the half of the floor that
is on the moon's side was one flat grey sheet, and by day the sun did the same in
white. It was one lamp coming back off every dot of the ground by as much, and there
was more of that than there was of the ground. What shines now is what stands up out
of it: the ridges of the salt at Mirror Flats, the crests of the sand at Longlight, the
tops of the leaves, whole boards at Cicada Bottoms; and what is down between them stays
dark. The dry floor, the snow and the colour of the ground are what they were. `night`
measures it under the moon at Pine Hollow: the lightest tenth of the floor was 1.4
times the darkest in the rain and is 3.9 times now, where in the dry it is 3.3.

**A tap is as long as the finger was down.** It was timed by when the page got round
to hearing about it. On anything slow, a picture can take longer than anybody's tap, so
a quick press now and then counted as holding still, which does nothing. It goes by the
time the press carries with it now, and so do a stone's flick and the shake that blows
a marshmallow out. Found because a browser test missed the torch while the machine was
busy with something else; there is one now that keeps the page busy on purpose.

**And a key has been pressed however soon it was let go of.** One that went down and up
between two pictures was gone by the time anything moved: `S` to give up on a long walk
did nothing, and neither did `W` to get up. It counts for one step at the least now.

**And a press is on what was under it.** A browser says first that a finger came up and
then that it was a click, and there can be a picture or two in between. The first had them
walking, and the click was aimed from wherever they had got to by then, so pressing
something as thin as the torch now and then pressed the log, and when it did not they had
taken a quarter of a step towards what was already within reach. This was the rest of what
that browser test had found. A click is where the press was, from where it was made, and
nobody sets off until whatever they pressed has heard about it.

**What is said to be heard can be heard** (S33). Every campsite's file has four or five
things in it that are a long way off, with a sentence about each, and fifty-two of the
fifty-four were that sentence in square brackets over the same quiet as before. Now the
foghorn is two notes, low, and not from where the light is. The dogs at Cicada Bottoms start,
and are called in. The windmill clanks once round and stops. Each comes from where its file
says it does, and four of them can be seen as well: the light that goes over Lantern Mesa half
a minute ahead of its own noise, the truck at Mirror Flats with its lamps in the brine, the gate
at Foxglove, and the wheel. Three are a line of wind, which is heard coming, and seen to go over
the steam and the water on its way, before it gets there.

**And the night round them is that campsite's.** There was one low noise for all the wind, one
for all the water and one field cricket, more or less of each. A creek is a great many bubbles
now, and is where the creek is; the sea breathes; a lake laps, and never quite in time. Cicada
Bottoms is louder than the fire, as it says of itself, and at Mirror Flats after dark there is
the wind and nothing else. At Lantern Mesa there is one cricket forty metres off, and one that
answers it from two hundred.

**The animals have voices of their own.** Each had been a sum done on its name, so the black
bear trilled like a bird. Forty-three of them say what their own notes say they say. The others
are silent in theirs, and are heard getting about in the leaves or not at all, and nobody is told
that they have heard one when there was nothing of it to hear.

**And so have the floors.** It was the floor of a wood everywhere, and too quiet to have been
heard in any of them. Boards, sand, salt, moss, ballast and snow are different to walk on, and it
goes by what is under each foot: the platform at Copperline is boards in the middle of all that
gravel.

**The reference pictures notice** (S26). They are what says that the picture has not changed,
and a new floor at every campsite had gone through them. The game goes by the clock on the wall,
so it was never the same evening twice, and what was forgiven had to be wide enough for the flame,
the weather and whoever came to the lantern. Now the clock is held while they are taken and let go
a picture at a time, and two runs of the whole ritual are the same to the dot. So one step of
colour in one dot of a hundred is enough to fail, where it was a quarter of the way from black to
white in six to twelve. There are twelve more, too: every campsite at noon, since it is dark in all
of the sixteen. Three small faults were put in on purpose to see. A trodden floor 6 % darker, a
bear box 30 cm further off and a light 2 % brighter are each caught, and another sentence in the
box at the bottom is let through, as it should be.

**Somebody else at the fire is somebody** (S31). They were the last of the boxes: one for both
legs, one for the body, one for both arms and one for the head. Each stood where their feet
were said to be, so whoever had sat down was standing in the middle of the log. They are
people now, with a face, hands and a coat of their own, and the same ones every time, because
who they are is worked out from the number of their account. They come down the trail with a
rucksack and a light, sit on the log or lie against it, go down on one knee with the stick in
their hand, eat, wave, clap, lift a camera, sit in the tub, crouch at a rock pool, and get up
before they go. Three of them are seven more draws and three thousand more triangles on the
middle setting.

**There is another s'more after the first.** The second was roasted, built, carried over
and frozen like the one before it, and then the door opened on nothing, and that was the rest
of the night: at the machine, with nothing to lift out of it and no way to begin again. It had
been so since the end of August. The machine made one if they had never had one, and by then
they had. What is on the tray and what is in the hand are two things now, and `acceptance`
makes two in an evening and takes both of them out.

**And the machine can be heard being worked.** The latch, the lever, the switch, the door and
both beeps were each made, tested and drawn as a picture of a sound, and not one of them had
ever been played. A hand is on it between two steps of the simulation, and each step began by
clearing what had happened since the last. So for as long as there has been a lever, pulling it
was silent. Two of them turned out to want a sound of their own once they were heard next to the
rest: the lever had the switch's, and the door made the noise of opening when it shut. And the
switch was too small to be heard next to a bed of embers.

**At a shared fire everybody has an evening of their own** (S31). There is one stick there, one
stump and one machine, so one s'more is made at a time, and whoever was making it, it was
everybody's. A friend picked up the stick, and you were down on your knees over the coals as
well, with nothing you pressed doing anything. They put the last cracker on, and your view swung
round to the machine with their s'more in your hand. They took it off the tray and it was in
yours too, and once one of you had eaten nobody else could begin. If they went home half-way,
everybody who was left knelt there for good. How far along the one being made is and what *you*
are in the middle of are two things now. Whoever is making one keeps the stick until theirs is
off the tray, or hands it on; everybody else is on their own feet, is told whose it is and is
told when the stick is free. What somebody goes home from is nobody's: the stick is there to be
taken, the pieces lie where they were put, and one left in the machine is for whoever puts a hand
to it.

**High cloud is high cloud.** It is the second most common weather at most of the campsites, and it
was drawn as a clear sky with two or three small clouds in it. The contact sheet takes a picture of
each weather and measures how far apart they are, and it had let that pass, because there happened
to be a plate of words in the one and not in the other. It is long streaks of ice now, combed one
way by the wind up there, and it is still lit when the sun has gone down for everybody under it. The
sheet looks up for its weather, since that is where weather is. And its hours of the day are far
enough apart again: the nearest two are 4.5 steps, and they want 4.

**There is a lighthouse at Longlight Shore** (S31). The campsite is named for it, and its file says
of it that it reaches you before the fire does, and that for a second it is the only thing in the
world. It was a dot that got brighter and dimmer. The tower was one dot wide, with its foot in the
sea behind its own cliff, and its lamp shone through forty metres of rock. In fog, where the file
wants a glowing cone, it went out. It stands on the edge of the headland now, white, with a dark
top. A beam goes out from it into the salt in the air, blazes as it comes round, and goes behind the
hill; fog has the cone in it; the sea has the light on it; and once in nine seconds it is on the
camp, on the trunks and the grass and the front of the machine, with a shadow behind each. For
somebody who has asked for less motion it is a lamp that stays lit.

Looking at it brought up what was round it:

- **The hills were painted in streaks**, straight down: a fifth of the land at Longlight, and some at
  Cedar Switchback and Lantern Mesa. The headland has bays, buttresses and tilted layers of rock now,
  and comes down to its end in two steps.
- **Sand was a pale rectangle** against the big log, and so were the dunes at Ashfall Barrens. They had
  been painted in a colour of their own that did not change with the hour. What is floor is the floor
  now. The dunes are three long ridges with the wind's ripples on them, easy up one side and steep down
  the other.
- **And nobody stood on the dune they could see.** They stood on three smaller humps inside it, and
  between those they were in it up to the waist. What is drawn is what is walked on.
- **Granite was in dots as wide as a hand**, with cracks across it like stitching. So was every large
  stone. A dot is about as big as one of the ground's now, and a crack is a line.

**The ground remembers who walked on it** (S32). Its file says of the ash at Ashfall Barrens that
every footprint stays perfect, and of the sand at Longlight Shore that firelight makes a crater of
each, and two campsites have reading them down as something to do there. There was not one,
anywhere. Everybody who walks on ash, sand, salt, dust, snow or the mud at the edge of water leaves
theirs now: you, all the way back down the trail you came by, and your friends, and every animal
that goes on its feet, each with its own. And some had been before you. A hare went over the ash in
a dead straight line. There are stitches along the wet sand where the sanderlings ran, and three
birds that walked out into the brine and did not walk back. Something in the red dust hops, and
drags its tail. At Cedar Switchback there is one print of a bear that nobody will ever see, with
water in it. On most nights somebody else's boots have been to the tub, and gone away again.

They are not things laid on the ground. The ground leans where it was trodden, so it is the fire
that shows them, and the torch, and the sun when it is low. Rain has them in a few minutes, and
wind takes the ones in sand and dust. In salt, in the black crust at Lantern Mesa and in old snow
your own are still there when you come back.

**Water goes on getting deeper** (S32). It was up to your knees for as far as it went, and a
campsite goes on for thirty metres into the lake, so that was how far out you could stand. And the
mirror at Mirror Flats was up to your knees as well, where its file says nowhere deeper than your
ankle. A lake, a river, a tarn and the sea go down now, and you stop where it is at the top of your
legs.

**And the sun is on it.** The sky was in the water, and the sun and the moon were not in that sky. So
at the one hour everybody goes down to the sea for, it was grey under a white sun. There is a road of
light on it now, from under the sun to your feet: a short one when it is calm, a long broken one in
a wind, and none with cloud in front of it. The moon has one too.

What that brought up:

- **The snow that is left at Meltwater Cirque was grey rags**, in a colour of its own that did not
  change with the hour. It is floor as well now, and it sounds like snow to walk on.
- **The birds at Longlight Shore ran along the top of the beach.** Whatever lives at the edge of the
  water was put on the bank, and at the sea the waves are three metres further down than that. Once
  there were prints, it could be seen: a dashed line across dry sand, every print in it full of sky.
  They run along the waves now, a print fills where the sand is wet, and the avocets' go down into
  the brine.
- **On a phone, the button for touching a moth was over the moth.** The small buttons were in one
  row, and the third of a row comes to the exact middle of an upright picture, which is where
  whatever somebody has leant in to look at is. They go two to a row there now.
- **And the buttons there still moved.** Every line that came put them up, and six seconds after
  it had gone they came down by themselves. The test that takes the torch back from the moth sheet
  pressed just then about one time in two, and the press went into the picture behind and walked
  off with them. There is always room for the longest line now, so none of them moves anything. The
  pad and the buttons are in one row over it, which has both of them lower than they were.

**What there is to find is where its file says it is** (S37, all twenty-eight). "Crouch and
look up: the underside is a hundred summers of initials", it says at Pine Hollow. What was there was
a board lying out on the needles, at a place drawn by lot, and no table. There is one now, and
somebody can get down under it and read what is cut into the boards, with one pair of initials in it
five times and then once alone. The stone in the creek that wobbles has a tin beneath it that opens.
At Longlight Shore the glass float in the weed has a name painted on it and a day that has not come
yet, and the boot heel between two planks has a folded permit under it for a campsite a long way
off. At Mirror Flats there are years burned into the underside of the table, a mark on the measuring
pole higher than anybody living has seen the water, and a photograph behind the sign.

Then thirteen more, at eight other campsites. A sixth cairn points at a word scratched in the rock,
upside down, and a brass disk has a second height on it that somebody disagreed with. There are
drawings by a child in a tobacco tin under the stone the buffalo wore smooth, and a photograph of two
people and a huge fish at the bottom of a coffee can. The sunken boat has its name on its stern. The
bench by the hot tub has years of CLEAN and ALGAE pencilled under it, and there is one more stake
after the last. The stone over the gap in the wall has a year on it and the same two pairs of
initials twice. Under the peat nobody came back for is a spade that is still sharp. The box on the
trail has a book in it, the platform has a brass button that was not there before, the portage sign
has an older one behind it, and the arrow that is missing from the trail sign is up a tree on the
wrong side of the camp. What lies on something lies on it at every campsite, and everything that is
to be read was looked at on a phone both ways and on a laptop, at night, by torch, in the rain and
at noon.

**And the hut at Copperline can be walked into.** It was a brick front with a black door painted
on it, for "a completely different, tight, brick-and-plaster room the moment you step inside". It has
plaster that has come off in two places, a floor of bricks, a hearth with somebody's last fire in it, a
bench, and over that a shelf with a tin of tea, a candle, half a paperback and a notebook of shifts
that stops in the middle of a sentence. It is dry in there and it does not snow. The fire and the
night go dull in the doorway and footsteps close in, and when it rains the iron overhead is all there
is to hear. Nobody can get at the shelf through the back wall, and somebody who taps on it from outside
is taken round by the door.

**And somebody can stand inside the hollow cedar**, "dry in any weather". It was soot painted on a
trunk, and the maple that is kept in it was lying out in the rain and was called oak. There is a hole
burned into the foot of the northern one of the two, taller than anybody and black round the edge. In
there it is charcoal from the floor up, and the fire can be seen through the opening. Two stacks of
split maple lie with their ends to whoever comes in, each one fewer when something is taken from it,
and across the back is a shelf with eleven candle stubs in a row under the smoke of all of them. Six
of the finds had a title that is somebody, or what is the matter with it, so there was a button that
said "Look closely at whoever keeps the tub". Each has a name of its own for that now.

**And four more that wanted only the thing they are in.** From two slabs at the edge of the tarn at
Meltwater Cirque there is a pack frame to be seen, upright on the bed with its foot among five stones. The
band of quartz at Loonwater Narrows goes on under the lake, and five stones stand on it out there that
somebody piled up, and a sixth on every evening after they were found. Both waver until they have been
looked at for a while. The board on the piling at Cicada Bottoms had stood in the mud and read nothing. It
stands in the water now and reads a little different every night, and whoever looks at it has their eyes go
up it from there, to a dark line three metres up that is on every trunk as well. Three of the boards on the
platform are newer than the rest, as it says, and one always creaks. At Ashfall Barrens the raven has a
shelf in the bent pine, over anybody's head, and somebody who wants to see what is on it gets up on the
bench by the tub: wire, foil, a bottle cap, a small brass screw, and a marshmallow that somebody has
browned. The pine used to stand about five metres from the tub, wherever there was room for it, and bow
towards the fire. It leans over the tub at all of them now, and the raven watches from the bare top of it,
where it used to sit in the needles.

With those two in another place, the browser test that looks for footprints at Ashfall had them walk into the
warm stream, which was where there was most room, and took dry stalks in the wind for more of them. It keeps
to dry ground now, and looks at the floor without what grows on it. Where there are no footprints it still fails.

**And the windmill can be climbed.** It was painted on the skyline at Sweetgrass Coulee, and in the clearing
there was its trough. It stands to the west of the fire now, where the sun goes down: four legs and a great
many thin bars, a wheel that goes round as fast as the wind has it, and a rod that goes up and down and is
connected to nothing. The heat lightning is behind it. "Climb the ladder far enough and there is a maker's
plate bolted to the tower", it says, so they do, a rung at a time and hand over hand, with their boots on the
iron, and a friend can be seen doing it. The plate lifts, and behind it are five names, with a sixth under
them in a different hand. Nothing tall is ever between it and the fire, and the fence does not go through it.

That is the last of them, so nothing is put down by lot any more, and the four plain shapes are gone. And
hands that are busy are not free: a blade of grass to blow on was offered to somebody half way up a ladder,
and to anybody who was down at one of the others.

**What is only ever found once is not offered again.** It was, every evening after, and no amount of
looking came to anything. What is there the next evening is what came of it: the tin shut on the
picnic table, the photograph back behind its sign, the disk polished, the boat's name clean, the
arrow nailed up again with four odd screws, and a loon's feather on the quartz with a small stone on
it.

Nothing is said about them that can be seen. Going on looking brings it nearer and opens it, and that
is the whole of the hint; when it has all been seen the campsite says its one sentence. It is as large
as what is free of the page, whatever shape the page is, so that what is written on it can be read on
a phone.

**And the firewood is where it is said to be kept** (S39). Whoever picks up a piece is told where it came
from, and there are thirty-nine such sentences: split rounds by the bear box, sleeper offcuts stacked square
by somebody methodical, one broken pallet slat with the nail holes and all. What there was to see, but for
the maple in the cedar, was one dark brown log strewn about wherever the lot had put it. Kindling was the
spokes of a wheel round a flat brown lid, and the one pallet slat was six logs. Now each is what its sentence
says, as many of them as it says, in the place that it says. There is a stack under a tarp by the tub at
Ashfall Barrens, and a slate on two stones with birch under it at Foxglove Fells. At Cicada Bottoms the water
oak is up out of the mud on two bricks, and the fat lighter is on end in a coffee can. Two old fence posts lie
along the foot of the fence at Sweetgrass Coulee with the staples still in them, and the poplar at Loonwater
Narrows has the marks of teeth in it. What came down off a tree is under one of that kind, and what was washed
up is at the edge of the water. The pile by the fire is that campsite's own wood as well. The last piece that
was put down is the first to be taken, and none of the others moves.

**And eleven of the things that are told happen first** (S38, eleven of eighteen). Somebody who sat still for long
enough was told that a lantern had gone by on the loop road, or that the light across the water was out, and had
the same picture in front of them as before. Now the same two minutes are what has it begin. A lantern comes round
behind the trees at Pine Hollow and does not stop, and nothing sings until it has gone. The light on the point at
Longlight Shore misses four turns, and the beach is as dark as the sentence about it says. There is a window alight
near the top of the butte at Lantern Mesa, until somebody has seen it and for half a minute after that. There is a
fire on the island at Loonwater Narrows that burns down, and another far out on Mirror Flats that burns as theirs
does. A torch on the small light on the ridge at Meltwater Cirque stops it, and it goes on when the torch is off. The
porch across the slough at Cicada Bottoms goes dark when somebody is looking at it, and not before. Then they are
told what it was, if they saw it. Somebody who had their back to it is told which way to look, once. And where the
light stuttered there is a card between two planks the next time, in capitals: OUTAGE LOGGED, 40 SEC, NO CAUSE FOUND.

Those are lights a long way off, and the other four are not. All three vents at Ashfall Barrens stop at once. What is
in the air goes on up with nothing after it, and for a minute and a half the fire can be heard from over there. There
is a small new one beside the tub on every evening after. A lantern is burning on the post at Copperline Halt, hung
up behind somebody's back, and it stays. The middle snowfield at Meltwater Cirque lets go and comes down the gully in
front of anybody who looks up, and a second later there are eleven seconds of it to hear. Nothing reaches the bowl.
The snow is another shape from then on, with a fan of grey stones under it. And a whole storm comes up behind the
windmill at Sweetgrass Coulee, lit from inside, and goes by to the north in four minutes. What it sends over lays the
grass flat, the furthest off first, and has the wire hum a fourth higher. Then it is dead still, and the crickets
start again.

**And three of the eighteen are there to be looked at** (S38, fourteen of eighteen). Whoever came back to Lantern Mesa
was told sooner or later that there were stars underneath them, in the rain as well, or with the pothole dry. It is a
hole in the red rock now that somebody can kneel over, and the Milky Way lies in it. When they have looked down into it
for a while something falls, and goes by under their hands. With cloud over it, or wind, or no water, there is only a
hole in the rock. And at Pine Hollow the squirrel comes out of a split in the leaning snag, has a look round, goes down
the outside of it head first and off to its own tree, and in time it goes home again. What it has in there can be looked
at: cones, a bottle cap and the foil corner of a bag of marshmallows, and from the second evening on the end of a bar of
chocolate that somebody remembers.

At Longlight Shore it was said that the fox had left something on the log. There was a fox and there was a log. Now one
that has sat there on a calm evening before gets up, goes along the wrack with its nose down and comes back with a spoon.
It carries that up the sand and on to the log, puts it down, and sits by it and looks at whoever is there. It can be
heard to be put down, for somebody who was looking the other way. It lies there on every evening after, and in time there
is a bottle cap by it, and a key. Somebody who gets up half-way through has frightened it, and it takes it with it.

**And the campsite that they come back to is the one that they left.** At Pine Hollow and at Cedar Switchback about half
the wood stood somewhere else each time, and the leaning snag among it at one camp in three. At Foxglove Fells the cairn
could be nineteen metres from where it had been. How wide a creek is goes by the evening, and everything was put clear of
how wide that was: one tree more or less in the water, and every tree after it was another. It all goes by the creek at
its fullest now. The stepping stones and the bridge stay where they are, and the water comes up to them or goes down.

**And the evening is another one.** Every evening at a campsite went the way the one before it had gone. The same animals
came at the same second after the page was opened, the fog came down when it had come down the last time, and the wind
always blew from the same side. Chance went by the campsite alone and not by which evening it was there. Out of 289
animals that came on a later visit 253 were within a second of the first one, and so were 148 of 192 turns of the
weather. It is one in three hundred now, and two in a hundred and ninety. The fox is the same fox, and the machine has
the same tricks. What they do tonight is not known.

**And in a fog there is nothing but fog** (S40). At Foxglove Fells it "closes to six metres and the fold becomes the
entire world", and eight more campsites have it too. There were stars in it. Clouds went by overhead with all their
edges, the far wood stood up dark against a sky that was paler than it was, and the cairn, which is built to be seen in
fog, was plain to see from eleven metres away. The fire was a few bright dots in the middle and lit none of it. Now what
is further off than that has gone, and so has the sky. The fire is a warm room with the rest of the night outside it, and
from twelve metres it is a light and no more. Whoever stands in front of it is a dark shape with a glow all round. A
torch is "a solid cone that ends", and can be swept about inside the fold. At Longlight Shore the light on the point has
no lamp and no beam any more, only a part of the fog that is brighter than the rest and comes round every nine seconds.
It goes by in banks when there is a wind, and comes as near as the file says on a bad night, and not as near on a good
one.

**And in that fog the cairn is not there** (S38, fifteen of eighteen). "You walk up to the rise in thick fog and the
waymark cairn is not on it. Ten metres further on, it is." That was told to whoever had been here for long enough on a
second visit, by the fire and on a clear night as well, with the cairn where it always is. Now somebody who walks up there
in a fog that is thick enough comes to a gap in the heather with nothing in it, and ten metres further on there it is, and
then they are told what that was. Nobody ever sees it go or come back. Nothing says that there is anything going on, no tree
or stone has been moved to make room for it, and it is where it belongs again before anybody can see that far.

**And the radio can be tuned.** It was the last page with words all over it: seven buttons with one on each, how it is
worked, and who was coming in, with the whole campsite dark behind it and anything that was said meanwhile underneath. And
it did not work. On AM one press of *fine* was 170 kilohertz, where a station is twelve from side to side, and on shortwave
it was the whole band. Seven of the fifty-four stations did not come in with the dial exactly on them. The set itself was a
brown brick and a row of dots, because most of it was down in the log. It is a small dark radio now, on the log with its
front to the fire and a light in its scale. Put a hand on it and its own face is along the bottom of the picture, with the
evening going on above: a scale with numbers on it, two knobs, a key for each band and one for off. One step of it goes past
nobody, on any band, and let go of it close to somebody and they come in by themselves. Look about and the hand stays on it,
tap anywhere else and it does not, and either way it plays on.

**And what is told of it is on it** (S38, all eighteen). The radio can be taken along now, and put down where somebody
likes. "Reception is a place you walk to rather than a thing you tune for", it says at Cedar Switchback, and it had been on
the log. By the fire there is nobody at the top of the dial. Out on the bridge there are four notes of a music box, with the
creek behind them, and on the way back they go again. At Foxglove Fells there is a dance band for as long as there is a fog,
on a record that is not quite round, and when that has run out somebody in the room scrapes a chair back and says four
words. And at Copperline Halt "the radio somebody left on is still going", which it was not, because there was none. It is in
the hut over the fireplace with its dial lit, and has a slow trio on. The station that hums has the same trio in it four
seconds late, and when the one in the hut is switched off, that one goes on. All of this is written down and then played, by
a piano, a bass, brushes, saxophones, a trumpet with a mute in it, and whoever comes upon it in the middle of a tune is in the
middle of that tune.

**And everybody else on it is who their note says they are** (S41). There are fifty-four stations, each with a note of what it
plays, and four of them played that. The other fifty were one of six recipes, and whoever talked on one of them only made the
noise of it. Somebody at Pine Hollow is "still selling a canoe" now, and can be heard to. At Loonwater Narrows there is a
programme, at night and for very few people, about a man who gave names to lakes. The beacon at Meltwater Cirque is three
letters in Morse, and they can be read. At Longlight Shore the sea is read out for eight minutes and then again, and further
up a woman has figures for somebody who is not them. Some of it is only there when the wind drops, or after midnight, or as
long as there is an aurora, and there is twice as much of all of it out on the point at Loonwater. None of it was recorded.
Each word is written down by its sounds, and comes out of a mouth that is worked out. Each record is a way of playing, with
a tune on it that nobody wrote. Nobody has listened to any of it either (S7).

**And what is brought back is in the Passport** (S38, the last of it). Under the heel of a boot at Longlight Shore there is a
permit for Foxglove Fells, and the file has it "turn up pressed in the Passport with sand still in the fold". Nothing did. It
is between the pages now, creased in four and stamped, with the sand in the crease. So is the station that is only there in
fog, with where it is on the dial in their own hand and a sprig of heather under a slip of paper. Each is there from the
moment that it is found, and until then nothing in the book says that there could be anything.

**And what comes back is an echo.** At Cedar Switchback, Lantern Mesa and Meltwater Cirque the fire came back out of the
rock ten decibels louder than it was. All evening there was a roar from no side in particular, and everything that anybody
did was under it. It is a fire in a gorge now, with the gorge behind it, and what somebody makes there can be heard to come
back. A clap at the slot is said twice, "a hard one and then a dull one". It had been said that it was before as well, in so
many words, and nobody could have heard it. At Meltwater Cirque the file has the stones come back off the headwall "as a
descending chirp", and people doing that for ten minutes. A stone that is skipped there goes down a note each time it
touches, and a second and a half later so does the wall. And a creek is as loud as it is high: at Cedar Switchback that
"drives the entire audio bed", and it had been the same every evening.

**And each machine freezes over in a way of its own** (S34). A run is most of a minute with nothing to do but watch it, at
every s'more, and it was the same minute at all twelve campsites: white specks, all of them there after nine seconds of
fifty, and on the window behind the glass, which is smoked. Each campsite's file has a sentence about it, and the machine
does what that says now. At Sweetgrass Coulee the frost is a faint gold, because of the dust in it. At Longlight Shore it is
an oval, because it loses at the corners. At Lantern Mesa it is gone before the s'more is done. At Cedar Switchback it runs
down the door as water, and at Cicada Bottoms it comes off in sheets as the door swings open, and the deck steams. At
Meltwater Cirque there is some before anybody has pressed anything. Until the door opens there is something new to see every
few seconds, and somebody who is having the picture read to them is told of it. What comes out is what it always was.

**And what is told of each machine can be seen on it** (S42). It was one cabinet, set down twelve times on the bare ground
with a ruled line round the foot of it, and nobody who had been told about the moss could find any. Now it goes up the north side of the
one at Cedar Switchback. The one at Pine Hollow stands on a pad that somebody wrote 1968 in before it had set, and at Foxglove Fells
there is a slate under each foot. At Cicada Bottoms there is a stain on the boards in the shape of the machine, and the
puddle has the trees in it. The one at Loonwater Narrows is bolted to the granite, and the lichen has come as far as the plate. At Copperline Halt
it is on two sleepers, and there is a spare fuse wired to the handle. At Lantern Mesa the top of it is nearly white, and the side that is
in the shade is the paint it left the works in. At Sweetgrass Coulee the dust is in all of it, and inside its panel somebody keeps
a tally, with a stroke more on it for each s'more that whoever is playing has had out of that one. Where nobody has put anything under
it, what blows about there has blown up against it. And the sun and the rust have got as far with each of them as there
is sun and damp where it stands.

**With less to move, nobody is swung about** (S31). Somebody who had asked for that was spared
the bob of the walk and the shake, which are the small part of it. They were still carried in
along the trail, down to the coals, over to the stump, over to the machine and half way round
with what came out of it: nine metres and 330 degrees between the coals and the first bite, all
of it done to them. They blink now. Their eyes close where they are and open where they were
going, once for each step of it, and three times on the way in from the trail. A walk of their
own is a walk, and a look round is a look round. `access` looks at every picture from the trail to
the first bite, and in the tub at Ashfall Barrens, and wherever the camera has gone from one to
the next by itself both of them are black.

**There is far less to read** (S36). Up to four boxes of words were up at once, over the thing they
were about: how to do it, how it was going, what had been heard and what had come of it. With a
marshmallow on the stick they were a quarter of a phone. And 530 lines could come up, more than
half of them over seventy letters and one of 320, because they were the campsites' own notes:
written for whoever has to draw the place, they describe it, and whoever is standing there can see
it.

Now one is up at a time, and it is two short rows. What there is to see is not said, except to
somebody who is having the picture read to them, and they are told all of it. What to press is a
key or a gesture and a word for what comes of it, and each of those is had once, ever. Each
campsite has lines of its own for whoever is there, 428 of them, and the longest is 62 letters:
*The middle one wobbles. It is always thirty-one. The door does not lock.* It waits for a quiet
moment to say one of them, and never says the same one twice. The title is two names. Asking what
is around you is a list with an arrow and a number of paces to each, and no longer a page of two
hundred words. What somebody is carrying is drawn in the corner, and a s'more in the Passport is a
picture of that one.

**And whoever needs the largest letters on a small phone can read it** (S32). They had a dark strip with
the tops of some letters in it where the words should have been. "What is around me?" was an empty page,
the buttons of somebody lying back were cut in half, and the three for the fire that come with simpler gestures
were over the pad. A new test that looks at the smallest phone there is, both ways round and with and
without the names on the buttons, found 75 things wrong in six places. It finds none now. It is the letters
that grow there and not the margins, the pictures and the pad as well, and where that is not enough what
is said goes across the top of the page and everything under it is for the thumbs.

On an upright phone, lighting the torch put up 33 words over 22 % of the picture, and is 5 over 3
%. Lying back on the log was 30 and is 4, and then none. Once somebody has walked a few steps there
is nothing over the fire at all. `hud` has everything talk at once for most of an evening, and
looks at every picture for two of them.

What turned up on the way:

- **"What is around me?" was an empty page**, in large letters on a small phone. Every name was given what was left beside the
  longest number, which is the "3 paces" that says what they all are. That was one letter to a row, the row was higher than
  the page, and what does not fit a page is not drawn. Each leaves room for its own number now.
- **Every test passed and the tests failed.** vitest takes a minute without an answer for a failure, and a file that works out
  an evening's sound is busy for longer than that when the machine has other things to do. After each test everything else
  gets a turn now (`test/setup.ts`).
- **The fire came back louder than it was.** How loud an echo is had been set by the loudest single moment of it, and a fire
  goes on. In the woods it was three decibels over the fire, in a canyon ten. The one tool that measures the sound took a
  reverb for silence, and wrote that under every number it gave.
- **A stone that is skipped went up the scale.** It is slower each time it touches, and each time it made a higher note.
- **In the middle of the night the night stands still.** How far through it is goes by how low the sun is, and from four
  minutes into most evenings until forty that is one number. So nothing could be had "after midnight" by it. Whatever is,
  asks the clock now (`hoursPastMidnight`).
- **The one station that is the aurora could not be heard for the aurora.** What the sky does to a band was on top of it as
  well. It takes nothing from whoever is the sky.
- **What a campsite sounds like was put together three times over**, by the page, by the tools and by the tests. Something
  new was in two of them and everything passed, and in the game there was none of it. A browser test that listens at the
  page's own loudspeaker found that, on the first day that there was one.
- **The Passport filled up with the same few names.** Whoever had been seen tonight was put in front of "Seen here" again
  every half minute. So the forty places there are in it were this evening's three or four animals over and over, and
  everybody from the evenings before had gone out at the other end. Each kind is in it once now, whoever came last first.
- **A page of the Passport could be empty.** On a phone held sideways, with the type large, a photograph was taller than the
  page, and what does not fit is not drawn. Nobody had turned all the pages at all the sizes. Now a test does, and it found
  headings left at the foot of a page with their pictures on the next one, letters that drifted apart as they grew, and
  stamps whose ring got larger round words that did not.
- **Whoever plays with the keys and nothing else heard nothing at all.** A page may be heard once somebody has pressed
  something, and it was only asked when a finger or a mouse button went down. Nor were they shown the lines that go with
  what is heard. Of a finger it is the lifting that counts, and so on a phone the whole way in was silent and the sound came
  with the second press. Every browser test had sound, because looking into a page with Playwright counts as a press.
- **Nobody could hear the radio beside the fire.** It was twenty-four decibels under everything else, and twenty with the
  volume as far up as it goes. It had only ever been measured by itself, and by itself it was well. It is five under now.
- **Crumbs went out of sight as they came down.** They lay on the ground, and out to nine metres from the fire the litter is
  a centimetre and a half over that. It is where the twigs had been.
- **Nobody had ever had a hand on the radio, in any test.** What the dial did was worked out twice, once by the page and
  once by the rules, and each was right by itself. The tests of the rules turned it once, as far as it goes, and otherwise
  put it straight on to a station. There is one now that tunes in somebody on every band with a mouse, one with a finger
  and one with the keys.
- **Two stations were at 27 on a scale that begins at 2,300**, because it is counted in kilohertz and they were written in
  megahertz. What each band is counted in is checked now, in a campsite's file and in what the service sends.
- **A photograph of nothing but fog was one of everything in it.** The cairn counted as taken, and so did a fox that nobody
  could have made out, which then knew them a little better for it.
- **A gate nineteen metres off stood in the glow of the fire, in a fog that closes at six.** What the fog has in it was
  the colour of the fog, and had none of the fire's light behind it, and so it was there in outline. It was on the tall
  picture of a phone and hardly to be seen on the wide one.
- **Dark places hung in the fog over nothing at all.** They were the soft shadows under things. Every one of them was
  there to its full strength with what it belonged to gone.
- **Snow was rain, to anybody who could not see it.** What is read out to whoever asks what is around them said so in a
  snowfall. It said that the stars were out while the sun was still going down, and of a fog that nobody could see six
  metres in it said "The night is still."
- **The fox came at 22.9 minutes on twelve visits running.** That is how it was found that every evening was the first one
  over again. It had always been so, and nobody had put two evenings side by side.
- **The first s'more of every evening went by the same name**, which is made out of the campsite and how many there had
  been that night. The Passport knew them apart by when they were made. What waits to be sent to the service did not, so
  of two evenings without a connection only the first one's was sent.
- **Half the wood had moved by the next evening**, and had done for as long as the creeks have been wider on some nights
  than on others. Every campsite is held to where it was on four evenings now, and twenty-five of those hundred and
  twenty tests fail on the version before. It was found by asking where the snag is on a second visit, for a squirrel.
- **A pothole cannot be lower than the sand it is in.** The ground goes on under everything, so the old one had the
  desert's own sand in the bottom of it, and the water was drawn over that.
- **Two of the three vents hissed from where there is no vent.** The sound worked out where they are for itself, from
  another number than the picture does, and they came out somewhere else.
- **At one campsite in three nothing came down the headwall.** The way to it was a whole turn out, which is the same
  way, and the sum did not know. It was found by asking the same of three campsites, and not by looking at one.
- **The biggest noises there are could not be heard on a phone.** Half of the snowfield and half of the thunder were
  lower than a phone goes. Both are measured beside the noises that there were already, and there is a test for how
  much of each is where a small speaker can play it.
- **The campsite talked through all of it.** In the middle of the gust it said that there was river air at their knees,
  and a train that takes four minutes went through "then it is quiet". Both of them wait now.
- **Through the binoculars every lamp a long way off was a disc**, three and a half times as wide as it is without
  them.
- **What had been found was in the Passport under the name its file has for it**,
  `ph_carved_initials`. It goes by its title.
- **Twigs were under the needles.** What lies on the floor is a centimetre and a half over the ground out to
  nine metres from the fire, and a twig is thinner than that. There was a button to take one, and little or
  nothing of it to be seen.
- **A finch hopped straight through a boulder** at Meltwater Cirque. An animal goes round what is in its way,
  but not if it was going to stand beside that, and then it did not matter which side of it that was.
- **A thing that had said what it was went on being offered**, and not the wood that lay beside it, and
  somebody with only the keys has no other way to take any.
- **At a fire with no voice, everybody there was told which of the service's settings were
  missing.**
- **Whoever had been at Longlight Shore lost the page on the way to a friend's fire.** For one drawing of it the
  world had the campsite that they were going to on the ground of the one that they had come from, and asked a bear
  box for the tenth place that there is to keep wood in it. Both come in together now. It came up by chance, because
  somebody who has not been anywhere yet begins at any of the twelve.
- **A finished s'more could not be bitten by touching it on a phone held sideways.** The eight
  buttons for somebody with only the keys are not painted until they are in use, and they had an
  empty band across the picture to themselves, which was in front of it. On an upright one the same
  band stood the other buttons half-way up the screen.
- **And with only the keys there was no key for it.** Taking it out and biting it were buttons to
  tab to, and no hint said so. Enter does both, until it has gone.
- **One stone was in the hand for the rest of the night.** Whoever had once picked one up had
  another after every throw, and nothing ever put the last of them down. Away from the water the
  arrow keys still wound an arm that had nothing to throw at, and so turned nobody's head; and
  there was no calling out, no whistle and no shadows, which want both hands. It goes back where it
  came from when they leave the water, and X puts it down.
- **A marshmallow that fell in the fire did it without a word**, and left somebody kneeling there
  with a bare stick and "drag it in and out". It says how to take another.
- **Somebody who has it read to them heard that "fuel birch tinder" was behind them**, which is what
  the code calls it.
- **A look of their own was undone.** Whoever turned their head while they were being taken over to
  the machine was turned back to it. A look was to put an end to that, and a comment said so, but it
  was asked after the step that uses the look up. So it never had.
- **With less to move the way in was a run**, at twice the pace everybody else walks it.
- **And nobody heard their own steps.** The dip of a step and the sound of it were one thing.
- **Lying back was a cut**, straight up by fifty-two degrees, for everybody.
- **Every line of words changed the light.** Each time one came up or went, the moon came on at
  noon, a quarter of the sky's light went out, and three seconds went by before it was right again:
  half the dots in the picture at noon, two in five in fog, one in ten at night. The page and the
  picture both gave the lights their strength, and the page knew nothing of the hour. Seventeen of
  the reference pictures were taken again, because the old ones had been taken half-way through one.
- **A page left open at its name found one of the campsite's secrets**, used it up, and told of it
  over the name, with nobody there. Nothing is found before somebody is there to find it now, and
  the weather, the fire and the night wait until then with what they have to say.
- **"The flames have dropped away" was over the campsite's own name** for eight seconds, for whoever
  came back to one. It is told by the fire now.
- **Standing by with a lit torch got you thrown out of the fire**, in three seconds. A torch says
  where it is ten times a second, and while a friend was roasting each of those was counted as
  pestering them. It said so when it was held still as well, thirty-six thousand times an hour, and
  a fire has room to remember sixty thousand things for whoever comes later. And after five minutes
  nobody else could see it any more.
- **A roast that took more than five minutes was everybody's.** A hold on something is for that
  long. It is asked for again while they are at it, and given back when they are not: whoever had
  only looked in the machine used to have that for five minutes too.
- **At a shared fire the world went by in jerks**, six steps in one picture and none in the next
  five, because that is how the news of it comes. A latch or a crackle lasts one step, so there it
  was heard three times over or not at all.
- **Whoever was roasting had turned theirs eleven times as often as anybody watching had seen.** It
  is drawn where the hand is and not where the fire has heard that it is, and the world was going
  on from there.
- **A lost connection took the stick out of the hand it was in**, and brought half a s'more back
  whole.
- **A s'more that a friend had set down was not there** until something else had the page drawn
  again, and neither were the pieces they were putting together.
- **One that fell in the fire at daybreak left you kneeling there for good**, with a bare stick,
  alone too. By daylight there is not another to be had, and asking for one was all there was to do.
- **Reaching for it twice was two pages in the Passport**, at a shared fire, where it is a moment
  before it is in the hand.
- **An empty machine had a s'more in it.** Opening its door to look inside, or only pressing it
  from the other side of the fire to walk over, was enough: three seconds later there was a
  finished one on the tray, barely warmed and cold through, that nobody had made. A press from
  over there is a walk now, and somebody who opens it finds it empty.
- **It stopped where it was once theirs had been taken**, with the cold pouring out of it, the
  blue light on and the frost ticking until morning, and its door could not be shut.
- **Four lines of words were waiting to come up over it.** Each campsite's file says how frost
  comes and goes on the machine there, and the page meant to say so as the door opened. What told
  it that the door had opened was cleared before it looked, so it never had. Once that was mended
  there it was, twenty to thirty words across the one picture that all of this is for, and at most
  campsites not true either: the frost was the same at all twelve. It is true now (S34), and it is
  still not said, because it is there to be seen.
- **The mix that has everything in it had no machine.** The tool that renders the sounds pressed
  the latch before the door had closed, so all it ever did there was shut its door. It is pressed
  when it will have it now, it runs, and the limiter still holds.
- **Two buttons went from under the mouse.** With one hand on the keys nearly everybody has the
  other on a mouse, and "Take it to the plate" at the coals and "Take it" at the tray were gone as
  soon as they were pressed, with nothing done. They are on the screen for whoever has only the
  keys, and the press itself had said that there was a mouse. A press on the campsite says that now,
  and one on a button does not.
- **Somebody else's marshmallow jumped about.** Every page wrote its own player's idle hand
  into the shared fire before each step, so while a friend was roasting theirs, it was over the
  coals on their screen, somewhere else on yours, and browned differently on every one.
- **Whoever joined came through the trees and over the lake, at a run**, from a direction of
  their own, because only a page knows where the trail is and none had ever said. And everybody
  was put down in the same place.
- **An update that did not say what somebody was doing said that they had stopped.** The
  service means to keep what is left out.
- **Who is at the fire was on top of "Settings"** on a phone with large letters. It is a button
  under those now, and as tall as a finger wants.
- **A spark that the wind blew at you was an orange square** six dots across, on a blue sky.
  None is ever more than about two.
- **The fire threw shadows at noon.** Nobody could have told, and on the high setting at Pine
  Hollow they were 71 of the 177 things drawn.
- **Making somebody's shape took twenty milliseconds**, which is longer than a picture lasts. How
  dark each corner of it is gets worked out with plain numbers now, and not with a new list for
  every one, and it takes seven. Half a million of those, the landmarks' among them, came out the
  same as they were.
- **The dawn waited for something else to happen.** The sky is worked out afresh every twenty
  seconds, and the light was only told when something else had the page drawn again. To somebody
  sitting still that was the save every half a minute, so the morning stood where it was and then
  caught up. It was hard to catch, because every part of the day has a line of its own, and the line
  carried the light over with it.
- **There was a sun in the corner in the middle of the night**, beside the moon, because a clear sky
  was drawn as one. It is stars after dark, and thin cloud has the moon behind it.
- **Every campsite had a loon, an owl or a nightjar in it**, one about every forty seconds, drawn
  at random and said by nobody. That included the desert and the salt.
- **Gusts hissed in the leaves** where there is not a leaf for miles.
- **Making a night's worth of sound held up the picture for up to half a second.** It is done from
  a table now, and is a tenth of one at the most.
- **The dogs came from anywhere.** The light they belong to is on the horizon and was never stood
  anywhere, so asking where it is had no answer. The test that found it holds every sound at every
  campsite to where the thing it comes from is drawn.
- **The tool that renders the sound had never been to a campsite.** It had a night of its own that
  no campsite has, animals that nobody had put there, and one place spelled in a way that nothing
  knows. It stands at the real ones now. It had also been starting everything from its beginning
  however long ago that was, so each render opened with four minutes of frogs in one bang.

- **The soft shade under every rock was a dark square.** It is there so that nothing stands on the
  ground without touching it, and at its edge it should have been nothing. What is multiplied into a
  picture may not be tone mapped first, and it was: white came out as three quarters, right out to
  the corners of the square. It is round and soft now, under every rock, every log and the machine, and the
  suite that reads the scene for mistakes of that kind asks for this one too.
- **Snow on anything flat was camouflage**, in patches as big as three fingers, along the top of the wall at
  Meltwater Cirque for one. It is a thin white over all of it now, and it gets thicker.

## What the tools measured

Automated verification now produces numbers rather than a tick. The full
method, and what each tool can and cannot prove, is in
[`tools/README.md`](./tools/README.md).

| Budget (ARCHITECTURE §10) | Measured | Verdict |
| --- | --- | --- |
| Simulation step ≤ 1.5 ms | worst stage (roasting) **0.0156 ms mean, 0.093 ms p99** | ~96× inside |
| Retained heap growth | **0.264 B/step over 115,200 steps** (32 simulated minutes) | flat, no leak |
| ≤ 120 draw calls | **88 peak**, at arrival | 73 % |
| ≤ 75,000 triangles | 50,476, at arrival | 67 % |
| ≤ 24 MB textures | 7.38 MB, at the reveal | 31 % |
| ≤ 200 draw calls and 88,000 triangles on the `high` setting | 163 and 85,048, both at Cedar Switchback | 82 % and 97 % |
| ≤ 6 dynamic lights in the world, ≤ 10 in the anchored close-ups | 5, and 10 in reveal/eating | accepted, and the budget rewritten to say so |
| Audio: no clipping | **0 clipped samples across 25 sounds**, largest DC offset 0.0064 | pass |

Both breaches are now resolved rather than tolerated.

Draw calls crossed 120 the moment the campsite became explorable (148 → 175
objects at arrival) and reached 122 as the secondary activities landed. The
deviation entry named the fix and the fix was done: the trees, rocks and
woodpile are instanced, and the peak came down to 83. It is 88 now, with fifteen
kinds of tree in the catalogue and not one, and everything a campsite is said to
have standing in it. The woodpile is one thing to draw for each wood that is in it,
so reaching for a particular log still means a particular wood.

What is counted is lamps that are lit. All thirteen are always there (Session 20),
and at Pine Hollow a fourteenth, which is the sheet.
The light count was the finished sandwich's key/fill/rim rig, which exists
because without it the most important object in the product rendered as a
silhouette (defect #5). Rather than bake it away, §10's single figure was
replaced with a per-stage pair — ≤ 6 in the explorable world, ≤ 10 in the
anchored close-ups — because ten lights over a hundred visible triangles is
not the cost of ten lights over a forest. A lit torch would have been an
eleventh, so the simulation now stows the torch when a stage needs both hands.
You cannot hold a torch and a marshmallow, which makes it a product rule rather
than a render trick.

§10's claim of "zero per-frame allocation" was **not true** and is now
narrower: `stepRitual` was constructing a named `Rng` per subsystem per step.
The streams are cached and reseeded, and the tool reports transient churn as
an order of magnitude rather than asserting on it, because three defensible
sampling methods gave figures 30× apart for the same build. Retained growth is
what the budget stands behind.

The tools caught both of those regressions within minutes of the work that
caused them landing, which is the argument for having built them. They also
caught a third that no check would have failed on: the visual suite drives
roasting with the arrow keys, the explorable-campsite work briefly bound arrow
keys to walking, and three baselines were quietly becoming pictures of a
one-sided marshmallow while the pixel comparison passed happily against
baselines captured under the same broken driver. The suite now reads back
browning, char, rotation and one-sidedness on every run.

---

## Priorities and acceptance criteria

### P1 — Prove the magic
> boot → approach campsite → fire → roast → assemble → SM-01 → transform → reveal

| # | Work | Acceptance criteria | State |
| --- | --- | --- | --- |
| 1.1 | Deterministic sim core | Same seed + input timeline ⇒ identical sandwich, asserted by replay test. Fire, heat, roasting, assembly, machine, sandwich, eating all unit tested. | ✅ |
| 1.2 | PS1 render pipeline | Jitter, affine swim, ordered dither, low-res target, short fog — per-material, per-tier, each individually disableable. | ✅ |
| 1.3 | Procedural materials | Every surface textured from seeded runtime generators. No untextured grey. | ✅ |
| 1.4 | Arrival | The player walks toward a lit fire through the dark. Not a cutscene, not a menu. | ✅ |
| 1.5 | Fire tending | Fuel and raking change the simulated fire visibly and audibly; the ember bed is a distinct, better roasting surface. | ✅ |
| 1.6 | Roasting | One continuous drag controls distance and rotation. Per-patch browning is visible. Ignition and blow-out work. No timer, no button. | ✅ |
| 1.7 | Assembly | Each component placed freeform with magnetic assist; offsets/squish/crumbs persist to the final sandwich. | ✅ |
| 1.8 | SM-01 ritual | All stages operable, amber→blue, frost growth, mechanical audio sequence, vapour on open. | ✅ |
| 1.9 | Reveal | In-world reveal first; the sandwich renders at hero tier with its own local lighting. | ✅ |
| 1.10 | Eating | Bites remove real geometry from a chosen side, with crumbs, fracture and cold cues. | ✅ |
| 1.11 | Run + inspect | The whole loop is driven in Chromium under Playwright with a screenshot at each stage. | ✅ |

**P1 is done when** a person can walk to a fire, roast a marshmallow badly, make a lopsided s'more, run the machine, and want to eat the result — with no placeholder buttons anywhere in that path.

### P2 — Make it a place
Exploration · 10–12 environments · weather · audio · wildlife · photography · Passport · persistent campsite memory · mystery/radio.

Acceptance: 20+ concepts generated and scored, 10–12 selected and encoded as validated data; each has its own systemic personality; weather evolves in-session and affects roasting; the Passport is a scrapbook, not a grid; a campsite visibly remembers a previous visit.

### P3 — Make it shared
Avatars · multiplayer join/leave · shared interactions · persistent group campsites · spatial voice.

Acceptance: two clients share a campsite; joining is diegetic with no lobby; a roasting stick can be handed off without teleporting; privacy defaults to private; voice is spatial and never recorded by default.

### P4 — Connect digital and physical
Ordering · loyalty/rewards · CMS/live ops · event and QR architecture · physical/digital bridges.

Acceptance: MAKE THIS REAL appears only after the reveal; the fiction holds through the terminal until checkout; orders are idempotent; high-value rewards are server-validated.

---

## Known shortfalls in the current build

Recorded plainly, because a plan that only lists wins is not a plan.

| # | Shortfall | Why it matters | What it needs |
| --- | --- | --- | --- |
| S1 | **Four acts are offered as buttons.** Lying back, the binoculars, the beam's width and the survey had no way in except a key (Session 8, F16), and are offered in the top band while they apply. ~~Taking the marshmallow to the plate and the sandwich off the tray are screen buttons.~~ **Closed** (Session 5): the stick is pulled back past the coals and the sandwich is lifted, and the buttons are there only for a keyboard or a screen reader. | None of the four is part of the ritual, so they read less wrongly. | Something in the world to pick up or lie down on, if one suggests itself. |
| S2 | **Never run on a touch device.** | Roasting is a two-axis drag; risk R7 is unresolved without a thumb on real glass. | A device lab, or at minimum a phone. |
| S3 | **Never profiled on real hardware.** | The 60 FPS target is unverified; SwiftShader here cannot answer it. | Real device profiling against the budgets in ARCHITECTURE §10. |
| S4 | ~~Multiplayer is architected, not built.~~ **Built.** RFC 6455 framing, handshake, rooms, authority hand-off with fencing, blocks and anti-grief, all with no new dependencies. Voice is behind a LiveKit adapter that reports "not configured" without credentials. Proximity mixing now applies `proximityGain` per track per frame, with the panner's own distance model turned off so the two curves cannot multiply. | — | Remaining: participant truth is in-process rather than read from a provider, because there is no provider and no WebRTC SDK in this build. `attach(accountId, stream)` is the seam it arrives through. |
| S5 | ~~Wildlife, radio, secrets and traces are data, not behaviour.~~ **Wired.** `stepRitual` steps all three every step; their cue field is derived from state that actually exists — the fire that is burning, the marshmallow that is browning, the compressor that is running. Animals render with eyeshine; the radio is an object you walk to and tune. | — | Remaining: a human has neither seen the animals nor heard the dial. |
| S6 | ~~The significance model is not wired to storage.~~ **Wired, and now synced.** Wildlife and discovery events become traces, and traces, resident visit counts and found secrets are folded into the Passport per campsite. The client pushes that memory to the service on join, every 30 seconds, and on `pagehide`, and merges what comes back — so losing the phone no longer loses every place that had met you. The significance score stays on the device: the protocol has nowhere to put one. | — | — |
| S8 | **The order terminal now reaches a real service, but no human has bought anything.** The whole sequence runs against the API in tests, including the payment intent and confirmation through the fake provider. | Nobody has typed a real address into it on a phone. | A person, and eventually a processor. |
| S9 | **Nothing has run on a real phone.** Every safe-area inset is zero in headless Chromium, so no test here has seen a real notch; `beforeinstallprompt` is dispatched by hand; no home-screen install, no launch image and no wake lock has ever been exercised; and there is no iOS anything — no macOS, no Safari, no simulator. | The three mobile defects found this session were found by *reasoning about* insets and painting them onto screenshots, not by measuring them. | A phone. `docs/HUMAN_TEST.md` §9b is written for exactly this. |
| S9b | ~~One visual baseline is stale, and one verification number is unmeasured.~~ **Closed.** Every one of the sixteen baselines was regenerated from scratch rather than updated — a tolerance wide enough to hide the fire's flicker is wide enough to hide a stale picture, and `roasted.png` was still showing the one-sided marshmallow from before the input fix while matching happily. `perf` was re-run serially on an idle machine: 83/120 draw calls, 10,370/60,000 triangles, 1.605/24 MB textures. | — | — |
| S10 | **The native shells are configured but not generated.** `apps/mobile/` has the Capacitor config, an asset generator that draws all 37 native icons from the same code as the favicon, and the argument in full — but no `ios/` or `android/`. | Generating them writes a Gradle wrapper JAR and placeholder PNGs, which ADR-0002 forbids, and nothing here could compile or run them. Committing two hundred files that have never been built is what §16 exists to prevent. | Developer accounts, and a machine with Xcode and the Android SDK. |
| S14 | ~~The sky has a dawn, and it has no east.~~ **Closed.** The dome mixes round the horizon as well as up it: one pair of colours on the sun's side, another behind you, and a glow lying where the sun is or is about to be. Distance fog is taken from the same side of the sky as the thing standing in it. A sunrise is pinker than a sunset. | It was also a mirror image. The simulation measures azimuth from the south going west and the renderer read it as going east, with the same sign in five places, so the sun crossed the sky backwards and so did every constellation. Every test passed, because each asked the drawing whether it agreed with itself. `sky.test.ts` asks where the sun comes up and which of Orion's shoulders is red. | — |
| S15 | ~~`e2e/` is typechecked by nothing.~~ **Closed.** `e2e/tsconfig.json` is a `tsc -b` reference, so `npx tsc -b` — what CI runs — and `npm run typecheck` both cover the fifteen specs. The specs read `window.__someMore` through the one declaration the app makes (`apps/web/src/testHandle.ts`), which removed the thirty-seven `unknown` results at a stroke: they were the suite's own copy of the store type, not the app's. The three that were left were real: a bad cast in `helpers.ts`, actions typed as taking `never`, and one dormant bug (finding 60). | The first typecheck of the suite found a message that would have thrown at the one moment it existed for. | — |
| S16 | ~~In midwinter the night ends in the dark.~~ **Wrong, and withdrawn.** The night ends when the sun reaches −6°, which is three and a half to four minutes before sunrise on every date. What the date changes is how long that takes: 38 minutes from the middle of the evening in June, 60 at the equinoxes, 79 in December, at the one latitude every campsite uses. | `night.spec.ts` takes its last frame at a fixed 81 minutes — well into the morning in September, three minutes short of sunrise in December — and I read that one dark frame as a session of fixed length without working it out. | Nothing. Seasons are real on purpose, and the shortest night is still several rituals long. `sunclock.test.ts` now checks every month. |
| S17 | ~~Most named landmarks are stand-ins.~~ **Closed** (Session 21). Fifty-four of the sixty are modelled, each to its own sentence and where that sentence puts it. The other six are four trees, grown with the wood, and two lights on the horizon. | Somebody walked over to a thing because its name was written well, and found a pole. | — |
| S18 | **The first picture is later than it was.** 5.3 seconds on a machine with no graphics card, against 3.5 for the last build published, because there is a wood, a set of landmarks and a horizon to paint. | It is the longest wait in the game. | A real phone to measure on (S3) before anything is given up for it. |
| S19 | ~~A bite drops nothing.~~ **Closed** (Session 22). Flakes come away at the mouth, as many as the simulation says, and chips and a crack when the chocolate was cold enough to snap. | §4.6 asks for both, and they are most of what makes eating look like eating. | — |
| S20 | ~~The coals are duller than the interface.~~ **Closed** (Session 21). They read 212 to 222 now, against 147 to 157, and the interface is allowed 170 at night and 190 by day. | The bed was a light on the floor of the pit and a dozen specks, at the moment the game says to roast. | — |
| S21 | ~~A fish can be hooked and never landed.~~ **Closed** (Session 21). Hold to wind in, let go to give line, and the strain is in the bend of the rod and in words. | It was offered, and it was a dead end. | — |
| S22 | ~~At a shared fire the water is drawn on one side and dug on the other.~~ **Closed** (Session 21). There is one shore, taken from the simulation, and it keeps off the way in. | Somebody visiting a friend walked into a dry hole and across a pond. | — |
| S23 | ~~The woods do not answer you.~~ **Closed** (Session 21). A heap goes down as it is carried off, and boulders, fallen trunks and landmarks are in the way. | The campsite stopped being a place the moment you noticed. | — |
| S24 | ~~Rain, snow and leaves fall within thirteen metres of the fire~~ and nowhere else. **Closed** (Session 21). They fall round whoever is looking. | Walk out to the lake in the rain and it stopped. | — |
| S25 | ~~A few numbers still reach a player.~~ **Closed** (Session 21). The cycle, the turns of the stick and how far off a shared fire is are all told in words. | §5.3. | — |
| S26 | ~~The sixteen reference pictures forgive too much.~~ **Closed** (Session 26). The clock is held while they are taken, so they are the same to the dot, and one step of colour in one dot of a hundred fails. There is one of every campsite at noon as well. | It is the check that the picture has not changed. | — |
| S27 | ~~Every animal is the same four boxes.~~ **Closed** (Session 23). Sixty of the sixty-five have a body of their own, each lives where its note says it does, and the water has them in it. Three are clouds of something and are in S28 now. Two are never seen, and are not. | It is what the landmarks were before Session 21, and it is what somebody sits still to see. | — |
| S28 | ~~There are lights in the words that are not in the sky.~~ **Closed** (Session 24). The aurora, the moonbow, heat lightning and a shower are drawn, and in the water; so are the fireflies, the midges, the brine flies and what comes to the lantern. | Cicada Bottoms is for fishing and for watching fireflies, and there were none to watch. | — |
| S29 | ~~Four campsites promise something you cannot do.~~ **Closed** (Sessions 24 to 26). Every campsite can do what it is for, and so can the smaller things be done that were only described. The last two were words only, and the words were what was wrong with them: nobody at Copperline Halt is told any more that what they left has been taken, when they have left nothing, and at Cedar Switchback what is in the box is told by whoever opens it. | It was a promise in the game's own voice. | — |
| S30 | ~~At night in the rain half of the floor is a grey sheet.~~ **Closed** (Session 26). What shines is what stands up out of it. | It hid the floors, which are half of every picture, in weather most campsites have. | — |
| S31 | ~~Nobody has looked at some of it.~~ **Closed** (Session 26). The other people at a shared fire were boxes, and everybody there had everybody's s'more in their hand; with reduced motion everybody was still swung about; and the lighthouse was a dot, shining through a cliff. All of that has been looked at since, and put right. | What had not been looked at had something wrong with it every time. | — |
| S32 | ~~Small things.~~ **Closed** (Session 26). There is deep water, and there are footprints. The oystercatcher stands on a rock of its own. An arm in the water is the colour of the water. And everything that is said can be read, and every button pressed, with the largest letters on the smallest phone. | Each was small, and they were in every visit. | — |
| S33 | ~~Fifty-two sounds are a caption and nothing else~~, and every animal has a voice made out of the letters of its name. **Closed** (Session 26). All fifty-four are heard, from where they are; each animal says what its own note says it says, or nothing; and the wind, the water, whatever sings and what is underfoot are that campsite's. | Somebody who can hear was told that they had just heard something. | Ears (S7). |
| S34 | ~~The frost is the same on all twelve machines.~~ **Closed** (Session 26). It comes, looks and goes the way each campsite's file says, and any two of them can be told apart. | It was most of a minute with nothing to do but watch it, at every s'more. | — |
| S35 | **At a shared fire one s'more is made at a time.** There is one stick, one stump and one machine, so the second person waits until the first has theirs off the tray, and somebody who has wandered off with the page still open in front of them keeps it. (A page that nobody is looking at lets go after five minutes.) One torch is on the wire, so only one person's light is seen by the others. When a page's world has to be put together again after a lost connection, its own small things begin again: the torch in the hand, the rod, the seat, what the landmarks have said. And a page that is opened again half-way through eating has nothing in its hand; it is in the Passport. | Two to four people are meant to be there, and most of them watch. | More than one needs intents that say which (`hold_component` and `place_component` name nothing), and a ritual that has several. |
| S36 | ~~There is still too much to read.~~ **Closed** (Session 26). One plate of words at a time, two short rows at the most, nothing said that can be seen, each hint and each remark once ever, and lines of its own in each campsite's file (`says`). | Up to four of them were up at once, over what they were about. | — |
| S37 | ~~Most of what there is to find is four plain shapes, and in the wrong places.~~ **Closed** (Session 26). All twenty-eight of the things that are found by getting down to them and looking are where their campsite's file says, and are what it says. What somebody finds only once leaves something behind. | They were the last of the stand-ins, and they are looked at from half a metre away. | — |
| S38 | ~~Eighteen things are told as if they had just happened, and have not.~~ **Closed** (Session 26). Fifteen happen, and are told after, and three are there to be looked at. What two of them are said to leave in the Passport is in it. | It was a promise in the game's own voice, as S29 was, and it is the eerie half of what the place is. | — |
| S39 | ~~The wood is not where the campsite says it is kept.~~ **Closed** (Session 26). All thirty-nine woods are kept by what their campsite's file says, each of them looks like that wood, and there are as many pieces as it says there are. | It is the same as S37, and everybody who feeds the fire sees it. | — |
| S40 | ~~There are stars in the fog.~~ **Closed** (Session 26). It has the sky in it, and everything that is further off than the campsite's file says, and the fire and the torch light it. | Nine campsites have it, and at Foxglove Fells it is the weather that the place is for. | — |
| S41 | ~~What a radio station plays is not what its note says it plays, and two bands out of three cannot be tuned by hand.~~ **Closed** (Session 26). All fifty-four play what is written down for them and come and go as it says, whoever talks is saying words, and a hand can find every one of them. | Somebody puts a hand on the radio in most evenings. | Ears (S7). |
| S42 | ~~What is said of a campsite's own machine is not on it.~~ **Closed** (Session 26). Each of the twelve stands on what its campsite's file says, and what the place and whoever comes there have done to it is there to be seen. | It is told at each of them, and there is nothing that somebody looks at for longer. | — |
| S43 | **What is told of a machine's habits is not so.** The door shuts the first time at Pine Hollow and wants no second push at Foxglove Fells. A run at Lantern Mesa is as long as anywhere. It sounds no lazier at Meltwater Cirque, and at Cedar Switchback only the finished tone comes back off the canyon. And of the ten things that can be the matter with one of them, three do nothing at all and two next to nothing. | It is told there, in so many words, and it is what makes one of them somebody's own. | `QUIRK_POOL` in `packages/sim/src/machine.ts`. A door that wants a second push changes what has to be pressed, so every test that shuts one at those two campsites has to know of it. |
| S7 | **Audio is unheard.** Seven hundred tests cover its maths, its loudness, its scheduling and whether it does what the campsites' files say it does; no human has listened to it. | The SM-01's mechanical narrative is carried by sound, and so is most of what a night is like. | Someone with speakers. `npm run audio:soundscape` leaves a WAV of each night and each far-off sound in `artifacts/audio`, and `npm run audio:record` takes them down from the game itself. |

---

## Workstreams and dependencies

```
sim core ──┬──► render layer ──┬──► P1 ritual ──► run/inspect/improve
           │                   │
           ├──► content ───────┘
           │
audio ─────┘        protocol ──► api ──► commerce/rewards (P4)
```

`sim` blocks everything gameplay. `protocol`/`api` and `audio` are independent and run in parallel. `content` needs `sim` types only.

---

## Highest-risk questions

| # | Risk | Mitigation | Status |
| --- | --- | --- | --- |
| R1 | **Roasting may not feel good.** A thermal model can be correct and still be unsatisfying — the single biggest product risk. | Tuned against measured outcomes across the whole distance band, three times. Coals now give a wide window between golden and charred; open flame gives almost none. Still unvalidated by a human hand on a real screen. | partly open |
| R2 | **The transformation may not feel rewarding.** If the machine reads as a loading screen, the product fantasy collapses. | Built as specified: twelve operable stages, a 50 s standard run, real amber→blue lighting, growing frost, and a mechanical audio sequence. Reads well in stills; the pacing needs a human. | partly open |
| R3 | **The sandwich may not look delicious** at PS1 fidelity. | Took five passes against screenshots: local key/fill/rim lighting, warmer ice cream at both ends of the browning range, thicker chocolate, a darker cookie for contrast, and framing that turns away from the fire. Now legibly an ice cream sandwich, and since Session 20 the right way out. Appetite is a human judgement and remains the weakest-evidenced claim in this build. | partly open |
| R4 | **PS1 authenticity vs. appetite.** Dithering and low resolution can make food look unappetising. | Affine/jitter are per-material and dialled *down* on food; the fidelity bump is earned; accessibility controls double as art-direction dials. | open |
| R5 | **No assets, no artist.** | ADR-0002: everything procedural, behind swap-in interfaces. Aesthetically correct for PS1. | mitigated |
| R6 | **Determinism is load-bearing** for multiplayer and reward validation; a careless `Math.random` or wall-clock read silently breaks it. | Seeded splittable PRNG only; fixed timestep; replay tests assert identical outcomes. | mitigated by tests |
| R7 | **Mobile input for a two-axis roasting control** could be fiddly. | One continuous drag mapped to distance/rotation, unit tested for range, clamping and no-jump-on-touch; keyboard alternative and auto-rotation assist both work. **Never tested on a real touch device** — the most important untested claim here. | open |
| R8 | **60 FPS on 4–5-year-old phones.** | Drawing 180 to 360 lines buys most of it. The tier is chosen by timing whole frames while the title is up, and after that it only goes down. A test with a slow device in it fails if it is ever given more. **Never profiled on real hardware** — the SwiftShader environment here cannot answer this. | open |

---

## Blockers (external dependencies unavailable in this environment)

| Blocker | Blocks | Workaround in place |
| --- | --- | --- |
| No Stripe credentials | Live payments | `PaymentProvider` abstraction + fake provider; Stripe implementation structured against the real API. The client reads `paymentsConfigured` off `/v1/meta`, so the terminal starts taking payments the day keys are set, with no client change |
| ~~No PostgreSQL instance~~ | — | **Resolved.** A local cluster was started and the whole suite runs against it. The wire protocol client is hand-rolled over `node:net` (SCRAM-SHA-256, extended query protocol, pooling). One thing genuinely outstanding before a managed instance over the public internet: `sslmode=require` encrypts but does not verify a certificate chain |
| No object storage | Photo upload | Photo metadata modelled with storage keys; blobs held locally |
| No email provider | Magic-link login | `Mailer` interface with a console implementation |
| No WebRTC/LiveKit account | Spatial voice | Abstraction defined; panner path built so a `MediaStream` attaches later |
| No Apple/Google developer accounts | Store submission, native auth, Apple/Google Pay | **Installable PWA shipped instead**: manifest, procedurally generated icons and launch images, a service worker, and a proven cold offline boot to a finished sandwich (`e2e/offline.spec.ts`). Capacitor is configured in `apps/mobile/capacitor.config.ts` and its native assets are generated from the same code as the web icons; the `ios/` and `android/` projects are deliberately **not** generated or committed — see `apps/mobile/README.md` for the argument. Payment method types modelled in the domain |
| No art assets / no artist | Authored 3D content | ADR-0002 procedural generation behind swap-in interfaces |
| No real device lab | Touch validation, true device profiling, notch and safe-area behaviour | Touch input paths implemented and unit-tested; adaptive tiers implemented; `e2e/mobile.spec.ts` drives three real phone sizes in both orientations and screenshots them. **Headless Chromium resolves every `env(safe-area-inset-*)` to zero**, so that suite cannot measure whether a control clears a Dynamic Island — it checks instead that every edge-hugging control *asks* for the inset, and paints the bands on the screenshots for a person to look at. Real-device validation explicitly outstanding |
| No macOS, Xcode or iOS simulator | Generating, building or running the iOS shell | Configuration written and reviewable; nothing about the iOS project has been executed, and the README says so rather than implying otherwise |
| No Android SDK (a JDK 21 and Gradle 8.14 are present) | Generating, building or running the Android shell | As above. `apps/mobile/scripts/native-assets.mjs` *is* verified here, against a scratch directory |

**None of these block the Priority 1 experience.**

---

## Working agreements

- No feature is "complete" because it compiles (spec §16).
- No placeholder button may stand in for a tactile interaction, even temporarily.
- Simulation stays pure — no DOM, no Three.js, no wall clock, no unseeded randomness.
- Every content addition is data, never engine code.
- Update this document when state changes, not at the end.
