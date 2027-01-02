# Some More — Architecture

**Status:** living document · v0.2
**Companions:** [`PRODUCT_SPEC.md`](./PRODUCT_SPEC.md) (what) · [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) (when)

---

## 1. Principles

1. **Simulation is pure; presentation is disposable.** Every gameplay-meaningful system is deterministic TypeScript with no DOM, no Three.js, and no time source of its own. Renderers, audio, and networking read from it, never the reverse.
2. **Determinism is a feature.** Same seed + same input timeline ⇒ same result, on every device. This is what makes roasting testable, multiplayer reconcilable, sandwiches reproducible, and rewards server-verifiable.
3. **Content is data.** Environments, weather, wildlife, radio, rewards and machine quirks are validated data. Adding content changes no engine code.
4. **Boundaries, not microservices.** One backend service, hard internal domain boundaries, repository interfaces at every storage edge.
5. **Degrade, never block.** Missing permission, missing network, missing credential ⇒ a graceful, high-quality fallback path. No feature is allowed to hard-fail the ritual.

---

## 2. Repository layout

```
some-more/
├── PRODUCT_SPEC.md ARCHITECTURE.md IMPLEMENTATION_PLAN.md
├── docs/adr/                  Architecture decision records
├── packages/
│   ├── sim/                   Deterministic simulation core (pure TS, no DOM)
│   ├── content/               Environment catalogue + content schemas
│   └── protocol/              Zod contracts shared by client and server
├── apps/
│   └── web/                   React + R3F + Three.js client
│       └── src/
│           ├── render/        PS1 pipeline, shaders, procedural materials
│           ├── audio/         Procedural WebAudio engine
│           ├── scene/         World composition, props, the SM-01
│           ├── interaction/   Input → simulation intent mapping
│           ├── ui/            Passport, terminal, settings, subtitles
│           └── state/         Client store, persistence, settings
├── services/api/              Node/TS backend + PostgreSQL schema
└── artifacts/screenshots/     Visual inspection captures
```

**Dependency direction is strictly one-way:**

```
protocol ─┬─► api
          └─► web
sim ──────┬─► content ─► web
          └─► web
```

`sim` depends on nothing. `content` depends only on `sim` types. Nothing depends on `web`.

---

## 3. Simulation core (`packages/sim`)

Pure, deterministic, framework-free. Fixed-timestep, explicitly advanced by the caller.

| Module | Responsibility |
| --- | --- |
| `rng` | Seeded, splittable PRNG (SplitMix64-derived) + derived streams so subsystems cannot desynchronise each other |
| `math` | Clamp, lerp, smoothstep, exponential approach, damping, angle helpers |
| `time` | Fixed-timestep accumulator, deterministic clock |
| `fire` | Fuel/ember/oxygen/wind/ash model. Fuel is positioned in the pit and its airflow, ignition heat and drying rate are derived from where it lies; produces a heat field and visual drive signals |
| `heatfield` | Spatial radiant + convective query used by roasting |
| `roasting` | Per-patch thermal marshmallow model (moisture → browning → char → ignition → melt/sag) |
| `assembly` | Freeform placement with magnetic assist, alignment/squish/crumb/smear record |
| `machine` | SM-01 state machine, serialization, wear, quirks, run telemetry |
| `frost` | The frost on the outside of it: when it comes and what becomes of it, in each campsite's own way. Nothing that comes out of the machine goes by it |
| `sandwich` | Deterministic derivation of the finished sandwich from roast + assembly + machine |
| `eating` | Bite geometry state, crumbs, fracture |
| `weather` | Evolving weather state, transitions, and what there is in the sky on a rare night: how much of it can be seen, and how much a radio hears |
| `astronomy` | Sun/moon/star/meteor state from date + approximate latitude |
| `significance` | Invisible memory-importance model driving persistence and landmarks |
| `astronomy` | Real sun, moon, stars and showers for a date and a place. The sun is the clock the rest of the world reads |
| `hearth` | The pit between visits: what banking keeps, what a gap and the weather take, and how a bed is woken |
| `wildlife` | Which of a campsite's animals come, how near, for how long, and what sends them off |
| `haunts` | Where each of those lives and how it gets about there: on its own branch, round a tree, along the edge of the water |
| `gift` | The one of them that brings somebody something: when it makes up its mind to, and how many there are by now |
| `swarm` | What comes in its hundreds: lights that nearly keep time, a column over a vent, a carpet along the water |
| `radio` | Who is on the air and how well they come in: the bands and what there is on each, what a hand on the dial does, and what every station is in the middle of |
| `radioPlace` | Where somebody can put their radio down: level, dry, in nothing, and turned to them |
| `calling` | A pair of hands and a voice: what of it a place sends back and when, how like a wail it was, and whether anybody answers |
| `familiarity` | What an animal remembers about you, in two layers — a shallow species floor that travels with the player, a deeper individual bond that stays with the campsite |
| `ritual` | The session state machine binding every stage together, including the night's length and the s'more left on the ground |

### 3.1 Fixed timestep

Simulation runs at **60 Hz fixed** (`SIM_DT = 1/60`), decoupled from render framerate via an accumulator with a max catch-up clamp (250 ms) to prevent spiral-of-death. Render interpolation is the renderer's problem.

**The corollary, learned the hard way: input must be applied on the input's
clock, not the frame's.** Decoupling the simulation from the frame rate means a
slow frame runs many simulation steps, and anything sampled once per frame is
held constant across all of them. Continuous input (a drag) can afford that,
because its next sample is a few milliseconds away and differs by a few pixels.
A discrete input (a key press) cannot: under software rendering the roasting
close-up runs at about 1.5 frames a second, and twenty-four presses of the turn
key were applied as one. So a handler that receives a discrete input applies it
there and then — `applyRoastPose` is called from the key handler as well as from
the frame loop — and the frame loop's job is only to keep up with the things
that change on their own, such as the bearing a walking player holds the stick
from. See defect #25 in [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md).

### 3.1a One clock, and it is the sun

There used to be two. `windowAt` counted fourteen-minute windows from whichever
one the session started in and clamped at dawn for ever, while `astronomy`
advanced a real sun on a completely separate schedule. They disagreed: measured
before this was fixed, the stopwatch declared the night over with the sun still
7.6° below the horizon and every star at full brightness, so the world said
"the sky has gone grey behind the trees" into a pitch-black sky.

`windowFromSun(altitude, azimuth)` is the whole clock now. Altitude says how
high; which half of the sky says which way it is going, because altitude alone
cannot tell morning from afternoon. The cold, the wildlife windows and the
fishing all read the same number, so they cannot drift apart again.

**The sky goes all the way round.** `ActivityWindow` covers a whole day —
dawn, morning, midday, afternoon, dusk, early-night, deep-night, pre-dawn — and
a session that runs long comes back to where it started. `stargazing` advances
the real sky at a scale chosen from the one thing that is a product decision
rather than an astronomical one: the dark should last about an hour of play.
Everything else follows, so a whole turn is a little over two hours and most of
it is daylight. Night length therefore varies with the season, which is honest:
a March night at 44° is a longer night than an August one.

**`startWindow` is solved, not tabulated.** It used to wind a stopwatch; now it
has to place the sun, and mapping a window to a clock hour is wrong because the
same hour is a different part of the day in a different month — half past eight
in the evening is dusk in August, full dark in March and broad daylight in
June. `epochForWindow` walks the real sky in five-minute steps, finds the
stretch that is the window being asked for, and starts in the middle of it.

Two rules about what the night ending may do, and they are opposite on purpose.
It **is** enforced for starting something new: `beginRoasting` is refused
outside the dark, and it is the only place in the simulation the ending is
enforced rather than merely described. That refusal is also what protects the
ritual now that a blazing sun over a campfire is physically possible — the sun
coming up ends the evening instead of shining into it. It is **not** enforced
against anything already in flight: a marshmallow on a stick at daybreak stays
on the stick. Ending the night and confiscating the evening are different acts,
and only the first belongs to a clock.

Because the sky comes round, the ending is a phase rather than a terminus. A
player who waits out a day gets another night, so a wasted evening costs a turn
of the sky rather than the session.

### 3.1b The same place, and another evening

All chance in here comes out of a seed, and there are two of them. `ritual.seed`
is the campsite's and never changes: where everything stands, which fox it is,
what the machine has got into the habit of. `ritual.night` is this evening's:
who comes and when, what is heard from a long way off, what the weather is as
they walk in and how it turns. On a first visit they are the same number, and
on each one after that the evening's is mixed out of the campsite's and which
visit it is. At a shared fire everybody has the first.

Each part of it draws from a stream with its own name at every step (`stream`),
so that one of them asking for one number more changes nothing for the others.
Those streams went by the campsite's seed and the number of the step, for as
long as there were any, and so every evening was the first one over again. Out
of 289 animals that came on a later visit, 253 came within a second of when they
had come on the first, and so did 148 of 192 turns of the weather. Nobody would
have said that it repeated. They would have said that the place had no surprises
in it. `evenings.test.ts` counts that now, at all twelve campsites, and asks too
that the machine, the animals that live there and the landmarks are the ones
that somebody remembers.

### 3.2 The heat model

Two heat sources, deliberately separated because they behave differently and their difference is a gameplay discovery:

- **Flame** — hot, tall, unstable, wind-deflected, weak at close range low down.
- **Embers** — cooler peak but steady, low, wide, wind-*boosted*, and radiating upward.

A surface patch receives:

```
q_total = q_radiant(source, distance, orientation) + q_convective(column, height, wind) - q_loss(ambient, wind, moisture)
```

`q_radiant` uses an inverse-square falloff with a near-field softening term (prevents a singularity when the marshmallow touches the coals) and a Lambertian orientation factor. `q_convective` samples a wind-deflected rising column. Moisture must boil off (latent heat sink) before surface temperature can climb into the browning band — this is why a fresh marshmallow resists and then suddenly goes.

### 3.3 Roasting patch grid

The marshmallow surface is an **8 longitude × 4 latitude = 32 patch** grid (tier-scalable to 6×3 on low-end devices). Each patch holds: `temperature`, `moisture`, `brown`, `char`, `blister`, `melt`. Patches conduct heat to neighbours at a low rate (sugar is a poor conductor — this is why one-sided roasting stays one-sided, which is the whole reason rotation matters).

**Sides are tracked independently** and the summary exposes per-side statistics so "one-sided" is a real, detectable outcome.

Browning follows a temperature-gated sigmoid rate; char begins above a higher threshold; ignition requires sustained char plus surface temperature above the ignition point plus available oxygen.

---

## 4. Rendering (`apps/web/src/render`)

### 4.1 The PS1 pipeline

| Effect | Technique |
| --- | --- |
| Low internal resolution | The canvas itself is 180, 240 or 360 lines by tier and the browser scales it up without smoothing. A window narrower than 4:3 gets as many pixels as a 4:3 one, so a phone held upright is not drawn at a quarter of a desk's (`internalRenderSize`) |
| Vertex jitter | Vertex shader snaps clip-space position to a virtual raster grid before perspective divide |
| Affine texture instability | UVs passed with `noperspective`-equivalent behaviour: multiply UV by `w` in the vertex shader, divide by an interpolated `w` in the fragment shader, blended by a per-material `affineness` factor. No corner counts as nearer than 1.5 m (`AFFINE_NEAR`): one behind the eye has a `w` below nothing, and the picture ran off its own cell into the next one on the sheet |
| Pixelated textures | All procedural textures use `NearestFilter`, no mipmaps by default, small power-of-two sizes |
| Dithering | Ordered 4×4 / 8×8 Bayer matrix applied in screen space during the post pass, with quantisation to a reduced colour depth (5:5:5 by default) |
| Fog | Per dot, into the colour of the sky behind it (4.1e), by how far each campsite's air lets somebody see. Thick fog is a thing of its own (4.1e-ii) |
| Crunchy shadows | Low-resolution shadow maps with hard PCF-off comparison, plus baked-feel blob shadows for small props |
| Restrained animation | Animation sampled at a reduced rate (10–15 Hz) and held, rather than smoothly interpolated |

**The quantisation floor is an art-direction constraint, not a detail.** At
5 bits per channel the smallest expressible non-zero value is about 8/255, so
anything lit below that does not render as very dark — it renders as nothing.
This was found by measuring: the campsite at coals sat at roughly 3/255 and
the entire ground plane was pure black, and tripling the light levels changed
almost nothing until they cleared the floor. Every surface the player must be
able to see at night has to be lit above it, and `e2e/night.spec.ts` asserts
that the night stays inside a legible band rather than merely above zero.


### 4.1a Daylight

`render/daylight.ts` turns one number — how high the sun is — into everything
the scene needs to look like that hour: the background, the fog, the ambient
fill, the sun's colour and intensity, how much of the key light is the sun
rather than the moon, and how far to lift ground albedo.

The **manifest's own night colours anchor the bottom of the ramp** and the
daylight end is shared. Twelve environments each state a night sky and a night
fog, and those are what make a pine hollow look like a pine hollow; noon over a
forest and noon over a salt flat are close to the same blue, and what
distinguishes them then is the ground and the haze. So no environment has to be
re-authored for the sun to come up in it.

Three things this pass established, all measured rather than assumed:

- **The scene had never had fog.** `<fog attach="fog">` and `<color
  attach="background">` were children of `Campsite`'s `<group>`, and `attach`
  binds to the parent object — so both were set on the group, and `scene.fog`
  and `scene.background` were null. Every read and write through `fogRef`
  worked; they were landing on an object nothing renders from. Both are owned
  outright now and assigned to the scene in the frame loop.
- **Daylight is not in the moon's numeric range.** The first ramp peaked at a
  sun intensity of 2.9 against a moon that peaks near 3. The scene is
  tone-mapped, so the response to light is compressed and a noon numerically
  equal to a full moon renders as a slightly brighter night.
- **Every surface was authored to be hit by a campfire from two metres.** The
  forest floor is the extreme case: a dark dirt texture over a dark brown,
  correct at night and a hole in the world at noon. Adding light until the
  ground reads blows out everything that already read, because what is wrong is
  the albedo — so the ground's palette moves with the hour instead, which is
  how the hardware this is pretending to be did day and night anyway.

The sky is **eased in the frame loop, not set from a render**: React re-renders
when the store says something changed, which is not every frame and is on no
schedule the sun cares about.

What it is eased *towards* comes from a render all the same, and the sky is worked
out afresh every twenty seconds. So App says so when it has been. It used to wait
for something else to have the page drawn again, and to somebody sitting still
nothing else was happening except the save every half a minute: the dawn stood where
it was and then caught up.

**And what the frame eases, the page does not give.** The ambient light, the moon and
the light of the sky were handed a strength by the page as well, worked out from the
clouds with nothing known of the hour. React hands a light its props again when they are
not what they were the last time the page was drawn. So every line of words that came up
or went put the moon on at noon and took a quarter of the sky's light away, and it was
three seconds before that was right again. A light that a frame sets says `intensity={0}`
in the JSX. `changedByALine` in `e2e/heldClock.ts` puts a line up with the clock held and
counts the dots that are another colour for it, and `visual` allows none, at every stage
of the evening and at every campsite's noon.

A later art review found three more, and all three had the same shape — the
thing had been built, and something one layer down meant it never reached the
frame:

- **`scene.background` is one flat colour, so there was no dusk.** A sunset is
  an orange band under an indigo one, and a single field has nowhere to put the
  band; midday and dusk graded as the same picture. The ramp gained a `horizon`
  colour at every stop, and `Campsite` draws a **gradient dome**: an inverted
  sphere, two uniforms, eight lines of GLSL, `depthTest` off and `renderOrder`
  -1 so it is painted first and everything else covers it. The first version
  was a 420-metre sphere against a far plane of 200 and was clipped in its
  entirety — which looked plausible, because the flat background left behind is
  the dome's own zenith colour. It took measuring the horizon strip against the
  zenith strip to see the two were the same number.
- **The gradient must be a band, not a wash.** Ramping over the first 25
  degrees of elevation puts the whole visible sky inside the ramp — the camera
  sits pitched down at a fire — so a sunset came out as a uniformly red dome.
  Eight degrees is about what a real one occupies and puts the transition at
  the treeline.
- **Nothing in this scene had ever cast a shadow.** `gl.shadowMap.enabled` has
  been true since the render layer was built and every prop sets `castShadow`,
  but no *light* did, so the map had no caster. Fixing that was not enough
  either: a directional light's shadow camera sits *at the light*, and the sun
  is placed 90 metres out, so a `far` of 90 put the entire clearing on the clip
  plane and it still cast nothing. The fire is the same story at the other end
  — a point light with `distance: 5` does not fade out at five metres, it
  reaches exactly zero there with a discontinuous slope, which draws a
  hard-edged ellipse on flat ground that a reviewer described as light sitting
  *on* the dirt rather than falling across it.

**Shadows are a quality tier, not a switch.** The sun casts on `mid` and
`high`; the fire's key light casts there too, over a nine-metre shadow camera,
because a point light is six cube faces and the precision is worth spending
only on the fire ring. On `low` neither casts.

**The sky is one function.** `render/sky.ts` holds what the sky looks like in a
direction, as GLSL and one set of uniforms, and everything that draws the sky or
reflects it calls that. The sun and the moon are in it too, rather than being
discs hung in the scene: as meshes at ninety metres they took the scene's fog,
which had painted them out completely, and the moon was always full. The moon
now shows its real phase, lit from where the sun really is.

`skyDirection(azimuth, altitude)` is the only place an angle in the sky becomes
a direction in the scene. East is +X and south is +Z. The simulation measures
azimuth from the south, going west.

Distance fog has two sides for the same reason the sky does. `setAir` gives every
PS1 material a colour toward the sun and one away from it, and each fragment
takes the one behind it.

### 4.1b The heads-up display is drawn, not styled

`ui/sprites/atlas.ts` and `public/sprites/atlas.png` are **generated**, by
`tools/sprites/build.mjs`, from JavaScript modules in `tools/sprites/icons/`
that *draw* each 32-pixel icon into an indexed buffer. There is no image asset
and no artist (ADR-0002); the PNG encoder is hand-rolled over `zlib.deflateSync`
because the alternative is a dependency that exists to write a format this
repository already knows how to write.

Deterministic on purpose: sprites are sorted by name and packed into a fixed
grid, so regenerating without changing a drawing produces a byte-identical PNG.
That means the atlas can be committed and reviewed like source, and a diff in it
means somebody changed a drawing.

The bezel is emitted **twice** — once into the atlas like any other sprite, and
once as a contiguous 96×96 nine-slice, because `border-image` is the one part of
CSS that nine-slices properly and it wants the pieces adjacent. A kilobyte buys
a frame that costs one CSS property instead of eight absolutely positioned
elements that have to agree about their own thickness.

The pages (Passport, Settings, the terminal, the code reader, the fireside) are
drawn by `ui/pixel/`. `layoutPanel(spec)` is pure and says where every line and
control goes; `drawPanel` paints that; and `PixelPanel` lays a real DOM control
over each drawn one, inside a real scroller. Some things in it are easy to
undo by accident:

- `restAt` stops a scrolled page on a row the layout names, so nothing is cut
  through, and `scrollExtent` makes the inner scroller exactly long enough to
  reach the last one. A test that feeds the layout an offset no scroller can
  produce proves nothing, so the tests ask for offsets through these two.
- Nothing resizes under a finger. The type size is held while a pointer is down,
  because the slider that sets it is on the page it changes.
- `render/bitmapFont.ts` measures words by adding letter widths. Remeasuring the
  line at every word cost 230 ms on a full conversation in Japanese.

- The way out is a tab on the corner of the page and not in it (`closeRect`).
  Inside, it covered the end of whatever line had been scrolled up beside it.
- A heading is on the same page as the first of what is under it, wherever a page
  has room for the two. What is taller than a page is not drawn at all, so a
  photograph or a stamp is made small enough to go under its heading.
  `overlay-panels.test.ts` turns every page of every panel, on nine sizes of
  screen and at three sizes of type, and wants something on each.
- What gets larger with the type does it by whole numbers, and all of it does. A
  stamp's ring grew and its words did not.

What a page has no use for words for is drawn: the keys as keys, and the places
where stamps, photographs and tickets will go (`ui/pixel/places.ts`). Each has a
sentence in the DOM for somebody who is having the page read to them. What somebody
brought back from a campsite is between the pages (`ui/pixel/pressed.ts`), and there is
no place kept for it: that would be a list of what there is to find.

Every HUD channel draws on **one shared plate** (`ui/styles.ts`): warm-black,
square-cornered, with a stamped rule down its leading edge. Before that each
channel styled its own slate rounded rectangle, so they disagreed about width,
colour and radius, and two of them stacked at different offsets.

**The letters are a typeface made when the page starts** (`render/pixelFace.ts`).
The rows of dots in `GLYPHS` are written out in memory as a TrueType file and
handed to the browser, so a notice is in the same hand as the booklet and is
still real text: it wraps, it can be made larger, and it is read out. There is no
font file. `type(textScale)` sizes it so that one dot is a whole number of the
screen's own pixels, because at any other size every stem is smeared over two of
them. If a browser will not have it, Courier is behind it.

The name on the title is lettered from the same rows (`ui/pixel/logotype.ts`):
forty-eight flickers of it are drawn once into one strip, and CSS steps along
that. It has no `<canvas>`. The only one on the page while the world is up is the
world's.

**The line at the bottom is about what they are doing** (`guidanceFor`). What is in their
hands or under their nose comes first, and what the fire wants after that. The fire is coals
for most of an evening, and while it came first nobody was told that the float had gone
under, or how to throw a stone, once it had burned down. It is a key, or what a finger does,
and a word or two for what comes of it: `{H} clap {hold H} call`. What is in braces is drawn
as that key (`signsOf` in `ui/voice.ts`) and read out by its name.

**One voice at a time** (`whoSpeaks`, in the same file). Four of them can have something to
say: what came of something they did (`notice`), a sound (`subtitle`), the hint, and how it
is going (`doing`). Each has a plate, and one plate is up, in that order, unless the hint is
no good in two seconds' time, as when a float has gone under. The others are in the page all
the while, each a live region of its own, and have their turn when whoever is speaking has
done. While they are reading the list behind the eye nobody speaks. `hud` looks at every
picture of an evening for two of them at once.

