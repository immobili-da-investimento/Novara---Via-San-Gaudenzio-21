-- Archivio degli impegni di riservatezza firmati sul sito di Palazzo San Gaudenzio
create table if not exists public.nda_signatures (
  id            text primary key,              -- codice certificato, es. PSG-20261204-ABC123
  created_at    timestamptz not null default now(),
  nome          text not null,
  cf            text not null,                 -- codice fiscale o partita IVA
  societa       text,
  ruolo         text,
  email         text not null,
  telefono      text,
  luogo         text not null,
  data_firma    text,                          -- data e ora mostrate nel certificato
  ora_firma     text,
  firmato_il    timestamptz,                   -- data e ora del browser (ISO)
  firma_png     text not null,                 -- firma autografa (immagine PNG in base64)
  certificato_html text not null,              -- copia integrale del certificato firmato
  pagina        text,
  user_agent    text,
  ip            text,
  email_inviata boolean not null default false
);

-- Nessun accesso pubblico: scrive solo la funzione nda-submit (service role)
alter table public.nda_signatures enable row level security;
