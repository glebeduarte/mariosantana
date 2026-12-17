import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Aluno } from '@/lib/membros'
import { dataCurta } from '@/lib/util'
import { Avatar, Cabecalho, Carregando, Erro, Pilula, Vazio } from '@/components/ui'

type Filtro = 'com' | 'sem' | 'todos'
type Ordem = 'nome' | 'login' | 'aulas'

/** Lista de alunos com acesso à plataforma: quem criou login, quando entrou pela última vez e o que já assistiu. */
export default function ListaAlunos() {
  const [filtro, setFiltro] = useState<Filtro>('com')
  const [ordem, setOrdem] = useState<Ordem>('login')
  const [busca, setBusca] = useState('')

  const { data, isLoading, error } = useQuery({
    queryKey: ['lista-alunos'],
    queryFn: async () => {
      const [al, ac, mt, pr, me, cd, cu] = await Promise.all([
        supabase.from('alunos').select('*').order('nome'),
        supabase.rpc('alunos_acessos'),
        supabase.from('matriculas').select('aluno_id,curso_id'),
        supabase.from('progresso_aulas').select('aluno_id,atualizado_em').eq('concluida', true),
        supabase.from('mentorados').select('id,email,perfil_id,status'),
        supabase.from('cadastros').select('user_id,atualizado_em'),
        supabase.from('cursos').select('id,titulo'),
      ])
      if (al.error) throw al.error
      const acessos = new Map(((ac.data ?? []) as { aluno_id: string; login_criado_em: string; ultimo_login: string | null }[]).map(x => [x.aluno_id, x]))
      const mentorados = (me.data ?? []) as { id: string; email: string | null; perfil_id: string | null; status: string }[]
      const cadastros = new Set(((cd.data ?? []) as { user_id: string }[]).map(x => x.user_id))
      const titulos = new Map(((cu.data ?? []) as { id: string; titulo: string }[]).map(c => [c.id, c.titulo]))
      const matriculas = (mt.data ?? []) as { aluno_id: string; curso_id: string }[]
      const progresso = (pr.data ?? []) as { aluno_id: string; atualizado_em: string }[]
      return ((al.data ?? []) as Aluno[]).map(a => {
        const acesso = acessos.get(a.id)
        const prog = progresso.filter(p => p.aluno_id === a.id)
        const mentorado = mentorados.find(m => (a.user_id && m.perfil_id === a.user_id) || (m.email && a.email && m.email.toLowerCase() === a.email.toLowerCase()))
        return {
          ...a, acesso, mentorado,
          cursos: matriculas.filter(m => m.aluno_id === a.id).map(m => titulos.get(m.curso_id) ?? 'Curso'),
          aulas: prog.length, ultimaAula: prog.map(p => p.atualizado_em).sort().pop() ?? null,
          perfilPreenchido: !!a.user_id && cadastros.has(a.user_id),
        }
      })
    },
  })

  const lista = useMemo(() => {
    if (!data) return []
    const q = busca.trim().toLowerCase()
    return data
      .filter(a => filtro === 'todos' || (filtro === 'com' ? !!a.user_id : !a.user_id))
      .filter(a => !q || `${a.nome} ${a.email ?? ''}`.toLowerCase().includes(q))
      .sort((x, y) => ordem === 'nome' ? x.nome.localeCompare(y.nome)
        : ordem === 'aulas' ? y.aulas - x.aulas
        : (y.acesso?.ultimo_login ?? '').localeCompare(x.acesso?.ultimo_login ?? '') || x.nome.localeCompare(y.nome))
  }, [data, filtro, ordem, busca])

  if (isLoading) return <Carregando />
  if (error || !data) return <Erro erro={error} />

  const com = data.filter(a => a.user_id).length
  const semana = data.filter(a => a.acesso?.ultimo_login && Date.now() - new Date(a.acesso.ultimo_login).getTime() < 7 * 864e5).length
  const nunca = data.filter(a => a.user_id && !a.acesso?.ultimo_login).length

  return (
    <>
      <Cabecalho titulo="Alunos" frase="Quem tem acesso à área de membros, quando entrou pela última vez e o que já assistiu."
        acoes={<Link to="/membros" className="btn-secundario">Matrículas e cursos</Link>} />

      <section aria-label="Resumo" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero rotulo="Alunos cadastrados" valor={data.length} />
        <Numero rotulo="Com acesso criado" valor={com} detalhe={`${data.length - com} ainda sem login`} />
        <Numero rotulo="Entraram nos últimos 7 dias" valor={semana} />
        <Numero rotulo="Criaram login e nunca entraram" valor={nunca} />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div role="tablist" aria-label="Filtrar alunos" className="flex rounded-xl bg-bandeja p-1">
            {([['com', `Com acesso (${com})`], ['sem', `Sem acesso (${data.length - com})`], ['todos', `Todos (${data.length})`]] as [Filtro, string][]).map(([id, nome]) => (
              <button key={id} role="tab" aria-selected={filtro === id} onClick={() => setFiltro(id)}
                className={`h-9 rounded-lg px-3 text-[13px] transition ${filtro === id ? 'bg-white font-semibold shadow-[0_2px_6px_-2px_rgba(28,27,24,0.25)]' : 'text-cinza hover:text-tinta'}`}>{nome}</button>
            ))}
          </div>
          <label className="sr-only" htmlFor="busca-alunos">Buscar aluno</label>
          <input id="busca-alunos" className="campo max-w-xs" placeholder="Buscar por nome ou e-mail" value={busca} onChange={e => setBusca(e.target.value)} />
          <label className="ml-auto flex items-center gap-2"><span className="rotulo">Ordenar por</span>
            <select id="ordem-alunos" className="campo w-auto" value={ordem} onChange={e => setOrdem(e.target.value as Ordem)}>
              <option value="login">Último acesso</option><option value="aulas">Aulas concluídas</option><option value="nome">Nome</option>
            </select></label>
        </div>

        {lista.length === 0 ? <Vazio>{filtro === 'com' ? 'Nenhum aluno criou acesso ainda.' : 'Nenhum aluno encontrado.'}</Vazio> : (
          <div className="cartao overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse">
              <thead><tr className="border-b border-linha text-left text-[13px] text-cinza">
                <th className="px-4 py-3 font-medium">Aluno</th>
                <th className="px-3 font-medium">Acesso</th>
                <th className="px-3 font-medium">Último acesso</th>
                <th className="px-3 font-medium">Cursos</th>
                <th className="px-3 text-right font-medium">Aulas concluídas</th>
                <th className="px-3 font-medium">Última aula</th>
                <th className="px-3 font-medium">Perfil</th>
              </tr></thead>
              <tbody>{lista.map(a => (
                <tr key={a.id} className="border-t border-[#F0EEE9] align-middle transition hover:bg-[#FBFAF7]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar id={a.id} nome={a.nome} tamanho={34} />
                      <div className="flex min-w-0 flex-col">
                        <span className="flex items-center gap-2"><b className="truncate">{a.nome}</b>
                          {a.mentorado && <Link to={`/mentorados/${a.mentorado.id}`} title="Abrir ficha do mentorado"><span className="shrink-0 rounded-full bg-ouro-claro px-2.5 py-0.5 text-xs font-semibold text-ouro-escuro">Mentorado</span></Link>}</span>
                        <span className="truncate text-xs text-cinza">{a.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-3">{a.user_id
                    ? <div className="flex flex-col gap-0.5"><Pilula tom="bom">Com acesso</Pilula>{a.acesso && <span className="text-xs text-cinza">desde {dataCurta(a.acesso.login_criado_em)}</span>}</div>
                    : <Pilula tom="alerta">Sem login</Pilula>}</td>
                  <td className="px-3">{a.acesso?.ultimo_login ? <UltimoAcesso quando={a.acesso.ultimo_login} /> : <span className="text-cinza">{a.user_id ? 'nunca entrou' : '-'}</span>}</td>
                  <td className="px-3"><span title={a.cursos.join('\n')} className="num">{a.cursos.length}</span></td>
                  <td className="num px-3 text-right">{a.aulas}</td>
                  <td className="px-3 text-cinza">{a.ultimaAula ? dataCurta(a.ultimaAula) : '-'}</td>
                  <td className="px-3">{a.perfilPreenchido ? <Pilula tom="bom">Preenchido</Pilula> : <span className="text-[13px] text-cinza">{a.user_id ? 'pendente' : '-'}</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="text-[13px] text-cinza">Quem está sem login entra na área de membros criando a conta com o mesmo e-mail cadastrado aqui. Os cursos de cada aluno são liberados em Área de membros, na aba Alunos e acessos.</p>
      </section>
    </>
  )
}

function Numero({ rotulo, valor, detalhe }: { rotulo: string; valor: number; detalhe?: string }) {
  return (
    <div className="cartao flex flex-col gap-1 p-4">
      <span className="text-[13px] text-cinza">{rotulo}</span>
      <b className="num text-[28px] leading-none">{valor}</b>
      {detalhe && <span className="text-xs text-cinza">{detalhe}</span>}
    </div>
  )
}

function UltimoAcesso({ quando }: { quando: string }) {
  const dias = Math.floor((Date.now() - new Date(quando).getTime()) / 864e5)
  const texto = dias <= 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`
  return (
    <div className="flex flex-col gap-0.5">
      <span className={dias <= 7 ? 'font-semibold text-bom-texto' : dias > 30 ? 'text-ruim-texto' : ''}>{texto}</span>
      <span className="text-xs text-cinza">{new Date(quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
    </div>
  )
}
