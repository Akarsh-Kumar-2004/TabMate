# TabMate

**Shared expenses. Smarter settlements.**

TabMate is a web app for splitting costs between friends, flatmates, families and travel groups. You can use the normal interface, type or say what you want ("Add ₹600 for dinner in Goa Trip"), or photograph a bill and tell it who had what.

| Groups | Expenses | Balances | Assistant |
|---|---|---|---|
| ![Groups](docs/screenshots/groups.png) | ![Group expenses](docs/screenshots/group-expenses.png) | ![Group balances](docs/screenshots/group-balances.png) | ![Assistant preview](docs/screenshots/assistant.png) |

## The problem

When a group shares costs, one person pays for dinner, another for the cab, a third books the hotel. Working out who owes whom, and settling it without a tangle of small transfers, gets tedious. TabMate keeps the record, does the arithmetic to the paisa, and suggests the fewest payments that clear everything.

## Features

- Accounts with JWT login, profile photo, and user search for adding members
- Groups with icon or photo, member management, and an activity feed
- Expenses with category, date, payer, description and optional receipt photo
- Four split methods: equal, exact amounts, percentages, and item by item
- Assistant available on every page, by text or voice, with a preview before anything is saved
- Receipt scanner with an editable review step (needs an AI key; otherwise a clearly labelled demo)
- Balances per group and overall, suggested settlements, and a manual "Mark as paid" flow
- Dashboard with totals, monthly spending and category breakdown
- Dark theme by default, light theme in Profile; works on phones and desktops

TabMate records payments. It does not move money.

## Technology

| Layer | Tools |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router, Axios, Context API, Recharts, Lucide |
| Backend | Node.js, Express 5, MongoDB, Mongoose, Zod, Multer, JWT, bcrypt, Helmet |
| AI | Google Gemini (free tier) or Anthropic Claude, both optional, with a built-in rule-based command parser as fallback |
| Voice | Browser Web Speech API (speech-to-text) and speech synthesis (spoken replies) |
| Tests | `node:test`, Supertest, mongodb-memory-server |

## Quick start

You need Node.js 20 or newer. You do **not** need to install MongoDB: if `MONGODB_URI` is empty, the server downloads a MongoDB binary on first run (several hundred MB) and stores data in `server/.data/db`.

```bash
npm run setup     # install server, client and root dependencies
npm run seed      # optional demo data (run while the server is stopped)
npm run dev       # API on :5000, web app on http://localhost:5173
```

Demo accounts after seeding, all with password `demo12345`: `akarsh@`, `rahul@`, `priya@`, `aman@` and `dev@tabmate.demo`.

To run the two halves separately:

```bash
npm run dev --prefix server
npm run dev --prefix client
```

For production, build the client and let the API serve it:

```bash
npm run build
npm start         # set NODE_ENV=production, JWT_SECRET and MONGODB_URI
```

## Environment variables

Copy `server/.env.example` to `server/.env`. Everything is optional in development.

| Variable | Default | Purpose |
|---|---|---|
| `MONGODB_URI` | empty (embedded database) | Your MongoDB connection string |
| `PORT` | `5000` | API port |
| `JWT_SECRET` | generated in development | **Required in production** |
| `JWT_EXPIRES_IN` | `7d` | Login lifetime |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed browser origin |
| `GEMINI_API_KEY` | empty | Free option: turns on AI receipt reading and command understanding |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model; change it if Google retires this one |
| `ANTHROPIC_API_KEY` | empty | Paid alternative to Gemini |
| `AI_MODEL` | `claude-opus-5-5` | Claude model |
| `AI_PROVIDER` | empty | `gemini` or `anthropic`; only needed when both keys are set |

## Deploying

