"""mySkoda bridge.

A small, self-hosted HTTP server that talks to the MyŠkoda cloud through the
community `myskoda` library and exposes a compact, normalised JSON API for the
web app. It also serves the web app itself, so one container is all you need.

Configuration is read from environment variables (see .env.example).
"""

from __future__ import annotations

import asyncio
import dataclasses
import re
import secrets
import json
import logging
import os
import time
from datetime import UTC, date, datetime, time as dtime, timedelta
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

__version__ = "1.2.0"

LOG = logging.getLogger("myskoda")

ROOT = Path(__file__).resolve().parent.parent
WEB_DIR = Path(os.environ.get("WEB_DIR", ROOT / "docs"))

SESSION_IDLE_HOURS = float(os.environ.get("SESSION_IDLE_HOURS", "6"))
MAX_SESSIONS = int(os.environ.get("MAX_SESSIONS", "50"))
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
        "camping": pick(a, "camping_mode.enabled"),
        "campingEndsAt": pick(a, "camping_mode.ends_at"),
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


def hhmm(value: Any) -> str | None:
    v = plain(value)
    return v[:5] if isinstance(v, str) else None


def norm_history(sessions: list[Any]) -> dict:
    out = []
    for x in sessions or []:
        out.append({
            "start": pick(x, "start_at"),
            "kwh": pick(x, "charged_in_kwh"),
            "minutes": pick(x, "duration_in_minutes"),
            "type": pick(x, "current_type"),
        })
    out.sort(key=lambda r: r["start"] or "", reverse=True)
    months: dict[str, dict] = {}
    for r in out:
        key = (r["start"] or "")[:7]
        m = months.setdefault(key, {"month": key, "kwh": 0.0, "sessions": 0, "ac": 0.0, "dc": 0.0})
        kwh = r["kwh"] or 0
        m["kwh"] += kwh
        m["sessions"] += 1
        m["dc" if r["type"] == "DC" else "ac"] += kwh
    for m in months.values():
        for k in ("kwh", "ac", "dc"):
            m[k] = round(m[k], 1)
    return {"sessions": out, "months": sorted(months.values(), key=lambda m: m["month"])}


def norm_departure(d: Any) -> dict:
    timers = []
    for t in getattr(d, "timers", None) or []:
        timers.append({
            "id": pick(t, "id"),
            "enabled": pick(t, "enabled"),
            "time": hhmm(getattr(t, "time", None)),
            "type": pick(t, "type"),
            "days": pick(t, "recurring_on", []) or [],
            "oneOffDay": pick(t, "one_off_day"),
            "charging": pick(t, "charging"),
            "climatisation": pick(t, "climatisation"),
            "targetSoc": pick(t, "target_battery_state_of_charge_in_percent"),
            "chargingTimes": [
                {"id": pick(c, "id"), "enabled": pick(c, "enabled"),
                 "start": hhmm(getattr(c, "start_time", None)), "end": hhmm(getattr(c, "end_time", None))}
                for c in getattr(t, "preferred_charging_times", None) or []
            ],
        })
    return {
        "updated": ts(d),
        "firstTimerId": pick(d, "first_occurring_timer_id"),
        "minSoc": pick(d, "minimum_battery_state_of_charge_in_percent"),
        "targetC": pick(d, "target_temperature.celsius"),
        "timers": timers,
    }


def norm_profiles(p: Any) -> dict:
    profiles = []
    for x in getattr(p, "charging_profiles", None) or []:
        profiles.append({
            "id": pick(x, "id"),
            "name": pick(x, "name"),
            "lat": pick(x, "location.latitude"),
            "lon": pick(x, "location.longitude"),
            "targetSoc": pick(x, "settings.target_state_of_charge_in_percent"),
            "minSoc": pick(x, "settings.min_battery_state_of_charge.minimum_battery_state_of_charge_in_percent"),
            "maxCurrent": pick(x, "settings.max_charging_current"),
            "autoUnlock": pick(x, "settings.auto_unlock_plug_when_charged"),
            "times": [
                {"id": pick(c, "id"), "enabled": pick(c, "enabled"),
                 "start": hhmm(getattr(c, "start_time", None)), "end": hhmm(getattr(c, "end_time", None))}
                for c in getattr(x, "preferred_charging_times", None) or []
            ],
        })
    return {
        "updated": ts(p),
        "currentId": pick(p, "current_vehicle_position_profile.id"),
        "nextChargingTime": hhmm(getattr(getattr(p, "current_vehicle_position_profile", None), "next_charging_time", None)),
        "profiles": profiles,
    }


