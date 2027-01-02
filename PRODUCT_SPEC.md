# Some More — Product Specification

**Status:** living document · v0.2 · source of truth for product behaviour
**Companion documents:** [`ARCHITECTURE.md`](./ARCHITECTURE.md) (how) · [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) (when)

---

## 1. What Some More is

Some More is a cross-platform interactive campfire world for mobile and web.

Its core ritual is:

> arrive at campsite → tend fire → roast a real marshmallow → physically assemble a traditional hot s'more → load it into the Some More **SM-01** transformation freezer → operate the machine → transform it into the real Some More roasted-marshmallow ice cream sandwich → inspect, photograph, share, save, eat, or order it.

The real product is: **graham cracker cookie → chocolate → roasted-marshmallow ice cream → chocolate → graham cracker cookie.**

The transformation from a hot campfire s'more into the finished frozen sandwich is the central product fantasy.

### 1.1 The one emotional goal

> *"I want to eat a Some More ice cream sandwich right now."*

Every system is judged by whether it strengthens **appetite, atmosphere, tactility, discovery, social presence, replayability,** or **Some More identity**. A system that strengthens none of these does not ship.

### 1.2 What it is not

Not a generic camping game. Not a survival game. Not an ecommerce funnel. Not an advergame. Not a quest-heavy RPG. Not a battle-pass product. Not a physics sandbox. Not a horror game. Not a retro-filter gimmick.

This is a **place people return to**, not an advertisement wrapped around a minigame.

### 1.3 The substitution ban (non-negotiable)

The interaction *is* the point. The following substitutions are forbidden at every stage of development, including prototypes:

| Forbidden | Required instead |
| --- | --- |
| A "Roast" button | Manual distance + rotation control over a thermally simulated marshmallow |
| A "Build" button | Freeform 3D placement of each component with magnetic assistance |
| Canned video of the machine | Fully interactive SM-01 ritual, every stage operable |
| Static images of environments | Real interactive 3D campsites |
| Generic dashboard cards | The Campfire Passport as a physical-feeling artifact |
| Purchase prompts before the reveal | Commerce only after the product reveal, entered diegetically |

---

## 2. Creative direction

### 2.1 Visual language

PS1-era low-poly with **selective** modern polish.

**Always PS1:** low-poly geometry · pixelated textures · low internal render resolution · vertex jitter (position snapping in screen space) · affine-style texture instability · ordered dithering · fog with short draw distance · crunchy hard-edged shadows · restrained animation with low keyframe rates.

**Modern where it earns it:** fire, lighting, food appeal, particles, tactile response curves, animation blending, accessibility, performance.

**The picture has a lens, and a moment's memory.** What is bright drags across the dark as somebody turns, and the sun flares through whatever leaves it is behind. Neither happens under reduced motion, and nobody is carried about there: wherever the evening takes them, they blink.

**One hand did all the lettering.** Everything written anywhere, from the name on the title to a volume in Settings, is in the game's own five-pixel letters.

**The fidelity bump.** The finished Some More sandwich is the only object permitted a deliberate fidelity increase: higher texture resolution, chocolate sheen, visible graham structure, frost, crumbs, condensation, and improved local lighting — while remaining cohesive with the world. The bump is *earned by the ritual* and reads as the object being more real than its surroundings. Nothing else in the world gets it. (The SM-01 gets a *half* step: crisper decals and better specular response, because it is Some More technology.)

### 2.2 Mood

Cozy summer-night nostalgia + slightly eerie/liminal PS1 camping game.

**Calibration rule:** the eeriness is *liminal*, not threatening — the feeling of a campground at 2am, not a monster in the woods. Nothing may stalk, chase, jump-scare, or endanger the player. If a moment makes a player want to stop eating, it is wrong. Appetite always wins over atmosphere when the two conflict.

### 2.3 Audio direction

Restrained, physical, believable. Industrial sounds are mechanical rather than musical. The completion tone of the SM-01 is an *appliance finishing*, not a game jingle. Silence is used deliberately.

---

## 3. The SM-01

The Some More SM-01 transformation freezer is a major branded artifact, treated as a plausible industrial object that could inspire a real physical installation.

### 3.1 Design language

Late-1990s industrial refrigeration + early-Y2K technology + restrained Dieter-Rams-influenced functional minimalism.

**Materials:** silver aluminum · industrial white enamel · smoked/translucent Y2K plastics · dark rubber.

**Colour is functional, never decorative:**

| State | Colour | Meaning |
| --- | --- | --- |
| Idle | unlit / dim white | ready |
| Hot & processing | amber | the s'more is still warm; work is happening |
| Freezing & transforming | icy blue | the transformation |
| Fault | amber, slow pulse | attention needed, never punishing |

No RGB. No rainbow. No decorative light shows.

**It can be found and worked in the dark.** A sign on top has the game's name on it, lit by one white tube on a photocell. The rating plate, the readout and the controls are above the door, in front of whoever is standing at it.

### 3.2 The signature ritual

Every stage is operable and every stage has a sound:

1. **Load** the s'more onto the tray, into the chamber
2. **Close** the heavy door (weighted, resists, settles)
3. **Engage** the latch (two-stage clunk)
4. **Set/confirm** controls (three programme keys, a confirm, a readout that says what it is doing)
5. **Pull** the lever (the commitment moment — physical throw with resistance)
6. **Amber processing** — the chamber works while still warm
7. **Relays / compressor / fans engage** — audible mechanical sequence
8. **Transition to blue** — the moment the transformation is real
9. **Frost develops** across the machine's surface and window
10. **Completion tone**
11. **Release latch**
12. **Cold vapour** falls out of the opening door
13. **Reveal** the sandwich

