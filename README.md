<img src="docs/logo.svg" alt="Qrca logo: an orca with a QR corner marker for an eye" width="96">

# Qrca

A QR code studio inside [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer). Design a QR code plaque or sign in its own tab, press **Add to plate**, and print it. The base, the dots and the corner markers arrive as separate parts, so each one can have its own filament.

![The Qrca tab in OrcaSlicer, with a labeled plaque and an orca logo](docs/studio.png)

## What it does

- **Makes codes for ten things:** websites, payments, Wi-Fi, contact cards, text, email, phone calls, text messages, locations and events.
- **Styles the code:** 11 dot shapes, 5 corner frames and 7 corner centers, in any mix.
- **Adds a logo:** the Qrca orca or your own picture, raised in one color.
- **Frames it:** a label or outline with your words, or a full sign with an icon, a title and up to three lines of details.
- **Uses the filaments you have loaded:** pick them per part, or let **Match my filaments** choose.
- **Works with one nozzle too:** choose **One nozzle, swap by hand**, and it tells you where to add the pause.
- **Checks that the design scans** as you change it. Still scan the finished print before you put it up.
- **Saves copies** as PNG, SVG, STL or 3MF to your Downloads folder.

Your design is still there when you reopen OrcaSlicer.

## Install

You need OrcaSlicer 2.5.0 or later on macOS, Linux or Windows.

**Windows support is new and hasn't been tried on a Windows PC yet.** If you try it, please [open an issue](https://github.com/bmelton/qrca/issues) and say how it went.

1. Download [`qrca.py`](qrca.py).
2. In OrcaSlicer, open **Plugins**. It's in the **File** menu on a Mac. On Linux and Windows, it's in the menu beside **File**.
3. Open the menu beside the install button, choose **Install local plugin**, and pick `qrca.py`.
4. Turn Qrca on and allow the permissions it asks for. The **Qrca** tab appears at the top. If it doesn't, restart OrcaSlicer.

## Print a plaque

1. In the **Qrca** tab, choose what the code opens and fill in the details.
2. Style it, and set the width, base thickness and raised height.
3. Check that it says **Scans**, then press **Add to plate**.
4. If the plate already has something on it, OrcaSlicer asks how to import. Keep **Import geometry only**. The plaque lands in the middle of the bed, so arrange the plate afterwards.
5. Slice and print.

![A Qrca plaque sliced for a Snapmaker U1](docs/sliced.png)

### Parts

Each of these is a separate part of one object in OrcaSlicer:

| Part | What it is |
| --- | --- |
| Base | The flat plate underneath |
| QR dots | Everything in the code except the three corner markers |
| Corner frames | The outer rings of the corner markers |
| Corner centers | The shapes inside those rings |
| Frame, Frame text, Logo | Only there when your design uses them |

## Permissions

| Permission | Why Qrca asks for it |
| --- | --- |
| Run one command | To ask OrcaSlicer to open the plaque you made (macOS and Linux only) |
| Network, `127.0.0.1` only | To hand the plaque over inside your computer |
| Threads | To keep OrcaSlicer responsive while it works |
| Your Downloads folder | To save copies there |

Qrca doesn't send your designs anywhere. OrcaSlicer 2.5 has no way for a plugin to add a model directly, so Qrca offers the plaque at a local address for a moment, and OrcaSlicer opens it from there.

Your last design, including anything you typed, such as a Wi-Fi password, is kept as plain text in OrcaSlicer's plugin data folder on your computer.

## Build it yourself

You need a current Node.js, npm and Python 3.12 or later.

```sh
npm ci
npm run build      # writes qrca.py and dist/qrca-<version>-any.py
npm run check      # builds 281 designs and checks every part is closed and overlaps nothing
npm run check:ui   # drives the page in Google Chrome
```

`src/` is the studio page, `plugin.py` is the OrcaSlicer side, and `pack.py` puts them together into `qrca.py`. The version number is in `VERSION`.

The file in `dist/` is the same plugin, named for publishing. To install by hand, use `qrca.py`: OrcaSlicer can't load a `.py` plugin whose file name has dots in it, like the ones in a version number. `any` means it's the same file for every system.

## Credits

Qrca includes other people's open source work, listed with licenses in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Qrca is an independent project and isn't affiliated with OrcaSlicer. QR Code is a registered trademark of DENSO WAVE INCORPORATED.

## License

Qrca is free software under the [GNU Affero General Public License, version 3](LICENSE). The bundled works listed above keep their own licenses.
