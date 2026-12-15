-- Update the existing functions in place, retaining owners, execution grants and RLS.
-- Fail closed if deployed validation differs from the reviewed version.
begin;
set local lock_timeout = '4s';
do $migration$
declare
  body text;
  original text;
begin
  body := pg_get_functiondef('public.save_canvas(jsonb,text)'::regprocedure);
  original := body;
  body := replace(body, $old$between 1 and 60 or$old$, $new$between 1 and 150 or$new$);
  if body = original then raise exception 'Unexpected definition of save_canvas'; end if;
  original := body;
  body := replace(body, $old$>120000$old$, $new$>300000$new$);
  if body = original then raise exception 'Unexpected definition of save_canvas'; end if;
  original := body;
  body := replace(body, $old$3000$old$, $new$7500$new$);
  if body = original then raise exception 'Unexpected definition of save_canvas'; end if;
  execute body;

  body := pg_get_functiondef('public.apply_canvas_board(integer,text,jsonb,text)'::regprocedure);
  original := body;
  body := replace(body, $old$between 2 and 6000$old$, $new$between 2 and 15000$new$);
  if body = original then raise exception 'Unexpected definition of apply_canvas_board'; end if;
  original := body;
  body := replace(body, $old$>120000$old$, $new$>300000$new$);
  if body = original then raise exception 'Unexpected definition of apply_canvas_board'; end if;
  original := body;
  body := replace(body, $old$strokes)>=60 then$old$, $new$strokes)>=150 then$new$);
  if body = original then raise exception 'Unexpected definition of apply_canvas_board'; end if;
  original := body;
  body := replace(body, $old$60 tratti$old$, $new$150 tratti$new$);
  if body = original then raise exception 'Unexpected definition of apply_canvas_board'; end if;
  original := body;
  body := replace(body, $old$3000$old$, $new$7500$new$);
  if body = original then raise exception 'Unexpected definition of apply_canvas_board'; end if;
  execute body;

  body := pg_get_functiondef('public.save_visit_memory(uuid,jsonb,text,text[],jsonb)'::regprocedure);
  original := body;
  body := replace(body, $old$cardinality(p_photos)>5$old$, $new$cardinality(p_photos)>10$new$);
  if body = original then raise exception 'Unexpected definition of save_visit_memory'; end if;
  original := body;
  body := replace(body, $old$massimo cinque$old$, $new$massimo 10$new$);
  if body = original then raise exception 'Unexpected definition of save_visit_memory'; end if;
  execute body;

  body := pg_get_functiondef('public.validate_memory_photo_settings()'::regprocedure);
  original := body;
  body := replace(body, $old$begin
 if jsonb_typeof(new.memory_photo_settings)$old$, $new$begin
 if coalesce(cardinality(new.memory_photos),0)>10 then raise exception 'Massimo 10 foto';end if;
 if jsonb_typeof(new.memory_photo_settings)$new$);
  if body = original then raise exception 'Unexpected definition of validate_memory_photo_settings'; end if;
  original := body;
  body := replace(body, $old$new.memory_photo_settings))>5$old$, $new$new.memory_photo_settings))>10$new$);
  if body = original then raise exception 'Unexpected definition of validate_memory_photo_settings'; end if;
  original := body;
  body := replace(body, $old$cinque impostazioni$old$, $new$10 impostazioni$new$);
  if body = original then raise exception 'Unexpected definition of validate_memory_photo_settings'; end if;
  execute body;

end
$migration$;

alter table public.canvas_drawings
  drop constraint canvas_drawings_strokes_check,
  add constraint canvas_drawings_strokes_check check (
    jsonb_typeof(strokes) = 'array' and jsonb_array_length(strokes) <= 150
    and octet_length(strokes::text) <= 300000
  );
commit;
