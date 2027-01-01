# How the site is built

This page describes the code as it is today: which part does what, where things are kept, and what
happens when a person signs in, saves an app or presses Generate. The reasons behind these choices
are in the design repo, in
[section 3 of the UI spec](https://github.com/YetAnotherJonWilson/appspec-design/blob/main/builder/ui-spec.md),
and the calls made while building are in its
[build log](https://github.com/YetAnotherJonWilson/appspec-design/blob/main/notes/build-log.md).

`npm run check:docs` checks this page against the code. It fails when a file named here no longer
exists, or when the table of addresses in part 4 differs from what `src/ui/routes.ts` does.

Some words used throughout:

- **AppSpec**: the description of one app (its data, components and pages) that the wizard builds up
  from a person's answers, and that the generator turns into a working app.
- **The person's account**: the storage each atproto user has on a server of their choice. What is
  saved there is a **record**, and it belongs to them.
- **Handle**: an account's readable name, such as `alice.example.com`. The account's permanent id is
  its **DID**.
- **Lexicon**: the published definition of a kind of record.
- **The worker**: the one small server program the site has, run by Cloudflare.

## The site in one picture

Almost everything happens in the person's browser: the questions, the drawing of the app, and even
the building of the finished app. The browser talks to the person's own server directly. The worker
hands out files, and does the two jobs a browser can't be trusted with: publishing lexicons under
starting.place's name, and putting an app online.

```mermaid
flowchart LR
  subgraph browser["The person's browser"]
    ui["The page<br>src/ui/"]
    engine["The question engine<br>src/engine/"]
    generator["The generator<br>src/generator/"]
    net["Sign-in, saving, requests<br>src/net/"]
    ui --> engine
    ui --> generator
    ui --> net
  end
  worker["The worker<br>worker/"]
  person[("The person's own server")]
  account[("starting.place's account<br>published lexicons")]
  storage[("Cloudflare file storage<br>built apps")]
  net -- "sign-in, saved apps" --> person
  net -- "publish, deploy" --> worker
  worker --> account
  worker --> storage
```

## 1. What the worker does with a request

Every request reaches the worker first (`worker/index.ts`), which checks the host, then the address.

```mermaid
flowchart LR
  request(["A request"]) --> www{{"Does the host<br>start with www?"}}
  www -- yes --> bare["Redirect to starting.place"]
  www -- no --> app{{"Is it a built<br>app's host?"}}
  app -- yes --> serve["That app's files<br>worker/apps.ts"]
  app -- no --> address{{"Which address?"}}
  address --> meta["/client-metadata.json<br>What the site asks for at sign-in<br>src/net/scopes.ts"]
  address --> garden["/lexicon-garden/…<br>Passed on to lexicon.garden<br>worker/index.ts"]
  address --> did["/.well-known/did.json<br>The site's own identity<br>worker/index.ts"]
  address --> publish["/api/publish<br>Publish one lexicon<br>worker/publish.ts"]
  address --> deploy["/api/deploy and /api/undeploy<br>Put an app online, or take it down<br>worker/apps.ts"]
  address --> old["/apps/…<br>Redirect an old app address<br>worker/apps.ts"]
  address --> libs["/gen-libs/…<br>Libraries the built apps share<br>scripts/pack-libs.ts"]
  address --> page["Anything else<br>The page and its files<br>index.html"]
```

- A built app's host is one level under the site's: `recipe-box--alice.starting.place`. Each app has
  a host of its own because a browser keeps sign-ins per host, so no app can reach another app's
  sign-in, or the wizard's. `src/net/app-address.ts` works these names out for both the page and the
  worker.
- On an app's host the worker serves that app's files and nothing of the wizard's. The one address
  it answers itself is the app's own `/client-metadata.json`, built from what the app was allowed
  to save when it was deployed.
- `/client-metadata-compat.json` is a second copy that asks for broader access, for servers too old
  to accept the narrow one.
- The two `/api/` jobs check who is asking (`worker/service-auth.ts`, `worker/identity.ts`). Part 5
  says how.
- "Anything else" includes addresses no file matches. The page is sent for those too, and works out
  for itself what to show (part 4).
- On the way out the worker adds page loads, of the site and of built apps, and the calls to publish,
  deploy and undeploy to that day's totals (`worker/count.ts`). Only the totals are kept: nothing about
  a single visit, a person or an app.
- Errors are logged, requests are not (`wrangler.jsonc`), since a log of requests would hold visitors'
  IP addresses.

There are two copies of all this, each with its own worker, file storage and database of counts: the live site,
from the `main` branch, and a test copy at staging.starting.place, from the `staging` branch.
`wrangler.jsonc` describes both.

## 2. The folders, and which may use which

An arrow means "uses code from". A dotted arrow means it uses only type definitions, which are gone
once the code runs. `src/types/` holds nothing but type definitions; every folder uses it except
`src/net/` and `worker/`, so it is left out.

```mermaid
flowchart TD
  ui["The page: everything drawn<br>src/ui/"]
  driver["Runs the engine with no browser<br>src/driver/"]
  engine["Decides the next question,<br>takes each answer<br>src/engine/"]
  templates["The questions and their words<br>src/templates/"]
  generator["Turns an AppSpec into an app<br>src/generator/"]
  net["Sign-in, saving, requests<br>src/net/"]
  worker["The server program<br>worker/"]
  ui --> engine
  ui --> templates
  ui --> generator
  ui --> net
  driver --> engine
  driver -.-> templates
  engine <--> templates
  generator --> engine
  generator --> net
  net --> engine
  net -.-> generator
  worker --> net
```

**The one import rule:** `src/engine/`, `src/templates/`, `src/types/` and `src/driver/` never import
from `src/ui/`. `scripts/check-imports.mjs` fails if one does. It means the engine runs without a
browser, which is how it is tested: `src/engine/replay.ts` answers its questions from a script and
compares the result with a worked example in `fixtures/`. The engine also never calls the network;
whatever a question needs looked up, the page fetches and hands in (`src/ui/lookups/`).

| Folder | What is in it | Start reading at |
| --- | --- | --- |
| `src/types/` | The AppSpec's types | `src/types/appspec.ts` |
| `src/templates/` | One file per question, and the site's wording | `src/templates/index.ts` |
| `src/engine/` | What to ask next, taking an answer, checking the whole AppSpec | `src/engine/engine.ts` |
| `src/driver/` | The engine from the command line, `npm run wizard` | `src/driver/driver.ts` |
| `src/generator/` | The built app's files, its lexicons and its look | `src/generator/project.ts` |
| `src/net/` | Everything the page says to a server, and test stand-ins for it | `src/net/auth.ts` |
| `src/ui/` | The page | `src/ui/main.ts` |
| `src/ui/controls/` | One file per kind of control a question's card can hold | `src/ui/controls/index.ts` |
| `src/ui/map/` | The app diagram beside the questions | `src/ui/map/data.ts` |
| `src/ui/layout/` | Arranging a page's components | `src/ui/layout/editor.ts` |
| `src/ui/forms/` | Adding and changing items without the questions | `src/ui/forms/inline.ts` |
| `src/ui/dashboard/` | A signed-in person's list of apps | `src/ui/dashboard/dashboard.ts` |
| `src/ui/styles/` | The site's styles; one file sets every color and size | `src/ui/styles/theme.css` |
| `worker/` | The server program | `worker/index.ts` |
| `scripts/` | Jobs run by hand or at build time | `scripts/pack-libs.ts` |
| `public/preview/` | The two design previews, made from the design repo's drawings | `scripts/make-previews.py` |
| `e2e/` | The browser tests | `e2e/support/helpers.ts` |

## 3. Where things are kept, and by which file

```mermaid
flowchart TD
  subgraph memory["In the open page: gone when it closes"]
    doc["The app being made, and<br>what has been asked<br>src/engine/engine.ts"]
    back["The steps Back can undo<br>src/ui/back-stack.ts"]
    session["The page's hold on both<br>src/ui/session.ts"]
    session --> doc
    session --> back
  end
  saver["Saves after each change<br>src/net/saver.ts"]
  session --> saver
  subgraph kept["In this browser"]
    one["One app, when not signed in<br>src/net/browser-store.ts"]
    signin["The sign-in itself<br>src/net/auth.ts"]
    pending["What a sign-in<br>was started for<br>src/ui/pending-sign-in.ts"]
  end
  subgraph account["In the person's account"]
    designs[("Each app, as one record<br>src/net/repo.ts")]
  end
  subgraph ours["Kept by the site"]
    lexicons[("Published lexicons<br>worker/publish.ts")]
    apps[("Built apps' files and addresses<br>worker/apps.ts")]
    totals[("Daily totals of page loads<br>and calls<br>worker/count.ts")]
  end
  saver -- "not signed in" --> one
  saver -- "signed in" --> designs
```

- **The engine owns the app being made.** The page keeps no copy: after every step it asks for the
  current state and draws from that (`src/ui/workspace.ts`).
- **Back lives only in memory.** It is emptied by any change made outside a question's card, since
  going back past such a change would undo it unseen.
- **In the person's account**, each app is one `place.starting.appDesign` record: the AppSpec, what
  has been asked so far, and the last build. `lexicons/place/starting/appDesign.json` defines it and
  `src/engine/record.ts` reads and writes it, bringing records saved by older versions up to date.
  A record holds at most 500,000 bytes.
- **Lexicons** are records in starting.place's own account, each with a DNS entry that says where to
  find it.
- **A built app** is a folder of files in Cloudflare's file storage, beside a note of who owns its
  address and which folder is the current one.

The site's one database holds the daily totals and nothing else. The site keeps nothing about a person
until they publish a lexicon or deploy an app.

## 4. The pages

The address and whether the person is signed in decide what is shown. `index.html` loads
`src/ui/main.ts`, which starts `src/ui/page.ts`. That finds out who is signed in, then asks
`src/ui/routes.ts`, which knows seven pages:

| Address | Not signed in | Signed in |
| --- | --- | --- |
| `/` | `landing` | `dashboard` |
| `/build` | `browser-app` | `dashboard` |
| `/build/<key>` | `sign-in-to-open` | `app` |
| `/privacy` | `privacy` | `privacy` |
| anything else | `not-found` | `not-found` |

`<key>` is the key of the app's record in the person's account.

```mermaid
flowchart LR
  start["Who is signed in?<br>src/ui/page.ts"] --> routes{{"Which page?<br>src/ui/routes.ts"}}
  routes -- "landing" --> landing["The two doors, and<br>the sign-in cards<br>src/ui/landing.ts"]
  routes -- "sign-in-to-open" --> landing
  routes -- "not-found" --> landing
  routes -- "privacy" --> privacy["What the site keeps<br>src/ui/privacy.ts"]
  routes -- "dashboard" --> dashboard["The person's apps<br>src/ui/dashboard/dashboard.ts"]
  routes -- "app" --> open["Fetch the app's record<br>src/ui/dashboard/open-app.ts"]
  routes -- "browser-app" --> builder["The builder<br>src/ui/builder.ts"]
  open --> builder
  personal["The dashboard with<br>apps running on it"]:::unbuilt
  public["A person's public page,<br>/@handle"]:::unbuilt
  library["The library of other<br>people's apps"]:::unbuilt
  classDef unbuilt stroke-dasharray: 6 4
```

Inside the builder, `src/ui/workspace.ts` draws the open question's card, the lists and the diagram.

**Dashed boxes are designed but not built.** Until they are, `/@handle` shows the not-found page and
the dashboard only lists apps.

- The landing changes when this browser already holds an app: the builder opens behind a card that
  offers to sign in or carry on.
- The privacy page is shown without asking who is signed in, so reading it contacts no one's server.
  Its words are in `src/templates/privacy-words.ts`, to change whenever what the site keeps changes.
- A signed-in person at `/build` is sent to `/`, since that address names none of their apps.
- A record that is missing gets the not-found page. One that can't be read gets a page saying why,
  with the record to download.
- The browser's back and forward buttons load the address they reach from scratch.

## 5. What happens when…

### …a person answers a question

```mermaid
flowchart LR
  next["Pick the next question<br>src/engine/worklist.ts"] --> card["Draw its card<br>src/ui/card.ts"]
  card --> answer["Copy the state,<br>hand the answer in<br>src/ui/session.ts"]
  answer --> take["Check it, change the app,<br>check the whole app<br>src/engine/engine.ts"]
  take -- "accepted" --> redraw["Draw everything<br>again, and save<br>src/ui/workspace.ts"]
  take -- "refused" --> restore["Put the copy back,<br>say why on the card<br>src/ui/session.ts"]
  redraw --> next
  restore --> card
```

One question can take several small cards, described in `src/templates/cards.ts`; the engine hears
only the finished answer. After each answer it goes through every question again to see which the app
now calls for.

Changes made outside a card (editing on the diagram, deleting, "Edit as text") go in one way too:
`src/ui/changes.ts` hands the changed AppSpec to `src/engine/door.ts`, which checks all of it before
taking any of it.

### …they sign in

```mermaid
flowchart LR
  card["Type a handle<br>src/ui/landing.ts"] --> leave["Leave for the<br>person's server<br>src/net/auth.ts"]
  leave --> server[("Their server asks<br>them to approve")]
  server --> back["Come back, find<br>out who it is<br>src/ui/page.ts"]
  back --> move["Move the app kept in this<br>browser to their account<br>src/ui/new-app.ts"]
  move --> show["Go on with what the<br>sign-in was for<br>src/ui/pending-sign-in.ts"]
```

The worker's only part is the file that says what the site asks for. It isn't told who signed in.

### …the app is saved

```mermaid
flowchart LR
  change["Any change to the app<br>src/ui/session.ts"] --> wait["Wait 1.5 seconds<br>for more changes<br>src/net/saver.ts"]
  wait --> where{"Signed in?"}
  where -- no --> browser["Keep it in this browser<br>src/net/browser-store.ts"]
  where -- yes --> repo["Write the record, naming<br>the version last seen<br>src/net/repo.ts"]
  repo -- "saved" --> mark["Show Saved<br>src/ui/save-mark.ts"]
  repo -- "changed elsewhere" --> choose["Offer Reload or Overwrite<br>src/ui/save-mark.ts"]
```

Naming the version last seen is what stops two open tabs from silently overwriting each other. A
save that couldn't reach the server is tried again when the connection returns.

### …they press Generate

```mermaid
flowchart LR
  ask["Say what will happen<br>src/ui/generate-dialog.ts"] --> steps["Run the steps in order<br>src/ui/generate-run.ts"]
  steps --> one["1. Publish new lexicons<br>worker/publish.ts"]
  one --> two["2. Build the app's files,<br>in the browser<br>src/generator/"]
  two --> three["3. Deploy them<br>worker/apps.ts"]
  three --> four["4. Download them<br>src/ui/zip.ts"]
```

- The dialog lists the lexicons it will publish and warns when a change would break data people have
  already saved (`src/generator/breaking.ts`).
- The build makes two sets of files: the project a developer would want, which is the download, and
  a copy a browser can run as it is (`src/generator/deployed.ts`), which is deployed.
- Each step has a time limit. Retry goes on from the step that failed, and repeating a step is safe.
- A person who isn't signed in gets the download only.

**Proving who is asking.** For steps 1 and 3, `src/net/generate.ts` gets a short-lived token from the
person's own server, good only for this site and this one job. The worker checks its signature
against the key in the person's public identity document, and that their handle really leads back to
that account (`worker/service-auth.ts`, `worker/identity.ts`).

**Publishing** (`worker/publish.ts`) accepts only a name under the caller's own handle, writes the
lexicon into starting.place's account and adds its DNS entry. Whatever is already there is skipped.

**Deploying** (`worker/apps.ts`) finds the app's address, or claims one. It writes the files into a
new folder, then points the address at that folder in one write. A visitor gets the whole old version
or the whole new one, never a mixture. Deleting an app on the dashboard takes the deployed copy down
first, then deletes the record.

### …someone opens a built app

A built app doesn't need the wizard's page or its engine. The worker serves its files, and it loads
the few libraries every built app shares from the site's `/gen-libs/`. It has its own sign-in, and
reads and writes its records straight from its user's own account. The code it runs comes from
`src/generator/templates/`.

## 6. Patterns that repeat

| Pattern | Why | One example |
| --- | --- | --- |
| A question is data: when to ask, what to show, what the answer changes | The engine needs no code of its own per question | `src/templates/t7-cardinality.ts` |
| One table holds every kind of control | The type check fails if a kind has no entry | `src/ui/controls/index.ts` |
| Words are kept apart from drawing | Wording can change without touching the page's code | `src/templates/page-words.ts` |
| Draw from the current state, keep no copy | Two copies can't disagree | `src/ui/workspace.ts` |
| Copy the state first, put it back on a refusal | A half-made change is never left behind | `src/ui/session.ts` |
| One way in for changes made outside a card | Every such change gets the same checks | `src/engine/door.ts` |
| A refusal is a list of places and sentences | The page can show each problem where it belongs | `src/engine/problems.ts` |
| The steps are one file, their drawing another | The steps are tested without a page | `src/ui/generate-run.ts` |
| Server failures are returned, not thrown | The caller has to handle them | `src/net/generate.ts` |
| Each server the page writes to has a stand-in for tests | The browser tests need no real account | `src/net/fake.ts` |
| Page and worker share one file where they must agree | The two can't drift apart | `src/net/app-address.ts` |
| A step can be repeated safely | Retry needs no undo | `worker/publish.ts` |
| Write the whole new version, then switch once | Nobody sees half a deploy | `worker/apps.ts` |
| Saved records carry a version number | Old saves still open | `src/engine/record.ts` |
| Worked examples are replayed through the engine | A change to a question shows up as a changed app | `src/engine/replay.ts` |

## Outside services

| Service | What for | Called from |
| --- | --- | --- |
| The person's own server | Sign-in, saved apps, proof of who is asking | `src/net/auth.ts`, `src/net/repo.ts` |
| Bluesky's public API | Names while typing a handle; the handle of whoever signed in | `src/ui/handle-suggest.ts`, `src/net/auth.ts` |
| bsky.social | Finding the account behind a typed handle, at sign-in | `src/net/environment.ts` |
| lexicon.garden | Searching published lexicons, through the worker | `src/ui/lookups/lexicon-garden.ts` |
| LexiStats | The published lexicons used most, to browse and search | `src/ui/lookups/lexistats.ts` |
| The PLC directory | Finding an account's server and public key | `worker/identity.ts`, `src/generator/inlay.ts` |
| Inlay component authors' servers | The definition of a component someone else made | `src/ui/lookups/inlay-components.ts`, `src/generator/inlay.ts` |
| Cloudflare | Runs the worker, stores built apps and the counts, holds the DNS entries, answers DNS lookups | `worker/publish.ts`, `worker/identity.ts`, `worker/count.ts` |
