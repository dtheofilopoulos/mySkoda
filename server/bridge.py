"""mySkoda bridge.

A small, self-hosted HTTP server that talks to the MyŠkoda cloud through the
community `myskoda` library and exposes a compact, normalised JSON API for the
web app. It also serves the web app itself, so one container is all you need.

Configuration is read from environment variables (see .env.example).
"""

from __future__ import annotations

import asyncio
import hmac
import json
import logging
import os
import time
from datetime import date, datetime, time as dtime
from enum import Enum
from pathlib import Path
from typing import Any, Awaitable, Callable

from aiohttp import ClientSession, web

try:  # imported lazily so the module can be tested with a fake client
    from myskoda import MySkoda
    from myskoda.models.info import CapabilityId
except ImportError:  # pragma: no cover
    MySkoda = None  # type: ignore[assignment]
    CapabilityId = None  # type: ignore[assignment]

__version__ = "1.0.0"

LOG = logging.getLogger("myskoda")

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = Path(os.environ.get("WEB_DIR", ROOT / "docs"))

EMAIL = os.environ.get("SKODA_EMAIL", "")
PASSWORD = os.environ.get("SKODA_PASSWORD", "")
APP_TOKEN = os.environ.get("APP_TOKEN", "")
PORT = int(os.environ.get("PORT", "8765"))
CACHE_SECONDS = int(os.environ.get("CACHE_SECONDS", "60"))
ALLOWED_ORIGINS = {
    o.strip().rstrip("/")
    for o in os.environ.get("ALLOWED_ORIGINS", "https://dtheofilopoulos.github.io").split(",")
    if o.strip()
}


# --------------------------------------------------------------------------- helpers


def plain(value: Any) -> Any:
    """Turn enums, dates and dataclasses into JSON-friendly values."""
    if value is None:
        return None
    if isinstance(value, Enum):
        return value.value
    if isinstance(value, (datetime, date, dtime)):
        return value.isoformat()
    if isinstance(value, (list, tuple)):
        return [plain(v) for v in value]
    if isinstance(value, dict):
        return {k: plain(v) for k, v in value.items()}
    return value


def pick(obj: Any, path: str, default: Any = None) -> Any:
    """Safe dotted attribute access: pick(status, 'overall.locked')."""
    cur = obj
    for part in path.split("."):
        if cur is None:
            return default
        cur = getattr(cur, part, None)
    return default if cur is None else plain(cur)


def ts(obj: Any) -> str | None:
    return pick(obj, "car_captured_timestamp") or pick(obj, "timestamp")


# --------------------------------------------------------------------------- normalisers


def norm_info(info: Any) -> dict:
    render = None
    renders = getattr(info, "renders", None) or []
    preferred = [r for r in renders if "SIDE" in str(pick(r, "view_point", "")).upper()]
    for r in preferred + list(renders):
        if getattr(r, "url", None):
            render = r.url
            break
    raw_caps = getattr(getattr(info, "capabilities", None), "capabilities", None) or []
    caps = [plain(getattr(c, "id", None)) for c in raw_caps if getattr(c, "id", None)]
    return {
        "vin": pick(info, "vin"),
        "name": pick(info, "name"),
        "title": pick(info, "specification.title"),
        "model": pick(info, "specification.model"),
        "modelYear": pick(info, "specification.model_year"),
        "engine": pick(info, "specification.engine.type"),
        "plate": pick(info, "license_plate"),
        "software": pick(info, "software_version"),
        "render": render,
        "capabilities": caps,
        "workshopMode": pick(info, "workshop_mode_enabled"),
    }


def norm_status(s: Any) -> dict:
    locked_raw = pick(s, "overall.locked")
    reliable = pick(s, "overall.reliable_lock_status")
    if reliable in ("LOCKED", "UNLOCKED"):
        locked = reliable == "LOCKED"
    else:
        locked = {"YES": True, "NO": False}.get(locked_raw)
    return {
        "updated": ts(s),
        "locked": locked,
        "lockDetail": locked_raw,
        "doors": pick(s, "overall.doors"),
        "windows": pick(s, "overall.windows"),
        "lights": pick(s, "overall.lights"),
        "trunk": pick(s, "detail.trunk"),
        "bonnet": pick(s, "detail.bonnet"),
        "sunroof": pick(s, "detail.sunroof"),
    }


