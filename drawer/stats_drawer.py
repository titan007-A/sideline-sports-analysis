import cv2


class StatsDrawer:
    """Possession bar and pass / turnover counts in the corner, updated as the clip plays."""

    def __init__(self, team_colors):
        self.team_colors = team_colors

    def draw(self, video_frames, holders, teams, events):
        seen = {1: 0, 2: 0}
        for frame_num, frame in enumerate(video_frames):
            team = teams.get(holders[frame_num], 0)
            if team:
                seen[team] += 1
            total = sum(seen.values()) or 1
            share = seen[1] / total

            h, w = frame.shape[:2]
            x, y, bar_w = 16, h - 54, 260
            overlay = frame.copy()
            cv2.rectangle(overlay, (x - 8, y - 26), (x + bar_w + 8, y + 40), (20, 20, 20), cv2.FILLED)
            cv2.addWeighted(overlay, 0.6, frame, 0.4, 0, frame)

            cv2.putText(frame, "Possession", (x, y - 8), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (230, 230, 230), 1, cv2.LINE_AA)
            split = x + int(bar_w * share)
            cv2.rectangle(frame, (x, y), (split, y + 10), tuple(self.team_colors[1]), cv2.FILLED)
            cv2.rectangle(frame, (split, y), (x + bar_w, y + 10), tuple(self.team_colors[2]), cv2.FILLED)
            cv2.rectangle(frame, (x, y), (x + bar_w, y + 10), (230, 230, 230), 1)

            so_far = [e for e in events if e["frame"] <= frame_num]
            passes = sum(e["type"] == "pass" for e in so_far)
            turnovers = len(so_far) - passes
            text = f"{round(share * 100)}% / {100 - round(share * 100)}%   passes {passes}   turnovers {turnovers}"
            cv2.putText(frame, text, (x, y + 30), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (230, 230, 230), 1, cv2.LINE_AA)
        return video_frames
