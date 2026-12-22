import { type MagpieModelOverride } from '../model-overrides.ts';
import type { ModelRow } from './model-visibility.ts';
/** Format a token count the way DSH's native capacity fields do. */
export declare function formatCapacity(value: number | undefined): string;
/**
 * Parse a capacity field. Blank means inherit (undefined); an invalid spelling
 * is NaN so callers can distinguish it from inherit.
 */
export declare function parseCapacity(raw: string): number | undefined;
/** Merge one partial override over the current one, dropping cleared fields. */
export declare function patchOverride(current: MagpieModelOverride | undefined, patch: Partial<MagpieModelOverride>): MagpieModelOverride | undefined;
export declare function PlusIcon(): unknown;
/** Props of {@link ModelRowEditor}. */
export interface ModelRowEditorProps {
    /** React list key (provided by the list, not forwarded to the component). */
    key?: string;
    row: ModelRow;
    /** Local display-name override (absent means the gateway-derived name). */
    customName: string | undefined;
    /** Local capability override for this gateway model. */
    override: MagpieModelOverride | undefined;
    /** Effective model ids already claimed by other rows (collision check). */
    takenModelIds: ReadonlySet<string>;
    disabled: boolean;
    expanded: boolean;
    onToggle: (id: string) => void;
    onRemove: (id: string) => void;
    onNameChange: (id: string, name: string | undefined) => void;
    onOverrideChange: (id: string, override: MagpieModelOverride | undefined) => void;
    /** Whether this folded row is a drag source right now (the list decides). */
    draggable?: boolean;
}
declare function ModelRowEditorView(props: ModelRowEditorProps): unknown;
/**
 * One row, memoized: a commit in another row (or an autosave status flip on the
 * card) must not re-render every expanded row's field tree. The list passes
 * stable callbacks and the row's own objects, so shallow comparison holds.
 */
export declare const ModelRowEditor: typeof ModelRowEditorView;
export {};
