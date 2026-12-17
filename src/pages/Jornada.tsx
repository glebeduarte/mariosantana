import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { useEtapas, usePerfis, mapaPor } from '@/lib/dados'
import type { EtapaItem, Mentorado, Observacao, OnboardingItem, Parcela, Sessao } from '@/lib/tipos'
import { dataCurta, diasAte, dinheiro } from '@/lib/util'
import { Avatar, Carregando, Erro, Vazio } from '@/components/ui'
import { AVISO_PASTA, ePasta, recusarPasta } from '@/lib/membros'
import Icone from '@/components/Icone'
import type { Cadastro } from '@/pages/Perfil'
import FinanceiroMentorado, { MEIOS, corParcela, resumoFin, type ParcelaX } from '@/components/FinanceiroMentorado'

const TIPO: Record<string, { nome: string; cls: string }> = {
  aula: { nome: 'Aula', cls: 'bg-[#E3ECF8] text-[#1F4E85]' },
  workbook: { nome: 'Workbook', cls: 'bg-ouro-claro text-ouro-escuro' },
  sessao: { nome: 'Sessão', cls: 'bg-bom-fundo text-bom-texto' },
  tarefa: { nome: 'Tarefa', cls: 'bg-[#EEECE6] text-[#4A4943]' },
  marco: { nome: 'Marco', cls: 'bg-[#F8E3EC] text-[#8A2A57]' },
}

