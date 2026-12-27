# Wrightsville Beach South End surf
Installable phone web app. No keys and no server. Opening it fetches live data if the last fetch is over 30 minutes old; left open, it refreshes every 3 hours.

Hosting: put these files on the `main` branch of a public GitHub repository, then set Settings > Pages > Source to "GitHub Actions" and run the "Update buoys and publish app" workflow. It also refreshes the buoy readings hourly. The app shows 10 days ahead.

`node test.mjs` checks the forecast logic. `core.js` holds the surf maths, `sources.js` the data feeds.

## Data credits
Not shown in the app, by choice. Wave and wind forecasts: [Open-Meteo](https://open-meteo.com) (CC BY 4.0), from NOAA, ECMWF, Météo-France (Copernicus Marine) and DWD models. Buoys: NOAA NDBC and CDIP. Tides, water temperature and pier wind: NOAA CO-OPS station 8658163. Local forecast, alerts and surf zone bulletin: National Weather Service.
