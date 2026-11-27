import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useFrentes, usePerfis, mapaPor } from '@/lib/dados'
import type { StatusTarefa, Tarefa } from '@/lib/tipos'
import { STATUS, dataCurta, hojeISO } from '@/lib/util'
import { COR_PRAZO, estadoPrazo, gerarProxima, resumoRecorrencia, responsaveisDe, tarefaAtrasada } from '@/lib/tarefas'
import { Avatar, Cabecalho, Carregando, Erro } from '@/components/ui'
import Icone from '@/components/Icone'
import TarefaPainel from '@/components/TarefaPainel'

export function useTarefas() {
  return useQuery({
    queryKey: ['tarefas'],
    queryFn: async () => {
      const corte = new Date(Date.now() - 30 * 864e5).toISOString()
      const { data, error } = await supabase.from('tarefas').select('*, tarefa_checklist(id,feito,texto), tarefa_comentarios(id)')
        .is('arquivada_em', null).or(`concluida_em.is.null,concluida_em.gte.${corte}`).order('ordem')
      if (error) throw error
      return data as Tarefa[]
    },
  })
}
export const estaAtrasada = tarefaAtrasada

type Visao = 'quadro' | 'lista' | 'timeline' | 'carga'
type Agrupar = 'status' | 'frente' | 'pessoa'
type Grupo = { id: string; nome: string; cor: string; status: StatusTarefa | null; tarefas: Tarefa[] }

const COR_STATUS: Record<StatusTarefa, string> = { a_fazer: '#8A877F', em_andamento: '#3B6EA8', em_revisao: '#9A7A30', aguardando: '#B7791F', concluida: '#2F8A55' }
const PRIO: Record<string, { nome: string; cls: string } | undefined> = {
  urgente: { nome: 'Urgente', cls: 'bg-ruim text-white' }, alta: { nome: 'Alta', cls: 'bg-ruim-fundo text-ruim-texto' }, baixa: { nome: 'Baixa', cls: 'bg-[#EEECE6] text-cinza' },
}

