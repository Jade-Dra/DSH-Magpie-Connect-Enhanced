import { memo, useEffect, useState } from 'react'
import { text } from './i18n.ts'
import {
  MODEL_INPUT_MODALITIES,
  MODEL_REASONING_LEVELS,
  type MagpieModelOverride,
  type ModelInputModality,
} from '../model-overrides.ts'
import type { ModelRow } from './model-visibility.ts'

/**
 * One gateway model rendered like DSH's native model rows: a bordered,
 * collapsible summary (model id + display name, chevron, delete icon) that
 * expands into the full editable model settings.
 *
 * All edits are local overrides saved to the plugin's own settings; the
 * gateway directory and its model metadata are never changed. Fields the
 * user has not overridden display the effective gateway value.
 */

const CAPACITY_PATTERN = /^(\d+(?:\.\d+)?)([km])?$/i
const CAPACITY_SCALE = { k: 1_000, m: 1_000_000 } as const
const DEFAULT_REASONING_EFFORTS = { low: 'low', medium: 'medium', high: 'high' } as const

const css: Record<string, Record<string, string | number>> = {
  entry: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) 28px 28px',
    columnGap: 6,
    alignItems: 'center',
    position: 'relative',
    border: '0.5px solid var(--dsw-alias-border-l4)',
    borderRadius: 'var(--dsw-radius-lg, 12px)',
    padding: '6px 6px 6px 12px',
    minWidth: 0,
  },
  summary: {
    gridColumn: '1 / 3',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
    minHeight: 32,
    paddingLeft: 10,
    cursor: 'pointer',
  },
  summaryId: {
    flex: '0 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: 14,
    lineHeight: '22px',
    color: 'var(--dsw-alias-label-primary)',
  },
  summaryName: {
    flex: '0 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: 13,
    lineHeight: '20px',
    color: 'var(--dsw-alias-label-secondary)',
  },
  iconButton: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    padding: 0,
    border: 'none',
    borderRadius: 'var(--dsw-radius-sm, 6px)',
    background: 'transparent',
    color: 'var(--dsw-alias-label-tertiary)',
    cursor: 'pointer',
  },
  iconButtonDisabled: { cursor: 'default', opacity: 0.4 },
  iconButtonDanger: { color: 'var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error))' },
  iconButtonHover: { background: 'var(--dsw-alias-interactive-bg-hover)', color: 'var(--dsw-alias-label-primary)' },
  iconButtonDangerHover: {
    background: 'var(--dsw-alias-interactive-bg-hover-danger, var(--dsw-alias-interactive-bg-hover))',
    color: 'var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error))',
  },
  field: { display: 'flex', flexDirection: 'column', minWidth: 0, gap: 6 },
  fieldLabel: { color: 'var(--dsw-alias-label-tertiary)', fontSize: 12, lineHeight: '18px' },
  input: {
    boxSizing: 'border-box',
    width: '100%',
    height: 32,
    padding: '0 10px',
    border: '0.5px solid var(--dsw-alias-border-l4)',
    borderRadius: 'var(--dsw-radius-md, 8px)',
    font: 'inherit',
    fontSize: 14,
    lineHeight: '22px',
    background: 'var(--dsw-alias-bg-layer-1)',
    color: 'var(--dsw-alias-label-primary)',
  },
  inputDisabled: { opacity: 0.6, cursor: 'default' },
  inputInvalid: { borderColor: 'var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error))' },
  error: {
    margin: 0,
    fontSize: 12,
    lineHeight: '18px',
    color: 'var(--dsw-alias-state-error-primary, var(--dsw-alias-label-error))',
  },
  advanced: {
    gridColumn: '1 / 3',
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    rowGap: 16,
    columnGap: 6,
    padding: '16px 0 6px',
  },
  inputTypes: { gridColumn: '1 / -1', minWidth: 0, margin: 0, padding: 0, border: 'none' },
  inputTypeLegend: {
    padding: 0,
    marginBottom: 6,
    color: 'var(--dsw-alias-label-tertiary)',
    fontSize: 12,
    lineHeight: '18px',
  },
  inputChoices: { display: 'flex', flexWrap: 'wrap', gap: 16, minHeight: 32, alignItems: 'center' },
  checkboxLabel: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    cursor: 'pointer',
    fontSize: 14,
    lineHeight: '22px',
    color: 'var(--dsw-alias-label-primary)',
  },
  checkbox: {
    width: 16,
    height: 16,
    margin: 0,
    accentColor: 'var(--dsw-alias-brand-primary, #4c6ef5)',
    cursor: 'pointer',
    flex: 'none',
  },
  reasoning: { gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 },
  reasoningHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  reasoningLabel: { display: 'inline-flex', alignItems: 'center', gap: 6 },
  helpButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 16,
    height: 16,
    padding: 0,
    border: '0.5px solid var(--dsw-alias-border-l3)',
    borderRadius: '50%',
    background: 'transparent',
    color: 'var(--dsw-alias-label-tertiary)',
    fontSize: 11,
    lineHeight: '16px',
    cursor: 'help',
  },
  reasoningRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) auto',
    alignItems: 'center',
    gap: 6,
  },
  select: {
    boxSizing: 'border-box',
    width: '100%',
    height: 32,
    padding: '0 32px 0 10px',
    border: '0.5px solid var(--dsw-alias-border-l4)',
    borderRadius: 'var(--dsw-radius-md, 8px)',
    font: 'inherit',
    fontSize: 14,
    lineHeight: '22px',
    background: 'var(--dsw-alias-bg-layer-1)',
    color: 'var(--dsw-alias-label-primary)',
    appearance: 'none',
    backgroundImage:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5' stroke='%2381858C' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 12px center',
    backgroundSize: '12px 12px',
    cursor: 'pointer',
  },
  addButton: {
    boxSizing: 'border-box',
    alignSelf: 'flex-start',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    height: 32,
    padding: '0 10px',
    border: '0.5px solid var(--dsw-alias-border-l3)',
    borderRadius: 'var(--dsw-radius-md, 8px)',
    background: 'transparent',
    color: 'var(--dsw-alias-label-primary)',
    font: 'inherit',
    fontSize: 12,
    lineHeight: '18px',
    cursor: 'pointer',
    marginTop: 4,
  },
  addButtonDisabled: { opacity: 0.4, cursor: 'default' },
  switch: {
    position: 'relative',
    width: 36,
    height: 20,
    padding: 0,
    border: 'none',
    borderRadius: 999,
    background: 'var(--dsw-alias-border-l3, #555)',
    cursor: 'pointer',
    flex: 'none',
    transition: 'background 0.15s',
  },
  switchOn: { background: 'var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary, #4c6ef5))' },
  switchKnob: {
    position: 'absolute',
    top: 2,
    width: 16,
    height: 16,
    borderRadius: '50%',
    background: '#fff',
    transition: 'left 0.15s',
  },
  switchDisabled: { opacity: 0.5, cursor: 'default' },
}

