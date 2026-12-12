# 01 · Discovery brief: what Ember should build next

## Where Ember is today

| Area | Today | Gap |
|---|---|---|
| Core chat | Streaming replies, stop, retry, offline outbox, reconnect | One conversation per character; no copy, edit or regenerate |
| Characters | Four fixed characters, defined in backend code | No creation, search or new content without a release |
| Voice | Replies read aloud while streaming, per-character voice, barge-in | No voice **input**: the user still types |
| Identity and data | Chats stored only on the device | No accounts: a new phone or reinstall loses everything |
| Memory | The model sees only the recent conversation | Characters forget the user between sessions |
| Safety | Persona prompt kept server-side; input size limits | No age gate, moderation, crisis handling or reporting |
| Insight | Server logs only | No product analytics, crash reporting or latency metrics |
| Business | Free, unlimited | No way to pay for model costs |
| Reach | English, tested on iOS | No localisation; Android unverified |

## Users

| Persona | Who | Wants | Risk to us |
|---|---|---|---|
| **Unwinder** (primary) | 18-30, chats in the evening to relax or talk things through | A character that remembers them and feels present; voice | Loneliness or dependence; crisis moments |
| **Creator** | Likes building characters and stories | Make and tune their own characters, share them | Abusive or infringing personas |
| **Learner / practiser** (out of scope: companion-first decision) | Uses a character as a coach, a language partner or for interview practice | Focused sessions, corrections, progress | Expects factual accuracy |
| **Commuter** | Hands busy, eyes busy | Hands-free voice conversation | Background audio, noisy input |

## Competitor notes

Character.AI, Replika, Talkie and Pi set user expectations:
- User-made characters.
- Long-term memory.
- Two-way voice calls.
- Regenerate and rate replies.
- Notifications from characters.
- A paid tier for faster replies, better voices and more memory.

The category is under regulatory and press scrutiny over minors and mental health. Safety features are now a launch requirement, not a nice-to-have.

## Assumptions (to confirm)

1. The next 2-3 releases target adults (18+) in India and English-speaking markets first. Data protection must meet the DPDP Act 2023 and GDPR.
2. Team: 2 mobile engineers, 1 backend engineer, 1 designer, part-time PM. Quarters, not weeks.
3. Claude stays the model provider. Model cost per active user is the main cost line.
4. North-star metric: **weekly engaged conversations**, meaning conversations with at least 5 user messages in a week.

## Risks

- **Safety incident** (self-harm, a minor, sexual content) damages trust and draws regulators.
- **Model cost** grows faster than revenue once there's memory and voice.
- **Over-engagement design** (guilt-tripping notifications) harms users and invites App Store rejection.
- **Privacy:** memory and cloud sync hold intimate personal data.

## Decisions

| Date | Decision | Effect |
|---|---|---|
| 2026-12-12 | **Ember is a companion app**, not a coaching or learning utility. | The Unwinder is the primary persona. Learner use cases (lessons, corrections, progress tracking) are out of scope. Memory, voice and continuity matter most. Emotional wellbeing safeguards become requirements, not extras. |
| 2026-12-12 | **Romantic and flirtatious characters are allowed; sexual content is not.** | Adults (18+, already required) can have romantic or flirtatious chats, with built-in or user-made characters. Explicit sexual content stays blocked everywhere. Romance adds wellbeing risks (dependency, possessiveness), so extra safeguards apply. |

## Open questions

- Must the app open to under-18s eventually? If yes, the safety scope grows a lot.
- Will user-made characters be shareable publicly at launch, or private only?
