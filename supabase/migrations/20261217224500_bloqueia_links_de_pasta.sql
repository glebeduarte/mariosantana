-- A plataforma só aceita links de arquivo individual. Links de pasta (Drive, Dropbox, OneDrive) são recusados
-- nos campos que os alunos e mentorados abrem: vídeo e PDF da aula, link da sessão e link da biblioteca.
create or replace function public.e_link_de_pasta(u text) returns boolean language sql immutable set search_path = public as $$
  select coalesce(u ~* '(drive\.google\.com/(drive/)?(u/[0-9]+/)?folders/|drive\.google\.com/embeddedfolderview|drive\.google\.com/drive/(u/[0-9]+/)?(my-drive|shared-with-me)|dropbox\.com/(scl/fo|sh)/|onedrive\.live\.com/.*[?&]id=.*folder|1drv\.ms/f/)', false)
$$;
alter table public.aulas add constraint aulas_sem_pasta_video check (not public.e_link_de_pasta(video_url));
alter table public.aulas add constraint aulas_sem_pasta_pdf check (not public.e_link_de_pasta(pdf_url));
alter table public.sessoes add constraint sessoes_sem_pasta check (not public.e_link_de_pasta(link_reuniao));
alter table public.biblioteca add constraint biblioteca_sem_pasta check (not public.e_link_de_pasta(download_url));