/** Format a token count the way DSH's native capacity fields do. */
export function formatCapacity(value: number | undefined): string {
  if (value === undefined) return ''
  if (!Number.isInteger(value) || value <= 0) return String(value)
  if (value % CAPACITY_SCALE.m === 0) return `${String(value / CAPACITY_SCALE.m)}M`
  if (value % CAPACITY_SCALE.k === 0) return `${String(value / CAPACITY_SCALE.k)}K`
  return String(value)
}

/**
 * Parse a capacity field. Blank means inherit (undefined); an invalid spelling
 * is NaN so callers can distinguish it from inherit.
 */
export function parseCapacity(raw: string): number | undefined {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return undefined
  const match = CAPACITY_PATTERN.exec(trimmed)
  if (match === null) return Number.NaN
  const suffix = match[2]?.toLowerCase()
  const scale = suffix === 'k' || suffix === 'm' ? CAPACITY_SCALE[suffix] : 1
  const scaled = Number(match[1]) * scale
  const rounded = Math.round(scaled)
  return Math.abs(scaled - rounded) < 1e-6 ? rounded : scaled
}

/** Merge one partial override over the current one, dropping cleared fields. */
export function patchOverride(
  current: MagpieModelOverride | undefined,
  patch: Partial<MagpieModelOverride>,
): MagpieModelOverride | undefined {
  const next: MagpieModelOverride = { ...(current ?? {}) }
  if (Object.prototype.hasOwnProperty.call(patch, 'id')) {
    if (patch.id === undefined) delete next.id
    else next.id = patch.id
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'contextWindow')) {
    if (patch.contextWindow === undefined) delete next.contextWindow
    else next.contextWindow = patch.contextWindow
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'maxTokens')) {
    if (patch.maxTokens === undefined) delete next.maxTokens
    else next.maxTokens = patch.maxTokens
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'inputModalities')) {
    if (patch.inputModalities === undefined) delete next.inputModalities
    else next.inputModalities = [...patch.inputModalities]
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'reasoningEfforts')) {
    if (patch.reasoningEfforts === undefined) {
      delete next.reasoningEfforts
    } else if (patch.reasoningEfforts === false) {
      next.reasoningEfforts = false
    } else {
      next.reasoningEfforts = { ...patch.reasoningEfforts }
    }
  }
  return Object.keys(next).length === 0 ? undefined : next
}

