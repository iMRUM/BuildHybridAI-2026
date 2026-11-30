# P114 copy: any place you care about (Impeccable clarify, 2026-11-30)

Fixed by the owner: privacy "home" → **your devices**; "Household" → **People**; "All quiet at home." → "All quiet.";
pitch **Turn any phone into a camera and tell it what to watch for.** Code names,
routes (the /household route) and AI prompt text do not change.

Glossary: **People** = the list of people who get this hub's alerts (owner, alert contacts, backup contacts).
**Backup contact** = secondary (unchanged). Privacy always says **your devices** (the laptop hub and the phones);
the Nano note says **this laptop** because that is literal.

| where | before | after |
|---|---|---|
| `web/src/auth/SignIn.tsx` pitch | A private home-safety monitor. Your laptop and phones watch for fire, falls and the things you care about. | Turn any phone into a camera and tell it what to watch for. A private AI camera for any place you care about. |
| `web/src/ui/shell/FirstScreenFooter.tsx` | Pictures stay home unless something is wrong. | Pictures stay on your devices unless something is probably wrong. |
| `web/src/modes.ts` blurbs | This laptop watches the cameras / This phone is a camera for the hub | keep |
| `web/src/demo/DemoCameraPicker.tsx` intro | Each camera plays generated clips with its rule already set up. … | keep (no home framing) |
| `web/src/demo/catalog.ts` group | At home | keep (those cameras are in a home) |
| `web/src/ui/hub/hubState.ts` | All quiet at home. | All quiet. |
| `web/src/ui/hub/HybridPanel.tsx` (both copies) | frame(s) left the home[, with a reason / all with a reason] | frame(s) left your devices[, with a reason / all with a reason] |
| `web/src/ui/hub/HybridPanel.tsx` (both copies) | video clip(s) left the home with an alert(s) | video clip(s) left your devices with an alert(s) |
| `web/src/ui/hub/rules/RulesCard.tsx` empty hint | Add one to say what the home should look and listen for. | Add one to say what your cameras should look and listen for. |
| `web/src/ui/hub/digest/DigestCard.tsx` aria-label | Ask about your home | Ask about your cameras |
| `web/src/ui/hub/HubScreen.tsx` member note | You're a member of this household. The hub runs on the owner's account. | You get this hub's alerts. The hub runs on the owner's account. |
| `web/src/ui/hub/rules/CustomEditor.tsx` | Cameras are checked on this laptop by Gemini Nano. Frames stay home. | Cameras are checked on this laptop by Gemini Nano. Frames stay on your devices unless something is probably wrong. |
| `web/src/ui/shell/Layout.tsx` status | Household ready / Setting up household… | Ready / Setting up… |
| `web/src/ui/shell/Layout.tsx` menu | Household | People |
| `web/src/household/errors.ts` offline | You're offline. Hearthguard will set up your household when you reconnect. | You're offline. Hearthguard will finish setting up when you reconnect. |
| `web/src/household/errors.ts` other | Couldn't set up your household. Please try again. | Couldn't finish setting up. Please try again. |
| `web/src/household/members.ts` not-owner | Only the household owner can do this. | Only the owner can do this. |
| `web/src/household/members.ts` not-member | That person is not in this household. | That person isn't on your People list. |
| `web/src/household/members.ts` is-owner | This is your own household. | This is your own invite. |
| `web/src/household/members.ts` already-member | You are already in this household. | You're already on this People list. |
| `web/src/household/members.ts` in-another-household | You are already in another household. Leave it before joining this one. | You're already on someone else's People list. Leave it before joining this one. |
| `web/src/household/members.ts` owns-household | You own a household with other members. Remove them before joining another. | Your own People list has other people on it. Remove them before joining someone else's. |
| `web/src/ui/household/HouseholdScreen.tsx` h1 (×2) | Household | People |
| `web/src/ui/household/HouseholdScreen.tsx` loading | Loading household… | Loading people… |
| `web/src/ui/household/HouseholdScreen.tsx` email (primary) | when the hub confirms an alert, like smoke or a fall | when the hub confirms an alert |
| `web/src/ui/household/HouseholdScreen.tsx` email (backup) | when nobody at home answers a critical alert in time | when nobody answers a critical alert in time |
| `web/src/ui/household/JoinScreen.tsx` painted h1 | You're invited to a household | You're invited as a backup contact |
| `web/src/ui/household/JoinScreen.tsx` painted pitch | As a backup contact you'll get a critical alert — a fire, a fall — if nobody at home answers it in time. | You'll get a critical alert if nobody else answers it in time. |
| `web/src/ui/household/JoinScreen.tsx` link | Go to your household | Go to People |
| `web/src/ui/household/JoinScreen.tsx` confirm h1 | Join {owner}'s household? | Be {owner}'s backup contact? |
| `web/src/ui/household/JoinScreen.tsx` confirm body | As a backup contact, you'll get an alert if nobody responds to a critical alarm. | keep |
| `web/src/ui/alerts/AlertDetail.tsx` not mine | This alert belongs to another household. | This alert belongs to another account. |
| `web/src/ui/alerts/AlertDetail.tsx` stayed-home | No snapshot — this event's image stayed in the home. | No snapshot: this event's picture stayed on your devices. |
| `web/src/ui/alerts/Countdown.tsx` | No backup contact yet. Add one | keep (link goes to People) |
| `web/src/sources/rtsp.ts` home | …only reachable inside your home network… | keep (literal network term) |
| `web/src/ui/hub/HubScreen.tsx`, `web/src/ui/alerts/AlertsScreen.tsx`, `web/src/ui/alerts/AlertDetail.tsx` loading | Loading household… | Loading… (final review) |
| `functions/src/members.ts` owner fallback | the household owner | the owner (final review) |
| `functions/src/email.ts` footer | …email alerts in Hearthguard (Household). | …email alerts in Hearthguard (People). (final review) |
