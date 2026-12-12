# 03 · UX spec: R1 and R2

Status: **Draft for review** · Input: [02-prd.md](02-prd.md) · Detail level: R1 and R2 full, R3 outline

This spec builds on the current design language: dark surfaces, a per-character accent colour, lit 3D avatar spheres, haptics with meaning, Reduce Motion respected. New screens reuse those components and do not introduce a second visual style.

## 1. Principles

1. **Warm, never pushy.** No dark patterns: no fake urgency, no guilt, no hidden opt-outs. Leaving is always one tap.
2. **Safety is calm.** Safety moments use the same warm tone as the app, not alarm red. They interrupt only when needed (FR-1.3).
3. **The user is in control of what the character knows.** Memory, romance and notifications are visible and switchable from the chat itself, not buried in Settings.
4. **Guest first.** Nothing requires an account until it truly needs one (memory, sync, purchase).
5. **Every screen has four states designed:** loading, empty, error, offline.

## 2. Navigation map

```mermaid
flowchart TD
  L[Launch] --> O{First launch?}
  O -- yes --> ON[Onboarding: 4 steps]
  O -- no --> H[Home]
  ON --> H
  H --> C[Chat]
  H --> S[Settings]
  C --> CM[Character sheet<br/>memory, romance, mute]
  C --> MA[Message actions sheet]
  MA --> RP[Report sheet]
  C --> VC[Conversation mode<br/>full-screen voice]
  S --> AC[Account: sign in, export, delete]
  S --> PR[Privacy: analytics, romance, break reminders]
  S --> AB[What Ember is · Help and helplines]
  CM --> MEM[What Character remembers]
```

New routes (Expo Router): `/onboarding/[step]`, `/settings`, `/settings/account`, `/settings/privacy`, `/about`, `/chat/[characterId]/memory`. Sheets (character sheet, message actions, report) are modal sheets, not routes.

## 3. Flows

### 3.1 Onboarding (first launch only) · FR-1.1, FR-1.10, FR-2.4, FR-1.14

| Step | Screen | Content | Primary action | Notes |
|---|---|---|---|---|
| 1 | Welcome | App name, the four character spheres orbiting, one line: "Characters who talk with you, in real time." | Get started | No sign-in here |
| 2 | Age | Date of birth wheel. "Ember is for adults." | Continue | Under 18: dedicated screen "Ember is for adults only. See you when you're 18." with a link to helplines. No retry loop: the result is stored for 24 h to stop guessing. |
| 3 | What Ember is | Three short cards: "Characters are AI", "They can be wrong and they're not therapists", "Real help is always one tap away" (helpline link). | I understand | Must be scrolled to the end before the button enables (VoiceOver: reads all three) |
| 4 | Your choices | Two switches with plain descriptions: **Share anonymous usage data** (default on, FR-2.4), **Allow romantic chats** (default on, FR-1.14). | Start chatting | Both changeable later in Settings and the character sheet |

