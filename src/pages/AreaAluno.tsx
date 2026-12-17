import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import Vitrine, { CursoVitrine } from '@/components/Vitrine'
import MinhaMentoria from '@/components/MinhaMentoria'
import Perfil from '@/pages/Perfil'
import type { EtapaItem, Mentorado } from '@/lib/tipos'
import { Barra, Carregando, Vazio } from '@/components/ui'

/**
 * Área do mentorado e do aluno, em tema escuro, separada do painel de gestão.
 * Ao entrar, a pessoa cai na Vitrine. O mentorado também tem Minha Jornada; todos têm Perfil.
 */
export default function AreaAluno() {
  const { perfil, papeis, sair } = useAuth()
  const eMentorado = papeis.includes('mentorado')
  const link = ({ isActive }: { isActive: boolean }) => `whitespace-nowrap transition ${isActive ? 'font-semibold text-white' : 'text-white/60 hover:text-white'}`
  const itens = (
    <>
      <NavLink to="/" end className={link}>Vitrine</NavLink>
      {eMentorado && <NavLink to="/jornada" className={link}>Minha Jornada</NavLink>}
      <NavLink to="/perfil" className={link}>Perfil</NavLink>
    </>
  )
  return (
    <div className="min-h-screen bg-[#0E0D0B] text-[#F3EEE3]">
      <header className="sticky top-0 z-40 bg-gradient-to-b from-[#0E0D0B] via-[#0E0D0B]/85 to-transparent">
        <div className="flex h-[64px] items-center gap-4 px-5 lg:h-[72px] lg:px-12">
          <Link to="/" className="shrink-0 font-marca text-[19px] font-semibold text-white sm:text-[22px]">Método <span className="texto-ouro">Mário Santana</span></Link>
          <nav aria-label="Área de membros" className="ml-6 hidden items-center gap-6 text-[14px] md:flex">{itens}</nav>
          <div className="ml-auto"><MenuConta nome={perfil?.nome ?? ''} sair={sair} /></div>
        </div>
        <nav aria-label="Área de membros" className="flex items-center gap-6 overflow-x-auto px-5 pb-3 text-[14px] md:hidden">{itens}</nav>
      </header>
      <main>
        <Routes>
          <Route index element={<MeusCursos />} />
          <Route path="cursos" element={<MeusCursos />} />
          <Route path="jornada" element={eMentorado ? <MinhaMentoria /> : <MeusCursos />} />
          <Route path="perfil" element={<Perfil />} />
          <Route path="curso/:id" element={<CursoAluno />} />
          <Route path="curso/:id/aula/:aulaId" element={<CursoAluno />} />
          <Route path="*" element={<MeusCursos />} />
        </Routes>
      </main>
    </div>
  )
}

/** Menu da conta no canto do cabeçalho: perfil, volta ao painel (para quem é da gestão) e sair. */
function MenuConta({ nome, sair }: { nome: string; sair: () => Promise<void> }) {
  const { eGestao, setModoAluno } = useAuth()
  const nav = useNavigate()
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])
  const item = 'flex w-full items-center rounded-lg px-3 py-2.5 text-left text-[14px] text-white/85 transition hover:bg-white/[0.07] hover:text-white'
  return (
    <div ref={caixa} className="relative">
      <button onClick={() => setAberto(v => !v)} aria-haspopup="menu" aria-expanded={aberto} aria-label="Menu da conta"
        className="flex items-center gap-2 rounded-full p-0.5 pr-2 text-white/75 transition hover:text-white">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#E8CC8C] to-[#9A7A30] text-xs font-bold text-[#1F1D18]">{(nome || '?').slice(0, 2).toUpperCase()}</span>
        <span className="hidden max-w-[140px] truncate text-[14px] sm:inline">{nome.split(' ')[0]}</span>
        <span aria-hidden className={`text-[12px] transition ${aberto ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {aberto && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-50 flex w-[240px] flex-col gap-0.5 rounded-xl bg-[#1A1813] p-1.5 shadow-[0_18px_40px_-12px_rgba(0,0,0,0.7)] ring-1 ring-white/10">
          <Link role="menuitem" to="/perfil" onClick={() => setAberto(false)} className={item}>Meu perfil</Link>
          {eGestao && (
            <button role="menuitem" onClick={() => { setAberto(false); setModoAluno(false); nav('/') }} className={`${item} font-semibold text-[#E8CC8C] hover:text-[#F2DDA4]`}>Voltar ao painel admin</button>
          )}
          <span className="my-1 h-px bg-white/10" />
          <button role="menuitem" onClick={sair} className={item}>Sair</button>
        </div>
      )}
    </div>
  )
}

/** O cadastro de aluno da própria pessoa. Filtra pelo login: a gestão enxerga todos os alunos no banco. */
function useMeuAluno() {
  const { sessao } = useAuth()
  const uid = sessao?.user.id
  return useQuery({ queryKey: ['meu-aluno', uid], enabled: !!uid, queryFn: async () => (await supabase.from('alunos').select('id').eq('user_id', uid!).maybeSingle()).data?.id as string | undefined })
}

function MeusCursos() {
  const { perfil } = useAuth()
  const { data: alunoId, isLoading } = useMeuAluno()
  if (isLoading) return <Carregando />
  return <Vitrine alunoId={alunoId} base="" nome={perfil?.nome} />
}

function CursoAluno() {
  const { data: alunoId } = useMeuAluno()
  return <CursoVitrine alunoId={alunoId} base="" />
}
