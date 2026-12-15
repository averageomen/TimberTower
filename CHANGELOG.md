# Timber Stack Changelog

## v1.0.50
### AI Gen #2 Telemetry Training Upgrades, Secret AI Self-Play Training Lab & Full Human Match Capture
- **🧠 AI Gen #2 Upgrades (Trained from First Live Telemetry Dataset)**:
  - **Anti-Cantilever Top Placement Guard**: Added a hard cantilever filter (`balanceErr <= 0.68`) and raised `balanceErrorPenalty` (`4.6 → 11.2`) + `supportCountGain` (`1.4 → 2.2`) after telemetry showed overhanging outer-edge drops caused 2 of 4 losses.
  - **Speedrun Wager Urgency Boost**: Wired `Speedrun Wager` into the bot's urgent extraction path (`2.6×` pull & lift speed), strengthened `upperLoadPenalty` (`-18 → -30`), and tightened `speedrunMaxRisk` (`0.44 → 0.24`) so the bot no longer times out pulling heavy lower-row bricks on a 6-second clock.
  - **Single-Pillar Bottleneck Counter-Balance**: Added lower-layer 1-block bottleneck overhang penalties and widened `fullThreeCenter` vs `fullThreeEdge` (`162` vs `124`) to counter single-pillar edge traps.
- **🔐 Secret AI Self-Play Training Lab**:
  - Added a hidden, code-gated **AI Self-Play Training Lab** where 2–4 AI bots battle each other autonomously in live 3D Rapier physics (including off-turn ambushes and Bot-vs-Bot Standoffs) with configurable modes, difficulty pairings, `1× / 2× / 3×` simulation speeds, live learned-weight inspection, and continuous auto-rematch loops.
- **📊 Capture All Human Matches (Local & Online Multiplayer)**:
  - Local Solo / Pass & Play matches and Online Multiplayer human-vs-human matches now capture pulls, human top-layer placement metrics, ability win-rate outcomes, and collapse traps for AI imitation + reinforcement training (Host uploads each online match once to Supabase `jenga_ai_telemetry`).

## v1.0.49
### Local Bot Match Mode (1v1 vs Smart AI) & Update-to-Update Self-Learning AI Engine
- **🤖 New Local Bot Match Mode (`Easy` / `Normal` / `Hard`)**:
  - Solo players can now challenge an intelligent AI opponent (`🤖 Rookie Bot`, `🤖 Timber Bot`, or `🤖 Grandmaster Bot`) across **all** local game modes (`Classic`, `Standard`, `Super Stack`, `Hot Tower`, `Bounce House`, `GunJenga`, `Elimination Tower`, `Custom`, and `Group Effort`).
  - **Real-Time Physical Rapier Gameplay**: The bot inspects blocks, physically **probes** bricks before the `0.35` commit threshold (backing off to pick another brick if pinched tight or if upper layers shift), slides bricks out with real friction, lifts clear outside the tower, aligns over the best-supported top slot, and drops to settle.
  - **Smart Ability & Off-Turn Ambush AI**: Uses pre-pull buffs (`Law & Order` / `Perfect Alignment`, `Divine Intervention` / `Divine Protection`, `Easy Extract`, `Shim`, `The Rapture`, `Piece on Hand`, `Karate Flick`, `Standoff`), targeted sabotage (`Zone Call`, `Row Call`, `Ice Block`, `Mirage Block` / `Mirage Hell`, `Burning Hand` / `Inferno`, `Lead` / `Tungsten`, `Double Pull`, `Shot Clock`, `Smoke Screen`, `Speedrun Wager`), post-extract combos (`This ain't mine`, `Blink Place`, `Superglue`, `Bouncy Castle`, emergency `Return Receipt`), and off-turn ambushes (`Baby Oil`, `Diddy Party`, `Disco Fever`, `Pigeon` / `Eagle Landing`, `Smite` / `Super-Smite`) — and unlocks **Baby Oil / Diddy Party** for solo players during the bot's turn!
- **🧠 Persistent Update-to-Update AI Move Memory, Evaluation & Training**:
  - Saves structural pull feature vectors, placement support/balance metrics, ability outcomes, and match results persistently to disk (`userData/ai-learning-data.json`) + `localStorage` and syncs anonymized telemetry batches to Supabase (`public.jenga_ai_telemetry`).
  - Automatically evaluates saved move data and retrains pull, placement, and ability weights on every app update (and incrementally across matches), plus added `npm run ai:train` (`scripts/evaluateAndTrainBot.mjs`) into the release build pipeline so every update evaluates accumulated telemetry and ships newly trained baseline weights.

## v1.0.48
### Standoff Stability & Rift Exit Animation, Auto-Pointer Lock, Fullscreen Launch, Duel Punishment Wheel & GunJenga Rematch Fix
- **🛠️ Fixed Standoff Entry Crash & Vertical Brick Teleport Bug**:
  - Paused Rapier `<Physics>` during active Standoffs, eliminated dynamic `<pointLight>` / `<Sparkles>` shader spikes on Standoff mount, wrapped Standoff rendering in a crash-safe `StandoffErrorBoundary`, and guarded Standoff audio calls.
  - Fixed walking against upright/vertical bricks teleporting players onto the top of the brick by rewriting floor, ceiling, and horizontal collision to exact orientation-agnostic OBB ray/surface checks.
