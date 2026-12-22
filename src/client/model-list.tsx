import { useCallback, useMemo, useState } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { text } from './i18n.ts'
import { ModelRowEditor, PlusIcon } from './model-row.tsx'
import {
  disableOne,
  enabledAfterAdopt,
  initialPicked,
  toggleAllPicked,
  toggleAllWouldClear,
  type CandidateRow,
  type ModelRow,
} from './model-visibility.ts'
import type { MagpieModelOverride, MagpieModelOverrides } from '../model-overrides.ts'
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

export type { CandidateRow, ModelRow }

/** Props of {@link ModelListEditor}. */
export interface ModelListEditorProps {
  /** One row per model the gateway directory holds, each flagged with its allowlist state. */
  models: readonly ModelRow[]
  /**
   * The stored allowlist: `undefined` = inherit the whole directory, otherwise
   * exactly these ids. Three-state, so it cannot collapse to a plain array.
   */
  enabled: readonly string[] | undefined
  /** Local display-name overrides keyed by gateway model id. */
  modelNames: Readonly<Record<string, string>>
  /** Local per-model settings keyed by gateway model id. */
  modelOverrides: Readonly<MagpieModelOverrides>
  /** Custom display order: gateway model ids, top to bottom (empty = default). */
  modelOrder: readonly string[]
  /**
   * Ask the gateway for its current catalog. Rejects with a display-ready
   * message; the editor owns showing it.
   */
  onFetch: () => Promise<readonly CandidateRow[]>
  /**
   * Re-read the gateway's directory into the list. The dialog asks the endpoint
   * the form shows — which may be newer than the one the list was read from —
   * so after a successful fetch the list is re-read and a model the user ticks
   * has a row to appear in.
   */
  onRefresh: () => Promise<void>
  /** Replace the allowlist (`undefined` = restore inheritance). */
  onEnabledChange: (enabled: string[] | undefined) => void
  /** Set or clear one model's local display name. */
  onModelNameChange: (id: string, displayName: string | undefined) => void
  /** Replace or clear one model's local settings. */
  onModelOverrideChange: (id: string, override: MagpieModelOverride | undefined) => void
  /** Replace the custom order (`[]` = back to the default label order). */
  onReorder: (order: string[]) => void
  /** Disable every control (a pending save/probe). */
  disabled: boolean
  /** Whether the connection fields are filled in enough to ask the gateway. */
  fetchable: boolean
  /**
   * Autosave state for the list itself. Shown inline on this section, not on
   * the connection card above: the user's eye is here when they change a row,
   * and a write failure must land where the change was made.
   */
  status: 'idle' | 'saving' | 'saved' | 'error'
  /** Autosave failure message, when {@link status} is `error`. */
  failure?: string | undefined
}

/** The drop indicator's line: native's small zig-zag at the start, then a rule. */
const DROP_LINE_BACKGROUND = [
  'linear-gradient(55deg, transparent calc(50% - 1px), var(--dsw-alias-state-business-primary) calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px)) 0 0 / 5px 7px no-repeat',
  'linear-gradient(125deg, transparent calc(50% - 1px), var(--dsw-alias-state-business-primary) calc(50% - 1px) calc(50% + 1px), transparent calc(50% + 1px)) 0 5px / 5px 7px no-repeat',
  'linear-gradient(var(--dsw-alias-state-business-primary) 0 0) 4px 5px / calc(100% - 4px) 2px no-repeat',
].join(', ')

