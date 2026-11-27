import { useEffect, useState, type KeyboardEvent as KE } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useFrentes, usePerfis, mapaPor } from '@/lib/dados'
import type { Comentario, ItemChecklist, StatusTarefa, Tarefa } from '@/lib/tipos'
import { STATUS, dataCurta } from '@/lib/util'
import { gerarProxima, resumoRecorrencia } from '@/lib/tarefas'
import { Avatar } from './ui'
import Icone from './Icone'

type Hist = { id: string; campo: string; de: string | null; para: string | null; autor_id: string | null; criado_em: string }
const NOME_CAMPO: Record<string, string> = { status: 'Situação', responsavel: 'Responsável', prazo: 'Prazo', prioridade: 'Prioridade', frente: 'Frente', titulo: 'Título' }
const NOME_STATUS = Object.fromEntries(STATUS.map(s => [s.id, s.nome])) as Record<string, string>
const NOME_PRIO: Record<string, string> = { baixa: 'Baixa', media: 'Normal', alta: 'Alta', urgente: 'Urgente' }
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const fmt = (campo: string, v: string | null) => !v ? 'vazio' : campo === 'status' ? NOME_STATUS[v] ?? v : campo === 'prioridade' ? NOME_PRIO[v] ?? v : campo === 'prazo' ? dataCurta(v) : v

const VAZIA = (status: StatusTarefa, frente: string | null, resp: string | null): Partial<Tarefa> => ({
  titulo: '', descricao: null, status, frente_id: frente, responsavel_id: resp, prazo: null, prioridade: 'media', corresponsaveis: [], tags: [], mentorado_id: null,
  recorrente: false, recorrencia_freq: null, recorrencia_intervalo: 1, recorrencia_dias: null, recorrencia_dia_mes: null, recorrencia_fim: null, recorrencia_max: null,
})