# --------------------------------------------------------------------------- input validation

WEEKDAYS = ("MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY")


def bad(msg: str) -> web.HTTPBadRequest:
    return web.HTTPBadRequest(text=json.dumps({"error": msg}), content_type="application/json")


def parse_hhmm(value: Any) -> dtime:
    m = re.fullmatch(r"([01]?\d|2[0-3]):([0-5]\d)", str(value or ""))
    if not m:
        raise bad("time must be HH:MM")
    return dtime(int(m.group(1)), int(m.group(2)))


def parse_pct(value: Any, lo: int = 0, hi: int = 100, step: int = 10) -> int:
    try:
        v = int(value)
    except (TypeError, ValueError):
        raise bad("percentage required") from None
    if v < lo or v > hi or v % step:
        raise bad(f"percentage must be {lo}–{hi} in steps of {step}")
    return v


def parse_days(value: Any) -> list[str]:
    days = [str(d).upper() for d in (value or [])]
    if not days or any(d not in WEEKDAYS for d in days):
        raise bad("pick at least one weekday")
    return [d for d in WEEKDAYS if d in days]


# --------------------------------------------------------------------------- car service


class CarService:
    """One signed-in MyŠkoda account: its client and a short-lived cache per vehicle."""

    def __init__(self, client: Any) -> None:
        self.client = client
        self._cache: dict[str, tuple[float, dict]] = {}
        self._info: dict[str, Any] = {}
        self.last_used = time.monotonic()

    async def ensure(self) -> Any:
        self.last_used = time.monotonic()
        return self.client

    async def refresh_token(self) -> str | None:
        try:
            return await self.client.get_refresh_token()
        except Exception:  # noqa: BLE001
            return None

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


    async def history(self, vin: str, months: int) -> dict:
        key = f"history:{vin}:{months}"
        hit = self._cache.get(key)
        if hit and time.monotonic() - hit[0] < 600:
            return hit[1]
        client = await self.ensure()
        end = datetime.now(UTC)
        start = end - timedelta(days=31 * months)
        data = norm_history(await client.get_all_charging_sessions(vin, start=start, end=end))
        self._cache[key] = (time.monotonic(), data)
        return data

    async def plans(self, vin: str) -> dict:
        client = await self.ensure()
        caps = set(norm_info(await self.info(vin))["capabilities"])

        def has(*names: str) -> bool:
            return not caps or any(n in caps for n in names)

        out: dict[str, Any] = {"departure": None, "profiles": None, "errors": {}}
        jobs = {}
        if has("DEPARTURE_TIMERS"):
            jobs["departure"] = (client.get_departure_timers(vin), norm_departure)
        if has("CHARGING_PROFILES"):
            jobs["profiles"] = (client.get_charging_profiles(vin), norm_profiles)

        async def run(name: str):
            coro, norm = jobs[name]
            try:
                out[name] = norm(await coro)
            except Exception as err:  # noqa: BLE001
                out["errors"][name] = f"{type(err).__name__}: {err}"[:200]

        await asyncio.gather(*(run(n) for n in jobs))
        return out

    async def update_departure_timer(self, vin: str, body: dict) -> None:
        client = await self.ensure()
        info = await client.get_departure_timers(vin)
        timer = next((t for t in info.timers or [] if t.id == body.get("id")), None)
        if timer is None:
            raise bad("unknown departure timer")
        changes: dict[str, Any] = {}
        if "enabled" in body:
            changes["enabled"] = bool(body["enabled"])
        if "time" in body:
            changes["time"] = parse_hhmm(body["time"])
        if "charging" in body:
            changes["charging"] = bool(body["charging"])
        if "climatisation" in body:
            changes["climatisation"] = bool(body["climatisation"])
        if "targetSoc" in body and body["targetSoc"] is not None:
            changes["target_battery_state_of_charge_in_percent"] = parse_pct(body["targetSoc"])
        if "type" in body:
            from myskoda.models.air_conditioning import TimerMode  # type: ignore
            from myskoda.models.common import Weekday  # type: ignore

            if body["type"] == "ONE_OFF":
                day = str(body.get("oneOffDay") or "").upper()
                if day not in WEEKDAYS:
                    raise bad("pick the day for a one-off timer")
                changes.update(type=TimerMode.ONE_OFF, one_off_day=Weekday(day), recurring_on=None)
            else:
                changes.update(type=TimerMode.RECURRING, one_off_day=None,
                               recurring_on=[Weekday(d) for d in parse_days(body.get("days"))])
        await client.set_departure_timer(vin, dataclasses.replace(timer, **changes))
        self.invalidate(vin)

    async def update_charging_profile(self, vin: str, body: dict) -> None:
        client = await self.ensure()
        profiles = await client.get_charging_profiles(vin)
        profile = next((p for p in profiles.charging_profiles or [] if p.id == body.get("id")), None)
        if profile is None:
            raise bad("unknown charging location")
        settings = profile.settings
        s_changes: dict[str, Any] = {}
        if body.get("targetSoc") is not None:
            s_changes["target_state_of_charge_in_percent"] = parse_pct(body["targetSoc"], 50, 100)
        if body.get("minSoc") is not None:
            s_changes["min_battery_state_of_charge"] = dataclasses.replace(
                settings.min_battery_state_of_charge,
                minimum_battery_state_of_charge_in_percent=parse_pct(body["minSoc"], 0, 50),
            )
        if body.get("maxCurrent") in ("MAXIMUM", "REDUCED"):
            from myskoda.models.charging import MaxChargeCurrent  # type: ignore

            s_changes["max_charging_current"] = MaxChargeCurrent(body["maxCurrent"])
        if body.get("autoUnlock") in ("PERMANENT", "ON", "OFF"):
            from myskoda.models.charging import PlugUnlockMode  # type: ignore

            s_changes["auto_unlock_plug_when_charged"] = PlugUnlockMode(body["autoUnlock"])
        p_changes: dict[str, Any] = {}
        if s_changes:
            p_changes["settings"] = dataclasses.replace(settings, **s_changes)
        if isinstance(body.get("times"), list):
            by_id = {t.id: t for t in profile.preferred_charging_times or []}
            new_times = []
            for t in body["times"]:
                cur = by_id.get(t.get("id"))
                if cur is None:
                    raise bad("unknown charging time slot")
                new_times.append(dataclasses.replace(
                    cur, enabled=bool(t.get("enabled")),
                    start_time=parse_hhmm(t.get("start")), end_time=parse_hhmm(t.get("end"))))
            keep = [t for t in profile.preferred_charging_times or [] if t.id not in {n.id for n in new_times}]
            p_changes["preferred_charging_times"] = sorted(keep + new_times, key=lambda t: t.id)
        if not p_changes:
            raise bad("nothing to change")
        await client.rest_api.set_charging_profile(vin, dataclasses.replace(profile, **p_changes))
        self.invalidate(vin)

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
            "camping_start": lambda: client.start_camping(vin, need_temp()),
            "camping_stop": lambda: client.stop_camping(vin),
            "departure_timer": lambda: self.update_departure_timer(vin, body),
            "charging_profile": lambda: self.update_charging_profile(vin, body),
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


