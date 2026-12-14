# Aircraft photos

Real photographs of each model on the ground, from Flickr via [Openverse](https://openverse.org), resized to 600 px
and saved as WebP. `src/lib/aircraft-photos.ts` uses them as the model's photo until the team uploads one, and
`pnpm db:seed` gives each demo aircraft one of them as its own uploaded photo. The registrations painted on them are
the photographed aircraft's, not the demo fleet's. They are licensed CC BY-SA 2.0: credit the photographer and keep
the licence if you adapt them.

| File            | Shows                                      | Photographer                               | Source                                                 |
| --------------- | ------------------------------------------ | ------------------------------------------ | ------------------------------------------------------ |
| pc12.webp       | Pilatus PC-12, M-OLTT (C-GJTA in the demo) | Aircaft @ Gloucestershire Airport By James | https://www.flickr.com/photos/95512093@N05/34337955590 |
| pc12-white.webp | Pilatus PC-12, Fly Navy Day 2016 (C-FJTB)  | Airwolfhound                               | https://www.flickr.com/photos/24874528@N04/26947251313 |
| cj4.webp        | Cessna Citation CJ4, N69ME (C-GJTC)        | Aircaft @ Gloucestershire Airport By James | https://www.flickr.com/photos/95512093@N05/52305921463 |
| king-air.webp   | Beechcraft King Air 350, M-LLMW (C-GUVR)   | Aircaft @ Gloucestershire Airport By James | https://www.flickr.com/photos/95512093@N05/51522126277 |
| challenger.webp | Bombardier Challenger 350, CS-CHB (C-FUNV) | Aircaft @ Gloucestershire Airport By James | https://www.flickr.com/photos/95512093@N05/35308845252 |

`global.webp` and `learjet.webp` are older placeholder images for models not in the demo fleet.
