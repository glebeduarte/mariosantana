import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Mentorado } from '@/lib/tipos'
import { dataCurta, diasAte, dinheiro } from '@/lib/util'

type Etapa = { id: string; ordem: number; nome: string; descricao: string | null }
type Item = { id: string; etapa_id: string; tipo: string; titulo: string; descricao: string | null; ordem: number; mentorado_marca: boolean; obrigatorio: boolean }
type SessaoM = { id: string; titulo: string; data: string | null; status: string; link_reuniao: string | null; notas?: string | null; resumo_mentorado?: string | null }
type ParcelaM = { id: string; numero: number; total: number; vencimento: string; valor: number | null; status: string; meio: string | null; descricao: string | null; contrato_id: string | null }

const TIPO: Record<string, string> = { aula: 'Aula', workbook: 'Ferramenta', sessao: 'Sessão', tarefa: 'Tarefa', marco: 'Marco da etapa' }
const OURO = '#C9A453'

/** Visão do mentorado sobre a própria mentoria. Em prévia, a equipe vê o mesmo sem poder marcar nada. */
export default function MinhaMentoria({ mentoradoId, previa = false }: { mentoradoId?: string; previa?: boolean }) {
  const qc = useQueryClient()
  const [etapaVista, setEtapaVista] = useState<string | null>(null)
  const chave = ['minha-mentoria', mentoradoId ?? 'eu']
  const { data, isLoading } = useQuery({
    queryKey: chave,
    queryFn: async () => {
      const mq = mentoradoId ? supabase.from('mentorados').select('*').eq('id', mentoradoId).maybeSingle() : supabase.from('mentorados').select('*').eq('perfil_id', (await supabase.auth.getUser()).data.user?.id ?? '').maybeSingle()
      const m = (await mq).data as Mentorado | null
      if (!m) return null
      const [pl, e, i, p, oi, onb, s, pa, c] = await Promise.all([
        m.plano_id ? supabase.from('planos_mentoria').select('nome,duracao_meses').eq('id', m.plano_id).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from('etapas').select('*').order('ordem'),
        supabase.from('etapa_itens').select('*').eq('ativo', true).order('ordem'),
        supabase.from('mentorado_itens').select('item_id,feito_em').eq('mentorado_id', m.id),
        supabase.from('onboarding_itens').select('id,titulo,ordem').order('ordem'),
        supabase.from('mentorado_onboarding').select('item_id').eq('mentorado_id', m.id),
        supabase.rpc('sessoes_do_mentorado', { p_mentorado: m.id }),
        supabase.from('parcelas').select('id,numero,total,vencimento,valor,status,meio,descricao,contrato_id').eq('mentorado_id', m.id).neq('status', 'cancelada').order('vencimento'),
        supabase.from('contratos').select('id,link_pagamento,status').eq('mentorado_id', m.id),
      ])
      return {
        m, plano: pl.data as { nome: string; duracao_meses: number } | null,
        etapas: (e.data ?? []) as Etapa[], itens: (i.data ?? []) as Item[],
        feitos: new Map((p.data ?? []).map((x: { item_id: string; feito_em: string }) => [x.item_id, x.feito_em])),
        onbItens: (oi.data ?? []) as { id: string; titulo: string }[], onb: new Set((onb.data ?? []).map((x: { item_id: string }) => x.item_id)),
        sessoes: (s.data ?? []) as SessaoM[], parcelas: (pa.data ?? []) as ParcelaM[],
        links: (c.data ?? []) as { id: string; link_pagamento: string | null; status: string }[],
      }
    },
  })

  if (isLoading) return <div className="grid min-h-[50vh] place-items-center text-white/50">Carregando sua mentoria...</div>
  if (!data) return (
    <div className="mx-auto max-w-[640px] px-5 py-20 text-center">
      <h1 className="font-marca text-[32px] font-semibold text-white">Sua mentoria ainda não foi vinculada a este acesso.</h1>
      <p className="mt-3 text-white/60">Fale com a equipe do Dr. Mário para conferir se o e-mail do cadastro é o mesmo deste login.</p>
      <Link to="/" className="mt-6 inline-block rounded-xl bg-gradient-to-r from-[#E8CC8C] to-[#B8913F] px-6 py-3 font-semibold text-[#1F1D18]">Ver os cursos</Link>
    </div>
  )

  const { m, etapas, itens, feitos } = data
  const atual = etapas.find(e => e.id === m.etapa_id) ?? etapas[0]
  const vista = etapas.find(e => e.id === etapaVista) ?? atual
  const doMetodo = itens.filter(i => etapas.some(e => e.id === i.etapa_id))
  const pctGeral = doMetodo.length ? Math.round(doMetodo.filter(i => feitos.has(i.id)).length / doMetodo.length * 100) : 0
  const itensVista = itens.filter(i => i.etapa_id === vista.id)
  const feitosVista = itensVista.filter(i => feitos.has(i.id)).length
  const agora = Date.now()
  const proxima = [...data.sessoes].filter(s => s.data && new Date(s.data).getTime() > agora - 3600e3 && !['cancelada', 'faltou', 'realizada'].includes(s.status)).sort((a, b) => a.data!.localeCompare(b.data!))[0]
  const realizadas = data.sessoes.filter(s => s.status === 'realizada')
  const futuras = data.sessoes.filter(s => s.status !== 'cancelada' && s.status !== 'realizada' && (!s.data || new Date(s.data).getTime() > agora - 3600e3) && s.id !== proxima?.id)
    .sort((a, b) => (a.data ?? '9999').localeCompare(b.data ?? '9999'))
  const anteriores = data.sessoes.filter(s => !futuras.includes(s) && s.id !== proxima?.id).sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''))
  const semanas = m.fim ? Math.max(0, Math.ceil(diasAte(m.fim) / 7)) : null
  const total = m.inicio && m.fim ? (new Date(m.fim).getTime() - new Date(m.inicio).getTime()) : 0
  const pctTempo = total ? Math.min(100, Math.max(0, Math.round((agora - new Date(m.inicio!).getTime()) / total * 100))) : null
  const pagas = data.parcelas.filter(p => p.status === 'paga').length
  const proxParcela = data.parcelas.find(p => p.status === 'pendente')
  const atrasadas = data.parcelas.filter(p => p.status === 'pendente' && diasAte(p.vencimento) < 0)
  const linkPag = data.links.find(c => c.status === 'ativo' && c.link_pagamento)?.link_pagamento
  const primeiroNome = m.nome.split(' ')[0]

  async function alternar(item: Item) {
    if (previa || !item.mentorado_marca) return
    if (feitos.has(item.id)) await supabase.from('mentorado_itens').delete().eq('mentorado_id', m.id).eq('item_id', item.id)
    else await supabase.from('mentorado_itens').insert({ mentorado_id: m.id, item_id: item.id })
    qc.invalidateQueries({ queryKey: chave })
  }

  const cartao = 'rounded-2xl bg-white/[0.04] ring-1 ring-white/10'
  return (
    <div className="mx-auto flex max-w-[1240px] flex-col gap-6 px-5 pb-20 pt-4 text-[#F3EEE3] lg:px-8">
      {/* Abertura: onde estou e o que vem a seguir */}
      <section className="entrar relative overflow-hidden rounded-3xl p-6 ring-1 ring-[#C9A453]/25 sm:p-9" style={{ background: 'radial-gradient(120% 140% at 0% 0%, #2A2416 0%, #15130E 55%, #0E0D0B 100%)' }}>
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-30 blur-3xl" style={{ background: OURO }} />
        <div className="relative grid items-center gap-8 lg:grid-cols-[auto_1fr_minmax(0,360px)]">
          <Anel pct={pctGeral} />
          <div className="flex flex-col gap-2">
            <span className="text-[14px] text-white/60">{data.plano?.nome ?? 'Método Mário Santana'}</span>
            <h1 className="font-marca text-[38px] font-semibold leading-[1.05] sm:text-[46px]">Olá, {primeiroNome}.</h1>
            <p className="max-w-[48ch] text-[16px] text-white/75">Você está na etapa {atual.ordem} de {etapas.length}, <b className="text-[#E8CC8C]">{atual.nome}</b>, com {pctGeral}% do método concluído.</p>
            {pctTempo != null && (
              <div className="mt-2 flex max-w-[420px] flex-col gap-1.5">
                <div className="flex justify-between text-[12px] text-white/50"><span>Início em {dataCurta(m.inicio)}</span><span>{semanas ? `${semanas} semana${semanas > 1 ? 's' : ''} até ${dataCurta(m.fim)}` : `Encerrada em ${dataCurta(m.fim)}`}</span></div>
                <span className="h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full bg-white/40" style={{ width: `${pctTempo}%` }} /></span>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-3 rounded-2xl bg-black/30 p-5 ring-1 ring-white/10">
            <span className="text-[13px] text-white/55">Próxima sessão</span>
            {proxima ? <>
              <b className="font-marca text-[26px] font-semibold capitalize leading-tight">{new Date(proxima.data!).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</b>
              <span className="text-[15px] text-white/75">{new Date(proxima.data!).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}, {proxima.titulo}</span>
              {proxima.link_reuniao
                ? <a href={proxima.link_reuniao} target="_blank" rel="noreferrer" className="mt-1 rounded-xl bg-gradient-to-r from-[#E8CC8C] to-[#B8913F] px-5 py-3 text-center text-[14px] font-semibold text-[#1F1D18] transition hover:brightness-105">Entrar na reunião</a>
                : <span className="text-[13px] text-white/50">O link da reunião aparece aqui quando a equipe enviar.</span>}
            </> : <span className="text-[15px] text-white/70">Nenhuma sessão marcada. A equipe vai combinar a próxima com você.</span>}
          </div>
        </div>
      </section>

      {/* Trilha das etapas */}
      <section aria-label="Etapas do método" className={`${cartao} p-5 sm:p-6`}>
        <div className="flex items-baseline justify-between gap-3 pb-5"><h2 className="font-marca text-[24px] font-semibold">Sua jornada no método</h2><span className="text-[13px] text-white/50">Toque numa etapa para ver o que tem nela</span></div>
        <ol className="relative grid grid-cols-3 gap-y-6 sm:grid-cols-6">
          <span aria-hidden className="absolute left-[8%] right-[8%] top-[19px] hidden h-0.5 bg-white/10 sm:block" />
          <span aria-hidden className="absolute left-[8%] top-[19px] hidden h-0.5 sm:block" style={{ width: `${Math.max(0, (atual.ordem - 1) / Math.max(1, etapas.length - 1)) * 84}%`, background: `linear-gradient(90deg, #E8CC8C, ${OURO})` }} />
          {etapas.map(e => {
            const its = itens.filter(i => i.etapa_id === e.id)
            const f = its.filter(i => feitos.has(i.id)).length
            const completa = its.length > 0 && f === its.length
            const passada = e.ordem < atual.ordem
            const eAtual = e.id === atual.id
            const sel = e.id === vista.id
            return (
              <li key={e.id} className="relative flex justify-center">
                <button onClick={() => setEtapaVista(e.id)} aria-pressed={sel} className="flex flex-col items-center gap-2 text-center">
                  <span className={`relative grid h-10 w-10 place-items-center rounded-full text-[14px] font-bold transition ${completa || passada ? 'bg-gradient-to-br from-[#E8CC8C] to-[#9A7A30] text-[#1F1D18]' : eAtual ? 'bg-[#1F1B12] text-[#E8CC8C] ring-2 ring-[#C9A453]' : 'bg-[#1A1813] text-white/40 ring-1 ring-white/15'} ${sel ? 'scale-110 shadow-[0_0_0_6px_rgba(201,164,83,0.18)]' : ''}`}>
                    {completa || passada ? '✓' : e.ordem}
                    {eAtual && <span aria-hidden className="pulso absolute inset-0 rounded-full ring-2 ring-[#C9A453]/50" />}
                  </span>
                  <span className={`max-w-[120px] text-[13px] leading-tight ${sel ? 'font-semibold text-white' : eAtual ? 'text-[#E8CC8C]' : 'text-white/55'}`}>{e.nome}</span>
                  <span className="text-[11px] text-white/40">{eAtual ? 'você está aqui' : its.length ? `${f} de ${its.length}` : ''}</span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* Itens da etapa escolhida */}
        <section className={`${cartao} flex flex-col p-5 sm:p-6`}>
          <span className="text-[13px] text-white/50">Etapa {vista.ordem}{vista.id === atual.id ? ', atual' : vista.ordem < atual.ordem ? ', concluída' : ', próxima'}</span>
          <h2 className="font-marca text-[30px] font-semibold leading-tight">{vista.nome}</h2>
          {vista.descricao && <p className="mt-1 max-w-[62ch] text-[15px] text-white/70">{vista.descricao}</p>}
          <div className="mt-4 flex items-center gap-3">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full rounded-full transition-[width]" style={{ width: `${itensVista.length ? feitosVista / itensVista.length * 100 : 0}%`, background: `linear-gradient(90deg, #E8CC8C, ${OURO})` }} /></span>
            <span className="num text-[13px] text-white/60">{feitosVista} de {itensVista.length}</span>
          </div>
          {['aula', 'workbook', 'sessao', 'tarefa', 'marco'].map(tipo => {
            const g = itensVista.filter(i => i.tipo === tipo)
            if (!g.length) return null
            return (
              <div key={tipo} className="mt-5 flex flex-col">
                <h3 className="pb-1 text-[13px] font-semibold text-[#E8CC8C]">{tipo === 'marco' ? 'Marcos da etapa' : `${TIPO[tipo]}s`.replace('Sessãos', 'Sessões')}</h3>
                {g.map(i => {
                  const f = feitos.has(i.id)
                  const pode = i.mentorado_marca && !previa
                  return (
                    <label key={i.id} className={`flex items-start gap-3 border-t border-white/[0.07] py-3 ${pode ? 'cursor-pointer' : ''}`}>
                      <span className="pt-0.5">
                        <input type="checkbox" className="peer sr-only" checked={f} disabled={!pode} onChange={() => alternar(i)} />
                        <span className={`grid h-5 w-5 place-items-center rounded-md text-[12px] font-bold transition peer-focus-visible:ring-2 peer-focus-visible:ring-[#E8CC8C] ${f ? 'bg-gradient-to-br from-[#E8CC8C] to-[#9A7A30] text-[#1F1D18]' : 'ring-1 ring-white/25'}`}>{f ? '✓' : ''}</span>
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={`text-[15px] ${f ? 'text-white/45 line-through' : 'text-white/90'}`}>{i.titulo}</span>
                        {i.descricao && <span className="text-[13px] text-white/50">{i.descricao}</span>}
                      </span>
                      {!i.mentorado_marca && !f && <span className="shrink-0 pt-0.5 text-[12px] text-white/35">seu mentor marca</span>}
                      {f && feitos.get(i.id) && <span className="shrink-0 pt-0.5 text-[12px] text-white/35">{dataCurta(feitos.get(i.id)!)}</span>}
                    </label>
                  )
                })}
              </div>
            )
          })}
          {!itensVista.length && <p className="mt-5 text-[14px] text-white/50">Os itens desta etapa ainda não foram cadastrados.</p>}
        </section>

        <aside className="flex flex-col gap-6">
          <section className={`${cartao} flex flex-col p-5`}>
            <div className="flex items-baseline justify-between pb-2"><h2 className="font-marca text-[22px] font-semibold">Sessões</h2><span className="text-[13px] text-white/50">{realizadas.length} realizada{realizadas.length === 1 ? '' : 's'}</span></div>
            {data.sessoes.length === 0 && <p className="text-[14px] text-white/55">Suas sessões com o Dr. Mário aparecem aqui, com o resumo do que foi combinado.</p>}
            {futuras.length > 0 && <>
              <h3 className="pt-1 text-[12px] font-semibold text-[#E8CC8C]">Próximas</h3>
              <ol className="flex flex-col">{futuras.map(s => <LinhaSessao key={s.id} s={s} />)}</ol>
            </>}
            {anteriores.length > 0 && <>
              <h3 className="pt-2 text-[12px] font-semibold text-[#E8CC8C]">Anteriores</h3>
              <ol className="flex flex-col">{anteriores.map(s => <LinhaSessao key={s.id} s={s} />)}</ol>
            </>}
          </section>

          {data.onbItens.length > 0 && (
            <section className={`${cartao} flex flex-col p-5`}>
              <div className="flex items-baseline justify-between pb-2"><h2 className="font-marca text-[22px] font-semibold">Boas-vindas</h2><span className="num text-[13px] text-white/50">{data.onbItens.filter(o => data.onb.has(o.id)).length} de {data.onbItens.length}</span></div>
              {data.onbItens.map(o => (
                <div key={o.id} className="flex items-center gap-2.5 py-1.5 text-[14px]">
                  <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] ${data.onb.has(o.id) ? 'bg-[#C9A453] text-[#1F1D18]' : 'ring-1 ring-white/25'}`}>{data.onb.has(o.id) ? '✓' : ''}</span>
                  <span className={data.onb.has(o.id) ? 'text-white/50' : 'text-white/85'}>{o.titulo}</span>
                </div>
              ))}
            </section>
          )}

          {data.parcelas.length > 0 && (
            <section className={`${cartao} flex flex-col gap-3 p-5`}>
              <div className="flex items-baseline justify-between"><h2 className="font-marca text-[22px] font-semibold">Pagamentos</h2><span className="num text-[13px] text-white/50">{pagas} de {data.parcelas.length} pagas</span></div>
              <div className="flex flex-wrap gap-[3px]">{data.parcelas.map(p => <span key={p.id} title={`${dataCurta(p.vencimento)}, ${dinheiro(p.valor)}`} className="h-2 w-5 rounded-sm" style={{ background: p.status === 'paga' ? OURO : diasAte(p.vencimento) < 0 ? '#C8402F' : 'rgba(255,255,255,0.15)' }} />)}</div>
              {atrasadas.length > 0 && <p className="rounded-lg bg-[#C8402F]/15 px-3 py-2 text-[13px] text-[#F3B6AC]">{atrasadas.length === 1 ? 'Uma parcela está' : `${atrasadas.length} parcelas estão`} em aberto desde {dataCurta(atrasadas[0].vencimento)}. Se já pagou, avise a equipe.</p>}
              {proxParcela && <p className="text-[14px] text-white/75">Próxima: {dinheiro(proxParcela.valor)} em {dataCurta(proxParcela.vencimento)}.</p>}
              {linkPag && <a href={linkPag} target="_blank" rel="noreferrer" className="self-start rounded-lg px-4 py-2 text-[13px] font-semibold text-[#E8CC8C] ring-1 ring-[#C9A453]/40 hover:bg-white/5">Abrir link de pagamento</a>}
            </section>
          )}

          <Link to={previa ? '#' : '/'} className={`${cartao} group flex items-center gap-4 p-5 transition hover:bg-white/[0.07]`}>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#E8CC8C] to-[#9A7A30] text-[#1F1D18]">▶</span>
            <span className="flex flex-col"><b className="text-[15px]">Aulas e materiais</b><span className="text-[13px] text-white/55">Continue de onde parou nos cursos do método</span></span>
            <span className="ml-auto text-white/40 transition group-hover:translate-x-0.5 group-hover:text-white">›</span>
          </Link>
        </aside>
      </div>
    </div>
  )
}

function Anel({ pct }: { pct: number }) {
  const t = 148, r = 64, c = 2 * Math.PI * r
  return (
    <svg width={t} height={t} viewBox={`0 0 ${t} ${t}`} role="img" aria-label={`${pct}% do método concluído`} className="shrink-0">
      <defs><linearGradient id="anel-m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#F2DDA4" /><stop offset="1" stopColor="#9A7A30" /></linearGradient></defs>
      <circle cx={t / 2} cy={t / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={10} />
      <circle className="encher" cx={t / 2} cy={t / 2} r={r} fill="none" stroke="url(#anel-m)" strokeWidth={10} strokeLinecap="round" strokeDasharray={`${pct / 100 * c} ${c}`} transform={`rotate(-90 ${t / 2} ${t / 2})`} />
      <text x="50%" y="47%" textAnchor="middle" dominantBaseline="central" fontSize={34} fontWeight={700} fill="#F3EEE3" className="font-marca">{pct}%</text>
      <text x="50%" y="66%" textAnchor="middle" fontSize={11} fill="rgba(255,255,255,0.5)">do método</text>
    </svg>
  )
}

const ST: Record<string, { nome: string; cls: string }> = {
  realizada: { nome: 'Realizada', cls: 'bg-[#C9A453]/20 text-[#E8CC8C]' }, agendada: { nome: 'Agendada', cls: 'bg-white/10 text-white/80' },
  a_agendar: { nome: 'A agendar', cls: 'bg-white/10 text-white/60' }, faltou: { nome: 'Remarcar', cls: 'bg-[#C8402F]/20 text-[#F3B6AC]' }, cancelada: { nome: 'Cancelada', cls: 'bg-white/5 text-white/40' },
}
function LinhaSessao({ s }: { s: SessaoM }) {
  const [aberta, setAberta] = useState(false)
  const d = s.data ? new Date(s.data) : null
  const futura = !!d && d.getTime() > Date.now()
  const st = ST[s.status] ?? ST.agendada
  const texto = s.notas ?? s.resumo_mentorado ?? null
  const temConteudo = !!(texto || s.link_reuniao)
  return (
    <li className="border-t border-white/[0.07] first:border-t-0">
      <button onClick={() => setAberta(v => !v)} aria-expanded={aberta} className="flex w-full items-center gap-3 rounded-lg py-3 text-left transition hover:bg-white/[0.03]">
        <span className="flex w-11 shrink-0 flex-col items-center rounded-lg bg-white/[0.06] py-1 leading-none">
          <b className="num text-[15px]">{d ? d.getDate() : '?'}</b>
          <span className="text-[10px] text-white/50">{d ? d.toLocaleDateString('pt-BR', { month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? '2-digit' : undefined }).replace('.', '') : 'a definir'}</span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-center gap-2"><b className="truncate text-[14px]">{s.titulo}</b><span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${st.cls}`}>{st.nome}</span></span>
          <span className="text-[12px] text-white/45">{d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}{s.link_reuniao ? `${d ? ', ' : ''}${futura ? 'com link da reunião' : 'com gravação'}` : ''}{texto ? `${d || s.link_reuniao ? ', ' : ''}com observações` : ''}</span>
        </span>
        <span className={`shrink-0 text-[18px] text-white/40 transition ${aberta ? 'rotate-90 text-[#E8CC8C]' : ''}`}>›</span>
      </button>
      {aberta && (
        <div className="mb-3 ml-14 flex flex-col gap-3 rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/10">
          {s.link_reuniao && (
            <a href={s.link_reuniao} target="_blank" rel="noreferrer"
              className="flex items-center gap-3 rounded-lg bg-gradient-to-r from-[#E8CC8C] to-[#B8913F] px-4 py-3 text-[14px] font-semibold text-[#1F1D18] transition hover:brightness-105">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#1F1D18]/15">▶</span>{futura ? 'Entrar na reunião' : 'Assistir à gravação'}
            </a>
          )}
          {texto && <div className="flex flex-col gap-1"><span className="text-[12px] font-semibold text-[#E8CC8C]">Observações do Dr. Mário</span><p className="whitespace-pre-wrap text-[14px] leading-relaxed text-white/80">{texto}</p></div>}
          {!temConteudo && <p className="text-[13px] text-white/50">{futura ? 'O link da reunião aparece aqui quando a equipe enviar.' : 'A gravação e as observações desta sessão ainda não foram adicionadas.'}</p>}
        </div>
      )}
    </li>
  )
}
