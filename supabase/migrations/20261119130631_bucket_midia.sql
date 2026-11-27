-- Bucket público para capas, PDFs e materiais (substitui o armazenamento do Lovable)
insert into storage.buckets (id, name, public) values ('midia','midia', true) on conflict (id) do nothing;
create policy "midia_gestao_envia" on storage.objects for insert to authenticated with check (bucket_id = 'midia' and public.e_gestao());
create policy "midia_gestao_altera" on storage.objects for update to authenticated using (bucket_id = 'midia' and public.e_gestao());
create policy "midia_gestao_apaga" on storage.objects for delete to authenticated using (bucket_id = 'midia' and public.e_gestao());
