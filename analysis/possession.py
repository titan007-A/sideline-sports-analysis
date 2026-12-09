from utils import distance_to_bbox, get_bbox_height, get_center_of_bbox


class PossessionDetector:
    """
    Who has the ball, frame by frame.

    The ball belongs to the closest player when it is inside their box or
    within a fraction of their height from it. To stop the answer flickering
    while two players stand close together, a new holder has to stay closest
    for `hold_frames` frames in a row before the switch counts.
    """

    def __init__(self, reach=0.35, hold_frames=6):
        self.reach = reach
        self.hold_frames = hold_frames

    def closest_player(self, ball_bbox, players):
        ball = get_center_of_bbox(ball_bbox)
        best, best_dist = None, None
        for track_id, player in players.items():
            dist = distance_to_bbox(ball, player["bbox"])
            if dist <= self.reach * get_bbox_height(player["bbox"]) and (best_dist is None or dist < best_dist):
                best, best_dist = track_id, dist
        return best

    def detect(self, player_tracks, ball_tracks):
        holders = []
        current, candidate, streak = None, None, 0
        for players, ball in zip(player_tracks, ball_tracks):
            nearest = self.closest_player(ball["bbox"], players) if ball.get("bbox") else None
            if nearest is not None and nearest != current:
                streak = streak + 1 if nearest == candidate else 1
                candidate = nearest
                if streak >= self.hold_frames:
                    current, candidate, streak = nearest, None, 0
            elif nearest == current:
                candidate, streak = None, 0
            holders.append(current)
        return holders

    @staticmethod
    def events(holders, teams, fps):
        """Passes (same team, new player) and turnovers (ball changes team)."""
        events, last = [], None
        for frame_num, holder in enumerate(holders):
            if holder is None or teams.get(holder, 0) == 0:
                continue
            if last is not None and holder != last:
                same_team = teams[holder] == teams[last]
                events.append({
                    "frame": frame_num,
                    "time": round(frame_num / fps, 2),
                    "type": "pass" if same_team else "turnover",
                    "from": int(last),
                    "to": int(holder),
                    "team": teams[holder],
                })
            last = holder
        return events

    @staticmethod
    def share(holders, teams):
        counts = {1: 0, 2: 0}
        for holder in holders:
            team = teams.get(holder, 0)
            if team:
                counts[team] += 1
        total = sum(counts.values()) or 1
        return {team: round(100 * n / total, 1) for team, n in counts.items()}
