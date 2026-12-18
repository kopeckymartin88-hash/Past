# Pasti na vydry

Webová 3D hra (Three.js, bez build kroku). Kolo má **jen 3 vydry** v **světle modrých cyklistických helmách**, které jdou po dráze a nesmí ji projít.
Hráč jim stráží cestu pastí: **návnada** na cestě je spouštěč pasti. Vydra stoupne na návnadu, na 1 s se zastaví,
křičí a mává rukama, předstírá omdlení a pak omdlí ve stoje. Za každou vydru je **100 penízků**, za ně se v obchodě
kupují vydry s jiným vzhledem (šílený vědec, včelař, kuchař, pirát, nindža, kosmonaut, hasič, král – celkem 29 vzhledů v `data/skins.json`). Když zastavíš všechny tři, vyhráváš. Když vydra projde koncem dráhy, prohráváš.

## Pravidla pasti
- Ovládání jen myší: vyber díl v liště dole, klikni na cestu. Pravé tlačítko díl smaže.
- **Návnada je jedna, už nachystaná na cestě** (`data/config.json` → `bait.x`) – vydra se jí nemůže vyhnout.
- Díly pasti se pokládají **na cestičku**: kovadlina (padá a po dopadu jde rázová vlna), koule a sud (rozjedou se na vydru), pružina (vystřelí desku), granát (dolétne k vydře, syčí a vybuchne: vydru odhodí pryč z dráhy bez ohledu na její životy, vypnout jde `blast` v `data/parts.json`; výbuch navíc udělá do cesty díru; každý další výbuch ji zvětší o 5 cm a vydry, které přijdou k díře, do ní spadnou. Díra zůstane do konce kola; velikost jde nastavit v `crater` v `data/config.json`), záchytná síť (spadne na vydru) a nášlapná deska (spustí se šlápnutím, kopne kladivem). Jejich rozložení je úplně jedno:
  **past se vždycky spustí**, díly jsou jen představení.
- Samotná návnada není past: bez dílů se při šlápnutí nic nestane.
- **Vydra vydrží:** každý díl dá jeden úder a vydra omdlí až od 2 úderů v levelu 1 (`life` v `data/config.json`). S každým dalším levelem vydry vydrží o úder víc (level 2: 3 údery, level 3: 4 …), takže každý level je těžší a těžší a hráč potřebuje víc dílů pasti. Při jednom úderu se na 1 s zastaví a jde dál. Úder se počítá až ve chvíli, kdy díl na vydru dopadne.
- Pasti se **nerozpadají**: po spuštění se samy znovu natáhnou do výchozí polohy a čekají na další vydru. Díl, který právě pracuje, se do dalšího spuštění nepočítá.
- Helma vydru nechrání, je jen vzhled.

## Spuštění
```
npm start          # http://localhost:8080 (server bez cache, vždy aktuální verze)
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

### Nové vzhledy z dat
Vzhled může být popsán čistě v `data/skins.json` přes `look` (`coat` + seznam `items` z tvarů sphere/cone/cylinder/box/torus/ring na hlavě nebo těle) – bez zásahu do kódu. Granát vybuchuje tam, kde leží (dosah odhození = `radius` v `data/parts.json`).

### Pasti z dat (137 dílů, záložky podle druhu)
Díl v `data/parts.json` může mít `kind` (drop, roll, lob, fly, blast, step), `params`, `items` (tvary) a `base` (pevné části) – nová past se tak přidá bez kódu. Nášlapné díly mají `step:true` + `params.mech` (pop/snap/swing), výbušniny `blast:true` + `radius`. `hits` = počet úderů (těžké díly 2).

### Všímavé vydry
Část vyder si pasti všimne (`config.json → notice`: šance 25 % + 10 % za level, max 85 %, dosah 3,5). Taková vydra se na 0,7 s zastaví ("Hej! To je past!"), nášlapné díly přeskočí a první úder vykryje (výbuch ale nevykryje).

### Svět podle levelu, pasti odkudkoli, pohled a křik
- `data/worlds.json`: každý level se odehrává jinde (zahrada, kuchyně, poušť, Arktida, Měsíc, džungle, sopka, pod vodou) – kulisy, barvy, světlo a `mods` (kutálení, klouzání, gravitace, oblouky, let, výbuchy), které mění chování všech pastí; díly se přebarvují podle prostředí.
- Pasti (kromě nášlapných) se pokládají kamkoli na hřiště a vždy se otočí k návnadě.
- Vydra se na hrozbu nejdřív podívá (zvedne hlavu / otočí se, `config.look`) a teprve potom se rozkřičí; zvuky se syntetizují v `js/audio.js` (tlačítko 🔊 je vypíná).

### Limit použití pastí
Každý druh pasti jde použít jen `config.uses.limit` (5) krát. Po pátém spuštění past zmizí a zamkne se; obnoví se, až hráč dosáhne levelu `renewLevels` (2) po tom, kdy se vyčerpala. Jednotlivé díly mohou mít vlastní `limit` / `renew` v `data/parts.json`. Počítadla se ukládají v prohlížeči.

## Zábavné pozadí a hlasy vyder

- Každý svět má v `data/worlds.json` místo startu (`spawn`): vydra vylézá z nory, trouby (kuchyň), cirkusového stanu (cirkus), iglú, rakety, pařezu, sopečné jeskyně nebo mušle, s oblíčkem světa (`fx`: prach, pára, konfety, sníh, bublinky).
- Kolem hřiště je publikum (`crowd`): vydry v kostýmech (klauni, kuchaři…) žonglují kužely/míčky/talíře, tančí, mávají nebo míchají. Jedna v každém světě (`farter`) občas prdne – zvuk, zelený obláček a hláška, ostatní reagují „Fuj!“.
- Všechno, co se objeví v bublince nad vydrou, se čte nahlas: `sfx.speak(text)` je přečte normálním českým hlasem prohlížeče (speechSynthesis); bez něj použije náhradní syntetické slabiky.
