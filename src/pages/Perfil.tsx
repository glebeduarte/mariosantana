import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'

/** Cadastro do mentorado ou aluno: dados pessoais, profissionais, endereço e senha. Tema escuro da área de membros. */

export interface Cadastro {
  user_id: string
  nome_completo: string | null; nome_preferido: string | null; data_nascimento: string | null; cpf: string | null
  telefone: string | null; instagram: string | null; especialidade: string | null; cro: string | null; cro_uf: string | null; clinica: string | null
  cep: string | null; logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null; cidade: string | null; uf: string | null
  atualizado_em?: string
}
type Campos = Omit<Cadastro, 'user_id' | 'atualizado_em'>
const VAZIO: Campos = {
  nome_completo: '', nome_preferido: '', data_nascimento: '', cpf: '', telefone: '', instagram: '', especialidade: '', cro: '', cro_uf: '', clinica: '',
  cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '',
}

export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO']

const digitos = (v: string) => v.replace(/\D/g, '')
export const mascaraCPF = (v: string) => digitos(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2')
export const mascaraTelefone = (v: string) => {
  const d = digitos(v).slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}
const mascaraCEP = (v: string) => digitos(v).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2')

function cpfValido(v: string) {
  const d = digitos(v)
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r }
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
}

export default function Perfil() {
  const { sessao, perfil } = useAuth()
  const qc = useQueryClient()
  const uid = sessao?.user.id
  const { data, isLoading } = useQuery({
    queryKey: ['meu-cadastro', uid],
    enabled: !!uid,
    queryFn: async () => {
      const [c, m] = await Promise.all([
        supabase.from('cadastros').select('*').eq('user_id', uid!).maybeSingle(),
        supabase.from('mentorados').select('nome,telefone,cidade,especialidade').eq('perfil_id', uid!).maybeSingle(),
      ])
      return { cadastro: c.data as Cadastro | null, mentorado: m.data as { nome: string; telefone: string | null; cidade: string | null; especialidade: string | null } | null }
    },
  })

  const [f, setF] = useState<Campos>(VAZIO)
  const [original, setOriginal] = useState<string>('')
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null)
  const [buscandoCep, setBuscandoCep] = useState(false)

  useEffect(() => {
    if (!data) return
    const c = data.cadastro
    const m = data.mentorado
    const base: Campos = c
      ? Object.fromEntries(Object.keys(VAZIO).map(k => [k, (c as unknown as Record<string, string | null>)[k] ?? ''])) as unknown as Campos
      : { ...VAZIO, nome_completo: m?.nome ?? perfil?.nome ?? '', telefone: mascaraTelefone(m?.telefone ?? ''), cidade: m?.cidade ?? '', especialidade: m?.especialidade ?? '' }
    setF(base)
    setOriginal(JSON.stringify(c ? base : VAZIO))
  }, [data, perfil?.nome])

  const muda = (k: keyof Campos) => (v: string) => { setF(x => ({ ...x, [k]: v })); setMsg(null) }
  const alterado = JSON.stringify(f) !== original

  async function buscarCep(valor: string) {
    const d = digitos(valor)
    if (d.length !== 8) return
    setBuscandoCep(true)
    try {
      const r = await fetch(`https://viacep.com.br/ws/${d}/json/`)
      const j = await r.json()
      if (j.erro) { setMsg({ tom: 'erro', texto: 'Não encontramos esse CEP. Preencha o endereço à mão.' }); return }
      setF(x => ({ ...x, logradouro: j.logradouro || x.logradouro, bairro: j.bairro || x.bairro, cidade: j.localidade || x.cidade, uf: j.uf || x.uf }))
    } catch { /* sem conexão com o serviço de CEP: segue manual */ } finally { setBuscandoCep(false) }
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    if (!uid) return
    if (!f.nome_completo?.trim()) { setMsg({ tom: 'erro', texto: 'Informe seu nome completo.' }); return }
    if (f.cpf && !cpfValido(f.cpf)) { setMsg({ tom: 'erro', texto: 'O CPF informado não é válido. Confira os números.' }); return }
    setSalvando(true); setMsg(null)
    const limpo = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' && v.trim() === '' ? null : typeof v === 'string' ? v.trim() : v]))
    const { error } = await supabase.from('cadastros').upsert({ user_id: uid, ...limpo })
    setSalvando(false)
    if (error) { setMsg({ tom: 'erro', texto: `Não foi possível salvar: ${error.message}` }); return }
    setOriginal(JSON.stringify(f))
    setMsg({ tom: 'ok', texto: 'Cadastro salvo.' })
    qc.invalidateQueries({ queryKey: ['meu-cadastro', uid] })
    qc.invalidateQueries({ queryKey: ['minha-mentoria'] })
  }

  if (isLoading || !data) return <div className="grid min-h-[50vh] place-items-center text-white/50">Carregando seu cadastro...</div>

  return (
    <div className="mx-auto flex max-w-[880px] flex-col gap-6 px-5 pb-24 pt-4 text-[#F3EEE3] lg:px-8">
      <header className="entrar flex flex-col gap-2">
        <span className="text-[14px] text-white/55">Perfil</span>
        <h1 className="font-marca text-[36px] font-semibold leading-tight sm:text-[42px]">Seus dados</h1>
        <p className="max-w-[60ch] text-[15px] text-white/65">A equipe do Dr. Mário usa estes dados para o contrato, o contato pelo WhatsApp e o envio do kit e dos materiais impressos. Só você e a equipe têm acesso.</p>
      </header>

      <form onSubmit={salvar} className="flex flex-col gap-6">
        <Secao titulo="Dados pessoais">
          <Campo id="nome_completo" rotulo="Nome completo" valor={f.nome_completo ?? ''} muda={muda('nome_completo')} autoComplete="name" obrigatorio largo />
          <Campo id="nome_preferido" rotulo="Como prefere ser chamado" valor={f.nome_preferido ?? ''} muda={muda('nome_preferido')} autoComplete="nickname" />
          <Campo id="data_nascimento" rotulo="Data de nascimento" tipo="date" valor={f.data_nascimento ?? ''} muda={muda('data_nascimento')} autoComplete="bday" />
          <Campo id="cpf" rotulo="CPF" valor={f.cpf ?? ''} muda={v => muda('cpf')(mascaraCPF(v))} inputMode="numeric" placeholder="000.000.000-00" />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className={ROTULO}>E-mail de acesso</label>
            <input id="email" className={`${CAMPO} cursor-not-allowed opacity-60`} value={sessao?.user.email ?? ''} readOnly />
            <span className="text-[12px] text-white/40">Para trocar o e-mail, fale com a equipe.</span>
          </div>
          <Campo id="telefone" rotulo="WhatsApp" valor={f.telefone ?? ''} muda={v => muda('telefone')(mascaraTelefone(v))} tipo="tel" autoComplete="tel" placeholder="(84) 99999-9999" />
          <Campo id="instagram" rotulo="Instagram" valor={f.instagram ?? ''} muda={muda('instagram')} placeholder="@seuperfil" />
        </Secao>

        <Secao titulo="Dados profissionais">
          <Campo id="especialidade" rotulo="Especialidade" valor={f.especialidade ?? ''} muda={muda('especialidade')} placeholder="Ex.: Implantodontia" />
          <Campo id="clinica" rotulo="Nome da clínica ou consultório" valor={f.clinica ?? ''} muda={muda('clinica')} autoComplete="organization" />
          <Campo id="cro" rotulo="Número do CRO" valor={f.cro ?? ''} muda={muda('cro')} inputMode="numeric" />
          <Seletor id="cro_uf" rotulo="UF do CRO" valor={f.cro_uf ?? ''} muda={muda('cro_uf')} />
        </Secao>

        <Secao titulo="Endereço" frase="Endereço de entrega para o kit de boas-vindas e a apostila impressa.">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cep" className={ROTULO}>CEP</label>
            <input id="cep" className={CAMPO} value={f.cep ?? ''} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000"
              onChange={e => { const v = mascaraCEP(e.target.value); muda('cep')(v); if (digitos(v).length === 8) buscarCep(v) }} />
            <span className="h-4 text-[12px] text-white/40">{buscandoCep ? 'Buscando endereço...' : 'O endereço é preenchido a partir do CEP.'}</span>
          </div>
          <Campo id="logradouro" rotulo="Rua ou avenida" valor={f.logradouro ?? ''} muda={muda('logradouro')} autoComplete="address-line1" />
          <Campo id="numero" rotulo="Número" valor={f.numero ?? ''} muda={muda('numero')} />
          <Campo id="complemento" rotulo="Complemento" valor={f.complemento ?? ''} muda={muda('complemento')} autoComplete="address-line2" placeholder="Apto, sala, bloco" />
          <Campo id="bairro" rotulo="Bairro" valor={f.bairro ?? ''} muda={muda('bairro')} />
          <Campo id="cidade" rotulo="Cidade" valor={f.cidade ?? ''} muda={muda('cidade')} autoComplete="address-level2" />
          <Seletor id="uf" rotulo="Estado" valor={f.uf ?? ''} muda={muda('uf')} />
        </Secao>

        <div className="sticky bottom-4 z-30 flex flex-wrap items-center gap-4 rounded-2xl bg-[#17150F]/95 p-4 ring-1 ring-white/10 backdrop-blur">
          <button type="submit" disabled={salvando || !alterado}
            className="rounded-xl bg-gradient-to-r from-[#E8CC8C] to-[#B8913F] px-6 py-3 text-[14px] font-semibold text-[#1F1D18] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40">
            {salvando ? 'Salvando...' : 'Salvar cadastro'}
          </button>
          <span role="status" className={`text-[14px] ${msg?.tom === 'erro' ? 'text-[#F3B6AC]' : msg ? 'text-[#E8CC8C]' : 'text-white/45'}`}>
            {msg?.texto ?? (alterado ? 'Há alterações não salvas.' : data.cadastro?.atualizado_em ? `Atualizado em ${new Date(data.cadastro.atualizado_em).toLocaleDateString('pt-BR')}.` : 'Preencha e salve seus dados.')}
          </span>
        </div>
      </form>

      <TrocarSenha />
    </div>
  )
}