- **⚡ Standoff 1st-Person Rift Exit Animation**:
  - Winning a Standoff now keeps the last survivor in 1st-person during the exit animation instead of snapping immediately to sky view.
  - Exit Fortnite Rifts tear open above every soldier's live body position to lift, shrink, and rift all standoff bodies away, followed by a personal Exit Rift opening right ahead of the winner's 1st-person view that they dive through (with cyan-white warp flash) before smoothly returning to the tower camera.
- **🎡 New 1v1 Standoff Duel Punishment (Lose Held Ability + Punishment Wheel)**:
  - Losing a 1v1 Standoff duel now strips the loser's held power-up and forces them to spin the **12-wedge Punishment Wheel of bad abilities** (visible live to all players) — the landed bad ability immediately applies against them for their turn.
- **🎯 Instant Auto-Pointer Lock on Standoff Start & Fullscreen Default Launch**:
  - Electron now launches in **fullscreen by default** (`fullscreen: true`) and exposes a `userGesture` pointer-lock IPC bridge so mouse aim locks automatically when Standoffs begin without needing to click first (while still respecting `Esc` to unlock).
- **🔄 Fixed GunJenga Rematch Counter Reset**:
  - Rematching in GunJenga mode now properly resets `gunJengaTurnsSinceStandoff` to `0`, clears lingering Standoff/Punishment Wheel states, and keeps mystery power-up blocks disabled in local rematches.

## v1.0.47
### New Game Mode "GunJenga", Full-Tower Standoff Collision, Through-Walls X-Ray & Rebalanced 1v1 Punishment
- **🔫 New Game Mode — GunJenga (`GUN_JENGA`)**:
  - No mystery power-up blocks spawn on the tower — power-ups are earned exclusively by winning Standoffs.
  - Every **5 turns**, **all active players** drop onto the tower at once in an all-out **Free-For-All 6-Shot Revolver Standoff** (each fighter spawns via their own Fortnite Rift in a distinct team color).
  - **Early Elimination Spectating**: Players eliminated early immediately transition into free-orbit Spectator Mode and see **ALL fighters' live 150 HP bars & revolver ammo** (plus `💀 OUT` badges) until only 1 survivor remains.
  - **Winner Power-Up Picker & Super Upgrade**: The last survivor gets a full searchable menu to equip **any power-up** — and if they already hold a Super-capable power-up, they also get a highlighted purple **⚡ Super Upgrade** option to upgrade their held ability straight to its Super form.
  - **Losers' Spinning Punishment Wheel**: Every losing player spins a 12-wedge Punishment Wheel containing all punishing power-ups (`Burning Hand`, `Lead Block`, `Double Pull`, `Shot Clock`, `Smoke Screen`, `Zone Call`, `Speedrun Wager`, `Pigeon Landing`, `Disco Fever`, `Baby Oil`, `Ice Block`, `Mirage Block`), automatically applied on their next turn.
- **🧱 Full-Tower Standoff Block Collision & Complete Fall-Off Detection**:
  - Every non-removed block across **all layers** of the tower now has exact live 3D OBB floor, wall, ceiling, and bullet-cover collision (including crouch-height clearance for crawling inside 1-layer tower gaps).
  - Players only lose by falling off if they miss the tower completely and hit the table (`Y <= 0.06`), allowing dramatic drops and saves onto lower ledges.
- **👁️ Opponent Visible Through Walls (X-Ray Silhouette)**:
  - Added a stencil-masked glowing silhouette on enemy soldiers so opponents behind Jenga blocks (partially or fully) are cleanly visible through walls without bleeding over visible body parts or your 1st-person revolver.
- **🚫 Disabled Block Hover Highlights During Standoff & Fairer 1v1 Punishment**:
  - Disabled block red hover highlights and `"Cannot pull from top"` tooltips while aiming during Standoffs.
  - Rebalanced classic 1v1 Standoff power-up punishment: loser keeps their held power-up and must pull **2 blocks (`Double Pull`) under a `22.5s` Shot Clock** instead of 5 blocks + power-up deletion.

## v1.0.46
### Standoff Turn Timer Pause Fix, Skip-to-Loser Turn & Customizable Mouse Sensitivity
- **⏱️ Fixed Standoff Turn Timer Pause & Post-Fight Reset**:
  - Fixed local & online turn timers continuing to tick during a Standoff — turn timeouts are now fully paused during Standoff, and returning to the Jenga tower guarantees a fresh full `45s` turn timer (both client-side via `standoffEndedAt` and server-side in `sync_jenga_room_timers`).
- **⏭️ Turn Skips Directly to Standoff Loser**:
  - After a Standoff ends, the activating player's turn is skipped and play jumps straight to the **losing player** with a full fresh `45s` timer, their held power-up wiped, and their **5-block Standoff penalty** (no power-up pickups) active immediately.
- **🎯 Customizable Standoff Mouse Sensitivity (`0.20×` – `3.00×`)**:
  - Added a persistent (`localStorage`) Standoff Mouse Sensitivity slider with a quick `Reset 1.0×` button, accessible in the **Lobby header**, **In-Game HUD top-right**, and **mid-Standoff** whenever mouse aim is unlocked (during countdown or after pressing `Esc`).