The repo includes `render.yaml` for [Render](https://render.com), with the database on [MongoDB Atlas](https://www.mongodb.com/atlas). Both have free tiers.

1. **Database.** In Atlas, create a free cluster and a database user. Under Network Access allow `0.0.0.0/0` (Render's free tier has no fixed IP), so use a long random password. Copy the connection string and add the database name: `mongodb+srv://USER:PASSWORD@HOST/tabmate`.
2. **App.** Push this repo to GitHub. In Render choose New → Blueprint and pick the repo.
3. **Secrets.** When asked, enter `MONGODB_URI`, and optionally `GEMINI_API_KEY`. `JWT_SECRET` is generated for you.

Render's free service sleeps when idle, so the first visit afterwards takes up to a minute.

## Configuring the AI provider

1. **Free:** create a key at [Google AI Studio](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY`. Free-tier models and limits change, so check the current ones; if the default model stops working, set `GEMINI_MODEL`. On the free tier Google may use your prompts and receipt images to improve its products, so avoid scanning bills you consider private.
2. **Paid:** create a key in the Anthropic Console and set `ANTHROPIC_API_KEY`.
3. Restart the server. It prints which provider it is using, and Profile shows whether AI is on.

| | Without a key (demo mode) | With a key |
|---|---|---|
| Commands | Rule-based parser: handles the common phrasings | The AI model interprets free-form text |
| Receipt scan | Returns **sample items**, labelled as demo. Your image is not read | The AI model reads the photo |
| If the AI call fails | n/a | Commands fall back to the parser and say so; scanning shows an error |

Vendor code lives in `server/src/services/ai/` (`geminiProvider.js`, `claudeProvider.js`), sharing the prompts in `prompts.js`. To add a provider, write a module with the same two functions (`interpretCommand`, `extractReceipt`) and register it in `index.js`. Whatever the provider returns is validated before use, and it never writes to the database.

## Architecture

```
React app ──HTTP/JSON──▶ Express routes ─▶ controllers ─▶ services ─▶ Mongoose models ─▶ MongoDB
                                                            │
                               splitEngine · balanceEngine · settlementEngine   (pure, deterministic)
                               assistantService ─▶ services/ai (Claude or rule parser)
```

- All money is stored and calculated as integer paise.
- The language model only turns text or an image into structured data. That output is checked against a strict schema, and it never touches the database or does the arithmetic.
- Every route except register and login requires a token. Non-members get "not found" for a group.
- Balances are derived from expenses and completed settlements; there is no stored total to drift out of sync.

## Folder structure

```
client/src/
  components/   shared UI, settlement cards, member search
  context/      auth, toasts, data refresh
  features/     assistant/ (chat panel, speech), expense/ (the expense form)
  hooks/  layouts/  pages/  services/  utils/
server/
  src/
    config/  controllers/  middleware/  models/  routes/  utils/  validators/
    services/   engines, business logic, assistant, ai/
  scripts/seed.js
  tests/
```

## Database models

| Model | Main fields |
|---|---|
| User | name, email (unique), passwordHash, avatar |
| Group | name, description, emoji, image, createdBy, members[] |
| Expense | groupId, title, description, category, date, totalAmount, currency, paidBy, splitType, participants[{userId, amount, percentage}], items[], taxAmount, serviceCharge, tipAmount, discountAmount, receipt, createdBy, clientRequestId |
| Expense item (embedded) | name, quantity, unitPrice, totalPrice, assignedMembers[], individualShares[] |
| Settlement | groupId, paidBy, paidTo, amount, status (PENDING / COMPLETED / CANCELLED), note, settledAt, createdBy |
| Activity | groupId, actorId, action, entityType, entityId, metadata |
| Receipt | uploadedBy, groupId, expenseId, fileName, mimeType, mode (ai / demo / attachment), extracted |

## API

All routes are under `/api` and answer `{ success: true, data }` or `{ success: false, error: { message } }`.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `GET·PATCH /auth/me`, `GET /users/search?q=` |
| Overview | `GET /dashboard`, `GET /balances/me`, `GET /notifications` |
| Groups | `GET·POST /groups`, `GET·PATCH /groups/:id`, `POST /groups/:id/members`, `DELETE /groups/:id/members/:memberId` |
| Group data | `GET /groups/:id/balances`, `/activity`, `/receipts` |
| Expenses | `GET·POST /groups/:id/expenses`, `POST /groups/:id/expenses/preview`, `GET·PATCH·DELETE /expenses/:id` |
| Items | `POST /expenses/:id/items`, `PATCH·DELETE /expenses/:id/items/:itemId`, `POST /expenses/:id/calculate-split` |
| Settlements | `GET /settlements`, `GET·POST /groups/:id/settlements`, `PATCH /settlements/:id` |
| Receipts | `POST /receipts/scan`, `/attach`, `/assign-items`, `/confirm`, `GET /receipts/:id/image` |
| Assistant | `GET /assistant/status`, `POST /assistant/interpret`, `POST /assistant/execute` |

Speech is converted to text in the browser, so there is no transcription endpoint.

## How the assistant works

```
text or voice ─▶ interpret ─▶ schema check ─▶ match real groups and people ─▶ preview ─▶ you confirm ─▶ execute
```

- Missing or ambiguous details produce a question ("Which group?"), not a guess.
- Groups and members that don't exist are never invented.
- Anything that changes data shows a preview; deletions are marked as destructive.
- `execute` refuses a request without explicit confirmation and re-checks permissions.

Things to try:

- "Add ₹500 for dinner in Goa Trip"
- "Add ₹300 cab expense paid by Rahul"
- "How much do I owe Rahul?" · "Who owes me money?"
- "How can we settle all outstanding balances?"
- "Create a group called Manali Trip" · "Add Rahul to Goa Trip"
- "Delete the cab expense from Goa Trip"
- While editing a bill: "I had the pizza and coke. Rahul had pasta. Garlic bread was shared by everyone."

## Receipt scanner workflow

1. Pick a group, then take a photo or upload a JPG, PNG or WebP (up to 8 MB).
2. The server extracts merchant, date, items, quantities, prices, tax, charges, discount and total.
3. Review and edit. Uncertain items are highlighted, and a mismatch with the printed total is flagged.
4. Assign items by tapping names, typing, or speaking. This is the same assistant used everywhere else.
5. Check each person's amount and press **Confirm and save**. Nothing is saved before this.

## Item-wise splitting

It works for typed-in bills as well as scanned ones.

1. Each item's price is divided equally among the people assigned to it.
2. Tax, service charge and tip are added, and discount subtracted, in proportion to each person's item subtotal.
3. Leftover paise are handed out by the largest-remainder method, so shares always add up to the total exactly.

| Item | Price | Who |
|---|---:|---|
| Pizza | ₹500 | Akarsh |
| Coke | ₹100 | Akarsh |
| Pasta | ₹400 | Rahul |
| Nachos | ₹300 | Priya, Aman |
| Garlic Bread | ₹400 | Everyone |

With ₹85 tax (5%): Akarsh ₹735.00, Rahul ₹525.00, Priya ₹262.50, Aman ₹262.50. Total ₹1,785.00.

![Item split editor](docs/screenshots/item-split.png)

## Settlement algorithm

A member's net balance is what they paid, minus their share, adjusted for settlements. Positive means they should receive money, and all balances in a group sum to zero.

With *n* people holding a non-zero balance, settling takes *n − k* payments, where *k* is the number of separate subgroups whose balances sum to zero on their own. TabMate finds the largest possible *k* with a bitmask dynamic program, then matches the largest debtor with the largest creditor inside each subgroup. This is exact for up to 16 people with open balances; above that it uses the greedy match, which needs at most *n − 1* payments.

## Testing

```bash
npm test
```

The backend tests cover the split, balance and settlement engines (including paise remainders), the command parser, and API workflows: registration, permissions, all split types, item editing, duplicate submission, receipt scan and confirm, the assistant's preview and confirm steps, and settlements. They use a throwaway in-memory database and never call the AI provider.

The interface was also exercised in headless Chrome at phone and desktop widths. Voice steps there used a **simulated** speech recogniser, so try the microphone yourself in Chrome or Edge.

## Screenshots

| Dashboard (desktop) | Group (desktop) |
|---|---|
| ![Dashboard](docs/screenshots/dashboard-desktop.png) | ![Group](docs/screenshots/group-desktop.png) |

| Settle up | Expense details | Dashboard (phone) | Log in |
|---|---|---|---|
| ![Settle up](docs/screenshots/settle-up.png) | ![Expense details](docs/screenshots/expense-details.png) | ![Dashboard](docs/screenshots/dashboard-mobile.png) | ![Log in](docs/screenshots/login.png) |

## Known limitations

- The Gemini and Claude integrations have only been tested against mocked responses, not the live APIs; everything else was tested in demo mode.
- Voice input depends on the browser. Chrome and Edge support it; Firefox does not. It needs an internet connection and, away from localhost, HTTPS.
- The fallback command parser understands common English phrasings only.
- INR only. No payment processing.
- Members must already have an account; there are no email invitations.
- Receipt images are stored in MongoDB (up to 8 MB each), which fills a free database tier quickly.
- No password reset or email verification.
- `npm audit` reports advisories in the packages behind the embedded development database. Production should use a real `MONGODB_URI`.

## Future improvements

- Invitations by link or email, and password reset
- Multiple currencies with exchange rates
- UPI deep links next to "Mark as paid"
- Recurring expenses and reminders
- Object storage for receipts
- Offline entry as an installable web app

## AI-assisted development

### Code0 activities

None are recorded yet. This codebase was generated with Claude Code, not Code0, so listing Code0 activities here would be inventing them. Add your own as you do them:

| What was requested from Code0 | What it generated or improved | What was reviewed or tested | What changed |
|---|---|---|---|
| | | | |

### Claude Code activities (actually performed)

| Requested | Produced | Checked | Changed as a result |
|---|---|---|---|
| A deterministic split and settlement engine | `splitEngine.js`, `settlementEngine.js` in integer paise | Unit tests for remainders, bad totals and percentages | Tests pass; shares always equal the total |
| A REST API with item editing | Controllers, services and API tests | An API test for deleting an item returned 404 | Item IDs were being regenerated on every edit; they are now preserved |
| A runnable app without installing MongoDB | An embedded database option | After seeding, only one of three demo groups survived a restart on Windows | Writes now wait for the on-disk journal |
| A global text and voice assistant | Chat panel and speech hook | Opening the panel in the browser blanked the page | An effect was returning `scrollIntoView`'s Promise; fixed |
