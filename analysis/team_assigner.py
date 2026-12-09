from collections import defaultdict

import cv2
import numpy as np
from sklearn.cluster import KMeans


class TeamAssigner:
    """
    Splits the tracked players into two teams by shirt colour.

    For every track the colour of the chest area is sampled across the frames
    it appears in and the median is kept, which shrugs off the odd frame
    where an arm or another player is in the way. Those per-track colours are
    clustered into two groups. A track that sits far from both groups (usually
    a referee) is labelled 0 and left out of the team stats.
    """

    def __init__(self, min_frames=8, outlier_ratio=0.35):
        self.min_frames = min_frames
        self.outlier_ratio = outlier_ratio
        self.team_colors = {}  # team -> BGR

    @staticmethod
    def shirt_color(frame, bbox):
        x1, y1, x2, y2 = [int(v) for v in bbox]
        w, h = x2 - x1, y2 - y1
        crop = frame[y1 + int(h * 0.2):y1 + int(h * 0.42), x1 + int(w * 0.36):x1 + int(w * 0.64)]
        if crop.size == 0:
            return None
        lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB).reshape(-1, 3)
        return np.median(lab, axis=0)

    def assign(self, frames, player_tracks):
        samples = defaultdict(list)
        for frame, players in zip(frames, player_tracks):
            for track_id, player in players.items():
                color = self.shirt_color(frame, player["bbox"])
                if color is not None:
                    samples[track_id].append(color)

        colors = {t: np.median(np.array(c), axis=0) for t, c in samples.items() if len(c) >= self.min_frames}
        if len(colors) < 2:
            return {t: 0 for t in samples}

        ids = list(colors)
        points = np.array([colors[t] for t in ids])
        kmeans = KMeans(n_clusters=2, n_init=10, random_state=0).fit(points)
        centers = kmeans.cluster_centers_
        # Team 1 is always the lighter shirt, so the numbering does not flip between runs.
        order = np.argsort(-centers[:, 0])
        centers = centers[order]
        spread = np.linalg.norm(centers[0] - centers[1])

        teams = {t: 0 for t in samples}
        for track_id, point in zip(ids, points):
            dist = np.linalg.norm(centers - point, axis=1)
            nearest = int(np.argmin(dist))
            if dist[nearest] <= self.outlier_ratio * spread:
                teams[track_id] = nearest + 1

        for i, center in enumerate(centers):
            # Push the lightness away from mid-grey, so the two colours stay easy to tell apart when drawn.
            shown = center.copy()
            shown[0] = np.clip(128 + (shown[0] - 128) * 1.8, 20, 245)
            lab = np.uint8([[np.clip(shown, 0, 255)]])
            self.team_colors[i + 1] = [int(v) for v in cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)[0][0]]
        return teams
