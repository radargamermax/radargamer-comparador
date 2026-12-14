export default async function handler(req, res) {
  const { q } = req.query;
  const apiKey = process.env.ITAD_API_KEY;

  if (!q) {
    return res.status(400).json({ error: 'Falta el nombre del juego' });
  }

  try {
    // 1. Obtener cotizaciones del dólar en Argentina
    let mep = 1665;
    let tarjeta = 2151;
    try {
      const dolarUrl = 'https://dolarapi.com/v1/dolares';
      const dolarRes = await fetch(dolarUrl);
      const dolares = await dolarRes.json();
      mep = dolares.find(d => d.casa === 'bolsa')?.venta || 1665;
      tarjeta = dolares.find(d => d.casa === 'tarjeta')?.venta || 2151;
    } catch (e) {}

    // 2. Buscar el juego en IsThereAnyDeal
    const searchUrl = 'https://api.isthereanydeal.com/games/search/v1?key='+apiKey+'&title='+encodeURIComponent(q)+'&results=5';
    const searchRes = await fetch(searchUrl, {
      headers: { 'ITAD-API-Key': apiKey }
    });
    const rawGames = await searchRes.json();
    const games = Array.isArray(rawGames) ? rawGames : (rawGames.list || rawGames.results || []);

    if (games.length === 0) {
      return res.status(200).json({ dolares: { mep, tarjeta }, resultados: [] });
    }

    const gameIds = games.map(g => g.id);

    // 3. Buscar precios en tiendas oficiales (ITAD)
    const pricesUrl = 'https://api.isthereanydeal.com/games/prices/v3?key='+apiKey+'&country=US&nondeals=true';
    const pricesRes = await fetch(pricesUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(gameIds)
    });
    const pricesData = await pricesRes.json();
    const listaPrecios = Array.isArray(pricesData) ? pricesData : (pricesData.prices || []);

    // 4. Buscar precio en vivo en Instant Gaming (vía API pública de Algolia de IG)
    let igHits = [];
    try {
      const igApiUrl = 'https://xkqluu6z44-dsn.algolia.net/1/indexes/ig_prod_es/query';
      const igRes = await fetch(igApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Algolia-Application-Id': 'XKQLUU6Z44',
          'X-Algolia-API-Key': '38748b2f811314c70a1b19a5d33f7a40'
        },
        body: JSON.stringify({ query: q, hitsPerPage: 10 })
      });
      const igData = await igRes.json();
      igHits = igData.hits || [];
    } catch (e) {}

    const resultados = games.map(game => {
      const infoPrecios = listaPrecios.find(p => p.id === game.id);
      const minHist = infoPrecios?.historyLow?.all?.amount || infoPrecios?.historyLow?.amount || null;

      let ofertas = (infoPrecios?.deals || []).map(deal => ({
        tienda: deal.shop?.name || 'Tienda',
        precioUSD: deal.price?.amount || 0,
        precioRegularUSD: deal.regular?.amount || 0,
        descuento: deal.cut || 0,
        url: deal.url || '#',
        destacado: false
      }));

      // Buscar coincidencia del juego en Instant Gaming
      const tituloLimpio = game.title.toLowerCase().replace(/[^a-z0-9]/g, '');
      const matchIG = igHits.find(h => {
        const hName = (h.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return hName.includes(tituloLimpio) || tituloLimpio.includes(hName);
      });

      const igFallbackUrl = 'https://www.instant-gaming.com/es/busquedas/?query='+encodeURIComponent(game.title)+'&igr=radargamer';

      if (matchIG && matchIG.price) {
        const igProductUrl = matchIG.url ? (matchIG.url + (matchIG.url.includes('?') ? '&' : '?') + 'igr=radargamer') : igFallbackUrl;
        ofertas.push({
          tienda: 'Instant Gaming ⭐',
          precioUSD: Number(matchIG.price),
          precioRegularUSD: Number(matchIG.retail_price || matchIG.price),
          descuento: Number(matchIG.discount || 0),
          url: igProductUrl,
          destacado: true
        });
      }

      // Ordenar todas las tiendas de menor a mayor precio
      ofertas.sort((a, b) => a.precioUSD - b.precioUSD);

      return {
        id: game.id,
        titulo: game.title,
        imagen: game.assets?.banner400 || game.assets?.boxart || '',
        minimoHistorico: minHist,
        igFallbackUrl,
        ofertas
      };
    });

    res.status(200).json({
      dolares: { mep, tarjeta },
      resultados
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}
