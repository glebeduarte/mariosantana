import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useFrentes, usePerfis, mapaPor } from '@/lib/dados'
import { dataCurta } from '@/lib/util'
import { Avatar, Cabecalho, Carregando, Erro, Vazio } from '@/components/ui'
import Icone from '@/components/Icone'

type Reuniao = {
  id: string; titulo: string; data: string; frente_id: string | null; pauta: string | null; notas: string | null
  origem: string; status: string; transcricao: string | null; resumo: string | null; erro_msg: string | null
  duracao_min: number | null; participantes: number | null; decisoes: string[] | null; criado_em: string
}
type Item = {
  id: string; reuniao_id: string; tipo: 'tarefa' | 'evento'; titulo: string; trecho: string | null
  responsavel_id: string | null; frente_id: string | null; prazo: string | null; confianca: number | null
  recusado: boolean; derivado: boolean; tarefa_id: string | null; reuniao_criada_id: string | null; ordem: number
}

const STATUS: Record<string, { nome: string; cls: string }> = {
  rascunho: { nome: 'Sem leitura', cls: 'bg-[#EEECE6] text-cinza' },
  agendada: { nome: 'Agendada', cls: 'bg-[#E3ECF8] text-[#1F4E85]' },
  processando: { nome: 'Lendo', cls: 'bg-alerta-fundo text-alerta-texto' },
  revisao: { nome: 'Revisar', cls: 'bg-ouro-claro text-ouro-escuro' },
  importada: { nome: 'Importada', cls: 'bg-bom-fundo text-bom-texto' },
  erro: { nome: 'Erro', cls: 'bg-ruim-fundo text-ruim-texto' },
}
const ORIGEM: Record<string, string> = { arquivo: 'Arquivo enviado', texto: 'Texto colado', meet: 'Google Meet', manual: 'Registro manual' }

/** Extrai texto do arquivo no próprio navegador: txt, md, vtt, srt, docx ou pdf. */
async function textoDoArquivo(f: File): Promise<string> {
  const n = f.name.toLowerCase()
  if (/\.(txt|md|vtt|srt)$/.test(n)) return await f.text()
  if (n.endsWith('.docx')) {
    const mammoth = await import('mammoth/mammoth.browser')
    return (await mammoth.extractRawText({ arrayBuffer: await f.arrayBuffer() })).value ?? ''
  }
  if (n.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
    const doc = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise
    let out = ''
    for (let p = 1; p <= doc.numPages; p++) {
      const c = await (await doc.getPage(p)).getTextContent()
      out += c.items.map(i => ('str' in i ? i.str : '')).join(' ') + '\n'
    }
    return out
  }
  throw new Error('Formato não suportado. Use txt, vtt, srt, docx ou pdf.')
}

/** Chama a leitura por IA e grava resumo, decisões e itens propostos na reunião. */
async function lerComIA(reuniaoId: string, texto: string, pessoas: { id: string; nome: string }[], frentes: { id: string; nome: string }[]) {
  await supabase.from('reunioes').update({ status: 'processando', erro_msg: null }).eq('id', reuniaoId)
  const { data: res, error } = await supabase.functions.invoke('ler-reuniao', { body: { texto } })
  let msg = res?.error as string | undefined
  if (error && !msg) {
    try { msg = (await (error as { context?: Response }).context?.json())?.error } catch { /* sem corpo */ }
    msg = msg ?? error.message
  }
  if (msg) { await supabase.from('reunioes').update({ status: 'erro', erro_msg: msg }).eq('id', reuniaoId); return msg }
  const acha = (lista: { id: string; nome: string }[], nome?: string | null) =>
    nome ? lista.find(x => x.nome.toLowerCase().includes(String(nome).toLowerCase().split(' ')[0]))?.id ?? null : null
  await supabase.from('reuniao_itens').delete().eq('reuniao_id', reuniaoId).eq('derivado', false)
  const itens = (res.itens ?? []).map((i: { tipo: string; titulo: string; trecho: string | null; responsavel: string | null; frente: string | null; prazo: string | null; confianca: number | null }, ordem: number) => ({
    reuniao_id: reuniaoId, tipo: i.tipo, titulo: i.titulo, trecho: i.trecho, prazo: i.prazo, confianca: i.confianca, ordem,
    responsavel_id: acha(pessoas, i.responsavel), frente_id: acha(frentes, i.frente),
  }))
  if (itens.length) await supabase.from('reuniao_itens').insert(itens)
  await supabase.from('reunioes').update({ status: 'revisao', resumo: res.resumo, duracao_min: res.duracao_min, participantes: res.participantes, decisoes: res.decisoes ?? [] }).eq('id', reuniaoId)
  return null
}

