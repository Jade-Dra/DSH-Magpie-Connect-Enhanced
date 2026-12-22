/**
 * Per-model local overrides for the Magpie directory.
 *
 * The gateway describes a model's capabilities when it lists it. These
 * overrides let the settings page refine that description per model without
 * changing the gateway itself. They are keyed by the gateway model id; an
 * override field that is absent falls back to the gateway's value.
 *
 * Pure data helpers live here (no Node imports) so both the Host and the
 * browser bundle can share the exact same validation and constants.
 */
/** Input modalities the settings page can declare for a model. */
export declare const MODEL_INPUT_MODALITIES: readonly ["text", "image"];
export type ModelInputModality = (typeof MODEL_INPUT_MODALITIES)[number];
/** Reasoning levels a Magpie gateway model understands, weakest first. */
export declare const MODEL_REASONING_LEVELS: readonly ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
export type ModelReasoningLevel = (typeof MODEL_REASONING_LEVELS)[number];
/** Local settings for one gateway model. Every field falls back to the gateway when absent. */
export interface MagpieModelOverride {
    /**
     * Model id exposed to DSH and sent on the wire instead of the gateway's
     * listed id. Use this when the gateway serves the model under another id or
     * alias; a value the gateway does not accept makes requests fail upstream.
     */
    id?: string;
    /** Context window in tokens. */
    contextWindow?: number;
    /** Maximum output tokens. */
    maxTokens?: number;
    /** Input types the model accepts; at least one is required. */
    inputModalities?: ModelInputModality[];
    /**
     * Reasoning effort declarations: level shown by DSH → value sent to the
     * gateway. `false` disables the reasoning picker for this model. Absent
     * inherits the gateway's own declaration.
     */
    reasoningEfforts?: false | Record<string, string>;
}
/** Model overrides keyed by gateway model id. */
export type MagpieModelOverrides = Record<string, MagpieModelOverride>;
/**
 * Validate and normalize the per-model override document.
 *
 * Unknown keys are dropped, surrounding whitespace is trimmed, and entries
 * that end up with no effective override are omitted. Invalid values throw a
 * clear diagnostic rather than being stored silently.
 */
export declare function normalizeModelOverrides(raw: unknown): MagpieModelOverrides;
/** Deep copy one override so callers cannot mutate stored settings. */
export declare function cloneModelOverride(override: MagpieModelOverride): MagpieModelOverride;
/** Deep copy the override map. */
export declare function cloneModelOverrides(overrides: MagpieModelOverrides): MagpieModelOverrides;
