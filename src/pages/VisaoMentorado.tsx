import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import MinhaMentoria from '@/components/MinhaMentoria'
import Icone from '@/components/Icone'

/** A equipe abre a área de um mentorado exatamente como ele vê, sem poder marcar nada. */
export default function VisaoMentorado() {
  const { id: idRota } = useParams()
  const nav = useNavigate()
  const { data: lista } = useQuery({ queryKey: ['mentorados-visao'], queryFn: async () => ((await supabase.from('mentorados').select('id,nome,status,perfil_id').order('nome')).data ?? []) as { id: string; nome: string; status: string; perfil_id: string | null }[] })
  const id = idRota ?? lista?.find(m => m.status === 'ativo')?.id
  return (
    <div className="min-h-screen bg-[#0E0D0B]">
      <div className="faixa-ouro sticky top-0 z-50 text-white">
        <div className="flex flex-wrap items-center gap-3 px-5 py-2.5 lg:px-8">
          <span className="pulso h-2.5 w-2.5 rounded-full bg-[#E8CC8C]" aria-hidden />
          <span className="text-[13px] font-semibold">Visão do mentorado</span>
          <span className="hidden text-[13px] text-white/55 md:inline">é isto que ele vê ao entrar. Aqui nada é alterado.</span>
          <label htmlFor="visao-sel" className="ml-auto text-[13px] text-white/70">Ver como</label>
          <select id="visao-sel" value={id ?? ''} onChange={e => nav(`/visao-mentorado/${e.target.value}`)} className="h-9 max-w-[260px] rounded-lg border border-white/20 bg-white/10 px-2 text-[13px] text-white outline-none [&>option]:text-tinta">
            {lista?.map(m => <option key={m.id} value={m.id}>{m.nome}{m.status !== 'ativo' ? ` (${m.status})` : ''}{m.perfil_id ? '' : ' · sem acesso ainda'}</option>)}
          </select>
          <Link to={id ? `/mentorados/${id}` : '/mentorados'} className="flex h-9 items-center gap-1.5 rounded-lg bg-white px-3 text-[13px] font-semibold text-tinta hover:bg-[#F6EEDB]"><Icone nome="sair" tamanho={15} />Voltar à ficha</Link>
        </div>
      </div>
      <header className="flex h-[72px] items-center px-5 lg:px-8">
        <span className="font-marca text-[22px] font-semibold text-white">Método <span className="texto-ouro">Mário Santana</span></span>
        <nav className="ml-8 hidden gap-6 text-[14px] md:flex"><span className="text-white/60">Vitrine</span><span className="font-semibold text-white">Minha Jornada</span><span className="text-white/60">Perfil</span></nav>
      </header>
      {id ? <MinhaMentoria key={id} mentoradoId={id} previa /> : <p className="p-10 text-center text-white/60">Nenhum mentorado cadastrado.</p>}
    </div>
  )
}