export default function Reunioes() {
  const qc = useQueryClient()
  const { data: frentes } = useFrentes()
  const { data: perfis } = usePerfis()
  const mFrentes = mapaPor(frentes)
  const mPerfis = mapaPor(perfis)
  const [sel, setSel] = useState<string | null>(null)
  const [historico, setHistorico] = useState(false)
  const [nova, setNova] = useState<null | { texto: string; arquivo: string; origem: string; aviso?: string }>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const [msg, setMsg] = useState('')
  const [lendo, setLendo] = useState('')
  const [verTranscricao, setVerTranscricao] = useState(false)
  const arquivoRef = useRef<HTMLInputElement>(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['reunioes'],
    queryFn: async () => {
      const [r, i] = await Promise.all([
        supabase.from('reunioes').select('*').order('data', { ascending: false }),
        supabase.from('reuniao_itens').select('*').order('ordem'),
      ])
      if (r.error) throw r.error
      return { reunioes: r.data as Reuniao[], itens: (i.data ?? []) as Item[] }
    },
  })
  const recarregar = () => qc.invalidateQueries({ queryKey: ['reunioes'] })
  const selecionada = data?.reunioes.find(r => r.id === sel) ?? data?.reunioes.find(r => new Date(r.data) <= new Date()) ?? data?.reunioes[0] ?? null
  useEffect(() => { setEditando(null); setVerTranscricao(false) }, [selecionada?.id])

  if (isLoading) return <Carregando />
  if (error || !data) return <Erro erro={error} />
  const itens = data.itens.filter(i => i.reuniao_id === selecionada?.id)
  const pendentes = itens.filter(i => !i.derivado && !i.recusado)
  const decisoes = selecionada?.decisoes ?? []
  const contaItens = (id: string) => data.itens.filter(i => i.reuniao_id === id).length
  const agora = Date.now()
  const proximas = data.reunioes.filter(r => new Date(r.data).getTime() > agora).length
  const aRevisar = data.reunioes.filter(r => r.status === 'revisao').length

  async function arquivoEscolhido(f?: File | null) {
    if (!f) return
    setLendo('Extraindo o texto do arquivo...')
    try { const t = await textoDoArquivo(f); setNova({ texto: t, arquivo: f.name, origem: 'arquivo' }) }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Não foi possível ler este arquivo.') }
    setLendo('')
  }
  function atualizaItem(id: string, campos: Partial<Item>) {
    qc.setQueryData(['reunioes'], (d: typeof data) => d && { ...d, itens: d.itens.map(i => i.id === id ? { ...i, ...campos } : i) })
    supabase.from('reuniao_itens').update(campos).eq('id', id).then(() => {})
  }
  async function salvarReuniao(campos: Partial<Reuniao>) {
    if (!selecionada) return
    await supabase.from('reunioes').update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', selecionada.id); recarregar()
  }
  async function excluir(r: Reuniao) {
    if (!window.confirm(`Apagar a reunião "${r.titulo}" e os itens propostos? As tarefas já importadas continuam no quadro.`)) return
    await supabase.from('reunioes').delete().eq('id', r.id); if (sel === r.id) setSel(null); recarregar()
  }
  async function recusarTodas() {
    if (!pendentes.length) return
    await supabase.from('reuniao_itens').update({ recusado: true }).in('id', pendentes.map(i => i.id))
    setMsg('Todas as sugestões foram recusadas. Nada foi para o quadro.'); recarregar()
  }
  async function importar(lista: Item[]) {
    if (!lista.length || !selecionada) return
    let tarefas = 0, compromissos = 0
    for (const i of lista) {
      if (i.tipo === 'evento') {
        const { data: r } = await supabase.from('reunioes').insert({ titulo: i.titulo, data: i.prazo ? `${i.prazo}T12:00:00` : new Date().toISOString(), frente_id: i.frente_id, status: 'agendada', origem: 'manual', pauta: i.trecho ? `Combinado na reunião "${selecionada.titulo}": ${i.trecho}` : null }).select('id').single()
        if (r) { compromissos++; await supabase.from('reuniao_itens').update({ derivado: true, reuniao_criada_id: r.id }).eq('id', i.id) }
      } else {
        const { data: t, error: e } = await supabase.from('tarefas').insert({ titulo: i.titulo, frente_id: i.frente_id, responsavel_id: i.responsavel_id, prazo: i.prazo,
          descricao: i.trecho ? `Da reunião "${selecionada.titulo}" (${dataCurta(selecionada.data)}):\n"${i.trecho}"` : `Da reunião "${selecionada.titulo}"`, origem_tipo: 'reuniao', origem_id: selecionada.id }).select('id').single()
        if (e) { setMsg(e.message); continue }
        if (t) { tarefas++; await supabase.from('reuniao_itens').update({ derivado: true, tarefa_id: t.id }).eq('id', i.id) }
      }
    }
    if (tarefas || compromissos) {
      await supabase.from('reunioes').update({ status: 'importada' }).eq('id', selecionada.id)
      setMsg([tarefas && `${tarefas} tarefa${tarefas > 1 ? 's' : ''} criada${tarefas > 1 ? 's' : ''} no quadro`, compromissos && `${compromissos} reunião${compromissos > 1 ? 'ões' : ''} agendada${compromissos > 1 ? 's' : ''}`].filter(Boolean).join(' e ') + '.')
    }
    recarregar(); qc.invalidateQueries({ queryKey: ['tarefas'] })
  }
  async function reprocessar() {
    if (!selecionada?.transcricao) return
    setMsg('')
    recarregar()
    const erro = await lerComIA(selecionada.id, selecionada.transcricao, perfis ?? [], frentes ?? [])
    if (erro) setMsg(erro)
    recarregar()
  }

  return (
    <>
      <Cabecalho titulo="Reuniões"
        frase={`Envie a transcrição e a IA devolve resumo, decisões e tarefas para você revisar. ${aRevisar ? `${aRevisar} aguardando revisão.` : ''}${proximas ? ` ${proximas} agendada${proximas > 1 ? 's' : ''}.` : ''}`}
        acoes={<>
          <button className={`btn-secundario ${historico ? 'border-tinta' : ''}`} aria-pressed={historico} onClick={() => setHistorico(v => !v)}><Icone nome="lista" tamanho={16} />Histórico</button>
          <button className="btn-primario" onClick={() => setNova({ texto: '', arquivo: '', origem: 'texto' })}><Icone nome="mais" tamanho={16} />Nova reunião</button>
        </>} />
      {msg && <p className="flex items-center gap-3 rounded-xl bg-ouro-claro px-4 py-2.5 text-[14px] text-ouro-escuro">{msg}<button className="ml-auto" aria-label="Fechar aviso" onClick={() => setMsg('')}><Icone nome="fechar" tamanho={15} /></button></p>}

      {historico ? (
        <div className="cartao overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead><tr className="text-left text-[13px] text-cinza"><th className="px-4 py-3 font-medium">Reunião</th><th className="px-2 font-medium">Data</th><th className="px-2 font-medium">Frente</th><th className="px-2 font-medium">Origem</th><th className="px-2 font-medium">Itens</th><th className="px-2 font-medium">Situação</th><th /></tr></thead>
            <tbody>{data.reunioes.map(r => (
              <tr key={r.id} className="border-t border-[#F0EEE9] hover:bg-[#FBFAF7]">
                <td className="px-4 py-3 font-semibold">{r.titulo}</td>
                <td className="num px-2">{dataCurta(r.data)}</td>
                <td className="px-2">{r.frente_id ? mFrentes.get(r.frente_id)?.nome : '-'}</td>
                <td className="px-2 text-cinza">{ORIGEM[r.origem] ?? r.origem}</td>
                <td className="num px-2">{contaItens(r.id)}</td>
                <td className="px-2"><span className={`rounded-md px-2 py-0.5 text-[12px] font-semibold ${(STATUS[r.status] ?? STATUS.rascunho).cls}`}>{(STATUS[r.status] ?? STATUS.rascunho).nome}</span></td>
                <td className="whitespace-nowrap px-4 text-right">
                  <button className="font-semibold text-ouro-escuro" onClick={() => { setSel(r.id); setHistorico(false) }}>Abrir</button>
                  <button className="ml-4 text-cinza hover:text-ruim-texto" onClick={() => excluir(r)}>Excluir</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
          {data.reunioes.length === 0 && <Vazio>Nenhuma reunião registrada.</Vazio>}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            {/* Envio da transcrição */}
            <section onDragOver={e => { e.preventDefault(); setArrastando(true) }} onDragLeave={() => setArrastando(false)}
              onDrop={e => { e.preventDefault(); setArrastando(false); arquivoEscolhido(e.dataTransfer.files?.[0]) }}
              className={`flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${arrastando ? 'border-ouro bg-[#F6EEDB]' : 'border-[#D6D3CA] bg-white'}`}>
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-[#E8CC8C] to-[#9A7A30] text-white shadow-[0_10px_24px_-12px_rgba(154,122,48,0.8)]"><Icone nome="reunioes" tamanho={26} /></span>
              <h2 className="text-[18px] font-bold">Arraste a transcrição da reunião</h2>
              <p className="max-w-[44ch] text-[14px] text-cinza">TXT, VTT, SRT, DOCX ou PDF. O texto é extraído aqui no navegador e lido pela IA.</p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button className="btn-primario" onClick={() => arquivoRef.current?.click()}>Selecionar arquivo</button>
                <button className="btn-secundario" onClick={() => setNova({ texto: '', arquivo: '', origem: 'texto' })}>Colar transcrição</button>
                <button className="btn-secundario" onClick={() => setNova({ texto: '', arquivo: '', origem: 'meet', aviso: 'No Google Meet, abra a reunião gravada, baixe ou copie a transcrição gerada e cole aqui.' })}>Do Google Meet</button>
              </div>
              {lendo && <p className="text-[13px] text-ouro-escuro">{lendo}</p>}
              <input ref={arquivoRef} type="file" hidden accept=".txt,.md,.vtt,.srt,.docx,.pdf" onChange={e => { arquivoEscolhido(e.target.files?.[0]); e.target.value = '' }} />
            </section>

            {/* Resumo da reunião escolhida */}
            <section className="cartao flex flex-col gap-3 p-5">
              {selecionada ? <>
                <div className="flex items-start gap-3">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[13px] text-cinza">{new Date(selecionada.data).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })}{selecionada.frente_id ? `, ${mFrentes.get(selecionada.frente_id)?.nome}` : ''}</span>
                    <label htmlFor="rn-titulo" className="sr-only">Título</label>
                    <input key={selecionada.id} id="rn-titulo" defaultValue={selecionada.titulo} onBlur={e => e.target.value.trim() && e.target.value !== selecionada.titulo && salvarReuniao({ titulo: e.target.value.trim() })}
                      className="-ml-1 rounded-md border border-transparent px-1 text-[20px] font-bold outline-none hover:border-linha focus:border-tinta" />
                  </div>
                  <span className={`shrink-0 rounded-md px-2 py-0.5 text-[12px] font-semibold ${(STATUS[selecionada.status] ?? STATUS.rascunho).cls}`}>{(STATUS[selecionada.status] ?? STATUS.rascunho).nome}</span>
                </div>
                <dl className="grid grid-cols-4 overflow-hidden rounded-xl bg-bandeja text-center">
                  {[['Duração', selecionada.duracao_min ? `${selecionada.duracao_min} min` : '-'], ['Participantes', selecionada.participantes ?? '-'], ['Decisões', decisoes.length], ['Itens', itens.length]].map(([r, v], i) => (
                    <div key={r as string} className={`flex flex-col gap-0.5 px-2 py-3 ${i ? 'border-l border-[#E4E1D8]' : ''}`}><dt className="text-[11px] text-cinza">{r}</dt><dd className="num text-[18px] font-semibold">{v}</dd></div>
                  ))}
                </dl>
                {selecionada.status === 'processando' && <p className="text-[14px] text-alerta-texto">A IA está lendo a transcrição. Isso leva até um minuto.</p>}
                {selecionada.erro_msg && <p className="rounded-lg bg-ruim-fundo px-3 py-2 text-[13px] text-ruim-texto">{selecionada.erro_msg}</p>}
                {selecionada.resumo && <p className="max-w-[72ch] text-[14px] leading-relaxed text-[#36352F]">{selecionada.resumo}</p>}
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-[14px] font-bold">Decisões registradas</h3>
                  {decisoes.length ? (
                    <ol className="flex flex-col gap-1.5">{decisoes.map((d, i) => (
                      <li key={i} className="flex gap-2.5 text-[14px]"><span className="num grid h-5 w-5 shrink-0 place-items-center rounded-full bg-ouro-claro text-[11px] font-bold text-ouro-escuro">{i + 1}</span>{d}</li>
                    ))}</ol>
                  ) : <p className="text-[13px] text-cinza">{selecionada.transcricao ? 'Nenhuma decisão explícita nesta reunião.' : 'Envie a transcrição para registrar as decisões.'}</p>}
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="flex flex-col gap-1"><span className="rotulo">Pauta</span>
                    <textarea key={`p-${selecionada.id}`} id="rn-pauta" rows={3} defaultValue={selecionada.pauta ?? ''} onBlur={e => e.target.value !== (selecionada.pauta ?? '') && salvarReuniao({ pauta: e.target.value || null })}
                      className="rounded-lg border border-[#DCDAD3] bg-[#FAFAF8] p-2.5 text-[14px] outline-none focus:border-tinta" placeholder="O que precisa ser tratado" /></label>
                  <label className="flex flex-col gap-1"><span className="rotulo">Anotações</span>
                    <textarea key={`n-${selecionada.id}`} id="rn-notas" rows={3} defaultValue={selecionada.notas ?? ''} onBlur={e => e.target.value !== (selecionada.notas ?? '') && salvarReuniao({ notas: e.target.value || null })}
                      className="rounded-lg border border-[#DCDAD3] bg-[#FAFAF8] p-2.5 text-[14px] outline-none focus:border-tinta" placeholder="Observações da equipe" /></label>
                </div>
                <div className="flex flex-wrap items-center gap-3 border-t border-linha pt-3 text-[13px]">
                  {selecionada.transcricao && <button className="font-semibold text-ouro-escuro" onClick={() => setVerTranscricao(v => !v)}>{verTranscricao ? 'Esconder transcrição' : 'Ver transcrição'}</button>}
                  {selecionada.transcricao && selecionada.status !== 'processando' && <button className="text-cinza hover:text-tinta" onClick={reprocessar}>Ler de novo com IA</button>}
                  {!selecionada.transcricao && <button className="font-semibold text-ouro-escuro" onClick={() => setNova({ texto: '', arquivo: '', origem: 'texto' })}>Enviar transcrição</button>}
                  <button className="ml-auto text-cinza hover:text-ruim-texto" onClick={() => excluir(selecionada)}>Excluir reunião</button>
                </div>
                {verTranscricao && <pre className="max-h-[320px] overflow-y-auto whitespace-pre-wrap rounded-lg bg-bandeja p-3 font-sans text-[13px] leading-relaxed text-[#4A4943]">{selecionada.transcricao}</pre>}
              </> : <Vazio>Nenhuma reunião registrada ainda. Envie a primeira transcrição ao lado.</Vazio>}
            </section>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[2fr_3fr]">
            {/* Biblioteca */}
            <section className="cartao flex flex-col p-4">
              <h2 className="px-1 pb-2 text-base font-bold">Biblioteca de reuniões</h2>
              <div className="flex max-h-[620px] flex-col gap-1 overflow-y-auto">
                {data.reunioes.map(r => {
                  const st = STATUS[r.status] ?? STATUS.rascunho
                  const ativa = r.id === selecionada?.id
                  return (
                    <button key={r.id} onClick={() => setSel(r.id)} aria-pressed={ativa}
                      className={`flex items-center gap-3 rounded-xl p-2.5 text-left transition ${ativa ? 'bg-[#F6EEDB] ring-1 ring-[#E2CD9B]' : 'hover:bg-bandeja'}`}>
                      <span className="flex w-11 shrink-0 flex-col items-center rounded-lg bg-white py-1 leading-none ring-1 ring-linha">
                        <b className="num text-[15px]">{new Date(r.data).getDate()}</b>
                        <span className="text-[10px] text-cinza">{new Date(r.data).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}</span>
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <b className="truncate text-[14px]">{r.titulo}</b>
                        <span className="truncate text-[12px] text-cinza">{ORIGEM[r.origem] ?? r.origem}{r.duracao_min ? `, ${r.duracao_min} min` : ''}{contaItens(r.id) ? `, ${contaItens(r.id)} itens` : ''}</span>
                      </span>
                      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.nome}</span>
                    </button>
                  )
                })}
                {data.reunioes.length === 0 && <p className="p-2 text-[13px] text-cinza">Nenhuma reunião registrada.</p>}
              </div>
            </section>

            {/* Revisão dos itens propostos */}
            <section className="cartao flex flex-col p-4">
              <div className="flex flex-wrap items-center gap-2 px-1 pb-3">
                <div className="flex flex-1 flex-col"><h2 className="text-base font-bold">Tarefas propostas pela IA</h2><span className="text-[13px] text-cinza">Nada entra no quadro sem a sua confirmação.</span></div>
                <button className="btn-secundario" disabled={!pendentes.length} onClick={recusarTodas}>Recusar todas</button>
                <button className="btn-primario" disabled={!pendentes.length} onClick={() => importar(pendentes)}>Importar {pendentes.length} {pendentes.length === 1 ? 'item' : 'itens'}</button>
              </div>
              <div className="flex flex-col gap-2">
                {itens.map(i => {
                  const fr = i.frente_id ? mFrentes.get(i.frente_id) : undefined
                  const pe = i.responsavel_id ? mPerfis.get(i.responsavel_id) : undefined
                  const conf = Math.round((i.confianca ?? 0) * 100)
                  return (
                    <article key={i.id} className={`flex flex-col gap-2 rounded-xl border p-3 transition ${i.derivado ? 'border-[#CFE6D7] bg-[#F4FAF6]' : i.recusado ? 'border-linha bg-bandeja opacity-60' : 'border-linha bg-white'}`}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${i.tipo === 'evento' ? 'bg-[#E3ECF8] text-[#1F4E85]' : 'bg-[#EEECE6] text-[#4A4943]'}`}>{i.tipo === 'evento' ? 'Compromisso' : 'Tarefa'}</span>
                        {fr && <span className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1" style={{ color: fr.cor, boxShadow: `inset 0 0 0 1px ${fr.cor}55` }}>{fr.nome}</span>}
                        {i.derivado && <span className="rounded-md bg-bom-fundo px-1.5 py-0.5 text-[11px] font-semibold text-bom-texto">{i.tipo === 'evento' ? 'Agendada' : 'No quadro'}</span>}
                        {i.recusado && !i.derivado && <span className="rounded-md bg-[#EEECE6] px-1.5 py-0.5 text-[11px] font-semibold text-cinza">Recusada</span>}
                        <span className="ml-auto text-[12px] text-cinza">{i.prazo ? dataCurta(i.prazo) : 'sem prazo'}</span>
                      </div>
                      <b className="text-[14px]">{i.titulo}</b>
                      {i.trecho && <blockquote className="border-l-2 border-[#E2CD9B] pl-2.5 text-[13px] italic text-[#4A4943]">{i.trecho}</blockquote>}
                      {editando === i.id ? (
                        <div className="flex flex-col gap-2 rounded-lg bg-bandeja p-2.5">
                          <label className="sr-only" htmlFor={`it-t-${i.id}`}>Título</label>
                          <input id={`it-t-${i.id}`} className="campo" defaultValue={i.titulo} onBlur={e => e.target.value.trim() && atualizaItem(i.id, { titulo: e.target.value.trim() })} />
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            <select aria-label="Responsável" className="campo" value={i.responsavel_id ?? ''} onChange={e => atualizaItem(i.id, { responsavel_id: e.target.value || null })}>
                              <option value="">Sem responsável</option>{perfis?.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
                            <select aria-label="Frente" className="campo" value={i.frente_id ?? ''} onChange={e => atualizaItem(i.id, { frente_id: e.target.value || null })}>
                              <option value="">Sem frente</option>{frentes?.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</select>
                            <input aria-label="Prazo" type="date" className="campo" value={i.prazo ?? ''} onChange={e => atualizaItem(i.id, { prazo: e.target.value || null })} />
                            <select aria-label="Tipo" className="campo" value={i.tipo} onChange={e => atualizaItem(i.id, { tipo: e.target.value as Item['tipo'] })}>
                              <option value="tarefa">Tarefa</option><option value="evento">Compromisso</option></select>
                          </div>
                          <div className="flex gap-2">
                            <button className="btn-secundario h-8 text-[13px]" onClick={() => setEditando(null)}>Concluir edição</button>
                            <button className="ml-auto text-[13px] text-cinza hover:text-ruim-texto" onClick={async () => { await supabase.from('reuniao_itens').delete().eq('id', i.id); recarregar() }}>Apagar item</button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex min-w-[150px] flex-1 flex-col gap-1">
                            <span className="text-[11px] text-cinza">Confiança da IA <b className="text-tinta">{i.confianca == null ? '-' : `${conf}%`}</b></span>
                            <span className="h-1.5 w-full max-w-[180px] overflow-hidden rounded-full bg-[#EEECE6]"><span className="block h-full rounded-full" style={{ width: `${i.confianca == null ? 0 : conf}%`, background: conf >= 85 ? '#2F8A55' : conf >= 70 ? '#B7791F' : '#C8402F' }} /></span>
                          </div>
                          {pe ? <span title={pe.nome}><Avatar id={pe.id} nome={pe.nome} tamanho={26} /></span> : <span className="text-[12px] text-cinza">Sem responsável</span>}
                          {!i.derivado && (i.recusado
                            ? <button className="btn-secundario h-8 text-[13px]" onClick={() => atualizaItem(i.id, { recusado: false })}>Restaurar</button>
                            : <>
                              <button className="btn-secundario h-8 text-[13px]" onClick={() => setEditando(i.id)}>Editar</button>
                              <button className="btn-secundario h-8 px-2.5 text-[13px]" aria-label="Recusar" title="Recusar" onClick={() => atualizaItem(i.id, { recusado: true })}><Icone nome="fechar" tamanho={14} /></button>
                              <button className="btn-primario h-8 text-[13px]" onClick={() => importar([i])}>Importar</button>
                            </>)}
                        </div>
                      )}
                    </article>
                  )
                })}
                {itens.length === 0 && <p className="px-1 py-6 text-center text-[13px] text-cinza">{selecionada ? (selecionada.transcricao ? 'Nenhum item proposto para esta reunião.' : 'Esta reunião ainda não tem transcrição lida.') : 'Escolha uma reunião na biblioteca.'}</p>}
              </div>
            </section>
          </div>
        </>
      )}

      {nova && <NovaReuniao inicial={nova} fechar={() => setNova(null)} pronta={id => { setNova(null); setSel(id); setHistorico(false); recarregar() }} avisar={setMsg} />}
    </>
  )
}

function NovaReuniao({ inicial, fechar, pronta, avisar }: {
  inicial: { texto: string; arquivo: string; origem: string; aviso?: string }; fechar: () => void; pronta: (id: string) => void; avisar: (m: string) => void
}) {
  const { data: frentes } = useFrentes()
  const { data: perfis } = usePerfis()
  const agora = new Date(); agora.setMinutes(agora.getMinutes() - agora.getTimezoneOffset())
  const [titulo, setTitulo] = useState('')
  const [quando, setQuando] = useState(agora.toISOString().slice(0, 16))
  const [frente, setFrente] = useState('')
  const [texto, setTexto] = useState(inicial.texto)
  const [arquivo, setArquivo] = useState(inicial.arquivo)
  const [estado, setEstado] = useState('')
  const [erro, setErro] = useState('')
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !estado) fechar() }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc) }, [fechar, estado])

  async function salvar(ler: boolean) {
    setErro('')
    if (ler && texto.trim().length < 20) { setErro('Cole a transcrição ou envie um arquivo antes de pedir a leitura.'); return }
    setEstado(ler ? 'Lendo a reunião com IA...' : 'Salvando...')
    const futura = new Date(quando).getTime() > Date.now()
    const { data: r, error } = await supabase.from('reunioes').insert({
      titulo: titulo.trim() || (arquivo ? arquivo.replace(/\.[^.]+$/, '') : 'Reunião sem título'), data: new Date(quando).toISOString(), frente_id: frente || null,
      origem: texto.trim() ? (inicial.origem === 'arquivo' && arquivo ? 'arquivo' : inicial.origem === 'meet' ? 'meet' : 'texto') : 'manual',
      status: ler ? 'processando' : futura && !texto.trim() ? 'agendada' : 'rascunho', transcricao: texto.trim() || null,
    }).select('id').single()
    if (error || !r) { setErro(error?.message ?? 'Não foi possível registrar a reunião.'); setEstado(''); return }
    if (ler) {
      const msg = await lerComIA(r.id, texto, perfis ?? [], frentes ?? [])
      if (msg) avisar(`A reunião foi salva, mas a leitura falhou: ${msg}`)
    }
    pronta(r.id)
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Nova reunião">
      <button aria-label="Fechar" className="absolute inset-0 bg-[#1C1B18]/30" onClick={() => !estado && fechar()} />
      <div className="relative flex h-full w-full max-w-[560px] flex-col gap-4 overflow-y-auto bg-white p-6 shadow-[-24px_0_60px_-30px_rgba(0,0,0,0.5)] [animation:entrar-lado_.22s_ease-out]">
        <div className="flex items-start gap-3">
          <div className="flex-1"><h2 className="text-[20px] font-bold">Nova reunião</h2><p className="text-[13px] text-cinza">A IA só sugere. Você revisa antes de qualquer coisa ir para o quadro.</p></div>
          <button className="grid h-9 w-9 place-items-center rounded-lg text-cinza hover:bg-bandeja" onClick={fechar} disabled={!!estado} aria-label="Fechar"><Icone nome="fechar" /></button>
        </div>
        {inicial.aviso && <p className="rounded-lg bg-[#E3ECF8] px-3 py-2 text-[13px] text-[#1F4E85]">{inicial.aviso}</p>}
        <label className="flex flex-col gap-1"><span className="rotulo">Título</span><input id="nr-titulo" className="campo" value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ex.: Alinhamento semanal da equipe" /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1"><span className="rotulo">Data e hora</span><input id="nr-data" type="datetime-local" className="campo" value={quando} onChange={e => setQuando(e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className="rotulo">Frente</span><select id="nr-frente" className="campo" value={frente} onChange={e => setFrente(e.target.value)}><option value="">Geral</option>{frentes?.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></label>
        </div>
        <label className="flex flex-col gap-1"><span className="rotulo">Arquivo da transcrição (txt, vtt, srt, docx ou pdf)</span>
          <input id="nr-arquivo" type="file" accept=".txt,.md,.vtt,.srt,.docx,.pdf" className="text-[13px] file:mr-3 file:rounded-lg file:border-0 file:bg-bandeja file:px-3 file:py-2 file:text-[13px] file:font-semibold"
            onChange={async e => { const f = e.target.files?.[0]; if (!f) return; setEstado('Extraindo o texto...'); try { setTexto(await textoDoArquivo(f)); setArquivo(f.name) } catch (x) { setErro(x instanceof Error ? x.message : 'Não foi possível ler este arquivo.') } setEstado('') }} /></label>
        <label className="flex flex-1 flex-col gap-1"><span className="rotulo">Transcrição {arquivo && <span className="ml-1 rounded bg-bom-fundo px-1.5 text-bom-texto">{arquivo}</span>}</span>
          <textarea id="nr-texto" className="min-h-[220px] flex-1 rounded-lg border border-[#DCDAD3] bg-[#FAFAF8] p-3 text-[14px] outline-none focus:border-tinta" value={texto} onChange={e => setTexto(e.target.value)} placeholder="Cole aqui a transcrição. Para só agendar a reunião, deixe em branco." /></label>
        {erro && <p className="rounded-lg bg-ruim-fundo px-3 py-2 text-[13px] text-ruim-texto">{erro}</p>}
        {estado && <p className="text-[13px] text-ouro-escuro">{estado}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primario" disabled={!!estado || texto.trim().length < 20} onClick={() => salvar(true)}>Ler reunião com IA</button>
          <button className="btn-secundario" disabled={!!estado} onClick={() => salvar(false)}>{texto.trim() ? 'Salvar sem ler' : 'Agendar reunião'}</button>
          <button className="ml-auto text-[13px] text-cinza" onClick={fechar} disabled={!!estado}>Cancelar</button>
        </div>
      </div>
    </div>
  )
}
