// Supabase Edge Function: emite faturas no programa de faturação certificado da oficina.
// A Oficina Digital NÃO é um programa certificado pela AT. Esta função só envia os dados
// ao programa certificado (aqui: InvoiceXpress), que atribui o número, o ATCUD, o código QR
// e gera o PDF oficial.
//
// Segredos (supabase secrets set ...):
//   INVOICEXPRESS_ACCOUNT   nome da conta (o subdomínio de <conta>.app.invoicexpress.com)
//   INVOICEXPRESS_API_KEY   chave da API (InvoiceXpress › Definições › API)
//
// Pedido (só administrador ou receção da oficina, com sessão iniciada):
//   POST /functions/v1/fatura  { oficina, test: true }                → testa a ligação
//   POST /functions/v1/fatura  { oficina, ref, doc: { tipo, nif, nome, email, morada, linhas:[{d,q,p,t}] } }
//     p = preço unitário COM IVA; t = taxa de IVA (23, 13 ou 6)
// Resposta: { ok, numero, atcud, pdf, id }
//
// ANTES DE PUBLICAR: confirmar os endpoints e campos na documentação atual da API do InvoiceXpress
// (https://invoicexpress.com/api-v2). Para outro programa (Moloni, Vendus…) escrever outro conector
// com a mesma entrada e saída.

import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') || 'https://recfactorystore2000-cmyk.github.io').split(',');
const cors = (o: string | null) => ({
  'Access-Control-Allow-Origin': o && ORIGINS.includes(o) ? o : ORIGINS[0],
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Content-Type': 'application/json',
  Vary: 'Origin',
});
const ddmmyyyy = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
const nifOk = (n: string) => {
  if (!/^[1235689]\d{8}$/.test(n)) return false;
  let s = 0; for (let i = 0; i < 8; i++) s += +n[i] * (9 - i);
  const c = 11 - (s % 11); return (c >= 10 ? 0 : c) === +n[8];
};

Deno.serve(async (req) => {
  const H = cors(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: H });
  const out = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: H });
  try {
    // 1. Quem pede? Só staff da oficina (admin ou receção).
    const auth = req.headers.get('authorization') || '';
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await sb.auth.getUser();
    if (!u?.user || u.user.is_anonymous) return out({ ok: false, error: 'Sessão necessária' }, 401);
    const body = await req.json();
    const oficina = String(body.oficina || '');
    if (!/^[a-z0-9-]{3,30}$/.test(oficina)) return out({ ok: false, error: 'Oficina inválida' }, 400);
    const { data: papel } = await sb.rpc('meu_papel', { o: oficina });
    if (!['admin', 'rec', 'super'].includes(String(papel))) return out({ ok: false, error: 'Sem permissão para faturar' }, 403);

    const acc = Deno.env.get('INVOICEXPRESS_ACCOUNT'), key = Deno.env.get('INVOICEXPRESS_API_KEY');
    if (!acc || !key) return out({ ok: false, error: 'Programa de faturação não configurado no servidor' }, 500);
    const base = `https://${acc}.app.invoicexpress.com`;
    const ix = async (path: string, init: RequestInit = {}) => {
      const r = await fetch(`${base}${path}${path.includes('?') ? '&' : '?'}api_key=${encodeURIComponent(key)}`, {
        ...init, headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(init.headers || {}) },
      });
      const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { /* */ }
      if (!r.ok && r.status !== 202) throw new Error(j?.errors ? JSON.stringify(j.errors).slice(0, 200) : `InvoiceXpress ${r.status}`);
      return { status: r.status, j };
    };

    // 2. Teste de ligação.
    if (body.test) { await ix('/invoices.json?per_page=1'); return out({ ok: true }); }

    // 3. Validar o documento.
    const d = body.doc || {};
    const nif = String(d.nif || '').replace(/\D/g, '');
    if (nif && !nifOk(nif)) return out({ ok: false, error: 'NIF inválido' }, 400);
    const linhas = (Array.isArray(d.linhas) ? d.linhas : []).filter((l: any) => String(l.d || '').trim() && +l.q > 0 && +l.p >= 0);
    if (!linhas.length) return out({ ok: false, error: 'Sem linhas' }, 400);
    if (linhas.some((l: any) => ![23, 13, 6].includes(+l.t))) return out({ ok: false, error: 'Taxa de IVA inválida' }, 400);
    const kind = d.tipo === 'FT' ? 'invoices' : 'invoice_receipts', root = d.tipo === 'FT' ? 'invoice' : 'invoice_receipt';
    const today = new Date();

    // 4. Criar, finalizar (atribui número e ATCUD) e pedir o PDF oficial.
    const created = await ix(`/${kind}.json`, {
      method: 'POST',
      body: JSON.stringify({ [root]: {
        date: ddmmyyyy(today), due_date: ddmmyyyy(today),
        reference: String(body.ref || '').slice(0, 40),
        client: { name: String(d.nome || 'Consumidor final').slice(0, 120), code: nif || 'consumidor-final', fiscal_id: nif || undefined, email: d.email || undefined, address: d.morada || undefined },
        items: linhas.map((l: any) => ({ name: String(l.d).slice(0, 120), description: String(l.d).slice(0, 250), unit_price: +(+l.p / (1 + +l.t / 100)).toFixed(4), quantity: +l.q, tax: { name: `IVA${+l.t}` } })),
      } }),
    });
    const id = created.j?.[root]?.id;
    if (!id) throw new Error('O programa não devolveu o documento');
    await ix(`/${kind}/${id}/change-state.json`, { method: 'PUT', body: JSON.stringify({ [root]: { state: 'finalized' } }) });
    const doc = (await ix(`/${kind}/${id}.json`)).j?.[root] || {};
    let pdf = '';
    for (let i = 0; i < 5 && !pdf; i++) {
      const p = await ix(`/api/pdf/${id}.json`);
      pdf = p.j?.output?.pdfUrl || '';
      if (!pdf) await new Promise((r) => setTimeout(r, 1200));
    }
    return out({ ok: true, id, numero: doc.inverted_sequence_number || doc.sequence_number || String(id), atcud: doc.atcud || '', pdf });
  } catch (e) {
    console.error(e);
    return out({ ok: false, error: String((e as Error)?.message || e).slice(0, 200) }, 502);
  }
});