**A line is two short rows at the most.** A row is 31 letters, because that is what there is
room for on a phone 390 across (`PLATE` in `packages/content/src/voice.ts`). `validate.ts`
holds a campsite's own lines to it, and `plates.test.ts` every string in the code that ends
up on a plate.

**A hint is had once.** It is up for twelve seconds in all, or until they have done what it
says, and then not again on that evening or any other. A step of the ritual comes back for
somebody who has stopped at it for fifteen seconds. What they have been told is `told` in
the Passport, and is among the things that never leave the device. "Keep the hints up", in
Settings, is for anybody who would rather.

**What can be seen is not said.** "You pick up the rod" was written across the rod. It goes
to `store.setSeen` now, a live region that is only read out: `store.report` takes a sound as
words and a sight as `seen(…)` (`scene/said.ts`), so whoever writes a line has to say which
it is. What is in their arms is drawn, a picture to a piece.

**A campsite waits for a quiet moment** (`Asides`). The wind, the cold and what the pit
looks like all became true in the first quarter of a minute, over the hint about how to
walk. Each waits now until nothing has been said for four seconds and somebody has stood
still for three, and 45 seconds have gone by since the last one. What does not get such a
moment within a minute is not said. There is another evening, and what a place says of
itself it says on one of them. Weather that is on its way does not wait for the one before
it. The way in says one of its five lines each visit (`state/arrival.ts`), and going up to
something gives a sentence to a press with a mark when there is another (`noticeMore` in the
store).

**Asking what is around you is a list** (`waysFrom` in `packages/sim/src/survey.ts`): the
fire, what the campsite is for, the five nearest places after that, and something moving if
anything is. Each has an arrow that turns as they do and a number of paces. It was a page of
prose over a quarter of the picture, to find out which way the clothesline was. The prose is
still what is read out (`surveySurroundings`). It lies in the corner, where the HUD has measured
that there is nothing to press (`notePage`). Where there is no room for all of it, it goes over
"Passport" and "Settings", which nobody needs while they are reading it, or beside the pad. It is
never over the pad or the button that puts it away.

**What is said and what there is to press are both there, whole.** On an upright picture the
words are under the buttons, and the longest there is is always there where nobody can see it
(`.sm-hud-longest`), so that no line that comes or goes moves a button under a thumb. Over
that are the pad and the buttons, one to a thumb, in a row that goes on to a second where
they are too wide for it. With high contrast on, every button has its name beside the picture
on it, the corner goes on to a second row sooner than off the edge, and a name too long for
where it is has a word or two of it there (`word`), which are always a part of what is read
out.

**On a small page it is the letters that grow, and nothing else.** At the largest there are
about twenty of them to a row on a phone 320 across. The margins, the pad and the pictures on the
buttons had grown with them, and of a line of what is said there was a dark strip left, with the
tops of some letters in it. How much room there is round a thing is `roomFor` in `ui/styles.ts`
now: as much more as the letters are larger where there is page for it, and on a phone what it
always was. Where that is not enough either (`isCramped`), what is said goes across the top of
the page, and everything under it is for what there is to press. It may lie over what is in the
corners there. A line is gone again in seconds, and those are pressed once in an evening. `mobile`
looks at the smallest phone there is both ways round, with and without the names, and asks of
each place that somebody can be in if the whole line is there and if each button can be pressed.

**And nothing to press is in the middle of an upright picture.** That is where whatever they
have leant in to look at is. The small buttons go two to a row there and not in one long one
(`.sm-hud-pairs`): the third of a row was in the middle exactly, over the moth that it was the
button for touching. With high contrast on they keep their row, because each has its name on
it and two of those are as wide as the picture.

**What nobody can see takes no room and no presses.** The eight sides of a s'more are eight
buttons for whoever has only the keys. They are painted when somebody tabs to them, and
until then they had an empty band across the picture to themselves, which stood the buttons
half-way up a phone and lay in front of the s'more on one held sideways: touching it did
nothing. They hang over the picture (`.sm-hud-bite`) and let every press through until they
are in use. They are beside the box at the foot of the screen and not in it, because that is
dimmed with a `filter`, and whatever has a filter is what anything positioned inside it is
placed against.

### 4.1c The camera has a neck

`scene/cameraMotion.ts` is pure and frameless: numbers in, offsets out, no
three.js, so the whole feel is unit-testable without a browser. Bob tied to
distance travelled rather than to time; roll into the turn; a landing dip at
each footfall; fore-and-aft lean from acceleration; a decaying impulse other
systems can kick; and **look lag on a real damped spring rather than an ease**,
because an ease can only arrive and a head on a neck arrives and then comes
back. The spring is integrated in fixed 1/120 sub-steps: at that stiffness an
explicit integrator goes unstable around a 30 ms frame, and a camera that
explodes on a stutter is worse than no camera lag.

**Every term scales to exactly zero under reduced motion** (spec §12), and the
tests assert that at zero the module is bit-for-bit the old inert camera. The
state still advances at zero, so turning the setting back on mid-session does
not jump, and a step is still a step: nothing dips, and it is heard.

**And with reduced motion, wherever the game takes somebody, they blink**
(`scene/blink.ts`). The bob and the sway were the small part of it. What was left was
being picked up, turned right round and set down in front of each thing after the last:
nine metres and most of a whole turn between the coals and the first bite, and a run in
along the trail before that. Their eyes close where they are, they are put there in the
dark, and their eyes open on it. Only cutting to it would be no kindness either: they
would be somewhere else, with nothing to say that they went.

- **It is asked in one place** (`blinkIfSent` in `World.tsx`): whether anything the game
  is asking of their head or their feet is new since the last picture, and whether it
  comes to more than a glance (`A_GLANCE`). Less than that eases, for everybody. So a new
  thing to do needs nothing of its own, as long as it sends people with `setOff` and
  `lookGoal` like the rest.
- **What they do themselves they see.** A walk of their own is a walk, a look round is a
  look round, and a press on something across the clearing still walks them over to it.
- **They get there by going there**, only all at once (`putThere`): the same walk, gone
  through in the dark a step at a time. So the stump is walked round and the ground is
  stood on, and it is the place everybody else ends up in.
- **The first black picture is only black**, and they are put there in the next. In one,
  a slow machine would show them the new place before their eyes had closed.
- The walk in is three places to stand in and look, one after another (`standsOnTheWay`).
- It is over the campsite and under every word (`MotionBlink`), so whatever is being said
  can be read through it.

**A look of their own is theirs to keep.** While the game walks somebody over to
something it turns their head to it. A drag or a look key puts an end to that, up to the
end of that walk (`lookedOn`).

**Turning drags whatever is bright** (`render/swing.ts`, `scene/Swing.tsx`). The
finished frame is copied, and every pixel looks back along the way it came as
the camera turned, over a tenth of a second at any frame rate. Only what is
brighter than what is there already is kept, so the fire and the stars streak and
the dark between them does not go grey.

- **What is in the hand does not streak**, because it goes round with them.
  Anything nearer than 95 cm is blacked out of the copy by its depth.
- **The flare asks the picture how much of the sun shows.** It reads nine places
  round the sun out of the same copy, so leaves, a trunk and a landmark all hide
  it by the right amount and nothing has to be asked of the scene.
- It is all drawn inside the frame's one `render()`. A second would put
  `gl.info` back to nothing, and the budgets are read from that.
- It is a kind of material of its own (§4.1s), so it is got ready two and a half
  seconds in, away from the picture, when there is already something to look at.

The vignette it reports reaches the screen as a **CSS custom property**, written
from the frame loop. A value that changes sixty times a second must not
re-render a React tree to move one gradient.

### 4.1d Five defaults that were doing the art direction

Three rounds of art review produced one finding over and over, in different
files, and it is worth stating as a category rather than five times as
anecdotes: **a render feature that is silently discarded looks exactly like one
that was never written.** A screenshot cannot tell a star field that was drawn
flat from one that was authored flat, or a culled mesh from a very dark one.
Every item below was found by measuring a mechanism, and none of them could
have been found by looking harder at a picture.

| What looked wrong | What was actually wrong |
| --- | --- |
| "The night sky is sensor noise — uniformly sized, uniformly bright dots" | `PointsMaterial.fog` defaults to **true**. The star dome sits past the fog's far plane, and three.js's fog chunk does not tint at a fog factor of 1 — it *replaces* the fragment colour. Every star was drawn at the campsite's fog colour whatever its magnitude. |
| "There is not one green pixel in the canopy" | Vertex colours multiply into albedo in the renderer's **linear** working space. The tone bands were ratios between sRGB *bytes*, so the same ratio was a much smaller step than intended. |
| "A hard-edged orange ellipse sits on the dirt" | A point light's `distance` is not a soft horizon: it multiplies the falloff by a window that reaches exactly zero at that radius with a discontinuous slope. |
| "No shadows, no sun angle at noon" | `shadowMap.enabled` was true and every prop set `castShadow`, but no *light* did. Then, once the sun cast: a directional light's shadow camera sits **at the light**, and the sun is placed 90 m out, so a `far` of 90 put the whole clearing on the clip plane. |
| "Midday and dusk are the same frame" | The gradient sky dome was a 420 m sphere against a far plane of 200, clipped in its entirety — and the flat background left behind is the dome's own zenith colour, so it looked plausible. |

A sixth belongs with them even though it is the harness rather than the
renderer: the contact sheet advanced a fixed number of minutes per shot and
captured `midday` twice, filing the second under `hour-dusk`, and left the
weather to the seed, which ran overcast for a whole run. **Nine weather states
were graded as one clear night with a different icon in the corner.** A harness
that samples reality at arbitrary moments has not covered anything; it names
the hour it wants and pins every scalar now.

**The rule this leaves:** when a visual is wrong, establish whether the pixels
you are looking at are the ones the code intended to produce *before* changing
the intent. Three separate rounds were spent adjusting art that was never
reaching the screen.

### 4.1e Aerial perspective is a law, not a palette choice

Distance fog resolves to the **horizon sky colour**, not to an independently
authored constant. Fog is the sky in front of an object, so a fogged object
converges toward the sky it is seen against and cannot overshoot past it —
measured before the fix, the far treeline on a clear night sat at luminance 32
against a sky at 9, warm, from no light source. Every distant tree in the game
was a pale cutout in front of a dark sky.

Each campsite keeps its own dark because the manifest's night **fog** colour
stands in as the night **horizon**, which is what it always was: the band above
the treeline at night is the haze. `daylight.test.ts` asserts the law rather
than the numbers, across three campsites, eleven sun altitudes, five
cloud covers, sunrise and sunset, and six ways to face.

Density is the other half. Fog starting at 2.5 m washes a clearing you can see
across; it starts at about a third of the draw distance, which leaves the
campsite unfogged and a tree at the treeline around forty per cent hazed.

### 4.1e-i What the sky bug actually cost, and what it did not

The dome is a `ShaderMaterial` that writes `gl_FragColor` itself, so it never
received `<colorspace_fragment>`, and its `Color` uniforms upload in the
renderer's linear working space. Every sky colour went into an sRGB framebuffer
as a linear number. The commit that fixed it said the ramp "had been retuned
twice against those frames, so two rounds of art direction were spent
compensating for five missing words". **The history does not support that, and
the narrower truth is more useful.**

Every `sky` stop was last changed in `2af69df`. The dome was introduced in
`84545ce`. Nothing in that table has moved since — so the sky stops were never
tuned against the broken picture and are not contaminated. `dc2cc5e`, the other
suspected retune, changed only the *blending* (`fog: mix(horizon, blended.fog,
0.25)`), which is the aerial-perspective law and not a colour choice.

What **is** contaminated is the six `horizon` stops, and they cannot be
recovered, because they were authored in `84545ce` — the same commit that
introduced the bug. They were born under it. There is no earlier version to go
back to; they can only be re-judged.

And the damage was never a uniform halving. `sRGBToLinear` is steepest near
black, so the loss ran with the value:

| stop | authored | what arrived | luminance kept |
| --- | --- | --- | --- |
| night | `#0c1119` | `#010102` | 6.5 % |
| astronomical | `#18202e` | `#020407` | 12.1 % |
| civil | `#36405e` | `#090d1d` | 20.8 % |
| sunset | `#d4703a` | `#a8290b` | 50.9 % |
| golden | `#c99a6e` | `#955228` | 58.0 % |
| day | `#bcc6cf` | `#80909f` | 72.1 % |

Two consequences, in opposite directions.

**The night horizon never existed.** `#0c1119` arrived as `#010102`, which is
black. §4.1e's whole argument — that fog resolves to the horizon so a fogged
tree cannot overshoot the sky it is seen against — was being applied at night
against a horizon that had been crushed out of the frame entirely. The law was
right and the value it resolved to was zero.

**And the best frame in the build has just changed.** An art director called
dusk and dawn "the most beautiful image in the pack". The sunset horizon they
were looking at was `#a8290b`, a deep ember red; the authored value that will
now appear is `#d4703a`, twice the luminance and considerably less saturated.
Nobody has yet looked at the frame that praise was about. Where the arrived
colour was black nobody can have approved it, so the authored intent stands;
where it was a real colour on a real screen, somebody looked at it and said yes,
and the authored name is not evidence of what they wanted.

### 4.1e-ii Being in a cloud

"On a bad one it closes to six metres and the fold becomes the entire world." Thick fog was the
distance of any other evening, and nearer. So overhead it was as clear as ever, with stars and the
edges of clouds, a tree that should have been going out of sight stood up dark against all of that,
and neither the fire nor the torch lit any of it. `render/mist.ts` is what it is now. Everything that
fades with distance, and everything that has the sky in it, asks there.

- **Past a certain thickness it takes over** (`inTheMist`): the weather called fog is all of it, a
  squall of snow is most of it, and rain and storms are none. The air, the dome, the water and the
  painted country come to one colour there, to the dot, so what has gone has gone. The sun or the moon is
  a place where it is a little paler.
- **How near it comes is for the campsite's file to say** (`weather.fogClosesToM`): six metres at Foxglove
  Fells on the worst night there is, by `cloud_base`, and thirteen (`FOG_CLOSES_TO_M`) where the file does
  not say. It is the same on every setting. "Fog stays at full quality at every tier."
- **What it does not let through, it is lit by.** The light of the fire is added up along the way from the
  eye as far as whatever is there (`mistFire`), for which there is a sum, so nothing is taken in steps. What
  is near has none in front of it, and whoever stands before the fire is a dark shape in a glow. What has
  itself gone in the fog keeps none of that light back, or it would stand there in outline.
- **The torch has a beam in it** (`mistBeam`): "a solid cone that ends". There is one place where a line of
  sight and the beam pass each other, and how near they pass there is all there is to know. In clear air
  there is no beam to be seen (4.1w).
- **It goes by, in banks, with the wind.** That is by the direction somebody looks in and not by the place,
  because what goes by is between them and whatever is there. For somebody who has asked for less motion it
  stands still.
- **Whatever is drawn with `fog: false` has to ask for itself**: `seenThroughIt` for a number each frame, and
  `fadesInTheMist` or `shadeInTheMist` for a material. Flames, sparks, steam, eyes, names, lamps and wires
  all do, and `mist.test.ts` goes through the source for one that does not. A soft shadow goes toward white,
  which is no shadow: while it stayed there were dark places in the fog with nothing over them.
- **What it has taken is not in a photograph** (`interaction/subjects.ts`). A picture of fog was one of every animal that
  was somewhere in it.

### 4.1f Near-plane geometry has to be looked at through the lens it is seen through

The first-person hand is the only object in this game guaranteed to be within
half a metre of the camera, and it has now been wrong three times in a row for
three different reasons — a slab, then a staircase — each time after reasoning
carefully about metres and centimetres. Every one of those attempts was correct
about the geometry and wrong about the picture.

Near-plane objects break the intuition that works everywhere else in the scene.
At a 68° lens a fist at 30 cm subtends a third of the frame; a part 3 cm nearer
the eye than its neighbour renders visibly *wider* than it, so a chain of parts
running back toward the lens draws a staircase whatever their real proportions
are; and a fist seen end-on has no silhouette at all, because the silhouette of
a hand is the gaps between the fingers and end-on there are none. None of that
is visible in a number.

So the technique, and it is cheap: **project the buffer geometry through the
game's own lens offline and look at the PNG.** A hundred lines — transform, a
pinhole projection at the real field of view, a z-buffer, flat fill from the
vertex colours, a stand-in box for whatever the hand is holding at the real
hold point, upscaled ×3 — renders the actual 426×240 frame in under a second,
with no browser, no build and no Playwright run that a concurrent agent can
corrupt. It found the defect immediately, and four candidate poses were tried
and judged by eye in about four minutes.

A third rule arrived later, from the same object. **When the question is a
value — is this too bright, is that too dark, does the food win the frame —
sample the pixels. An eye comparing two dark regions in a small image is not an
instrument.** Three readings of the finished bite shot were made by looking at
it and all three were wrong: that the fist was closed around nothing (the
sandwich sits at 58.4% across and 48.6% down, the hand at 65.8% and 64.6% —
they overlap, and the browser said so); that the hand was far too bright (the
fist averages rgb(60, 49, 43) against the s'more's rgb(163, 143, 118) — the
hierarchy was already right); and that the albedo therefore needed a fourfold
cut (it did not, and the cut pushed the forearm to rgb(16, 9, 8), a black shape
at the frame edge that fails D7 for no gain). A hundred-line PNG decoder that
prints the mean and peak of a rectangle settled all three in one command.

Two rules came out of it. Bake the presentation pose into the geometry rather
than applying it at runtime, so the thing under test is the thing that ships.
And once a pose is baked, **any test that measures the world's axes is
measuring the rotation, not the model** — the hand's finger-gap test, written
for exactly the defect that recurred, kept passing afterwards because a rotated
hand leaves world-aligned buckets empty and empty buckets read as gaps. It now
projects onto `handAxes()`. A test that passes for the wrong reason is worse
than one that fails.

### 4.1g The same bug, in the audio layer, three more times

`ARCHITECTURE §4.1d` recorded five render features that were computed and never
reached a pixel. The count reached ten before anybody thought to ask whether
the audio engine — never assessed by anyone, in a game whose tone is at least
half sound — had the same disease. It does.

- **Footsteps never played.** `FoleyKit.footstep` exists with five materials
  and their own grain specs. Nothing called it. `cameraMotion.ts` reports a
  `footfall` on the frame a stride bottoms out, under a comment reading
  *"Reported rather than acted on, so the audio layer can put a footstep
  exactly there"*, and no code outside that file read the flag. Measured: a
  fifteen-second render of a player walking at 1.4 m/s put the foley bus at
  **exact digital silence**, and the whole mix within 0.01 dB of standing still.
- **The `ui` bus has a volume slider and no sources.** `BUS_DESCRIPTIONS` calls
  it "Interface beeps and confirmations"; the beeps render on `machine`. The
  fader moves a `GainNode` nothing reaches.
- **Rain and snow have no sound at all.** The ambience builds wind, leaf,
  water, room-tone, insect and bird layers and no precipitation layer;
  `wetness` reaches exactly one term, the insect activity.

In every one of twenty gameplay scenes, `foley`, `ui` and `voice` render exact
digital silence.

**The pictures and the sound gave the same answer to the same question, which
is worth more than either finding alone.** Nine weather states were graded as
two images; measured, they are one sound — the ambience level spans 8.8 dB
across ten kinds and the spectral centroid spans 4369–4478 Hz, a 2.5 % spread,
because there is one wind layer and nothing else changes. A storm measures
**1.1 dB louder than a clear night** in the full mix, has *less* low end and
*fewer* transients, because the fire bus sits 13 dB above ambience and dominates
whatever the sky is doing. When a system fails identically in two independent
modalities, the fault is in the model and not in either renderer.

### 4.1h Grading a soundscape without ears

`tools/audio/soundscape.mjs` renders the game's real audio offline — a real
`AudioBridge` over a real `RitualState`, the shipping path rather than isolated
voices — into thirty-three named scenes, each producing a WAV, a log-frequency
spectrogram, an envelope plot and a JSON of measurements. Twelve of them are a
night at each campsite, and each far-off sound (§4.1ai) is one more, for whoever
asks for it. It needs no browser: `apps/web/src/audio/offline.ts` is a pure-TS
WebAudio simulator.

**What it cannot do is listen**, and that limit has to travel with every number
it produces. It reads spectra, envelopes, autocorrelations and synthesis
parameters. A looping tail, a missing low end, a click at a buffer boundary,
two layers fighting for the same octave — those are plainly visible. Whether the
campsite *sounds* cozy is not, and a report that implied otherwise would be the
same category of lie as a screenshot captioned with the wrong weather.

Two limits are structural and apply to every figure. HRTF is rendered as equal-power
panning, and next to that a browser has whatever comes from somewhere about four
decibels louder below 400 Hz, and duller on top. And it is rendered at 24 kHz, so
nothing above 12 kHz is measured at all. `tools/audio/record.mjs`
(`npm run audio:record`) has neither: it is the game in a browser, with something
listening between it and the speakers. It takes as long as it lasts, so it is for
making sure of a few things and not for asking a hundred.

There was a third, and the worst fault the sound ever had was behind it. A
`ConvolverNode` came out of it as silence, and it said so under every number: nothing
measured had been through a reverb. So nobody knew that at three campsites the fire
came back out of the rock ten decibels louder than it was. It is worked out like any
other node now. **What an instrument says it cannot do is where to look next.**

One methodological result is worth more than any single measurement. The loop
detector scored **0.95 on a single non-looping noise buffer** — a stationary
envelope correlates with itself at every lag — and was only caught because the
run included a control scene with a known answer. Without it the report would
have said the fire loops, at a moment when the instrument could not tell. **An
instrument used on a question it has never been calibrated against is not
evidence.** Every scene set now carries controls: a single non-repeating buffer
as a floor and a deliberately looped one as a ceiling.

### 4.1i The ground had no colour of its own

Three complaints turned out to be one fault: snow that fell without landing, a
night floor crushed into a few grey steps, and ten weather states that left the
same ground behind.

