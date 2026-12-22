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
export const MODEL_INPUT_MODALITIES = ['text', 'image'] as const
export type ModelInputModality = (typeof MODEL_INPUT_MODALITIES)[number]

/** Reasoning levels a Magpie gateway model understands, weakest first. */
export const MODEL_REASONING_LEVELS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const
export type ModelReasoningLevel = (typeof MODEL_REASONING_LEVELS)[number]

/** Local settings for one gateway model. Every field falls back to the gateway when absent. */
export interface MagpieModelOverride {
  /**
   * Model id exposed to DSH and sent on the wire instead of the gateway's
   * listed id. Use this when the gateway serves the model under another id or
   * alias; a value the gateway does not accept makes requests fail upstream.
   */
  id?: string
  /** Context window in tokens. */
  contextWindow?: number
  /** Maximum output tokens. */
  maxTokens?: number
  /** Input types the model accepts; at least one is required. */
  inputModalities?: ModelInputModality[]
  /**
   * Reasoning effort declarations: level shown by DSH → value sent to the
   * gateway. `false` disables the reasoning picker for this model. Absent
   * inherits the gateway's own declaration.
   */
  reasoningEfforts?: false | Record<string, string>
}

/** Model overrides keyed by gateway model id. */
export type MagpieModelOverrides = Record<string, MagpieModelOverride>

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function positiveInteger(raw: unknown, field: string, id: string): number {
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw <= 0) {
    throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].${field} must be a positive integer`)
  }
  return raw
}

/**
 * Validate and normalize the per-model override document.
 *
 * Unknown keys are dropped, surrounding whitespace is trimmed, and entries
 * that end up with no effective override are omitted. Invalid values throw a
 * clear diagnostic rather than being stored silently.
 */
export function normalizeModelOverrides(raw: unknown): MagpieModelOverrides {
  if (raw === undefined || raw === null) return {}
  if (!isPlainObject(raw)) {
    throw new Error('dsh-magpie-connect: modelOverrides must be an object mapping model ids to overrides')
  }
  const entries: Array<[string, MagpieModelOverride]> = []
  const aliases = new Map<string, string>()
  for (const [rawId, rawOverride] of Object.entries(raw)) {
    const id = rawId.trim()
    if (id === '') continue
    if (!isPlainObject(rawOverride)) {
      throw new Error(`dsh-magpie-connect: modelOverrides["${id}"] must be an object`)
    }
    const override: MagpieModelOverride = {}

    if (rawOverride.id !== undefined) {
      if (typeof rawOverride.id !== 'string' || rawOverride.id.trim() === '') {
        throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].id must be a non-empty string`)
      }
      const customId = rawOverride.id.trim()
      if (customId !== id) {
        const previous = aliases.get(customId)
        if (previous !== undefined && previous !== id) {
          throw new Error(`dsh-magpie-connect: model id "${customId}" is already used by modelOverrides["${previous}"].id`)
        }
        aliases.set(customId, id)
        override.id = customId
      }
    }

    if (rawOverride.contextWindow !== undefined) {
      override.contextWindow = positiveInteger(rawOverride.contextWindow, 'contextWindow', id)
    }
    if (rawOverride.maxTokens !== undefined) {
      override.maxTokens = positiveInteger(rawOverride.maxTokens, 'maxTokens', id)
    }

    if (rawOverride.inputModalities !== undefined) {
      if (!Array.isArray(rawOverride.inputModalities) || rawOverride.inputModalities.length === 0) {
        throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].inputModalities must be a non-empty array`)
      }
      const selected = new Set<ModelInputModality>()
      for (const modality of rawOverride.inputModalities) {
        if (modality !== 'text' && modality !== 'image') {
          throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].inputModalities may only contain "text" and "image"`)
        }
        selected.add(modality)
      }
      override.inputModalities = MODEL_INPUT_MODALITIES.filter((modality) => selected.has(modality))
    }

    if (rawOverride.reasoningEfforts !== undefined) {
      if (rawOverride.reasoningEfforts === false) {
        override.reasoningEfforts = false
      } else if (!isPlainObject(rawOverride.reasoningEfforts)) {
        throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].reasoningEfforts must be false or an object`)
      } else {
        const allowedLevels = new Set<string>(MODEL_REASONING_LEVELS)
        const efforts: Record<string, string> = {}
        let hasSelectableLevel = false
        for (const [rawLevel, rawValue] of Object.entries(rawOverride.reasoningEfforts)) {
          const level = rawLevel.trim()
          if (!allowedLevels.has(level)) {
            throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].reasoningEfforts has an unsupported level "${level}"`)
          }
          if (typeof rawValue !== 'string' || rawValue.trim() === '') {
            throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].reasoningEfforts["${level}"] must be a non-empty string`)
          }
          if (Object.prototype.hasOwnProperty.call(efforts, level)) {
            throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].reasoningEfforts declares "${level}" more than once`)
          }
          efforts[level] = rawValue.trim()
          if (level !== 'none') hasSelectableLevel = true
        }
        if (!hasSelectableLevel) {
          throw new Error(`dsh-magpie-connect: modelOverrides["${id}"].reasoningEfforts needs at least one level other than "none"`)
        }
        override.reasoningEfforts = efforts
      }
    }

    if (Object.keys(override).length > 0) entries.push([id, override])
  }
  return Object.fromEntries(entries)
}

/** Deep copy one override so callers cannot mutate stored settings. */
export function cloneModelOverride(override: MagpieModelOverride): MagpieModelOverride {
  const copy: MagpieModelOverride = { ...override }
  if (override.inputModalities !== undefined) copy.inputModalities = [...override.inputModalities]
  if (override.reasoningEfforts !== undefined && override.reasoningEfforts !== false) {
    copy.reasoningEfforts = { ...override.reasoningEfforts }
  }
  return copy
}

/** Deep copy the override map. */
export function cloneModelOverrides(overrides: MagpieModelOverrides): MagpieModelOverrides {
  return Object.fromEntries(Object.entries(overrides).map(([id, override]) => [id, cloneModelOverride(override)]))
}
