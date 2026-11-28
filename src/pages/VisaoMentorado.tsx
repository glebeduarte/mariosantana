import { Link, useParams } from 'react-router-dom'
import MinhaMentoria from '@/components/MinhaMentoria'
import Icone from '@/components/Icone'

/** A equipe abre a área de um mentorado exatamente como ele vê, sem poder marcar nada. */
export default function VisaoMentorado() {
  const { id } = useParams()
  return (
    <div className="min-h-screen bg-[#0E0D0B]">
      <div className="faixa-ouro sticky top-0 z-50 text-white">
        <div className="flex flex-wrap items-center gap-3 px-5 py-2.5 lg:px-8">
          <span className="pulso h-2.5 w-2.5 rounded-full bg-[#E8CC8C]" aria-hidden />
          <span className="text-[13px] font-semibold">Visão do mentorado</span>
          <span className="hidden text-[13px] text-white/55 md:inline">é isto que ele vê ao entrar. Aqui nada é alterado.</span>
          <Link to={`/mentorados/${id}`} className="ml-auto flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-[13px] font-semibold text-tinta hover:bg-[#F6EEDB]"><Icone nome="sair" tamanho={15} />Voltar à ficha</Link>
        </div>
      </div>
      <header className="flex h-[72px] items-center px-5 lg:px-8">
        <span className="font-marca text-[22px] font-semibold text-white">Método <span className="texto-ouro">Mário Santana</span></span>
        <nav className="ml-auto flex gap-6 text-[14px]"><span className="font-semibold text-white">Minha mentoria</span><span className="text-white/60">Cursos</span></nav>
      </header>
      <MinhaMentoria mentoradoId={id} previa />
    </div>
  )
}