export default function TarefaPainel({ id, novaStatus, frentePadrao = null, responsavelPadrao = null, aoFechar, aoCriar }: {
  id: string | null; novaStatus?: StatusTarefa | null; frentePadrao?: string | null; responsavelPadrao?: string | null; aoFechar: () => void; aoCriar?: (id: string) => void
}) {
  const qc = useQueryClient()
  const { data: frentes } = useFrentes()
  const { data: perfis } = usePerfis()
  const mPerfis = mapaPor(perfis)
  const nova = !id
  const { data: mentorados } = useQuery({ queryKey: ['mentorados-lista'], queryFn: async () => (await supabase.from('mentorados').select('id,nome').eq('status', 'ativo').order('nome')).data as { id: string; nome: string }[] })
  const { data: t } = useQuery({ queryKey: ['tarefa', id], enabled: !!id, queryFn: async () => (await supabase.from('tarefas').select('*').eq('id', id!).single()).data as Tarefa })
  const { data: itens } = useQuery({ queryKey: ['checklist', id], enabled: !!id, queryFn: async () => (await supabase.from('tarefa_checklist').select('*').eq('tarefa_id', id!).order('ordem')).data as ItemChecklist[] })
  const { data: comentarios } = useQuery({ queryKey: ['comentarios', id], enabled: !!id, queryFn: async () => (await supabase.from('tarefa_comentarios').select('*').eq('tarefa_id', id!).order('criado_em')).data as Comentario[] })
  const { data: hist } = useQuery({ queryKey: ['historico', id], enabled: !!id, queryFn: async () => (await supabase.from('tarefa_historico').select('*').eq('tarefa_id', id!).order('criado_em', { ascending: false })).data as Hist[] })
  const { data: reuniao } = useQuery({ queryKey: ['reuniao-origem', t?.origem_id], enabled: t?.origem_tipo === 'reuniao' && !!t?.origem_id,
    queryFn: async () => (await supabase.from('reunioes').select('id,titulo,data').eq('id', t!.origem_id!).maybeSingle()).data as { id: string; titulo: string; data: string } | null })

  const [r, setR] = useState<Partial<Tarefa>>(() => VAZIA(novaStatus ?? 'a_fazer', frentePadrao, responsavelPadrao))
  useEffect(() => { if (t) setR(t) }, [t])
  const [novoItem, setNovoItem] = useState('')
  const [novoComentario, setNovoComentario] = useState('')
  const [novaTag, setNovaTag] = useState('')
  const [aba, setAba] = useState<'comentarios' | 'historico'>('comentarios')
  const [erro, setErro] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [salvando, setSalvando] = useState(false)
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') aoFechar() }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc) }, [aoFechar])

  const atualizar = () => {
    for (const k of [['tarefas'], ['tarefa', id], ['checklist', id], ['comentarios', id], ['historico', id], ['contagens-menu']]) qc.invalidateQueries({ queryKey: k })
  }
  async function salvar(campos: Partial<Tarefa>) {
    setR(x => ({ ...x, ...campos }))
    if (nova) return
    const { error } = await supabase.from('tarefas').update(campos).eq('id', id!)
    if (error) setErro(error.message); else { setErro(''); atualizar() }
  }
  async function mudarStatus(status: StatusTarefa) {
    if (status === 'concluida' && r.status !== 'concluida') {
      const faltam = (itens ?? []).filter(i => !i.feito).length
      if (faltam) { setErro(`Faltam ${faltam} ${faltam === 1 ? 'item' : 'itens'} no checklist. Marque todos antes de concluir.`); return }
    }
    await salvar({ status })
    if (!nova && status === 'concluida' && t?.status !== 'concluida' && t?.recorrente) await gerarProxima({ ...t, ...r, status } as Tarefa)
  }
  async function criar() {
    if (!r.titulo?.trim()) { setErro('Dê um título para a tarefa.'); return }
    setSalvando(true)
    const { data, error } = await supabase.from('tarefas').insert({ ...r, titulo: r.titulo.trim(), ordem: Date.now() }).select('id').single()
    setSalvando(false)
    if (error || !data) { setErro(error?.message ?? 'Não foi possível criar.'); return }
    qc.invalidateQueries({ queryKey: ['tarefas'] }); aoCriar?.(data.id)
  }
  async function addItem() {
    if (!novoItem.trim() || nova) return
    await supabase.from('tarefa_checklist').insert({ tarefa_id: id, texto: novoItem.trim(), ordem: (itens?.length ?? 0) + 1 })
    setNovoItem(''); atualizar()
  }
  async function comentar() {
    if (!novoComentario.trim() || nova) return
    await supabase.from('tarefa_comentarios').insert({ tarefa_id: id, texto: novoComentario.trim() })
    setNovoComentario(''); atualizar()
  }
  async function excluir() { await supabase.from('tarefas').delete().eq('id', id!); atualizar(); aoFechar() }
  function addTag(e?: KE) {
    if (e && e.key !== 'Enter' && e.key !== ',') return
    e?.preventDefault()
    const v = novaTag.trim().replace(/^#/, '').toLowerCase().replace(/\s+/g, '-')
    if (v && !(r.tags ?? []).includes(v)) salvar({ tags: [...(r.tags ?? []), v] })
    setNovaTag('')
  }
  const corresp = r.corresponsaveis ?? []
  const feitos = (itens ?? []).filter(i => i.feito).length

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={nova ? 'Nova tarefa' : 'Tarefa'}>
      <button aria-label="Fechar" className="absolute inset-0 bg-[#1C1B18]/30" onClick={aoFechar} />
      <div className="relative flex h-full w-full max-w-[640px] flex-col bg-chao shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.5)] [animation:entrar-lado_.22s_ease-out]">
        {!nova && !t ? <span className="p-6 text-cinza">Carregando...</span> : <>
          <header className="flex flex-col gap-3 border-b border-linha bg-white px-6 pb-4 pt-5">
            <div className="flex items-start gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-[12px] text-cinza">{nova ? 'Nova tarefa' : `Criada em ${dataCurta(t!.criado_em)}${t!.criado_por && mPerfis.get(t!.criado_por) ? ` por ${mPerfis.get(t!.criado_por)!.nome}` : ''}`}</span>
                <label htmlFor="t-titulo" className="sr-only">Título</label>
                <textarea id="t-titulo" rows={1} autoFocus={nova} placeholder="O que precisa ser feito"
                  className="-ml-1 resize-none rounded-md border border-transparent px-1 text-[20px] font-bold leading-snug outline-none [field-sizing:content] hover:border-linha focus:border-tinta"
                  value={r.titulo ?? ''} onChange={e => setR(x => ({ ...x, titulo: e.target.value }))}
                  onBlur={() => !nova && r.titulo?.trim() && r.titulo !== t?.titulo && salvar({ titulo: r.titulo.trim() })} />
              </div>
              <button className="grid h-9 w-9 place-items-center rounded-lg text-cinza hover:bg-bandeja hover:text-tinta" onClick={aoFechar} aria-label="Fechar"><Icone nome="fechar" /></button>
            </div>
            <div role="radiogroup" aria-label="Situação" className="flex gap-1 overflow-x-auto">
              {STATUS.map(s => (
                <button key={s.id} role="radio" aria-checked={r.status === s.id} onClick={() => mudarStatus(s.id)}
                  className={`h-8 shrink-0 rounded-lg px-2.5 text-[12px] font-semibold transition ${r.status === s.id ? 'bg-tinta text-white' : 'bg-bandeja text-cinza hover:text-tinta'}`}>{s.nome}</button>
              ))}
            </div>
          </header>

          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
            {erro && <p className="rounded-lg bg-ruim-fundo px-3 py-2 text-[13px] text-ruim-texto">{erro}</p>}

            <Bloco titulo="Detalhes">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Frente"><select id="t-frente" className="campo" value={r.frente_id ?? ''} onChange={e => salvar({ frente_id: e.target.value || null })}>
                  <option value="">Sem frente</option>{frentes?.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></Campo>
                <Campo rotulo="Prazo"><input id="t-prazo" type="date" className="campo" value={r.prazo ?? ''} onChange={e => salvar({ prazo: e.target.value || null })} /></Campo>
                <Campo rotulo="Responsável principal"><select id="t-resp" className="campo" value={r.responsavel_id ?? ''} onChange={e => salvar({ responsavel_id: e.target.value || null, corresponsaveis: corresp.filter(c => c !== e.target.value) })}>
                  <option value="">Ninguém</option>{perfis?.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></Campo>
                <Campo rotulo="Prioridade">
                  <div className="flex gap-1">{(['baixa', 'media', 'alta', 'urgente'] as const).map(p => (
                    <button key={p} aria-pressed={r.prioridade === p} onClick={() => salvar({ prioridade: p })}
                      className={`h-10 flex-1 rounded-lg text-[12px] font-semibold ring-1 ${r.prioridade === p ? (p === 'urgente' ? 'bg-ruim text-white ring-ruim' : p === 'alta' ? 'bg-ruim-fundo text-ruim-texto ring-[#F3C4BE]' : 'bg-tinta text-white ring-tinta') : 'text-cinza ring-linha hover:text-tinta'}`}>{NOME_PRIO[p]}</button>
                  ))}</div></Campo>
                <Campo rotulo="Mentorado ligado"><select id="t-ment" className="campo" value={r.mentorado_id ?? ''} onChange={e => salvar({ mentorado_id: e.target.value || null })}>
                  <option value="">Nenhum</option>{mentorados?.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}</select></Campo>
                {!nova && t?.origem_tipo === 'reuniao' && <Campo rotulo="Origem">
                  <Link to="/reunioes" className="flex h-10 items-center gap-2 truncate rounded-lg bg-bandeja px-3 text-[13px] font-semibold text-ouro-escuro"><Icone nome="reunioes" tamanho={15} />{reuniao ? `${reuniao.titulo}, ${dataCurta(reuniao.data)}` : 'Reunião'}</Link></Campo>}
              </div>
              <Campo rotulo="Corresponsáveis">
                <div className="flex flex-wrap gap-1.5">{perfis?.filter(p => p.id !== r.responsavel_id).map(p => {
                  const on = corresp.includes(p.id)
                  return <button key={p.id} aria-pressed={on} onClick={() => salvar({ corresponsaveis: on ? corresp.filter(c => c !== p.id) : [...corresp, p.id] })}
                    className={`flex h-8 items-center gap-1.5 rounded-full pl-1 pr-3 text-[13px] ring-1 ${on ? 'bg-[#F6EEDB] ring-[#E2CD9B]' : 'bg-white text-cinza ring-linha hover:text-tinta'}`}><Avatar id={p.id} nome={p.nome} tamanho={22} />{p.nome.split(' ')[0]}</button>
                })}</div></Campo>
              <Campo rotulo="Tags">
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAFAF8] p-1.5 focus-within:border-tinta">
                  {(r.tags ?? []).map(tg => <span key={tg} className="flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[12px] ring-1 ring-linha">#{tg}<button aria-label={`Remover ${tg}`} onClick={() => salvar({ tags: (r.tags ?? []).filter(x => x !== tg) })} className="text-cinza hover:text-ruim-texto"><Icone nome="fechar" tamanho={11} /></button></span>)}
                  <input id="t-tag" className="min-w-[120px] flex-1 bg-transparent px-1 text-[13px] outline-none" placeholder="Nova tag e Enter" value={novaTag} onChange={e => setNovaTag(e.target.value)} onKeyDown={addTag} onBlur={() => novaTag && addTag()} />
                </div></Campo>
              <Campo rotulo="Descrição">
                <textarea id="t-desc" rows={4} className="rounded-lg border border-[#DCDAD3] bg-[#FAFAF8] p-3 text-[14px] outline-none focus:border-tinta" placeholder="Contexto, links e o que conta como pronto"
                  value={r.descricao ?? ''} onChange={e => setR(x => ({ ...x, descricao: e.target.value }))} onBlur={() => !nova && r.descricao !== t?.descricao && salvar({ descricao: r.descricao || null })} /></Campo>
            </Bloco>

            <Bloco titulo="Repetição" direita={
              <button role="switch" aria-checked={!!r.recorrente} aria-label="Tarefa recorrente" onClick={() => salvar(r.recorrente ? { recorrente: false } : { recorrente: true, recorrencia_freq: r.recorrencia_freq ?? 'semanal', recorrencia_intervalo: r.recorrencia_intervalo || 1 })}
                className={`relative h-6 w-11 rounded-full transition-colors ${r.recorrente ? 'bg-bom-texto' : 'bg-[#D6D3CA]'}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${r.recorrente ? 'left-[22px]' : 'left-0.5'}`} /></button>}>
              {r.recorrente ? <>
                <p className="text-[13px] text-ouro-escuro">{resumoRecorrencia(r as Tarefa)}. Ao concluir, a próxima ocorrência é criada em A fazer.</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo rotulo="Repetir"><select id="t-freq" className="campo" value={r.recorrencia_freq ?? 'semanal'} onChange={e => salvar({ recorrencia_freq: e.target.value as Tarefa['recorrencia_freq'] })}>
                    <option value="diaria">Diariamente</option><option value="semanal">Semanalmente</option><option value="mensal">Mensalmente</option></select></Campo>
                  <Campo rotulo="A cada"><input id="t-int" type="number" min={1} className="campo" value={r.recorrencia_intervalo ?? 1} onChange={e => salvar({ recorrencia_intervalo: Math.max(1, Number(e.target.value) || 1) })} /></Campo>
                </div>
                {r.recorrencia_freq === 'semanal' && <Campo rotulo="Dias da semana"><div className="flex gap-1">{DIAS.map((d, i) => {
                  const on = (r.recorrencia_dias ?? []).includes(i)
                  return <button key={d} aria-pressed={on} onClick={() => salvar({ recorrencia_dias: on ? (r.recorrencia_dias ?? []).filter(x => x !== i) : [...(r.recorrencia_dias ?? []), i].sort() })}
                    className={`h-9 flex-1 rounded-lg text-[12px] font-semibold ring-1 ${on ? 'bg-tinta text-white ring-tinta' : 'text-cinza ring-linha'}`}>{d}</button>
                })}</div></Campo>}
                {r.recorrencia_freq === 'mensal' && <Campo rotulo="Dia do mês"><input id="t-dia" type="number" min={1} max={31} className="campo" value={r.recorrencia_dia_mes ?? ''} placeholder="Mesmo dia do prazo" onChange={e => salvar({ recorrencia_dia_mes: e.target.value ? Math.min(31, Math.max(1, Number(e.target.value))) : null })} /></Campo>}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo rotulo="Repetir até"><input id="t-fim" type="date" className="campo" value={r.recorrencia_fim ?? ''} onChange={e => salvar({ recorrencia_fim: e.target.value || null })} /></Campo>
                  <Campo rotulo="Nº de repetições"><input id="t-max" type="number" min={1} className="campo" placeholder="Sem limite" value={r.recorrencia_max ?? ''} onChange={e => salvar({ recorrencia_max: e.target.value ? Math.max(1, Number(e.target.value)) : null })} /></Campo>
                </div>
              </> : <p className="text-[13px] text-cinza">Ligue para tarefas que se repetem, como relatórios semanais ou fechamentos do mês.</p>}
            </Bloco>

            {nova ? (
              <div className="flex gap-2"><button className="btn-primario" disabled={salvando} onClick={criar}>{salvando ? 'Criando...' : 'Criar tarefa'}</button><button className="btn-secundario" onClick={aoFechar}>Cancelar</button>
                <span className="self-center text-[12px] text-cinza">Checklist e comentários ficam disponíveis depois de criar.</span></div>
            ) : <>
              <Bloco titulo="Checklist" direita={itens?.length ? <span className="num text-[13px] text-cinza">{feitos}/{itens.length}</span> : undefined}>
                {!!itens?.length && <span className="h-1.5 overflow-hidden rounded-full bg-[#EEECE6]"><span className="block h-full rounded-full bg-bom-texto transition-[width]" style={{ width: `${feitos / itens.length * 100}%` }} /></span>}
                {itens?.map(i => (
                  <div key={i.id} className="group flex items-center gap-2.5 border-t border-[#F0EEE9] py-2 first-of-type:border-t-0">
                    <input type="checkbox" id={`ck-${i.id}`} checked={i.feito} onChange={async () => { await supabase.from('tarefa_checklist').update({ feito: !i.feito }).eq('id', i.id); atualizar() }} className="h-4 w-4 accent-[#2F8A55]" />
                    <label htmlFor={`ck-${i.id}`} className={`flex-1 text-[14px] ${i.feito ? 'text-cinza line-through' : ''}`}>{i.texto}</label>
                    <button aria-label="Remover item" onClick={async () => { await supabase.from('tarefa_checklist').delete().eq('id', i.id); atualizar() }} className="text-cinza opacity-0 hover:text-ruim-texto focus:opacity-100 group-hover:opacity-100"><Icone nome="fechar" tamanho={14} /></button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <label htmlFor="novo-item" className="sr-only">Novo item</label>
                  <input id="novo-item" className="campo" placeholder="Adicionar item e Enter" value={novoItem} onChange={e => setNovoItem(e.target.value)} onKeyDown={e => e.key === 'Enter' && addItem()} />
                  <button className="btn-secundario" onClick={addItem}>Adicionar</button>
                </div>
                {!!itens?.length && feitos < itens.length && <p className="text-[12px] text-cinza">A tarefa só pode ser concluída com todos os itens marcados.</p>}
              </Bloco>

              <section className="flex flex-col gap-3 rounded-xl bg-white p-4 ring-1 ring-linha">
                <div role="tablist" className="flex gap-4 border-b border-linha">
                  {([['comentarios', `Comentários${comentarios?.length ? ` (${comentarios.length})` : ''}`], ['historico', 'Histórico']] as const).map(([k, n]) => (
                    <button key={k} role="tab" aria-selected={aba === k} onClick={() => setAba(k)} className={`-mb-px border-b-2 pb-2 text-[14px] font-semibold ${aba === k ? 'border-tinta' : 'border-transparent text-cinza'}`}>{n}</button>
                  ))}
                </div>
                {aba === 'comentarios' ? <>
                  {comentarios?.map(c => {
                    const a = c.autor_id ? mPerfis.get(c.autor_id) : undefined
                    return (
                      <div key={c.id} className="flex gap-2.5">
                        {a ? <Avatar id={a.id} nome={a.nome} tamanho={28} /> : <span className="h-7 w-7 rounded-full bg-bandeja" />}
                        <div className="flex flex-col"><span className="text-[12px] text-cinza">{a?.nome ?? 'Alguém'}, {new Date(c.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span><span className="whitespace-pre-wrap text-[14px]">{c.texto}</span></div>
                      </div>
                    )
                  })}
                  <label htmlFor="novo-com" className="sr-only">Novo comentário</label>
                  <textarea id="novo-com" rows={2} className="rounded-lg border border-[#DCDAD3] bg-[#FAFAF8] p-3 text-[14px] outline-none focus:border-tinta" placeholder="Escreva um comentário"
                    value={novoComentario} onChange={e => setNovoComentario(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) comentar() }} />
                  <button className="btn-secundario self-start" disabled={!novoComentario.trim()} onClick={comentar}>Comentar</button>
                </> : (
                  <ol className="flex flex-col border-l-2 border-linha pl-4">
                    {hist?.map(h => (
                      <li key={h.id} className="relative pb-3">
                        <span aria-hidden className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#CFCBC0] ring-2 ring-white" />
                        <span className="text-[12px] text-cinza">{new Date(h.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{h.autor_id && mPerfis.get(h.autor_id) ? `, ${mPerfis.get(h.autor_id)!.nome}` : ''}</span>
                        <p className="text-[14px]">{NOME_CAMPO[h.campo] ?? h.campo}: <span className="text-cinza">{fmt(h.campo, h.de)}</span> para <b>{fmt(h.campo, h.para)}</b></p>
                      </li>
                    ))}
                    <li className="relative"><span aria-hidden className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-ouro ring-2 ring-white" />
                      <span className="text-[12px] text-cinza">{new Date(t!.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span><p className="text-[14px]">Tarefa criada{t!.origem_tipo === 'reuniao' ? ' a partir de uma reunião' : ''}</p></li>
                  </ol>
                )}
              </section>

              <div className="border-t border-linha pt-3">
                {confirmar ? (
                  <div className="flex flex-wrap items-center gap-2"><span className="text-[14px]">Excluir esta tarefa com checklist e comentários?</span>
                    <button className="btn h-9 bg-ruim px-3 text-white" onClick={excluir}>Excluir</button>
                    <button className="btn-secundario h-9 px-3" onClick={() => setConfirmar(false)}>Cancelar</button></div>
                ) : <button className="text-[13px] text-cinza hover:text-ruim-texto" onClick={() => setConfirmar(true)}>Excluir tarefa</button>}
              </div>
            </>}
          </div>
        </>}
      </div>
    </div>
  )
}

function Bloco({ titulo, direita, children }: { titulo: string; direita?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl bg-white p-4 ring-1 ring-linha">
      <div className="flex items-center justify-between gap-2"><h3 className="text-[15px] font-bold">{titulo}</h3>{direita}</div>
      {children}
    </section>
  )
}
function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return <div className="flex flex-col gap-1"><span className="rotulo">{rotulo}</span>{children}</div>
}
