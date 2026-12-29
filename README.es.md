# Plano 3D para Home Assistant

[English](README.md)

Una tarjeta con tu casa en 3D. Gírala, acércala y toca tus luces: cada una ilumina su pieza con su color y brillo reales.

![La casa de ejemplo de noche, con algunas luces encendidas](docs/card.png)

## Qué hace

- **Girar y acercar.** Arrastra o pellizca. Los muros exteriores de adelante se bajan para que siempre veas adentro.
- **Toca una luz** para encenderla o apagarla. **Mantenla presionada** para abrir su brillo y color.
- **Toca lo demás** para abrir su ventana: aire, lavadora, sensores, cámaras. Las cerraduras, los portones y las alarmas **nunca** cambian con un toque.
- **Ver qué pasa.** Los aparatos brillan mientras funcionan, las puertas y ventanas abiertas se iluminan, y aparece una figura donde hay alguien.
- **Clara en el teléfono.** Si los íconos no caben, van primero las luces y lo que está funcionando. Acércate para ver los demás.
- **El día y la noche** siguen al sol, o a tu sensor de luz exterior.
- **Privada.** Tu casa queda en tu Home Assistant y solo la ve quien inició sesión. No se descarga nada de otros servidores.

## Requisitos

- Home Assistant 2026.3 o posterior. Probada en 2026.12.
- [HACS](https://hacs.xyz), o acceso a la carpeta de configuración.
- Un navegador o teléfono con WebGL 2, casi cualquiera de los últimos años.

## Instalar

1. En HACS, abre el menú ⋮ → **Repositorios personalizados**, agrega `https://github.com/felipegodoycc/ha-3d-floor-plan` como **Integración** y descarga **3D Floor Plan**.
2. Reinicia Home Assistant.
3. Ve a **Configuración → Dispositivos y servicios → Añadir integración** y elige **3D Floor Plan**.
4. Recarga la página. En un panel, elige **Editar → Añadir tarjeta → 3D Floor Plan**.
5. Elige la entidad de cada luz y equipo. Los que dejes vacíos no se muestran.

Sin HACS: copia `custom_components/floor_plan_3d` a la carpeta `custom_components` de tu configuración y sigue desde el paso 2.

Parte con una casa de ejemplo, así puedes probarla antes de hacer la tuya.

## Tu casa

Tu casa es un archivo de texto en metros, `home.json`: piezas, muros, muebles, luces y equipos.

1. Hazlo en la [herramienta del plano](https://felipegodoycc.github.io/homeassistant-wallpaper/), que muestra el resultado mientras escribes. La [guía](https://github.com/felipegodoycc/homeassistant-wallpaper/blob/main/docs/my-home.es.md) explica cada campo y cómo pedirle a un asistente de IA que lo haga contigo. Es el mismo archivo que usa [HA Wallpaper](https://github.com/felipegodoycc/homeassistant-wallpaper) en la tele.
2. Elige **Guardar descripción**. La tarjeta no usa el archivo para la tele.
3. En Home Assistant, ve a **Configuración → Dispositivos y servicios → 3D Floor Plan → Configurar** y súbelo.
4. Recarga la página y elige las entidades en la tarjeta.

Un equipo con `glow` también puede alumbrar su pieza mientras funciona, como una tele: ponle `strength` (0.35 si no dices nada; 1 es como una lámpara), `reach` en metros y, si es ancho, `end`, igual que en las luces.

### Con tu propio modelo 3D

Si tienes un modelo limpio de tu casa, por ejemplo hecho en Blender, puedes usarlo en vez de los muebles simples. Expórtalo como **GLB**, en metros, con el piso a altura 0 y su esquina en 0, 0. Escribe `"scan": { "clean": true }` en la descripción y sube los dos archivos juntos.

- La descripción sigue dando las piezas, los muros exteriores, las luces y los equipos. Deja los muros exteriores fuera del modelo, para que la tarjeta pueda bajarlos.
- Para que una parte brille o responda al toque, ponle a su malla una propiedad personalizada `part`, por ejemplo `washer`, y escribe `"item": "washer"` en el equipo.
- Los escaneos de teléfono sin limpiar no funcionan en la tarjeta: son pesados y al girarlos se notan sus agujeros.
- Hasta 64 MB, pero mantenlo bajo 10 MB para los teléfonos. No se admite compresión Draco ni Meshopt.

## Opciones de la tarjeta

El editor visual las tiene todas.

| Opción | Significado |
|---|---|
| `entities` | La entidad de cada luz y equipo: `living-light: light.living_room` |
| `title` | Texto sobre la casa |
| `height` | Alto en píxeles, 420 si no dices nada. En una vista de secciones decide la cuadrícula |
| `names` | `true` muestra el nombre de cada punto |

## Si algo falla

| Qué ves | Qué hacer |
|---|---|
| La tarjeta no está en la lista | Recarga la página sin caché (Ctrl+F5). En el teléfono, cierra la app y ábrela de nuevo |
| **Este navegador no puede mostrar 3D** | Actualiza el navegador o activa la aceleración por hardware |
| **No se pudo cargar la casa** | Revisa que la integración siga agregada y sube los archivos de nuevo |
| Subiste una casa y ves la anterior | Recarga la página |
| Una luz no aparece | Elige su entidad en el editor de la tarjeta |

## Límites

Una casa por Home Assistant, hasta 32 rectángulos de piezas, y 24 luces y brillos a la vez. Una entidad por punto.

## Desinstalar

Quita la tarjeta de tus paneles, elimina la integración en **Configuración → Dispositivos y servicios** (esto también borra tu casa) y quítala de HACS.

## Desarrollo

```sh
npm ci
npm test
npm run build   # escribe card.js y sus partes en custom_components/floor_plan_3d/www; van en el repositorio
pip install -r requirements-test.txt && pytest   # los archivos de la casa
```

La tarjeta usa [three.js](https://threejs.org) (MIT), incluido en el archivo final.

[Licencia MIT](LICENSE)