def norm_range(r: Any) -> dict:
    return {
        "updated": ts(r),
        "carType": pick(r, "car_type"),
        "totalKm": pick(r, "total_range_in_km"),
        "primary": {
            "type": pick(r, "primary_engine_range.engine_type"),
            "fuelPct": pick(r, "primary_engine_range.current_fuel_level_in_percent"),
            "socPct": pick(r, "primary_engine_range.current_soc_in_percent"),
            "km": pick(r, "primary_engine_range.remaining_range_in_km"),
        },
        "secondary": None
        if getattr(r, "secondary_engine_range", None) is None
        else {
            "type": pick(r, "secondary_engine_range.engine_type"),
            "fuelPct": pick(r, "secondary_engine_range.current_fuel_level_in_percent"),
            "socPct": pick(r, "secondary_engine_range.current_soc_in_percent"),
            "km": pick(r, "secondary_engine_range.remaining_range_in_km"),
        },
        "adBlueKm": pick(r, "ad_blue_range"),
    }


def norm_charging(c: Any) -> dict:
    rng = pick(c, "status.battery.remaining_cruising_range_in_meters")
    return {
        "updated": ts(c),
        "state": pick(c, "status.state"),
        "socPct": pick(c, "status.battery.state_of_charge_in_percent"),
        "rangeKm": round(rng / 1000) if isinstance(rng, (int, float)) else None,
        "powerKw": pick(c, "status.charge_power_in_kw"),
        "rateKmh": pick(c, "status.charging_rate_in_kilometers_per_hour"),
        "type": pick(c, "status.charge_type"),
        "minutesToFull": pick(c, "status.remaining_time_to_fully_charged_in_minutes"),
        "targetPct": pick(c, "settings.target_state_of_charge_in_percent"),
        "maxCurrent": pick(c, "settings.max_charge_current_ac"),
        "batteryCare": pick(c, "settings.charging_care_mode"),
        "autoUnlockPlug": pick(c, "settings.auto_unlock_plug_when_charged"),
        "mode": pick(c, "settings.preferred_charge_mode"),
        "atSavedLocation": pick(c, "is_vehicle_in_saved_location"),
    }


def norm_climate(a: Any) -> dict:
    timers = []
    for t in getattr(a, "timers", None) or []:
        timers.append(
            {
                "id": pick(t, "id"),
                "enabled": pick(t, "enabled"),
                "time": pick(t, "time"),
                "type": pick(t, "type"),
                "days": pick(t, "selected_days", []),
            }
        )
    return {
        "updated": ts(a),
        "state": pick(a, "state"),
        "targetC": pick(a, "target_temperature.temperature_value"),
        "outsideC": pick(a, "outside_temperature.temperature_value"),
        "windowHeatingFront": pick(a, "window_heating_state.front"),
        "windowHeatingRear": pick(a, "window_heating_state.rear"),
        "seatLeft": pick(a, "seat_heating_activated.front_left"),
        "seatRight": pick(a, "seat_heating_activated.front_right"),
        "acAtUnlock": pick(a, "air_conditioning_at_unlock"),
        "withoutExternalPower": pick(a, "air_conditioning_without_external_power"),
        "readyAt": pick(a, "estimated_date_time_to_reach_target_temperature"),
        "plug": pick(a, "charger_connection_state"),
        "timers": timers,
    }


def norm_position(p: Any) -> dict:
    return {
        "updated": ts(p),
        "lat": pick(p, "parking_position.gps_coordinates.latitude"),
        "lon": pick(p, "parking_position.gps_coordinates.longitude"),
        "address": pick(p, "parking_position.formatted_address"),
    }


def norm_maintenance(m: Any) -> dict:
    rep = getattr(m, "maintenance_report", None)
    partner = getattr(m, "preferred_service_partner", None)
    return {
        "updated": ts(m),
        "mileageKm": pick(rep, "mileage_in_km"),
        "inspectionDays": pick(rep, "inspection_due_in_days"),
        "inspectionKm": pick(rep, "inspection_due_in_km"),
        "oilDays": pick(rep, "oil_service_due_in_days"),
        "oilKm": pick(rep, "oil_service_due_in_km"),
        "partner": None
        if partner is None
        else {
            "name": pick(partner, "name"),
            "street": pick(partner, "address.street"),
            "house": pick(partner, "address.house_number"),
            "zip": pick(partner, "address.zip_code"),
            "city": pick(partner, "address.city"),
            "phone": pick(partner, "contact.phone"),
            "email": pick(partner, "contact.email"),
            "url": pick(partner, "contact.url"),
            "lat": pick(partner, "location.latitude"),
            "lon": pick(partner, "location.longitude"),
        },
    }


