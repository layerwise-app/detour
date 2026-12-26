<a href="https://layerwise.app"><img src="https://layerwise.app/powered-by.png" alt="Powered by Layerwise" width="174" height="28"></a>

# Detour

A trip planner a group fills in together: a map, 1 day on 1 strip, and an honest answer to "can we really do all that on Tuesday?"

- **The strip.** A day is drawn from morning (bottom) to night (top). Height is time. Drag a yellow stop and the road and the clock follow.
- **Too much.** A day that can't work folds over at the end, says what costs the most, and offers 2 changes. Plain rules, no AI.
- **1 star each.** Nobody can drop a starred place without its owner saying yes.
- **Today.** On the trip, the phone shows the next stop and when to leave, with or without a connection.

The landing page is a finished sample trip. A trip needs no account and stays in the browser; an account saves and shares it.

## Commands

```bash
pnpm install
pnpm db:migrate    # apply migrations to the local database
pnpm dev
pnpm test          # rules, roles, privacy, offline, import
pnpm lint
pnpm check-types
pnpm build
```

After a change to `src/db/schema.ts`, run `pnpm db:generate --name <what_changed>` and then `pnpm db:migrate`. Never edit `drizzle/` by hand.

## Make it yours

Everything you are likely to change is in [`src/config.ts`](src/config.ts): the name, inks, type, limits, meal hours, travel speeds, map and place sources, which sample trips are listed, and `parts`, which switches the map, place search, bookings, packing, money, photos, calendar file, and print version on or off.

- Keep text colors at 4.5:1 contrast or better on `paper`.
- New fonts are imported in `src/styles/design-system.css` and named in `config.fonts`.
- Before you publish your own copy, change `places.appName`. The place search asks for an app name of its own.
- The logo is `public/logo.svg`. The same drawing is in `Mark` in `src/components/site/Frame.tsx`.

| Where | What |
| --- | --- |
| `src/lib/trip/` | The rules: clock times, order of a day, too much, money, map links, trip files, what readers may see |
| `src/lib/ribbon.ts`, `src/components/ribbon/` | The strip |
| `src/server/` | Everything that touches the database. Each function checks the role itself |
| `src/client/` | Trips kept in the browser, waiting edits, offline pages |
| `src/components/app/` | The planner's pages |
| `samples/` | The 3 sample trips |

## Sample trips

Each file in `samples/` is 1 trip as plain JSON. `config.samples` lists them; the first is the landing page. The people, places to stay, and restaurants are made up, and each trip says so once, in `finePrint`. Streets, stations, and sights are real.

### Replace a day

1. Open the file, such as `samples/portugal.json`, and find the day by its `"date"`.
2. Change `title`, `note`, `starts`, and the list of `stops`. Stops are in the order you visit them. Only `name` and `at` are required:

   ```json
   {
     "date": "2026-05-14",
     "title": "A slower Thursday",
     "starts": "9:30 AM",
     "stops": [
       { "name": "Miradouro da Graça", "at": [38.7164, -9.1316], "minutes": 45, "by": "nell", "yes": ["nell", "dara"], "note": "Go before the buses." },
       { "name": "Almoço Lento", "kind": "food", "at": [38.7139, -9.1301], "minutes": 75, "meal": "lunch" }
     ]
   }
   ```

3. Clock times are worked out for you, so don't write them down unless something is `fixed`.
4. A traveler has 1 star in the whole trip. If you remove a starred place, put that person's star on another one.
5. If `ideas` has plans dropped from that day (`"from": "2026-05-14"`), keep or remove them.
6. If a name is too long for the small strips (2 lines of 11 characters), add a `short` one by hand, such as `"short": "Giraldo Square"`.
7. Run `pnpm test`. It fails when a day can't be done, a meal is off its hours, a traveler's ID is misspelled, or a name is too long for the small strips, and says where.

The day changes on the trip's page, in its small strip at the top, on the map of the whole way, and in the copy people get from "Keep it as my trip", which appears once they move something. The copy also gets the packing list, the expenses, and the bookings, which the page itself never contains.

### Trip files

The same format is used by "Download .json" and "Or open a trip file" in the app.

