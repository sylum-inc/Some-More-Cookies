/**
 * How the words that are said on the radio sound.
 *
 * Written down by ear, the way a dictionary does it: each sound of a word by
 * its letters (`SOUNDS` in `saying.ts`), and behind a vowel a 1 where the word
 * leans on it and a 2 where it leans a little. What a word has no 1 in is not
 * leaned on at all.
 *
 * What a station says is in its campsite's file (`says`), and a word that is in
 * one of those and not in here is not said. `audio-talk.test.ts` goes through
 * all of them.
 */

import { SOUNDS, type Ending, type Phrase, type Said, type SoundId } from './saying.js';

const WRITTEN = `
a ax | about ax b aw1 t | above ax b ah1 v | advisory ae d v ay1 z er iy | after ae1 f t er | again ax g eh1 n | ago ax g ow1 |
agricultural ae2 g r ix k ah1 l ch er ax l | ahead ax hh eh1 d | air eh1 r | airport eh1 r p ao2 r t | all ao1 l | almost ao1 l m ow2 s t |
alpha ae1 l f ax | already ao l r eh1 dx iy | am ae2 m | anchor ae1 ng k er | and ax n d | ann ae1 n | another ax n ah1 dh er | any eh1 n iy |
anybody eh1 n iy b aa2 dx iy | anyone eh1 n iy w ah2 n | anything eh1 n iy th ih2 ng | anyway eh1 n iy w ey2 | april ey1 p r ax l | are er |
as ae2 z | ashfall ae1 sh f ao2 l | ask ae1 s k | asked ae1 s k t | asleep ax s l iy1 p | at ae2 t | avalanche ae1 v ax l ae2 n ch |
back b ae1 k | ball b ao1 l | bar b aa1 r | bear b eh1 r | been b ih2 n | before b ix f ao1 r | began b ix g ae1 n | begins b ix g ih1 n z | below b ix l ow1 |
bend b eh1 n d | between b ix t w iy1 n | big b ih1 g | bill b ih1 l | bird b er1 d | biscuit b ih1 s k ix t | black b l ae1 k |
blower b l ow1 er | blue b l uw1 | bluff b l ah1 f | boat b ow1 t | boot b uw1 t | boots b uw1 t s | bottoms b aa1 dx ax m z |
bridge b r ih1 jh | bring b r ih1 ng | buoy b uw1 iy | buoys b uw1 iy z |
called k ao1 l d | calling k ao1 l ih ng | calm k aa1 m | camp k ae1 m p | can k ae2 n | canoe k ax n uw1 | cape k ey1 p | cat k ae1 t |
chain ch ey1 n | chairs ch eh1 r z | checking ch eh1 k ih ng | church ch er1 ch | cicada s ix k ey1 dx ax | clear k l iy1 r |
closed k l ow1 z d | closing k l ow1 z ih ng | cloud k l aw1 d | coast k ow1 s t | coastal k ow1 s t ax l | cold k ow1 l d | come k ah1 m |
comes k ah1 m z | coming k ah1 m ix ng | conditions k ax n d ih1 sh ax n z | copied k aa1 p iy d | copper k aa1 p er | copperline k aa1 p er l ay2 n | copy k aa1 p iy |
cotton k aa1 t ax n | coordinated k ow ao1 r d ix n ey2 dx ix d | could k uh2 d | counted k aw1 n t ix d | county k aw1 n t iy | craft k r ae1 f t | creek k r iy1 k | crew k r uw1 |
cypress s ay1 p r ix s |
dale d ey1 l | dales d ey1 l z | danger d ey1 n jh er | day d ey1 | daughters d ao1 dx er z | decided d ix s ay1 dx ix d | deep d iy1 p |
degrees d ix g r iy1 z | delta d eh1 l t ax | desk d eh1 s k | dew d uw1 | did d ih1 d | do d uw1 | does d ah1 z | dog d ao1 g |
dogger d aa1 g er | dogs d ao1 g z | dome d ow1 m | door d ao1 r | down d aw1 n | drive d r ay1 v | driving d r ay1 v ih ng |
east iy1 s t | eat iy1 t | echo eh1 k ow | effect ix f eh1 k t | eight ey1 t | eighteen ey2 t iy1 n | eighty ey1 dx iy |
eleven ix l eh1 v ax n | else eh1 l s | end eh1 n d | every eh1 v r iy | everywhere eh1 v r iy w eh2 r | expressway ix k s p r eh1 s w ey2 |
fair f eh1 r | falling f ao1 l ih ng | family f ae1 m l iy | fastnet f ae1 s t n eh2 t | feed f iy1 d | feet f iy1 t | ferry f eh1 r iy |
field f iy1 l d | fifteen f ih2 f t iy1 n | fifty f ih1 f t iy | fine f ay1 n | fire f ay1 er | first f er1 s t | fisher f ih1 sh er |
five f ay1 v | fog f aa1 g | foot f uh1 t | for f er | forecast f ao1 r k ae2 s t | forties f ao1 r dx iy z | forty f ao1 r dx iy | foul f aw1 l |
four f ao1 r | fourteen f ao2 r t iy1 n | fourth f ao1 r th | freezing f r iy1 z ih ng | from f r ax m |
gate g ey1 t | get g eh1 t | gets g eh1 t s | giving g ih1 v ih ng | go g ow1 | going g ow1 ix ng | goats g ow1 t s | good g uh1 d | got g aa1 t |
grant g r ae1 n t | green g r iy1 n | ground g r aw1 n d | gull g ah1 l | gusting g ah1 s t ih ng |
had hh ae2 d | hail hh ey1 l | hall hh ao1 l | halt hh ao1 l t | hanson hh ae1 n s ax n | harbour hh aa1 r b er | hardly hh aa1 r d l iy |
harlan hh aa1 r l ax n | has hh ae2 z | have hh ae2 v | hay hh ey1 | he hh iy2 | head hh eh1 d | headed hh eh1 dx ix d | heard hh er1 d |
hebrides hh eh1 b r ix d iy2 z | here hh iy1 r | heron hh eh1 r ax n | hi hh ay1 | high hh ay1 | him hh ih2 m | his hh ih2 z | home hh ow1 m | horn hh ao1 r n |
hour aw1 er | hours aw1 er z | how hh aw1 | humber hh ah1 m b er | humidity hh y uw m ih1 dx ix dx iy | hundred hh ah1 n d r ix d |
hungry hh ah1 ng g r iy |
I ay2 | ice ay1 s | if ih2 f | in ih2 n | inches ih1 n ch ix z | index ih1 n d eh2 k s | information ih2 n f er m ey1 sh ax n |
inland ih1 n l ae2 n d | inner ih1 n er | is ih2 z | island ay1 l ax n d | isle ay1 l | it ih2 t |
juniper jh uw1 n ix p er | just jh ah1 s t |
kept k eh1 p t | kilo k iy1 l ow | kitchen k ih1 ch ix n | knots n aa1 t s | know n ow1 | known n ow1 n |
ladder l ae1 dx er | lake l ey1 k | lakes l ey1 k s | landing l ae1 n d ih ng | lane l ey1 n | lanes l ey1 n z | lantern l ae1 n t er n |
late l ey1 t | later l ey1 dx er | leave l iy1 v | ledges l eh1 jh ix z | left l eh1 f t | less l eh1 s | let l eh1 t | letter l eh1 dx er |
level l eh1 v ax l | life l ay1 f | light l ay1 t | lights l ay1 t s | like l ay1 k | likes l ay1 k s | lima l iy1 m ax | lincoln l ih1 ng k ax n |
line l ay1 n | listening l ih1 s ax n ih ng | little l ih1 dx ax l | lived l ih1 v d | long l ao1 ng | looked l uh1 k t | looking l uh1 k ih ng |
looks l uh1 k s | loon l uw1 n | low l ow1 | lower l ow1 er | lucky l ah1 k iy | lundy l ah1 n d iy |
magnetometer m ae2 g n ix t aa1 m ix dx er | main m ey1 n | major m ey1 jh er | malin m ae1 l ih n | man m ae1 n | map m ae1 p |
marine m er iy1 n | mary m eh1 r iy | may m ey1 | me m iy1 | mesa m ey1 s ax | mike m ay1 k | mile m ay1 l | miles m ay1 l z | milepost m ay1 l p ow2 s t |
minor m ay1 n er | minute m ih1 n ix t | minutes m ih1 n ix t s | miss m ih1 s | missed m ih1 s t | moderate m aa1 dx er ix t | moon m uw1 n | more m ao1 r |
moreno m er ey1 n ow | morning m ao1 r n ih ng | moss m ao1 s | most m ow1 s t | mother m ah1 dh er | moving m uw1 v ih ng | mud m ah1 d | my m ay2 |
name n ey1 m | narrows n eh1 r ow z | need n iy1 d | neighbours n ey1 b er z | never n eh1 v er | new n uw1 | next n eh1 k s t | night n ay1 t |
nine n ay1 n | nineteen n ay2 n t iy1 n | ninety n ay1 n t iy | no n ow1 | nobody n ow1 b aa2 dx iy | none n ah1 n | north n ao1 r th |
northbound n ao1 r th b aw2 n d | northeast n ao2 r th iy1 s t | northwest n ao2 r th w eh1 s t | not n aa1 t | notes n ow1 t s | nothing n ah1 th ih ng |
novak n ow1 v ae2 k | november n ow v eh1 m b er | now n aw1 | number n ah1 m b er |
oats ow1 t s | observatory ax b z er1 v ax t ao2 r iy | occasionally ax k ey1 zh ax n ax l iy | of ax v | oh ow1 | okay ow2 k ey1 | old ow1 l d |
on aa2 n | one w ah1 n | ones w ah1 n z | only ow1 n l iy | open ow1 p ax n | opens ow1 p ax n z | or er | out aw1 t | outer aw1 dx er | outlook aw1 t l uh2 k | over ow1 v er |
paddle p ae1 dx ax l | parade p er ey1 d | pass p ae1 s | people p iy1 p ax l | pie p ay1 | pigs p ih1 g z | pike p ay1 k | pine p ay1 n |
pitch p ih1 ch | please p l iy1 z | point p oy1 n t | poor p uh1 r | price p r ay1 s | proceed p r ax s iy1 d | province p r aa1 v ix n s |
purpose p er1 p ax s | put p uh1 t |
quithpt k w ih1 th p t |
radio r ey1 dx iy ow2 | rain r ey1 n | raining r ey1 n ih ng | rains r ey1 n z | ramp r ae1 m p | ran r ae1 n | reach r iy1 ch |
reason r iy1 z ax n | red r eh1 d | reed r iy1 d | report r ix p ao1 r t | reporting r ix p ao1 r dx ih ng | rest r eh1 s t | ridge r ih1 jh | right r ay1 t |
rising r ay1 z ih ng | river r ih1 v er | rivers r ih1 v er z | road r ow1 d | rock r aa1 k | runs r ah1 n z |
safely s ey1 f l iy | said s eh1 d | sale s ey1 l | salt s ao1 l t | same s ey1 m | sands s ae1 n d z | sandwich s ae1 n w ih2 ch | saw s ao1 |
say s ey1 | screen s k r iy1 n | sea s iy1 | seats s iy1 t s | second s eh1 k ax n d | seconds s eh1 k ax n d z | see s iy1 | seed s iy1 d |
seeing s iy1 ih ng | selling s eh1 l ih ng | seven s eh1 v ax n | seventeen s eh2 v ax n t iy1 n | seventy s eh1 v ax n t iy | she sh iy2 |
shipping sh ih1 p ih ng | shop sh aa1 p | short sh ao1 r t | showers sh aw1 er z | sign s ay1 n | since s ih1 n s | single s ih1 ng g ax l | sister s ih1 s t er |
six s ih1 k s | sixteen s ih2 k s t iy1 n | sixty s ih1 k s t iy | size s ay1 z | sky s k ay1 | slopes s l ow1 p s | slow s l ow1 | small s m ao1 l |
snow s n ow1 | snowing s n ow1 ih ng | so s ow2 | sofa s ow1 f ax | soil s oy1 l | some s ah2 m | somewhere s ah1 m w eh2 r | sorry s aa1 r iy |
south s aw1 th | southeast s aw2 th iy1 s t | southwest s aw2 th w eh1 s t | spelled s p eh1 l d | spray s p r ey1 | stages s t ey1 jh ix z |
star s t aa1 r | staying s t ey1 ih ng | steady s t eh1 dx iy | steps s t eh1 p s | still s t ih1 l | stone s t ow1 n | storm s t ao1 r m |
street s t r iy1 t | swap s w aa1 p | swing s w ih1 ng |
take t ey1 k | tango t ae1 ng g ow | tell t eh1 l | temperature t eh1 m p r ax ch er | ten t eh1 n | thames t eh1 m z | than dh ax n |
thank th ae1 ng k | that dh ae2 t | the dh ax | their dh eh2 r | them dh eh2 m | then dh eh1 n | there dh eh2 r | they dh ey2 | thing th ih1 ng |
think th ih1 ng k | thirteen th er2 t iy1 n | thirty th er1 dx iy | this dh ih2 s | those dh ow1 z | thousand th aw1 z ax n d | three th r iy1 |
through th r uw1 | thursday th er1 z d ey2 | time t ay1 m | times t ay1 m z | tire t ay1 er | to t ax | together t ax g eh1 dh er | told t ow1 l d | tomorrow t ax m aa1 r ow2 |
tone t ow1 n | tonight t ax n ay1 t | too t uw1 | top t aa1 p | town t aw1 n | track t r ae1 k | tree t r iy1 | trees t r iy1 z | trout t r aw1 t | truck t r ah1 k |
try t r ay1 | turn t er1 n | turtle t er1 dx ax l | twelve t w eh1 l v | twenty t w eh1 n t iy | two t uw1 |
union y uw1 n y ax n | universal y uw2 n ix v er1 s ax l | up ah1 p | us ah2 s | use y uw1 z | used y uw1 z d | usually y uw1 zh ax l iy |
variable v eh1 r iy ax b ax l | visibility v ih2 z ix b ih1 l ix dx iy | viking v ay1 k ih ng | visit v ih1 z ix t | voice v oy1 s |
wall w ao1 l | wanted w aa1 n t ix d | warm w ao1 r m | warning w ao1 r n ih ng | warrant w ao1 r ax n t | was w ax z | water w ao1 dx er |
waters w ao1 dx er z | waves w ey1 v z | way w ey1 | we w iy2 | weather w eh1 dh er | weekend w iy1 k eh2 n d | well w eh1 l | weller w eh1 l er |
were w er | west w eh1 s t | what w ah1 t | when w eh2 n | where w eh1 r | which w ih1 ch | while w ay1 l | whiskey w ih1 s k iy | who hh uw1 |
whole hh ow1 l | why w ay1 | wight w ay1 t | will w ih2 l | willow w ih1 l ow | wind w ih1 n d | window w ih1 n d ow | winds w ih1 n d z |
winter w ih1 n t er | with w ih2 th | work w er1 k | worry w er1 iy | would w uh2 d | wrote r ow1 t |
years y iy1 r z | yes y eh1 s | you y uw2 | your y er | zero z iy1 r ow | zone z ow1 n |
A ey1 | B b iy1 | C s iy1 | D d iy1 | E iy1 | F eh1 f | G jh iy1 | H ey1 ch | J jh ey1 | K k ey1 | L eh1 l | M eh1 m | N eh1 n | O ow1 | P p iy1 |
Q k y uw1 | R aa1 r | S eh1 s | T t iy1 | U y uw1 | V v iy1 | W d ah1 b ax l y uw2 | X eh1 k s | Y w ay1 | Z z iy1
`;

