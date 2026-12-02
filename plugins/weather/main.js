// Weather plugin: Open-Meteo geocoding + forecast (no API key). See ../PLUGINS.md for the contract.
const CODES = { 0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain', 67: 'heavy freezing rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains',
  80: 'light showers', 81: 'showers', 82: 'violent showers', 85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with heavy hail' };

async function weather(place) {
  const name = String(place || '').split(',')[0].trim();
  if (!name) return { error: 'Which place?' };
  const geo = await intern.fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(name));
  const hit = geo.json && geo.json.results && geo.json.results[0];
  if (!hit) return { error: `I couldn't find "${place}".` };
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&timezone=auto&forecast_days=3` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max';
  const f = await intern.fetch(url);
  if (!f.ok || !f.json) return { error: `The forecast service answered ${f.status}.` };
  const c = f.json.current, d = f.json.daily;
  return {
    place: `${hit.name}${hit.admin1 ? ', ' + hit.admin1 : ''}, ${hit.country}`,
    now: `${Math.round(c.temperature_2m)}°C (feels ${Math.round(c.apparent_temperature)}°C), ${CODES[c.weather_code] || 'code ' + c.weather_code}, humidity ${c.relative_humidity_2m}%, wind ${Math.round(c.wind_speed_10m)} km/h`,
    days: d.time.map((t, i) => `${t}: ${CODES[d.weather_code[i]] || ''}, ${Math.round(d.temperature_2m_min[i])} to ${Math.round(d.temperature_2m_max[i])}°C, rain chance ${d.precipitation_probability_max[i]}%`),
  };
}

intern.tool('get_weather', async ({ place }) => {
  const w = await weather(place);
  if (w.error) return w.error;
  return `Weather for ${w.place} (Weather data by Open-Meteo.com, CC BY 4.0)\nNow: ${w.now}\n${w.days.join('\n')}`;
});
intern.command('weather', async (args) => {
  const w = await weather(args);
  if (w.error) return { reply: w.error };
  return { reply: `**${w.place}**\n\nNow: ${w.now}\n\n| Day | Forecast |\n|---|---|\n${w.days.map(x => `| ${x.split(': ')[0]} | ${x.split(': ').slice(1).join(': ')} |`).join('\n')}\n\n<sub>Weather data by [Open-Meteo.com](https://open-meteo.com) (CC BY 4.0)</sub>` };
});
