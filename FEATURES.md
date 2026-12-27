# FadedForLess feature checklist

The comparison uses the [previous Render revision](https://github.com/FreddieSawiras/FadedForLess/tree/1089b3cca94bc7e37bec0e1f5cfd1f056518db9e). This list covers the hosted app built by `prepare_host.py`. The standalone design preview has sample times and simulated sign-in.

## Everyone

| Where | What is available |
| --- | --- |
| Home | FFL logo, tab icon, first-visit loading screen, navigation progress bar, booking and pricing shortcuts, barber bio and Instagram link |
| Navigation | Phone menu, gallery and bio shortcuts, direct page links, account greeting, role-specific links, sign-out and floating booking or schedule shortcut on small screens |
| Cut gallery | Mid fade, low fade, low taper fade, lineup, beard trim and undercut. Swipe or use arrows, open a larger image and close it. |
| Pricing | Compare fade, trim and full haircut, see inclusions, duration and cost, then start with that service selected. Fade or trim costs $10 for 30 minutes. A full haircut includes both for $15 and takes an hour. Payment is in person. |
| Availability | See open times before signing in. Jump to a date or browse days, change services and refresh openings. A selection carries over through sign-in for up to 30 minutes in the same tab. |

## Accounts

| Where | What is available |
| --- | --- |
| Sign up | Name, email, phone, password confirmation, optional referral code, validation and duplicate-account checks, automatic sign-in and welcome email |
| Log in | Separate customer and owner views, browser password autofill, optional remembered device, loading feedback and sign-out. Saved logins last up to 30 days for customers or 365 days for the owner. |
| Forgot password | Customer email verification, one-time code with 15-minute expiry, resend limits, new password and revocation of saved logins |
| Customer settings | View or change profile picture, email and phone. Change password with the current password and sign back in. |

## Customer appointments

| Where | What is available |
| --- | --- |
| Book Now | Pick a service, Eastern date and time up to 60 days ahead, add an optional note, review duration and amount due, then confirm. One unchecked appointment at a time. |
| Availability checks | Per-day opening hours, closed days, elapsed times, full service duration, overlapping appointments and a fresh check at submission. Full haircuts require two adjacent half-hour openings. |
| Discounts | Apply or decline referral credit, see the adjusted total, or automatically redeem an earned free cut. A free cut keeps its normal duration and does not also consume credit. |
| Confirmation | Animated check mark, service, date, time, total, notes, appointment status and a downloadable calendar event |
| Manage visits | View current and previous visits, cancelled appointments, notes and prices. Open any confirmed booking, change the date and time, keep the original time, download the calendar entry or confirm cancellation. |
| Cancellation | Release the opening. Applied credit or a free cut is returned once for a cancelled visit that has not been checked off. |
| Rewards | Three-punch card, remaining punches and earned free cuts. The fourth cut is free after three check-offs. Share a personal referral code and see available credit. Both people earn $10 after the referred customer's first qualifying check-off. |
| Style advisor | Take or upload a photo, get a cut recommendation, ask follow-up questions and save the recommendation for the barber to review. |

## Owner

| Where | What is available |
| --- | --- |
| Your Appointments | Monthly calendar, previous and next month, today marker, daily counts, day picker, daily schedule and expandable upcoming appointments. See names, contact details, notes, service, price and applied discounts. |
| Appointment actions | Reschedule using available openings, abandon an edit, cancel with confirmation or keep the appointment |
| Calendar downloads | Individual appointments, the full upcoming schedule, new or changed entries only, and forced full re-download. Calendar files use Eastern shop times converted to UTC and consistent visit IDs. |
| Customer Punches | Unpaid visits first, balance after credit, punch progress, Check off, Unpaid, Paid, Stop and Dismiss. One-time referral credits still apply. |
| Customers | Customer table with name, phone, total cuts, cut types and last cut. Expand each customer to see appointment history, statuses, frequency, overdue indicator and dated style recommendations. |
| By the Numbers | Weekly, monthly and all-time cut totals, $10 and $15 breakdown, animated counters, revenue after credits and free cuts |
| Style advisor | Back, side and top/front photos via camera or upload. Review thumbnails, retake one or all, request a cutting plan and ask follow-up questions. |
| Settings | Check and recheck the database connection, review email configuration, set hours separately for all seven days, mark closures, validate hours and save the week together. |

## Collecting payment in Customer Punches

1. Tap **Check off** for a completed visit. It adds one punch and queues a personal thank-you with the new punch count and the number of cuts left. At three punches the email confirms the next cut is free.
2. If payment is still due, tap **Unpaid** instead. This queues a reminder with the visit and outstanding balance, without awarding a punch. Free or fully credited appointments cannot be marked unpaid.
3. When the customer pays, tap **Paid** once. This stops future reminders and checks off the visit. **Stop** turns reminders off without giving a punch. **Dismiss** removes the visit without giving a punch. Cancellation and rescheduling retire reminders for the old visit.

The app saves the change and queues mail in the same database statement. A separate worker sends it and retries failed deliveries. Reminders become eligible again at 11 AM Eastern on the next calendar day. The scheduled GitHub workflow polls at 16:17 and 21:17 UTC to cover an idle server or a missed first run. The scheduler has no access to customer data. It can only wake the due-mail worker. A reminder already being delivered cannot be recalled.

## Notifications and background work

- Customer and owner emails for sign-up, booking, rescheduling and cancellation, including changes made by the owner.
- Customer emails for punches, a free-cut milestone, referral credit and password recovery.
- The Customers page checks for overdue visits and avoids repeat alerts for the same absence. The calculation ignores intervals shorter than five days and flags a delay of more than seven days past the usual gap.
- The separate reminder worker checks for unchecked confirmed visits 55–65 minutes away. It skips cancelled and previously reminded visits. It needs a running scheduler. Rescheduling resets the reminder flag.
- The app supports the existing Turso database, versioned image caching, batched owner queries, the email webhook and SMTP fallback configuration.

## Verification

The [browser and integration checks](https://github.com/FreddieSawiras/FadedForLess/actions/runs/52068652518) use disposable records. Browser tests exercise Chromium at phone size and check homepage overflow from 320 to 1440 pixels. Database tests cover timing, booking conflicts, customer isolation, reward balances, notifications, reminder timing and calendar output. The build checks device logins and password recovery.

The browser tests substitute local responses for mail and Gemini. They use file uploads for photos. Production deployment, delivery to a real inbox, live Gemini responses, a physical camera, external calendar import, the production database and a running reminder schedule require separate verification.
