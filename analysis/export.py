import json
import os
from collections import Counter


def player_summary(player_tracks, teams, holders, events, fps):
    frames_seen = Counter(t for players in player_tracks for t in players)
    frames_held = Counter(h for h in holders if h is not None)
    passes = Counter(e["from"] for e in events if e["type"] == "pass")
    rows = []
    for track_id, n in frames_seen.items():
        if teams.get(track_id, 0) == 0:
            continue
        rows.append({
            "id": int(track_id),
            "team": teams[track_id],
            "seconds_on_screen": round(n / fps, 1),
            "seconds_with_ball": round(frames_held.get(track_id, 0) / fps, 1),
            "passes": passes.get(track_id, 0),
        })
    return sorted(rows, key=lambda r: (-r["seconds_with_ball"], -r["seconds_on_screen"]))


def export_json(path, *, fps, size, player_tracks, ball_tracks, teams, team_colors, holders, events, share):
    """Everything the web viewer needs to redraw the overlay on top of the original clip."""
    frames = []
    for players, ball, holder in zip(player_tracks, ball_tracks, holders):
        frames.append({
            "p": [[int(t), *[round(v) for v in p["bbox"]]] for t, p in players.items()],
            "b": [round(v) for v in ball["bbox"]] + [1 if ball.get("interpolated") else 0] if ball.get("bbox") else None,
            "h": int(holder) if holder is not None else None,
        })
    data = {
        "fps": fps,
        "width": size[0],
        "height": size[1],
        "teams": {str(t): int(team) for t, team in teams.items()},
        # stored as RGB for the browser
        "team_colors": {str(team): [c[2], c[1], c[0]] for team, c in team_colors.items()},
        "possession": {str(k): v for k, v in share.items()},
        "events": events,
        "players": player_summary(player_tracks, teams, holders, events, fps),
        "frames": frames,
    }
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, separators=(",", ":"))
    return data