| Field | Meaning |
| --- | --- |
| `detour` | Always `1` |
| `name`, `summary`, `about` | `about` is only for people who read the file |
| `finePrint` | 1 small line under the trip, such as what in it is made up |
| `today` | The moment Today shows on the sample's page, and in a copy once the trip is over: `["2026-05-11", "11:30 AM"]` |
| `timeZone`, `currency`, `rates` | Defaults for the trip. Currencies are ISO 4217 codes in use today (`src/lib/trip/currency.ts`). `rates` are typed by hand: `{ "EUR": "1.17" }` |
| `getAroundBy`, `pace` | `transit`, `car`, `train`, `bike`…; `pace` 1 is normal, 0.7 suits a 5-year-old |
| `travelers` | `id`, `name`, `role` (`planner` or `traveler`), `about` |
| `days` | `date`, `title`, `note`, `starts`, `ends` (`"1:00 AM +1"` is after midnight), `stops` |
| `rides` | Booked rides: `id`, `name`, `mode`, `from`, `departs`, `to`, `arrives`, `fromZone`, `toZone`, `booking`, `note` |
| `stays` | `name`, `address`, `at`, `checkIn`, `checkOut`, `booking`, `note` |
| `ideas` | Like a stop. `dropped: { from, by, why }` marks a plan that did not make it |
| `expenses` | `title`, `amount` (text, such as `"24.50"`), `currency`, `date`, `paidBy`, `for` (everyone if left out) |
| `packing` | `item`, `who`, `done` |

A stop can also have:

| Field | Meaning |
| --- | --- |
| `short` | A name for the small strips, when the full one is too long for 2 lines. Without it, a long name ends in "…" |
| `kind` | `sight`, `outdoors`, `food`, `shop`, `station`, `stay`, `other` |
| `minutes` | How long you stay. 60 if left out |
| `fixed` | A time that can't move, such as `"11:30 AM"` |
| `opens`, `closes`, `meal` | `meal` is `breakfast`, `lunch`, or `dinner` |
| `how`, `travelMinutes`, `ride` | The way there. `ride` is the `id` of a booked ride |
| `by`, `yes`, `no`, `star` | IDs of travelers |
| `note`, `privateNote`, `address` | `"privateNote": true` hides the note from readers |
| `timeZone` | If it differs from the trip's |
| `photo` | `file` (see below), `alt`, `caption`, `credit`, `width`, `height`, `focus` (`"50% 20%"` keeps the top) |
| `beside` | Things drawn next to the road: `kind` (`river`, `water`, `hills`, `woods`, `town`, `ice`), `name`, `at` |

A photo named `my-place` needs 3 files in `public/photos/`: `my-place-480.webp`, `my-place-960.webp`, and `my-place-1600.webp`. Only use a photo that really shows the place, and add it to the list at the end of this file.

## Who can see what

| | Planner | Traveler | Reader link |
| --- | --- | --- | --- |
| Days, bookings, people, trip settings | Change | See | Days only |
| Places | Change | Add, vote, star, move, edit | See |
| Expenses | Change all | Add, change their own | Never |
| Addresses of stays, booking numbers, private notes, packing | See | See | Never |

The server removes private fields before anything is sent, so they are not in the page source either. Trip pages under `/t/` are drawn in the browser and carry no trip data in their HTML. Invitations work once and expire after 14 days. Reader links have a 128-bit random token, can be turned off, and are kept out of search engines. A person who is taken off a trip loses access with their next request.

When 2 people change the same thing about the same stop, the change that was saved first stands. The other person is told and can use theirs instead. Changes to different things never undo each other.

## Email

The app sends 3 emails: the code that confirms an address, the code for a new password, and an invitation. At most 60 go out in a day, counted in the database (`limits.emailsPerDay`). Your Layerwise plan has daily limits of its own, and the lower one counts. Everything is saved and shown on the page even when an email fails, and an invitation always comes with a link to copy. In the local preview no email is really sent; look under Email → Local.

There are no scheduled tasks. Old data is cleared when someone uses the app.

## Map, places, and times