export default function Jornada() {
  const { id } = useParams()
  const qc = useQueryClient()
  const { eFinanceiro } = useAuth()
  const { data: etapas } = useEtapas()
  const { data: perfis } = usePerfis()
  const mPerfis = mapaPor(perfis)
  const [etapaVista, setEtapaVista] = useState<string | null>(null)
  const [obs, setObs] = useState('')
  const [finAberto, setFinAberto] = useState(false)

  const { data, isLoading, error } = useQuery({
    queryKey: ['jornada', id],
    queryFn: async () => {
      const [m, itens, prog, oi, onb, s, o, p] = await Promise.all([
        supabase.from('mentorados').select('*').eq('id', id!).single(),
        supabase.from('etapa_itens').select('*').order('ordem'),
        supabase.from('mentorado_itens').select('item_id').eq('mentorado_id', id!),
        supabase.from('onboarding_itens').select('*').order('ordem'),
        supabase.from('mentorado_onboarding').select('item_id').eq('mentorado_id', id!),
        supabase.from('sessoes').select('*').eq('mentorado_id', id!).order('data', { ascending: false, nullsFirst: true }),
        supabase.from('observacoes').select('*').eq('mentorado_id', id!).order('criado_em', { ascending: false }),
        supabase.from('parcelas').select('*').eq('mentorado_id', id!).order('numero'),
      ])
      const dg = await supabase.from('diagnosticos').select('id').eq('mentorado_id', id!).order('criado_em', { ascending: false }).limit(1).maybeSingle()
      if (m.error) throw m.error
      const cad = m.data?.perfil_id ? (await supabase.from('cadastros').select('*').eq('user_id', m.data.perfil_id).maybeSingle()).data as Cadastro | null : null
      return { cad,
        m: m.data as Mentorado, itens: (itens.data ?? []) as EtapaItem[], prog: new Set((prog.data ?? []).map(x => x.item_id as string)),
        oi: (oi.data ?? []) as OnboardingItem[], onb: new Set((onb.data ?? []).map(x => x.item_id as string)),
        sessoes: (s.data ?? []) as Sessao[], obs: (o.data ?? []) as Observacao[], parcelas: (p.data ?? []) as Parcela[], diagId: dg.data?.id as string | undefined,
      }
    },
  })
  const recarregar = () => { qc.invalidateQueries({ queryKey: ['jornada', id] }); qc.invalidateQueries({ queryKey: ['financeiro', id] }); qc.invalidateQueries({ queryKey: ['mentoria-resumo'] }) }

  if (isLoading || !etapas) return <Carregando />
  if (error || !data) return <Erro erro={error} />
  const { m } = data
  const atual = etapas.find(e => e.id === m.etapa_id) ?? etapas[0]
  const vista = etapas.find(e => e.id === etapaVista) ?? atual
  const itensVista = data.itens.filter(i => i.etapa_id === vista.id)

  async function alternarItem(itemId: string) {
    if (data!.prog.has(itemId)) await supabase.from('mentorado_itens').delete().eq('mentorado_id', id!).eq('item_id', itemId)
    else await supabase.from('mentorado_itens').insert({ mentorado_id: id, item_id: itemId })
    recarregar()
  }
  async function alternarOnb(itemId: string) {
    if (data!.onb.has(itemId)) await supabase.from('mentorado_onboarding').delete().eq('mentorado_id', id!).eq('item_id', itemId)
    else await supabase.from('mentorado_onboarding').insert({ mentorado_id: id, item_id: itemId })
    recarregar()
  }
  async function moverEtapa(etapaId: string) { await supabase.from('mentorados').update({ etapa_id: etapaId }).eq('id', id!); recarregar() }
  async function salvarObs() { if (!obs.trim()) return; await supabase.from('observacoes').insert({ mentorado_id: id, texto: obs.trim() }); setObs(''); recarregar() }
  async function marcarPaga(p: Parcela) {
    await supabase.from('parcelas').update(p.status === 'paga' ? { status: 'pendente', pago_em: null, valor_pago: null, meio_pago: null } : { status: 'paga', pago_em: new Date().toISOString().slice(0, 10), valor_pago: p.valor, meio_pago: p.meio }).eq('id', p.id)
    recarregar()
  }


  const onbFeitos = data.oi.filter(i => data.onb.has(i.id)).length
  const fin = resumoFin(data.parcelas as ParcelaX[])
  const pagas = fin.vivas.filter(p => p.status === 'paga').length
  const proxima = fin.vivas.filter(p => p.status === 'pendente').sort((x, y) => x.vencimento.localeCompare(y.vencimento))[0]

  return (
    <>
      <div className="flex items-center gap-4"><Link to="/mentorados" className="text-[13px] text-ouro-escuro">Mentorados / {m.nome}</Link>
        <span className="ml-auto flex gap-4">{data.diagId && <Link to={`/diagnosticos/${data.diagId}`} className="text-[13px] font-semibold text-ouro-escuro">Ver autodiagnóstico</Link>}
          <Link to={`/visao-mentorado/${m.id}`} className="text-[13px] font-semibold text-ouro-escuro">Ver como o mentorado vê</Link></span></div>
      <header className="flex flex-wrap items-center gap-4">
        <Avatar id={m.id} nome={m.nome} tamanho={52} />
        <div className="flex min-w-[260px] flex-1 flex-col gap-1">
          <h1 className="text-[26px] font-bold leading-tight">{m.nome}</h1>
          <span className="text-[#4A4943]">{[m.especialidade, m.cidade].filter(Boolean).join(' em ') || 'Sem especialidade e cidade'} · Mentoria anual{m.inicio ? ` · início ${dataCurta(m.inicio)}` : ''}</span>
        </div>
        <label className="flex items-center gap-2"><span className="rotulo">Etapa atual</span>
          <select id="etapa-atual" className="campo w-auto" value={atual.id} onChange={e => moverEtapa(e.target.value)}>
            {etapas.map(e => <option key={e.id} value={e.id}>{e.nome}</option>)}</select></label>
      </header>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section aria-label="Caminho do método" className="cartao overflow-hidden">
          <div className="border-b border-linha bg-[#FBFAF7] px-5 pt-4">
            <div className="flex items-baseline justify-between gap-2 pb-3">
              <h2 className="text-base font-bold">Caminho do método</h2>
              <span className="text-[13px] text-cinza">Escolha uma etapa para ver os itens dela</span>
            </div>
            <div role="tablist" aria-label="Etapas" className="-mb-px grid grid-cols-3 gap-1 sm:grid-cols-6">
              {etapas.map(e => {
                const its = data.itens.filter(i => i.etapa_id === e.id)
                const f = its.filter(i => data.prog.has(i.id)).length
                const pct = its.length ? (f / its.length) * 100 : 0
                const sel = e.id === vista.id
                return (
                  <button key={e.id} role="tab" aria-selected={sel} onClick={() => setEtapaVista(e.id)}
                    className={`flex min-w-0 flex-col gap-1.5 rounded-t-xl border px-3 pb-3 pt-2.5 text-left transition-colors ${sel ? 'border-linha border-b-white bg-white' : 'border-transparent text-cinza hover:bg-white/60 hover:text-tinta'}`}>
                    <span className="flex items-center gap-1.5 text-[12px]">
                      <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-bold ${pct === 100 ? 'bg-bom-texto text-white' : e.id === atual.id ? 'bg-ouro text-white' : 'bg-[#EEECE6] text-cinza'}`}>{pct === 100 ? '✓' : e.ordem}</span>
                      <span className="truncate">{e.id === atual.id ? 'atual' : `${f} de ${its.length}`}</span>
                    </span>
                    <b className={`truncate text-[14px] leading-tight ${sel ? 'text-tinta' : ''}`} title={e.nome}>{e.nome}</b>
                    <span className="h-1 overflow-hidden rounded-full bg-[#EEECE6]"><span className="block h-full bg-ouro" style={{ width: `${pct}%` }} /></span>
                  </button>
                )
              })}
            </div>
          </div>
          <div role="tabpanel" className="flex flex-col p-5">
            <div className="flex items-baseline justify-between gap-2 pb-2">
              <h3 className="text-[18px] font-bold">{vista.nome}</h3>
              <span className="text-[13px] text-cinza">{itensVista.filter(i => data.prog.has(i.id)).length} de {itensVista.length} concluídos</span>
            </div>
            {vista.descricao && <p className="max-w-[70ch] pb-3 text-[14px] text-[#4A4943]">{vista.descricao}</p>}
            {itensVista.length === 0 ? <Vazio>Nenhum item cadastrado para esta etapa.</Vazio> :
              itensVista.map(i => (
                <label key={i.id} className="flex cursor-pointer items-center gap-2.5 border-t border-[#F0EEE9] py-2.5">
                  <input type="checkbox" id={`it-${i.id}`} checked={data.prog.has(i.id)} onChange={() => alternarItem(i.id)} className="h-4 w-4 accent-[#2F8A55]" />
                  <span className={`flex-1 ${data.prog.has(i.id) ? 'text-cinza line-through' : ''}`}>{i.titulo}</span>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${(TIPO[i.tipo] ?? TIPO.tarefa).cls}`}>{(TIPO[i.tipo] ?? TIPO.tarefa).nome}</span>
                </label>
              ))}
          </div>
        </section>

        <aside aria-label="Acompanhamento da mentoria" className="flex flex-col gap-5 rounded-2xl bg-bandeja p-4 ring-1 ring-linha lg:sticky lg:top-4">
          <div className="px-1">
            <h2 className="text-base font-bold">Acompanhamento da mentoria</h2>
            <p className="text-[13px] text-cinza">Vale para a mentoria inteira, em qualquer etapa.</p>
          </div>

          <Sessoes mentoradoId={id!} sessoes={data.sessoes} recarregar={recarregar} />

          <Bloco titulo="Onboarding" direita={`${onbFeitos} de ${data.oi.length}`}>
            <div className="mb-1 h-1.5 overflow-hidden rounded-full bg-[#E4E1D8]"><div className="h-full bg-bom-texto" style={{ width: `${data.oi.length ? onbFeitos / data.oi.length * 100 : 0}%` }} /></div>
            {data.oi.map(i => (
              <label key={i.id} className="flex cursor-pointer items-center gap-2.5 py-1.5">
                <input type="checkbox" id={`onb-${i.id}`} checked={data.onb.has(i.id)} onChange={() => alternarOnb(i.id)} className="h-4 w-4 accent-[#2F8A55]" />
                <span className={`flex-1 text-[14px] ${data.onb.has(i.id) ? 'text-cinza line-through' : ''}`}>{i.titulo}</span>
                <span className="text-xs text-cinza">{i.responsavel_padrao}</span>
              </label>
            ))}
          </Bloco>

          <Bloco titulo="Cadastro" direita={data.cad?.atualizado_em ? `atualizado em ${dataCurta(data.cad.atualizado_em.slice(0, 10))}` : undefined}>
            {!data.cad ? (
              <p className="text-[13px] text-cinza">{m.perfil_id ? 'O mentorado ainda não preencheu o Perfil na área de membros.' : 'Sem acesso criado ainda. O cadastro aparece aqui depois que ele preencher o Perfil.'}</p>
            ) : (
              <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
                {([
                  ['Nome', data.cad.nome_completo], ['Chamar de', data.cad.nome_preferido], ['Nascimento', data.cad.data_nascimento ? dataCurta(data.cad.data_nascimento) : null],
                  ['CPF', data.cad.cpf], ['WhatsApp', data.cad.telefone], ['Instagram', data.cad.instagram],
                  ['Clínica', data.cad.clinica], ['CRO', data.cad.cro ? `${data.cad.cro}${data.cad.cro_uf ? `/${data.cad.cro_uf}` : ''}` : null],
                  ['Endereço', [[data.cad.logradouro, data.cad.numero].filter(Boolean).join(', '), data.cad.complemento, data.cad.bairro, [data.cad.cidade, data.cad.uf].filter(Boolean).join('/'), data.cad.cep].filter(Boolean).join(' · ') || null],
                ] as [string, string | null][]).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-cinza">{k}</dt><dd className="break-words">{v}</dd></div>)}
              </dl>
            )}
          </Bloco>

          {eFinanceiro && <Bloco titulo="Financeiro" direita={data.parcelas.length ? `${pagas} de ${fin.vivas.length} pagas` : undefined}>
            {fin.vivas.length === 0 ? (
              <p className="text-[13px] text-cinza">Nenhuma negociação cadastrada. Defina valor, entrada, parcelas e formas de pagamento.</p>
            ) : (
              <>
                <div className="grid grid-cols-12 gap-[3px]">
                  {fin.vivas.slice().sort((x, y) => x.vencimento.localeCompare(y.vencimento)).map(p => (
                    <button key={p.id} title={`${p.numero === 0 ? 'Entrada' : `${p.numero}/${p.total}`}, ${dataCurta(p.vencimento)}, ${dinheiro(p.valor)}. Clique para marcar como ${p.status === 'paga' ? 'em aberto' : 'paga'}.`}
                      aria-label={`Parcela ${p.numero} de ${p.total}, ${p.status}`}
                      onClick={() => marcarPaga(p)} className="h-[22px] rounded transition hover:brightness-95"
                      style={{ background: corParcela(p) }} />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 pt-2 text-[12px] text-cinza">
                  <span><b className="text-bom-texto">{dinheiro(fin.recebido)}</b> recebido</span>
                  <span><b className="text-tinta">{dinheiro(fin.aberto)}</b> a receber</span>
                  {fin.atrasadas.length > 0 && <span className="font-semibold text-ruim-texto">{fin.atrasadas.length} em atraso ({dinheiro(fin.atraso)})</span>}
                </div>
                {proxima && <span className="pt-1 text-[13px]">Próxima: {proxima.numero === 0 ? 'entrada' : `${proxima.numero}/${proxima.total}`} em {dataCurta(proxima.vencimento)}, {dinheiro(proxima.valor)}{proxima.meio ? ` via ${MEIOS[proxima.meio] ?? proxima.meio}` : ''}</span>}
              </>
            )}
            <button className="btn-secundario mt-3 self-start" onClick={() => setFinAberto(true)}><Icone nome="financeiro" tamanho={15} />Configurar financeiro</button>
          </Bloco>}

          <Bloco titulo="Observações do mentor">
            <label htmlFor="obs" className="sr-only">Nova observação</label>
            <textarea id="obs" rows={2} value={obs} onChange={e => setObs(e.target.value)} className="rounded-lg border border-[#DCDAD3] bg-white p-3 text-[14px] outline-none focus:border-tinta" placeholder="Registrar observação" />
            <button className="btn-secundario mt-2 self-start" onClick={salvarObs}>Salvar observação</button>
            {data.obs.map(o => (
              <div key={o.id} className="flex flex-col gap-0.5 border-t border-[#E4E1D8] py-2.5 first-of-type:mt-3">
                <span className="text-xs text-cinza">{(o.autor_id && mPerfis.get(o.autor_id)?.nome) || 'Alguém'}, {dataCurta(o.criado_em)}</span>
                <span className="whitespace-pre-wrap text-[14px]">{o.texto}</span>
              </div>
            ))}
          </Bloco>
        </aside>
      </div>
      {eFinanceiro && finAberto && <FinanceiroMentorado mentoradoId={id!} nome={m.nome} fechar={() => setFinAberto(false)} />}
    </>
  )
}

/** Bloco plano dentro da coluna de acompanhamento: fundo branco, sem a sombra dos cartões principais. */
function Bloco({ titulo, direita, children }: { titulo: string; direita?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-xl bg-white p-4 ring-1 ring-[#E4E1D8]">
      <div className="flex items-baseline justify-between gap-2 pb-2">
        <h3 className="text-[15px] font-bold">{titulo}</h3>
        {direita && <span className="text-[13px] text-cinza">{direita}</span>}
      </div>
      {children}
    </section>
  )
}

const STATUS_SESSAO: Record<string, { nome: string; cls: string }> = {
  a_agendar: { nome: 'A agendar', cls: 'bg-alerta-fundo text-alerta-texto' },
  agendada: { nome: 'Agendada', cls: 'bg-[#E3ECF8] text-[#1F4E85]' },
  realizada: { nome: 'Realizada', cls: 'bg-bom-fundo text-bom-texto' },
  faltou: { nome: 'Faltou', cls: 'bg-ruim-fundo text-ruim-texto' },
  cancelada: { nome: 'Cancelada', cls: 'bg-[#EEECE6] text-cinza' },
}
const paraCampo = (iso: string | null) => {
  if (!iso) return ''
  const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/** Sessões 1:1 com link da reunião e anotações, editáveis direto na lista. */
function Sessoes({ mentoradoId, sessoes, recarregar }: { mentoradoId: string; sessoes: Sessao[]; recarregar: () => void }) {
  const [aberta, setAberta] = useState<string | null>(null)
  const [nova, setNova] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const ordenadas = [...sessoes].sort((a, b) => (b.data ?? '9999').localeCompare(a.data ?? '9999'))
  const agora = Date.now()
  const proxima = [...sessoes].filter(s => s.data && new Date(s.data).getTime() > agora && s.status !== 'cancelada').sort((a, b) => a.data!.localeCompare(b.data!))[0]

  async function salvar(s: Sessao, campos: Partial<Sessao>) {
    const { error } = await supabase.from('sessoes').update(campos).eq('id', s.id)
    if (error) setErro(error.message); else recarregar()
  }
  async function criar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget); const v = (k: string) => String(f.get(k) || '').trim() || null
    const quando = v('data')
    if (ePasta(v('link'))) { setErro(AVISO_PASTA); return }
    const { error } = await supabase.from('sessoes').insert({ mentorado_id: mentoradoId, titulo: v('titulo') ?? 'Mentoria individual',
      data: quando ? new Date(quando).toISOString() : null, link_reuniao: v('link'), notas: v('notas'), status: quando ? 'agendada' : 'a_agendar' })
    if (error) { setErro(error.message); return }
    setNova(false); setErro(null); recarregar()
  }
  async function apagar(s: Sessao) {
    if (!window.confirm(`Apagar a sessão "${s.titulo}"? As anotações dela também são apagadas.`)) return
    await supabase.from('sessoes').delete().eq('id', s.id); setAberta(null); recarregar()
  }

  return (
    <Bloco titulo="Sessões" direita={`${sessoes.filter(s => s.status === 'realizada').length} realizadas`}>
      {proxima && (
        <div className="mb-2 flex items-center gap-3 rounded-lg bg-[#F6EEDB] p-3">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-[12px] text-ouro-escuro">Próxima sessão</span>
            <b className="truncate text-[14px]">{new Date(proxima.data!).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</b>
          </div>
          {proxima.link_reuniao && <a href={proxima.link_reuniao} target="_blank" rel="noreferrer" className="btn-primario h-9 px-3 text-[13px]">Entrar na reunião</a>}
        </div>
      )}

      {ordenadas.length === 0 && !nova && <p className="py-2 text-[13px] text-cinza">Nenhuma sessão registrada. Adicione a primeira abaixo.</p>}
      <ul className="flex flex-col">
        {ordenadas.map(s => {
          const st = STATUS_SESSAO[s.status] ?? STATUS_SESSAO.agendada
          const ab = aberta === s.id
          const d = s.data ? new Date(s.data) : null
          return (
            <li key={s.id} className="border-t border-[#F0EEE9] first:border-t-0">
              <button className="flex w-full items-center gap-3 py-2.5 text-left" aria-expanded={ab} onClick={() => setAberta(ab ? null : s.id)}>
                <span className="flex w-11 shrink-0 flex-col items-center rounded-lg bg-bandeja py-1 leading-none">
                  <b className="num text-[15px]">{d ? d.getDate() : '?'}</b>
                  <span className="text-[10px] text-cinza">{d ? d.toLocaleDateString('pt-BR', { month: 'short', year: d.getFullYear() !== new Date().getFullYear() ? '2-digit' : undefined }).replace('.', '') : 'sem data'}</span>
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[14px] font-semibold">{s.titulo}</span>
                  <span className="flex items-center gap-2 text-[12px] text-cinza">
                    {d && d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                    {s.link_reuniao && <span>com link</span>}
                    {s.notas && <span>com anotações</span>}
                  </span>
                </span>
                <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.nome}</span>
              </button>
              {ab && (
                <div className="mb-3 flex flex-col gap-2.5 rounded-lg bg-bandeja p-3">
                  <label className="flex flex-col gap-1"><span className="rotulo">Título</span>
                    <input id={`ss-t-${s.id}`} className="campo" defaultValue={s.titulo} onBlur={e => e.target.value.trim() && e.target.value !== s.titulo && salvar(s, { titulo: e.target.value.trim() })} /></label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1"><span className="rotulo">Data e hora</span>
                      <input id={`ss-d-${s.id}`} type="datetime-local" className="campo" defaultValue={paraCampo(s.data)} onBlur={e => salvar(s, { data: e.target.value ? new Date(e.target.value).toISOString() : null })} /></label>
                    <label className="flex flex-col gap-1"><span className="rotulo">Situação</span>
                      <select id={`ss-s-${s.id}`} className="campo" defaultValue={s.status} onChange={e => salvar(s, { status: e.target.value as Sessao['status'] })}>
                        {Object.entries(STATUS_SESSAO).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select></label>
                  </div>
                  <label className="flex flex-col gap-1"><span className="rotulo">Link da reunião ou da gravação</span>
                    <div className="flex gap-2">
                      <input id={`ss-l-${s.id}`} type="url" className="campo flex-1" placeholder="https://meet.google.com/..." defaultValue={s.link_reuniao ?? ''} onChange={e => e.target.setCustomValidity('')} onBlur={e => e.target.value !== (s.link_reuniao ?? '') && !recusarPasta(e.target) && salvar(s, { link_reuniao: e.target.value.trim() || null })} />
                      {s.link_reuniao && <a href={s.link_reuniao} target="_blank" rel="noreferrer" className="btn-secundario shrink-0">Abrir</a>}
                    </div></label>
                  <label className="flex flex-col gap-1"><span className="rotulo">Observações da sessão (o mentorado vê)</span>
                    <textarea id={`ss-n-${s.id}`} rows={4} className="rounded-lg border border-[#DCDAD3] bg-white p-2.5 text-[14px] outline-none focus:border-tinta" placeholder="O que foi tratado, combinados e próximos passos. Aparece na área do mentorado."
                      defaultValue={s.notas ?? ''} onBlur={e => e.target.value !== (s.notas ?? '') && salvar(s, { notas: e.target.value.trim() || null })} /></label>
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] text-cinza">Salva ao sair de cada campo. Link e observações aparecem na área do mentorado. Para notas só da equipe, use Observações do mentor.</span>
                    <button className="text-[13px] text-cinza hover:text-ruim-texto" onClick={() => apagar(s)}>Apagar sessão</button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {nova ? (
        <form onSubmit={criar} className="mt-2 flex flex-col gap-2.5 rounded-lg border border-dashed border-[#CFCBC0] p-3">
          <label className="flex flex-col gap-1"><span className="rotulo">Título</span><input id="ns-titulo" name="titulo" className="campo" placeholder="Mentoria individual" autoFocus /></label>
          <label className="flex flex-col gap-1"><span className="rotulo">Data e hora</span><input id="ns-data" name="data" type="datetime-local" className="campo" /></label>
          <label className="flex flex-col gap-1"><span className="rotulo">Link da reunião ou da gravação</span><input id="ns-link" name="link" type="url" className="campo" placeholder="https://meet.google.com/..." onChange={e => e.target.setCustomValidity('')} onBlur={e => recusarPasta(e.target)} /></label>
          <label className="flex flex-col gap-1"><span className="rotulo">Anotações</span><textarea id="ns-notas" name="notas" rows={3} className="rounded-lg border border-[#DCDAD3] bg-white p-2.5 text-[14px] outline-none focus:border-tinta" placeholder="Pauta ou observações" /></label>
          <div className="flex gap-2"><button className="btn-primario">Adicionar sessão</button><button type="button" className="btn-secundario" onClick={() => setNova(false)}>Cancelar</button></div>
        </form>
      ) : (
        <button className="btn-secundario mt-2 self-start" onClick={() => setNova(true)}>Nova sessão</button>
      )}
      {erro && <p className="pt-2 text-[13px] text-ruim-texto">Não foi possível salvar: {erro}</p>}
    </Bloco>
  )
}
