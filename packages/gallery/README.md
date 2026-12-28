# @bundsh/gallery

Adds the group **Oh My BunDSH** to the **Plugins** page of the Web UI. It lists every plugin from this repository, with an icon and a switch. Select one to read what it does and see a picture of it. It is on by default.

- A switch writes the same setting as `bundsh plugin enable` and `disable`, and usually applies at once.
- The agent's browser and computer use are not in this group. They belong to the engine and have their own entries on the same page.
- If a switch does not work or needs a restart, the plugin's page says so.
- Everything shown comes from the installed packages. The plugin makes no network request, and only the signed-in user can load the pictures.

It also names the app **Oh My BunDSH** in the sidebar and in the title of the browser tab, where the engine would write "DSH Local Build".

Turning the gallery itself off hides the group, not the plugins. After a reload the page also has the engine's name again. To turn it back on:

```sh
bundsh plugin enable gallery
```

## Where the content comes from

| Shown | File in each package |
| --- | --- |
| Title and explanation | `locale/en.json` |
| Icon | `icon.svg`, named by `icon` in `package.json` |
| Picture | `preview.svg`, 640x360 |

The engine reads the first two without starting the plugin, so a plugin that is off is shown too. This plugin serves the pictures.

The texts are in English only. With an engine that has no `pluginSections` service, the group is missing and nothing else changes.