## v1.0.45
### Standoff Overhaul — Fortnite Rift Intro, 6-Shot Revolver, Crouching, Smaller Soldiers & 3-2-1 Countdown
- **⚡ Fortnite Rift Cinematic Intro**:
  - Cameras first zoom out to a panoramic view overlooking the Jenga tower, then twin electric cyan-white **Fortnite Dimensional Rifts** tear open above opposite ends of the tower (with Rift crack & spatial whoosh SFX) to teleport the 2 miniature toy soldiers down onto the blocks.
  - Each duelist's camera then dives straight into its own glowing sky Rift with a bright cyan-white warp flash, emerging seamlessly inside the soldier's 1st-person view.
- **🔫 6-Shot Revolver (Replaces AR)**:
  - Detailed chrome-steel & walnut 3D first-person **6-Shot Revolver** with octagonal ribbed barrel, orange fiber-optic front sight, animated hammer, heavy gunshot boom SFX, and a **6-chamber cylinder that rotates `60°` per shot and swings open sideways** during the 3-second reload (`R`). Same `25` body / `42` headshot damage, with 6 brass chamber indicators on the HUD and matching miniature revolvers on the 3D soldiers.
- **🧍 Crouching & Smaller Toy Soldiers**:
  - Scaled miniature toy soldiers down to `0.58×` (`EYE_HEIGHT = 0.52`, proportionally scaled hitboxes & tracers) so the tower top feels even more spacious.
  - Added smooth crouching (`Ctrl`, `C`, or `Shift`) that lowers camera eye height (`0.52 → 0.34`), shrinks/drops head & body hitboxes to duck behind top-layer Jenga blocks, displays a `CROUCHED` HUD badge, and visibly bends the miniature soldier's legs/torso for opponents and spectators.
- **⏱️ Pre-Fight `3 — 2 — 1 — FIGHT!` Countdown**:
  - Added a 3-second freeze countdown with synced audio beeps right after emerging from the Rift — players can lock mouse aim, but cannot move or shoot until **FIGHT!**.

## v1.0.44
### New Power-Up — "Standoff" (1st-Person 1v1 AR Gunfight on Top of the Tower)
- **🔫 New Power-Up — Standoff (`STANDOFF`)**:
  - Pick any other active player to launch a **1st-person 1v1 Assault Rifle duel** right on top of the anchored Jenga tower while the Jenga turn timer pauses.
  - **Camera Swoop & Miniature Soldiers**: Both duelists' cameras smoothly zoom from the sky into 1st-person eyes on opposite ends of the tower top and swoop back into the sky when the fight ends. Spectators keep free orbital camera control and watch both fighters as miniature Emerald & Crimson tactical toy soldiers with articulated walking legs, aiming ARs, muzzle flashes, and glowing bullet tracers.
  - **FPS Combat, AR Viewmodel & Animations**: Detailed 3D first-person Assault Rifle with walk bob, recoil kickback, muzzle flash, and a **3-second animated reload (`R`)** (tilt, magazine drop/insert, bolt rack). Full `WASD` movement + `Space` jump + Pointer Lock mouse aim on the real top Jenga blocks (falling off the tower instantly loses the duel).
  - **Damage, Headshots & Fortnite Damage Counter**: `150 HP` each, `30`-round magazine, **`25` body damage**, **`42` headshot damage** (distinct head hitbox), glowing 3D bullet tracers, white/gold hitmarkers, procedural gun/headshot/reload audio, and a **Fortnite-style accumulating damage counter** floating above hit players.
  - **Separate Participant & Spectator UIs**: Duelists see their own clean FPS HUD (`150 HP` bar, crosshair, reload bar, `30`-round ammo counter), while spectators get a dedicated broadcast UI showing **both fighters' live `150 HP` bars** and ammo/reload status.
  - **Loser Penalty**: The loser immediately loses their held power-up (if any) and must place **5 blocks in a row** (`🔫 5×`) while unable to pick up power-ups during those 5 blocks. Includes real-time Supabase Realtime PvP sync online plus an automatic tactical AI bot opponent for Local Mode.

## v1.0.43
### Fixed Stuck "Tower Still Moving!" Pause & Reworked Super-Smite Chain Lightning
- **⏱️ Fixed Stuck "TOWER STILL MOVING! Paused" Popup**:
  - Serialized online `setSettlingPaused` DB commits so an in-flight pause can never overwrite a subsequent resume and leave the settling countdown permanently paused after the tower stops moving.
  - Added sustained-motion filtering, actual block-displacement stillness detection (`< 0.025u` over `420ms` to ignore tall-tower Rapier solver micro-jitter), and direct reconciliation against `isSettlingPaused` so the popup self-heals if ever desynced.
- **⚡ Reworked Super-Smite (`SUPER_SMITE`)**:
  - **No Replacement Blocks**: Removed replacement block spawning — all 3 struck blocks are permanently destroyed.
  - **Visible Sequential Chain Lightning**: Sky bolt vaporizes Target #1 at `0.00s`, then an arched purple plasma chain bolt + traveling energy orb visibly leaps from **#1 → #2** (`0.48s`) and **#2 → #3** (`0.96s`), keeping chained targets physically solid and crackling until each chain strike hits and explodes them into shockwave rings & ash.
  - **3 Distinct Sequential Lightning Sounds**: Synced 3 distinct thunder & electric-arc sound effects one after another (`0.00s` sky thunderbolt, `0.48s` high-voltage chain whip, `0.96s` heavy resonant thunderclap finisher).

