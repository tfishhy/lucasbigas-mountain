# Data, licences and accuracy

## What is measured and what is not

| Part | Status |
|---|---|
| Terrain shape down to 30 m | Measured: Copernicus GLO-30 radar elevation |
| Granite towers | Reconstructed. The radar data is void or badly wrong on them. The outline is carved from the skylines of four photographs with solved camera positions. |
| West faces of the towers | Estimated: no calibrated photograph shows them |
| Relief finer than 30 m (cracks, ribs, ledges, moraine) | Generated, guided by measured slope and rock type |
| Snow, ice, forest, ground colour | Measured: Sentinel-2 at 10 m, three summer scenes, 2020 to 2022. Snow above or below that is the slider's model. |
| Single trees, shrubs, boulders | Generated inside the measured forest and moraine areas |
| Lake outlines and levels | Measured. Depths are generated, there is no survey behind them. |
| Crevasses | Generated on measured glacier areas |
| Sun and moon | Sun position is computed for latitude and date (27 January). The moon path is artistic. |

In the app, Data > "Tint the terrain by source" shows the first three rows on the mountain.

## Accuracy

Difference between the model's skyline and the photographed skyline: median 5 to 15 m, 90 % within 29 to 97 m, depending on the photograph.
These are the same photographs the towers were carved from, so this is a fit, not an independent check, and it was measured before fine detail was added.
Peak labels are moved to the nearest local summit within 360 m. Some lower peaks stand below their published height in the elevation model
(Cerro Solo 1943 m against 2121 m, Cerro Eléctrico 2073 m against 2257 m).

## Sources

