-- Adiciona coluna opcional de localização (mesa) em comandas para restaurantes/bares
ALTER TABLE public.comandas
  ADD COLUMN IF NOT EXISTS mesa TEXT DEFAULT '';
