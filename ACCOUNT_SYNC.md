# Account sync setup

The existing `main` branch remains deployed until configuration is complete. This branch contains the account UI and local/cloud merge logic.

1. Create a Supabase project in the desired organization/region.
2. Apply `supabase/studyquiz.sql` as a database migration. It enables RLS and limits every record and merge RPC to the authenticated owner.
3. Enable email/password authentication, and configure the Site URL and allowed redirect URL to `https://stardreamaurona.github.io/StudyQuiz/` (including the query parameter if the provider requires it).
4. Fill `account-config.js` with the project URL and **publishable key only**. Never place a service-role key, secret key, or database password in this public repository.
5. Test login, registration, two distinct accounts, two devices, offline edits, incorrect-answer tombstones, and completed-exam history. Merge into main only after verification.

## Data model

Records are synchronized independently per question, mode, or exam ID. Each record has an owner and monotonic client timestamp, including tombstones for deletions. Completed exams store immutable full trial snapshots so another attempt or question-bank update cannot replace them. Guests can continue with local-only data; first account login optionally imports missing guest records without overwriting existing cloud values.

This feature uses the existing site's data format. Since it is a static site, the database must be configured before cross-device synchronization is available.
