# FadedForLess calendar integration

Optional and disabled by default. Booking, email, loyalty, payment, and existing calendar-export features remain available.

## Approval and deployment

The Google account owner and parent must approve the connection through Google's normal OAuth consent process before activation. If Google denies authorization, leave the integration disabled. Do not use other accounts or credentials to bypass account restrictions. Never place secrets in GitHub, logs, or chat.

After explicit production-deployment approval, configure the already authorized OAuth credentials only in Render's secret environment variables.

| Variable | Meaning |
| --- | --- |
| FFL_CALENDAR_ENABLED | Set to 1 only after authorization and deployment approval |
| FFL_GOOGLE_CLIENT_ID | Approved OAuth client ID |
| FFL_GOOGLE_CLIENT_SECRET | Approved OAuth client secret |
| FFL_GOOGLE_REFRESH_TOKEN | Refresh token issued through the normal consent flow for the owner's account |

Authorization must grant permission to manage events on the account's own calendar (calendar.events.owned or an approved calendar.events grant). The app only targets the authorized user's primary calendar. No customers are invited. If a variable is missing or the flag is off, the integration makes no requests. Revoking approval or disabling the flag prevents additional sync. OAuth configuration and credential provisioning require separate approval.

## Operation

- Database triggers enqueue changes in the same transaction as appointments. A background worker wakes when bookings, reschedules, or cancellations succeed. Network failures never prevent a booking.
- On activation, upcoming confirmed appointments are seeded. Past appointments are not newly created.
- Deterministic event IDs based on booking IDs prevent duplicate events on retries. A reschedule updates the same event and cancellation removes its managed event. Revisions and leases preserve concurrent booking changes.
- Full haircut is 60 minutes, trim/fade 30 minutes, in America/New_York. Titles use Customer Name - Full Haircut or Customer Name - Trim.
- The integration updates only owned events. It adopts existing FadedForLess ICS events with the visit ID or a uniquely matched known legacy email-sync event. Exact matching unmanaged events are left unchanged and a conflict is logged. Review unmatched older imports and disable the previous email automation before activating direct sync.
- No customer email, phone, hairstyle notes, or payment information is sent to Google.
- Render's free service can sleep. Pending work persists in the database and is processed when the service resumes. While awake the worker retries every 60 seconds. Authorization failures are logged without credentials.

## Verification

Run python tests/test_calendar_sync.py -v against an offline fake Google service and temporary SQLite database. The suite covers lifecycle, duplicate prevention, daylight saving time, retries, concurrent changes, legacy events, and protection of unmanaged events. Live OAuth, calendar writes, and deployment must be approved and tested separately.
