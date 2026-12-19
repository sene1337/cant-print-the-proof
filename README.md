# Can't Print the Proof

A music video about the history of money, from shells and stone to gold, paper and Bitcoin.
On a computer it plays **live in your browser**: there is no video file on the page. Every frame is drawn with
three.js as the song plays, and **every frame is a mined proof-of-work block** you can verify. Phones and tablets play
`media/film-720p.mp4` instead, rendered from the same code: drawing the film live builds about 2 GB of canvases and
textures at load, more than a phone browser allows a page (add `?live=1` to try it anyway).

**Watch it:** https://sene1337.github.io/cant-print-the-proof/

The page opens with the **Sovereignty simulator**, which finds your freedom year and what has to be true for it.
Next comes what quantum computers and AI can and can't do to Bitcoin, with **The Construct**. The film and its
blocks follow.

## Every frame is a block

The film runs at 30 frames a second for 3:04, so it has 5,521 frames. Each frame has its own block:

```
header (80 bytes) = previous block hash (32) | SHA-256 of the song (32) | frame index (u32 LE) | time in ms (u32 LE) | nonce (u64 LE)
block hash        = SHA-256(SHA-256(header)), which must start with 18 zero bits
```

Block 0 points to Bitcoin's real genesis block (`000000000019d6…8ce26f`). Finding the 5,521 nonces took
1,444,915,378 double-SHA-256 attempts. The strip along the bottom of the film shows the block for the frame
you are watching; its orange leading zeros are the work.

This is an art chain, not Bitcoin. It earns nothing. It shows the one thing a printer can't make.

### Verify it yourself

- **In the browser:** press "Verify every block in your browser" on the site. It hashes the song file, then
  re-checks all 5,521 headers with WebCrypto.
- **With Python** (standard library only), from this folder:

  ```
  python3 tools/verify.py
  ```

## The Sovereignty simulator

At the top of the page, a simulator finds your **freedom year**: the first year you could stop working and still
pay your way to 2050 in nine of ten of 1,000 bitcoin price paths. Beside it stand the year that works in half of
them, the year your money would run out, and the growth bitcoin needs for the plan to work. The answer stands in
cast metal on the film's wet mirror; the sooner it comes, the higher the sun.