function ChevronIcon({ expanded }: { expanded: boolean }): unknown {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
      {expanded ? <path d="M4 6l4 4 4-4" /> : <path d="M6 4l4 4-4 4" />}
    </svg>
  )
}

function TrashIcon({ size = 14 }: { size?: number }): unknown {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
      <path d="M2.8 4.5h10.4M6 4.5V3.1h4v1.4M4.3 4.5l.6 8.4h6.2l.6-8.4M6.6 7v3.8M9.4 7v3.8" />
    </svg>
  )
}

export function PlusIcon(): unknown {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" focusable="false" aria-hidden="true">
      <path d="M8 3v10M3 8h10" />
    </svg>
  )
}

/** Props of {@link CapacityField}. */
interface CapacityFieldProps {
  label: string
  /** Effective value shown in the field (override or gateway). */
  value: number | undefined
  /** Gateway value a persisted override is compared against. */
  gatewayValue: number | undefined
  disabled: boolean
  invalidMessage: string
  ariaLabel: string
  onCommit: (value: number | undefined) => void
}

function CapacityField({ label, value, gatewayValue, disabled, invalidMessage, ariaLabel, onCommit }: CapacityFieldProps): unknown {
  const [draft, setDraft] = useState(formatCapacity(value))
  const [error, setError] = useState<string | undefined>(undefined)
  useEffect(() => {
    setDraft(formatCapacity(value))
    setError(undefined)
  }, [value])
  const commit = (raw: string): void => {
    const trimmed = raw.trim()
    if (trimmed === '') {
      setError(undefined)
      setDraft(formatCapacity(gatewayValue))
      if (gatewayValue !== value) onCommit(undefined)
      return
    }
    const parsed = parseCapacity(trimmed)
    if (parsed === undefined || !Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed <= 0) {
      setError(invalidMessage)
      return
    }
    setError(undefined)
    if (gatewayValue !== undefined && parsed === gatewayValue) {
      setDraft(formatCapacity(gatewayValue))
      if (value !== gatewayValue) onCommit(undefined)
      return
    }
    setDraft(formatCapacity(parsed))
    if (parsed !== value) onCommit(parsed)
  }
  return (
    <label style={css.field}>
      <span style={css.fieldLabel}>{label}</span>
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        placeholder={text('modelCapacityPlaceholder')}
        aria-label={ariaLabel}
        aria-invalid={error !== undefined || undefined}
        disabled={disabled}
        style={{ ...css.input, ...(error !== undefined ? css.inputInvalid : {}), ...(disabled ? css.inputDisabled : {}) }}
        onChange={(event: { currentTarget: { value: string } }) => {
          setDraft(event.currentTarget.value)
          if (error !== undefined) setError(undefined)
        }}
        onBlur={(event: { currentTarget: { value: string } }) => commit(event.currentTarget.value)}
        onKeyDown={(event: { key: string; currentTarget: { value: string }; preventDefault: () => void }) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit(event.currentTarget.value)
          } else if (event.key === 'Escape') {
            setDraft(formatCapacity(value))
            setError(undefined)
          }
        }}
      />
      {error === undefined ? null : (
        <span role="alert" style={css.error}>
          {error}
        </span>
      )}
    </label>
  )
}

/** Props of {@link ReasoningValueInput}. */
interface ReasoningValueInputProps {
  level: string
  value: string
  disabled: boolean
  onCommit: (value: string) => void
}

