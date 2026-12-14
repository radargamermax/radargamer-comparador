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
      const dolarRes = await fetch('https://dolarapi.com');
      const dolares = await dolarRes.json();
      mep = dolares.find(d => d.casa === 'bolsa')?.venta || 1665;
      tarjeta = dolares.find(d => d.casa === 'tarjeta')?.venta || 2151;
    } catch (e) {}

    // 2. Buscar el juego en IsThereAnyDeal (reemplazar URL sin espacios)
    const searchUrl = 'h t t p s : / / a p i . i s t h e r e a n y d e a l . c o m / g a m e s / s e a r c h / v 1 ? k e y =' + apiKey + '&title=' + encodeURIComponent(q) + '&results=5';
    const searchRes = await fetch(searchUrl);
    const games = await searchRes.json();

    if (!Array.isArray(games) || games.length === 0) {
      return res.status(200).json({ dolares: { mep, tarjeta }, resultados: [] });
    }

    const gameIds = games.map(g => g.id);

    // 3. Buscar precios actuales (reemplazar URL sin espacios)
    const pricesUrl = 'h t t p s : / / a p i . i s t h e r e a n y d e a l . c o m / g a m e s / p r i c e s / v 3 ? k e y =' + apiKey + '&country=US&nondeals=true';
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
