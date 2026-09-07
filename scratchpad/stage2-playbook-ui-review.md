# Stage 2 — Orchestration Playbook Renderer Review

**Verdict: REVISE** (2 HIGH, 10 MEDIUM outstanding)

- Scope: `OrchestrationPlaybookManager` + split editors (`Basics`, `Workers`, `Workflow`, `Rules`, `ScopePanel`, `PreviewPanel`, `Templates`), `orchestration-playbook-draft.ts`, `useOrchestrationPlaybooks`, `orchestration-playbook-client`, `runtime-orchestration-mutation-envelope`, `OrchestrationPane` integration, `en.json`, new renderer tests.
- Cross-checked against Stage 1: `src/main/runtime/rpc/methods/orchestration-playbooks.ts`, `src/main/runtime/orchestration/db/playbooks/*`, `src/shared/orchestration-playbook-{types,validation,samples}.ts`, `src/shared/orchestration-rpc-contract.ts`, `src/cli/{specs,handlers}/orchestration.ts`, `skill-guides/orchestration.md`.
- Read-only checks run (no repository file was modified):
  - `vitest run` on the 5 new/changed renderer test files → **5 files / 15 tests pass**.
  - `vitest run` on `orchestration-playbook-store.test.ts`, `orchestration-playbooks.test.ts`, `orchestration-contract-fence.test.ts` → **3 files / 25 tests pass**.
  - `oxlint` native + `--type-aware` code-quality configs over `components/settings`, `hooks`, `runtime` → **clean**.
  - `npm run verify:localization-catalog` → **passes** (see NIT-6 for why it does not catch the gap below).

The RPC/contract plumbing is solid: playbook mutations are registered in `ORCHESTRATION_MUTATION_METHODS`, the renderer attaches `orchestrationContractVersion`/`orchestrationRequestId` through `createRuntimeOrchestrationMutationEnvelope`, the fence test covers `agentOrchestration.playbookSave` replay, `expectedRevision` is passed on save/delete/activate, and `structuredClone` keeps the draft from mutating catalog state. The findings below are concentrated in the renderer's editing surface and in its **local re-derivation of policy resolution**, which diverges from the host resolver.

---

## HIGH

### H1 — List-field inputs strip their own separator, silently merging entries into one corrupted value

`file:line`
- `src/renderer/src/components/settings/orchestration-playbook-draft.ts:120-125` (`linesToValues`)
- `src/renderer/src/components/settings/OrchestrationPlaybookWorkers.tsx:172-186` (path rules), `:187-201` (capabilities)
- `src/renderer/src/components/settings/OrchestrationPlaybookWorkflow.tsx:272-286` (stage `dependsOn`)

All three are **controlled** inputs whose displayed value is `values.join(', ')` and whose `onChange` normalizes through `linesToValues`, which splits on `[,\n]`, trims, and drops empties. The separator the user types is therefore removed on the same keystroke that produced it, and the next character lands inside the previous token.

Reproduced (`node`, exact `linesToValues` source):

```
type 'a'   -> "a"
type ','   -> "a"      <- comma discarded
type ' '   -> "a"      <- space discarded
type 'b'   -> "ab"     <- entries merged
```

Failure scenario (path rules): the user types the placeholder value `src/main/**, src/shared/**`. The field ends up holding the single rule `src/main/**src/shared/**`. `WorkerSchema.pathRules` is `z.array(z.string().trim().min(1).max(1_024))` and `validatePolicyRelationships` does not inspect `pathRules`, so the corrupted rule **passes validation and is saved**, then is rendered into worker guidance by `buildRunPolicyGuidance`. Same for `capabilities`.

Failure scenario (dependencies): the user types `stage-1, stage-2` into stage 3's dependency field. The draft holds `dependsOn: ['stage-1stage-2']`, and `validateOrchestrationPlaybookPolicy` reports `workflow.stages.2.dependsOn: Unknown stage dependency: stage-1stage-2.`, blocking Save with a message that does not explain the cause. A multi-dependency DAG cannot be authored by keyboard at all — only by pasting a string that already contains the comma.

Why HIGH: three of the editor's fields are unusable by typing, and two of them corrupt persisted policy data silently rather than failing visibly. Fix direction: keep the raw text in local component state (or normalize on blur/submit) instead of round-tripping every keystroke through `linesToValues`.

### H2 — The panel's effective-policy readout re-implements resolution and ignores `activation: 'manual'` and the project→global fallthrough

