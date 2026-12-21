# Maya Play Store Release Checklist

## Done in code
- [x] Package com.pradeep.maya, version 1.0.0, versionCode 1
- [x] No API key for users (server holds key)
- [x] Privacy policy (PRIVACY.md + docs/privacy.html for GitHub Pages)
- [x] Store listing text (STORE_LISTING.md)
- [x] Payments blocked in app

## Pradeep must do (one step at a time with Maya assistant)
- [ ] Test APK with 10-15 friends, collect bugs
- [ ] Enable GitHub Pages for privacy URL (Settings > Pages > main /docs)
- [ ] Take 5 screenshots on phone
- [ ] Create Google Play developer account ($25 one time) — only when ready
- [ ] Closed testing: 12 testers, 14 days (Google rule for new personal accounts)
- [ ] Then apply for production release

## Build for Play Store
Play Store needs a signed Android App Bundle (.aab), not the debug APK.
Signing key must stay secret and never go in this public repo.
Options: EAS Build (Expo account, cloud signing) or a private release workflow with keystore in GitHub Secrets.
Do this step together before closed testing.

## Data safety form answers (draft)
- Data collected: voice (speech recognition), chat messages (sent to AI server), contacts (only to find a number you ask for, not uploaded)
- Data shared: chat text with Google Gemini for answers
- Data encrypted in transit: yes (HTTPS)
- Users can delete data: yes, in app / Android settings
- Ads: none currently. If AdMob added later, update this form.

## Money plan
- Free: daily message limit (protects server cost)
- Premium (Play Billing): unlimited, all voices, routines — suggested Rs.99/month
- Ads in free version later (AdMob), only after users grow
