import { normalizeChartSettings } from '../config/chartTools'
import { MAX_LAYOUTS, normalizeLayouts, starterById, uniqueLayoutName } from '../config/chartLayouts'
import { readScoped, removeScoped, scopedNames, writeScoped } from './profileStorage'

const SETTINGS = 'chart_settings'
const LAYOUTS = 'chart_layouts'
const DRAWINGS = 'chart_drawings'

/**
 * Where one pool's drawings live, for one layout.
 *
 * With no layout this is the key they have always had, so everything drawn
 * before layouts existed is still there on "My chart".
 */
export const drawingsName = (pool, layoutId = null) =>
  [DRAWINGS, pool.toLowerCase(), layoutId].filter(Boolean).join(':')

/** Every pool with drawings in one layout, as [pool, storage name]. */
const drawingsIn = (account, layoutId) =>
  scopedNames(`${DRAWINGS}:`, account)
    .map((name) => [name.split(':'), name])
    .filter(([parts]) => (parts[2] ?? null) === layoutId && parts.length <= 3)
    .map(([parts, name]) => [parts[1], name])

const readLayouts = (account) => normalizeLayouts(readScoped(LAYOUTS, account, null))

/** What the chart should open with. `account` travels along, so a later write
    goes back to the scope it was read from whoever has signed in since. */
export function openChart(account) {
  const { active, items } = readLayouts(account)
  const layout = items.find((l) => l.id === active)
  const main = normalizeChartSettings(readScoped(SETTINGS, account, null))
  return {
    account,
    activeId: layout?.id ?? null,
    layouts: items,
    main,
    settings: layout?.settings ?? main,
  }
}

export function selectLayout(account, id) {
  writeScoped(LAYOUTS, account, { ...readLayouts(account), active: id })
  return openChart(account)
}

/**
 * Save the settings into whichever layout they belong to.
 *
 * Starts from what is stored, as another tab may have added or renamed a
 * layout since this one read the list.
 */
export function saveSettings(account, id, settings) {
  if (!id) return writeScoped(SETTINGS, account, settings)
  const saved = readLayouts(account)
  return writeScoped(LAYOUTS, account, {
    ...saved,
    items: saved.items.map((l) => (l.id === id ? { ...l, settings } : l)),
  })
}

/**
 * Add a layout and switch to it. Returns why not, if it could not be done.
 *
 * `from` is the layout being copied, and its drawings come too: the new one is
 * saved from what is on screen, and they are on screen. A starter has none.
 */
export function addLayout(account, { name, settings, starter = null, from }) {
  const { items } = readLayouts(account)
  if (items.length >= MAX_LAYOUTS) return `That is the most there can be: ${MAX_LAYOUTS}. Delete one first.`

  const id = `l-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const layout = { id, name: uniqueLayoutName(name, items.map((l) => l.name)), starter, settings }

  const copied =
    from === undefined ||
    drawingsIn(account, from).every(([pool, source]) =>
      writeScoped(drawingsName(pool, id), account, readScoped(source, account, { items: [] }))
    )
  if (copied && writeScoped(LAYOUTS, account, { active: id, items: [...items, layout] })) return null

  // Half a copy would look like lost drawings.
  for (const [, source] of drawingsIn(account, id)) removeScoped(source, account)
  return 'This browser has no room left to save it.'
}

export const addStarter = (account, starterId) => {
  const { id, name, settings } = starterById(starterId)
  return addLayout(account, { name, settings, starter: id })
}

export function renameLayout(account, id, name) {
  const saved = readLayouts(account)
  const others = saved.items.filter((l) => l.id !== id).map((l) => l.name)
  return writeScoped(LAYOUTS, account, {
    ...saved,
    items: saved.items.map((l) => (l.id === id ? { ...l, name: uniqueLayoutName(name, others) } : l)),
  })
}

/** Delete a layout and what was drawn in it. */
export function removeLayout(account, id) {
  const saved = readLayouts(account)
  const ok = writeScoped(LAYOUTS, account, {
    active: saved.active === id ? null : saved.active,
    items: saved.items.filter((l) => l.id !== id),
  })
  if (ok) for (const [, name] of drawingsIn(account, id)) removeScoped(name, account)
  return ok
}
