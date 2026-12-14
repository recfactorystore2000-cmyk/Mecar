// Supabase Edge Function: pesquisa de matrícula portuguesa via RegCheck (CheckPortugal).
// Segredo necessário: supabase secrets set REGCHECK_USER=<username RegCheck>
// Deploy: supabase functions deploy plate --no-verify-jwt
// Pedido: GET /functions/v1/plate?plate=AA-00-AA  ->  JSON do veículo

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Content-Type': 'application/json',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const plate = (new URL(req.url).searchParams.get('plate') || '').toUpperCase();
  if (!/^[A-Z0-9]{2}-[A-Z0-9]{2}-[A-Z0-9]{2}$/.test(plate)) {
    return new Response(JSON.stringify({ error: 'invalid_plate' }), { status: 400, headers: cors });
  }
  const user = Deno.env.get('REGCHECK_USER');
  if (!user) return new Response(JSON.stringify({ error: 'not_configured' }), { status: 500, headers: cors });

  const url = 'https://www.regcheck.org.uk/api/reg.asmx/CheckPortugal'
    + '?RegistrationNumber=' + encodeURIComponent(plate)
    + '&username=' + encodeURIComponent(user);

  const r = await fetch(url);
  const xml = await r.text();
  const m = xml.match(/<vehicleJson>([\s\S]*?)<\/vehicleJson>/);
  if (!r.ok || !m) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: cors });

  const json = m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return new Response(json, { headers: { ...cors, 'Cache-Control': 'public, max-age=86400' } });
});