`MeshStandardMaterial` gives every non-metal a fixed 4% reflection that ignores
the surface's colour. The forest floor is a dark paint multiplied by a tile
whose mean is 0.034, so its own reflectance was around one per cent and the
fixed term was most of what reached the screen. Everything painted on the
ground was correct and invisible. Three things follow, and all three are in
`Campsite.tsx` and `ps1.ts`:

- **Sheen is a property of the material.** `createPs1Material({ sheen })` scales
  that reflection, and `setSheen` changes it as the ground gets wet. Dry litter
  keeps 8% of it, soaked litter 65%. It is a patch on three's shader source, so
  `apps/web/test/sheen.test.ts` fails if an upgrade renames what it hooks.
- **On a floor it belongs to what stands up out of it.** Given to every dot alike,
  the moon in wet ground was a grey sheet with nothing under it, and the sun a white
  one. `glints` is how bright a floor's tile is on the whole and how much of the
  sheen is on all of it; the rest goes to the dots that are brighter than that
  (`GLINTS`), so what shines is the crest of the sand and the top of the leaf, in the
  floor's own pattern. Beyond some twelve metres, where a dot of the picture is many
  of the tile's, it is that share of all of them. A new floor is held to having some
  of each by `groundTiles.test.ts`.
- **Ground paint is lifted past the tile.** `GROUND_GAIN_*` and
  `SNOW_ON_GROUND` are linear multipliers well above 1. Each tile's own mean
  colour is divided back out, and the same little bit of brown left in at every
  campsite (`EARTH`), so a salt flat is grey-violet and a mesa is red rather than
  both being dirt.
- **The night gain is normalised per campsite.** Manifest ground colours differ
  by 4.5 to 1 in linear light. A gain tuned on one site has to be checked on the
  palest.

Snow on what stands about is paint too, and not a white light from above, which
only makes rust into bright rust. `LYING` in `ps1.ts` is how much there is, for
everything at once, and `holdsSnow` is how much of it a material keeps; the shader
lays it on what faces up, a texel at a time. A new thing that stands out in the
weather says `holdsSnow: 1`. The litter has its own (`thinLitter`), because snow
fills the hollows between leaves before it covers them. Where it lies first is left to
chance, a scrap at a time, and `flecks` is how many scraps there are across a sheet. There were
64 on everything, which on a slab that somebody stands over was camouflage, in patches of four
centimetres. What is looked at from near has them as small as its paint.

**What is multiplied into the picture is a factor and not a light.** The soft shade under each
rock and log, and under the machine, is multiplied into the ground (`ContactPools`), and white is
what changes nothing. It was tone mapped on the way like everything else is, and that takes white
down to three quarters: so all of each square was dark, out to its edge. It says `toneMapped: false`
now, and `e2e/invariants.spec.ts` asks that of whatever else is ever multiplied in.

Two rules for the next person who touches this:

- **Anything read from `weather` in `useFrame` must be computed in `useFrame`.**
  The simulation mutates it in place, so a value derived during a React render
  is a snapshot of an older sky.
- **Suites that measure light must pin the date** (`pinNight` in
  `e2e/helpers.ts`). The sky is the real one, so an unpinned brightness test
  passes or fails with the phase of the moon. CI did exactly that.

An instanced mesh placed by an effect needs `key={meshKey(...)}`. See
`scene/meshKey.ts`; without it the litter ends up in the fire.

The litter and the trodden ground lie on the terrain, and there are three rules
to that, each of which was broken at every campsite at once:

- **What lies on the ground is made of the ground's own triangles**, a centimetre
  and a half up. A wheel of its own, however fine, goes under between corners.
- **Where one gives way to another is worked out in the shader** (`thinLitter`),
  a scrap at a time, and not at the edge of a polygon, which is a straight line.
- **A scale is divided out once.** It was done in the geometry and again on the
  texture, and each half of that was right. `e2e/ground.spec.ts` measures texels
  to a metre with both of them in it.

**What it is made of is `render/groundTiles.ts`.** Each campsite's file names its
ground and gives it a sentence, and there is a painter for each name: needles,
moss over cedar litter, granite with gravel in its joints, rippled sand, salt in
plates. It is the largest surface in the game and for a long time all twelve were
pine needles. Four rules, held by `apps/web/test/groundTiles.test.ts`:

- **A tile has grain and no level.** Every one is brought to the same mean light
  and says what its mean colour is, so that a new one cannot relight a campsite or
  change the hue of its floor. What that costs is that a tile is painted in
  colours that look wrong by themselves: brown litter showing through green moss
  has to be painted nearly olive, because the moss's green comes out of it too.
- **Nothing is one texel.** Three centimetres of pale ground with nothing pale
  beside it is a dot, and a dot in forty is confetti. Strokes, lumps with a lit
  side and a dark one, ripples, plates.
- **It meets itself.** Everything drawn goes over the edge and comes in at the
  other side.
- **It is painted into bytes and not onto a canvas**, so a test can look at it.

The small stones lying about are the campsite's own rock and the twigs are few
where there are no trees (`STICKS`).

### 4.1j What is past the trees

`scene/skylines.ts` holds the country round each campsite as a function: metres
of height, and a colour, for any point out to forty kilometres. It is the
horizon each environment's file describes. `render/skyline.ts` paints it once,
at arrival, into a strip four and a quarter texels to the degree, together with
which way each texel faces, how far off it is and how high. Everything else
happens when it is drawn, so the same strip is right at noon, at dusk and under
snow.

- **It is behind the scene and in front of the stars.** The strip hangs at 165 m,
  the moon's halo at 175 and the stars at 180, all of them centred on the eye.
- **Honest colours in honest light.** The campsite's own ground is tuned for
  the eight metres round a fire and the hills are not. `render/outskirts.ts`
  carries the ground from one to the other with distance, which is what hides
  the join. `LAND_EXPOSURE` is the one number that ties the two together.
- **The air is a law here too.** `airBetween` adds haze by the metre and ground
  mist by how much of it the line of sight goes through. Each campsite says how
  clear its air is and how deep its mist lies.
- **A named thing on the horizon is on the bearing of its landmark**, so the
  butte you are told about is the butte you walk toward.
- **A hill is gone over at the grain it is seen at.** Each column of the strip is
  painted walking away from the eye, and where one stride of that is a steep piece of
  land, one spot of it was every row it covers: streaks straight down, over a fifth of
  the land at Longlight Shore. A stride like that is gone over again in eight.
- **What stands out there is two dots wide and stands on the land.** One dot is not
  there from everywhere, and a place picked from a map had the lighthouse's foot in the
  sea behind its own cliff. `onTheSkyline` looks along the bearing for where the land is
  highest against the sky, and `betweenColumns` puts it astride two columns.

### 4.1k Water is whatever is on the other side of it

`render/water.ts` has no colour of its own to set beyond a little peat or silt.
For every pixel the surface leans the way its ripples lean it, the line of sight
goes off it, and what it meets is what is drawn: the sky function, the land
strip, the wood, or the fire. The mirror strengthens along the surface and the
bed shows through from above, by how clear the file says the water is.

- **The wood is a map.** `render/woodMap.ts` paints the clearing from above, 256
  squares across: how high whatever stands there goes, how low it comes, and
  the ground under it. The shader walks a reflected ray over it. The trees in it
  are the planted ones, so a tree and its reflection meet at its foot. A planar
  reflection pass would have cost the whole draw-call budget again.
- **Stars and the Milky Way are moved, not mirrored.** `drownPoints` and
  `drownWash` put each one where on the surface you would see it, and only on
  water that is lying still enough.
- **An animal in it is drawn twice** (§4.1x). The water works out what is in it
  from what it knows, and nobody has told it about a loon.
- **The sun and the moon lay a road on it.** Still water is one mirror and shows one of
  them. Any other is a great many, and each that is turned to you shows you all of it, so
  what you get is a road from under the light to your feet, longer and wider the rougher it
  is (`glitter`). It is no brighter than what is at the other end of it, and less by as much
  cloud as there is in front of that (`roadOf`). The hills and the wood get in its way.
- **A creek is cut, and a lake goes on getting deeper.** `bankDistance` in the simulation is
  the only account of where water is and `basinFor` of how deep, and the terrain, the mesh,
  the shader, the planting and whoever is standing in it all go by them. The shader had a
  depth of its own once, so a lake looked deep that was up to your knees wherever you went.
  Nobody goes in further than the top of their legs (`tooDeep`), and there they go along it.
  The channel used to be cut to a fifth of its depth, so the four creeks were under the
  ground. `water.test.ts` asks at every campsite whether there is water in it.

### 4.1l Stones

`scene/stones.ts` lays them in company: a big one, one or two against it, and
chips on the side it came down, sunk by a third, in the rock that campsite has.
Where a file says silt or salt there are none.

### 4.1m Hands, and what is in them

`render/tubes.ts` runs a ring along a line and makes a shut, outward-facing
solid of it, laid across one cell of a painted sheet. A finger, a forearm, a
stick and a log are all that. `render/hand.ts` poses two grips against the thing
they hold: a pinch round a s'more, and the way a fork is held along a stick.
`render/firewood.ts` cuts every piece of wood in the game, on one sheet of bark,
split face and sawn rings.

What the player holds is placed from the camera and not in the world:

- **The s'more** (`scene/arm.ts`) is brought up, bitten, and taken down with the
  eaten side turned out of the fingers. The bite is the model's the moment it is
  asked for; the arm only decides when it is seen.
- **The stick** (`scene/roast.ts`) runs from the marshmallow, which is where the
  simulation says, back to the player's right hand. The head leans in over the
  coals (`roastEye`); the feet stay where the fire stops them. Only the person
  whose hands are busy is moved: `ritual.stage` is what *this* player is in the
  middle of, and somebody else's roast is not it (§6.1).
- **The marshmallow** (`render/marshmallow.ts`) is a texture painted from the
  model's thirty-two patches. The model keeps it upright and heats it from the
  side; on the stick it lies down and is heated from below. `turnOverFire` is the
  one place that turns one into the other.

A piece of wood in the pit is drawn at *minus* its bearing. The simulation's
angles run from +X to +Z and `rotation.y` runs from +X to −Z, and every wrong
way round found in this renderer has been that. `lying()` in `packages/sim` says
how a piece lies for how far it is propped, and `layWood` draws it.

These are tested by looking: `test/raster.ts` draws the real geometry from the
real eye with a depth buffer, and the tests ask how much of the marshmallow is
in the picture, whether anything is in front of it, and whether the arm goes all
the way to the edge of the frame.

### 4.1n Where somebody stands, and what they look through

`scene/framing.ts` is the whole of the direction in this game: where the feet go
for each part of the evening, which way the head turns, and the lens. Each of
the close stages has two lenses, one for a frame that is wide and one for a frame
that is upright. `App`, `World` and the tests all ask it, so a stance and the
shot it was chosen for cannot come apart, which they had.

- **On an upright phone the look is lower over the coals** (`roastLookUp`).
  Anything said goes across the whole width of the bottom of the picture, and
  went across the marshmallow for as long as it was up.
- **A place to look is not a place to walk to.** `MoveIntent.watching` turns the
  head and leaves the feet alone. A tapped destination is handed over once and
  dropped when it is reached or given up on. It used to be kept, and anybody who
  let go of the stick was walked back to it.
- **A walk goes round what is in the way** (`ways.ts`), to a job or to anything
  that is pressed. It is a straight line if one will do. Otherwise the ground is
  gone over once, a quarter of a metre at a time, and what comes of that is
  pulled tight into the few places to turn. It was straight at the thing, or
  round one obstacle at a time, and one press in twenty ended in the corner
  between a log and a freezer with their feet going. An animal still goes round
  one thing at a time (`wayRound`).
- **It ends with their eyes on the thing** (`Goal.at`, `lookTo`). Somebody who comes
  at a radio round the end of a log arrives facing the way of their last step, and
  on a phone what they came for was then under the words at the bottom. What to look
  at belongs to the place that is being walked to, so it goes when that does.
- **How near is near enough depends on the lens** (`nearEnough`). The head stops
  turning when it is almost on what it is turning to. A degree short is nothing
  on foot, and at the reveal it is a fifth of the way across a phone.
- **The head holds still over close work.** Breathing moves the view by up to
  seven millimetres, which is nothing across a clearing. On the stump it slid
  the plate three centimetres under a pointer that had not moved, and a piece
  let go of slowly landed beside it. `cameraMotion.ts` takes out most of the
  breath while they build, and while they look at what came out of the machine.

### 4.1o The table

The stump, the plate and the lantern are there for the whole visit
(`scene/Bench.tsx`, `render/bench.ts`). Building on it is direct:
`interaction/benchControl.ts` finds the spot on the stump under the pointer
through whatever lens is on, takes up the next piece there, and puts it down
where it is let go. A mouse carries a piece a little way up off the wood, and a
tap puts one exactly where the finger was.

From the end of August until late December the keyboard was the only way to do
this, and every test passed, because every test called the action and none of
them moved a pointer.
`e2e/hands.spec.ts` builds the whole thing with a mouse and then with a finger,
and presses only what is on the screen with nothing drawn over it.

`scene/carry.ts` then has the finished s'more in the player's hand between the
plate and the tray. It used to be nowhere for as long as that walk took.

The stump is to one side of the way in. It was straight between the trail and the
pit, so in the first picture anybody saw, the fire was coming out of the top of
it. `LAYOUT.assemblyTable` is the only place that says where it is.

### 4.1p The SM-01

- **What is pressed is where it can be seen.** `render/controlDesk.ts` puts the
  readout, the lamp, the three programme keys and the confirm on a desk above
  the door, because all of them are used with the door shut and they had been
  behind it. `scene/machineControls.ts` says how big each one is to a finger and
  which one is next, and that one is lit. The tray is a shelf seen from nearly
  level, a couple of dozen pixels deep on a phone, so with a s'more in hand the
  whole of the open mouth takes it.
- **Lettering is painted no finer than it is seen.** `render/machinePrint.ts`
  sets the sign, the plate and the readout by the pixel. At twice the texels,
  nearest sampling keeps whichever half of a letter it lands on.
- **The inside is a freezer** (`render/chamber.ts`): a pressed liner, the cold
  plate's pipe, rails and a punched tray.
- **Frost is a drawing of when.** `render/rime.ts` works out once, for each place on the
  window, the door and the cabinet, when it freezes and when it is clear again, and painting
  it is asking every place in turn. It lies on the front of the glass. It had been behind it,
  and the glass is smoked.
- **No two campsites' machines freeze over alike.** `machine.frost` in a campsite's file is the
  sentence beside it (`frostNote`), done. It says if it grows in ferns from the edges in, comes
  all over at once like breath or spreads from the middle in an oval; what colour it is; when
  it comes, and how soon on a very cold night; which sides of the cabinet it gets to; how long it
  stays; and whether it goes to nothing, to drops, down in runs or off in sheets. It says what is
  there before any of it as well: a bloom at Ashfall Barrens, a line of salt at Mirror Flats
  that the water takes along, a chalk mark at Copperline Halt that goes for the evening. A test
  takes each of them through a run and wants to be able to tell every two of them apart.
- **It is the outside, and nothing that comes out goes by it.** How frosted a s'more is goes by
  how cold it got in there (`MachineState.frost`), which is the same everywhere.
  `packages/sim/src/frost.ts` steps the other (`MachineState.outside`).
- **Its times are for the programme that most people press.** The freeze begins at 0 and is over at
  1, and as long as the door is shut a second of it is as long as the programme makes it. So
  what is on the door when it opens is what the file says, whichever of the three they chose.
- **There is as much new to see in the last ten seconds as in the first.** A fern has one tip to
  begin with and a hundred later on. Frost that came at one speed was nothing for ten seconds and
  then everything.
- **One sheet of it is painted in a picture, and each has its turn**: the door, the cabinet, the
  chamber. In the same order every time, a slow machine only ever got to the first of them,
  and the frost stopped at the edge of the door.
- **Somebody who is having the picture read to them is told what it does** (`describeFrost`), once
  when it comes and once when it goes. Nobody else is, because they can see it.
- **Each stands on what its campsite's file says it does** (`machine.stands`, `render/settled.ts`): a pad
  that was poured before there was a machine, four slates, boards, raked gravel, two sleepers, a steel
  plate bolted to the rock. It was one cabinet set down twelve times, and where it met the ground there
  was a ruled line. Nothing that has been out of doors for thirty years meets the ground in one.
- **Its sheet is a plan.** What there is to see of something that lies on the ground is seen from above. The
  middle of that plan is under the machine, where nobody can look, so what lies on the top of the
  machine is painted there. All of it is one sheet and one thing to draw.
- **What has blown up against it is the floor.** Sand, dust and salt are heaped there, and a heap with a
  colour of its own was a lamp by night, because the floor is up to ten times as dark as it is by day.
  `heapedAgainst` is only the shape. `createGroundCoverGeometry` takes it in with the trodden ground
  (`heaped`), and so it is wet when that is, and white, and has footprints in it. What is not floor is
  darkened by night as well (`dark`), and what is white by day the most.
- **A board has one top.** What is painted on top of it had a second top half a millimetre under that,
  which belonged to its sides, and with every corner snapped to a grid it was now the one that was seen
  and now the other. `settled.test.ts` looks straight down on all twelve for two faces closer than three
  millimetres.
- **What the weather has done to the paint is two numbers** (`machine.weathered`): how much of the side
  that faces the fire the sun has bleached, and how far the rust has run. What splashes up the foot of it
  is the colour of the ground there (`floorByDay`). It has a chance of its own, so no machine has lost a
  scratch that it had.
- **And what somebody did to it is there** (`machine.shows`): the spare fuse wired to the handle, and the tally
  inside the panel. The tally has one more stroke on it for each s'more that whoever is playing has had out
  of that machine (`madeBy`). It is asked once, as they arrive: whoever keeps it does that when nobody is about.
- **What is on the tray is not what is in the hand.** `ritual.onTray` is the one
  that is waiting, and `ritual.sandwich` is the one they have or had last. Taking it
  is what moves it from the one to the other, and only a machine with nothing on its
  tray makes another. While they were one thing there was one s'more in an evening.
- **It never stops being a machine.** It is stepped whatever the ritual is doing, so
  it warms up, goes dark and falls quiet once it is empty, and a step of that costs
  nothing (`isAtRest`). Its door stays the way they leave it (`machine.ajar`), and
  opens by itself only for a s'more that is on its way to it. It takes nothing but
  one of those, and `reset` is refused while there is one inside.
- **What a hand does to it is heard for one step.** A hand is on it between two steps
  and everything that listens does so after one, so `machine.events` lets go only of
  what has already been there for a whole step (`machine.heard`). Whatever reads them,
  or anything else that lasts one step, reads them on every step and not once a
  picture: a picture can be several.
- **From further off than an arm it is the way over to it.** `reachesMachine` is asked
  by the feet and by the controls, so a press is a walk or a press and never both.

### 4.1q Every lamp is there for good

three.js writes the number of lights into every lit shader. Mounting a lamp with
the thing it lights therefore rebuilds the whole picture, and the picture stops
while it does. So the lights never change: nine point lights, two spots and two
directional, mounted once, mostly out, and at Pine Hollow one point light more, which
is the sheet when it is lit (4.1ac). `scene/HandLights.tsx` carries three of
them to whatever is in the player's hand. The sun and the moon stay in the scene
while they are down, and only the drawing of the sun's shadow stops: taking them
out stopped the picture for three and a half seconds at every sunrise.

A lamp that is out costs the same to add up as one that is lit, which with all of
them mounted was a third of the frame. `LIGHTS_THAT_REACH` in `ps1.ts` works out
how much of a light arrives at a pixel first, and does the rest of the sum only
if that is something.

The same goes for anything else the shaders are built from. **Tone mapping,
shadows and exposure are given to `<Canvas>` and nowhere else**
(`rendererSettings`), because react-three-fiber puts its own answers back
whenever the component round it renders. Set on the renderer by hand, they lasted
until the first change of stage, and the devices that shadows are switched off
for had them switched back on. `e2e/invariants.spec.ts` reads the count of
lights, the tone mapping and the kind of shadow at every stage and fails if any
of them has changed.

### 4.1r Things that are made of specks

- **What falls, falls round whoever is looking** (`scene/falling.ts`). Rain and
  snow used to stop thirteen metres from the fire.
- **A gale carries what is lying about** (`scene/Blown.tsx`): the leaves, needles
  or ash of that campsite's own ground, in the material everything on the ground
  wears, so they are dark in the dark and light up going past the fire. It was the
  rain's streaks in tan, and the picture looked scratched. The flames and the
  sparks take their lean from the same wind as the trees.
- **A bite drops crumbs** (`scene/crumbs.ts`), as many as the simulation says that
  bite shed, with chips of chocolate among them when it snapped. They fall and
  lie where they land; under reduced motion they are simply lying there.
- **A spark covers what is behind it and is not added to it.** In the dark that is
  the same thing. Against a day sky, orange added to blue is white. It is never
  more than two dots of the picture, however long the lens, and a low fire throws
  fewer and not fainter ones.
- **Their size is in metres through the lens in use** (`pointSize`). three.js
  makes a point smaller with distance and takes no account of the field of view,
  so when the lens narrowed everything grew but the sparks.
- **They are never culled.** three.js measures where a cloud of points is once,
  the first time it is drawn, and leaves it out of the picture when that place
  is out of view. The cold air at the reveal began as a point at nothing and was
  never drawn at all, and the sparks went out when somebody looked up from the
  fire. Anything whose parts are moved each frame has `frustumCulled={false}`,
  and the invariants suite looks for any that has not.

### 4.1s The first picture

Nothing can be seen until every different kind of material in view has been got
ready, and once the page has loaded that is most of what anybody waits for. So
there are as few kinds as there can be.

- **Everything painted is one shader** (`createPs1Material`). The tiers of §4.2
  are the same shader with other numbers in it. So is whether a thing has a
  colour of its own at each corner, or glows in some places and not in others,
  both of which three.js would write another shader for. It does mean that every
  one of these materials says `vertexColors: true`. Which of them mean it is
  `userData.uPainted`, and that is what anything checking them has to ask.
