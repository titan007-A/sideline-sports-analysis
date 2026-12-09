import cv2
import numpy as np

from utils import get_foot_position


class CourtFilter:
    """
    The stock model finds every person in the frame: players, referees, the
    bench and half the crowd. Only people standing on the playing floor are
    interesting, so this looks at the strip of pixels right under each pair
    of feet and keeps the box when that strip is floor coloured.

    The floor colour is not hard-coded. It is taken from the frame itself as
    the most common hue in the lower-middle part of the picture.
    """

    def __init__(self, hue_tolerance=12, min_floor_share=0.3):
        self.hue_tolerance = hue_tolerance
        self.min_floor_share = min_floor_share

    def floor_hue(self, hsv):
        h, w = hsv.shape[:2]
        patch = hsv[int(h * 0.45):int(h * 0.85), int(w * 0.2):int(w * 0.8)]
        colourful = patch[(patch[..., 1] > 60) & (patch[..., 2] > 80)]
        if len(colourful) == 0:
            return None
        hist = np.bincount(colourful[:, 0], minlength=180)
        return int(np.argmax(np.convolve(hist, np.ones(5), mode="same")))

    def keep(self, frames, player_tracks, min_height=28):
        kept = []
        for frame, players in zip(frames, player_tracks):
            hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
            hue = self.floor_hue(hsv)
            h, w = hsv.shape[:2]
            on_court = {}
            for track_id, player in players.items():
                x1, y1, x2, y2 = player["bbox"]
                if y2 - y1 < min_height or hue is None:
                    continue
                fx, fy = get_foot_position(player["bbox"])
                half = max(6, int((x2 - x1) * 0.8))
                strip = hsv[min(h - 1, fy + 3):min(h, fy + 14), max(0, fx - half):min(w, fx + half)]
                if strip.size == 0:
                    continue
                diff = np.abs(strip[..., 0].astype(int) - hue)
                diff = np.minimum(diff, 180 - diff)
                floor = (diff <= self.hue_tolerance) & (strip[..., 1] > 50)
                if floor.mean() >= self.min_floor_share:
                    on_court[track_id] = player
            kept.append(on_court)
        return kept
