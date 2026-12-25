# Swiggy ordering in Eat

AI-assisted food ordering through the **official Swiggy Food MCP server** (Swiggy Builders Club,
https://mcp.swiggy.com/builders/). No unofficial APIs, no scraping, no browser automation.

## Modes (backend `SWIGGY_MODE`, default `off`)

| Mode | What happens | Real orders? |
|---|---|---|
| `off` | `/api/swiggy/*` answers 404. The panel is hidden. | No |
| `mock` | A built-in demo server with invented restaurants named "(demo)". Every answer says `mock: true`, order ids start with `MOCK-`, and every screen and order card says **"Demo mode: not real orders"**. Nothing reaches Swiggy. | **Never** |
| `live` | The real Swiggy Food MCP server, with each user's own Swiggy login (OAuth 2.1 + PKCE). | **Yes: real food, real money** |

Frontend flag: `VITE_FEATURE_SWIGGY=true` shows the "Order with Swiggy" panel in Eat (default off).
In the offline build (`VITE_API_MODE=mock`) the panel runs the same demo in the browser, labelled the same way.

## Run it locally

```
# backend (from the repo root) — port 8000 matters: it is the registered OAuth redirect
SWIGGY_MODE=mock uvicorn backend.app.main:app --port 8000          # demo
SWIGGY_MODE=live uvicorn backend.app.main:app --port 8000          # real Swiggy

# frontend
cd frontend
VITE_API_MODE=live VITE_API_URL=http://localhost:8000 VITE_FEATURE_EAT_GUIDE=true VITE_FEATURE_SWIGGY=true npm run dev
```
Windows PowerShell: set each variable with `$env:SWIGGY_MODE="mock"` etc. before the command.

Optional: `MONGODB_URI` (orders, sessions and tokens are stored in collections `swiggy_orders`, `swiggy_sessions`,
`swiggy_clients`; without MongoDB they live in memory and `/api/swiggy/status` says `"storage": "memory"`),
`LLM_PROVIDER=gemini` + `GEMINI_API_KEY` (AI reads the request and words the reasons; without it, fixed rules do both).

## Flow

1. **Search in plain words** ("Find chicken biryani under ₹250"). Gemini reads dish, budget and veg (a budget the user did
   not type is dropped); without Gemini, rules read the same things. `search_menu` returns Swiggy's dishes; code keeps only
   in-stock dishes within the budget and ranks them (bestseller, rating, price). The AI may word one line per dish from those
   facts only (any number not in the facts is rejected).
2. **Menu** (`get_restaurant_menu`) and **cart** (`update_food_cart`, then `get_food_cart`). A cart holds one restaurant:
   adding from another asks first. The bill shown is Swiggy's: item total, delivery, taxes, **to pay**.
3. **Review**: payment methods from `get_payment_options`, the full address, the total, and an explicit
   "Yes, place this order" checkbox. The button is disabled until it is ticked.
4. **Place** (`place_food_order`) — only if the cart still matches what the user reviewed (fingerprint of cart id, items,
   quantities and to-pay; otherwise the new total is shown). One idempotency key per review: a double click or retry
   returns the same stored order. A timeout is never retried: `get_food_orders(activeOnly)` is checked and the user is told
   to check the Swiggy app.
5. **UPI**: `PENDING_PAYMENT` is shown as "not placed yet". The app polls `check_payment_status` at Swiggy's interval and calls
   `confirm_order` only after SUCCESS.
6. **Tracking**: `track_food_order` every 20 s while the order is active; status, ETA and progress are stored in MongoDB.

Tool arguments are checked against each tool's live `inputSchema` from `tools/list` (unknown keys dropped, missing
required keys stop the call), so undocumented details such as the cart item field names follow Swiggy's own schema.

## Checked against Swiggy on 24–25 Dec 2026

- Discovery `/.well-known/oauth-authorization-server`: authorize `/auth/authorize`, token `/auth/token`,
  register `/auth/register`, S256 only, scopes `mcp:tools mcp:resources mcp:prompts`.
- Dynamic Client Registration with redirect `http://localhost:8000/api/swiggy/callback`: accepted (public client).
- The backend's login link opens Swiggy's "Log in or sign up · Swiggy" page.
- `https://mcp.swiggy.com/food` without a token: 401 with `resource_metadata` (as documented).
- **Not yet run against real Swiggy:** anything after login (search, cart, order, tracking). It needs your phone OTP.

## What Swiggy approval is needed

- **Localhost development: none.** Builders Club says localhost prototyping against real tool schemas needs no approval.
- **Production** (a real domain, other users): apply at https://mcp.swiggy.com/builders/access/ with the app name, what it
  does and a demo video, pass Swiggy's review, and get your HTTPS redirect URI allowlisted. Contact: builders@swiggy.in.

## Security

- Swiggy tokens never reach the browser. The browser keeps a random session id (`yp:swiggy_sid`) and sends it as
  `X-Swiggy-Session`; tokens are stored server-side against it. Anyone with database access can read the tokens; set
  MongoDB authentication for any shared machine.
- OAuth `state` is single-use and expires after 10 minutes; PKCE verifier is never sent to the browser.
- Cancellation is not offered in the app (Swiggy's guidance): users cancel in the Swiggy app.