- **Added light is drawn once.** Of anything see-through and two-sided three.js
  draws the backs and then the fronts, each with a shader of its own. A flame or
  a star comes to the same in any order, so those set `forceSinglePass`.
- **What the first picture needs goes in a layout effect.** An ordinary one runs
  after it. The wood used to be put in by one, and the camera used to start on
  the ground and ease up, so the game opened on a bare campsite seen by somebody
  lying down. A fast machine shows that for one frame and a slow one for a
  second.

That is 17 kinds where there were 27, and the first picture after 5.0 seconds
where it was 6.7, on a machine with no graphics card. The landmarks have since
taken it to eighteen and about a third of a second more. `e2e/invariants.spec.ts`
holds the first picture to the one that stays, and to those eighteen: the next
new kind has to take the place of an old one. Or it can wait. The sheet at Pine
Hollow wants a kind of its own only once somebody has hung it, so it starts out in
the poles', and its own is got ready three seconds after the picture is up
(`compileAsync`), which is before anybody could have walked over there.

### 4.1t The finished s'more

`render/smore.ts` makes five flat solids, one to a layer, painted a texel to the
millimetre, which is as near as anybody gets to it.

- **A bite is a hole in the edge**, with teeth marks round it, cut through all
  five layers in the one place. The simulation says how much has gone from each
  of eight sides. Drawing that as how far out the edge goes in each direction,
  which is how it was done, can only make a narrower s'more.
- **Every straight piece of an edge is cut against every other**
  (`whatIsLeft`), and two that cross are cut at the same spot, so nothing can be
  seen between them. When two bites meet and take a corner off, only the piece
  in the fingers is kept.
- **It is asked whether it is a solid.** `smore.test.ts` wants a face on both
  sides of every edge, every face wound the way it says it faces, and as much
  inside as its area times its thickness. For four months it was inside out:
  what was drawn was the far side of it, and a tap on it bit the side nobody was
  looking at.
- **A press on it is a bite, and is nothing else.** One finger looks round, walks
  and eats, and what is in the hand is in the way of the ground behind it. Which
  of those a press is, is settled by where it landed (`onTheSmore`) and not by
  what is under the finger when it lifts, because by then the s'more has moved.
- **Nor is anything else that is pressed the ground behind it.** The finger lifts
  before it is a click, so by the time a thing in the world hears of it that
  ground has been taken for where they want to go. `footwork` in `World.tsx` takes
  it back: within reach nobody goes anywhere, and from further off the walk is to
  the thing. Whatever new can be pressed goes through it, or through
  `touchIfInReach`, which does.

### 4.1u The coals

`render/coals.ts` is a low heap of broken charcoal on one 64-texel sheet, one
draw call and under 900 triangles. A face is six texels across, because from
standing height a coal is about five pixels: at fourteen, what reached the screen
was one texel in three of them, which looks like confetti.

- **What glows is a table look-up.** Each texel has a heat it reaches when the bed
  is at its best, and twelve times a second that is put through sixteen colours
  by how hot the simulation says the bed is and how much ash is on it. Nothing is
  drawn again but one small texture, and there is no shader of its own to build.
- **The middle is alight all over, and the edge is black with a split in it.** A
  bed that is black on top everywhere has too little that is bright, however
  bright it is.
- **A dusting of ash hides next to nothing, and banking it hides nearly all.** In
  proportion, ten minutes' ordinary ash took a fifth of the light away.
- **They light the ground from 20 cm up**, not from among themselves, where the
  light burnt out the one beside it and only grazed the ground.

`hud.spec.ts` holds them, like the flames, to being brighter than anything in the
interface, in the clear at night, at midday, and in snow at dusk.

### 4.1v Landmarks

Sixty-three things are named in the catalogue and described in a sentence each. Four
are trees and are grown with the wood, two are lights on the horizon and are
painted there, and the other fifty-seven are modelled, one builder to a sentence,
in `render/landmarkModels.ts`. (One of the trees is hollow, and what is inside that
is modelled too: 4.1an.) They share one 320-texel sheet
(`landmarkSheet.ts`) and one material, so each is one draw call, and another if
it holds water, steams or hangs a wire. `Made` (`landmarkMaker.ts`) is the kit
they are put together from: a post, a plank, a boulder, a wall, a cloth.

- **Where a thing stands is data.** An entry's `stands` says it the way its
  sentence does: so far out along the trail, so far back from the water, behind
  the machine. `placeLandmarks` in the simulation puts down the ones that are
  exact first and finds room round them for the rest, clear of the way in and of
  the way down to the water. What belongs `beside` another is put down with it, and
  nothing gets into the room that it will want: the bent pine is over the tub
  wherever the tub is.
- **What is there every evening is in the same place every evening.** How wide a
  creek is goes by the evening, from three quarters to five quarters of what its
  file says, and so does how much firewood there is, and what has been found
  already. Nothing may be put clear of any of those as they are tonight. The
  landmarks, the trees, the stones and the fallen trunks go by the creek at its
  fullest (`inSpate`), by where the wood is kept, and by everything there ever is
  to find. All the trees come out of one stream of chance, and a place that is
  refused uses some of that up as well, so one pine that stood too near tonight's
  creek had half the wood somewhere else on the next visit. What crosses a creek
  is as long as it needs to be (`Spot.widestM`), the stones in one are as far
  apart as it mostly is, and it is the water that comes up to them or goes down.
  `campground.test.ts` holds every campsite to that on four evenings. What grows
  low is the exception: how much of it there is goes by the evening on purpose.
- **One model says everything about itself.** What is drawn, what stops you
  (`stop`), what you can stand on (`tread`), what nothing may be planted on
  (`clear`), where it holds water, steams or swings all come out of the same
  builder. The simulation is given the plan of it and never a second
  description, so a wall cannot be drawn in one place and walked into in another.
- **Its feet are on the ground that is drawn**, and yours are on the ground that
  is simulated. Those differ by some centimetres between the corners of the
  terrain, so everything goes a little way in.
- **Some are two things with a gap between them** (`wings`), and what else is put
  down keeps off both. Taken for one thing in the gap, the two great cedars had
  something shut up inside a trunk on one visit in four.
- **Nothing grows through it**, or up through the boards.
- **What is the floor is drawn with the floor.** The sand against the big log, the
  dunes at Ashfall Barrens and the moor going on over the peat are `m.drift(...)`: rows
  of places across a heap. The landmarks' sheet has a light of its own, which does not
  change with the hour, so sand that was painted on it was a pale patch at night. A heap
  has the ground's own material and the ground's own picture, where that would be if it
  were flat, and what shows that it is one is how it is lit. Where the wind has done it
  (`blown`) the picture is the fine of that ground in ripples, with no stones in it. The
  very same rows are what you stand on (`Deck.heap`), and where it is `grown` what grows
  round there grows on it, as high as it is (`earthOver`).
- **No dot of it is much bigger than a dot of the ground.** Stretched over a boulder as
  tall as somebody, the sheet's stone was in dots as wide as a hand. Past five
  centimetres each face of a stone gets a piece of the cell to itself (`rock`, `bare`).
- **What is thinner than a dot is a line.** The windmill at Sweetgrass Coulee is an outline
  against the sky from the fire, and is climbed with two hands, and is made of bars that are
  less than a dot wide from twelve metres off. So each of them is there twice (`Made.bar`): with
  sides to it, which is drawn from as near as that, and as a line a dot wide and darker than any
  sky, which is all there is of it from further away. Its wheel is turned by the wind there is,
  and by nothing at all when there is none (`scene/Windmill.tsx`).
- **What is to be seen against the sky has nothing in front of it** (`stands.outlined`).
  "Silhouetted against every sunset and every lightning flash": no other landmark is put down
  between it and the fire, and nothing that grows to three metres or more is planted on that
  line, on either side of it. A fence that goes on for ever is kept off all the others the same way
  (`stands.runs`), because it went through the tower at one campsite in seventeen.

`landmarkModels.test.ts` asks of all of them, at three camps of every campsite:
is it on the ground, is it within its triangles, and can somebody who starts at
the trailhead walk to it and step on to it by the rules they really walk by,
which is a flood fill over `footing`.

### 4.1w The rod and the torch

Both are placed from the camera, like everything else that is held (4.1m), and
both are made in `render/kit.ts`. `scene/Rod.tsx` bends the rod towards the float
by how hard the line is pulling and turns the reel as they wind, and backwards
when the fish takes line, so how it is going is seen before it is read.
`scene/Torch.tsx` starts the beam at the torch's own glass. In clear air it is only what
it falls on that can be seen. One that could be seen itself was always looked at from
behind, and was a disc on a stalk. In thick fog there is one (4.1e-ii).

The head twists wide, then narrow. At the one campsite whose file says its
flashlight has an ultraviolet setting and that nobody tells you so
(`ActivityEntry.ultraviolet`), it goes round one further, and the button says
only that it will.

### 4.1x Animals

Sixty-five kinds are named in the catalogue, with a note each about what they look
like and what they do. Sixty have a body. Three are clouds of something, and two
are never seen, because their notes say so.

**The simulation says where, and the picture says how.** `wildlife.ts` decides who
comes and what sends them off. `haunts.ts` is the rest of the note in numbers, an
entry's `haunt`: on the ground or a branch or a trunk or the water, by which
landmark, how far from the fire, how fast, and how many. The browser hands the
simulation what is really there to sit on (`scene/country.ts`), out of the same
trees and stones and landmarks that are drawn, because a bird a hand's breadth
off the end of its branch is worse than no bird, and a map of how high everything
else that grows there is, because a wren in the ferns is no bird either. An animal
is then always on its way along a few stretches, each with its own way of going. Without a country, which
is how the service and most of the unit tests run it, it comes in on a line.

**The edge of the water is where the water comes up to** (`edgeOf`), and not the bank. At a creek
that is nearly one thing. At the sea the waves break three metres further down, and a flock that
went along the bank was running along the top of the beach.

**A body is one skin over a few joints** (`render/animalMaker.ts`). There are three
builders: four legs (`animalQuads`), feathers (`animalBirds`) and neither
(`animalOthers`). What makes a fox of the first is numbers and a coat. The bending is
done in JavaScript, thirteen times a second, because a skinned mesh is one more
kind of material before the first picture (§4.1s) and three animals are nothing.

- **One kind is one draw call, however many have come** (`scene/party.ts`), and
  another in the water. The first of a flock goes where the simulation says. The
  rest do what it did a moment ago, a step to one side, or on another branch. At the edge
  of the water each keeps as far from it as the first does, and goes up and down over its
  own ground.
- **One small sheet to a campsite.** A block is painted when the first of its kind
  comes, and most nights most of them do not.
- **What is small is drawn larger than life** (`largerThanLife`), up to one and
  three quarters. At 240 lines a wren across the clearing is four dots, and four
  dots of wren is a stone. Nothing as long as a squirrel is helped at all.
- **An eye is a light and is not added to what is behind it.** A green eye on a red
  fox came out yellow. Two eyes are kept two dots apart for as long as either
  can be seen, because one dot in the dark is a spark.
- **In the water, the same corners are turned over** about the top of it and
  brought up along the line of sight until they lie on it (`Party.mirror`), which
  is the same place on the screen and needs no second look at the scene. Whatever is
  swimming goes in rings, through the same twelve the skipping stones use.
- **What goes on at the fire weakens with distance** (`carries`). It did not, so a
  good fire frightened a moose on the far side of a lake.
- **Whatever is on something has something under its feet.** A place to sit is written down with
  the model of what it is on (`m.perch`), and a test looks for the rock or the board under each.
  The oystercatcher has the small stack at the seaward end of the rock shelf, the same one on
  every visit, which is still dry when the tide is over the shelf itself. It had been in the edge
  of the waves twelve metres off, black on black water.
- **One of them has a home** (`haunt.home`). The squirrel at Pine Hollow comes out of a
  split in the leaning snag. It looks out for a second, goes down the outside of that
  head first and over the ground to the tree that it sits in, and when it has had enough
  it goes back the same way, and is half in for a moment before there is none of it to
  be seen. So whoever follows it finds out where it goes, and what it has in there can
  be looked at (4.1am). The way in is worked out from the tree (`intoTheSplit`) and given
  to the simulation with everything else there is to sit on (`Place.inBy`), and nothing
  else sits there. If it has been frightened it goes up into the crown in place of that.
- **And one of them runs an errand** (`gift.ts`, `Way.errand`). The fox at Longlight Shore that knows
  somebody from another calm evening gets up, once a night at the most, and works along the wrack
  with its nose down. It comes back with something in its mouth, goes up the sand on to the big log,
  puts it down, sits by it for a while and looks at them. Then it goes back the way it came. It does
  that for somebody who sits still and is a few metres from all of it, and while nothing else is
  going on. If it is frightened before it has put the thing down, it goes off with it. The log is
  climbed and is no floor, so the way up it is part of the log's model (`Made.goesUp`) and reaches
  the simulation as a place does (`Place.upBy`).

`animals.test.ts` asks the same of all of them: feet on the ground, outside on the
outside, two eyes that are on it, and a triangle allowance. Then it has each one come
to its own campsite and asks if it got there by a way it could have gone, if it
is where its note says, and if the water has it in the right place.

### 4.1y What comes in its hundreds

Fireflies, midges and brine flies are in the catalogue with the animals, and they
are not animals that come and go: they are there for an hour or two of the night,
and what they do about you is a light going out. So they are a `Swarm`
(`packages/sim/src/swarm.ts`), which is a beat, how far apart it has drifted, where
its lots are, and how far it has been put off. Where any one fly is comes out of
its number and the time, in the picture (`scene/clouds.ts`), so there is nothing to
keep for each and two people at one fire see the same ones.

- **"Something that is almost but not quite a rhythm"** is each light a little off
  one shared beat. Left alone in the dark they gather until very nearly all of them
  go at once, hold it for some seconds, and slip. A torch puts them out at once
  and they come back a few at a time.
- **One batch of points to a kind**, and one more for the soft light round a
  firefly, because one dot in the dark is a spark. The black water has them in it.
- **The flies at Mirror Flats are along the waterline that is drawn**, which is not
  the one in the plan, and they are only laid near whoever is looking. They open
  round the feet.
- **What comes to a light** is `ambience.atALight` in the campsite's file: how many,
  of what, and to which light. Their places are out of the time too
  (`scene/moths.ts`). Two campsites say nothing would come, and nothing does.

### 4.1z What there is in the sky

An aurora, a storm eighty kilometres off, a moonbow and a shower of meteors. The
first three are in the sky's own function (`render/skyLights.ts`, asked by
`skyBehind`), so cloud goes over them, the hills stand against them, and they are in
any water, without another line of code for it.

- **The simulation keeps two numbers and not one.** `skyShow` is how much there is
  to see and `skyNoise` is what a radio makes of it, and both come out of the one
  event, so the static swells with the curtain and crackles when the horizon
  flickers. For the aurora the radio is twenty-two seconds ahead, because two
  campsites say it hears it first. An empty dial is already as loud as it goes, so
  the radio has a `lift` that is put on top.
- **A curtain is a sheet and not a picture of one.** The eye's line is followed up
  through the height of it, and there is light where it goes through, and more the
  more nearly it goes along. That is where the folds come from. It is only looked for
  where the sheet can be, because fourteen strides over all of the sky left every
  fold with a sawtooth down it.
- **Where each of them is** is `scene/skyShow.ts`, and the campsites say:
  `auroraHigh`, and `lightningBehind`, which is the windmill at the coulee. A camera
  asks the same file whether it got it.
- **None of the four comes by day**, and a moonbow wants a low moon that is nearly
  full. It used to be possible to have an aurora at noon, and nobody knew, because
  nothing drew it.
- **Never more than three flashes in a second**, and none for somebody who has turned
  flicker or motion down: the same cloud swells and fades instead.
- **Cloud is two things.** One is a deck over the trees (`skyClouds`), which opens and
  closes. The other is high cloud (`skyWisps`): ice five miles up, combed out by the wind
  there. All of it lies one way, so it runs together toward two ends of the sky. It has the
  last of the sun on it when everything under it has lost it, because from up there the sun
  is three degrees higher (`highSun` and `highShare` in `skyLook`). The weather called high
  cloud is all of the second sort and none of the first, and a windy sky has half as much of
  it (`wisps` in `weatherLook`). Which stretch of it is over them goes by the campsite and
  by which visit it is.

### 4.1aa Calling out

Three campsites name somewhere to call from. The place, what comes back to it and
after how long, and who might answer are `calling` in the campsite's own file, and
`packages/sim/src/calling.ts` is a pair of hands and a voice that knows about
nothing else.

- **One button, and what it does is how long it is held.** Let go of at once it is a
  clap. Held, it is a voice for as long as there is breath, and sliding up is the
  break in it: by how far the thumb has gone and not by where it is, because a
  button in the corner has nothing above it to aim at. On the keys it is `h`, and
  the up arrow. The hands are cupped round it while it lasts (`scene/Calling.tsx`).
- **Nothing says how well that went.** How like a wail it was (low, broken upward,
  and down again) is only how likely one of them is to answer. If none does, what
  comes back is your own voice off the island, and that is said as it is.
- **An echo is what was really made, later.** It is a delay line on the sound itself
  with the top taken off it, and not a sound of its own, so a stone going in and the
  SM-01 finishing come back out of the slot too. Anything loud asks for it by also
  playing into `carries`. It is there whether or not there is a button to call with:
  the headwall at Meltwater Cirque has one for the stones.
- **A stone goes down the scale.** Each time it touches the water it is slower than the time
  before, so each is a lower note, and where the water is ruffled it is more of a slap than a
  note (`FoleyKit.skip`). "A descending chirp", it says of Meltwater, and then the chirp
  comes back.
- **What the page says comes back has to be heard coming back.** It wrote that a clap had
  come back at Cedar Switchback, twice, and the first of the two was seven decibels under
  everything else and the second nearly fourteen. `audio-echo.test.ts` calls and throws by
  the rules and then listens for what returns in the middle of everything else, and
  `activities` listens at the page's own loudspeaker (`e2e/ear.ts`).
- **When one of them answers, everything else stops**, and starts again slowly.
- **A loon can be called in**, after several good ones on a still night by a low
  fire. It comes up a few metres off the rock and lies side on to look, because end
  on a bird on the water is a dot with an eye in it, and then it goes down.
- **The button is still there when it comes back.** On a tall screen the words are
  under the buttons, and the line that says what came back moved them 68 pixels up
  and 44 down again just as somebody pressed. There is always room for the longest
  one now (4.1b).

### 4.1ab A hand in the water

Two campsites are for putting a hand in: the rock pools at Longlight and the hot
tub at Ashfall. `tidepools.ts` and `soak.ts` in the simulation know what is in the
water and what happens to it, and neither knows about screens or keys.

- **The end of the hand goes where it is pressed**, on the water and not on the ground
  under it, with the arm coming in from the side of whoever it belongs to
  (`scene/HandInWater.tsx`). On the keys it is `h`, and at a pool the arrows move it. A
  key is not aimed, so if they are looking past the rim it goes in at the edge.
- **It is a hand first and a walk second.** From within reach it is a hand, and a step
  nearer if their arm is not long enough. From further off the first press is the way
  over. Getting down to a pool puts their head out over it.
- **As much of it as is in the water is the colour of the water** (`render/underwater.ts`): greener
  and darker the further down it is, with the red gone first, and some of that as soon as it is in
  at all. What lies in a pool for good is painted that way when it is made, out of the same
  numbers. An arm goes in and out, so its corners are asked every frame how far down they are, and
  it has its own colours again once it is out. Without that it lay on the water, and the tub and
  the pools had a picture of an arm on them.
- **What lives there answers.** An anemone shuts on a finger and opens again in its
  own time, the hermit crab goes into its bottle cap, the fish goes round the other
  side. All of them shut for a torch, one after another, and get used to one that is
  kept still.
- **The tide is a fact about the evening.** Some nights the pools are out, and some
  nights the sea is over them. That is worked out from the seed, like the water in
  the tub, which comes off the ground at 41 degrees and is whatever it is when they
  get there (`tub_temperature`).
- **The tub is a small machine with one control.** How full it is, how warm, whether the
  plug is in and how much it has been stirred are all there is to it, and everything
  seen and heard is made of those: how high the water is and how it moves, how much
  steam comes off it, the note of the pipe filling a deep box or a shallow one, and the
  last of it going down the hole. Nobody is told a temperature. They are told what a
  hand would find.
- **Being in something is a state of the body** (`PlayerState.climb`) and not a
  camera. They go over the side and sit, and until they get out the walk keys do
  nothing and everything else that can be done sitting down still can.

### 4.1ac A sheet with a light behind it

"A pale sheet over the clothesline and a light behind it. Within ten minutes it has
moths, a lacewing, and one beetle that will not leave." `mothsheet.ts` in the
simulation is the cloth, the light and who comes to it, and `render/mothsheet.ts` is
what all of that looks like.

- **One button, and it is whatever comes next**: hang it, stand their own torch behind
  it, put their nose to it, step back (`nextAtSheet`). Taking the torch away is another.
- **They come to a light, and not to a clock.** Each of the dozen has a time to turn up
  at, and that only runs while there is a light, it is dark, and nothing much is coming
  down. They fly in round the end of it, land, walk about and go round again. When the
  light goes so do they, and the beetle does not.
- **Each kind makes something else of a finger.** The small ones are gone. An underwing
  shows its red and then is gone. A pandora or a polyphemus walks up on to it, if it is
  kept there, and flies back to the light when it is taken away. The beetle hisses and
  stays where it is. A tap is long enough for any of that: the finger stays until it has
  been answered (`hasAnswered`).
- **The finger is the one that goes in the water** (`scene/heldFinger.ts`): pressed and
  held, moved with the thumb or the arrows, and let go of. The pools, the tub and the
  sheet each say only where it lands and what happens there.
- **It is all one mesh, written again for every picture**: the cloth, the creases it was
  folded along, everybody on it and in front of it, and the shadow of whoever is between
  it and the light. One draw call, some 1,700 triangles on a busy night, and never more
  than 2,600.
