# Privacy

Supercase is a page that makes fonts, and a browser extension that shows websites in one. Neither of them sends anyone what you read, type or pick. There is no account, no tracking and no advertising.

## The extension

**What it keeps.** The parts you switched on, how they look, their colors, the letters you picked, and the websites you switched it off for. All of that stays in your browser and is gone when you remove the extension.

**What it gets to see.** The address of a page that opens on a website you allowed. It uses that to check if you switched it off there and to give the page the colors you picked, and then it forgets the address. When you click its icon, it sees the address of the page you are on, so that the menu can say which website that is.

**What it doesn't look at.** The text on websites, or anything you type into them. All it adds to a page is a font and style rules. The font does the rest while your browser draws the letters, and none of the extension's code runs on the page.

**What it sends.** Nothing. Its own rules, in `manifest.json`, keep it from loading or calling anything outside its folder.

**What websites can find out.** Any website can tell that you have it. Where it works, a website can also tell which parts are on, and which looks and colors you picked. That can be enough to recognize you on another website.

**What it asks for, and why**

| Permission | What it is for |
|---|---|
| Websites | Showing them in the font. The one for the Chrome Web Store starts without any, and you say which ones. The one you download from the page has all of them from the start |
| `scripting` | Adding the font and its style rules to a page |
| `storage` | Remembering what you picked |
| `activeTab` | Knowing which website you are on when you click the icon |
| `webNavigation` | Hearing that a page opened, so that it gets the colors you picked. The one for the store only asks for this together with every website |

## The page that makes fonts

It makes them in your browser. What you pick and your own words are kept in your browser's storage, and **clear them** removes the words again. The company that hosts the page sees that your browser asked for it, the way it is with every website.

## Google's rules

Supercase follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements.

## Questions

[Open an issue](https://github.com/Nickanbe/supercase/issues). The [history of this page](https://github.com/Nickanbe/supercase/commits/main/PRIVACY.md) shows every change to it.
