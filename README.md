# 3D Floor Plan for Home Assistant

[Español](README.es.md)

A dashboard card with your home in 3D. Turn it, zoom in and touch your lights: each one lights its room with its real color and brightness.

![The example home at night, with some lights on](docs/card.png)

## What it does

- **Turn and zoom.** Drag or pinch. The outer walls in front go down so you always see inside.
- **Tap a light** to turn it on or off. **Hold it** to open its brightness and color.
- **Tap anything else** to open its window: climate, washer, sensors, cameras. Locks, garage doors and alarms **never** change with a tap.
- **See what is happening.** Appliances glow while they work, open doors and windows light up, and a figure appears where there is someone.
- **Clear on a phone.** When the icons do not fit, the lights and what is working go first. Zoom in to see the rest.
- **Day and night** follow the sun, or your outdoor light sensor.
- **Private.** Your home is kept in your Home Assistant and only people signed in can see it. Nothing is downloaded from other servers.

## Requirements

- Home Assistant 2026.3 or later. Tested on 2026.12.
- [HACS](https://hacs.xyz), or access to the configuration folder.
- A browser or phone with WebGL 2, which is almost any of the last few years.

## Install

1. In HACS, open the menu ⋮ → **Custom repositories**, add `https://github.com/felipegodoycc/ha-3d-floor-plan` as **Integration** and download **3D Floor Plan**.
2. Restart Home Assistant.
3. Go to **Settings → Devices & services → Add integration** and choose **3D Floor Plan**.
4. Reload the page. In a dashboard, choose **Edit → Add card → 3D Floor Plan**.
5. Choose the entity of each light and device. The ones you leave empty are not shown.

Without HACS: copy `custom_components/floor_plan_3d` to the `custom_components` folder of your configuration and follow from step 2.

It starts with an example home, so you can try it before you make yours.

## Your home

Your home is a text file in meters, `home.json`: rooms, walls, furniture, lights and devices.

1. Make it in the [floor plan tool](https://felipegodoycc.github.io/homeassistant-wallpaper/), which shows the result while you write. The [guide](https://github.com/felipegodoycc/homeassistant-wallpaper/blob/main/docs/my-home.md) explains every field, and how to ask an AI assistant to do it with you. It is the same file that [HA Wallpaper](https://github.com/felipegodoycc/homeassistant-wallpaper) uses on the TV.
2. Choose **Save description**. The card does not use the file for the TV.
3. In Home Assistant, go to **Settings → Devices & services → 3D Floor Plan → Configure** and upload it.
4. Reload the page and choose the entities in the card.

A device with `glow` can also light its room while it works, like a TV: give it `strength` (0.35 if you do not say, 1 is like a lamp), `reach` in meters and, for a wide one, `end`, as in the lights.

### With your own 3D model

If you have a clean model of your home, for example made in Blender, you can use it instead of the simple furniture. Export it as **GLB**, in meters, with the floor at height 0 and its corner at 0, 0. Write `"scan": { "clean": true }` in the description and upload both files together.

- The description still gives the rooms, the outer walls, the lights and the devices. Leave the outer walls out of the model, so the card can lower them.
- To make a part glow or answer to a touch, give its mesh a custom property `part`, for example `washer`, and write `"item": "washer"` in the device.
- Raw scans from a phone do not work in the card: they are heavy, and their holes show when you turn them.
- Up to 64 MB, but keep it under 10 MB for phones. Draco and Meshopt compression are not supported.

## Card options

The visual editor has all of them.

| Option | Meaning |
|---|---|
| `entities` | The entity of each light and device: `living-light: light.living_room` |
| `title` | Text above the home |
| `height` | Height in pixels, 420 if you do not say. In a sections view, the grid decides |
| `names` | `true` shows the name of each point |

## If something fails

| What you see | What to do |
|---|---|
| The card is not in the list | Reload the page without cache (Ctrl+F5). On the phone, close the app and open it again |
| **This browser cannot show 3D** | Update the browser or turn on hardware acceleration |
| **The home could not be loaded** | Check that the integration is still added, and upload the files again |
| You uploaded a home and see the old one | Reload the page |
| A light does not appear | Choose its entity in the card's editor |

## Limits

One home for each Home Assistant, up to 32 rectangles of rooms, and 24 lights and glows at the same time. One entity for each point.

## Uninstall

Remove the card from your dashboards, delete the integration in **Settings → Devices & services** (this also deletes your home) and remove it from HACS.

## Development

```sh
npm ci
npm test
npm run build   # writes card.js and its chunks in custom_components/floor_plan_3d/www; they are committed
pip install -r requirements-test.txt && pytest   # the files of the home
```

The card uses [three.js](https://threejs.org) (MIT), included in the bundle.

[MIT license](LICENSE)