- **Lit from behind, the front of it faces the light.** Cloth lets it through, so both
  sides' normals point back at the torch, and a wing's do. A lamp in front of it then
  does nothing to it, which is what lets a hand be lit there without a white patch on the
  sheet, so long as the lamp is on the near side of the cloth.
- **A lit sheet is a lamp as big as a door**, on the ground, the poles and the ferns.
  Without one of its own it looked pasted on.
- **They are larger than life**, by a fifth from up close and by nearly twice from
  further off, because a moth across a clearing is less than a dot of the picture.
- **Hung, it is in the way.** What is in the way and what there is to walk up to are each
  two lists and not one that changes (`withSheet` in `campground.ts`), because the ways
  round everything are remembered by the list they came from. Until it is hung, what
  there is to walk up to is the end of the line it is folded over.

### 4.1ad A hand in front of the fire

"The fire throws hard-edged shadows forty feet across bare rock. A hand becomes a
two-storey animal." `shadowplay.ts` in the simulation is what somebody's hands are being,
`render/puppets.ts` is what each of those looks like to the fire, and
`scene/ShadowPlay.tsx` puts both in the picture.

- **There is one light, and it is the fire.** To somebody looking at a fire the clearing
  ends five metres out, and that is how it is lit everywhere else (`LOOKING_IN`). With
  their back to it they get used to the dark, and in half a second the same lamp goes
  forty feet, over everything that stands out there (`reachOf` in `render/firelight.ts`).
- **The shadow only takes away.** It is the ground on that side of the fire once more,
  multiplied by what the night alone would show over what the night and the fire do. Each
  colour goes by itself, so what is left is blue, and nothing is ever lighter for it. The
  first try painted the light on as well and looked like a stage lamp: light added in the
  screen's own numbers comes out twice as red as the fire's.
- **What the light sees is worked out here and not by a shadow map.** Both hands are drawn
  corner by corner into 352 by 176 dots that are black or are not, and each point of the
  ground looks back along its own light. The fire goes on throwing a shadow of anything
  else only on the `high` setting.
- **An arm is not long enough.** What a hand throws from where it can be seen is smaller
  than the hand. So it is thrown as if it were half a metre from the flames (`throwOf`),
  and each of them has a size and a place of its own on an upright picture. The top of
  every one falls at 16.6 metres, where the rock ends. Lifted, it shrinks towards there and
  does not run off it.
- **Every shape is the same hand with its joints somewhere else.** They have the same
  corners in the same order, so any of them turns into any other by each corner going to
  where that is.
- **One button.** Let go of in under a quarter of a second it is the next animal, and
  held it is a mouth, two ears or a pair of wings. A finger on the rock does the same, and
  one that slides moves it and is never a press.
- **The first press is a click and not a hold**, because "Get up" comes up under the finger
  that made it. Anything that puts a new button where the old one was has to be.
- **The rock is kept bare** (`bareRockBefore`). A sagebrush in the middle of a shadow was
  the only thing anybody would have looked at.
- **What answers is out there.** A coyote that is made to sing and then let stop is
  answered from several ridges over a moment later. A bird that size in the air for a
  second has something small drumming its feet and the crickets quiet. Both go through the
  same `hush` as the loon does.

### 4.1ae A book in a tin

"A pencil and a book under the capstone. Names, dates, weather, one drawing of the
headwall, and a line of handwriting you are fairly sure you recognise." `register.ts` in
the simulation is what is in it and what a pencil has done to it, `render/register.ts`
paints its pages, and `scene/register.ts` and `scene/Register.tsx` sit somebody down with it
and hold it up in front of them.

- **A dot of the paper is a dot of the picture.** A letter five dots wide that lands
  between two of them is not a letter. So a page is 124 by 140 of them whatever it is seen
  on, square on, in the one setting with no jitter in it (`hero`), and the shape of the
  picture only decides where it goes and whether there is room for two (`placeBook`). What
  makes it a book and not a panel is the rest: a cover behind it, the edges of the other
  pages, a leaf that comes up and over, and the thumb that is keeping it open.
- **Five people's writing is five ways of putting down the same letters** (`Handwriting`).
  One of the five is whoever is playing. It makes its e like a three turned round and puts
  a bar through its seven, and it is on a page from 1979. Nothing says whose it is: it is
  the hand that puts the day at the top of their own page.
- **The drawing is of the mountain that is there.** `viewOf` cuts it out of the strip of
  horizon painted for that campsite, and `draw` gets as much of it on to the paper as
  somebody that good would: three points that are too steep, then the right edge, then the
  snow, which is paper with a line round it, and then the cracks. The same initials are
  under it in 1964, 1973, 1986, 2003 and 2021. Once two of them have been seen the
  campsite says what it has to say about that.
- **The clean page is always the last, and on the right**, which is where the hand with the
  pencil in it is. Everything before it goes back from there. The day and the sky go down
  by themselves at the first touch.
- **What is drawn stays on that device.** It is a bit to a dot, packed into some 450 letters,
  and the service is never sent it. What comes back is looked at before it is believed
  (`isKept`): one page that cannot be read is a page short, and not a campsite that does
  not open.
- **Somebody has been since**, if it has been nine hours: as many as that night's roll says,
  on days in between, each of them once. Whoever has drawn in it is answered, once, by
  whoever has been drawing in it since 1964.
- **It is a find, and it is found by reading it** (`recognised`), and not by going on looking at
  the outside of a tin, which is how the others are (4.1am).
- **The lamps go with what is held** (`whoHasThem` in `scene/HandLights.tsx`). There are
  three for everything anybody picks up, and they stayed with the torch.
- **Anybody who cannot make out the writing has it in print.** With the names on the buttons,
  or text a quarter larger than usual, it is one page at a time, and what is on it is beside
  it in the letters everything else is said in.

### 4.1af An ear to a wall

"Different courses of the drystone wall make different notes in different winds. Move along
it and the pitch changes. People will find one gap that whistles and come back to it."
`listening.ts` in the simulation lays the wall and says what each gap in it makes,
`render/listening.ts` draws it stone by stone, `scene/listening.ts` and
`scene/Listening.tsx` put somebody's head against it, and `audio/listening.ts` is what they
hear.

- **It is one wall, laid once.** `layWall` puts down the stones from the campsite's own seed:
  the longest and thickest at the foot, thin ones at the top, one on two and two on one. The
  dark between one and the next is a `WallGap`, with a width and a note. What is drawn, what
  is heard and what a finger goes over are all that list, so there is nothing to keep in
  step. It is the same wall every visit, or nobody could come back to it.
- **There are two of them to look at, and nobody is to see one turn into the other.** From
  the fire it is a painted wall (`Made.wall`, on the `drystone` cell). Within 3.4 m, the
  stretch that can be listened to has a stone for every stone, 12,600 triangles of it, in
  front of that. Both are in the same courses, in the same colours, as high as each other and
  with the same row on edge along the top, and that is what makes the change a small one. The
  painted one goes round again at its own edges with no two courses joined in the same place.
- **A wide gap low down speaks in hardly any wind and a narrow one at the top wants a lot**
  (`speaks`). The notes are a five-note scale, a little out, so any two of them go together
  and nobody has tuned it. One gap in the sixth course goes the whole way through. That is
  the one that whistles, it is never where somebody begins, and it can be made out from up
  to 80 cm away.
- **An ear finds its own way to a gap.** The middle of a stone has nothing to say. Left alone
  for .6 s it goes to the nearest one a little *further on* than it was taken, so somebody
  who has gone along a hand's breadth at a time is never pulled back to where they were.
- **It can be played without hearing any of it.** Each gap is said once somebody stays at it:
  what the note is like, or whether it is higher or lower than the last one, and which way
  the whistle is until it has been found. And the sheep have been along there. There is wool
  in a third of the gaps (`Wool`), and it streams and shakes by exactly as much as there is to
  hear. In the one that whistles it goes like a reed, and stops when there is a finger over it.
- **A finger over a gap is a note going up, and then none** (`bentTo`, `leftOf`). Over the one
  that whistles that is a curlew's call, near enough, and out on the moor one answers, and
  another answers that. Nobody ever sees them.
- **They look along it and not into it**, with their head over and their cheek nearly to the
  stones, so the gap is in the middle of the picture and the moor is in the rest. On an
  upright picture they are further back, or there would only be one stone in it.
- **The stones go with the finger.** Drawn to the right they come to the right, which is going
  further along; let go of on the way, they go on for a bit; kept still, the finger is over the
  gap; touched, that is where they go. By keys it is the arrows, and `H` for the finger.
- **The fold is in two places with one name.** The way in is one, and the middle of the stretch
  is the other (`campground.ts`), because it is nine metres across and somebody who has come
  to listen to it is not at the front.

### 4.1ag A blade of grass

"A broad blade held between the thumbs. It takes several tries to get a note, and once you
can, you can do it every time, forever." `whistle.ts` in the simulation is the knack of it,
`scene/Whistle.tsx` is two thumbs and `render/blade.ts` is what is between them,
`scene/whistle.ts` is what is said, and `audio/whistle.ts` is the noise.

- **A press picks one and a hold is their breath.** It is one button, as calling out is, and
  there is nothing to get out of again: `H`, with the up arrow to pull it tighter and down to
  slacken it, or a thumb on the button that slides. Their hands go down by themselves. The
  button is there wherever there is grass, which is anywhere that is not trodden down by the
  fire, and on the log, where there is some to be had without getting up.
- **There is a place that is right, and it comes to meet them.** Too slack and it flaps, too
  tight and it hisses, and between the two it shakes, with as much of the note in it as it is
  near. How near is near enough gets wider with every try (`NEARLY`), whatever came of the
  last one. So nobody is kept from it: somebody who only blows has it by the sixth, somebody
  who listens has it by the third, and nobody has it before that, because the first two times
  it speaks it makes them jump and it is gone.
- **Once they can, they can.** That is on the Passport and not at the campsite (`knacks`),
  because it is in their thumbs. It goes with them to a fire that is somebody else's, and the
  service is not told. From then on it is a note at any tightness, over an octave and a half.
- **It can be done without hearing any of it.** Every breath is said, and which way it was
  wrong. Slack, the blade hangs over and flaps; tight, it stands up; nearly right, it is a blur.
  On a small phone those words come up to where the thumbs are, so how to do it waits until
  what is being said about it has gone.
- **The noise is two reeds that are not quite together**, with a break at the front of it. The
  second is a third as loud as the first: as loud, and the two of them took each other away
  altogether six times a second.
- **Somebody hears it.** It is the sound of something small being eaten. The first good note of
  a night is answered by a cow, from a very long way off. In its own hours, four seconds of it
  bring the coyote (`brings` in the campsite's file). It stays as far away as it ever does, but
  `comeToLook` finds it somewhere in front of whoever that was, with no tree, no rise and no
  grass in between (`inSight`), and they are told which way to look once they have stopped. A
  little to the left of straight ahead, for choice: straight ahead is both of their hands.
- **Its eyes are what there is to see of it.** At forty metres each is one dot. So one that has
  come to be looked at is as bright there as another would be at half of that, and the eyes of
  everything that has eyelids shut for a moment every few seconds (`blinks`), which is what
  tells two eyes from two of anything else.

### 4.1ah A line to walk away along

"Balance on a rail and see how far you get. The record is kept in your head and nowhere else.
Four hundred metres of it in either direction, and the far end is out past the fog and worth
reaching." `rail.ts` in the simulation is the balance of it. `render/line.ts` is the line,
`scene/Line.tsx` is the ground beside it, `render/railLight.ts` is the light along the top of a
rail, `scene/Rail.tsx` is two arms held out, `scene/rail.ts` is what is said and
`audio/rail.ts` is the clank.

- **It is the only way out of a campsite.** Everywhere else stops at a fence that nobody sees,
  34 metres out at the most. `WalkableWorld.line` is a gap in that, 3.4 metres wide and 400
  long each way, and `wayTo` goes by way of the mouth of it. Past the fence they stride out,
  2.2 m/s, because there is a good deal of it. From sixty metres there is a button, and `B`,
  that walks them back to the fire.
- **Going along is what tips them.** Slowly at first, and sooner the faster they go. Weight on
  the other side puts it right, and standing still it comes right by itself, so nobody is kept
  from it: somebody who only goes a little and stops can go the whole way. What makes it worse
  is looking at their feet, or off to one side, or a joint, which is every thirty-nine feet and
  under one rail while the other is whole. `W` goes on and `A` and `D` are their weight; or it is
  one button, held, and slid to lean.
- **It is said and not kept.** Once, as they come off, and in rails: "Two and a half rails." The
  trace says that they walked one, and that how far is between them and it. How to do it is said
  the first time up, what everybody does wrong the second, and after that nothing.
- **It is there at both ends.** The gantry is 392 metres out, with a red light and a green one in
  it, and can be seen from the fire. What is seen from that far off is brought in to 150 metres
  and made as much smaller (`far`), and its bars are only drawn from 85. The other way the rails
  stop, and there is a kitchen chair, and it can be sat on. Looking back from either there is
  one orange dot and a picture of the trees that are round it.
- **The ground was made for looking at from a fire.** It is a grid eighty metres square with
  rings round it, and the line goes out over all of them. So there is a strip of ground laid on
  each side of it, in the same material; the bed goes level, a little higher than any of the
  country, from 58 metres; and by the platform the ground is dug out from under it (`dugOut`)
  and cut along its edge (`cutUnder`), and not lowered, because lowered it took the ground from
  under the platform too. How high anybody stands on it is always worked out from the ground
  as it was before that.
- **"Two converging lines of light is the entire image of this place."** The top of a rail is
  as wide as a hand, which from anywhere but beside it is less than a dot. So each is a line,
  one dot wide however far it goes, and what is on it is a streak of whatever there is to have
  the light of, at the one place where that comes off it to the eye: the moon, the sun, the
  fire, the torch. It goes along with whoever is walking.
- **What is laid in lengths has a quarter of the warp** (`long`). Its corners are three and four
  metres apart, and with all of it the ballast beside somebody's boots was one long smear.
- **None of it casts a shadow, and from forty metres nothing does.** The line lies on the ground,
  and drawn again for each side of the fire it was forty thousand triangles. The shadows round
  the fire are left as they were for anybody too far off to see them (`shadowsSeenFrom`), which
  was half of all there was to draw from out there.
- **Somebody who is sent up a step takes a slightly higher one** (`SENT_UP_M`). The platform is
  within a centimetre of what anybody can step up, and on some visits it was over: they walked
  into the side of it and stood there. It is 12 cm more for somebody who has said where they are
  going, and the same as ever for somebody who is only walking.

### 4.1ai A night to listen to

Every campsite's file says what it sounds like there, what each animal has to say for itself,
and four or five things that can be heard from it a long way off. The wind is
`audio/ambience.ts`, the water `audio/water.ts`, whatever sings `audio/insects.ts`, what is far
off `audio/far.ts` and the animals `audio/creatures.ts`. None of them knows where it is:
`scene/whence.ts` is what a campsite comes to in bearings and metres, and `scene/underfoot.ts` is
what is under somebody's boots.

- **What is far off comes from where the file says it does.** Each of the fifty-four has a
  `from`: over the water, up the line, out past a landmark, underfoot, or anywhere at all, and
  then the night picks a way, and not the way it picked last time. So the boat goes across from
  one side to the other, and the foghorn is not where the light is. `windMs` is how much wind one
  of them takes. A dead tree does not creak on a still night.
- **How far off it is, is in how it sounds**, and not in how much of it is left. Air takes the top
  off first. And what has come that far has been round the place before it gets here, so where a
  place gives anything back there is more of it in these than there is in the fire (`afar`).
- **Some of them are something happening to a sound that was there already**
  (`DOES_TO_THE_BEDS`). The stream drops a note and stays there. The hiss goes down a fifth and
  comes back. Everything that sings stops.
- **What can be seen as well is worked out once, for both.** A light goes over Lantern Mesa and the
  sound of it is twenty-eight seconds behind. The truck at Mirror Flats has its lights in the
  brine. The gate at Foxglove swings when it is heard to, and the windmill turns as often as it
  clanks. So nobody is ever looking one way and hearing it another.
- **A line of wind is one thing.** At Meltwater, Ashfall and Mirror Flats it can be heard coming.
  It is an edge that goes over at nine metres a second (`windAt` in the simulation), and what bends
  the columns of steam one after another, lays the grass down, takes the shine off the mirror and leans
  on the fire is all that one sum. A shader has to have its own copy of it, and a test reads it back out of the
  shader and holds the two together.
- **Everybody who sings is somebody, and is somewhere.** One cricket at forty metres and one that
  answers it from two hundred; a very loud one under the platform; at three campsites, once it is
  dark, nobody. When something frightens them they stop at the same moment, and nobody wants to be
  the first to start again. A creek is a great many bubbles, comes from where the creek is and is as loud
  as it is high that evening, the sea breathes, a lake laps and never quite in time, and what is still makes no noise at all.
- **An animal says what its own note says it says**, and a good many are silent in theirs. Those are
  heard getting about, in whatever it is they are getting about in, or they are not heard. It is
  only put in brackets if there was something to hear.
- **Feet go by what is under them**, and only then by the weather. A platform is boards and the top
  of a wall is stone, whatever the ground is (`Deck.of`). "One always creaks", it says of the platform at
  Cicada Bottoms, and one does: the narrow one, once each time it is gone over (`Deck.creaks`).
- **Whatever goes on is worked out once and goes round.** One turn of anything periodic is a table
  (`turnOf`), and the rest is read out of it. A night's worth of loops was up to half a second on
  the thread that draws, and is a tenth of one at the most.
- **What a station plays is written down, and then somebody plays it.** `audio/stations.ts` has a score for each thing that
  a campsite's file can ask for. A record is a way of playing, and the tune on it comes out of the seed of its airing: it
  asks something, answers it, and comes home (`records.ts`, `tunes.ts`). What goes by a rule goes by that rule: three
  letters in Morse, a tone on the minute, a buzz (`signals.ts`). `audio/players.ts` is who plays. There is one note of each
  of them, or two or three, worked out sample by sample the first time anybody has that station on, and it is played higher
  and lower. `audio/bandstand.ts` keeps the time. Somebody who comes upon the station in the middle of a piece is in the
  middle of it, and the same station on two sets is on the same note.
- **Whoever talks on it is saying words.** They were a voice that made the noise of talking, because there was nothing to
  be said. What they say is in the campsite's file now, a line at a time with who says it. `saying.ts` is a mouth: what
  opens and shuts in a throat, the three hollows that it has to come out through, and whatever gets in the way. Each word
  that there is in any of it is written down by hand by its sounds (`words.ts`), 566 of them, since nothing here is a
  recording. A word that is not in there is left out and nothing says so, so a test goes through everything that anybody
  could say. Twenty-eight people have a voice of their own (`speakers.ts`), and some of them are on a telephone.
- **A station can be nobody, too.** On a channel that two people share there is static until one of them presses the button,
  and again when they let go (`onAir`). A carrier with nothing on it holds the static down, and is "silent in a way that is
  different from being off" (`quiets`). That belongs to the set and not to the score, because it is the set that hisses.
- **How loud a thing is gets asked of the whole night, and not of the thing.** A radio by the fire was twenty-four decibels
  under the fire, and turned right up it was still twenty under. By itself it had sounded well for as long as there had
  been one. `audio-stations.test.ts` has an evening with a set in it and the same evening with that one set unplugged, and
  from the seat beside it there may be no more than ten between it and everything else. It is about five.
- **A set is in a room or it is not**, and so is whoever hears it (`placeRadio`). From the fire the one in the hut is a
  murmur with no top to it. Three metres from the door it is louder than the rest of the night, and in there it is what
  there is to hear.
- **Nobody has listened to it.** What is tested is the sentences: that the foghorn is two notes and
  low, that the hinge goes twice and then stops, that the lake never becomes a rhythm until a boat has
  gone by, and that there is no place in anything that goes round where it can be heard to. The Morse at
  Meltwater Cirque is taken down at the page's own loudspeaker and read back. A program that writes down what it
  hears was given what the stations say, and told which words there are. It had a little under half of them wrong, and
  as many wrong when another program that speaks had said them. So whether anybody can be understood, and whether any
  of it is any good, is for somebody with ears.

### 4.1aj Somebody else at the fire

What comes over the wire about somebody is where their feet are, which way they are looking,
how they are holding themselves and one word for what they are doing, ten times a second. The
rest is worked out by whoever is looking at them.

- **Who they are is worked out from the number of their account** (`looksOf` in
  `render/person.ts`): how tall, their skin and hair, what is on their head, their coat and their
  trousers. So they are the same person on everybody's screen and the next night, and nobody has
  had to store it or send it.
- **A body is one skin over a few joints**, as an animal's is (§4.1x), with hands, a face and
  one small sheet of their own. `render/limbs.ts` puts a foot or a hand where it is wanted and
  works out the knee. What they may come to have in their hands is part of the same skin and has no
  size until they have it. So somebody is one thing to draw, their name is another, and either is
  the same kind of material as everything else.
- **Where they are is what they are doing** (`whereabouts` in `scene/company.ts`). Somebody
  who has sat down says that they are in the middle of the log, where the radio is, and somebody
  at the machine that they are two metres in front of it. Each of them is given a place: along the
  log, against it, up to the machine, across the tub, or a step to one side of whoever is there
  already. It asks the same world that you walk about in what is under their feet.
- **How they do it is in `scene/poses.ts`.** A `Deed` is everything that there is to know
  about somebody at one moment, and a `Bearing` takes them from one to the next no faster than
  anybody could. So they get up first and go afterwards, and `Roster` waits for them to.
- **They walk in.** The page says which way it came (`downTheTrail`), because the service
  knows nothing about any campsite and would bring them through the trees and over the lake. They
  have a rucksack on, which comes off, and a light.
- **Their lamps light nothing** (`scene/lampLights.ts`). A lamp is a glare where the glass
  is and a pale patch on the ground in front of them, one draw for all of them, and the six lights
  that §10 allows are left alone.
- **The stick is in the hand that is holding it.** Where the marshmallow is comes from the
  shared fire, where the hand is comes from the pose, and `layStick` in `scene/roast.ts` lays the
  one between the other two.
- **A name is in the game's own letters and on whole dots** (`scene/nameplate.ts`), over
  their hat, and gives way to another name and to the edge of the picture.
- **With reduced motion** nobody fidgets and no camera flashes. They still walk, and wave.

What is not there: they are not in the water's mirror. The water in the tub is each page's
own, so somebody who is up to the neck in it on theirs may be sitting in an empty one on
yours. Everybody has a torch on the log, and it is whoever took the camp's first who is seen
with it. Which way somebody looks is round and not up or down. And whoever is up the ladder is on its
rungs, hands and feet, by how high they say that they are (`Whereabouts.ladder`): nothing else about it
is sent.

`people.test.ts` asks the same of eight of them in everything that they do: in one piece, on
top of the ground, on top of what they are sitting on, a hand where the stick is, no foot that
slides, and nothing that jumps however suddenly they change their mind. `company.test.ts` has them
at every campsite, and asks if there is a way in and room for four.

### 4.1ak A light that goes round

"A slow sweep every nine seconds, low on the horizon." There is one, on the point at
Longlight Shore. `scene/sweep.ts` is the whole of it in numbers, `FarLights` in
`Horizon.tsx` draws the lamp, its beam and what the fog has of it, and the camp and the
sea are each told.

- **It is a lamp, a beam and a second of light.** The lamp is always there. The beam is a
  solid of light as long as the air is clear, cut into dots like everything else, and it
  goes behind the hills (`landAway`). And while it is pointing at you it is on everything
  round you (`SWEPT`), which is the sun's own lamp, lent to it: it is a long way off and
  low down, as the sun was, and the sun has no use for it at night. So it costs no light
  and no shader, and its shadows are drawn once each time round.
- **It is never out.** An eye in the dark goes by how many times brighter one thing is
  than another, so fog that hides the headland takes half off the light on it
  (`comesThrough`). In fog there is less of a beam and more of everything else: a cone
  that turns, and a glow that comes up as it passes. In the thickest of it (4.1e-ii) there
  is no lamp and no edge to anything, only a great soft piece of the fog that is brighter
  than the rest and goes round.
- **What is in the air throws light on the way it was going.** So the beam blazes as it
  comes round to you and is next to nothing going away (`brightAt`).
- **The sea has it too**, as it has any one lamp that never goes out (`WATER.uLamp`): the
  porch at Cicada Bottoms is the other.
- **For somebody who has asked for less motion it stays lit and does not turn**: no beam,
  and nothing coming over the camp.

`sweep.test.ts` holds the numbers, `skyline.test.ts` asks whether it stands on the land
with nothing in front of it, and `night` watches the beach in front of somebody with their
back to it get lighter once in nine seconds.

### 4.1al Ground that has been walked on

"Every footprint stays perfect." "Firelight makes a crater of every footprint." "A footprint
counts as a hill." `render/prints.ts` is what a print is, and `scene/tracks.ts` is who leaves
one and where.

- **It is a lean in the floor and not a thing that lies on it.** One texture says of each dot
  of the ground, for eight metres round whoever is looking, which way it leans, how trodden it
  is and how dry. It has the ground's own thirty-two dots to the metre, in the same places. The
  floor's two programs look it up (`takesPrints`), so there is nothing more to draw, and the
  light does the rest: by the fire it is bright on the far side and black on the near one, a low
  sun finds all of them, and at noon there is not much to see.
- **They are kept by the square metre**, and drawn into the texture when that square comes
  within reach of somebody. More than twenty-six to one and it is trampled, and the oldest go.
- **A large one has a shape and a small one has dots.** A boot, a hoof and a paw are round
  hollows with a rim thrown up. Anything under sixteen centimetres is four or five dots, which
  no hollow can be made of, so those are drawn a dot at a time and turned eight ways.
- **Ash, sand, salt and dust take one, and so does snow, and so does the mud at the edge of
  water.** Needles, peat, rock, gravel and boards do not (`Tracks.takes`). Dust takes it better
  on some nights than on others, which is what `dust_drift` is rolled for. Where the floor is
  drawn wet they fill, and have some of the sky in them. That goes by how high it is over the
  water (`WET` in `render/geometry.ts`) and not by how far off.
- **Some had been before you.** Each animal there that goes on its feet makes one visit that
  nobody sees, in and about and home again, by the same rules as tonight's (`cameAndWent` in
  `haunts.ts`) and from a stream of its own, so nothing that comes later is changed by it. One
  of them is laid to a picture, so nobody waits for that. What is hardly ever seen leaves one
  print by the water, or a line that goes out and does not come back (`SIGN`).
