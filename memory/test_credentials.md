# Test Credentials

## Auth Mode
- Backend: `DEV_MODE=false` (real Google Auth required)
- Frontend sandbox: `EXPO_PUBLIC_DEV_MODE=true` (auto-login with dev user for testing)
- Frontend production: No `EXPO_PUBLIC_DEV_MODE` → shows Google login screen

## Whitelisted Google Accounts
- `xmltvg@gmail.com` (primary driver account)

## Dev User (sandbox only)
- user_id: `dev-user-123`
- email: `dev@example.com`

## Signups
- `SIGNUPS_DISABLED = True` — only whitelisted emails or existing users can sign in
