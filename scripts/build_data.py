"""Build data/players.csv (the file the dashboard loads) from the raw season data.

    python scripts/build_data.py

Raw source: data/raw/nba_player_seasons_1980_2021.csv (one row per player, season and team).
Output keeps seasons 1980-2019 (the four decades the project covers), converts height
to inches, and keeps only the columns the charts use.

Data quirk: the raw file was made by joining season stats to player bios by name, so
players who share a name (e.g. two "Eddie Johnson"s) got each other's height, weight
and college, duplicating that stat line. Each stat line is kept once here and marked
bio_ambiguous=1, and the dashboard leaves those rows out of height/weight/college charts.
"""
import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw" / "nba_player_seasons_1980_2021.csv"
OUT = ROOT / "data" / "players.csv"
FIRST, LAST = 1980, 2019
POSITIONS = {"PG", "SG", "SF", "PF", "C"}


def num(value, cast=float):
    try:
        return cast(float(value))
    except (TypeError, ValueError):
        return None


def height_inches(text):
    """'6-10' -> 82. Returns None when unparseable."""
    try:
        feet, inches = text.split("-")
        return int(feet) * 12 + int(inches)
    except (AttributeError, ValueError):
        return None


def main():
    seen, ambiguous, rows, skipped = set(), set(), [], 0
    with RAW.open(encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f):
            year = num(r["Year"], int)
            if year is None or not FIRST <= year <= LAST:
                continue
            # Same stat line under the same name = one real season with conflicting bios.
            key = (r["Player"], r["Year"], r["Tm"], r["G"], r["MP"], r["PTS"])
            if key in seen:
                ambiguous.add(key)
                skipped += 1
                continue
            seen.add(key)

            pos = (r["Pos"] or "").split("-")[0]  # 'SF-SG' -> primary position 'SF'
            college = (r["Colleges"] or "").strip()
            rows.append({
                "player": r["Player"].strip(),
                "season": year,
                "team_code": r["Tm"],
                "team": r["Team"],
                "pos": pos if pos in POSITIONS else "",
                "height_in": height_inches(r["Ht"]),
                "weight_lb": num(r["Wt"], int),
                "age": num(r["Age"], int),
                "international": 1 if college == "Not American" else 0,
                "college": "" if college == "Not American" else college,
                "games": num(r["G"], int),
                "mpg": num(r["MP"]),
                "ppg": num(r["PTS"]),
                "fg_pct": num(r["FG%"]),
                "ft_pct": num(r["FT%"]),
                "three_pa": num(r["3PA"]),
                "bio_ambiguous": 0,
                "_key": key,
            })

    for row in rows:
        row["bio_ambiguous"] = 1 if row.pop("_key") in ambiguous else 0

    rows.sort(key=lambda d: (d["season"], d["team_code"], d["player"]))
    with OUT.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    print(f"Wrote {len(rows)} player-seasons to {OUT.relative_to(ROOT)} (merged {skipped} duplicate rows; {len(ambiguous)} flagged bio_ambiguous)")


if __name__ == "__main__":
    main()
