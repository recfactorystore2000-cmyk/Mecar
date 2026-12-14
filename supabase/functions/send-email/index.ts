// Supabase Edge Function: envia o email de confirmação de marcação (via Resend).
// Segredos: RESEND_API_KEY (obrigatório), MAIL_FROM (ex.: "Oficina José P. Carreira <marcacoes@oficinajpc.pt>")
// Chamada pelo site depois de cada marcação:  POST /functions/v1/send-email  { "ref": "JC-XXXXX", "type": "created" | "confirmed" }
// A função lê a marcação na base de dados (não confia em dados enviados pelo browser) e envia o email ao cliente.

import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Content-Type': 'application/json',
};
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const eur = (n: number) => n.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const WD = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dayTxt = (k: string) => { const d = new Date(k + 'T12:00:00'); return `${WD[d.getDay()]}, ${d.getDate()} de ${MO[d.getMonth()]}`; };

// deno-lint-ignore no-explicit-any
export function emailHtml(b: any, shop: any, type: string) {
  const title = type === 'confirmed' ? 'A sua marcação foi confirmada' : 'Recebemos a sua marcação';
  const lead = type === 'confirmed'
    ? 'a oficina confirmou a sua marcação. Esperamos por si no dia e hora abaixo.'
    : 'obrigado por marcar connosco. Estes são os detalhes da sua marcação.';
  const rows = (b.services || []).map((s: any) =>
    `<tr><td style="padding:8px 0;color:#191c1f;font-size:15px">${esc(s.name)}${s.detail ? `<br><span style="color:#6b7480;font-size:13px">${esc(s.detail)}</span>` : ''}</td><td style="padding:8px 0;text-align:right;color:#191c1f;font-size:15px;white-space:nowrap">${s.from ? 'desde ' : ''}${s.price ? eur(s.price) : 'Grátis'}</td></tr>`).join('');
  const tel = shop.tel || '244 872 082', tlm = shop.tlm || '919 590 749', mail = shop.email || 'josepcarreira@iol.pt';
  const addr = [shop.addr1, shop.addr2].filter(Boolean).map(esc).join('<br>');
  return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head>
<body style="margin:0;background:#f4f6f9;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:24px;overflow:hidden">
 <tr><td style="background:#0b2545;padding:28px 32px;color:#ffffff">
  <div style="font-size:14px;opacity:.8">Auto Mecânica</div>
  <div style="font-size:22px;font-weight:800;letter-spacing:-.01em">José P. Carreira</div>
 </td></tr>
 <tr><td style="padding:32px">
  <div style="display:inline-block;background:#e3f6ea;color:#0f6e3a;border-radius:99px;padding:6px 12px;font-size:13px;font-weight:700">${type === 'confirmed' ? 'Confirmada' : 'Marcação recebida'}</div>
  <h1 style="margin:16px 0 8px;font-size:26px;line-height:1.15;color:#191c1f">${title}</h1>
  <p style="margin:0 0 24px;color:#6b7480;font-size:15px;line-height:1.6">Olá ${esc(b.name)}, ${lead}</p>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;border-radius:18px;padding:20px">
   <tr><td style="padding:0 20px">
    <div style="font-size:13px;color:#6b7480;padding-top:18px">Referência</div><div style="font-size:20px;font-weight:800;color:#1d4e89">${esc(b.ref)}</div>
    <div style="font-size:13px;color:#6b7480;padding-top:14px">Dia e hora</div><div style="font-size:17px;font-weight:700;color:#191c1f">${esc(dayTxt(b.date))}, às ${esc(b.time)}</div>
    <div style="font-size:13px;color:#6b7480;padding-top:14px">Carro</div><div style="font-size:15px;color:#191c1f;padding-bottom:18px">${esc(b.car || '—')}${b.km ? ` · ${Number(b.km).toLocaleString('pt-PT')} km` : ''}</div>
   </td></tr></table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;border-collapse:collapse">${rows}
   <tr><td style="padding:12px 0 0;border-top:1px solid #e6e9ee;font-weight:700;color:#191c1f">Total estimado</td><td style="padding:12px 0 0;border-top:1px solid #e6e9ee;text-align:right;font-weight:800;font-size:20px;color:#1d4e89">${eur(Number(b.estimate) || 0)}</td></tr></table>
  <p style="margin:8px 0 0;color:#6b7480;font-size:12px">IVA incluído. Estimativa sem compromisso: confirmamos o valor final na receção do carro e nada é feito sem a sua aprovação.</p>
  ${b.pickup ? `<p style="margin:20px 0 0;color:#191c1f;font-size:15px"><b>Recolha ao domicílio:</b> ${esc(b.pickup)}</p>` : ''}
  ${b.courtesyCar ? `<p style="margin:8px 0 0;color:#191c1f;font-size:15px"><b>Carro de substituição</b> pedido (sujeito a disponibilidade).</p>` : ''}
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:28px"><tr>
   <td style="background:#2f6fb5;border-radius:99px"><a href="tel:+351${tel.replace(/\D/g, '')}" style="display:inline-block;padding:14px 24px;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px">Ligar para a oficina</a></td>
   <td style="width:10px"></td>
   <td style="background:#25d366;border-radius:99px"><a href="https://wa.me/351${tlm.replace(/\D/g, '').slice(-9)}?text=${encodeURIComponent('Olá! Sobre a marcação ' + b.ref)}" style="display:inline-block;padding:14px 24px;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px">WhatsApp</a></td>
  </tr></table>
  <p style="margin:24px 0 0;color:#6b7480;font-size:13px;line-height:1.6">Precisa de alterar ou cancelar? Responda a este email ou ligue para ${esc(tel)}.</p>
 </td></tr>
 <tr><td style="background:#f4f6f9;padding:20px 32px;color:#6b7480;font-size:12px;line-height:1.6">
  <b style="color:#191c1f">Auto Mecânica José P. Carreira</b><br>${addr ? addr + '<br>' : ''}Tel. ${esc(tel)} · Tlm. ${esc(tlm)} · ${esc(mail)}
 </td></tr>
</table></td></tr></table></body></html>`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    const { ref, type = 'created' } = await req.json();
    if (!/^JC-[A-Z0-9]{4,8}$/.test(ref || '')) return new Response(JSON.stringify({ error: 'bad_ref' }), { status: 400, headers: cors });
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // procurar a marcação nas listas dos clientes
    const { data: rows } = await sb.from('kv').select('data').eq('coll', 'bookings');
    // deno-lint-ignore no-explicit-any
    const b = (rows || []).flatMap((r: any) => r.data?.list || []).find((x: any) => x.ref === ref);
    if (!b?.email) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: cors });

    // evitar envios repetidos
    const flag = `mail_${type}`;
    const { data: st } = await sb.from('kv').select('data').eq('path', 'bookingStatus/' + ref).maybeSingle();
    if (st?.data?.[flag]) return new Response(JSON.stringify({ ok: true, skipped: true }), { headers: cors });
    if (type === 'confirmed' && st?.data?.status !== 'Confirmada') return new Response(JSON.stringify({ error: 'not_confirmed' }), { status: 409, headers: cors });

    const { data: shopRow } = await sb.from('kv').select('data').eq('path', 'settings/shop').maybeSingle();
    const shop = shopRow?.data || {};
    if (st?.data) { b.date = st.data.date || b.date; b.time = st.data.time || b.time; }

    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: Deno.env.get('MAIL_FROM') || 'Oficina José P. Carreira <onboarding@resend.dev>',
        to: [b.email],
        reply_to: shop.email || 'josepcarreira@iol.pt',
        subject: (type === 'confirmed' ? 'Marcação confirmada · ' : 'Marcação recebida · ') + ref,
        html: emailHtml(b, shop, type),
      }),
    });
    if (!r.ok) return new Response(JSON.stringify({ error: 'send_failed', detail: await r.text() }), { status: 502, headers: cors });

    await sb.from('kv').upsert({ path: 'bookingStatus/' + ref, coll: 'bookingStatus', data: { ...(st?.data || { status: 'Pendente' }), [flag]: new Date().toISOString() }, owner: '00000000-0000-0000-0000-000000000000' });
    return new Response(JSON.stringify({ ok: true }), { headers: cors });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: cors });
  }
});
