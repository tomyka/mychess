# Stockfish.js 19.0.1, lite single-threaded (vendored, unmodified)

- From the npm package `stockfish@19.0.1` (`dist.integrity` checked), files
  `bin/stockfish-19-lite-single.js` and `.wasm`.
- Source: https://github.com/nmrugg/stockfish.js/tree/v19.0.1 and
  https://github.com/official-stockfish/Stockfish
- Licence: GPLv3, `Copying.txt` here. Served unmodified to the browser for
  game analysis (ADR 0011, R-286).
- sha256: `ccb130d7ff29408531c47d859a49f91d59d4f482d05a53eb1a3231a4f624c91a` stockfish-19-lite-single.js,
  `ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de` stockfish-19-lite-single.wasm

To update: fetch the new version the same way into a new folder named for
it, change `ENGINE_URL` in `apps/web/src/app/engine/stockfish-engine.ts`,
delete the old folder.
