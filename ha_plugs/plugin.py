import os
import json
import aiohttp
from bridge_plugins import ServicePlugin


CONFIG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ha_plugs_config.json")
DEFAULT_CONFIG = {
    "ha_url": "",
    "ha_token": "",
    "channels": []   # [{"entity": "...", "label": "..."}]
}


class HaPlugsPlugin(ServicePlugin):
    name = "ha_plugs"

    def __init__(self, cfg, printer_id):
        self.cfg = cfg
        self.printer_id = printer_id

    # -- nessun campo dichiarato: tutta la configurazione vive nel
    #    widget custom (URL/token/canali salvati su file, hot-reload).
    #    Il core NON renderizza campi duplicati; resta solo "Abbrechen".
    @classmethod
    def settings_fields(cls):
        return []

    def settings_widgets(self):
        return [
            {"type": "custom", "id": "ha_plugs"},
        ]

    # -- persistenza config su file (no riavvio per canali) --------------
    def _load(self):
        try:
            with open(CONFIG_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                for k, v in DEFAULT_CONFIG.items():
                    if k not in data:
                        data[k] = v
                return data
        except Exception:
            return dict(DEFAULT_CONFIG)

    def _save(self, data):
        with open(CONFIG_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f)

    # -- helper HA --------------------------------------------------------
    def _headers(self, token):
        return {"Authorization": "Bearer " + token, "Content-Type": "application/json"}

    async def _ha_get_states(self, url, token):
        async with aiohttp.ClientSession() as session:
            async with session.get(url.rstrip("/") + "/api/states",
                                   headers=self._headers(token),
                                   timeout=aiohttp.ClientTimeout(total=10)) as resp:
                resp.raise_for_status()
                return await resp.json()

    # -- routes -----------------------------------------------------------
    def register_routes(self, router, ctx):
        router.add_get("/kx/plugin/ha_plugs/config",
                       lambda req: self._handle_config(req, ctx))
        router.add_post("/kx/plugin/ha_plugs/save_config",
                        lambda req: self._handle_save_config(req, ctx))
        router.add_get("/kx/plugin/ha_plugs/switches",
                        lambda req: self._handle_switches(req, ctx))
        router.add_get("/kx/plugin/ha_plugs/status",
                        lambda req: self._handle_status(req, ctx))
        router.add_post("/kx/plugin/ha_plugs/toggle",
                        lambda req: self._handle_toggle(req, ctx))

    def _handle_config(self, request, ctx):
        data = self._load()
        return ctx.json({
            "ha_url": data.get("ha_url", ""),
            "token_set": bool(data.get("ha_token")),
            "channels": data.get("channels", [])
        })

    async def _handle_save_config(self, request, ctx):
        try:
            body = await request.json()
            data = self._load()
            if "ha_url" in body:
                data["ha_url"] = (body.get("ha_url") or "").strip()
            # non sovrascrivere il token se il campo e' vuoto
            new_token = (body.get("ha_token") or "").strip()
            if new_token:
                data["ha_token"] = new_token
            if "channels" in body and isinstance(body["channels"], list):
                clean = []
                for ch in body["channels"]:
                    ent = (ch.get("entity") or "").strip()
                    lbl = (ch.get("label") or "").strip()
                    if ent:
                        clean.append({"entity": ent, "label": lbl or ent})
                data["channels"] = clean
            self._save(data)
            ctx.log.info("HA Smart Plugs config saved (" + str(len(data["channels"])) + " channels)")
            return ctx.json({"status": "ok"})
        except Exception as e:
            ctx.log.error("save_config error: " + str(e))
            return ctx.error(str(e), 500)

    async def _handle_switches(self, request, ctx):
        data = self._load()
        url = data.get("ha_url", "")
        token = data.get("ha_token", "")
        if not url or not token:
            return ctx.error("HA URL or token not configured", 400)
        try:
            states = await self._ha_get_states(url, token)
            out = []
            for s in states:
                eid = s.get("entity_id", "")
                if eid.startswith("switch.") or eid.startswith("light."):
                    attrs = s.get("attributes", {}) or {}
                    out.append({
                        "entity_id": eid,
                        "name": attrs.get("friendly_name") or eid,
                        "state": s.get("state", "off")
                    })
            out.sort(key=lambda x: x["entity_id"])
            ctx.log.info("HA discovered " + str(len(out)) + " switch/light entities")
            return ctx.json({"entities": out})
        except Exception as e:
            ctx.log.error("HA discovery error: " + str(e))
            return ctx.error("Cannot reach HA: " + str(e), 502)

    async def _handle_status(self, request, ctx):
        data = self._load()
        channels = data.get("channels", [])
        url = data.get("ha_url", "")
        token = data.get("ha_token", "")
        if not url or not token or not channels:
            return ctx.json({"channels": channels, "configured": False})
        try:
            states = await self._ha_get_states(url, token)
            lookup = {}
            for s in states:
                lookup[s.get("entity_id", "")] = s.get("state", "off")
            result = []
            for ch in channels:
                result.append({
                    "entity": ch["entity"],
                    "label": ch.get("label") or ch["entity"],
                    "on": (lookup.get(ch["entity"]) == "on")
                })
            return ctx.json({"channels": result, "configured": True})
        except Exception as e:
            ctx.log.error("status error: " + str(e))
            return ctx.json({"channels": channels, "configured": False, "error": str(e)})

    async def _handle_toggle(self, request, ctx):
        try:
            body = await request.json()
            entity = (body.get("entity") or "").strip()
            turn_on = bool(body.get("on"))
            if not entity:
                return ctx.error("No entity provided", 400)
            data = self._load()
            url = data.get("ha_url", "")
            token = data.get("ha_token", "")
            if not url or not token:
                return ctx.error("HA not configured", 400)

            domain = entity.split(".", 1)[0]
            service = "turn_on" if turn_on else "turn_off"
            api = url.rstrip("/") + "/api/services/" + domain + "/" + service

            async with aiohttp.ClientSession() as session:
                async with session.post(api, json={"entity_id": entity},
                                        headers=self._headers(token),
                                        timeout=aiohttp.ClientTimeout(total=10)) as resp:
                    if resp.status == 200:
                        ctx.log.info("HA " + service + " -> " + entity)
                        return ctx.json({"status": "ok", "entity": entity, "on": turn_on})
                    txt = await resp.text()
                    ctx.log.error("HA toggle failed " + str(resp.status) + " " + txt)
                    return ctx.error("HA error " + str(resp.status), 502)
        except Exception as e:
            ctx.log.error("toggle error: " + str(e))
            return ctx.error(str(e), 500) 