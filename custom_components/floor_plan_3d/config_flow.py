"""Add 3D Floor Plan and upload the home from the user interface."""

from __future__ import annotations

from contextlib import AbstractContextManager, nullcontext
from pathlib import Path
from typing import Any
from uuid import uuid4

import voluptuous as vol

from homeassistant.components.file_upload import process_uploaded_file
from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.selector import BooleanSelector, FileSelector, FileSelectorConfig

from . import files
from .const import DOMAIN

CONF_HOME = "home"
CONF_MODEL = "model"
CONF_EXAMPLE = "example"


def _save(hass: HomeAssistant, user_input: dict[str, Any]) -> None:
    """Take the uploaded files, which Home Assistant deletes at the end, and keep them."""

    def uploaded(key: str) -> AbstractContextManager[Path | None]:
        return process_uploaded_file(hass, user_input[key]) if user_input.get(key) else nullcontext()

    with uploaded(CONF_HOME) as home, uploaded(CONF_MODEL) as model:
        if user_input.get(CONF_EXAMPLE):
            files.remove(files.folder(hass))
        else:
            files.save(files.folder(hass), home, model)


class FloorPlanConfigFlow(ConfigFlow, domain=DOMAIN):
    """Only asks for confirmation: it starts with an example home."""

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Confirm and create the entry."""
        if user_input is None:
            return self.async_show_form(step_id="user")
        return self.async_create_entry(title="3D Floor Plan", data={})

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """The options are the files of the home."""
        return FloorPlanOptionsFlow()


class FloorPlanOptionsFlow(OptionsFlow):
    """Upload the description and the model."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        """Save the files that came."""
        errors: dict[str, str] = {}
        if user_input is not None:
            try:
                await self.hass.async_add_executor_job(_save, self.hass, user_input)
            except files.InvalidFile as err:
                errors["base"] = str(err)
            except (OSError, ValueError):
                errors["base"] = "cannot_save"
            else:
                return self.async_create_entry(data={"revision": uuid4().hex})
        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(
                {
                    vol.Optional(CONF_HOME): FileSelector(FileSelectorConfig(accept=".json,application/json")),
                    vol.Optional(CONF_MODEL): FileSelector(FileSelectorConfig(accept=".glb,model/gltf-binary")),
                    vol.Optional(CONF_EXAMPLE, default=False): BooleanSelector(),
                }
            ),
            errors=errors,
        )
