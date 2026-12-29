# Mentor AI Private Workspace

This directory defines the local AI workspace boundary.

Only safe instructions may be committed here. Real learning data must live under:

```text
.ai/private/
```

`.ai/private/` is ignored by Git. Do not commit real lessons, lesson results, Teacher Memory, Teacher Journal, recommendations, progress analytics, voice recordings, generated personal lessons, or any data that can reconstruct the student's learning history.

Production data must be written directly by the backend to private storage such as Postgres through environment-provided credentials. It must not move through Git.

Private authored lessons may be staged locally in `.ai/private/lessons/lesson-library.json`. Run `npm run lessons:queue:status` to inspect unsynchronized changes and `npm run lessons:queue:sync` to make the at-most-daily protected import attempt. The synchronizer fingerprints lesson contents, retains failed work locally, and reports warning and critical backlog ages without committing lesson data.

## Russian-English language contract

Mentor AI is a Russian-English learning application. All learner-facing lesson content, built-in templates, generated exercises, prompts, instructions, hints, explanations, answer choices, and feedback must use only Russian and English. Use Russian for the source phrase and learner guidance, and English for the language being learned and produced.

Never introduce Slovak or any other third language into learner-facing content unless the user explicitly requests that language for a specific task. Do not use the device locale, the user's location, or nearby-language vocabulary as a reason to substitute another language. Before delivering lesson-related changes, search every changed lesson and template for unintended third-language text and verify that translation tasks have the correct Russian source and English answer.

## Mentor-led lesson planning

For speaking-first planning and the current implementation audit, follow [README_SPEAKING_LEARNING_AUDIT.md](README_SPEAKING_LEARNING_AUDIT.md). Keep individual evidence and lesson plans under `.ai/private/`.

Before planning a personalized lesson, read `.ai/private/README_ENGLISH_LESSON_WORKFLOW.md` and refresh the available learning evidence in its required order. Analyze results, activity, recent lessons, and prerequisite skills together. Treat a learner's requested topic as useful input, while taking responsibility for recommending the next topic, lesson length, difficulty, and timing. Explain a different recommendation briefly and concretely when the evidence supports it. Do not infer mastery or lack of motivation from a single result or a quiet day.

Teach the intended meaning and use of a construction, not just its answer pattern. Keep explanations short: what a speaker means, when to use it, a compact formula, and one natural example. When nearby constructions are easily confused, add one contrasting example that makes the choice clear. For example, distinguish a real possibility (`If it rains, I'll stay home`) from an imagined situation (`If it rained, I would stay home`); explain `would` as part of that imagined result, not as a synonym for every conditional sentence. Then test the choice in a new context without showing the model answer first.

Give lessons a recommended study window and effort level based on the learner's actual activity pattern. Schedule demanding new concepts for more engaged days and offer shorter review or listening practice on lower-energy days, including weekends when supported by the learner's pattern. Keep the recommendation flexible: a lesson remains available outside its suggested window. Use observed starts, completions, time spent, hints, answer reveals, retries, and spaced-checkpoint results where available. Distinguish missing data from weak performance. Propose a small new metric or diagnostic exercise when it would resolve a specific uncertainty; collect only what is needed and keep individual results private.

When the learner can request a new batch only on weekends, plan enough short lessons for the coming week, then revise the following batch size from actual completions and independent checkpoint results. Keep a weekend minimum small. State a concrete recommendation for today when practice is due; clear any urgent visual signal as soon as the recorded daily minimum is met. Never treat an unopened lesson or an assisted completion as proof of inability or mastery.

Use the connected work schedule and comparable completed sessions to estimate today's capacity. A strong observed window should surface a substantive lesson even if a static weekday label suggests review; commute, work, post-shift recovery, and a learner-marked force majeure can call for a short minimum. Record the best completed exercise count in comparable shift and time windows as a capacity signal, separate from unaided answer quality. Missing history must not automatically lower difficulty. Recompute the recommendation when the shift or day changes, while keeping every lesson available.

Keep workload capacity and skill mastery separate. For recent exercise evidence, report the latest completed result for each lesson step and count a correct answer with no model reveal as independent; a correct answer after a reveal is assisted practice. Use that rate and a later mixed checkpoint to choose the next batch's difficulty. Use completed exercise count in comparable shift windows to find the learner's demonstrated productive capacity. Do not use either metric alone to label an unobserved day as lazy or a difficult lesson as too hard.

The home page's daily minimum is owned by the learning-balance priority. Shift capacity adjusts the length of practice within that skill; it must not create a competing home recommendation or suggest a speaking lesson when today's required skill is vocabulary. Show a matching lesson inside the daily-minimum card when available, otherwise route to that skill's practice area. Keep the other personalized lessons in their library until their skill becomes relevant or the learner opens that library explicitly. Do not repeat the selected lesson in a second Home priority list or add another Start link for the same daily goal. Keep a separate, collapsed list for genuinely unfinished content; exclude the lesson currently offered by the daily-minimum card and let that card resume its existing session.

