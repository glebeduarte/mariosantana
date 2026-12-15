import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import type { EtapaLead, Funil, Lead } from '@/lib/tipos'
import { ETAPAS_LEAD, dataCurta, dinheiro } from '@/lib/util'
import { usePerfis, mapaPor } from '@/lib/dados'
import { Avatar, Cabecalho, Carregando, Erro } from '@/components/ui'
import Icone from '@/components/Icone'

type Atividade = { id: string; lead_id: string; tipo: string; texto: string; autor_id: string | null; criado_em: string }
type Diag = { id: string; lead_id: string | null; email: string | null }

const TEMP = {
  quente: { nome: 'Quente', cor: '#C8402F', fundo: '#FDE7E5' },
  morno: { nome: 'Morno', cor: '#B7791F', fundo: '#FDF1D6' },
  frio: { nome: 'Frio', cor: '#3B6EA8', fundo: '#E3ECF8' },
} as const
const COR_ETAPA: Record<EtapaLead, string> = { novo: '#8A877F', diagnostico: '#3B6EA8', call: '#B7791F', proposta: '#9A7A30', fechado: '#2F8A55', perdido: '#C8402F' }
const TIPO_ATIV: Record<string, string> = { nota: 'Nota', ligacao: 'Ligação', whatsapp: 'WhatsApp', email: 'E-mail', reuniao: 'Reunião', etapa: 'Etapa', sistema: 'Sistema' }

const diasDesde = (d: string) => Math.floor((Date.now() - new Date(d).getTime()) / 864e5)
const soDigitos = (t: string | null) => (t ?? '').replace(/\D/g, '')
const linkWhats = (t: string | null) => { const d = soDigitos(t); return d ? `https://wa.me/${d.length <= 11 ? '55' + d : d}` : null }