`file:line`
- `src/renderer/src/components/settings/orchestration-playbook-draft.ts:96-111` (`getEffectiveAssignment`)
- `src/renderer/src/components/settings/OrchestrationPlaybookScopePanel.tsx:44-51` (`direct`, `effective`, `selectedIsDirect`), `:170-181` (`data-testid="effective-playbook"`)
- Host contract: `src/main/runtime/orchestration/db/playbooks/playbook-assignment-store.ts:122-127`
- Documented contract: `skill-guides/orchestration.md` — "`manual` playbooks never bind through Project or Global assignment; select them with `--playbook`."
- Reachability: `src/shared/orchestration-playbook-samples.ts:202,213` — the shipped sample `builtin-release-review-recovery` ("Codex Lead — Release Review & Recovery") has `activation: 'manual'`.

`resolveEffectiveOrchestrationPlaybook` skips any assigned playbook whose `activation === 'manual'` and continues to the next candidate scope (verified by the passing Stage 1 test `applies manual playbooks only when a Run selects them explicitly`, `orchestration-playbook-store.test.ts:66-81`). The renderer's `getEffectiveAssignment` looks only at the assignment rows: it never reads `activation`, and it never falls through from a project assignment to the global one.

Two concrete divergences:

1. **Inert policy presented as active.** Click "Customize sample" on the third sample card → `agentOrchestration.playbookCloneTemplate` saves it with `activation: 'manual'` → ScopePanel → "Activate here" (scope defaults to Global). The row then reads `Effective policy: Codex Lead — Release Review & Recovery (global)` and the button relabels to **"Active here"**. The host will never bind that playbook to any Run; every `runCreate` resolves to `undefined` and produces `policySnapshot: null`. Nothing in the UI reveals this — `activation` lives in the Basics panel above, whose only copy is "Adaptive lets Codex decide when delegation materially helps."
2. **Wrong playbook named.** With a `manual` playbook assigned to `project-1` and an `adaptive` playbook assigned to Global, the host resolves to the **global** playbook for `project-1`; the panel reports the **project** playbook with `source: project`.

Why HIGH: the panel's single "which policy will actually run" indicator can name a playbook that the runtime provably ignores, on a one-click path from a shipped sample, for a playbook whose name advertises release-safety review. Fix direction: call `agentOrchestration.playbookResolve` (already implemented, `orchestration-playbooks.ts:118-131`) instead of re-deriving resolution client-side; at minimum, reflect `activation` in `getEffectiveAssignment` and warn on activating a `manual` playbook.

---

## MEDIUM

### M1 — Every mutation unmounts the whole editor and drops keyboard focus

`useOrchestrationPlaybooks.ts:54` sets `setAvailability('loading')` unconditionally at the top of `refresh`, and `mutate` (`:84-100`) awaits `refresh()` after every operation. `OrchestrationPlaybookManager.tsx:144-146` returns `<PlaybookAvailability/>` for any `availability !== 'supported'`.

Failure scenario: user clicks **Save changes**. The save resolves, `refresh()` flips availability to `'loading'`, and the entire form (Basics/Workers/Workflow/Rules/Scope/Preview) is replaced by the "Loading orchestration playbooks…" placeholder for the duration of two more round trips (`status.get` + `playbookList` on a local target), then remounts. Scroll position, open `<details>` sections, and — because the focused Save button itself unmounts — keyboard focus are all lost; focus falls back to `<body>`. This happens on save, delete, clone, activate, and deactivate. `busy` already exists as the correct in-place signal; `refresh` should not re-enter the availability gate once support is established.

### M2 — Delete confirmation hides the cascade deactivation of Global/Project assignments

`OrchestrationPlaybookManager.tsx:115-142` vs `playbook-store.ts:169-171`.

`deleteOrchestrationPlaybook` runs `DELETE FROM orchestration_playbook_assignments WHERE playbook_id = ?` before deleting the playbook. The prompt is only `Delete “{{name}}”?`.

Failure scenario: a playbook is the active Global policy for the host and the Project override for two projects. Deleting it silently removes all three assignments, so every subsequent Run resolves to no policy. `controller.catalog.assignments` is already in scope in the Manager, so the affected scopes could be named in the confirmation and are not.

### M3 — Scope deactivation is unconfirmed and mislabeled for Global

`OrchestrationPlaybookScopePanel.tsx:160-168`.

The button renders whenever a `direct` assignment exists for the selected scope, including `{kind:'global'}`, and calls `onDeactivate` immediately with no confirmation. Two problems:

- Label copy: for the Global scope this is not an "override" — it is the host-wide base policy, and removing it changes behavior for every project on the host (the sibling option is literally labeled "Global · all projects on this host").
- Delete is gated behind a confirm; this equally consequential action is not.

### M4 — `title` hints on disabled Buttons can never be seen, and are invisible to assistive tech

