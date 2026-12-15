const PROJECT_URL = Deno.env.get('SUPABASE_URL')!
const SECRET_KEYS = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
const DB_KEY = SECRET_KEYS.default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
if (!PROJECT_URL || !DB_KEY) throw new Error('Supabase server credentials are unavailable')

const USERS_TABLE = 'poly_app_users'
const STATE_TABLE = 'poly_app_state'
const ATTEMPTS_TABLE = 'poly_login_attempts'
const SESSIONS_TABLE = 'poly_app_sessions'
const SELLERS = ['Robert', 'Martin', 'TomášP']
const DEFAULT_STATE = {
  stocks: { Robert: 0, Martin: 0, 'TomášP': 0 },
  cash: { Robert: 0, Martin: 0, 'TomášP': 0 },
  pendingDeliveries: [],
  sales: [],
  transfers: [],
  warehouseLog: [],
  mainWarehouse: 0,
  pricePerBag: 596,
}
const encoder = new TextEncoder()

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function dbHeaders(extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { apikey: DB_KEY, 'Content-Type': 'application/json', ...extra }
  // Legacy JWT keys still need Authorization. New sb_secret keys must be sent only as apikey.
  if (!DB_KEY.startsWith('sb_secret_')) headers.Authorization = `Bearer ${DB_KEY}`
  return headers
}