function ReasoningValueInput({ level, value, disabled, onCommit }: ReasoningValueInputProps): unknown {
  const [draft, setDraft] = useState(value)
  useEffect(() => {
    setDraft(value)
  }, [value, level])
  const commit = (raw: string): void => {
    const next = raw.trim()
    if (next === '') {
      setDraft(value)
      return
    }
    if (next !== value) onCommit(next)
  }
  return (
    <input
      type="text"
      value={draft}
      placeholder={level}
      aria-label={`${level} ${text('modelReasoningValue')}`}
      disabled={disabled}
      style={{ ...css.input, ...(disabled ? css.inputDisabled : {}) }}
      onChange={(event: { currentTarget: { value: string } }) => setDraft(event.currentTarget.value)}
      onBlur={(event: { currentTarget: { value: string } }) => commit(event.currentTarget.value)}
      onKeyDown={(event: { key: string; currentTarget: { value: string }; preventDefault: () => void }) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          commit(event.currentTarget.value)
        } else if (event.key === 'Escape') {
          setDraft(value)
        }
      }}
    />
  )
}

/** Props of {@link ModelRowEditor}. */
export interface ModelRowEditorProps {
  /** React list key (provided by the list, not forwarded to the component). */
  key?: string
  row: ModelRow
  /** Local display-name override (absent means the gateway-derived name). */
  customName: string | undefined
  /** Local capability override for this gateway model. */
  override: MagpieModelOverride | undefined
  /** Effective model ids already claimed by other rows (collision check). */
  takenModelIds: ReadonlySet<string>
  disabled: boolean
  expanded: boolean
  onToggle: (id: string) => void
  onRemove: (id: string) => void
  onNameChange: (id: string, name: string | undefined) => void
  onOverrideChange: (id: string, override: MagpieModelOverride | undefined) => void
  /** Whether this folded row is a drag source right now (the list decides). */
  draggable?: boolean
}

/** Props of {@link IconButton}. */
interface IconButtonProps {
  label: string
  disabled?: boolean
  danger?: boolean
  /** Set on the expander so assistive tech hears the row's unfolded state. */
  ariaExpanded?: boolean
  onClick: () => void
  children: unknown
}

/**
 * A square, label-free row action with the native hover tint. Hover lives in
 * component state because these styles are inline; only the hovered button
 * re-renders.
 */
