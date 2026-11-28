import { Link, NavLink, Route, Routes } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import Vitrine, { CursoVitrine } from '@/components/Vitrine'
import MinhaMentoria from '@/components/MinhaMentoria'
import type { EtapaItem, Mentorado } from '@/lib/tipos'
import { Barra, Carregando, Vazio } from '@/components/ui'

/** Área do mentorado e do aluno: tema claro em creme, separado do painel de gestão. */
export default function AreaAluno() {
  const { perfil, papeis, sair } = useAuth()
  const eMentorado = papeis.includes('mentorado')
  const link = ({ isActive }: { isActive: boolean }) => `transition ${isActive ? 'font-semibold text-white' : 'text-white/60 hover:text-white'}`
  return (
    <div className="min-h-screen bg-[#0E0D0B] text-[#F3EEE3]">
      <header className="sticky top-0 z-40 flex h-[72px] items-center justify-between gap-4 bg-gradient-to-b from-[#0E0D0B] via-[#0E0D0B]/85 to-transparent px-5 lg:px-12">
        <Link to="/" className="font-marca text-[22px] font-semibold text-white">Método <span className="texto-ouro">Mário Santana</span></Link>
        <nav aria-label="Área de membros" className="flex items-center gap-6 text-[14px]">
          <NavLink to={eMentorado ? '/cursos' : '/'} end className={link}>Cursos</NavLink>
          {eMentorado && <NavLink to="/" end className={link}>Minha mentoria</NavLink>}
          <span className="hidden items-center gap-2 text-white/70 sm:flex"><span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#E8CC8C] to-[#9A7A30] text-xs font-bold text-[#1F1D18]">{(perfil?.nome ?? '?').slice(0, 2).toUpperCase()}</span></span>
          <button className="text-white/60 hover:text-white" onClick={sair}>Sair</button>
        </nav>
      </header>
      <main>
        <Routes>
          <Route index element={eMentorado ? <MinhaMentoria /> : <MeusCursos />} />
          <Route path="cursos" element={<MeusCursos />} />
          <Route path="curso/:id" element={<CursoAluno />} />
          <Route path="curso/:id/aula/:aulaId" element={<CursoAluno />} />
          <Route path="*" element={eMentorado ? <MinhaMentoria /> : <MeusCursos />} />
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