**One thing is lit at a time, and it is the next thing.** Every control can be seen from where the player stands when they need it, and pressed with a mouse, a finger or a key.

**The s'more is never out of the player's sight.** Between the plate and the tray it is in their hand.

**Timing target:** the full run is ~45–75 seconds. Long enough to feel like real refrigeration work, short enough to want to do again. The player may watch through the window, walk away and tend the fire, or talk to friends during the run — the machine does not demand attention, it rewards it.

### 3.3 Serialization

Every campsite has its own SM-01 with:
- a canonical serial number (deterministic from campsite instance + environment)
- unique wear: scuffs, paint loss, decal fade, dents
- unique frost pattern history
- stickers: inspection tags, maintenance decals, campground stamps, occasional oddities
- a maintenance history readable through a service panel
- quirks: a relay that clicks twice, a fan that ramps rough, a display segment that flickers, a door that needs a second push

Quirks are cosmetic-plus-flavour, never a difficulty tax. They are how a player recognises *their* machine.

### 3.4 Future revisions

The machine model is data-driven so prototypes / SM-02 / event units can exist later. **Not a current priority.** Architecture only.

### 3.5 The SM-01 is not a mystery

The SM-01 is explicitly Some More technology. It is documented, serialized, maintained, branded. World mystery lives elsewhere (§8). The machine is the one thing that is *knowable*.

---

## 4. Core gameplay

### 4.1 Fire

The fire looks crunchy and PS1 but behaves systemically underneath.

**Modelled:** fuel mass · wood type · fuel grade (tinder, kindling, split log) · moisture · ember bed mass and temperature · oxygen/airflow · **where every piece of fuel lies in the pit** · ash cover · wind · rain · smoke · steam · radiant heat zones.

**The pit is a place, not a number.** Every piece of fuel has a position and a lean, and everything else about it is read off those: how freely air reaches it, whether the bed's heat is fierce enough to light it, and whether it merely dries. Nobody sets a lean — you choose where to put the wood, and wood laid across the pile rides up on it while wood laid on bare ash lies flat. Building a tepee is therefore the same action as leaning three logs against each other, and raking the fire is the same action as knocking that tepee down.

**Behaviour:** wet wood smokes, steams and steals heat before it burns. A tepee draws like a chimney: tall flame, fast heat, and it eats your wood. The same logs knocked flat burn slowly and keep far more of themselves as coals. Radiant heat carries further than the heat that will light a log, so the stones at the edge of the pit are a drying rack — wood parked there dries for as long as you leave it and never catches. Embers hold heat long after flames die and are the *better* roasting surface, because the window between golden and charred is wide enough to actually work in. Discovering all of this is real skill expression.

**Ash and banking.** Ash builds under a fire that has been burning a while and quietly chokes it — a fire left alone for ten minutes wants raking. Raked *up* over the coals instead, it becomes the technique the whole system turns on: banking starves the flame, holds the heat down in the bed, buries the fuel, and sheds rain. It is how a fire survives a shower without anyone standing over it, and how it survives the night. A campsite you have used before is found banked: grey, cold-looking, nothing moving, and two hundred degrees under the surface.

**Forgiving.** The fire never goes out irrecoverably during a session; embers always allow recovery. Ash never accumulates on its own past the point where the coals stop being roastable. Rain knocks an open bed a couple of hundred degrees down and it comes straight back. There is no fuel scarcity pressure. **Neglect, weather and a badly built fire all cost you the pace of your evening and never the evening.** This is not survival.

**Interactions:** lay fuel of any grade anywhere in the pit · **drag any piece of it somewhere else** · poke/rake the coals · bank the fire under ash · blow/fan air.

**Where the wood comes from.** Every campsite's manifest describes its own firewood — hemlock deadfall off a wet slope, a split-maple stack inside a hollow cedar, driftwood dried against a warm vent — and says how damp each is. Those descriptions are *places*: under the wall, behind the hut, along the edge of the water, or beneath a tree of that kind, and the wood is there as the sentence has it, stacked or bundled or in a can, and looks like what it is. You walk to one, pick up what is there, and are told the catalogue's own sentence about it the first time. An armful is five pieces, so what you bring back is a decision and the walk is the cost of it. The pile at camp is the convenient option and offers split logs only; tinder and kindling — the two things a cold fire actually needs — are out there. The torch on the log is what you take with you, and that is the job it has.

**Coming back.** A campsite you have used before is found the way you left it: banked. No flame, grey ash, nothing moving, and two hundred degrees underneath. Rake it back, blow on what is under it, give it something fine enough to catch. Five minutes of real tending gets you a bed worth cooking on, and none of it can fail permanently.

### 4.2 Roasting

Roasting is the tactile heart of the game and must be systemic, not a timer.

**Control:** the player moves the marshmallow closer to / farther from the heat and rotates it manually. On touch: one continuous drag controls both axes (radial = distance, tangential = rotation) with direct manipulation. On desktop: pointer drag + scroll, or keyboard alternative.

**Model:** the marshmallow surface is divided into independently tracked patches (latitude × longitude). Each patch tracks temperature, moisture, sugar-browning progress, char progress, blister state, and melt/sag contribution.

