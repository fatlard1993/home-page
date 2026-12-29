# home-page

[![CI](https://github.com/fatlard1993/home-page/actions/workflows/ci.yml/badge.svg)](https://github.com/fatlard1993/home-page/actions/workflows/ci.yml)

A start page for your browser that you host yourself: your bookmarks as colored keys, and one box that searches them and the web.

<p align="center"><a href="https://fatlard1993.github.io/home-page/"><img src="docs/read-the-docs.svg" alt="Read the docs at fatlard1993.github.io/home-page" width="360"></a></p>

![The page: a search box across the top, then a band for each category, Garden in green, Kitchen in orange, Listening in purple and Workshop in gold, each holding its bookmarks as colored keys](docs/home.png)

## What it does

### Open it and type

The search box has the keyboard as soon as the page is up, and keeps what you typed before that. Your bookmarks narrow as you type, misspellings and all. Below them, search engines answer right on the page: one with every search if you like, the rest when you press their names. Enter opens an address you typed, or searches Google for it.

![A search for "bread": two bookmarks from Kitchen, four results from a recipe site's search engine, and the names of six more engines to ask](docs/search.png)

Any site that answers a search with JSON can be an engine. More in [Searching](docs/searching.md).

### Keep bookmarks the way you think of them

Give a category a color and its bookmarks take it. Give a bookmark its own when it should stand out. Right-click anything to change it, or edit in batch to drag, paint and clear out a whole page of them at once. A deletion can be undone for ten seconds.

![Batch editing: one bookmark and one whole category struck through, marked for deletion, with Cancel and Done in the bar above](docs/batch.png)

More in [Bookmarks and categories](docs/bookmarks.md).

### On every device at home

It runs on one computer, and any browser on your network can open it. On a phone, hold a key for its menu.

<img src="docs/phone.png" alt="The same bookmarks on a phone, the keys of each category wrapping onto more lines" width="300">

Everything is in one JSON file of yours. Several people or computers can [share some of their categories](docs/your-file.md#sharing-categories) and keep the rest to themselves.

## Get it

Needs [Bun](https://bun.sh).

```sh
git clone https://github.com/fatlard1993/home-page.git
cd home-page
bun install
bun start    # http://localhost:8033
```

Then press **+** to add your first bookmark. To keep it running and have your browser open to it, see [Running it](docs/running.md).

**Keep it at home.** There is no password: anyone who can reach it can read and change your bookmarks. [Who can reach it](docs/running.md#who-can-reach-it) says more.

## Learn more

Every page, also as a site at [fatlard1993.github.io/home-page](https://fatlard1993.github.io/home-page/):

- [Bookmarks and categories](docs/bookmarks.md): adding, coloring, moving and deleting them.
- [Searching](docs/searching.md): what the box does, and adding search engines of your own.
- [Running it](docs/running.md): as a service, as your browser's start page, and who can reach it.
- [Your bookmarks file](docs/your-file.md): where it is, moving it, and sharing categories.
- [Working on home-page](docs/code.md): the code, the API, the tests, and how these docs are made.