export default function Tarefas() {
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const { data: tarefas, isLoading, error } = useTarefas()
  const { data: frentes } = useFrentes()
  const { data: perfis } = usePerfis()
  const mFrentes = mapaPor(frentes)
  const mPerfis = mapaPor(perfis)

  const [visao, setVisao] = useState<Visao>('quadro')
  const [agrupar, setAgrupar] = useState<Agrupar>('status')
  const [mostrarFiltros, setMostrarFiltros] = useState(true)
  const [busca, setBusca] = useState('')
  const [pessoa, setPessoa] = useState('')
  const [semDono, setSemDono] = useState(false)
  const [soRecorrentes, setSoRecorrentes] = useState(false)
  const [soHoje, setSoHoje] = useState(false)
  const [tag, setTag] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const [nova, setNova] = useState<StatusTarefa | null>(null)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<{ id: string; pos: 'antes' | 'depois' } | null>(null)
  const [sobre, setSobre] = useState<string | null>(null)
  const [aviso, setAviso] = useState('')
  const bloquearClique = useRef(false)

  const frenteSlug = params.get('frente')
  const frenteSel = frentes?.find(f => f.slug === frenteSlug)
  const soAtraso = params.get('filtro') === 'atraso'
  useEffect(() => { const id = params.get('tarefa'); if (id) { setAberta(id); const p = new URLSearchParams(params); p.delete('tarefa'); setParams(p, { replace: true }) } }, [params, setParams])
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(''), 4500); return () => clearTimeout(t) }, [aviso])

  const definir = (k: string, v: string | null) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p) }
  const lista = tarefas ?? []
  const q = busca.trim().toLowerCase()
  const filtradas = useMemo(() => lista.filter(t =>
    (!frenteSel || t.frente_id === frenteSel.id) &&
    (!pessoa || responsaveisDe(t).includes(pessoa)) &&
    (!semDono || !responsaveisDe(t).length) &&
    (!soRecorrentes || t.recorrente) &&
    (!soHoje || t.prazo === hojeISO()) &&
    (!tag || (t.tags ?? []).includes(tag)) &&
    (!soAtraso || tarefaAtrasada(t)) &&
    (!q || [t.titulo, t.descricao, ...(t.tags ?? []), ...(t.tarefa_checklist ?? []).map(c => c.texto)].join(' ').toLowerCase().includes(q))
  ), [lista, frenteSel, pessoa, semDono, soRecorrentes, soHoje, tag, soAtraso, q])
  const todasTags = useMemo(() => Array.from(new Set(lista.flatMap(t => t.tags ?? []))).sort(), [lista])

  const grupos: Grupo[] = useMemo(() => {
    if (agrupar === 'frente') {
      const g = (frentes ?? []).map(f => ({ id: f.id, nome: f.nome, cor: f.cor, status: null, tarefas: filtradas.filter(t => t.frente_id === f.id) }))
      const sem = filtradas.filter(t => !t.frente_id)
      if (sem.length) g.push({ id: 'sem', nome: 'Sem frente', cor: '#B8B5AC', status: null, tarefas: sem })
      return g.filter(x => x.tarefas.length)
    }
    if (agrupar === 'pessoa') {
      const g = (perfis ?? []).map(p => ({ id: p.id, nome: p.nome, cor: '#3B6EA8', status: null, tarefas: filtradas.filter(t => responsaveisDe(t).includes(p.id)) }))
      const sem = filtradas.filter(t => !responsaveisDe(t).length)
      if (sem.length) g.push({ id: 'sem', nome: 'Sem responsável', cor: '#B8B5AC', status: null, tarefas: sem })
      return g.filter(x => x.tarefas.length)
    }
    return STATUS.map(s => ({ id: s.id, nome: s.nome, cor: COR_STATUS[s.id], status: s.id, tarefas: filtradas.filter(t => t.status === s.id).sort((a, b) => a.ordem - b.ordem) }))
  }, [agrupar, filtradas, frentes, perfis])

  const alertas = useMemo(() => {
    const abertas = lista.filter(t => t.status !== 'concluida')
    const semDonoComPrazo = abertas.filter(t => !responsaveisDe(t).length && t.prazo)
    const carga = (perfis ?? []).map(p => ({ p, n: abertas.filter(t => responsaveisDe(t).includes(p.id)).length })).sort((a, b) => b.n - a.n)
    const paradas = (frentes ?? []).map(f => {
      const da = lista.filter(t => t.frente_id === f.id)
      const ultima = Math.max(0, ...da.map(t => new Date(t.atualizado_em ?? t.criado_em).getTime()))
      return { f, total: da.length, dias: ultima ? Math.floor((Date.now() - ultima) / 864e5) : 0 }
    }).filter(x => x.total && x.dias >= 7).sort((a, b) => b.dias - a.dias).slice(0, 2)
    return { semDonoComPrazo, mais: carga[0], menos: carga[carga.length - 1], paradas }
  }, [lista, perfis, frentes])

  async function mover(id: string, status: StatusTarefa, alvoId?: string, pos: 'antes' | 'depois' = 'depois') {
    const t = lista.find(x => x.id === id)
    if (!t || alvoId === id) return
    if (status === 'concluida' && t.status !== 'concluida') {
      const cl = t.tarefa_checklist ?? []
      const faltam = cl.filter(c => !c.feito).length
      if (faltam) { setAviso(`"${t.titulo}" tem ${faltam} ${faltam === 1 ? 'item pendente' : 'itens pendentes'} no checklist. Marque todos antes de concluir.`); return }
    }
    const destino = lista.filter(x => x.status === status && x.id !== id).sort((a, b) => a.ordem - b.ordem)
    const idx = alvoId ? destino.findIndex(x => x.id === alvoId) : -1
    destino.splice(idx < 0 ? destino.length : idx + (pos === 'depois' ? 1 : 0), 0, { ...t, status })
    const ordens = new Map(destino.map((x, i) => [x.id, (i + 1) * 100]))
    qc.setQueryData<Tarefa[]>(['tarefas'], old => old?.map(x => x.id === id ? { ...x, status, ordem: ordens.get(id)! } : ordens.has(x.id) ? { ...x, ordem: ordens.get(x.id)! } : x))
    const { error: e } = await supabase.from('tarefas').update({ status, ordem: ordens.get(id) }).eq('id', id)
    if (e) { setAviso(e.message); qc.invalidateQueries({ queryKey: ['tarefas'] }); return }
    await Promise.all(destino.filter(x => x.id !== id && x.ordem !== ordens.get(x.id)).map(x => supabase.from('tarefas').update({ ordem: ordens.get(x.id) }).eq('id', x.id)))
    if (status === 'concluida' && t.status !== 'concluida' && t.recorrente) {
      const prox = await gerarProxima(t)
      if (prox) setAviso('Tarefa concluída. A próxima ocorrência da série já está em A fazer.')
    }
    qc.invalidateQueries({ queryKey: ['tarefas'] }); qc.invalidateQueries({ queryKey: ['contagens-menu'] })
  }
  function fimArraste() { setArrastando(null); setAlvo(null); setSobre(null); bloquearClique.current = true; setTimeout(() => { bloquearClique.current = false }, 120) }

  if (isLoading) return <Carregando />
  if (error) return <Erro erro={error} />
  const abertas = lista.filter(t => t.status !== 'concluida')
  const atrasadas = abertas.filter(tarefaAtrasada).length
  const pico = Math.max(1, ...grupos.map(g => g.tarefas.length))

  const Cartao = ({ t, status }: { t: Tarefa; status: StatusTarefa | null }) => {
    const f = t.frente_id ? mFrentes.get(t.frente_id) : undefined
    const resp = responsaveisDe(t).map(id => mPerfis.get(id)).filter(Boolean) as { id: string; nome: string }[]
    const cl = t.tarefa_checklist ?? []
    const feitos = cl.filter(c => c.feito).length
    const est = estadoPrazo(t)
    const prio = PRIO[t.prioridade]
    return (
      <article draggable={!!status}
        onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.id); setArrastando(t.id) }}
        onDragOver={e => { if (!status) return; e.preventDefault(); e.stopPropagation(); if (arrastando === t.id) return; const r = e.currentTarget.getBoundingClientRect(); setSobre(status); setAlvo({ id: t.id, pos: e.clientY < r.top + r.height / 2 ? 'antes' : 'depois' }) }}
        onDrop={e => { if (!status) return; e.preventDefault(); e.stopPropagation(); const id = e.dataTransfer.getData('text/plain'); if (id) mover(id, status, t.id, alvo?.id === t.id ? alvo.pos : 'antes'); fimArraste() }}
        onDragEnd={fimArraste}
        onClick={() => { if (!bloquearClique.current) setAberta(t.id) }}
        onKeyDown={e => { if (e.key === 'Enter') setAberta(t.id) }} tabIndex={0} role="button" aria-label={`Abrir tarefa ${t.titulo}`}
        className={`relative flex cursor-pointer flex-col gap-2 overflow-hidden rounded-xl border bg-white p-3 pl-3.5 shadow-[0_1px_2px_rgba(28,27,24,0.05)] transition hover:border-[#CFCBC0] hover:shadow-[0_6px_16px_-8px_rgba(28,27,24,0.25)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-tinta
          ${arrastando === t.id ? 'opacity-40' : ''} ${t.prioridade === 'urgente' ? 'border-[#F3C4BE]' : 'border-linha'}
          ${alvo?.id === t.id ? (alvo.pos === 'antes' ? 'before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-ouro' : 'after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-ouro') : ''}`}>
        <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: f?.cor ?? '#D6D3CA' }} />
        <div className="flex flex-wrap items-center gap-1">
          {f && <span className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={{ color: f.cor, boxShadow: `inset 0 0 0 1px ${f.cor}55` }}>{f.nome}</span>}
          {prio && <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${prio.cls}`}>{prio.nome}</span>}
          {(t.tags ?? []).map(tg => <span key={tg} className="rounded-md bg-bandeja px-1.5 py-0.5 text-[11px] text-[#4A4943]">#{tg}</span>)}
          {t.recorrente && <span className="ml-auto text-cinza" title={resumoRecorrencia(t)}><Icone nome="repetir" tamanho={14} /></span>}
        </div>
        <b className={`text-[14px] leading-snug ${t.status === 'concluida' ? 'text-cinza line-through' : ''}`}>{t.titulo || 'Sem título'}</b>
        {cl.length > 0 && (
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-[11px] text-cinza"><span>Subtarefas</span><span className="num">{feitos}/{cl.length}</span></div>
            <span className="h-1 overflow-hidden rounded-full bg-[#EEECE6]"><span className="block h-full rounded-full bg-bom-texto" style={{ width: `${feitos / cl.length * 100}%` }} /></span>
          </div>
        )}
        <div className="flex items-center gap-2 text-[12px]">
          <span className={`flex items-center gap-1 ${COR_PRAZO[est]}`}><Icone nome={est === 'atrasada' ? 'alerta' : 'agenda'} tamanho={13} />{t.prazo ? dataCurta(t.prazo) : 'sem prazo'}</span>
          {!!t.tarefa_comentarios?.length && <span className="flex items-center gap-1 text-cinza"><Icone nome="reunioes" tamanho={13} />{t.tarefa_comentarios.length}</span>}
          <span className="ml-auto flex -space-x-1.5">{resp.length ? resp.slice(0, 3).map(p => <span key={p.id} className="rounded-full ring-2 ring-white"><Avatar id={p.id} nome={p.nome} tamanho={22} /></span>) : <span className="text-[11px] text-cinza">Sem responsável</span>}</span>
        </div>
      </article>
    )
  }

  const chip = (on: boolean) => `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] ring-1 transition ${on ? 'bg-tinta text-white ring-tinta' : 'bg-white ring-linha hover:ring-[#CFCBC0]'}`
  const seg = (on: boolean) => `h-8 rounded-lg px-3 text-[13px] ${on ? 'bg-white font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-cinza hover:text-tinta'}`

  return (
    <>
      <Cabecalho titulo="Tarefas"
        frase={`${abertas.length} abertas em ${frentes?.length ?? 0} frentes${atrasadas ? `, ${atrasadas} atrasada${atrasadas > 1 ? 's' : ''}` : ', nenhuma atrasada'}. Cada cartão mostra frente, responsáveis, prazo e subtarefas.`}
        acoes={<>
          <div role="group" aria-label="Forma de ver" className="flex rounded-xl bg-bandeja p-1">
            {([['quadro', 'Quadro'], ['lista', 'Lista'], ['timeline', 'Linha do tempo'], ['carga', 'Carga']] as [Visao, string][]).map(([v, n]) => <button key={v} aria-pressed={visao === v} className={seg(visao === v)} onClick={() => setVisao(v)}>{n}</button>)}
          </div>
          <button className={`btn-secundario ${mostrarFiltros ? 'border-tinta' : ''}`} aria-pressed={mostrarFiltros} onClick={() => setMostrarFiltros(v => !v)}><Icone nome="funil" tamanho={15} />Filtros</button>
          <button className="btn-primario" onClick={() => setNova('a_fazer')}><Icone nome="mais" tamanho={16} />Nova tarefa</button>
        </>} />

      {aviso && <p role="status" className="flex items-center gap-3 rounded-xl bg-alerta-fundo px-4 py-2.5 text-[14px] text-alerta-texto">{aviso}<button className="ml-auto" aria-label="Fechar aviso" onClick={() => setAviso('')}><Icone nome="fechar" tamanho={15} /></button></p>}

      {mostrarFiltros && (
        <div className="cartao flex flex-col gap-3 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[240px] flex-1 sm:max-w-sm">
              <Icone nome="busca" tamanho={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cinza" />
              <label htmlFor="busca-t" className="sr-only">Buscar tarefa</label>
              <input id="busca-t" className="campo h-9 pl-9" placeholder="Buscar por título, descrição ou item" value={busca} onChange={e => setBusca(e.target.value)} />
            </div>
            <label htmlFor="f-pessoa" className="sr-only">Responsável</label>
            <select id="f-pessoa" className={`${chip(!!pessoa)} pr-2`} value={pessoa} onChange={e => setPessoa(e.target.value)}>
              <option value="">Todos os responsáveis</option>{perfis?.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
            <button className={chip(soAtraso)} aria-pressed={soAtraso} onClick={() => definir('filtro', soAtraso ? null : 'atraso')}>Somente atrasadas</button>
            <button className={chip(semDono)} aria-pressed={semDono} onClick={() => setSemDono(v => !v)}>Sem responsável</button>
            <button className={chip(soRecorrentes)} aria-pressed={soRecorrentes} onClick={() => setSoRecorrentes(v => !v)}>Recorrentes</button>
            <button className={chip(soHoje)} aria-pressed={soHoje} onClick={() => setSoHoje(v => !v)}>Vencem hoje</button>
            {todasTags.length > 0 && <select aria-label="Filtrar por tag" className={`${chip(!!tag)} pr-2`} value={tag} onChange={e => setTag(e.target.value)}>
              <option value="">Todas as tags</option>{todasTags.map(x => <option key={x} value={x}>#{x}</option>)}</select>}
            <div className="ml-auto flex items-center gap-2">
              <span className="text-[13px] text-cinza">Agrupar por</span>
              <div role="group" aria-label="Agrupar por" className="flex rounded-xl bg-bandeja p-1">
                {([['status', 'Situação'], ['frente', 'Frente'], ['pessoa', 'Pessoa']] as [Agrupar, string][]).map(([v, n]) => <button key={v} aria-pressed={agrupar === v} className={seg(agrupar === v)} onClick={() => setAgrupar(v)}>{n}</button>)}
              </div>
            </div>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-0.5">
            <button className={chip(!frenteSel)} onClick={() => definir('frente', null)}>Todas as frentes <b className="font-semibold opacity-70">{lista.length}</b></button>
            {frentes?.map(f => (
              <button key={f.id} className={chip(frenteSel?.id === f.id)} onClick={() => definir('frente', frenteSel?.id === f.id ? null : f.slug)}>
                <span className="h-2 w-2 rounded-full" style={{ background: f.cor }} />{f.nome} <b className="font-semibold opacity-70">{lista.filter(t => t.frente_id === f.id).length}</b>
              </button>
            ))}
          </div>
        </div>
      )}

      {visao === 'quadro' && (
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-max items-start gap-3">
            {grupos.map(g => (
              <section key={g.id} className={`flex w-[290px] shrink-0 flex-col gap-2 rounded-2xl p-2.5 transition-colors ${sobre === g.status && g.status ? 'bg-[#F6EEDB]' : 'bg-bandeja'}`}
                onDragOver={e => { if (!g.status) return; e.preventDefault(); setSobre(g.status) }}
                onDragLeave={() => setSobre(s => (s === g.status ? null : s))}
                onDrop={e => { if (!g.status) return; e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) mover(id, g.status, alvo?.id, alvo?.pos); fimArraste() }}>
                <div className="flex items-center gap-2 px-1 pt-1">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.cor }} />
                  <h2 className="flex-1 truncate text-[14px] font-bold">{g.nome}</h2>
                  <span className="num rounded-md bg-white px-1.5 text-[12px] font-semibold text-cinza">{g.tarefas.length}</span>
                  {g.status && <button aria-label={`Adicionar tarefa em ${g.nome}`} className="grid h-7 w-7 place-items-center rounded-lg text-cinza hover:bg-white hover:text-tinta" onClick={() => setNova(g.status)}><Icone nome="mais" tamanho={15} /></button>}
                </div>
                <div className="flex flex-col gap-1 px-1">
                  <div className="flex justify-between text-[11px] text-cinza"><span>Carga da coluna</span><span className="num">{g.tarefas.length} de {filtradas.length}</span></div>
                  <span className="h-1 overflow-hidden rounded-full bg-[#E4E1D8]"><span className="block h-full rounded-full transition-[width]" style={{ width: `${g.tarefas.length / pico * 100}%`, background: g.cor }} /></span>
                </div>
                <div className="flex min-h-[60px] flex-col gap-2">
                  {g.tarefas.map(t => <Cartao key={t.id} t={t} status={g.status} />)}
                  {!g.tarefas.length && <p className="py-4 text-center text-[13px] text-cinza">Nada por aqui.</p>}
                </div>
                {g.status && <button className="h-8 rounded-lg px-1 text-left text-[13px] text-cinza hover:bg-white hover:text-tinta" onClick={() => setNova(g.status)}>+ Adicionar tarefa</button>}
              </section>
            ))}
          </div>
        </div>
      )}

      {visao === 'lista' && (
        <div className="cartao overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse">
            <thead><tr className="text-left text-[13px] text-cinza"><th className="px-4 py-3 font-medium">Tarefa</th><th className="px-2 font-medium">Frente</th><th className="px-2 font-medium">Responsáveis</th><th className="px-2 font-medium">Situação</th><th className="px-2 font-medium">Subtarefas</th><th className="px-4 font-medium">Prazo</th></tr></thead>
            <tbody>{filtradas.map(t => {
              const f = t.frente_id ? mFrentes.get(t.frente_id) : undefined
              const cl = t.tarefa_checklist ?? []
              return (
                <tr key={t.id} className="cursor-pointer border-t border-[#F0EEE9] hover:bg-[#FBFAF7]" onClick={() => setAberta(t.id)}>
                  <td className="px-4 py-2.5"><div className="flex items-center gap-2"><b className={t.status === 'concluida' ? 'text-cinza line-through' : ''}>{t.titulo}</b>{PRIO[t.prioridade] && <span className={`rounded-md px-1.5 text-[11px] font-semibold ${PRIO[t.prioridade]!.cls}`}>{PRIO[t.prioridade]!.nome}</span>}{t.recorrente && <Icone nome="repetir" tamanho={13} className="text-cinza" />}</div></td>
                  <td className="px-2">{f ? <span className="flex items-center gap-1.5 text-[13px]"><span className="h-2 w-2 rounded-full" style={{ background: f.cor }} />{f.nome}</span> : <span className="text-cinza">-</span>}</td>
                  <td className="px-2 text-[13px]">{responsaveisDe(t).map(id => mPerfis.get(id)?.nome).filter(Boolean).join(', ') || <span className="text-cinza">Sem responsável</span>}</td>
                  <td className="px-2"><span className="flex items-center gap-1.5 text-[13px]"><span className="h-2 w-2 rounded-full" style={{ background: COR_STATUS[t.status] }} />{STATUS.find(s => s.id === t.status)?.nome}</span></td>
                  <td className="num px-2 text-[13px] text-cinza">{cl.length ? `${cl.filter(c => c.feito).length}/${cl.length}` : '-'}</td>
                  <td className={`num px-4 text-[13px] ${COR_PRAZO[estadoPrazo(t)]}`}>{t.prazo ? dataCurta(t.prazo) : 'sem prazo'}</td>
                </tr>
              )
            })}</tbody>
          </table>
          {!filtradas.length && <p className="p-6 text-center text-[13px] text-cinza">Nenhuma tarefa com esses filtros.</p>}
        </div>
      )}

      {visao === 'timeline' && <LinhaDoTempo tarefas={filtradas} cor={id => (id && mFrentes.get(id)?.cor) || '#B8B5AC'} abrir={setAberta} />}

      {visao === 'carga' && (
        <div className="cartao flex flex-col gap-3 p-5">
          {(() => {
            const ab = filtradas.filter(t => t.status !== 'concluida')
            const linhas = [...(perfis ?? []).map(p => ({ id: p.id, nome: p.nome, l: ab.filter(t => responsaveisDe(t).includes(p.id)) })), { id: 'sem', nome: 'Sem responsável', l: ab.filter(t => !responsaveisDe(t).length) }].filter(x => x.l.length)
            const max = Math.max(1, ...linhas.map(x => x.l.length))
            if (!linhas.length) return <p className="text-center text-[13px] text-cinza">Nenhuma tarefa aberta com esses filtros.</p>
            return linhas.map(x => (
              <div key={x.id} className="grid grid-cols-[160px_1fr_40px] items-center gap-3">
                <span className="flex items-center gap-2 truncate text-[14px]">{x.id !== 'sem' && <Avatar id={x.id} nome={x.nome} tamanho={24} />}{x.nome}</span>
                <div className="flex h-7 gap-0.5 overflow-hidden rounded-lg" style={{ width: `${x.l.length / max * 100}%` }}>
                  {x.l.map(t => <button key={t.id} title={t.titulo} aria-label={t.titulo} onClick={() => setAberta(t.id)} className="h-full flex-1 transition hover:brightness-90" style={{ background: (t.frente_id && mFrentes.get(t.frente_id)?.cor) || '#B8B5AC', outline: tarefaAtrasada(t) ? '2px solid #C8402F' : undefined, outlineOffset: -2 }} />)}
                </div>
                <span className="num text-right text-[14px] font-semibold">{x.l.length}</span>
              </div>
            ))
          })()}
          <p className="text-[12px] text-cinza">Cada bloco é uma tarefa aberta, na cor da frente. Contorno vermelho indica atraso.</p>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <Alerta titulo="Risco de atraso" tom="#C8402F"
          texto={alertas.semDonoComPrazo.length ? `${alertas.semDonoComPrazo.length} ${alertas.semDonoComPrazo.length === 1 ? 'tarefa tem prazo e ainda não tem' : 'tarefas têm prazo e ainda não têm'} responsável.` : 'Todas as tarefas com prazo já têm responsável.'}
          acao="Atribuir agora" ativo={!!alertas.semDonoComPrazo.length} clicar={() => { setSemDono(true); setPessoa(''); setVisao('quadro') }} />
        <Alerta titulo="Redistribuição sugerida" tom="#3B6EA8"
          texto={alertas.mais && alertas.menos && alertas.mais.n - alertas.menos.n >= 3 ? `${alertas.mais.p.nome} está com ${alertas.mais.n} tarefas abertas e ${alertas.menos.p.nome} com ${alertas.menos.n}. Redistribuir equilibra a semana.` : 'A carga entre os responsáveis está equilibrada.'}
          acao="Ver carga" ativo={!!alertas.mais} clicar={() => { setVisao('carga'); setPessoa('') }} />
        <Alerta titulo="Frentes sem movimento" tom="#B7791F"
          texto={alertas.paradas.length ? `${alertas.paradas.map(x => x.f.nome).join(' e ')} sem movimentação há ${alertas.paradas[0].dias} dias.` : 'Todas as frentes tiveram movimentação na última semana.'}
          acao="Revisar frente" ativo={!!alertas.paradas.length} clicar={() => alertas.paradas[0] && definir('frente', alertas.paradas[0].f.slug)} />
      </div>
      <p className="text-center text-[12px] text-cinza">{abertas.length} tarefas abertas de {lista.length} no quadro. Concluídas há mais de 30 dias saem do quadro automaticamente.</p>

      {(aberta || nova) && <TarefaPainel id={aberta} novaStatus={nova} frentePadrao={frenteSel?.id ?? null} responsavelPadrao={pessoa || null}
        aoFechar={() => { setAberta(null); setNova(null) }} aoCriar={id => { setNova(null); setAberta(id) }} />}
    </>
  )
}

function Alerta({ titulo, texto, acao, ativo, clicar, tom }: { titulo: string; texto: string; acao: string; ativo: boolean; clicar: () => void; tom: string }) {
  return (
    <article className="cartao flex flex-col gap-2 p-4" style={{ boxShadow: `inset 3px 0 0 ${tom}` }}>
      <h3 className="flex items-center gap-2 text-[14px] font-bold"><span className="h-2 w-2 rounded-full" style={{ background: tom }} />{titulo}</h3>
      <p className="flex-1 text-[13px] text-[#4A4943]">{texto}</p>
      <button className="btn-secundario h-8 self-start text-[13px]" disabled={!ativo} onClick={clicar}>{acao}</button>
    </article>
  )
}

function LinhaDoTempo({ tarefas, cor, abrir }: { tarefas: Tarefa[]; cor: (id: string | null) => string; abrir: (id: string) => void }) {
  const com = tarefas.filter(t => t.prazo)
  if (!com.length) return <div className="cartao p-6 text-center text-[13px] text-cinza">Nenhuma tarefa com prazo definido.</div>
  const DIA = 864e5
  const ms = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00`).getTime()
  const linhas = com.map(t => { const ini = Math.min(ms(t.criado_em), ms(t.prazo!)); return { t, ini, fim: ms(t.prazo!) } }).sort((a, b) => a.ini - b.ini || a.fim - b.fim)
  const fimJ = Math.max(...linhas.map(l => l.fim), ms(hojeISO()))
  let iniJ = Math.min(...linhas.map(l => l.ini))
  if (fimJ - iniJ > 180 * DIA) iniJ = fimJ - 180 * DIA
  const total = fimJ - iniJ + DIA
  const pct = (v: number) => (Math.min(Math.max(v, iniJ), fimJ + DIA) - iniJ) / total * 100
  const meses: { x: number; n: string }[] = []
  const c = new Date(iniJ); c.setDate(1); c.setMonth(c.getMonth() + 1)
  meses.push({ x: 0, n: new Date(iniJ).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') })
  while (c.getTime() <= fimJ) { meses.push({ x: pct(c.getTime()), n: c.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') }); c.setMonth(c.getMonth() + 1) }
  const xHoje = pct(ms(hojeISO()))
  const corEstado = { atrasada: '#C8402F', hoje: '#B7791F', perto: '#B7791F', feita: '#2F8A55', ok: '', sem: '' }
  return (
    <div className="cartao overflow-x-auto p-4">
      <div className="min-w-[760px]">
        <div className="grid grid-cols-[220px_1fr] border-b border-linha pb-2 text-[12px] text-cinza">
          <span>Tarefa</span>
          <div className="relative h-4">{meses.map(m => <span key={m.x} className="absolute capitalize" style={{ left: `${m.x}%` }}>{m.n}</span>)}</div>
        </div>
        <div className="relative">
          <span aria-hidden className="absolute bottom-0 top-0 w-px bg-ruim" style={{ left: `calc(220px + (100% - 220px) * ${xHoje / 100})` }} />
          {linhas.map(({ t, ini, fim }) => {
            const esq = pct(ini), larg = Math.max(1.2, pct(fim + DIA) - esq)
            const est = estadoPrazo(t)
            return (
              <button key={t.id} onClick={() => abrir(t.id)} className="grid w-full grid-cols-[220px_1fr] items-center border-b border-[#F4F2ED] py-1.5 text-left hover:bg-[#FBFAF7]">
                <span className="truncate pr-3 text-[13px]" title={t.titulo}>{t.titulo}</span>
                <span className="relative h-5">
                  <span className="absolute top-0.5 h-4 rounded-md" style={{ left: `${esq}%`, width: `${larg}%`, background: cor(t.frente_id), opacity: t.status === 'concluida' ? 0.45 : 1, boxShadow: corEstado[est] ? `inset 0 0 0 2px ${corEstado[est]}` : undefined }} />
                </span>
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap gap-4 pt-3 text-[12px] text-cinza">
          <span>A barra vai da criação ao prazo, na cor da frente.</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded" style={{ boxShadow: 'inset 0 0 0 2px #B7791F' }} />vence logo</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded" style={{ boxShadow: 'inset 0 0 0 2px #C8402F' }} />atrasada</span>
          <span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-[#B8B5AC] opacity-45" />concluída</span>
          <span className="flex items-center gap-1"><span className="h-3 w-px bg-ruim" />hoje</span>
        </div>
      </div>
    </div>
  )
}
