# Inbox, messages, bulletin, group chats, colleagues: design (not built yet)

Status: proposal for review. Nothing here exists in code. Build in the phases at the end; each phase ships alone.

## 1. One model for everything
Everything is a **conversation** with **members** and **messages**. Direct chats, group chats, lecturer-to-lecturer chats and (later) class channels are the same tables with a different `Kind`. The Bulletin is separate (one-way posts, read receipts).

| Table | Columns (key ones) |
|---|---|
| `Conversations` | `Conv_ID`, `Kind` (`direct` student-lecturer, `group` class group chat, `lecturers` lecturer-lecturer; open string for later kinds), `Course_ID` (null for lecturer-lecturer), `Group_Set_ID` + `Group_Name` (group chats), `Title`, `Created_By`, `Created_At`, `Last_Message_At`, `Archived_At` |
| `Conv_Members` | `Conv_ID`, `User_ID`, `Role` (`member` / `observer` / `owner`), `Last_Read_Msg_ID`, `Muted`, `Joined_At`, `Left_At` |
| `Messages` | `Msg_ID`, `Conv_ID`, `Sender_ID`, `Body` (plain text, max 4000), `Reply_To`, `Created_At`, `Edited_At`, `Deleted_At` (soft delete: shows "Message deleted") |
| `Message_Files` | `Msg_ID`, `Drive_File_ID`, `Name`, `Mime`, `Size` |
| `Announcements` | `Ann_ID`, `Author_ID`, `Course_ID` (null = all my classes), `Title`, `Body`, `Pinned`, `Created_At`, `Expires_At`, files via `Message_Files`-style `Ann_Files` |
| `Ann_Reads` | `Ann_ID`, `User_ID`, `Read_At` |
| `Connections` | `User_A`, `User_B` (stored sorted), `Requested_By`, `Status` (`pending` / `accepted` / `blocked`), `Created_At` |
| `Blocks`, `Message_Reports` | who blocked whom; reported `Msg_ID` + reason + the 10 messages around it |
| later: `Message_Refs` | `Msg_ID`, `Ref_Type` (`plan`, `requirement`...), `Ref_ID`: a message can carry a card |

Tables are created lazily in `worker/schema.js` (`ensureMessaging`). New worker files: `messages.js` (conversations, messages, files, read state), `announcements.js`, `connections.js`. Front end: `js/inbox.js` (inbox + thread), `js/bulletin.js`, `js/colleagues.js`, `js/inbox-model.js` (shared list and bubble rendering).

## 2. Who can talk to whom
- **Student - lecturer (direct):** one thread per student-lecturer pair, tagged with the class it started from. A student can only start one with a lecturer of a class they are enrolled in. A lecturer can start one with any student in their roster (from the roster / student summary: "Message").
- **Class group chat:** created automatically for each group of a group set (`groups.js`) the first time the lecturer switches "Group chat" on for that set. Members = the group's students; the class's lecturer(s) are added with `Role = observer`. Membership follows the group (student moved or removed = loses access to new messages; history stays for those who were in). Archived read-only when the class is archived.
- **Silent observer, made honest:** observers can read everything but cannot post. Students always see a fixed banner at the top of the chat: "Your lecturer can read this chat." The lecturer may tap "Join chat" to post; that becomes visible to everyone ("Prof. X joined"). No hidden reading.
- **Lecturer - lecturer:** only between accepted colleagues (see 4); admins can message any lecturer.
- **Student - student private chats:** not in phase 1-4 (only group chats). Open decision below.
- **Bulletin:** lecturer posts to one class or all own classes; students read-only in v1 (no comments). Pinned posts first, optional expiry, files attached, "Seen by 23 of 31" for the lecturer.