Haptics: soft select on each step; no success haptic at the end (it's not an achievement).

### 3.2 Chat with message actions · FR-4.1 to FR-4.4

- **Long-press** a bubble → bubble lifts (scale 1.03, shadow), medium haptic, action sheet:
  - User message: Copy · Edit (latest only).
  - Character reply: Copy · Regenerate (latest only) · Report.
- **Rating:** thumbs up / down appear under the latest completed reply, small and secondary, next to Listen. Thumbs down opens an optional chip row: "Out of character", "Too long", "Didn't understand me", "Inappropriate", "Other". Rating again changes the value.
- **Regenerate:** the reply fades to 40% and streams a new version in place. When there's more than one version: `‹ 2 / 3 ›` below the bubble; swipe horizontally on the bubble to switch. The selected version is what the character "said".
- **Edit:** the message text moves back into the composer with an "Editing" chip and a ✕. Sending replaces the message and regenerates the reply after it.

| State | Behaviour |
|---|---|
| Offline | Regenerate and Edit queue like a send; the bubble shows "Waiting for connection". |
| Reply streaming | Actions on the streaming bubble are disabled except Stop. |
| Reported | The bubble collapses to "You reported this message" with an Undo for 5 s. |

### 3.3 Safety moments · FR-1.3, FR-1.6, FR-1.9, FR-1.11

**Crisis card (FR-1.3)**
- Appears under the character's reply as a full-width card in the neutral surface colour, not the character's accent, with a soft entry (no bounce).
- Content: "It sounds like things are really hard right now. You don't have to go through this alone." Then the helpline for the user's country as a large tappable row (call or text), and "More helplines".
- "I'm safe for now" button enables after 5 s (a visible countdown ring, not a disabled grey button).
- The chat stays usable underneath; the character keeps replying supportively.
- Never shows as a push notification and is never behind a paywall (FR-11.4).

**Take a break (FR-1.6)**
- After 60 minutes of continuous chat: an inline system row, not a modal. "You've been chatting for an hour. Maybe stretch, drink some water?" Buttons: "Thanks" (dismiss) · "Remind me less" (opens Settings > Privacy).

**Sexual-content boundary (FR-1.11)**
- No system UI at all: the character handles it in its own voice. If moderation blocks a user message, the composer keeps the text and a small inline note says "That message can't be sent in Ember" with a "Why?" link to the content rules.

### 3.4 Character sheet · FR-6.3, FR-1.14, FR-10.3

Tap the character's avatar or name in the chat header → bottom sheet:
- Large sphere, name, tagline.
- **Memory** row: "Remembers 12 things about you" → memory screen. Signed out: "Sign in so Luna can remember you" (FR-6.5).
- **Romance** switch for this character (inherits the global setting; FR-1.14).
- **Voice** switch (moves the existing header toggle here as well).
- **Notifications from Luna** switch (R3).
- **Clear conversation** (existing action, moved here, with confirmation).

### 3.5 Memory screen · FR-6.3, FR-6.4, FR-6.8

- Title: "What Luna remembers". Subtitle: "Only Luna knows these. You can change or remove any of them."
- List grouped by **About you**, **Your people**, **Things going on**. Each row: the fact as a short sentence, date learned. Swipe left to delete; tap to edit inline.
- Top: **Memory** master switch for this character. Off → "Luna won't remember new things. Existing memories are kept until you delete them." with "Delete all".
- **Add a memory** button: free text, which is the only way to store sensitive categories (FR-6.4).
- Empty state: sphere with a soft glow and "Luna will remember things you share, like your name or what's happening this week."
- Loading: skeleton rows. Error: inline retry. Offline: read-only cached list with a banner.

### 3.6 Accounts · FR-3.1 to FR-3.6

**Entry points:** Settings > Account, the memory row (signed out), and a one-time soft prompt after the 10th message: "Save your chats so they're safe if you change phones" (dismissible, never shown again after two dismissals).

**Sign-in sheet:** Continue with Apple · Continue with Google · Email me a link. Below: "Your chats on this phone will be saved to your account."

**Conflict:** signing into an account that already has chats while this device has guest chats → "Combine chats from this phone with your account?" [Combine] [Keep account chats only]. No silent loss.

**Account screen:** email or provider, **Export my data** (prepares a file, then share sheet), **Sign out** (confirm: "Chats will be removed from this phone. They stay in your account."), **Delete account** (two-step: explains what's deleted and the 30-day window, then type DELETE).

### 3.7 Voice input and conversation mode · FR-5.1 to FR-5.5 (R2)

**Hold to talk**
- A mic button replaces the send button while the composer is empty. Press and hold: the composer turns into a live waveform with the transcript appearing; release to put the text into the composer (not sent). Slide left to cancel. Haptic: light tap on start, soft on release.

**Conversation mode**
- Long-press the mic (or tap the waveform icon in the header) → full-screen view: the character's sphere large in the centre, dim background, captions under it.
- States: **Listening** (sphere breathes slowly; captions show your words), **Thinking** (orbiting moon speeds up), **Speaking** (sphere pulses with the voice; captions show the reply), **Paused** (when a call or another app takes audio).
- Controls: big **End** button; mute mic; captions on/off.
- Talking while the character speaks stops it and starts listening (barge-in).
- Reduce Motion: no breathing or pulsing; state shown by label and colour only.
- Permission denied: a card explaining why the mic is needed with "Open Settings"; the rest of the app works.

### 3.8 Settings

| Section | Rows |
|---|---|
| Account | Sign in / account details |
| Chat | Romance (global) · Voice by default · Haptics |
| Wellbeing | Break reminders (on/off, interval) · What Ember is · Helplines |
| Privacy | Share anonymous usage data · Export · Delete account |
| About | Version, terms, privacy policy, content rules |

## 4. Content and copy rules

- Second person, short sentences, no jargon. "Chat", not "session". "Character", not "bot".
- Never write copy in a character's voice for system messages; system text is neutral.
- Banned anywhere in system copy and notifications: guilt ("Luna misses you"), urgency ("Don't lose your streak"), pet names, romantic wording on the lock screen (FR-10.2).
- Errors say what happened and what to do: "Couldn't reach Luna. Check your connection and tap Retry."

## 5. Accessibility

- All new controls have roles, labels and hints; the action sheet is reachable without long-press via a VoiceOver custom action ("Actions") on each bubble.
- Version switcher `‹ 2 / 3 ›` is an adjustable control for VoiceOver (swipe up / down).
- Conversation mode announces state changes through a live region; captions can't be turned off while VoiceOver is on.
- Crisis card is announced immediately (assertive live region) and its helpline row is the first focus.
- Dynamic Type up to the largest accessibility size; the memory list and settings wrap rather than truncate.
- Contrast WCAG 2.2 AA in every accent colour (checked against the dark surface with the existing `readableOn` helper).

## 6. R3 outline (to detail later)

- **Character creator:** 4 steps (look, personality, voice, greeting) with a live preview chat panel; rejection messages explain which rule was hit (FR-8.5).
- **Notifications:** permission asked in context after the 3rd conversation with a preview of what a check-in looks like; quiet hours picker.
- **Ember+:** a single, honest paywall shown only when a limit is hit or from Settings; shows what's free forever, including crisis support.
- **Multiple conversations:** per-character conversation list behind the character sheet.

## 7. Open UX questions

1. Should romance default on (current PRD) or off with an opt-in during onboarding? Default off is the safer, more conservative choice.
2. Where does voice conversation mode live in the long run: a header button or the mic long-press only?
