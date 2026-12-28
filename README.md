# Supercase

All the reactive fonts, in one.

![Typing into Supercase. Typos turn into the right word, a cuss word, an email address and a password blur, AI slop and spam get a squiggle, and a dangerous command turns red. A button then shows what was really typed, two switches turn their part off and on, and a word added by hand lights up in blue. At the end the font is downloaded, and the steps to install it open by themselves.](.github/demo.gif)

A reactive font changes what you see based on what you type. It can blur a cuss word, fix a typo or flag a dangerous command. No app and no script is involved, because the rules live inside the font file. People have been making brilliant ones, each with a single trick. Supercase puts the tricks into one font and lets you pick which ones you want.

| Part | What you see | Who did it first |
|---|---|---|
| Cuss words | Blurred, including `sh!t` and `f**k` | [Childsafe](https://github.com/therealharpaljadeja/childsafe), Harpal Jadeja |
| Private details | Emails, phone, card and ID numbers blurred | [Cloaked Sans PII](https://cloaked.com/cypher-pii), Abhijay |
| AI slop | Squiggle under what chatbots say, em dashes too | [Slop Sans](https://github.com/context-dot-dev/slopsans), Michael Chomsky |
| Typos and grammar | The right spelling, with a thin line under each fix | [Geist Auto and Geist Proof](https://github.com/samschooler/geist-auto), Sam Schooler, and [Stet](https://github.com/EveryInc/stet), Every |
| Dangerous commands | Highlighted | [Uh-Oh Mono](https://github.com/MaqaKh/uh-oh-mono), megadjou |
| Keys and passwords | Blurred | [Smart Fonts](https://github.com/blakecyze/smart-fonts), Blake Cyze |
| Spam phrases | Squiggle | [Sans Spam](https://danilowoz.com/sans-spam), Danilo Woznica |
| Big numbers | `1234567` shown as 1,234,567 | [ThousandType](https://github.com/paulirish/ThousandType), Paul Irish |
| Code colors | Strings, comments, keywords and numbers colored | [Geist Mono Highlight](https://geist-mono-highlight.vercel.app), Shu Ding |
| Your own words | Marked or blurred, your choice | [Voice Font](https://fonts.arman.wtf/voice/), Arman |

The ideas are theirs. The code and the word lists here were written from scratch.

## Using a font

- **Download font** gives you a TTF to install on your computer.
- **Web font** gives you a WOFF2 for your own site.
- **Chrome extension** shows every website in your font. Behind its icon in the toolbar is a menu with the letters, a switch for the website you are on, and one for each part. The arrow next to a part opens its looks and colors. Everything you pick changes the pages you have open right away. In code and where you type, typo fixes and commas are off, and code colors only show in code. Words of your own come from the page, so after changing those, download it again and load the new folder. It replaces the one you have, and the websites you switched off stay off. It stays out of private windows, and it needs Chrome 126 or newer, or another browser built on that.

Your own words go into **Download font** only, unless you tick the box that puts them in the other two as well.

Every part has an off switch inside the finished font, for places where you want it to stop:

```css
/* cv01 keys · cv02 private details · cv03 cuss words · cv04 commands · cv05 your own words
   cv06 typos · cv07 slop · cv08 spam · cv09 big numbers · cv10 code colors */
pre { font-feature-settings: "cv06" 1, "cv09" 1; } /* no typo fixes or commas in code */
```

### Where it works

| Where | How |
|---|---|
| Chrome | The extension on every website, or the web font on your own site |
| Safari and Firefox | The web font on your own site. Safari doesn't let websites use installed fonts |
| Cursor and VS Code | Download the Mono one, install it, and put its name first under **Editor: Font Family**, as in `Supercase Mono, Menlo, monospace`. You don't have to turn on ligatures |
| Other Mac apps | Install it and pick it, if the app has a font menu |
| Terminals, Slack and Google Docs | It won't work. Terminals draw letters one at a time, and the other two only offer their own fonts |

Nobody has tried it on Windows yet.

### What gets hidden after "password:"

The next word, or everything up to the closing quote mark if there is one. After `seed phrase:` or `passphrase:` it is the rest of the line. "My password is" works too. An ordinary word after a label gets hidden as well, unless it is one of these:

- **Something people write there**, such as "required", "wrong" or "8 characters or more", and types such as `string`. The lists are in `src/parts/lists/secrets.ts`.
- **A variable or a placeholder**, such as `${DB_PASSWORD}`, `$pw`, `{{ password }}` or `<password>`. A real password that looks just like one stays readable too.
- **Code without digits**, such as `password==abcdef`, `password=>abcdef` or `Password::abcdef`.
- **Rules and types in code**, such as `password: required|min:8` or `password: (bool)value`. Whatever is written right behind one stays readable too.
- **One to three signs in quotes and nothing else**, as in `password: "##"`.

A few words may come in between, as in `the password for the staging site is Kd82-xq`, `a password such as Kd82-xq` or `Password (work laptop): Kd82-xq`. What follows then needs a digit in it, or one of the signs `#@$%^&*`, so "the password for the site is wrong" stays readable. Lists have commas too, so between two commas it has to look like a password all by itself: `the password, K9$pWt2Lm!8, is new` works, and `the password, hunter2, is new` doesn't.

Some labels turn up in too many other places. After `pass:`, `secret:`, `token:`, `passwords:` and "your code is", and in tables, what follows is only hidden when it has a digit in it, or a sign such as `#` or `@`. A setting in capitals, such as `TOKEN=`, counts like `password:` does.

## How well it works

These numbers come from running the finished font over public test texts. All of them are rounded down, and `test/numbers.ts` counts them again on your own computer.

**Private details and passwords.** [Nemotron-PII](https://huggingface.co/datasets/nvidia/Nemotron-PII) is a set of documents that NVIDIA made up, with every private detail in them marked. One half was used to find gaps in the rules. This is the other half, 100,000 documents. They were counted twice: with every paragraph on one line, and wrapped into lines of 75 letters, like in a narrow column or a post on X.

| What | Hidden completely | In lines of 75 letters |
|---|---|---|
| IP addresses (IPv4) | all 6,078 | all |
| Social Security numbers | 99.7% of 6,062 | 93.1% |
| Email addresses | 99.4% of 53,746 | 98.9% |
| Card numbers | 98.7% of 12,863 | 84.1% |
| Phone numbers, American or with a + in front | 98.7% of 25,617 | 89.7% |
| Phone numbers written any other way | 0.1% of 4,736 | 0.1% |
| API keys | 90.1% of 4,667 | 47.1% |
| PINs | 87.7% of 6,456 | 79.1% |
| Passwords | 86.6% of 6,982 | 70.4% |
| Security codes on cards | 50.8% of 4,843 | 46.1% |

The second number is lower because the font reads one line at a time. When a password or key lands on the next line, away from its label, nothing says what it is anymore. API keys are long, so that happens to them the most.

In passwords and keys every sign counts, so a `!` that shows makes it a miss. An API key may go on showing how it starts, such as `sk-`. Names, street addresses and birth dates are marked in those documents too, and Supercase doesn't look for them.

**False alarms.** In four million words written by people, it hid 55 private details, and every one was a real phone number or email address. The part for keys and passwords hid six words it shouldn't have. Of the 235,976 words in the dictionary that comes with a Mac, 98 get blurred as cuss words. About a quarter of those are harmless and rare, such as "twattle".

**AI slop.** Texts by GPT-4o get 16 times as many squiggles as texts by people: 6.77 per 1,000 words against 0.41. Three or more in a text of about 500 words turned up in 55.1% of the ones by GPT-4o, 23.2% of the ones by Llama 3 70B and 0.8% of the ones by people. So a lot of squiggles means something, and none means nothing. This is a list of phrases, and it also has the ones that posts hyping AI on X are made of, such as “goldmine” and “bookmark this”. If you want a detector, [Slop Sans](https://github.com/context-dot-dev/slopsans) is far better at that.

The texts by people and by chatbots are from [HAP-E](https://huggingface.co/datasets/browndw/human-ai-parallel-corpus) (Reinhart and others, 2024).

## What it can't do

- **It hides things on screen only.** Copying the text gives back the original. It protects you from people glancing at your screen, and from nobody else. The smudge is as long as what it hides, and in Safari you can see where the words in a hidden phrase end.
- **Your own words are inside the font file.** Anyone who has the file can get them out, so don't add real passwords or private names. To take a word out, make the font again without it.
- **Websites can tell that you use it.** With the Chrome extension on, any website you open can draw text in the font and read the style rules on its page. That shows it which parts are on and which looks and colors you picked. The more unusual your picks, the easier it is to recognize you on another website. The fonts and the extension's ID are the same for everyone, unless your own words are in there. A website can also switch parts off on its own pages. Switching the extension off for a website takes the font away there, but it doesn't hide that you have it, because the website can still ask your browser for the font files. And if your own words are in them, it can try words one after the other, thousands a second, to find the ones on your list. So your own words stay out of the extension and the web font unless you tick the box that adds them. A font you installed can be tested in the same way, except in Safari, which doesn't let websites use installed fonts.
- **It changes what you see.** A typo can look fixed, and a long number gets commas, even a six-digit code that stands on its own. That also happens in a few text boxes and editors that a website builds itself. Switch the extension off on websites where every character counts, such as your bank: click its icon there and flip the switch at the top. A frame that comes from another website goes by the switch of that website. A window without an address, such as one that a website fills in itself, has no switch of its own, and a frame without one may need a reload before it follows a flip.
- **Some websites keep their own font.** The extension can't get past every style rule, it doesn't reach into web components that set a font of their own, and a few websites stop its font from loading. Nothing is hidden there, even though the switch says it's on.
- **It has one weight.** Browsers thicken it for bold text. Text that is only a little bolder looks regular, so with the extension some headlines are lighter than you're used to.
- **It reads one line at a time.** Where a line wraps, the rest is read on its own. A password or key that lands on the next line, away from its label, stays readable, and so does the second half of a card number. The numbers above show how often. A password on the line below its label can be missed too, and in Chrome and Firefox one that comes after a tab. Some websites also cut long words into pieces, and then each piece is read on its own. The extension undoes that in Gmail.
- **It finds one password per label.** In `password: hunter two` only the first word is hidden, and in `passwords: hunter2, monkey1` only the first one.
- **Adding a label can get ahead of it.** In Chrome, if you put `password:` in front of a plain word that is already there, or take out what is between the two, the word can stay visible until you type next to it. After `seed phrase:` that goes for every word but the first, and after "the password for" it goes for the whole sentence. In front of something with more than 60 letters and no space, the end can stay visible in the same way. Typing the label first works.
- **It works from lists and shapes.** It doesn't know names or street addresses, it only knows English, and it will be wrong sometimes. It misses codes without digits ("Your code is KXQZPT"), codes that come first ("482913 is your code"), addresses written out ("nick at example dot com"), phone numbers such as 555-0132, 020 7946 0958 and 06 12 34 56 78, and IPv6 addresses. It knows many ways to write down a password, and not all of them: `mysql -pKd82xq`, `redis-cli -h my-host -a Kd82xq`, `Recovery phrase - …` and `seed phrase for metamask is …` stay readable. Hiding stops at an emoji or a letter from another alphabet, such as Cyrillic.
- **Very long paragraphs are slow.** In Chrome, a keystroke takes about 5 ms in a paragraph of 2,000 letters and 50 ms in one of 20,000. With code colors it is about 25 ms and 790 ms, which is why that part is off unless you switch it on. What counts is the distance between line breaks, so ordinary code is fine. A paragraph of 10,000 letters that is nothing but email addresses, numbers, labels or pieces of them ("password: password:", "AccountNumberAccountNumber", "conecone") or loose signs (": : :") takes one to three and a half seconds to appear, and twice the length takes four times as long.

## Privacy

Fonts are built in your browser. The page sends nothing you type anywhere, and its content policy blocks it from reaching any other server. Your choices and your own words are kept in your browser's storage, and **clear them** removes the words again. The link in the address bar holds your choices and colors, never your words. Opening somebody else's link doesn't replace what you saved, and it leaves your own words off.

The extension is allowed to change every website, because that is what it is for. All it adds to them is style rules and fonts, and none of its code runs inside a website. The browser tells it when a page opens, which Chrome calls "Read your browsing history" on the extension's details page. It uses that to give the page the colors you picked, and to bring it up to date when you go back to it. It keeps no list and sends nothing anywhere, and its policy keeps its own pages from loading or calling anything outside its folder. What you pick, and where you switch it off, stays in your browser. [PRIVACY.md](PRIVACY.md) has the short version, with a reason for each permission.

## Hosting it yourself

`npm run build` puts the finished page in `dist`. It is all plain files, so any web host will do. `vercel.json` lists the headers to send, and `npm run preview` sends the same ones.

To put it in a folder of a website you already have, say where it will live and where the files go. Links and shared pictures then use that address. In that website's settings, the paths from `vercel.json` need the folder in front of them. Everything else on that domain can read what the page keeps in your browser, your own words too, so only put it next to things you trust. `WEBSITE` runs the tests on the copy in its folder `supercase`, with that website's own `vercel.json`:

```sh
SITE=https://my-site.com/supercase npm run build -- --outDir ../my-site/supercase --emptyOutDir
WEBSITE=../my-site npx vitest run test/host.test.ts && WEBSITE=../my-site node test/page.mjs
```

One of the headers matters more than the rest. The web font packer makes code as it runs, so it works in a worker with a policy that lets it do that and reach nothing. A worker doesn't follow the policy of its page, so this has to be a header on the worker's own file:

```
/assets/pack.worker-*.js
  Content-Security-Policy: default-src 'none'; script-src 'unsafe-eval'; frame-ancestors 'none'
```

Send only this policy for that file, because the page's own would stop the packer. If the header is missing or allows anything more, the page refuses to make web fonts, and everything else still works. To check a site that is live:

```sh
curl -sI https://your-site/assets/$(basename dist/assets/pack.worker-*.js) | grep -i content-security-policy
```

## Working on it

```sh
npm ci --ignore-scripts
npm run dev
npm test                                  # every part, alone and together, the off switches, and thousands of edits
npm run build && npm run test:browser     # types into the page, tries every download and looks for hidden text, in Chromium, WebKit and Firefox
node test/speed.mjs                       # how long a keystroke takes in a very long paragraph. Run it on its own
bun test/corpus.ts all some-book.txt      # lists everything each part marks in real writing
bun test/numbers.ts some-folder           # the numbers above. test/numbers.py says which files it needs
node tools/store.mjs                      # makes the extension for the Chrome Web Store
SEED=5 LINES_EACH=60000 npx vitest run test/attack.test.ts   # hides made-up passwords. Each seed makes other ones
```

- `src/parts` is what each part looks for. Keys and passwords have a file of their own, `secrets.ts`, and the word lists are in `src/parts/lists`.
- `src/engine` turns that into font tables. It writes them directly, so the new font is there about 70 ms after you flip a switch in Chrome.
- `src/extension` is what runs in the extension. It is plain JavaScript that goes into the download the way it is, so everyone can read what they install. `src/app/extension.ts` adds the rest: the fonts, the style rules and the manifest. After a change to `icon.svg`, `node tools/icons.mjs` makes the icons again.
- `tools/store.mjs` makes the one for the Chrome Web Store, as a package and as a folder to try out, both in `store`. It is the same extension, except that it starts without any website and asks where it may work.
- `tools/make_base.py` prepares the letters once: marked, blurred and underlined copies of Geist. Run it with `tools/base.sh`, which needs [uv](https://docs.astral.sh/uv/) and uses the exact packages in `make_base.py.lock`. The result is in `src/base`, so you only need this to change how things look. On another system the blurs can come out a little different. Each font goes with the JSON file next to it, and the page refuses two that don't belong together.

GitHub runs the tests on Linux for every pull request, except the one for speed.

Type into a real text box when you test a change. Chromium shapes text piece by piece while someone types, so a rule can work on a finished page and still do nothing in a text field. `test/typist.ts` copies how Chromium does this, so `npm test` catches most of these. The lines under `typedOnly` in `test/lines.json` are only right when they are typed from left to right, for the reason above about adding a label.

## Reporting a problem

Found something that should be hidden and isn't? Open an issue with a made-up example, never with a real password. If it could put people at risk, use **Report a vulnerability** under **Security** instead. Those reports stay private.

## Licenses

The code is [MIT](LICENSE). The letters are based on [Geist](https://github.com/vercel/geist-font), and the fonts you download are under the [SIL Open Font License](public/OFL.txt). The notices for everything the page includes are in [NOTICES.txt](public/NOTICES.txt).
