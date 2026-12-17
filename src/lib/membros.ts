export interface Curso {
  id: string; titulo: string; slug: string | null; descricao_curta: string | null; capa_url: string | null
  imagem_destaque_url: string | null; categoria: string | null; publicado: boolean; destaque: boolean
  ordem_vitrine: number | null; checkout_url: string | null
}
export interface Modulo { id: string; curso_id: string; titulo: string; ordem: number }
export interface Aula {
  id: string; modulo_id: string; titulo: string; descricao: string | null; conteudo: string | null
  video_tipo: string; video_url: string | null; pdf_url: string | null; ordem: number
}
export interface Aluno { id: string; user_id: string | null; email: string | null; nome: string; origem: string | null; criado_em: string }
export interface Matricula { id: string; aluno_id: string; curso_id: string; criada_em: string; expira_em: string | null }

/** Converte links do Google Drive e do YouTube em endereço que pode ser exibido dentro da página. */
/** Link de pasta (Drive, Dropbox, OneDrive). A plataforma só aceita links de arquivo individual; o banco recusa pastas. */
export const RE_PASTA = /(drive\.google\.com\/(drive\/)?(u\/\d+\/)?folders\/|drive\.google\.com\/embeddedfolderview|drive\.google\.com\/drive\/(u\/\d+\/)?(my-drive|shared-with-me)|dropbox\.com\/(scl\/fo|sh)\/|onedrive\.live\.com\/.*[?&]id=.*folder|1drv\.ms\/f\/)/i
export const AVISO_PASTA = 'Este é um link de pasta. Use o link do arquivo individual (no Drive: abra o vídeo, Compartilhar, Copiar link).'
export function ePasta(url: string | null | undefined) { return !!url && RE_PASTA.test(url) }
/** Marca o campo como inválido e mostra o aviso quando o link é de pasta. Devolve true se for pasta. */
export function recusarPasta(campo: HTMLInputElement) {
  const pasta = ePasta(campo.value)
  campo.setCustomValidity(pasta ? AVISO_PASTA : '')
  if (pasta) campo.reportValidity()
  return pasta
}

export function urlIncorporavel(url: string | null) {
  if (!url) return null
  const drive = url.match(/drive\.google\.com\/file\/d\/([^/]+)/)
  if (drive) return `https://drive.google.com/file/d/${drive[1]}/preview`
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/)
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`
  const vimeo = url.match(/vimeo\.com\/(\d+)/)
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`
  return null
}