| Source | Licence and credit |
|---|---|
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved |
| [Sentinel-2 L2A](https://registry.opendata.aws/sentinel-2-l2a-cogs/) | Contains modified Copernicus Sentinel data 2020-2022 |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | © OpenStreetMap contributors, ODbL |
| Surface textures | CC0, see [public/textures/CREDITS.md](../public/textures/CREDITS.md) |
| Typeface | Mona Sans by GitHub, modified, SIL Open Font License 1.1, see public/fonts |

## Photographs

None of these is shown in the app. The loading-screen line is traced from number 14.

| | Photograph | Author | Licence | Use |
|---|---|---|---|---|
| 0 | [Cerro Torre (5457586054)](https://commons.wikimedia.org/wiki/File:Cerro_Torre_%285457586054%29.jpg) | Alex Proimos from Sydney, Australia | CC BY 2.0 | visual comparison |
| 1 | [Cerro Torre (Patagonia, ARG-CHL)](https://commons.wikimedia.org/wiki/File:Cerro_Torre_%28Patagonia,_ARG-CHL%29.jpg) | Alex Proimos from Sydney, Australia | CC BY 2.0 | shape of the towers |
| 2 | [Cerro Torre 3,102m Lago Viedma Argentina - panoramio](https://commons.wikimedia.org/wiki/File:Cerro_Torre_3,102m_Lago_Viedma_Argentina_-_panoramio.jpg) | Hiroki Ogawa | CC BY 3.0 | visual comparison |
| 3 | [Cerro Torre group - summits names](https://commons.wikimedia.org/wiki/File:Cerro_Torre_group_-_summits_names.png) | Gagea | CC BY-SA 3.0 | visual comparison |
| 4 | [Cerros Torre, Egger e Standhart - panoramio](https://commons.wikimedia.org/wiki/File:Cerros_Torre,_Egger_e_Standhart_-_panoramio.jpg) | Elvis Boaventura | CC BY 3.0 | visual comparison |
| 5 | [Fitz Roy and Cerro Torre (7098772081)](https://commons.wikimedia.org/wiki/File:Fitz_Roy_and_Cerro_Torre_%287098772081%29.jpg) | Christoph Strässler from Oberdorf BL, Schweiz | CC BY-SA 2.0 | visual comparison |
| 6 | [Fitz Roy and Cerro Torre (7098772157)](https://commons.wikimedia.org/wiki/File:Fitz_Roy_and_Cerro_Torre_%287098772157%29.jpg) | Christoph Strässler from Oberdorf BL, Schweiz | CC BY-SA 2.0 | shape of the towers |
| 7 | [ISS056-E-96704 - View of Argentina - Cerro Huemul - Fitz Roy massif - ](https://commons.wikimedia.org/wiki/File:ISS056-E-96704_-_View_of_Argentina_-_Cerro_Huemul_-_Fitz_Roy_massif_-_Cerro_Solo_-_Cerro_Grande_-_Cerro_Torre_-_Monte_Fitz_Roy_-_El_Chalt%C3%A9n_valley_-_Cerro_Faldeo_%28cropped%29.jpg) | Earth Science and Remote Sensing Unit, NASA Johnson Space Center | Public domain | visual comparison |
| 8 | [Argentina 2015-11-20 (24410325799)](https://commons.wikimedia.org/wiki/File:Argentina_2015-11-20_%2824410325799%29.jpg) | Guillaume Baviere from Uppsala, Sweden | CC BY-SA 2.0 | visual comparison |
| 9 | [Fitz Roy massif 2015 1](https://commons.wikimedia.org/wiki/File:Fitz_Roy_massif_2015_1.JPG) | Fredlyfish4 | CC BY-SA 4.0 | visual comparison |
| 10 | [Fitz Roy massif 2015 2](https://commons.wikimedia.org/wiki/File:Fitz_Roy_massif_2015_2.JPG) | Fredlyfish4 | CC BY-SA 4.0 | visual comparison |
| 11 | [Hike to Mount Fitz Roy (5463712009)](https://commons.wikimedia.org/wiki/File:Hike_to_Mount_Fitz_Roy_%285463712009%29.jpg) | Liam Quinn from Canada | CC BY-SA 2.0 | visual comparison |
| 12 | [ISS064-E-23415 - View of Argentina - Fitz Roy massiv - Laguna Sucia - ](https://commons.wikimedia.org/wiki/File:ISS064-E-23415_-_View_of_Argentina_-_Fitz_Roy_massiv_-_Laguna_Sucia_-_Lago_de_los_Tres_-_Cerro_Torre_-_Cerro_Grande_%28cropped%29.jpg) | Earth Science and Remote Sensing Unit, NASA Johnson Space Center | Public domain | visual comparison |
| 13 | [Laguna de los Tres color](https://commons.wikimedia.org/wiki/File:Laguna_de_los_Tres_color.jpg) | Almonroth | CC BY-SA 3.0 | visual comparison |
| 14 | [Los Glaciares - Fitz Roy 005](https://commons.wikimedia.org/wiki/File:Los_Glaciares_-_Fitz_Roy_005.jpg) | Gedankenstuecke | CC BY-SA 4.0 | shape of the towers |
| 15 | [View from Laguna de los Tres (6952701450)](https://commons.wikimedia.org/wiki/File:View_from_Laguna_de_los_Tres_%286952701450%29.jpg) | Christoph Strässler from Oberdorf BL, Schweiz | CC BY-SA 2.0 | visual comparison |
| 16 | [160 - Fitz Roy - Janvier 2010](https://commons.wikimedia.org/wiki/File:160_-_Fitz_Roy_-_Janvier_2010.jpg) | Martin St-Amant (S23678) | CC BY-SA 3.0 | shape of the towers |
| 17 | [165 - Fitz Roy - Janvier 2010 - 1 de 4](https://commons.wikimedia.org/wiki/File:165_-_Fitz_Roy_-_Janvier_2010_-_1_de_4.jpg) | Martin St-Amant (S23678) | CC BY-SA 3.0 | visual comparison |

`python pipeline/fetch.py --check` compares the servers with the local copies. Photographs 5, 6 and 15 now arrive with slightly different JPEG
compression than the copies used here, at the same size.
