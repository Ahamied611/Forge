alter table preferences add column color_scheme text not null default 'aqua' check (color_scheme in ('aqua','ember','cobalt','mono','lime'));