**Factors:** radiant heat (inverse-square-ish, from flame and ember sources separately) · convection (rising column above the fire is hotter and less stable) · distance · orientation (patches facing the heat receive far more) · exposure time · rotation speed · moisture (must boil off before browning accelerates) · browning · blistering · melting · charring · ignition · wind (shifts the heat column and can gust).

**Outcomes are a spectrum, not pass/fail:** pale · lightly golden · evenly golden · deeply caramelised · blistered · patchy · one-sided · charred · flaming · fallen.

**Ignition** is a real event: the marshmallow catches, burns with its own light, and can be blown out (a real blow/puff input, or a shake/wave) leaving a black crackled shell that is genuinely delicious in the fiction and produces a distinct *Ember* class of sandwich.

**Falling off the stick** is possible when melt exceeds structural integrity. It is a *story*, not a failure: it lands, sizzles, and the player gets another marshmallow. There is no restart, no score, no "try again" screen.

**There is no hard failure. A burned marshmallow is a story.**

### 4.3 Assembly

The hot s'more is physically assembled in 3D: graham cracker → chocolate → roasted marshmallow → graham cracker.

**Method:** freeform placement with subtle magnetic assistance. A piece is picked up off the stump and set down on the plate, by dragging it, by a tap to take it and a tap to put it down, or from the keyboard. Placement genuinely matters (offset, rotation, tilt are recorded and visible in the final sandwich) but never becomes fiddly on a phone. Assist strength is an accessibility setting.

**Materials respond:** chocolate softens and slumps against a hot marshmallow · marshmallow squishes when the top cracker presses down · graham crumbs shed at the edges · smears and drips appear where hot meets cool · a badly aligned stack leans and stays leaning.

**Every sandwich is slightly handmade.** The assembly record (offsets, squish, crumb pattern, smears) is persisted and reproduced on the finished frozen sandwich. Two players never get an identical object.

### 4.4 Transformation

Covered by §3.2. The transformation's inputs are the roast state and the assembly record; its output is a deterministic sandwich record (§4.5).

### 4.5 The sandwich

The finished object carries its history:

| Input | Effect on the finished sandwich |
| --- | --- |
| Browning evenness | Ice cream swirl colour and evenness |
| Char amount | Dark toasted flecks through the ice cream; at high char, the *Ember* class |
| Blistering | Surface texture of the ice cream layer |
| Assembly offsets | The sandwich's lean and layer alignment |
| Squish | Ice cream layer thickness and edge bulge |
| Crumbs/smears | Crumb pattern and chocolate smear on the finished object |
| Machine quirks/wear | Frost pattern, condensation, tiny finish variations |

**Classes** (descriptive, never scored): *Classic · Golden · Ember · Snowdrift · Lopsided · Immaculate* and rarer ones. Classes are named in the Passport, never ranked with stars or points.

### 4.6 Reveal and eating

**Reveal in world first.** The door opens, vapour falls, the sandwich is there on the tray, lit by the machine. The player picks it up. Only then is an optional hero inspection/photo view offered.

**Actions:** inspect (rotate, close look) · photograph · save to Passport · share · order · eat.

**Eating is tactile.** Bites are taken from a chosen side and actually remove geometry. Bites produce: subtle deformation, crumbs falling, chocolate fracturing along a real edge, graham crunch, cold cues (frost, breath vapour, a shiver of the camera), and haptics on capable devices. The sandwich gets smaller and messier. Eating the last bite is a small, quiet moment — not a fanfare.

**Keep it appetizing** is a hard constraint on every visual choice here.

---

## 5. The world

### 5.1 Shape of a session

The core ritual takes **~5–8 minutes**. The campsite is open-ended before and after — arriving early to explore and staying after to sit by the fire are both first-class.

**And the night ends.** About an hour of dark, and then the sky genuinely goes
grey and the sun comes up. This is what makes everything else cost something:
time spent at the water is time the fire spends burning down, and wood is a
walk away. Tending well buys a better tomorrow, never a longer tonight. Nothing
is taken out of the player's hands at daybreak; what ends is the ability to
start the evening over.

**And then the day comes round.** The sky turns all the way through — morning,
midday, afternoon, dusk — and night returns, so a player is never ejected and
can camp at whatever hour they arrive at. The ritual stays a night thing, which
is what keeps it an occasion: a wasted evening costs a whole turn of the sky
rather than the session. A turn is a little over two hours, most of it
daylight, and its length varies with the season because the astronomy is real.

Campsites are **compact but genuinely explorable**: a walkable area with real corners, not a corridor and not an open world.

### 5.2 Secondary activities

Fishing · skipping stones · stargazing · binoculars/telescope · photography · radio · flashlight play · strange objects · wildlife · fire tending.

**Rules:** some may be surprisingly deep. None may compete with making Some More. None generates currency, XP, or obligation.

**What you are using is in your hands.** The rod, the torch, the fork and the s'more are held, by a hand with an arm to it, and do what they do from there: the line runs from the tip of the rod, and the torch lights what its own glass is pointed at. A fish is played by winding in and letting go, and how hard it pulls is told in the bend of the rod and in words. Two of the things in the water are never seen, and never landed.

### 5.3 Forbidden structures

No quest markers. No XP bars. No daily chores. No battle passes. No grind. No conventional level design. No checklists presented to the player.

### 5.4 Environments

Environments are **selected, not assumed** — 20+ concepts are generated and evaluated against: atmosphere · visual identity · fire behaviour · weather · exploration · wildlife · audio · side activities · mystery · SM-01 integration · replayability · product photography · technical feasibility · performance. The strongest **10–12** ship at launch. The full concept set, scoring, and selection live in [`packages/content/CONCEPTS.md`](./packages/content/CONCEPTS.md).

