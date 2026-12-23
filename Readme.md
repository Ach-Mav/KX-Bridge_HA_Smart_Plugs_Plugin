# KX-Bridge Home Assistant Smart Plugs Plugin 🔌🏠

A [KX-Bridge](https://gitea.it-drui.de/viewit/KX-Bridge-Release) plugin that brings your Home Assistant-managed smart plugs right into the Kobra X dashboard. Instead of a per-brand integration (Meross, Tuya, Shelly, Sonoff, Tasmota...), it talks to the **Home Assistant REST API** and exposes any `switch.*` / `light.*` entity as a live ON/OFF toggle — so anything HA can control, you can control from the bridge.

<img src="docs/dashboard-toggles.png" title="" alt="Dashboard toggle tiles" data-align="center" />

## ✨ Features

- **Brand-agnostic**: works with every device Home Assistant exposes — one integration to rule them all.
- **Live dashboard card**: clean toggle tiles with status dot (🟢 ON / ⚪ OFF), optimistic update on click, and automatic 4-second polling for out-of-band changes (HA automations, voice commands, physical buttons).
- **Full configuration UI** in Settings → Plugins: HA URL, long-lived access token, one-click device discovery, per-channel friendly labels.
- **Zero restarts**: settings are persisted to a plugin-local JSON file and re-read on every request — no "Save & Restart" dance.
- **OrcaSlicer-safe**: pure ES5 JavaScript, verified to run inside the embedded webview.
- **Human labels**: rename `switch.smart_switch_210105` to "ACE 2 Pro" once, see it everywhere.

## 📦 Installation

### Option A: Docker (Recommended)

If you are running KX-Bridge via Docker, you need a local `plugins` folder mounted into the container.

⚠️ **Important**: Mounting a local folder replaces the container's internal folder. To avoid losing the default bundled plugins (such as Spoolman or KXGauge), copy them to your local folder first.

**Step 1**: Create the local plugins directory and copy the bundled plugins:

```bash
cd /path/to/your/kx-bridge
mkdir -p ./plugins
docker cp kx-bridge:/app/plugins/. ./plugins/
```

**Step 2**: Add this plugin to your local plugins folder:

Clone or download this repository and copy the `ha_plugs` folder into `./plugins/`:

```
./kx-bridge/
├── docker-compose.yml
└── plugins/
    ├── _example_widget/   # copied from container (keep these!)
    ├── spoolman/          # copied from container (keep these!)
    └── ha_plugs/          # the new plugin
        ├── plugin.json
        ├── plugin.py
        └── widgets/
            └── ha_plugs/
                ├── widget.json
                ├── template.html
                └── script.js
```

**Step 3**: Mount the plugins folder in your `docker-compose.yml`:

```yaml
volumes:
  - ./config:/app/config
  - ./data:/app/data
  - ./plugins:/app/plugins   # <-- add this line
```

**Step 4**: Restart the container:

```bash
docker compose down
docker compose up -d
```

> 💡 **Tip**: When updating KX-Bridge to a new release, sync the bundled plugins the same way you do for the [UPS Bed Ramp plugin](https://github.com/Ach-Mav/Kobra_X_bed_ramper_-_KX_bridge_Plugin) — your `ha_plugs` folder is never touched.

### Option B: Direct Binary (Windows / Linux)

1. Find the folder where your KX-Bridge executable (`kobrax_moonraker_bridge.exe` or `.py`) lives.
2. Create a `plugins` folder right beside it (if it doesn't exist yet).
3. Copy the `ha_plugs` folder inside `plugins/` (same structure as Option A).
4. Restart KX-Bridge.

## 🚀 Usage

**Step 1 — Create a Home Assistant token.** In Home Assistant: click your user name (bottom left) → **Security** → **Long-lived access tokens** → *Create*. Copy the token (shown only once).

**Step 2 — Connect the plugin.** In KX-Bridge: **Settings → Plugins → HA Smart Plugs**. Enter your HA URL (e.g. `http://192.168.1.100:8123`) and the token, then click **Save and connect**. The status line should turn green: `connected (N devices)`.

<img src="docs/config-modal.png" title="" alt="Configuration modal" data-align="center" />

**Step 3 — Define channels.** Click **+ Add channel**, pick a device from the dropdown (auto-populated from HA), and give it a friendly label (e.g. "ACE 2 Pro", "Prolunga"). Repeat per device, then click **Save channels**.

**Step 4 — Show it on the dashboard.** Tick **Show on dashboard** on the plugin card, close the dialog. The dashboard now shows one toggle tile per channel.

**Step 5 — Control.** Click a tile to flip the plug/light. The tile updates instantly (optimistic UI) and re-syncs with HA within a second; external changes (automations, voice, physical buttons) are picked up by the 4-second poll.

> 💡 **When to refresh**: adding/removing channels or changing the HA URL/token takes effect **automatically** — the dashboard re-syncs within a few seconds via the live poll, no reload needed. A **page refresh (F5)** is only required when you **toggle the "Show on dashboard" checkbox** on or off: the card list is rebuilt when the dashboard loads.ation

| Setting                     | Description                                                                                              |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Home Assistant URL**      | Base URL of your HA instance, reachable **from the bridge/container** (LAN IP, not `127.0.0.1`).         |
| **Long-Lived Access Token** | HA token used for the REST API. Leave the field empty to keep the current token.                         |
| **Channels**                | Ordered list of entities shown as dashboard toggles. Only `switch.*` and `light.*` entities are offered. |

All values are stored in `ha_plugs_config.json` inside the plugin folder — no bridge restart is ever required after the first load.

## ⚠️ Important Notes

- ****Refreshing the dashboard**: channel and connection changes are picked up automatically by the live poll — no reload needed. Only toggling **"Show on dashboard"** on/off requires a **page refresh (F5)** for the card to appear or disappear. This is KX-Bridge runtime behavior, not a plugin bug.
- **Network reachability**: when the bridge runs in Docker, Home Assistant must be reachable *from inside the container*. Use the LAN IP of the HA host (`http://192.168.1.x:8123`), never `localhost`/`127.0.0.1`.
- **Dashboard visibility is per-browser**: the "Show on dashboard" checkbox lives in the browser's `localStorage`. If you use both OrcaSlicer's embedded webview and a regular browser, tick it once in each.
- **Entity coverage**: only `switch.*` and `light.*` domains are listed for now (covers plugs, relays and dimmers). See *Future Ideas* below.
- **Token security**: the access token is stored in plain text in `ha_plugs_config.json`. Protect that file (it lives in your bind-mounted `./plugins/` folder) and revoke the token from HA if it leaks.

## 🤝 Contributing & Future Ideas

- Support more HA domains: `cover.*`, `climate.*`, `fan.*`.
- Power monitoring badges (read `sensor.*_power` entities on the same device).
- HA scene / automation triggers as one-shot dashboard buttons.
- Group tiles by room using HA `attributes.area_id`.

Pull requests welcome!

## 📄 License

GPL-3.0

## 🙏 Credits & Acknowledgements

A huge thanks to **viewit** for creating the incredible [KX-Bridge](https://gitea.it-drui.de/viewit/KX-Bridge-Release) and its robust Plugin API v2 — this plugin wouldn't exist without it.
Inspired by the desire to control the printer's peripherals (filament dryers, UPS outlets, lamps) from the same screen that runs the print.
