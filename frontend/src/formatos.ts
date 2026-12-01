import type { ClasseRx, Severidade } from './api'

export const ROTULO_SEV: Record<Severidade, string> = {
  critico: 'Crítico', maior: 'Alto', menor: 'Baixo', info: 'Info',
}

export const ROTULO_CLASSE: Record<ClasseRx, string> = {
  bom: 'Bom', atencao: 'Atenção', critico: 'Crítico', saturado: 'Forte demais', sem_leitura: 'Sem leitura',
}

const dataHora = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})
const hora = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const dataHoraSeg = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
})
const horaSeg = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

/** `segundos`: hh:mm:ss (linha do tempo de eventos, onde a ordem exata importa). */
export function quando(iso: string | null | undefined, segundos = false): string {
  if (!iso) return '—'
  const d = new Date(iso)
  const hoje = new Date()
  if (d.toDateString() === hoje.toDateString()) return `hoje ${(segundos ? horaSeg : hora).format(d)}`
  return (segundos ? dataHoraSeg : dataHora).format(d)
}

const diaMes = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' })
const diaMesAno = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })

/** Dia e hora separados (coluna de data em duas linhas): "Hoje" / "Ontem" / "26/11", e "07:20:28". */
export function diaEHora(iso: string, segundos = false): [string, string] {
  const d = new Date(iso)
  const hoje = new Date()
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1)
  const dia = d.toDateString() === hoje.toDateString() ? 'Hoje'
    : d.toDateString() === ontem.toDateString() ? 'Ontem'
    : (d.getFullYear() === hoje.getFullYear() ? diaMes : diaMesAno).format(d)
  return [dia, (segundos ? horaSeg : hora).format(d)]
}

export function ha(iso: string | null | undefined): string {
  if (!iso) return 'nunca'
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'agora'
  if (s < 3600) return `há ${Math.round(s / 60)} min`
  if (s < 86400) return `há ${Math.round(s / 3600)} h`
  return `há ${Math.round(s / 86400)} d`
}

export function duracao(seg: number | null | undefined): string {
  if (seg == null) return '—'
  const d = Math.floor(seg / 86400)
  const h = Math.floor((seg % 86400) / 3600)
  const m = Math.floor((seg % 3600) / 60)
  if (d) return `${d} d ${h} h`
  if (h) return `${h} h ${m} min`
  return `${m} min`
}

// Segundos → "2 d 3 h 15 min 8 s" (unidades zeradas saem).
export function duracaoCompleta(seg: number | null | undefined): string {
  if (seg == null || seg < 0) return '—'
  const partes: [number, string][] = [
    [Math.floor(seg / 86400), 'd'], [Math.floor((seg % 86400) / 3600), 'h'],
    [Math.floor((seg % 3600) / 60), 'min'], [Math.floor(seg % 60), 's'],
  ]
  return partes.filter(([n]) => n).map(([n, u]) => `${n} ${u}`).join(' ') || '0 s'
}

// Vírgula decimal, como no resto do app (93,4%).
export function dbm(v: number | null | undefined): string {
  return v == null ? '—' : v.toFixed(2).replace('.', ',')
}

export function num(v: number | null | undefined, casas = 0, sufixo = ''): string {
  return v == null ? '—' : `${v.toFixed(casas).replace('.', ',')}${sufixo}`
}

export type MotivoOffline = 'sinal' | 'energia' | 'ranging' | 'gerencia' | 'outro' | 'sem_registro'

export const ROTULO_MOTIVO: Record<MotivoOffline, string> = {
  sinal: 'sem sinal (LOS)',
  ranging: 'falha de ranging',
  energia: 'sem energia',
  gerencia: 'falha de gerência',
  outro: 'outro motivo',
  sem_registro: 'não subiram desde que a OLT ligou',
}

/** "Offline, sem sinal (LOS)" — motivo em português no lugar do código da OLT. */
export function textoOffline(causa: string | null | undefined): string {
  const m = motivoOffline(causa)
  if (m === 'sem_registro') return 'Offline'
  if (m === 'outro') return `Offline, ${causa}`
  return `Offline, ${ROTULO_MOTIVO[m]}`
}

/** Data da OLT ("2026-11-26 07:20:28", hora local dela) → "26/11 07:20" ou "hoje 07:20". */
export function dataOlt(v: string | null | undefined): string {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
  if (!m) return v || '—'
  const hoje = new Date()
  const mesmoDia = Number(m[1]) === hoje.getFullYear() && Number(m[2]) === hoje.getMonth() + 1 && Number(m[3]) === hoje.getDate()
  return mesmoDia ? `hoje ${m[4]}:${m[5]}` : `${m[3]}/${m[2]} ${m[4]}:${m[5]}`
}

/** Há quanto tempo, a partir de uma data da OLT (hora local do navegador ≈ da OLT). */
export function haDataOlt(v: string | null | undefined): string | null {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):?(\d{2})?/)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0))
  const s = (Date.now() - d.getTime()) / 1000
  return s > 0 ? duracao(s) : null
}

const ESTADO_OLT: Record<string, string> = {
  active: 'ativa', deactive: 'desativada', success: 'configurada', failed: 'falha na configuração',
  match: 'modelo confere', mismatch: 'modelo não confere', initial: 'inicial',
}
export const estadoOlt = (v: string) => ESTADO_OLT[v.toLowerCase()] ?? v

/** O que o coletor está fazendo na OLT, em português. */
export const NOME_COLETA: Record<string, string> = {
  alarmes: 'lendo alarmes', sistema: 'lendo o equipamento', onus: 'lendo as ONUs',
  rx_olt: 'lendo o sinal na OLT', onu: 'lendo uma ONU',
}

/** Mesma regra de coletor/analise.py::motivo_offline. */
export function motivoOffline(causa: string | null | undefined): MotivoOffline {
  const c = (causa ?? '').trim().toLowerCase().replace(/ /g, '-')
  if (c === 'dying-gasp') return 'energia'
  if (c === 'los' || c === 'losi') return 'sinal'
  if (c.startsWith('omcc')) return 'gerencia'
  if (c.startsWith('ranging')) return 'ranging'
  if (c === '' || c === '--' || c === 'n/a') return 'sem_registro'
  return 'outro'
}