Each launch environment has its own systemic personality: soundscape · weather profile · wildlife roster · available fuels · props · activities · secrets · radio behaviour · arrival sequence · procedural rules · SM-01 quirks.

**And it sounds like itself.** Each environment states a wind character and what that wind is moving *through* — pine needles thirty feet up, dry grass and the tarp, bare rock with nothing to catch it — plus an insect density, how much of the bed is moving water, a reverb space and the level of its quiet floor. All of it reaches the mix, so a snowfield with no insects and a canyon with a river in it are not the same bed of pine wind.

**And its SM-01 is its own.** Each site's manifest weights which quirks the local unit tends to have and names the sticker it tends to carry. A campsite that says damp gets into the door gasket gets a unit whose door is more likely to stick. This is recognition, never difficulty (§3.3): coming back and finding the same fault is the point of it.

**Nobody is told what they can see.** This is a place to look at, and every word is over the picture of it. So there is one line up at a time and never two, and it is two short rows at the most. It says what cannot be seen from there: *The middle one wobbles. Somebody looks after it, and nobody is ever here. The door does not lock.* What to press is a key, or what a finger does, and a word or two for what comes of it. Each of those is shown once, and is not there again tomorrow. What *can* be seen is said as well, but only to somebody who has the picture read to them (§12).

**A campsite remarks on itself, when the remark is true.** Each has a line for its wind, its cold, its insects and what it does to a fire, and the wind's comes when the wind actually gets up; the cold's when the night actually turns cold. It waits for a moment when nothing else is being said and somebody is just standing there, and each is said once, ever. What the ground is and how the land lies are never volunteered at all: they are in front of whoever is standing there. Distant sounds are rare by their own stated minimum gaps and have a caption of a few words, because they are sounds.

**And it is a different night every night.** Each environment names five things about itself that change between visits, with a range and a unit for each: how much wood is on the stack, how wet the duff is, whether the marine layer is in, how high the creek is, how far off the storm is, how bold the grey jay is tonight. They are rolled from the campsite *and which visit this is* — so going back finds the same place on a different night, a shared night is the same night for everybody at that fire, and a replay is the same night again. Each draws from its own named stream, so adding one to a campsite cannot change the others. What stays fixed between visits is stated separately, as the campsite's invariants: the site post and its violet card, the dent in the bear box, the loose middle stepping stone. The roll never rewrites the place: a salt flat whose manifest gives fog a weight of zero does not fog, however hazy the night rolls, and an animal is never made so shy it cannot be found. About a fifth of what is declared drives nothing yet, and is recorded as driving nothing rather than quietly ignored.

**And its horizon is as closed as it says it is.** How much canopy a campsite has is an axis the catalogue grades every environment on, from a salt pan with none to a temperate rainforest with the sky in shreds. The treeline is drawn from that axis; the vegetation kits decide what grows underneath and where inside its band a particular wood sits.

**Asking what is around you is a short list, and what the campsite is for is at the top of it.** Every environment marks one activity as the thing it exists to offer — the tide pools at the north end, the slot that answers you back at two delays, the box you can sit in with steam coming off it. It comes after the fire and before everything that is nearer, each with an arrow that turns as you do and how many paces it is. Somebody who has the screen read to them is told more: what is in reach, what the ground and the night are like, and how that one thing is done, because otherwise they find it by accident or not at all.

**Construction:** modular biome kits + data-driven scene manifests + procedural variation + handcrafted landmarks. An environment is *data*; adding one requires no engine change.

**The arrival is the campsite's own.** Each environment describes its walk in as five beats — the path, the first thing audible before anything is visible, the first thing that resolves out of the dark, what the ground does underfoot, and the moment the site is finally *there*. On the title there are two names, the game's and the campsite's, and the way in. One of the five is said on the walk, up for the whole of it so that it can be read, and the next visit says the next; a second tap goes straight in: nobody is held in a title sequence.

**Landmarks are things you can walk to.** Each campsite names four to six and describes them exactly — a numbered site post with a violet laminated card, an olive-drab bear box dented on the top left, a dead pine caught in the crotch of a living one, three flat stones with the middle one wobbling. Each one is made to its own sentence and to no other, still by rule and from code, so the dent is on the top left and the middle stone does wobble. Each stands where its sentence puts it: eleven metres up the trail, back from the water, across the creek with an end on either bank. You walk round them, and on to the ones that were built to be walked on. What grows there grows round them. Reaching one tells you something about it that you cannot see, once: a sentence to a press, with a mark when there is another. The SM-01 is told the same way.

**Geography:** environments are fictional but inspired by recognisable landscapes. Approximate region may lightly weight which environments appear early. **Every player must eventually be able to discover every core environment** — region never locks content.

### 5.5 Weather, time, astronomy

With permission, real-world context may influence the world: time of day, season/date, approximate region, local weather. **Precise location is never required.** Denial or failure falls back gracefully to curated simulation, and the fallback must be as good as the real thing — never a degraded experience.

Weather evolves during a session and affects fire, visibility, sound, wildlife, exploration, and roasting. Rare dramatic events: fog, storms, meteor showers, snow squalls, heat lightning.

