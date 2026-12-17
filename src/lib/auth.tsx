import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Papel, Perfil } from './tipos'

interface Ctx {
  sessao: Session | null
  perfil: Perfil | null
  papeis: Papel[]
  carregando: boolean
  eGestao: boolean
  /** Vê valores e a visão financeira (contratos, parcelas, vendas). Só admin e mentor; o papel equipe não vê. */
  eFinanceiro: boolean
  /** Quem é da gestão e escolheu navegar como aluno: vê a área de membros com os próprios cursos e progresso. */
  modoAluno: boolean
  setModoAluno: (v: boolean) => void
  sair: () => Promise<void>
}

const CHAVE_MODO = 'ms-modo-aluno'
function lerModo() { try { return localStorage.getItem(CHAVE_MODO) === '1' } catch { return false } }
function gravarModo(v: boolean) { try { if (v) localStorage.setItem(CHAVE_MODO, '1'); else localStorage.removeItem(CHAVE_MODO) } catch { /* sem armazenamento */ } }

const AuthCtx = createContext<Ctx>({ sessao: null, perfil: null, papeis: [], carregando: true, eGestao: false, eFinanceiro: false, modoAluno: false, setModoAluno: () => {}, sair: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sessao, setSessao] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [papeis, setPapeis] = useState<Papel[]>([])
  const [carregando, setCarregando] = useState(true)
  const [modoAluno, setModo] = useState(lerModo)
  const setModoAluno = (v: boolean) => { gravarModo(v); setModo(v) }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSessao(data.session); if (!data.session) setCarregando(false) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { setSessao(s); if (!s) { setPerfil(null); setPapeis([]); setCarregando(false) } })
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!sessao) return
    const uid = sessao.user.id
    setCarregando(true)
    Promise.all([
      supabase.from('perfis').select('id,nome,email,cor').eq('id', uid).maybeSingle(),
      supabase.from('papeis_usuario').select('papel').eq('user_id', uid),
    ]).then(([p, r]) => {
      setPerfil(p.data as Perfil | null)
      setPapeis(((r.data ?? []) as { papel: Papel }[]).map(x => x.papel))
      setCarregando(false)
    })
  }, [sessao])

  const eGestao = papeis.some(p => p === 'admin' || p === 'mentor' || p === 'equipe')
  const eFinanceiro = papeis.some(p => p === 'admin' || p === 'mentor')
  return (
    <AuthCtx.Provider value={{ sessao, perfil, papeis, carregando, eGestao, eFinanceiro, modoAluno: eGestao && modoAluno, setModoAluno, sair: async () => { setModoAluno(false); await supabase.auth.signOut() } }}>
      {children}
    </AuthCtx.Provider>
  )
}

export const useAuth = () => useContext(AuthCtx)