# --------------------------------------------------------------------------- sessions


class AuthError(Exception):
    """Sign-in failed or expired."""


class Sessions:
    """Signed-in accounts, kept in memory only.

    The bridge never stores a password. On sign-in it returns a session id and Škoda's
    refresh token to the app. If the bridge restarts (or sleeps), the app sends both again
    and the session is rebuilt from the refresh token.
    """

    def __init__(self, client_factory: Callable[[ClientSession], Any] | None = None) -> None:
        self._factory = client_factory
        self.http: ClientSession | None = None
        self._items: dict[str, CarService] = {}
        self._lock = asyncio.Lock()

    def _new_client(self) -> Any:
        if self._factory is not None:
            return self._factory(self.http)
        if MySkoda is None:
            raise RuntimeError("The 'myskoda' package is not installed")
        return MySkoda(self.http, mqtt_enabled=False)

    def _prune(self) -> None:
        now = time.monotonic()
        for sid, svc in list(self._items.items()):
            if now - svc.last_used > SESSION_IDLE_HOURS * 3600:
                self._items.pop(sid, None)
                asyncio.create_task(self._close(svc))
        while len(self._items) >= MAX_SESSIONS:
            sid = min(self._items, key=lambda k: self._items[k].last_used)
            asyncio.create_task(self._close(self._items.pop(sid)))

    @staticmethod
    async def _close(svc: CarService) -> None:
        if hasattr(svc.client, "disconnect"):
            try:
                await svc.client.disconnect()
            except Exception:  # noqa: BLE001
                pass

    async def login(self, email: str, password: str) -> tuple[str, CarService]:
        client = self._new_client()
        try:
            await client.connect(email=email, password=password)
        except Exception as err:  # noqa: BLE001
            LOG.info("sign-in failed: %s", type(err).__name__)
            raise AuthError(_auth_message(err)) from None
        async with self._lock:
            self._prune()
            sid = secrets.token_urlsafe(24)
            svc = CarService(client)
            self._items[sid] = svc
        return sid, svc

    async def resume(self, sid: str, refresh_token: str) -> tuple[str, CarService]:
        svc = self._items.get(sid)
        if svc is not None:
            return sid, svc
        if not refresh_token:
            raise AuthError("Please sign in again.")
        async with self._lock:
            svc = self._items.get(sid)
            if svc is not None:
                return sid, svc
            client = self._new_client()
            try:
                await client.connect(refresh_token=refresh_token)
            except Exception as err:  # noqa: BLE001
                LOG.info("session resume failed: %s", type(err).__name__)
                raise AuthError("Your sign-in has expired. Please sign in again.") from None
            self._prune()
            sid = sid if sid and len(sid) >= 24 else secrets.token_urlsafe(24)
            svc = CarService(client)
            self._items[sid] = svc
            return sid, svc

    def logout(self, sid: str) -> None:
        svc = self._items.pop(sid, None)
        if svc is not None:
            asyncio.create_task(self._close(svc))

    async def close(self) -> None:
        for svc in self._items.values():
            await self._close(svc)
        self._items.clear()
        if self.http is not None:
            await self.http.close()


