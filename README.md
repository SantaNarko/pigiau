# 🛒 Pigiau

**Find out which grocery store is cheapest for your shopping list.** Pigiau ("cheaper" in Lithuanian) compares your basket across Lithuanian supermarkets — Lidl, Maxima, Rimi, Iki, Norfa and more — and tells you where it costs least.

<p align="center"><img src="assets/icon.png" width="120" alt="Pigiau icon"></p>

## Download

Get the latest version from **[Releases](../../releases/latest)**:

| Device | File |
|---|---|
| Windows 10 / 11 (installer) | `Pigiau-Setup-x.y.z.exe` |
| Windows (portable, no install) | `Pigiau-x.y.z-portable.exe` |
| Mac with Apple chip (M1–M4) | `Pigiau-x.y.z-mac-arm64.dmg` |
| Mac with Intel chip | `Pigiau-x.y.z-mac-x64.dmg` |
| Android | [Pigiau.apk](../../releases/latest/download/Pigiau.apk) |
| iPhone (sideload with AltStore or Sideloadly) | [Pigiau.ipa](../../releases/latest/download/Pigiau.ipa) |
| Any computer or phone (open in a browser) | [Pigiau.html](../../releases/latest/download/Pigiau.html) |

The app is in **English**, or in **Lithuanian** if your device language is Lithuanian. You can switch in ⚙︎ Settings.

## How to use

1. Tap **+** next to the products you need — they go into your basket.
2. The top card shows the **cheapest store for your whole basket** and how much you save compared with the most expensive one.
3. If it is worth it, Pigiau also shows how much you save by **buying each item where it is cheapest**.
4. Tap a product to **enter or fix its prices** for each store, rename it, change its category or add a photo.
5. 🏬 **Stores:** turn stores on or off, or add your own.

## New in 1.2 – automatic prices

- **Prices update by themselves.** Every hour a GitHub job asks Google Gemini, with Google Search, for today's prices at Lidl, Maxima (Barbora), Rimi, IKI, Norfa and Aibė. The app picks them up when it opens and then every hour.
- **Only prices with a source.** A price is kept only when it comes with a store page (or a page Google Search really found), it is a sensible amount for that product, and a very big jump is accepted only after it is seen twice in a row. Tap the small **auto** or **offer** label next to a price to open the page it came from.
- **Your own price always wins.** If you type a price yourself, the automatic one never replaces it. Clear the field to go back to automatic prices.
- **🔔 Tell me when it gets cheaper.** Turn it on for any product and Pigiau shows a message (and a notification, if you allow it) when its price drops.
- **Settings → Automatic prices** turns it on or off, shows when prices were last updated and has a *Check prices now* button.

Automatic prices are a help, not a promise: some stores (for example Lidl and Norfa) have no online shop, so their prices can be missing or a little out of date. Always check the shelf.

### Running it yourself (for a fork)

Add a free Gemini API key from Google AI Studio as the repository secret `GEMINI_API_KEY` (Settings → Secrets and variables → Actions). The **Prices** workflow (`.github/workflows/prices.yml`) then runs every hour and writes `prices.json` to the `data` branch. Without the key it does nothing.

## New in 1.1

- 🛍️ **Shopping mode**: your basket as a list for each store, tick items off as you put them in the cart.
- **Share the list** with family (or copy it) in one tap.
- **Price history**: when you change a price, Pigiau remembers the old one and shows ↑ / ↓ next to it.
- **Budget**: set how much you want to spend; the summary shows what is left or how much you are over.
- **Backup**: save all products and prices to a file and restore them on another device.

## Good to know

- **Prices are a guide.** Automatic prices come from the web and can be missing or late; the example prices that come with the app are only a guide. You can always type your own.
- Everything is saved **on your device only**. No account, no ads, no tracking.
- Light and dark theme.

## Build

The whole app is one file: `index.html`. Releases for every system are built by GitHub Actions ([`.github/workflows/release.yml`](.github/workflows/release.yml)).


## Windows installer

The Windows installer is made with [Nova Setup](https://github.com/Vakajank-cy/nova-setup). It needs no administrator rights, replaces an older Pigiau installation, and adds Pigiau to **Settings → Apps** with an uninstaller. If Windows SmartScreen warns you, choose **More info → Run anyway**. See the [code signing policy](CODE_SIGNING.md).

## License

[MIT](LICENSE) © 2026 Vakaris Jonas Jankauskas
