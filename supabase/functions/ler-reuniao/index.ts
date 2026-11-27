// Lê a transcrição de uma reunião com IA e devolve resumo, decisões e itens propostos.
// Nada é gravado em tarefas aqui: a equipe revisa e importa pela tela.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const chave = Deno.env.get('ANTHROPIC_API_KEY')
    if (!chave) return json({ error: 'A leitura por IA ainda não foi configurada. Falta a chave ANTHROPIC_API_KEY nas funções do Supabase.' }, 500)
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { data: gestao } = await db.rpc('e_gestao')
    if (gestao !== true) return json({ error: 'Sem permissão' }, 403)

    const corpo = await req.json().catch(() => null)
    const texto = String(corpo?.texto ?? '')
    if (texto.trim().length < 20) return json({ error: 'A transcrição está curta demais para leitura.' }, 400)

    const [{ data: pessoas }, { data: frentes }] = await Promise.all([
      db.from('perfis').select('nome'),
      db.from('frentes').select('nome').eq('ativa', true),
    ])
    const hoje = new Date().toISOString().slice(0, 10)
    const prompt = `Você lê transcrições de reuniões da equipe do Método Mário Santana (mentoria para dentistas). Liste apenas o que foi combinado como ação ou compromisso. Não invente nada que não esteja na transcrição.

Hoje é ${hoje}. Use isso para converter prazos relativos ("sexta que vem", "dia 10") em datas.
Pessoas da equipe: ${(pessoas ?? []).map((p: { nome: string }) => p.nome).join(', ') || 'nenhuma cadastrada'}.
Frentes de trabalho: ${(frentes ?? []).map((f: { nome: string }) => f.nome).join(', ')}.

Responda somente com JSON neste formato, sem texto antes ou depois:
{"resumo":"","duracao_min":null,"participantes":null,"decisoes":[""],"itens":[{"tipo":"tarefa","titulo":"","responsavel":"","frente":"","prazo":"","trecho":"","confianca":0.0}]}

Regras:
- resumo: 2 a 4 frases em português do Brasil, diretas, sem travessão.
- duracao_min: minutos de reunião só se der para saber pela transcrição; senão null.
- participantes: número de pessoas distintas que falam; senão null.
- decisoes: até 8 frases curtas com o que foi decidido.
- itens: até 40. tipo "evento" para reunião, encontro ou compromisso com data; "tarefa" para o resto. Título curto, no infinitivo para tarefas.
- responsavel e frente só quando ditos claramente, usando os nomes das listas acima.
- prazo no formato AAAA-MM-DD ou vazio.
- trecho: a frase literal da transcrição que originou o item.
- confianca: de 0 a 1, o quanto o item está explícito.

Transcrição:
"""
${texto.slice(0, 150000)}
"""`

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: Deno.env.get('MODELO_IA') ?? 'claude-sonnet-5-5', max_tokens: 8000, messages: [{ role: 'user', content: prompt }] }),
    })
    if (!r.ok) {
      const det = await r.text()
      if (r.status === 429) return json({ error: 'A IA está ocupada. Tente de novo em instantes.' }, 429)
      return json({ error: `Falha na leitura pela IA: ${det.slice(0, 300)}` }, 502)
    }
    const dados = await r.json()
    const conteudo: string = (dados?.content ?? []).map((c: { text?: string }) => c.text ?? '').join('')
    let p: Record<string, unknown> = {}
    try { p = JSON.parse(conteudo) } catch { const m = conteudo.match(/\{[\s\S]*\}/); if (m) p = JSON.parse(m[0]) }
    const num = (v: unknown) => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.round(v) : null)
    const itens = (Array.isArray(p.itens) ? p.itens : [])
      .filter((i: any) => i && typeof i.titulo === 'string' && i.titulo.trim())
      .slice(0, 40)
      .map((i: any) => ({
        tipo: i.tipo === 'evento' ? 'evento' : 'tarefa',
        titulo: String(i.titulo).slice(0, 200),
        responsavel: i.responsavel ? String(i.responsavel) : null,
        frente: i.frente ? String(i.frente) : null,
        prazo: /^\d{4}-\d{2}-\d{2}$/.test(i.prazo ?? '') ? i.prazo : null,
        trecho: i.trecho ? String(i.trecho).slice(0, 2000) : null,
        confianca: typeof i.confianca === 'number' ? Math.min(1, Math.max(0, i.confianca > 1 ? i.confianca / 100 : i.confianca)) : null,
      }))
    return json({
      resumo: typeof p.resumo === 'string' ? p.resumo.slice(0, 2000) : null,
      duracao_min: num(p.duracao_min), participantes: num(p.participantes),
      decisoes: (Array.isArray(p.decisoes) ? p.decisoes : []).filter((d: unknown) => typeof d === 'string' && d.trim()).slice(0, 8),
      itens,
    })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