def norm_health(h: Any) -> dict:
    lights = []
    for w in getattr(h, "warning_lights", None) or []:
        lights.append({"category": pick(w, "category"), "defects": len(getattr(w, "defects", None) or [])})
    return {"updated": ts(h), "mileageKm": pick(h, "mileage_in_km"), "warnings": lights}


def norm_trips(t: Any) -> dict:
    days = []
    for d in getattr(t, "detailed_statistics", None) or []:
        days.append(
            {
                "date": pick(d, "date"),
                "km": pick(d, "mileage_in_km"),
                "minutes": pick(d, "travel_time_in_min"),
                "speed": pick(d, "average_speed_in_kmph"),
                "fuel": pick(d, "average_fuel_consumption"),
                "electric": pick(d, "average_electric_consumption"),
                "trips": len(getattr(d, "trip_ids", None) or []),
            }
        )
    return {
        "updated": ts(t),
        "vehicleType": pick(t, "vehicle_type"),
        "totalKm": pick(t, "overall_mileage_in_km"),
        "totalMinutes": pick(t, "overall_travel_time_in_min"),
        "avgSpeed": pick(t, "overall_average_speed_in_kmph"),
        "avgFuel": pick(t, "overall_average_fuel_consumption"),
        "avgElectric": pick(t, "overall_average_electric_consumption"),
        "cost": pick(t, "overall_cost.total_cost"),
        "currency": pick(t, "overall_cost.total_cost_currency"),
        "days": days,
    }


# --------------------------------------------------------------------------- car service


