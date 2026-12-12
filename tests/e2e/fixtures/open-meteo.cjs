/**
 * A stand-in for the Open-Meteo forecast API, for browser tests only. It
 * answers /v1/forecast in Open-Meteo's response format (same fields the app
 * requests), with times around "now" in Mongolia, so tests don't depend on the
 * real service or its rate limits.
 *
 * Start the app with OPEN_METEO_URL=http://127.0.0.1:4010 (npm run start:test),
 * then the test calls start(). Latitude 44.00 answers HTTP 503, to test the
 * "forecast unavailable" fallback.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- plain Node script
const http = require('node:http');

const pad = (n) => String(n).padStart(2, '0');
// Local time in UTC+8 as Open-Meteo returns it with timezone=auto ("2026-07-10T14:00").
const local = (d) => {
  const t = new Date(d.getTime() + 8 * 3600_000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
};

function forecast(lat, lng) {
  const now = new Date();
  now.setUTCMinutes(0, 0, 0);
  const hours = Array.from({ length: 24 }, (_, i) => new Date(now.getTime() + i * 3600_000));
  const days = Array.from({ length: 7 }, (_, i) => local(new Date(now.getTime() + i * 86_400_000)).slice(0, 10));
  return {
    latitude: lat,
    longitude: lng,
    timezone: 'Asia/Ulaanbaatar',
    current: {
      time: local(now),
      temperature_2m: 18.4,
      apparent_temperature: 16.9,
      weather_code: 2,
      is_day: 1,
      wind_speed_10m: 14.2,
      relative_humidity_2m: 41,
    },
    hourly: {
      time: hours.map(local),
      temperature_2m: hours.map((_, i) => 18 - (i % 12)),
      weather_code: hours.map((_, i) => (i < 6 ? 2 : i < 12 ? 61 : 0)),
      precipitation_probability: hours.map((_, i) => (i >= 6 && i < 12 ? 70 : 5)),
      is_day: hours.map((_, i) => (i < 8 ? 1 : 0)),
    },
    daily: {
      time: days,
      weather_code: [2, 95, 3, 0, 1, 71, 0],
      temperature_2m_max: [21, 17, 15, 19, 22, 8, 20],
      temperature_2m_min: [6, 7, 3, 4, 5, -4, 2],
      precipitation_probability_max: [10, 80, 30, 0, 5, 60, 0],
      sunrise: days.map((d) => `${d}T05:42`),
      sunset: days.map((d) => `${d}T21:03`),
      wind_speed_10m_max: [20, 52, 18, 12, 15, 30, 10],
    },
  };
}

function start(port = 4010) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    requests.push(url);
    const lat = url.searchParams.get('latitude');
    if (url.pathname !== '/v1/forecast' || !lat) {
      res.writeHead(404).end();
      return;
    }
    if (lat === '44.00') {
      res.writeHead(503, { 'content-type': 'application/json' }).end('{"error":true,"reason":"test outage"}');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(forecast(Number(lat), Number(url.searchParams.get('longitude')))));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({ server, requests, close: () => server.close() }));
  });
}

module.exports = { start };