## v1.0.42
### Two New Super Power-Ups ("Diddy Party" & "Perfect Alignment") & 1:3 Super Chance
- **🪩 New Super Power-Up — Diddy Party (`BABY_OIL` → `DIDDY_PARTY`)**:
  - Inherits Baby Oil's opponent-turn-only activation and drenches **every block in the entire tower** in slippery purple oil for **2 turns**.
  - Features a larger royal-purple & gold oil bottle, persistent neon purple/gold halo rings & cascading oil rain across the full tower height, glossy wet purple sheen on oiled blocks, purple HUD badge, and custom Super icon.
- **✨ New Super Power-Up — Perfect Alignment (`LAW_AND_ORDER` → `PERFECT_ALIGNMENT`)**:
  - Inherits Law & Order's pre-pull activation; straightens every block in the tower back into perfect grid alignment while keeping the exact same layer height (e.g. a 29-layer tower stays 29 layers tall).
  - Simultaneously **fills every empty gap across all layers (`0..highestLayer`)** with brand-new solid blocks (clearing any Mirage Blocks so nothing overlaps), leaving a complete, perfectly stacked taller tower.
  - Features a royal-purple & gold holographic laser cage, double-ring golden scales of justice, amethyst holographic gap-fill blocks materializing layer-by-layer as the scanner sweeps upward, and custom Super icon.
- **★ Increased Super Power-Up Chance (`1:5` → `1:3`)**:
  - Raised the default Super Power-Up upgrade chance from **20% (1:5)** to **~33% (1:3)** across Standard, Elimination, Super Stack, and Custom Mode (slider step updated to `1%`).

## v1.0.41
### Direct 3D Row Call Targeting, Post-Divine Intervention Rollback Fix & 1:5 Super Chance
- **🎯 Direct 3D Tower Row Selection for Row Call**:
  - Replaced the bottom row-button popup menu with direct 3D tower targeting.
  - Clicking **Use** on **Row Call** enters targeting mode: hovering any valid inner row highlights every block on that row with a live royal-purple preview frame (`★ 🎯 CLICK TO LOCK ROW #X`), and clicking locks that exact row for the next player's turn.
  - The bottommost and top rows remain unselectable (`not-allowed` cursor).
- **😇 Fixed Post-Divine Intervention Tower Rollback Bug**:
  - Fixed a bug where, after a **Divine Intervention** triggered, subsequent turns kept reverting the tower back to its previous `lastStableBlocks` snapshot even when no Divine Intervention was active.
  - Froze `<RigidBody>` mount transforms in `JengaBlock` so Rapier v2 never silently teleports settled dynamic blocks to stale React props between turns, relaxed `sanitizeStableBlocks` bounds so valid overhanging/leaning towers are saved properly, strictly guarded `towerRestoreVersion` sync transitions, and cleared `divineAscension` cleanly on turn completion.
- **★ Increased Super Power-Up Upgrade Chance (`1:10` → `1:5`)**:
  - Raised the default Super Power-Up upgrade chance from **10% (1:10)** to **20% (1:5)** across Standard, Elimination, Super Stack, and Custom Mode's default slider value.

## v1.0.40
### New Super Power-Up ("Inferno"), Distinct 3D Super Visuals, Custom Super Chance Slider & Centered HUD
- **🔥 New Super Power-Up — Inferno (`BURNING_HAND` → `INFERNO`)**:
  - Arms for the next player's turn (inheriting Burning Hand's activation rules) and joins the **⚡ Super Stack** pool automatically.
  - When the victim pulls a block out, it ignites AND **every block touching the pulled block** (adjacent side neighbors + overlapping blocks directly above and below) gets engulfed in cursed purple-orange **Inferno** flames for **3 turns** (`★ 🔥 3T`).
  - Attempting to pull an Inferno block triggers a sizzling **burning sound effect** + dramatic warning banner and prevents the block from being pulled out!
- **✨ Distinct In-Game 3D Visuals for All Super Power-Ups**:
  - **🪨 Tungsten Block**: Solid forged obsidian-violet metallic ingot (no wood grain, high-gloss `0.96` metalness) wrapped in glowing violet-fuchsia forge bands, sparkles, and a `★ 🪨 10×` badge.
  - **🎯 Row Call**: Neon royal-purple holographic laser perimeter frame + 4 corner target-lock pillars + `★ 🎯 ROW #X ONLY` tag wrapped directly around the locked row, with purple-highlighted selectable blocks.
  - **🛡️ Divine Protection**: Translucent amethyst guardian barrier dome + counter-rotating purple/gold angelic halo rings around the tower while armed, plus purple-gold `DivineAscension3D` beam & royal-purple `DIVINE_SUPER` dramatic banner on save.
  - **⚡ Super-Smite**: Thicker magenta-white mega-bolts + expanding purple plasma shockwave rings at all 3 struck blocks.
  - **🦅 Eagle Landing**: Larger (`1.18×`) Bald Eagle with glowing magenta wingtip trim & cosmic purple aura halo.
  - **🔮 Mirage Hell**: Counter-rotating glowing fuchsia arcane vortex rings orbiting outside the 3-second opaque purple mist.
- **🎛️ Custom Mode Super Upgrade Chance Slider**:
  - Added a **Super Upgrade Chance (`5%`–`100%`, step `5%`)** purple slider inside Custom Mode controlling how often a pulled `★` base ability upgrades into its Super form.
