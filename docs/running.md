# Running it

This page covers starting home-page, keeping it running, opening your browser to it, and who can reach it.

## Starting it

It needs [Bun](https://bun.sh).

```sh
git clone https://github.com/fatlard1993/home-page.git
cd home-page
bun install    # also builds the page
bun start      # http://localhost:8033
```

Two options go after `bun start`:

| Option                    | What it does                                           | Without it         |
| ------------------------- | ------------------------------------------------------ | ------------------ |
| `--port 8033`, `-p`       | the port it's on                                       | `8033`             |
| `--database <file>`, `-d` | the file your bookmarks are in, made if it isn't there | `~/.homePage.json` |

## Keeping it running

A start page has to be there whenever the browser is. This runs it in the background from login on, and restarts it if it stops: a systemd user unit on Linux, a launchd agent on a Mac.

```sh
bun run service:enable
```

| Command                                 | What it does                          |
| --------------------------------------- | ------------------------------------- |
| `bun run service:status`                | says whether it's running             |
| `bun run service:logs`                  | follows what it prints                |
| `bun run service:reload`                | restarts it                           |
| `bun run service:stop`, `service:start` | stops it for now, and starts it again |
| `bun run service:disable`               | stops it and takes it out of login    |

That runs it on port 8033 with the usual file. For others, enable it with options of your own, the file's after `--`:

```sh
bunx vbc-service enable --port 9000 -- --database /home/you/bookmarks.json
```

On a Linux computer no one logs in to, `loginctl enable-linger` keeps it running without a login.

To update it:

```sh
git pull
bun install
bun run deploy    # rebuilds the page and restarts the service
```

On a Mac, versions before this used another name for the service. If you enabled one of those, unload it first: `launchctl unload ~/Library/LaunchAgents/com.justfatlard.home-page.plist`.

## Making it your start page

Use `http://localhost:8033`, or the computer's name in place of `localhost` from another device.

- **Chrome:** in Settings, **On startup**, choose **Open a specific page or set of pages** and add the address. For the home button, turn on **Show home button** under **Appearance** and give it the address too.
- **Firefox:** in Settings, **Home**, set **Homepage and new windows** to **Custom URLs** and enter the address.

Those cover new windows and the home button. Neither browser lets you choose the address of a new tab in its settings; an extension that sets the new tab page can.

## Who can reach it

**Anyone on your network, with no password.** Whoever opens it can read, change and delete your bookmarks. That suits a home network. Don't open its port to the internet.

It answers to `localhost`, to an address such as `192.168.1.20`, to a computer's bare name, and to names kept for private networks, such as `.local`, `.lan` and `.home.arpa`. It refuses any other name, so a website can't point a name of its own at your home-page and read it. It also means home-page won't work behind a proxy under a public name such as `home.example.com`.
