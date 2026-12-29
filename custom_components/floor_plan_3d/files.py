"""The home's files. They are private: they live in the configuration folder, never in www."""

from __future__ import annotations

import json
from pathlib import Path
import shutil
from typing import TYPE_CHECKING, Any

from .const import DOMAIN, HOME, MAX_HOME, MAX_MODEL, MODEL

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant


class InvalidFile(Exception):
    """The message is the key of the error shown in the form."""


def folder(hass: HomeAssistant) -> Path:
    """Where the files are kept. Home Assistant includes it in its backups."""
    return Path(hass.config.path(DOMAIN))


def check_home(data: bytes) -> dict[str, Any]:
    """Return the description if it can be drawn. The card checks the details."""
    if len(data) > MAX_HOME:
        raise InvalidFile("home_too_large")
    try:
        home = json.loads(data)
    except ValueError as err:
        raise InvalidFile("home_not_json") from err
    rooms = home.get("rooms") if isinstance(home, dict) else None
    if not isinstance(rooms, list) or not rooms or not all(isinstance(room, dict) for room in rooms):
        raise InvalidFile("home_no_rooms")
    return home


def check_model(path: Path) -> None:
    """Refuse what is not a binary glTF 2."""
    if path.stat().st_size > MAX_MODEL:
        raise InvalidFile("model_too_large")
    with path.open("rb") as file:
        if file.read(8) != b"glTF\x02\x00\x00\x00":
            raise InvalidFile("model_not_glb")


def save(target: Path, home: Path | None, model: Path | None) -> None:
    """Check both files before replacing anything. A new home without a model removes the old one."""
    if home is None:
        if model is None:
            return
        raise InvalidFile("model_without_home")
    if home.stat().st_size > MAX_HOME:
        raise InvalidFile("home_too_large")
    data = home.read_bytes()
    scan = check_home(data).get("scan")
    clean = isinstance(scan, dict) and scan.get("clean") is True
    if model is not None:
        check_model(model)
        if not clean:
            raise InvalidFile("model_not_clean")
    elif clean:
        raise InvalidFile("home_needs_model")
    target.mkdir(exist_ok=True)
    # Write both aside before replacing any, so a full disk leaves the old home complete.
    new_home, new_model = target / "home.tmp", target / "model.tmp"
    try:
        new_home.write_bytes(data)
        if model is not None:
            shutil.copyfile(model, new_model)
            new_model.replace(target / MODEL)
        new_home.replace(target / HOME)
        if model is None:
            (target / MODEL).unlink(missing_ok=True)
    finally:
        new_home.unlink(missing_ok=True)
        new_model.unlink(missing_ok=True)


def remove(target: Path) -> None:
    """Go back to the example home."""
    for name in (HOME, MODEL):
        (target / name).unlink(missing_ok=True)