`OrchestrationPlaybookScopePanel.tsx:135-148` ("Save changes before activation."), `OrchestrationPlaybookPreviewPanel.tsx:32-53` ("Save changes before previewing."), against `src/renderer/src/components/ui/button.tsx:8`, whose base class includes `disabled:pointer-events-none`.

With pointer events suppressed the element never receives hover, so the native tooltip never renders; a `disabled` button is also removed from the tab order, so screen-reader users get no announcement either. Failure scenario: the user edits a stage name, then finds both **Activate here** and **Preview** greyed out with no on-screen reason and no reachable explanation. Fix direction: render the reason as visible helper text next to the buttons (or keep the button enabled with `aria-disabled` + a `Tooltip`).

### M5 — `loadPreview` has no sequence/unmount guard, and preview is not cleared on save or clone

`useOrchestrationPlaybooks.ts:129-145`; `OrchestrationPlaybookManager.tsx:80-94` (`cloneTemplate`), `:96-113` (`save`), `:53-61` (`selectPlaybook`, which *does* call `clearPreview`).

`refresh` is protected by `requestSequence` (`:53,58,65`), but `loadPreview` writes `setPreview`/`setBusy`/`setError` with no guard at all. Two failure scenarios:

1. The user previews playbook A, then switches the focused runtime environment (changing `target`) or unmounts the settings pane before the response lands; A's guidance from the previous host is committed into state.
2. `save()` and `cloneTemplate()` both change the selected playbook/revision without calling `clearPreview()`. After cloning a sample while a previous preview is open, the Preview panel keeps rendering **playbook A's** coordinator/worker guidance under **playbook B's** editor; after saving, it renders revision *n-1*'s guidance. The panel shows no playbook name or revision, so the staleness is undetectable.

### M6 — `window.confirm` instead of the repo's confirmation dialog

`OrchestrationPlaybookManager.tsx:118`. This is the **only** `window.confirm` in `src/renderer/src` (verified by grep, excluding tests). The repo ships `src/renderer/src/components/confirmation-dialog.tsx` + `confirmation-dialog-context.ts` with a `useConfirmationDialog()` hook supporting `confirmVariant: 'destructive'`. `AGENTS.md` requires all UI to follow `docs/STYLEGUIDE.md` and the shadcn primitives; a native Chromium modal ignores the design system, blocks the renderer, and is why the delete path has no test coverage.

### M7 — Playbook state is routed through the skill-discovery target resolver, which silently collapses to the local host

`useOrchestrationPlaybooks.ts:40` → `use-active-skill-discovery-runtime-target.ts:20-39` → `src/renderer/src/lib/single-runtime-legacy-owner.ts` → `runtime-client-target.ts:5-10`.

`getSingleFocusedRuntimeEnvironmentId` returns the focused id **only when exactly one runtime environment is saved**; otherwise it returns `null`, and `getActiveRuntimeTarget(null)` yields `{kind:'local'}`. The hook's own doc comment scopes that trade-off to skill scan/install parity (#6789).

Failure scenario: a user with two saved remote runtimes, focused on remote B, opens Settings → Orchestration. The manager lists, saves, and activates playbooks on the **local** host's orchestration DB. The scope option reads "Global · all projects on this host" and no host name appears anywhere in the pane, so there is no way to tell which host was configured. Playbooks are host-owned state (per `ORCHESTRATION_PLAYBOOK_RUNTIME_CAPABILITY`'s own comment, "the state-owning host"); this needs an explicit host target plus a visible host label.

### M8 — The Rules and Workers panels present guidance-only fields as enforced safety gates

`OrchestrationPlaybookRules.tsx:19-107`, `OrchestrationPlaybookWorkers.tsx:122-153`, against `skill-guides/orchestration.md`: *"Stage ordering, worker access (`read-only`/`write`), path rules, one-writer ownership, gates, and fallback are injected as coordinator/worker guidance and shown in previews, but are not yet filesystem or scheduler enforcement. Treat those fields as visible policy intent."* Enforced today: coordinator identity, worker allowlist, reused-terminal identity, snapshot integrity, `maxParallel`.

The UI states the opposite: the section is titled "Safety gates and fallback", "One writer per file" is described as *"Block overlapping write ownership between active agents"*, and the worker access select offers "Read only" / "Write" with no qualifier. A user will reasonably conclude that setting Grok to read-only is enforced by the runtime. Given the safety framing, the copy needs to say these are agent guidance, not enforcement.

### M9 — Project-scoped assignments are effectively unreachable: the UI never exposes the `projectId` the CLI requires