**Weather announces itself.** A change takes the best part of a minute to arrive, and it is remarked on as it *starts* — sensory, never a forecast and never a countdown: *"The wind has turned around, and there is rain in it."* That minute is the whole difference between weather you respond to and weather that happens to you, and everything a person needs to do inside it — sweep the ash over the coals, bring the wood in off the stones — fits comfortably. Rain on an open bed costs a couple of hundred degrees and comes straight back; on a banked one it costs almost nothing. **Weather threatens the fire and never the night.**

**Weather is heard as well as seen, and it is one weather.** There is rain on the trees and rain on the ground, a tick of snow on a sleeve, and thunder as long after the light as the storm is far off. A gale carries off whatever lies on the ground at that campsite, and the trees, the flames and the sparks all lean the one way.

**The night has an arc.** A session carries about six hours of sky across roughly an hour of playing: the moon genuinely crosses and goes down, the constellations that were rising when you arrived are overhead by the time you are eating, and the animals keep their hours. The cold comes on through it and is worst just before it gets light, which is why the fire matters more at four in the morning than it did at ten — the same wood is slower to dry and slower to take. Each part of the night is remarked on once as it turns over. Nothing unlocks, nothing is scored, and staying out is never rewarded; the night simply goes by, and now you can feel it.

Real astronomy may drive moon phase/position, constellations, planets, and meteor showers — rendered through the PS1 art direction (dithered, low-res, beautiful).

**Never lock important content behind waiting for a real astronomical event.** Rare sky events are gifts, not gates.

---

## 6. Persistence and the Campfire Passport

### 6.1 Identity

**Instant anonymous play** — the world boots without an account. Later, seamless linking to Apple / Google / email magic link **without losing progress**. Linking is offered at emotionally correct moments (after a first sandwich, before a share, before an order), never as a wall.

### 6.2 The Passport

The persistent player identity is the **Campfire Passport**: a hybrid of field journal, campground registration booklet, disposable photo album, scrapbook, and PS1 memory-card interface.

**Contents:** Polaroids · stamps · weathered pages · handwritten notes · campsite metadata · sandwich records · receipts · patches · ticket stubs · strange discoveries.

**Explicitly not:** a card grid, a dashboard, a stats screen, a profile page with a completion percentage.

**Boot goes toward the world,** not toward the Passport. The Passport is opened, not landed on.

**Amendment — the overlays are drawn, not styled.** This section previously described the Passport, Settings and the spoken survey as a *warm paper field journal* and left the medium implicit, and the build read that as licence to style them in the browser: anti-aliased Georgia and system sans at device resolution, `rgba()` washes the compositor invents colours for, `border-radius`, `linear-gradient`, `box-shadow`. The world behind them is a 426x240 internal buffer upscaled by a whole number, quantised against a 4x4 Bayer matrix, with a hand-authored 5x9 bitmap face. Two rendering languages in one window: the shipped captures (`artifacts/gallery/overlay-*.png`) read as a browser dialog dropped on top of a game, which is a stronger signal to a player than anything either half was trying to say.

So the *material* stands and the *medium* changes. The overlays are drawn into the pixel buffer, in the game's own eleven colours, in the game's own font, with ordered dithering instead of gradients — the field journal, the campground booklet, the stamps, the polaroids and the weathered paper are all still there, made of pixels this time. The one visual language wins over the one metaphor, because a metaphor a player cannot see past is not doing any work.

Four consequences are binding, not incidental:

- **The DOM is not optional.** A canvas has one node in the accessibility tree. Every heading, paragraph, stamp, photograph and control on a drawn panel is also a real element, positioned exactly over the pixels that stand for it and painted out with `opacity: 0` — never `display: none`, `visibility: hidden`, `aria-hidden` or a one-pixel clip. Focus lives in the DOM; the canvas draws a ring around whatever the DOM says has it (§12).
- **Photographs are developed, not displayed.** A photograph is a runtime capture with no palette. It is box-filtered down to a print about eighty pixels across and ordered-dithered onto the panel's own paper-to-ink ramp — a halftone print in the booklet's ink, which is what a photograph in a campground scrapbook is. It is never an `<img>` floating over the buffer.
- **Type has two sizes, and the text slider still has twenty stops.** A five-pixel bitmap face has 1x and 2x and nothing between. Inside a drawn panel the accessibility dial lands on those; the rest of its range buys line spacing and page margin, which is the half of "larger text" a bitmap face can actually deliver. Everywhere else in the interface the same letters grow by one pixel of the screen at a time, which is more steps than two.
- **§5.3 is unchanged and unrelaxed.** The Passport is a record of sandwiches. Moving it into the buffer is not an invitation to add a number to it.

**A s'more is kept as a picture of itself**, with its class and the day under it. The wafers, the melt, the brown of it and how far it leaned are that one's own; the receipt with every word of it is on the terminal's page. What has been found goes by its name.

**What has not happened yet is drawn as the room left for it.** A dotted ring where a stamp goes, four mounts for a photograph, the outline of a ticket, a line to write on. A new booklet does not say four times over that it is empty.

**What somebody brought back is between the pages.** A permit for somewhere else, with the sand still in its fold. A radio station that is only there in fog, with where it is on the dial in their own hand. There is no room left for either until it is there, and nothing that says so.

**The conversion is complete.** It shipped in two parts, and the second part matters because a half-converted set of overlays is the same defect as none of them: the Passport, Settings and the spoken survey moved first, and the code reader (§14), the order terminal (§11) and the fireside panel (§9) followed. Every overlay in the product is now drawn in the same eleven colours and the same 5x9 face, and the CSS that used to make them — `.sm-overlay`, `.sm-panel`, the frame-and-scroll-region pair, the mark at the cut, the repainted range input — is deleted rather than left shipped.