const css: Record<string, Record<string, string | number>> = {
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    padding: '14px 16px',
    border: '0.5px solid var(--dsw-alias-settings-card-stroke, var(--dsw-alias-border-l4))',
    borderRadius: 'var(--dsw-radius-xl, 16px)',
    background: 'var(--dsw-alias-settings-card-fill, var(--dsw-alias-bg-layer-2))',
  },
  fold: { display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 },
  foldHead: { display: 'flex', alignItems: 'center', minHeight: 28 },
  foldToggle: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    padding: 0,
    border: 'none',
    background: 'transparent',
    color: 'var(--dsw-alias-label-primary)',
    font: 'inherit',
    fontSize: 13,
    lineHeight: '20px',
    fontWeight: 500,
    cursor: 'pointer',
    textAlign: 'left',
  },
  foldMeta: { marginLeft: 'auto', fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
  foldChevron: { display: 'inline-flex', flex: 'none', color: 'var(--dsw-alias-label-tertiary)', transition: 'transform 0.16s' },
  foldChevronOpen: { transform: 'rotate(180deg)' },
  body: { display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 },
  bodyHidden: { display: 'none' },
  list: { display: 'flex', flexDirection: 'column', gap: 12 },
  empty: {
    margin: 0,
    padding: 12,
    border: '1px dashed var(--dsw-alias-border-l3)',
    borderRadius: 'var(--dsw-radius-lg, 12px)',
    color: 'var(--dsw-alias-label-tertiary)',
    fontSize: 12,
    lineHeight: '18px',
  },
  hint: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
  error: { margin: 0, whiteSpace: 'pre-wrap', color: 'var(--dsw-alias-label-error, var(--dsw-alias-state-danger-label))' },
  ok: { margin: 0, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-state-success-label, var(--dsw-alias-label-primary))' },
  chips: { display: 'flex', gap: 6, flexWrap: 'wrap' },
  chip: { fontSize: 11, lineHeight: '18px', padding: '0 7px', borderRadius: 999, border: '1px solid var(--dsw-alias-border-l2)', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap' },
  addModelButton: {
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
  addModelButtonHover: { background: 'var(--dsw-alias-interactive-bg-hover)' },
  addModelButtonDisabled: { opacity: 0.4, cursor: 'default' },
  /** The bottom action row: add on the left, resets pinned to the right edge. */
  footer: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  footerActions: { display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginLeft: 'auto' },
  secondaryButton: {
    boxSizing: 'border-box',
    display: 'inline-flex',
    alignItems: 'center',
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
  },
  secondaryButtonHover: { background: 'var(--dsw-alias-interactive-bg-hover)' },
  secondaryButtonDisabled: { opacity: 0.4, cursor: 'default' },
  candidateToolbar: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 },
  candidateSearch: { flex: 1, minWidth: 0 },
  candidateList: { display: 'flex', flexDirection: 'column', gap: 2, maxHeight: 320, margin: 0, padding: 0, listStyle: 'none', overflowY: 'auto' },
  candidate: { borderRadius: 8 },
  // Checkbox, bold gateway name, then the capability chips.
  candidateLabel: { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', cursor: 'pointer' },
  candidateCheckbox: { width: 15, height: 15, accentColor: 'var(--dsw-alias-brand-primary)', flex: 'none', cursor: 'pointer' },
  candidateText: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, flex: 1 },
  candidateId: { fontSize: 13, lineHeight: '20px', fontWeight: 500, color: 'var(--dsw-alias-label-primary)', overflowWrap: 'anywhere' },
  candidateEmpty: { margin: '24px 0', textAlign: 'center', fontSize: 13, lineHeight: '20px', color: 'var(--dsw-alias-label-secondary)' },
  // A row's drag wrapper: the drop indicator and the grip live here so neither
  // changes the row's own box.
  rowWrap: { position: 'relative' },
  rowWrapDragging: { opacity: 0.5, zIndex: 1 },
  grip: {
    position: 'absolute',
    top: '50%',
    left: 7,
    transform: 'translateY(-50%)',
    display: 'inline-flex',
    color: 'var(--dsw-alias-label-tertiary)',
    opacity: 0,
    pointerEvents: 'none',
    transition: 'opacity 0.12s',
  },
  gripShown: { opacity: 1 },
  dropLine: { position: 'absolute', left: 0, right: 0, height: 12, zIndex: 1, pointerEvents: 'none', background: DROP_LINE_BACKGROUND },
  // A fixed-height status strip: saving and saved swap text without moving
  // anything below the list, which is what made a series of edits feel jumpy.
  statusRow: { margin: 0, minHeight: 18, fontSize: 12, lineHeight: '18px', color: 'var(--dsw-alias-label-tertiary)' },
}

/** Format a token count the way the chips read it. */
function formatWindow(value?: number): string {
  if (value === undefined) return ''
  if (value >= 1000000) return `${(value / 1000000).toFixed(value % 1000000 === 0 ? 0 : 1)}M`
  if (value >= 1000) return `${Math.round(value / 1000)}k`
  return String(value)
}

/** The capability chips one candidate row shows. */
function chipsFor(row: CandidateRow): Array<{ key: string; label: string }> {
  const chips: Array<{ key: string; label: string }> = []
  if (row.image) chips.push({ key: 'image', label: text('image') })
  if (row.responsesOnly) chips.push({ key: 'responses', label: text('responses') })
  if (row.reasoning) chips.push({ key: 'reasoning', label: `${text('reasoning')} · ${row.efforts.length}` })
  if (row.contextWindow !== undefined) chips.push({ key: 'context', label: text('context', { window: formatWindow(row.contextWindow) }) })
  return chips
}

/**
 * Label a row renders: a local display-name override wins, otherwise the
 * gateway-derived default.
 */
function displayNameFor(row: CandidateRow, modelNames: Readonly<Record<string, string>>): string {
  return modelNames[row.id] ?? row.defaultDisplayName ?? row.displayName
}

/** The model id DSH sees: a local id override, else the gateway id. */
function effectiveIdFor(row: ModelRow | CandidateRow, modelOverrides: Readonly<MagpieModelOverrides>): string {
  return modelOverrides[row.id]?.id?.trim() || row.id
}

/**
 * Arrange rows by the stored custom order. Ids the order does not name keep the
 * order they arrived in (the Host's label order) after the named ones.
 */
function sortByOrder(rows: readonly ModelRow[], order: readonly string[]): readonly ModelRow[] {
  if (order.length === 0) return rows
  const rank = new Map<string, number>()
  for (const [index, id] of order.entries()) if (!rank.has(id)) rank.set(id, index)
  const listed: ModelRow[] = []
  const rest: ModelRow[] = []
  for (const row of rows) (rank.has(row.id) ? listed : rest).push(row)
  listed.sort((left, right) => (rank.get(left.id) ?? 0) - (rank.get(right.id) ?? 0))
  return [...listed, ...rest]
}

/**
 * Filter rows by the section-wide query, against the effective and gateway ids
 * and both display names.
 */
function filterRows(
  rows: readonly ModelRow[],
  query: string,
  modelNames: Readonly<Record<string, string>>,
  modelOverrides: Readonly<MagpieModelOverrides>,
): readonly ModelRow[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return rows
  return rows.filter(
    (row) =>
      row.id.toLowerCase().includes(needle) ||
      effectiveIdFor(row, modelOverrides).toLowerCase().includes(needle) ||
      displayNameFor(row, modelNames).toLowerCase().includes(needle) ||
      (row.defaultDisplayName ?? row.displayName).toLowerCase().includes(needle),
  )
}

/** The six-dot mark the native editor shows on a row that can be dragged. */
function DragGrip(): unknown {
  return (
    <svg width={8} height={14} viewBox="0 0 8 14" fill="currentColor" focusable="false" aria-hidden="true">
      <circle cx="2" cy="2" r="1.3" />
      <circle cx="6" cy="2" r="1.3" />
      <circle cx="2" cy="7" r="1.3" />
      <circle cx="6" cy="7" r="1.3" />
      <circle cx="2" cy="12" r="1.3" />
      <circle cx="6" cy="12" r="1.3" />
    </svg>
  )
}

/** The fold chevron shared with the other settings cards: down when folded, flips when open. */
function FoldChevron(): unknown {
  return (
    <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false" aria-hidden="true">
      <path d="M4 6l4 4 4-4" />
    </svg>
  )
}

/** Props of {@link SecondaryButton}. */
interface SecondaryButtonProps {
  label: string
  disabled: boolean
  onClick: () => void
}

/** An outline button at the bottom of the section (native secondary look). */
function SecondaryButton({ label, disabled, onClick }: SecondaryButtonProps): unknown {
  const [hovered, setHovered] = useState(false)
  return (
    <button
      type="button"
      style={{
        ...css.secondaryButton,
        ...(hovered && !disabled ? css.secondaryButtonHover : {}),
        ...(disabled ? css.secondaryButtonDisabled : {}),
      }}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={onClick}
    >
      {label}
    </button>
  )
}

/**
 * Render the model catalog section with its fetch action.
 * @param props - the gateway rows, visibility set, local overrides and callbacks.
 * @returns the model section.
 */
export function ModelListEditor(props: ModelListEditorProps): unknown {
  const {
    models,
    enabled,
    modelNames,
    modelOverrides,
    modelOrder,
    onFetch,
    onRefresh,
    onEnabledChange,
    onModelNameChange,
    onModelOverrideChange,
    onReorder,
    disabled,
    fetchable,
    status,
  } = props
  /** The section folds like the native one; the body stays mounted. */
  const [open, setOpen] = useState(true)
  const [addHovered, setAddHovered] = useState(false)
  const [filter, setFilter] = useState('')
  const [busy, setBusy] = useState(false)
  /** Expanded rows, keyed by gateway model id. Native-like: folded until opened. */
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  /** The row under the pointer, so its drag grip can fade in. */
  const [hoverId, setHoverId] = useState<string | undefined>(undefined)
  /** The row being dragged, and where it would land. */
  const [dragId, setDragId] = useState<string | undefined>(undefined)
  const [dropTarget, setDropTarget] = useState<{ id: string; edge: 'before' | 'after' } | undefined>(undefined)
  /** Fetch/discovery failure — distinct from the autosave failure in `props.failure`. */
  const [fetchFailure, setFetchFailure] = useState<string | undefined>(undefined)
  const [candidates, setCandidates] = useState<readonly CandidateRow[] | undefined>(undefined)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [candidateQuery, setCandidateQuery] = useState('')

  const inheriting = enabled === undefined
  const offeredIds = useMemo(
    () => (enabled === undefined ? new Set(models.filter((row) => row.enabled).map((row) => row.id)) : new Set(enabled)),
    [models, enabled],
  )
  const enabledRows = useMemo(() => models.filter((row) => offeredIds.has(row.id)), [models, offeredIds])
  const orderedRows = useMemo(() => sortByOrder(enabledRows, modelOrder), [enabledRows, modelOrder])
  const visibleRows = useMemo(
    () => filterRows(orderedRows, filter, modelNames, modelOverrides),
    [orderedRows, filter, modelNames, modelOverrides],
  )
  /**
   * Effective ids already used by other directory rows, so editing a model id
   * can refuse a duplicate before the Host does.
   */
  const takenIdsByRow = useMemo(() => {
    const effective = models.map((row) => [row.id, effectiveIdFor(row, modelOverrides)] as const)
    const result = new Map<string, ReadonlySet<string>>()
    for (const [currentId] of effective) {
      const taken = new Set<string>()
      for (const [otherId, otherEffective] of effective) {
        if (otherId !== currentId) {
          taken.add(otherId)
          taken.add(otherEffective)
        }
      }
      result.set(currentId, taken)
    }
    return result
  }, [models, modelOverrides])

  // Stable callbacks keep the memoized rows from re-rendering when only the
  // section's status, the filter or the hover moved.
  const toggleExpanded = useCallback((id: string): void => {
    setExpanded((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }, [])

  /** Remove one model from the allowlist (its row disappears from the picker). */
  const removeRow = useCallback((id: string): void => {
    onEnabledChange(disableOne(enabled ?? [...offeredIds], id))
  }, [enabled, offeredIds, onEnabledChange])

  const togglePicked = (id: string): void => {
    setPicked((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  /**
   * Move one row before or after another, keeping entries the current list does
   * not name (a model hidden by the filter, or temporarily disabled) so their
   * place is never silently dropped.
   */
  const moveRow = (fromId: string, toId: string, edge: 'before' | 'after'): void => {
    if (fromId === toId) return
    const ids = orderedRows.map((row) => row.id)
    const without = ids.filter((id) => id !== fromId)
    const anchor = without.indexOf(toId)
    if (anchor < 0) return
    without.splice(edge === 'after' ? anchor + 1 : anchor, 0, fromId)
    const seen = new Set(without)
    onReorder([...without, ...modelOrder.filter((id) => !seen.has(id))])
  }

  const visibleCandidates = useMemo(() => {
    const needle = candidateQuery.trim().toLowerCase()
    if (candidates === undefined) return []
    if (needle === '') return candidates
    return candidates.filter(
      (candidate) =>
        candidate.id.toLowerCase().includes(needle) ||
        displayNameFor(candidate, modelNames).toLowerCase().includes(needle) ||
        (candidate.defaultDisplayName ?? candidate.displayName).toLowerCase().includes(needle),
    )
  }, [candidates, candidateQuery, modelNames])
  const wouldClear = useMemo(() => toggleAllWouldClear(visibleCandidates, picked), [visibleCandidates, picked])

  const closePicker = (): void => {
    setCandidates(undefined)
    setPicked(new Set())
    setCandidateQuery('')
  }

  const fetchModels = async (): Promise<void> => {
    setBusy(true)
    setFetchFailure(undefined)
    try {
      const found = await onFetch()
      if (found.length === 0) {
        setFetchFailure(text('fetchEmpty'))
        return
      }
      // The dialog asked the endpoint the form shows, so the list may be
      // holding an older directory. Re-read it before the user adopts: a model
      // they tick here needs a row to land in.
      await onRefresh().catch(() => {})
      setCandidateQuery('')
      setCandidates(found)
      setPicked(initialPicked(found, offeredIds))
    } catch (cause) {
      setFetchFailure(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBusy(false)
    }
  }

  const adoptPicked = (): void => {
    if (candidates === undefined) return
    // The selection replaces the allowlist: only what is ticked here is offered
    // afterwards. A model the gateway stopped listing is therefore dropped from
    // the list, and cannot return until it is added again.
    onEnabledChange(enabledAfterAdopt(candidates, picked))
    closePicker()
  }

  const working = disabled || busy
  const reorderable = !disabled && filter.trim() === ''
  // The native editor has no filter; one only earns its row on a long catalog.
  const showFilter = enabledRows.length > 8 || filter.trim() !== ''

  return (
    <div style={css.card}>
      <section style={css.fold} aria-label={text('models')}>
        <div style={css.foldHead}>
          <button
            type="button"
            style={css.foldToggle}
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
          >
            {text('models')}
            <span style={css.foldMeta}>
              {inheriting ? text('modelsInherited') : text('modelsCount', { count: enabledRows.length })}
            </span>
            <span style={{ ...css.foldChevron, ...(open ? css.foldChevronOpen : {}) }} aria-hidden="true">
              <FoldChevron />
            </span>
          </button>
        </div>

        <div style={{ ...css.body, ...(open ? {} : css.bodyHidden) }}>
          {showFilter ? (
            <Input
              value={filter}
              placeholder={text('search')}
              disabled={disabled}
              onChange={(event: { currentTarget: { value: string } }) => setFilter(event.currentTarget.value)}
            />
          ) : null}
          {filter.trim() === '' ? null : <p style={css.hint}>{text('orderHintFiltered')}</p>}

          {enabledRows.length === 0 ? (
            <p style={css.empty}>{models.length === 0 ? text('fetchEmpty') : text('allRemoved')}</p>
          ) : null}
          <div style={css.list}>
            {visibleRows.map((row) => {
              const isExpanded = expanded.has(row.id)
              const draggable = reorderable && !isExpanded
              const drop = dropTarget?.id === row.id ? dropTarget.edge : undefined
              const gripShown = dragId === row.id || (hoverId === row.id && draggable)
              return (
                <div
                  key={row.id}
                  style={{ ...css.rowWrap, ...(dragId === row.id ? css.rowWrapDragging : {}) }}
                  onMouseEnter={() => setHoverId(row.id)}
                  onMouseLeave={() => setHoverId((current) => (current === row.id ? undefined : current))}
                  draggable={draggable || undefined}
                  onDragStart={(event: { dataTransfer: { effectAllowed: string; setData(format: string, value: string): void } }) => {
                    if (!draggable) return
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', row.id)
                    setDragId(row.id)
                  }}
                  onDragEnd={() => {
                    setDragId(undefined)
                    setDropTarget(undefined)
                  }}
                  onDragOver={(event: {
                    preventDefault: () => void
                    clientY: number
                    currentTarget: { getBoundingClientRect(): { top: number; height: number } }
                    dataTransfer: { dropEffect: string }
                  }) => {
                    if (dragId === undefined || dragId === row.id) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    const rect = event.currentTarget.getBoundingClientRect()
                    const edge = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                    if (dropTarget?.id !== row.id || dropTarget.edge !== edge) setDropTarget({ id: row.id, edge })
                  }}
                  onDragLeave={(event: { currentTarget: { contains(node: unknown): boolean }; relatedTarget: unknown }) => {
                    if (event.currentTarget.contains(event.relatedTarget)) return
                    if (dropTarget?.id === row.id) setDropTarget(undefined)
                  }}
                  onDrop={(event: {
                    preventDefault: () => void
                    clientY: number
                    currentTarget: { getBoundingClientRect(): { top: number; height: number } }
                  }) => {
                    event.preventDefault()
                    if (dragId === undefined || dragId === row.id) return
                    const rect = event.currentTarget.getBoundingClientRect()
                    const edge = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
                    moveRow(dragId, row.id, edge)
                    setDragId(undefined)
                    setDropTarget(undefined)
                  }}
                >
                  {drop === 'before' ? (
                    <span aria-hidden style={{ ...css.dropLine, top: -12 }} />
                  ) : drop === 'after' ? (
                    <span aria-hidden style={{ ...css.dropLine, bottom: -12 }} />
                  ) : null}
                  {draggable ? (
                    <span style={{ ...css.grip, ...(gripShown ? css.gripShown : {}) }}>
                      <DragGrip />
                    </span>
                  ) : null}
                  <ModelRowEditor
                    row={row}
                    customName={modelNames[row.id]}
                    override={modelOverrides[row.id]}
                    takenModelIds={takenIdsByRow.get(row.id) ?? new Set<string>()}
                    disabled={disabled}
                    expanded={isExpanded}
                    draggable={draggable}
                    onToggle={toggleExpanded}
                    onRemove={removeRow}
                    onNameChange={onModelNameChange}
                    onOverrideChange={onModelOverrideChange}
                  />
                </div>
              )
            })}
          </div>

          <div style={css.footer}>
            <button
              type="button"
              style={{
                ...css.addModelButton,
                ...(addHovered && !(working || !fetchable) ? css.addModelButtonHover : {}),
                ...(working || !fetchable ? css.addModelButtonDisabled : {}),
              }}
              disabled={working || !fetchable}
              onMouseEnter={() => setAddHovered(true)}
              onMouseLeave={() => setAddHovered(false)}
              onClick={() => void fetchModels()}
            >
              <PlusIcon />
              {busy ? text('fetching') : text('addModel')}
            </button>
            {modelOrder.length === 0 && inheriting ? null : (
              <span style={css.footerActions}>
                {modelOrder.length === 0 ? null : (
                  <SecondaryButton
                    label={text('resetOrder')}
                    disabled={disabled}
                    onClick={() => onReorder([])}
                  />
                )}
                {inheriting ? null : (
                  <SecondaryButton
                    label={text('resetModels')}
                    disabled={disabled}
                    onClick={() => onEnabledChange(undefined)}
                  />
                )}
              </span>
            )}
          </div>

          {fetchFailure === undefined ? null : (
            <p role="alert" style={css.error}>
              {fetchFailure}
            </p>
          )}

          {/* Autosave feedback lives on this section: the change was made here,
              so a failure has to be readable without scrolling back. The strip
              keeps its height, so saving/saved never moves the list. */}
          <p
            role={status === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            style={{
              ...css.statusRow,
              ...(status === 'saved' ? css.ok : {}),
              ...(status === 'error' ? css.error : {}),
            }}
          >
            {status === 'saving'
              ? text('savingModels')
              : status === 'saved'
                ? text('modelsSaved')
                : status === 'error'
                  ? (props.failure ?? text('modelsSaveFailed'))
                  : ''}
          </p>
        </div>
      </section>

      <Modal
        open={candidates !== undefined}
        onClose={closePicker}
        title={text('fetchTitle')}
        closeLabel={text('close')}
        description={text('fetchDescription')}
        footer={
          <>
            <Button variant="outline" onClick={closePicker}>
              {text('cancel')}
            </Button>
            <Button variant="primary" onClick={adoptPicked}>
              {text('fetchAdopt')}
            </Button>
          </>
        }
      >
        <div style={css.candidateToolbar}>
          <Input
            type="search"
            value={candidateQuery}
            placeholder={text('fetchSearch')}
            aria-label={text('fetchSearch')}
            onChange={(event: { currentTarget: { value: string } }) => setCandidateQuery(event.currentTarget.value)}
            style={css.candidateSearch}
          />
          <Button variant="ghost" size="sm" disabled={visibleCandidates.length === 0} onClick={() => setPicked((current) => toggleAllPicked(current, visibleCandidates))}>
            {wouldClear ? text('fetchDeselectAll') : text('fetchSelectAll')}
          </Button>
        </div>
        {visibleCandidates.length === 0 ? (
          <p style={css.candidateEmpty} role="status">
            {text('fetchNoMatches')}
          </p>
        ) : (
          <ul style={css.candidateList}>
            {visibleCandidates.map((candidate) => {
              const displayName = displayNameFor(candidate, modelNames)
              return (
                <li key={candidate.id} style={css.candidate}>
                  <label style={css.candidateLabel}>
                    <input
                      type="checkbox"
                      style={css.candidateCheckbox}
                      checked={picked.has(candidate.id)}
                      onChange={() => togglePicked(candidate.id)}
                    />
                    <span style={css.candidateText}>
                      <span style={css.candidateId}>
                        {displayName}
                      </span>
                      <span style={css.chips}>
                        {chipsFor(candidate).map((chip) => (
                          <span key={chip.key} style={css.chip}>
                            {chip.label}
                          </span>
                        ))}
                      </span>
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
        )}
      </Modal>
    </div>
  )
}
