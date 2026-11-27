import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Funil } from '@/lib/tipos'
import { dataCurta } from '@/lib/util'
import { Cabecalho, Carregando, Erro, Vazio } from '@/components/ui'
import Icone from '@/components/Icone'

const TIPOS: Record<Funil['tipo'], { nome: string; resumo: string }> = {
  qualificacao: { nome: 'Quiz de qualificação', resumo: '7 perguntas com pontuação e corte. Leva o lead qualificado ao WhatsApp.' },
  diagnostico: { nome: 'Autodiagnóstico', resumo: '31 perguntas do método. Salva as respostas para leitura antes da conversa.' },
}

type LeadResumo = { funil_id: string | null; qualificado: boolean | null; etapa: string; criado_em: string }

const enderecoPublico = (slug: string) => `${window.location.origin}/f/${slug}`
const paraSlug = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)

export default function Funis() {
  const qc = useQueryClient()
  const [novo, setNovo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState<string | null>(null)
  const [slugNovo, setSlugNovo] = useState('')
  const { data, isLoading, error } = useQuery({
    queryKey: ['funis'],
    queryFn: async () => {
      const [f, l] = await Promise.all([
        supabase.from('funis').select('*').order('criado_em'),
        supabase.from('leads').select('funil_id,qualificado,etapa,criado_em'),
      ])
      if (f.error) throw f.error
      return { funis: f.data as Funil[], leads: (l.data ?? []) as LeadResumo[] }
    },
  })
  const recarregar = () => { qc.invalidateQueries({ queryKey: ['funis'] }); qc.invalidateQueries({ queryKey: ['leads'] }) }

  async function alternar(f: Funil) {
    const { error } = await supabase.from('funis').update({ ativo: !f.ativo }).eq('id', f.id)
    if (error) setErro(error.message); else recarregar()
  }
  async function salvar(f: Funil, campos: Partial<Funil>) {
    const { error } = await supabase.from('funis').update(campos).eq('id', f.id)
    if (error) setErro(error.message); else recarregar()
  }
  async function criar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const nome = String(fd.get('nome') || '').trim()
    const slug = paraSlug(String(fd.get('slug') || nome))
    if (!nome || !slug) return
    const { error } = await supabase.from('funis').insert({ nome, slug, tipo: fd.get('tipo'), descricao: String(fd.get('descricao') || '').trim() || null, ativo: false })
    if (error) { setErro(error.code === '23505' ? 'Já existe um funil com esse endereço. Escolha outro.' : error.message); return }
    setNovo(false); setSlugNovo(''); setErro(null); recarregar()
  }
  async function apagar(f: Funil, total: number) {
    if (!window.confirm(`Apagar o funil "${f.nome}"?\n\nO endereço /f/${f.slug} deixa de funcionar. ${total ? `Os ${total} leads que vieram dele continuam no painel, sem a origem ligada.` : ''}`)) return
    await supabase.from('funis').delete().eq('id', f.id); recarregar()
  }
  async function copiar(slug: string) {
    try { await navigator.clipboard.writeText(enderecoPublico(slug)); setCopiado(slug); setTimeout(() => setCopiado(null), 1800) } catch { /* sem área de transferência */ }
  }

  if (isLoading) return <Carregando />
  if (error || !data) return <Erro erro={error} />
  const ativos = data.funis.filter(f => f.ativo).length
  const trintaDias = Date.now() - 30 * 864e5

  return (
    <>
      <Cabecalho titulo="Funis"
        frase={`${ativos} de ${data.funis.length} funis no ar. Cada lead que preenche uma página publicada entra sozinho em Leads, com o funil de origem.`}
        acoes={<button className="btn-primario" onClick={() => setNovo(v => !v)}><Icone nome="mais" tamanho={16} />Novo funil</button>} />

      {novo && (
        <form onSubmit={criar} className="cartao grid gap-3 p-5 md:grid-cols-2">
          <label className="flex flex-col gap-1"><span className="rotulo">Nome interno</span>
            <input id="fn-nome" name="nome" required className="campo" placeholder="Ex.: Quiz para anúncio de dezembro" onChange={e => setSlugNovo(paraSlug(e.target.value))} /></label>
          <label className="flex flex-col gap-1"><span className="rotulo">Endereço público</span>
            <div className="flex items-center rounded-lg border border-[#DCDAD3] bg-[#FAFAF8] pl-3 focus-within:border-tinta">
              <span className="whitespace-nowrap text-[13px] text-cinza">/f/</span>
              <input id="fn-slug" name="slug" value={slugNovo} onChange={e => setSlugNovo(paraSlug(e.target.value))} className="h-10 min-w-0 flex-1 bg-transparent px-1 outline-none" />
            </div></label>
          <fieldset className="flex flex-col gap-2 md:col-span-2">
            <legend className="rotulo pb-1">Modelo da página</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(TIPOS) as Funil['tipo'][]).map((t, i) => (
                <label key={t} className="flex cursor-pointer gap-3 rounded-xl border border-linha p-3 has-[:checked]:border-tinta has-[:checked]:bg-[#FAF8F3]">
                  <input type="radio" name="tipo" value={t} defaultChecked={i === 0} className="mt-1 accent-[#1C1B18]" />
                  <span className="flex flex-col"><b className="text-[14px]">{TIPOS[t].nome}</b><span className="text-[13px] text-cinza">{TIPOS[t].resumo}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1 md:col-span-2"><span className="rotulo">Para que serve (só a equipe vê)</span>
            <input id="fn-desc" name="descricao" className="campo" placeholder="Ex.: tráfego pago do Instagram, público de implantodontistas" /></label>
          <p className="text-[13px] text-cinza md:col-span-2">O funil nasce desligado. Publique quando o link estiver pronto para divulgar.</p>
          <div className="flex gap-2"><button className="btn-primario">Criar funil</button><button type="button" className="btn-secundario" onClick={() => setNovo(false)}>Cancelar</button></div>
        </form>
      )}
      {erro && <p className="text-[14px] text-ruim-texto">{erro}</p>}

      {data.funis.length === 0 ? <Vazio>Nenhum funil criado. Use "Novo funil" para começar.</Vazio> : (
        <div className="grid gap-4 xl:grid-cols-2">
          {data.funis.map(f => {
            const ls = data.leads.filter(l => l.funil_id === f.id)
            const recentes = ls.filter(l => new Date(l.criado_em).getTime() > trintaDias).length
            const qualif = ls.filter(l => l.qualificado).length
            const fechados = ls.filter(l => l.etapa === 'fechado').length
            const ultimo = ls.map(l => l.criado_em).sort().pop()
            return (
              <article key={f.id} className={`cartao flex flex-col overflow-hidden ${f.ativo ? '' : 'opacity-[0.92]'}`}>
                <div className="flex items-start gap-4 p-5 pb-4">
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${f.ativo ? 'bg-gradient-to-br from-[#E8CC8C] to-[#9A7A30] text-white' : 'bg-bandeja text-cinza'}`}><Icone nome="funil" tamanho={20} /></span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <label htmlFor={`fn-n-${f.id}`} className="sr-only">Nome do funil</label>
                    <input id={`fn-n-${f.id}`} defaultValue={f.nome} onBlur={e => e.target.value.trim() && e.target.value !== f.nome && salvar(f, { nome: e.target.value.trim() })}
                      className="-ml-1 rounded-md border border-transparent px-1 text-[17px] font-bold outline-none hover:border-linha focus:border-tinta" />
                    <span className="text-[13px] text-cinza">{TIPOS[f.tipo].nome}</span>
                  </div>
                  <button role="switch" aria-checked={f.ativo} aria-label={f.ativo ? 'Tirar do ar' : 'Publicar'} onClick={() => alternar(f)}
                    className="flex shrink-0 items-center gap-2 text-[13px] font-semibold">
                    <span className={f.ativo ? 'text-bom-texto' : 'text-cinza'}>{f.ativo ? 'No ar' : 'Desligado'}</span>
                    <span className={`relative h-6 w-11 rounded-full transition-colors ${f.ativo ? 'bg-bom-texto' : 'bg-[#D6D3CA]'}`}>
                      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${f.ativo ? 'left-[22px]' : 'left-0.5'}`} />
                    </span>
                  </button>
                </div>

                <div className="px-5 pb-4">
                  <label htmlFor={`fn-d-${f.id}`} className="sr-only">Descrição</label>
                  <textarea id={`fn-d-${f.id}`} rows={2} defaultValue={f.descricao ?? ''} placeholder="Para que serve este funil"
                    onBlur={e => e.target.value !== (f.descricao ?? '') && salvar(f, { descricao: e.target.value.trim() || null })}
                    className="w-full resize-none rounded-lg border border-transparent p-1 text-[14px] text-[#4A4943] outline-none hover:border-linha focus:border-tinta" />
                  <div className={`mt-2 flex items-center gap-2 rounded-lg px-3 py-2 ${f.ativo ? 'bg-[#F6EEDB]' : 'bg-bandeja'}`}>
                    <Icone nome="link" tamanho={15} className="text-cinza" />
                    <code className={`min-w-0 flex-1 truncate text-[13px] ${f.ativo ? '' : 'text-cinza line-through'}`}>{enderecoPublico(f.slug).replace(/^https?:\/\//, '')}</code>
                    <button className="text-[13px] font-semibold text-ouro-escuro hover:underline" onClick={() => copiar(f.slug)}>{copiado === f.slug ? 'Copiado' : 'Copiar'}</button>
                    <a className="text-[13px] font-semibold text-ouro-escuro hover:underline" href={`/f/${f.slug}`} target="_blank" rel="noreferrer">Abrir</a>
                  </div>
                  {!f.ativo && <p className="pt-1.5 text-[12px] text-cinza">Desligado: quem abrir o link vê um aviso de página indisponível.</p>}
                </div>

                <dl className="mt-auto grid grid-cols-4 border-t border-linha bg-[#FBFAF7] text-center">
                  {[['Leads', ls.length], ['Últimos 30 dias', recentes], [f.tipo === 'qualificacao' ? 'Qualificados' : 'Em conversa', f.tipo === 'qualificacao' ? qualif : ls.filter(l => !['novo', 'perdido'].includes(l.etapa)).length], ['Fechados', fechados]].map(([r, n], i) => (
                    <div key={r as string} className={`flex flex-col gap-0.5 px-2 py-3 ${i ? 'border-l border-linha' : ''}`}><dt className="text-[11px] text-cinza">{r}</dt><dd className="num text-[18px] font-semibold">{n}</dd></div>
                  ))}
                </dl>
                <div className="flex items-center gap-3 border-t border-linha px-5 py-2.5 text-[13px]">
                  <span className="text-cinza">{ultimo ? `Último lead em ${dataCurta(ultimo)}` : 'Nenhum lead ainda'}</span>
                  <Link to={`/leads?funil=${f.id}`} className="ml-auto font-semibold text-ouro-escuro">Ver leads</Link>
                  <button className="text-cinza hover:text-ruim-texto" onClick={() => apagar(f, ls.length)}>Apagar</button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