Three things the second part had to add, each recorded here because each is a decision rather than a translation:

- **The terminal is a plate, not a page.** Paper is for a booklet you have stopped to read; the terminal is an appliance printing an order at you, so it is drawn as a dark case with an amber rule down its edge and cream type reversed out of it. Its former green CRT (`#5affbe` on `#0d1512`) was two colours nobody chose from a palette with no green in it. **Nothing about §11 changes**: commerce stays subordinate, no purchase surface exists before the reveal, and no raw card data is collected anywhere — the fields are an address and an email.
- **A live camera is not developed, it is framed.** The code reader's viewfinder is the one rectangle on any drawn panel that the game does not draw into. `developPhoto` is a treatment for a capture that has stopped moving; running it per frame would be an animation on a panel whose rule is that nothing animates (§12), on a picture whose whole job is to be a lens. So the kit draws the instrument — a sunken aperture with reticle corners — and a real `<video>` sits inside it, clipped to the drawn window.
- **A field is a well with a real input over it, and a caret the canvas draws.** The browser's own caret is inside an element at `opacity: 0` and never reaches the screen, so a drawn panel that did not draw one would leave a typist with no idea where their next character was going. It is solid and still, because there is no blinking anywhere on these panels. A long line folds inside the well, and what is selected is drawn as selected.

And three rules for any page longer than its window, found by reading them on a phone:

- **Every line can be read and every control reached**, at every window and every text size. A page comes to rest on a whole line, never past one nobody has seen.
- **The page stays where you are.** What you are using stays on it when it changes underneath you, and otherwise the line at the top does.
- **People can write their own names.** The face has accented letters. A word in an alphabet it does not have is set whole in the device's own type, in the panel's pixels, rather than as a row of boxes.

### 6.3 Persistent campsites

Campsites remember: moved objects · photos taken · discoveries · notes left · machine history · wildlife relationships · environmental traces · sandwich memories.

**The world evolves while players are gone.** Returning may reveal a dead fire, changed weather, tracks, shifted objects, leaves or snow, wildlife evidence, machine changes, or mysterious artifacts.

**Never punish absence.** Nothing decays into a worse state that must be repaired. Returning is always warm.

A campsite may accumulate history over months or years. **Most traces naturally fade.** Important memories survive in the Passport. A **tiny number** of especially meaningful moments become permanent landmarks in the world itself.

### 6.4 The significance model

An **invisible** model decides what persists, based on: rarity · firsts · repeated interaction · photography · social meaning · world events · explicit player preservation.

**Never expose a memory score.** No numbers, no "significance: 84%", no UI for it. Players experience it only as *the world remembered the right things.*

---

## 7. Wildlife

Lightweight ecosystem behaviour. Animals respond to sound, fire, food, flashlights, weather, and players.

- Persistent individual animals may recur at a campsite and be recognised by the world (and eventually by the player).
- **Quiet behaviour reveals rarer wildlife** — stillness is a mechanic.
- Animals may investigate or steal objects and leave tracks or unusual traces.
- **A day roster as well as a night one.** Each campsite has one or two
  daylight species — a camp-robbing grey jay, a canyon wren off the rock, an
  oystercatcher objecting at length — and they are deliberately sparse. The
  morning after is meant to be mostly evidence: prints in the ash, a s'more
  gone, a stripped cone on the table.
- **A s'more can be left out for them.** Set it on the ground and walk away and
  something may, eventually, come for it — the one thing the ritual's output is
  for besides being eaten. It buys the bond with *that animal* and nothing at
  all for the species: this is not how you get good with foxes, it is how one
  fox learns that this fire is worth visiting. There is no thank you and no
  counter; the world names what took it and stops.
- **Not collectible pets.** No taming meter, no feeding quests, no compendium completion.

---

## 8. Mystery and radio

Environmental storytelling, never traditional quests.

**Channels:** radio · notes · serial numbers · diagnostics · strange objects · distant sounds · wildlife behaviour · recurring figures · campsite changes.

**Radio** carries original lo-fi/ambient stations, environmental programming, strange broadcasts, and optional codes and clues — including references to rare events and physical Some More activations. Tuning is analogue and tactile. The radio can be taken along and put down, because at some campsites who comes in depends on where it stands.

**Rules:**
- All mystery is optional. A player who never engages loses nothing functional.
- Some events occur **once** for a specific campsite/player and leave evidence afterward.
- **It happens first, and is told after.** A light goes out on the far bank, or a lantern goes by on the road, and somebody who was looking is then told in one sentence what there was to it. Nobody is told of anything that was not there to be seen or heard, or that went by behind them.
- **Essential functionality and major rewards must remain reachable by other paths.** A missed one-time event never strands anyone.
- The SM-01 is not part of the mystery (§3.5).

---

## 9. Multiplayer

Architected from the beginning.

**Target:** 2–4 players per campsite, with headroom for larger special-event fires later.

**Joining is diegetic and lobby-less.** A session may begin solo; friends arrive at any moment as distant footsteps, a moving flashlight, spatial voice approaching, a silhouette emerging from the trail.

**Join paths:** invite links · camp codes · QR joins · Passport friend invites.

Friends may join **during any stage** — roasting, assembly, machine operation, eating.

**Shared physics uses intelligent temporary ownership/hand-off** so objects never fight between clients.