const CAMPO = 'h-11 w-full rounded-xl bg-white/[0.05] px-3.5 text-[15px] text-white outline-none ring-1 ring-white/12 transition placeholder:text-white/30 focus:bg-white/[0.08] focus:ring-2 focus:ring-[#C9A453]'
const ROTULO = 'text-[13px] text-white/60'

function Secao({ titulo, frase, children }: { titulo: string; frase?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10 sm:p-6">
      <h2 className="font-marca text-[24px] font-semibold">{titulo}</h2>
      {frase && <p className="mt-1 text-[14px] text-white/55">{frase}</p>}
      <div className="mt-5 grid gap-x-5 gap-y-4 sm:grid-cols-2">{children}</div>
    </section>
  )
}

function Campo({ id, rotulo, valor, muda, tipo = 'text', obrigatorio, largo, ...resto }: {
  id: string; rotulo: string; valor: string; muda: (v: string) => void; tipo?: string; obrigatorio?: boolean; largo?: boolean
  autoComplete?: string; placeholder?: string; inputMode?: 'numeric' | 'text' | 'tel'
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${largo ? 'sm:col-span-2' : ''}`}>
      <label htmlFor={id} className={ROTULO}>{rotulo}{obrigatorio && <span className="text-[#E8CC8C]"> *</span>}</label>
      <input id={id} name={id} type={tipo} className={`${CAMPO} [color-scheme:dark]`} value={valor} onChange={e => muda(e.target.value)} required={obrigatorio} {...resto} />
    </div>
  )
}

function Seletor({ id, rotulo, valor, muda }: { id: string; rotulo: string; valor: string; muda: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={ROTULO}>{rotulo}</label>
      <select id={id} className={`${CAMPO} [&>option]:text-[#1F1D18]`} value={valor} onChange={e => muda(e.target.value)}>
        <option value="">Selecione</option>
        {UFS.map(u => <option key={u} value={u}>{u}</option>)}
      </select>
    </div>
  )
}

function TrocarSenha() {
  const [senha, setSenha] = useState('')
  const [conf, setConf] = useState('')
  const [msg, setMsg] = useState<{ tom: 'ok' | 'erro'; texto: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (senha.length < 8) { setMsg({ tom: 'erro', texto: 'A senha precisa ter pelo menos 8 caracteres.' }); return }
    if (senha !== conf) { setMsg({ tom: 'erro', texto: 'As duas senhas não são iguais.' }); return }
    setEnviando(true)
    const { error } = await supabase.auth.updateUser({ password: senha })
    setEnviando(false)
    if (error) { setMsg({ tom: 'erro', texto: `Não foi possível trocar a senha: ${error.message}` }); return }
    setSenha(''); setConf(''); setMsg({ tom: 'ok', texto: 'Senha alterada.' })
  }
  return (
    <form onSubmit={enviar} className="rounded-2xl bg-white/[0.04] p-5 ring-1 ring-white/10 sm:p-6">
      <h2 className="font-marca text-[24px] font-semibold">Senha de acesso</h2>
      <div className="mt-5 grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5"><label htmlFor="nova-senha" className={ROTULO}>Nova senha</label>
          <input id="nova-senha" type="password" autoComplete="new-password" className={CAMPO} value={senha} onChange={e => { setSenha(e.target.value); setMsg(null) }} /></div>
        <div className="flex flex-col gap-1.5"><label htmlFor="conf-senha" className={ROTULO}>Repita a nova senha</label>
          <input id="conf-senha" type="password" autoComplete="new-password" className={CAMPO} value={conf} onChange={e => { setConf(e.target.value); setMsg(null) }} /></div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button type="submit" disabled={enviando || !senha} className="rounded-xl px-5 py-2.5 text-[14px] font-semibold text-[#E8CC8C] ring-1 ring-[#C9A453]/40 transition hover:bg-white/5 disabled:opacity-40">{enviando ? 'Alterando...' : 'Trocar senha'}</button>
        {msg && <span role="status" className={`text-[14px] ${msg.tom === 'erro' ? 'text-[#F3B6AC]' : 'text-[#E8CC8C]'}`}>{msg.texto}</span>}
      </div>
    </form>
  )
}
