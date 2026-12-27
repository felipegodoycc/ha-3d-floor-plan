"""3D Floor Plan: a dashboard card with your home in 3D."""

from __future__ import annotations

from http import HTTPStatus
from pathlib import Path

from aiohttp import web

from homeassistant.components.frontend import add_extra_js_url, remove_extra_js_url
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.typing import ConfigType
from homeassistant.loader import async_get_integration

from . import files
from .const import DOMAIN, HOME, MODEL

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)
WWW = Path(__file__).parent / "www"


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register what can only be registered once per start."""
    version = (await async_get_integration(hass, DOMAIN)).version
    # The version is in the address, so an update is never hidden by the browser's cache.
    hass.data[DOMAIN] = f"/{DOMAIN}/{version}"
    await hass.http.async_register_static_paths([StaticPathConfig(hass.data[DOMAIN], str(WWW), True)])
    hass.http.register_view(FilesView)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Make the card available in every dashboard."""
    add_extra_js_url(hass, f"{hass.data[DOMAIN]}/card.js")
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Stop offering the card."""
    remove_extra_js_url(hass, f"{hass.data[DOMAIN]}/card.js")
    return True


async def async_remove_entry(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Delete the home."""

    def _delete() -> None:
        files.remove(files.folder(hass))
        if (target := files.folder(hass)).is_dir() and not any(target.iterdir()):
            target.rmdir()

    await hass.async_add_executor_job(_delete)


class FilesView(HomeAssistantView):
    """Give the home to anyone signed in. Without a session there is no answer."""

    url = f"/api/{DOMAIN}/{{name}}"
    name = f"api:{DOMAIN}"

    async def get(self, request: web.Request, name: str) -> web.StreamResponse:
        """Return the description or the model; the example if there is none."""
        hass: HomeAssistant = request.app["hass"]
        if name not in (HOME, MODEL) or not hass.config_entries.async_loaded_entries(DOMAIN):
            return self.json_message("Not found", HTTPStatus.NOT_FOUND)
        path = files.folder(hass) / name
        if not await hass.async_add_executor_job(path.is_file):
            if name == MODEL:
                return self.json_message("Not found", HTTPStatus.NOT_FOUND)
            path = WWW / "example-home.json"
        # no-cache: the browser asks every time, and gets 304 if it did not change.
        return web.FileResponse(path, headers={"Cache-Control": "private, no-cache"})