class CarService:
    """Owns the MySkoda connection and a short-lived cache per vehicle."""

    def __init__(self, client_factory: Callable[[ClientSession], Any] | None = None) -> None:
        self._factory = client_factory
        self.session: ClientSession | None = None
        self.client: Any = None
        self._lock = asyncio.Lock()
        self._cache: dict[str, tuple[float, dict]] = {}
        self._info: dict[str, Any] = {}
        self.last_error: str | None = None

    async def start(self) -> None:
        self.session = ClientSession()
        await self.connect()

    async def connect(self) -> None:
        async with self._lock:
            if self.client is not None:
                return
            if self._factory is not None:
                self.client = self._factory(self.session)
            else:
                if MySkoda is None:
                    raise RuntimeError("The 'myskoda' package is not installed")
                if not (EMAIL and PASSWORD):
                    raise RuntimeError("SKODA_EMAIL and SKODA_PASSWORD must be set")
                client = MySkoda(self.session, mqtt_enabled=False)
                await client.connect(EMAIL, PASSWORD)
                self.client = client
            self.last_error = None
            LOG.info("Connected to MyŠkoda")

    async def stop(self) -> None:
        if self.client is not None and hasattr(self.client, "disconnect"):
            try:
                await self.client.disconnect()
            except Exception:  # noqa: BLE001
                pass
        if self.session is not None:
            await self.session.close()

    async def ensure(self) -> Any:
        if self.client is None:
            await self.connect()
        return self.client

    async def info(self, vin: str) -> Any:
        if vin not in self._info:
            client = await self.ensure()
            self._info[vin] = await client.get_info(vin)
        return self._info[vin]

    async def vehicles(self) -> list[dict]:
        client = await self.ensure()
        vins = await client.list_vehicle_vins()
        out = []
        for vin in vins:
            try:
                out.append(norm_info(await self.info(vin)))
            except Exception as err:  # noqa: BLE001
                LOG.warning("info for %s failed: %s", vin, err)
                out.append({"vin": vin, "name": vin, "capabilities": []})
        return out

    def invalidate(self, vin: str) -> None:
        self._cache.pop(vin, None)

    async def overview(self, vin: str, force: bool = False) -> dict:
        hit = self._cache.get(vin)
        if hit and not force and time.monotonic() - hit[0] < CACHE_SECONDS:
            return hit[1]

        client = await self.ensure()
        info = await self.info(vin)
        caps = set(norm_info(info)["capabilities"])

        def has(*names: str) -> bool:
            return not caps or any(n in caps for n in names)

        parts: dict[str, tuple[Callable[[], Awaitable[Any]], Callable[[Any], dict]]] = {
            "status": (lambda: client.get_status(vin), norm_status),
            "range": (lambda: client.get_driving_range(vin), norm_range),
            "health": (lambda: client.get_health(vin), norm_health),
            "maintenance": (lambda: client.get_maintenance(vin), norm_maintenance),
        }
        if has("CHARGING", "CHARGING_MEB", "CHARGING_MQB"):
            parts["charging"] = (lambda: client.get_charging(vin), norm_charging)
        if has("AIR_CONDITIONING", "AUXILIARY_HEATING", "ACTIVE_VENTILATION"):
            parts["climate"] = (lambda: client.get_air_conditioning(vin), norm_climate)
        if has("PARKING_POSITION"):
            parts["position"] = (lambda: client.get_parking_position(vin), norm_position)

        async def run(name: str) -> tuple[str, Any, str | None]:
            fetch, norm = parts[name]
            try:
                return name, norm(await fetch()), None
            except Exception as err:  # noqa: BLE001
                LOG.info("%s for %s unavailable: %s", name, vin, err)
                return name, None, f"{type(err).__name__}: {err}"[:200]

        results = await asyncio.gather(*(run(n) for n in parts))
        data: dict[str, Any] = {"vehicle": norm_info(info), "errors": {}}
        for name, value, err in results:
            data[name] = value
            if err:
                data["errors"][name] = err
        data["fetched"] = datetime.now().astimezone().isoformat()
        self._cache[vin] = (time.monotonic(), data)
        return data

    async def trips(self, vin: str, period: str, offset: int) -> dict:
        client = await self.ensure()
        kwargs: dict[str, Any] = {"offset": offset}
        try:
            from myskoda.rest_api import OffsetType  # type: ignore

            kwargs["offset_type"] = OffsetType.MONTH if period == "month" else OffsetType.WEEK
        except Exception:  # noqa: BLE001
            kwargs["offset_type"] = period
        return norm_trips(await client.get_trip_statistics(vin, **kwargs))

    async def action(self, vin: str, name: str, body: dict) -> None:
        client = await self.ensure()
        spin = str(body.get("spin") or "")
        temp = body.get("temperature")

        def need_spin() -> str:
            if not spin.isdigit() or len(spin) != 4:
                raise web.HTTPBadRequest(text=json.dumps({"error": "A 4-digit S-PIN is required"}),
                                         content_type="application/json")
            return spin

        def need_temp() -> float:
            try:
                t = float(temp)
            except (TypeError, ValueError):
                raise web.HTTPBadRequest(text=json.dumps({"error": "temperature required"}),
                                         content_type="application/json") from None
            if not 16 <= t <= 30:
                raise web.HTTPBadRequest(text=json.dumps({"error": "16–30 °C only"}),
                                         content_type="application/json")
            return round(t * 2) / 2

        actions: dict[str, Callable[[], Awaitable[Any]]] = {
            "lock": lambda: client.lock(vin, need_spin()),
            "unlock": lambda: client.unlock(vin, need_spin()),
            "honk_flash": lambda: client.honk_flash(vin),
            "flash": lambda: client.flash(vin),
            "wakeup": lambda: client.wakeup(vin),
            "ac_start": lambda: client.start_air_conditioning(vin, need_temp()),
            "ac_stop": lambda: client.stop_air_conditioning(vin),
            "target_temperature": lambda: client.set_target_temperature(vin, need_temp()),
            "window_heating_start": lambda: client.start_window_heating(vin),
            "window_heating_stop": lambda: client.stop_window_heating(vin),
            "ventilation_start": lambda: client.start_ventilation(vin),
            "ventilation_stop": lambda: client.stop_ventilation(vin),
            "aux_heating_start": lambda: client.start_auxiliary_heating(vin, need_spin()),
            "aux_heating_stop": lambda: client.stop_auxiliary_heating(vin),
            "charge_start": lambda: client.start_charging(vin),
            "charge_stop": lambda: client.stop_charging(vin),
            "charge_limit": lambda: client.set_charge_limit(vin, self._limit(body)),
            "battery_care": lambda: client.set_battery_care_mode(vin, bool(body.get("enabled"))),
            "reduced_current": lambda: client.set_reduced_current_limit(vin, bool(body.get("enabled"))),
            "auto_unlock_plug": lambda: client.set_auto_unlock_plug(vin, bool(body.get("enabled"))),
        }
        if name not in actions:
            raise web.HTTPNotFound(text=json.dumps({"error": f"unknown action {name}"}),
                                   content_type="application/json")
        await actions[name]()
        self.invalidate(vin)

    @staticmethod
    def _limit(body: dict) -> int:
        try:
            limit = int(body.get("limit"))
        except (TypeError, ValueError):
            limit = -1
        if limit not in range(50, 101, 10):
            raise web.HTTPBadRequest(text=json.dumps({"error": "limit must be 50–100 in steps of 10"}),
                                     content_type="application/json")
        return limit