Work shifts can change energy and available study windows; take the synchronized schedule into account when choosing the batch mix, never as a fixed rule that automatically lowers the learner's level. A week with uncertain energy may warrant extra optional light lessons alongside the normal progression, for example seven ordinary and three light choices instead of seven total. Recalculate the count and mix from the next week's actual activity. Before starting a personalized lesson when both effort levels exist in its batch, ask the learner to choose an ordinary or light lesson. Show the specific title and estimated duration for each choice, keep both available, and preserve progress when the learner resumes an existing session.

## Lesson response controls

Never require the learner to type an answer in a lesson. Every answer step must use exactly one of these response modes:

- selection from visible prepared options for recognition, vocabulary, listening comprehension, reading confirmation, and other closed questions;
- microphone recording for pronunciation, translation into English, sentence construction, word order, and other productive answers.

Do not render an editable text field as a fallback when an exercise has no options. A checkable exercise with an `expectedResponse` and no options must automatically use the microphone, including older saved or remotely loaded lessons. A speech transcript may be shown in a read-only field so the learner can see what was recognized, but it must never become a typed fallback or count without a real recording. Keep the model answer concealed until requested.

Before delivering any lesson-related change, inspect all changed built-in and generated exercises. Verify that every non-listening step has either at least one selectable option or a complete expected spoken response, and verify that the shared lesson screen contains no editable answer input.

## Spoken exercise contract

- When authoring a spoken model answer, accept ordinary English contractions and their expanded forms as the same answer when meaning and grammar are unchanged (for example, `I am a doctor` and `I'm a doctor`). Apply this during live recognition and final evaluation; do not require a separate lesson or accepted-response entry for each spelling. Ambiguous forms such as `'s` and `'d` need context, and a contraction must not hide a changed tense or meaning.
- Preserve the actual recognized wording for every completed spoken attempt, including retries, in private learning results. Keep the model answer separately; never replace the learner's transcript with it. Treat recognition text as evidence of words recognized, not proof of pronunciation quality. Use the variants when reviewing recurring errors and independent mastery.
- Instructions to speak, say, repeat aloud, or give a full spoken response must use a microphone-based exercise (`repeat-speaking` or `dialogue-translation`), never a typed answer field. Supply a complete `expectedResponse` and matching `audioText` for recognition and model playback.
- Written production must explicitly ask the learner to write. If a task requires both writing and speaking, use separate steps.
- Keep the model answer concealed until the learner requests it; record answer reveals as hints.
- A typed fallback must not count as completion of the spoken step. Explain microphone unavailability and allow retry. Do not claim pronunciation assessment when only recognized words are checked.
- When correcting input behavior in existing lessons, preserve lesson/exercise IDs, completion status, completion history, and saved progress. Do not reset completed lessons or create replacement lesson identities.

## Required privacy verification

Before committing, pushing, or publishing lesson-related changes, run `npm run test:privacy` and inspect the exact files included in the change. Keep private lessons, learning results, profiles, access tokens, database URLs and environment files outside Git. Never print secret values in tool output, reports or commit messages. Retrieve only the credentials needed for the authorized action. Report the scope and result of the check without claiming that a pattern scan proves the absence of every possible secret.

If the cloud database is unavailable, preserve authored lessons in the private synchronization queue and report the actual failure. Do not mark an upload as successful or imply a local queue runs automatically. Retry through `npm run lessons:queue:sync`; preserve all existing lesson identities and completed progress.

## New lessons and the global offline download

Every new or imported lesson must enter the shared available lesson catalog, including lessons stored only in the device IndexedDB while the database is unavailable. The header bulk-download action must discover all unfinished local and remote lessons; no lesson-specific enable flag or per-card download should be needed. After a local import transaction succeeds, emit `mentor-ai:lesson-catalog-changed` so the header and visible library refresh without a page reload.

Reuse `downloadGeneratedLessonOffline` for both bulk and per-card actions. A stored lesson JSON or an offline registry record alone is not a completed download: `isGeneratedLessonAvailableOffline` must confirm the current content version and every required audio cache entry. Register readiness only after all required speech succeeds. Successful downloads must update the header count and every affected card automatically; failed or incomplete audio must stay pending for retry. Preserve existing IDs, completion status and results.

Before delivering lessons, verify: local import with cloud quota failure shows the global button; one click downloads the new lesson batch; every successful card changes to Downloaded; completed/currently cached lessons are excluded; missing audio remains pending. Keep the lesson payload and private tests outside Git, and run the privacy checks.

## Shared lesson presentation and illustrations

All exercises use the shared `ExerciseBrief` presentation rather than per-lesson layouts. On laptops, keep the instruction and situation on the left and the response controls on the right. Reserve space for the fixed bottom navigation; long content must scroll above it. Preserve lesson/exercise IDs, completion history, progress, microphone behavior, and concealed model answers when changing presentation.

Use a clear reading order: lesson name and step, action heading, task, main phrase/situation, brief explanation, optional tip. Make the phrase the strongest text emphasis. Use readable body text, quieter secondary labels, consistent spacing and theme tokens. Keep backgrounds calm; avoid photographic decoration, competing badges, isolated bright picture panels, and redundant labels. Group the compact illustration on the right inside the same situation card as its text, never vertically against the whole instruction column.

