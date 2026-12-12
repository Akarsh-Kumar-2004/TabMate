# TabMate

Shared expenses. Smarter settlements.

TabMate is a web app for splitting costs between friends, flatmates and travel groups. You add what people paid, it works out who owes whom, and it suggests the fewest payments needed to settle up. You can use the forms, type or say a command such as "Add ₹600 for dinner in Goa Trip", or photograph a bill and split it item by item.

**Live demo:** https://tabmate-zlz0.onrender.com

Create an account to try it. The server runs on a free plan and sleeps when nobody is using it, so the first page load can take up to a minute.

![Group expenses on desktop](docs/screenshots/group-desktop.png)

## Features

- Sign up, log in, set a profile photo, and find other users by name or email
- Groups with an icon or photo, member management and an activity feed
- Add, edit and delete expenses, with category, date, payer and an optional receipt photo
- Split equally, by exact amounts, by percentage, or item by item
- Receipt scanning: the items are read from a photo, you review and assign them, then save
- An assistant on every page that accepts text or voice and shows a preview before saving anything
- Balances per group and overall, suggested settlements, and "Mark as paid"
- Dashboard with totals, monthly spending and a category breakdown
- Works on phones and desktops, with dark and light themes

TabMate only records payments. It does not move money.

## Technologies

| Part | Used |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router, Axios, Context API, Recharts, Lucide icons |
| Backend | Node.js, Express 5, Zod, Multer, JWT, bcrypt, Helmet |
| Database | MongoDB with Mongoose |
| AI | Google Gemini or Anthropic Claude. Without a key, a small rule-based parser handles commands |
| Voice | Browser Web Speech API |
| Tests | Node test runner, Supertest, mongodb-memory-server |
| Hosting | Render (app) and MongoDB Atlas (database) |

## Architecture

One Express server provides the API and, in production, also serves the built React app.

```
React app  ->  Express routes  ->  controllers  ->  services  ->  Mongoose  ->  MongoDB
                                                       |
                                   split, balance and settlement engines
                                   assistant  ->  AI provider or rule parser
```

Decisions worth knowing:

- Money is stored and calculated as whole paise, never as decimals.
- The AI model only turns text or a photo into structured data. The server validates that data, and all arithmetic and database writes are ordinary code.
- Balances are calculated from expenses and settlements each time, so there is no stored total that can drift.
- Every route except register and login needs a token. People outside a group cannot see it.

```
client/src/
  pages/  components/  layouts/  hooks/  context/  services/  utils/
  features/assistant/   chat panel and speech input
  features/expense/     the expense form used for create, edit and scan review
server/src/
  routes/  controllers/  models/  middleware/  validators/  config/  utils/
  services/             business logic and the calculation engines
  services/ai/          one file per AI provider
server/tests/           engine, parser, provider and API tests
server/scripts/seed.js  demo data for development
```

### Data models

| Model | Holds |
|---|---|
| User | name, email, password hash, avatar |
| Group | name, description, icon, owner, members |
| Expense | group, title, amount, payer, date, category, split type, each person's share, items, tax and charges, receipt |
| Settlement | group, payer, receiver, amount, status, note |
| Activity | who did what in a group |
| Receipt | the image, how it was read, and the extracted data |

### API

All routes start with `/api`.

| Area | Routes |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `GET, PATCH /auth/me`, `GET /users/search` |
| Overview | `GET /dashboard`, `GET /balances/me`, `GET /notifications` |
| Groups | `GET, POST /groups`, `GET, PATCH /groups/:id`, `POST /groups/:id/members`, `DELETE /groups/:id/members/:memberId` |
| Group data | `GET /groups/:id/balances`, `/activity`, `/receipts` |
| Expenses | `GET, POST /groups/:id/expenses`, `POST /groups/:id/expenses/preview`, `GET, PATCH, DELETE /expenses/:id` |
| Items | `POST /expenses/:id/items`, `PATCH, DELETE /expenses/:id/items/:itemId`, `POST /expenses/:id/calculate-split` |
| Settlements | `GET /settlements`, `GET, POST /groups/:id/settlements`, `PATCH /settlements/:id` |
| Receipts | `POST /receipts/scan`, `/attach`, `/assign-items`, `/confirm`, `GET /receipts/:id/image` |
| Assistant | `GET /assistant/status`, `POST /assistant/interpret`, `POST /assistant/execute` |

## How the main parts work

### Item-wise split

1. Each item's price is divided equally among the people assigned to it.
2. Tax, service charge and tip are added, and discount is taken off, in proportion to each person's items.
3. Leftover paise go to the largest remainders, so the shares always add up to the total.

For example, with Pizza ₹500 and Coke ₹100 for Akarsh, Pasta ₹400 for Rahul, Nachos ₹300 shared by Priya and Aman, Garlic Bread ₹400 shared by all four, and ₹85 tax, the shares are Akarsh ₹735.00, Rahul ₹525.00, Priya ₹262.50 and Aman ₹262.50.

### Settlements

Each member's net balance is what they paid minus their share, adjusted for payments already made. With *n* people who are not at zero, settling takes *n − k* payments, where *k* is the number of smaller groups whose balances cancel out among themselves. TabMate finds the largest *k* with a bitmask dynamic program (up to 16 people) and then matches the biggest debtor with the biggest creditor in each group. Larger groups use the greedy match alone.

### Receipt scanning