`OrchestrationPlaybookScopePanel.tsx:124-132` (options render `project.project.displayName` only, value is `project:${projectId}`) + `settings-project-list.ts:47-69` / `src/shared/project-host-setup-projection.ts:249` (`projectId` is the internal derived `getProjectId(repo)`) + `src/cli/specs/orchestration.ts` and `src/cli/handlers/orchestration.ts` (`--project-id` is a free-form flag, never derived from cwd).

Failure scenario: the user activates a playbook for "Project · orca-fork". For that assignment to ever win, the coordinator must run `orca orchestration run-create --project-id <internal id>`. That id is displayed nowhere in the playbook pane (only the display name is), and nothing auto-supplies it, so the project override is silently never applied and the Global assignment wins instead. Either surface the id (copyable) or derive it host-side from the coordinator terminal's repo.

### M10 — Unreadable playbooks are a count-only dead end that can hard-block Run creation

`OrchestrationPlaybookManager.tsx:290-299` (count-only banner), `:255` (ScopePanel renders only when a readable playbook is selected), `:219-287` (no editor at all when `draft` is null) + `playbook-assignment-store.ts:104-115`.

`resolveEffectiveOrchestrationPlaybook` calls `getOrchestrationPlaybook`, which **throws** `policy_unreadable` when the stored policy no longer parses (the version-skew case `parseStoredPolicy`/`snapshotFromRow` are built for). So a Global assignment pointing at an unreadable playbook fails every Run resolution closed.

Failure scenarios:
- The banner says "*N* saved playbooks need migration before editing" but offers no migrate, inspect, or delete affordance; `listOrchestrationPlaybooks` filters unreadable rows out of `catalog.saved`, so they can never be selected.
- If the assignment's target is unreadable, `effectiveName` falls back to `effective.assignment.playbookId` (`ScopePanel.tsx:46-49`) and the panel renders `Effective policy: <raw playbook id> (global)` with no error styling.
- If **all** saved playbooks are unreadable, `catalog.saved` is empty → the auto-select effect finds no `next` → `draft` stays null → the ScopePanel (the only host of the deactivate control) never renders → the broken assignment cannot be cleared from the UI at all, while every Run keeps failing.

### M11 — Workflow stages cannot be reordered, behind a drag handle that does nothing

`OrchestrationPlaybookWorkflow.tsx:166` renders `<GripVertical aria-hidden="true">` per row, but no drag-and-drop, no move up/down controls, and no reorder path exist anywhere in the component — stage editing is append-only (`:61-66`) plus delete (`:287-300`). `workflow.strategy` includes `sequential` and `parallel`, which read the stage array order, so order is semantically load-bearing. A user who mis-orders stages must delete and re-add every stage after the insertion point. The grip icon actively advertises a capability that is not implemented.

---

## NITs / LOW

