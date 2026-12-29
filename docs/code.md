# Working on home-page

This page covers the code: running it while you change it, where things are, the API, the tests, and how these docs and their pictures are made.

It's built with [Bun](https://bun.sh) on [@vanilla-bean/components](https://github.com/fatlard1993/vanilla-bean-components).

## Running it

```sh
bun install
bun run dev --port 8034 --database ./dev.json    # rebuilds as you edit, and reloads open pages
```

Without those options it uses the same port and bookmarks as the real one. Type `b` in its terminal to rebuild at once, or `stop` to end it.

```sh
bun test
bun run lint
bun run lld       # runs the design documents
bun run format
bun run build     # the page, into client/build
```

The pre-push hook, set up by `bun install`, runs lint and the tests, and lints design documents that changed. CI runs all of it, and the build.

## Where things are

```
server/
  index.js              Entry point: CLI args, database init, seed, server start (the library's serve, handleExit, devConsole)
  database/
    database.js         The profile's JSON file and its shared layers, merged for reading and split again for writing, and their favicon folders
    bookmarks.js        Bookmark store (createStore; inline category creation, refuses non-http(s) schemes)
    categories.js       Category store (afterDelete: cascade to bookmarks)
    searchEngines.js    Search engine store
  router/
    router.js           Main request router: entity routers, search, brand color, favicon preview, then serveApp
    bookmarks.js        /bookmarks CRUD (crudRoutes) and favicon upload
    categories.js       /categories CRUD endpoints
    searchEngines.js    /search/engines CRUD endpoints
  utils/
    search.js           Search provider execution: fetches external APIs per engine config, or matches the term in a whole listing kept for an hour
    defaultEngines.js   Seed data for search engines (Google, Stardew Wiki, Scryfall, Wikipedia, GitHub, npm)
    brandColor.js       A site's brand color, offered as a swatch in the bookmark dialog
    faviconColor.js     A site's favicon and its color, for the bookmark dialog's preview
    fetchHtml.js        A page's head, fetched bounded by size and time, for the two above
    imageType.js        An image's type from its bytes, never from what the server said
    dataUri.js          Parses the base64 data URI a favicon upload arrives as
    faviconStorage.js   Favicon files, kept in a `<database name>-favicons` folder beside the database
    repairFavicons.js   Re-fetches, relabels or clears favicons a browser can't draw

scripts/
  fetch-favicons.js     Runs repairFavicons over every bookmark (HOME_PAGE_DB overrides the database path)
  screenshots.js        Takes the pictures in docs/, of the bookmarks in screenshotScene.js
  buildSite.js          Builds README.md and docs/ into the site

site/                   The docs site: its shell, its page script, and which pages it has
lld/                    Design documents, run as tests by lldtdd

client/
  index.html            Page shell: its first script keeps keys typed before the app loads, for the search field
  index.js              Entry: page mount, "/" to the search field
  context.js            Shared state (pre-render search buffer)
  router.js             SPA router
  api/                  hypertether resources, invalidating each other's caches
  Bookmarks/            Main view: bookmark display, search, context menus, dialogs
```

## The design documents

What the app decides, and why, is written in [lld/bookmarks.lld.md](../lld/bookmarks.lld.md), [lld/persistence.lld.md](../lld/persistence.lld.md) and [lld/search.lld.md](../lld/search.lld.md). Each claim in them is checked against the code by [lldtdd](https://fatlard1993.github.io/lldtdd/).

## The API

Endpoints accept and return JSON, except `GET /bookmarks/:id/favicon`, which returns the image bytes.

| Method   | Path                      | Description                                                           |
| -------- | ------------------------- | --------------------------------------------------------------------- |
| `GET`    | `/bookmarks`              | List all bookmarks                                                    |
| `POST`   | `/bookmarks`              | Create bookmark                                                       |
| `GET`    | `/bookmarks/:id`          | Get bookmark                                                          |
| `PATCH`  | `/bookmarks/:id`          | Update bookmark                                                       |
| `DELETE` | `/bookmarks/:id`          | Delete bookmark                                                       |
| `GET`    | `/bookmarks/:id/favicon`  | The bookmark's stored favicon                                         |
| `PUT`    | `/bookmarks/:id/favicon`  | Store a favicon (body: `{ dataUri }`, a base64 image)                 |
| `DELETE` | `/bookmarks/:id/favicon`  | Remove the stored favicon                                             |
| `GET`    | `/categories`             | List all categories                                                   |
| `POST`   | `/categories`             | Create category                                                       |
| `GET`    | `/categories/:id`         | Get category                                                          |
| `PATCH`  | `/categories/:id`         | Update category                                                       |
| `DELETE` | `/categories/:id`         | Delete category (query: `moveTo` to reassign bookmarks)               |
| `GET`    | `/search/engines`         | List search engines                                                   |
| `POST`   | `/search/engines`         | Create search engine                                                  |
| `GET`    | `/search/engines/:id`     | Get search engine                                                     |
| `PATCH`  | `/search/engines/:id`     | Update search engine                                                  |
| `DELETE` | `/search/engines/:id`     | Delete search engine                                                  |
| `GET`    | `/search/:provider/:term` | Execute search with a configured engine                               |
| `GET`    | `/layers`                 | The profile's own file (`id: ""`) and its shared layers               |
| `GET`    | `/brand-color`            | A site's theme color (query: `url`)                                   |
| `GET`    | `/favicon-preview`        | A site's favicon as a data URI, and whether it has one (query: `url`) |

A bookmark can bring its category with it: `POST /bookmarks` takes `{ "category": { "create": { "name": "New" } } }` in place of a category's id.

## The docs

The README is the front page and `docs/` the rest, a page to an area. Both are also the site at [fatlard1993.github.io/home-page](https://fatlard1993.github.io/home-page/). A change to what home-page does changes its page in the same commit, and its picture when it shows.

`bun run build:site` builds the site into `site/build`, and `.github/workflows/site.yml` publishes it on each push that changes the docs. The pages follow the README's Learn more list, so a new one goes there. Link between them by their `.md` paths, which work on GitHub and which the build points at the site's pages. A link to a page, section or picture that isn't there fails the build, and the tests run one.

### The pictures

`bun run screenshots` retakes every picture; `bun run screenshots home menu` only those named. It needs Chrome, or `CHROME` set to where one is.

They come from a home-page of made-up bookmarks in a temporary folder, with its own build, database and port. It never opens `~/.homePage.json`, and a home-page running from the same checkout isn't touched. A picture that would show this computer's name, user or address fails instead of being saved.
