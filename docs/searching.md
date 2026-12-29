# Searching

This page covers the search box, the engines that come with it, and adding your own.

## The box

It has the keyboard when the page opens, so just type. `/` brings you back to it, and Escape leaves it.

![A search for "bread": matching bookmarks in Kitchen, results from an engine called Recipe Box, and under More Search Results the names of six engines not asked yet](search.png)

- **Bookmarks** match by name or URL as you type. The match is loose: `chors` finds Chores.
- **Enter** opens what you typed in a new tab. An address (`example.com/page`, `localhost:3000`, `192.168.1.1`) opens as one, and anything else is a Google search. It doesn't open the first match: click that, or Tab to it and press Enter.
- **Search engines** answer below the bookmarks.

## Search engines

These come with it: Google (its suggestions, each opening a search), the Stardew Valley Wiki, Scryfall for Magic cards, Wikipedia, GitHub repositories and npm packages.

An engine is asked only when you press its name under **More Search Results**. It then keeps answering as you type, until you clear the box. One engine can be the **Default**, which is asked with every search.

To change or delete an engine, right-click the search box and choose it. Deleting one can't be undone. If you delete them all, the original six come back the next time the server starts.

## Adding an engine

Press **+** and **Add a search engine**. An engine is any web address that answers with JSON, and the form says where in that answer to look.

<img src="engine.png" alt="The form for a new engine called Plant Finder: its URL with :term where the search goes, the results path data.plants, the name property common_name, and a result URL ending in :id" width="480">

Say `https://plants.example/api/search?q=fern` answers:

```json
{
	"data": {
		"plants": [
			{ "id": 12, "common_name": "Lady Fern" },
			{ "id": 31, "common_name": "Sword Fern" }
		]
	}
}
```

Then the form is filled in as pictured:

| Field | What goes in it | Here |
| --- | --- | --- |
| Label | the engine's name | `Plant Finder` |
| URL | the address, with `:term` where the search goes | `https://plants.example/api/search?q=:term` |
| Results Path | where the list of results is; blank when the answer is the list | `data.plants` |
| Name Property | each result's name | `common_name` |
| URL Property | each result's link, when it has one |  |
| Result URL | builds the link from the result's fields, when it has none | `https://plants.example/plant/:id` |
| Limit | how many results to show | `5` |
| Order By | sorts the ones shown by name or URL; otherwise they stay in the engine's order | Engine order |

A path or property can go deeper with dots: `package.links.npm`, or `3` for the fourth item of a list.

**Name Results Path** is for an engine that sends names and links as two lists side by side, as Wikipedia does. Results Path is then the links, and this is the names.

The server does the asking, not the browser, so an engine doesn't have to allow requests from other sites. There is nowhere to put a header, so one that wants its key in a header won't work; a key in the URL will.

## Searching a list

Some sites publish everything they have as one JSON file and have no search. Leave `:term` out of the URL, and home-page fetches the whole list, keeps it for an hour, and does the searching itself.

It compares names as words, ignoring capitals, accents and punctuation. Names that match exactly come first, then names that start with the search, then names that contain it, then names with all its words in any order.

**Rank By** settles ties. Name a field that holds a number, such as stars or downloads, and the higher goes first. Recipe Box, in the picture at the top, is a list like this.

## What leaves your computer

Searching your bookmarks happens in the page. Beyond that:

- Pressing an engine's name sends it your search, and so does each change to the search until you clear the box.
- A Default engine gets every search, as you type it. None is the Default until you choose one.
- Enter on anything that isn't an address opens Google.
- While you add or edit a bookmark, the server visits its site to look for its icon and color.