# --------------------------------------------------------------------------- web app

_failures: dict[str, list[float]] = {}


@web.middleware
async def cors_and_auth(request: web.Request, handler):
    origin = request.headers.get("Origin", "").rstrip("/")
    cors = {}
    if origin and (origin in ALLOWED_ORIGINS or "*" in ALLOWED_ORIGINS):
        cors = {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Max-Age": "600",
            "Vary": "Origin",
        }
        if request.headers.get("Access-Control-Request-Private-Network"):
            cors["Access-Control-Allow-Private-Network"] = "true"

    if request.method == "OPTIONS":
        return web.Response(status=204, headers=cors)

    if request.path.startswith("/api/") and request.path != "/api/ping":
        ip = request.remote or "?"
        now = time.monotonic()
        recent = [t for t in _failures.get(ip, []) if now - t < 300]
        _failures[ip] = recent
        if len(recent) >= 10:
            return web.json_response({"error": "Too many failed attempts, wait 5 minutes"},
                                     status=429, headers=cors)
        token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
        if not APP_TOKEN or not hmac.compare_digest(token.encode(), APP_TOKEN.encode()):
            recent.append(now)
            return web.json_response({"error": "Wrong or missing access token"}, status=401, headers=cors)

    try:
        resp = await handler(request)
    except web.HTTPException as exc:
        exc.headers.update(cors)
        raise
    except Exception as err:  # noqa: BLE001
        LOG.exception("request failed")
        resp = web.json_response({"error": f"{type(err).__name__}: {err}"[:300]}, status=502)
    resp.headers.update(cors)
    if request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


async def ping(request: web.Request) -> web.Response:
    svc: CarService = request.app["svc"]
    return web.json_response({"ok": True, "version": __version__,
                              "connected": svc.client is not None, "error": svc.last_error})


async def vehicles(request: web.Request) -> web.Response:
    return web.json_response(await request.app["svc"].vehicles())


async def overview(request: web.Request) -> web.Response:
    force = request.query.get("refresh") == "1"
    return web.json_response(await request.app["svc"].overview(request.match_info["vin"], force))


async def trips(request: web.Request) -> web.Response:
    period = "month" if request.query.get("period") == "month" else "week"
    try:
        offset = max(0, min(52, int(request.query.get("offset", "0"))))
    except ValueError:
        offset = 0
    return web.json_response(await request.app["svc"].trips(request.match_info["vin"], period, offset))


async def action(request: web.Request) -> web.Response:
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    await request.app["svc"].action(request.match_info["vin"], request.match_info["name"], body or {})
    return web.json_response({"ok": True})


async def index(request: web.Request) -> web.FileResponse:
    return web.FileResponse(WEB_DIR / "index.html")


def make_app(client_factory: Callable[[ClientSession], Any] | None = None) -> web.Application:
    app = web.Application(middlewares=[cors_and_auth])
    svc = CarService(client_factory)
    app["svc"] = svc

    async def on_start(_: web.Application) -> None:
        svc.session = ClientSession()
        try:
            await svc.connect()
        except Exception as err:  # noqa: BLE001  keep serving, retry on next request
            svc.last_error = f"{type(err).__name__}: {err}"[:300]
            LOG.error("Could not connect to MyŠkoda yet: %s", svc.last_error)

    async def on_stop(_: web.Application) -> None:
        await svc.stop()

    app.on_startup.append(on_start)
    app.on_cleanup.append(on_stop)
    app.router.add_get("/api/ping", ping)
    app.router.add_get("/api/vehicles", vehicles)
    app.router.add_get("/api/vehicles/{vin}", overview)
    app.router.add_get("/api/vehicles/{vin}/trips", trips)
    app.router.add_post("/api/vehicles/{vin}/actions/{name}", action)
    app.router.add_route("OPTIONS", "/{tail:.*}", lambda r: web.Response(status=204))
    if WEB_DIR.exists():
        app.router.add_get("/", index)
        app.router.add_static("/", WEB_DIR, show_index=False)
    return app


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    if not APP_TOKEN:
        raise SystemExit("APP_TOKEN is not set. Pick a long random string, e.g. `openssl rand -hex 24`.")
    LOG.info("mySkoda bridge %s on port %s", __version__, PORT)
    web.run_app(make_app(), port=PORT, access_log=None)


if __name__ == "__main__":
    main()