- **Map:** [OpenFreeMap](https://openfreemap.org) vector tiles with [OpenStreetMap](https://www.openstreetmap.org/copyright) data in the [OpenMapTiles](https://www.openmaptiles.org/) schema, drawn in this project's own style (`src/lib/map-style.ts`). No key. Any source with the same schema works in `config.map.tiles`. Keep the credit on the map.
- **Places:** [Nominatim](https://operations.osmfoundation.org/policies/nominatim/), asked by the server only when someone presses Search, at most 1 request a second in total, with stored results. For a busy site, run your own or use another service.
- **Travel times** are estimates from distance and the way of travel. They are marked "about", can be typed over, and never come from a timetable. Opening hours are typed by people.

## Fonts

Served from this project, both under the [SIL Open Font License 1.1](https://openfontlicense.org):

- **Archivo Variable** by Omnibus-Type, from `@fontsource-variable/archivo`
- **Gloock** by Duarte Pinto, from `@fontsource/gloock`

## Photos

All from Wikimedia Commons, cropped and resized to WebP. Photos under CC BY-SA stay under that license, and so do the resized copies here. [Public domain](https://creativecommons.org/publicdomain/mark/1.0/), [CC0](https://creativecommons.org/publicdomain/zero/1.0/), [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

| File | Shows | Source | Author | License |
| --- | --- | --- | --- | --- |
| `is-diamond` | Diamond Beach | [2022-05-27 12-53-11 Island - Fagurhólsmýri 68.0.jpg](https://commons.wikimedia.org/wiki/File:2022-05-27_12-53-11_Island_-_Fagurh%C3%B3lsm%C3%BDri_68.0.jpg) | Hansueli Krapf | CC BY-SA 4.0 |
| `is-fjadrar` | Fjaðrárgljúfur | [Fjaðrárgljúfur01(js).jpg](https://commons.wikimedia.org/wiki/File:Fja%C3%B0r%C3%A1rglj%C3%BAfur01%28js%29.jpg) | Jerzy Strzelecki | CC BY-SA 3.0 |
| `is-gullfoss` | Gullfoss | [Gullfoss, Suðurland, Islandia, 2014-08-16, DD 123.JPG](https://commons.wikimedia.org/wiki/File:Gullfoss,_Su%C3%B0urland,_Islandia,_2014-08-16,_DD_123.JPG) | Diego Delso | CC BY-SA 4.0 |
| `is-hallgrims` | Hallgrímskirkja | [Hallgrimskirkja, Reykjavík, Iceland (Unsplash).jpg](https://commons.wikimedia.org/wiki/File:Hallgrimskirkja,_Reykjav%C3%ADk,_Iceland_%28Unsplash%29.jpg) | Ferdinand Stöhr fellowferdi | CC0 |
| `is-jokulsarlon` | Jökulsárlón | [2022-05-27 17-19-07 Island - Fagurhólsmýri 77.2.jpg](https://commons.wikimedia.org/wiki/File:2022-05-27_17-19-07_Island_-_Fagurh%C3%B3lsm%C3%BDri_77.2.jpg) | Hansueli Krapf | CC BY-SA 4.0 |
| `is-puffin` | Dyrhólaey | [115 bis 12o Meter hoch ist die Klippe Cap Dyrho´laey. 03.jpg](https://commons.wikimedia.org/wiki/File:115_bis_12o_Meter_hoch_ist_die_Klippe_Cap_Dyrho%C2%B4laey._03.jpg) | Holger Uwe Schmitt | CC BY-SA 4.0 |
| `is-reynisfjara` | Reynisfjara | [Reynisdrangar (45006958281).jpg](https://commons.wikimedia.org/wiki/File:Reynisdrangar_%2845006958281%29.jpg) | Bernd Thaller from Graz, Austria | CC BY 2.0 |
| `is-seljalands` | Seljalandsfoss | [+60 Meter hoch ist der Wasservorhang des Seljalandsfoss. 19.jpg](https://commons.wikimedia.org/wiki/File:%2B60_Meter_hoch_ist_der_Wasservorhang_des_Seljalandsfoss._19.jpg) | Holger Uwe Schmitt | CC BY-SA 4.0 |
| `is-skoga` | Skógafoss | [Skogafoss (9531749614).jpg](https://commons.wikimedia.org/wiki/File:Skogafoss_%289531749614%29.jpg) | fry_theonly | CC BY-SA 2.0 |
| `is-strokkur` | Strokkur | [Strokkur, Área geotérmica de Geysir, Suðurland, Islandia, 2014-08-16, DD 087.JPG](https://commons.wikimedia.org/wiki/File:Strokkur,_%C3%81rea_geot%C3%A9rmica_de_Geysir,_Su%C3%B0urland,_Islandia,_2014-08-16,_DD_087.JPG) | Diego Delso | CC BY-SA 4.0 |
| `is-svartifoss` | Svartifoss | [Black Waterfall - panoramio.jpg](https://commons.wikimedia.org/wiki/File:Black_Waterfall_-_panoramio.jpg) | AwOiSoAk KaOsIoWa | CC BY-SA 3.0 |
| `is-thingvellir` | Öxarárfoss, Þingvellir | [2014-09-15 13-06-06 Iceland - Laugarvatni Laugarvatn.jpg](https://commons.wikimedia.org/wiki/File:2014-09-15_13-06-06_Iceland_-_Laugarvatni_Laugarvatn.jpg) | Hansueli Krapf This file was uploaded with Commonist.  | CC BY-SA 3.0 |
| `is-vik` | Vík í Mýrdal | [+Vik ist der südlichste Ort Islands. 03.jpg](https://commons.wikimedia.org/wiki/File:%2BVik_ist_der_s%C3%BCdlichste_Ort_Islands._03.jpg) | Holger Uwe Schmitt | CC BY-SA 4.0 |
| `jacaranda` | Chapultepec | [Vista de la Ciudad de México desde el Castillo - panoramio.jpg](https://commons.wikimedia.org/wiki/File:Vista_de_la_Ciudad_de_M%C3%A9xico_desde_el_Castillo_-_panoramio.jpg) | jc_castaneda | CC BY-SA 3.0 |
| `mx-angel` | Ángel de la Independencia | [Angel de la Independencia, Ciudad de México (15433500746).jpg](https://commons.wikimedia.org/wiki/File:Angel_de_la_Independencia,_Ciudad_de_M%C3%A9xico_%2815433500746%29.jpg) | iivangm | CC BY 2.0 |
| `mx-azul` | Casa Azul, Coyoacán | [El Museo de Frida Khalo (6086560243).jpg](https://commons.wikimedia.org/wiki/File:El_Museo_de_Frida_Khalo_%286086560243%29.jpg) | katiebordner | CC BY 2.0 |
| `mx-bellas` | Palacio de Bellas Artes | [Mexico City 2015 013.jpg](https://commons.wikimedia.org/wiki/File:Mexico_City_2015_013.jpg) | Photograph by Mike Peel (www.mikepeel.net). | CC BY-SA 4.0 |
| `mx-castillo` | Chapultepec Castle | [Vista aérea del Castillo de Chapultepec 7.jpg](https://commons.wikimedia.org/wiki/File:Vista_a%C3%A9rea_del_Castillo_de_Chapultepec_7.jpg) | Own work | CC BY-SA 4.0 |
| `mx-catedral` | Metropolitan Cathedral | [Catedral Metropolitana de la Ciudad de México 1.jpg](https://commons.wikimedia.org/wiki/File:Catedral_Metropolitana_de_la_Ciudad_de_M%C3%A9xico_1.jpg) | ProtoplasmaKid | CC BY-SA 4.0 |
| `mx-coyoacan` | Coyoacán | [Fuente de los Coyotes (49571521677).jpg](https://commons.wikimedia.org/wiki/File:Fuente_de_los_Coyotes_%2849571521677%29.jpg) | Nan Palmero from San Antonio, TX, USA | CC BY 2.0 |
| `mx-revolucion` | Monumento a la Revolución | [Monumento a la revolución2017.jpg](https://commons.wikimedia.org/wiki/File:Monumento_a_la_revoluci%C3%B3n2017.jpg) | Carlos Valenzuela | CC BY-SA 4.0 |
| `mx-templo` | Templo Mayor | [Templo Mayor 2015 015.jpg](https://commons.wikimedia.org/wiki/File:Templo_Mayor_2015_015.jpg) | Mike Peel (www.mikepeel.net) | CC BY-SA 4.0 |
| `mx-unam` | Central Library, UNAM | [MX MM CIUDAD UNIVERSITARIA - 50869245857 06.jpg](https://commons.wikimedia.org/wiki/File:MX_MM_CIUDAD_UNIVERSITARIA_-_50869245857_06.jpg) | Secretaría de Cultura CDMX | CC BY 2.0 |
| `mx-vasconcelos` | Biblioteca Vasconcelos | [Biblioteca Vasconcelos, Ciudad de México, México, 2015-07-20, DD 16-18 HDR.JPG](https://commons.wikimedia.org/wiki/File:Biblioteca_Vasconcelos,_Ciudad_de_M%C3%A9xico,_M%C3%A9xico,_2015-07-20,_DD_16-18_HDR.JPG) | Diego Delso | CC BY-SA 4.0 |
| `mx-xochimilco` | Xochimilco | [Trajineras en el embarcadero nuevo de Nativitas.jpg](https://commons.wikimedia.org/wiki/File:Trajineras_en_el_embarcadero_nuevo_de_Nativitas.jpg) | ProtoplasmaKid | CC BY-SA 4.0 |
| `pt-alfama` | Alfama, Lisbon | [Lissabon - Santa Luzia - Alfama - 3.jpg](https://commons.wikimedia.org/wiki/File:Lissabon_-_Santa_Luzia_-_Alfama_-_3.jpg) | Ingo Mehling | CC BY-SA 4.0 |
| `pt-almas` | Capela das Almas | [Capilla de las Almas, Oporto, Portugal, 2012-05-09, DD 03.JPG](https://commons.wikimedia.org/wiki/File:Capilla_de_las_Almas,_Oporto,_Portugal,_2012-05-09,_DD_03.JPG) | Diego Delso | CC BY-SA 3.0 |
| `pt-almendres` | Almendres Cromlech | [Cromeleque dos Almendres - Southwest.jpg](https://commons.wikimedia.org/wiki/File:Cromeleque_dos_Almendres_-_Southwest.jpg) | Ingo Mehling | CC BY-SA 4.0 |
| `pt-belem` | Belém Tower | [Lisbon Torre de Belém BW 2018-10-03 16-35-39.jpg](https://commons.wikimedia.org/wiki/File:Lisbon_Torre_de_Bel%C3%A9m_BW_2018-10-03_16-35-39.jpg) | Berthold Werner | CC BY-SA 4.0 |
| `pt-coimbra` | University of Coimbra | [Coimbra BW 2018-10-06 10-11-56.jpg](https://commons.wikimedia.org/wiki/File:Coimbra_BW_2018-10-06_10-11-56.jpg) | Berthold Werner | CC BY-SA 3.0 |
| `pt-coimbra-se` | Sé Velha, Coimbra | [Coimbra BW 2018-10-06 11-31-56.jpg](https://commons.wikimedia.org/wiki/File:Coimbra_BW_2018-10-06_11-31-56.jpg) | Berthold Werner | CC BY-SA 3.0 |
| `pt-dom-luis` | Dom Luís I Bridge | [Puente Don Luis I, Oporto, Portugal, 2012-05-09, DD 13.JPG](https://commons.wikimedia.org/wiki/File:Puente_Don_Luis_I,_Oporto,_Portugal,_2012-05-09,_DD_13.JPG) | Diego Delso | CC BY-SA 3.0 |
| `pt-evora` | Roman Temple, Évora | [Évora 2014 (20).JPG](https://commons.wikimedia.org/wiki/File:%C3%89vora_2014_%2820%29.JPG) | Benoît Prieur | CC0 |
| `pt-foz` | Felgueiras Lighthouse | [Felgueiras lighthouse (27446544456).jpg](https://commons.wikimedia.org/wiki/File:Felgueiras_lighthouse_%2827446544456%29.jpg) | Arjen Rienks | CC BY-SA 2.0 |
| `pt-gaia` | Cais de Gaia | [Cais da Ribeira, Oporto, Portugal, 2012-05-09, DD 14.JPG](https://commons.wikimedia.org/wiki/File:Cais_da_Ribeira,_Oporto,_Portugal,_2012-05-09,_DD_14.JPG) | Diego Delso | CC BY-SA 3.0 |
| `pt-jeronimos` | Jerónimos Monastery | [Cloister of the Jerónimos Monastery in Belém, Lisbon, 20250604 1304 9160.jpg](https://commons.wikimedia.org/wiki/File:Cloister_of_the_Jer%C3%B3nimos_Monastery_in_Bel%C3%A9m,_Lisbon,_20250604_1304_9160.jpg) | Jakub Hałun | CC BY 4.0 |
| `pt-monsaraz` | Monsaraz | [Castelo de Monsaraz - Portugal (50082061493).jpg](https://commons.wikimedia.org/wiki/File:Castelo_de_Monsaraz_-_Portugal_%2850082061493%29.jpg) | Vitor Oliveira from Torres Vedras, PORTUGAL | CC BY-SA 2.0 |
| `pt-pena` | Pena Palace, Sintra | [Exterior, Palace of Pena, Sintra, Portugal 02.jpg](https://commons.wikimedia.org/wiki/File:Exterior,_Palace_of_Pena,_Sintra,_Portugal_02.jpg) | Londonjackbooks | CC0 |
| `pt-pinhao` | Pinhão from the terraces | [Portugal Vallée du Douro (8121915978).jpg](https://commons.wikimedia.org/wiki/File:Portugal_Vall%C3%A9e_du_Douro_%288121915978%29.jpg) | peuplier from Switzerland Suisse romande | CC BY 2.0 |
| `pt-pinhao-station` | Pinhão station | [Douro Valley - Douro5827.jpg](https://commons.wikimedia.org/wiki/File:Douro_Valley_-_Douro5827.jpg) | lumoplank | CC0 |
| `pt-ribeira` | Cais da Ribeira | [Portugal, Porto, Cais da Ribeira (52593420137).jpg](https://commons.wikimedia.org/wiki/File:Portugal,_Porto,_Cais_da_Ribeira_%2852593420137%29.jpg) | Lark Ascending | Public domain |
| `pt-roca` | Cabo da Roca | [Cabo da Roca BW 2018-10-04 12-44-00.jpg](https://commons.wikimedia.org/wiki/File:Cabo_da_Roca_BW_2018-10-04_12-44-00.jpg) | Berthold Werner | CC BY-SA 4.0 |
| `pt-sao-bento` | São Bento station | [Sao Bento Railway Station, Oporto (49475533858).jpg](https://commons.wikimedia.org/wiki/File:Sao_Bento_Railway_Station,_Oporto_%2849475533858%29.jpg) | Ray in Manila | CC BY 2.0 |
| `puffin` | Puffin, Flatey | [Atlantic puffin (Fratercula arctica arctica) Flatey.jpg](https://commons.wikimedia.org/wiki/File:Atlantic_puffin_%28Fratercula_arctica_arctica%29_Flatey.jpg) | Charles J. Sharp | CC BY-SA 4.0 |
| `puffin-flight` | Puffin in flight, Flatey | [Atlantic puffin (Fratercula arctica arctica) in flight Flatey.jpg](https://commons.wikimedia.org/wiki/File:Atlantic_puffin_%28Fratercula_arctica_arctica%29_in_flight_Flatey.jpg) | Charles J. Sharp | CC BY-SA 4.0 |
| `puffins` | 3 puffins, Flatey | [Atlantic puffins (Fratercula arctica arctica) Flatey 2.jpg](https://commons.wikimedia.org/wiki/File:Atlantic_puffins_%28Fratercula_arctica_arctica%29_Flatey_2.jpg) | Charles J. Sharp | CC BY-SA 4.0 |
| `road` | Route 1, Iceland | [Ice, a lot of ice - Flickr - anieto2k.jpg](https://commons.wikimedia.org/wiki/File:Ice,_a_lot_of_ice_-_Flickr_-_anieto2k.jpg) | Andrés Nieto Porras from Palma de Mallorca, España | CC BY-SA 2.0 |
| `stream` | Vík í Mýrdal | [+Vik ist der südlichste Ort Islands. 08.jpg](https://commons.wikimedia.org/wiki/File:%2BVik_ist_der_s%C3%BCdlichste_Ort_Islands._08.jpg) | Holger Uwe Schmitt | CC BY-SA 4.0 |

`public/og-image.jpg` shows `pt-dom-luis` and is under the same license.
