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
      const dolarRes = await fetch('https://dolarapi.com/v1/dolares');
      const dolares = await dolarRes.json();
      mep = dolares.find(d => d.casa === 'bolsa')?.venta || 1665;
      tarjeta = dolares.find(d => d.casa === 'tarjeta')?.venta || 2151;
    } catch (e) {}

    // 2. Buscar el juego en IsThereAnyDeal
    const searchUrl = 'https://api.isthereanydeal.com/games/search/v1?key=' + apiKey + '&title=' + encodeURIComponent(q) + '&results=5';
    const searchRes = await fetch(searchUrl, {
      headers: { 'ITAD-API-Key': apiKey }
    });
    const rawGames = await searchRes.json();
    const games = Array.isArray(rawGames) ? rawGames : (rawGames.list || rawGames.results || []);

    if (games.length === 0) {
      return res.status(200).json({ dolares: { mep, tarjeta }, resultados: [], debug: rawGames });
    }

    const gameIds = games.map(g => g.id);

    // 3. Buscar precios actuales (reemplazar URL sin espacios)
    const pricesUrl = 'https://api.isthereanydeal.com/games/prices/v3?key='+apiKey+'&country=US&nondeals=true';
    const pricesRes = await fetch(pricesUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(gameIds)
    });
    const pricesData = await pricesRes.json();
    const listaPrecios = Array.isArray(pricesData) ? pricesData : (pricesData.prices || []);

    const resultados = games.map(game => {
      const infoPrecios = listaPrecios.find(p => p.id === game.id);
      const minHist = infoPrecios?.historyLow?.all?.amount || infoPrecios?.historyLow?.amount || null;
      return {
        id: game.id,
        titulo: game.title,
        imagen: game.assets?.banner400 || game.assets?.boxart || '',
        minimoHistorico: minHist,
        ofertas: (infoPrecios?.deals || []).map(deal => ({
          tienda: deal.shop?.name || 'Tienda',
          precioUSD: deal.price?.amount || 0,
          precioRegularUSD: deal.regular?.amount || 0,
          descuento: deal.cut || 0,
          url: deal.url || '#'
        }))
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
