from ultralytics import YOLO

from utils import read_stub, save_stub

# My own fine-tuned weights call the class "Player". The stock COCO weights call it "person".
PLAYER_NAMES = ("Player", "player", "person")


class Player_tracker:
    """
    Detects people and links them across frames with ByteTrack, so a player
    keeps the same number for as long as the tracker can follow them.

    I first did this with supervision's ByteTrack. Newer supervision releases
    no longer ship it, so this uses the ByteTrack that comes with ultralytics.
    """

    def __init__(self, model_path, conf=0.3, imgsz=1280):
        self.model = YOLO(model_path)
        self.conf = conf
        self.imgsz = imgsz  # players far from the camera are only a few pixels wide at 640
        names_inv = {v: k for k, v in self.model.names.items()}
        self.player_cls = next((names_inv[n] for n in PLAYER_NAMES if n in names_inv), None)
        if self.player_cls is None:
            raise ValueError(f"No player class in {model_path}. Classes: {list(names_inv)}")

    def get_object_tracks(self, frames, read_from_stub=False, stub_path=None):
        tracks = read_stub(read_from_stub, stub_path)
        if tracks is not None and len(tracks) == len(frames):
            return tracks

        tracks = [{} for _ in range(len(frames))]
        for frame_num, frame in enumerate(frames):
            # persist=True keeps the tracker's memory between calls
            result = self.model.track(frame, persist=True, tracker="bytetrack.yaml", conf=self.conf, imgsz=self.imgsz,
                                      classes=[self.player_cls], verbose=False)[0]
            if result.boxes.id is None:
                continue
            for bbox, track_id in zip(result.boxes.xyxy.tolist(), result.boxes.id.int().tolist()):
                tracks[frame_num][track_id] = {"bbox": bbox}

        save_stub(stub_path, tracks)
        return tracks