async function db(path: string, method = 'GET', body?: unknown, prefer?: string) {
  const headers = dbHeaders(prefer ? { Prefer: prefer } : {})
  const result = await fetch(`${PROJECT_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await result.text()
  if (!result.ok) throw new Error(`Database request failed (${result.status}): ${text.slice(0, 400)}`)
  return text ? JSON.parse(text) : null
}

function hex(bytes: Uint8Array) {
  return [...bytes].map(value => value.toString(16).padStart(2, '0')).join('')
}

function fromHex(value: string) {
  const bytes = new Uint8Array(value.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

async function hash(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))))
}

async function verifyPin(pin: string, saltHex: string, expectedHex: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const actual = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: 600000,
  }, key, 256))
  const expected = fromHex(expectedHex)
  if (actual.length !== expected.length) return false
  let mismatch = 0
  for (let i = 0; i < actual.length; i++) mismatch |= actual[i] ^ expected[i]
  return mismatch === 0
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const object = value as Record<string, unknown>
    return `{${Object.keys(object).sort().map(key => `${JSON.stringify(key)}:${canonical(object[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'undefined'
}

function same(a: unknown, b: unknown) { return canonical(a) === canonical(b) }
function clientState(row: any, session: any) {
  const result = structuredClone(row)
  if (session.role === 'warehouse') {
    result.totalCash = Object.values(result.payload.cash).reduce((sum: number, cash: any) => sum + Number(cash || 0), 0)
  }
  if (session.role !== 'admin') {
    result.payload.sales = session.role === 'seller'
      ? result.payload.sales.filter((sale: any) => sale.seller === session.username)
      : []
    result.payload.cash = Object.fromEntries(SELLERS.map(name => [
      name,
      session.role === 'seller' && name === session.username ? result.payload.cash[name] : 0,
    ]))
  }
  return result
}

function mergeClientState(previous: any, submitted: any, session: any) {
  const next = structuredClone(submitted)
  if (session.role === 'seller') {
    next.sales = previous.sales.filter((sale: any) => sale.seller !== session.username)
      .concat(next.sales.filter((sale: any) => sale.seller === session.username))
    next.cash = { ...previous.cash, [session.username]: next.cash[session.username] }
  } else if (session.role === 'warehouse') {
    next.sales = previous.sales
    next.cash = previous.cash
  }
  return next
}

function requireThat(condition: unknown, message = 'Tato změna není povolena.') {
  if (!condition) throw Object.assign(new Error(message), { status: 403 })
}
function numberValue(value: unknown) { return typeof value === 'number' && Number.isFinite(value) }
function integerValue(value: unknown) { return numberValue(value) && Number.isInteger(value) }

function validateState(state: any) {
  requireThat(state && typeof state === 'object', 'Neplatná data.')
  requireThat(state.stocks && state.cash && Array.isArray(state.pendingDeliveries) &&
    Array.isArray(state.sales) && Array.isArray(state.transfers) && Array.isArray(state.warehouseLog), 'Neplatná struktura dat.')
  requireThat(SELLERS.every(name => integerValue(state.stocks[name]) && state.stocks[name] >= 0), 'Neplatný stav skladu.')
  requireThat(SELLERS.every(name => numberValue(state.cash[name]) && state.cash[name] >= 0), 'Neplatný stav kasy.')
  requireThat(integerValue(state.mainWarehouse) && state.mainWarehouse >= 0, 'Neplatný stav velkého skladu.')
  requireThat(numberValue(state.pricePerBag) && state.pricePerBag > 0, 'Neplatná cena za pytel.')
  for (const delivery of state.pendingDeliveries) {
    requireThat(delivery && SELLERS.includes(delivery.seller) && integerValue(delivery.qty) && delivery.qty > 0 &&
      ['pending', 'confirmed', 'rejected'].includes(delivery.status) && ['direct', 'mainWarehouse'].includes(delivery.source), 'Neplatná dodávka.')
  }
  for (const transfer of state.transfers) {
    requireThat(transfer && SELLERS.includes(transfer.from) && SELLERS.includes(transfer.to) && transfer.from !== transfer.to &&
      integerValue(transfer.qty) && transfer.qty > 0 && ['pending', 'confirmed', 'rejected', 'cancelled'].includes(transfer.status), 'Neplatný převod.')
  }
  for (const sale of state.sales) {
    requireThat(sale && SELLERS.includes(sale.seller) && integerValue(sale.qty) && sale.qty > 0 &&
      numberValue(sale.unitPrice) && sale.unitPrice > 0 && numberValue(sale.shipping) && sale.shipping >= 0 &&
      numberValue(sale.revenue) && sale.revenue >= 0, 'Neplatný prodej.')
  }
  for (const entry of state.warehouseLog) {
    requireThat(entry && integerValue(entry.delta) && entry.delta !== 0, 'Neplatný záznam skladu.')
  }
}

function mapById(items: any[]) {
  const result = new Map<string, any>()
  for (const item of items) {
    requireThat(typeof item.id === 'string' && !result.has(item.id), 'Neplatné nebo duplicitní ID záznamu.')
    result.set(item.id, item)
  }
  return result
}

function validateSellerChange(previous: any, next: any, username: string) {
  requireThat(same(previous.pricePerBag, next.pricePerBag), 'Cenu může měnit pouze administrátor.')

  const oldDeliveries = mapById(previous.pendingDeliveries)
  const newDeliveries = mapById(next.pendingDeliveries)
  requireThat(oldDeliveries.size === newDeliveries.size, 'Prodejce nemůže vytvářet ani mazat dodávky.')
  let returnedToMain = 0
  const returnEvents: any[] = []
  const confirmedBySeller: Record<string, number> = Object.fromEntries(SELLERS.map(name => [name, 0]))
  for (const [id, oldRow] of oldDeliveries) {
    const row = newDeliveries.get(id)
    requireThat(row, 'Prodejce nemůže mazat dodávky.')
    if (same(oldRow, row)) continue
    requireThat(oldRow.status === 'pending' && row.seller === username &&
      same({ ...oldRow, status: undefined }, { ...row, status: undefined }) &&
      ['confirmed', 'rejected'].includes(row.status), 'Lze vyřídit pouze vlastní čekající dodávku.')
    if (row.status === 'confirmed') confirmedBySeller[username] += row.qty
    if (row.status === 'rejected' && row.source === 'mainWarehouse') {
      returnedToMain += row.qty
      returnEvents.push(row)
    }
  }
  requireThat(next.warehouseLog.length === previous.warehouseLog.length + returnEvents.length &&
    same(previous.warehouseLog, next.warehouseLog.slice(0, previous.warehouseLog.length)), 'Prodejce může do historie skladu vrátit pouze zamítnutou dodávku.')
  const addedReturnLogs = next.warehouseLog.slice(previous.warehouseLog.length)
  requireThat(addedReturnLogs.every((entry: any, index: number) => entry.delta === returnEvents[index].qty &&
    entry.note === `Vráceno na velký sklad (zamítl ${username})` && typeof entry.at === 'string'), 'Neplatný záznam vrácené dodávky.')

  const oldTransfers = mapById(previous.transfers)
  const newTransfers = mapById(next.transfers)
  requireThat(newTransfers.size >= oldTransfers.size, 'Prodejce nemůže mazat převody.')
  const stockDelta: Record<string, number> = Object.fromEntries(SELLERS.map(name => [name, confirmedBySeller[name]]))
  for (const [id, oldRow] of oldTransfers) {
    const row = newTransfers.get(id)
    requireThat(row, 'Prodejce nemůže mazat převody.')
    if (same(oldRow, row)) continue
    requireThat(same({ ...oldRow, status: undefined, resolvedAt: undefined }, { ...row, status: undefined, resolvedAt: undefined }) &&
      oldRow.status === 'pending' && typeof row.resolvedAt === 'string', 'Nelze měnit údaje již vytvořeného převodu.')
    if (row.status === 'confirmed') {
      requireThat(row.to === username, 'Potvrzení může provést pouze příjemce.')
      stockDelta[row.to] += row.qty
    } else if (row.status === 'rejected') {
      requireThat(row.to === username, 'Zamítnutí může provést pouze příjemce.')
      stockDelta[row.from] += row.qty
    } else if (row.status === 'cancelled') {
      requireThat(row.from === username, 'Zrušení může provést pouze odesílatel.')
      stockDelta[row.from] += row.qty
    } else {
      requireThat(false, 'Neplatný stav převodu.')
    }
  }
  for (const [id, row] of newTransfers) {
    if (oldTransfers.has(id)) continue
    requireThat(row.from === username && row.status === 'pending', 'Prodejce může odeslat pouze vlastní čekající převod.')
    stockDelta[row.from] -= row.qty
  }

  const oldSales = mapById(previous.sales)
  const newSales = mapById(next.sales)
  requireThat(newSales.size >= oldSales.size, 'Prodejce nemůže mazat prodeje.')
  let newSalesQty = 0
  let newSalesRevenue = 0
  for (const [id, row] of oldSales) requireThat(same(row, newSales.get(id)), 'Prodejce nemůže měnit existující prodeje.')
  for (const [id, sale] of newSales) {
    if (oldSales.has(id)) continue
    requireThat(sale.seller === username && sale.unitPrice === previous.pricePerBag, 'Lze zaznamenat pouze vlastní prodej za aktuální cenu.')
    const expectedRevenue = Math.round((sale.qty * sale.unitPrice + sale.shipping) * 100) / 100
    requireThat(Math.abs(sale.revenue - expectedRevenue) < 0.011, 'Neplatná částka prodeje.')
    newSalesQty += sale.qty
    newSalesRevenue += sale.revenue
  }
  stockDelta[username] -= newSalesQty
  for (const seller of SELLERS) {
    requireThat(next.stocks[seller] === previous.stocks[seller] + stockDelta[seller], 'Změnu skladu musí odpovídat prodej, dodávka nebo převod.')
    const expectedCash = seller === username
      ? Math.round((previous.cash[seller] + newSalesRevenue) * 100) / 100
      : previous.cash[seller]
    requireThat(next.cash[seller] === expectedCash, 'Změna kasy neodpovídá zaznamenaným prodejům.')
  }
  requireThat(next.mainWarehouse === previous.mainWarehouse + returnedToMain, 'Prodejce může vrátit na velký sklad pouze zamítnutou dodávku.')
}

function validateWarehouseChange(previous: any, next: any, username: string) {
  for (const key of ['stocks', 'cash', 'sales', 'transfers', 'pricePerBag']) {
    requireThat(same(previous[key], next[key]), 'Skladník nemůže měnit prodeje, převody ani cenu.')
  }
  const oldLog = previous.warehouseLog
  requireThat(next.warehouseLog.length >= oldLog.length && same(oldLog, next.warehouseLog.slice(0, oldLog.length)), 'Skladník nemůže měnit ani mazat historii skladu.')
  const addedLog = next.warehouseLog.slice(oldLog.length)
  const logDelta = addedLog.reduce((sum: number, entry: any) => sum + entry.delta, 0)
  requireThat(next.mainWarehouse === previous.mainWarehouse + logDelta, 'Změnu velkého skladu musí doprovázet záznam v historii.')

  const oldRows = mapById(previous.pendingDeliveries)
  const newRows = mapById(next.pendingDeliveries)
  requireThat(newRows.size >= oldRows.size, 'Skladník nemůže mazat dodávky.')
  for (const [id, row] of oldRows) requireThat(same(row, newRows.get(id)), 'Skladník nemůže měnit stav existující dodávky.')
  for (const [id, row] of newRows) {
    if (oldRows.has(id)) continue
    requireThat(row.addedBy === username && row.status === 'pending' && ['direct', 'mainWarehouse'].includes(row.source), 'Neplatná nová dodávka.')
  }
}

async function stateRow() {
  const rows = await db(`${STATE_TABLE}?select=payload,version,is_initialized&singleton_id=eq.1`)
  if (!rows?.[0]) throw new Error('Sdílená data aplikace nebyla inicializována.')
  return rows[0]
}

async function login(username: string, pin: string) {
  const users = await db(`${USERS_TABLE}?select=username,role,pin_salt,pin_hash,is_active&username=eq.${encodeURIComponent(username)}&limit=1`)
  const user = users?.[0]
  if (!user || !user.is_active || typeof pin !== 'string' || pin.length > 32) {
    throw Object.assign(new Error('Neplatné jméno nebo PIN.'), { status: 401 })
  }

  const attempts = (await db(`${ATTEMPTS_TABLE}?select=failed_attempts,locked_until&username=eq.${encodeURIComponent(username)}&limit=1`))?.[0]
  const now = Date.now()
  if (attempts?.locked_until && Date.parse(attempts.locked_until) > now) {
    throw Object.assign(new Error('Příliš mnoho pokusů. Zkuste to prosím později.'), { status: 429 })
  }
  if (!(await verifyPin(pin, user.pin_salt, user.pin_hash))) {
    const prior = attempts?.locked_until && Date.parse(attempts.locked_until) <= now ? 0 : (attempts?.failed_attempts ?? 0)
    const failed = prior + 1
    const lockedUntil = failed >= 5 ? new Date(now + 10 * 60 * 1000).toISOString() : null
    await db(`${ATTEMPTS_TABLE}?username=eq.${encodeURIComponent(username)}`, 'PATCH', {
      failed_attempts: failed,
      locked_until: lockedUntil,
      updated_at: new Date().toISOString(),
    })
    throw Object.assign(new Error('Neplatné jméno nebo PIN.'), { status: 401 })
  }

  await db(`${ATTEMPTS_TABLE}?username=eq.${encodeURIComponent(username)}`, 'PATCH', {
    failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString(),
  })
  const state = await stateRow()
  requireThat(state.is_initialized || user.role === 'admin', 'Nejdřív se musí přihlásit administrátor a připravit sdílená data.')
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32))
  const token = btoa(String.fromCharCode(...tokenBytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  const expiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString()
  await db(SESSIONS_TABLE, 'POST', { token_hash: await hash(token), username, role: user.role, expires_at: expiresAt }, 'return=minimal')
  const session = { username: user.username, role: user.role }
  return { token, user: { name: user.username, role: user.role }, ...clientState(state, session) }
}

async function currentSession(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token || token.length < 20) throw Object.assign(new Error('Relace vypršela. Přihlaste se znovu.'), { status: 401 })
  const tokenHash = await hash(token)
  const rows = await db(`${SESSIONS_TABLE}?select=username,role,expires_at&token_hash=eq.${tokenHash}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=1`)
  if (!rows?.[0]) throw Object.assign(new Error('Relace vypršela. Přihlaste se znovu.'), { status: 401 })
  return { ...rows[0], tokenHash }
}

async function saveState(body: any, session: any) {
  const current = await stateRow()
  requireThat(current.is_initialized || session.role === 'admin', 'Nejdřív musí administrátor připravit sdílená data.')
  if (Number(body.expectedVersion) !== Number(current.version)) {
    return response({ conflict: true, ...clientState(current, session) }, 409)
  }
  const nextPayload = mergeClientState(current.payload, body.data, session)
  validateState(nextPayload)
  if (session.role === 'seller') validateSellerChange(current.payload, nextPayload, session.username)
  else if (session.role === 'warehouse') validateWarehouseChange(current.payload, nextPayload, session.username)
  else requireThat(session.role === 'admin', 'Neznámá role.')

  const nextVersion = Number(current.version) + 1
  const rows = await db(`${STATE_TABLE}?singleton_id=eq.1&version=eq.${encodeURIComponent(String(current.version))}`, 'PATCH', {
    payload: nextPayload,
    version: nextVersion,
    is_initialized: true,
    updated_at: new Date().toISOString(),
  }, 'return=representation')
  if (!rows?.[0]) {
    const latest = await stateRow()
    return response({ conflict: true, ...latest }, 409)
  }
  return response(clientState(rows[0], session))
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return response({ error: 'Metoda není podporována.' }, 405)

  try {
    const body = await request.json()
    if (body.action === 'login') {
      return response(await login(String(body.name ?? ''), String(body.pin ?? '')))
    }

    const session = await currentSession(request)
    if (body.action === 'load') return response({ ...clientState(await stateRow(), session), user: { name: session.username, role: session.role } })
    if (body.action === 'save') return await saveState(body, session)
    if (body.action === 'logout') {
      await db(`${SESSIONS_TABLE}?token_hash=eq.${session.tokenHash}`, 'DELETE')
      return response({ ok: true })
    }
    if (body.action === 'import') {
      requireThat(session.role === 'admin', 'Importovat původní data může pouze administrátor.')
      const current = await stateRow()
      requireThat(!current.is_initialized && Number(body.expectedVersion) === Number(current.version), 'Import lze provést pouze při prvním spuštění.')
      validateState(body.data)
      const rows = await db(`${STATE_TABLE}?singleton_id=eq.1&version=eq.${encodeURIComponent(String(current.version))}&is_initialized=eq.false`, 'PATCH', {
        payload: body.data, version: Number(current.version) + 1, is_initialized: true, updated_at: new Date().toISOString(),
      }, 'return=representation')
      if (!rows?.[0]) return response({ conflict: true, ...(await stateRow()) }, 409)
      return response(rows[0])
    }
    if (body.action === 'initialize') {
      requireThat(session.role === 'admin', 'Sdílená data může připravit pouze administrátor.')
      const current = await stateRow()
      if (current.is_initialized) return response(current)
      const rows = await db(`${STATE_TABLE}?singleton_id=eq.1&version=eq.${encodeURIComponent(String(current.version))}&is_initialized=eq.false`, 'PATCH', {
        version: Number(current.version) + 1, is_initialized: true, updated_at: new Date().toISOString(),
      }, 'return=representation')
      if (!rows?.[0]) return response({ conflict: true, ...(await stateRow()) }, 409)
      return response(rows[0])
    }
    if (body.action === 'reset') {
      requireThat(session.role === 'admin', 'Resetovat data může pouze administrátor.')
      const current = await stateRow()
      const rows = await db(`${STATE_TABLE}?singleton_id=eq.1&version=eq.${encodeURIComponent(String(current.version))}`, 'PATCH', {
        payload: DEFAULT_STATE, version: Number(current.version) + 1, is_initialized: true, updated_at: new Date().toISOString(),
      }, 'return=representation')
      if (!rows?.[0]) return response({ conflict: true, ...(await stateRow()) }, 409)
      return response(rows[0])
    }
    return response({ error: 'Neznámá operace.' }, 400)
  } catch (error) {
    const status = Number((error as any)?.status) || 500
    if (status === 500) console.error(error)
    return response({ error: status === 500 ? 'Backend se nepodařilo kontaktovat.' : (error as Error).message }, status)
  }
})