**Shared interactions:** pass objects · hand off roasting sticks · tend fire together · move chairs · photograph one another · gesture · sit · high-five · fist-bump · toss sticks · share food.

**Mild physical silliness is allowed; griefing is not.** Ownership rules, no destructive actions on another player's in-progress work, and a short cooldown on repeated interference.

**Leaving:** both an immediate menu exit and a diegetic departure (walk off down the trail) are supported.

**Shared campsites persist. Privacy defaults to private.**

### 9.1 Voice

Spatial voice over a managed WebRTC solution behind a LiveKit-style abstraction.

Supported: open mic · push-to-talk · mute · block · report · per-player volume · proximity attenuation · mic indicators.

**Private voice is not recorded by default.**

---

## 10. Photo and sharing

A real photo mode: free camera · framing · zoom · focus where useful · PS1 treatment · disposable-camera treatment.

**Artifacts:** date stamps · grain · bloom · light leaks · slight misalignment.

**Subjects:** the sandwich · friends · wildlife · landscapes · strange events · the SM-01 · campsite traces.

Photos are saved in the Passport.

**Sharing prioritises the image, not branding.** Output formats: raw PS1 frame · disposable photo · retro save-card · product hero shot. Watermarking is small and tasteful or absent.

---

## 11. Commerce and loyalty

**Commerce is subordinate to the experience.** No purchase surface exists before the product reveal.

After the reveal, the player may choose something like **MAKE THIS REAL**. The fiction is maintained through a Some More terminal interface until conventional checkout UI is legally/practically required (address, payment sheet).

**Launch catalogue: the flagship roasted-marshmallow sandwich only.**

**Payments:** Stripe first, behind a provider abstraction so it can change. Apple Pay and Google Pay preferred, standard card as fallback. **Raw card data is never stored or transmitted through our systems.**

**Built for:** orders · inventory hooks · fulfillment states · promotions · reward redemption · tax/shipping boundaries · refunds/cancellations · idempotency.

**Rewards:** real purchases may grant Passport stamps, points, cosmetics, campsite props, environments, or collectibles. Gameplay may occasionally unlock real-world perks (discounts, free product). **High-value rewards are server validated and abuse-resistant.**

**No manipulative loyalty mechanics.** No streak anxiety, no expiring-points pressure, no artificial scarcity countdowns, no loot boxes.

**Modular future hooks** (architecture only, not blockers): package codes · event QR links · collaboration content · physical SM-01 ↔ digital serial pairing · AR.

---

## 12. Accessibility

Accessibility is part of the architecture, not a settings screen bolted on.

**Presentation:** subtitles · text scaling · reduced motion · reduced flicker · contrast options · colourblind-safe cues · adjustable dithering/effects intensity · camera-shake control · fire brightness control · haptic control · volume and ambience control.

**Gameplay assists:** automatic marshmallow rotation · simplified gestures · stronger assembly snapping · forgiving timing · alternate control schemes.

