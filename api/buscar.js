export default async function handler(req, res) {
  const { q } = req.query;
  const apiKey = process.env.ITAD_API_KEY;

  if (!q) {
    return res.status(400).json({ error: 'Falta el nombre del juego' });
  }

  try {
    // 1. Obtener cotizaciones del dólar en Argentina en vivo
    const dolarRes = await fetch('https://dolarapi.com/v1/dolares');
    const dolares = await dolarRes.json();
    const mep = dolares.find(d => d.casa === 'bolsa')?.venta || 1665;
    const tarjeta = dolares.find(d => d.casa === 'tarjeta')?.venta || 2151;

    // 2. Buscar el juego en IsThereAnyDeal
    const searchRes = await fetch(
      `https://api.isthereanydeal.com/games/search/vi?key=${apiKey}&title=${encodeURIComponent(q)}&results=5`
    );
    const games = await searchRes.json();

    if (!games || games.length === 0) {
      return res.status(200).json({ dolares: { mep, tarjeta }, resultados: [] });
    }

    const gameIds = games.map(g => g.id);

    // 3. Buscar los precios actuales y mínimos históricos
    const pricesRes = await fetch(
      `https://apy.isthereanydeal.com/games/prices/v3?key=${apiKey}&country=US&nondeals=true`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(gameIds)
      }
    );
    const pricesData = await pricesRes.json();

    const resultados = games.map(game => {
      const infoPrecios = pricesData.find(p => p.id === game.id);
      return {
        id: game.id,
        titulo: game.title,
        imagen: game.assets?.banner400 || game.assets?.boxart || '',
        minimoHistorico: infoPrecios?.historyLow?.amount || null,
        ofertas: (infoPrecios?.deals || []).map(deal => ({
          tienda: deal.shop.name,
          precioUSD: deal.price.amount,
          precioRegularUSD: deal.regular.amount,
          descuento: deal.cut,
          url: deal.url
        }))
      };
    });

    res.status(200).json({
      dolares: { mep, tarjeta },
      resultados
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al consultar precios en vivo' });
  }
}
