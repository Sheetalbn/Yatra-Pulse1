# MVP checklist

Status key: ✅ done and verified · 🟡 done, verified only locally (needs a Supabase project) · ⬜ not done

## Backend and data
- ⬜ Migrations apply on a clean database
- ⬜ RLS: users cannot read or change other users' data (tested)
- ⬜ Swipe decisions recorded once per client id; undo reverses them
- ⬜ Saved places persist across refresh and devices
- ⬜ Guest → account migration
- ⬜ Sign-up, login, password reset, logout, account deletion (needs a Supabase project to test end to end)

## Swipe
- ⬜ Right save, left skip, up details, tap details, undo, buttons, keyboard
- ⬜ 30 consecutive swipes without duplicates or drops
- ⬜ Offline swipes sync after reconnecting
- ⬜ Reduced-motion users can do everything

## Screens
- ⬜ Saved: list, remove with undo, add to trip
- ⬜ Trip Plan: multi-day, opening hours, meal breaks, reorder, save and reopen
- ⬜ Group Swipe: invite code, live votes, matches (needs Realtime)
- ⬜ PWA install, offline saved places and itinerary

## Quality
- ⬜ Bundle split; first view does not load three.js
- ⬜ Lighthouse measured (mobile)
- ⬜ Screenshots at 320, 360, 390, 430, 768, 1440 px
- ⬜ All automated suites pass
