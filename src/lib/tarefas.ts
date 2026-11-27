import { supabase } from './supabase'
import type { Tarefa } from './tipos'
import { diasAte } from './util'

export type EstadoPrazo = 'sem' | 'ok' | 'perto' | 'hoje' | 'atrasada' | 'feita'

export function estadoPrazo(t: Tarefa): EstadoPrazo {
  if (t.status === 'concluida') return 'feita'
  if (!t.prazo) return 'sem'
  const d = diasAte(t.prazo)
  if (d < 0) return t.status === 'aguardando' ? 'perto' : 'atrasada'
  if (d === 0) return 'hoje'
  if (d <= 2) return 'perto'
  return 'ok'
}
/** "Aguardando" pausa o atraso: a tarefa depende de terceiros. */
export const tarefaAtrasada = (t: Tarefa) => estadoPrazo(t) === 'atrasada'

export const COR_PRAZO: Record<EstadoPrazo, string> = {
  sem: 'text-cinza', ok: 'text-cinza', perto: 'text-alerta-texto', hoje: 'text-alerta-texto font-semibold', atrasada: 'text-ruim-texto font-semibold', feita: 'text-bom-texto',
}

export const responsaveisDe = (t: Tarefa) => [t.responsavel_id, ...(t.corresponsaveis ?? [])].filter((x): x is string => !!x)

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
export function resumoRecorrencia(t: Pick<Tarefa, 'recorrente' | 'recorrencia_freq' | 'recorrencia_intervalo' | 'recorrencia_dias' | 'recorrencia_dia_mes'>) {
  if (!t.recorrente || !t.recorrencia_freq) return ''
  const n = t.recorrencia_intervalo || 1
  if (t.recorrencia_freq === 'diaria') return n === 1 ? 'Todo dia' : `A cada ${n} dias`
  if (t.recorrencia_freq === 'semanal') {
    const dias = (t.recorrencia_dias ?? []).map(d => DIAS_SEMANA[d]).join(', ')
    return `${n === 1 ? 'Toda semana' : `A cada ${n} semanas`}${dias ? `: ${dias}` : ''}`
  }
  return `${n === 1 ? 'Todo mês' : `A cada ${n} meses`}${t.recorrencia_dia_mes ? `, dia ${t.recorrencia_dia_mes}` : ''}`
}

const iso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)

/** Próximo prazo de uma tarefa recorrente, ou null quando a série acabou. */
export function proximoPrazo(t: Tarefa): string | null {
  if (!t.recorrente || !t.recorrencia_freq) return null
  if (t.recorrencia_max && t.recorrencia_n >= t.recorrencia_max) return null
  const base = new Date(`${t.prazo ?? iso(new Date())}T12:00:00`)
  const n = Math.max(1, t.recorrencia_intervalo || 1)
  const d = new Date(base)
  if (t.recorrencia_freq === 'diaria') d.setDate(d.getDate() + n)
  else if (t.recorrencia_freq === 'semanal') {
    const dias = (t.recorrencia_dias ?? []).slice().sort()
    if (!dias.length) d.setDate(d.getDate() + 7 * n)
    else {
      const depois = dias.find(x => x > base.getDay())
      if (depois !== undefined) d.setDate(d.getDate() + (depois - base.getDay()))
      else d.setDate(d.getDate() + (7 - base.getDay()) + dias[0] + 7 * (n - 1))
    }
  } else {
    d.setDate(1); d.setMonth(d.getMonth() + n)
    const ultimo = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(t.recorrencia_dia_mes ?? base.getDate(), ultimo))
  }
  const prox = iso(d)
  if (t.recorrencia_fim && prox > t.recorrencia_fim) return null
  return prox
}

/** Ao concluir uma tarefa recorrente, cria a próxima da série com o checklist zerado. */
export async function gerarProxima(t: Tarefa) {
  const prazo = proximoPrazo(t)
  if (!prazo) return null
  const { data: nova } = await supabase.from('tarefas').insert({
    titulo: t.titulo, descricao: t.descricao, frente_id: t.frente_id, prioridade: t.prioridade, responsavel_id: t.responsavel_id,
    corresponsaveis: t.corresponsaveis ?? [], tags: t.tags ?? [], mentorado_id: t.mentorado_id, prazo, status: 'a_fazer', ordem: Date.now(),
    recorrente: true, recorrencia_freq: t.recorrencia_freq, recorrencia_intervalo: t.recorrencia_intervalo, recorrencia_dias: t.recorrencia_dias,
    recorrencia_dia_mes: t.recorrencia_dia_mes, recorrencia_fim: t.recorrencia_fim, recorrencia_max: t.recorrencia_max,
    recorrencia_serie: t.recorrencia_serie ?? t.id, recorrencia_n: (t.recorrencia_n ?? 1) + 1, origem_tipo: t.origem_tipo, origem_id: t.origem_id,
  }).select('id').single()
  if (nova) {
    const { data: itens } = await supabase.from('tarefa_checklist').select('texto,ordem').eq('tarefa_id', t.id)
    if (itens?.length) await supabase.from('tarefa_checklist').insert(itens.map(i => ({ ...i, tarefa_id: nova.id, feito: false })))
  }
  return nova?.id ?? null
}