Choose a group, take or upload a photo, check the items that were read, assign them by tapping names or by saying who had what, and confirm. Nothing is saved before you confirm, and a mismatch with the printed total is flagged.

### Assistant

The command is turned into a proposal, matched against your real groups and members, and shown to you. It runs only after you confirm. If something is missing, it asks. Examples:

- "Add ₹300 cab expense paid by Rahul"
- "How much do I owe Rahul?"
- "How can we settle all outstanding balances?"
- "Create a group called Manali Trip"

## Setup

You need Node.js 20 or newer. MongoDB does not need to be installed: when `MONGODB_URI` is empty, a local copy is downloaded on first run (several hundred MB).

```bash
git clone https://github.com/Akarsh-Kumar-2004/TabMate.git
cd TabMate
npm run setup
```

Settings are optional for local use. To change them, copy `server/.env.example` to `server/.env`.

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string. Required in production |
| `JWT_SECRET` | Signs login tokens. Required in production |
| `PORT` | API port, default 5000 |
| `CLIENT_ORIGIN` | Allowed browser origin, default `http://localhost:5173` |
| `GEMINI_API_KEY` | Free key from [Google AI Studio](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | Default `gemini-3.5-flash-lite` |
| `ANTHROPIC_API_KEY`, `AI_MODEL` | Claude instead of Gemini |
| `AI_PROVIDER` | `gemini` or `anthropic`, only if both keys are set |

Without an AI key the app still runs. Commands use the built-in parser, and receipt scanning returns clearly labelled sample items.

On Gemini's free tier, Google may use what you send to improve its products, so avoid scanning private bills.

## Running the app

```bash
npm run seed   # optional demo data; run while the server is stopped
npm run dev    # API on port 5000, app on http://localhost:5173
```

The demo accounts are `akarsh@`, `rahul@`, `priya@`, `aman@` and `dev@tabmate.demo`, all with password `demo12345`. They exist only in your local database.

```bash
npm test       # backend tests
npm run build  # production build of the frontend
npm start      # serve the API and the built app
```

The tests cover the calculation engines, the command parser, the Gemini provider (with mocked responses) and the main API flows.

### Deploying

1. Create a free MongoDB Atlas cluster and a database user, allow access from `0.0.0.0/0`, and copy the connection string with `/tabmate` as the database name.
2. In Render, choose New, then Blueprint, and pick this repository. `render.yaml` holds the configuration.
3. Enter `MONGODB_URI` and `GEMINI_API_KEY` when asked.

## Screenshots

| Groups | Expenses | Balances |
|---|---|---|
| ![Groups](docs/screenshots/groups.png) | ![Expenses](docs/screenshots/group-expenses.png) | ![Balances](docs/screenshots/group-balances.png) |

| Item split | Settle up | Assistant |
|---|---|---|
| ![Item split](docs/screenshots/item-split.png) | ![Settle up](docs/screenshots/settle-up.png) | ![Assistant](docs/screenshots/assistant.png) |

| Expense details | Dashboard | Log in |
|---|---|---|
| ![Expense details](docs/screenshots/expense-details.png) | ![Dashboard](docs/screenshots/dashboard-mobile.png) | ![Log in](docs/screenshots/login.png) |

![Dashboard on desktop](docs/screenshots/dashboard-desktop.png)

## AI development experience

I used the Code0 VS Code extension for the tasks below and checked its results against the code.

### 1. Understanding the split and settlement engines

- **How Code0 helped:** It read `splitEngine.js` and `settlementEngine.js` and explained how tax and discount are shared, how leftover paise are handed out and how the minimum number of payments is found. It gave a three-person worked example and listed edge cases.
<!-- - **What I verified myself:** TODO -->
- **Outcome:** The explanation and worked example (₹51.88, ₹83.00, ₹31.12) matched the engine. Three details did not: the largest allowed amount is 10¹¹ paise, not 10¹²; a supplied unit price is stored as given rather than recomputed; and rounding differences are only a few paise, so they cannot hide a negative share. No code changed.

### 2. Error boundary component

- **How Code0 helped:** It planned and wrote `client/src/components/ErrorBoundary.jsx` and wrapped the page area in `AppLayout.jsx` with it, so a crash on one page shows "Something went wrong" with a Reload button instead of a blank screen.
- **Verification:** The frontend builds. With a forced error on the Balances page, the message appeared with the menu still working, and it cleared on moving to Dashboard.
- **Outcome:** The first version covered the whole screen, including the navigation. It was then changed to show the message inside the page area. A follow-up fix, keying the boundary by page path, makes it reset when you move to another page.

### 3. Tests for balances and settlements

- **How Code0 helped:** It added five tests to `server/tests/engines.test.js`: pending and cancelled payments, a member who left the group, everyone already settled, and more than 16 people.
- **Verification:** `npm test` passes, 67 of 67.
- **Outcome:** The edge cases are now covered. None of them exposed a bug, so no source code changed.

## Known limitations

- Scanned totals can be wrong when a bill already includes discounts in its line amounts, or has shipping charges. Check the total before saving.
- A bill without a readable date may be saved with a placeholder date.
- Voice input works in Chrome and Edge, not Firefox.
- The fallback command parser understands common English phrasings only.
- INR only, no payment processing, no email invitations and no password reset.
- Receipt images are stored in MongoDB, which will fill a free database tier over time.

## Possible next steps

Invitations by link, password reset, more currencies, UPI links next to "Mark as paid", and recurring expenses.