1. **`maxParallel` accepts non-numbers** — `OrchestrationPlaybookWorkflow.tsx:144-155` uses `Number(event.target.value)`. Clearing the field gives `0`, which fails `z.number().min(1)` and blocks Save with a raw Zod message; `-`/`e` can yield `NaN`, which React warns about on a controlled `value` and which `JSON.stringify` serializes as `null` in both the dirty check and the RPC payload. Clamp to `[1,8]` and ignore empty input.
2. **Dead ternary** — `orchestration-playbook-draft.ts:35-36`: `playbook.origin === 'user' ? playbook.sourceTemplateId : playbook.sourceTemplateId`. Both branches are identical; for a template the value is typed `null`, and the Manager separately overrides it in `createNew` (`OrchestrationPlaybookManager.tsx:75`). Collapse it, or make the template branch return `playbook.id` and drop the override.
3. **Worker toggle discards customization** — `OrchestrationPlaybookWorkers.tsx:42-63`: switching a worker off and on again replaces the user's `role`, `access`, `pathRules`, and `capabilities` with `WORKER_DEFAULTS`, with no undo. Consider retaining the last-known worker config while disabled.
4. **JSON-string dirty check is key-order sensitive** — `orchestration-playbook-draft.ts:65`. Re-enabling a worker inserts `WORKER_DEFAULTS`' literal key order, which can differ from the stored row's, producing a false "dirty" on a semantically identical policy.
5. **Untranslated / non-pluralized interpolations** — `Manager.tsx:293-297` (`{{count}} saved playbooks need migration`), `PreviewPanel.tsx:69-73` (`{{count}} issues`), `Templates.tsx:62-68` (`{{count}} stages`) have no plural forms; `ScopePanel.tsx:170-181` interpolates the raw enum `effective.source` (`project`/`global`) into translated copy.
6. **Three i18n keys referenced but absent from `en.json`** — `auto.components.settings.orchestration.search.{7c477c13fe,f62710eaea,7b02607c69}` (added in `orchestration-search.ts`); all 140 `OrchestrationPlaybook*` keys are present. English still renders via `translate`'s `defaultValue`, and `verify:localization-catalog` passes because its `LOCALIZATION_FUNCTION_NAMES` is `{t, translate, translateMain}` and does not scan `translateSearchKeyword`. Context: ~70 pre-existing `translateSearchKeyword` keys across settings are already in this state, so this matches prevailing practice rather than regressing it.
7. **`sourceTemplateId: null` cannot clear the field** — `OrchestrationPlaybookSaveInput.sourceTemplateId` is typed `string | null` (`orchestration-playbook-client.ts:37`), but `OptionalString` (`rpc/schemas.ts:27-31`) coerces `null` → `undefined`, and the store then treats `undefined` as "keep existing" (`playbook-store.ts:123-125`). No UI path exercises this today; the client type is misleading.
8. **Extra round trip per refresh on local targets** — `orchestration-playbook-client.ts:50-51` calls `status.get` on every `refresh` for `{kind:'local'}`, while the environment path goes through the cached `runtimeEnvironmentSupportsCapability`. Combined with M1 this is two RPCs per mutation.
9. **Editing an active playbook silently changes host-wide behavior for new Runs** — `playbook-store.ts:129-135` updates `playbook_revision` on every assignment pointing at the saved playbook. `OrchestrationPlaybookRules.tsx:24-27` correctly says in-flight Runs are frozen, but nothing warns that saving re-points the live Global/Project policy for future Runs.
10. **Activation gives no hint that existing Runs are unaffected** — per `skill-guides/orchestration.md` ("A pre-existing Run with `policySnapshot: null` remains unenforced; create a new Run to adopt a newly activated playbook"), but the ScopePanel does not say so.

---

## Test gaps

Existing coverage is real but thin — `OrchestrationPlaybookManager.test.tsx` mocks the entire controller, so no test exercises `useOrchestrationPlaybooks` itself, and `OrchestrationPane.test.tsx` only stubs the manager out (`vi.mock('./OrchestrationPlaybookManager')`), so the pane integration is asserted at zero depth.

Uncovered, in rough priority order:

1. `linesToValues`-backed inputs (H1) — no test types into path rules, capabilities, or `dependsOn`. A single "type `a,b` → expect two entries" assertion would have caught it.
2. Effective-policy resolution against `activation: 'manual'` and project→global fallthrough (H2). `orchestration-playbook-draft.test.ts:51-65` covers project-over-global but never a `manual` playbook, even though the Stage 1 store test does.
3. `useOrchestrationPlaybooks` has **no test file at all**: no coverage of the `availability` state machine (`resolving`/`loading`/`unsupported`/`error` + Retry), the `requestSequence` guard, the missing guard in `loadPreview`, or error surfacing.
4. Delete path: `mocks.remove` is registered but never given a resolved value and never asserted; the `window.confirm` gate is never exercised (confirm or cancel).
5. Deactivate: `mocks.deactivate` is registered and never asserted.
6. Revision conflict: no test that a `playbook_revision_conflict` from save/activate reaches `controller.error` and is rendered (`Manager.tsx:300`).
7. Dirty-state gating: no test that editing disables Activate/Preview, nor that the (currently unreachable) explanation is discoverable.
8. Project-scoped activation from the UI: the Manager test only asserts `{kind:'global'}`; `projects` is mocked as `repos: []`, so the project options never render.
9. Unreadable-playbook states (M10), including the zero-readable-playbooks dead end.
10. Preview staleness after `save`/`cloneTemplate` (M5).

---

## Summary

| Severity | Count | IDs |
|---|---|---|
| HIGH | 2 | H1 list-field separator stripping / data corruption; H2 client-side resolution ignores `manual` + fallthrough |
| MEDIUM | 11 | M1 editor unmount on every mutation; M2 delete cascade undisclosed; M3 unconfirmed/mislabeled deactivate; M4 unreachable disabled-button hints; M5 unguarded + uncleared preview; M6 `window.confirm`; M7 wrong-host routing; M8 guidance presented as enforcement; M9 unreachable project scope; M10 unreadable-playbook dead end; M11 no stage reordering behind a fake drag handle |
| LOW/NIT | 10 | see NIT list |

Because HIGH and MEDIUM findings remain, the verdict is **REVISE**. H1 and H2 are the two that change user-visible correctness rather than polish: H1 corrupts saved policy through normal typing, and H2 tells the user a policy is active when the host provably ignores it.
