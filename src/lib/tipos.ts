export type Papel = 'admin' | 'mentor' | 'equipe' | 'mentorado' | 'aluno'
export type StatusTarefa = 'a_fazer' | 'em_andamento' | 'em_revisao' | 'aguardando' | 'concluida'
export type Prioridade = 'baixa' | 'media' | 'alta' | 'urgente'
export type EtapaLead = 'novo' | 'diagnostico' | 'call' | 'proposta' | 'fechado' | 'perdido'

export interface Perfil { id: string; nome: string; email: string | null; cor: string | null }
export interface Frente { id: string; nome: string; slug: string; cor: string; ordem: number; responsavel_id: string | null; ativa: boolean }

export interface Tarefa {
  id: string; frente_id: string | null; titulo: string; descricao: string | null; status: StatusTarefa
  prioridade: Prioridade; responsavel_id: string | null; prazo: string | null; ordem: number
  origem_tipo: string | null; origem_id: string | null; concluida_em: string | null; criado_em: string; atualizado_em?: string
  criado_por?: string | null; corresponsaveis: string[]; tags: string[]; mentorado_id: string | null
  recorrente: boolean; recorrencia_freq: 'diaria' | 'semanal' | 'mensal' | null; recorrencia_intervalo: number; recorrencia_dias: number[] | null
  recorrencia_dia_mes: number | null; recorrencia_fim: string | null; recorrencia_max: number | null; recorrencia_serie: string | null; recorrencia_n: number
  arquivada_em: string | null
  tarefa_checklist?: { id: string; feito: boolean; texto?: string }[]
  tarefa_comentarios?: { id: string }[]
}
export interface ItemChecklist { id: string; tarefa_id: string; texto: string; feito: boolean; ordem: number }
export interface Comentario { id: string; tarefa_id: string; autor_id: string | null; texto: string; criado_em: string }

export interface Etapa { id: string; ordem: number; nome: string; descricao: string | null }
export interface EtapaItem { id: string; etapa_id: string; tipo: 'aula' | 'workbook' | 'sessao' | 'tarefa' | 'marco'; titulo: string; ordem: number }
export interface Mentorado {
  id: string; perfil_id: string | null; nome: string; email: string | null; telefone: string | null; cidade: string | null
  especialidade: string | null; plano_id: string | null; inicio: string | null; fim: string | null; etapa_id: string | null
  status: 'ativo' | 'pausado' | 'concluido' | 'cancelado'; ultimo_acesso: string | null; criado_em: string
}
export interface OnboardingItem { id: string; titulo: string; ordem: number; responsavel_padrao: string | null }
export interface Sessao { id: string; mentorado_id: string; titulo: string; data: string | null; status: string; notas: string | null; link_reuniao: string | null; resumo_mentorado?: string | null }
export interface Observacao { id: string; mentorado_id: string; autor_id: string | null; texto: string; criado_em: string }
export interface Parcela {
  id: string; mentorado_id: string; contrato_id: string | null; numero: number; total: number; vencimento: string
  valor: number | null; meio: string | null; status: 'pendente' | 'paga' | 'cancelada'; pago_em: string | null
}
export interface Lead {
  id: string; nome: string; email: string | null; telefone: string | null; cidade: string | null; especialidade: string | null
  origem: string | null; pontuacao: number | null; qualificado: boolean | null; motivo_desqualificacao: string | null
  etapa: EtapaLead; responsavel_id: string | null; proxima_acao: string | null; proxima_acao_em: string | null
  notas: string | null; criado_em: string
  funil_id: string | null; instagram: string | null; temperatura: 'frio' | 'morno' | 'quente' | null; valor_estimado: number | null
  respostas: { pergunta: string; resposta: string; pontos?: number }[] | null; motivo_perda: string | null; ultimo_contato_em: string | null
}
export interface Funil { id: string; slug: string; nome: string; tipo: 'qualificacao' | 'diagnostico'; descricao: string | null; ativo: boolean; criado_em: string }
