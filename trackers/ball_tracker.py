import numpy as np
import pandas as pd
from ultralytics import YOLO

from utils import read_stub, save_stub

BALL_NAMES = ("Ball", "ball", "sports ball")


class Ball_tracker:
    """
    The ball is small, fast and often hidden behind a hand, so the detector
    misses it in a lot of frames and fires on other round things: heads,
    round sponsor boards, lights. There is only one ball, so no tracker is
    needed. Every candidate box is kept at first, then:

      1. boxes that are too big or not roughly square are dropped
         (a ball is far smaller than a player),
      2. per frame, the candidate that continues the previous position is
         picked, and one that would need an impossible jump is dropped,
      3. short gaps are filled with a straight line between sightings.
    """

    def __init__(self, model_path, conf=0.12, imgsz=1280):
        self.model = YOLO(model_path)
        self.conf = conf
        self.imgsz = imgsz
        names_inv = {v: k for k, v in self.model.names.items()}
        self.ball_cls = next((names_inv[n] for n in BALL_NAMES if n in names_inv), None)
        if self.ball_cls is None:
            raise ValueError(f"No ball class in {model_path}. Classes: {list(names_inv)}")

    def get_object_tracks(self, frames, read_from_stub=False, stub_path=None):
        """One list of candidates per frame: [{"bbox": [...], "conf": 0.4}, ...]"""
        tracks = read_stub(read_from_stub, stub_path)
        if tracks is not None and len(tracks) == len(frames):
            return tracks

        tracks = []
        batch_size = 8
        for i in range(0, len(frames), batch_size):
            results = self.model.predict(frames[i:i + batch_size], conf=self.conf, imgsz=self.imgsz,
                                         classes=[self.ball_cls], verbose=False)
            for result in results:
                tracks.append([{"bbox": b, "conf": c} for b, c in
                               zip(result.boxes.xyxy.tolist(), result.boxes.conf.tolist())])

        save_stub(stub_path, tracks)
        return tracks

    @staticmethod
    def _ball_sized(bbox, player_height):
        w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
        if h <= 0 or not 0.6 <= w / h <= 1.6:
            return False
        return max(w, h) <= 0.22 * player_height

    def pick(self, candidates, player_tracks, max_jump_per_frame=40, forget_after=45):
        """Choose at most one ball per frame out of the candidates."""
        picked = []
        last_frame, last_center = None, None
        for frame_num, boxes in enumerate(candidates):
            heights = [p["bbox"][3] - p["bbox"][1] for p in player_tracks[frame_num].values()]
            player_height = float(np.median(heights)) if heights else 120.0
            boxes = [b for b in boxes if self._ball_sized(b["bbox"], player_height)]

            if last_frame is not None and frame_num - last_frame > forget_after:
                last_frame, last_center = None, None  # lost for too long, start again

            choice = None
            if boxes and last_center is None:
                choice = max(boxes, key=lambda b: b["conf"])
            elif boxes:
                reach = max_jump_per_frame * (frame_num - last_frame)
                near = [(np.linalg.norm(self._center(b["bbox"]) - last_center), b) for b in boxes]
                near = [(d, b) for d, b in near if d <= reach]
                if near:
                    choice = min(near, key=lambda x: x[0])[1]

            if choice:
                last_frame, last_center = frame_num, self._center(choice["bbox"])
                picked.append({"bbox": choice["bbox"], "conf": choice["conf"]})
            else:
                picked.append({})
        return picked

    @staticmethod
    def _center(bbox):
        return np.array([(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2])

    def interpolate(self, tracks, max_gap=20):
        """Fill gaps of up to `max_gap` frames. Longer ones stay empty: guessing there does more harm than good."""
        boxes = [t.get("bbox") or [np.nan] * 4 for t in tracks]
        df = pd.DataFrame(boxes, columns=["x1", "y1", "x2", "y2"])
        seen = df["x1"].notna()
        filled = df.interpolate(limit=max_gap, limit_area="inside")
        # pandas fills the first `limit` frames of a long gap too; undo that so a long gap stays fully empty
        gap_id = (seen != seen.shift()).cumsum()
        gap_len = (~seen).groupby(gap_id).transform("sum")
        filled[(~seen) & (gap_len > max_gap)] = np.nan

        out = []
        for i, row in filled.iterrows():
            if row.isna().any():
                out.append({})
            else:
                out.append({"bbox": row.tolist(), "interpolated": not bool(seen[i])})
        return out