const WORDS: ReadonlyMap<string, readonly Said[]> = new Map(
  WRITTEN.split('|').map((entry) => {
    const [word = '', ...sounds] = entry.trim().split(/\s+/);
    return [
      word,
      sounds.map((one, i): Said => ({
        sound: one.replace(/[12]$/, '') as SoundId,
        weight: one.endsWith('1') ? 1 : one.endsWith('2') ? 2 : 0,
        ...(i === sounds.length - 1 ? { ends: true } : {}),
      })),
    ];
  }),
);

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** 214 is two hundred fourteen, to anybody who would be saying it here. */
function inWords(number: number): string[] {
  if (number >= 1000) return [...inWords(Math.floor(number / 1000)), 'thousand', ...(number % 1000 ? inWords(number % 1000) : [])];
  if (number >= 100) return [ONES[Math.floor(number / 100)]!, 'hundred', ...(number % 100 ? inWords(number % 100) : [])];
  if (number < 20) return [ONES[number]!];
  return [TENS[Math.floor(number / 10)]!, ...(number % 10 ? [ONES[number % 10]!] : [])];
}

/** What is written there, a word at a time: 9.4, 2:05 and KCHL are more than one. */
function wordsIn(written: string): string[] {
  const [, hour, minutes] = /^(\d+):(\d\d)$/.exec(written) ?? [];
  if (hour && minutes) return [...inWords(Number(hour)), ...(minutes === '00' ? [] : minutes[0] === '0' ? ['oh', ONES[Number(minutes)]!] : inWords(Number(minutes)))];
  const [, whole, part] = /^(\d+)(?:\.(\d+))?$/.exec(written) ?? [];
  if (whole) return [...inWords(Number(whole)), ...(part ? ['point', ...[...part].map((digit) => ONES[Number(digit)]!)] : [])];
  return /^[A-Z]{2,}$/.test(written) ? [...written] : [written];
}

