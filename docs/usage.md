# Using CardStack

## Accounts

An administrator creates an account for each person in **Settings → Household accounts** and gives them the temporary password privately. They choose a new one when they first sign in.

|                                                | Standard user        | Administrator |
| ---------------------------------------------- | -------------------- | ------------- |
| Add, edit and reassign cards, record purchases | Yes                  | Yes           |
| Delete cards                                   | Their own and shared | Any           |
| Add, edit and retire retailers                 | Yes                  | Yes           |
| Manage categories, accounts and backups        | No                   | Yes           |

Everyone sees and manages the same collection. Theme and accent color are personal and follow the account. Administrators choose which card fields the household uses in **Settings → Card fields**; removing one keeps the values already saved.

## Cards

- **Add:** choose a retailer, or create one, and enter the current balance. Everything else is optional.
- **Multi-store cards:** for a card that works at several places, such as a restaurant group, choose **Retailers → New retailer**, name it, and add its stores under **Accepted at**. Then pick it like any other retailer. Cards show every store and searching any of them finds the card. A card with stores is always in the **Multi-store** category, so the **Category** filter shows just these. Its own name and color are used for totals and history.
- **Unknown balance:** tick **I don't know the balance** to keep the card anyway. It shows as Unknown and is left out of totals until you open it and choose **Set balance**. Purchases can be recorded after that.
- **Spend:** record a purchase by amount spent or by the balance that is left.
- **Correct:** use **Adjust balance** to set the right total.
- **Delete:** type DELETE to confirm. Amounts, dates and who made each change stay in the activity history.

Cards with a zero balance stay in the collection. Expiration dates are reminders only.

Never enter full card numbers, PINs or redemption codes. CardStack rejects long numbers, but it cannot catch every secret.

## Transactions and settings

Choose **New transaction** on Home or Transactions, then search for a card by retailer, nickname or last four digits. Open **Settings** from your name or initials.

## Retailers and logos

Open **Retailers** in the navigation bar to manage them.

Retailer search also matches nicknames, such as BW3 for Buffalo Wild Wings. Common ones are filled in; edit them under **Also known as**.

When the server starts, or a retailer's website is saved, CardStack downloads that website's icon and stores it in the database. Initials show until a logo arrives. Set `CARDSTACK_ICON_DAYS=0` to never contact retailer websites.

You can upload a PNG, JPEG, WebP or SVG up to 1 MiB when creating a retailer, and replace it later. Only upload logos you have the right to use.

Narrow the list with the **Category** filter. Tap a retailer to edit it, or retire it to hide it from new cards. Administrators can also reorder categories, and move a category's retailers before deleting it.

## Install on a phone

This needs [HTTPS](configuration.md#use-it-from-other-devices). On an iPhone, open CardStack in Safari and choose **Share → Add to Home Screen**.

## Offline access

This also needs HTTPS. Turn this on per device in **Settings → Device preferences**. It saves a read-only copy of balances, retailers, categories, owners, card types and last four digits. The copy expires 24 hours after the last sync.

The copy is not encrypted and has no password of its own, so only use it on devices you trust. Sign out or clear it before sharing the device.