**Rules:**
- Assists never change what the player can achieve, only the dexterity required.
- No information is delivered through a single channel — anything audible has a visible counterpart and vice versa.
- The fire brightness and flicker controls must genuinely tame the fire without removing it.
- An alternate control scheme must be **discoverable in the scheme it belongs
  to**. The guidance line follows whatever the player last used, so a keyboard
  player is told about the arrow keys rather than told to drag. A path nobody
  is told about is a path nobody takes, and it is not a settings toggle: there
  is nothing to find and nothing to switch on. A hint goes once it has been
  read or acted on, and stays for anybody who would rather it did ("Keep the
  hints up"). The whole list is in Settings, drawn as keys.
- What is on the screen is not said on the screen, and it *is* said to somebody
  who is having the screen read to them. One voice at a time is a rule for the
  picture and not for the page: nothing is left out of that.
- Every act in the ritual is the act, not a control that performs it. Taking the
  marshmallow off the fire is pulling the stick back past the coals; taking the
  sandwich out is taking hold of it and lifting. Where a button remains for the
  alternate control scheme it is always in the accessibility tree, and on the
  screen only for whoever is using that scheme, so neither path is a degraded
  version of the other. Neither is one a longer way round: there is one key for
  taking it out and for every bite.
- Guidance follows the state of the thing it is about. A machine mid-cycle does
  not ask to be loaded, and a stage that needs nothing from the player says so
  rather than repeating the last instruction it had.
- Input given is input applied. A discrete press must reach the simulation when
  it is pressed rather than on the next rendered frame — the simulation runs at
  a fixed rate whatever the renderer manages, and the players an alternate
  scheme exists for are the likeliest to be on the device that renders slowly.

---

## 13. Performance

**Target: 60 FPS on capable modern phones**, with adaptive quality tiers supporting roughly the previous 4–5 years of devices.

**Scaled per tier:** internal resolution · lighting · shadows · particles · texture quality · draw distance · physics complexity · post-processing · environment density.

**What a device is given is decided by how long it takes to draw it**, timed while the title is up. After that it is only ever given less.

**Rules:** profile real bottlenecks, never guess. **Responsiveness during tactile interactions is prioritised over visual fidelity** — if a frame must be dropped, drop it in the trees, never in the player's hands.

Budgets live in [`ARCHITECTURE.md`](./ARCHITECTURE.md#performance-budgets).

---

## 14. Content and live ops

**Asset pipeline:** Blender → glTF/GLB, with modular kits, atlases, compression, LODs, optimized meshes, metadata, and versioned schemas.

Content is authored so artists and operators can add environments, props, wildlife, weather profiles, radio, rewards, and events **without changing engine code**.

**CMS / live-ops** covers: environments · rarity weights · events · weather · rewards · radio · collaborations · QR campaigns · package codes · multiplayer limits — with scheduling, preview, rollback, audit history, and permissions.

---

## 15. The product decision rule

When two approaches conflict, ask in this order:

1. Which makes the Some More ritual stronger?
2. Which makes the sandwich more desirable?
3. Which makes the campsite feel more like a real place?
4. Which feels more tactile?
5. Which creates stronger social presence?
6. Which preserves discovery and mystery?
7. Which is more accessible and performant?
8. Which is more maintainable?
9. Is this merely additional complexity?

**If the primary argument for something is "more features," do not build it.**

---

## 16. Quality bar

A feature is complete only when it is: integrated · usable · tested · visually coherent · performant · accessible where relevant · documented · resilient to realistic failure.

**Compiling is not complete.**

### 16.1 The recurring evaluation

Asked repeatedly, out loud, against the running product:

- Does the campfire feel alive?
- Is roasting satisfying?
- Does assembly feel tactile?
- Does the SM-01 feel physical and iconic?
- Is the transformation rewarding?
- Does the final sandwich look delicious?
- Is mobile interaction comfortable?
- Does the world feel like Some More rather than a generic camping game?

Weak answers are defects. They are fixed, not deferred.

---

## 17. Priority order

| Priority | Goal | Contents |
| --- | --- | --- |
| **P1** | **Prove the magic** | boot → approach → fire → roast → assemble → SM-01 → transform → reveal. Real, tactile, visually convincing. |
| **P2** | **Make it a place** | exploration · first environments · weather · audio · wildlife · photography · Passport · persistent campsite memory · mystery/radio |
| **P3** | **Make it shared** | avatars · multiplayer · joining/leaving · shared interactions · persistent group campsites · spatial voice |
| **P4** | **Connect digital and physical** | ordering · loyalty/rewards · CMS/live ops · event/QR architecture · physical/digital bridges |

Future systems (AR, large events, advanced collaboration tooling, expanded catalogues) are architected cleanly but never take effort from the core experience.

---

## 18. Deviations from the original brief

Recorded honestly, with reasoning, as permitted by the brief's creative authority clause.

| # | Deviation | Reasoning |
| --- | --- | --- |
| D1 | **All assets are procedurally generated at runtime** (textures via canvas, geometry via code, audio via WebAudio synthesis) instead of a Blender → glTF pipeline. | No art assets exist and none can be authored in this environment. Procedural generation produces a *real, complete, working* product now. The glTF pipeline and asset schemas are architected and documented so authored content can replace procedural content per-object without engine changes. This is a build-order decision, not a design change. |
| D2 | **Rapier is deferred behind a physics abstraction**; the shipped loop uses purpose-built deterministic solvers. | Every P1 interaction (roasting, assembly, machine, eating) needs *deterministic, tuned, networkable* behaviour, which general rigid-body physics makes harder, not easier. Rapier's real value is secondary props (tossed sticks, skipped stones, crumbs). Adding a WASM physics engine before it is needed costs bundle size and startup time against zero P1 benefit. See ADR-0004. |
| D3 | **Eating removes real geometry** rather than swapping bite-state meshes. | Directly serves "eating should be tactile" and costs little. |
| D4 | The **ember bed is the superior roasting surface**, discoverable rather than taught. | Gives roasting genuine skill depth without a tutorial, and rewards fire tending — linking two systems that would otherwise be independent. Measured: over coals there is a wide window between golden and charred; in the flame column there is almost none. |
| D5 | **The SM-01 lights its own chamber, control panel and sign.** | Not in the original design language, but a real freezer does exactly this, and without it the machine is unreadable in a dark campsite. Functional lighting, consistent with §3.1 — it is not decorative. |
| D6 | **The sandwich carries its own key/fill/rim lighting.** | The spec permits "improved local lighting" as part of the fidelity bump. Without it the finished product rendered as a black silhouette, which is the one thing this object may never be. |
| D7 | **The night has a light floor that is not physically justified.** Ambient and hemisphere terms sit well above what moonlight alone would give. | The PS1 pipeline quantises to 5 bits per channel, so anything under about 8/255 renders as pure black rather than as very dark. A physically honest moonless night therefore renders as a black rectangle, not a dark wood. The floor stands for dark adaptation, which the renderer has no model of and a person sitting by a fire for ten minutes genuinely has. Everything above the floor is still the real moon: altitude, azimuth and illuminated fraction for the date, attenuated by the weather's own cloud cover. The difference between nights is real but compressed: the ground by a dead fire reads about 13/255 with no moon and 19 under a full one, because at the honest ratio a full moon left the fire with nothing to do. The floor holds in bad weather as well as clear (`e2e/night.spec.ts` measures both). |
| D8 | **The order terminal asks the service what it can take, rather than knowing.** | The client reads `paymentsConfigured` and the provider name off `/v1/meta` and shows what that implies. It means a deployment with no processor says so truthfully instead of the client guessing, and the day credentials are configured the terminal starts taking payments with no client change. |
| D9 | **There is no list of stations and nobody's name is on the dial**, only a small cross where somebody comes in well enough to have been marked. | A scale has numbers on it, and who is there is what a dial is for finding out. Names side by side on a few millimetres of glass print as a smear, on a real dial and on this one. Who it is gets said when they come in. |
