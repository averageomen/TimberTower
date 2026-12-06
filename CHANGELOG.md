# Timber Stack Changelog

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