## 3. Delivery, files, limits
- **No new secrets, no Apps Script change required.** Files use the existing Drive upload path (`gas.js` chunked upload) into a folder per conversation; the Worker streams them back after checking membership. No public Drive links, ever. Limits: 10 MB per file, 5 files per message, images compressed on the phone first (as the class-mode proof picture does); allowed types: images, pdf, doc/docx, xls/xlsx, ppt/pptx, csv, txt, zip. Deleting a conversation or class sends its files to the Drive bin (like `delete-course`).
- **Live updates, phase 1 = polling** (cheap on Workers + D1, nothing new to deploy): the unread count piggybacks on the existing `/api/student-today` and `/api/lecturer-today` calls (the bell already refreshes); an open thread polls every 5 s while visible, the inbox every 20 s. Phase 5 can swap polling for Durable Objects WebSockets without changing the tables.
- **Offline:** a message that cannot be sent stays in an outbox on the phone (same idea as `attendance-outbox.js`) with a clock icon, and sends later.
- **Email:** no per-message email (mail quota is 100/day). Optional later: one daily digest for unread items, using the mail scripts that exist.
- **Abuse limits:** 30 messages/minute per user, 4000 characters, text only (escaped, no HTML, links shown as links via `safeUrl`). Report a message and block a user; a blocked user cannot start a thread; a student cannot block their own lecturer.
- **Retention and privacy:** messages live until the class is deleted (`delete-course.js` must also delete `Conversations` by `Course_ID` and their `Messages`/`Message_Files`, since `Messages` has no `Course_ID` column: add an explicit step) or a user deletes their own message. Admins do not browse chats; a report shows only the reported message and its surroundings. README privacy rules get a new "Messages" section when built.

## 4. Colleagues (friends for lecturers, and later more)
- `Connections`: "Add colleague" searches lecturers by name or Gmail, sends a request, the other accepts. Blocking hides both ways.
- First consumers: (1) the Course Plan **Share** screen offers "My colleagues" first (today it lists every lecturer; keep "All lecturers"); (2) lecturer-lecturer messages; (3) later: share resources, co-teach a class, shared group-set templates.
- Generalise sharing once: a `Shares (Resource_Type, Resource_ID, Owner_ID, With_User_ID)` table. `Plan_Shares` stays as it is until a migration is worth doing; new resource types use `Shares` from the start.
- Students are not part of Connections in this design (keeps it safe and simple). The table has no role limit, so a future "classmates" feature could reuse it.

## 5. Screens
- **Entry points:** an envelope icon next to the bell (badge = unread messages + unseen bulletin). The bell stays for system alerts and links "New message" items into the thread. Class screen: Course Actions gets a **Communicate** group: Announcements, Message class (bulletin), Group chats. Student: Class card gets "Message lecturer". Roster / student summary (lecturer): "Message".
- **Inbox page** (full-screen app page): tabs **Messages | Bulletin | Groups**; lecturers also see **Colleagues**. List rows: avatar, name, class tag, last line, time, unread dot. Search box. Pull to refresh.
- **Thread page:** header (name, class, observer banner for group chats), bubbles (mine right, others left, date separators, "New" divider at first unread), reply-to, attach button (camera / file), long-press: reply, copy, delete my message, report. "Seen" tick on direct chats only. Composer stays above the keyboard; send button >= 44 px; Enter does not send on phones.
- Dark mode, empty states with `emptyState()`, toasts via `UI`, errors next to fields, all ids new (no clash).

## 6. Auth shape
Routes are `who: any signed-in user` in `RULES`; every handler checks **membership in the conversation** itself (like `plan-templates.js` checks plan ownership). Observers may read but get 403 on send. The class-membership rules (student enrolled, lecturer owns the class) are checked when a conversation is created and when members are synced.

## 7. Phases (each is shippable, tests in `tools/tests/worker-blocks/messages.mjs`)
1. **Direct messages + files + inbox + unread badge + bell link.** Student-lecturer only. Schema, `messages.js`, Inbox/Thread UI, outbox, polling.
2. **Bulletin** (`announcements.js`, Communicate group in Course Actions, read receipts, pinned, expiry).
3. **Group chats with observer lecturer** (switch per group set, auto-membership sync, banner, "Join chat").
4. **Colleagues + lecturer-lecturer chat + Share screen uses colleagues** (`connections.js`, `Shares` table).
5. **Polish:** Durable Objects live updates, push notifications, search across messages, reactions, message cards (`Message_Refs`: share a plan in a chat).

## 8. Decisions needed before phase 1
1. Allow private student-to-student chats? Default: **no** (group chats only).
2. Group chats: observer reads silently with a visible banner, and may "Join chat" (visible). Default: **yes**.
3. Lecturer-lecturer: only accepted colleagues (admins exempt)? Default: **yes**.
4. Message retention: until the class is deleted, or auto-delete after N months? Default: **until the class is deleted**.