- **The model** is [Bitcoin24](https://github.com/bitcoin-model/bitcoin_model) v1.0 (commit 30c97a7) by
  Michael Saylor, Shirish Jajodia and Chaitanya Jain: its bear, base and bull price cases, its macro model of
  world assets, its asset returns and its five strategies, re-implemented in JavaScript (the page offers the
  first four; the fifth, Triple Maxi, gave way to Double Dipper). After 2045, where
  Bitcoin24 stops, bitcoin grows with the world's other assets; that extension is ours.
- **Added here, not in Bitcoin24:**
  - the freedom-year search and the years after it, when you stop earning and live on what you own. While you
    work, your pay covers your costs; any gap comes out of your savings, then out of what you own;
  - after 2045, your inflation and bitcoin's yearly growth ease toward 2% (the gap halves every 5 years), so
    neither compounds at its early pace for ever;
  - two downside stress branches: Flat (today's dollar price) and Broken (down 90% over two years);
  - every branch starts at bitcoin's live market price (with instant offline fallback);
  - 1,000 correlated random paths across both bitcoin (77% typical max drawdown by default) and equities (16% historical annual volatility, 0.35 correlation), plus an interactive Quantum Scenario Timeline comparing all five branches side by side;
  - capital gains tax on the bitcoin and the shares you sell, including shares a strategy swaps for bitcoin today.
    Pay is take-home pay;
  - borrowing against your bitcoin instead of selling it: interest, a borrowing cap, a margin-call warning band, the lender's liquidation level, and ring-fenced cold-vault collateral (pledging less than 100% isolates an unencumbered reserve that survives untouched even if a drawdown liquidates the loan tranche);
  - current STRC holdings (`Your STRC today`, entered as market value or share count such as `2500 sh`), with dividends flowing from year zero to cover any paycheck shortfall while working and paying living costs first once free;
  - one-time cash walls / balloon debt payoffs in a specific target year, live marginal decision-leverage callouts under each key control, `USD` / `CAD` / `EUR` display currency conversion, and a one-click `Hide amounts` privacy blur for sharing screenshots;
  - a four-year cycle on the one path the chart draws: a high in bitcoin's own high years (2029, 2033 and so on),
    then a fall the next year, each fall 15% smaller than the last (a loan pushed past the lender's level is
    liquidated);
  - bitcoin maturing: loan rates and STRC's dividend fall in a straight line to the mortgage rate by 2050;
  - the plan ends in 2050: past that, too much will change for the numbers to mean much;
  - warnings: numbers in a risky zone turn red, with the reason listed under the results;
  - swapping part of your bitcoin for STRC, Strategy's variable-rate preferred stock: its dividend rate and
    its return-of-capital tax treatment. The sources for the STRC figures are linked on the page. The borrow and
    STRC paths sit under OG Mode;
  - saving in STRC: a share of each year's savings buys STRC at its price that year. While you work, its dividends
    buy more STRC; once you are free, they pay your costs first;
  - STRC falls when bitcoin falls, and its dividend stops if bitcoin drops under $24,400;
  - Double Dipper: like Double Maxi, but half of what it moves, and half of your savings, go into STRC instead
    of bitcoin.
- `js/sim/model.js` is the model, with no page code. `node tools/test-sim.mjs` checks it against the Bitcoin24
  workbook figures and against hand-worked tax, loan, STRC and price-path cases. `node tools/fit-swing.mjs` fits
  the swing slider to the volatility of the random paths.
- The simulator also lives on its own at [darbsllim/sovereignty-simulator](https://github.com/darbsllim/sovereignty-simulator),
  a fork of Bitcoin24 that keeps its history. `python3 tools/export_sim.py <folder>` writes it from this site.
- `js/sim/scene.js` draws the sunrise and `js/sim/ui.js` runs the controls. The years use Playfair Display's
  lining figures (`data/sim-glyphs.json`).

An illustration, not financial or tax advice.

## But what about quantum?

Below the simulator, the page sorts the December 2026 cryptography news into what is confirmed and what is only
reported, then embeds [The Construct](https://sene1337.github.io/quantum-construct/): zoom into
the math of a Bitcoin key, then out to the machines that would be needed to attack it, with every number
sourced. A quantum computer can't print the proof either: mining holds. The weak spot is keys that are already
visible on the chain, and Bitcoin has fixes in draft. The Construct is its own project:
[sene1337/quantum-construct](https://github.com/sene1337/quantum-construct).

## Run it locally

```
node tools/serve.mjs 8787        # then open http://127.0.0.1:8787
```

No build step. three.js and the fonts are in `vendor/` and `fonts/`.

## Render the video file

```
npm install                      # Playwright, used to drive Chrome
node tools/render.mjs            # writes out/film-1920x1080-master.mp4
node tools/render.mjs --w 1080 --h 1920 --name vertical   # a vertical cut
```

The renderer opens the same page in headless Chrome, asks it for each frame by song time, and joins the frames
with the song using ffmpeg. The audio in the video file is the approved master with a peak limiter at -1 dBTP.

The phone file is a 720p render of the site's current code, two-pass H.264 at 1.75 Mbit/s (about 43 MB):

```
node tools/render.mjs --w 1280 --h 720 --workers 2 --name film-1280x720
ffmpeg -i out/film-1280x720-master.mp4 -c:v libx264 -preset veryslow -b:v 1750k -pass 1 -tune grain -an -f mp4 /dev/null
ffmpeg -i out/film-1280x720-master.mp4 -c:v libx264 -preset veryslow -b:v 1750k -maxrate 3000k -bufsize 6000k -pass 2 \
  -tune grain -c:a aac -b:a 128k -movflags +faststart media/film-720p.mp4
```

## How the film is built

- `js/film.js`: the engine. One renderer, many stages, a shot list; `render(t)` draws song time `t`.
  Nothing reads the clock, so the browser can play it live and the renderer can draw frames in any order.
- `js/sections/`: the film in sections (intro, verses, choruses, bridge, outro). Each shot starts on a beat or
  a sung word, from timing measured on the song (`data/timing.json`).
- `js/stages/`, `js/props/`: the sets and objects: the gold coin, the pen, the storm of notes, the proof block,
  the 21,000,000 cast in metal.
- `js/chain.js`, `js/hud.js`: the frame chain and the strip that shows it.
- `js/sim/`: the Sovereignty simulator (model, scene, controls).
- `tools/`: local server, frame checker, renderer, verifier, and the scripts that built the data and textures.

## Credits and licences

- **Code:** MIT licence (see `LICENSE`).
- **Song** (`media/song.mp3`): not covered by the MIT licence. All rights reserved.
- **Photographs:** public domain and CC0 museum photographs from The Metropolitan Museum of Art, the
  Smithsonian and Wikimedia Commons; see `tex/CREDITS.md`.
- **Typefaces:** Cormorant Garamond, Figtree, JetBrains Mono, Playfair Display (SIL Open Font License; see `fonts/`).
- **three.js:** MIT licence (`vendor/three/LICENSE`).
- **Bitcoin24:** the simulator's model follows the open Bitcoin24 workbook by Michael Saylor, Shirish Jajodia
  and Chaitanya Jain. This project is not affiliated with them or with Strategy.
