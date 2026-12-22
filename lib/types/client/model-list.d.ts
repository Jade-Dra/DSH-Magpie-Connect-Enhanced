import { type CandidateRow, type ModelRow } from './model-visibility.ts';
import type { MagpieModelOverride, MagpieModelOverrides } from '../model-overrides.ts';
/**
 * The model list of the Magpie gateway, plus the action that asks the gateway
 * what it serves.
 *
 * The section mirrors DSH's native model catalog editor: a foldable "Models"
 * heading carrying the state text and its reset actions, a list of compact
 * rows, and the add action at the end. Rows are the allowlist, so a row absent
 * from the list is a model the picker does not offer; removing one is a real
 * removal, not a visibility toggle.
 *
 * A folded row is the drag source for the custom order: dropping one before or
 * after another writes the whole order, and that order is what the DSH model
 * picker renders, top to bottom. Unfolded rows and a filtered list do not drag.
 *
 * The dialog offers the gateway's live directory; ticking rows and applying
 * replaces the allowlist with exactly those rows. Fetching asks the endpoint
 * the form currently shows — including a key typed but not yet saved.
 */
export type { CandidateRow, ModelRow };
/** Props of {@link ModelListEditor}. */
export interface ModelListEditorProps {
    /** One row per model the gateway directory holds, each flagged with its allowlist state. */
    models: readonly ModelRow[];
    /**
     * The stored allowlist: `undefined` = inherit the whole directory, otherwise
     * exactly these ids. Three-state, so it cannot collapse to a plain array.
     */
    enabled: readonly string[] | undefined;
    /** Local display-name overrides keyed by gateway model id. */
    modelNames: Readonly<Record<string, string>>;
    /** Local per-model settings keyed by gateway model id. */
    modelOverrides: Readonly<MagpieModelOverrides>;
    /** Custom display order: gateway model ids, top to bottom (empty = default). */
    modelOrder: readonly string[];
    /**
     * Ask the gateway for its current catalog. Rejects with a display-ready
     * message; the editor owns showing it.
     */
    onFetch: () => Promise<readonly CandidateRow[]>;
    /**
     * Re-read the gateway's directory into the list. The dialog asks the endpoint
     * the form shows — which may be newer than the one the list was read from —
     * so after a successful fetch the list is re-read and a model the user ticks
     * has a row to appear in.
     */
    onRefresh: () => Promise<void>;
    /** Replace the allowlist (`undefined` = restore inheritance). */
    onEnabledChange: (enabled: string[] | undefined) => void;
    /** Set or clear one model's local display name. */
    onModelNameChange: (id: string, displayName: string | undefined) => void;
    /** Replace or clear one model's local settings. */
    onModelOverrideChange: (id: string, override: MagpieModelOverride | undefined) => void;
    /** Replace the custom order (`[]` = back to the default label order). */
    onReorder: (order: string[]) => void;
    /** Disable every control (a pending save/probe). */
    disabled: boolean;
    /** Whether the connection fields are filled in enough to ask the gateway. */
    fetchable: boolean;
    /**
     * Autosave state for the list itself. Shown inline on this section, not on
     * the connection card above: the user's eye is here when they change a row,
     * and a write failure must land where the change was made.
     */
    status: 'idle' | 'saving' | 'saved' | 'error';
    /** Autosave failure message, when {@link status} is `error`. */
    failure?: string | undefined;
}
/**
 * Render the model catalog section with its fetch action.
 * @param props - the gateway rows, visibility set, local overrides and callbacks.
 * @returns the model section.
 */
export declare function ModelListEditor(props: ModelListEditorProps): unknown;
