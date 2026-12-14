# VORAX Arena Firestore Security Specification

## 1. Data Invariants
1. **No PII in Public Profiles**: `/players/{uid}` stores only public gaming metadata (`callsign`, `friendCode`, `outfitId`, `vr`, `wins`, `kills`, `status`, `isPublic`). Emails, phone numbers, and private account info are never written to Firestore.
2. **Self-Owned Profiles Only**: Only the authenticated, email-verified user matching `{uid}` can create or update `/players/{uid}`, and `uid`, `friendCode`, and `createdAt` remain immutable after creation.
3. **Deterministic Pair Integrity**: `/friendships/{pairId}` enforces `uid1 < uid2`, `pairId == uid1 + '_' + uid2`, and a bounded 2-element `users` list (`[uid1, uid2]`).
4. **Existence Verification**: Creating a friendship requires both `requesterUid` and `recipientUid` to exist in `/players/{uid}`, and `requesterUid == request.auth.uid != recipientUid`.
5. **Accept-Only State Machine**: A friendship starts as `'pending'` and only `recipientUid` can update it to `'accepted'` (locked terminal state). Either participant can delete/cancel.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time`.

## 2. The Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on Player Create**: Adding `isAdmin: true` to `/players/{uid}`.
2. **UID Spoofing on Player Create**: Creating `/players/victimUid` while authenticated as `attackerUid`.
3. **Immutable Friend Code Tampering**: Updating `friendCode` on `/players/{uid}`.
4. **Oversized Callsign Poisoning**: Setting `callsign` to a 500-character string on `/players/{uid}`.
5. **Self-Friendship Attack**: Creating `/friendships/userA_userA` where `requesterUid == recipientUid`.
6. **Instant Forced Friendship Bypass**: Creating `/friendships/{pairId}` with `status: 'accepted'` instead of `'pending'`.
7. **Requester Self-Acceptance**: `requesterUid` attempting to update `status` from `'pending'` to `'accepted'`.
8. **State Downgrade**: `recipientUid` attempting to revert `'accepted'` back to `'pending'`.
9. **Non-Participant Read**: A third user `userC` attempting `get` on `/friendships/userA_userB`.
10. **Unscoped List Scraping**: Querying `/friendships` without filtering where `request.auth.uid in resource.data.users`.
11. **Orphan Friendship**: Creating `/friendships/{pairId}` pointing to a non-existent `recipientUid`.
12. **Client Timestamp Forgery**: Creating a document with a backdated `createdAt` instead of `serverTimestamp()`.