function IconButton({ label, disabled, danger, ariaExpanded, onClick, children }: IconButtonProps): unknown {
  const [hovered, setHovered] = useState(false)
  return (
    <button
      type="button"
      style={{
        ...css.iconButton,
        ...(danger === true ? css.iconButtonDanger : {}),
        ...(hovered && disabled !== true ? (danger === true ? css.iconButtonDangerHover : css.iconButtonHover) : {}),
        ...(disabled === true ? css.iconButtonDisabled : {}),
      }}
      aria-label={label}
      aria-expanded={ariaExpanded}
      disabled={disabled === true}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function ModelRowEditorView(props: ModelRowEditorProps): unknown {
  const {
    row,
    customName,
    override,
    takenModelIds,
    disabled,
    expanded,
    onToggle,
    onRemove,
    onNameChange,
    onOverrideChange,
    draggable,
  } = props
  const gatewayName = row.defaultDisplayName ?? row.displayName
  const effectiveName = customName ?? gatewayName
  const effectiveId = override?.id?.trim() || row.id

  const [idDraft, setIdDraft] = useState(effectiveId)
  const [idError, setIdError] = useState<string | undefined>(undefined)
  const [nameDraft, setNameDraft] = useState(effectiveName)
  const [reasoningError, setReasoningError] = useState<string | undefined>(undefined)
  /** Whether the folded summary is under the pointer (native row tint). */
  const [hovered, setHovered] = useState(false)
  useEffect(() => {
    setIdDraft(effectiveId)
    setIdError(undefined)
  }, [effectiveId])
  useEffect(() => {
    setNameDraft(effectiveName)
  }, [effectiveName])
  useEffect(() => {
    setReasoningError(undefined)
  }, [override?.reasoningEfforts])

  const patch = (value: Partial<MagpieModelOverride>): void => onOverrideChange(row.id, patchOverride(override, value))

  const commitId = (raw: string): void => {
    const next = raw.trim()
    if (next === effectiveId) {
      setIdDraft(next)
      setIdError(undefined)
      return
    }
    if (next === '') {
      setIdError(text('modelIdRequired'))
      return
    }
    if (takenModelIds.has(next)) {
      setIdError(text('modelIdDuplicate'))
      return
    }
    setIdError(undefined)
    setIdDraft(next)
    patch({ id: next === row.id ? undefined : next })
  }

  const commitName = (raw: string): void => {
    const next = raw.trim()
    if (next === '' || next === gatewayName) {
      setNameDraft(gatewayName)
      if (customName !== undefined) onNameChange(row.id, undefined)
      return
    }
    if (next === customName) {
      setNameDraft(next)
      return
    }
    setNameDraft(next)
    onNameChange(row.id, next)
  }

  // Input types: absent override = gateway's modalities (text always included).
  const gatewayInputs: readonly ModelInputModality[] = row.image ? ['text', 'image'] : ['text']
  const inputs: readonly ModelInputModality[] = override?.inputModalities ?? gatewayInputs
  const toggleInput = (modality: ModelInputModality, checked: boolean): void => {
    const next = MODEL_INPUT_MODALITIES.filter((candidate) =>
      candidate === modality ? checked : inputs.includes(candidate),
    )
    if (next.length === 0) return
    const sameAsGateway = next.length === gatewayInputs.length && next.every((item) => gatewayInputs.includes(item))
    patch({ inputModalities: sameAsGateway ? undefined : next })
  }

  // Reasoning: absent override = gateway declaration; false = switch off; map = levels.
  const gatewayEfforts = row.efforts ?? []
  const gatewayReasoningMap: Record<string, string> | undefined = row.reasoning
    ? gatewayEfforts.length > 0
      ? Object.fromEntries(gatewayEfforts.map((level) => [level, level]))
      : { ...DEFAULT_REASONING_EFFORTS }
    : undefined
  const overrideReasoning = override?.reasoningEfforts
  const reasoningOn = overrideReasoning !== undefined ? overrideReasoning !== false : row.reasoning
  const reasoningEntries: Array<readonly [string, string]> = overrideReasoning !== undefined
    ? overrideReasoning === false
      ? []
      : Object.entries(overrideReasoning)
    : gatewayReasoningMap !== undefined
      ? Object.entries(gatewayReasoningMap)
      : []
  const usedLevels = reasoningEntries.map(([level]) => level)
  const writeReasoning = (entries: ReadonlyArray<readonly [string, string]>): void => {
    const nonNone = entries.filter(([level]) => level !== 'none').length
    if (nonNone === 0) {
      setReasoningError(text('modelReasoningNeedsLevel'))
      return
    }
    setReasoningError(undefined)
    patch({ reasoningEfforts: Object.fromEntries(entries) })
  }
  const toggleReasoning = (on: boolean): void => {
    setReasoningError(undefined)
    if (!on) {
      patch({ reasoningEfforts: false })
      return
    }
    const initial = gatewayReasoningMap ?? { ...DEFAULT_REASONING_EFFORTS }
    patch({ reasoningEfforts: { ...initial } })
  }
  const changeLevel = (index: number, to: string): void => {
    const current = reasoningEntries[index]
    if (current === undefined) return
    const [from, wire] = current
    const carried = wire !== from && from !== 'none' && to !== 'none'
    const next = reasoningEntries.map((entry, at): readonly [string, string] => at === index ? [to, carried ? wire : to] : entry)
    if (!next.some(([level]) => level !== 'none')) {
      setReasoningError(text('modelReasoningNeedsLevel'))
      return
    }
    writeReasoning(next)
  }
  const addLevel = (): void => {
    const highest = Math.max(-1, ...usedLevels.map((level) => (MODEL_REASONING_LEVELS as readonly string[]).indexOf(level)))
    const level = MODEL_REASONING_LEVELS.find((candidate, index) => index > highest && !usedLevels.includes(candidate))
      ?? MODEL_REASONING_LEVELS.find((candidate) => !usedLevels.includes(candidate))
    if (level === undefined) return
    writeReasoning([...reasoningEntries, [level, level]])
  }
  const editReasoningValue = (index: number, wire: string): void => {
    const next = reasoningEntries.map((entry, at): readonly [string, string] => at === index ? [entry[0], wire] : entry)
    writeReasoning(next)
  }
  const removeLevel = (index: number): void => {
    writeReasoning(reasoningEntries.filter((_entry, at) => at !== index))
  }
  const canRemoveLevel = (index: number): boolean => {
    const entry = reasoningEntries[index]
    if (entry === undefined) return false
    if (entry[0] === 'none') return true
    return reasoningEntries.some(([level], at) => at !== index && level !== 'none')
  }
  const availableLevel = MODEL_REASONING_LEVELS.find((level) => !usedLevels.includes(level))

  const source = row.source === 'static'
    ? text('sourceStatic')
    : row.source === 'none'
      ? text('sourceStale')
      : undefined

  return (
    <div
      style={{
        ...css.entry,
        ...(draggable === true ? { cursor: 'grab' } : {}),
        ...(hovered && !expanded ? { background: 'var(--dsw-alias-interactive-bg-hover)' } : {}),
        transition: 'background 0.12s',
      }}
    >
      {expanded ? (
        <>
          <label style={css.field}>
            <input
              type="text"
              value={idDraft}
              placeholder={text('modelId')}
              aria-label={`${text('modelId')} ${row.id}`}
              aria-invalid={idError !== undefined || undefined}
              disabled={disabled}
              style={{ ...css.input, ...(idError !== undefined ? css.inputInvalid : {}), ...(disabled ? css.inputDisabled : {}) }}
              onChange={(event: { currentTarget: { value: string } }) => {
                setIdDraft(event.currentTarget.value)
                if (idError !== undefined) setIdError(undefined)
              }}
              onBlur={(event: { currentTarget: { value: string } }) => commitId(event.currentTarget.value)}
              onKeyDown={(event: { key: string; currentTarget: { value: string }; preventDefault: () => void }) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitId(event.currentTarget.value)
                } else if (event.key === 'Escape') {
                  setIdDraft(effectiveId)
                  setIdError(undefined)
                }
              }}
            />
            {idError === undefined ? null : (
              <span role="alert" style={css.error}>
                {idError}
              </span>
            )}
          </label>
          <label style={css.field}>
            <input
              type="text"
              value={nameDraft}
              placeholder={gatewayName}
              aria-label={`${text('modelDisplayName')} ${row.id}`}
              disabled={disabled}
              style={{ ...css.input, ...(disabled ? css.inputDisabled : {}) }}
              onChange={(event: { currentTarget: { value: string } }) => setNameDraft(event.currentTarget.value)}
              onBlur={(event: { currentTarget: { value: string } }) => commitName(event.currentTarget.value)}
              onKeyDown={(event: { key: string; currentTarget: { value: string }; preventDefault: () => void }) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  commitName(event.currentTarget.value)
                } else if (event.key === 'Escape') {
                  setNameDraft(effectiveName)
                }
              }}
            />
          </label>
        </>
      ) : (
        <div
          style={{ ...css.summary, cursor: draggable === true ? 'grab' : 'pointer' }}
          onClick={() => onToggle(row.id)}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        >
          <span style={css.summaryId}>{effectiveId}</span>
          {effectiveName === '' ? null : <><span aria-hidden="true"> </span><span style={css.summaryName}>{effectiveName}</span></>}
        </div>
      )}

      <IconButton
        label={`${text('modelAdvanced')} ${row.id}`}
        ariaExpanded={expanded}
        onClick={() => onToggle(row.id)}
      >
        <ChevronIcon expanded={expanded} />
      </IconButton>
      <IconButton
        label={`${text('removeModel')} ${row.id}`}
        danger
        disabled={disabled}
        onClick={() => onRemove(row.id)}
      >
        <TrashIcon size={14} />
      </IconButton>

      {expanded ? (
        <div style={css.advanced}>
          <CapacityField
            label={text('modelContextWindow')}
            ariaLabel={`${text('modelContextWindow')} ${row.id}`}
            value={override?.contextWindow ?? row.contextWindow}
            gatewayValue={row.contextWindow}
            disabled={disabled}
            invalidMessage={text('modelContextInvalid')}
            onCommit={(value) => patch({ contextWindow: value })}
          />
          <CapacityField
            label={text('modelMaxTokens')}
            ariaLabel={`${text('modelMaxTokens')} ${row.id}`}
            value={override?.maxTokens ?? row.maxTokens}
            gatewayValue={row.maxTokens}
            disabled={disabled}
            invalidMessage={text('modelMaxTokensInvalid')}
            onCommit={(value) => patch({ maxTokens: value })}
          />

          <fieldset style={css.inputTypes} aria-label={`${text('modelInputTypes')} ${row.id}`}>
            <legend style={css.inputTypeLegend}>{text('modelInputTypes')}</legend>
            <div style={css.inputChoices}>
              {MODEL_INPUT_MODALITIES.map((modality) => {
                const checked = inputs.includes(modality)
                return (
                  <label key={modality} style={css.checkboxLabel}>
                    <input
                      type="checkbox"
                      style={css.checkbox}
                      checked={checked}
                      disabled={disabled || (inputs.length === 1 && checked)}
                      onChange={(event: { currentTarget: { checked: boolean } }) => toggleInput(modality, event.currentTarget.checked)}
                    />
                    <span>{text(modality === 'text' ? 'modelInputText' : 'modelInputImage')}</span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          <div style={css.reasoning} role="group" aria-label={`${text('modelReasoning')} ${row.id}`}>
            <div style={css.reasoningHead}>
              <span style={{ ...css.fieldLabel, ...css.reasoningLabel }}>
                {text('modelReasoning')}
                <button type="button" style={css.helpButton} aria-label={text('modelReasoningHelp')}>
                  ?
                </button>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={reasoningOn}
                aria-label={`${text('modelReasoning')} ${row.id}`}
                disabled={disabled}
                style={{ ...css.switch, ...(reasoningOn ? css.switchOn : {}), ...(disabled ? css.switchDisabled : {}) }}
                onClick={() => toggleReasoning(!reasoningOn)}
              >
                <span style={{ ...css.switchKnob, left: reasoningOn ? 18 : 2 }} />
              </button>
            </div>
            {reasoningOn ? (
              <>
                {reasoningEntries.length > 0 ? (
                  <div style={css.reasoningRow} aria-hidden="true">
                    <span style={css.fieldLabel}>{text('modelReasoningLevel')}</span>
                    <span style={css.fieldLabel}>{text('modelReasoningValue')}</span>
                    <span />
                  </div>
                ) : null}
                {reasoningEntries.map(([level, wire], index) => {
                  const choices = MODEL_REASONING_LEVELS.filter((choice) => choice === level || !usedLevels.includes(choice))
                  const removable = canRemoveLevel(index)
                  return (
                    <div key={`${index}:${level}`} style={css.reasoningRow}>
                      <select
                        value={level}
                        aria-label={`${text('modelReasoningLevel')} ${index + 1}`}
                        disabled={disabled}
                        style={{ ...css.select, ...(disabled ? css.inputDisabled : {}) }}
                        onChange={(event: { currentTarget: { value: string } }) => changeLevel(index, event.currentTarget.value)}
                      >
                        {choices.map((choice) => (
                          <option key={choice} value={choice}>{choice}</option>
                        ))}
                      </select>
                      <ReasoningValueInput
                        level={level}
                        value={wire}
                        disabled={disabled}
                        onCommit={(value) => editReasoningValue(index, value)}
                      />
                      <button
                        type="button"
                        style={{ ...css.iconButton, ...css.iconButtonDanger, ...((disabled || !removable) ? css.iconButtonDisabled : {}) }}
                        aria-label={`${text('modelReasoningRemove')} ${level}`}
                        disabled={disabled || !removable}
                        onClick={() => removeLevel(index)}
                      >
                        <TrashIcon size={14} />
                      </button>
                    </div>
                  )
                })}
                {reasoningError === undefined ? null : (
                  <p role="alert" style={css.error}>{reasoningError}</p>
                )}
                <button
                  type="button"
                  style={{ ...css.addButton, ...((disabled || availableLevel === undefined) ? css.addButtonDisabled : {}) }}
                  disabled={disabled || availableLevel === undefined}
                  onClick={addLevel}
                >
                  <PlusIcon />
                  {text('modelReasoningAdd')}
                </button>
              </>
            ) : null}
          </div>

          {source === undefined ? null : <p style={{ ...css.error, gridColumn: '1 / -1', color: 'var(--dsw-alias-label-tertiary)' }}>{source}</p>}
        </div>
      ) : null}
    </div>
  )
}

/**
 * One row, memoized: a commit in another row (or an autosave status flip on the
 * card) must not re-render every expanded row's field tree. The list passes
 * stable callbacks and the row's own objects, so shallow comparison holds.
 */
export const ModelRowEditor = memo(ModelRowEditorView)
