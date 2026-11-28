import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Parcela } from '@/lib/tipos'
import { dataCurta, diasAte, dinheiro, hojeISO } from '@/lib/util'
import Icone from './Icone'

export type Contrato = {
  id: string; mentorado_id: string; titulo: string; status: 'ativo' | 'quitado' | 'renegociado' | 'cancelado'
  valor_bruto: number | null; desconto: number; valor_total: number | null; entrada_valor: number | null; numero_parcelas: number
  meio: string | null; intervalo: 'mensal' | 'quinzenal' | 'semanal'; pagador: string | null; link_pagamento: string | null
  emite_nota: boolean; assinado_em: string | null; documento_url: string | null; observacoes: string | null; renegociado_de: string | null; criado_em: string
}
export type ParcelaX = Parcela & { descricao: string | null; valor_pago: number | null; meio_pago: string | null; observacao: string | null; comprovante_url: string | null }

export const MEIOS: Record<string, string> = { eduzz: 'Eduzz', pix: 'Pix', cartao: 'Cartão de crédito', boleto: 'Boleto', transferencia: 'Transferência', dinheiro: 'Dinheiro', outro: 'Outro' }
const STATUS_C: Record<Contrato['status'], { nome: string; cls: string }> = {
  ativo: { nome: 'Ativo', cls: 'bg-[#E3ECF8] text-[#1F4E85]' }, quitado: { nome: 'Quitado', cls: 'bg-bom-fundo text-bom-texto' },
  renegociado: { nome: 'Renegociado', cls: 'bg-alerta-fundo text-alerta-texto' }, cancelado: { nome: 'Cancelado', cls: 'bg-[#EEECE6] text-cinza' },
}
const num = (v: string) => { const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return isFinite(n) && v.trim() ? n : null }
const fmtNum = (v: number | null | undefined) => v == null ? '' : String(v).replace('.', ',')
const centavos = (v: number) => Math.round(v * 100) / 100
export const corParcela = (p: Parcela) => p.status === 'paga' ? '#2F8A55' : p.status === 'cancelada' ? 'transparent' : diasAte(p.vencimento) < 0 ? '#C8402F' : diasAte(p.vencimento) <= 5 ? '#E0B45C' : '#E4E1D8'

