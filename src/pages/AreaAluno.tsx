import { Link, NavLink, Route, Routes } from 'react-router-dom'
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
          <div className="ml-auto flex items-center gap-4 text-[14px]">
            <Link to="/perfil" title="Perfil" className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#E8CC8C] to-[#9A7A30] text-xs font-bold text-[#1F1D18]">{(perfil?.nome ?? '?').slice(0, 2).toUpperCase()}</Link>
            <button className="text-white/60 hover:text-white" onClick={sair}>Sair</button>
          </div>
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

function useMeuAluno() {
  return useQuery({ queryKey: ['meu-aluno'], queryFn: async () => (await supabase.from('alunos').select('id').maybeSingle()).data?.id as string | undefined })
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