- **Weather takes them**: the heaviest rain or snow in four minutes, a hard wind in eighteen
  where there is something for it to move, a thaw as soon as it has been.
- **Salt keeps yours until you come back**, and so does the black crust that grows in the dust at
  Lantern Mesa, and old snow for three days. That is `CampsiteMemory.trodden`, which never
  leaves the device.

An animal that goes on its feet wants a line in `ON_FOOT`: `tracks.test.ts` asks that of every one
whose file says it leaves a print. A new kind of floor is made by one of the two functions that
make the others, and told `takesPrints`.

### 4.1am Getting down to a thing

"Crouch and look up: the underside is a hundred summers of initials." Thirty-one of the
forty-seven secrets are something small on, in or under something that is there already, and
they are found by getting down to it and going on looking. What each of them is, is in
`render/found`, a file to a campsite, and what they are made of (letters that are cut, painted or
written, paper, a photograph, a feather) is in `render/findParts.ts`. Where it is, is in the
model of the thing that it is on (`Made.find`), or for what is up a tree in
`scene/findsInTheWood.ts`. `scene/finds.ts` is how it is looked at, and `scene/Finds.tsx` draws it.

- **The thing it is on says how it is looked at**: where it is, where somebody's eyes are for
  it, where their feet are, and how much of it there is to see. So it can be under a table or
  behind a sign or beneath a stone in a creek, and no tree grows where they have to kneel.
- **The head goes there, and the picture does not change.** Within a step of the place it goes
  the rest of the way by itself (`downTo`), from wherever they had got to. Walking off brings it
  back, and so does the button.
- **Going on looking is what finds it, and that shows.** The view closes in by a third, and what
  is shut opens and what is wedged comes out, by how long it has been looked at (`Seen`). It is
  all there to be seen just before the campsite says what it was, and goes back how it was once
  nobody is looking.
- **It has whatever is left of the page.** What is said is under it on a wide screen and beneath
  the buttons on an upright one. So the page is measured each time it is drawn, between the
  pictures in its corner, the longest line there can be and the buttons, and the lens and where
  they look (`framed`) are worked out from that. A permit is as wide as the phone it is read on,
  and a line of words about it is not in front of it. It has a third of the page whatever else is
  there, so with every button named and the text at its largest some of that is over it.
- **A dot of it is two or three millimetres**, which is about what a dot of the picture is from
  there. All of a campsite's are off one small sheet of their own, painted when somebody
  arrives, because there are years on some of them.
- **It is in parts** (`FindMaker.part`). Each has a few places that it goes through, in order, and
  one that is made inside another goes wherever that goes: a lid, a photograph that comes up out
  of the tin and turns to face them, a permit folded in four. They are one mesh, moved by hand,
  and only while somebody is down at it.
- **The torch is held back and opened out**, or it would be through the other side of a thing
  that near, and as bright as eyes that close to it would have it. It is held below the foot of
  the thing (`footOf`), because on an upright phone the head of it was over the last line of what
  there was to read. Without one there is the night, or what is left of the day.
- **What cannot be seen from there is left out.** Corners are put on the dots of the picture, and
  the underside of a board came through the letters burned into a board a finger's breadth below it.
- **What lies on something lies on the flat pieces of it that are drawn**, and not on the curve they
  stand for. A button on Copperline's platform was in the concrete at one campsite and over it at the
  next. And whatever a thing is on has to be where the page thinks it is, so there is one way to
  stand a campsite's landmarks on the ground as it is drawn (`asDrawn`).
- **It gets as wet as everything round it.** A dry notebook in the rain looked lit.
- **What is at the bottom of the water never keeps quite still** (`FindModel.wavers`), and then does,
  once it has been looked at for a while. The pack frame in the tarn and the stones on the quartz are
  deeper than anybody can wade. Two fifths of the light comes back up through the tarn and a quarter of
  it through the lake, so the stones in the lake are painted half as pale again as they would be out of
  it. The sixth of them, which is somebody's, wavers on every evening after that.
