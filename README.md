# Unicorns to Aliens: NBA Player Evolution, 1980–2019

CSE 494 (Data Visualization) final project, Arizona State University, Fall 2022.
Team: Aryan, Ganon, Kartik & Rishik. Rebuilt in 2026 as a single dashboard.

The dashboard asks whether NBA players really got "bigger, faster, stronger" across four decades:

1. **Where is the NBA sourcing its talent?** Top colleges vs. international players, filterable by position.
2. **How has this impacted the league?** Position mix per decade.
3. **Bigger, faster, stronger?** Average height and weight by position and decade (heatmap).
4. **Is the league getting younger?** Median age per season with the middle-50% band.
5. **Inside a roster:** any franchise's players by weight, height, points per game and position.
6. **Four decades at a glance:** league averages for height, weight, FG% and FT%.

A sticky decade picker drives every chart. Selections are kept in the URL, so links are shareable. There's also light/dark mode, tooltips, a table view for the bar charts, and a layout that works on phones.

## Run it

Browsers block `d3.csv` on `file://` pages, so serve the folder:

```bash
python -m http.server 8001       # or: php -S localhost:8001
```

Then open http://localhost:8001. In VS Code, **Ctrl+Shift+B** runs the same thing using XAMPP's PHP.

## Data

| File | What it is |
|---|---|
| `data/raw/nba_player_seasons_1980_2021.csv` | Source: one row per player, season and team (Basketball-Reference stats joined with player bios) |
| `data/players.csv` | What the dashboard loads: 1980–2019, height in inches, only the columns the charts use |
| `scripts/build_data.py` | Rebuilds `players.csv` from the raw file (`python scripts/build_data.py`) |

Data note: the raw file joined stats to bios **by name**, so players who share a name (two "Eddie Johnson"s, for example) got each other's height, weight and college. The build keeps each stat line once and flags it `bio_ambiguous` (254 rows). The height, weight and college charts leave those rows out.

## Layout

```
index.html          page and narrative
assets/app.js       data loading, state, all charts (D3 v7)
assets/style.css    theme (light/dark) and layout
assets/d3.min.js    D3 v7.9 (vendored, so it works offline)
```
