# Google and Facebook sign-in — setup

The website already has the buttons and the code. Google and Facebook only let **registered apps**
sign people in, so the team must register Yatra Pulse once with each (free, about 10 minutes each)
and paste the IDs into **`src/config/signin.js`**:

```js
export const GOOGLE_CLIENT_ID = 'xxxxxxxx.apps.googleusercontent.com'
export const FACEBOOK_APP_ID = '1234567890123456'
```

(Or put `VITE_GOOGLE_CLIENT_ID=` / `VITE_FACEBOOK_APP_ID=` in `.env`; `.env` wins if both are set.)
These IDs are public, not secrets. Restart `npm run dev` afterwards. Without an ID, that provider's
buttons are greyed out with "Not available on this site yet", and nothing else breaks.

**Where it works:** on every address listed under *Authorized JavaScript origins* (step 5).
It cannot work on the claude.ai hosted preview page, which blocks Google's and Facebook's
sign-in scripts; the preview build hides the IDs on purpose.

## 1. Google client ID

1. Open <https://console.cloud.google.com/> and create a project (e.g. "Yatra Pulse").
2. Go to **APIs & Services → OAuth consent screen** (also called **Google Auth Platform**):
   app name "Yatra Pulse", your support email, audience **External**. Save.
3. While the app is in **Testing**, only people listed under **Test users** can sign in —
   add every teammate and judge email there, or click **Publish app** before the demo.
4. Go to **Clients** (or **Credentials → Create credentials → OAuth client ID**) →
   type **Web application**.
5. Under **Authorized JavaScript origins** add every address the site runs on, e.g.
   `http://localhost:5173` (npm run dev), `http://localhost:4173` (npm run preview) and your
   deployed URL (`https://yatra-pulse.example.com`). Use `localhost`, not `127.0.0.1`.
   No redirect URI is needed (the app uses Google's pop-up).
6. Copy the **Client ID** into `src/config/signin.js` (or `VITE_GOOGLE_CLIENT_ID`). (The client *secret* is for the backend only — never put it in `.env` of the website.)

## 2. Facebook app ID

1. Open <https://developers.facebook.com/apps> → **Create app** → use case
   **Authenticate and request data from users with Facebook Login**.
2. In **App settings → Basic**: add a Privacy Policy URL and your site in **App domains**.
3. In **Facebook Login → Settings**: turn on **Login with the JavaScript SDK** and add your
   site under **Allowed domains for the JavaScript SDK** (e.g. `localhost` and your deployed domain).
   Facebook requires **https** for every address except `localhost`.
4. While the app is in **Development** mode, only people with a role on the app (Admin, Developer,
   Tester) can sign in — add teammates under **App roles**, or switch the app to **Live** before the demo.
5. Copy the **App ID** into `src/config/signin.js` (or `VITE_FACEBOOK_APP_ID`). (The App *secret* stays on the backend.)

## 3. What the backend must do (`POST /auth/social`)

The website sends `{ provider: "google" | "facebook", access_token }`. The backend must **verify the
token with the provider** — never trust the browser — then find or create the user and return the
normal sign-in answer `{ access_token, user }`.

- **Google:** `GET https://oauth2.googleapis.com/tokeninfo?access_token=<token>` → check that `aud`
  (or `azp`) equals the Google client ID, then read the user with
  `GET https://www.googleapis.com/oauth2/v3/userinfo` (header `Authorization: Bearer <token>`).
- **Facebook:** `GET https://graph.facebook.com/debug_token?input_token=<token>&access_token=<APP_ID>|<APP_SECRET>`
  → check `data.is_valid` and `data.app_id`, then `GET https://graph.facebook.com/me?fields=id,name,email,picture&access_token=<token>`.

`POST /me/link` (connect another provider to a signed-in account) verifies the token the same way.

Until the backend has `/auth/social`, a Google/Facebook sign-in still works in the browser but the
account is a **sample account on that device only**, labelled as such in the app.