- **Eyes go up what is tall** (`PlacedFind.first`). The board on the piling at Cicada Bottoms begins at
  the water as it is tonight, which is how high up the board it comes, and they climb the figures from
  there to a dark line three metres up. That line is on every trunk at the campsite, at the same height
  (`Made.highWater`, and `uHighWater` in the trees' own material).
- **One of them is the sky** (`mirroredIn`). "Kneel over it and there are stars underneath you." The
  pothole at Lantern Mesa is a hole in the rock that can be looked down into, and the stars in it are the
  ones that are over it, where they are tonight (4.1k). All there is under the water is painted dark, or
  it is the bottom that somebody sees and not the sky. It is to be had while there is any sky in it, which
  wants water, a clear night and not much wind (`holdsTheSky`, `Curio.there`), and with a cloud over it
  there is nothing to get down to and nothing is found (`isAway`). When they have looked for a while one
  meteor goes over, where they are looking, and goes by under their hands.
- **What has been carried off is there the next time.** In the split in the snag at Pine Hollow there are
  cones, a cap and the corner of a bag, and from the second visit on the end of a bar of chocolate that
  was on the stump (`When.visit`). So does every model know which visit it is, and how long ago.
- **There gets to be more of one of them** (`brought`, `FindMaker.nth`). On the log at Longlight Shore
  there is nothing until the fox has been, and then a spoon, a bottle cap, a key, another cap and another
  spoon, one for each time that it has. All five are in the model, and those it has not brought have no
  size. How many there are is kept with the campsite (`CampsiteMemory.brought`).
- **It is to be had from where somebody stops who was sent there** (`Find.reach`). The button that says
  what a landmark is has to be followed by the one for what there is on it, without their taking a step.
  For three of them that is a little further off than for the rest, and what is in the snag is to be had
  from in front of the other tree, which is the one that has the name.
- **What is out of reach is out of reach from the ground.** The ledge in the bent pine at Ashfall is over
  anybody's head. The bench by the tub is under it, and who goes to look gets up on that. So the pine, the
  ledge and the bench are all measured from the tub (`LEDGE` and `TUB_BENCH` in `render/measures.ts`), and
  the ground under each of them has no say in it.
- **What is up a ladder is climbed to** (`PlacedFind.rungs`, `scene/ladder.ts`). The maker's plate on the
  windmill is eight rungs up. They go to the foot of it, and then up a rung at a time, with their hands
  on the rungs over them (`scene/Ladder.tsx`), or the one hand if the torch is in the other. What puts their
  feet there is what puts them on a rail (`MoveIntent.carried`), what is heard is boots on iron, and to go
  anywhere else they come down it first. Hands that are on a ladder, or busy at anything else there is to
  find, are not free for a blade of grass or a shout (`areFree`), and nobody goes up with an armful of wood.

**What can only be found once is not there again, and something of it is.** The next evening the
tin out of the creek is shut, on the picnic table. The arrow is back on its sign with four screws
that do not match, the boat has had its name scraped clean, and the spade is stood against the peat
with the oilcloth folded on the stack. `RitualState.leftHere` is which of them there are and how
many visits ago that was, `LEFT` is what each is now, and the model of what it is on says where it
lies (`Made.keeps`) unless that is where it was. Nobody can get down to it, and nothing is said about
it. The one that is there to be read is the exception (`leaves` in the campsite's file, `Curio.reads`): a
card between two planks at Longlight Shore, which is got down to like anything there is to find, and says
what is written on it and no more.

**Two of them are in the Passport** (`pressed` in the campsite's file), from the moment they are found. The
boot heel leaves nothing where it was, because what was under it is a permit for Foxglove Fells, and that is
between the pages with the sand still in its fold. And whoever heard the chair in the recording has that
station in there, with where it is on the dial in their own hand (`render/handwriting.ts`, which the register
is written in as well) and a sprig of heather beside it.

All thirty-one have a place, one to three to a campsite, and the register in its tin is one of them
(4.1ae). A new one wants an entry in its campsite's file, a name that goes after "look closely at"
(`called`, where its title is somebody, or what is the matter with it), a `find` in the model it is on, and
a look at it on a phone both ways and on a laptop, at night, in the rain and at noon: `finds.test.ts` knows
whether it can be seen, and not whether it can be read.

### 4.1an In under a roof

"A completely different, tight, brick-and-plaster room the moment you step inside the hut." The
hut at Copperline Halt was a front with a black door painted on it. It has a floor of bricks now, a
hearth, a bench and a shelf, and somebody can walk in. `packages/sim/src/indoors.ts` says where at a
campsite there is a roof over them (`WalkableWorld.indoors`), a landmark's model says where in it
that is (`Made.room`), and whatever has to know asks those.

- **What is in there is a mesh of its own** (`Made.sheltered`). It casts no shadow, no snow settles
  on it and no rain darkens it, and it is one more draw call of a kind there is already.
- **It is shut all round but for the door.** The thick of each wall is closed with something black at
  every corner and along the top, and the boards overhead are lower than where the wall ends, or the
  low sun of a winter noon came in along both. `indoors.test.ts` looks out from the middle of it in
  nine hundred directions.
- **No rain or snow falls in it and no leaves blow through it** (`scene/falling.ts`). What comes down
  on the roof has landed.
- **Nobody reaches through a wall** (`reachable`). What is in there is offered to somebody who is in
  there with it, and what is outside to somebody outside.
- **A tap on the inside of it goes inside.** A tap is taken for the ground behind whatever was
  tapped, and the ground behind the back wall is round the back. So the inside says where in it
  it was pressed, and `pointedAt` is what somebody means by that. Of several things one behind another
  only the nearest that can be seen hears a tap: it used to be all of them, and the last one won.
- **It sounds like what it is** (`AudioEngine.setIndoors`). The fire, the machine and the night come
  in by the door with the top taken off them. Feet and hands have four walls round them, and what was
  done on the doorstep goes on ringing outside until it has died away. In the rain the iron is the
  loudest thing there is. A step in there is a dry one.

**The other is inside a tree.** "One is hollow at the base: a burned-out cavity a person can stand
inside, dry in any weather." At Cedar Switchback that was soot painted on a trunk, and the maple that is
kept in there lay out in the rain. The northern of the two great cedars has a hole in it now that is
taller than anybody, and behind that is a room of charcoal with a shelf cut into the back of it.

- **The hole is in the tree, and the room is in the landmark.** The cedar is a shape of its species that
  is planted nowhere else (`HOLLOW_CEDAR`). Its sides are left out where the hole is
  (`TubeOptions.open`), and what goes round the edge is bark that has burned. What is inside begins
  where that ends, and both go by `HOLLOW` in `render/measures.ts`.
- **A tree casts no shadow here, so the room casts its own.** It has a second skin a hand's breadth
  further into the wood, which is there for nothing else: where two walls meet the sun got between them
  as a pale line.
- **How dark it is in there is said corner by corner** (`Made.lit`), because nothing in the lighting
  knows how far the day gets into a hole. And charcoal has a third of the shine that everything else
  has, or it is grey.
- **What stops anybody is the tree as it is drawn.** It has buttresses a metre deep, and with one circle
  round all of it somebody either stood well away from the bark or had their head in it.
  `hollow.test.ts` walks at it from all round.
- **What burns is where it is said to be kept**, here and at every campsite: 4.1ao.

### 4.1ao What there is to burn

"A stack of condemned hardwood sleeper offcuts behind the hut, cut short and stacked square by somebody
methodical." Each campsite's file has a sentence like that for each of its three or four woods, and
whoever picks up a piece is told where it came from. There are thirty-nine of them, and what there was to
see, but for the maple in that cedar, was one brown log strewn about wherever the lot had put it.

- **The file says what each is kept by** (`fuel.sources[].by`): one of that campsite's landmarks, or one of
  the kinds of tree there, for what has come down off those. `sorts` is which of logs, kindling and tinder
  there are of it, and how many pieces where the sentence says so: two heavy ones, one pallet slat. Four
  are kept by nothing in particular, and lie where there is room.
- **Where that is, is in the model of the landmark** (`Made.wood`), next to what the wood is in or on: two
  bricks, a tarp, a slate on two stones, a coffee can. Nobody who makes a beach knows where the one rock on
  it is going to be, so it can give several places. `scene/heaps.ts` takes the first of them that is dry
  and level and off the way in, has nothing else in it, and has somewhere in front of it to stand.
- **It is down before the trees are**, and they keep off it. What lies under a kind of tree is put there
  after them, beside the nearest that has room. Only a tree with a name is there before either: the big
  cedar is nearly seven metres through at the foot, and has its own place.
- **How it lies is worked out a piece at a time** (`render/laid.ts`), and each goes by nothing but the ones
  that are there before it. So the last of them is the one that is taken, and none of what is left has
  moved. What somebody has kept is in rows with its ends to whoever comes, or square, or one board on
  another, or in a bundle with a cord round it until the first is taken, or on end in a can. What came down
  by itself is on the ground or across whatever is there already, and not inside a rock.
- **It lies on what can be seen.** The litter is a centimetre and a half over the ground, as far out as
  there is any, and a twig that lay on the ground was under it (`onTheLitter`). A strip of sand or gravel is
  ground as well.
- **Each has a picture of its own** (`render/woods.ts`), and there are as many shapes as there are ways for
  wood to be: split, as it grew, twisted by the wind, sawn with the nails still in it, curled up, cut by a
  beaver. They are all laid out as the fire's own picture is (`firewood.ts`), so that any shape can be cut
  out of any of them, and the bark is painted by what paints it on the trees. Where the cracks in that are
  fine they are twice the size here: this is looked down at by somebody who is standing, and a row of cracks
  that are each thinner than a dot is a row of spots.
- **A lot of it is one thing to draw**, made again when something is taken from it, and darker in between the
  pieces: that is what makes it a stack and not a striped wall. What has a roof over it has no rain and no
  snow on it. The pile by the fire is some of everything that there is at that campsite.
- **It is offered once the thing that it is kept by has said what it is** (`offered` in `ritual.ts`). The big
  button went on offering to look at that, and somebody with only the keys has no other way to take the wood
  beside it.

`fuel.test.ts` asks of every lot, at three camps of every campsite: is it on what is there, is it in
nobody's way, can somebody walk up to it and be offered it, are there as many pieces as its sentence says,
and is it kept by what its file says, and nothing else by anything.

### 4.1ap What takes place

"The light across the water goes out. Nothing else changes. It comes back on about twenty minutes later and
nobody is different." Eighteen of the forty-seven secrets are something that happens, and are for somebody who
is sitting still. They were told that it had, and the light was on. Now that is the other way about: what used
to have them told has it begin, and they are told when they have had it to see. Three of the eighteen were never
for that at all. Stars in a hole in the rock, what a squirrel keeps in a snag and what a fox has put on a log are
things to go and look at, so they are (4.1am).

- **The file says how it goes** (`secrets[].happens`): how long there is of it, when there has been enough of it
  to say what it was, and how much of it they have to have had in sight by then. `packages/sim/src/happening.ts`
  is how far one of them has got and nothing else. What it looks like is for whoever draws it, who asks
  `sinceBegan`.
- **What somebody has in sight is asked of the picture** (`scene/happenings.ts`): whether it is in it, and not at
  its very edge, and whether there is a trunk in front of it. It goes back with what the player is doing
  (`PresenceInput.inSight`), because how long they have seen of it is a rule like any other. Where nobody draws
  anything it waits for nobody.
- **Some of it waits.** A light does not go out behind somebody's back (`begins: 'in-sight'`), and nobody sees a
  window light up in a cliff (`'out-of-sight'`) unless they have looked at nothing else for a minute. Some of it
  stays where it is until it has been seen (`staysAtS`), so that the window does not go out before they look up.
- **It happened, whether they saw it or not.** What goes by behind somebody is over when it is over, and nothing
  is said about it, and it may come again. After twenty-five seconds with their back to it they are told which way
  to look, once. Somebody who has the picture read to them hears what there is to see and which way it is as it
  begins.
- **There is one at a time**, and two and a half minutes of nothing between one and the next. What goes on all
  night, such as the other fire out on Mirror Flats, is part of the night and holds nothing up. While there is one
  the campsite keeps its remarks to itself, and nothing else is heard from a long way off: a train is four minutes
  going by, and went through the middle of "then it is quiet" (`isTakingPlace`).
- **What comes of it further on is in the file as well** (`later`). The storm is four minutes, and in that there is
  thunder, a gust when it is nearest with the air dead still after it, and a fence that hums higher. Each of them is a
  wind (`bringTheWind`, out of wherever the storm has got to) or something to hear, and goes out as an event of its
  own, `went-on`.
- **It comes again on another visit**, less often, and then nobody is told what it is: they know. One that only
  ever happens once has left something behind instead, and that is there on every evening after (`leftHere`): a
  small new vent beside the tub, a fan of grey stones under a snowfield of another shape. What it happened to has
  something else to say for itself from then on (`says.since`).
- **At a shared fire it goes by the clock**, which is the one thing that everybody there has in common
  (`together`). Only what wants nothing but quiet and the right weather comes there, which is three of the twelve.
  What they have in sight, and what they have a torch on, is each person's own, so the light on the ridge stops
  for whoever has theirs on it and for nobody else. So is what they have on their radio.
- **What it does to what can be heard** is in `DOES_TO_THE_BEDS`, beside what the far-off sounds do: whatever
  sings at Pine Hollow stops as the lantern comes round, and starts again as one.

The seven that are lights a long way off are in `scene/skylines.ts` with all the rest of those: `happens` is where
one is at so many seconds into it, and `outFor` is how much is left of one that goes out. One that is carried
along is on the ground there, or on top of the land as it is painted (`topOfLand`), and goes behind whatever
painted tree is nearer than it is (`awayAt`), as well as behind the real ones. Through the binoculars every far lamp
is larger by the root of what everything else is, or a porch two hundred metres off is a disc.

The other five are each in the picture of whatever they happen to:

- **The vents stop in the steam's own shader** (`STEAM.uSteamStops`, from when until when). What is in the air already
  goes on up, and nothing comes after it. The hiss of all three goes through one valve, and the midges that dance over
  them have nowhere to be.
- **The lantern is on the bracket that was always there** (`scene/PostLamp.tsx`), and is a real lamp. It was put there
  behind somebody's back (`begins: 'unseen'`), however long that takes.
- **The snowfield lets go in the paint.** The country all round is one painted strip, and so is what becomes of it: the
  same few columns are painted once as they are and once as they will be, and `Changing` (`render/skyline.ts`) puts each
  dot as the one or the other, with dust in front. Ten times a second, and only the dots that it is about are sent. The
  tarn has it upside down without being told. `scene/thaw.ts` is where it comes down and how fast.
- **The storm is in the sky** (`skyStorm` in `render/skyLights.ts`), and where it is and how high is a rule
  (`packages/sim/src/storm.ts`), because the thunder and the wind come out of it too. It is a shape on a sheet of glass
  held up in front of it, since a top that is flat would be a bow if it went round the sky. It is lit from inside, by
  the moon, and at dusk by a sun that has gone down for everybody lower than it is. Stars are a light on top of the sky
  and not in it, so they have to be told where it is (`behindTheStorm`).
- **A gust goes over everything that grows** (`GUST_GLSL`, in `render/floraMaterial.ts` as well now): the grass furthest
  off lies down first, and where it is strong all of it lies flat.
- **The cairn is ten metres further on than it is** (`strays`, in `scene/astray.ts`), in a fog so thick that it could not
  be made out from where it ought to be. This one is not for somebody who sits still but for somebody who walks up there.
  All there is of it to see, to walk into and to walk up to is over there, and where it ought to be there is a gap in the
  heather. It goes by its weather and not by a clock (`ends: 'unseen'`), and it neither goes nor comes back while anybody
  could see that: whoever draws the place says which of what takes place would come or go in front of them
  (`PresenceInput.watched`), as far as the fog lets it be seen. `ritual.landmarks` still has it where it always is, since
  they have only misjudged it, and whoever wants to know where a thing is now asks `nowAt`. It is told to somebody who has
  been to where it ought to be and then has it in front of them. Somebody who comes on it another way has come to a cairn.

The last three are on the radio, for whoever has that station on (`secrets[].onAir`). There is nothing of them to be
seen, so what they want is that station, and to be heard well enough that somebody would know what it was (`MADE_OUT`).
Two of them used to be told to whoever had anybody on for long enough. The third asked for quiet as well, and a radio is a
noise like any other.

- **The four notes are all that their station plays**, so nothing has to happen. They are told of when somebody has had
  them on for long enough. What was missing was that anything could be heard there, and a way to be on the bridge with a
  radio.
- **The chair and the four words are in the room that the record is playing in.** They wait for it to be over
  (`during`), and begin a second and a half into the end of whichever record that is. For somebody who comes upon the
  station when that is half gone they wait for the next one (`IN_TIME_S`).
- **The hum has another set in it, four seconds late.** What comes out of that one is the station itself as it was four
  seconds ago (`segmentAgo`). So it goes on when the one in the hut is switched off, and never was the one in the hut.

`happenings.test.ts` wants something drawn for everything that a file says happens, or a station that has it on. There
was a list there of what was only told, and there is nothing left to put on it.

### 4.1aq A hand on the radio

It was a page. It dimmed the whole campsite, and it had seven buttons with words on them, a sentence about how it is
worked, and who was coming in, which took four rows of a telephone. Whatever the campsite had to say meanwhile was
underneath it. Two of the three bands could not be tuned by hand. And most of the set that it belonged to was down in
the log that it stands on.

- **It is the set's own face along the bottom of the picture** (`ui/radioFace.ts`), with the campsite as it was above
  it. It has a place of its own in the HUD's column (`dock`), so what is said goes over it and never behind it. It is
  not a page (`isAPage`): nothing is dimmed, what is in sight is still in sight, and the evening goes on.
- **There is no list of stations**, because a radio does not have one. There are numbers on the scale, and a small red
  cross for whoever comes in well enough to have been marked by somebody. Who that is gets said as they come in, in the
  one line that there is for what is heard. How well they come in is to be seen as well: the light behind the scale
  opens out round the needle.
- **A scale is made of what there is to hear on it** (`planBands`). FM goes from 87.5 to 108, and the weather service is
  at 162. One scale from the one to the other is mostly nothing, with everybody at either end of it on the same few
  dots. So a band has parts: its own, and a stretch round whoever is outside that. Each has enough of the glass for a
  number to be read on it, and the needle goes from the end of one to the beginning of the next.
- **A dial is turned by half-widths of a station** (`turnDial`), and not by what the band is counted in. That is what
  makes it the same knob on FM, where a station is a third of a megahertz from side to side, and on AM, where it is
  twelve kilohertz. It was turned by a share of the band: the page reckoned the width of the band, and the rules did so
  once more, and on AM one press of a button went past everybody there was.
- **It holds on to what it has found** (`HOLDS_ON`). Whoever lets go of it close enough to somebody has them come in
  by themselves, a third of a second later, as they did on any good set. So nobody has to find the very middle of one,
  and a hand that is still turning has it all to itself.
- **When it is first switched on it is between stations** (`leftAt`), somewhere about the middle. What there is on it
  is for them to find.
- **A press on the scale is for whoever is there** (`meantFor`): within two dots with a mouse, and five with a finger.
  The big knob goes by a hair at a time when it is turned slowly, and a good deal further in a hurry (`geared`). The
  arrows turn it and go more finely with shift, and plus and minus are how loud it is. There is a key for each band and
  one for off, and each of them is as large as the end of a finger.
- **Its keys are its own, and the rest are the campsite's.** Any other key takes the hand off it and does what it
  always does. To drag the world about is to look round with a hand on the radio, and it stays. A tap on the world is
  somewhere else to be.
- **It comes along** (`takeRadio`). "Reception is a place you walk to rather than a thing you tune for", it says at Cedar
  Switchback, and the radio was on the log. It has a strap. There is a small button for that beside its face, and the key
  is N, and it plays on from just in front of them. With a hand on it they can walk about: a tap is somewhere to go and
  the dial stays where it is, and the keys that walk still walk. Whatever wants both their hands has its face put away,
  and not its sound.
- **It is put down where they stand** (`placeForRadio`): a step in front of them, level, dry, in nothing, and turned to
  them. From within reach of the log that is where it was to begin with. Their head goes down after it, since it is at
  their feet. Where there is no room for it they are told so, and have it still. Whoever reaches for it asks where it is
  (`toReach`), so nothing has to be put together again when it has moved. And the plan of a campsite has it on the log
  for ever, or every tree would stand somewhere else for it.
- **Somebody can be there only somewhere, or sometimes** (`comesIn`): near one of the landmarks, in so much fog or in none,
  while the wind is down, when the fire is high, after midnight, or for as long as there is an aurora. They come up and go
  down again as the radio is carried there or the fog comes in, and a few drift all evening by themselves (`fades`). The
  glass has no mark for whoever is not always there, because it was printed where the set was made.
- **There can be a best place for all of it** (`bestAt`). "Stand on the lip and the dial fills up; sit by the fire and half
  of it goes away", it says at Meltwater Cirque, and the point at Loonwater Narrows is another. Everybody can still be
  had from the log.
- **What each of them plays is written down in the file** (`plays`): what comes after what, for how long, what is said of it
  when it begins, and what anybody says in it. It goes round. Each part of it is the name of a score (`RADIO_SOUNDS`),
  and what that sounds like is nothing to the rules. All fifty-four have it. Whoever the service sends may not, and has one
  of the six recipes, by what kind of a station it is.
- **What is not the same every time is drawn by lot** in the line itself: `{10|15|20} knots`, or `{0..9}` for a figure. It goes
  by the airing, or by the evening where it says `tonights`, so that a forecast is the same each time it comes round and
  another one tomorrow. A talk is as long as the longest way that it can be said, and is not cut off.
- **Somebody left one on** (`radio.leftOn`), over the fireplace in the hut at Copperline Halt. It has one station, and is
  at the same note of it as theirs would be. It can be switched off, and on again.
- **The one on the log is the same set** (`render/radioSet.ts`). Both of them are given the same seven things (`SetNow`)
  and have the same marks on the glass (`render/radioDial.ts`), so the needle on the log is where the needle in front of
  them is. It is one mesh with one small painted sheet, and only the glass, the keys and the knobs are painted again,
  and only when one of those has changed. It stands on the bark with its front to the fire, and a test drops a line on
  to the log under each corner of it.
- **What a band is counted in is held to** (`ON_THE_BAND` in `validate.ts`): megahertz for FM and kilohertz for the other
  two. Two stations had theirs in the wrong one and a third was on the wrong band. Nothing failed, and nobody could ever
  have come to them.

### 4.2 The fidelity bump

Implemented as a **material tier** rather than a separate renderer, so the world stays cohesive:

| Tier | Used by | Behaviour |
| --- | --- | --- |
| `ps1` | everything | full jitter, full affine, 64–128px textures, quantised |
| `ps1Plus` | the SM-01 | reduced jitter, crisp decals, real specular |
| `hero` | the finished sandwich only | jitter off, affine off, a texel to the millimetre or better, sheen/frost/condensation, local light, higher-density geometry |

The post-process dither and low-res pass still apply to hero objects, which is what keeps them *of* the world rather than pasted onto it.

### 4.3 Procedural materials

No binary assets exist (see ADR-0002). Everything seen from close to is unwrapped onto a small sheet painted a texel at a time (`render/sheet.ts`): the hands and the stick, the firewood, the stump and what is on it, the marshmallow, the finished s'more, the machine's lettering, chamber and frost. The rest is drawn into a `canvas` and cached by key (`render/textures.ts`): bark, soil, enamel, brushed aluminium, smoked plastic, decals, ice cream, frost. Every generator is seeded, so a campsite's machine wear is reproducible from its serial.

The generators are behind a `MaterialSource` interface; a glTF/texture-atlas source can replace any key without touching call sites.

---

## 5. Audio (`apps/web/src/audio`)

Fully synthesised WebAudio (ADR-0002). Buses: `ambience`, `fire`, `machine`, `foley`, `ui`, `voice`, each independently attenuable for accessibility, and each with something on the end of it. The fire, the wind, the water and whatever sings go on for as long as anybody is there and are driven by simulation state; machine and foley are event-triggered voices, and so are the animals and what is a long way off (§4.1ai). What falls is a layer of its own on the ambience bus (`falling.ts`: rain in the trees and rain close by, snow on a sleeve, and thunder), and `pages.ts` is the paper and the keys of the interface. The flash and the thunder are one strike: `daylight.ts` decides when, and the engine is told how long after it to sound. Spatialisation goes through `PannerNode`s so multiplayer voice can attach to the same path.

**What a place gives back is how loud it says it is** (`impulse.ts`). Each kind of space is an impulse response made by code, and its `gain` is how loud that is for something that goes on, next to what went in. It used to be how loud its loudest moment was. A fire never stops, so all of its echo was there at once, and the longer the space the louder: in a canyon that was ten decibels over the fire itself, and in a wood three. Now it is about twelve under the fire in a canyon and seventeen in a wood, and at Ashfall Barrens, where "there is nothing to reflect off", there is next to none. What comes back by itself, late and once, is not part of that (§4.1aa).

**What a campsite sounds like is put together in one place** (`soundOf` in `state/worldContent.ts`), for the page, for the tools and for the tests. The page had a list of its own of what it handed over, name by name. Something new was in every measurement and every test, and in the game there was none of it.

**A page may be heard once somebody has pressed something**, and a browser is particular about which part of that it was: a mouse button going down, a finger being lifted, or any key but Escape. Asked at the wrong one it keeps quiet, and nothing says so. So it is asked at all four of them until there is a sound (`App.tsx`). It was only asked when something was pressed down, and whoever had the keys and nothing else heard nothing all evening, and was shown none of the lines that go with what is heard. On a phone the whole way in was silent. No test could have noticed, because looking into a page with Playwright counts as a press: the one that holds this asks nothing of the page until it has pressed (`access`, "the sound").

---

## 6. Multiplayer model

**Topology:** authoritative-ish server session with client prediction for local interaction. The server owns session membership, campsite state, and anything reward- or commerce-relevant.

**Object authority:** every interactable carries a `TemporaryOwnership { holder, grantedAt, expiresAt }`. Picking an object up requests authority; the server grants it if unheld or expired. The holder simulates and broadcasts; others interpolate. Hand-off (passing a roasting stick) is an explicit authority transfer with a short mutual-hold window so the object never visibly teleports.

**Why deterministic sim matters here:** because roasting is deterministic, the network only carries *inputs and authority*, not per-patch thermal state — 32 patches × several floats at 60 Hz would be unshippable. A late joiner receives the seed and input history and reconstructs the marshmallow exactly.

**Transport:** WebSocket for session/state, WebRTC (LiveKit-style abstraction) for spatial voice. Voice is never recorded by default.

**Anti-grief:** authority cannot be stolen from an active holder; destructive actions on another player's in-progress work are not expressible in the protocol; repeated interference is rate-limited. Carrying something about is not interference (`isInterferenceProne`): it goes nowhere unless you are holding it.

### 6.1 How the client stays in step

The client half (`apps/web/src/net/`) needs neither a jitter buffer nor
rollback, because the server hands it an exact safety rule for free. Every
message a session room emits — `input`, `ack`, `authority`, `presence`,
`arrival`, `departure`, `chat`, `snapshot` — is produced inside the room's
serialised queue and leaves on one socket in the order the inputs were stamped.
So **receiving any room message carrying tick T proves every input below T has
already been sent.** The shared timeline advances to that tick and no further,
which means an input can never arrive for a tick already stepped; the client
counts violations and says so rather than diverging quietly. (`pong` and
transport-level `error` are answered outside the queue and are deliberately not
trusted for this.)

Local input is applied on the tick the server *acked*, exactly like everybody
else's — the sender is acked rather than echoed, so the ack is where a player's
own intent enters the timeline. What is predicted is only the *picture*: after
the step, the marshmallow in your own hand is drawn where your pointer is, and
what the world had there is put back before it goes on (`undraw`). Left there, the
world went on from wherever it had been drawn, and whoever was roasting had turned
theirs eleven times as often as everybody watching had seen. Input-to-visible stays
under the §10 limit; the thermal consequence lands one round trip later, which at a
45-second roast is invisible.

**It goes by a step at a time.** What is safe goes up when something arrives, which is about ten
times a second however quiet the fire is. Taken as it came that was six steps in one picture and
none in the next five: everything that moved did it in jerks. `SharedTimeline.pace` is a step for a
step for as long as it is no more than nine behind, more when it is, and straight on to whatever
this player has just pressed, since a hand that has pressed something is waiting to feel it go. A
call to `stepRitual` can still be none of them or several, so whatever has to know about every step
is handed to it as `then` and called after each: a latch, a crackle and a jolt last for one.

**The hand over the fire is whoever's has the stick.** `roastInput` in a ritual is where the
hand is of whoever is looking at the page. While somebody else has the stick, the timeline puts
theirs there for as long as a step takes and yours back after it (`net/timeline.ts`), so the
marshmallow browns the same on every page.

**Whose it is.** There is one stick, one stump and one machine, so there is one s'more in the
making. `ritual.making` is how far along that is, and it is the same on every page. `ritual.stage` is
what *this* person is in the middle of. `ritual.whose` joins the two: `ours`, and the stage goes along
with it; `theirs` or `nobodys`, and they are on their own feet with whatever they have in their own
hand. By yourself it is always yours and the two are one thing, which is why they were one field, and
why a friend's roast put everybody else on their knees over it. What is drawn or heard of the one
being made goes by `making`, and what this player's own body does goes by `stage`.

Who it is comes in two halves. What has been done says who was last seen to be making it
(`SharedTimeline.maker`): whoever put the marshmallow on the stick, has moved it, or has worked the
machine with it inside, and not whoever raked the fire or opened the door to look. That is in the
inputs, so it is the same for everybody. Who has hold of what and who is still here is not, and
`Campfire.maker` asks the leases and the roster. Whoever is making one keeps the stick until theirs is
off the tray, so that nobody begins another on the same stump. A lease runs out in five minutes, so it
is asked for again while they are at it and given back when they are not (`keepHold`): from the frame
loop and nowhere else, so that a page nobody is looking at lets go in the end. One that nobody is
keeping is nobody's. Left on the stick or on the stump it is in nobody's way. Left in the machine it is
for whoever puts a hand to it (`takeOver`).

Once it is off the tray it is in somebody's hand and not in the world. `Hands` in `net/replication.ts`
is what each of the others has in theirs, so that a friend who sets theirs down sets down that one, and
`ritual.sandwich` is only ever ours.

**Presence is a picture and not a fact.** Where somebody is, how they are holding themselves
(`posture`) and what they are doing go round in the clear and into nobody's simulation. `posture`
can be left out, and somebody who does not say is standing. What is left out of an update is as
it was.

**Everybody has a radio of their own.** What it is on, where they have put it and whether the one in the hut has been
switched off is in nobody's inputs. Every station is at the same note of the same piece for all of them, since that goes
by the clock that they do have in common. So two people who have found the same one hear the same thing.

**Walking in is nobody else's business.** `arrive` moves the walker's own stage, and what is
being made goes on without them. Somebody whose page had to be put together again, and who had
been at the fire already, goes back to what they had in their hands. How much of that is eaten is
nowhere in the inputs, so `Campfire` carries it over from the world that was there before.

**A friend's fire is another campsite, and all of it comes in at once.** Opening a link takes
somebody out of their own campsite and puts them in that one (`store.adoptRitual`). The canvas
draws what is in it again by itself whenever it changes size, and it does that before it has been
given anything new. `World` was handed the ground and read the ritual in the store, so for that one
drawing it had the wood of the next campsite and the places to put it of the last. At Longlight
Shore there are a dozen of those and in a bear box there is one: it was asked for the tenth, and the
whole page was gone. So what is drawn in the canvas is handed everything out of the one state
(`WorldProps.state`), and reads nothing in the store for itself while it is being drawn. In a
frame's callback it may.

**One thing a player leaves behind does travel.** `PresenceInput.objects` is
each client's own observation and stays local — but a s'more set on the ground
is not an observation, it is a thing in the world, and it goes into the object
list the wildlife model investigates. An offering that existed on one client
and not the other would be two different object lists, which is two different
sets of animals at one fire. So `leave_offering` is a wire intent like any
other: schema, client mapping, replication path, server replay. The s'more's
own appearance is not sent, because every client derives the identical record
from the same roast — which is what the deterministic core is for.

**What does not converge, and is not pretended to.** The ritual core — fire,
marshmallow, assembly, machine — is exact. The world systems (wildlife,
discovery, radio reception, the sky) are driven by `PresenceInput`, each
client's own observation of its own player, which is deliberately not on the
input wire: a 60 Hz position stream per player is the bandwidth ADR-0006 exists
to avoid. Those are yours, not the campsite's, but for the few far lights that want
nothing of anybody but a clear night: those go by the clock, which is everybody's
(§4.1ap). Blocking somebody is the other
honest divergence: the server stops relaying their inputs in both directions,
so the two of you are genuinely no longer watching the same fire, and the
client says so.

**Where proximity attenuation is applied.** `proximityGain` is a pure function
in the protocol so a client and an SFU-side mixer can agree exactly. The client
applies it per track, per frame, and turns the `PannerNode`'s own distance model
*off* while doing it: two distance curves multiplied together would attenuate a
voice at the treeline twice, and a panner's inverse curve cannot be made to
equal the shared one. The panner keeps the job only it can do — direction, and
the listener basis it shares with the fire and the wildlife.

---

## 7. Persistence

**Three tiers:**

| Tier | Store | Contents |
| --- | --- | --- |
| Session | memory | live simulation state |
| Device | IndexedDB / localStorage | anonymous Passport, settings, un-uploaded photos, offline campsite state |
| Account | PostgreSQL + object storage | Passport, campsites, campsite memory, photo bytes, sandwich records, orders, rewards |

**Local-first.** The ritual works offline. Device state syncs to the account when one exists; the anonymous → linked transition is a *merge*, never a reset (see `protocol` identity linking).

**Campsite traces** carry a `significance` value and a `decayRate`. A nightly job ages traces; those below a floor are removed, those above a ceiling are promoted to permanent landmarks. Significance is never exposed to the client as a number — and, since ADR-0010, is not expressible on the wire at all: a synced trace carries a disposition and a birth time, its lifetime is derived from the disposition, and the evidence the model weighed never leaves the device that produced it.

**Campsite memory syncs per device, not per account** (ADR-0010). Each device reports only the nights it was there and the service sums grow-only counters, which is the only rule that neither loses a night when two devices camp offline nor double-counts on every re-sync.

---

## 8. Backend (`services/api`)

Node 22 + TypeScript on `node:http` with a small typed router (ADR-0005). Domains: identity · passport · campsites · sessions · worldState · rewards · commerce · moderation · analytics. Every storage edge is a repository interface with two implementations — in-memory for tests and dev, PostgreSQL for everything else — chosen at boot by whether `DATABASE_URL` is set. The whole suite runs against both.

**Commerce** uses a custom domain model with a `PaymentProvider` abstraction (Stripe first, fake provider for tests). Raw card data never enters our systems — only provider tokens and intent ids. Every mutating commerce operation requires an idempotency key: same key + same payload replays the original result; same key + different payload is a conflict.

**Security:** HMAC-signed tokens, authorization checked at every resource boundary, high-value rewards validated server-side with claim-once semantics and rate limiting, no secrets in the repository. Staff actions are gated by named per-account capabilities rather than a shared secret (ADR-0011), and rate-limit windows are counted in the database so two instances share one allowance rather than getting one each.

---

## 9. Content pipeline

**Now:** environments are validated TypeScript data objects in `packages/content`, driving procedural generation.

### 9.1 Every field a manifest carries either reaches a player or is authoring metadata

A manifest field that is neither is prose in a file nobody opens. This project accumulated a lot of it: an audit found **46 of 131 fields unread by the client or the simulation**, including five-beat arrival sequences for all twelve environments, three or four described landmarks per campsite, every campsite's soundscape, its firewood, its own firelight colour, and what its SM-01 tends to be like. The catalogue described twelve distinct places and the game rendered one clearing with a machine in it.

**Twelve remain unread, and they are authoring and validation metadata, correctly unread by the runtime:** `inspiration`, `biomeTags`, `invariants`, `seedStreams`, `handcrafted`, and the `performance` block (`midTierDrawCalls`, `midTierTriangles`, `dynamicLights`, `performanceCost`, `lowTierCuts`). The performance block is now *checked* by `e2e/perf.spec.ts` against what the renderer actually produces, and the claim is printed beside the measurement — Pine Hollow claims 74 draw calls and measures about 107, which is the kind of drift that only gets worse in silence. `seedStreams` stays metadata but its *intent* is now implemented: every seeded variation draws from a stream named after itself, so one system's rolls cannot shift another's.

`rewardCodes` was miscounted in the first pass of this audit — it is read, by `services/api/src/domain/liveops.ts`, which validates every code on a seasonal event against the kit catalogue before the event may be published.

**The six that were real gaps are now wired.**

- **`character.treeCover`** decides the treeline (`treesForCover`, `apps/web/src/scene/layout.ts`). The renderer used to sum the density of every vegetation kit over 2.5 m, a rule that contradicted the axis wherever the two disagreed: the cedar switchback is authored `canopy` with sky openness 0.08 and was drawn with half the trees of a `moderate` lake shore, and a mesa graded `none` had two. Kits still decide where inside a cover band a campsite sits, so two dense woods are not the same wood.
- **`character.eeriness`** decides how often, and how unpredictably, a campsite is heard from a long way off (`packages/sim/src/place.ts`). It cannot do more than that: the schema's own calibration rule says the axis "never reaches *threatening*" and "nothing stalks, chases or endangers the player at any value", so a strange place is one that carries sound further and is less sure what it was — never one where something is out there.
- **`activities[].prominence`** decides what this campsite is *for* (`packages/sim/src/survey.ts`). Every environment marks exactly one activity `signature`. It comes first on the list of what is around them, however far off it is, and whoever has that read out is told that it is what the campsite is for and what to try there.
- **`secrets[].channels`** decides how a secret is found — and for `notes`, `strange-objects`, `serial-numbers` and `diagnostics`, `defaultConditions` infers `{ kind: 'inspecting', targetId: secret.id }`, and that is all it takes, whatever else it is about. Thirty of the catalogue's forty-seven carry one of those channels (and one more is the sky in something: `mirroredIn`), and until `packages/sim/src/curios.ts` existed **no code anywhere in the product wrote `presence.inspecting`**: the condition was unsatisfiable, so the secrets were authored, validated, shipped and unreachable. The gap was spatial rather than logical. A condition that says *you are inspecting this secret* only means something if the secret is a thing that is somewhere, and a secret has an id, a title and two pieces of prose but no position. For a while each was given one by lot, and one of four plain shapes to go with it. Now each is on, in or under what its file says it is, and is part of the model of that (4.1am). `finds.test.ts` wants one for every secret of this kind, so a new one without a place fails there and does not turn up somewhere out in the clearing. `stepDiscovery` then treats a deliberate secret differently from a witnessed one: five to twelve seconds of a held look and no rarity roll, against twenty-six seconds and a roll for something you have to be there for. Crouching over a thing is not luck.

- **`procedural.variations`** — sixty authored per-visit differences, five per campsite, each with a range, a unit and a note written as an instruction to whoever implemented it ("Drives fog density, star visibility and how the point light reads"). Nothing had ever rolled one, so every visit to a campsite was the identical visit. `packages/sim/src/variation.ts` rolls each on its own named stream — from the campsite's seed **and which visit this is**, because `campsiteSeed` is stored on the device and reused, so rolling from it alone would have produced the same night every night and changed nothing at all (which is what everything else that is left to chance went on doing for a good while longer: 3.1b); what stays fixed between visits is `invariants`, which is not rolled — and maps the ids onto eleven *roles*; `packages/sim/src/tonight.ts` applies a role by handing a system an adjusted copy of the content it was going to be built from anyway, so no system knows §5.4 exists. Forty-seven of the sixty turn a dial; the other thirteen are recorded in the same table as driving nothing, because the thing they describe — the shape of a restacked cairn, the candle stubs on the shelf — is not modelled. There is deliberately no readout: a variation reaches a player as the thing it changed, never as a line saying what was rolled.

**Two rules keep this from rotting back.**

Adding a field to `packages/content/src/schema.ts` means wiring it or marking it, in its own docstring, as authoring metadata. And `packages/content/test/catalogue.test.ts` holds the catalogue against the code that consumes it: that `VARIATION_ROLES` is exhaustive over the catalogue in both directions, that no campsite varies fewer than three things, that a campsite's cover and its sky openness agree, that no two campsites open on the same line, that no two soundscapes collapse together, that every landmark has something to say. A catalogue whose twelve campsites agree about everything is a catalogue with one campsite in it.

### 9.1a A HUD laid out by hand-computed offsets will eventually cover itself

Every channel in the heads-up display is absolutely positioned by percentage or by a pixel offset from an edge. That is a reasonable way to lay out a HUD over a 3-D scene, and it has one failure mode that no assertion about *content* can see: both elements render, both carry the right text, every test passes, and one is sitting on top of the other.

It happened twice. The notice sat at 19% and the reach prompt at 18% — one percent apart on a button five percent tall — so the sentence introducing a campsite's firewood covered the control for picking any of it, at exactly the moment both appear. And the guidance line sat at `46px × textScale` with a comment claiming it was clear of the corner controls, while overlapping them on all three phones in the mobile suite.

The second is the instructive one, because **no constant could have been correct**. The corner buttons are `7px × textScale` of padding around `12px × textScale` of type inside a container with a *fixed* 12px pad; their height and the guidance's offset scale at different rates, so any single number fails at some text size — and it failed worst for the players who most need large type. The fix is not a better number, it is not having one: the top band is a flex column, the corner row takes the height it takes, and the line flows beneath it.

**The rule:** where two HUD channels can be on screen together, either lay them out so the browser keeps them apart, or check the boxes. `hudBoxes`/`hudCollisions` in `e2e/helpers.ts` read the bounding boxes of every visible channel; `access.spec.ts` runs it at desktop width at the moment the notice and the reach prompt collide, and `mobile.spec.ts` runs it at all three device sizes, which is where a wrapped line makes a collision likeliest and where nobody is looking.

A visual baseline cannot stand in for this. It lets one dot in a hundred be different, so that another sentence is not another picture, and one panel moving under another is less than that.

### 9.2 A campsite's file is written in two voices, and only one of them reaches a player

**The notes are the brief.** They are for whoever draws the place and makes it sound: what a post looks like, what the wind does, and now and then what the place is *for* — "the most patient activity in the game and people love it", "this is the reason the audio engine has a canyon impulse response". Nowhere else is it said as clearly what each campsite is, and a manifest is where that belongs.

They were also what came up on the screen. First as they were, so that somebody at the fire was told about the audio engine. Then with every such sentence taken out on the way, over all 386 strings that could reach a player. That got rid of what was about the game and left what was wrong with the rest: a note for somebody who has to draw a post describes the post, and whoever has just walked up to it can see it. It was 530 lines, half of them over seventy letters and one of them 320, over pictures of what they were about.

**So each file has one block for whoever is standing there, `says`**, and no note in it is ever on the screen. It has a line for each of the five things on the way in, for what the place is like and when that is true, for the SM-01 and for the radio between stations; and one or two for each landmark, each find and each wood, and for what nobody would guess about something they have just begun to do (`tips`). It is 428 lines now, and the longest is 62 letters. `validate.ts` wants one for everything there is and none for anything there is not, holds each to two rows of a plate and no more than two turns about any one thing, and turns away a sentence that has stepped out of the campsite (`isOfTheGame`: the game, the product, the player, what people in general will do). Live content goes through the same validator, so a campsite from the service that has no `says` is not used, and the one compiled in is.

**A line is worth having when it says what cannot be seen from where it comes up, and it is true whenever it does.** A new campsite wants its notes first and its lines last.

`apps/web/src/state/worldContent.ts` is where the lines are handed to the simulation, and is the only place that builds what the simulation is given. It had been copied between a fire of one's own and a shared one, and those two have to agree, because a shared world is built from the same manifest on every page.

**Designed for:** Blender → glTF/GLB with modular kits, atlases, KTX2/Draco compression, LODs, and versioned metadata schemas. Because scene composition already reads from a manifest, swapping a procedural prop for an authored GLB is a manifest edit.

**Live ops** reads the same schemas, so scheduling, preview, rollback, and audit apply to identical content shapes.

Concretely (ADR-0007): live content is an **overlay**, never a replacement. The client boots from the catalogue compiled into it and fetches `GET /v1/content/manifest` afterwards, behind an ETag; a failed, slow or absent fetch leaves a fully working campsite. Documents move `draft → staged → published → retired` and are validated **at publish time by `packages/content`'s own validator** — the same one the compiled catalogue passes — so a malformed environment is an operator's 422 rather than a player's broken world. Every publish, retirement and rollback appends an immutable numbered release; a rollback republishes an earlier release's bodies as new versions rather than rewinding, so the audit trail never loses a step. Activation windows are evaluated server-side against the injected clock, never a client's.

**Physical ↔ digital** (ADR-0008): one signed code format serves package codes, event activations and the multiplayer QR join path. Codes are Ed25519-signed, offline-verifiable, and carry no identity, no capability and no value — the entitlement lives on the print run, server-side. Claim-once is a unique index rather than application logic, and one compromised run is retirable without invalidating every code ever printed.

---

## 10. Performance budgets

Per frame at the 60 FPS target tier (16.6 ms):

| Budget | Target |
| --- | --- |
| Simulation (all systems) | ≤ 1.5 ms |
| Scene graph + culling + draw submission | ≤ 3.0 ms |
| GPU main pass | ≤ 7.0 ms |
| GPU post (dither/upscale) | ≤ 1.5 ms |
| Audio scheduling (main thread) | ≤ 0.5 ms |
| Headroom | ≥ 3.0 ms |

Static budgets: ≤ 120 draw calls on the mid tier · ≤ 75k triangles visible · ≤ 24 MB texture memory · zero per-frame allocation in simulation hot paths.

**The triangle figure was 60k and was raised on purpose.** It was an authored
estimate, written before there was a renderer to measure, and R8 still says
nothing here has ever been profiled on real hardware — so holding it was
deference to a guess. What the shape of this renderer says instead: the
internal buffer is 426×240 upscaled with nearest, so fragment work per frame is
fixed at about a tenth of a megapixel however much geometry is in front of it,
which leaves vertex throughput a long way from the bottleneck on the phones
this targets. Draw calls are the scarce thing, and they are the ones this build
keeps running out of. **Draw calls therefore stay at 120**: raising both would
be raising the budget, whereas raising the one that is not the bottleneck is
choosing where the cost goes. The correct response to cheap triangles and
expensive draw calls is to keep trading one for the other — merging nine ring
stones into a single mesh, instancing a litter field — which is what the art
work has been doing. If a real device contradicts this, the number to move
back is the triangle one.

**Dynamic lights are budgeted per stage, not globally: ≤ 6 in the explorable
world, ≤ 10 in the anchored close-ups.** The original single figure was written
before the hero tier existed. In the world the camera sees a campsite and six
lights is the right ceiling; in the reveal it sees one small object against a
nearly empty scene, and the shading cost of ten lights over a hundred visible
triangles is not the cost of ten lights over a forest. The finished sandwich's
key/fill/rim rig is what fixed the "renders as an unlit silhouette" defect and
is not negotiable. The two cases cannot overlap: a lit torch would be an
eleventh light, so the simulation stows the torch on entering a stage that
needs both hands — you cannot hold a torch and a marshmallow — which makes the
constraint a product rule rather than a render trick.

What is counted is lamps that are lit. There are always thirteen in the scene,
and one that is out, or out of reach, is stepped over at each pixel (§4.1q).

Both figures are pinned in `tools/budgets.mjs` so neither can quietly drift.

**The `high` tier has its own recorded price: ≤ 200 draw calls · ≤ 88k
triangles.** The 120 above is written for `mid` and the wording always said so,
but for a long time nothing checked any other tier, and the single most
expensive thing in the build — the campfire's cube shadow — is only on `high`.
The measurement, once taken, is that a point light's shadow is six faces, so
everything that casts is drawn six more times: **76 draw calls on `mid` against
153 on `high` at the same moment at the same fire**. That is the price of the
shadow, and it is a price worth paying on hardware that can afford it, which is
why the fire casts on `high` and nowhere else. `HIGH_TIER_BUDGETS` in
`tools/budgets.mjs` records it. By day nobody could tell whether it casts any, so they
fade as the sun comes up and are not drawn at all once they have gone (`shadowsAgainst` in
`render/firelight.ts`): at noon at Pine Hollow that is 106 draws where it was 177.

**Adaptive quality tiers** (`low`, `mid`, `high`) scale internal resolution, shadow map size, particle counts, patch grid resolution, draw distance, post-processing, and environment density. Tier is chosen by a startup probe and then put right by asking the device — never by device string sniffing.

What it is asked is **how long a frame takes all the way through**, the drawing
as well as the game's own work. A browser hands the drawing over and carries on,
so a clock round the game's own work reads a few milliseconds on anything at all.
That was the clock this used to go by, and it moved every device up to `high`,
about a second and a half after it arrived, the ones managing ten frames a second
along with the rest. The only way to have the real answer is to read a pixel back
and wait for it, so `AdaptiveQuality` asks while the title is up, where the
answer can go either way, and then only if frames begin to come late. After the
title the tier only goes down, since each change rebuilds the picture (§4.1q).
Frames that come late from a device with nothing much to do are left alone: that
is a phone saving its battery.

A harness build has its tier held still, on `mid` unless a test asks for another,
because the runner has no graphics card and would otherwise be stepped down half
way through everything. That is also how the fault above stayed hidden: twice it
turned up in a measurement and was pinned out of the way. So one test in
`perf.spec.ts` runs with `?quality=auto`, which is what a visitor gets, and
fails if a slow device is ever given more.

**Rule:** responsiveness during tactile interaction outranks fidelity. Input → visible response must stay under 50 ms even when frames are being dropped.

---

## 11. Accessibility architecture

Settings live in one observable store consumed by simulation (assists), rendering (dither, motion, contrast, fire brightness), audio (per-bus volume, transient taming), and UI (text scale, subtitles). Nothing reads device settings directly, so every knob is testable. Assists change dexterity requirements only, never outcomes.

**One key does one thing, and so does one finger.** The keyboard handler is on the
window, so Enter on a button used to press it and act on the world too. A button
that has been moved to with the keyboard keeps Enter and Space, any other key goes
back to the campsite, and a button only a mouse has touched gives way at once. A
pointer on the world owns it until it lifts, and the walking pad keeps its own:
both thumbs' movement reaches the same handler, and each was being measured from
where the other was.

**Whoever has asked for simpler gestures tends the fire with three buttons**: wood on it, the
coals raked and the coals banked. They are there for as long as somebody is beside the fire or
has the stick over it, whether the fire wants anything or not, because to whoever needs them a
button that comes and goes is worse than one that is always there. And they are with all the
others, at the thumb. They were a column of their own half-way up the left of the picture, which
on a small phone was over the pad. Nobody else is offered them: which log to lay on is the one
thing there is to decide at a campsite, and a button for it decides it for them.

**Nothing in the simulation tells React.** What the screen says about things that
change by themselves (heat on the stick, a float, sitting down) is listed in
`changesByItself` in `Hud.tsx`, which the simulation loop compares at every step.
A line added to the HUD that the world can change belongs in that list.

### How the service runs

From TypeScript source, in production as in development and in every test —
`node --import ./runtime/ts-resolve.mjs src/main.ts`. Not a shortcut: the
compiled output could not run and never had, because the workspace packages
declare `"exports": "./src/index.ts"` and a compiled service resolving
`@somemore/protocol` lands on TypeScript. Pointing the packages at built
JavaScript instead would have meant tests resolving `src` while production
resolved `dist`, which is the shape of defect #18. One loading path is worth
more than a conventional artifact. `tsc -b` typechecks and emits declarations
for the project references, and no longer emits JavaScript.

`services/api/Dockerfile` builds from the **repository root**, because the
service imports its workspace packages — including `@somemore/sim`, which it
never names and reaches through `@somemore/content`. `docker-compose.yml`,
`fly.toml` and `render.yaml` all run migrations as a release step rather than at
boot, so two instances cannot race through the same migration. See
[`services/api/DEPLOY.md`](./services/api/DEPLOY.md), which is explicit that the
image has never been built here and lists what was verified instead.

### Where the app is served from

`BASE_PATH` (default `/`) is one value threaded through everything that writes a
path: Vite's `base`, the manifest's `id`, `start_url`, `scope` and icon `src`,
the service worker's registration scope, its precache list, its own script path,
and the API base the client falls back to. The client half reads
`import.meta.env.BASE_URL`, which Vite fills from the same `base`, so there is
no second place to keep in step.

It exists because a GitHub project page serves the app from a subdirectory, and
a build that assumes the origin root does not degrade there — it does not start.
The failures are also worse than a broken picture: a worker registered with a
scope of `/` from a subdirectory is refused outright, and a precache list of
root paths installs *another site on that origin* as this app's offline shell.
Both are invisible until somebody deploys, which is why `e2e/subpath.spec.ts`
builds under a base, serves it there, and asserts that no request is ever made
outside it.

The API base follows the app rather than the origin, for the same reason: an app
that has been moved should take its service with it. `VITE_API_URL` still
overrides, for a service somewhere else entirely.

Overlays share one `useDialog` hook (`apps/web/src/ui/useDialog.ts`) rather than
six copies of the same contract: `aria-modal`, focus moved in on open, Tab and
Shift+Tab cycling inside, focus restored to the opener on close. Anything the
product says that is *not* a transcript of a sound goes to the store's `notice`
channel rather than to subtitles, because subtitles sit behind a setting and a
failure report must not be optional. And anything whose only other channel is a
colour — the SM-01's amber and blue — is also narrated in words by a
visually-hidden live region, which names the colour so the two channels are
describing the same machine.

One thing in that store is deliberately **not** a setting: `controls`, which is
`'pointer'` or `'keyboard'` and follows whatever the player last touched the
campsite with. The guidance line reads it, and so do the two buttons that take the
place of a hand for somebody with the keys alone: off the coals, and off the tray.
Enter does the second of those as well, and then it bites; eight sides to tab between
are for whoever minds which. The setting that is not one exists because an alternate
control scheme that is never named is one nobody finds. There is nothing to switch on
and nothing to discover in a menu; play with a key and the line starts talking about keys. A press on a button is not a hand on the campsite
and says nothing about it: with W, A, S and D under one hand nearly everybody has a
mouse under the other, and those two went from under it as they were pressed. It is
ephemeral and never persisted, because it is an observation about this minute rather
than a preference.

---

## 12. Testing strategy

| Layer | Approach |
| --- | --- |
| Simulation | Deterministic unit tests + golden-timeline replay tests (same seed + inputs ⇒ identical outcome) |
| Content | Schema validation across the whole catalogue; invariants (every environment reachable, weights valid) |
| Protocol | Accept/reject tests on every schema; state-machine legality |
| Backend | HTTP integration tests against a real server on port 0, including authz failures and idempotency replay/conflict |
| Client logic | Unit tests for pure helpers (materials, input mapping, PS1 math, audio math) |
| E2E | Playwright drives the full ritual in Chromium and captures screenshots per stage. Most suites call the game's actions, which is quick and goes round the input; `hands` does the whole ritual with a mouse and then a finger, pressing only what can be seen |
| Geometry | `apps/web/test/raster.ts` draws the real meshes from the real eye with a depth buffer, so a test can ask what is in the picture and what is in front of it, with no browser |
| Visual | A picture of each ritual stage, and of every campsite at noon, against one somebody has looked at. The page's clock is held and let go a picture at a time (`e2e/heldClock.ts`), so the same game is the same picture to the dot and one step of colour in one dot of a hundred is enough to fail. Plus frame-health metrics, plus the guidance line read back as **text** — a whole-frame pixel ratio cannot see a line of 13px type, so without that the words on the screen were unverified |
| Performance | Frame-time instrumentation with a headless budget assertion |

---

## 13. Decision records

| ADR | Decision |
| --- | --- |
| [0001](./docs/adr/0001-deterministic-simulation-core.md) | Deterministic, pure simulation core separate from presentation |
| [0002](./docs/adr/0002-procedural-assets.md) | All assets procedurally generated at runtime |
| [0003](./docs/adr/0003-ps1-render-pipeline.md) | PS1 look via shader jitter/affine + low-res target + ordered dither |
| [0004](./docs/adr/0004-defer-rapier.md) | Defer Rapier behind a physics abstraction |
| [0005](./docs/adr/0005-node-http-backend.md) | `node:http` + typed router instead of a framework |
| [0006](./docs/adr/0006-input-authority-multiplayer.md) | Multiplayer replicates inputs + authority, not simulation state |
| [0007](./docs/adr/0007-live-ops-content-overlay.md) | Live content is a versioned overlay with append-only releases |
| [0008](./docs/adr/0008-signed-offline-verifiable-codes.md) | One signed, offline-verifiable code format for wrappers, events and campfires |
| [0009](./docs/adr/0009-media-storage-behind-an-interface.md) | Photo bytes behind a `MediaStorage` interface, with a real local-disk adapter |
| [0010](./docs/adr/0010-campsite-memory-sync.md) | Campsite memory syncs as per-device counters; the significance score has nowhere to ride |
| [0011](./docs/adr/0011-operator-capabilities.md) | Operators hold named capabilities; the shared ops secret becomes a spent bootstrap |
