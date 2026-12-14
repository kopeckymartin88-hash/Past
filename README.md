# Pasti na vydry

Webová 3D hra (Three.js, bez build kroku). Kolo má **jen 3 vydry** v **světle modrých cyklistických helmách**, které jdou po dráze a nesmí ji projít.
Hráč jim stráží cestu pastí: **návnada** na cestě je spouštěč pasti. Vydra stoupne na návnadu, na 1 s se zastaví,
křičí a mává rukama, předstírá omdlení a pak omdlí ve stoje. Za každou vydru je **100 penízků**, za ně se v obchodě
kupují vydry s jiným vzhledem (šílený vědec, včelař, kuchař…). Když zastavíš všechny tři, vyhráváš. Když vydra projde koncem dráhy, prohráváš.

## Pravidla pasti
- Ovládání jen myší: vyber díl v liště dole, klikni na cestu. Pravé tlačítko díl smaže.
- **Návnada je jedna, už nachystaná na cestě** (`data/config.json` → `bait.x`) – vydra se jí nemůže vyhnout.
- Díly pasti (kovadlina, koule, pružina, sud) se pokládají **na cestičku**. Jejich rozložení je úplně jedno:
  **past se vždycky spustí**, díly jsou jen představení.
- Díly jsou **jednorázové**: po spuštění se rozpadnou, návnada je hned zase nachystaná.
- Helma vydru nechrání, je jen vzhled.

## Spuštění
```
npm start          # http://localhost:8080
```
(nebo libovolný statický server v kořeni repozitáře)

## Data (`data/`)
- `config.json` – odměna, délka dráhy, časování reakce vydry, vlny a rychlost
- `skins.json` – vzhledy vyder a jejich ceny (kód vzhledu je v `js/otter.js`)
- `parts.json` – díly pasti (kód a animace jsou v `js/parts.js`)

## Testy
```
npm test           # kontrola dat + end-to-end test v prohlížeči (Playwright)
```
E2E test hraje hru myší, ověřuje zastavení vydry, odměnu, prohru, nákup vzhledu a že se **náhodně poskládaná past vždy spustí**.
Screenshoty z testů se ukládají do `docs/`.