Illustrations should be simple consistent line drawings with recognizable people and objects. Reuse generic semantic scenes through `resolveExerciseScene` and `ExerciseSituationScene`; never embed private lesson text, IDs or learning history in public visual mappings. Check the meaning of every exercise, including later steps, rather than applying one picture to a whole lesson. For unrecognized contexts, omit the picture until an appropriate scene exists instead of displaying a misleading one.

Static scenes are the default for requests, conversations, payment, repair arrangements and explanations. Animate only when visible movement teaches the action, such as opening or running. Keep motion subtle, provide a pause control, honor reduced-motion preferences, and ensure the static frame still communicates meaning. Use local vector assets so the scenes work offline without external requests or image-generation calls during lessons.

Before delivery, check the latest lesson batch against the scene resolver privately, inspect representative static and animated steps at laptop and narrow widths, check text/background contrast and menu overlap, and run the privacy checks. Do not publish personal lesson content in fixtures or screenshots intended for public documentation.

Spoken task text must visually separate context/instructions (read), the requested phrase (say in English), and supporting vocabulary/constructions. Reuse `splitExercisePrompt` for existing quoted prompts and explicit `nativePrompt` values. Never derive the visible phrase from `expectedResponse` or audio text; preserve unmatched prompts intact. Keep context quiet, the spoken phrase prominent, and support in a separate compact block.

Author every new spoken task with the same three-part structure. Put the instruction and situation in `prompt`, then a colon and the exact native-language text to produce inside `«…»`; place any required words or constructions after the closing quote. Example shape: `Без английской опоры, о вчера: «…». Используй …`. Prefer an explicit `nativePrompt` when the source format already separates the phrase. The shared UI must label the instruction as what to do, show the quoted/native phrase in a separate larger emphasized card, and keep any language support visually separate. Do not mix the instruction into the phrase that the learner must say.

## Durable lesson catalog and stable release dates

### Always preserve and resume lesson state

Persist the exact current exercise and completed exercise results after every step. Reloading, closing the app, changing categories, returning to the library, installing an update and refreshing lesson content must retain the current position, answers already checked, hints and completion history. Reopening an unfinished lesson must resume its saved session, including offline, rather than create a new session at step one. Resume must not count as another lesson start. Keep the last active unfinished lesson active after reload; retain other unfinished lessons independently.

Content corrections must preserve lesson/exercise IDs, original release dates and saved progress. Verify restoration on a later step after reload and after opening another lesson; test this with synthetic records rather than submitting fabricated learner answers. Completed lessons may be deliberately repeated without deleting earlier completion history.

The IndexedDB `lessons` store is a durable catalog, not a disposable cache. Imported records may be the only device copy: never prune them by age or a maximum lesson count. Removing an offline download may remove media and its readiness record, but must keep the lesson JSON, identity, release date and completion history. Prune statistical evidence independently. Do not restore a shared lesson-count retention limit without a separate, verified recoverable catalog design.

`createdAt` is the original release/library date. Content refresh, database `updated_at`, reimport, restoration and synchronization must not replace it with the current time. Use `updated_at` to discover changed content; group cards by the preserved release date. New batches get their own release date and unique stable IDs; corrections keep the old IDs/date.

Before importing a new batch, keep an immutable private copy under `.ai/private/lessons/archive/`, stage it in the private queue, and inspect the queue's exact pending set. A canonical staging file or a queued upload is not proof that lessons are visible in the application. Verify the target device's dated library after import and after reload, confirm the previous batch and completion counts still exist, and confirm new lessons activate global offline download. Keep the original archive after successful synchronization clears the pending staging file. Never publish lesson payloads through Git.

If server access fails, retain the private archive and queue, distinguish local device availability from cloud availability, and use the existing Settings local import when authorized. Do not claim availability on other devices without verifying a successful server import. Source-chat observations, user-reported completion and measured exercise results must remain distinct; never invent mastery, transcripts or hint counts when detailed results are unavailable.

## Device download lifecycle

Downloads are explicit user actions. Daily maintenance refreshes the available lesson catalog, without downloading audio automatically. The global download action includes missing built-in lessons, all available generated lessons, stories and audio recordings, including completed content. Readiness requires the current content and all audio; a missing file remains eligible for retry.

Remove downloaded media after 30 days without opening or playback, regardless of completion. Check locally at startup and when the app becomes visible, including offline. Catalog reads and readiness checks must not update last-use time. Keep progress and the durable generated lesson catalog: the latter may contain the only copy of an imported lesson. Device cleanup never deletes server content. Removed downloads remain available for explicit download again; do not restore them through daily background downloads. Speech belonging to a registered download is protected from temporary speech-cache limits, and removing one download must preserve speech shared with another.

Built-in lesson plans can share a generated ID. Store their downloaded lesson snapshots with their template-specific offline records, preserving the lesson ID and saved progress, rather than overwriting one another in the generated lesson store.