- **🎯 Centered HUD Layout**:
  - Switched both the top Turn/Timer bar and bottom Power-Up bar to balanced 3-column CSS grids (`grid-cols-[1fr_auto_1fr]`) so the Turn/Timer panel and Power-Up bar stay dead-center horizontally at all times (even when badges wrap or Chat opens/closes).

## v1.0.39
### Super Power-Ups, "Super Stack" Mode, Prominent UI Ability Notices & Divine Intervention Fix
- **★ Super Power-Ups (1:10 Upgrade Chance)**:
  - Whenever a Mystery `?` Block rolls a base power-up with a Super version, there is a **1:10 chance** it upgrades into a royal-purple **Super Power-Up** (inheriting the base ability's activation rules) with custom purple 3D icons, a glowing shimmer-framed power-up bar slot (`★ SUPER`), and a cosmic purple pull reveal animation & sound effect:
    - **⚡ Super-Smite** *(Smite)*: Vaporizes the targeted block, chains purple lightning to **2 more random blocks** (destroying them too), and spawns **2 replacement blocks** in empty tower spaces.
    - **🦅 Eagle Landing** *(Pigeon Landing)*: An eagle swoops onto the top row, poops **twice** on distinct top blocks, then grabs **1 unpooped top-row block** in its talons and flies away with it.
    - **🔮 Mirage Hell** *(Mirage Block)*: Shrouds the entire tower in dense opaque purple mist for **3 seconds** and spawns **3 Mirage Blocks** into empty tower spaces.
    - **🪨 Tungsten Block** *(Lead Block)*: Turns the next player's pulled block into a **10× mass** dark metallic-purple block (`🪨 10×`) with a **Minecraft Anvil** sound effect on pickup.
    - **🎯 Row Call** *(Zone Call)*: Opens a purple row picker allowing selection of any row except the top and bottommost rows, forcing the next player to pull only from that exact row.
    - **🛡️ Divine Protection** *(Divine Intervention)*: Stays active for the **entire rest of the current player's turn** even after triggering a tower save.
- **⚡ New Game Mode — Super Stack & Super Power-Up Toggles**:
  - Added **⚡ Super Stack** (available as a top-level mode and Elimination Tower submode) where only abilities with Super versions can spawn (base abilities remain active with the same 1:10 Super chance).
  - Added host-controlled **★ Super Power-Ups ON/OFF** toggles in **Standard**, **Elimination → Standard**, and **Custom** modes (with `★` indicators on Super-capable abilities in the Custom menu).
- **📣 Prominent UI Ability Notices (No Ability Chat Spam)**:
  - Removed ability activation announcements from chat and replaced them with a bold animated top-center UI notification banner showing the ability icon, player name, and effect summary.
- **😇 Divine Intervention Whole-Tower Collapse Fix**:
  - Restores the **entire tower** cleanly to its `lastStableBlocks` when triggered during a full collapse, preventing newly created gaps from causing an immediate second collapse.

## v1.0.38
### Karate Flick Zero-Collision Launch Fix
- **🥋 Clean Collision-Free Final Smash Launch**: Fixed a physics bug where the Final Smashed block swept downward through the tower on launch before React flipped `sensor={true}`. Colliders and the rigid body are now disabled synchronously inside Rapier WASM at the exact moment of launch (`col.setSensor(true)`, `col.setEnabled(false)`, `body.setEnabled(false)`) and unmounted cleanly, so the block launches out with **zero collision** and never scrambles the tower.

## v1.0.37
### Smash Bros Karate Flick Rework, New Ability ("Law & Order") & Baby Oil Friction Tune
- **🥋 Karate Flick — Super Smash Bros. Ultimate Rework**:
  - Replaced the plain horizontal flick with a full **SSBU Final Smash** sequence featuring the authentic Finishing Hit SFX, a **1.5-second Kill Spark impact freeze frame** (crimson/black lightning bolts, comic sunburst rays, letterbox bars, 3D red-black starburst spikes, and synchronized close-up camera zoom-in on the trembling block for **all players**).
  - After 1.5s, the block **loses all collision** and rockets diagonally up-and-out with a fiery knockback smoke trail while cameras smoothly pull back, culminating in a giant visible **Smash Bros Blast-Zone KO** energy pillar, shockwave rings, flying star shards, screen flash, and Blast-Zone KO SFX!
- **⚖️ New Ability — Law & Order** *(own turn, pre-pull only)*:
  - Plays the iconic **DUN-DUN** sound effect and locks block pulling during a **2.2-second holographic realignment** (cyan blueprint wireframe cage, sweeping laser scanner plane, golden floating Scales of Justice, and cyan block wireframes) that smoothly snaps every block in the tower flush into its current layer so no blocks stick out anymore.
- **🛢️ Baby Oil Friction Balance**: Added viscous oil drag (`friction: 0.28`, `linearDamping: 0.30`, `52%` kinetic glide) and removed perpetual flat-surface drift so blocks still slide on tilted oiled blocks and glide on sloppy drops while visibly slowing down to a clean stop.

## v1.0.36
### New Game Mode ("Bounce House") & Slippery Tilted Baby Oil Fix
- **🏰 New Game Mode — Bounce House**: Available in both Online and Local modes! Every block dropped onto the tower automatically turns into a **Bouncy Block** (with 7-hop trampoline bounces) with **no other power-up blocks**.
- **🛢️ Truly Slippery Baby Oil on Tilted Blocks**: Fixed tilted oiled blocks being missed by the AABB height check by switching to true surface-normal contact detection, lowered top-layer Baby Oil friction (`0.54` → `0.22`) & damping (`0.40` → `0.22`), and added real downhill tilt-slope sliding plus smooth kinetic oil glide inside the `3.6 × 3.6` inner oiled zone while keeping the dry outer safety rim intact.

## v1.0.35
### Baby Oil Underlayer Spill & Settling/Game-Over Race Fix
- **🛢️ Baby Oil Exposed Underlayer Coverage**: When the top layer is incomplete (1 or 2 blocks), **Baby Oil** now also coats the exposed sticking-out sections of the layer immediately below within the `3.6 × 3.6` inner top zone (preserving the dry outer rim and never slipping blocks that were already sitting on the top layer). Newly placed blocks automatically cover the underlayer sheen cleanly and inherit Baby Oil on top.
- **🛡️ Settling Pause vs. Game Over Race Fix**: Fixed a race condition where a block falling during the settling phase could trigger a late `SETTLING (Paused)` update that overwrote `GAME_OVER` and hid the Game Over screen. Settling pause/completion updates are now status-guarded in Postgres (`.eq('status', 'SETTLING')`), fall detection runs before settling-movement detection, and stale `SETTLING` packets can never revert `GAME_OVER`.

## v1.0.34
### Custom & Test Supabase Server Mode + Exact-Version Switcher
- **🧪 Custom / Test Supabase Server Support**: Connecting to any Supabase server other than the default server disables the default latest-release update gate so you can play and test freely on your own server.
- **🔄 Exact-Version Upgrade & Downgrade Lookup**: Even on custom servers, the client checks that server's configured `min_client_version`. If your client version differs (older or newer), it automatically looks up that exact release tag on GitHub Releases and offers a 1-click **Upgrade** or **Downgrade** — or prompts you to install that version manually if it isn't published on GitHub.
- **⚙️ Always-Accessible Server Switcher**: Moved the Supabase Backend Setup panel above the update screen and added a cyan **Test Server** status pill plus a 1-click **Reset to Default** button so you can switch servers anytime.

## v1.0.33
### Update Screen & Server Maintenance Flow
- **🛠️ Servers Offline Pending-Update Screen**: When the Supabase server is already patched for an upcoming version that isn't live on GitHub yet, the update screen now displays **"Servers Offline — Update Incoming"** advising players to check for updates periodically, swaps the download button for a live **"Check for Update"** button, and keeps **Play Offline** (Local Mode) available.
- **✅ Strict GitHub ↔ Supabase Version Match**: GitHub update downloads and patch notes are now only shown once the published GitHub release version matches the Supabase server version.

## v1.0.32
### Baby Oil Spread, 7-Hop Bouncy Castle & Divine Intervention QoL
- **🛢️ Baby Oil Coverage Tune**: Removed the far-end block clipping and widened Baby Oil's central top-layer spread (`3.6 × 3.6` out of `4.5 × 4.5`), keeping a dry wood safety rim around the outer tower edges so a single Baby Oil won't slide a well-placed block completely off.
- **🏰 7-Hop Bouncy Castle Buff**: Upgraded Bouncy Castle blocks to bounce landing blocks up to **7 decaying hops** in a row (with extended placement watchdog protection while hopping).
- **😇 Abilities Usable During Divine Intervention**: Other abilities can now be activated freely while **Divine Intervention** is armed.

## v1.0.31
### Balance & Settling Stability Improvements
- **🛢️ Baby Oil Nerf**: Baby Oil coating and slippery physics now apply strictly to the inner center area of the top layer — keeping the **far ends of every block** and all **4 outer edges of the tower top** completely dry wood with full grip.
- **🏰 Bouncy Castle Buff**: Increased Bouncy Castle restitution (`0.92`) and upgraded impact response to a lively **3-hop decaying trampoline bounce** so blocks bounce noticeably higher and livelier before settling cleanly.
- **⚖️ Settling Phase Stability Fix**: If any block starts moving, sliding, or rocking again during the 3-second settling phase, the settling countdown now cancels and pauses (**"Tower Still Moving!"**) until all blocks stay still again, then restarts a fresh 3-second countdown.

## v1.0.30
### Baby Oil Rework
- **🛢️ Per-Block Baby Oil Coating**: Reworked **Baby Oil** so instead of spawning a puddle on top, the bottle coats the top layer of blocks themselves in a glossy, slippery sheen for the duration (2 rounds).
- **🔁 Inherited Duration on New Top Blocks**: Any new block placed onto or alongside Baby-Oiled top blocks during the duration inherits those blocks' exact remaining Baby Oil duration so all coated blocks dry up together.
- **✨ Non-Blocking Ability**: Other abilities can now be activated freely while Baby Oil is active.

## v1.0.29
### New Ability ("This ain't mine") & Divine Intervention Fix
- **🥔 New Ability — This ain't mine** *(own turn, only after pulling a block out)*: Immediately ends your turn and tosses your pulled-out floating block to a **randomly selected opponent** with a **7-second** window to place it down! When the targeted player places the block and it settles, their turn ends as well and play continues with the next player after them.
- **😇 Divine Intervention Own-Turn Fix**: Fixed Divine Intervention failing to trigger when a block fell during your own turn's 3-second settling phase or via a stale physics collision callback, added defense-in-depth interception in both Online and Local collapse handlers, and ensured replacement blocks stabilize any layer that would otherwise be left with a single outer block.

## v1.0.28
### 3 New Heavenly & Divine Abilities
- **✨ New Ability — The Rapture** *(own turn, pre-pull only)*: A radiant beam of heavenly light strikes a random selectable block in the tower, plays a choir chord, and smoothly levitates the block straight up through the solid wood until it reaches level with the top layer where you can click & place it like normal. The block stays blessed with a **Heavenly** golden halo for **10 turns**, making it invulnerable to being pulled or targeted by other abilities — attempting to touch or target it triggers a loud heavenly sound effect and a giant **`"The heavens disallow this"`** banner!
- **😇 New Ability — Divine Intervention** *(own turn pre-pull, or opponent's turn anytime — even after they pulled a block)*: If a block falls during the protected turn, it gets a glowing halo and slowly fades upward into heaven with an angelic sound while a replacement block spawns in an empty space in the tower. When triggered on an opponent's turn, displays **`"Another player didn't let this happen on their watch"`**.
- **⚡ New Ability — Smite** *(usable on your own turn OR an opponent's turn)*: Calls down a pinpoint bolt of lightning onto any chosen block, instantly vaporizing it into a puff of ash. If used on an opponent's turn and the strike causes the tower to collapse, the tower resets to its stable state before the fall with a dramatic **`"This shall not happen"`** banner!

## v1.0.27
### Group Effort Expansion, Lobby Redesign & Reliability Fixes
- **🤝 Group Effort — New Debuffs & Helpful Abilities**:
  - Added **🏰 Bouncy Castle**, **🕊️ Pigeon Landing**, and **🛢️ Baby Oil** to the Group Effort Debuff Wheel (8 debuffs total!).
  - Added **🖐️ Piece on Hand** and **📡 Loosest Block Ping** to Group Effort's helpful `?` block pool — with the Loosest Block Ping sonar highlight synced so **every teammate** sees it.
- **🔧 Group Effort Multi-Pull Physics Fix**: Fixed a bug where simultaneous pulls by multiple players could cause a block to lift up through the inside of the tower and topple it by enforcing 3-stage Host-authoritative outward clearance + non-host friction clamping.
- **🪟 Unfocused Window Registration Fix**: Disabled Electron background throttling, added background-safe placement commit watchdogs, and added automatic focus/visibility database resync so dropped blocks and state changes always register even if a player's window is unfocused.
- **🎛️ Unified Lobby Game Mode Selector**: Removed the separate upper mode switcher and integrated **💥 Elimination Tower** directly into the Game Mode grid with a clean bottom submenu for **Classic** (no abilities), **Standard** (with abilities), and **Custom** (pick active abilities & spawn rate).
- **⚖️ Balance & Ability Stacking**:
  - Made **🛢️ Baby Oil** and **🕊️💩 Pigeon Poop** less slippery so careful, centered placements can settle cleanly.
  - Abilities can no longer be activated while another ability is currently active.

## v1.0.26
### New Abilities, Ability Reworks & Timer Fixes
- **🖐️ New Ability — Piece on Hand** *(own turn, pre-pull only)*: Conjures an extra wooden block floating in mid-air already in the pulled/placing state (with Zelda Item Get meme SFX) — click & drag it directly onto the top of the tower without pulling from the stack!
- **🛢️ New Ability — Baby Oil** *(opponent's turn only)*: Drops a 3D Baby Oil bottle from the sky that tilts upside down and squirts a glistening, ultra-slippery oil puddle onto the top layer for **2 full rounds**, making blocks placed on top slide!
- **🧊 Ice Block Buff**: Players activating **Ice Block** can now select **3 blocks** on the tower (with live `❄️ 1/3`, `❄️ 2/3` selection indicators and toggle-to-deselect) before freezing all 3 simultaneously.
- **🪩 Disco Fever Rework**: Can now also be activated during an **opponent's turn** (just like Pigeon Landing).
- **🕊️💩 Pigeon Landing Rework**: Guaranteed **100% chance** to drop 1 slippery splat on the top blocks, plus a **25% chance** to drop a 2nd splat while waddling around.
- **⏱️ Turn Timer & 🔥 Burning Hand Timer Fixes**: Fixed Online Postgres trigger & update flow so neither the turn timer nor the 10-second Burning Hand countdown resets when pulling a block out or activating an ability.
- **😱 Updated Shocked Emote SFX**: Replaced the `😱` emote sound with *"What the hell, oh my gawd, no way!"*.
- **Removed Abilities**: Removed **Tremor Bluff** and **Backseat Driver** from the game.

## v1.0.25
### Ability Polish & Improvements
- **🪩 Disco Fever Physics & Music**: Switched the table physics collider to kinematic so the entire tower, mat, and props bounce smoothly together with the table — and replaced the Disco track with the **Fortnite Boogie Bomb** music!
- **🕊️💩 Pigeon Poop Hazard**: The plump pigeon from **Pigeon Landing** now has a 55% chance while waddling on top to drop a glossy, slippery splat (with reverb fart meme SFX) that causes blocks placed on top of it to slide.
- **🎮 Local Mode Cleanup**: Removed **Backseat Driver** from Local Mode drops and Custom Mode toggles so it is exclusive to Online Multiplayer.

## v1.0.24
### 7 New Abilities & Multi-Mirage Support
- **📡 Loosest Block Ping** *(pre-pull only)*: Sonar-pings and highlights the single loosest, safest block in the tower with a submarine radar ping meme SFX.
- **🪵 Shim** *(pre-pull only)*: Tuck a real physics 3D wooden wedge into a leaning gap to stop tilt and damp sway before extracting.
- **🎯 Zone Call**: Pick **Bottom**, **Middle**, or **Top** third to lock the next player into pulling only from that section (darkening all locked-out blocks).
- **🕊️ Pigeon Landing** *(usable on your turn OR opponent's turn)*: A plump 3D pigeon swoops onto a random top corner and waddles around with real weight for one turn before flying off.
- **🪩 Disco Fever**: Drops a spinning 3D disco ball, dims the lights with colorful club spotlights, gently bounces the table/tower for 10s, and mutes base music while blasting Funkytown.
- **🏰 Bouncy Castle** *(after locking a block only)*: Turns your newly placed block into a pink mini-trampoline that makes blocks dropped on top of it bounce slightly before settling.
- **🎮 Backseat Driver** *(opponent's turn only)*: Hijack your opponent's camera angle live while they try to pull their block.
- **Multiple Mirage Blocks**: Multiple Mirage Blocks can now coexist in different gaps across the tower simultaneously (in Standard, Custom, and Group Effort).

## v1.0.23
### Balance, Visual Polish & Fixes
- **Tremor Bluff Buff & Visual Indicator**: Upgraded Tremor Bluff with real seismic shear waves that physically shake and sway the tower instead of just shaking the camera, and darkened locked-out upper rows (`layer > 4`) so the next player immediately sees which bottom 5 layers are playable.
- **Speedrun Wager Pre-Pull Rule**: Speedrun Wager can now only be activated before locking/pulling a block.
- **Mirage Block Disguise Fix**: Mirage Blocks now display the exact same open-hand grab cursor as real blocks when hovered.
- **Group Effort Adjustments**: Ice Block wheel spins now freeze blocks on the top layer only, and Return Receipt has been removed from Group Effort's `?` block pool (keeping Easy Extract & Blink Place).

## v1.0.22
### New Co-op Game Mode: Group Effort
- **Simultaneous Co-op Turns**: Everyone plays at the same time to build the tower as high as possible — once every teammate stacks their block, the tower settles for 3s and advances to the next round.
- **Individual Per-Player Debuff Wheel**: Each round starts with an animated debuff wheel spin per player landing on 🧊 **Ice Block**, 🔥 **Burning Hand**, ⚓ **Lead Block**, 🧴 **Superglue**, or 👻 **Mirage Block**.
- **Helpful Mystery `?` Blocks**: Spawn co-op support abilities (**Easy Extract**, **Blink Place**, and **Return Receipt**) to help the team survive.
- **Shared Stakes & Co-op Scoreboard**: If any player fails or topples the tower, everyone loses — showing **Peak Tower Height (layers)** and **Rounds Survived**.

## v1.0.21
### Bug Fixes & Improvements
- **Karate Flick Black-Screen Fix**: Fixed a crash when Karate Flick deleted a block from play by safely detaching disposed Rapier rigid bodies and joints before unmounting.
- **Ability Activation Rules**:
  - **Karate Flick** and **Easy Extract** can now only be used before a block has been pulled/locked.
  - **Blink Place** can now only be used once a block is locked.
- **Update Screen Patch Notes**: Added an in-app scrollable Patch Notes viewer directly on the update screen so players can see what's new before downloading.

## v1.0.20
### New Features
- **Game Mode Panel**: Choose between **Classic** (no power-ups), **Standard** (with power-ups), **Hot Tower** (every pulled block burns), and **Custom** (toggle individual abilities & set `?` mystery block spawn rate).
- **Karate Flick**: Strike a block out horizontally at high velocity; if the tower survives the shockwave, the block is deleted from play.
- **Speedrun Wager**: High-Risk Gambit that starts a 6-second shot clock on your turn and locks the next player into 6 seconds if you succeed.
- **Smarter Blink Place**: Scores real physical support area on top of the tower, retries up to 5 times if the block slips/tips, and safely returns the block + passes turn if no stable spot exists.

## v1.0.19
### Polish & Balance
- Replaced **Burning Hand** activation sound with the "Mama that burn" meme SFX.
- Upgraded **Mirage Block** with real Rapier physics, subtle natural tint blending, and flush neighbor alignment.
- Thickened **Smoke Screen** fog clouds for better visual obstruction.
- Rebalanced **Ice Block** slipperiness so tilted blocks slide smoothly without flinging off the tower.

## v1.0.18
### Abilities & Meme SFX Overhaul
- Reworked **Burning Hand** into a next-player turn curse and removed Steady Hand.
- Added **Shot Clock**, **Mirage Block**, **Blink Place**, **Smoke Screen**, and **Tremor Bluff** (High-Risk Gambit).
- Replaced ability audio with bundled meme sound effects.

## v1.0.17
### Audio & Tall Tower Camera
- Opened up the ceiling and expanded camera zoom/lighting/fog bounds so very tall towers stay clearly visible.
- Added material-aware block impact sounds (metal for Lead Block, crystal for Ice, sticky for Superglue), lower emote SFX volume, and Mystery `?` block spawn chime.