/** What is written there, a word at a time, each as it is in the dictionary if it is in there. The a of "A dog" is not the A of KFLA. */
const inTheBook = (written: string, i: number): { readonly word: string; readonly says: readonly Said[] | undefined }[] =>
  wordsIn(written).map((word) => ({ word, says: (written === 'A' && i === 0 ? undefined : WORDS.get(word)) ?? WORDS.get(word.toLowerCase()) }));

const A_PHRASE = /((?:\d+[.:]\d+|[^.,?])+)([.,?]?)/g;

const isVowel = (said: Said | undefined): boolean => said !== undefined && (said.sound === 'er' || SOUNDS[said.sound].of === 'vowel');

/**
 * As it is said across the sea. They leave an r alone unless a vowel comes after
 * it, whoever's word that is in, and what was before it is held open instead.
 */
function acrossTheSea(says: readonly Said[]): Said[] {
  const out: Said[] = [];
  const ends = (one: Said): { ends?: boolean } => (one.ends ? { ends: true } : {});
  says.forEach((one, i) => {
    const { sound, weight } = one;
    const before = out[out.length - 1];
    if (sound === 'er') {
      out.push({ sound: weight === 1 ? 'eu' : 'ax', weight, ...(isVowel(says[i + 1]) ? {} : ends(one)) });
      if (isVowel(says[i + 1])) out.push({ sound: 'r', weight: 0, ...ends(one) });
    } else if (sound === 'r' && !isVowel(says[i + 1])) {
      if (before?.sound === 'uh') out[out.length - 1] = { ...before, sound: 'ao', ...ends(one) };
      else if (before && (before.sound === 'aa' || before.sound === 'ao')) out[out.length - 1] = { ...before, ...ends(one) };
      else out.push({ sound: 'ax', weight: 0, ...ends(one) });
    } else out.push({ ...one, sound: sound === 'dx' ? 't' : sound === 'ow' ? 'oa' : sound === 'aa' && says[i + 1]?.sound !== 'r' ? 'ao' : sound });
  });
  return out;
}

/** What is written, as it is said: in phrases, with a breath after each. */
export function phrasesOf(text: string, isBritish = false): Phrase[] {
  const phrases: Phrase[] = [];
  for (const [, written = '', ends] of text.matchAll(A_PHRASE)) {
    const says = written.trim().split(/\s+/).flatMap(inTheBook).flatMap((one) => one.says ?? []);
    if (says.length > 0) phrases.push({ says: isBritish ? acrossTheSea(says) : says, ends: (ends || '.') as Ending });
  }
  return phrases;
}

/** What is in there that nobody could say. */
export function unknownIn(text: string): string[] {
  return [...text.matchAll(A_PHRASE)].flatMap(([, written = '']) => written.trim().split(/\s+/).filter(Boolean).flatMap(inTheBook)).filter(({ says }) => !says).map(({ word }) => word);
}

/** For the test that holds the book itself to what there are sounds for. */
export const everyWord = (): readonly (readonly [string, readonly Said[]])[] => [...WORDS];
export const isASound = (sound: string): sound is SoundId => sound in SOUNDS;
