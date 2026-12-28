# Using CardStack

## Accounts

An administrator creates an account for each person in **Settings → Household accounts** and gives them the temporary password privately. They choose a new one when they first sign in.

|                                                            | Standard user        | Administrator |
| ---------------------------------------------------------- | -------------------- | ------------- |
| Add, edit and reassign cards, record purchases             | Yes                  | Yes           |
| Delete cards                                               | Their own and shared | Any           |
| Add a retailer                                             | Yes                  | Yes           |
| Edit retailers, categories, accounts, currency and backups | No                   | Yes           |

Everyone sees and manages the same collection. Theme, accent color and visible card details are personal and follow the account.

## Cards

- **Add:** choose a retailer, or create one, and enter the current balance. Everything else is optional.
- **Spend:** record a purchase by amount spent or by the balance that is left.
- **Correct:** use **Adjust balance** to set the right total.
- **Delete:** type DELETE to confirm. Amounts, dates and who made each change stay in the activity history.

Cards with a zero balance stay in the collection. Expiration dates are reminders only. The household currency locks after the first card is added.

Never enter full card numbers, PINs or redemption codes. CardStack rejects long numbers, but it cannot catch every secret.

## Retailers and logos

When the server starts, or a retailer's website is saved, CardStack downloads that website's icon and stores it in the database. Initials show until a logo arrives. Set `CARDSTACK_ICON_DAYS=0` to never contact retailer websites.

You can upload a PNG, JPEG, WebP or SVG up to 1 MiB when creating a retailer. Administrators can replace it later. Only upload logos you have the right to use.

Administrators can also retire a retailer to hide it from new cards, reorder categories, and move a category's retailers before deleting it.

## Install on a phone

This needs [HTTPS](configuration.md#use-it-from-other-devices). On an iPhone, open CardStack in Safari and choose **Share → Add to Home Screen**.

## Offline access

This also needs HTTPS. Turn this on per device in **Settings → Device preferences**. It saves a read-only copy of balances, retailers, categories, owners, card types and last four digits. The copy expires 24 hours after the last sync.

The copy is not encrypted and has no password of its own, so only use it on devices you trust. Sign out or clear it before sharing the device.