function somarData(base: string, i: number, intervalo: Contrato['intervalo']) {
  const [a, m, d] = base.split('-').map(Number)
  const dt = intervalo === 'mensal' ? new Date(a, m - 1 + i, 1) : new Date(a, m - 1, d + i * (intervalo === 'quinzenal' ? 15 : 7))
  if (intervalo === 'mensal') dt.setDate(Math.min(d, new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate()))
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

/** Resumo financeiro de um conjunto de parcelas. */
export function resumoFin(ps: ParcelaX[]) {
  const vivas = ps.filter(p => p.status !== 'cancelada')
  const recebido = vivas.filter(p => p.status === 'paga').reduce((s, p) => s + Number(p.valor_pago ?? p.valor ?? 0), 0)
  const aberto = vivas.filter(p => p.status === 'pendente').reduce((s, p) => s + Number(p.valor ?? 0), 0)
  const atrasadas = vivas.filter(p => p.status === 'pendente' && diasAte(p.vencimento) < 0)
  return { vivas, recebido, aberto, atrasadas, atraso: atrasadas.reduce((s, p) => s + Number(p.valor ?? 0), 0) }
}

export default function FinanceiroMentorado({ mentoradoId, nome, fechar }: { mentoradoId: string; nome: string; fechar: () => void }) {
  const qc = useQueryClient()
  const { data, refetch } = useQuery({
    queryKey: ['financeiro', mentoradoId],
    queryFn: async () => {
      const [c, p] = await Promise.all([
        supabase.from('contratos').select('*').eq('mentorado_id', mentoradoId).order('criado_em'),
        supabase.from('parcelas').select('*').eq('mentorado_id', mentoradoId).order('vencimento'),
      ])
      return { contratos: (c.data ?? []) as Contrato[], parcelas: (p.data ?? []) as ParcelaX[] }
    },
  })
  const [sel, setSel] = useState<string | 'novo' | null>(null)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar() }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc) }, [fechar])
  useEffect(() => { if (data && sel === null) setSel(data.contratos.filter(c => c.status === 'ativo').slice(-1)[0]?.id ?? data.contratos[data.contratos.length - 1]?.id ?? 'novo') }, [data, sel])

  const recarregar = async () => { await refetch(); qc.invalidateQueries({ queryKey: ['jornada', mentoradoId] }); qc.invalidateQueries({ queryKey: ['mentoria-resumo'] }); qc.invalidateQueries({ queryKey: ['contagens-menu'] }) }
  if (!data) return null
  const geral = resumoFin(data.parcelas)
  const contrato = data.contratos.find(c => c.id === sel)

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Financeiro de ${nome}`}>
      <button aria-label="Fechar" className="absolute inset-0 bg-[#1C1B18]/30" onClick={fechar} />
      <div className="relative flex h-full w-full max-w-[820px] flex-col bg-chao shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.5)] [animation:entrar-lado_.22s_ease-out]">
        <header className="flex flex-col gap-4 border-b border-linha bg-white px-6 pb-4 pt-5">
          <div className="flex items-start gap-3">
            <div className="flex-1"><span className="text-[12px] text-cinza">Financeiro</span><h2 className="text-[20px] font-bold">{nome}</h2></div>
            <button className="grid h-9 w-9 place-items-center rounded-lg text-cinza hover:bg-bandeja hover:text-tinta" onClick={fechar} aria-label="Fechar"><Icone nome="fechar" /></button>
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[['Contratado', dinheiro(data.contratos.filter(c => c.status !== 'cancelado' && c.status !== 'renegociado').reduce((s, c) => s + Number(c.valor_total ?? 0), 0)), 'text-tinta'],
              ['Recebido', dinheiro(geral.recebido), 'text-bom-texto'], ['A receber', dinheiro(geral.aberto), 'text-tinta'],
              ['Em atraso', geral.atrasadas.length ? `${dinheiro(geral.atraso)} (${geral.atrasadas.length})` : 'Nada', geral.atrasadas.length ? 'text-ruim-texto' : 'text-cinza']].map(([r, v, c]) => (
              <div key={r} className="flex flex-col gap-0.5 rounded-xl bg-bandeja px-3 py-2.5"><dt className="text-[11px] text-cinza">{r}</dt><dd className={`num text-[16px] font-semibold ${c}`}>{v}</dd></div>
            ))}
          </dl>
          <div className="flex gap-1 overflow-x-auto">
            {data.contratos.map(c => (
              <button key={c.id} aria-pressed={sel === c.id} onClick={() => { setSel(c.id); setErro('') }}
                className={`flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] font-semibold ring-1 ${sel === c.id ? 'bg-tinta text-white ring-tinta' : 'bg-white ring-linha hover:ring-[#CFCBC0]'}`}>
                {c.titulo}<span className={`rounded px-1.5 text-[10px] ${sel === c.id ? 'bg-white/20 text-white' : STATUS_C[c.status].cls}`}>{STATUS_C[c.status].nome}</span>
              </button>
            ))}
            <button onClick={() => setSel('novo')} aria-pressed={sel === 'novo'} className={`flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold ring-1 ring-dashed ${sel === 'novo' ? 'bg-tinta text-white ring-tinta' : 'text-cinza ring-[#CFCBC0] hover:text-tinta'}`}><Icone nome="mais" tamanho={14} />Nova negociação</button>
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
          {erro && <p className="rounded-lg bg-ruim-fundo px-3 py-2 text-[13px] text-ruim-texto">{erro}</p>}
          {aviso && <p className="rounded-lg bg-bom-fundo px-3 py-2 text-[13px] text-bom-texto">{aviso}</p>}
          {sel === 'novo' || contrato
            ? <Negociacao key={sel ?? 'x'} mentoradoId={mentoradoId} contrato={contrato ?? null} parcelas={data.parcelas.filter(p => contrato && p.contrato_id === contrato.id)}
                aoSalvar={async (id, msg) => { await recarregar(); setSel(id || null); setAviso(msg); setErro('') }} aoErro={setErro} recarregar={recarregar} />
            : null}
          {data.parcelas.some(p => !p.contrato_id) && <ParcelasSoltas parcelas={data.parcelas.filter(p => !p.contrato_id)} recarregar={recarregar} />}
        </div>
      </div>
    </div>
  )
}

/** Plano de pagamento de uma negociação: valores, entrada, parcelamento e a tabela de parcelas. */
function Negociacao({ mentoradoId, contrato, parcelas, aoSalvar, aoErro, recarregar }: {
  mentoradoId: string; contrato: Contrato | null; parcelas: ParcelaX[]; aoSalvar: (id: string, msg: string) => void; aoErro: (m: string) => void; recarregar: () => Promise<void>
}) {
  const pagas = parcelas.filter(p => p.status === 'paga')
  const entradaExistente = parcelas.find(p => p.numero === 0)
  const [f, setF] = useState(() => ({
    titulo: contrato?.titulo ?? 'Mentoria anual', status: contrato?.status ?? 'ativo',
    bruto: fmtNum(contrato?.valor_bruto ?? contrato?.valor_total), desconto: fmtNum(contrato?.desconto || null),
    entrada: fmtNum(contrato?.entrada_valor), entradaData: entradaExistente?.vencimento ?? hojeISO(), entradaMeio: entradaExistente?.meio ?? 'pix',
    n: String(contrato?.numero_parcelas ?? 12), primeira: parcelas.find(p => p.numero === 1)?.vencimento ?? '', intervalo: contrato?.intervalo ?? 'mensal',
    meio: contrato?.meio ?? 'eduzz', pagador: contrato?.pagador ?? '', link: contrato?.link_pagamento ?? '', nota: contrato?.emite_nota ?? false,
    assinado: contrato?.assinado_em ?? '', doc: contrato?.documento_url ?? '', obs: contrato?.observacoes ?? '',
  }))
  const [salvando, setSalvando] = useState(false)
  const set = (k: keyof typeof f, v: string | boolean) => setF(x => ({ ...x, [k]: v }))

  const bruto = num(f.bruto) ?? 0
  const total = Math.max(0, bruto - (num(f.desconto) ?? 0))
  const entrada = num(f.entrada) ?? 0
  const n = Math.max(1, Number(f.n) || 1)
  const pagasSemEntrada = pagas.filter(p => p.numero > 0)
  const jaPago = pagasSemEntrada.reduce((s, p) => s + Number(p.valor ?? 0), 0)
  const restantes = Math.max(1, n - pagasSemEntrada.length)
  const valorParcela = centavos((total - entrada - jaPago) / restantes)
  const previa = useMemo(() => f.primeira ? Array.from({ length: Math.min(restantes, 60) }, (_, i) => somarData(f.primeira, i, f.intervalo as Contrato['intervalo'])) : [], [f.primeira, f.intervalo, restantes])

  async function salvar(regerar: boolean) {
    if (!f.titulo.trim()) { aoErro('Dê um nome para a negociação.'); return }
    if (regerar && !total) { aoErro('Informe o valor da negociação.'); return }
    if (regerar && !f.primeira) { aoErro('Informe o vencimento da primeira parcela.'); return }
    if (regerar && entrada > total) { aoErro('A entrada é maior que o valor total.'); return }
    setSalvando(true)
    const campos = {
      mentorado_id: mentoradoId, titulo: f.titulo.trim(), status: f.status, valor_bruto: bruto || null, desconto: num(f.desconto) ?? 0, valor_total: total || null,
      entrada_valor: entrada || null, numero_parcelas: n, intervalo: f.intervalo, meio: f.meio, pagador: f.pagador.trim() || null, link_pagamento: f.link.trim() || null,
      emite_nota: f.nota, assinado_em: f.assinado || null, documento_url: f.doc.trim() || null, observacoes: f.obs.trim() || null, atualizado_em: new Date().toISOString(),
    }
    const r = contrato ? await supabase.from('contratos').update(campos).eq('id', contrato.id).select('id').single() : await supabase.from('contratos').insert(campos).select('id').single()
    if (r.error || !r.data) { setSalvando(false); aoErro(r.error?.message ?? 'Não foi possível salvar.'); return }
    const cid = r.data.id as string
    if (regerar) {
      await supabase.from('parcelas').delete().eq('contrato_id', cid).neq('status', 'paga')
      const linhas: Record<string, unknown>[] = []
      if (entrada && !(entradaExistente?.status === 'paga'))
        linhas.push({ contrato_id: cid, mentorado_id: mentoradoId, numero: 0, total: n, descricao: 'Entrada', valor: entrada, meio: f.entradaMeio, vencimento: f.entradaData })
      const valores = Array.from({ length: restantes }, () => valorParcela)
      valores[valores.length - 1] = centavos(total - entrada - jaPago - valorParcela * (restantes - 1))
      valores.forEach((v, i) => linhas.push({ contrato_id: cid, mentorado_id: mentoradoId, numero: pagasSemEntrada.length + i + 1, total: n, descricao: null,
        valor: v, meio: f.meio, vencimento: somarData(f.primeira, i, f.intervalo as Contrato['intervalo']) }))
      const { error } = await supabase.from('parcelas').insert(linhas)
      if (error) { setSalvando(false); aoErro(error.message); return }
    }
    setSalvando(false)
    aoSalvar(cid, regerar ? `Negociação salva com ${restantes} parcela${restantes > 1 ? 's' : ''}${entrada ? ' e entrada' : ''}${pagas.length ? `. As ${pagas.length} já pagas foram mantidas.` : '.'}` : 'Dados da negociação salvos.')
  }

  async function renegociar() {
    if (!contrato) return
    const aberto = parcelas.filter(p => p.status === 'pendente').reduce((s, p) => s + Number(p.valor ?? 0), 0)
    if (!window.confirm(`Renegociar "${contrato.titulo}"?\n\nAs parcelas em aberto (${dinheiro(aberto)}) serão canceladas e uma nova negociação será criada com esse saldo para você definir o novo plano. As parcelas pagas ficam como estão.`)) return
    await supabase.from('parcelas').update({ status: 'cancelada', observacao: 'Cancelada na renegociação' }).eq('contrato_id', contrato.id).eq('status', 'pendente')
    await supabase.from('contratos').update({ status: 'renegociado' }).eq('id', contrato.id)
    const { data: novo } = await supabase.from('contratos').insert({ mentorado_id: mentoradoId, titulo: `Renegociação de ${contrato.titulo.toLowerCase()}`, valor_bruto: aberto, valor_total: aberto, numero_parcelas: 6, meio: contrato.meio, intervalo: 'mensal', renegociado_de: contrato.id, pagador: contrato.pagador }).select('id').single()
    if (novo) aoSalvar(novo.id, `Saldo de ${dinheiro(aberto)} levado para a nova negociação. Defina parcelas e vencimentos e clique em salvar.`)
  }
  async function excluir() {
    if (!contrato) return
    if (!window.confirm(`Excluir "${contrato.titulo}" e todas as ${parcelas.length} parcelas dela, inclusive as pagas? Não dá para desfazer.`)) return
    await supabase.from('contratos').delete().eq('id', contrato.id); await recarregar(); aoSalvar('', 'Negociação excluída.')
  }

  const campo = 'campo'

  return <>
    <Secao titulo="Negociação" direita={contrato && <select aria-label="Situação da negociação" className="h-8 rounded-lg border border-linha bg-white px-2 text-[13px]" value={f.status} onChange={e => set('status', e.target.value)}>
      {Object.entries(STATUS_C).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}</select>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <L r="Nome"><input className={campo} value={f.titulo} onChange={e => set('titulo', e.target.value)} placeholder="Ex.: Mentoria anual" /></L>
        <L r="Quem paga"><input className={campo} value={f.pagador} onChange={e => set('pagador', e.target.value)} placeholder="Mentorado, clínica ou outra pessoa" /></L>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <L r="Valor cheio (R$)"><input className={campo} inputMode="decimal" value={f.bruto} onChange={e => set('bruto', e.target.value)} placeholder="0,00" /></L>
        <L r="Desconto (R$)"><input className={campo} inputMode="decimal" value={f.desconto} onChange={e => set('desconto', e.target.value)} placeholder="0,00" /></L>
        <div className="flex flex-col gap-1"><span className="rotulo">Valor final</span><span className="num flex h-10 items-center rounded-lg bg-[#F6EEDB] px-3 font-semibold">{dinheiro(total)}</span></div>
      </div>
    </Secao>

    <Secao titulo="Plano de pagamento">
      <div className="grid gap-3 rounded-lg bg-bandeja p-3 sm:grid-cols-3">
        <L r="Entrada (R$)"><input className={campo} inputMode="decimal" value={f.entrada} onChange={e => set('entrada', e.target.value)} placeholder="Sem entrada" /></L>
        <L r="Data da entrada"><input type="date" className={campo} value={f.entradaData} onChange={e => set('entradaData', e.target.value)} disabled={!entrada} /></L>
        <L r="Forma da entrada"><select className={campo} value={f.entradaMeio} onChange={e => set('entradaMeio', e.target.value)} disabled={!entrada}>{Object.entries(MEIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></L>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <L r="Nº de parcelas"><input type="number" min={1} max={60} className={campo} value={f.n} onChange={e => set('n', e.target.value)} /></L>
        <L r="1º vencimento"><input type="date" className={campo} value={f.primeira} onChange={e => set('primeira', e.target.value)} /></L>
        <L r="Intervalo"><select className={campo} value={f.intervalo} onChange={e => set('intervalo', e.target.value)}><option value="mensal">Mensal</option><option value="quinzenal">Quinzenal</option><option value="semanal">Semanal</option></select></L>
        <L r="Forma de pagamento"><select className={campo} value={f.meio} onChange={e => set('meio', e.target.value)}>{Object.entries(MEIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></L>
      </div>
      {total > 0 && <p className="text-[13px] text-[#4A4943]">
        {entrada ? `Entrada de ${dinheiro(entrada)} + ` : ''}{restantes} parcela{restantes > 1 ? 's' : ''} de <b>{dinheiro(valorParcela)}</b>{f.intervalo !== 'mensal' ? ` (${f.intervalo})` : ''}
        {previa.length ? `, de ${dataCurta(previa[0])} a ${dataCurta(previa[previa.length - 1])}` : ''}{pagasSemEntrada.length ? `. ${pagasSemEntrada.length} já paga${pagasSemEntrada.length > 1 ? 's' : ''} (${dinheiro(jaPago)}) ficam mantidas.` : '.'}
        {' '}Você pode ajustar valor, data e forma de cada parcela depois.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <L r="Link de pagamento"><input className={campo} type="url" value={f.link} onChange={e => set('link', e.target.value)} placeholder="https://" /></L>
        <L r="Contrato assinado em"><input type="date" className={campo} value={f.assinado} onChange={e => set('assinado', e.target.value)} /></L>
        <L r="Link do contrato"><input className={campo} type="url" value={f.doc} onChange={e => set('doc', e.target.value)} placeholder="Drive, Clicksign..." /></L>
        <label className="flex items-center gap-2 self-end pb-2 text-[14px]"><input type="checkbox" checked={f.nota} onChange={e => set('nota', e.target.checked)} className="h-4 w-4 accent-[#1C1B18]" />Emitir nota fiscal</label>
      </div>
      <L r="Observações da negociação"><textarea rows={2} className="rounded-lg border border-[#DCDAD3] bg-[#FAFAF8] p-2.5 text-[14px] outline-none focus:border-tinta" value={f.obs} onChange={e => set('obs', e.target.value)} placeholder="Combinados, condições especiais, quem autorizou o desconto" /></L>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button className="btn-primario" disabled={salvando} onClick={() => salvar(true)}>{salvando ? 'Salvando...' : contrato ? 'Salvar e refazer parcelas em aberto' : 'Criar negociação e gerar parcelas'}</button>
        {contrato && <button className="btn-secundario" disabled={salvando} onClick={() => salvar(false)}>Salvar só os dados</button>}
        {contrato && contrato.status === 'ativo' && parcelas.some(p => p.status === 'pendente') && <button className="ml-auto text-[13px] font-semibold text-ouro-escuro" onClick={renegociar}>Renegociar saldo</button>}
      </div>
    </Secao>

    {contrato && <TabelaParcelas contratoId={contrato.id} mentoradoId={mentoradoId} parcelas={parcelas} meioPadrao={f.meio} recarregar={recarregar} />}
    {contrato && <button className="self-start text-[13px] text-cinza hover:text-ruim-texto" onClick={excluir}>Excluir negociação</button>}
  </>
}

function TabelaParcelas({ contratoId, mentoradoId, parcelas, meioPadrao, recarregar }: { contratoId: string | null; mentoradoId: string; parcelas: ParcelaX[]; meioPadrao: string; recarregar: () => Promise<void> }) {
  const [aberta, setAberta] = useState<string | null>(null)
  const ordenadas = [...parcelas].sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.numero - b.numero)
  const r = resumoFin(parcelas)
  async function salvar(p: ParcelaX, campos: Partial<ParcelaX>) { await supabase.from('parcelas').update(campos).eq('id', p.id); await recarregar() }
  async function alternar(p: ParcelaX) {
    await salvar(p, p.status === 'paga' ? { status: 'pendente', pago_em: null, valor_pago: null, meio_pago: null } : { status: 'paga', pago_em: hojeISO(), valor_pago: p.valor, meio_pago: p.meio })
  }
  async function avulsa() {
    const ultima = ordenadas[ordenadas.length - 1]
    await supabase.from('parcelas').insert({ contrato_id: contratoId, mentorado_id: mentoradoId, numero: (Math.max(0, ...parcelas.map(p => p.numero)) + 1), total: ultima?.total ?? 1,
      descricao: 'Parcela avulsa', valor: ultima?.valor ?? null, meio: meioPadrao, vencimento: hojeISO() })
    await recarregar()
  }
  return (
    <Secao titulo="Parcelas" direita={<span className="text-[13px] text-cinza">{r.vivas.filter(p => p.status === 'paga').length} de {r.vivas.length} pagas</span>}>
      <div className="flex flex-wrap gap-[3px]">{ordenadas.filter(p => p.status !== 'cancelada').map(p => <span key={p.id} title={`${rotulo(p)}, ${dataCurta(p.vencimento)}`} className="h-2.5 w-6 rounded-sm" style={{ background: corParcela(p) }} />)}</div>
      <ul className="flex flex-col">
        {ordenadas.map(p => {
          const atras = p.status === 'pendente' && diasAte(p.vencimento) < 0
          const ab = aberta === p.id
          return (
            <li key={p.id} className={`border-t border-[#F0EEE9] first:border-t-0 ${p.status === 'cancelada' ? 'opacity-50' : ''}`}>
              <div className="flex items-center gap-3 py-2">
                <button aria-label={p.status === 'paga' ? 'Marcar como pendente' : 'Marcar como paga'} disabled={p.status === 'cancelada'} onClick={() => alternar(p)}
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-md ring-1 transition ${p.status === 'paga' ? 'bg-bom-texto text-white ring-bom-texto' : atras ? 'bg-ruim-fundo ring-[#F3C4BE]' : 'bg-white ring-[#CFCBC0] hover:ring-tinta'}`}>
                  {p.status === 'paga' && <Icone nome="check" tamanho={14} />}</button>
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setAberta(ab ? null : p.id)} aria-expanded={ab}>
                  <span className="w-[92px] shrink-0 text-[13px] font-semibold">{rotulo(p)}</span>
                  <span className={`num w-[76px] shrink-0 text-[13px] ${atras ? 'font-semibold text-ruim-texto' : 'text-cinza'}`}>{dataCurta(p.vencimento)}</span>
                  <span className="num w-[96px] shrink-0 text-right text-[13px] font-semibold">{dinheiro(Number(p.status === 'paga' ? p.valor_pago ?? p.valor : p.valor))}</span>
                  <span className="min-w-0 flex-1 truncate text-[12px] text-cinza">{MEIOS[p.meio_pago ?? p.meio ?? ''] ?? p.meio ?? ''}{p.status === 'paga' && p.pago_em ? `, paga em ${dataCurta(p.pago_em)}` : ''}{p.status === 'cancelada' ? ', cancelada' : ''}{atras ? `, ${-diasAte(p.vencimento)} dias em atraso` : ''}{p.observacao ? `, ${p.observacao}` : ''}</span>
                  <span className={`shrink-0 text-cinza transition ${ab ? 'rotate-90' : ''}`}>›</span>
                </button>
              </div>
              {ab && (
                <div className="mb-2 grid gap-2.5 rounded-lg bg-bandeja p-3 sm:grid-cols-3">
                  <Mini r="Descrição"><input className="campo" defaultValue={p.descricao ?? ''} placeholder={p.numero === 0 ? 'Entrada' : `Parcela ${p.numero}`} onBlur={e => salvar(p, { descricao: e.target.value.trim() || null })} /></Mini>
                  <Mini r="Vencimento"><input type="date" className="campo" defaultValue={p.vencimento} onBlur={e => e.target.value && e.target.value !== p.vencimento && salvar(p, { vencimento: e.target.value })} /></Mini>
                  <Mini r="Valor (R$)"><input className="campo" inputMode="decimal" defaultValue={fmtNum(p.valor)} onBlur={e => salvar(p, { valor: num(e.target.value) })} /></Mini>
                  <Mini r="Forma prevista"><select className="campo" defaultValue={p.meio ?? ''} onChange={e => salvar(p, { meio: e.target.value || null })}><option value="">-</option>{Object.entries(MEIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Mini>
                  <Mini r="Situação"><select className="campo" defaultValue={p.status} onChange={e => salvar(p, e.target.value === 'paga' ? { status: 'paga', pago_em: p.pago_em ?? hojeISO(), valor_pago: p.valor_pago ?? p.valor, meio_pago: p.meio_pago ?? p.meio } : { status: e.target.value as Parcela['status'] })}>
                    <option value="pendente">Em aberto</option><option value="paga">Paga</option><option value="cancelada">Cancelada</option></select></Mini>
                  {p.status === 'paga' ? <>
                    <Mini r="Pago em"><input type="date" className="campo" defaultValue={p.pago_em ?? ''} onBlur={e => salvar(p, { pago_em: e.target.value || null })} /></Mini>
                    <Mini r="Valor recebido (R$)"><input className="campo" inputMode="decimal" defaultValue={fmtNum(p.valor_pago ?? p.valor)} onBlur={e => salvar(p, { valor_pago: num(e.target.value) })} /></Mini>
                    <Mini r="Forma recebida"><select className="campo" defaultValue={p.meio_pago ?? p.meio ?? ''} onChange={e => salvar(p, { meio_pago: e.target.value || null })}><option value="">-</option>{Object.entries(MEIOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Mini>
                    <Mini r="Comprovante (link)"><input type="url" className="campo" defaultValue={p.comprovante_url ?? ''} onBlur={e => salvar(p, { comprovante_url: e.target.value.trim() || null })} /></Mini>
                  </> : <div className="sm:col-span-1" />}
                  <Mini r="Observação" cls="sm:col-span-2"><input className="campo" defaultValue={p.observacao ?? ''} placeholder="Juros, combinado de data, motivo do atraso" onBlur={e => salvar(p, { observacao: e.target.value.trim() || null })} /></Mini>
                  <div className="flex items-end justify-end sm:col-span-3"><button className="text-[13px] text-cinza hover:text-ruim-texto" onClick={async () => { if (window.confirm('Apagar esta parcela?')) { await supabase.from('parcelas').delete().eq('id', p.id); await recarregar() } }}>Apagar parcela</button></div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {!ordenadas.length && <p className="text-[13px] text-cinza">Nenhuma parcela ainda. Preencha o plano acima e gere as parcelas.</p>}
      <button className="btn-secundario self-start" onClick={avulsa}><Icone nome="mais" tamanho={14} />Parcela avulsa</button>
    </Secao>
  )
}

function ParcelasSoltas({ parcelas, recarregar }: { parcelas: ParcelaX[]; recarregar: () => Promise<void> }) {
  return <TabelaParcelas contratoId={null} mentoradoId={parcelas[0].mentorado_id} parcelas={parcelas} meioPadrao="pix" recarregar={recarregar} />
}

const rotulo = (p: ParcelaX) => p.descricao || (p.numero === 0 ? 'Entrada' : `Parcela ${p.numero}/${p.total}`)
function Secao({ titulo, direita, children }: { titulo: string; direita?: React.ReactNode; children: React.ReactNode }) {
  return <section className="flex flex-col gap-3 rounded-xl bg-white p-4 ring-1 ring-linha"><div className="flex items-center justify-between gap-2"><h3 className="text-[15px] font-bold">{titulo}</h3>{direita}</div>{children}</section>
}
function Mini({ r, children, cls = '' }: { r: string; children: React.ReactNode; cls?: string }) {
  return <label className={`flex flex-col gap-1 ${cls}`}><span className="text-[11px] text-cinza">{r}</span>{children}</label>
}

function L({ r, children, cls = '' }: { r: string; children: React.ReactNode; cls?: string }) {
  return <label className={`flex flex-col gap-1 ${cls}`}><span className="rotulo">{r}</span>{children}</label>
}
