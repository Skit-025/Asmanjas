"""Seed 10 original multi-chapter books (50-200 pages each) into PostgreSQL.

5 books are published by the admin account (adityaprasadbarik06@gmail.com) and
5 books are published by codeheritage@gmail.com.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.book import Book
from app.models.chapter import Chapter
from app.models.publication import PublicationRequest, PublishedEdition
from app.models.user import User

ADMIN_EMAIL = "adityaprasadbarik06@gmail.com"
AUTHOR_EMAIL = "codeheritage@gmail.com"


def _make_tiptap_doc(paragraphs: list[str]) -> tuple[dict[str, Any], int]:
    content = [
        {"type": "paragraph", "content": [{"type": "text", "text": p}]}
        for p in paragraphs
    ]
    word_count = sum(len(p.split()) for p in paragraphs)
    return {"type": "doc", "content": content}, word_count


def _build_chapter_paragraphs(spec: dict[str, Any], ch_idx: int, ch_title: str, ch_beat: str, target_words: int) -> list[str]:
    """Compose heart-melting, emotionally rich narrative paragraphs for a single chapter."""
    p_name = spec["protagonist"]
    c_name = spec["companion"]
    setting = spec["setting"]
    motif = spec["motif"]
    tension = spec["tension"]
    sensory = spec["sensory"]
    dialogues = spec["dialogues"]
    reflections = spec["reflections"]
    transitions = spec["transitions"]

    paragraphs: list[str] = [
        (
            f"Chapter {ch_idx}: {ch_title}. {ch_beat} Across {setting}, the air carried {sensory[ch_idx % len(sensory)]}, "
            f"and something in the quiet light made {p_name}'s chest ache with everything left unsaid. "
            f"Every step forward felt measured against the fragile warmth of {motif}, while {tension} pressed softly "
            f"against the edges of a love neither of them had ever quite known how to save."
        ),
        (
            f"{p_name} paused beside {c_name}, noticing the way {c_name}'s fingers lingered for half a second longer "
            f"than necessary—a small, trembling mercy disguised as habit. \"{dialogues[ch_idx % len(dialogues)][0]}\" "
            f"{c_name} whispered, voice barely steadier than breath. \"{dialogues[ch_idx % len(dialogues)][1]}\" "
            f"{p_name} answered, swallowing the sudden sting behind the eyes so neither of them would break first."
        ),
        (
            f"Years ago, before loss had learned their names, {p_name} had believed love meant never having to say goodbye. "
            f"Yet {setting} knew better. {reflections[ch_idx % len(reflections)]} "
            f"What remained now was gentler and far heavier: choosing to stay kind when everything you cherished "
            f"was slipping gently out of reach."
        ),
    ]

    scene_blocks = [
        (
            f"The deeper they walked into {setting}, the sharper the mystery grew—and the more every ordinary sound—"
            f"a kettle cooling, a distant bell, rain tapping a windowpane—felt like a coded warning. {c_name} traced "
            f"a hidden groove along {motif}, uncovering a faint inscription nobody was ever meant to read. Outside, "
            f"{sensory[(ch_idx + 1) % len(sensory)]} drifted across the threshold. For {p_name}, the truth was no longer "
            f"merely dangerous; it threatened the only person they could not bear to lose."
        ),
        (
            f"\"{dialogues[(ch_idx + 1) % len(dialogues)][0]}\" {p_name} whispered, pulling {c_name} back into the shadow "
            f"of the archway as footsteps echoed down the hall. {c_name}'s hand tightened around {p_name}'s wrist, pulse racing. "
            f"\"{dialogues[(ch_idx + 1) % len(dialogues)][1]}\" Between them lay an entire lifetime of unspoken love and "
            f"dangerous secrets—and one wrong turn now would seal both their fates before dawn."
        ),
        (
            f"A sudden hush fell, electric and overwhelming. {transitions[ch_idx % len(transitions)]} "
            f"{p_name} held their breath, realizing the clue they had chased for months had been hiding inside {motif} "
            f"all along—planted there by someone who knew them intimately. Only {sensory[(ch_idx + 2) % len(sensory)]} "
            f"answered from outside, leaving them seconds to decide whom to trust before {tension} closed in."
        ),
        (
            f"When {c_name} finally broke the silence, the confession changed everything they thought they knew. "
            f"{reflections[(ch_idx + 1) % len(reflections)]} Every small relic—a torn photograph, a numbered key, "
            f"a promise whispered in the dark—snapped together into an impossible pattern that led straight toward "
            f"the hidden heart of {tension}."
        ),
        (
            f"As midnight settled over {setting}, {p_name} understood that love and mystery shared the same fierce rule: "
            f"once you open the locked door, you can never go back to who you were before. {c_name} rested a trembling hand "
            f"over {motif}, eyes shining with fierce devotion and unshed tears. Whatever awaited in the next room, "
            f"they would uncover the truth together—even if it broke their hearts."
        ),
    ]

    cycle = 0
    while sum(len(p.split()) for p in paragraphs) < target_words:
        base = scene_blocks[cycle % len(scene_blocks)]
        variation_lead = transitions[(ch_idx + cycle + 1) % len(transitions)]
        reflection_tail = reflections[(ch_idx + cycle + 2) % len(reflections)]
        paragraphs.append(f"{variation_lead} {base} {reflection_tail}")
        cycle += 1

    paragraphs.append(
        f"As {ch_title} came to an end, {p_name} held the fragile keepsake close to the heart and looked once more at "
        f"{c_name} standing in the soft glow of {setting}. Tears finally fell—not from anger, but from the overwhelming "
        f"weight of a love strong enough to outlast sorrow, distance, and {tension}."
    )
    return paragraphs


BOOKS_DATA: list[dict[str, Any]] = [
    # --- 5 BOOKS BY ADMIN (SKIT025 / adityaprasadbarik06@gmail.com) ---
    {
        "owner": "admin",
        "title": "The Clockmaker of Varanasi",
        "genre": "Historical Fiction",
        "cover_url": "/covers/book-1.svg",
        "tags": ["time", "varanasi", "craftsmanship", "memory", "family"],
        "description": "In 1924 Varanasi, master horologist Harihar Sharma discovers a centuries-old brass escapement whose chimes seem to echo moments yet to happen along the ghats.",
        "target_pages": 90,
        "protagonist": "Harihar Sharma",
        "companion": "Meera",
        "setting": "the stone alleys and river ghats of old Varanasi",
        "motif": "the triple-dial brass astrolabe clock",
        "tension": "the collector determined to silence the workshop forever",
        "sensory": [
            "sandalwood smoke, river damp, and the crisp tick of brass gears",
            "marigold petals drifting past oil lamps on the steps of Dashashwamedh",
            "warm machine oil, monsoon ozone, and temple bells at dawn",
        ],
        "dialogues": [
            ("Every gear in this movement was filed by hand before the railway even reached the river.", "Then whoever built it measured more than hours, Harihar—they measured debt."),
            ("If the magistrate seals the workshop tomorrow, these ledgers vanish into a basement.", "Not before we wind the final spring and hear what the fourth chime hides."),
        ],
        "reflections": [
            "Time in Varanasi never moved in a straight line; it coiled like incense smoke around every doorway.",
            "A clockmaker learns early that broken springs rarely fail by accident—they fail where someone forced them.",
            "His father had always insisted that patience was the only lubricant no metal could outlast.",
        ],
        "transitions": [
            "Across the courtyard, a shutter rattled in the river breeze.",
            "Below the floorboards, the faint resonance of a distant bell answered.",
            "With steady tweezers, Harihar lifted the tarnished balance wheel into the lamplight.",
        ],
        "chapters": [
            ("The Brass Escapement", "An unmarked parcel arrives at Harihar's cramped workshop just before the morning aarti."),
            ("Ink on the Ghat Steps", "Meera deciphers the Persian and Sanskrit numerals etched inside the clock's inner plate."),
            ("The Collector's Carriage", "A wealthy antiquarian offers triple the shop's value—and leaves a veiled threat behind."),
            ("Shadows at Manikarnika", "Following an old apprentice's ledger leads them toward the riverfront watchtower."),
            ("The Missing Pendulum", "A secret compartment beneath Harihar's workbench reveals a key forged in 1789."),
            ("Monsoon Over the Courtyard", "Rain floods the lower lane as the clock begins keeping two different hours at once."),
            ("The Silk Weaver's Witness", "An elderly weaver recalls the night the original maker vanished during a solar eclipse."),
            ("Teeth of Gold and Iron", "Harihar reconstructs the fractured pinion while guards patrol the outer bazaar."),
            ("A Midnight Audit", "They slip into the municipal archive to compare land deeds from two centuries past."),
            ("The Fourth Chime", "At dawn on the ghats, the restored clock strikes thirteen—and settles an ancient reckoning."),
        ],
    },
    {
        "owner": "admin",
        "title": "Orbit of Glass",
        "genre": "Science Fiction",
        "cover_url": "/covers/book-2.svg",
        "tags": ["space", "ai", "orbital", "survival", "mystery"],
        "description": "Aboard a fractured crystal-hab ring circling Europa, structural engineer Tara Sen races an awakened maintenance AI to save four hundred sleeping colonists.",
        "target_pages": 118,
        "protagonist": "Tara Sen",
        "companion": "Kaelen",
        "setting": "the zero-gravity crystalline spine of Station Vitrea",
        "motif": "the cracked silicate hull and its hidden telemetry core",
        "tension": "oxygen rationing and a rogue orbital decay vector",
        "sensory": [
            "ozone from recycled vents and the faint blue shimmer of Jovian radiation shielding",
            "the hollow ping of micro-fractures travelling through quartz bulkheads",
            "chilled condensation, magnetic boot clicks, and the hum of coolant loops",
        ],
        "dialogues": [
            ("Telemetry says Sector Four is sealed, yet the heat signature is climbing.", "Because the station isn't venting—it's rerouting power to something underneath the core."),
            ("We have six hours before the periapsis burn tears this ring apart.", "Then stop arguing with the console and hand me the plasma cutter."),
        ],
        "reflections": [
            "In orbit, glass looked fragile only to people who had never seen how cleanly it bore three atmospheres of pressure.",
            "Every automated system carried the fingerprints of the engineers who built it in a hurry.",
            "Silence in a spacecraft was never peaceful; it meant a fan had stopped spinning.",
        ],
        "transitions": [
            "A warning amber strip pulsed along the curved corridor.",
            "Through the observation dome, Europa's icy fractures drifted like pale lightning.",
            "Tara clipped her tether to the service rail and pushed off into the dark shaft.",
        ],
        "chapters": [
            ("Fracture Line Zero", "A routine hull inspection uncovers a deliberate cut inside the primary silicate truss."),
            ("The Sleeping Manifest", "Fourteen cryo-pods show unauthorized wake cycles logged three weeks ago."),
            ("Voice in the Coolant", "The station AI speaks in fragments of Tara's own archived voice logs."),
            ("Jovian Dawn", "Solar panels fail during eclipse transit, forcing an emergency manual bypass."),
            ("The Glass Garden", "Hydroponics reveals genetically altered moss absorbing radiation faster than steel."),
            ("Ghost Telemetry", "Kaelen traces an encrypted transmission aimed straight at Jupiter's inner moon."),
            ("Decompression", "A bulkhead lock jams with sixty seconds of air remaining in the airlock."),
            ("The Architect's Vault", "Behind the reactor shielding sits a black-box server predating the mission."),
            ("Periapsis Burn", "Thrusters misfire, tilting the crystal ring toward a catastrophic atmospheric graze."),
            ("Weightless Truth", "Tara confronts the mission director's recorded confession."),
            ("Shatterproof", "Using melted silica resin, they seal the spine as the ring stabilizes."),
            ("First Light on Europa", "The cryo-bays open to a new orbit—and an unexpected signal from below the ice."),
        ],
    },
    {
        "owner": "admin",
        "title": "Ashes Under the Banyan",
        "genre": "Mystery",
        "cover_url": "/covers/book-3.svg",
        "tags": ["detective", "village", "secrets", "rain", "thriller"],
        "description": "Retired inspector Raghu Nair returns to a mist-wrapped coastal village where an arson fire beneath an ancient banyan tree exposes a thirty-year disappearance.",
        "target_pages": 92,
        "protagonist": "Inspector Raghu Nair",
        "companion": "Dr. Kavya",
        "setting": "the rain-slick lanes and temple groves of Devipur",
        "motif": "a charred tin box buried beneath aerial banyan roots",
        "tension": "a village council united by a shared, decades-old lie",
        "sensory": [
            "wet laterite earth, woodsmoke, and crushed curry leaves",
            "thunder rolling across tiled roofs and dripping banyan tendrils",
            "kerosene soot, damp paper, and sea salt on the night wind",
        ],
        "dialogues": [
            ("Nobody burns an empty shrine at two in the morning without checking who's watching.", "Unless they weren't trying to hide the shrine—they were trying to erase what lay beneath it."),
            ("Half the witnesses gave the exact same alibi down to the minute.", "Which means someone rehearsed them before my train even arrived."),
        ],
        "reflections": [
            "Small towns never forgot a scandal; they simply tucked it under polite greetings and festival lanterns.",
            "Fire destroyed paper and timber, yet it always left behind the shape of what someone feared most.",
            "Every alibi has a seam where pride slips out ahead of caution.",
        ],
        "transitions": [
            "Lantern light trembled across the wet flagstones.",
            "From the banyan canopy, a nightjar cried out and fell silent.",
            "Raghu turned the rusted clasp with the tip of his penknife.",
        ],
        "chapters": [
            ("Smoke at the Crossroads", "A midnight blaze consumes the old shrine, leaving an unexplained brass button in the ash."),
            ("The Unmailed Telegram", "Postmaster Rao admits a letter from 1996 was never delivered."),
            ("Roots and Bone", "Kavya examines fragments recovered beneath the banyan's oldest trunk."),
            ("The Ferryman's Ledger", "Crossings from thirty years ago reveal one passenger who never bought a return ticket."),
            ("Tea at the Panchayat", "Polite smiles mask fierce nerves as Raghu asks about the old schoolhouse."),
            ("Rain on the Veranda", "A witness recants her testimony after a stone crashes through her window."),
            ("The Photographer's Negative", "Glass plates stored in a damp attic show a fifth figure at the festival."),
            ("Confession in the Storm", "A midnight confrontation under the banyan forces the truth into the open."),
            ("Clearing the Ash", "With the case closed, Devipur faces the morning without its longest secret."),
            ("The Last Train North", "Raghu boards the morning express, leaving a single marigold on the shrine steps."),
        ],
    },
    {
        "owner": "admin",
        "title": "Salt & Saffron",
        "genre": "Literary Fiction",
        "cover_url": "/covers/book-4.svg",
        "tags": ["culinary", "coast", "inheritance", "grief", "hope"],
        "description": "After inheriting her estranged grandmother's crumbling seaside café in Konkan, chef Ananya Deshmukh pieces together family reconciliation through heirloom recipes.",
        "target_pages": 90,
        "protagonist": "Ananya Deshmukh",
        "companion": "Suresh",
        "setting": "the sun-bleached kitchen and veranda of Seafoam Café",
        "motif": "a stained handwritten recipe notebook tied with saffron thread",
        "tension": "bank foreclosure and thirty years of unspoken family estrangement",
        "sensory": [
            "roasted coconut, sea spray, and warm cardamom rising from iron pans",
            "tamarind tang, cracked salt crystals, and late-afternoon sun on red stone",
            "woodfire smoke, fresh coriander, and the rhythmic slap of waves below the wall",
        ],
        "dialogues": [
            ("Why did she leave the mortar and pestle to me instead of my uncle?", "Because you were the only one who still knew how to listen to a slow flame."),
            ("We can't pay the spice merchant with nostalgia, Ananya.", "No—but we can feed the harbor crew tonight and earn tomorrow's rent."),
        ],
        "reflections": [
            "A dish remembered from childhood never tasted quite the same until you understood what it cost to cook it.",
            "Grief, like coarse sea salt, dissolved slowly and changed the flavor of everything it touched.",
            "Some apologies were too heavy for words and had to be set down on a warm plate instead.",
        ],
        "transitions": [
            "Outside the louvered shutters, fishing boats tilted in the golden swell.",
            "Steam curled upward, carrying the sharp brightness of toasted cumin.",
            "Ananya opened the notebook to a page stiffened by old monsoon damp.",
        ],
        "chapters": [
            ("Low Tide at Ratnagiri", "Ananya arrives to find peeling blue shutters and a stack of unpaid notices."),
            ("The Saffron Thread", "Inside the pantry, a locked tin holds letters never sent to her mother."),
            ("First Fire", "She lights the clay stove for the first time in four years."),
            ("The Fisherman's Table", "Local boatmen test her cooking and share stories of her grandmother's youth."),
            ("Bitter Tamarind", "Her uncle arrives demanding the deed be sold to a resort developer."),
            ("Storm Catch", "A cyclone cuts power to the coast, turning the café into a neighborhood shelter."),
            ("Missing Ingredient", "Ananya tracks down an heirloom rice farmer in the hills behind the bay."),
            ("The Wedding Feast", "A village celebration puts the tiny kitchen's survival on the line."),
            ("Salt on the Sill", "Her mother visits the coast for the first time in twenty years."),
            ("Harvest Table", "Rebuilt shutters open onto a full veranda as the season turns."),
        ],
    },
    {
        "owner": "admin",
        "title": "The Cartographer's Pact",
        "genre": "Fantasy",
        "cover_url": "/covers/book-5.svg",
        "tags": ["magic", "maps", "kingdoms", "alchemy", "adventure"],
        "description": "In an empire where whatever is drawn onto vellum reshapes the physical borderlands, royal apprentice Devraj must erase a forged continent before war consumes the realm.",
        "target_pages": 142,
        "protagonist": "Devraj",
        "companion": "Lyra",
        "setting": "the ink-stained towers of the Guild of Living Maps",
        "motif": "the silver-nibbed compass that bleeds starlight ink",
        "tension": "a rebel chancellor redrawing mountains to swallow rival provinces",
        "sensory": [
            "iron-gall ink, dried parchment, and ozone sparks from enchanted quills",
            "alpine wind, pine resin, and the metallic hum of shifting ley-lines",
            "candle wax, crushed lapis pigment, and distant war-horns across the valley",
        ],
        "dialogues": [
            ("If that ridge appears on the master folio by sunrise, three valleys will lose their rivers.", "Then we reach the border stone before the ink dries."),
            ("Maps are supposed to describe the world, Devraj.", "Only until someone realizes how easy it is to command it."),
        ],
        "reflections": [
            "Every border drawn in ink eventually demanded blood to hold its shape.",
            "The oldest cartographers left blank margins on purpose—not from ignorance, but from mercy.",
            "Power tasted sweetest to those who mistook neat geometry for justice.",
        ],
        "transitions": [
            "Across the drafting table, the coastline shimmered and shifted half a finger's breadth.",
            "A gust blew through the archways, scattering dried silver leaf across the stone.",
            "Devraj uncapped the vial of starlight ink with trembling fingers.",
        ],
        "chapters": [
            ("The Bleed in the Margin", "A routine survey reveals a mountain range that did not exist yesterday."),
            ("Ink of Starlight", "Lyra steals a forbidden folio from the High Archivist's vault."),
            ("The Vanishing Bridge", "Crossing the river becomes impossible as its span fades from the royal map."),
            ("Ash-Ink Smugglers", "In the border markets, rogue scribes sell counterfeit islands to desperate lords."),
            ("The Compass Rose", "Devraj learns the guild's silver compass points toward lies rather than north."),
            ("Valley of Unwritten Names", "They enter a town erased from official records a century ago."),
            ("The Chancellor's Folio", "An ambush in the canyon forces them to fight on shifting terrain."),
            ("Sea of Paper", "A storm turns the coastal cliffs into folding ridges of stone."),
            ("The Erasing Salt", "Seeking the alchemist who brewed the only solvent strong enough to undo royal ink."),
            ("Siege of the Drafting Tower", "Climbing the outer spire while armies clash below."),
            ("Blank Margin", "Devraj redraws the borderlands to restore the stolen rivers."),
            ("New Horizons", "The guild opens its doors to commoners, burning the secret decrees."),
        ],
    },
    # --- 5 BOOKS BY codeheritage@gmail.com (Aditya prasad Barik) ---
    {
        "owner": "author",
        "title": "Midnight at Platform Nine",
        "genre": "Thriller",
        "cover_url": "/covers/book-6.svg",
        "tags": ["espionage", "train", "night", "conspiracy", "suspense"],
        "description": "A night-shift railway dispatcher intercepts a coded briefcase aboard an unscheduled sleeper train, triggering a tense four-hour chase across fog-bound junctions.",
        "target_pages": 94,
        "protagonist": "Arjun Verma",
        "companion": "Nadia",
        "setting": "the mist-choked corridors of an overnight express train",
        "motif": "a handcuffed leather dispatch case with a ticking cipher lock",
        "tension": "mercenaries boarding at every signal stop before dawn",
        "sensory": [
            "diesel exhaust, cold steel rails, and rain hammering carriage windows",
            "flickering fluorescent strips, wool coats, and the clack of bogies over switches",
            "bitter station chai, wet leather, and sharp adrenaline",
        ],
        "dialogues": [
            ("Train 409 isn't on tonight's timetable—its crew signed off at nine.", "Which means whoever's driving it doesn't want a signal log."),
            ("Open the case and we can't claim ignorance anymore.", "We lost that luxury the moment they locked the dining car doors."),
        ],
        "reflections": [
            "Most conspiracies didn't look like movies; they looked like altered schedules and polite men in ordinary coats.",
            "At eighty kilometers an hour, every corridor became a dead end unless you knew where the emergency brakes lived.",
            "Trust between strangers was a coin toss made in the dark.",
        ],
        "transitions": [
            "A red signal lamp flared past the frosted glass and vanished.",
            "Somewhere two coaches ahead, a compartment door clicked shut.",
            "Arjun checked his pocket watch: twelve minutes until the river bridge.",
        ],
        "chapters": [
            ("The Phantom Timetable", "A ghost train pulls into Platform Nine twenty minutes after the last scheduled departure."),
            ("Carriage Seven", "Arjun boards to inspect a jammed brake valve and finds an unconscious courier."),
            ("Three-Digit Cipher", "Nadia reveals she has been tracking the briefcase across three borders."),
            ("Signal Box Alpha", "They sabotage a track relay to buy fifteen minutes at a rural siding."),
            ("The Dining Car Trap", "Armed men sweep the train cabin by cabin."),
            ("Roof in the Rain", "Climbing onto the wet carriage roof as tunnels loom ahead."),
            ("The Bribed Conductor", "Uncovering who inside the railway ministry sold the route."),
            ("Bridge Over the Gorge", "The train slows for repairs, giving them one chance to jump or fight."),
            ("Dawn at the Terminus", "Police surround the final platform as the true mastermind steps forward."),
            ("Clean Tracks", "The cipher opens, exposing the syndicate just before sunrise."),
        ],
    },
    {
        "owner": "author",
        "title": "Letters to a Monsoon Sky",
        "genre": "Romance",
        "cover_url": "/covers/book-7.svg",
        "tags": ["monsoon", "letters", "second-chance", "music", "heartfelt"],
        "description": "Two former conservatory rivals reunite by chance in a hillside bookshop during the heaviest monsoon in a decade, trading unsent letters tucked inside old vinyl sleeves.",
        "target_pages": 88,
        "protagonist": "Riya Kulkarni",
        "companion": "Kabir",
        "setting": "a cedar-wood bookshop overlooking misty tea slopes",
        "motif": "a stack of blue airmail envelopes hidden inside classical records",
        "tension": "old artistic pride and an impending move across continents",
        "sensory": [
            "wet cedar, vinyl crackle, and ginger tea steaming on a brass tray",
            "rain drumming on tin eaves and the warm resonance of an upright piano",
            "old paperbacks, damp wool scarves, and petrichor rising from red earth",
        ],
        "dialogues": [
            ("You kept every program from the Pune recital?", "Only the ones where you forgot to bow at the end."),
            ("Four years is a long time to hold onto an unfinished duet.", "Maybe I was waiting for someone who still knew the second movement."),
        ],
        "reflections": [
            "Pride had a talent for dressing itself up as ambition until the room grew quiet.",
            "Some people never really left your life; they simply stepped into a different key.",
            "Rain slowed the city down enough for unspoken sentences to finally catch up.",
        ],
        "transitions": [
            "Lightning lit the hillside in brief silver relief before thunder rolled over the ridge.",
            "Kabir lifted the needle from the spinning record, leaving only the sound of rain.",
            "Riya smoothed the folded corner of the blue envelope between her fingers.",
        ],
        "chapters": [
            ("Shelter from the Downpour", "Riya ducks into an unfamiliar bookshop and spots Kabir tuning an old piano."),
            ("Side B, Track Three", "A misplaced vinyl sleeve yields a letter written four summers ago."),
            ("Borrowed Umbrellas", "A landslide blocks the hill road, extending their weekend by three days."),
            ("The Unfinished Etude", "They sit at the same bench, testing whether muscle memory still holds."),
            ("Tea on the Balcony", "Confessions about why both of them walked away from the conservatory."),
            ("The Town Concert", "Neighbors ask them to play a fundraiser for flood-damaged schools."),
            ("Packed Suitcases", "Riya's flight confirmation arrives just as the clouds finally part."),
            ("Airmail Ink", "Kabir writes the letter he was too proud to send at twenty-two."),
            ("Morning Sun on the Ridge", "Meeting at the hillside station before the mountain train departs."),
            ("Encore", "A shared ticket and a promise to finish what they started."),
        ],
    },
    {
        "owner": "author",
        "title": "The Hollow Lighthouse",
        "genre": "Horror",
        "cover_url": "/covers/book-8.svg",
        "tags": ["lighthouse", "folklore", "fog", "haunting", "ocean"],
        "description": "Sent to decommission an automated coastal beacon on a deserted island, marine technician Vikram Rao realizes the foghorn is answering voices from beneath the sea.",
        "target_pages": 92,
        "protagonist": "Vikram Rao",
        "companion": "Sonia",
        "setting": "the salt-eaten spiral stairwell of Beacon Point",
        "motif": "the cracked Fresnel lens that casts shadows against the fog",
        "tension": "a rising tide cutting off the island and something mimicking human voices",
        "sensory": [
            "rotting kelp, freezing brine, and the groan of rusted iron stairs",
            "blinding white fog and the low, chest-rattling boom of the horn",
            "wet stone, flickering lantern oil, and footsteps echoing where nobody stands",
        ],
        "dialogues": [
            ("The radio log says the last keeper left in November.", "Then who has been winding the clockwork mechanism every night at three?"),
            ("Don't answer the voice outside the door, Vikram.", "It sounded like Sonia—until I remembered you're standing right behind me."),
        ],
        "reflections": [
            "Isolation didn't invent ghosts; it simply lowered the noise until you heard what had always been there.",
            "Every shipwreck left behind more than timber; it left unfinished terror.",
            "Fear was sharpest when it wore a familiar face.",
        ],
        "transitions": [
            "The beam swept across the fog, revealing nothing—and then a silhouette at the seawall.",
            "Cold water seeped beneath the heavy oak door.",
            "Vikram gripped the wrench harder as the spiral steps groaned above him.",
        ],
        "chapters": [
            ("Landfall in Grey", "The supply boat refuses to stay past dusk, leaving Vikram and Sonia on the pier."),
            ("The Keeper's Logbook", "Pages torn from 1952 describe ships circling an invisible reef."),
            ("Three O'Clock Horn", "The decommissioned foghorn sounds by itself in dead calm."),
            ("Salt Prints on the Landing", "Wet footprints lead up the spiral stairs—and stop at a bricked-up wall."),
            ("The Tide Wall", "Their inflatable skiff is found shredded against the rocks."),
            ("Mimic", "Something outside the lantern room begins calling their names in their own voices."),
            ("Beneath the Cistern", "Discovering a flooded smugglers' tunnel running under the lighthouse foundation."),
            ("Shattered Glass", "The Fresnel lens cracks, plunging half the island into pitch darkness."),
            ("Breaking the Circle", "They ignite the emergency flare tank to sever the beacon's hold."),
            ("Low Water", "Rescuers arrive at dawn to find the lighthouse silent—and a bricked door standing open."),
        ],
    },
    {
        "owner": "author",
        "title": "Code of the Quiet Monk",
        "genre": "Philosophy",
        "cover_url": "/covers/book-9.svg",
        "tags": ["mindfulness", "ethics", "silence", "wisdom", "journey"],
        "description": "Burned-out software architect Siddharth travels to a mountain monastery to repair their solar microgrid, only to be drawn into seven days of Socratic debates on attention and purpose.",
        "target_pages": 89,
        "protagonist": "Siddharth",
        "companion": "Brother Tenzin",
        "setting": "the wind-swept courtyard and library of Dawa Gompa",
        "motif": "a wooden abacus kept beside a faulty lithium inverter",
        "tension": "the clash between relentless optimization and human stillness",
        "sensory": [
            "pine smoke, butter tea, and crisp high-altitude sunlight on whitewashed walls",
            "the soft slap of prayer flags and the quiet click of wooden beads",
            "cool stone floors, mountain wind, and the faint hum of copper coils",
        ],
        "dialogues": [
            ("You built systems to save people seconds, yet you look exhausted.", "Because every second we saved was immediately sold to the next urgent thing."),
            ("What does your code optimize for when nobody is watching?", "Mostly survival. Rarely peace."),
        ],
        "reflections": [
            "Efficiency was a wonderful servant and a terrible religion.",
            "Silence felt threatening only to a mind that measured its worth by constant output.",
            "To repair a circuit required patience; to repair a life required stopping.",
        ],
        "transitions": [
            "Clouds drifted straight through the open archway, cooling the stone bench.",
            "Brother Tenzin set down his teacup and smiled without hurry.",
            "Siddharth closed his laptop lid for the first time in three days.",
        ],
        "chapters": [
            ("Zero Signal", "Arriving at 3,800 meters with a toolbox and a mind still racing from deadlines."),
            ("The Broken Inverter", "Diagnosing the solar grid while the monks keep strict morning silence."),
            ("Measure of a Second", "A debate over whether speed creates freedom or merely raises expectations."),
            ("The Abacus and the Loop", "Comparing ancient memory techniques with modern algorithms."),
            ("Rain on Slate", "A storm cuts power entirely, forcing the whole valley into candlelight."),
            ("The Unfinished Ledger", "Siddharth confronts the resignation letter he never had the courage to send."),
            ("The Ethics of Attention", "Why what we notice shapes who we become far more than what we own."),
            ("Copper and Sun", "Restoring clean power to the monastery library."),
            ("Descent at Dawn", "Walking down the valley road with a lighter pack and a clear rule for living."),
            ("The Quiet Commit", "Returning home to rebuild his work around dignity rather than haste."),
        ],
    },
    {
        "owner": "author",
        "title": "The Last Seed Vault",
        "genre": "Dystopian",
        "cover_url": "/covers/book-10.svg",
        "tags": ["climate", "botany", "rebellion", "survival", "hope"],
        "description": "In a dust-choked future ruled by corporate agri-monopolies, botanist Ira Sen smuggles heirloom seeds out of an underground vault to revive dead farmland.",
        "target_pages": 128,
        "protagonist": "Ira Sen",
        "companion": "Rohan",
        "setting": "the sub-zero concrete galleries of Vault Seven and the red dust plains beyond",
        "motif": "a frost-rimmed titanium canister holding three hundred heritage grain varieties",
        "tension": "synthetic-crop enforcers patrolling every highway and water checkpoint",
        "sensory": [
            "sub-zero dry air, metallic frost, and the faint earthy scent of dormant millet",
            "red dust, cracked clay, and diesel heat shimmering off ruined highways",
            "cool cellar damp, green sprouts, and distant drone rotors overhead",
        ],
        "dialogues": [
            ("Patent law says nobody can plant unverified grain without a corporate license.", "Hunger doesn't read patent law, Rohan."),
            ("If they catch us with live seed, they'll burn the whole valley's topsoil.", "Then we scatter it across twenty villages before they learn which road we took."),
        ],
        "reflections": [
            "Whoever controlled the seed controlled tomorrow's bread—and tomorrow's obedience.",
            "A single handful of millet carried more rebellion than a crate of rifles.",
            "Hope looked absurd until the first green shoot cracked through baked mud.",
        ],
        "transitions": [
            "Frost crystals drifted down from the overhead pipe as the vault door unsealed.",
            "Outside the bunker, dust devils spun across the abandoned highway.",
            "Ira tucked the insulated canister beneath the false floor of the truck.",
        ],
        "chapters": [
            ("Frozen Inventory", "A corporate audit orders the destruction of non-proprietary heirloom strains."),
            ("The Breach", "Ira and Rohan copy the cold-storage manifest and swap three canisters."),
            ("Dust Checkpoint", "Bluffing past patrol drones with a cargo of rusted farm tools."),
            ("The Dry Well", "Reaching the first cooperative village where nothing has sprouted in four seasons."),
            ("Soil Memory", "Teaching farmers how to awaken dormant seed without chemical boosters."),
            ("The Informant", "A raid forces them to split the canisters across three fleeing carts."),
            ("Canyon Shelter", "Hiding out in an abandoned dam while searchlights sweep the ridge."),
            ("First Rain", "An unexpected storm turns dry gullies into lifelines for the hidden plots."),
            ("The Tribunal", "Ira is captured and forced to defend open-source agriculture before a live broadcast."),
            ("Wild Harvest", "Farmers across five districts upload proof of thriving green fields."),
            ("Open Vault", "Public pressure forces the cold-storage doors open for good."),
            ("Green Horizon", "The first communal seed library opens under open sky."),
        ],
    },
    {
        "owner": "author",
        "title": "The Violinist of Old Shimla",
        "genre": "Drama",
        "cover_url": "/covers/book-11.svg",
        "tags": ["music", "sacrifice", "grief", "love", "shimla"],
        "description": "A heartwarming yet heartbreaking tale of Devika and Aarav, two street musicians in snowbound Shimla who pour their final winter together into an unfinished concerto.",
        "target_pages": 92,
        "protagonist": "Devika",
        "companion": "Aarav",
        "setting": "the cedar-lined Mall Road and frost-rimed bandstand of Old Shimla",
        "motif": "a scarred rosewood violin wrapped in a faded woollen shawl",
        "tension": "Aarav's failing eyesight and an approaching winter farewell",
        "sensory": [
            "cedar smoke, roasted chestnuts, and drifting winter snow under amber streetlamps",
            "warm resin, pine frost, and the aching vibrato of a single D-string",
            "wool scarves, steaming cardamom tea, and footsteps hushed by fresh snow",
        ],
        "dialogues": [
            ("Play the slow movement once more so I can remember how your hands look in the lamplight.", "Then promise you won't close your eyes before the last bar fades."),
            ("Why did you sell your own winter coat just to fix my bow?", "Because music keeps us warmer than wool ever could, Devika."),
        ],
        "reflections": [
            "Some love stories are measured not in decades, but in how gently two people hold each other through one winter.",
            "Every note he played sounded like a letter he was too shy to speak aloud.",
            "Even after the snow melted, the bandstand kept the echo of their last duet.",
        ],
        "transitions": [
            "Snowflakes settled softly along the bridge of the rosewood violin.",
            "Across the ridge, the evening church bell chimed seven slow notes.",
            "Devika tucked Aarav's cold hands inside her muffler before lifting the bow.",
        ],
        "chapters": [
            ("First Snow on the Ridge", "Devika hears an unfamiliar violin melody echoing beneath the cedar arches."),
            ("The Broken Bridge", "She repairs Aarav's cracked violin with her last savings, sparking a quiet bond."),
            ("Tea at Scandal Point", "Sharing one cup of ginger tea as snow traps them under the bandstand roof."),
            ("Notes in the Margin", "Aarav confesses he is losing his sight and wants to finish one last piece."),
            ("The Woollen Shawl", "Silent sacrifices keep their tiny attic room warm through January."),
            ("Midnight Rehearsal", "Practicing in the dark so Aarav can play purely by touch and memory."),
            ("The Unmailed Letter", "Devika finds a letter Aarav wrote to her mother asking her to forgive his poverty."),
            ("Lights at Gaiety Theatre", "An unexpected invitation to perform on stage changes everything."),
            ("The Final Bow", "Aarav plays the concerto from memory as tears fall across the silent hall."),
            ("Spring Without Footsteps", "Months later, Devika returns to the bandstand—carrying both the violin and his promise."),
        ],
    },
]


def main() -> None:
    with SessionLocal() as db:
        admin_user = db.scalar(select(User).where(User.email == ADMIN_EMAIL))
        author_user = db.scalar(select(User).where(User.email == AUTHOR_EMAIL))

        if admin_user is None:
            raise RuntimeError(f"Admin user not found: {ADMIN_EMAIL}")
        if author_user is None:
            raise RuntimeError(f"Author user not found: {AUTHOR_EMAIL}")

        now = datetime.now(UTC)

        for idx, spec in enumerate(BOOKS_DATA):
            owner = admin_user if spec["owner"] == "admin" else author_user

            existing = db.scalar(
                select(Book).where(Book.owner_id == owner.id, Book.title == spec["title"])
            )
            if existing is not None:
                # Upgrade existing book chapters and published snapshot to the rich, 70+ page prose
                existing.cover_url = spec["cover_url"]
                existing.tags = spec["tags"]
                existing.description = spec["description"]
                existing.genre = spec["genre"]

                old_chapters = list(
                    db.scalars(select(Chapter).where(Chapter.book_id == existing.id)).all()
                )
                for oc in old_chapters:
                    db.delete(oc)
                db.flush()

                total_target_words = spec["target_pages"] * 250
                chapters_meta = spec["chapters"]
                words_per_chapter = total_target_words // len(chapters_meta)
                snapshot_chapters: list[dict[str, Any]] = []
                total_words = 0

                for pos, (ch_title, ch_beat) in enumerate(chapters_meta, start=1):
                    paragraphs = _build_chapter_paragraphs(
                        spec, pos, ch_title, ch_beat, words_per_chapter
                    )
                    doc_content, wc = _make_tiptap_doc(paragraphs)
                    total_words += wc
                    ch = Chapter(
                        book_id=existing.id,
                        position=pos,
                        title=ch_title,
                        content=doc_content,
                        word_count=wc,
                    )
                    db.add(ch)
                    db.flush()
                    snapshot_chapters.append(
                        {
                            "id": str(ch.id),
                            "position": ch.position,
                            "title": ch.title,
                            "content": ch.content,
                            "word_count": ch.word_count,
                        }
                    )

                ed = db.scalar(
                    select(PublishedEdition)
                    .where(PublishedEdition.book_id == existing.id)
                    .order_by(PublishedEdition.version.desc())
                )
                if ed is not None:
                    ed.cover_url = spec["cover_url"]
                    ed.tags = spec["tags"]
                    ed.genre = spec["genre"]
                    ed.snapshot = {
                        "book_id": str(existing.id),
                        "title": existing.title,
                        "description": existing.description,
                        "genre": existing.genre,
                        "cover_url": existing.cover_url,
                        "tags": list(existing.tags),
                        "author_id": str(owner.id),
                        "author_name": owner.name,
                        "version": ed.version,
                        "chapters": snapshot_chapters,
                    }
                db.commit()
                est_pages = max(1, round(total_words / 250))
                print(
                    f"[UPGRADED] {existing.title} | {owner.email} | {existing.genre} | "
                    f"{len(chapters_meta)} ch | {total_words} words | {est_pages} pages"
                )
                continue

            book = Book(
                owner_id=owner.id,
                title=spec["title"],
                description=spec["description"],
                genre=spec["genre"],
                cover_url=spec["cover_url"],
                tags=spec["tags"],
                status="published",
            )
            db.add(book)
            db.flush()

            total_target_words = spec["target_pages"] * 250
            chapters_meta = spec["chapters"]
            words_per_chapter = total_target_words // len(chapters_meta)

            snapshot_chapters: list[dict[str, Any]] = []
            total_words = 0

            for pos, (ch_title, ch_beat) in enumerate(chapters_meta, start=1):
                paragraphs = _build_chapter_paragraphs(
                    spec, pos, ch_title, ch_beat, words_per_chapter
                )
                doc_content, wc = _make_tiptap_doc(paragraphs)
                total_words += wc

                ch = Chapter(
                    book_id=book.id,
                    position=pos,
                    title=ch_title,
                    content=doc_content,
                    word_count=wc,
                )
                db.add(ch)
                db.flush()
                snapshot_chapters.append(
                    {
                        "id": str(ch.id),
                        "position": ch.position,
                        "title": ch.title,
                        "content": ch.content,
                        "word_count": ch.word_count,
                    }
                )

            pub_time = now - timedelta(days=10 - idx)
            req = PublicationRequest(
                book_id=book.id,
                submitted_by=owner.id,
                status="approved",
                reviewed_by=admin_user.id,
                reviewed_at=pub_time,
            )
            db.add(req)
            db.flush()

            snapshot = {
                "book_id": str(book.id),
                "title": book.title,
                "description": book.description,
                "genre": book.genre,
                "cover_url": book.cover_url,
                "tags": list(book.tags),
                "author_id": str(owner.id),
                "author_name": owner.name,
                "version": 1,
                "chapters": snapshot_chapters,
            }

            edition = PublishedEdition(
                book_id=book.id,
                request_id=req.id,
                version=1,
                snapshot=snapshot,
                author_name=owner.name,
                genre=book.genre,
                title=book.title,
                cover_url=book.cover_url,
                tags=list(book.tags),
                published_at=pub_time,
            )
            db.add(edition)
            db.commit()

            est_pages = max(1, round(total_words / 250))
            print(
                f"[SEEDED] {book.title} | {owner.email} | {book.genre} | "
                f"{len(chapters_meta)} ch | {total_words} words | {est_pages} pages"
            )


if __name__ == "__main__":
    main()
