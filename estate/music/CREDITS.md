# Estate music

All three recordings ship inside Quickplay and play offline. Settings & weather includes a music volume slider and the credits below.

| Scene | Recording and creator | Permission | Game edit |
|---|---|---|---|
| Menus, Bud Club and scorecard | [Catchy Swing](https://opengameart.org/content/catchy-swing) by Doge | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | Full 60-second stereo loop, gain matched, de-clicked and encoded to MP3 |
| Tee and fairway | [Buy Something!](https://opengameart.org/content/shop-theme) by Cleyton Kauffman, from the release *Shop Theme* | [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) | Full 88-second stereo loop rotated to start on bar five, gain matched, de-clicked and encoded to MP3 |
| Putting green | [Sneaky Snitch](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100772) by Kevin MacLeod (incompetech.com), ISRC USUAN1100772 | [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/) | Sixteen-bar stereo excerpt beginning near 0:33, with a 45 ms overlap at the loop join, gain matching and MP3 encoding |

The authors marked the first two recordings CC0 on their respective upload pages. MacLeod supplies the attribution and license on his track page. Preserve his attribution, license link and notice of edits when redistributing the green music.

To regenerate the three assets, run `python estate/music/prepare.py` from the project directory with NumPy and ffmpeg installed. The script downloads the credited original recordings from the artists’ pages. Its optional `--cache DIRECTORY` stores them for subsequent builds. The game itself has no music service or network dependency.