export default function Leads() {
  const qc = useQueryClient()
  const { eFinanceiro } = useAuth()
  const [params, setParams] = useSearchParams()
  const [novo, setNovo] = useState(false)
  const [arrastando, setArrastando] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const filtroFunil = params.get('funil') ?? ''
  const aberto = params.get('lead')
  const { data: perfis } = usePerfis()
  const mPerfis = mapaPor(perfis)

  const { data, isLoading, error } = useQuery({
    queryKey: ['leads'],
    queryFn: async () => {
      const [l, f, d] = await Promise.all([
        supabase.from('leads').select('*').order('criado_em', { ascending: false }),
        supabase.from('funis').select('*').order('criado_em'),
        supabase.from('diagnosticos').select('id,lead_id,email'),
      ])
      if (l.error) throw l.error
      return { leads: l.data as Lead[], funis: (f.data ?? []) as Funil[], diags: (d.data ?? []) as Diag[] }
    },
  })
  const recarregar = () => { qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: ['contagens-menu'] }); qc.invalidateQueries({ queryKey: ['funis'] }) }
  const definir = (k: string, v: string | null) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }) }

  async function mover(lead: Lead, etapa: EtapaLead) {
    if (lead.etapa === etapa) return
    await supabase.from('leads').update({ etapa, atualizado_em: new Date().toISOString() }).eq('id', lead.id)
    await supabase.from('lead_atividades').insert({ lead_id: lead.id, tipo: 'etapa', texto: `Moveu de ${ETAPAS_LEAD.find(e => e.id === lead.etapa)?.nome} para ${ETAPAS_LEAD.find(e => e.id === etapa)?.nome}` })
    recarregar(); qc.invalidateQueries({ queryKey: ['lead-atividades', lead.id] })
  }
  async function criar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const v = (k: string) => String(f.get(k) || '').trim() || null
    const { data: criado } = await supabase.from('leads').insert({ nome: v('nome'), email: v('email')?.toLowerCase(), telefone: v('telefone'), cidade: v('cidade'), instagram: v('instagram'), origem: 'manual' }).select('id').single()
    setNovo(false); recarregar(); if (criado) definir('lead', criado.id)
  }

  if (isLoading) return <Carregando />
  if (error || !data) return <Erro erro={error} />
  const mFunis = mapaPor(data.funis)
  const termo = busca.trim().toLowerCase()
  const leads = data.leads
    .filter(l => !filtroFunil || (filtroFunil === 'manual' ? !l.funil_id : l.funil_id === filtroFunil))
    .filter(l => !termo || [l.nome, l.email, l.telefone, l.cidade, l.especialidade].join(' ').toLowerCase().includes(termo))
  const abertos = data.leads.filter(l => !['fechado', 'perdido'].includes(l.etapa))
  const parados = abertos.filter(l => diasDesde(l.ultimo_contato_em ?? l.criado_em) > 7).length
  const leadAberto = data.leads.find(l => l.id === aberto)
  const origemDe = (l: Lead) => l.funil_id ? mFunis.get(l.funil_id)?.nome ?? 'Funil apagado' : l.origem === 'manual' || !l.origem ? 'Cadastro manual' : l.origem
  const diagDe = (l: Lead) => data.diags.find(d => d.lead_id === l.id || (!!l.email && d.email?.toLowerCase() === l.email.toLowerCase()))

  return (
    <>
      <Cabecalho titulo="Leads"
        frase={`${abertos.length} em aberto${parados ? `, ${parados} sem contato há mais de 7 dias` : ''}. Clique num card para abrir a ficha.`}
        acoes={<><Link to="/funis" className="btn-secundario"><Icone nome="funil" tamanho={16} />Funis</Link>
          <button className="btn-primario" onClick={() => setNovo(v => !v)}><Icone nome="mais" tamanho={16} />Novo lead</button></>} />

      {novo && (
        <form onSubmit={criar} className="cartao grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
          {[['nome', 'Nome'], ['telefone', 'WhatsApp'], ['email', 'E-mail'], ['instagram', 'Instagram'], ['cidade', 'Cidade']].map(([n, r]) => (
            <label key={n} className="flex flex-col gap-1"><span className="rotulo">{r}</span><input id={`l-${n}`} name={n} className="campo" required={n === 'nome'} /></label>
          ))}
          <div className="flex items-end gap-2"><button className="btn-primario">Criar e abrir ficha</button><button type="button" className="btn-secundario" onClick={() => setNovo(false)}>Cancelar</button></div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {[{ id: '', nome: 'Todas as origens' }, ...data.funis.map(f => ({ id: f.id, nome: f.nome })), { id: 'manual', nome: 'Cadastro manual' }].map(f => (
          <button key={f.id || 'todos'} onClick={() => definir('funil', f.id || null)} aria-pressed={filtroFunil === f.id}
            className={`h-9 rounded-full px-3.5 text-[13px] ring-1 transition ${filtroFunil === f.id ? 'bg-tinta text-white ring-tinta' : 'bg-white ring-linha hover:ring-[#CFCBC0]'}`}>{f.nome}</button>
        ))}
        <div className="relative ml-auto min-w-[220px] sm:max-w-xs">
          <Icone nome="busca" tamanho={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-cinza" />
          <label htmlFor="busca-l" className="sr-only">Buscar lead</label>
          <input id="busca-l" className="campo pl-9" placeholder="Nome, telefone, cidade" value={busca} onChange={e => setBusca(e.target.value)} />
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[1260px] grid-cols-6 items-start gap-3">
          {ETAPAS_LEAD.map(et => {
            const aqui = leads.filter(l => l.etapa === et.id)
            const soma = aqui.reduce((s, l) => s + (Number(l.valor_estimado) || 0), 0)
            return (
              <section key={et.id} className="flex min-h-[200px] flex-col gap-2 rounded-2xl bg-bandeja p-2.5" onDragOver={e => e.preventDefault()}
                onDrop={() => { const l = data.leads.find(x => x.id === arrastando); if (l) mover(l, et.id); setArrastando(null) }}>
                <div className="flex items-center gap-2 px-1 pt-1">
                  <span className="h-2 w-2 rounded-full" style={{ background: COR_ETAPA[et.id] }} />
                  <h2 className="flex-1 text-[13px] font-bold">{et.nome}</h2>
                  <span className="num text-[13px] text-cinza">{aqui.length}</span>
                </div>
                {eFinanceiro && soma > 0 && <span className="px-1 text-[12px] text-cinza">{dinheiro(soma)} em negociação</span>}
                {aqui.map(l => {
                  const t = l.temperatura ? TEMP[l.temperatura] : null
                  const parado = !['fechado', 'perdido'].includes(l.etapa) && diasDesde(l.ultimo_contato_em ?? l.criado_em) > 7
                  const resp = l.responsavel_id ? mPerfis.get(l.responsavel_id) : undefined
                  return (
                    <article key={l.id} draggable onDragStart={() => setArrastando(l.id)} onClick={() => definir('lead', l.id)}
                      onKeyDown={e => { if (e.key === 'Enter') definir('lead', l.id) }} tabIndex={0} role="button" aria-label={`Abrir ficha de ${l.nome}`}
                      className="group relative flex cursor-pointer flex-col gap-2 overflow-hidden rounded-xl border border-linha bg-white p-3 shadow-[0_1px_2px_rgba(28,27,24,0.05)] transition hover:border-[#CFCBC0] hover:shadow-[0_6px_16px_-8px_rgba(28,27,24,0.25)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-tinta">
                      {t && <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: t.cor }} />}
                      <div className="flex items-start gap-2">
                        <b className="min-w-0 flex-1 text-[14px] leading-snug">{l.nome}</b>
                        {t && <span className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: t.fundo, color: t.cor }}>{t.nome}</span>}
                      </div>
                      {(l.especialidade || l.cidade) && <span className="-mt-1 truncate text-[12px] text-cinza">{[l.especialidade, l.cidade].filter(Boolean).join(', ')}</span>}
                      <span className="flex items-center gap-1.5 text-[12px] text-[#4A4943]"><Icone nome="funil" tamanho={13} className="text-cinza" /><span className="truncate">{origemDe(l)}</span></span>
                      <div className="flex flex-wrap gap-1">
                        {l.pontuacao != null && <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${l.qualificado ? 'bg-bom-fundo text-bom-texto' : 'bg-ruim-fundo text-ruim-texto'}`}>{l.qualificado ? 'Qualificado' : 'Abaixo do corte'} · {l.pontuacao} pts</span>}
                        {diagDe(l) && <span className="rounded-md bg-[#E3ECF8] px-1.5 py-0.5 text-[11px] font-semibold text-[#1F4E85]">Diagnóstico</span>}
                        {eFinanceiro && Number(l.valor_estimado) > 0 && <span className="rounded-md bg-ouro-claro px-1.5 py-0.5 text-[11px] font-semibold text-ouro-escuro">{dinheiro(Number(l.valor_estimado))}</span>}
                      </div>
                      {l.proxima_acao && (
                        <span className={`rounded-lg px-2 py-1.5 text-[12px] ${l.proxima_acao_em && new Date(l.proxima_acao_em) < new Date() ? 'bg-ruim-fundo text-ruim-texto' : 'bg-bandeja text-[#4A4943]'}`}>
                          {l.proxima_acao}{l.proxima_acao_em ? `, ${dataCurta(l.proxima_acao_em)}` : ''}
                        </span>
                      )}
                      <div className="flex items-center gap-2 text-[11px] text-cinza">
                        {resp ? <Avatar id={resp.id} nome={resp.nome} tamanho={20} /> : null}
                        <span className={parado ? 'font-semibold text-alerta-texto' : ''}>{parado ? `Sem contato há ${diasDesde(l.ultimo_contato_em ?? l.criado_em)} dias` : `Entrou em ${dataCurta(l.criado_em)}`}</span>
                        <label className="sr-only" htmlFor={`le-${l.id}`}>Mover para</label>
                        <select id={`le-${l.id}`} onClick={e => e.stopPropagation()} className="ml-auto h-6 rounded-md border border-linha bg-bandeja px-1 text-[11px] lg:hidden" value={l.etapa} onChange={e => mover(l, e.target.value as EtapaLead)}>
                          {ETAPAS_LEAD.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
                        </select>
                      </div>
                    </article>
                  )
                })}
                {aqui.length === 0 && <span className="px-1 py-6 text-center text-[13px] text-cinza">Arraste um card para cá</span>}
              </section>
            )
          })}
        </div>
      </div>

      {leadAberto && <FichaLead lead={leadAberto} funis={data.funis} diagId={diagDe(leadAberto)?.id} origem={origemDe(leadAberto)}
        fechar={() => definir('lead', null)} recarregar={recarregar} mover={mover} />}
    </>
  )
}

/** Ficha do lead em painel lateral: dados de contato, negociação, respostas do funil e histórico. */
function FichaLead({ lead, funis, diagId, origem, fechar, recarregar, mover }: {
  lead: Lead; funis: Funil[]; diagId?: string; origem: string; fechar: () => void; recarregar: () => void; mover: (l: Lead, e: EtapaLead) => Promise<void>
}) {
  const qc = useQueryClient()
  const { eFinanceiro } = useAuth()
  const { data: perfis } = usePerfis()
  const mPerfis = mapaPor(perfis)
  const [nota, setNota] = useState('')
  const [tipoNota, setTipoNota] = useState('nota')
  const [erro, setErro] = useState<string | null>(null)
  const { data: ativs } = useQuery({
    queryKey: ['lead-atividades', lead.id],
    queryFn: async () => ((await supabase.from('lead_atividades').select('*').eq('lead_id', lead.id).order('criado_em', { ascending: false })).data ?? []) as Atividade[],
  })
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar() }
    window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc)
  }, [fechar])

  async function salvar(campos: Partial<Lead>) {
    const { error } = await supabase.from('leads').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', lead.id)
    if (error) setErro(error.message); else { setErro(null); recarregar() }
  }
  async function registrar(e: FormEvent) {
    e.preventDefault()
    if (!nota.trim()) return
    await supabase.from('lead_atividades').insert({ lead_id: lead.id, tipo: tipoNota, texto: nota.trim() })
    if (tipoNota !== 'nota') await supabase.from('leads').update({ ultimo_contato_em: new Date().toISOString() }).eq('id', lead.id)
    setNota(''); qc.invalidateQueries({ queryKey: ['lead-atividades', lead.id] }); recarregar()
  }
  async function apagar() {
    if (!window.confirm(`Apagar o lead ${lead.nome} e todo o histórico dele? Não dá para desfazer.`)) return
    await supabase.from('leads').delete().eq('id', lead.id); fechar(); recarregar()
  }

  const campo = (k: keyof Lead, rotulo: string, tipo = 'text', ph = '') => (
    <label className="flex flex-col gap-1"><span className="rotulo">{rotulo}</span>
      <input id={`fl-${String(k)}`} type={tipo} className="campo" placeholder={ph} defaultValue={(lead[k] as string | null) ?? ''}
        onBlur={e => { const v = e.target.value.trim() || null; if (v !== ((lead[k] as string | null) ?? null)) salvar({ [k]: tipo === 'email' && v ? v.toLowerCase() : v } as Partial<Lead>) }} /></label>
  )
  const whats = linkWhats(lead.telefone)

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Ficha de ${lead.nome}`}>
      <button aria-label="Fechar ficha" className="absolute inset-0 bg-[#1C1B18]/30 backdrop-blur-[1px]" onClick={fechar} />
      <div key={lead.id} className="relative flex h-full w-full max-w-[720px] flex-col overflow-hidden bg-chao shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.5)] [animation:entrar-lado_.22s_ease-out]">
        <header className="flex flex-col gap-3 border-b border-linha bg-white px-6 pb-4 pt-5">
          <div className="flex items-start gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <label htmlFor="fl-nome" className="sr-only">Nome</label>
              <input id="fl-nome" defaultValue={lead.nome} onBlur={e => e.target.value.trim() && e.target.value !== lead.nome && salvar({ nome: e.target.value.trim() })}
                className="-ml-1 rounded-md border border-transparent px-1 text-[22px] font-bold outline-none hover:border-linha focus:border-tinta" />
              <span className="flex items-center gap-1.5 text-[13px] text-cinza"><Icone nome="funil" tamanho={13} />{origem}, entrou em {dataCurta(lead.criado_em)}</span>
            </div>
            <button className="grid h-9 w-9 place-items-center rounded-lg text-cinza hover:bg-bandeja hover:text-tinta" onClick={fechar} aria-label="Fechar"><Icone nome="fechar" /></button>
          </div>
          <div role="radiogroup" aria-label="Etapa do funil" className="flex gap-1 overflow-x-auto">
            {ETAPAS_LEAD.map(e => {
              const sel = lead.etapa === e.id
              return (
                <button key={e.id} role="radio" aria-checked={sel} onClick={() => mover(lead, e.id)}
                  className={`flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-semibold transition ${sel ? 'text-white' : 'bg-bandeja text-cinza hover:text-tinta'}`}
                  style={sel ? { background: COR_ETAPA[e.id] } : undefined}>{e.nome}</button>
              )
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            {whats && <a href={whats} target="_blank" rel="noreferrer" className="btn-primario h-9 text-[13px]"><Icone nome="telefone" tamanho={15} />WhatsApp</a>}
            {lead.email && <a href={`mailto:${lead.email}`} className="btn-secundario h-9 text-[13px]">E-mail</a>}
            {diagId && <Link to={`/diagnosticos/${diagId}`} className="btn-secundario h-9 text-[13px]">Ler diagnóstico</Link>}
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
          {erro && <p className="text-[13px] text-ruim-texto">Não foi possível salvar: {erro}</p>}

          <Secao titulo="Negociação">
            <div className="flex flex-col gap-1.5">
              <span className="rotulo">Temperatura</span>
              <div className="flex gap-1.5">
                {(Object.keys(TEMP) as (keyof typeof TEMP)[]).map(k => (
                  <button key={k} aria-pressed={lead.temperatura === k} onClick={() => salvar({ temperatura: lead.temperatura === k ? null : k })}
                    className="h-9 flex-1 rounded-lg text-[13px] font-semibold ring-1 transition"
                    style={lead.temperatura === k ? { background: TEMP[k].fundo, color: TEMP[k].cor, boxShadow: `inset 0 0 0 1.5px ${TEMP[k].cor}` } : { color: '#6B6A64', boxShadow: 'inset 0 0 0 1px #E7E5DF' }}>{TEMP[k].nome}</button>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1"><span className="rotulo">Responsável</span>
                <select id="fl-resp" className="campo" value={lead.responsavel_id ?? ''} onChange={e => salvar({ responsavel_id: e.target.value || null })}>
                  <option value="">Ninguém</option>{perfis?.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
              {eFinanceiro && <label className="flex flex-col gap-1"><span className="rotulo">Valor estimado (R$)</span>
                <input id="fl-valor" className="campo" inputMode="decimal" defaultValue={lead.valor_estimado ?? ''}
                  onBlur={e => { const n = Number(e.target.value.replace(/\./g, '').replace(',', '.')); salvar({ valor_estimado: e.target.value.trim() && !isNaN(n) ? n : null }) }} /></label>}
              <label className="flex flex-col gap-1"><span className="rotulo">Próxima ação</span>
                <input id="fl-acao" className="campo" placeholder="Ex.: ligar para marcar a call" defaultValue={lead.proxima_acao ?? ''} onBlur={e => e.target.value !== (lead.proxima_acao ?? '') && salvar({ proxima_acao: e.target.value.trim() || null })} /></label>
              <label className="flex flex-col gap-1"><span className="rotulo">Quando</span>
                <input id="fl-acao-em" type="date" className="campo" defaultValue={lead.proxima_acao_em?.slice(0, 10) ?? ''} onBlur={e => salvar({ proxima_acao_em: e.target.value || null })} /></label>
            </div>
            {lead.etapa === 'perdido' && campo('motivo_perda', 'Motivo da perda', 'text', 'Ex.: sem orçamento agora')}
          </Secao>

          <Secao titulo="Contato">
            <div className="grid gap-3 sm:grid-cols-2">
              {campo('telefone', 'WhatsApp', 'tel', '(65) 99999-0000')}
              {campo('email', 'E-mail', 'email')}
              {campo('instagram', 'Instagram', 'text', '@perfil')}
              {campo('cidade', 'Cidade')}
              <div className="sm:col-span-2">{campo('especialidade', 'Especialidade')}</div>
            </div>
          </Secao>

          <Secao titulo="Origem">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
              <dt className="text-cinza">Funil</dt>
              <dd><select id="fl-funil" className="campo h-8" value={lead.funil_id ?? ''} onChange={e => salvar({ funil_id: e.target.value || null })}>
                <option value="">Cadastro manual</option>{funis.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></dd>
              <dt className="text-cinza">Entrou em</dt><dd>{new Date(lead.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</dd>
              {lead.pontuacao != null && <><dt className="text-cinza">Pontuação</dt><dd>{lead.pontuacao} pontos, {lead.qualificado ? 'qualificado' : 'abaixo do corte'}</dd></>}
              {lead.motivo_desqualificacao && <><dt className="text-cinza">Motivo</dt><dd>{lead.motivo_desqualificacao}</dd></>}
            </dl>
            {lead.respostas && lead.respostas.length > 0 && (
              <ol className="mt-2 flex flex-col">
                {lead.respostas.map((r, i) => (
                  <li key={i} className="grid gap-1 border-t border-[#F0EEE9] py-2 sm:grid-cols-[1fr_1fr_auto] sm:gap-3">
                    <span className="text-[13px] text-cinza">{r.pergunta}</span><span className="text-[13px] font-medium">{r.resposta}</span>
                    {r.pontos != null && <span className="num text-right text-[12px] text-cinza">{r.pontos > 0 ? '+' : ''}{r.pontos}</span>}
                  </li>
                ))}
              </ol>
            )}
            {lead.notas && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-bandeja p-3 text-[13px] text-[#4A4943]">{lead.notas}</p>}
          </Secao>

          <Secao titulo="Histórico">
            <form onSubmit={registrar} className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-1">
                {['nota', 'whatsapp', 'ligacao', 'email', 'reuniao'].map(t => (
                  <button type="button" key={t} aria-pressed={tipoNota === t} onClick={() => setTipoNota(t)}
                    className={`h-8 rounded-lg px-2.5 text-[12px] font-semibold ${tipoNota === t ? 'bg-tinta text-white' : 'bg-bandeja text-cinza hover:text-tinta'}`}>{TIPO_ATIV[t]}</button>
                ))}
              </div>
              <label htmlFor="fl-nota" className="sr-only">Registro</label>
              <textarea id="fl-nota" rows={2} value={nota} onChange={e => setNota(e.target.value)} placeholder={tipoNota === 'nota' ? 'Anotação sobre o lead' : `O que foi conversado (${TIPO_ATIV[tipoNota].toLowerCase()})`}
                className="rounded-lg border border-[#DCDAD3] bg-white p-2.5 text-[14px] outline-none focus:border-tinta" />
              <button className="btn-secundario self-start" disabled={!nota.trim()}>Registrar</button>
            </form>
            <ol className="mt-3 flex flex-col border-l-2 border-linha pl-4">
              {(ativs ?? []).map(a => (
                <li key={a.id} className="relative pb-3">
                  <span aria-hidden className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-chao ${a.tipo === 'etapa' || a.tipo === 'sistema' ? 'bg-[#CFCBC0]' : 'bg-ouro'}`} />
                  <span className="text-[12px] text-cinza">{TIPO_ATIV[a.tipo] ?? a.tipo}, {new Date(a.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{a.autor_id && mPerfis.get(a.autor_id) ? `, ${mPerfis.get(a.autor_id)!.nome}` : ''}</span>
                  <p className={`whitespace-pre-wrap text-[14px] ${a.tipo === 'etapa' ? 'text-cinza' : ''}`}>{a.texto}</p>
                </li>
              ))}
              <li className="relative"><span aria-hidden className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#CFCBC0] ring-2 ring-chao" />
                <span className="text-[12px] text-cinza">{new Date(lead.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
                <p className="text-[14px] text-cinza">Entrou pelo {origem.toLowerCase().startsWith('cadastro') ? 'cadastro manual' : `funil ${origem}`}</p></li>
            </ol>
          </Secao>

          <button className="self-start text-[13px] text-cinza hover:text-ruim-texto" onClick={apagar}>Apagar lead</button>
        </div>
      </div>
    </div>
  )
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl bg-white p-4 ring-1 ring-linha">
      <h3 className="text-[15px] font-bold">{titulo}</h3>
      {children}
    </section>
  )
}