def _auth_message(err: Exception) -> str:
    name = type(err).__name__
    if name in ("TermsAndConditionsError", "MarketingConsentError"):
        return "Škoda needs you to accept new terms first. Open the MyŠkoda app once, accept them, then try again."
    if name in ("AuthorizationFailedError", "AuthorizationError", "InvalidStatusError", "NotAuthorizedError"):
        return "Wrong email or password."
    return f"Sign-in failed ({name}). Check your details and try again."


# --------------------------------------------------------------------------- web app

_failures: dict[str, list[float]] = {}


@web.middleware
async def cors_and_auth(request: web.Request, handler):
    origin = request.headers.get("Origin", "").rstrip("/")
    cors = {}
    if origin and (origin in ALLOWED_ORIGINS or "*" in ALLOWED_ORIGINS):
        cors = {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Refresh-Token",
            "Access-Control-Expose-Headers": "X-Refresh-Token, X-Session",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Max-Age": "600",
            "Vary": "Origin",
        }
        if request.headers.get("Access-Control-Request-Private-Network"):
            cors["Access-Control-Allow-Private-Network"] = "true"

    if request.method == "OPTIONS":
        return web.Response(status=204, headers=cors)

    ip = request.remote or "?"
    now = time.monotonic()
    recent = [t for t in _failures.get(ip, []) if now - t < 300]
    _failures[ip] = recent

    sent_rt = ""
    if request.path.startswith("/api/") and request.path not in ("/api/ping", "/api/login"):
        if len(recent) >= 10:
            return web.json_response({"error": "Too many failed attempts, wait 5 minutes"}, status=429, headers=cors)
        sid = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
        sent_rt = request.headers.get("X-Refresh-Token", "").strip()
        try:
            sid, svc = await request.app["sessions"].resume(sid, sent_rt)
        except AuthError as err:
            recent.append(now)
            return web.json_response({"error": str(err), "signIn": True}, status=401, headers=cors)
        request["svc"] = svc
        request["sid"] = sid
    elif request.path == "/api/login" and len(recent) >= 10:
        return web.json_response({"error": "Too many failed attempts, wait 5 minutes"}, status=429, headers=cors)

    try:
        resp = await handler(request)
    except web.HTTPException as exc:
        exc.headers.update(cors)
        raise
    except AuthError as err:
        recent.append(now)
        resp = web.json_response({"error": str(err), "signIn": True}, status=401)
    except Exception as err:  # noqa: BLE001
        LOG.exception("request failed")
        resp = web.json_response({"error": f"{type(err).__name__}: {err}"[:300]}, status=502)
    resp.headers.update(cors)
    if "svc" in request:
        resp.headers["X-Session"] = request["sid"]
        current = await request["svc"].refresh_token()
        if current and current != sent_rt:
            resp.headers["X-Refresh-Token"] = current
    if request.path.startswith("/api/"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


async def ping(request: web.Request) -> web.Response:
    return web.json_response({"ok": True, "version": __version__})


async def login(request: web.Request) -> web.Response:
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    email = str(body.get("email") or "").strip()
    password = str(body.get("password") or "")
    if not email or not password:
        raise bad("Enter your Škoda ID email and password.")
    sid, svc = await request.app["sessions"].login(email, password)
    vehicles = await svc.vehicles()
    return web.json_response({"session": sid, "refreshToken": await svc.refresh_token(), "vehicles": vehicles})


async def logout(request: web.Request) -> web.Response:
    request.app["sessions"].logout(request["sid"])
    return web.json_response({"ok": True})


async def vehicles(request: web.Request) -> web.Response:
    return web.json_response(await request["svc"].vehicles())


async def overview(request: web.Request) -> web.Response:
    force = request.query.get("refresh") == "1"
    return web.json_response(await request["svc"].overview(request.match_info["vin"], force))


async def trips(request: web.Request) -> web.Response:
    period = "month" if request.query.get("period") == "month" else "week"
    try:
        offset = max(0, min(52, int(request.query.get("offset", "0"))))
    except ValueError:
        offset = 0
    return web.json_response(await request["svc"].trips(request.match_info["vin"], period, offset))


async def history(request: web.Request) -> web.Response:
    try:
        months = max(1, min(24, int(request.query.get("months", "6"))))
    except ValueError:
        months = 6
    return web.json_response(await request["svc"].history(request.match_info["vin"], months))


async def plans(request: web.Request) -> web.Response:
    return web.json_response(await request["svc"].plans(request.match_info["vin"]))


async def action(request: web.Request) -> web.Response:
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        body = {}
    await request["svc"].action(request.match_info["vin"], request.match_info["name"], body or {})
    return web.json_response({"ok": True})


async def index(request: web.Request) -> web.FileResponse:
    return web.FileResponse(WEB_DIR / "index.html")


def make_app(client_factory: Callable[[ClientSession], Any] | None = None) -> web.Application:
    app = web.Application(middlewares=[cors_and_auth])
    sessions = Sessions(client_factory)
    app["sessions"] = sessions

    async def on_start(_: web.Application) -> None:
        sessions.http = ClientSession()

    async def on_stop(_: web.Application) -> None:
        await sessions.close()

    app.on_startup.append(on_start)
    app.on_cleanup.append(on_stop)
    app.router.add_get("/api/ping", ping)
    app.router.add_post("/api/login", login)
    app.router.add_post("/api/logout", logout)
    app.router.add_get("/api/vehicles", vehicles)
    app.router.add_get("/api/vehicles/{vin}", overview)
    app.router.add_get("/api/vehicles/{vin}/trips", trips)
    app.router.add_get("/api/vehicles/{vin}/charging-history", history)
    app.router.add_get("/api/vehicles/{vin}/plans", plans)
    app.router.add_post("/api/vehicles/{vin}/actions/{name}", action)
    app.router.add_route("OPTIONS", "/{tail:.*}", lambda r: web.Response(status=204))
    if WEB_DIR.exists():
        app.router.add_get("/", index)
        app.router.add_static("/", WEB_DIR, show_index=False)
    return app


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    LOG.info("mySkoda bridge %s on port %s", __version__, PORT)
    web.run_app(make_app(), port=PORT, access_log=None)


if __name__ == "__main__":
    main()
