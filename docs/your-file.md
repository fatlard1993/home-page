# Your bookmarks file

This page covers where your bookmarks are kept, moving and backing them up, sharing some between people or computers, and mending icons.

## Where it is

Bookmarks, categories and search engines are in one JSON file, `~/.homePage.json`, or the one given with [`--database`](running.md#starting-it). Icons are in a folder beside it named after it: `~/.homePage-favicons`.

If the file is a link to one somewhere else, in a folder you sync, say, the real file is what's written, and the icons are beside that one.

## Backing up and moving

Nothing backs it up for you. Copy the file and the icons' folder, and you have everything. Put both in place on another computer before starting home-page there, and it's the same page.

**Restart home-page after changing the file yourself.** It reads the file when it starts and works from memory after that, so its next save would put back what it had.

## Sharing categories

Two people, or a laptop and a desktop, can share some categories and keep the rest apart. The shared ones go in a file of their own, and each person's file lists it under `layers`:

```json
{
	"layers": ["../shared/household.json"],
	"bookmarks": {},
	"categories": {},
	"searchEngines": {}
}
```

Paths start from the folder the file is really in, or can be full ones. A shared file is an ordinary bookmarks file, and is made if it isn't there. After changing the list, restart home-page.

Its categories, bookmarks and search engines then show with your own. A shared category says so by its name:

![A teal Household category labeled "shared: household", with four bookmarks](shared.png)

- **A category is shared whole.** A bookmark you add to one goes to everyone who shares it. To keep a few links to yourself, put them in a category of your own.
- **To share a category, or stop,** right-click it, **Edit** it, and change **Shared with**. Its bookmarks and their icons move with it.
- **New categories are yours** unless you pick a file under **Shared with** in the form.
- **New search engines are always yours.** To share one, move it to the shared file by hand, with home-page stopped.

home-page doesn't carry the shared file between computers: put it in a synced folder or a git repository. When a change arrives from elsewhere, restart home-page so it's read.

## Mending icons

If icons are missing, after copying the file without its folder, say, stop home-page and run this from its folder:

```sh
bun scripts/fetch-favicons.js
```

It goes through every bookmark whose URL starts with `http`, fetches its icon if that is missing or broken, and leaves good ones alone. Bookmarks that never had an icon get one too. A site that doesn't answer is tried again the next time you run it.

For a file somewhere else, name it:

```sh
HOME_PAGE_DB=/path/to/bookmarks.json bun scripts/fetch-favicons.js
```
